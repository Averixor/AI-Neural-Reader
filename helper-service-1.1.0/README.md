# AI Neural Reader Legacy Helper 1.1.0 — optional Advanced mode

> **AI Neural Reader 2.0.0 does not require this Helper.** Zero Setup uses Chrome System TTS and on-device Local Neural models inside the extension. Install this localhost companion only if you explicitly enable **Legacy Helper (Advanced)** in Settings.

The Helper is retained for the legacy 1.1.4 workflow and for users who deliberately choose the Advanced localhost backend. It binds only to `127.0.0.1:8765` (or another loopback port preserved in the live config) and protects voice, synthesis and statistics endpoints with a pairing token. The unauthenticated `/health` endpoint exposes service capability/status data only.

## What it actually provides

- Microsoft Neural speech through `edge-tts` after the user enables online Neural Voices. Ukrainian and Russian are the Helper's free languages; English, Spanish, German, French and Polish require a Premium license configured for the Helper.
- Optional local Piper fallback for Ukrainian and Russian. The default installer downloads these two model pairs from Hugging Face and verifies their fixed SHA-256 hashes. **The models are not bundled in this Gist or in the Helper archive.** Pass `--without-piper` on Linux/macOS or `-WithoutPiper` on Windows to omit them.
- An in-memory audio cache and aggregate in-memory reliability counters. It does not store chat text or browsing history.

Installing the Helper therefore requires internet access to GitHub Gist and PyPI, and—unless Piper is disabled—to Hugging Face. Microsoft receives selected text and synthesis settings only when the online Helper backend is enabled and used.

## Supported platforms

Installer implementations are provided for desktop Linux, Windows and macOS. Chromebook use routes through Linux (Crostini) and depends on localhost forwarding in the device configuration; it is not a native ChromeOS service. Mobile Chrome is unsupported.

AI Neural Reader detects the platform and shows the matching command in the Advanced Helper section. Chrome cannot execute an OS installer itself, so the user must run the command once in a terminal or PowerShell.

## Linux

Requirements: `curl`, `sha256sum`, a Python 3.10+ interpreter with working `venv`/`pip`, and `systemctl --user` unless installing with `--no-start`.

```bash
ver=$(curl -sf https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) \
  && curl -fL -o /tmp/ai-neural-reader-install-helper.sh \
  "https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper.sh" \
  && sh /tmp/ai-neural-reader-install-helper.sh
```

The bootstrap resolves one Gist revision, downloads the files listed by `MANIFEST.sha256`, verifies them and then starts `install.sh`. Default paths are `$XDG_DATA_HOME/ai-neural-reader` and `$XDG_CONFIG_HOME/ai-tts-helper`, falling back to `~/.local/share/ai-neural-reader` and `~/.config/ai-tts-helper`.

Restart: `systemctl --user restart ai-tts-helper.service`<br>
Uninstall: `~/.local/share/ai-neural-reader/uninstall.sh` (`--purge` also removes the config and pairing token; adjust the path when `XDG_DATA_HOME` is set).

## Windows (PowerShell)

Requirements: Python 3.10+ available as `python`, `curl.exe`, and PowerShell 5.1+.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ver=(Invoke-RestMethod 'https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits')[0].version; $p=$env:TEMP\ai-neural-reader-install-helper.ps1; Invoke-WebRequest -Uri \"https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper.ps1\" -OutFile $p; & $p"
```

The installer creates the per-user Scheduled Task `AI-Neural-Reader-Helper`. The pairing token is stored in `%USERPROFILE%\.config\ai-tts-helper\token`; installed files and downloaded models are under `%USERPROFILE%\.local\share\ai-neural-reader`.

## macOS (Terminal)

Requirements: `python3` with working `venv`/`pip`, `curl`, and `shasum`.

```bash
ver=$(curl -sf https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) \
  && curl -fL -o /tmp/ai-neural-reader-install-helper-macos.sh \
  "https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper-macos.sh" \
  && bash /tmp/ai-neural-reader-install-helper-macos.sh
```

The installer creates LaunchAgent `com.ainr.tts-helper`. The default pairing-token path is `~/.config/ai-tts-helper/token`.

## After installation

1. In AI Neural Reader 2.0 Settings, enable **Legacy Helper (Advanced)**.
2. Copy the pairing token printed by the installer or read it from the token file.
3. Paste it into **Helper token** and select **Connect**.
4. Enable online Neural Voices only if you agree to send selected text and synthesis settings to Microsoft.

## Files in this Gist

| File | Purpose |
| --- | --- |
| `install-helper.sh` / `.ps1` / `-macos.sh` | revision-pinned bootstrap and SHA-256 verification |
| `install.sh` / `install.ps1` / `install-macos.sh` | platform installer |
| `uninstall.sh` / `uninstall.ps1` / `uninstall-macos.sh` | removal |
| `server.py` | loopback Helper 1.1.0 |
| `requirements-*.txt` | pinned Python dependencies |
| `config.example.json` | example only; not the live config |
| `MANIFEST.sha256` | checksums of every downloaded payload file |

Support: `averixor@outlook.com`
