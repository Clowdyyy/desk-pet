//! What he can do on the computer. Every command takes a fixed list of actions: nothing from a page or
//! from an AI answer is ever run as a command line.
use serde_json::{json, Value};
use std::{path::PathBuf, sync::Mutex, time::Duration};
use sysinfo::{Disks, System};
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::ManagerExt;

static SYSTEM: Mutex<Option<System>> = Mutex::new(None);

fn battery() -> Option<Value> {
    let m = starship_battery::Manager::new().ok()?;
    let b = m.batteries().ok()?.flatten().next()?;
    let level = b.state_of_charge().get::<starship_battery::units::ratio::percent>().round();
    Some(json!({"level": level, "charging": b.state() == starship_battery::State::Charging}))
}

/// Percent left of each thing, and how long nobody has touched the mouse or the keyboard.
#[tauri::command]
pub async fn status() -> Value {
    let read = tauri::async_runtime::spawn_blocking(|| {
        let mut guard = SYSTEM.lock().unwrap();
        let first = guard.is_none();
        let s = guard.get_or_insert_with(System::new);
        s.refresh_cpu_usage();
        if first {
            std::thread::sleep(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL + Duration::from_millis(50));
            s.refresh_cpu_usage();
        }
        s.refresh_memory();
        let memory = s.available_memory() as f64 / s.total_memory().max(1) as f64 * 100.0;
        let disks = Disks::new_with_refreshed_list();
        let root = if cfg!(windows) { "C:\\" } else { "/" };
        let disk = disks.iter().find(|d| d.mount_point() == std::path::Path::new(root));
        let disk = disk.map(|d| d.available_space() as f64 / d.total_space().max(1) as f64 * 100.0);
        json!({"cpu": 100.0 - f64::from(s.global_cpu_usage()), "memory": memory, "disk": disk, "battery": battery(), "idle": idle()})
    });
    read.await.unwrap_or_default()
}

#[tauri::command]
pub fn clipboard() -> String {
    arboard::Clipboard::new().and_then(|mut c| c.get_text()).unwrap_or_default()
}

#[tauri::command]
pub fn autostart(app: AppHandle, on: Option<bool>) -> Result<bool, String> {
    let a = app.autolaunch();
    match on {
        Some(true) => a.enable().map_err(|e| e.to_string())?,
        Some(false) if a.is_enabled().unwrap_or(false) => a.disable().map_err(|e| e.to_string())?,
        _ => {}
    }
    Ok(a.is_enabled().unwrap_or(false))
}

