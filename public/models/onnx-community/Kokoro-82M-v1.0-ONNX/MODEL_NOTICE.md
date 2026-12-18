# Wordloom Voice third-party model notice

These files are included so speech synthesis can run locally without a backend, API key, or runtime connection to a TTS provider.

- Upstream model: [onnx-community/Kokoro-82M-v1.0-ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)
- Inference library: [`kokoro-js` 1.2.1](https://github.com/hexgrad/kokoro/tree/main/kokoro.js)
- Source revision: `1939ad2a8e416c0acfeecc08a694d14ef25f2231`
- Bundled inference weights: `onnx/model_quantized.onnx` (8-bit, 92,361,116 bytes)
- Bundled English voice presets: `voices/af_heart.bin` (Clara) and `voices/am_michael.bin` (Marcus)

The model, tokenizer, and voice files are served from Wordloom's own `/models/` path. Wordloom Voice disables remote model access and maps the library's preset lookup to these bundled voice files.
