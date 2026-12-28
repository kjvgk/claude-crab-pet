// Follows Claude Code cloud sessions. They run on Anthropic's servers and never read this computer's settings, so a
// setup script the user adds to their cloud environment installs a hook there (cloud-hook.js). It sends short encrypted
// notes through ntfy.sh, a public relay, and the crab reads them here. Off until the user asks for it.
const { createDecipheriv, randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

const RELAY = process.env.CLAUDE_CRAB_RELAY || 'https://ntfy.sh';
const STALE_MS = 10 * 60_000;
const EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'Notification',
  'SubagentStart', 'SubagentStop', 'PreCompact', 'PostCompact', 'Stop', 'StopFailure', 'SessionEnd'];

const newLink = () => ({ topic: `claude-crab-${randomBytes(20).toString('hex')}`, key: randomBytes(32).toString('base64') });

// Adds the hooks to the cloud session's own user settings, beside any that are there.
const INSTALL = `const fs = require('node:fs'), path = require('node:path');
const file = path.join(process.env.HOME, '.claude', 'settings.json');
let settings = {};
try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
settings.hooks = settings.hooks || {};
for (const event of ${JSON.stringify(EVENTS)}) {
  const groups = (settings.hooks[event] || []).filter((g) => !JSON.stringify(g).includes('claude-crab'));
  groups.push({ hooks: [{ type: 'command', command: 'node "$HOME/.claude/claude-crab/hook.js"', async: event !== 'Stop', timeout: 20 }] });
  settings.hooks[event] = groups;
}
fs.writeFileSync(file, JSON.stringify(settings, null, 2));
`;

function setupScript({ topic, key }, relay = RELAY) {
  const source = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8').trim();
  const file = (name, text) => `cat > "$dir/${name}" <<'CLAUDE_CRAB_EOF'\n${text}\nCLAUDE_CRAB_EOF`;
  return [
    '# Claude Crab: lets the crab on your computer follow the cloud sessions of this environment.',
    `# Also add ${new URL(relay).hostname} to the environment's allowed domains.`,
    '(',
    'dir="$HOME/.claude/claude-crab"',
    'mkdir -p "$dir"',
    file('link.json', JSON.stringify({ relay, topic, key })),
    file('classify.js', source('classify.js')),
    file('hook.js', source('cloud-hook.js')),
    file('install.js', INSTALL.trim()),
    'node "$dir/install.js"',
    ') || true',
    '',
  ].join('\n');
}

// Returns the event, or null when it was not sealed with our key.
function unseal(text, key) {
  try {
    const data = Buffer.from(text, 'base64');
    const open = createDecipheriv('aes-256-gcm', Buffer.from(key, 'base64'), data.subarray(0, 12));
    open.setAuthTag(data.subarray(-16));
    return JSON.parse(Buffer.concat([open.update(data.subarray(12, -16)), open.final()]).toString('utf8'));
  } catch { return null; }
}

// Listens until stopped, reconnecting as needed. Returns the stop function.
function follow({ topic, key }, onEvent, { relay = RELAY, fetcher = fetch, retryMs = 5000 } = {}) {
  const stop = new AbortController();
  const seen = new Set();
  let since = '2m';
  let wait = retryMs;

  function take(line) {
    let note;
    try { note = JSON.parse(line); } catch { return; }
    if (note.event !== 'message') return;
    since = note.id;
    if (seen.has(note.id)) return;
    seen.add(note.id);
    if (seen.size > 500) seen.delete(seen.values().next().value);
    const event = unseal(note.message, key);
    if (!event || typeof event.session_id !== 'string' || Math.abs(Date.now() - event.at) > STALE_MS) return;
    onEvent({ ...event, cloud: true });
  }

  (async () => {
    while (!stop.signal.aborted) {
      // The relay sends a sign of life every 45 seconds; without one the connection is dead.
      const quiet = new AbortController();
      let timer = setTimeout(() => quiet.abort(), 120_000);
      try {
        const res = await fetcher(`${relay}/${topic}/json?since=${since}`, { signal: AbortSignal.any([stop.signal, quiet.signal]) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        wait = retryMs;
        let rest = '';
        const decoder = new TextDecoder();
        for await (const chunk of res.body) {
          clearTimeout(timer);
          timer = setTimeout(() => quiet.abort(), 120_000);
          const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
          rest = lines.pop();
          lines.forEach(take);
        }
      } catch { /* offline, or the relay is: try again */ }
      clearTimeout(timer);
      if (stop.signal.aborted) return;
      await sleep(wait, null, { signal: stop.signal }).catch(() => {});
      wait = Math.min(wait * 2, 5 * 60_000);
    }
  })();
  return () => stop.abort();
}

module.exports = { RELAY, newLink, setupScript, unseal, follow };
