// Turns Claude Code hook events into what the crab should be saying.
const { EventEmitter } = require('node:events');
const { modelName } = require('./spend');
const { rowsFromStatusLine } = require('./account');

const MAX_DETAIL = 6000;
const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || 'Claude';
// The desktop app runs sessions in <project>/.claude/worktrees/<random name>.
const projectName = (cwd) => base(String(cwd || '').split(/[\\/]\.claude[\\/]worktrees[\\/]/)[0]);
const oneLine = (s, max = 140) => {
  const line = String(s || '').replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};
const mcpParts = (tool) => /^mcp__(.+?)__(.+)$/.exec(tool);

// What Claude is doing, for the progress bubble.
function describe(tool, input = {}) {
  const mcp = mcpParts(tool);
  if (mcp) return `Using ${mcp[1].replace(/_/g, ' ')}: ${mcp[2].replace(/_/g, ' ')}`;
  switch (tool) {
    case 'Bash':
    case 'PowerShell': return oneLine(input.description || `Running ${input.command}`);
    case 'Read': return `Reading ${base(input.file_path)}`;
    case 'Edit':
    case 'NotebookEdit': return `Editing ${base(input.file_path || input.notebook_path)}`;
    case 'Write': return `Writing ${base(input.file_path)}`;
    case 'Grep':
    case 'Glob': return oneLine(`Searching for ${input.pattern}`);
    case 'WebSearch': return oneLine(`Searching the web for ${input.query}`);
    case 'WebFetch': return oneLine(`Opening ${input.url}`);
    case 'Agent': return oneLine(`Running an agent: ${input.description || 'subtask'}`);
    case 'TaskCreate':
    case 'TaskUpdate':
    case 'TodoWrite': return 'Updating the task list';
    default: return `Using ${tool}`;
  }
}

// What the user is being asked to approve. Shown in full, so nothing is approved unseen.
function permissionText(tool, input = {}) {
  const mcp = mcpParts(tool);
  let title;
  let detail;
  if (tool === 'Bash' || tool === 'PowerShell') {
    title = 'Run this command';
    detail = input.command;
  } else if (tool === 'Edit') {
    title = `Edit ${base(input.file_path)}`;
    detail = `${input.file_path}\n\n- ${input.old_string}\n\n+ ${input.new_string}`;
  } else if (tool === 'Write') {
    title = `Write ${base(input.file_path)}`;
    detail = `${input.file_path}\n\n${input.content}`;
  } else if (tool === 'ExitPlanMode') {
    title = 'Start working on this plan';
    detail = input.plan;
  } else if (tool === 'WebFetch') {
    title = 'Open this page';
    detail = input.url;
  } else {
    title = mcp ? `Use ${mcp[2].replace(/_/g, ' ')} from ${mcp[1].replace(/_/g, ' ')}` : `Use ${tool}`;
    detail = JSON.stringify(input, null, 2);
  }
  detail = String(detail ?? '');
  const cut = detail.length > MAX_DETAIL;
  return { title, detail: cut ? detail.slice(0, MAX_DETAIL) : detail, cut };
}

const ERRORS = {
  rate_limit: 'Usage limit reached',
  authentication_failed: 'You need to sign in again',
  billing_error: 'There is a billing problem',
  server_error: 'Claude is having server trouble',
  max_output_tokens: 'The reply was too long',
};

// Emits 'change' whenever view() would differ.
class State extends EventEmitter {
  sessions = new Map();
  permissions = [];
  limits = null; // { rows: [{ kind, label, used, resetsAt }], credits, seenAt }
  nextId = 1;

  session(e) {
    let s = this.sessions.get(e.session_id);
    if (!s) {
      s = { id: e.session_id, project: projectName(e.cwd), status: 'idle', text: '', model: null, tasks: {} };
      this.sessions.set(e.session_id, s);
    }
    s.at = Date.now();
    if (e.model && !e.agent_id) s.model = modelName(e.model);
    if (e.effort?.level && !e.agent_id) s.effort = e.effort.level;
    return s;
  }

  set(s, status, text) {
    s.status = status;
    s.text = text;
    this.emit('change');
  }

