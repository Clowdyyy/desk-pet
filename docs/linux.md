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

## Only in this version

Voice and coming when called, looking at the screen, finding and reading files, commands in the terminal (each waits for your Run button), mail, headphones when music plays. It lives in the [`extension/`](../extension) folder.
