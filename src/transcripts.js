// A second way to follow local sessions: the transcripts Claude Code writes as it works. Hooks are quicker and can
// answer permission requests, but they can be switched off by a policy or missed; a transcript is always there.
// State ignores this source for any session whose hooks do arrive.
const fs = require('node:fs');
const path = require('node:path');

const FRESH_MS = 30 * 60_000; // older transcripts are finished work
const MAX_READ = 4 * 1024 * 1024;

// The hook events one transcript line stands for.
function eventsFrom(line, tools) {
  let entry;
  try { entry = JSON.parse(line); } catch { return []; }
  if (!entry.sessionId || entry.isSidechain || entry.isMeta || !entry.message) return [];
  const { content, model, stop_reason: stop } = entry.message;
  const base = { from: 'transcript', session_id: entry.sessionId, cwd: entry.cwd };
  const parts = Array.isArray(content) ? content : [{ type: 'text', text: String(content || '') }];
  if (entry.type === 'user') {
    const results = parts.filter((p) => p.type === 'tool_result');
    if (!results.length) {
      return /^\[Request interrupted/.test(parts[0]?.text || '')
        ? [{ ...base, hook_event_name: 'Interrupt' }] : [{ ...base, hook_event_name: 'UserPromptSubmit' }];
    }
    return results.filter((p) => tools.has(p.tool_use_id)).map((p) => {
      const call = tools.get(p.tool_use_id);
      tools.delete(p.tool_use_id);
      return { ...base, ...call, hook_event_name: p.is_error ? 'PostToolUseFailure' : 'PostToolUse' };
    });
  }
  if (entry.type !== 'assistant' || model === '<synthetic>') return [];
  const events = parts.filter((p) => p.type === 'tool_use').map((p) => {
    const call = { tool_name: p.name, tool_input: p.input };
    tools.set(p.id, call);
    return { ...base, model, ...call, hook_event_name: 'PreToolUse' };
  });
  const text = parts.filter((p) => p.type === 'text').map((p) => p.text).join(' ');
  if (stop === 'end_turn' && !events.length && text) events.push({ ...base, model, hook_event_name: 'Stop', last_assistant_message: text });
  return events;
}

class Transcripts {
  files = new Map(); // path -> { offset, tools }
  started = Date.now();

  constructor(projectsDir, onEvent) {
    this.dir = projectsDir;
    this.onEvent = onEvent;
  }

  async poll(now = Date.now()) {
    if (this.busy) return;
    this.busy = true;
    try {
      const projects = await fs.promises.readdir(this.dir, { withFileTypes: true }).catch(() => []);
      for (const project of projects) {
        if (!project.isDirectory()) continue;
        const dir = path.join(this.dir, project.name);
        for (const name of await fs.promises.readdir(dir).catch(() => [])) {
          if (name.endsWith('.jsonl')) await this.read(path.join(dir, name), now).catch(() => {});
        }
      }
    } finally {
      this.busy = false;
    }
  }

  async read(file, now) {
    const { size, mtimeMs, birthtimeMs } = await fs.promises.stat(file);
    let known = this.files.get(file);
    if (!known) {
      if (now - mtimeMs > FRESH_MS) return;
      // Work done before the widget started is history; a file made since is read from the top.
      known = { offset: birthtimeMs > this.started ? 0 : size, tools: new Map() };
      this.files.set(file, known);
    }
    if (size < known.offset) known.offset = size;
    if (size === known.offset) return;
    const length = Math.min(size - known.offset, MAX_READ);
    const handle = await fs.promises.open(file);
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(length), 0, length, known.offset);
      const end = buffer.subarray(0, bytesRead).lastIndexOf(10) + 1; // the last line may still be being written
      if (!end) { if (length === MAX_READ) known.offset += bytesRead; return; }
      known.offset += end;
      for (const line of buffer.toString('utf8', 0, end).split('\n')) {
        if (line) for (const event of eventsFrom(line, known.tools)) this.onEvent(event);
      }
    } finally {
      await handle.close();
    }
  }
}

module.exports = { Transcripts, eventsFrom };
