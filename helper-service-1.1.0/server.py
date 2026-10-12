#!/usr/bin/env python3
"""Loopback-only Edge Neural TTS bridge with Piper offline fallback."""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import hmac
import json
import logging
import re
import secrets
import tempfile
import time
from collections import OrderedDict, defaultdict, deque
from pathlib import Path
from typing import Any

import edge_tts  # pyright: ignore[reportMissingImports]
from aiohttp import web  # pyright: ignore[reportMissingImports]

VERSION = "1.1.0"
LOGGER = logging.getLogger(__name__)
FREE_LANGUAGES = ("uk", "ru")
VOICE_CATALOG = {
    "uk": ["uk-UA-PolinaNeural", "uk-UA-OstapNeural"],
    "ru": ["ru-RU-SvetlanaNeural", "ru-RU-DmitryNeural"],
    "en": ["en-US-AvaNeural", "en-US-AndrewNeural"],
    "es": ["es-ES-ElviraNeural", "es-ES-AlvaroNeural"],
    "de": ["de-DE-KatjaNeural", "de-DE-ConradNeural"],
    "fr": ["fr-FR-DeniseNeural", "fr-FR-HenriNeural"],
    "pl": ["pl-PL-ZofiaNeural", "pl-PL-MarekNeural"],
}
LANGUAGE_RE = {
    "uk": re.compile(r"[іїєґ]", re.IGNORECASE),
    "ru": re.compile(r"[ыэёъ]", re.IGNORECASE),
    "pl": re.compile(r"[ąćęłńśźż]", re.IGNORECASE),
    "de": re.compile(r"[äöüß]", re.IGNORECASE),
    "es": re.compile(r"[ñ¿¡]"),
    "fr": re.compile(r"[àâæçéèêëîïôœùûüÿ]", re.IGNORECASE),
}
WORD_RE = {
    "uk": re.compile(
        r"\b(?:авжеж|адже|але|будь|від|відповідь|вже|гарна|дякую|допомогти|є|зараз|"
        r"згоден|згодна|запитання|із|коли|лише|мене|мені|можеш|можна|навіть|ось|"
        r"перевірити|перевірка|перевірку|після|почнімо|потрібно|привіт|продовжуй|"
        r"ранку|роботу|розкажи|сьогодні|спочатку|так|також|тільки|вітаю|точної|треба|"
        r"україн\w*|успішно|хоча|це|цей|ця|ці|чому|що|щоб|як|який|яка|які)\b",
        re.IGNORECASE,
    ),
    "ru": re.compile(
        r"\b(?:благодарю|вопрос|вопросы|вот|впрочем|готовый|да|давайте|доброе|ещё|есть|"
        r"завершена|здравствуйте|когда|которая|которые|который|меня|мне|можешь|можно|"
        r"надо|начнем|начнём|нужно|однако|ответ|ответа|от|пожалуйста|помочь|помощь|"
        r"после|почему|подробнее|проверить|проверка|проверку|привет|продолжай|работу|"
        r"расскажи|русск\w*|сначала|согласен|согласна|сегодня|сейчас|спасибо|также|"
        r"точного|только|успешно|утро|хорошая|хотя|это|этот|эта|эти|что|чтобы|как)\b",
        re.IGNORECASE,
    ),
    "en": re.compile(
        r"\b(?:the|and|you|that|this|with|from|have|your|what|will|would|they|are|not|"
        r"for|please|thanks|hello|hi|yes|no|okay|sure|good|morning|sorry|ready|done|help)\b",
        re.IGNORECASE,
    ),
    "es": re.compile(
        r"\b(?:que|los|las|una|para|como|este|esta|pero|porque|también|hola|gracias|"
        r"usted|está|buenos|días|buenas|vale|sí|claro|puedo|ayudar|hecho|listo)\b",
        re.IGNORECASE,
    ),
    "de": re.compile(
        r"\b(?:und|nicht|ich|das|die|der|eine|einen|bitte|danke|hallo|auch|oder|werden|"
        r"guten|morgen|ja|nein|klar|gerne|fertig|bereit|helfen|kann)\b",
        re.IGNORECASE,
    ),
    "fr": re.compile(
        r"\b(?:les|une|des|est|que|pour|dans|avec|cette|vous|nous|bonjour|merci|pas|sur|"
        r"salut|oui|non|bien|sûr|prêt|prête|aider|peux|voici)\b",
        re.IGNORECASE,
    ),
    "pl": re.compile(
        r"\b(?:że|się|nie|jest|oraz|także|można|bardzo|które|który|proszę|dziękuję|"
        r"cześć|jestem|może|dzień|dobry|tak|nie|jasne|gotowe|pomóc|mogę|witam)\b",
        re.IGNORECASE,
    ),
}
MAX_TEXT_LENGTH = 8000


