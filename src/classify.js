// The mood a tool call starts. Also runs inside cloud sessions, see cloud.js.
// Adapted from Crab Buddy 0.13.0 by pvjbuilds (https://github.com/pvjbuilds/crab-buddy), MIT license: see THIRD_PARTY.md.
const TEST = /\b(pytest|jest|vitest|unittest|rspec|phpunit|plugin test|(npm|pnpm|yarn|bun|go|cargo|deno|playwright|dotnet|mvn|gradle|gradlew|swift|make) test)\b/;
const LOOK = /^(cd|ls|tree|pwd|cat|head|tail|less|wc|file|stat|which|echo|grep|rg|fd|find|jq|diff|sed -n|git (status|log|diff|show|blame))\b/;
const reads = (cmd)=>!/(?<![0-9&])>/.test(cmd) && cmd.split(/&&|\|\||;|\|/).every((s)=>LOOK.test(s.trim()));
const INSTALL = /\b((npm|pnpm|yarn|bun) (i|install|add)|pip3? install|uv (add|pip install|tool install)|brew install)\b/;
function classify(tool, args) {
    if (/^(EnterPlanMode|ExitPlanMode|TodoWrite|TaskCreate|TaskUpdate|TaskList|TaskGet)$/.test(tool) || /work_state/i.test(tool)) return 'plan';
    if (tool === 'Skill') return 'skill';
    if (/^mcp__/i.test(tool)) return /browser|chrome|playwright|computer[-_]use/i.test(tool) ? 'browse' : 'mcp';
    if (tool === 'AskUserQuestion') return 'ask';
    if (tool === 'Agent' || tool === 'Task') return 'sub';
    if (/^(WebSearch|WebFetch)$/.test(tool)) return 'web';
    if (/^(Read|Grep|Glob|LS)$/.test(tool)) return 'read';
    if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return 'build';
    if (tool !== 'Bash' && tool !== 'PowerShell') return 'think';
    const cmd = typeof args.command === 'string' ? args.command : '';
    if (TEST.test(cmd)) return 'test';
    if (/(^|[\s;&|/])(codex|agy)\s/.test(cmd)) return 'codex';
    if (/\bgit (commit|push)\b/.test(cmd)) return 'git';
    if (/\bgit\s+(pull|fetch|merge|rebase|checkout|switch|stash)\b/.test(cmd)) return 'sync';
    if (/\b(docker|kubectl|vercel)\b|\bgh\s+(pr\s+create|release)\b|\bfly\s+deploy\b|\bnpm\s+publish\b/.test(cmd)) return 'ship';
    if (/^\s*playwright-cli\b/.test(cmd)) return 'browse';
    if (INSTALL.test(cmd)) return 'inst';
    if (reads(cmd)) return 'read';
    return 'build';
}

module.exports = { classify };
