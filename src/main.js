const { app, BrowserWindow, clipboard, ipcMain, safeStorage, screen, session } = require('electron');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { State } = require('./state');
const { MODELS, NOTHING, normalise } = require('./choice');
const skills = require('./skills');
const { Spend } = require('./spend');
const { createServer, listen } = require('./server');
const { install, uninstall } = require('./settings');
const { fetchUsage, signIn, fetchApiCost } = require('./account');
const { statusCommand, runOriginal, defaultText } = require('./statusline');
const platform = require('./platform');
const { Stage } = require('./stage');
const { PET_LINES } = require('./moods');
const { Memory } = require('./memory');
const { Transcripts } = require('./transcripts');
const cloud = require('./cloud');
const perch = require('./perch');

const WIDTH = 640; // the crab's stage; the cards keep to the right of it
const HEIGHT = 900;
const NOTICE_MS = 15_000; // how long a finished skill notice stays
const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const settingsFile = path.join(claudeDir, 'settings.json');
const settingsLabel = settingsFile.replace(os.homedir(), '~');

if (process.env.CLAUDE_CRAB_DATA) app.setPath('userData', process.env.CLAUDE_CRAB_DATA);
if (platform.forceX11(app)) app.exit();
if (!app.requestSingleInstanceLock()) app.exit();
platform.fixPath();

const dataDir = app.getPath('userData');
const configFile = path.join(dataDir, 'config.json');
// connect: null until the user has answered the first-run question
let config = { connect: null, port: 47615, token: randomBytes(24).toString('hex'), statusLine: null, limits: null, apiKey: null, choice: NOTHING, applied: {}, hat: true,
  wander: true, perch: true, sound: false, focus: false, motion: false, display: null, cloud: null };
let connectError = null;
let account = 'checking'; // see fetchUsage()
let api = { month: null, error: null };
let win;

const state = new State();
const spend = new Spend(path.join(claudeDir, 'projects'), path.join(dataDir, 'spend.json'));
const server = createServer({
  state,
  getToken: () => config.token,
  statusText: (event) => (config.statusLine?.command ? runOriginal(config.statusLine.command, event) : defaultText(event)),
});

const stage = new Stage({ force: process.env.CRAB_SEASON });
const memory = new Memory(path.join(dataDir, 'memory.json'), process.env.CRAB_MEMORY !== 'off');
const transcripts = new Transcripts(path.join(claudeDir, 'projects'), (event) => state.handle(event));
let cloudHeard = null;
let stopCloud = null;

function act() {
  const changed = stage.update(state.actor());
  if (changed) push();
}
state.on('session', (session) => {
  const line = memory.welcome(session);
  if (line) setTimeout(() => { stage.say(line); push(); }, 50); // once his look for it is up
});
state.on('turn', (session) => {
  const level = memory.finish(session);
  act();
  if (level) stage.say(`Level ${level}! This shell is getting snug.`);
});

function followCloud() {
  stopCloud?.();
  stopCloud = config.cloud && cloud.follow(config.cloud, (event) => {
    cloudHeard = Date.now();
    state.handle(event);
    push();
  });
}

function loadConfig() {
  fs.mkdirSync(dataDir, { recursive: true });
  try { config = { ...config, ...JSON.parse(fs.readFileSync(configFile, 'utf8')) }; } catch { /* first run */ }
}
const saveConfig = () => fs.writeFileSync(configFile, JSON.stringify(config, null, 2), { mode: 0o600 });

function connect() {
  connectError = null;
  try {
    const replaced = install(settingsFile, {
      port: config.port,
      token: config.token,
      originalStatusLine: config.statusLine,
      statusCommand: statusCommand({ ...config, dataDir }),
      choice: config.choice,
      applied: config.applied,
    });
    Object.assign(config, replaced, { connect: true });
  } catch (err) {
    connectError = err instanceof SyntaxError
      ? `${settingsLabel} is not valid JSON. Fix it, then connect again.`
      : `Could not update ${settingsLabel}: ${err.message}`;
  }
  saveConfig();
}

function disconnect() {
  try {
    uninstall(settingsFile, config.statusLine, config.applied);
    config.applied = {};
  } catch (err) { console.error('Could not remove hooks:', err.message); }
}

