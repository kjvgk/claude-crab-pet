// What differs between Windows, macOS and Linux.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const LINUX = process.platform === 'linux';
const WAYLAND = LINUX && (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY));

// A Wayland window cannot place itself or stay on top; the same window under XWayland can.
// The choice is made before any of this code runs, so the app starts itself again.
function forceX11(app) {
  if (!WAYLAND || process.argv.some((a) => a.startsWith('--ozone-platform='))) return false;
  app.relaunch({
    args: [...process.argv.slice(1), '--ozone-platform=x11'],
    ...(process.env.APPIMAGE && { execPath: process.env.APPIMAGE }),
  });
  return true;
}

// Apps started from the macOS Finder get a short PATH, which the user's status line may not survive.
function fixPath() {
  if (process.platform !== 'darwin') return;
  const parts = new Set([...(process.env.PATH || '').split(':'), '/opt/homebrew/bin', '/usr/local/bin']);
  process.env.PATH = [...parts].filter(Boolean).join(':');
}

const autostartFile = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart', 'claude-crab.desktop');

// Electron has no login items on Linux; desktops there read ~/.config/autostart.
function opensAtLogin(app) {
  return LINUX ? fs.existsSync(autostartFile()) : app.getLoginItemSettings().openAtLogin;
}

function setOpenAtLogin(app, on) {
  if (!LINUX) return app.setLoginItemSettings({ openAtLogin: on });
  const file = autostartFile();
  if (!on) return fs.rmSync(file, { force: true });
  const exe = (process.env.APPIMAGE || process.execPath).replace(/["\\`$]/g, '\\$&').replace(/%/g, '%%');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=Claude Crab\nExec="${exe}"\nX-GNOME-Autostart-enabled=true\n`);
}

// The rectangles a cut-out window keeps: everything solid plus room for shadows and the stream.
function shape({ hit, near, stream }, { width, height }) {
  const rects = [...hit.map((r) => [r, 24]), [near, 8], [stream, 12]];
  return rects.filter(([r]) => r).map(([r, pad]) => {
    const x = Math.max(0, Math.floor(r.x - pad));
    const y = Math.max(0, Math.floor(r.y - pad));
    return { x, y, width: Math.min(width, Math.ceil(r.x + r.width + pad)) - x, height: Math.min(height, Math.ceil(r.y + r.height + pad)) - y };
  });
}

module.exports = { WAYLAND, forceX11, fixPath, opensAtLogin, setOpenAtLogin, shape };
