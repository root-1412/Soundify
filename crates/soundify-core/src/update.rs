//! Signed update manifests and artifact verification.
//!
//! The app reads a static `latest.json` from GitHub Releases (not the API, to
//! avoid rate limits), compares versions, downloads the matching platform
//! artifact and verifies its SHA-256 before installing it.

use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::modelstore::ModelStore;

#[derive(Debug, thiserror::Error)]
pub enum UpdateError {
    #[error("update manifest is invalid: {0}")]
    Json(#[from] serde_json::Error),
    #[error("could not download the update manifest: {0}")]
    Http(String),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("invalid version `{0}`")]
    InvalidVersion(String),
    #[error("no update artifact for platform `{0}`")]
    NoAsset(String),
    #[error("artifact hash mismatch: expected {expected}, got {actual}")]
    HashMismatch { expected: String, actual: String },
    #[error("model store error: {0}")]
    ModelStore(#[from] crate::modelstore::ModelStoreError),
}

/// One downloadable artifact in an update manifest.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateAsset {
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub size_bytes: Option<u64>,
    /// Ed25519/minisign signature over the artifact or manifest. Optional for
    /// now; SHA-256 is always required.
    #[serde(default)]
    pub signature: Option<String>,
}

/// The `latest.json` document published with each release.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateManifest {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    pub version: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub published_at: String,
    /// Platform key (`windows-x86_64`, `linux-x86_64`, `android-arm64`, ...).
    pub platforms: BTreeMap<String, UpdateAsset>,
    /// 0-100. The updater may use this for a staged rollout.
    #[serde(default = "default_rollout")]
    pub rollout: u8,
}

fn default_schema_version() -> u32 {
    1
}

fn default_rollout() -> u8 {
    100
}

impl UpdateManifest {
    pub fn parse(json: &str) -> Result<Self, UpdateError> {
        Ok(serde_json::from_str(json)?)
    }

    /// Download and parse `latest.json`.
    pub fn fetch(url: &str) -> Result<Self, UpdateError> {
        let response = ureq::get(url)
            .timeout(std::time::Duration::from_secs(20))
            .call()
            .map_err(|error| UpdateError::Http(error.to_string()))?;
        let body = response
            .into_string()
            .map_err(|error| UpdateError::Http(error.to_string()))?;
        Self::parse(&body)
    }

    pub fn asset_for(&self, platform_key: &str) -> Option<&UpdateAsset> {
        self.platforms.get(platform_key)
    }

    /// Is `self.version` newer than `current`?
    pub fn is_newer_than(&self, current: &str) -> Result<bool, UpdateError> {
        let latest = parse_version(&self.version)?;
        let current = parse_version(current)?;
        Ok(latest > current)
    }
}

/// Verify a downloaded artifact against its manifest entry.
pub fn verify_asset(path: &Path, asset: &UpdateAsset) -> Result<(), UpdateError> {
    let actual = ModelStore::sha256_file(path)?;
    if actual.eq_ignore_ascii_case(&asset.sha256) {
        Ok(())
    } else {
        Err(UpdateError::HashMismatch {
            expected: asset.sha256.clone(),
            actual,
        })
    }
}

fn parse_version(value: &str) -> Result<semver::Version, UpdateError> {
    let trimmed = value.trim().trim_start_matches('v');
    semver::Version::parse(trimmed).map_err(|_| UpdateError::InvalidVersion(value.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"
    {
      "schema_version": 1,
      "version": "1.2.0",
      "notes": "New model picker",
      "published_at": "2026-12-09T00:00:00Z",
      "platforms": {
        "linux-x86_64": {
          "url": "https://example.test/Soundify-linux.tar.gz",
          "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          "size_bytes": 123
        },
        "android-arm64": {
          "url": "https://example.test/Soundify.apk",
          "sha256": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
        }
      }
    }
    "#;

    #[test]
    fn parses_manifest_and_selects_asset() {
        let manifest = UpdateManifest::parse(SAMPLE).unwrap();
        assert_eq!(manifest.version, "1.2.0");
        assert_eq!(manifest.rollout, 100);
        assert!(manifest.asset_for("linux-x86_64").is_some());
        assert!(manifest.asset_for("windows-x86_64").is_none());
    }

    #[test]
    fn compares_versions() {
        let manifest = UpdateManifest::parse(SAMPLE).unwrap();
        assert!(manifest.is_newer_than("1.1.9").unwrap());
        assert!(!manifest.is_newer_than("1.2.0").unwrap());
        assert!(!manifest.is_newer_than("v1.3.0").unwrap());
    }

    #[test]
    fn verifies_artifact_hash() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("asset.bin");
        std::fs::write(&path, b"abc").unwrap();
        let asset = UpdateAsset {
            url: String::new(),
            sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".into(),
            size_bytes: Some(3),
            signature: None,
        };
        verify_asset(&path, &asset).unwrap();
    }
}
