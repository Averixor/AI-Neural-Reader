const GIST_ID = "e5b5ce0cd67d6480cd79d481f0f6de4d";
const GIST_API = `https://api.github.com/gists/${GIST_ID}`;
const GIST_RAW = `https://gist.githubusercontent.com/Averixor/${GIST_ID}/raw`;
const LINUX_HELPER_INSTALL =
  `ver=$(curl -sf ${GIST_API}/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) && curl -fL -o /tmp/ai-neural-reader-install-helper.sh "${GIST_RAW}/$ver/install-helper.sh" && sh /tmp/ai-neural-reader-install-helper.sh`;
const MACOS_HELPER_INSTALL =
  `ver=$(curl -sf ${GIST_API}/commits | grep -o '"version": "[^"]*"' | head -1 | cut -d'"' -f4) && curl -fL -o /tmp/ai-neural-reader-install-helper-macos.sh "${GIST_RAW}/$ver/install-helper-macos.sh" && bash /tmp/ai-neural-reader-install-helper-macos.sh`;
const WINDOWS_HELPER_INSTALL =
  `powershell -NoProfile -ExecutionPolicy Bypass -Command "$ver=(Invoke-RestMethod '${GIST_API}/commits')[0].version; $p=$env:TEMP\\ai-neural-reader-install-helper.ps1; Invoke-WebRequest -Uri '${GIST_RAW}/$ver/install-helper.ps1' -OutFile $p; & $p"`;

globalThis.AI_NTTS_CONFIG = Object.freeze({
  serviceBaseUrl: "http://127.0.0.1:8765",
  tokenStorageKey: "helperToken",
  premiumStorageKey: "premiumLicense",
  premiumContactUrl: "mailto:averixor@outlook.com?subject=AI%20Neural%20Reader%20Premium",
  helperSetupUrl: "https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d",
  helperGistRawBase: GIST_RAW,
  helperGistId: GIST_ID
});

