// Plan limits, asked of Claude Code itself, and optional spend for a Claude Console (API) organization.
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WINDOWS = process.platform === 'win32';

// The Claude desktop app keeps its own copy of Claude Code, in a folder per version.
function desktopCopies() {
  const { APPDATA = '', LOCALAPPDATA = '' } = process.env;
  const bases = WINDOWS
    ? [path.join(APPDATA, 'Claude'), path.join(LOCALAPPDATA, 'Claude-Data'), path.join(LOCALAPPDATA, 'Claude'),
      path.join(LOCALAPPDATA, 'Packages', 'Claude_pzs8sxrjxfjjc', 'LocalCache', 'Roaming', 'Claude')]
    : [path.join(os.homedir(), 'Library', 'Application Support', 'Claude'),
      path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Claude')];
  return bases.flatMap((base) => {
    const dir = path.join(base, 'claude-code');
    let versions = [];
    try { versions = fs.readdirSync(dir); } catch { /* not this one */ }
    return versions
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .flatMap((v) => (WINDOWS ? ['claude.exe'] : ['claude', 'claude.app/Contents/MacOS/claude']).map((f) => path.join(dir, v, f)));
  });
}

function findClaude() {
  const exe = WINDOWS ? 'claude.exe' : 'claude';
  const onPath = (process.env.PATH || '').split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, exe));
  const usual = [path.join(os.homedir(), '.local', 'bin', exe), ...(WINDOWS
    ? [path.join(process.env.APPDATA || '', 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', exe)]
    : ['/opt/homebrew/bin/claude', '/usr/local/bin/claude'])];
  return [...onPath, ...usual, ...desktopCopies()].find((file) => {
    try { return fs.statSync(file).isFile(); } catch { return false; }
  });
}

const run = (file, args, cwd) => new Promise((resolve) => {
  const child = execFile(file, args, { cwd, timeout: 30_000, windowsHide: true, maxBuffer: 1e7 }, (_, stdout) => resolve(stdout || ''));
  child.stdin.end();
});

const LABELS = { session: 'Current session', weekly_all: 'This week' };

function rowsFromReport(limits) {
  return (limits || []).filter((l) => typeof l.percent === 'number').map((l) => {
    const scope = l.scope?.model?.display_name || l.scope?.surface?.display_name;
    const label = LABELS[l.kind] || (l.group === 'weekly' ? 'This week' : l.kind.replace(/_/g, ' '));
    return { kind: l.kind, label: scope ? `${label}, ${scope}` : label, used: l.percent, resetsAt: l.resets_at ? Date.parse(l.resets_at) : null };
  });
}

// The same data as reported to the status line of terminal sessions.
function rowsFromStatusLine(limits) {
  return [['five_hour', 'session'], ['seven_day', 'weekly_all']].filter(([key]) => limits[key]).map(([key, kind]) => ({
    kind, label: LABELS[kind], used: limits[key].used_percentage, resetsAt: limits[key].resets_at * 1000,
  }));
}

// Runs `/usage`, which costs no tokens. `status` says why there are no rows:
// missing (no Claude Code found), signin, api (pay per use, so no plan limits) or unavailable.
async function fetchUsage(cwd) {
  const claude = findClaude();
  if (!claude) return { status: 'missing' };
  const out = await run(claude, ['-p', '/usage', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
    '--strict-mcp-config', '--settings', '{"disableAllHooks":true}'], cwd);
  for (const line of out.split('\n')) {
    if (!line.includes('"usage_report"')) continue;
    try {
      const { limits, extra_usage: extra } = JSON.parse(line).usage_report?.rate_limits || {};
      const rows = rowsFromReport(limits);
      const credits = extra?.used_credits != null
        ? { used: extra.used_credits / 100, limit: extra.monthly_limit == null ? null : extra.monthly_limit / 100, currency: extra.currency || 'USD' }
        : null;
      if (rows.length || credits) return { status: 'ok', rows, credits };
    } catch { /* not the report */ }
  }
  let auth = {};
  try { auth = JSON.parse(await run(claude, ['auth', 'status'], cwd)); } catch { return { status: 'unavailable' }; }
  if (!auth.loggedIn) return { status: 'signin' };
  return { status: /api|console/i.test(auth.authMethod) ? 'api' : 'unavailable' };
}

// Opens Claude Code's own browser sign-in. On Windows it gets a console window, in case it asks for a code.
function signIn() {
  const claude = findClaude();
  if (!claude) return;
  const child = WINDOWS
    ? spawn('cmd.exe', ['/d', '/s', '/c', `"start "Sign in to Claude" "${claude}" auth login"`], { windowsVerbatimArguments: true, windowsHide: true, detached: true, stdio: 'ignore' })
    : spawn(claude, ['auth', 'login'], { detached: true, stdio: 'ignore' });
  child.on('error', (err) => console.error('Could not start sign-in:', err.message));
  child.unref();
}

// This month's API cost in USD for the whole organization.
// https://platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api
async function fetchApiCost(key, now = new Date(), fetcher = fetch) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const res = await fetcher(`https://api.anthropic.com/v1/organizations/analytics/cost?starting_at=${start}`, {
    headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'analytics-usage-cost-2026-08-24' },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error('That key cannot read costs. It needs to be an Admin API key.');
  if (!res.ok) throw new Error(`The API answered with error ${res.status}. I will try again later.`);
  const { data } = await res.json();
  return data.reduce((sum, row) => sum + Number(row.cost.amount), 0) / 100; // amounts are in cents
}

module.exports = { findClaude, fetchUsage, signIn, fetchApiCost, rowsFromReport, rowsFromStatusLine };
