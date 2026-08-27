# Local helper distribution requirement

AI Neural Reader 1.1.1 очікує локальну службу 1.1.0 на `http://127.0.0.1:8765`.

Публічний helper-пакет встановлюється без root-доступу командою `./install.sh`, створює user systemd unit, генерує приватний pairing token і за замовчуванням додає українську та російську Piper-моделі з перевіркою SHA-256. Видалення виконується `./uninstall.sh`; ключ `--purge` також видаляє конфігурацію й token.

Публічна installer/support сторінка: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`.

На поточному ноутбуці служба вже встановлена як user systemd unit `ai-tts-helper.service`, запускається автоматично та надає:

- Microsoft Neural Voices для 7 мов: української, російської, англійської, іспанської, німецької, французької та польської (по два голоси на мову);
- автоматичне визначення цих 7 мов;
- локальний Piper fallback для мов зі встановленими моделями (у комплектній конфігурації — українська та російська);
- pairing token для захисту loopback API.
- необов'язковий token-protected `/stats` лише з чотирма агрегатами надійності в оперативній пам'яті;
- обмежений 22 секундами час обробки одного запиту, щоб відповідь завершувалася до 30-секундної межі fetch у Manifest V3 service worker.

Поточна локальна служба оновлена до `1.1.0`; `enable_stats_endpoint` увімкнено. Без pairing token `/stats` повертає HTTP 401, а після перезапуску всі helper-агрегати обнуляються. Стан «Сервіс готовий» у налаштуваннях тепер вимагає не лише `/health`, а й успішну автентифіковану перевірку `/voices`. Premium-мови (en, es, de, fr, pl) вимагають ліцензії: SHA-256 ключа в `premium-allowlist.txt` або збіг із `premium-token`. Ключ видають командою `python3 tools/issue-premium-key.py`.

## Стан дистрибуції

1. Linux helper installer опубліковано на HTTPS-сторінці `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`.
2. Сторінка містить SHA-256 manifest, pinned requirements та інструкції встановлення/видалення; публічний bootstrap перевірено в ізольованих XDG-каталогах.
3. Стабільне посилання додано до семи локалізованих описів і поля support URL у чернетці Chrome Web Store.
4. Helper, Python-файли, systemd unit і приватний token не входять до Store ZIP: там є лише файли розширення з `manifest.json` у корені.
5. Описи й privacy disclosure пояснюють, що Microsoft Neural Voices потребують інтернету та явної згоди, а Piper працює локально.
