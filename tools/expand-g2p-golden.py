#!/usr/bin/env python3
"""Expand g2p-golden.json with corpus sentences for all 7 languages."""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GOLDEN = ROOT / "tools" / "g2p-golden.json"

EXTRA = {
    "uk": [
        "Вітаю! Я — локальний нейронний голос AI Neural Reader. Радий вас почути.",
        "Як чудово, що все працює! Це справжній прорив — нарешті можна слухати довгі тексти без інтернету.",
        "На жаль, сталася помилка синтезу. Будь ласка, перевірте підключення моделі та спробуйте ще раз.",
        "Чи чуєте ви мене добре? Де ви зараз знаходитесь?",
        "Сьогодні 28 серпня 2026 року. Температура плюс 24,5 градуса.",
    ],
    "ru": [
        "Здравствуйте! Я локальный нейронный голос AI Neural Reader.",
        "Как здорово, что всё работает! Наконец можно слушать длинные тексты без интернета.",
        "К сожалению, произошла ошибка синтеза. Пожалуйста, проверьте подключение модели.",
        "Вы меня хорошо слышите? Где вы сейчас находитесь?",
        "Сегодня 28 августа 2026 года. Температура плюс 24,5 градуса.",
    ],
    "en": [
        "Welcome! I am the local neural voice of AI Neural Reader.",
        "Great to hear that everything works! You can finally listen to long texts offline.",
        "Unfortunately, a synthesis error occurred. Please check the model connection.",
        "Can you hear me clearly? Where are you right now?",
        "Today is August 28, 2026. The temperature is plus 24.5 degrees.",
    ],
    "es": [
        "¡Bienvenido! Soy la voz neuronal local de AI Neural Reader.",
        "¡Qué bien que todo funciona! Por fin puedes escuchar textos largos sin internet.",
        "Desafortunadamente, ocurrió un error de síntesis. Por favor, verifica la conexión del modelo.",
        "¿Me oyes bien? ¿Dónde estás ahora?",
        "Hoy es 28 de agosto de 2026. La temperatura es de más 24,5 grados.",
    ],
    "de": [
        "Willkommen! Ich bin die lokale neuronale Stimme von AI Neural Reader.",
        "Wie schön, dass alles funktioniert! Endlich kann man lange Texte offline anhören.",
        "Leider ist ein Synthesefehler aufgetreten. Bitte überprüfen Sie die Modellverbindung.",
        "Können Sie mich gut hören? Wo befinden Sie sich gerade?",
        "Heute ist der 28. August 2026. Die Temperatur beträgt plus 24,5 Grad.",
    ],
    "fr": [
        "Bienvenue ! Je suis la voix neuronale locale d'AI Neural Reader.",
        "Comme c'est bien que tout fonctionne ! On peut enfin écouter de longs textes hors ligne.",
        "Malheureusement, une erreur de synthèse s'est produite. Veuillez vérifier la connexion du modèle.",
        "Est-ce que vous m'entendez bien ? Où êtes-vous en ce moment ?",
        "Aujourd'hui, c'est le 28 août 2026. La température est de plus 24,5 degrés.",
    ],
    "pl": [
        "Witaj! Jestem lokalnym głosem neuronowym AI Neural Reader.",
        "Świetnie, że wszystko działa! Wreszcie można słuchać długich tekstów offline.",
        "Niestety wystąpił błąd syntezy. Sprawdź połączenie z modelem.",
        "Czy dobrze mnie słyszysz? Gdzie jesteś teraz?",
        "Dziś jest 28 sierpnia 2026 roku. Temperatura wynosi plus 24,5 stopnia.",
    ],
}


def normalize(text: str) -> str:
    return unicodedata.normalize("NFC", text.strip())


def main() -> None:
    golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
    for lang, phrases in EXTRA.items():
        existing = {normalize(item["text"]) for item in golden.get(lang, [])}
        for phrase in phrases:
            key = normalize(phrase)
            if key not in existing:
                golden.setdefault(lang, []).append({"text": phrase, "phonemes": ""})
                existing.add(key)
    GOLDEN.write_text(json.dumps(golden, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Expanded golden entries:")
    for lang, items in golden.items():
        print(f"  {lang}: {len(items)}")


if __name__ == "__main__":
    main()
