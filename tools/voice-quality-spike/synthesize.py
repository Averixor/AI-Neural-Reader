"""Dev spike synthesis — medium model uses extension-compatible direct text ids."""

from __future__ import annotations

import argparse
import unicodedata
import wave
from pathlib import Path

import numpy as np  # pyright: ignore[reportMissingImports]
from piper.config import PhonemeType, SynthesisConfig  # pyright: ignore[reportMissingImports]
from piper.const import BOS, EOS, PAD  # pyright: ignore[reportMissingImports]
from piper.voice import PiperVoice  # pyright: ignore[reportMissingImports]


def direct_text_ids(text: str, config) -> list[int]:
    """Match extension-2.0.0/neural/piper-engine.js directTextIds()."""
    id_map = config.phoneme_id_map
    pad = id_map.get(PAD, [0])[0]
    bos = id_map.get(BOS, [1])[0]
    eos = id_map.get(EOS, [2])[0]
    space_ids = id_map.get(" ", [])
    ids = [bos]
    normalized = unicodedata.normalize("NFC", text).casefold()

    for character in normalized:
        mapped = id_map.get(character) or (space_ids if character.isspace() else None)
        if not mapped:
            continue
        ids.extend(mapped)
        ids.append(pad)

    ids.append(eos)
    if len(ids) <= 2:
        raise ValueError("Text contains no supported Ukrainian characters for direct-text model")
    return ids


def write_pcm_wav(output_path: Path, sample_rate: int, audio: np.ndarray) -> None:
    max_val = float(np.max(np.abs(audio)))
    if max_val >= 1e-8:
        audio = audio / max_val
    audio = np.clip(audio, -1.0, 1.0).astype(np.float32)
    int16 = (audio * 32767.0).astype(np.int16)
    with wave.open(str(output_path), "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        wav_file.writeframes(int16.tobytes())


def synthesize(model_path: Path, output_path: Path, text: str, speaker_id: int | None) -> None:
    voice = PiperVoice.load(model_path)
    syn_config = SynthesisConfig(speaker_id=speaker_id)

    if voice.config.phoneme_type == PhonemeType.TEXT:
        phoneme_ids = direct_text_ids(text, voice.config)
        audio = voice.phoneme_ids_to_audio(phoneme_ids, syn_config)
        if isinstance(audio, tuple):
            audio = audio[0]
        write_pcm_wav(output_path, voice.config.sample_rate, audio)
        return

    with wave.open(str(output_path), "wb") as wav_file:
        voice.synthesize_wav(text, wav_file, syn_config=syn_config)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--text", required=True)
    parser.add_argument("--speaker", type=int, default=None)
    args = parser.parse_args()

    args.output.parent.mkdir(parents=True, exist_ok=True)
    synthesize(args.model, args.output, args.text, args.speaker)


if __name__ == "__main__":
    main()
