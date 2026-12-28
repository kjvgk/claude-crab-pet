// Turns Claude Code hook events into what the crab should be saying.
const { EventEmitter } = require('node:events');
const { modelName } = require('./spend');
const { rowsFromStatusLine } = require('./account');
const { START, MEANING, classify, step, projectKey } = require('./moods');

const MAX_DETAIL = 6000;
const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || 'Claude';
// The desktop app runs sessions in <project>/.claude/worktrees/<random name>.
const root = (cwd) => String(cwd || '').split(/[\\/]\.claude[\\/]worktrees[\\/]/)[0];
const projectName = (cwd) => base(root(cwd));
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

const EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit)$/;
const GONE_MS = 45 * 60_000; // a turn silent this long was most likely closed without a word

// Emits 'change' whenever view() would differ, and 'turn' with the session when Claude finishes one.
class State extends EventEmitter {
  sessions = new Map();
  permissions = [];
  limits = null; // { rows: [{ kind, label, used, resetsAt }], credits, seenAt }
  nextId = 1;
  resting = { ...START, lastActive: Date.now() }; // what the crab acts out with no session open

  session(e) {
    let s = this.sessions.get(e.session_id);
    if (!s) {
      s = {
        id: e.session_id, project: projectName(e.cwd), status: 'idle', text: '', model: null, tasks: {},
        cloud: Boolean(e.cloud), key: projectKey(root(e.cwd)), crab: { ...START, lastActive: Date.now() }, agents: new Set(), since: Date.now(),
      };
      this.sessions.set(e.session_id, s);
      this.emit('session', s);
    }
    s.at = Date.now();
    if (e.model && !e.agent_id) s.model = modelName(e.model);
    if (e.effort?.level && !e.agent_id) s.effort = e.effort.level;
    return s;
  }

  // Moves the crab's acting on. See moods.js.
  act(s, event) {
    const now = Date.now();
    // The widget may have started in the middle of a turn.
    if (event.kind === 'tool' && s.crab.turnAt === null) s.crab = step(s.crab, { kind: 'turnStart' }, now);
    s.crab = step(s.crab, event, now);
    const subs = s.agents.size;
    if (s.crab.n.subs !== subs) s.crab = { ...s.crab, n: { ...s.crab.n, subs } };
    if (subs && s.crab.turnAt !== null && s.crab.mood === 'think') s.crab = { ...s.crab, mood: 'sub' };
    this.emit('change');
  }

  // Tool calls, results, questions and compaction, as moods. Subagents' own tools stay out.
  mood(s, e) {
    if (e.hook_event_name === 'SubagentStart') { s.agents.add(e.agent_id); return this.act(s, { kind: 'tool', mood: 'sub' }); }
    if (e.hook_event_name === 'SubagentStop') { s.agents.delete(e.agent_id); return this.act(s, { kind: 'compactEnd' }); }
    if (e.agent_id) return;
    const mood = e.mood || classify(String(e.tool_name), e.tool_input || {});
    switch (e.hook_event_name) {
      case 'UserPromptSubmit':
        s.agents.clear();
        return this.act(s, { kind: 'turnStart' });
      case 'PreToolUse': return this.act(s, { kind: 'tool', mood });
      case 'PostToolUse':
      case 'PostToolUseFailure': {
        if (e.is_interrupt) return;
        const file = EDIT_TOOLS.test(e.tool_name) ? String(e.tool_input?.file_path || e.tool_input?.notebook_path || '') : undefined;
        return this.act(s, {
          kind: 'toolEnd', mood, file, isError: e.hook_event_name === 'PostToolUseFailure', command: /^(Bash|PowerShell)$/.test(e.tool_name),
        });
      }
      case 'PreCompact': return this.act(s, { kind: 'compact' });
      case 'PostCompact': return this.act(s, { kind: 'compactEnd' });
      case 'Stop':
        if (e.background_tasks?.length) return;
        s.agents.clear();
        if (e.tally) s.crab = { ...s.crab, n: { ...s.crab.n, ...e.tally } }; // counted in the cloud
        if (s.crab.turnAt === null) return;
        this.act(s, { kind: 'turnEnd' });
        return this.emit('turn', s);
      case 'StopFailure':
      case 'Interrupt':
        s.agents.clear();
        s.crab = { ...s.crab, mood: e.hook_event_name === 'Interrupt' ? 'idle' : 'debug', until: e.hook_event_name === 'Interrupt' ? 0 : Date.now() + 5000, turnAt: null, lastActive: Date.now() };
        return this.emit('change');
    }
  }

