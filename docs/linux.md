<p><a href="../README.md">← Ghostling</a></p>

# Ghostling for Linux (GNOME)

## Install

You need **GNOME Shell 48, 49, 50 or 51** on Wayland (made on Ubuntu 26.04 with GNOME 50; the other versions are tried in a GNOME Shell without a screen on Fedora).

```bash
git clone https://github.com/Clowdyyy/desk-pet.git
cd desk-pet
./install.sh
```

Log out and back in: he flies in, says hello and helps you set him up (a name, a look, a key for the AI, the voice). Every question can be skipped, and **Meet me again** in his menu brings them back. Right-click him for the menu. The settings are an app of their own, **Ghostling**, in your app list.

Extras, add them now or later:

| Command | Adds |
|---|---|
| `./install.sh --voice` | calling him by name, in the language of his settings (English, Russian or Uzbek), about 100 MB; `--voice=uz` for Uzbek |
| `./install.sh --mail` | news about unread Gmail, through the Google account in GNOME settings |

When a new version is out, he flies up and asks. Press **Update**: he shows a progress bar and comes back new in a few seconds, without logging out. If you installed him with `--link`, use `git pull` instead. To remove: `./uninstall.sh`.

## If he does not hear his name

Right-click him, **Teach me my name**, and say "Hey, Boo" four times. He remembers how it sounds in your voice. Loud music or TV nearby still makes it harder.

## Performance

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="load.en.dark.svg">
  <img src="load.en.light.svg" width="760" alt="Processor: 0.6 to 3.4% of one core. Memory: 5 MB, with voice 120 MB more">
</picture>

| What is running | Processor, % of one core | Memory |
|---|---|---|
| The ghost, not hovering | 0.7% | about 5 MB |
| Hovering smoothly, 30 frames a second | 2.7–3.3% | the same 5 MB |
| Hovering economically (by itself on battery) | 0.6% | the same 5 MB |
| Waiting for his name (voice, optional) | 2.6–3.4% | 120 MB |

Gemini's answer in everyday use: 1–3 s for a short typed question, 3–6 s by voice. Ollama with `qwen3:4b-instruct` on the same laptop, without a graphics card: 90 s for the first question, then 12–36 s. Simple commands ("louder", "open YouTube") are done on the spot, without an AI.

**Tested on:** a laptop with an Intel Core i5-1335U (10 cores, 12 threads), Intel Iris Xe graphics, 16 GB of memory, Ubuntu 26.04.1, Linux 7.0, GNOME Shell 50.1, Wayland, Python 3.14. The numbers for other computers have not been measured yet.

**How it was measured:** hovering and memory in a separate GNOME Shell with a 1920×1080 screen at 60 Hz, 7 seconds for each mode, next to the same GNOME without the ghost (0–0.3% by itself). Voice on an ordinary desktop. With several monitors hovering may cost more. To repeat: `tests/shell/run-headless.sh tests/shell/wtest-load.js /tmp/load`.

## Autopilot

He can do a task in a program for you: "message Aziz in Telegram that the meeting is cancelled". He looks at the window, flies to the right place, clicks and types, in any language, Cyrillic and Uzbek included. Simple things like "scroll down", "next tab", "back" or "open Telegram" are done at once, without the AI.

**To switch it on:** right-click him, **Settings**, **Assistant**, **Autopilot**. The first time he asks to switch on accessibility for programs: it lets him read their buttons and fields by name, no screen reader starts. If you say no, he looks at screenshots instead, which is slower. Programs that are already open see it after a restart, Telegram and other Qt programs after you log in again. When you uninstall him, he switches back off what he switched on.

**Three ways to help** (chosen in the same place, or by the words of the request):

- **Does it himself:** clicks and types.
- **Shows where to click:** draws a frame around the place and says what to press, but presses nothing himself. Ask "show me where…" or "show me how…".
- **Shows the plan first:** lists the steps and waits for your yes. Ask "what would you do to…".

**He asks first:**

- Before he sends a message or closes a window, a tab or a program, he shows what he is about to do and counts down 5 seconds. **Cancel** stops it, **Now** does it at once. If you move the mouse, the countdown waits for your button.
- Before deleting something, typing a password or paying, he waits for **Yes**. Silence means no.
- He never reads what is in a password field.

**To stop him at once:** press Esc twice within a second, click or press any key yourself, or say "stop" (with the voice on). Just moving the mouse does not stop him.

**What goes to the AI:** at each step your request, the program's name, the window title, the names, kinds and places of up to 150 of its buttons and fields with the text in them, and the steps already done. A screenshot of the window goes only when the program does not name its buttons. Password fields never go.

**Speed** (the laptop below, in a test GNOME Shell): a look at the window takes 15–80 ms, a click comes 43 ms after the AI's line, Gemini Flash-Lite's first line comes in about 1 s.

## Only in this version

The autopilot, voice and coming when called, looking at the screen, finding and reading files, commands in the terminal (each waits for your Run button), mail, headphones when music plays. It lives in the [`extension/`](../extension) folder.
