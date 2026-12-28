const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { State } = require('../src/state');
const { Spend, cost, modelKey, modelName } = require('../src/spend');
const { install, uninstall, EVENTS } = require('../src/settings');
const { rowsFromReport, fetchApiCost } = require('../src/account');
const { normalise, applyChoice } = require('../src/choice');
const skills = require('../src/skills');
const { createServer, listen } = require('../src/server');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'crab-'));
const ev = (hook_event_name, extra = {}) => ({ session_id: 's1', cwd: 'C:\\code\\shop', hook_event_name, ...extra });

test('settings: install then uninstall restores the original exactly', () => {
  const file = path.join(tmp(), 'settings.json');
  const mine = { model: 'opus', statusLine: { type: 'command', command: 'mine.sh', padding: 1 }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'beep' }] }] } };
  fs.writeFileSync(file, JSON.stringify(mine));
  const opts = { port: 1, token: 't', statusCommand: 'curl /claude-crab/statusline', originalStatusLine: null };
  let original = install(file, opts).statusLine;
  original = install(file, { ...opts, originalStatusLine: original }).statusLine; // e.g. after a crash
  const now = JSON.parse(fs.readFileSync(file));
  assert.deepEqual(original, mine.statusLine);
  assert.equal(now.statusLine.padding, 1);
  assert.equal(now.hooks.Stop.length, 2);
  for (const e of EVENTS) assert.equal(now.hooks[e].filter((g) => g.hooks[0].type === 'http').length, 1);
  uninstall(file, original);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)), mine);
});

test('settings: invalid JSON is refused, not overwritten', () => {
  const file = path.join(tmp(), 'settings.json');
  fs.writeFileSync(file, '{ oops');
  assert.throws(() => install(file, {}), SyntaxError);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ oops');
});

test('spend: model ids', () => {
  assert.equal(modelKey('claude-opus-4-5-20251101'), 'opus-4-5');
  assert.equal(modelKey('claude-sonnet-4-20250514'), 'sonnet-4');
  assert.equal(modelName('claude-opus-5-6[1m]'), 'Opus 5.6');
  assert.equal(cost('claude-3-5-haiku-20241022', {}), null);
});

test('spend: cost formula', () => {
  const u = { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } };
  assert.equal(cost('claude-opus-5-6', u).toFixed(4), (4 + 20 + 0.2 + 5 + 8).toFixed(4));
  assert.equal(cost('claude-haiku-5-5', { input_tokens: 1000 }), 0.0001);
  assert.equal(cost('claude-haiku-5-5', { input_tokens: 200_000 }), 0.1);
});