  // Whose work the crab acts out: whoever needs the user, then whoever is working, then whoever was last.
  // It stays with one working session until that has been quiet for a while, so two at once do not flicker.
  actor(now = Date.now()) {
    const all = [...this.sessions.values()];
    for (const s of all) {
      if (s.crab.turnAt !== null && now - s.at > GONE_MS && !this.permissions.some((p) => p.sessionId === s.id)) {
        s.crab = { ...s.crab, turnAt: null, mood: 'idle', until: 0 };
        this.set(s, 'idle', '');
      }
    }
    const asking = all.find((s) => s.id === this.permissions[0]?.sessionId)
      || all.filter((s) => s.status === 'question' || s.status === 'attention').sort((a, b) => a.since - b.since)[0];
    if (asking) return { crab: { ...asking.crab, mood: 'ask', until: 0, turnAt: now }, session: asking };
    const busy = all.filter((s) => s.crab.turnAt !== null || s.crab.until > now).sort((a, b) => b.crab.lastActive - a.crab.lastActive);
    const stay = busy.find((s) => s.id === this.acting && now - s.crab.lastActive < 20_000);
    const pick = stay || busy[0] || all.sort((a, b) => b.crab.lastActive - a.crab.lastActive)[0];
    this.acting = pick?.id;
    return { crab: pick?.crab || this.resting, session: pick };
  }

  set(s, status, text) {
    if (s.status !== status) s.since = Date.now();
    s.status = status;
    s.text = text;
    this.emit('change');
  }

  // Every event except PermissionRequest, which goes through ask().
  handle(e) {
    if (!e.session_id) return;
    if (e.from === 'transcript') { // the slower way in, for sessions whose hooks never arrive
      if (this.sessions.get(e.session_id)?.hooked) return;
    }
    const s = this.session(e);
    if (e.from !== 'transcript') s.hooked = true;
    this.mood(s, e);
    switch (e.hook_event_name) {
      case 'UserPromptSubmit':
        this.dropPermissions(s.id);
        if (Object.values(s.tasks).every(Boolean)) s.tasks = {};
        return this.set(s, 'working', 'Thinking');
      case 'PreToolUse':
        if (e.tool_name === 'AskUserQuestion') {
          return this.set(s, 'question', oneLine(e.tool_input?.questions?.[0]?.question));
        }
        return this.set(s, 'working', e.mood ? MEANING[e.mood] : describe(e.tool_name, e.tool_input));
      case 'PostToolUse':
      case 'PostToolUseFailure':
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
      case 'PermissionRequest': // only from the cloud, where the widget cannot answer
        return this.set(s, 'attention', 'It is asking for permission');
      case 'PreCompact': return this.set(s, s.crab.turnAt === null ? s.status : 'working', 'Compacting the conversation');
      case 'PostCompact': return this.set(s, s.status, s.status === 'working' ? 'Thinking' : s.text);
      case 'SessionEnd':
        this.dropPermissions(s.id);
        this.resting = { ...s.crab, turnAt: null, mood: 'idle', until: 0, lastActive: Date.now() };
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
    s.hooked = true;
    if (e.tool_name === 'AskUserQuestion') { // needs a choice, not a yes/no
      answer({});
      return () => {};
    }
    const p = {
      id: this.nextId++, sessionId: s.id, project: s.project, input: e.tool_input, tool: e.tool_name, answer,
      ...permissionText(e.tool_name, e.tool_input),
    };
    this.permissions.push(p);
    if (!e.agent_id) this.act(s, { kind: 'ask' });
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
    const s = this.sessions.get(p.sessionId);
    if (s && s.crab.mood === 'ask') this.act(s, { kind: 'compactEnd' });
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
    const waiting = (s) => Number(s.status === 'question' || s.status === 'attention' || this.permissions.some((p) => p.sessionId === s.id));
    const sessions = [...this.sessions.values()].sort((a, b) => waiting(b) - waiting(a) || b.at - a.at).map((s) => {
      const tasks = Object.values(s.tasks);
      return {
        id: s.id, project: s.project, status: s.status, text: s.text, model: s.model, effort: s.effort, at: s.at, since: s.since, cloud: s.cloud,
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
