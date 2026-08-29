# Locked Piper targets — 14 Voice Product Gate

All entries are **independent single-speaker** models (`num_speakers: 1`). License: Piper voices MIT / dataset CC0 as documented on [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices).

| voiceId | packageId | modelId | approx MB | ONNX SHA-256 | JSON SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `uk-UA-PolinaNeural` | `uk-female-hq` | `uk_UA-tetiana-high` | 109 | `1206d8447b99632badeb63d6132241f76cf551874e5254eb8836db36aed7c85c` | `c96a051028976afc74269f73470651384deb6872431f890cad3b6424d09e812b` |
| `uk-UA-OstapNeural` | `uk-male-hq` | `uk_UA-mykyta-high` | 109 | `081d253cd246d7d4d698c6dd147b74cad498dafd213527887a3a490519138243` | `b5db6b4efb02d4a0e8f128253fd64e82dfa72d1105e9060b0c6fd9610eec6a4f` |
| `ru-RU-DariyaNeural` | `ru-female-hq` | `ru_RU-irina-medium` | 60 | `8ff38212d23da300bbe3705c645e6e5b9475f0bfde01558eb17813e22acaaaaa` | `c2ec28bb38e2b59e93b959b3e40348c1afebbd272f30fed5d41205d08e98a9d7` |
| `ru-RU-DmitryNeural` | `ru-male-hq` | `ru_RU-dmitri-medium` | 63 | `f073356ebc4bd0f80c5af58df2953a5988bd5bdab1eb38635ce960b071fbefcb` | `667ef3117bc642c2892dff7690d8bdc8ca4228aeaa783b2dc1416df632855e0d` |
| `en-US-JennyNeural` | `en-female-hq` | `en_US-lessac-high` | 109 | `4cabf7c3a638017137f34a1516522032d4fe3f38228a843cc9b764ddcbcd9e09` | `db42b97d9859f257bc1561b8ed980e7fb2398402050a74ddd6cbec931a92412f` |
| `en-US-GuyNeural` | `en-male-hq` | `en_US-ryan-high` | 109 | `b3990d7606e183ec8dbfba70a4607074f162de1a0c412e0180d1ff60bb154eca` | `c6d3b98f08315cb4bebf0d49d50fc4ff491b503c64b940cd3d5ca28543b48011` |
| `es-ES-ElviraNeural` | `es-female-hq` | `es_ES-mls_10246-low` | 28 | `3f9d76d2778778942297aab052aa7b2e67248d3f43614c889ee82901a230e197` | `a865944d7f6972af347263b0b8152466dabba3b78b8fe5a6985f7d3b19fd06a1` |
| `es-ES-AlvaroNeural` | `es-male-hq` | `es_ES-davefx-medium` | 63 | `6658b03b1a6c316ee4c265a9896abc1393353c2d9e1bca7d66c2c442e222a917` | `0e0dda87c732f6f38771ff274a6380d9252f327dca77aa2963d5fbdf9ec54842` |
| `de-DE-KatjaNeural` | `de-female-hq` | `de_DE-kerstin-low` | 28 | `d352a7641892cebf2903859af94e9ba81a141110215fe3943bcda7f7da401b7a` | `56e708556b7b9b7a53c4f8957e021421e69f11a600962bba554cffbe72cf2d47` |
| `de-DE-ConradNeural` | `de-male-hq` | `de_DE-thorsten-high` | 109 | `9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1` | `6de734444e4c3f9e33b7ebe2746dbc19b71e85f613e79c65acf623200b99a76a` |
| `fr-FR-DeniseNeural` | `fr-female-hq` | `fr_FR-siwis-medium` | 63 | `641d1ab097da2b81128c076810edb052b385decc8be3381814802a64a73baf99` | `39479916c2db192b5ac9764daddd0c744d83e023ad890c6976c0633ae4df8959` |
| `fr-FR-HenriNeural` | `fr-male-hq` | `fr_FR-tom-medium` | 63 | `bf65074ccdeeeeaa832e75edb1c0a513c01c9a972bdf085ff8a6e71ea234fd41` | `2f7f885ad5a0aad802e3cc24e4f57239febdcb142b4876de5d238094674361cc` |
| `pl-PL-ZofiaNeural` | `pl-female-hq` | `pl_PL-gosia-medium` | 63 | `38f66464240ed74f186e6b7dc13c6e3b22e023426299f25c2b3cc9dfa9373fbc` | `1aefb31a9d53ffe44a8163ff73ec833acb7a6253848f6bb0403d8a66f9c7510d` |
| `pl-PL-MarekNeural` | `pl-male-hq` | `pl_PL-darkman-medium` | 63 | `db505438a5364e8e2e0242c4324130a873ed660dfbe8d9689cef428ffb1b645f` | `70f999f11fa8ad13d3ef779041ee93c9f38be5abdbacdfad42449712fe91c81b` |

## UA A/B notes

- Female locked: `tetiana-high` (spike winner direction).
- Male locked: `mykyta-high` (preferred over `oleksa-high`, kept as A/B alternate only in `tools/voice-quality-spike/`).
- Multi-speaker `uk_UA-ukrainian_tts-medium` is **not** a final target.

## HuggingFace path pattern

```text
https://huggingface.co/rhasspy/piper-voices/resolve/main/{path}/{modelId}.onnx
https://huggingface.co/rhasspy/piper-voices/resolve/main/{path}/{modelId}.onnx.json
```

Machine-readable copy: [`hashes.json`](./hashes.json).
