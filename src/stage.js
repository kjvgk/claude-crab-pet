// Which look the crab wears and when it may change. The rules follow Crab Buddy 0.13.0 (MIT, see THIRD_PARTY.md):
// a look holds a while before the next mood replaces it, and results that matter cut straight in.
const {
  PROFILE, MEANING, LINES, shown, take, takes, season, pickLine, lineFitsScene, trait, traitLine, tally,
} = require('./moods');

const DWELL = 8_000;
const CUT = new Set(['debug', 'dizzy', 'testf', 'testp', 'fixed', 'done', 'ask', 'comp']);
const RESTING = new Set(['idle', 'doze', 'night']); // work wakes him at once

class Stage {
  look = null; // { mood, take, at, seed, log, season, year, trait, n, session }

  constructor({ force } = {}) { this.force = force; } // a season to show whatever the date

  // Returns whether the look changed.
  update({ crab, session }, now = Date.now()) {
    const was = this.look;
    const mood = shown(crab, now);
    const s = season(now, this.force);
    const date = new Date(now);
    const year = date.getFullYear() + (date.getMonth() === 11 && date.getDate() === 31 ? 1 : 0);
    const n = { subs: crab.n.subs, files: crab.n.files.length };
    const base = { season: s, year, trait: trait(crab.profile ?? PROFILE), n, session: session?.id };

    if (was && s === was.season && mood !== was.mood && now - was.at < DWELL && !CUT.has(mood) && !RESTING.has(was.mood)) return false;
    if (was && s === was.season && mood === was.mood) {
      const t = take({ ...crab, lastActive: was.seed }, now, mood, s);
      const counted = (mood === 'sub' && n.subs !== was.n.subs) || (mood === 'build' && n.files !== was.n.files);
      if (t === was.take && !counted) return false;
      if (t !== was.take && now - was.at < DWELL) return false;
      const log = t !== was.take && takes(mood, s) > takes(mood) ? this.scroll(pickLine(mood, now, s, t), mood, s, t) : was.log;
      this.look = { ...was, ...base, take: t, at: t === was.take ? was.at : now, log };
      return true;
    }
    const t = take(crab, now, mood, s);
    const line = traitLine(mood, now, crab.profile ?? PROFILE) || (mood === 'done' && tally(crab)) || pickLine(mood, now, s, t);
    this.look = { ...base, mood, take: t, at: now, seed: crab.lastActive, log: this.scroll(line, mood, s, t) };
    return true;
  }

  // The two newest one-liners, newest first. Lines about a calendar scene's props leave with the scene.
  scroll(line, mood, s, t) {
    return [line, ...(this.look?.log || []).filter((l) => l !== line && lineFitsScene(l, mood, s, t))].slice(0, 2);
  }

  say(line) {
    if (this.look) this.look = { ...this.look, log: [line, ...this.look.log].slice(0, 2) };
  }

  view() {
    const { mood, log, take: t, season: s, year, trait: item, n } = this.look;
    return { mood, take: t, season: s, year, trait: item, n, log: log.length ? log : [LINES[mood][0]], meaning: MEANING[mood] };
  }
}

module.exports = { Stage, DWELL };
