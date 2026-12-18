//! Settings (one JSON file in the app's own folder) and the keys of the AI services (one file each).
use serde_json::{Map, Value};
use std::{fs, io::Write, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct Settings(pub Mutex<Map<String, Value>>);

pub fn dir(app: &AppHandle) -> PathBuf {
    app.path().app_config_dir().unwrap_or_else(|_| PathBuf::from("."))
}

/// Written next to the old file and then renamed: a crash never leaves half a file.
pub fn write_private(path: &PathBuf, text: &str) -> std::io::Result<()> {
    if let Some(d) = path.parent() {
        fs::create_dir_all(d)?;
    }
    let tmp = path.with_extension("tmp");
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut f = options.open(&tmp)?;
    f.write_all(text.as_bytes())?;
    f.sync_all()?;
    drop(f);
    fs::rename(tmp, path)
}

pub fn load(app: &AppHandle) {
    let read = fs::read_to_string(dir(app).join("settings.json")).ok();
    if let Some(Value::Object(map)) = read.and_then(|t| serde_json::from_str(&t).ok()) {
        *app.state::<Settings>().0.lock().unwrap() = map;
    }
}

#[tauri::command]
pub fn settings_get(s: State<Settings>) -> Map<String, Value> {
    s.0.lock().unwrap().clone()
}

/// Both windows change settings through here, so neither can overwrite what the other one did.
#[tauri::command]
pub fn settings_patch(app: AppHandle, s: State<Settings>, change: Map<String, Value>) -> Result<(), String> {
    let all = {
        let mut map = s.0.lock().unwrap();
        map.extend(change);
        map.clone()
    };
    let text = serde_json::to_string_pretty(&all).map_err(|e| e.to_string())?;
    let done = write_private(&dir(&app).join("settings.json"), &text).map_err(|e| e.to_string());
    let _ = app.emit("settings", all);
    done
}

/// For the tests: what he does, line by line, when GHOSTLING_LOG names a file.
#[tauri::command]
pub fn debug_log(line: String) {
    if let Some(path) = std::env::var_os("GHOSTLING_LOG") {
        if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(f, "{line}");
        }
    }
}