globalThis.AI_NTTS_PLATFORM_GUIDES = Object.freeze({
  linux: Object.freeze({
    id: "linux",
    osName: "Linux",
    supported: true,
    terminalName: "термінал Linux",
    tokenPath: "~/.config/ai-tts-helper/token",
    tokenReadCommand: "cat ~/.config/ai-tts-helper/token",
    installLabel: "Команда встановлення (Linux):",
    installCommand: LINUX_HELPER_INSTALL,
    restartLabel: "Перезапуск служби:",
    restartCommand:
      "systemctl --user enable ai-tts-helper.service\nsystemctl --user restart ai-tts-helper.service",
    healthCheck: "curl -s http://127.0.0.1:8765/health",
    logHint: "journalctl --user -u ai-tts-helper.service -n 30",
    prerequisites: "python3, curl, systemctl --user",
    whyNoAutoInstall:
      "Chrome не дозволяє розширенню самому встановлювати програми — це правило безпеки на Linux, Windows і macOS. Розширення автоматично визначило Linux і показує команди саме для цієї ОС. Виконайте їх один раз у терміналі; далі вставте шестизначний Helper token (літери та цифри).",
    setupSteps: Object.freeze([
      "Відкрийте термінал Linux.",
      "Скопіюйте й виконайте команду встановлення.",
      "Скопіюйте шестизначний Helper token з кінця виводу (або з ~/.config/ai-tts-helper/token).",
      "Settings → Helper token → вставте код → «Під’єднати» → оновіть сторінку чату."
    ]),
    unpairedSteps: Object.freeze([
      "Служба вже працює — потрібен лише шестизначний Helper token.",
      "Скопіюйте код: cat ~/.config/ai-tts-helper/token",
      "Settings → Helper token → «Під’єднати»."
    ]),
    unauthorizedSteps: Object.freeze([
      "Helper token у Chrome не збігається з локальним файлом.",
      "Перечитайте: cat ~/.config/ai-tts-helper/token",
      "Вставте актуальний шестизначний код і натисніть «Під’єднати».",
      "Якщо не допомогло — перезапустіть: systemctl --user restart ai-tts-helper.service"
    ])
  }),
  windows: Object.freeze({
    id: "windows",
    osName: "Windows",
    supported: true,
    terminalName: "PowerShell (Win+X → Windows PowerShell)",
    tokenPath: "%USERPROFILE%\\.config\\ai-tts-helper\\token",
    tokenReadCommand: "Get-Content \"$env:USERPROFILE\\.config\\ai-tts-helper\\token\"",
    installLabel: "Команда встановлення (Windows PowerShell):",
    installCommand: WINDOWS_HELPER_INSTALL,
    restartLabel: "Перезапуск служби (PowerShell):",
    restartCommand:
      "Stop-ScheduledTask -TaskName 'AI-Neural-Reader-Helper' -ErrorAction SilentlyContinue; Start-ScheduledTask -TaskName 'AI-Neural-Reader-Helper'",
    healthCheck: "Invoke-RestMethod http://127.0.0.1:8765/health",
    logHint: "Перевірте «Планувальник завдань» → AI-Neural-Reader-Helper",
    prerequisites: "Python 3.10+ (python.org), PowerShell 5.1+",
    whyNoAutoInstall:
      "Chrome не може сам запускати PowerShell або ставити служби Windows. Розширення визначило Windows і показує готову команду для PowerShell. Запустіть її один раз від імені вашого користувача (ExecutionPolicy Bypass уже в команді).",
    setupSteps: Object.freeze([
      "Відкрийте PowerShell (не обов’язково адміністратор).",
      "Скопіюйте й виконайте команду встановлення.",
      "Скопіюйте шестизначний Helper token з виводу (або Get-Content token-файлу).",
      "Settings → Helper token → вставте код → «Під’єднати» → оновіть сторінку чату."
    ]),
    unpairedSteps: Object.freeze([
      "Helper уже запущено — потрібен шестизначний Helper token.",
      "Get-Content \"$env:USERPROFILE\\.config\\ai-tts-helper\\token\"",
      "Settings → Helper token → «Під’єднати»."
    ]),
    unauthorizedSteps: Object.freeze([
      "Helper token у Chrome не підходить.",
      "Перечитайте token-файл через PowerShell (див. вище).",
      "Вставте актуальний шестизначний код у Settings → «Під’єднати».",
      "Перезапуск: Stop-ScheduledTask / Start-ScheduledTask для AI-Neural-Reader-Helper"
    ])
  }),
  macos: Object.freeze({
    id: "macos",
    osName: "macOS",
    supported: true,
    terminalName: "Terminal (Програми → Утиліти → Terminal)",
    tokenPath: "~/.config/ai-tts-helper/token",
    tokenReadCommand: "cat ~/.config/ai-tts-helper/token",
    installLabel: "Команда встановлення (macOS Terminal):",
    installCommand: MACOS_HELPER_INSTALL,
    restartLabel: "Перезапуск служби (Terminal):",
    restartCommand:
      "launchctl kickstart -k gui/$UID/com.ainr.tts-helper",
    healthCheck: "curl -s http://127.0.0.1:8765/health",
    logHint: "log show --predicate 'process == \"Python\"' --last 5m (або Console.app)",
    prerequisites: "python3 (Xcode CLT або python.org), curl",
    whyNoAutoInstall:
      "Chrome не може сам створити LaunchAgent на macOS. Розширення визначило macOS і показує команду для Terminal. Виконайте її один раз; шестизначний Helper token залишиться локально на Mac.",
    setupSteps: Object.freeze([
      "Відкрийте Terminal.",
      "Скопіюйте й виконайте команду встановлення.",
      "Скопіюйте шестизначний Helper token з кінця виводу.",
      "Settings → Helper token → вставте код → «Під’єднати» → оновіть сторінку чату."
    ]),
    unpairedSteps: Object.freeze([
      "LaunchAgent працює — потрібен шестизначний Helper token.",
      "cat ~/.config/ai-tts-helper/token",
      "Settings → Helper token → «Під’єднати»."
    ]),
    unauthorizedSteps: Object.freeze([
      "Helper token не підходить — перечитайте файл token.",
      "Повторно запустіть installer (код збережеться) або launchctl restart (див. restart).",
      "Settings → Helper token → «Під’єднати»."
    ])
  }),
  chromeos: Object.freeze({
    id: "chromeos",
    osName: "ChromeOS",
    supported: true,
    usesLinuxGuide: true,
    terminalName: "термінал Linux (Crostini) на Chromebook",
    tokenPath: "~/.config/ai-tts-helper/token (у Linux-контейнері)",
    tokenReadCommand: "cat ~/.config/ai-tts-helper/token",
    installLabel: "Спочатку увімкніть Linux на Chromebook, потім у терміналі Linux:",
    installCommand: LINUX_HELPER_INSTALL,
    restartLabel: "Перезапуск (у Linux-контейнері):",
    restartCommand:
      "systemctl --user enable ai-tts-helper.service\nsystemctl --user restart ai-tts-helper.service",
    healthCheck: "curl -s http://127.0.0.1:8765/health",
    logHint: "journalctl --user -u ai-tts-helper.service -n 30",
    prerequisites: "Linux (Crostini) увімкнено в налаштуваннях Chrome OS",
    whyNoAutoInstall:
      "На Chromebook helper ставиться всередині Linux (Crostini), не самим Chrome. Увімкніть Linux у Settings Chrome OS, відкрийте термінал penguin і виконайте Linux-команду нижче.",
    setupSteps: Object.freeze([
      "Chrome OS Settings → Developers → Linux → Увімкнути.",
      "Відкрийте «Terminal» (Linux apps).",
      "Виконайте команду встановлення нижче.",
      "Шестизначний Helper token → Settings → «Під’єднати»."
    ]),
    unpairedSteps: Object.freeze([
      "Helper у Crostini працює — вставте шестизначний Helper token у Settings.",
      "cat ~/.config/ai-tts-helper/token у Linux-терміналі."
    ]),
    unauthorizedSteps: Object.freeze([
      "Оновіть шестизначний Helper token з Linux-контейнера.",
      "systemctl --user restart ai-tts-helper.service"
    ])
  }),
  android: Object.freeze({
    id: "android",
    osName: "Android",
    supported: false,
    terminalName: "—",
    tokenPath: "—",
    tokenReadCommand: "",
    installLabel: "",
    installCommand: "",
    restartLabel: "",
    restartCommand: "",
    healthCheck: "",
    logHint: "",
    prerequisites: "",
    whyNoAutoInstall:
      "Мобільний Chrome не підтримує локальний helper AI Neural Reader. Використовуйте десктопний Chrome на Linux, Windows або macOS.",
    setupSteps: Object.freeze([
      "Встановіть розширення на комп’ютер з Linux, Windows або macOS.",
      "Там виконайте одноразове підключення helper.",
      "На телефоні озвучування недоступне."
    ]),
    unpairedSteps: Object.freeze([]),
    unauthorizedSteps: Object.freeze([])
  }),
  other: Object.freeze({
    id: "other",
    osName: "ваша ОС",
    supported: false,
    terminalName: "термінал системи",
    tokenPath: "~/.config/ai-tts-helper/token",
    tokenReadCommand: "",
    installLabel: "Підтримуються Linux, Windows і macOS:",
    installCommand: "",
    restartLabel: "",
    restartCommand: "",
    healthCheck: "curl -s http://127.0.0.1:8765/health",
    logHint: "",
    prerequisites: "Desktop Chrome на Linux, Windows або macOS",
    whyNoAutoInstall:
      "Chrome не дозволяє автоматично встановлювати локальні програми. AI Neural Reader helper офіційно підтримує Linux, Windows і macOS. Якщо ваша ОС не визначена — напишіть на averixor@outlook.com.",
    setupSteps: Object.freeze([
      "Відкрийте AI Neural Reader на Linux, Windows або macOS.",
      "Виконайте інструкцію для вашої ОС у Settings.",
      "Після «Підключено» поверніться до чату."
    ]),
    unpairedSteps: Object.freeze([]),
    unauthorizedSteps: Object.freeze([])
  })
});
