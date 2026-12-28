// Where the crab can sit in the Claude desktop app: on top of its prompt box, while no other window covers it.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const APP = process.env.CLAUDE_CRAB_PERCH_APP || (process.platform === 'win32' ? 'claude' : 'Claude');
const SUPPORTED = process.platform === 'win32' || process.platform === 'darwin';
const HIDDEN = 0.25; // covered this much counts as out of sight

const rect = ([x, y, width, height]) => ({ x, y, width, height });
function overlap(a, b) {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

// The prompt box for a report, or null. All in screen points; `toPoints` converts Windows' pixels.
function boxFrom(report, toPoints = (r) => r) {
  if (!report?.window) return null;
  const win = toPoints(rect(report.window));
  let box;
  if (report.field) {
    // The box is drawn a little outside its text field.
    const field = toPoints(rect(report.field));
    box = { x: field.x - 16, y: field.y - 12, width: field.width + 32, height: field.height + 24 };
  } else {
    // Measured from the app: a column up to 768 wide, centred beside the sidebar, 81 from the bottom.
    const side = win.width >= 900 ? 280 : 0;
    const width = Math.min(768, win.width - side - 48);
    box = { x: win.x + side + (win.width - side - width) / 2, y: win.y + win.height - 81, width, height: 44 };
  }
  // What has to be in sight: the box, and the strip above it where he stands.
  const spot = { x: box.x, y: box.y - 60, width: box.width, height: box.height + 60 };
  if (spot.y < win.y) return null;
  const covered = (report.above || []).some((w) => overlap(toPoints(rect(w)), spot) > HIDDEN * spot.width * spot.height);
  return covered ? null : box;
}

// Calls `onReport` whenever something moved. Returns the stop function.
function watch(dataDir, onReport) {
  if (!SUPPORTED) return () => {};
  const name = process.platform === 'win32' ? 'perch-windows.ps1' : 'perch-mac.js';
  const script = path.join(dataDir, name); // out of the app's archive, where other programs cannot read it
  fs.writeFileSync(script, fs.readFileSync(path.join(__dirname, name)));
  const [command, args] = process.platform === 'win32'
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Parent', String(process.pid), '-App', APP]]
    : ['osascript', ['-l', 'JavaScript', script, String(process.pid), APP]];
  let child;
  let stopped = false;
  let tries = 0;
  const start = () => {
    child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let rest = '';
    child.stdout.setEncoding('utf8').on('data', (data) => {
      const lines = (rest + data).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        try { onReport(JSON.parse(line)); tries = 0; } catch { /* half a line */ }
      }
    });
    child.stderr.setEncoding('utf8').on('data', (text) => console.error('Perch:', text.trim().slice(0, 500)));
    child.on('error', (err) => console.error('Perch:', err.message));
    child.on('close', () => {
      onReport({});
      if (!stopped && ++tries <= 3) setTimeout(() => { if (!stopped) start(); }, 5000 * tries);
    });
  };
  start();
  return () => { stopped = true; child.kill(); };
}

module.exports = { SUPPORTED, watch, boxFrom };
