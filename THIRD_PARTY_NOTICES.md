# Jon2 Voice Studio — third-party notices

This feature loads the following software and model at runtime from their upstream hosts. Jon2 does not copy these files into this repository.

## Nabra TTS browser package

- Package: `nabra-tts@0.1.0`
- Upstream: https://github.com/Oddadmix/nabra-tts
- Package code: Apache-2.0
- Important bundled component: eSpeak NG 1.52 and Arabic/English phoneme data, GPL-3.0-or-later.
- Upstream third-party notice: https://github.com/Oddadmix/nabra-tts/blob/main/THIRD_PARTY_NOTICES.md

The Nabra package bundles the GPL-licensed eSpeak NG component in its browser worker. Jon2 currently imports the published package from jsDelivr at runtime and does not redistribute or modify that package in this repository. This notice is provided for transparency and is not a legal opinion. Obtain a license review before self-hosting, bundling, modifying, or redistributing the package or its worker assets.

## Nabra-7M-Distill ONNX model

- Model: https://huggingface.co/oddadmix/Nabra-7M-Distill-ONNX
- Declared model license: Apache-2.0
- Runtime use: the browser downloads the FP16 model and voice pack from Hugging Face on first use; model files are not committed to this repository.

## ONNX Runtime Web

- Upstream: https://github.com/microsoft/onnxruntime
- License: MIT
- Runtime assets are loaded as dependencies of Nabra TTS.

## MP3 encoder

- Package: `lamejs@1.2.1`
- Upstream: https://github.com/zhuker/lamejs
- License: LGPL-3.0 (published package metadata and CDN listing).
- Acknowledgement: LAME / lame.sourceforge.net.
- Current use: dynamically loaded as a separate script from jsDelivr only when the user requests MP3 export; not copied into this repository.
- Upstream license text: https://cdn.jsdelivr.net/npm/lamejs@1.2.1/LICENSE.

## Data flow

Text synthesis is performed in the user's browser. The current integration does not send entered text to a Jon2 server or a speech-generation API. The browser does contact jsDelivr and Hugging Face to download code/runtime/model assets. This distinction should be retained in all user-facing privacy notices.
