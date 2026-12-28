// Adds up what Claude Code has cost, from the token counts in its own transcripts.
const fs = require('node:fs');
const path = require('node:path');

// USD per million tokens: [input, cache read, output]. 5m/1h cache writes are 1.25x/2x input.
// Source: https://platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-28)
const PRICES = {
  'fable-5-2': [8, 0.2, 40], 'mythos-5-2': [8, 0.2, 40],
  'fable-5-1': [10, 0.25, 50], 'mythos-5-1': [10, 0.25, 50],
  'fable-5': [10, 1, 50], 'mythos-5': [10, 1, 50],
  'opus-5-6': [4, 0.2, 20], 'opus-5-5': [4, 0.2, 20], 'opus-5': [5, 0.5, 25],
  'opus-4-8': [5, 0.5, 25], 'opus-4-7': [5, 0.5, 25], 'opus-4-6': [5, 0.5, 25], 'opus-4-5': [5, 0.5, 25],
  'opus-4-1': [15, 1.5, 75], 'opus-4': [15, 1.5, 75],
  'sonnet-5-6': [2, 0.1, 10], 'sonnet-5-5': [2, 0.1, 10], 'sonnet-5': [2, 0.2, 10],
  'sonnet-4-6': [3, 0.3, 15], 'sonnet-4-5': [3, 0.3, 15], 'sonnet-4': [3, 0.3, 15],
  'haiku-5-5': [0.1, 0.01, 0.5], 'haiku-4-5': [1, 0.1, 5],
};
const HAIKU_5_5_LONG = [0.5, 0.05, 2.5]; // prompts over 100,000 tokens

// "claude-opus-4-5-20251101" / "claude-opus-5-6[1m]" -> "opus-5-6"
function modelKey(id) {
  const m = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id || '');
  if (!m) return null;
  return m[3] && m[3] !== '0' ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`;
}

function modelName(id) {
  const key = modelKey(id);
  if (!key) return id || null;
  const [family, ...version] = key.split('-');
  return `${family[0].toUpperCase()}${family.slice(1)} ${version.join('.')}`;
}

// Returns USD, or null when the model has no known price.
function cost(model, u) {
  const key = modelKey(model);
  let price = PRICES[key];
  if (!price) return null;
  const input = u.input_tokens || 0;
  const read = u.cache_read_input_tokens || 0;
  const written = u.cache_creation_input_tokens || 0;
  const hour = u.cache_creation?.ephemeral_1h_input_tokens || 0;
  if (key === 'haiku-5-5' && input + read + written > 100_000) price = HAIKU_5_5_LONG;
  let usd = (input * price[0] + (written - hour) * price[0] * 1.25 + hour * price[0] * 2
    + read * price[1] + (u.output_tokens || 0) * price[2]) / 1e6;
  if (u.speed === 'fast') usd *= 2;
  if (u.inference_geo === 'us') usd *= 1.1;
  return usd + (u.server_tool_use?.web_search_requests || 0) * 0.01;
}

const localDay = (date) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
};

// The ledger is kept on disk, so totals survive Claude Code deleting old transcripts.
// Messages are keyed by id: one reply spans several lines, and resumed sessions copy lines.
class Spend {
  constructor(projectsDir, ledgerFile) {
    this.projectsDir = projectsDir;
    this.ledgerFile = ledgerFile;
    this.files = {};
    this.messages = {};
    try {
      const saved = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
      this.files = saved.files;
      this.messages = saved.messages;
    } catch { /* first run, or unreadable: rebuild from the transcripts */ }
  }

  // Concurrent callers share one scan.
  scan() {
    this.running ??= this.scanAll().finally(() => { this.running = null; });
    return this.running;
  }

  async scanAll() {
    let names;
    try {
      names = await fs.promises.readdir(this.projectsDir, { recursive: true });
    } catch { return; }
    let changed = false;
    for (const name of names) {
      if (!name.endsWith('.jsonl')) continue;
      try {
        if (await this.readNew(path.join(this.projectsDir, name), name)) changed = true;
      } catch { /* deleted or locked: next scan retries */ }
    }
    if (changed) {
      const tmp = `${this.ledgerFile}.tmp`;
      await fs.promises.writeFile(tmp, JSON.stringify({ files: this.files, messages: this.messages }));
      await fs.promises.rename(tmp, this.ledgerFile);
    }
  }

  async readNew(file, name) {
    const { size } = await fs.promises.stat(file);
    let offset = this.files[name] || 0;
    if (size < offset) offset = 0;
    if (size === offset) return false;
    let rest = Buffer.alloc(0);
    for await (const chunk of fs.createReadStream(file, { start: offset, end: size - 1 })) {
      const data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      const end = data.lastIndexOf(10) + 1; // only whole lines; the last may still be being written
      if (end) this.addLines(data.toString('utf8', 0, end));
      offset += end;
      rest = data.subarray(end);
    }
    this.files[name] = offset;
    return true;
  }

  addLines(text) {
    for (const line of text.split('\n')) {
      if (!line.includes('"usage"')) continue;
      let entry;
      try { entry = JSON.parse(line); } catch { continue; }
      const msg = entry.message;
      if (entry.type !== 'assistant' || !msg?.usage || !msg.id || msg.model === '<synthetic>') continue;
      const usd = cost(msg.model, msg.usage);
      const old = this.messages[msg.id];
      if (old && (usd ?? 0) <= (old[1] ?? 0)) continue;
      this.messages[msg.id] = [old ? old[0] : localDay(new Date(entry.timestamp)), usd];
    }
  }

  totals(now = new Date()) {
    const today = localDay(now);
    const out = { today: 0, month: 0, total: 0, since: null, unpriced: 0 };
    for (const [day, usd] of Object.values(this.messages)) {
      if (usd === null) { out.unpriced++; continue; }
      out.total += usd;
      if (day === today) out.today += usd;
      if (day.slice(0, 7) === today.slice(0, 7)) out.month += usd;
      if (!out.since || day < out.since) out.since = day;
    }
    return out;
  }
}

module.exports = { Spend, cost, modelKey, modelName };
