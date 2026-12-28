// Claude Code only reports remaining usage to its status line, so the crab installs one that
// forwards the data here and prints whatever we answer.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { MARK } = require('./settings');

// Claude Code on Windows runs status lines in Git Bash when it is installed, else PowerShell.
function gitBash() {
  return [process.env.CLAUDE_CODE_GIT_BASH_PATH, 'C:\\Program Files\\Git\\bin\\bash.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs\\Git\\bin\\bash.exe')]
    .find((p) => p && fs.existsSync(p));
}

const PS_SCRIPT = `param([string]$Url, [string]$Token)
$body = $input | Out-String
try {
  (Invoke-WebRequest -UseBasicParsing -Method Post -Uri $Url -TimeoutSec 5 -ContentType 'application/json; charset=utf-8' -Headers @{ 'X-Claude-Crab' = $Token } -Body ([Text.Encoding]::UTF8.GetBytes($body))).Content
} catch { }
`;

function statusCommand({ port, token, dataDir }) {
  const url = `http://127.0.0.1:${port}${MARK}statusline`;
  if (process.platform === 'win32' && !gitBash()) {
    const script = path.join(dataDir, 'claude-crab-statusline.ps1');
    fs.writeFileSync(script, PS_SCRIPT);
    return `powershell -NoProfile -ExecutionPolicy Bypass -File "${script.replace(/\\/g, '/')}" -Url ${url} -Token ${token}`;
  }
  return `curl -s -m 5 --noproxy 127.0.0.1 -H 'X-Claude-Crab: ${token}' -H 'Content-Type: application/json' --data-binary @- ${url}`;
}

// Runs the status line the user had before, so installing the crab does not replace it.
function runOriginal(command, event) {
  const bash = process.platform === 'win32' ? gitBash() : '/bin/sh';
  const [file, args] = bash ? [bash, ['-c', command]] : ['powershell', ['-NoProfile', '-Command', command]];
  return new Promise((resolve) => {
    const cwd = fs.existsSync(event.cwd || '') ? event.cwd : undefined;
    const child = spawn(file, args, { cwd, windowsHide: true, timeout: 4000 });
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.on('error', () => resolve(''));
    child.on('close', () => resolve(out));
    child.stdin.on('error', () => {}); // it may exit without reading
    child.stdin.end(JSON.stringify(event));
  });
}

function defaultText(event) {
  const left = event.rate_limits?.five_hour?.used_percentage;
  return [event.model?.display_name, left != null && `${Math.round(100 - left)}% left`].filter(Boolean).join(' · ');
}

module.exports = { statusCommand, runOriginal, defaultText };
