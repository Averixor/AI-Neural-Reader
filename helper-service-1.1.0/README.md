# AI Neural Reader helper 1.1.0 — installer / support

Companion для Chrome-розширення **AI Neural Reader**. Helper слухає лише `127.0.0.1:8765`, надає Microsoft Neural TTS для 7 мов і локальний Piper (UK/RU у комплекті).

**Підтримувані desktop-платформи:** Linux, Windows, macOS. На Chromebook — Linux (Crostini). Мобільний Chrome не підтримується.

Розширення **1.1.4+** автоматично визначає вашу ОС і показує готову команду в Settings. Chrome **не може** сам запускати інсталятор — виконайте команду один раз у терміналі/PowerShell.

## Linux

```bash
ver=$(curl -sf https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) \
  && curl -fL -o /tmp/ai-neural-reader-install-helper.sh \
  "https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper.sh" \
  && sh /tmp/ai-neural-reader-install-helper.sh
```

Bootstrap перевіряє `MANIFEST.sha256`, потім запускає `install.sh` (user systemd unit, pairing token у `~/.config/ai-tts-helper/token`). Живий конфіг — `~/.config/ai-tts-helper/config.json`; не копіюйте `config.example.json`. На Debian/Ubuntu інсталятор сам знаходить Python 3.10+ з робочим `venv`/`pip` і ставить user-unit без sandbox-директив, які падають з `status=218/CAPABILITIES`.

Перезапуск: `systemctl --user restart ai-tts-helper.service`  
Видалення: `~/.local/share/ai-neural-reader/uninstall.sh` (`--purge` — також token)

## Windows (PowerShell)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ver=(Invoke-RestMethod 'https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits')[0].version; $p=$env:TEMP\ai-neural-reader-install-helper.ps1; Invoke-WebRequest -Uri \"https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper.ps1\" -OutFile $p; & $p"
```

Потрібні Python 3.10+ і PowerShell 5.1+. Scheduled Task `AI-Neural-Reader-Helper`, token у `%USERPROFILE%` → `.config\ai-tts-helper\token`.

## macOS (Terminal)

```bash
ver=$(curl -sf https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) \
  && curl -fL -o /tmp/ai-neural-reader-install-helper-macos.sh \
  "https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper-macos.sh" \
  && bash /tmp/ai-neural-reader-install-helper-macos.sh
```

LaunchAgent `com.ainr.tts-helper`, token у `~/.config/ai-tts-helper/token`.

## Після встановлення

1. Скопіюйте pairing token з виводу інсталятора.
2. AI Neural Reader → Settings → Helper token → **Під’єднати**.
3. Увімкніть згоду на online Neural Voices за потреби.

## Файли в цьому Gist

| Файл | Призначення |
| --- | --- |
| `install-helper.sh` / `.ps1` / `-macos.sh` | Bootstrap з перевіркою SHA-256 |
| `install.sh` / `install.ps1` / `install-macos.sh` | Основний інсталятор |
| `uninstall.sh` / `.ps1` / `-macos.sh` | Видалення |
| `server.py` | Helper 1.1.0 |
| `MANIFEST.sha256` | Контрольні суми всіх файлів |

Контакт: `averixor@outlook.com`
