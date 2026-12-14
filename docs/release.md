# Release and update pipeline

The app updates itself from **GitHub Releases**. One release publishes
`latest.json` plus the platform artifacts.

## Versioning

- Tag releases `vMAJOR.MINOR.PATCH` (semver).
- Keep the app version in sync across:
  - `Cargo.toml` (`workspace.package.version`)
  - `apps/desktop/src-tauri/Cargo.toml` (`package.version`)
  - `apps/desktop/src-tauri/tauri.conf.json` (`version`)
  - `apps/desktop/package.json` (`version`)
  - the Android shell version name/code (when releasing Android)
- `soundify-release check-version` verifies the first four files and fails the
  release before building if any version disagrees with the tag.
- Never reuse a version. Never change the Android signing key after the first
  public release, or updates cannot be installed in place.

## Artifacts

| Platform | Artifact | Install/update |
|---|---|---|
| Windows | `Soundify-Setup-<ver>.exe` (Inno Setup) and/or portable zip | Download, verify, run installer silently, relaunch |
| Linux | `Soundify_<ver>_amd64.AppImage` and `Soundify_<ver>_amd64.deb` | Replace the AppImage in place (keeping `.previous` as rollback); deb upgrades through the package manager |
| Android | `Soundify-<ver>-arm64.apk` | Download, verify, launch the package installer (user confirms) |

The old repo's Inno Setup script is a useful reference:
`safe to delete/Soundify-old/desktop/package-installer.sh`.

## `latest.json`

Publish it at the release root so this URL is stable:

```
https://github.com/root-1412/Soundify/releases/latest/download/latest.json
```

Example: [`update-manifest.example.json`](update-manifest.example.json).

The app:

1. fetches `latest.json` (static URL, not the API);
2. compares `version` with the running version;
3. picks the asset for its platform key (`windows-x86_64`, `linux-x86_64`,
   `android-arm64`);
4. downloads to a staging file under `<data>/Soundify/updates/<version>/`
   and verifies size/SHA-256 before renaming it into place (the Ed25519
   signature field is reserved in the schema and will be verified once signing
   is wired);
5. offers “Update <version>” in the header; downloading and installing are
   separate steps so the user controls when to restart;
6. blocks “Restart to update” while a mix, separation, transcription or other
   active job is running;
7. on Linux replaces the current AppImage atomically and keeps the old one as
   `<name>.previous` for rollback; on Windows launches the installer silently
   and requires a restart; then relaunches the app.

## Packaging Linux bundles

From `apps/desktop`:

```bash
npm run tauri -- build --bundles deb appimage
```

The Linux `beforeBundleCommand` (`scripts/stage-linux-runtime.rs`) runs after
the release build, copies the four CrispASR/GGML SONAME libraries from the
dependency build tree next to the release binary, and rewrites their ELF
`RUNPATH` to `$ORIGIN`. `tauri.linux.conf.json` maps those files into
`/usr/lib/Soundify` for both the deb and AppImage, and the binary carries
`$ORIGIN/../lib/Soundify` in its `RUNPATH`. The AppImage target also enables
`bundleMediaFramework` so the GStreamer `asset://` plugin is included and audio
preview works. (`src-tauri/build.rs` also stages libraries for local dev builds
when the CrispASR build tree is already present.)

The AppImage build requires `patchelf` (the CI desktop job installs it).
Verify both artifacts after building:

```bash
rustc scripts/verify-linux-bundle.rs -o /tmp/verify-linux-bundle
/tmp/verify-linux-bundle
```

The verifier extracts each bundle and checks the binary/library `NEEDED`
entries, relative `$ORIGIN` runpaths, CrispASR/GGML libraries and the
GStreamer asset plugin.

## Automated Linux releases

`.github/workflows/release.yml` runs when a `v*` tag is pushed, or manually via
**Actions → Release → Run workflow** with an existing tag. It:

1. **validate** — checks the tag is `vMAJOR.MINOR.PATCH` and runs
   `cargo run -p soundify-release -- check-version --tag <tag> --root .`.
2. **linux** — installs WebKitGTK/GTK/`patchelf`, builds the frontend, runs
   `npm run tauri -- build --bundles deb appimage`, verifies both bundles,
   generates `latest.json` with the `linux-x86_64` AppImage entry (SHA-256 and
   size computed from the built file) and uploads the release assets.
3. **publish** — creates the GitHub Release if needed, uploads the AppImage
   and deb, then uploads `latest.json` last.

Generate or validate a manifest locally with the release tool:

```bash
# Check versions match a tag
cargo run -p soundify-release -- check-version --tag v0.1.0 --root .

# Build a manifest for an existing AppImage
cargo run -p soundify-release -- manifest \
  --version 0.1.0 \
  --tag v0.1.0 \
  --repository root-1412/Soundify \
  --notes "Soundify 0.1.0" \
  --asset "linux-x86_64=apps/desktop/src-tauri/target/release/bundle/appimage/Soundify_0.1.0_amd64.AppImage" \
  --output latest.json
```

## CI

GitHub Actions (`.github/workflows/ci.yml`):

1. **core** — `cargo fmt --check`, `clippy`, `cargo test --workspace` on Ubuntu
   and Windows.
2. **asr** — format, clippy and tests for `crates/soundify-asr`.
3. **web** — desktop frontend tests and Vite build.
4. **desktop** — WebKitGTK/Soup/GTK checks, bundle verifier compile and clippy
   for the Tauri shell.

Windows and Android release jobs are not wired yet; add them to
`.github/workflows/release.yml` once their installers are validated.

## Signing

- **Manifest/artifact:** SHA-256 and size are verified today. Ed25519
  signing/verification is planned (the manifest `signature` field and schema are
  in place); wire it before the first public release.
- **Windows:** Authenticode certificate (optional but strongly recommended to
  avoid SmartScreen warnings).
- **Android:** a stable release keystore; store it in CI secrets, never in git.
- **Linux:** sign the AppImage and the manifest once key management is set up.

## Rollout and rollback

- Use the manifest's `rollout` (0–100) for a staged rollout.
- If a release is broken, publish a fixed `latest.json` pointing at the previous
  version; the app will offer the lower version as a “reinstall previous”
  option.
- Keep the last known-good artifact attached to the release.

## Privacy

The updater sends only the request for `latest.json` and the artifact. No
device identifier, usage data or audio is sent.
