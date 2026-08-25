# Local helper distribution requirement

AI Neural Reader 1.0.9 очікує локальну службу на `http://127.0.0.1:8765`.

На поточному ноутбуці служба вже встановлена як user systemd unit `ai-tts-helper.service`, запускається автоматично та надає:

- українські Neural Voices Polina й Ostap;
- російські Neural Voices Svetlana й Dmitry;
- локальний Piper fallback для української та російської;
- pairing token для захисту loopback API.
- необов'язковий token-protected `/stats` лише з чотирма агрегатами надійності в оперативній пам'яті;
- обмежений 22 секундами час обробки одного запиту, щоб відповідь завершувалася до 30-секундної межі fetch у Manifest V3 service worker.

Поточна локальна служба оновлена до `1.0.9`; `enable_stats_endpoint` увімкнено. Без pairing token `/stats` повертає HTTP 401, а після перезапуску всі helper-агрегати обнуляються. Стан «Сервіс готовий» у налаштуваннях тепер вимагає не лише `/health`, а й успішну автентифіковану перевірку `/voices`.

## Перед публікацією

1. Розмістити Linux helper installer у контрольованому репозиторії або на сайті з HTTPS.
2. Опублікувати checksum і короткі інструкції встановлення/видалення.
3. Додати стабільне посилання у картку Chrome Web Store та onboarding.
4. Не включати helper, Python-файли, systemd unit або приватний токен у ZIP розширення: Chrome Web Store приймає лише файли всередині каталогу з `manifest.json`.
5. Пояснити, що Microsoft Neural Voices потребують інтернету й явної згоди, а Piper працює локально.

Публічна URL-адреса helper installer поки не надана; це блокер зовнішнього запуску, але не роботи на вже налаштованому ноутбуці.
