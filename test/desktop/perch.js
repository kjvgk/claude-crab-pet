// Runs the widget on a real desktop next to a stand-in for the Claude app. For Windows and macOS: node test/desktop/perch.js
const { _electron } = require('playwright-core');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const WINDOWS = process.platform === 'win32';
const root = path.join(__dirname, '..', '..');
const shots = path.join(root, 'dist', 'desktop-test');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'crab-'));
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const powershell = (script) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });

function screenshot(name) {
  const file = path.join(shots, `${name}.png`);
  try {
    if (WINDOWS) {
      powershell(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [Windows.Forms.SystemInformation]::VirtualScreen
        $i = New-Object Drawing.Bitmap $b.Width, $b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $i.Save('${file}')`);
    } else execFileSync('screencapture', ['-x', file]);
  } catch (err) { console.log('No screenshot:', err.message.slice(0, 200)); }
}
function click(x, y) {
  powershell(`Add-Type -Name M -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);'
    [void][W.M]::SetCursorPos(${x}, ${y}); Start-Sleep -Milliseconds 500; [W.M]::mouse_event(2,0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [W.M]::mouse_event(4,0,0,0,[UIntPtr]::Zero)`);
}

(async () => {
  fs.mkdirSync(shots, { recursive: true });
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(tmp, 'claude'), CLAUDE_CRAB_DATA: path.join(tmp, 'data'), CLAUDE_CRAB_PERCH_APP: WINDOWS ? 'electron' : 'Electron' };
  const claude = await _electron.launch({ args: [path.join(__dirname, 'stand-in.js')] });
  const page = await claude.firstWindow();
  await page.waitForSelector('#prompt');
  const crab = await _electron.launch({ args: [root], env });
  crab.process().stderr.on('data', (d) => { if (/Perch|Error/.test(String(d))) console.log(String(d).trim()); });
  const widget = await crab.firstWindow();
  widget.on('pageerror', (err) => { console.log('Page error:', err); process.exitCode = 1; });
  await widget.waitForSelector('.st-zc');

  const at = () => crab.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  const promptBox = async () => {
    const win = await claude.evaluate(() => globalThis.main.getContentBounds());
    const box = await page.locator('form').boundingBox();
    return { top: win.y + box.y, right: win.x + box.x + box.width };
  };
  const corner = await crab.evaluate(({ screen }) => { const a = screen.getPrimaryDisplay().workArea; return { x: a.x + a.width, y: a.y + a.height }; });
  const until = async (what, test, ms = 15_000) => {
    const end = Date.now() + ms;
    let b;
    do { b = await at(); if (await test(b)) { console.log('ok', what, JSON.stringify(b)); await sleep(700); return; } await sleep(150); } while (Date.now() < end);
    screenshot('failed');
    assert.fail(`${what}: he is at ${JSON.stringify(b)}, the box at ${JSON.stringify(await promptBox())}`);
  };
  const near = WINDOWS ? 8 : 40; // macOS does not say where the box is, so there it is worked out
  const onBox = async (b) => { const p = await promptBox(); return Math.abs(b.y + b.height - p.top) <= near && Math.abs(b.x + b.width - p.right) <= near; };
  const inCorner = (b) => Math.abs(b.y + b.height - corner.y) <= 2 && Math.abs(b.x + b.width - corner.x) <= 2;

  await until('sits on the prompt box', onBox);
  screenshot('1-on-the-box');
  await claude.evaluate(() => globalThis.cover());
  await until('goes to the corner when covered', inCorner);
  screenshot('2-covered');
  await claude.evaluate(() => globalThis.uncover());
  await until('comes back', onBox);
  if (WINDOWS) {
    await page.evaluate(() => { document.getElementById('prompt').innerHTML = 'one<br>two<br>three<br>four'; });
    await until('follows a growing box', onBox);
  }
  await claude.evaluate(() => globalThis.main.minimize());
  await until('goes to the corner when the app is minimized', inCorner);
  if (WINDOWS) {
    const spot = async (selector) => {
      const b = await at();
      const r = await widget.locator(selector).first().boundingBox();
      return crab.evaluate(({ screen }, p) => screen.dipToScreenPoint(p), { x: Math.round(b.x + r.x + r.width / 2), y: Math.round(b.y + r.y + r.height / 2) });
    };
    const press = async (selector) => { const p = await spot(selector); click(p.x, p.y); await sleep(1200); };
    await press('#bubble button.accept');
    assert.ok(JSON.parse(fs.readFileSync(path.join(tmp, 'claude', 'settings.json'), 'utf8')).hooks, 'Connect did not work');
    await press('.st-zc');
    assert.equal(await widget.locator('#panel:not([hidden])').count(), 1, 'a click did not open the panel');
    console.log('ok real clicks connect and open the panel');
  }
  screenshot('3-corner');
  await crab.close();
  await claude.close();
  if (WINDOWS) {
    await sleep(6000);
    const left = powershell("(Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*perch-windows*' } | Measure-Object).Count").trim();
    assert.equal(left, '0', 'the helper outlived the widget');
  }
  console.log('all good');
  process.exit();
})().catch((err) => { console.error(err); process.exit(1); });