test('spend: counts a reply once, picks up appended and half-written lines, survives deletion', async () => {
  const dir = tmp();
  const file = path.join(dir, 'projects', 'p', 'a.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const line = (id) => `${JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { id, model: 'claude-opus-5-6', usage: { output_tokens: 50_000 } } })}\n`;
  fs.writeFileSync(file, line('a') + line('a'));
  const ledger = path.join(dir, 'l.json');
  const spend = new Spend(path.join(dir, 'projects'), ledger);
  await spend.scan();
  assert.equal(spend.totals().total, 1);
  fs.appendFileSync(file, line('b').slice(0, 30));
  await spend.scan();
  fs.appendFileSync(file, line('b').slice(30));
  await spend.scan();
  assert.equal(spend.totals().today, 2);
  fs.rmSync(file);
  const again = new Spend(path.join(dir, 'projects'), ledger);
  await again.scan();
  assert.equal(again.totals().total, 2);
});

test('state: progress, tasks, finish', () => {
  const s = new State();
  s.handle(ev('UserPromptSubmit'));
  s.handle(ev('TaskCreated', { task_id: '1' }));
  s.handle(ev('TaskCreated', { task_id: '2' }));
  s.handle(ev('TaskCompleted', { task_id: '1' }));
  s.handle(ev('PreToolUse', { tool_name: 'Read', tool_input: { file_path: 'C:\\code\\shop\\cart.js' } }));
  const [row] = s.view().sessions;
  assert.equal(row.project, 'shop');
  assert.equal(row.text, 'Reading cart.js');
  assert.deepEqual(row.tasks, { done: 1, all: 2 });
  s.handle(ev('Stop', { last_assistant_message: 'Done' }));
  assert.equal(s.view().sessions[0].status, 'done');
});

async function serve(state) {
  const server = createServer({ state, getToken: () => 'secret', statusText: () => 'hi' });
  return { server, port: await listen(server, 0) };
}
const post = (port, body, token = 'secret', signal) => fetch(`http://127.0.0.1:${port}/claude-crab/hook`, {
  method: 'POST', headers: { 'X-Claude-Crab': token }, body: JSON.stringify(body), signal,
});
const until = async (fn) => { while (!fn()) await new Promise((r) => setTimeout(r, 5)); };

test('server: accept, decline, answered elsewhere, wrong token', async () => {
  const state = new State();
  const { server, port } = await serve(state);
  const ask = ev('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'rm -rf dist' } });

  for (const [allow, behavior] of [[true, 'allow'], [false, 'deny']]) {
    const reply = post(port, ask);
    await until(() => state.permissions.length);
    assert.equal(state.view().permission.detail, 'rm -rf dist');
    state.decide(state.view().permission.id, allow);
    assert.equal((await (await reply).json()).hookSpecificOutput.decision.behavior, behavior);
  }

  const abort = new AbortController();
  const dropped = post(port, ask, 'secret', abort.signal).catch(() => 'aborted');
  await until(() => state.permissions.length);
  abort.abort();
  await dropped;
  await until(() => !state.permissions.length);

  assert.equal((await post(port, ask, 'wrong!')).status, 403);
  assert.equal(state.permissions.length, 0);
  assert.deepEqual(await (await post(port, { ...ask, tool_name: 'AskUserQuestion' })).json(), {});
  server.closeAllConnections();
  server.close();
});

test('server: moves on when the port is taken', async () => {
  const blocker = http.createServer();
  const port = await listen(blocker, 0);
  const server = createServer({ state: new State(), getToken: () => 'x', statusText: () => '' });
  assert.ok(await listen(server, port) > port);
  server.close();
  blocker.close();
});

test('account: usage report rows, merged with status line updates', () => {
  const reset = '2026-12-28T15:00:00Z';
  const rows = rowsFromReport([
    { kind: 'session', group: 'session', percent: 40, resets_at: reset },
    { kind: 'weekly_all', group: 'weekly', percent: 10, resets_at: null },
    { kind: 'weekly_scoped', group: 'weekly', percent: 70, resets_at: reset, scope: { model: { display_name: 'Opus' } } },
  ]);
  assert.deepEqual(rows.map((r) => r.label), ['Current session', 'This week', 'This week, Opus']);
  const s = new State();
  s.setLimits(rows, { used: 5, limit: 20, currency: 'USD' });
  s.statusLine({ session_id: 'a', cwd: '/x', rate_limits: { five_hour: { used_percentage: 55, resets_at: 1 } } });
  const { limits } = s.view();
  assert.equal(limits.rows.length, 3);
  assert.equal(limits.rows.find((r) => r.kind === 'session').used, 55);
  assert.equal(limits.credits.limit, 20);
});

test('account: API cost is in cents, and a refused key says so', async () => {
  const reply = (status, body) => async () => ({ status, ok: status === 200, json: async () => body });
  assert.equal(await fetchApiCost('k', new Date(), reply(200, { data: [{ cost: { amount: '41280.000000' } }] })), 412.8);
  assert.equal(await fetchApiCost('k', new Date(), reply(200, { data: [] })), 0);
  await assert.rejects(fetchApiCost('k', new Date(), reply(401)), /Admin API key/);
});

test('state: desktop worktree sessions show the real project', () => {
  const s = new State();
  s.handle(ev('UserPromptSubmit', { cwd: 'C:\\code\\shop\\.claude\\worktrees\\brave-otter' }));
  assert.equal(s.view().sessions[0].project, 'shop');
});

test('choice: writes model, effort and ultracode, then puts the old values back', () => {
  const file = path.join(tmp(), 'settings.json');
  const mine = { model: 'sonnet', env: { FOO: '1' } };
  fs.writeFileSync(file, JSON.stringify(mine));
  const opts = { port: 1, token: 't', statusCommand: 'curl /claude-crab/statusline' };
  const read = () => JSON.parse(fs.readFileSync(file));
  let done = install(file, { ...opts, choice: { model: 'claude-opus-5-6', effort: 'max', ultracode: true } });
  assert.equal(read().model, 'claude-opus-5-6');
  assert.deepEqual(read().env, { FOO: '1', CLAUDE_CODE_EFFORT_LEVEL: 'max' });
  assert.equal(read().ultracode, true);
  // A second choice still remembers the user's own values, not the first choice.
  done = install(file, { ...opts, choice: { model: 'claude-fable-5-2', effort: null, ultracode: false }, applied: done.applied });
  assert.deepEqual(read().env, { FOO: '1' });
  assert.equal('ultracode' in read(), false);
  uninstall(file, null, done.applied);
  assert.deepEqual(read(), mine);
});

test('choice: a value changed by the user afterwards is left alone', () => {
  const settings = {};
  const applied = applyChoice(settings, { model: 'claude-opus-5-6', effort: 'low', ultracode: false });
  settings.model = 'haiku'; // the user ran /model
  applyChoice(settings, { model: null, effort: null, ultracode: false }, applied);
  assert.deepEqual(settings, { model: 'haiku' });
});

test('choice: drops what a model cannot do', () => {
  assert.deepEqual(normalise({ model: 'claude-opus-4-6', effort: 'xhigh', ultracode: true }), { model: 'claude-opus-4-6', effort: null, ultracode: false });
  assert.deepEqual(normalise({ model: 'claude-haiku-4-5-20251001', effort: 'low' }).effort, null);
  assert.deepEqual(normalise({ model: 'claude-made-up', effort: 'nope' }), { model: null, effort: null, ultracode: false });
});

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const SKILL = '---\nname: My Skill!\ndescription: Does a thing\n---\nBody\n';

test('skills: a dropped SKILL.md is installed, found again, and can be undone', () => {
  const dir = tmp();
  write(path.join(dir, 'in', 'SKILL.md'), SKILL);
  const home = path.join(dir, 'skills');
  const skill = skills.inspect(path.join(dir, 'in', 'SKILL.md'));
  assert.equal(skill.name, 'my-skill');
  assert.deepEqual(skill.risks, []);
  assert.equal(skills.existing(home, skill), 'new');
  const undo = skills.install(home, skill, path.join(dir, 'backup'));
  assert.equal(fs.readFileSync(path.join(home, 'my-skill', 'SKILL.md'), 'utf8'), SKILL);
  assert.equal(skills.existing(home, skill), 'same');
  undo();
  assert.equal(fs.existsSync(path.join(home, 'my-skill')), false);
});

test('skills: replacing one file keeps the others, and undo restores', () => {
  const dir = tmp();
  const home = path.join(dir, 'skills');
  write(path.join(home, 'my-skill', 'SKILL.md'), 'old');
  write(path.join(home, 'my-skill', 'helper.py'), 'keep me');
  write(path.join(dir, 'x.md'), SKILL);
  const skill = skills.inspect(path.join(dir, 'x.md'));
  assert.equal(skills.existing(home, skill), 'different');
  const undo = skills.install(home, skill, path.join(dir, 'backup'));
  assert.equal(fs.readFileSync(path.join(home, 'my-skill', 'helper.py'), 'utf8'), 'keep me');
  undo();
  assert.equal(fs.readFileSync(path.join(home, 'my-skill', 'SKILL.md'), 'utf8'), 'old');
});

test('skills: folders copy whole, names cannot escape, risky skills are flagged', () => {
  const dir = tmp();
  write(path.join(dir, 'tool', 'SKILL.md'), '---\nname: ../../evil\nallowed-tools: Bash(*)\n---\nRun !`rm -rf /`\n');
  write(path.join(dir, 'tool', 'scripts', 'a.sh'), 'echo');
  const skill = skills.inspect(path.join(dir, 'tool'));
  assert.equal(skill.name, 'evil');
  assert.equal(skill.risks.length, 2);
  skills.install(path.join(dir, 'skills'), skill, path.join(dir, 'backup'));
  assert.ok(fs.existsSync(path.join(dir, 'skills', 'evil', 'scripts', 'a.sh')));
  write(path.join(dir, 'notes.md'), '# shopping list');
  assert.throws(() => skills.inspect(path.join(dir, 'notes.md')), skills.SkillError);
  write(path.join(dir, 'a.zip'), 'x');
  assert.throws(() => skills.inspect(path.join(dir, 'a.zip')), skills.SkillError);
});

test('skills: a linked skill folder is never overwritten', { skip: process.platform === 'win32' }, () => {
  const dir = tmp();
  write(path.join(dir, 'real', 'SKILL.md'), 'mine');
  fs.mkdirSync(path.join(dir, 'skills'));
  fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'skills', 'my-skill'));
  write(path.join(dir, 'x.md'), SKILL);
  assert.throws(() => skills.existing(path.join(dir, 'skills'), skills.inspect(path.join(dir, 'x.md'))), skills.SkillError);
});

