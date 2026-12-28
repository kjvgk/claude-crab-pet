<h1 align="center">🦀 Claude Crab</h1>

<p align="center"><img src="docs/preview.png" alt="The crab asking for permission, showing its panel on the Ultracode stream, and setting up a skill" width="100%"></p>

<p align="center"><b><a href="../../releases/latest">Download for Windows, macOS or Linux</a></b></p>

A small crab that lives at the bottom of your screen and acts out what Claude Code is doing. He says which project is
working, lets you accept or decline permission requests, and shows your model, usage left and money spent when you
click him.

## What he does

- **31 moods, 122 takes, 21 calendar scenes.** He reads with a magnifier, builds a wall brick by brick, runs tests in a
  lab, gets dizzy after three failures and throws confetti when the tests pass again. Each take is a 14-second scene.
- **Nothing flashes.** A look stays at least 8 seconds. Errors, test results, questions and finished work cut straight in.
- **Honest numbers.** "Done: 6 edits in 3 files, tests green, 4 min." is counted, never made up: one brick per edited
  file, one mini crab per running subagent, and a squash only while a compaction really runs.
- **A stage.** He walks to a spot for each mood, leaves footprints, wanders while idle and comes home to the right when he
  needs you. Turn **Wander along the screen** off to keep him in his corner.
- **A seat in the Claude app.** While the Claude desktop app is in sight he sits on its prompt box, at half size, with
  his one-liners beside him. Cover the app with another window and he goes back to his corner. Windows and macOS.
- **Pet him.** His eyes follow your pointer. Press and hold and he squashes, purrs and throws hearts; wiggle the pointer
  over him and he giggles.
- **He gets to know you.** The idle crab wears goggles after a session of tests, a hard hat after a lot of edits, and so on.
  He remembers a few counts per project, and finished work raises his level.
- **Ask, answer, notice.** Accept or decline from the bubble. Projects that need you come first, with live timers.
  Optional chimes, a focus mode for only questions, errors and finished work, and a warning at 20% and 5% of a plan limit.
- **Model and effort.** Pick a model, including older ones, an effort level and Ultracode. **Running now** shows what
  Claude Code last reported. With Ultracode on, he rides the purple stream from its animation in the terminal.
- **Skill dropper.** Drop a `SKILL.md`, or a folder that has one, on him. It is set up in `~/.claude/skills`, with **Undo**.
  He asks first if a skill would replace another, run commands, or use tools without asking you.
- **Santa hat.** Hover over him and press the little hat button to take it off or put it back.

![Every mood and take](docs/moods.png)

| Date | What changes |
| - | - |
| Friday from 16:00, the weekend, Sunday from 18:00 | seven scenes each when idle or done, in a new order every day |
| 18 to 30 December | string lights, and snow when idle |
| 31 December to 7 January | a party hat, the new year's number, and a sparkler when done |

Start him with `CRAB_SEASON=friday` (or `weekend`, `sundayNight`, `christmas`, `newYear`) to see one early.

## Install

Get the file for your system from the [latest release](../../releases/latest).

- **Windows:** unzip into a folder you will keep and open `Claude Crab.exe`. If Windows warns you: **More info**, then **Run anyway**.
- **macOS:** open the `.dmg` and drag the app to Applications. It is not notarized, so the first time run
  `xattr -dr com.apple.quarantine "/Applications/Claude Crab.app"`, then open it.
- **Debian, Ubuntu:** `sudo apt install ./Claude-Crab-Linux-amd64.deb`
- **Other Linux:** `chmod +x` the `.AppImage` and run it (needs `libfuse2`). A desktop with compositing is needed for
  the see-through window; on Wayland it runs through XWayland and he stays in his corner.

Then press **Connect** in the crab's first message. **Start at sign-in** is at the bottom of the panel.

Every build is tested on real Windows and macOS desktops next to a stand-in for the Claude app, and he has been driven
end to end on Linux under X11. He has not been tried with the real desktop app yet: if he sits in the wrong place, open an issue.

From source, with [Node.js](https://nodejs.org) 22: `npm install`, `npm start`, `npm test`, `npm run dist`.

## Which sessions he can follow

| | Moods and progress | Accept / Decline | Model picker | Usage left | Money spent |
| - | - | - | - | - | - |
| Desktop app, **Code** tab, **Local** | yes | yes | no: the app keeps its own | yes | yes |
| Claude Code in a terminal or editor | yes | yes | new sessions | yes | yes |
| Claude Code **cloud** sessions | yes, once set up below | in Claude | no | yes | no |
| Desktop app **Chat** and **Cowork**, SSH and WSL | no | no | no | yes | no |

Effort applies to open and new local sessions, Ultracode to new ones. Your own API programs: see below.

He follows local sessions through Claude Code's hooks. If those are switched off, he reads the session's transcript
instead; then he can show progress but not answer requests.

### Cloud sessions

Cloud sessions run on Anthropic's servers and never read your computer's settings, so they need a small script there:

1. Click him, scroll to **Cloud sessions** and press **Follow cloud sessions**. That copies a setup script.
2. In Claude, open your cloud environment's settings and paste it into **Setup script**.
3. Under **Network access**, add `ntfy.sh` to the allowed domains.
4. Save, and start a new cloud session.

The script sends short notes through [ntfy.sh](https://ntfy.sh), a free public relay: the project's name, a mood such as
"test", the model and a few counts. They are encrypted with a key only you have, and never contain commands, paths,
prompts or code. Treat the script like a password. ntfy.sh limits free messages per day, so moods are sent at most
every 40 seconds. **Stop following** throws the key away; remove the script from the environment too.

## More about the numbers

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
Claude Code) and, if you add a key, your API costs. It contacts ntfy.sh only if you follow cloud sessions.

His memory is a few counts per project under a short hash, with no paths, names or prompts, in `memory.json` in his data
folder. Start him with `CRAB_MEMORY=off` to keep none.

To find the Claude app's prompt box, a small helper reads window positions and, on Windows, the rectangle of that one text
field through the accessibility interface; it never reads text. On macOS the box's place is worked out from the window.
Turn off **Sit on the prompt box** in the panel to stop it.

## Font

Anthropic's typefaces are not free to redistribute. The crab uses Anthropic Serif if it is installed on your computer,
and otherwise the similar open-source Source Serif 4 (`src/ui/fonts/OFL.txt`).

## Credits

The moods, scenes and most of the pixel art are adapted from [Crab Buddy](https://github.com/pvjbuilds/crab-buddy) by
pvjbuilds, a Claude Code plugin (MIT). Focus mode, chimes, timers and levels were inspired by
[claude-pet](https://github.com/IMMINJU/claude-pet), [woofy](https://github.com/dashty8/woofy) and
[AgentPet](https://github.com/ntd4996/agentpet). See [THIRD_PARTY.md](THIRD_PARTY.md).

## Disclaimer

A fan project, not made or endorsed by Anthropic. Claude and Claude Code are Anthropic's. Code is [MIT](LICENSE);
the bundled font is under the [OFL](src/ui/fonts/OFL.txt).
