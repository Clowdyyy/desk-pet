//! New versions come from the releases on GitHub. An update is installed only if it is signed with the
//! key whose public half is in tauri.conf.json. He shows the progress himself, so the installer stays silent.
use serde::Serialize;
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

#[derive(Serialize, Clone)]
pub struct News {
    version: String,
    notes: String,
}

#[tauri::command]
pub async fn update_check(app: AppHandle, found: State<'_, Found>) -> Result<Option<News>, String> {
    let updater = app.updater_builder().timeout(Duration::from_secs(20)).build().map_err(|e| e.to_string())?;
    let new = updater.check().await.map_err(|e| e.to_string())?;
    let news = new.as_ref().map(|u| News { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() });
    *found.0.lock().unwrap() = new;
    let _ = app.emit_to("pet", "news", &news); // the settings window may have asked
    Ok(news)
}

/// Sends "progress" (0..1) while loading. On success the app ends here and the new one starts.
#[tauri::command]
pub async fn update_install(app: AppHandle, found: State<'_, Found>) -> Result<(), String> {
    let mut update = found.0.lock().unwrap().take().ok_or("nothing to install")?;
    update.timeout = Some(Duration::from_secs(1800)); // a slow line is not an error
    let (mut have, mut shown) = (0u64, Instant::now());
    let bytes = update
        .download(
            |chunk, total| {
                have += chunk as u64;
                if shown.elapsed() > Duration::from_millis(60) {
                    shown = Instant::now();
                    let _ = app.emit("progress", total.map(|t| have as f64 / t.max(1) as f64));
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    let _ = app.emit("progress", Some(1.0));
    tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(1200))).await.ok(); // time to say "back in a moment"
    update.install(bytes).map_err(|e| e.to_string())?;
    app.restart()
}
