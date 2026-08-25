# AI Neural Reader helper 1.0.9

Цей каталог є окремим companion source і **не входить** до Chrome Web Store extension ZIP.

Новий необов'язковий endpoint:

```text
GET http://127.0.0.1:8765/stats
X-AI-TTS-Token: <pairing token>
```

Властивості безпеки:

- helper відмовляється слухати не-loopback адресу;
- `/stats` вимагає той самий pairing token, що `/voices` і `/synthesize`;
- endpoint активний лише за `"enable_stats_endpoint": true`;
- зберігаються лише чотири агреговані лічильники: запити, успіхи, помилки та cache hits;
- тексти, URL, сайти й ідентифікатори не зберігаються;
- статистика існує лише в RAM і очищується після перезапуску служби.
- повний запит синтезу обмежений 22 секундами, щоб відповідь гарантовано надійшла до завершення fetch у Manifest V3 service worker.

Файли:

- `server.py` — helper 1.0.9;
- `config.example.json` — приклад без токена й без локальних персональних шляхів.