#[tauri::command]
pub fn open_web(url: String) -> Result<(), String> {
    let u = reqwest::Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("not a web address".into());
    }
    tauri_plugin_opener::open_url(u.as_str(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_folder(app: AppHandle, folder: String) -> Result<(), String> {
    let p = app.path();
    let dir = match folder.as_str() {
        "home" => p.home_dir(),
        "downloads" => p.download_dir(),
        "documents" => p.document_dir(),
        "desktop" => p.desktop_dir(),
        "pictures" => p.picture_dir(),
        "music" => p.audio_dir(),
        "videos" => p.video_dir(),
        #[cfg(target_os = "macos")]
        "trash" => p.home_dir().map(|h| h.join(".Trash")),
        #[cfg(windows)]
        "trash" => return tauri_plugin_opener::open_path("shell:RecycleBinFolder", None::<&str>).map_err(|e| e.to_string()),
        _ => return Err("no such folder".into()),
    };
    tauri_plugin_opener::open_path(dir.map_err(|e| e.to_string())?, None::<&str>).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- installed programs
fn app_folders() -> Vec<PathBuf> {
    #[cfg(windows)]
    let list = ["ProgramData", "APPDATA"].iter().filter_map(std::env::var_os).map(|d| PathBuf::from(d).join("Microsoft\\Windows\\Start Menu\\Programs")).collect();
    #[cfg(not(windows))]
    let list = ["/Applications", "/System/Applications", "/System/Applications/Utilities"].iter().map(PathBuf::from).collect();
    list
}

fn installed(dir: &PathBuf, depth: u8, out: &mut Vec<(String, PathBuf)>) {
    let kind = if cfg!(windows) { "lnk" } else { "app" };
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        if p.extension().is_some_and(|x| x == kind) {
            out.extend(p.file_stem().map(|n| (n.to_string_lossy().to_lowercase(), p.clone())));
        } else if p.is_dir() && depth > 0 {
            installed(&p, depth - 1, out);
        }
    }
}

/// 0: the very name, 1: begins with it, 2: one of its words; a longer name is a worse guess
fn fit(have: &str, want: &str) -> Option<(u8, usize)> {
    if ["uninstall", "удалить", "readme", "help"].iter().any(|w| have.contains(w)) {
        return None;
    }
    let rank = if have == want {
        0
    } else if have.starts_with(want) {
        1
    } else if format!(" {have} ").contains(&format!(" {want} ")) {
        2
    } else {
        return None;
    };
    Some((rank, have.len()))
}

/// Opens a program from the Start menu or the Applications folder. -> false: there is no such program
#[tauri::command]
pub fn open_app(name: String) -> Result<bool, String> {
    let want = name.trim().to_lowercase();
    if want.is_empty() {
        return Ok(false);
    }
    let builtin: &[(&str, &str)] = if cfg!(windows) {
        &[("calculator", "calculator:"), ("settings", "ms-settings:")]
    } else {
        &[]
    };
    if let Some((_, uri)) = builtin.iter().find(|(n, _)| *n == want) {
        return tauri_plugin_opener::open_url(uri, None::<&str>).map(|()| true).map_err(|e| e.to_string());
    }
    let mut all = Vec::new();
    for d in app_folders() {
        installed(&d, 3, &mut all);
    }
    let best = all.iter().filter_map(|(n, p)| fit(n, &want).map(|f| (f, p))).min();
    match best {
        Some((_, p)) => tauri_plugin_opener::open_path(p, None::<&str>).map(|()| true).map_err(|e| e.to_string()),
        None => Ok(false),
    }
}

// ---------------------------------------------------------------- Windows
#[cfg(windows)]
mod os {
    use windows::Win32::{
        Media::Audio::{eConsole, eRender, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, MMDeviceEnumerator},
        System::{
            Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
            Shutdown::LockWorkStation,
            SystemInformation::GetTickCount,
        },
        UI::{
            Input::KeyboardAndMouse::{
                GetLastInputInfo, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, LASTINPUTINFO, VIRTUAL_KEY, VK_MEDIA_NEXT_TRACK,
                VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK,
            },
            Shell::{SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN},
        },
    };

    pub fn idle() -> u64 {
        let mut i = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        unsafe { GetLastInputInfo(&mut i).as_bool().then(|| u64::from(GetTickCount().wrapping_sub(i.dwTime))).unwrap_or(0) }
    }

    /// A game, a film or a presentation fills the screen.
    pub fn fullscreen() -> bool {
        unsafe { SHQueryUserNotificationState() }.is_ok_and(|s| [QUNS_BUSY, QUNS_RUNNING_D3D_FULL_SCREEN, QUNS_PRESENTATION_MODE].contains(&s))
    }

    pub fn media(action: &str) -> bool {
        let key = match action {
            "play_pause" => VK_MEDIA_PLAY_PAUSE,
            "next" => VK_MEDIA_NEXT_TRACK,
            "previous" => VK_MEDIA_PREV_TRACK,
            _ => return false,
        };
        let press = |k: VIRTUAL_KEY, up: bool| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: k, dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() }, ..Default::default() } },
        };
        unsafe { SendInput(&[press(key, false), press(key, true)], std::mem::size_of::<INPUT>() as i32) == 2 }
    }

    pub fn lock() -> bool {
        unsafe { LockWorkStation() }.is_ok()
    }

    pub fn volume(action: &str, percent: f32) -> bool {
        let run = || -> windows::core::Result<()> {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
                let v: IAudioEndpointVolume = all.GetDefaultAudioEndpoint(eRender, eConsole)?.Activate(CLSCTX_ALL, None)?;
                let set = |x: f32| v.SetMasterVolumeLevelScalar(x.clamp(0.0, 1.0), std::ptr::null());
                match action {
                    "mute" | "unmute" => v.SetMute(action == "mute", std::ptr::null()),
                    "up" => set(v.GetMasterVolumeLevelScalar()? + 0.1),
                    "down" => set(v.GetMasterVolumeLevelScalar()? - 0.1),
                    _ => set(percent / 100.0),
                }
            }
        };
        run().is_ok()
    }
}

