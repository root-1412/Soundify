//! Stages the CrispASR/GGML shared libraries for Linux bundles.
//!
//! Run from `apps/desktop/src-tauri` by `build.beforeBundleCommand` after the
//! release build has finished. `cargo` may run this crate's build script before
//! the `crispasr-sys` dependency has produced its libraries, so bundling waits
//! until here to copy and patch them.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const RUNTIME_LIBRARIES: &[(&str, &str)] = &[
    ("src/libcrispasr.so.1", "libcrispasr.so.1"),
    ("ggml/src/libggml.so.1", "libggml.so.1"),
    ("ggml/src/libggml-base.so.1", "libggml-base.so.1"),
    ("ggml/src/libggml-cpu.so.1", "libggml-cpu.so.1"),
];

fn main() {
    if let Err(error) = run() {
        eprintln!("stage-linux-runtime: {error}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let profile_dir = std::env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("target/release"));
    fs::create_dir_all(&profile_dir)
        .map_err(|error| format!("could not create {}: {error}", profile_dir.display()))?;

    let runtime_dir = newest_runtime_dir(&profile_dir.join("build")).ok_or_else(|| {
        format!(
            "no CrispASR build tree found under {}",
            profile_dir.join("build").display()
        )
    })?;

    for (relative_source, file_name) in RUNTIME_LIBRARIES {
        let source = runtime_dir.join(relative_source);
        if !source.is_file() {
            return Err(format!(
                "missing runtime library {} in {}",
                relative_source,
                runtime_dir.display()
            ));
        }
        let destination = profile_dir.join(file_name);
        fs::copy(&source, &destination).map_err(|error| {
            format!(
                "could not copy {} to {}: {error}",
                source.display(),
                destination.display()
            )
        })?;
        patch_elf_runpath(&destination, "$ORIGIN").map_err(|error| {
            format!(
                "could not patch the runpath of {}: {error}",
                destination.display()
            )
        })?;
    }

    println!(
        "staged {} runtime libraries in {}",
        RUNTIME_LIBRARIES.len(),
        profile_dir.display()
    );
    Ok(())
}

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
                .unwrap_or(UNIX_EPOCH);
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

/// Replace the ELF `DT_RUNPATH`/`DT_RPATH` string in place.
fn patch_elf_runpath(path: &Path, replacement: &str) -> Result<(), String> {
    let mut bytes = fs::read(path).map_err(|error| error.to_string())?;
    const ELFCLASS64: u8 = 2;
    const ELFDATA2LSB: u8 = 1;
    if bytes.len() < 64 || &bytes[0..4] != b"\x7fELF" {
        return Ok(());
    }
    if bytes[4] != ELFCLASS64 || bytes[5] != ELFDATA2LSB {
        return Ok(());
    }

    let read_u16 = |offset: usize| u16::from_le_bytes([bytes[offset], bytes[offset + 1]]);
    let read_u32 = |offset: usize| {
        u32::from_le_bytes([
            bytes[offset],
            bytes[offset + 1],
            bytes[offset + 2],
            bytes[offset + 3],
        ])
    };
    let read_u64 = |offset: usize| {
        let mut raw = [0u8; 8];
        raw.copy_from_slice(&bytes[offset..offset + 8]);
        u64::from_le_bytes(raw)
    };

    let section_offset = read_u64(0x28) as usize;
    let section_size = read_u16(0x3A) as usize;
    let section_count = read_u16(0x3C) as usize;
    if section_size < 64 || section_offset == 0 {
        return Ok(());
    }

    let mut dynamic = None;
    for index in 0..section_count {
        let base = section_offset + index * section_size;
        if base + 64 > bytes.len() {
            break;
        }
        if read_u32(base + 4) == 6 {
            dynamic = Some((read_u64(base + 24) as usize, read_u64(base + 32) as usize));
            break;
        }
    }
    let Some((dynamic_offset, dynamic_size)) = dynamic else {
        return Ok(());
    };

    let mut string_table_addr = None;
    let mut runpath_offsets = Vec::new();
    let mut position = dynamic_offset;
    while position + 16 <= dynamic_offset + dynamic_size && position + 16 <= bytes.len() {
        let tag = read_u64(position);
        let value = read_u64(position + 8);
        match tag {
            0 => break,
            5 => string_table_addr = Some(value),
            15 | 29 => runpath_offsets.push(value as usize),
            _ => {}
        }
        position += 16;
    }

    let Some(string_table_addr) = string_table_addr else {
        return Ok(());
    };

    let mut string_table_offset = None;
    for index in 0..section_count {
        let base = section_offset + index * section_size;
        if base + 64 > bytes.len() {
            break;
        }
        let address = read_u64(base + 16);
        let offset = read_u64(base + 24);
        let size = read_u64(base + 32);
        if address <= string_table_addr && string_table_addr < address.saturating_add(size) {
            string_table_offset = Some(offset as usize + (string_table_addr - address) as usize);
            break;
        }
    }
    let Some(string_table_offset) = string_table_offset else {
        return Ok(());
    };

    for runpath_offset in runpath_offsets {
        let Some(start) = string_table_offset.checked_add(runpath_offset) else {
            continue;
        };
        if start >= bytes.len() {
            continue;
        }
        let Some(end) = bytes[start..]
            .iter()
            .position(|byte| *byte == 0)
            .map(|i| start + i)
        else {
            continue;
        };
        let available = end - start;
        if replacement.len() > available {
            return Err(format!(
                "existing runpath at {start} is only {available} bytes, need {}",
                replacement.len()
            ));
        }
        bytes[start..start + replacement.len()].copy_from_slice(replacement.as_bytes());
        for byte in &mut bytes[start + replacement.len()..end] {
            *byte = 0;
        }
    }

    fs::write(path, bytes).map_err(|error| error.to_string())
}
