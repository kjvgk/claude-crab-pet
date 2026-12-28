const $ = (id) => document.getElementById(id);
const crab = $('crab');
const actor = new Crab(crab);
const say = $('say');
const murmurs = $('murmurs');
const stack = $('stack');
const panel = $('panel');
const bubble = $('bubble');
const hatButton = $('hat');
const float = $('float');
const stream = $('stream');
hatButton.append(hatIcon());
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const NOTICE_MS = 20_000; // how long "finished" stays up
const ARM_MS = 500; // a new request ignores clicks this long, so it can't catch one meant for the last

let view = null;
let open = false;
let shownPermission = null;
let shownSkill = null;
let murmur = null; // his lines while he sits on the prompt box
let menuOpen = false; // the model list
let olderModels = false;
let near = false; // the pointer is by the crab
let dragging = false; // a file is over the window

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function button(label, className, onClick) {
  const node = el('button', className, label);
  node.addEventListener('click', onClick);
  return node;
}
const buttons = (...nodes) => {
  const row = el('div', 'buttons');
  row.append(...nodes);
  return row;
};

const PHRASES = {
  working: 'is working',
  question: 'has a question for you',
  attention: 'needs you in Claude',
  done: 'is finished',
  error: 'has stopped',
  idle: 'is idle',
};

function askBubble(p) {
  const accept = button('Accept', 'button accept', () => window.bridge.send('decide', p.id, true));
  const decline = button('Decline', 'button', () => window.bridge.send('decide', p.id, false));
  accept.disabled = decline.disabled = true;
  setTimeout(() => { accept.disabled = decline.disabled = false; }, ARM_MS);
  const nodes = [
    el('p', 'headline', `${p.project} needs your permission`),
    el('p', 'soft', p.title),
    el('pre', '', p.detail),
  ];
  if (p.cut) nodes.push(el('p', 'soft', 'This is only the start. Open Claude to read all of it.'));
  nodes.push(buttons(accept, decline));
  const more = p.waiting - 1;
  nodes.push(el('p', 'soft', more ? `${more} more waiting after this` : ''));
  nodes.at(-1).hidden = !more;
  return nodes;
}

function connectBubble() {
  return [
    el('p', 'headline', 'Let me watch Claude Code?'),
    el('p', 'soft', view.connectError || `I'll add my hooks and status line to ${view.settingsLabel}, keep a backup, and take them out when you quit.`),
    buttons(
      button('Connect', 'button accept', () => window.bridge.send('connect', true)),
      button('Not now', 'button', () => window.bridge.send('connect', false)),
    ),
  ];
}

function skillBubble(skill) {
  const answer = (action) => () => window.bridge.send('skill', action);
  if (skill.stage === 'confirm') {
    return [
      el('p', 'headline', skill.replace ? `Replace the skill “${skill.name}”?` : `Set up “${skill.name}”?`),
      el('p', 'soft clamp', skill.description),
      ...skill.risks.map((risk) => el('p', '', risk)),
      buttons(button(skill.replace ? 'Replace' : 'Set up', 'button accept', answer('install')), button('Cancel', 'button', answer('cancel'))),
    ];
  }
  if (skill.stage === 'done') {
    return [
      el('p', 'headline', `“${skill.name}” is set up`),
      el('p', 'soft', `Type /${skill.name} in Claude Code to use it.`),
      buttons(button('Undo', 'button', answer('undo')), button('OK', 'button', answer('cancel'))),
    ];
  }
  return [el('p', 'headline', skill.message), buttons(button('OK', 'button', answer('cancel')))];
}

