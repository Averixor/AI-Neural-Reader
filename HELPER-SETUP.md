# Local helper distribution requirement

AI Neural Reader **1.1.4** очікує локальну службу **1.1.0** на `http://127.0.0.1:8765`.

Розширення **автоматично визначає ОС** (Linux, Windows, macOS, ChromeOS) через `chrome.runtime.getPlatformInfo` і показує **готову команду встановлення** у Settings та на сторінці чату. Chrome **не може** сам запускати термінал або інсталятор — це обмеження безпеки на всіх платформах.

## Linux

У Settings натисніть «Копіювати команду». Еквівалент:

```bash
ver=$(curl -sf https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) \
  && curl -fL -o /tmp/ai-neural-reader-install-helper.sh \
  "https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper.sh" \
  && sh /tmp/ai-neural-reader-install-helper.sh
```

Інсталятор:

- ставить user systemd unit `ai-tts-helper.service` без root;
- генерує або **зберігає** існуючий pairing token (повторний запуск безпечний);
- за замовчуванням додає українську та російську Piper-моделі з перевіркою SHA-256;
- друкує токен і шлях `~/.config/ai-tts-helper/token`.

Перезапуск:

```bash
systemctl --user enable ai-tts-helper.service
systemctl --user restart ai-tts-helper.service
```

Видалення: `~/.local/share/ai-neural-reader/uninstall.sh` (`--purge` також прибирає token і конфіг).

## Windows

У Settings скопіюйте PowerShell-команду або виконайте:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ver=(Invoke-RestMethod 'https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits')[0].version; $p=$env:TEMP\ai-neural-reader-install-helper.ps1; Invoke-WebRequest -Uri \"https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper.ps1\" -OutFile $p; & $p"
```

Потрібні **Python 3.10+** і **PowerShell 5.1+**. Інсталятор:

- створює Scheduled Task `AI-Neural-Reader-Helper` (запуск при вході користувача);
- token: `%USERPROFILE%\.config\ai-tts-helper\token`;
- файли: `%USERPROFILE%\.local\share\ai-neural-reader\`.

Перезапуск:

```powershell
Stop-ScheduledTask -TaskName 'AI-Neural-Reader-Helper' -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName 'AI-Neural-Reader-Helper'
```

Видалення: `%USERPROFILE%\.local\share\ai-neural-reader\uninstall.ps1` (параметр `-Purge` прибирає token).

## macOS

У Settings скопіюйте команду для Terminal або виконайте:

```bash
ver=$(curl -sf https://api.github.com/gists/e5b5ce0cd67d6480cd79d481f0f6de4d/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) \
  && curl -fL -o /tmp/ai-neural-reader-install-helper-macos.sh \
  "https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/$ver/install-helper-macos.sh" \
  && bash /tmp/ai-neural-reader-install-helper-macos.sh
```

Потрібні **python3** (Xcode CLT або python.org) і **curl**. Інсталятор:

- створює LaunchAgent `com.ainr.tts-helper`;
- token: `~/.config/ai-tts-helper/token`;
- лог: `~/.local/share/ai-neural-reader/helper.log`.

Перезапуск:

```bash
launchctl kickstart -k gui/$UID/com.ainr.tts-helper
```

Видалення: `~/.local/share/ai-neural-reader/uninstall-macos.sh` (`--purge` прибирає token).

## ChromeOS (Chromebook)

Увімкніть **Linux (Crostini)** у Settings Chrome OS, відкрийте термінал Linux і виконайте **Linux-команду** з розділу Linux вище. Helper працює всередині контейнера penguin, не в самому Chrome.

## Android / мобільний Chrome

Локальний helper **не підтримується**. Використовуйте desktop Chrome на Linux, Windows або macOS.

## Після встановлення

1. Скопіюйте pairing token з виводу інсталятора або з token-файлу.
2. AI Neural Reader → Settings → Helper token → **«Під’єднати»**.
3. Оновіть сторінку AI-чату.

## Стани в Settings

1. **Службу не знайдено** — helper не встановлений або зупинений.
2. **Служба працює · потрібен токен** — `/health` ok, токена ще немає.
3. **Токен не підходить** — helper відхилив token (401).
4. **Підключено** — pairing підтверджено.

## Публічний Gist

`https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`

Bootstrap-скрипти (`install-helper.sh`, `install-helper.ps1`, `install-helper-macos.sh`) завантажують файли з Gist і перевіряють `MANIFEST.sha256` перед запуском платформного `install.*`.

## Стан дистрибуції

1. Джерело: `helper-service-1.1.0/` (Linux, Windows, macOS installers).
2. Helper **не входить** у Store ZIP — лише файли розширення.
3. Online Neural Voices потребують явної згоди; Piper лишається локальним.