let pushTimer;
function push() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('view', {
      ...state.view(),
      spend: spend.totals(),
      account,
      api: { ...api, configured: Boolean(config.apiKey) },
      connect: config.connect,
      connectError,
      settingsLabel,
      choice: config.choice,
      models: MODELS,
      hat: config.hat,
      look: stage.view(),
      petLines: PET_LINES,
      level: memory.view(),
      perched: Boolean(seat),
      options: { perch: config.perch, canPerch: perch.SUPPORTED, wander: config.wander && !platform.WAYLAND, canWander: !platform.WAYLAND, sound: config.sound, focus: config.focus, motion: config.motion },
      screens: screen.getAllDisplays().length,
      cloud: { on: Boolean(config.cloud), heard: cloudHeard, host: new URL(cloud.RELAY).hostname },
      skill: skillNotice,
      openAtLogin: app.isPackaged ? platform.opensAtLogin(app) : null,
    });
  }, 30);
}

const rescan = () => spend.scan().then(push, (err) => console.error('Could not read spend:', err.message));

let usageAt = 0;
async function refreshUsage(maxAge) {
  if (!config.connect || Date.now() - usageAt < maxAge) return;
  usageAt = Date.now();
  const usage = await fetchUsage(dataDir);
  account = usage.status;
  if (usage.status === 'ok') state.setLimits(usage.rows, usage.credits);
  push();
}

let apiAt = 0;
async function refreshApi(maxAge) {
  if (!config.apiKey || Date.now() - apiAt < maxAge) return;
  apiAt = Date.now();
  try {
    const { result: key } = await safeStorage.decryptStringAsync(Buffer.from(config.apiKey, 'base64'));
    api = { month: await fetchApiCost(key), error: null };
  } catch (err) {
    api = { ...api, error: err.message };
  }
  push();
}

// The crab's window never takes the keyboard, so the key comes from the clipboard.
async function addApiKey() {
  const key = (await clipboard.readText()).trim();
  if (!/^sk-ant-[\w-]+$/.test(key)) {
    api = { month: null, error: 'Copy an Admin API key first, then press this again.' };
  } else if (!await safeStorage.isAsyncEncryptionAvailable()) {
    api = { month: null, error: 'This computer cannot store the key encrypted, so I did not save it.' };
  } else {
    config.apiKey = (await safeStorage.encryptStringAsync(key)).toString('base64');
    saveConfig();
    clipboard.clear();
    api = { month: null, error: null };
    apiAt = 0;
    refreshApi(0);
  }
  push();
}

function removeApiKey() {
  config.apiKey = null;
  api = { month: null, error: null };
  saveConfig();
  push();
}

const MINUTE = 60_000;

function spot() {
  if (seat) {
    const area = screen.getDisplayMatching(seat).workArea;
    const width = Math.round(Math.min(WIDTH, seat.width));
    const bottom = Math.round(seat.y);
    const height = Math.min(HEIGHT, bottom - area.y);
    return { x: Math.round(seat.x + seat.width) - width, y: bottom - height, width, height };
  }
  const display = screen.getAllDisplays().find((d) => d.id === config.display) || screen.getPrimaryDisplay();
  const area = display.workArea;
  const height = Math.min(HEIGHT, area.height);
  const width = Math.min(WIDTH, area.width);
  return { x: area.x + area.width - width, y: area.y + area.height - height, width, height };
}

let moving = null;
function place(smooth) {
  if (!win || win.isDestroyed()) return;
  clearInterval(moving);
  const to = spot();
  const from = win.getBounds();
  if (smooth !== true) { win.setBounds(to); return; }
  // Keep the size he arrives with and slide his feet over, so nothing is redrawn on the way.
  const start = Date.now();
  const dx = from.x + from.width - to.x - to.width;
  const dy = from.y + from.height - to.y - to.height;
  moving = setInterval(() => {
    const t = Math.min(1, (Date.now() - start) / 420);
    const left = (1 - t) ** 3;
    if (win.isDestroyed()) return clearInterval(moving);
    win.setBounds({ ...to, x: Math.round(to.x + dx * left), y: Math.round(to.y + dy * left) });
    if (t === 1) clearInterval(moving);
  }, 16);
}