class AudioCache:
    def __init__(self, max_entries: int = 80, max_bytes: int = 48 * 1024 * 1024):
        self._items: OrderedDict[str, tuple[bytes, str, str]] = OrderedDict()
        self._max_entries = max_entries
        self._max_bytes = max_bytes
        self._bytes = 0

    def get(self, key: str) -> tuple[bytes, str, str] | None:
        item = self._items.get(key)
        if item is not None:
            self._items.move_to_end(key)
        return item

    def put(self, key: str, value: tuple[bytes, str, str]) -> None:
        if key in self._items:
            old = self._items.pop(key)
            self._bytes -= len(old[0])
        self._items[key] = value
        self._bytes += len(value[0])
        while self._items and (
            len(self._items) > self._max_entries or self._bytes > self._max_bytes
        ):
            _, old = self._items.popitem(last=False)
            self._bytes -= len(old[0])

    @property
    def entries(self) -> int:
        return len(self._items)


class UsageStats:
    """Four in-memory reliability counters with no request metadata."""

    def __init__(self) -> None:
        self.requests = 0
        self.successes = 0
        self.failures = 0
        self.cache_hits = 0

    def record_request(self) -> None:
        self.requests += 1

    def record_success(self, cache_hit: bool) -> None:
        self.successes += 1
        if cache_hit:
            self.cache_hits += 1

    def record_failure(self) -> None:
        self.failures += 1

    def snapshot(self) -> dict[str, Any]:
        return {
            "requests": self.requests,
            "successes": self.successes,
            "failures": self.failures,
            "cache_hits": self.cache_hits,
        }


def detect_language(text: str, default: str = "uk") -> str:
    safe_default = default if default in VOICE_CATALOG else "uk"
    scores = {}
    for language in VOICE_CATALOG:
        letter_hits = len(LANGUAGE_RE[language].findall(text)) if language in LANGUAGE_RE else 0
        word_hits = len(WORD_RE[language].findall(text))
        multiplier = 6 if language in {"pl", "de", "es"} else 5
        scores[language] = letter_hits * multiplier + word_hits * 2
    cyrillic = len(re.findall(r"[а-яёіїєґ]", text, flags=re.IGNORECASE))
    latin = len(re.findall(r"[a-zà-ÿąćęłńóśźżäöüßñœç]", text, flags=re.IGNORECASE))
    if cyrillic >= 3 and cyrillic >= latin:
        if scores["uk"] == scores["ru"]:
            return "ru" if safe_default == "ru" else "uk"
        return "uk" if scores["uk"] > scores["ru"] else "ru"
    best = safe_default
    best_score = -1
    for language in ("pl", "de", "es", "fr", "en"):
        if scores[language] > best_score:
            best_score = scores[language]
            best = language
    return best if best_score > 0 else safe_default


def signed_percent(value: int) -> str:
    return f"{value:+d}%"


def signed_hz(value: int) -> str:
    return f"{value:+d}Hz"


def expand_helper_path(value: str) -> Path:
    text = str(value or "").strip()
    if not text:
        return Path()
    home = str(Path.home())
    if text.startswith("/home/USER"):
        text = f"{home}{text[len('/home/USER'):]}"
    return Path(text).expanduser()


