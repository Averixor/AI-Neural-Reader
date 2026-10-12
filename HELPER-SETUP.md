# Legacy Helper 1.1.0 — optional Advanced setup

AI Neural Reader **2.0.0 не потребує Helper** для звичайного озвучування. Zero Setup використовує System TTS і Local Neural усередині розширення. Локальна служба **1.1.0** на `http://127.0.0.1:8765` лишається лише для явно ввімкненого режиму **Legacy Helper (Advanced)** та для старої лінійки 1.1.4.

Розширення автоматично визначає ОС через `chrome.runtime.getPlatformInfo` і показує готову команду в Advanced-секції Settings. Chrome не може сам запускати термінал або інсталятор.

Фактичні можливості Helper:

- Microsoft Neural через `edge-tts`: UK/RU без Premium, EN/ES/DE/FR/PL лише з **шестизначним Premium-кодом** (літери та цифри) у Helper allowlist;
- необов'язковий Piper fallback для UK/RU: стандартний інсталятор **завантажує** моделі з Hugging Face і перевіряє SHA-256; моделей немає ані в Gist, ані в helper-архіві;
- лише loopback-з'єднання та **шестизначний Helper token**; текст не зберігається.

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
- генерує або **зберігає** існуючий шестизначний Helper token (повторний запуск безпечний; старі довгі hex мігрують у 6 символів);
- за замовчуванням завантажує українську та російську Piper-моделі з Hugging Face і перевіряє SHA-256 (`--without-piper` вимикає це);
- друкує рядок `Helper token (6 letters/digits): XXXXXX` і шлях `~/.config/ai-tts-helper/token`.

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

Увімкніть **Linux (Crostini)** у Settings Chrome OS, відкрийте термінал Linux і виконайте Linux-команду вище. Це не нативна служба ChromeOS: доступ із Chrome до loopback контейнера залежить від конфігурації переспрямування localhost, тому цей шлях не гарантується на кожному Chromebook.

## Android / мобільний Chrome

Локальний helper **не підтримується**. Використовуйте desktop Chrome на Linux, Windows або macOS.

## Після встановлення

1. Скопіюйте **шестизначний** Helper token з виводу інсталятора або: `cat ~/.config/ai-tts-helper/token`.
2. AI Neural Reader → Settings → Helper token → вставте код → **«Під’єднати»**.
3. (Опційно) Premium: `python3 tools/issue-premium-key.py` → додайте код у `config.js` (`premiumAllowlistCodes`) і `~/.config/ai-tts-helper/premium-allowlist.txt` → Settings → Premium → **Активувати**.
4. Оновіть сторінку AI-чату.

## Стани в Settings

1. **Службу не знайдено** — helper не встановлений або зупинений.
2. **Служба працює · потрібен токен** — `/health` ok, шестизначного коду ще немає в Chrome.
3. **Токен не підходить** — helper відхилив код (401); перечитайте token-файл.
4. **Підключено** — шестизначний Helper token підтверджено.

## Публічний Gist

`https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`

Bootstrap-скрипти (`install-helper.sh`, `install-helper.ps1`, `install-helper-macos.sh`) завантажують файли з Gist і перевіряють `MANIFEST.sha256` перед запуском платформного `install.*`.

## Стан дистрибуції

1. Джерело: `helper-service-1.1.0/` (Linux, Windows, macOS installers).
2. Helper **не входить** у Store ZIP — лише файли розширення.
3. Helper є необов'язковим у 2.0.0; online Neural Voices потребують явної згоди, а Piper лишається локальним.