// The Claude desktop app's prompt box, while it is in sight and he may sit on it.
let seat = null;
let stopPerch = null;
let seatTimer;
const toPoints = process.platform === 'win32' ? (r) => screen.screenToDipRect(null, r) : undefined;
function onReport(report) {
  const next = perch.boxFrom(report, toPoints);
  clearTimeout(seatTimer);
  if (seat && next) { // the app was moved, or the box grew: stay on it
    if (['x', 'y', 'width'].every((k) => Math.abs(seat[k] - next[k]) < 1)) return;
    seat = next;
    place();
    return;
  }
  if (!seat && !next) return;
  // Wait a moment before going anywhere, in case a window is only passing by.
  seatTimer = setTimeout(() => { seat = next; place(true); push(); }, 350);
}
function followApp() {
  stopPerch?.();
  stopPerch = null;
  if (config.perch) stopPerch = perch.watch(dataDir, onReport);
  else onReport({});
}

function createWindow() {
  win = new BrowserWindow({
    width: WIDTH, height: HEIGHT,
    show: false, frame: false, transparent: true, resizable: false, movable: false, hasShadow: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
    focusable: false, // clicks work, but the crab never takes the keyboard from what you are typing in
    acceptFirstMouse: true, ...(process.platform === 'darwin' && { type: 'panel' }), // macOS: stays over full-screen apps
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, backgroundThrottling: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  const onTop = () => win.setAlwaysOnTop(true, 'screen-saver');
  onTop();
  win.on('always-on-top-changed', (_, isOnTop) => { if (!isOnTop) onTop(); });
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!platform.WAYLAND) win.setIgnoreMouseEvents(true); // until the pointer reaches something, see watchPointer()
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.on('did-finish-load', push);
  win.once('ready-to-show', () => { place(); win.showInactive(); followApp(); });
  for (const event of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(event, () => place());
}

// The window is mostly empty space. Watching the pointer (rather than relying on forwarded mouse
// events) also works while a file is being dragged over, which is how skills are dropped.
let regions = { hit: [], near: null, sight: null };
let pointer = { over: false, near: false, x: 0, y: 0 };
const inside = (r, x, y) => r && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;

function watchPointer() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  const cursor = screen.getCursorScreenPoint();
  const bounds = win.getContentBounds();
  const x = cursor.x - bounds.x;
  const y = cursor.y - bounds.y;
  const next = { over: regions.hit.some((r) => inside(r, x, y)), near: inside(regions.near, x, y), x, y };
  if (next.over !== pointer.over) win.setIgnoreMouseEvents(!next.over);
  // His eyes follow the pointer while it is around.
  const moved = (next.x !== pointer.x || next.y !== pointer.y) && inside(regions.sight, x, y);
  if (next.over !== pointer.over || next.near !== pointer.near || moved || inside(regions.sight, pointer.x, pointer.y) !== inside(regions.sight, x, y)) win.webContents.send('pointer', next);
  pointer = next;
}

const rect = (r) => r && { x: Number(r.x), y: Number(r.y), width: Number(r.width), height: Number(r.height) };
ipcMain.on('regions', (_, next) => {
  regions = { hit: (next?.hit || []).slice(0, 20).map(rect), near: rect(next?.near), sight: rect(next?.sight), stream: rect(next?.stream) };
  // Wayland does not say where the pointer is, so there the window is cut to what it shows.
  if (platform.WAYLAND && win && !win.isDestroyed()) win.setShape(platform.shape(regions, win.getContentBounds()));
});

ipcMain.on('choose', (_, patch) => {
  if (!config.connect) return;
  config.choice = normalise({ ...config.choice, ...patch });
  connect(); // writes it into Claude Code's settings
  push();
});
ipcMain.on('hat', () => { config.hat = !config.hat; saveConfig(); push(); });
ipcMain.on('option', (_, name) => {
  if (!['wander', 'perch', 'sound', 'focus', 'motion'].includes(name)) return;
  config[name] = !config[name];
  if (name === 'perch') followApp();
  saveConfig();
  push();
});
ipcMain.on('screen', () => {
  const all = screen.getAllDisplays();
  const now = all.findIndex((d) => d.id === screen.getDisplayMatching(win.getBounds()).id);
  config.display = all[(now + 1) % all.length].id;
  saveConfig();
  place();
});
ipcMain.on('cloud', (_, action) => {
  if (action === 'copy') {
    config.cloud ??= cloud.newLink();
    clipboard.writeText(cloud.setupScript(config.cloud));
  } else if (action === 'stop') {
    config.cloud = null;
    cloudHeard = null;
    for (const s of [...state.sessions.values()]) if (s.cloud) state.handle({ session_id: s.id, hook_event_name: 'SessionEnd' });
  }
  saveConfig();
  followCloud();
  push();
});

// A dropped skill: { stage: 'confirm' | 'done' | 'error', ... } while the bubble shows.
let skillNotice = null;
let pending = null; // the skill waiting for a yes
let undo = null;
let noticeTimer;
const skillsDir = path.join(claudeDir, 'skills');

function notice(next) {
  clearTimeout(noticeTimer);
  skillNotice = next;
  if (next && next.stage !== 'confirm') noticeTimer = setTimeout(() => notice(null), NOTICE_MS);
  push();
}

const failed = (err) => notice({
  stage: 'error',
  message: err instanceof skills.SkillError ? err.message : `Could not set up the skill: ${err.message}`,
});

function setUp(skill) {
  undo = skills.install(skillsDir, skill, path.join(dataDir, 'skill-backups'));
  notice({ stage: 'done', name: skill.name });
}

ipcMain.on('drop', (_, file) => {
  pending = null;
  try {
    const skill = skills.inspect(String(file));
    const found = skills.existing(skillsDir, skill);
    if (found === 'same') return notice({ stage: 'error', message: `${skill.name} is already set up.` });
    if (found === 'different' || skill.risks.length) {
      pending = skill;
      return notice({
        stage: 'confirm', name: skill.name, description: skill.description, risks: skill.risks, replace: found === 'different',
      });
    }
    setUp(skill);
  } catch (err) {
    failed(err);
  }
});

ipcMain.on('skill', (_, action) => {
  try {
    if (action === 'install' && pending) return setUp(pending);
    if (action === 'undo' && undo) undo();
    pending = null;
    undo = null;
    notice(null);
  } catch (err) {
    failed(err);
  }
});
ipcMain.on('decide', (_, id, allow) => state.decide(id, allow));
ipcMain.on('opened', () => { rescan(); refreshUsage(MINUTE); refreshApi(5 * MINUTE); });
ipcMain.on('signin', () => {
  signIn();
  // Look again while the user finishes in the browser.
  for (const seconds of [20, 45, 90, 180]) setTimeout(() => { if (account !== 'ok') refreshUsage(0); }, seconds * 1000);
});
ipcMain.on('api-key', (_, add) => {
  if (!add) return removeApiKey();
  addApiKey().catch((err) => { api = { month: null, error: `Could not save the key: ${err.message}` }; push(); });
});
ipcMain.on('connect', (_, yes) => {
  if (yes) {
    connect();
    refreshUsage(0);
  } else {
    state.dropPermissions();
    disconnect();
    config.connect = false;
    saveConfig();
  }
  push();
});
ipcMain.on('login', (_, openAtLogin) => { platform.setOpenAtLogin(app, openAtLogin); push(); });
ipcMain.on('quit', () => app.quit());

app.whenReady().then(async () => {
  loadConfig();
  config.port = await listen(server, config.port);
  if (config.limits?.rows) state.limits = config.limits;
  if (config.connect) connect();
  else saveConfig();
  stage.update(state.actor());
  state.on('change', () => { act(); push(); });
  setInterval(act, 1000); // scenes, dozing and results that expire change with no event
  setInterval(() => { if (config.connect) transcripts.poll(); }, 1500);
  followCloud();
  session.defaultSession.setSpellCheckerLanguages([]); // no dictionary downloads; nothing here is typed
  app.dock?.hide(); // macOS: a widget, not an app in the Dock
  createWindow();
  if (!platform.WAYLAND) setInterval(watchPointer, 40);
  rescan();
  refreshUsage(0);
  refreshApi(0);
  setInterval(() => { rescan(); refreshUsage(5 * MINUTE); refreshApi(30 * MINUTE); }, MINUTE);
}).catch((err) => {
  console.error(err);
  app.exit(1);
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  stopCloud?.();
  stopPerch?.();
  state.dropPermissions(); // hand open requests back to Claude
  if (config.connect) disconnect();
  config.limits = state.limits;
  saveConfig();
});
