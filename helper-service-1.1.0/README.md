# AI Neural Reader helper 1.1.0

Цей каталог є окремим companion source і **не входить** до Chrome Web Store extension ZIP.

Helper надає Microsoft Neural TTS для 7 мов: української, російської, англійської, іспанської, німецької, французької та польської. У `config.example.json` задано по одному типовому Edge-голосу для кожної мови. Piper є локальним резервом лише для мов, моделі яких додано в `piper.models`; приклад містить українську та російську.

## Встановлення на Linux

Завантаження з публічної HTTPS-сторінки релізу:

```bash
curl -fL -o /tmp/ai-neural-reader-install-helper.sh \
  https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/install-helper.sh \
  && sh /tmp/ai-neural-reader-install-helper.sh
```

Скрипт bootstrap завантажує всі файли в тимчасовий каталог, перевіряє їх за `MANIFEST.sha256` і лише потім запускає основний installer.

Альтернативно розпакуйте `AI-Neural-Reader-Helper-1.1.0.tar.gz` і виконайте installer безпосередньо:

```bash
./install.sh
```

Інсталятор:

- створює окремі Python venv усередині `~/.local/share/ai-neural-reader/`;
- встановлює зафіксовані версії `aiohttp`, `edge-tts` і `piper-tts`;
- за замовчуванням завантажує й перевіряє SHA-256 української та російської Piper-моделей;
- генерує приватний pairing token;
- створює й запускає захищену user-службу `ai-tts-helper.service`;
- показує token, який треба вставити в Settings розширення.

Для полегшеної інсталяції лише з online Neural Voices:

```bash
./install.sh --without-piper
```

Для підготовки файлів без запуску systemd-служби використайте `--no-start`.

## Видалення

```bash
./uninstall.sh
```

Інсталятор копіює uninstaller до `~/.local/share/ai-neural-reader/uninstall.sh`. Звичайне видалення зберігає pairing token і конфігурацію для повторного встановлення. Повне видалення, включно з token і конфігурацією:

```bash
./uninstall.sh --purge
```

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

Premium: EN/ES/DE/FR/PL потребують ліцензії. Згенеруйте ключ `python3 tools/issue-premium-key.py` і додайте SHA-256 у `~/.config/ai-tts-helper/premium-allowlist.txt`, потім перезапустіть helper. У Settings вставте сам ключ.

Файли:

- `server.py` — helper 1.1.0;
- `config.example.json` — приклад без токена й без локальних персональних шляхів.
- `install.sh` / `uninstall.sh` — user-level installer і reversible uninstaller;
- `requirements-edge.txt` / `requirements-piper.txt` — зафіксовані Python-залежності;
- `THIRD-PARTY-NOTICES.md` — джерела та ліцензійні примітки сторонніх компонентів.