SHORT_CODE_LENGTH = 6
# Unambiguous A–Z / 2–9 (no 0/O/1/I).
SHORT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def normalize_short_code(value: str) -> str:
    return "".join(ch for ch in str(value or "").upper() if ch.isalnum())


def generate_short_code() -> str:
    return "".join(secrets.choice(SHORT_CODE_ALPHABET) for _ in range(SHORT_CODE_LENGTH))


def ensure_pairing_token(token_path: Path) -> str:
    """Create or migrate the Helper token file to a 6-character code."""
    token_path.parent.mkdir(parents=True, exist_ok=True)
    if token_path.is_file():
        existing = normalize_short_code(token_path.read_text(encoding="utf-8"))
        if len(existing) == SHORT_CODE_LENGTH:
            # Normalize casing/whitespace on disk.
            if token_path.read_text(encoding="utf-8").strip() != existing:
                token_path.write_text(f"{existing}\n", encoding="utf-8")
                token_path.chmod(0o600)
            return existing
    token = generate_short_code()
    token_path.write_text(f"{token}\n", encoding="utf-8")
    token_path.chmod(0o600)
    return token


def load_config(path: Path) -> dict[str, Any]:
    config = json.loads(path.read_text(encoding="utf-8"))
    config["_config_path"] = str(path)
    raw_token = str(config.get("token_file") or "").strip()
    token_path = expand_helper_path(raw_token) if raw_token else Path.home() / ".config/ai-tts-helper/token"
    config["token_file"] = str(token_path)
    token = ensure_pairing_token(token_path)
    config["token"] = token
    allowlist = str(config.get("premium_allowlist_file") or "").strip()
    if allowlist:
        config["premium_allowlist_file"] = str(expand_helper_path(allowlist))
    else:
        config["premium_allowlist_file"] = str(Path.home() / ".config/ai-tts-helper/premium-allowlist.txt")
    premium_raw = str(config.get("premium_token_file") or "").strip()
    premium = ""
    if premium_raw:
        premium_path = expand_helper_path(premium_raw)
        config["premium_token_file"] = str(premium_path)
        if premium_path.is_file():
            premium = premium_path.read_text(encoding="utf-8").strip()
    premium_code = normalize_short_code(premium)
    config["premium_token"] = premium_code if len(premium_code) == SHORT_CODE_LENGTH else ""
    origins = config.get("allowed_extension_origins") or []
    if not isinstance(origins, list):
        origins = []
    config["allowed_extension_origins"] = [
        str(origin).strip()
        for origin in origins
        if str(origin).strip().startswith("chrome-extension://")
    ]
    piper = dict(config.get("piper") or {})
    if piper.get("python"):
        piper["python"] = str(expand_helper_path(str(piper["python"])))
    models = {}
    for language, model_path in (piper.get("models") or {}).items():
        models[language] = str(expand_helper_path(str(model_path)))
    piper["models"] = models
    config["piper"] = piper
    return config


