use std::fs;
use std::path::{Path, PathBuf};

fn main() {
    println!("cargo:rerun-if-changed=build.rs");

    #[cfg(target_os = "linux")]
    {
        // The installed launcher sets LD_LIBRARY_PATH, but the dev binary and a
        // bundled release must also find the CrispASR runtime next to itself.
        println!("cargo:rustc-link-arg=-Wl,-rpath,$ORIGIN");
        copy_runtime_libraries();
    }

    tauri_build::build()
}

/// Copy libcrispasr/libggml next to the binary so `$ORIGIN` resolves them.
///
/// Cargo builds dependencies before this build script runs, so the CrispASR
/// build tree already exists when this executes.
#[cfg(target_os = "linux")]
fn copy_runtime_libraries() {
    let profile = std::env::var("PROFILE").unwrap_or_default();
    let Some(profile_dir) = std::env::var_os("OUT_DIR")
        .map(PathBuf::from)
        .and_then(|out_dir| {
            out_dir
                .ancestors()
                .find(|path| {
                    path.file_name()
                        .and_then(|name| name.to_str())
                        .is_some_and(|name| name == profile)
                })
                .map(Path::to_path_buf)
        })
    else {
        return;
    };

    let Some(runtime_dir) = newest_runtime_dir(&profile_dir.join("build")) else {
        return;
    };

    for relative in ["src", "ggml/src"] {
        let Ok(entries) = fs::read_dir(runtime_dir.join(relative)) else {
            continue;
        };
        for entry in entries.flatten() {
            let source = entry.path();
            let Some(name) = source.file_name().map(|name| name.to_owned()) else {
                continue;
            };
            if !name.to_string_lossy().contains(".so") {
                continue;
            }
            let destination = profile_dir.join(&name);
            if let Err(error) = fs::copy(&source, &destination) {
                println!(
                    "cargo:warning=could not copy {} next to the binary: {error}",
                    source.display()
                );
            }
        }
    }
}

/// Pick the most recently built CrispASR tree, not an arbitrary stale one.
#[cfg(target_os = "linux")]
fn newest_runtime_dir(build_root: &Path) -> Option<PathBuf> {
    let packages = fs::read_dir(build_root).ok()?;
    let mut newest: Option<(std::time::SystemTime, PathBuf)> = None;

    for package in packages.flatten() {
        let Ok(hashes) = fs::read_dir(package.path()) else {
            continue;
        };
        for hash in hashes.flatten() {
            let candidate = hash.path().join("out").join("crispasr-build");
            if !candidate.is_dir() {
                continue;
            }
            let modified = fs::metadata(&candidate)
                .and_then(|metadata| metadata.modified())
                .unwrap_or(std::time::UNIX_EPOCH);
            if newest
                .as_ref()
                .map(|(current, _)| modified > *current)
                .unwrap_or(true)
            {
                newest = Some((modified, candidate));
            }
        }
    }

    newest.map(|(_, path)| path)
}