  // Every event except PermissionRequest, which goes through ask().
  handle(e) {
    if (!e.session_id) return;
    const s = this.session(e);
    switch (e.hook_event_name) {
      case 'UserPromptSubmit':
        this.dropPermissions(s.id);
        if (Object.values(s.tasks).every(Boolean)) s.tasks = {};
        return this.set(s, 'working', 'Thinking');
      case 'PreToolUse':
        if (e.tool_name === 'AskUserQuestion') {
          return this.set(s, 'question', oneLine(e.tool_input?.questions?.[0]?.question));
        }
        return this.set(s, 'working', describe(e.tool_name, e.tool_input));
      case 'PostToolUse':
        // The question or prompt was answered inside Claude.
        if (s.status === 'question' || s.status === 'attention') this.set(s, 'working', 'Thinking');
        return;
      case 'Notification':
        // Prompts no hook can answer, such as sandbox network access or MCP forms.
        if (e.notification_type === 'permission_prompt' && !this.permissions.some((p) => p.sessionId === s.id)
          && s.status !== 'question') {
          return this.set(s, 'attention', oneLine(e.message));
        }
        if (/^elicitation_(url_)?dialog$/.test(e.notification_type)) return this.set(s, 'attention', oneLine(e.message));
        return;
      case 'Stop':
        this.dropPermissions(s.id);
        if (e.background_tasks?.length) return this.set(s, 'working', 'Waiting for background work');
        return this.set(s, 'done', oneLine(e.last_assistant_message));
      case 'StopFailure':
        this.dropPermissions(s.id);
        return this.set(s, 'error', ERRORS[e.error] || oneLine(e.last_assistant_message) || 'Something went wrong');
      case 'Interrupt':
        this.dropPermissions(s.id);
        return this.set(s, 'idle', 'Stopped');
      case 'SessionEnd':
        this.dropPermissions(s.id);
        this.sessions.delete(s.id);
        return this.emit('change');
      case 'PostModelSwitch':
        s.model = modelName(e.to_model);
        return this.emit('change');
      case 'TaskCreated':
      case 'TaskCompleted':
        s.tasks[e.task_id] = e.hook_event_name === 'TaskCompleted';
        return this.emit('change');
    }
  }

  // Shows a permission bubble. `answer` gets the hook response; {} means "no decision, ask in Claude".
  // Returns a function that withdraws the bubble once Claude stops waiting for it.
  ask(e, answer) {
    const s = this.session(e);
    if (e.tool_name === 'AskUserQuestion') { // needs a choice, not a yes/no
      answer({});
      return () => {};
    }
    const p = {
      id: this.nextId++, sessionId: s.id, project: s.project, input: e.tool_input, tool: e.tool_name, answer,
      ...permissionText(e.tool_name, e.tool_input),
    };
    this.permissions.push(p);
    this.emit('change');
    return () => this.take(p.id);
  }

  take(id) {
    const i = this.permissions.findIndex((p) => p.id === id);
    if (i < 0) return null;
    const [p] = this.permissions.splice(i, 1);
    this.emit('change');
    return p;
  }

  decide(id, allow) {
    const p = this.take(id);
    if (!p) return;
    const decision = allow
      // ExitPlanMode only accepts an approval that carries its input back.
      ? { behavior: 'allow', ...(p.tool === 'ExitPlanMode' && { updatedInput: p.input }) }
      : { behavior: 'deny', message: 'The user declined this request.' };
    p.answer({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } });
  }

  dropPermissions(sessionId) {
    for (const p of this.permissions.filter((q) => !sessionId || q.sessionId === sessionId)) {
      this.take(p.id);
      p.answer({});
    }
  }

  statusLine(e) {
    const s = this.session(e);
    if (e.model?.display_name) s.model = modelName(e.model.id) || e.model.display_name;
    if (e.rate_limits) {
      const fresh = rowsFromStatusLine(e.rate_limits);
      const others = (this.limits?.rows || []).filter((r) => !fresh.some((f) => f.kind === r.kind));
      this.setLimits([...fresh, ...others], this.limits?.credits);
    }
    this.emit('change');
    return s;
  }

  setLimits(rows, credits = null) {
    this.limits = { rows, credits, seenAt: Date.now() };
    this.emit('change');
  }

  view() {
    const sessions = [...this.sessions.values()].sort((a, b) => b.at - a.at).map((s) => {
      const tasks = Object.values(s.tasks);
      return {
        id: s.id, project: s.project, status: s.status, text: s.text, model: s.model, effort: s.effort, at: s.at,
        tasks: tasks.length ? { done: tasks.filter(Boolean).length, all: tasks.length } : null,
      };
    });
    const [p] = this.permissions;
    return {
      sessions,
      limits: this.limits,
      permission: p && {
        id: p.id, project: p.project, title: p.title, detail: p.detail, cut: p.cut, waiting: this.permissions.length,
      },
    };
  }
}

module.exports = { State, describe, permissionText };
