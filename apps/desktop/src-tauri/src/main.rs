#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use soundify_core::catalog::Task;
use soundify_core::modelstore::ModelStore;
use soundify_core::recommend::{Recommendation, Recommender};
use soundify_core::{
    current_platform_key, HardwareProfile, InstalledModel, ModelCatalog, SoundifySettings,
    UpdateManifest,
};
use soundify_engine::{
    BsRoformerModel, MusicSeparationOptions, SeparationOptions, separate_file,
};
use tauri::{Emitter, Manager, State};

#[derive(Serialize)]
struct TaskRecommendations {
    task: Task,
    recommendations: Vec<Recommendation>,
}

#[derive(Serialize)]
struct DashboardPayload {
    hardware: HardwareProfile,
    catalog: ModelCatalog,
    tasks: Vec<TaskRecommendations>,
    installed: Vec<InstalledModel>,
}

#[derive(Default)]
struct AppState {
    hardware: OnceLock<HardwareProfile>,
    catalog: OnceLock<Result<ModelCatalog, String>>,
}

impl AppState {
    fn hardware(&self) -> HardwareProfile {
        self.hardware.get_or_init(HardwareProfile::detect).clone()
    }

    fn catalog(&self) -> Result<ModelCatalog, String> {
        self.catalog
            .get_or_init(|| ModelCatalog::builtin().map_err(|error| error.to_string()))
            .clone()
    }

    fn dashboard(&self) -> Result<DashboardPayload, String> {
        let catalog = self.catalog()?;
        let hardware = self.hardware();
        let tasks = catalog
            .tasks()
            .into_iter()
            .map(|task| TaskRecommendations {
                task,
                recommendations: Recommender::evaluate(&catalog, &hardware, task),
            })
            .collect();
        let store = ModelStore::default_store().map_err(|error| error.to_string())?;
        let installed = store.list().map_err(|error| error.to_string())?;

        Ok(DashboardPayload {
            hardware,
            catalog,
            tasks,
            installed,
        })
    }
}

#[derive(Serialize)]
struct UpdateCheck {
    current: String,
    latest: String,
    update_available: bool,
    notes: String,
    asset: Option<soundify_core::UpdateAsset>,
}

#[derive(Serialize)]
struct SeparationOutcome {
    output_dir: String,
    files: Vec<String>,
    peak_clean: f32,
}

#[derive(Serialize)]
struct MusicStemFile {
    label: String,
    path: String,
    peak: f32,
}

#[derive(Serialize)]
struct MusicSeparationOutcome {
    output_dir: String,
    files: Vec<MusicStemFile>,
    peak: f32,
}

const DEFAULT_UPDATE_URL: &str =
    "https://github.com/m0-3az/Soundify/releases/latest/download/latest.json";

/// Make `asset://` audio work in an installed build.
///
/// Tauri's asset protocol is served by a GStreamer plugin. A `--no-bundle`
/// binary is not marked as packaged, so Tauri never adds the plugin directory
/// to `GST_PLUGIN_PATH`; WebKit then shows every stem as "Error".
fn setup_asset_media_plugin() {
    let Some(home) = std::env::var_os("HOME") else {
        return;
    };
    let plugin_dir = PathBuf::from(home)
        .join(".local")
        .join("lib")
        .join("Soundify")
        .join("gstreamer-1.0");
    if !plugin_dir.is_dir() {
        return;
    }

    let mut paths = vec![plugin_dir];
    if let Some(existing) = std::env::var_os("GST_PLUGIN_PATH") {
        paths.extend(std::env::split_paths(&existing));
    }
    if let Ok(joined) = std::env::join_paths(paths) {
        std::env::set_var("GST_PLUGIN_PATH", joined);
    }
    if std::env::var_os("WEBKIT_GST_ALLOWED_URI_PROTOCOLS").is_none() {
        std::env::set_var("WEBKIT_GST_ALLOWED_URI_PROTOCOLS", "asset");
    }
}

