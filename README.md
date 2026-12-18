<p align="center"><img src="docs/hero.png" alt="Pixel ghosts in different colours, shapes and hats" width="100%"></p>

<h1 align="center"><img src="data/icon.svg" width="40" alt=""> Ghostling</h1>

<p align="center">A small glowing ghost that lives on your GNOME desktop, keeps you company and does what you ask.<br>
<a href="README.ru.md">По-русски</a></p>

<p align="center"><img src="docs/demo.en.gif" alt="The ghost says hi, flies across the desktop, puts on a wizard hat and turns into a cat" width="800"></p>

## What he does

- **Lives on the desktop.** He hovers, blinks, looks at your pointer, flies around, falls asleep when you leave and puts on headphones when music plays. Drag him anywhere, pet him, poke him.
- **Does simple things at once.** "Louder", "open downloads", "pause", "remind me in 20 minutes to drink tea": no internet, no key, no waiting.
- **Answers questions** with a free Gemini key. He can look at your screen when you ask, find files, open apps and play music.
- **Comes when called.** Say "Hey, Boo" (or any name you give him). The name is recognised on your computer, offline.
- **Takes care of you.** Breaks, water, lunch, rest for your eyes, time to sleep. Each reminder can be switched off.
- **Is light.** Hovering takes 1 to 3% of one processor core, calling by name about 3% more and 120 MB of memory.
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

Out of the box he is the classic ghost. From there: 5 shapes, 10 body colours, 10 glows, 6 kinds of eyes, 12 hats, things for his face and neck, 4 sizes, his temper, how much he talks, sparkles in flight. Or press **Surprise me**.

<p align="center"><img src="docs/looks.png" alt="All shapes, colours, hats and moods" width="800"></p>
<p align="center"><img src="docs/settings.en.png" alt="The settings window with a live preview" width="440"> <img src="docs/menu.en.png" alt="The right-click menu" width="360"></p>

## Install

You need **GNOME Shell 50** on Wayland (made and tested on Ubuntu 26.04).

```bash
git clone https://github.com/Clowdyyy/desk-pet.git
cd desk-pet
./install.sh
```

Log out and back in: he will be waiting in the corner. Right-click him for the menu. The settings are an app of their own, **Ghostling**, in your app list.

Extras, add them now or later:

| Command | Adds |
|---|---|
| `./install.sh --voice` | calling him by name, English or Russian, about 100 MB |
| `./install.sh --mail` | news about unread Gmail, through the Google account in GNOME settings |

To update: `git pull && ./install.sh`, then log out and back in. To remove: `./uninstall.sh`.

### Gemini key

1. Get a free key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Copy it, right-click the ghost and choose **Paste the Gemini key**. It also works in Settings, Assistant.

### If he does not hear his name

Right-click him, **Teach me my name**, and say "Hey, Boo" four times. He remembers how it sounds in your voice. Loud music or TV nearby still makes it harder.

## Things to say

| | |
|---|---|
| "volume 30", "mute", "next song" | "open YouTube", "open downloads" |
| "remind me in 10 minutes to call mum" | "turn off wifi", "lock the screen" |
| "put on a crown", "become a cat" | "what time is it?", "how much battery is left?" |
| "what does this error on the screen mean?" | "find my presentation" |

Click him to type, or hold him to talk.

## Privacy

- The microphone for his name is processed **only on your computer**. Nothing is recorded until he hears his name. Voice is off until you switch it on.
- These go to Google Gemini when he cannot do the request himself: your question (text or the recording), the last few messages, and a few facts for the answer: the time, battery, disk space, reminders, Claude and Codex limits, how many tasks and unread messages you have. A screenshot or the clipboard goes only when the request needs it. If he runs a command, reads a file or lists windows to help you, the result goes there too. Google's terms for free keys apply, so do not send secrets.
- The key is kept in `~/.config/desk-pet/gemini.key`, readable only by you.
- Commands that can change something wait for your **Run** button. Files that look like keys or passwords he does not open by himself; a command that touches them always asks first.
- Claude and Codex limits are read from the files those programs already keep. Claude's are asked from Anthropic with your own login, without using up your limits.
- Mail is read-only. Only the senders' names and the number of unread messages are stored, on your computer.
- No analytics, no server of mine.

## For developers

```bash
./install.sh --link                        # run from this folder
gjs -m tests/run.js                        # logic and looks
python3 -m unittest discover -s tests      # helpers, installer, privacy check
tests/shell/run-headless.sh tests/shell/wtest-look.js /tmp/pet   # a real GNOME Shell without a screen
tools/pictures.sh /tmp/pet-pictures        # the pictures above
```

The ghost is drawn by code (`sprites.js`), there are no image files. To add a hat, add a few rows of pixels there and a name in `options.js`.

## Thanks

Voice: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0), the Russian model by [Alpha Cephei](https://huggingface.co/alphacep/vosk-model-small-streaming-ru) (Apache 2.0), the English model by [Kroko](https://huggingface.co/Banafo/Kroko-ASR) (CC BY-SA). They are downloaded by the installer and are not part of this repository.

The code is under the [MIT licence](LICENSE). This is a hobby project, not connected with Google, Anthropic, OpenAI or GNOME.