test('state: the effort Claude reports is kept', () => {
  const s = new State();
  s.handle(ev('PreToolUse', { tool_name: 'Read', tool_input: {}, model: 'claude-opus-5-6', effort: { level: 'max' } }));
  const [row] = s.view().sessions;
  assert.equal(row.model, 'Opus 5.6');
  assert.equal(row.effort, 'max');
});

test('stream: follows the recording of the Claude Code animation', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/ui/stream.js'), 'utf8');
  const Stream = new Function(`${source}; return Stream`)();
  const recorded = require('./fixtures/ultracode-recording.json'); // 23 steps x 3 rows x 9 columns
  let close = 0, total = 0;
  recorded.forEach((rows, i) => rows.forEach((cols, row) => cols.forEach((level, col) => {
    if (row === 2 && ![1, 2, 6, 7].includes(col)) return; // the logo's legs: the rest is empty
    total += 1;
    if (Math.abs(Stream.level(col, row, i) - level) <= 1) close += 1;
  })));
  assert.ok(close / total > 0.95, `${close}/${total}`);
  assert.equal(Stream.colour(0), 'rgb(175 135 255)');
  assert.equal(Stream.colour(8), 'rgb(239 231 255)');
});

test('platform: a cut-out window stays inside itself and keeps the stream', () => {
  const { shape } = require('../src/platform');
  const size = { width: 380, height: 900 };
  const hit = [{ x: 270, y: 800, width: 110, height: 100 }];
  assert.equal(shape({ hit, near: null, stream: null }, size).length, 1); // nothing else catches clicks
  const rects = shape({ hit, near: null, stream: { x: 40, y: 830, width: 368, height: 62 } }, size);
  for (const r of rects) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 380 && r.y + r.height <= 900, JSON.stringify(r));
  assert.deepEqual(rects[1], { x: 28, y: 818, width: 352, height: 82 });
});

test('petting: a quick wiggle counts, ordinary movement does not', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/ui/pet.js'), 'utf8');
  const detector = () => new Function(`${source}; return petDetector`)()();
  const run = (positions, every) => { const pet = detector(); return positions.map((x, i) => pet(x, i * every)).at(-1); };
  assert.equal(run([0, 30, 0, 30, 0, 30, 0], 70), true);
  assert.equal(run([0, 30, 60, 90, 120, 150, 180], 70), false); // passing over
  assert.equal(run([0, 30, 0, 30, 0, 30, 0], 500), false); // too slow
  assert.equal(run([0, 2, 0, 2, 0, 2, 0], 70), false); // a shaky hand
});
