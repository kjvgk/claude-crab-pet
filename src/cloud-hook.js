// Runs inside a Claude Code cloud session, once per hook event, and tells the crab on your desk what is going on.
// Sends the project's name, a mood such as "test", the model and a few counts, all encrypted. Never a command,
// path, prompt or reply. cloud.js puts this file in the setup script; it must not need anything but Node.
const { classify } = require('./classify');
const { createCipheriv, createHash, randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EVERY_MS = 40_000; // between moods; questions, results and the end of a turn always go at once
const { relay, topic, key } = JSON.parse(fs.readFileSync(path.join(__dirname, 'link.json'), 'utf8'));

function main() {
  const e = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (e.agent_id && !/^Subagent/.test(e.hook_event_name)) return;
  const log = path.join(os.tmpdir(), `claude-crab-${createHash('sha256').update(String(e.session_id)).digest('hex').slice(0, 16)}`);
  const note = (line) => fs.appendFileSync(log, `${line}\n`);
  const lines = () => { try { return fs.readFileSync(log, 'utf8').split('\n'); } catch { return []; } };
  const event = e.hook_event_name;
  const mood = e.tool_name ? classify(e.tool_name, e.tool_input || {}) : undefined;
  const failed = event === 'PostToolUseFailure';
  let tally;
  let urgent = true;

  if (event === 'UserPromptSubmit') fs.writeFileSync(log, '');
  if (event === 'Notification' && !/^(permission_prompt|elicitation_(url_)?dialog)$/.test(e.notification_type)) return;
  if (event === 'PostToolUse' || failed) {
    if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(e.tool_name) && !failed) {
      note(`edit ${createHash('sha256').update(String(e.tool_input?.file_path || e.tool_input?.notebook_path)).digest('hex').slice(0, 12)}`);
    }
    if (mood === 'test') note(`test ${failed ? 'red' : 'green'}`);
    // An ordinary success changes nothing worth a message.
    const seen = lines();
    const answers = seen.lastIndexOf('asked') > seen.lastIndexOf('answered');
    if (!failed && mood !== 'test' && !answers) return;
    if (answers) note('answered');
  }
  if (event === 'PreToolUse') {
    urgent = mood === 'ask';
    const last = lines().filter((l) => l.startsWith('mood ')).at(-1)?.split(' ');
    if (!urgent && last && (last[2] === mood || Date.now() - Number(last[1]) < EVERY_MS)) return;
  }
  if (event === 'Stop') {
    const seen = lines();
    const edits = seen.filter((l) => l.startsWith('edit '));
    const tests = seen.filter((l) => l.startsWith('test '));
    tally = { edits: edits.length, files: [...new Set(edits.map((l) => l.slice(5)))], testRuns: tests.length, testOk: tests.length ? tests.at(-1) === 'test green' : null };
  }
  if (event === 'PermissionRequest' || mood === 'ask') note('asked');
  if (event === 'PreToolUse') note(`mood ${Date.now()} ${mood}`);

  const body = JSON.stringify({
    at: Date.now(), session_id: e.session_id, cwd: path.basename(String(e.cwd || '')), hook_event_name: event, tool_name: e.tool_name, mood,
    agent_id: e.agent_id, notification_type: e.notification_type, error: event === 'StopFailure' ? e.error : undefined,
    model: e.model, effort: e.effort, background_tasks: e.background_tasks?.length ? [1] : undefined, tally,
  });
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
  const sealed = Buffer.concat([iv, cipher.update(body, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');
  // curl already knows the session's proxy and certificates.
  execFileSync('curl', ['-fsS', '-m', '15', '--data-binary', '@-', `${relay}/${topic}`], { input: sealed, stdio: ['pipe', 'ignore', 'ignore'] });
}

try { main(); } catch { /* the crab must never get in Claude's way */ }
