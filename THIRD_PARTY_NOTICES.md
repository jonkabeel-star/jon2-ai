# Jon2 Voice Studio — third-party notices

This feature bundles the following browser runtime software into locally hosted website assets during the GitHub Actions build. The ONNX model and voice pack remain downloaded from Hugging Face at runtime.

## Nabra TTS browser package

- Package: `nabra-tts@0.1.0`
- Upstream: https://github.com/Oddadmix/nabra-tts
- Package source: pinned upstream Git commit `16b5281ce61993df3526740990cf845a3f3036f4` (GitHub dependency; not published to npm registry).
- Package code: Apache-2.0
- Important bundled component: eSpeak NG 1.52 and Arabic/English phoneme data, GPL-3.0-or-later.
- Upstream third-party notice: https://github.com/Oddadmix/nabra-tts/blob/main/THIRD_PARTY_NOTICES.md

The Nabra package bundles the GPL-licensed eSpeak NG component in its browser worker. Jon2 builds and self-hosts the package bundle and its worker/runtime dependencies. This is redistribution; obtain a license review and include all required upstream notices and corresponding source/license materials before public release. This notice is not a legal opinion.

## Nabra-7M-Distill ONNX model

- Model: https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX
- Declared model license: Apache-2.0
- Runtime use: the browser downloads the FP16 model and voice pack from Hugging Face on first use; model files are not committed to this repository.

## Rawi-v2 Arabic diacritizer\n\n- Model: `TigreGotico/rawi-v2`, INT8 ONNX export `rawi_v2.int8.onnx` (2,469,528 bytes) plus `rawi_v2.vocab.json`.\n- Author: TigreGotico; training compute acknowledgement: Mike Hansen.\n- Model card and declared license: https://huggingface.co/TigreGotico/rawi-v2 — Apache-2.0.\n- The ONNX and vocabulary are fetched at build time from the pinned `TigreGotico/text2tashkeel` Git commit `2d657b7c1806f4510e2276fb0e68b918a77f0e35`, integrity-checked against upstream Git blob IDs, then served locally from `voice/vendor/`. They are not committed to this repository.\n- The matching Apache license text is staged as `voice/vendor/RAWI-APACHE-2.0.txt`.\n- This model predicts Arabic diacritics; its published benchmarks are not a guarantee of correctness on arbitrary text and do not establish natural Egyptian-dialect speech.\n\n## ONNX Runtime Web

- Upstream: https://github.com/microsoft/onnxruntime
- License: MIT
- Runtime assets are copied into `voice/vendor/ort/` and served locally by Jon2.

## MP3 encoder

- Package: `lamejs@1.2.1`
- Upstream: https://github.com/zhuker/lamejs
- License: LGPL-3.0 (published package metadata and CDN listing).
- Acknowledgement: LAME / lame.sourceforge.net.
- Current use: bundled and served locally as `voice/vendor/lamejs.js`.
- Upstream license text: https://cdn.jsdelivr.net/npm/lamejs@1.2.1/LICENSE.

## Data flow

Text synthesis is performed in the user's browser. The current integration does not send entered text to a Jon2 server or a speech-generation API. The browser loads the self-hosted code/runtime assets from the Jon2 website and contacts Hugging Face to download model/voice assets. This distinction should be retained in all user-facing privacy notices.
