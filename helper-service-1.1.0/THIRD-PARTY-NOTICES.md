# Third-party components

The AI Neural Reader helper installs the following Python packages from PyPI:

- `aiohttp` — Apache License 2.0;
- `edge-tts` — GNU Lesser General Public License v3.0;
- `piper-tts` — MIT License.

When Piper support is enabled, the installer downloads these voice models directly from the `rhasspy/piper-voices` repository on Hugging Face:

- `uk_UA-tetiana-high`;
- `ru_RU-irina-medium`.

The models are not embedded in this archive. Their upstream metadata and applicable notices are available at:

- [huggingface.co/rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)
- [github.com/OHF-Voice/piper1-gpl](https://github.com/OHF-Voice/piper1-gpl)

Microsoft Neural speech is accessed through the `edge-tts` client only after the user enables online Neural Voices in the extension settings.
