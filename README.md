<p align="center"><img src="docs/hero.png" alt="Pixel ghosts in different colours, shapes and hats" width="100%"></p>

<h1 align="center"><img src="data/icon.svg" width="96" alt=""><br> Ghostling</h1>

<p align="center">A small glowing ghost that lives on your GNOME desktop, keeps you company and does what you ask.<br>
<a href="README.ru.md">По-русски</a></p>

<p align="center"><img src="docs/demo.en.gif" alt="The ghost says hi, flies across the desktop, puts on a wizard hat and turns into a cat" width="800"></p>

## What he does

- **Lives on the desktop.** He hovers, blinks, looks at your pointer, flies around, falls asleep when you leave and puts on headphones when music plays. He can visit all your monitors. Drag him anywhere, pet him, poke him.
- **Does simple things at once.** "Louder", "open downloads", "pause", "remind me in 20 minutes to drink tea": no internet, no key, no waiting.
- **Answers questions** with a free Gemini key, or through Claude, OpenAI, OpenRouter, Groq or Ollama. He can look at your screen when you ask, find files, open apps and play music.
- **Comes when called.** Say "Hey, Boo" (or any name you give him). The name is recognised on your computer, offline.
- **Takes care of you.** Breaks, water, lunch, rest for your eyes, time to sleep. Each reminder can be switched off.
- **Is light.** About 3% of one processor core for hovering and the same for hearing his name. [Exact numbers](#performance).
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

### Connect an AI

He does simple commands by himself. For questions choose an AI in the **Ghostling** app, on the Assistant page:

| AI | Key | Hears your voice | Sees the screen |
|---|---|---|---|
| **Gemini** (the default) | [free](https://aistudio.google.com/apikey) | yes | yes |
| **Claude** | [paid](https://platform.claude.com/settings/keys) | on the computer* | yes |
| **OpenAI** | [paid](https://platform.openai.com/api-keys) | yes | yes |
| **OpenRouter** | [has free models](https://openrouter.ai/settings/keys) | on the computer* | depends on the model |
| **Groq** | [has free requests](https://console.groq.com/keys) | yes | yes |
| **Ollama** | none, everything stays on your computer | on the computer* | depends on the model |
| **Another server** with an OpenAI-compatible API | if it asks for one | on the computer* | depends on the model |

\* Your computer recognises the speech; this needs `./install.sh --voice`.

<p align="center"><img src="docs/assistant.en.png" alt="The Assistant page: which AI answers, its key and model" width="440"></p>

Copy the key, right-click the ghost and choose **Paste the AI key**: he can usually tell whose key it is. Or paste it in the app. You can also name your own model. A ChatGPT or Claude subscription is not a key. Only Gemini finds music by name; with the others Spotify's search opens.

What was tested: Gemini and Ollama for real, the others against a test server that follows their documentation, and against the real servers up to the key check. If something is wrong, please open an issue.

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

## Performance

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/load.en.dark.svg">
  <img src="docs/load.en.light.svg" width="760" alt="Processor: 0.6 to 3.4% of one core. Memory: 5 MB, with voice 120 MB more">
</picture>

| What is running | Processor, % of one core | Memory |
|---|---|---|
| The ghost, not hovering | 0.7% | about 5 MB |
| Hovering smoothly, 30 frames a second | 2.7–3.3% | the same 5 MB |
| Hovering economically (by itself on battery) | 0.6% | the same 5 MB |
| Waiting for his name (voice, optional) | 2.6–3.4% | 120 MB |

Gemini's answer in everyday use: 1–3 s for a short typed question, 3–6 s by voice. Ollama with `qwen3:4b-instruct` on the same laptop, without a graphics card: 90 s for the first question, then 12–36 s. Simple commands ("louder", "open YouTube") are done on the spot, without an AI.

**Tested on:** a laptop with an Intel Core i5-1335U (10 cores, 12 threads), Intel Iris Xe graphics, 16 GB of memory, Ubuntu 26.04.1, Linux 7.0, GNOME Shell 50.1, Wayland, Python 3.14. Other computers and GNOME versions have not been tested yet.

**How it was measured:** hovering and memory in a separate GNOME Shell with a 1920×1080 screen at 60 Hz, 7 seconds for each mode, next to the same GNOME without the ghost (0–0.3% by itself). Voice on an ordinary desktop. With several monitors hovering may cost more. To repeat: `tests/shell/run-headless.sh tests/shell/wtest-load.js /tmp/load`.

## Privacy

- The microphone for his name is processed **only on your computer**. Nothing is recorded until he hears his name. Voice is off until you switch it on.
- These go to the AI you chose (Google Gemini at first) when he cannot do the request himself: your question (text or the recording), the last few messages, and a few facts for the answer: the time, battery, disk space, reminders, Claude and Codex limits, how many tasks and unread messages you have. A screenshot or the clipboard goes only when the request needs it. If he runs a command, reads a file or lists windows to help you, the result goes there too. Google's terms for free keys apply, so do not send secrets.
- The key is kept in `~/.config/desk-pet/<AI>.key`, readable only by you. It is sent only to the AI it belongs to.
- With Ollama your questions do not leave the computer.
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
