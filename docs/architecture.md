# Soundify architecture

## Goals

1. One product on **Windows, Linux and Android**.
2. The app is the **interface and the tools**; AI models are optional and
   installed by the user.
3. The app suggests the model that fits the device, and sends the user to the
   model's download page.
4. Updates come **directly from GitHub Releases** on every platform.
5. Light and fast: no JVM, no Electron, no bundled Python.

## Stack

| Layer | Choice |
|---|---|
| Core logic | **Rust** (`crates/soundify-core`) |
| Desktop UI | **Tauri v2** + system webview + plain HTML/CSS/JS (Vite) |
| Android UI | Tauri v2 mobile, with small Kotlin plugins for Android-only APIs |
| Model runtime | **ONNX Runtime** (`ort`) first; whisper.cpp for Whisper; libDF for DeepFilterNet; audio.cpp for GGUF |
| Media decode/encode | Rust decoders (`symphonia`) for audio; **FFmpeg as an external executable** for video muxing/encoding |
| Updates | Signed `latest.json` on GitHub Releases + Ed25519/SHA-256 verification |
| Persistence | JSON + app-owned directories (same spirit as the old app) |

### Why Tauri

- Small binary: the UI uses the OS webview instead of shipping a browser engine.
- The Rust backend is the same code the CLI tests use.
- A first-class updater on desktop and a mature plugin ecosystem.
- Android support in Tauri v2, with native plugins where Android needs them.

Alternatives considered: **Slint** (pure native, lightest, more UI work),
**Flutter + Rust** (best mobile polish, larger runtime), **Compose Multiplatform
+ Rust** (reuses the old UI but keeps the JVM footprint). Tauri is the best
balance for this product.

## Workspace

```
crates/soundify-core/     platform-independent logic (no UI)
crates/soundify-cli/      `soundify` CLI: doctor, catalog, models, update
apps/desktop/             Tauri shell (Rust + web UI)
assets/catalog/models.json bundled catalog
```

### Core modules

| Module | Responsibility |
|---|---|
| `hardware` | Probe CPU/RAM/disk/features locally |
| `catalog` | Parse and query the model catalog |
| `recommend` | Rank models for a device and task |
| `modelstore` | SHA-256 verify, import, list, remove models |
| `update` | Parse update manifests, compare versions, verify artifacts |

The core has no Tauri dependency, so it is unit-tested on every platform and
reused by the CLI, the desktop shell and (through a JNI bridge) Android.

## Data flow: model recommendation

```
HardwareProfile::detect()
        │
        ▼
ModelCatalog::builtin()  ──►  Recommender::evaluate(catalog, hardware, task)
        │                                   │
        │                                   ▼
        │                          ranked recommendations
        ▼                                   │
UI: "Recommended for this device"           │
        │                                   │
        ├── Open install page ──► browser (GitHub / Hugging Face)
        │                                   │
        └── Add model file ◄────────────────┘
                    │
                    ▼
        ModelStore::verify (SHA-256)
                    │
                    ▼
        ModelStore::import → app-owned models/<id>/
                    │
                    ▼
              feature enabled
```

Models that do not fit are shown as **Not recommended** with the reason
(“needs at least 5 GB RAM”, “not available for android-arm64”) instead of being
silently hidden.

## Engine plan

| Task | Engine | Crate / tool |
|---|---|---|
| Clean Media | ONNX | `ort` (ONNX Runtime) |
| Music 4-stem | ONNX | `ort` |
| Denoise | Native | DeepFilterNet `libDF` (Rust) |
| Transcription | Whisper | `whisper-rs` |
| Text-prompt isolation | GGUF | audio.cpp (sidecar process) |

**Inference runs in a worker process.** The old build crashed when ONNX Runtime
shared a process with the UI on Linux; the worker also makes Cancel clean (kill
the worker and delete partial files). The UI process stays responsive and its
memory limit does not constrain the model.

**FFmpeg is never linked.** It ships/uses as a separate executable so the app
remains MIT while FFmpeg keeps its own license.

## Updates

Each release publishes one `latest.json`:

```json
{
  "schema_version": 1,
  "version": "0.2.0",
  "notes": "…",
  "published_at": "2026-12-09T00:00:00Z",
  "platforms": {
    "windows-x86_64": { "url": "…", "sha256": "…", "size_bytes": 1 },
    "linux-x86_64":   { "url": "…", "sha256": "…", "size_bytes": 1 },
    "android-arm64":  { "url": "…", "sha256": "…", "size_bytes": 1 }
  }
}
```

- Static URL: `https://github.com/OWNER/REPO/releases/latest/download/latest.json`
  (not the API, to avoid rate limits).
- Verify SHA-256; verify the manifest/artifact signature when signing is set up.
- Download in the background, then prompt to restart.
- Never restart during an export or separation.
- Keep the previous version for rollback.
- The **model catalog updates separately** from the app, so adding a model does
  not require an app release.

Android note: the app can download the APK and launch the installer, but Android
always shows an install confirmation. Fully silent updates require Play Store or
device-owner provisioning.

## Privacy

- Hardware detection is local; it is never uploaded.
- Network is used only for update checks and the model catalog/download the user
  requested.
- No accounts, ads, analytics or crash reporting that transmits data.

## Milestones

1. **Core** — hardware probe, catalog, recommendation, model store, update
   manifest; CLI; tests. *(done)*
2. **Desktop shell** — Tauri window, device panel, task cards, install flow,
   installed list. *(in progress)*
3. **Engines** — ONNX worker for Bandit/BS-RoFormer; DeepFilterNet; Whisper.
4. **Updates + CI** — GitHub Actions builds, signed manifest, in-app updater.
5. **Android** — Tauri mobile shell, SAF import, foreground service, APK update.
6. **Packaging** — Windows installer, Linux AppImage/Flatpak, APK.