def save_config_origins(config: dict[str, Any], origins: list[str]) -> None:
    path = Path(str(config.get("_config_path") or ""))
    if not path.is_file():
        raise FileNotFoundError("helper config path is unavailable")
    on_disk = json.loads(path.read_text(encoding="utf-8"))
    on_disk["allowed_extension_origins"] = origins
    temporary = path.with_suffix(".json.new")
    temporary.write_text(json.dumps(on_disk, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.chmod(0o600)
    temporary.replace(path)
    config["allowed_extension_origins"] = origins


def bounded_int(value: Any, default: int, minimum: int, maximum: int) -> int:
    if isinstance(value, bool):
        value = default
    try:
        number = int(value)
    except (TypeError, ValueError):
        number = default
    return max(minimum, min(number, maximum))


def json_error(message: str, status: int) -> web.Response:
    return web.json_response({"ok": False, "error": message}, status=status)


def require_token(request: web.Request) -> web.Response | None:
    supplied = normalize_short_code(request.headers.get("X-AI-TTS-Token", ""))
    expected = normalize_short_code(request.app["config"].get("token", ""))
    if (
        len(supplied) != SHORT_CODE_LENGTH
        or len(expected) != SHORT_CODE_LENGTH
        or not hmac.compare_digest(supplied.encode("utf-8"), expected.encode("utf-8"))
    ):
        return json_error("unauthorized", 401)
    return None


def _sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _allowlist_codes(config: dict[str, Any]) -> set[str]:
    """Accepted Premium entries: 6-char codes; optionally 64-char digests still listed in allowlist files."""
    codes: set[str] = set()
    allowlist_path = str(config.get("premium_allowlist_file") or "").strip()
    if allowlist_path:
        path = Path(allowlist_path)
        if path.is_file():
            for line in path.read_text(encoding="utf-8").splitlines():
                entry = line.split("#", 1)[0].strip()
                if not entry:
                    continue
                code = normalize_short_code(entry)
                if len(code) == SHORT_CODE_LENGTH:
                    codes.add(code)
                    continue
                digest = entry.lower()
                if len(digest) == 64 and all(character in "0123456789abcdef" for character in digest):
                    codes.add(digest)
    expected = str(config.get("premium_token") or "")
    expected_code = normalize_short_code(expected)
    if len(expected_code) == SHORT_CODE_LENGTH:
        codes.add(expected_code)
    elif len(expected) >= 32:
        codes.add(_sha256_hex(expected))
    return codes


def has_premium(request: web.Request) -> bool:
    supplied_raw = str(request.headers.get("X-AI-TTS-Premium", "")).strip()
    supplied = normalize_short_code(supplied_raw)
    allowlist = _allowlist_codes(request.app["config"])
    if len(supplied) == SHORT_CODE_LENGTH:
        return supplied in allowlist
    if len(supplied_raw) < 32:
        return False
    expected = str(request.app["config"].get("premium_token") or "")
    if (
        len(expected) >= 32
        and len(supplied_raw.encode("utf-8")) == len(expected.encode("utf-8"))
        and hmac.compare_digest(supplied_raw.encode("utf-8"), expected.encode("utf-8"))
    ):
        return True
    return _sha256_hex(supplied_raw) in allowlist


def normalize_request(payload: dict[str, Any], config: dict[str, Any]) -> dict[str, Any]:
    text = str(payload.get("text", "")).strip()
    if not text:
        raise ValueError("text is empty")
    if len(text) > MAX_TEXT_LENGTH:
        raise ValueError(f"text exceeds {MAX_TEXT_LENGTH} characters")

    requested_language = str(payload.get("language", "auto")).lower()
    if requested_language == "auto":
        language = detect_language(text, config.get("default_language", "uk"))
    elif requested_language in VOICE_CATALOG:
        language = requested_language
    else:
        raise ValueError("language must be auto, uk, ru, en, es, de, fr, or pl")

    voice = str(payload.get("voice", "")).strip()
    defaults = config.get("default_voices") or {}
    if not voice:
        voice = str(defaults.get(language) or VOICE_CATALOG[language][0])
    if voice not in VOICE_CATALOG[language]:
        raise ValueError(f"voice is not allowed for language {language}")

    speed = float(payload.get("speed", 1.0))
    volume = float(payload.get("volume", 1.0))
    pitch = int(payload.get("pitch", 0))
    if not 0.5 <= speed <= 2.0:
        raise ValueError("speed must be between 0.5 and 2.0")
    if not 0.0 <= volume <= 1.0:
        raise ValueError("volume must be between 0.0 and 1.0")
    if not -50 <= pitch <= 50:
        raise ValueError("pitch must be between -50 and 50 Hz")

    backend = str(payload.get("backend", "auto")).lower()
    if backend not in {"auto", "edge", "piper"}:
        raise ValueError("backend must be auto, edge, or piper")

    return {
        "text": text,
        "language": language,
        "voice": voice,
        "speed": speed,
        "volume": volume,
        "pitch": pitch,
        "backend": backend,
    }


async def synthesize_edge(options: dict[str, Any], config: dict[str, Any]) -> bytes:
    rate = round((options["speed"] - 1.0) * 100)
    volume = round((options["volume"] - 1.0) * 100)
    connect_timeout = bounded_int(config.get("edge_connect_timeout_seconds", 5), 5, 1, 10)
    receive_timeout = bounded_int(config.get("edge_receive_timeout_seconds", 15), 15, 5, 18)
    attempts = bounded_int(config.get("edge_attempts", 1), 1, 1, 3)
    timeout = float(bounded_int(config.get("edge_total_timeout_seconds", 12), 12, 5, 18))

    async def collect_audio() -> bytes:
        audio = bytearray()
        communicate = edge_tts.Communicate(
            options["text"],
            options["voice"],
            rate=signed_percent(rate),
            volume=signed_percent(volume),
            pitch=signed_hz(options["pitch"]),
            connect_timeout=connect_timeout,
            receive_timeout=receive_timeout,
        )
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio":
                audio.extend(chunk["data"])
        if len(audio) < 256:
            raise RuntimeError("Microsoft Neural TTS returned no audio")
        return bytes(audio)

    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            return await asyncio.wait_for(collect_audio(), timeout=timeout)
        except asyncio.CancelledError:
            raise
        except Exception as error:  # noqa: BLE001 — network/vendor errors feed Piper fallback
            last_error = error
            detail = str(error).strip() or type(error).__name__
            LOGGER.warning("Edge TTS attempt %d failed: %s", attempt + 1, detail)
            if attempt + 1 < attempts:
                await asyncio.sleep(0.5 * (attempt + 1))
    raise RuntimeError("Microsoft Neural TTS is unavailable") from last_error


async def synthesize_piper(options: dict[str, Any], config: dict[str, Any]) -> bytes:
    piper = config["piper"]
    model_path = (piper.get("models") or {}).get(options["language"])
    if not model_path:
        raise RuntimeError("Piper fallback is not installed for this language")
    model = Path(model_path)
    python = Path(piper["python"])
    if not python.is_file() or not model.is_file() or not model.with_suffix(".onnx.json").is_file():
        raise RuntimeError("Piper fallback is not installed for this language")

    length_scale = max(0.5, min(1.35, 1.0 / options["speed"]))
    with tempfile.NamedTemporaryFile(suffix=".wav") as output:
        process = await asyncio.create_subprocess_exec(
            str(python),
            "-m",
            "piper",
            "--model",
            str(model),
            "--output_file",
            output.name,
            "--length_scale",
            f"{length_scale:.3f}",
            "--volume",
            f"{options['volume']:.3f}",
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            _, stderr = await asyncio.wait_for(
                process.communicate(input=options["text"].encode("utf-8")),
                timeout=45,
            )
        except asyncio.TimeoutError:
            if process.returncode is None:
                process.kill()
            await process.wait()
            raise RuntimeError("Piper synthesis timed out after 45 seconds")
        except asyncio.CancelledError:
            if process.returncode is None:
                process.kill()
            await process.wait()
            raise
        if process.returncode != 0:
            message = stderr.decode("utf-8", errors="replace").strip()
            raise RuntimeError(
                f"Piper failed (exit {process.returncode}): {message[-300:] or 'no stderr'}"
            )
        audio = Path(output.name).read_bytes()
    if len(audio) < 256:
        raise RuntimeError("Piper returned no audio")
    return audio


def cache_key(options: dict[str, Any]) -> str:
    stable = json.dumps(options, ensure_ascii=False, sort_keys=True).encode("utf-8")
    return hashlib.sha256(stable).hexdigest()


async def synthesize_uncached(options: dict[str, Any], app: web.Application) -> tuple[bytes, str, str]:
    async with app["synthesis_semaphore"]:
        backend = "edge"
        if options["backend"] == "piper":
            audio = await synthesize_piper(options, app["config"])
            return audio, "audio/wav", "piper"
        try:
            audio = await synthesize_edge(options, app["config"])
            return audio, "audio/mpeg", backend
        except Exception:
            if options["backend"] == "edge":
                raise
            audio = await synthesize_piper(options, app["config"])
            return audio, "audio/wav", "piper"


def origin_allowed(request: web.Request, origin: str) -> bool:
    if not origin.startswith("chrome-extension://"):
        return False
    allowed = request.app["config"].get("allowed_extension_origins") or []
    return origin in allowed


@web.middleware
async def cors_middleware(request: web.Request, handler: Any) -> web.StreamResponse:
    origin = request.headers.get("Origin", "")
    allowed_origin = origin if origin_allowed(request, origin) else ""
    if request.method == "OPTIONS":
        if origin and not allowed_origin:
            return json_error("origin is not allowed", 403)
        response: web.StreamResponse = web.Response(status=204)
    else:
        response = await handler(request)
    if allowed_origin:
        response.headers["Access-Control-Allow-Origin"] = allowed_origin
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, X-AI-TTS-Token, X-AI-TTS-Premium"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        response.headers["Vary"] = "Origin"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


class RateLimiter:
    def __init__(self, max_per_minute: int = 30, max_queue: int = 8):
        self.max_per_minute = max_per_minute
        self.max_queue = max_queue
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._inflight = 0

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        bucket = self._hits[key]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= self.max_per_minute:
            return False
        if self._inflight >= self.max_queue:
            return False
        bucket.append(now)
        return True

    def enter(self) -> None:
        self._inflight += 1

    def leave(self) -> None:
        self._inflight = max(0, self._inflight - 1)


async def health(request: web.Request) -> web.Response:
    return web.json_response({"ok": True})


async def health_details(request: web.Request) -> web.Response:
    auth_error = require_token(request)
    if auth_error:
        return auth_error
    config = request.app["config"]
    return web.json_response(
        {
            "ok": True,
            "service": "ai-tts-helper",
            "version": VERSION,
            "listen": f"{config['host']}:{config['port']}",
            "edge_voices": VOICE_CATALOG,
            "free_languages": list(FREE_LANGUAGES),
            "premium_languages": [language for language in VOICE_CATALOG if language not in FREE_LANGUAGES],
            "premium_configured": bool(_allowlist_codes(config) or config.get("premium_token")),
            "piper_fallback": {
                language: Path(path).is_file()
                for language, path in (config.get("piper") or {}).get("models", {}).items()
            },
            "cache_entries": request.app["cache"].entries,
            "stats_enabled": bool(config.get("enable_stats_endpoint", False)),
            "allowed_extension_origins": list(config.get("allowed_extension_origins") or []),
        }
    )


async def register_origin(request: web.Request) -> web.Response:
    auth_error = require_token(request)
    if auth_error:
        return auth_error
    origin = str(request.headers.get("Origin", "")).strip()
    if not re.fullmatch(r"chrome-extension://[a-p]{32}", origin):
        try:
            payload = await request.json()
        except (json.JSONDecodeError, TypeError):
            payload = {}
        origin = str((payload or {}).get("origin") or "").strip()
    if not re.fullmatch(r"chrome-extension://[a-p]{32}", origin):
        return json_error("invalid chrome-extension origin", 400)
    allowed = list(request.app["config"].get("allowed_extension_origins") or [])
    if origin not in allowed:
        allowed.append(origin)
        try:
            save_config_origins(request.app["config"], allowed)
        except OSError as error:
            return json_error(f"failed to persist origin: {error}", 500)
    return web.json_response({"ok": True, "allowed_extension_origins": allowed})


async def voices(request: web.Request) -> web.Response:
    auth_error = require_token(request)
    if auth_error:
        return auth_error
    return web.json_response({
        "ok": True,
        "voices": VOICE_CATALOG,
        "free_languages": list(FREE_LANGUAGES),
        "premium": has_premium(request),
    })


async def stats(request: web.Request) -> web.Response:
    auth_error = require_token(request)
    if auth_error:
        return auth_error
    if not request.app["config"].get("enable_stats_endpoint", False):
        return json_error("stats endpoint is disabled", 404)
    return web.json_response(
        {
            "ok": True,
            "privacy": "aggregate-memory-only",
            "stats": request.app["stats"].snapshot(),
        }
    )


async def synthesize(request: web.Request) -> web.Response:
    auth_error = require_token(request)
    if auth_error:
        return auth_error
    limiter: RateLimiter = request.app["rate_limiter"]
    token_key = hashlib.sha256(str(request.app["config"]["token"]).encode("utf-8")).hexdigest()[:16]
    if not limiter.allow(token_key):
        return json_error("rate limit exceeded", 429)
    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            raise TypeError("JSON body must be an object")
        options = normalize_request(payload, request.app["config"])
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        return json_error(str(error), 400)

    if options["language"] not in FREE_LANGUAGES and not has_premium(request):
        return json_error("premium required for this language", 402)

    request.app["stats"].record_request()

    key = cache_key(options)
    cached = request.app["cache"].get(key)
    if cached is not None and options["backend"] == "auto" and cached[2] == "piper":
        cached = None
    if cached is not None:
        audio, mime, backend = cached
        request.app["stats"].record_success(cache_hit=True)
        return web.Response(
            body=audio,
            content_type=mime,
            headers={"X-AI-TTS-Backend": backend, "X-AI-TTS-Cache": "hit"},
        )

    request_timeout = min(max(float(request.app["config"].get("request_timeout_seconds", 22)), 5), 24)
    limiter.enter()
    try:
        audio, mime, backend = await asyncio.wait_for(
            synthesize_uncached(options, request.app),
            timeout=request_timeout,
        )
    except asyncio.CancelledError:
        raise
    except asyncio.TimeoutError:
        request.app["stats"].record_failure()
        LOGGER.warning("Synthesis exceeded the bounded request deadline")
        return json_error("speech synthesis timed out", 504)
    except Exception as error:
        request.app["stats"].record_failure()
        LOGGER.exception("Synthesis failed")
        return json_error(str(error), 502)
    finally:
        limiter.leave()

    value = (audio, mime, backend)
    if not (options["backend"] == "auto" and backend == "piper"):
        request.app["cache"].put(key, value)
    request.app["stats"].record_success(cache_hit=False)
    return web.Response(
        body=audio,
        content_type=mime,
        headers={"X-AI-TTS-Backend": backend, "X-AI-TTS-Cache": "miss"},
    )


def build_app(config: dict[str, Any]) -> web.Application:
    app = web.Application(middlewares=[cors_middleware], client_max_size=64 * 1024)
    app["config"] = config
    app["cache"] = AudioCache()
    app["stats"] = UsageStats()
    app["synthesis_semaphore"] = asyncio.Semaphore(2)
    app["rate_limiter"] = RateLimiter(max_per_minute=30, max_queue=8)
    app.router.add_get("/health", health)
    app.router.add_get("/health/details", health_details)
    app.router.add_get("/voices", voices)
    app.router.add_get("/stats", stats)
    app.router.add_post("/register-origin", register_origin)
    app.router.add_post("/synthesize", synthesize)
    app.router.add_options("/{tail:.*}", lambda request: web.Response(status=204))
    return app


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, required=True)
    args = parser.parse_args()
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )
    config = load_config(args.config)
    if config.get("host") not in {"127.0.0.1", "::1"}:
        raise ValueError("The TTS helper must listen only on loopback")
    web.run_app(
        build_app(config),
        host=config["host"],
        port=int(config["port"]),
        access_log=None,
        print=None,
    )


if __name__ == "__main__":
    main()
