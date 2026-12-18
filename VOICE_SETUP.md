# Wordloom Voice

Wordloom Voice uses a quantized ONNX speech model, tokenizer, and the selected voice presets stored in `public/models/`. The browser loads these files from Wordloom's own origin and generates speech locally in a Web Worker. The worker disables remote model loading, so speech synthesis needs no backend, API key, or TTS service.

## Narrator presets

- **Clara** uses the `af_heart` American English preset.
- **Marcus** uses the `am_michael` American English preset.

These are Wordloom display names mapped to bundled voice presets, not custom-trained voices. Both use the single **Gentle** pace setting.

## Download and use

Select **Test Voice** or start reading. The model files are included in the app distribution; first speech loads them from Wordloom's own origin. A website visitor receives the model files from your site, and a downloaded project archive includes them under `public/models/`.

Speech generation works offline when Wordloom and its bundled assets are available locally. Other features, including translation and workflow downloads, have separate network requirements.

## Third-party notice

Wordloom Voice uses `kokoro-js` and the ONNX Community model listed in [MODEL_NOTICE.md](public/models/onnx-community/Kokoro-82M-v1.0-ONNX/MODEL_NOTICE.md).
