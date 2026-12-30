<p align="center"><img src="docs/hero.png" alt="Pixel ghosts in different colours, shapes and hats" width="100%"></p>

<h1 align="center"><img src="data/icon.svg" width="96" alt=""><br> Ghostling</h1>

<p align="center">A small glowing ghost that lives on your Windows, macOS or Linux desktop, keeps you company and does what you ask.<br>
<a href="https://clowdy.is-a.dev/desk-pet/">Website</a> · <a href="README.ru.md">По-русски</a> · <a href="README.uz.md">O'zbekcha</a></p>

<p align="center"><img src="docs/demo.en.gif" alt="The ghost says hi, flies across the desktop, puts on a wizard hat and turns into a cat" width="800"></p>

## Choose your version

| | Works on | How to get it |
|---|---|---|
| **Windows** | Windows 10 and 11, 64-bit | [download the installer](https://github.com/Clowdyyy/desk-pet/releases/latest) · [more](docs/windows.md) |
| **macOS** | macOS 11 and newer, Apple and Intel | [download the .dmg](https://github.com/Clowdyyy/desk-pet/releases/latest) · [more](docs/macos.md) |
| **Linux** | GNOME Shell 48 to 51, Wayland | `./install.sh` · [more](docs/linux.md) |

The ghost, his looks and the simple commands are the same everywhere. What he can do on the computer differs:

| | Linux | Windows | macOS |
|---|---|---|---|
| Flying, outfits, flames, reminders | yes | yes | yes |
| Typed questions to an AI | yes | yes | yes |
| Opens apps, folders and sites; music, volume, lock | yes | yes | yes |
| Sums, units, dates, timers, alarms, notes, passwords, the state of the computer | yes | yes | yes |
| Windows: minimise, bring back, switch, close | yes | yes | hides, brings back and quits apps |
| Dark theme, screenshots, restart and shutdown | yes | yes | no screenshots |
| Wi-Fi, Bluetooth, night light, do not disturb | yes | opens the settings | opens the settings |
| Updates himself | yes, without logging out | yes | yes |
| Voice and coming when called | yes | yes | yes |
| Sees the screen, finds files, runs commands, reads mail | yes | not yet | not yet |

## What he does

- **Introduces himself.** At the first start he flies in, says hello and helps you set him up: a name, a look, a key for the AI, the voice. Every question can be skipped.
- **Lives on the desktop.** He hovers, blinks, looks at your pointer, flies around, falls asleep when you leave and puts on headphones when music plays. He can visit all your monitors. Drag him anywhere, pet him, poke him.
- **Does simple things at once.** "Louder", "open downloads", "pause", "remind me in 20 minutes to drink tea": no internet, no key, no waiting. Several things in one request work too: "minimize all windows and play music".
- **Counts by himself.** Sums, percent, roots, powers, sines and logarithms, units and dates: "square root of 144", "sine of 30 degrees", "5 miles in kilometers". No AI is asked, so it costs nothing.
- **Answers questions** with a free Gemini key, or through Claude, OpenAI, OpenRouter, Groq or Ollama. He opens apps and sites and plays music; on Linux he can also look at your screen and find files.
- **Does things in programs for you** (Linux): "message Aziz in Telegram that the meeting is cancelled", and he finds the chat, types and sends. He can also only show where to click, or show his plan first. Before sending or deleting he asks, and Esc twice stops him. [How it works](docs/linux.md#autopilot).
- **Comes when called.** Say "Hey, Boo" (or any name you give him). The name is recognised on your computer, offline.
- **Takes care of you.** Breaks, water, lunch, rest for your eyes, time to sleep. Each reminder can be switched off.
- **Is light.** On Linux hovering takes about 3% of one processor core. [Exact numbers](docs/linux.md#performance).
- **Shows two flames.** The bigger the flame, the more is left.

| Ask | Get an answer |
|---|---|
| <img src="docs/ask.en.png" alt="An input field above the ghost"> | <img src="docs/answer.en.png" alt="The answer in a speech bubble"> |
| **He asks before changing anything** | **Point at a flame for details** |
| <img src="docs/confirm.en.png" alt="A card with a command and the buttons Cancel and Run"> | <img src="docs/flames.en.png" alt="Claude limits in a speech bubble"> |

## The flames fit your computer

| You have | Flames show |
|---|---|
| Claude Code and Codex | how much of both limits is left |
| only one of them | that one |
| neither, on a laptop | battery and free memory |
| neither, on a desktop computer | CPU and free memory |

You can also choose each flame yourself (Claude, Codex, battery, CPU, memory, disk) or switch them off.

## Make him yours

Out of the box he is the classic ghost. From there: 5 shapes, 10 body colours, 10 glows, 6 kinds of eyes, 17 hats, things for his face and neck, 4 sizes, his temper, how much he talks, sparkles in flight. Or press **Surprise me**.

<p align="center"><img src="docs/looks.png" alt="All shapes, colours, hats and moods" width="800"></p>
<p align="center"><img src="docs/settings.en.png" alt="The settings window with a live preview" width="440"> <img src="docs/menu.en.png" alt="The right-click menu" width="360"></p>

## Connect an AI

He does simple commands by himself. For questions choose an AI in the settings, on the Assistant page:

| AI | Key | Hears your voice | Sees the screen (Linux) |
|---|---|---|---|
| **Gemini** (the default) | [free](https://aistudio.google.com/apikey) | yes | yes |
| **Claude** | [paid](https://platform.claude.com/settings/keys) | on the computer* | yes |
| **OpenAI** | [paid](https://platform.openai.com/api-keys) | yes | yes |
| **OpenRouter** | [has free models](https://openrouter.ai/settings/keys) | on the computer* | depends on the model |
| **Groq** | [has free requests](https://console.groq.com/keys) | yes | yes |
| **Ollama** | none, everything stays on your computer | on the computer* | depends on the model |
| **Another server** with an OpenAI-compatible API | if it asks for one | on the computer* | depends on the model |

\* Your computer recognises the speech. On Linux this needs `./install.sh --voice`. On Windows and macOS only Gemini gets the recording, for all the others the computer recognises it. Uzbek speech on Windows and macOS is understood only by Gemini.

<p align="center"><img src="docs/assistant.en.png" alt="The Assistant page: which AI answers, its key and model" width="440"></p>

Copy the key, right-click the ghost and choose **Paste the AI key**: he can usually tell whose key it is. Or paste it in the settings. You can also name your own model. A ChatGPT or Claude subscription is not a key. Only Gemini finds music by name; with the others Spotify's search opens.

What was tested: Gemini and Ollama for real, the others against a test server that follows their documentation, and against the real servers up to the key check. If something is wrong, please open an issue.

## Things to say

| | |
|---|---|
| "volume 30", "mute", "next song" | "open YouTube", "open downloads" |
| "remind me in 10 minutes to call mum" | "turn off wifi", "lock the screen" |
| "put on a crown", "become a cat" | "what time is it?", "how much battery is left?" |
| "15 percent of 3000", "2 to the power of 10" | "set a timer for 10 minutes", "write down buy milk" |
| "minimize all windows", "switch to Firefox" | "dark theme", "system status" |
| "what does this error on the screen mean?" | "find my presentation" |

He speaks English, Russian and Uzbek (choose in the settings) and understands all three, even mixed in one sentence.

Click him to type. On Linux you can also hold him and talk.

## Privacy

- The microphone for his name is processed **only on your computer**. Nothing is recorded until he hears his name. Voice is off until you switch it on.
- These go to the AI you chose (Google Gemini at first) when he cannot do the request himself: your question (text or the recording), the last few messages, and a few facts for the answer: the time, battery, disk space, reminders, Claude and Codex limits, how many tasks and unread messages you have. A screenshot or the clipboard goes only when the request needs it. If he runs a command, reads a file or lists windows to help you, the result goes there too. Google's terms for free keys apply, so do not send secrets.
- The key is kept only on your computer: on Linux in `~/.config/desk-pet/<AI>.key`, on Windows and macOS in the settings folder of the app. It is sent only to the AI it belongs to.
- The autopilot (off until you switch it on) sends at each step the names of the window's buttons and fields with the text in them, and a screenshot of the window only when the program does not name its buttons. Password fields never go. [Details](docs/linux.md#autopilot).
- With Ollama your questions do not leave the computer.
- Commands that can change something wait for your **Run** button. Files that look like keys or passwords he does not open by himself; a command that touches them always asks first.
- Claude and Codex limits are read from the files those programs already keep. Claude's are asked from Anthropic with your own login, without using up your limits.
- Mail is read-only. Only the senders' names and the number of unread messages are stored, on your computer.
- He looks for new versions on GitHub and installs them only after you say so, and only if their signature is right. You can switch this off.
- No analytics, no server of mine.

## For developers

| Folder | What is there |
|---|---|
| [`extension/`](extension) | the Linux version: a GNOME extension in JavaScript with helpers in Python |
| [`app/`](app) | the Windows and macOS version: [Tauri](https://tauri.app), a window in JavaScript and a program in Rust |
| `extension/desk-pet@clowdy/sprites.js`, `options.js`, `quick.js`, `logic.js`, `asklogic.js`, `i18n.js` | shared by all: drawings, looks, simple commands. `app/` takes them when it is built, so a new hat appears everywhere |

Linux:

```bash
./install.sh --link                        # run from this folder
gjs -m tests/run.js                        # logic and looks
python3 -m unittest discover -s tests      # helpers, installer, privacy check
tests/shell/run-headless.sh tests/shell/wtest-look.js /tmp/pet   # a real GNOME Shell without a screen
tools/pictures.sh /tmp/pet-pictures        # the pictures above
```

Windows and macOS (you need Node.js and [Rust](https://tauri.app/start/prerequisites/)):

```bash
cd app && npm ci
npm test                                   # talking to the AI and the shared files
npx tauri dev                              # run from this folder
```

Every push is tried on a real Windows and a real macOS: a robot installs the old version, clicks, types, carries the ghost and lets him update himself. To release: `tools/release.sh`.

The ghost is drawn by code (`sprites.js`), there are no image files. To add a hat, add a few rows of pixels there and a name in `options.js`.

## Thanks

Voice: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0), the Russian model by [Alpha Cephei](https://huggingface.co/alphacep/vosk-model-small-streaming-ru) (Apache 2.0), the English model by [Kroko](https://huggingface.co/Banafo/Kroko-ASR) (CC BY-SA), the Uzbek model and [Vosk](https://github.com/alphacep/vosk-api) by [Alpha Cephei](https://alphacephei.com/vosk/models) (Apache 2.0). The models are downloaded when you switch the voice on and are not part of this repository.

The code is under the [MIT licence](LICENSE). This is a hobby project, not connected with Google, Anthropic, OpenAI, GNOME, Microsoft or Apple.
