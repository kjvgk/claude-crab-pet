<h1 align="center">🦀 Claude Crab</h1>

<p align="center"><img src="docs/preview.png" alt="The crab asking for permission, showing its panel on the Ultracode stream, and setting up a skill" width="100%"></p>

<p align="center"><b><a href="../../releases/latest">Download for Windows, macOS or Linux</a></b></p>

A small crab in the bottom-right corner that stays on top, says what Claude Code is doing, and lets you
accept or decline permission requests. Click it to see your model, usage left and money spent.

## What else it does

- **Model and effort.** Pick a model (current ones, plus older ones under **Show older models**), an effort level and
  Ultracode from the panel. **Running now** shows what Claude Code last reported, so you can check.
- **Skill dropper.** Drag a `SKILL.md`, or a folder that has one, onto the crab. It is set up in `~/.claude/skills`,
  with **Undo**. It asks first if a skill would replace another, run commands, or use tools without asking you.
  A lone file installs only that file; drop the folder if the skill has scripts.
- **Petting.** Wiggle the pointer quickly over the crab and he giggles and smiles.
- **Santa hat.** Hover over the crab and press the little hat button to take it off or put it back.
- **Ultracode stream.** When you switch Ultracode on here, the button fills with the flowing purple gradient and the
  crab floats on it. The animation is copied from Claude Code in a terminal, not from the desktop app. It moves even if Windows animation effects are off.

| Choice | Terminal | Desktop app Code tab |
| - | - | - |
| Effort | open and new sessions | should work the same way; not tried in the real app |
| Ultracode | new sessions | should work the same way; not tried in the real app |
| Model | new sessions | no: the app keeps the model picked in its own menu |
| Skills | yes | yes |

Choices last while the crab is running or connected: quitting puts your own settings back, and the crab applies your
picks again next time. Skills stay. Skills dropped here are not added to Chat or Cowork.

## Install

Get the file for your system from the [latest release](../../releases/latest).

- **Windows:** unzip into a folder you will keep and open `Claude Crab.exe`. If Windows warns you: **More info**, then **Run anyway**.
- **macOS:** open the `.dmg` and drag the app to Applications. It is not notarized, so the first time run
  `xattr -dr com.apple.quarantine "/Applications/Claude Crab.app"`, then open it.
- **Debian, Ubuntu:** `sudo apt install ./Claude-Crab-Linux-amd64.deb`
- **Other Linux:** `chmod +x` the `.AppImage` and run it (needs `libfuse2`). A desktop with compositing is needed for
  the see-through window; on Wayland it runs through XWayland.

Then press **Connect** in the crab's first message. **Start at sign-in** is at the bottom of the panel.

It has been tried on Linux under X11. The Windows and macOS builds have not been tried on real machines yet.

From source, with [Node.js](https://nodejs.org) 22: `npm install`, `npm start`, `npm test`, `npm run dist`.

## What it can and can't see

| | Progress and Accept / Decline | Usage left | Money spent |
| - | - | - | - |
| Claude desktop app, **Code** tab (local sessions) | yes | yes | yes |
| Claude Code in a terminal or editor | yes | yes | yes |
| Claude Code with an API key | yes | no plan limits exist | yes |
| Your own programs using the API | no | no | this month, with an Admin API key |
| Desktop app **Chat** and **Cowork**, cloud, SSH and WSL sessions | no | counted in your plan limits | no |

- **Usage left** is asked of Claude Code itself every few minutes (its `/usage` command, which uses no tokens). The
  desktop app doesn't share its sign-in, so the crab may ask you to **Sign in** once in your browser.
- **Money spent** is worked out from the token counts in Claude Code's transcripts at API list prices
  (`src/spend.js`). It starts with the transcripts still on disk and keeps counting after they are deleted.
- **Your own API programs:** copy an Admin API key from the Claude Console, click the crab, then **Paste Admin API key**.
  It is stored encrypted and only sent to `api.anthropic.com`. Individual Console accounts can't create these keys.
- Questions with several choices are announced, but answered in Claude.

## What it changes

Connecting adds hooks and a status line to `~/.claude/settings.json`, after copying it to
`settings.json.before-claude-crab`. A status line you already had keeps working. Picking a model, effort or
Ultracode sets `model`, `env.CLAUDE_CODE_EFFORT_LEVEL` or `ultracode` there. Quitting or **Disconnect** removes
everything again and restores your old values. If the computer shuts down while the crab is running the entries stay until it next runs; they do
nothing on their own, though Claude Code may mention a hook it could not reach.

The crab only listens on `127.0.0.1` and requires a private token. It contacts Anthropic only for your limits (through
Claude Code) and, if you add a key, your API costs.

## Font

Anthropic's typefaces are not free to redistribute. The crab uses Anthropic Serif if it is installed on your computer,
and otherwise the similar open-source Source Serif 4 (`src/ui/fonts/OFL.txt`).

## Disclaimer

A fan project, not made or endorsed by Anthropic. Claude and Claude Code are Anthropic's. Code is [MIT](LICENSE);
the bundled font is under the [OFL](src/ui/fonts/OFL.txt).
