# Model catalog

The catalog is `assets/catalog/models.json`. It is data, not code: adding a
model means adding an entry (and, ideally, testing it), not shipping a new app.

## Schema

```json
{
  "schema_version": 1,
  "updated_at": "2026-12-09",
  "models": [
    {
      "id": "stable-id",
      "name": "Display name",
      "version": "1.0.0",
      "task": "clean-media",
      "engine": "onnx",
      "description": "What it does, in one or two sentences.",
      "homepage": "https://…",
      "download_page": "https://…",
      "license": "MIT",
      "files": [
        {
          "name": "model.onnx",
          "url": "https://…/model.onnx",
          "sha256": "…64 hex chars…",
          "size_bytes": 123456
        }
      ],
      "requirements": {
        "platforms": ["windows-x86_64", "linux-x86_64", "android-arm64"],
        "min_ram_mb": 2560,
        "recommended_ram_mb": 4096,
        "min_free_disk_mb": 128,
        "cpu_features": ["avx2"],
        "estimated_rtf": 1.5,
        "stems": ["dialogue", "music", "effects", "clean"]
      },
      "quality": 4,
      "speed": 4,
      "tags": ["recommended"]
    }
  ]
}
```

### Fields

| Field | Meaning |
|---|---|
| `task` | `clean-media`, `music-4stem`, `denoise`, `transcription`, `text-prompt-separation` |
| `engine` | `onnx`, `gguf`, `native`, `whisper` |
| `download_page` | Page opened by **Open install page** |
| `files` | Every file required for the model; hashes are mandatory |
| `requirements.platforms` | Platform keys, or `["any"]` |
| `min_ram_mb` | Hard floor; below it the model is **Not recommended** |
| `recommended_ram_mb` | Below it the app warns “close other apps” |
| `min_free_disk_mb` | Hard floor for the download and temporary files |
| `cpu_features` | Missing features cause a warning, not a rejection |
| `estimated_rtf` | Real-time factor; 1.0 means 1 minute of audio ≈ 1 minute |
| `quality` / `speed` | 1–5, used for ranking |
| `tags` | `recommended`, `light`, `heavy`, `desktop`, `mobile`, … |

## Current entries

| ID | Task | Engine | Size | License | Min RAM | Est. RTF |
|---|---|---|---:|---|---:|---:|
| `bandit-v2-int8` | clean-media | ONNX | 38 MB | CC BY-SA 4.0 | 2.5 GB | 1.5 |
| `bs-roformer-4stem-onnx` | music-4stem | ONNX | 257 MB | MIT | 4 GB | 8.0 |
| `deepfilternet3` | denoise | native | 7 MB | MIT OR Apache-2.0 | 512 MB | 0.1 |
| `whisper-tiny-en` | transcription | whisper | 74 MB | MIT | 512 MB | 0.5 |
| `whisper-base-en` | transcription | whisper | 141 MB | MIT | 1 GB | 1.0 |
| `sam-audio-small-q8` | text-prompt-separation | GGUF | 2.2 GB | SAM License | 6 GB | 5.2 |
| `sam-audio-large-q8` | text-prompt-separation | GGUF | 4.7 GB | SAM License | 12 GB | 14.7 |

### 8 GB / low-CPU guidance

- **Clean Media:** Bandit v2 INT8 (40 MB, ~1.8 GB peak, roughly 1.5× real time
  on a desktop CPU).
- **Music stems:** BS-RoFormer 4-stem on desktop CPUs. It is the quality
  replacement for Demucs/Open-Unmix; expect roughly 8× real time on a modest
  CPU, so long songs take a while. There is no music model for Android in this
  pass.
- **Denoise:** DeepFilterNet3 (8 MB, real-time).
- **Transcription:** Whisper Tiny or Base, English only. Arabic transcription
  arrives with the Cohere 2 runtime in the next model phase.
- **Avoid:** SAM Audio Large (5 GB file / ~7.5 GB peak). SAM Audio Small is
  “advanced” at best on 8 GB.

These are measured on the previous app where possible; see the notes in the
catalog. Real speed depends on CPU, thermals and free memory, so the app shows
an estimate and optionally offers a short calibration run.

## Adding a model

1. Find a **direct download URL** and a **stable version**. Prefer GitHub
   Releases or a Hugging Face `resolve/main` URL.
2. Record the **size** and **SHA-256**.
3. Check the **license** and whether redistribution/use fits the app. The app
   links to the source; it does not upload or rehost.
4. Test the model with the matching engine on Windows/Linux/Android.
5. Add the entry with realistic `min_ram_mb`, `recommended_ram_mb` and
   `estimated_rtf`.
6. Bump `updated_at`; run `cargo test -p soundify-core` (the bundled catalog is
   parsed by a test).
7. If the catalog is served remotely, publish the new JSON alongside the app
   release.

## Verification

```bash
mise exec -- cargo run -p soundify-cli -- models show bandit-v2-int8
mise exec -- cargo run -p soundify-cli -- models verify ~/Downloads/bandit-v2-multi-int8.onnx --model bandit-v2-int8
```

The app never runs a model from the download folder. It verifies the hash, copies
it into the app-owned store, and only then enables the feature.
