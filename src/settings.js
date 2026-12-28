// Adds and removes the crab's hooks and status line in Claude Code's user settings.
const fs = require('node:fs');
const path = require('node:path');
const { applyChoice, NOTHING } = require('./choice');

const MARK = '/claude-crab/';
const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification',
  'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact', 'Stop', 'StopFailure',
  'Interrupt', 'SessionEnd', 'PostModelSwitch', 'TaskCreated', 'TaskCompleted'];
const PERMISSION_TIMEOUT = 3600; // seconds a permission bubble may wait for a click

// Throws if the file exists but is not valid JSON, so it is never overwritten blindly.
function read(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
  return text.trim() ? JSON.parse(text.replace(/^\uFEFF/, '')) : {};
}

function write(file, settings) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const target = fs.existsSync(file) ? fs.realpathSync(file) : file; // keep symlinked dotfiles linked
  const tmp = `${target}.claude-crab.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, target);
}

const isOurs = (hook) => hook.type === 'http' && String(hook.url).includes(MARK);
const isOurStatusLine = (line) => Boolean(line?.command?.includes('claude-crab'));

function strip(settings, originalStatusLine) {
  for (const [event, groups] of Object.entries(settings.hooks || {})) {
    if (!Array.isArray(groups)) continue;
    const kept = groups
      .map((g) => (g.hooks?.some(isOurs) ? { ...g, hooks: g.hooks.filter((h) => !isOurs(h)) } : g))
      .filter((g) => !g.hooks || g.hooks.length);
    if (kept.length) settings.hooks[event] = kept;
    else delete settings.hooks[event];
  }
  if (settings.hooks && !Object.keys(settings.hooks).length) delete settings.hooks;
  if (isOurStatusLine(settings.statusLine)) {
    if (originalStatusLine) settings.statusLine = originalStatusLine;
    else delete settings.statusLine;
  }
}

// Returns what uninstall() needs to put things back: the user's own status line, and what the widget's
// choice of model, effort and ultracode replaced.
function install(file, { port, token, statusCommand, originalStatusLine, choice = NOTHING, applied }) {
  const settings = read(file);
  const backup = `${file}.before-claude-crab`;
  if (fs.existsSync(file) && !fs.existsSync(backup)) fs.copyFileSync(file, backup);
  const original = isOurStatusLine(settings.statusLine) ? originalStatusLine : settings.statusLine || null;
  strip(settings, original);
  settings.hooks ??= {};
  for (const event of EVENTS) {
    (settings.hooks[event] ??= []).push({
      hooks: [{
        type: 'http',
        url: `http://127.0.0.1:${port}${MARK}hook`,
        headers: { 'X-Claude-Crab': token },
        timeout: event === 'PermissionRequest' ? PERMISSION_TIMEOUT : 2,
      }],
    });
  }
  settings.statusLine = { ...original, type: 'command', command: statusCommand };
  const replaced = applyChoice(settings, choice, applied);
  write(file, settings);
  return { statusLine: original, applied: replaced };
}

function uninstall(file, originalStatusLine, applied) {
  if (!fs.existsSync(file)) return;
  const settings = read(file);
  const before = JSON.stringify(settings);
  strip(settings, originalStatusLine);
  applyChoice(settings, NOTHING, applied);
  if (JSON.stringify(settings) !== before) write(file, settings);
}

module.exports = { install, uninstall, MARK, EVENTS };
