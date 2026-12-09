# Building Soundify for Windows

The desktop shell is Tauri v2 + a system WebView, so the Windows build is small
and does not need an Electron/JVM runtime.

## Recommended: build inside Windows

Requirements on the Windows machine:

- **Windows 10/11 x64**
- **Rust** (rustup, stable)
- **Node.js 20+**
- **Microsoft C++ Build Tools** (Desktop development with C++)
- **WebView2 runtime** (preinstalled on Windows 11; install the Evergreen
  runtime on Windows 10)

Then:

```powershell
cd apps\desktop
npm install
npm run tauri build
```

Outputs:

```
apps\desktop\src-tauri\target\release\soundify-desktop.exe
apps\desktop\src-tauri\target\release\bundle\nsis\Soundify_<version>_x64-setup.exe
```

`bundle.active` is currently `false` in `tauri.conf.json`, so only the `.exe`
is produced. Enable bundling (and add a license/icon) when the installer is
wanted.

## Portable folder

A portable build needs:

```
Soundify\
  soundify-desktop.exe
  dist\                 (frontend built by `npm run build`)
  onnxruntime.dll       (only when the separation engine is wired into the UI)
```

WebView2 is a system component; the app does not ship it. The model file is not
bundled — the app links to the model page and imports the file the user
downloads.

## ONNX Runtime DLL

`ort` downloads the ONNX Runtime binaries during the build (`download-binaries`
feature). For a portable build, copy `onnxruntime.dll` next to the executable.
For the CLI, the same rule applies:

```powershell
cargo build --release -p soundify-cli
copy target\release\onnxruntime.dll target\release\
```

When packaging the app, bundle the DLL in the installer so the engine works
without a separate download.

## Cross-compiling from Linux

Not recommended for the first pass: Tauri's Windows bundler and WebView2
integration are happiest when built on Windows. Use the Windows VM.

## VM test checklist

1. Launch the app; the device panel should show the VM's CPU/RAM.
2. Click **Open install page**; the browser opens the model page.
3. Download `bandit-v2-multi-int8.onnx`.
4. Click **Add model file**, choose the download; the app verifies the SHA-256
   and lists the model as installed.
5. Remove the model and re-import it to test the store.
6. Check the app does not request admin rights and runs from a normal user
   account.
7. If the separation engine is wired in: pick a WAV, run it, and check the four
   outputs.

## Notes

- The update check points at a GitHub `latest.json`; without a release feed it
  reports an error only when the user clicks **Check updates** (the automatic
  check is silent). A private/local feed can be used later.
- The Android build is a separate milestone; the Windows build does not include
  the Android shell.
