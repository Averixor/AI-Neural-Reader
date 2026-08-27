# Local helper distribution requirement

AI Neural Reader 1.1.1 очікує локальну службу 1.1.0 на `http://127.0.0.1:8765`.

## Швидкий старт (Linux)

У Settings розширення є кнопка «Копіювати команду». Еквівалент:

```bash
curl -fL -o /tmp/ai-neural-reader-install-helper.sh \
  https://gist.githubusercontent.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d/raw/install-helper.sh \
  && sh /tmp/ai-neural-reader-install-helper.sh
```

Інсталятор:

- ставить user systemd unit `ai-tts-helper.service` без root;
- генерує або **зберігає** існуючий pairing token (повторний запуск безпечний);
- при повторному запуску робить `systemctl --user restart`, щоб підняти оновлений код;
- за замовчуванням додає українську та російську Piper-моделі з перевіркою SHA-256;
- друкує токен і шлях `~/.config/ai-tts-helper/token`.

Вставте токен у Settings і натисніть «Під’єднати». Якщо служба вже встановлена, але не відповідає:

```bash
systemctl --user enable ai-tts-helper.service
systemctl --user restart ai-tts-helper.service
```

Видалення: `~/.local/share/ai-neural-reader/uninstall.sh` (`--purge` також прибирає token і конфіг).

Публічна сторінка: `https://gist.github.com/Averixor/e5b5ce0cd67d6480cd79d481f0f6de4d`.

## Стани в Settings

Розширення само опитує `127.0.0.1:8765` і показує один із станів:

1. **Службу не знайдено** — helper не встановлений або зупинений.
2. **Служба працює · потрібен токен** — `/health` ok, токена ще немає.
3. **Токен не підходить** — токен є, але helper відхилив його (401).
4. **Підключено** — pairing підтверджено.

## Можливості служби

- Microsoft Neural Voices для 7 мов (по два голоси);
- автовизначення мови;
- локальний Piper для мов зі встановленими моделями (у комплекті — UK/RU);
- token-protected `/stats` (чотири агрегати в RAM);
- ліміт запиту ~22 с;
- Premium (EN/ES/DE/FR/PL): SHA-256 у `premium-allowlist.txt` або `premium-token`; ключ — `python3 tools/issue-premium-key.py`.

## Стан дистрибуції

1. Публічний installer на Gist синхронізовано з `helper-service-1.1.0/` і `MANIFEST.sha256`.
2. Bootstrap перевіряє файли за SHA-256 перед запуском `install.sh`.
3. Support URL указано в семи локалізованих описах і в чернетці Chrome Web Store.
4. Helper не входить у Store ZIP — лише файли розширення з `manifest.json` у корені.
5. Online Neural Voices потребують явної згоди; Piper лишається локальним.