#[tauri::command]
async fn get_dashboard(state: State<'_, Arc<AppState>>) -> Result<DashboardPayload, String> {
    let state = Arc::clone(state.inner());
    tauri::async_runtime::spawn_blocking(move || state.dashboard())
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
fn probe_hardware(state: State<'_, Arc<AppState>>) -> HardwareProfile {
    state.hardware()
}

#[tauri::command]
fn get_catalog(state: State<'_, Arc<AppState>>) -> Result<ModelCatalog, String> {
    state.catalog()
}

#[tauri::command]
fn recommend_models(
    task: Option<String>,
    state: State<'_, Arc<AppState>>,
) -> Result<Vec<TaskRecommendations>, String> {
    let catalog = state.catalog()?;
    let hardware = state.hardware();

    let tasks = match task {
        Some(value) => vec![value.parse::<Task>()?],
        None => catalog.tasks(),
    };

    Ok(tasks
        .into_iter()
        .map(|task| TaskRecommendations {
            task,
            recommendations: Recommender::evaluate(&catalog, &hardware, task),
        })
        .collect())
}

#[tauri::command]
fn list_installed_models() -> Result<Vec<InstalledModel>, String> {
    let store = ModelStore::default_store().map_err(|error| error.to_string())?;
    store.list().map_err(|error| error.to_string())
}

#[tauri::command]
fn get_settings() -> SoundifySettings {
    SoundifySettings::load()
}

#[tauri::command]
fn save_settings(settings: SoundifySettings) -> Result<(), String> {
    settings.save().map_err(|error| error.to_string())
}

#[tauri::command]
async fn verify_model(
    path: String,
    model_id: String,
) -> Result<Vec<soundify_core::ModelFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let catalog = ModelCatalog::builtin().map_err(|error| error.to_string())?;
        let entry = catalog
            .find(&model_id)
            .ok_or_else(|| format!("unknown model `{model_id}`"))?;
        ModelStore::verify(&PathBuf::from(path), entry).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn import_model(
    path: String,
    model_id: String,
) -> Result<soundify_core::InstalledModel, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let catalog = ModelCatalog::builtin().map_err(|error| error.to_string())?;
        let entry = catalog
            .find(&model_id)
            .ok_or_else(|| format!("unknown model `{model_id}`"))?;
        let store = ModelStore::default_store().map_err(|error| error.to_string())?;
        store
            .import(&PathBuf::from(path), entry)
            .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn check_update(manifest_url: Option<String>) -> Result<UpdateCheck, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let url = manifest_url
            .or_else(|| std::env::var("SOUNDIFY_UPDATE_URL").ok())
            .unwrap_or_else(|| DEFAULT_UPDATE_URL.to_string());
        let manifest = UpdateManifest::fetch(&url).map_err(|error| error.to_string())?;
        let current = env!("CARGO_PKG_VERSION").to_string();
        let update_available = manifest
            .is_newer_than(&current)
            .map_err(|error| error.to_string())?;
        let platform = current_platform_key();
        Ok(UpdateCheck {
            current,
            latest: manifest.version.clone(),
            update_available,
            notes: manifest.notes.clone(),
            asset: manifest.asset_for(&platform).cloned(),
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

fn separation_dir(root: Option<PathBuf>) -> PathBuf {
    let base = root.unwrap_or_else(|| {
        dirs::data_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("Soundify")
            .join("separations")
    });
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    base.join(format!("run-{stamp}"))
}

fn music_separation_dir(root: Option<PathBuf>) -> PathBuf {
    let base = root.unwrap_or_else(|| {
        dirs::data_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("Soundify")
            .join("music-separations")
    });
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    base.join(format!("run-{stamp}"))
}

fn decode_to_wav(input: &str, output: &Path, sample_rate: u32) -> Result<(), String> {
    if let Some(parent) = output.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let ffmpeg = std::env::var("SOUNDIFY_FFMPEG").unwrap_or_else(|_| "ffmpeg".to_string());
    let result = std::process::Command::new(&ffmpeg)
        .arg("-y")
        .arg("-hide_banner")
        .arg("-loglevel")
        .arg("error")
        .arg("-i")
        .arg(input)
        .arg("-vn")
        .arg("-ac")
        .arg("2")
        .arg("-ar")
        .arg(sample_rate.to_string())
        .arg("-c:a")
        .arg("pcm_f32le")
        .arg(output)
        .output()
        .map_err(|error| format!("could not run ffmpeg ({ffmpeg}): {error}"))?;
    if !result.status.success() {
        let stderr = String::from_utf8_lossy(&result.stderr);
        let detail = stderr.trim();
        let detail = if detail.is_empty() {
            "no ffmpeg error output"
        } else {
            detail
        };
        return Err(format!("ffmpeg could not decode the input file: {detail}"));
    }
    Ok(())
}

#[tauri::command]
async fn run_separation(
    app: tauri::AppHandle,
    model_path: String,
    input_path: String,
    output_dir: Option<String>,
) -> Result<SeparationOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let settings = SoundifySettings::load();
        let output_dir = output_dir
            .map(PathBuf::from)
            .unwrap_or_else(|| separation_dir(settings.output_dir.clone().map(PathBuf::from)));
        std::fs::create_dir_all(&output_dir).map_err(|error| error.to_string())?;

        let temporary = output_dir.join("input-48k.wav");
        let ffmpeg = std::env::var("SOUNDIFY_FFMPEG").unwrap_or_else(|_| "ffmpeg".to_string());
        let status = std::process::Command::new(&ffmpeg)
            .arg("-y")
            .arg("-hide_banner")
            .arg("-loglevel")
            .arg("error")
            .arg("-i")
            .arg(&input_path)
            .arg("-vn")
            .arg("-ac")
            .arg("2")
            .arg("-ar")
            .arg("48000")
            .arg("-c:a")
            .arg("pcm_f32le")
            .arg(&temporary)
            .status()
            .map_err(|error| format!("could not run ffmpeg ({ffmpeg}): {error}"))?;
        if !status.success() {
            let _ = std::fs::remove_file(&temporary);
            return Err("ffmpeg could not decode the input file".to_string());
        }

        let mut last_percent = -1i32;
        let options = SeparationOptions {
            threads: settings.effective_threads(),
            ..SeparationOptions::default()
        };
        let result = separate_file(
            Path::new(&model_path),
            &temporary,
            &output_dir,
            &options,
            &mut |fraction, stage| {
                let percent = (fraction * 100.0).round() as i32;
                if percent != last_percent {
                    last_percent = percent;
                    let _ = app.emit(
                        "separation-progress",
                        serde_json::json!({ "fraction": fraction, "stage": stage }),
                    );
                }
            },
        );
        let _ = std::fs::remove_file(&temporary);
        let result = result.map_err(|error| error.to_string())?;

        let files = ["dialogue.wav", "music.wav", "effects.wav", "clean.wav"]
            .iter()
            .map(|name| result.output_dir.join(name).display().to_string())
            .collect();

        Ok(SeparationOutcome {
            output_dir: result.output_dir.display().to_string(),
            files,
            peak_clean: soundify_engine::wav::peak(&result.clean),
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn run_music_separation(
    app: tauri::AppHandle,
    model_path: String,
    input_path: String,
) -> Result<MusicSeparationOutcome, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let settings = SoundifySettings::load();
        let threads = settings.effective_threads();
        let output_dir =
            music_separation_dir(settings.output_dir.clone().map(PathBuf::from));
        std::fs::create_dir_all(&output_dir).map_err(|error| error.to_string())?;

        let temporary = cache_audio_path();
        decode_to_wav(&input_path, &temporary, 44_100)?;
        let input = match soundify_engine::read_wav(&temporary) {
            Ok(input) => input,
            Err(error) => {
                let _ = std::fs::remove_file(&temporary);
                return Err(error.to_string());
            }
        };
        let _ = std::fs::remove_file(&temporary);

        let mut model = BsRoformerModel::load(Path::new(&model_path), threads)
            .map_err(|error| error.to_string())?;
        let options = MusicSeparationOptions {
            threads,
            ..MusicSeparationOptions::default()
        };
        let mut last_percent = -1i32;
        let stems = model
            .separate(&input, &options, &mut |fraction, stage| {
                let percent = (fraction * 100.0).round() as i32;
                if percent != last_percent {
                    last_percent = percent;
                    let _ = app.emit(
                        "music-separation-progress",
                        serde_json::json!({ "fraction": fraction, "stage": stage }),
                    );
                }
            })
            .map_err(|error| error.to_string())?;

        let mut files = Vec::with_capacity(4);
        for (label, file_name, audio) in [
            ("Drums", "drums.wav", &stems.drums),
            ("Bass", "bass.wav", &stems.bass),
            ("Other", "other.wav", &stems.other),
            ("Vocals", "vocals.wav", &stems.vocals),
        ] {
            let path = output_dir.join(file_name);
            soundify_engine::write_pcm16(&path, audio, 1.0)
                .map_err(|error| error.to_string())?;
            files.push(MusicStemFile {
                label: label.to_string(),
                path: path.display().to_string(),
                peak: soundify_engine::wav::peak(audio),
            });
        }

        let peak = files
            .iter()
            .map(|file| file.peak)
            .fold(0f32, f32::max);

        Ok(MusicSeparationOutcome {
            output_dir: output_dir.display().to_string(),
            files,
            peak,
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[derive(Deserialize)]
struct MixStem {
    path: String,
    gain_db: f32,
    pan: f32,
    mute: bool,
    offset_ms: f64,
}

fn cache_audio_path() -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    dirs::data_dir()
        .unwrap_or_else(std::env::temp_dir)
        .join("Soundify")
        .join("cache")
        .join("audio")
        .join(format!("decoded-{nanos}.wav"))
}

#[tauri::command]
async fn prepare_audio(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let output = cache_audio_path();
        if let Some(parent) = output.parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        let ffmpeg = std::env::var("SOUNDIFY_FFMPEG").unwrap_or_else(|_| "ffmpeg".to_string());
        let status = std::process::Command::new(&ffmpeg)
            .arg("-y")
            .arg("-hide_banner")
            .arg("-loglevel")
            .arg("error")
            .arg("-i")
            .arg(&path)
            .arg("-vn")
            .arg("-ac")
            .arg("2")
            .arg("-ar")
            .arg("48000")
            .arg("-c:a")
            .arg("pcm_f32le")
            .arg(&output)
            .status()
            .map_err(|error| format!("could not run ffmpeg ({ffmpeg}): {error}"))?;
        if !status.success() {
            return Err("ffmpeg could not decode the input file".to_string());
        }
        Ok(output.display().to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn render_mix(
    stems: Vec<MixStem>,
    master_gain_db: f32,
    output_path: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut decoded = Vec::new();
        let mut sample_rate = 48_000u32;

        for stem in stems {
            if stem.mute {
                continue;
            }
            let audio = soundify_engine::wav::read_wav(Path::new(&stem.path))
                .map_err(|error| error.to_string())?;
            sample_rate = audio.sample_rate;
            let stereo = audio.stereo().map_err(|error| error.to_string())?;
            let offset =
                (stem.offset_ms / 1000.0 * audio.sample_rate as f64).round() as i64;
            decoded.push((stem, stereo, offset));
        }

        if decoded.is_empty() {
            return Err("add at least one audible stem".to_string());
        }

        let shift = decoded
            .iter()
            .map(|(_, _, offset)| *offset)
            .min()
            .unwrap_or(0)
            .min(0)
            .unsigned_abs() as usize;
        let max_frames = decoded
            .iter()
            .map(|(_, audio, offset)| (*offset + shift as i64) as usize + audio.frames())
            .max()
            .unwrap_or(0);

        let mut left = vec![0.0f32; max_frames];
        let mut right = vec![0.0f32; max_frames];
        for (stem, audio, offset) in decoded {
            let offset = (offset + shift as i64) as usize;
            let gain = 10f32.powf(stem.gain_db / 20.0);
            let pan = stem.pan.clamp(-1.0, 1.0);
            let left_gain = gain * if pan > 0.0 { 1.0 - pan } else { 1.0 };
            let right_gain = gain * if pan < 0.0 { 1.0 + pan } else { 1.0 };
            let source = if audio.channel_count() == 1 {
                let channel = &audio.channels[0];
                (channel, channel)
            } else {
                (&audio.channels[0], &audio.channels[1])
            };
            for frame in 0..audio.frames() {
                let target = offset + frame;
                if target >= max_frames {
                    break;
                }
                left[target] += source.0[frame] * left_gain;
                right[target] += source.1[frame] * right_gain;
            }
        }

        let mixed = soundify_engine::wav::Audio::from_channels(sample_rate, vec![left, right])
            .map_err(|error| error.to_string())?;
        if let Some(parent) = Path::new(&output_path).parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        soundify_engine::wav::write_pcm16(
            Path::new(&output_path),
            &mixed,
            10f32.powf(master_gain_db / 20.0),
        )
        .map_err(|error| error.to_string())?;
        Ok(output_path)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn render_editor(
    source_path: String,
    output_path: String,
    trim_start: f64,
    trim_end: f64,
    fade_in: f64,
    fade_out: f64,
    gain_db: f32,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let audio = soundify_engine::wav::read_wav(Path::new(&source_path))
            .map_err(|error| error.to_string())?;
        let stereo = audio.stereo().map_err(|error| error.to_string())?;
        let rate = audio.sample_rate as f64;
        let total = stereo.frames();
        let start = (trim_start.max(0.0) * rate).round() as usize;
        let end = (trim_end.max(0.0) * rate).round() as usize;
        let start = start.min(total);
        let end = end.min(total);
        if end <= start {
            return Err("the trim region is empty".to_string());
        }
        let frames = end - start;
        let gain = 10f32.powf(gain_db / 20.0);
        let fade_in_frames = (fade_in.max(0.0) * rate).round() as usize;
        let fade_out_frames = (fade_out.max(0.0) * rate).round() as usize;
        let mut left = Vec::with_capacity(frames);
        let mut right = Vec::with_capacity(frames);
        for index in 0..frames {
            let mut envelope = gain;
            if fade_in_frames > 0 && index < fade_in_frames {
                envelope *= index as f32 / fade_in_frames as f32;
            }
            if fade_out_frames > 0 && index + fade_out_frames >= frames {
                envelope *= (frames - index) as f32 / fade_out_frames as f32;
            }
            left.push(stereo.channels[0][start + index] * envelope);
            right.push(stereo.channels[1][start + index] * envelope);
        }
        let edited = soundify_engine::wav::Audio::from_channels(audio.sample_rate, vec![left, right])
            .map_err(|error| error.to_string())?;
        if let Some(parent) = Path::new(&output_path).parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        soundify_engine::wav::write_pcm16(Path::new(&output_path), &edited, 1.0)
            .map_err(|error| error.to_string())?;
        Ok(output_path)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    open::that(path).map_err(|error| error.to_string())
}

#[tauri::command]
fn remove_model(id: String) -> Result<(), String> {
    let store = ModelStore::default_store().map_err(|error| error.to_string())?;
    store.remove(&id).map_err(|error| error.to_string())
}

#[tauri::command]
fn open_download_page(url: String) -> Result<(), String> {
    open::that(url).map_err(|error| error.to_string())
}

fn main() {
    setup_asset_media_plugin();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Arc::new(AppState::default()))
        .setup(|app| {
            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128.png"))?;
            if let Some(window) = app.get_webview_window("main") {
                window.set_icon(icon)?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_dashboard,
            probe_hardware,
            get_catalog,
            recommend_models,
            list_installed_models,
            get_settings,
            save_settings,
            verify_model,
            import_model,
            remove_model,
            check_update,
            open_download_page,
            run_separation,
            run_music_separation,
            prepare_audio,
            render_mix,
            render_editor,
            open_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Soundify");
}
