#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use soundify_core::catalog::Task;
use soundify_core::modelstore::ModelStore;
use soundify_core::recommend::{Recommendation, Recommender};
use soundify_core::{
    current_platform_key, HardwareProfile, InstalledModel, ModelCatalog, SoundifySettings,
    UpdateManifest,
};
use soundify_engine::{separate_file, SeparationOptions};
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

const DEFAULT_UPDATE_URL: &str =
    "https://github.com/m0-3az/Soundify/releases/latest/download/latest.json";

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
        Some(value) => vec![value.parse::<Task>().map_err(|error| error)?],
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
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    base.join(format!("run-{stamp}"))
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
            open_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Soundify");
}