// "4 min", once it is worth saying.
function lasted(since) {
  const minutes = Math.floor((Date.now() - since) / 60_000);
  return minutes < 1 ? '' : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

// His own words: the newest line, and the one before it dimmer.
function caption() {
  const node = el('div', 'caption');
  node.append(...view.look.log.map((line) => el('p', '', line)));
  return node;
}

function sessionRow(s) {
  const row = el('div', 'row');
  row.append(el('p', 'headline', `${s.project} ${PHRASES[s.status]}`));
  if (s.text) row.append(el('p', 'soft clamp', s.text));
  if (s.tasks && s.status === 'working') row.append(el('p', 'soft', `${s.tasks.done} of ${s.tasks.all} tasks done`));
  return row;
}

function renderBubble() {
  const p = view.permission;
  murmur = null;
  if (p) {
    // Leave an unchanged request alone, so its buttons and scroll position survive updates.
    if (shownPermission === p.id) {
      const note = bubble.lastElementChild;
      note.hidden = p.waiting < 2;
      note.textContent = `${p.waiting - 1} more waiting after this`;
    } else {
      bubble.replaceChildren(...askBubble(p));
    }
    shownPermission = p.id;
    shownSkill = null;
    bubble.className = 'card ask';
    bubble.hidden = false;
    return;
  }
  shownPermission = null;
  const drop = dragging ? [el('p', 'headline', 'Drop it on me'), el('p', 'soft', 'A SKILL.md file, or a skill folder.')] : null;
  if (drop || view.skill) {
    const about = JSON.stringify(drop ? 'drop' : view.skill);
    if (bubble.hidden || shownSkill !== about) { // an unchanged one keeps its buttons
      bubble.className = view.skill && !drop ? 'card ask' : 'card';
      bubble.replaceChildren(...(drop || skillBubble(view.skill)));
    }
    shownSkill = about;
    bubble.hidden = false;
    return;
  }
  shownSkill = null;
  if (view.connect === null || (view.connectError && !open)) {
    bubble.className = 'card ask';
    bubble.replaceChildren(...connectBubble());
    bubble.hidden = false;
    return;
  }
  let active = view.sessions.filter((s) => s.status !== 'idle'
    && (!['done', 'error'].includes(s.status) || Date.now() - s.at < NOTICE_MS)
    && !(view.options.focus && s.status === 'working'));
  const low = lowLimit();
  // On the prompt box his words go beside him, so the chat stays readable.
  murmur = view.perched && !open && active.length ? view.look.log : null;
  if (murmur) active = [];
  bubble.hidden = open || !(active.length || low);
  if (bubble.hidden) return; // keep the old words while it shrinks away
  bubble.className = 'card';
  bubble.replaceChildren(...(low ? [lowRow(low)] : []), ...active.slice(0, 3).map(sessionRow));
  if (active.length) bubble.append(caption());
}

// A plan limit that is nearly used up: said once at 80% and once at 95% of each window.
const warned = new Map();
function lowLimit() {
  for (const row of view.limits?.rows || []) {
    const mark = row.used >= 95 ? 95 : row.used >= 80 ? 80 : 0;
    if (!mark || (row.resetsAt && row.resetsAt < Date.now())) continue;
    const key = `${row.kind} ${row.label} ${mark} ${Math.round((row.resetsAt || 0) / 600_000)}`;
    if (!warned.has(key)) warned.set(key, Date.now());
    if (Date.now() - warned.get(key) < NOTICE_MS) return row;
  }
  return null;
}
function lowRow({ label, used, resetsAt }) {
  const row = el('div', 'row');
  row.append(el('p', 'headline', `${label}: ${Math.max(0, Math.round(100 - used))}% left`));
  if (resetsAt) row.append(el('p', 'soft', `Resets ${when(new Date(resetsAt))}`));
  return row;
}

const usd = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const when = (date) => {
  const sameDay = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(undefined, { ...(!sameDay && { weekday: 'short' }), hour: 'numeric', minute: '2-digit' });
};

function pair(left, right, className = '') {
  const row = el('div', `pair ${className}`);
  row.append(el('span', '', left), el('span', '', right));
  return row;
}

function limitRow({ label, used, resetsAt }) {
  const row = el('div', 'limit');
  const over = resetsAt && resetsAt < Date.now();
  const left = over ? 100 : Math.max(0, Math.round(100 - used));
  const meter = el('div', 'meter');
  const fill = el('i');
  fill.style.width = `${left}%`;
  meter.append(fill);
  row.append(pair(label, `${left}% left`), meter, el('p', 'soft', over ? 'Has reset since the last check' : resetsAt ? `Resets ${when(new Date(resetsAt))}` : 'Not started'));
  return row;
}

function footer() {
  const { connect, openAtLogin, api } = view;
  const { send } = window.bridge;
  const node = el('footer');
  node.append(button(connect ? 'Disconnect' : 'Connect to Claude Code', '', () => send('connect', !connect)));
  if (openAtLogin !== null) {
    node.append(button(openAtLogin ? "Don't start at sign-in" : 'Start at sign-in', '', () => send('login', !openAtLogin)));
  }
  node.append(button(api.configured ? 'Remove API key' : 'Paste Admin API key', '', () => send('api-key', !api.configured)));
  node.append(button('Quit', '', () => send('quit')));
  return node;
}

const NO_LIMITS = {
  checking: 'Checking…',
  signin: 'Sign in once so I can ask Claude Code for your limits. The desktop app does not share its sign-in.',
  api: 'You pay per use with an API key, so there is no plan limit.',
  missing: 'I could not find Claude Code on this computer.',
  unavailable: 'Claude Code did not report any plan limits. I will keep checking.',
};

const LEVELS = [[null, 'Default'], ['low', 'Low'], ['medium', 'Med'], ['high', 'High'], ['xhigh', 'XHigh'], ['max', 'Max']];

function option(node, role, checked) {
  node.setAttribute('role', role);
  node.setAttribute('aria-checked', checked);
  return node;
}

// The selector is built once and updated in place, so its switch and highlight can slide and the
// model list keeps its scroll position while Claude's progress re-draws the rest of the panel.
function buildPicker() {
  const picker = el('div');
  const note = el('p', 'soft', 'Connect to Claude Code to change these.');
  const controls = el('div');

  const row = el('div', 'field');
  const pick = button('', 'pick', () => { menuOpen = !menuOpen; render(true); });
  row.append(el('span', '', 'Model'), pick);

  const menu = el('div', 'menu');
  menu.setAttribute('role', 'menu');

  const levels = el('div', 'levels');
  levels.setAttribute('role', 'radiogroup');
  levels.setAttribute('aria-label', 'Effort');
  const buttonsByLevel = LEVELS.map(([id, label]) => {
    const node = option(button(label, '', () => window.bridge.send('choose', { effort: id })), 'radio', false);
    levels.append(node);
    return [id, node];
  });

  const ultra = option(button('', 'ultra', () => window.bridge.send('choose', { ultracode: !view.choice.ultracode })), 'switch', false);
  const sheen = el('canvas');
  sheen.setAttribute('aria-hidden', 'true');
  ultra.append(sheen, el('span', '', 'Ultracode'), el('i'));

  const running = el('p');
  controls.append(row, menu, levels, ultra, running, el('p', 'soft', 'Effort applies right away. Model and Ultracode apply to new sessions. The desktop app keeps its own model, so pick that one there.'));
  picker.append(el('h3', '', 'Model and effort'), note, controls);

  let listed = '';
  function fillMenu() {
    const { models, choice } = view;
    const signature = `${olderModels} ${choice.model}`;
    if (signature === listed) return;
    listed = signature;
    const item = (id, name, hint) => {
      const node = option(button(name, '', () => {
        menuOpen = false;
        window.bridge.send('choose', { model: id });
        render(true);
      }), 'menuitemradio', choice.model === id);
      if (hint) node.append(el('small', '', hint));
      return node;
    };
    const shown = models.filter((m) => olderModels || !m.older || m.id === choice.model);
    const { scrollTop } = menu;
    menu.replaceChildren(
      item(null, 'Default', 'your own setting'),
      ...shown.map((m) => item(m.id, m.name, m.note)),
      button(olderModels ? 'Hide older models' : 'Show older models', 'more', () => { olderModels = !olderModels; render(true); }),
    );
    menu.scrollTop = scrollTop;
  }

  picker.update = () => {
    note.hidden = Boolean(view.connect);
    controls.hidden = !view.connect;
    if (!view.connect) return;
    const { choice, models, sessions } = view;
    const model = models.find((m) => m.id === choice.model);
    const efforts = model ? model.efforts : ['low', 'medium', 'high', 'xhigh', 'max'];
    pick.textContent = model ? model.name : 'Default';
    pick.setAttribute('aria-expanded', menuOpen);
    menu.hidden = !menuOpen;
    if (menuOpen) fillMenu();
    for (const [id, node] of buttonsByLevel) {
      node.setAttribute('aria-checked', choice.effort === id);
      node.disabled = id !== null && !efforts.includes(id);
    }
    ultra.setAttribute('aria-checked', choice.ultracode);
    ultra.disabled = !efforts.includes('xhigh');
    const current = sessions.find((s) => s.model);
    running.hidden = !current;
    if (current) running.textContent = `Running now: ${current.model}${current.effort ? `, ${current.effort} effort` : ''}`;
  };
  return picker;
}

const head = el('div');
const picker = buildPicker();
const rest = el('div');
const extras = buildExtras();
panel.append(head, picker, rest, extras);

// Built once, like the selector, so the switches slide.
function buildExtras() {
  const node = el('div');
  const { send } = window.bridge;

  const level = el('p', 'pair');
  const levelName = el('span');
  const points = el('span', 'soft');
  level.append(levelName, points);
  const meter = el('div', 'meter');
  const fill = el('i');
  meter.append(fill);

  const toggles = [
    ['wander', 'Wander along the screen'], ['perch', 'Sit on the prompt box while the Claude app is in sight'], ['focus', 'Focus mode: only questions, errors and finished work'],
    ['sound', 'Chime when Claude needs you or finishes'], ['motion', 'Move even with system animations off'],
  ].map(([name, label]) => {
    const toggle = option(button('', 'toggle', () => send('option', name)), 'switch', false);
    toggle.append(el('span', '', label), el('i'));
    return [name, toggle];
  });
  const move = button('Move to the next screen', 'link', () => send('screen'));

  const about = el('p', 'soft');
  const steps = el('ol', 'soft');
  for (const step of ['In Claude, open your cloud environment’s settings.', 'Paste into Setup script.', '', 'Save, then start a new cloud session.']) steps.append(el('li', '', step));
  const copy = button('', 'button', () => { copied = true; send('cloud', 'copy'); render(true); });
  const stop = button('Stop following', 'button', () => { copied = false; send('cloud', 'stop'); });
  let copied = false;
  const cloudButtons = buttons(copy, stop);

  node.append(el('h3', '', 'Crab'), level, meter, ...toggles.map(([, toggle]) => toggle), move,
    el('h3', '', 'Cloud sessions'), about, steps, cloudButtons);

  node.update = () => {
    const { n, points: have, from, to } = view.level;
    levelName.textContent = `Level ${n}`;
    points.textContent = `${to - have} points to level ${n + 1}`;
    fill.style.width = `${Math.round(100 * (have - from) / (to - from))}%`;
    for (const [name, toggle] of toggles) toggle.setAttribute('aria-checked', view.options[name]);
    toggles[0][1].hidden = !view.options.canWander;
    toggles[1][1].hidden = !view.options.canPerch;
    toggles[4][1].hidden = !calm.matches;
    move.hidden = view.screens < 2;
    const { on, heard, host } = view.cloud;
    about.textContent = !on
      ? `They run on Anthropic’s servers, so I need a small script there. It sends me encrypted notes through ${host}: the project’s name and what Claude is doing, never your code or messages.`
      : heard ? `Last heard ${when(new Date(heard))}. Answer their questions in Claude.` : 'Nothing heard yet.';
    steps.hidden = !(on && (copied || !heard));
    steps.children[2].textContent = `Under Network access, add ${host} to the allowed domains.`;
    copy.textContent = on ? (copied ? 'Copied. Copy again' : 'Copy setup script') : 'Follow cloud sessions';
    stop.hidden = !on;
  };
  return node;
}

function renderPanel() {
  // A question gets all the room, then the panel returns.
  panel.hidden = !open || Boolean(view.permission) || view.skill?.stage === 'confirm' || dragging;
  if (panel.hidden) return;
  const current = view.sessions.find((s) => s.model);
  head.replaceChildren(
    el('h2', '', current ? current.model : 'No model in use yet'),
    el('p', 'soft', current ? `Model in ${current.project}` : view.cloud.on ? 'Waiting for a local or cloud session to do something.' : 'I follow sessions that run on this computer. To follow cloud ones too, see “Cloud sessions” below.'),
  );
  picker.update();

  const nodes = [el('h3', '', 'Usage left')];
  const limits = view.limits;
  if (limits?.rows.length) {
    nodes.push(...limits.rows.map(limitRow), el('p', 'soft', `Checked ${when(new Date(limits.seenAt))}`));
  } else {
    nodes.push(el('p', 'soft', view.connect ? NO_LIMITS[view.account] || NO_LIMITS.unavailable : 'Connect to Claude Code to see this.'));
  }
  if (view.connect && view.account === 'signin') {
    nodes.push(buttons(button('Sign in', 'button', () => window.bridge.send('signin'))));
  }

  const s = view.spend;
  nodes.push(el('h3', '', 'Money spent'));
  nodes.push(pair('Today', usd(s.today)), pair('This month', usd(s.month)), pair('Total', usd(s.total), 'total'));
  const since = s.since && new Date(`${s.since}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  nodes.push(el('p', 'soft', `Claude Code at API prices${since ? ` since ${since}` : ''}. On a subscription you pay your plan price instead.`));
  if (s.unpriced) nodes.push(el('p', 'soft', `${s.unpriced} replies left out: no price known for their model.`));

  const credits = limits?.credits;
  if (credits) {
    const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: credits.currency });
    nodes.push(pair('Usage credits this month', money(credits.used) + (credits.limit == null ? '' : ` of ${money(credits.limit)}`)));
  }
  if (view.api.configured) nodes.push(pair('API organization this month', view.api.month == null ? '…' : usd(view.api.month)));
  if (view.api.error) nodes.push(el('p', 'soft', view.api.error));

  if (view.sessions.length) {
    nodes.push(el('h3', '', 'Projects'));
    nodes.push(...view.sessions.slice(0, 6).map((x) => {
      const status = PHRASES[x.status].replace(/^(is|has) /, '').replace(/^./, (c) => c.toUpperCase());
      const time = ['working', 'question', 'attention'].includes(x.status) ? lasted(x.since) : '';
      const row = pair(x.cloud ? `${x.project} (cloud)` : x.project, time ? `${status}, ${time}` : status, 'session');
      row.firstElementChild.prepend(el('i', `dot ${x.status}`));
      return row;
    }));
  }

  const { scrollTop } = panel;
  rest.replaceChildren(...nodes);
  extras.update();
  extras.querySelector('footer')?.remove();
  extras.append(footer());
  panel.scrollTop = scrollTop;
}

// A progress update must not swap a button out between mouse down and mouse up, which would lose the click.
let pressed = false;
addEventListener('pointerdown', () => { pressed = true; }, true);
const release = () => { if (pressed) setTimeout(() => { pressed = false; render(); }); };
addEventListener('pointerup', release, true);
addEventListener('pointermove', (e) => { if (!e.buttons) release(); }, true); // released outside the window

function render(force) {
  if (!view || (pressed && force !== true)) return;
  renderPanel();
  renderBubble();
  crab.classList.toggle('smile', open || dragging || giggling || petted || view.skill?.stage === 'done');
  crab.classList.toggle('giggle', giggling);
  crab.classList.toggle('hungry', dragging);
  crab.classList.toggle('bare', !view.hat);
  actor.zone?.setAttribute('aria-expanded', open);
  document.documentElement.classList.toggle('move', view.options.motion);
  document.documentElement.classList.toggle('perched', view.perched);
  setFlowing(Boolean(view.connect && view.choice.ultracode));
  drawCrab();
  chime();
  hatButton.classList.toggle('shown', near || open);
  hatButton.classList.toggle('bare-head', !view.hat);
  hatButton.title = view.hat ? 'Take the hat off' : 'Put the hat on';
  hatButton.setAttribute('aria-label', hatButton.title);
  fillButton(performance.now()); // drawn at once, so the button never flashes empty
  follow();
}

// Cards point at his spot on the right, so he comes home while one needs an answer. While he springs back
// from a click he is left alone: a new drawing would cut that short.
let busyUntil = 0;
function drawCrab() {
  const wait = busyUntil - performance.now();
  if (actor.shown && dragging) return; // he waits where he is
  if (actor.shown && (wait > 0 || pressedAt)) { setTimeout(render, Math.max(50, wait)); return; }
  const home = open || Boolean(view.permission || view.skill) || flowing || view.connect === null || !view.options.wander;
  actor.draw(view.look, { home, move: view.options.motion, lights: view.options.wander && !flowing && !view.perched });
  actor.zone.setAttribute('role', 'button');
  actor.zone.setAttribute('aria-label', `Claude Crab: ${view.look.meaning}`);
}

let heard = null; // what the last chime was about
function chime() {
  const [first] = view.sessions;
  const now = view.permission ? `ask ${view.permission.id}` : first && `${first.status} ${first.id}`;
  const before = heard;
  heard = now;
  if (!view.options.sound || before === null || now === before || !now) return;
  const kind = now.split(' ')[0];
  const tune = { ask: 'ask', question: 'ask', attention: 'ask', done: 'done', error: 'error' }[kind];
  if (tune) Sound.play(tune);
}

// A click opens the panel. Pressing longer is petting: he purrs, and thanks you when you let go.
const HOLD_MS = 450;
let pressedAt = 0;
let petted = false;
let sayUntil = 0;
crab.addEventListener('pointerdown', () => { pressedAt = performance.now(); });
addEventListener('pointerup', (e) => {
  if (!pressedAt) return;
  const held = performance.now() - pressedAt;
  pressedAt = 0;
  busyUntil = performance.now() + 950;
  if (held >= HOLD_MS) return thank();
  if (!e.composedPath().includes(crab)) return;
  open = !open;
  menuOpen = false;
  if (open) window.bridge.send('opened');
  setTimeout(render, 0, true);
}, true);
addEventListener('pointercancel', () => { pressedAt = 0; });

function thank() {
  const { petLines } = view;
  speak(petLines[Math.floor(Math.random() * petLines.length)]);
  petted = true;
  render(true);
  setTimeout(() => { petted = false; render(true); }, 1400);
}

// Words beside him: a thank-you, or what he is doing while the pointer is on him.
function speak(line) {
  say.textContent = line;
  sayUntil = performance.now() + 2400;
}
hatButton.addEventListener('click', () => window.bridge.send('hat'));

// A wiggle over the crab makes him giggle until a moment after it stops.
const pet = petDetector();
let giggling = false;
let giggleTimer;
const setGiggling = (on) => {
  giggling = on;
  if (on) speak(view.petLines[Math.floor(Math.random() * view.petLines.length)]);
  render(true);
};
crab.addEventListener('mousemove', (e) => {
  if (!pet(e.screenX, performance.now())) return;
  clearTimeout(giggleTimer);
  giggleTimer = setTimeout(setGiggling, 700, false);
  if (!giggling) setGiggling(true);
});

// The ultracode stream. It only animates while it is showing. It moves even with system animations off:
// it is something the user switches on here.
let flowing = false;
let frame = null;

// The gradient on the Ultracode button, in step with the stream under the crab.
function fillButton(now) {
  const sheen = panel.querySelector('.ultra[aria-checked="true"] canvas');
  if (sheen) Stream.fill(sheen, now);
}

function flow(now) {
  Stream.draw(stream, now);
  fillButton(now);
  const { x, y, tilt } = Stream.ride(now);
  float.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${tilt.toFixed(2)}deg)`;
  frame = requestAnimationFrame(flow);
}

function setFlowing(on) {
  if (on === flowing) return;
  flowing = on;
  stream.classList.toggle('flowing', on);
  if (on) {
    frame = requestAnimationFrame(flow);
  } else {
    cancelAnimationFrame(frame);
    // Drift back to rest instead of snapping.
    if (float.style.transform && !calm.matches) float.animate([{ transform: float.style.transform }, { transform: 'none' }], { duration: 600, easing: 'ease-out' });
    float.style.transform = '';
  }
}

// Tell the main process where the crab and cards are: everything else stays click-through.
const box = (node, pad = 0) => {
  const r = node.getBoundingClientRect();
  return { x: r.x - pad, y: r.y - pad, width: r.width + 2 * pad, height: r.height + 2 * pad };
};
let sent = '';
function sendRegions(crabBox) {
  const solid = [...document.querySelectorAll('.card:not([hidden])')].map((node) => box(node));
  solid.push(crabBox);
  if (hatButton.classList.contains('shown')) solid.push(box(hatButton, 4));
  const around = (pad) => ({ x: crabBox.x - pad, y: crabBox.y - pad, width: crabBox.width + 2 * pad, height: crabBox.height + 2 * pad });
  // Near: the crab and the spot beside him where the hat button appears. Sight: where his eyes follow the pointer.
  const near = { x: crabBox.x - 36, y: crabBox.y, width: crabBox.width + 36, height: crabBox.height };
  const next = { hit: solid, near, sight: around(260), stream: flowing ? box(stream) : null };
  const text = JSON.stringify(next, (_, v) => (typeof v === 'number' ? Math.round(v) : v));
  if (text !== sent) window.bridge.send('regions', JSON.parse(text));
  sent = text;
}

// He walks, so his click area, the hat button and his words walk with him.
function follow() {
  if (!actor.zone) return;
  const r = actor.box();
  const dock = $('dock').getBoundingClientRect();
  hatButton.style.top = view.perched ? '-6px' : '';
  sendRegions({ x: r.x - 6, y: r.y - 6, width: r.width + 12, height: r.height + 12 });
  hatButton.style.left = `${Math.max(0, r.x - dock.x - 30)}px`;
  const right = r.x + r.width / 2 > innerWidth / 2;
  const over = pointer?.over && !open && !dragging && !flowing;
  if (performance.now() > sayUntil && over) say.textContent = view.look.meaning;
  say.hidden = !(over || performance.now() < sayUntil);
  say.style.left = right ? 'auto' : `${r.right - dock.x + 6}px`;
  say.style.right = right ? `${dock.right - r.x + (hatButton.classList.contains('shown') ? 38 : 6)}px` : 'auto';
  murmurs.hidden = !murmur || !say.hidden;
  if (murmur && murmurs.dataset.lines !== murmur.join('\n')) {
    murmurs.dataset.lines = murmur.join('\n');
    murmurs.replaceChildren(...murmur.map((line) => el('p', '', line)));
  }
  stack.classList.toggle('tail', actor.position() > 0.96);
}
addEventListener('transitionend', follow);
setInterval(follow, 100);

let pointer = null;
function pointerAt(next) {
  pointer = next;
  const box = actor.zone && actor.box();
  actor.lookAt(box && Math.hypot(next.x - box.x - box.width / 2, next.y - box.y - box.height / 2) < 320 ? next : null);
  if (next.near === near) return;
  near = next.near;
  render();
}
window.bridge.onPointer(pointerAt);
// Wayland: the main process cannot follow the pointer, but the cut-out window gets ordinary mouse events.
const inWindow = (e) => {
  if (!view || view.options.canWander) return;
  const r = actor.box();
  const inside = (pad) => e.clientX > r.x - pad && e.clientX < r.right + 6 && e.clientY > r.y - 6;
  pointerAt({ x: e.clientX, y: e.clientY, near: inside(36), over: inside(6) });
};
addEventListener('mousemove', inWindow);
document.documentElement.addEventListener('mouseleave', () => { if (view && !view.options.canWander) pointerAt({ x: -999, y: -999, near: false, over: false }); });

// Dropping a skill. The page itself must never open the file.
let dragDepth = 0;
const hasFile = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragenter', (e) => {
  e.preventDefault();
  if (!hasFile(e)) return;
  dragDepth += 1;
  if (!dragging) { dragging = true; render(true); }
});
addEventListener('dragover', (e) => {
  e.preventDefault();
  if (hasFile(e)) e.dataTransfer.dropEffect = 'copy';
});
const endDrag = () => { dragDepth = 0; dragging = false; render(true); };
addEventListener('dragleave', () => {
  dragDepth -= 1;
  if (dragging && dragDepth <= 0) endDrag();
});
addEventListener('drop', (e) => {
  e.preventDefault();
  const [file] = e.dataTransfer?.files || [];
  if (file) window.bridge.drop(file);
  endDrag();
});

window.bridge.onView((next) => { view = next; render(); });
setInterval(render, 5000); // lets "finished" bubbles expire
