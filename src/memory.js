// What the crab remembers between runs: a few counters per project, and his level.
// Projects are kept under a short hash; no paths, names or prompts are stored.
const fs = require('node:fs');
const { PROFILE, trait, greeting } = require('./moods');

const MAX_PROJECTS = 200;
const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : 0);
const POINTS = { turns: 10, edits: 2, green: 5, fixes: 15 };

// Level 2 at 100 points, 3 at 400, 4 at 900...
function level(points) {
  const n = Math.floor(Math.sqrt(points / 100)) + 1;
  return { n, points, from: 100 * (n - 1) ** 2, to: 100 * n ** 2 };
}

class Memory {
  constructor(file, on = true) {
    this.file = file;
    this.on = on;
    this.points = 0;
    this.projects = {};
    if (!on) return;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.points = count(saved.points);
      for (const [key, p] of Object.entries(saved.projects || {})) {
        if (key.startsWith('p:') && p) this.projects[key] = { sessions: count(p.sessions), lastAt: count(p.lastAt), green: count(p.green), red: count(p.red), edits: count(p.edits), lastTrait: p.lastTrait };
      }
    } catch { /* first run */ }
  }

  welcome(session, now = Date.now()) {
    return greeting(this.projects[session.key], now);
  }

  // Adds what a session did since its last finished turn. Returns the new level when he went up.
  finish(session, now = Date.now()) {
    if (!this.on) return null;
    const p = session.crab.profile;
    const seen = session.counted || PROFILE;
    const more = (k) => Math.max(0, p[k] - seen[k]);
    const old = this.projects[session.key] || { sessions: 0, green: 0, red: 0, edits: 0 };
    this.projects[session.key] = {
      sessions: old.sessions + (session.counted ? 0 : 1), lastAt: now, lastTrait: trait(p) || old.lastTrait,
      green: old.green + more('green'), red: old.red + more('red'), edits: old.edits + more('edits'),
    };
    const before = level(this.points).n;
    this.points += POINTS.turns + POINTS.edits * more('edits') + POINTS.green * more('green') + POINTS.fixes * more('fixes');
    session.counted = { ...p };
    const keys = Object.keys(this.projects);
    if (keys.length > MAX_PROJECTS) delete this.projects[keys.sort((a, b) => this.projects[a].lastAt - this.projects[b].lastAt)[0]];
    this.save();
    const after = level(this.points);
    return after.n > before ? after.n : null;
  }

  save() {
    try {
      fs.writeFileSync(`${this.file}.tmp`, JSON.stringify({ points: this.points, projects: this.projects }), { mode: 0o600 });
      fs.renameSync(`${this.file}.tmp`, this.file);
    } catch (err) { console.error('Could not save memory:', err.message); }
  }

  view() { return level(this.points); }
}

module.exports = { Memory, level };