// ---------------------------------------------------------------- macOS
#[cfg(target_os = "macos")]
mod os {
    use std::process::Command;

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, kind: u32) -> f64;
    }

    pub fn idle() -> u64 {
        (unsafe { CGEventSourceSecondsSinceLastEventType(0, u32::MAX) } * 1000.0) as u64
    }

    pub fn fullscreen() -> bool {
        false // a full-screen program has a space of its own there
    }

    fn script(text: &str) -> bool {
        Command::new("/usr/bin/osascript").args(["-e", text]).status().is_ok_and(|s| s.success())
    }

    pub fn media(action: &str) -> bool {
        let verb = match action {
            "play_pause" => "playpause",
            "next" => "next track",
            "previous" => "previous track",
            _ => return false,
        };
        ["Spotify", "Music"].iter().any(|app| {
            script(&format!("if application \"{app}\" is running then\ntell application \"{app}\" to {verb}\nelse\nerror \"off\"\nend if"))
        })
    }

    pub fn lock() -> bool {
        Command::new("/usr/bin/pmset").arg("displaysleepnow").status().is_ok_and(|s| s.success())
    }

    pub fn volume(action: &str, percent: f32) -> bool {
        match action {
            "mute" => script("set volume with output muted"),
            "unmute" => script("set volume without output muted"),
            "up" => script("set volume output volume ((output volume of (get volume settings)) + 10)"),
            "down" => script("set volume output volume ((output volume of (get volume settings)) - 10)"),
            _ => script(&format!("set volume output volume {}", percent.clamp(0.0, 100.0).round())),
        }
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod os {
    pub fn idle() -> u64 {
        0
    }
    pub fn fullscreen() -> bool {
        false
    }
    pub fn media(_: &str) -> bool {
        false
    }
    pub fn lock() -> bool {
        false
    }
    pub fn volume(_: &str, _: f32) -> bool {
        false
    }
}

pub use os::fullscreen;
use os::idle;

#[tauri::command]
pub async fn media(action: String) -> bool {
    os::media(&action)
}

#[tauri::command]
pub async fn volume(action: String, percent: Option<f32>) -> bool {
    matches!(action.as_str(), "up" | "down" | "mute" | "unmute") && os::volume(&action, 0.0) || action == "set" && percent.is_some_and(|p| os::volume("set", p))
}

#[tauri::command]
pub async fn lock_screen() -> bool {
    os::lock()
}

#[cfg(test)]
mod tests {
    use super::fit;

    #[test]
    fn finds_the_right_program() {
        let best = |want: &str| ["google chrome", "chrome remote desktop", "telegram", "uninstall telegram", "word"].into_iter().filter_map(|n| fit(n, want).map(|f| (f, n))).min().map(|b| b.1);
        assert_eq!(best("telegram"), Some("telegram"));
        assert_eq!(best("google chrome"), Some("google chrome"));
        assert_eq!(best("word"), Some("word"));
        assert_eq!(best("gram"), None);
    }
}
