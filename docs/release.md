# Release and update pipeline

The app updates itself from **GitHub Releases**. One release publishes one
signed `latest.json` plus the platform artifacts.

## Versioning

- Tag releases `vMAJOR.MINOR.PATCH` (semver).
- Keep the app version in all three places in sync:
  - `Cargo.toml` (`workspace.package.version`)
  - `apps/desktop/src-tauri/tauri.conf.json` (`version`)
  - the Android shell version name/code
- Never reuse a version. Never change the Android signing key after the first
  public release, or updates cannot be installed in place.

## Artifacts

| Platform | Artifact | Install/update |
|---|---|---|
| Windows | `Soundify-Setup-<ver>.exe` (Inno Setup) and/or portable zip | Download, verify, run installer silently, relaunch |
| Linux | `Soundify-<ver>-x86_64.AppImage` (and `.deb` later) | Replace the AppImage; AppImageUpdate can delta-update |
| Android | `Soundify-<ver>-arm64.apk` | Download, verify, launch the package installer (user confirms) |

The old repo's Inno Setup script is a useful reference:
`safe to delete/Soundify-old/desktop/package-installer.sh`.

## `latest.json`

Publish it at the release root so this URL is stable:

```
https://github.com/OWNER/REPO/releases/latest/download/latest.json
```

Example: [`update-manifest.example.json`](update-manifest.example.json).

The app:

1. fetches `latest.json` (static URL, not the API);
2. compares `version` with the running version;
3. picks the asset for its platform key (`windows-x86_64`, `linux-x86_64`,
   `android-arm64`);
4. downloads to a temporary file;
5. verifies SHA-256 (and the Ed25519 signature once signing is wired);
6. prompts “Update ready — restart”, never during an export/separation;
7. keeps the previous version for rollback.

## CI

Planned GitHub Actions jobs:

1. **core** — `cargo fmt --check`, `clippy`, `cargo test --workspace` on Ubuntu
   and Windows (already in `.github/workflows/ci.yml`).
2. **desktop-linux** — install WebKitGTK/Soup/GTK dev packages, `npm ci`,
   `npm run tauri build`, include the CrispASR `libcrispasr`/`libggml` shared
   libraries beside the packaged binary, upload the AppImage/deb. The local
   `scripts/install-linux.sh` path already ships them and is the supported
   Linux install for now.
3. **desktop-windows** — `npm ci`, `npm run tauri build`, upload the installer.
4. **android** — Android SDK/NDK, `npm run tauri android build`, upload the APK.
5. **publish** — on a `v*` tag, create the GitHub Release, attach artifacts,
   generate `latest.json`, sign it, upload it.

## Signing

- **Manifest/artifact:** Ed25519 key; the public key is embedded in the app.
- **Windows:** Authenticode certificate (optional but strongly recommended to
  avoid SmartScreen warnings).
- **Android:** a stable release keystore; store it in CI secrets, never in git.
- **Linux:** sign the AppImage and the manifest.

## Rollout and rollback

- Use the manifest's `rollout` (0–100) for a staged rollout.
- If a release is broken, publish a fixed `latest.json` pointing at the previous
  version; the app will offer the lower version as a “reinstall previous”
  option.
- Keep the last known-good artifact attached to the release.

## Privacy

The updater sends only the request for `latest.json` and the artifact. No
device identifier, usage data or audio is sent.
