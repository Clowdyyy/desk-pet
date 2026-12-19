//! What he can do on the computer. Every command takes a fixed list of actions: nothing from a page or
//! from an AI answer is ever run as a command line.
use crate::desk;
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

enum Program {
    Address(&'static str),
    File(PathBuf),
}

fn find_program(name: &str) -> Option<Program> {
    let want = desk::here(name);
    if want.is_empty() {
        return None;
    }
    if cfg!(windows) {
        match want.as_str() {
            "calculator" => return Some(Program::Address("calculator:")),
            "settings" => return Some(Program::Address("ms-settings:")),
            _ => {}
        }
    }
    let mut all = Vec::new();
    for d in app_folders() {
        installed(&d, 3, &mut all);
    }
    let best = all.iter().filter_map(|(n, p)| fit(n, &want).map(|f| (f, p))).min().map(|(_, p)| p.clone());
    if best.is_none() && cfg!(windows) {
        // they come with Windows, but not always with a shortcut
        if let Some(exe) = ["notepad", "explorer"].into_iter().find(|n| *n == want) {
            return std::env::var_os("SystemRoot").map(|r| Program::File(PathBuf::from(r).join(format!("{exe}.exe"))));
        }
    }
    best.map(Program::File)
}

#[tauri::command]
pub async fn has_app(name: String) -> bool {
    aside(move || find_program(&name).is_some()).await
}

/// Opens a program from the Start menu or the Applications folder. -> false: there is no such program
#[tauri::command]
pub fn open_app(name: String) -> Result<bool, String> {
    match find_program(&name) {
        Some(Program::Address(uri)) => tauri_plugin_opener::open_url(uri, None::<&str>),
        Some(Program::File(p)) => tauri_plugin_opener::open_path(p, None::<&str>),
        None => return Ok(false),
    }
    .map(|()| true)
    .map_err(|e| e.to_string())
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
            Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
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
    pub fn lock() -> bool {
        false
    }
    pub fn volume(_: &str, _: f32) -> bool {
        false
    }
}

pub use os::{fullscreen, idle};

/// The parts of desk.rs may wait for another program, so they get a thread of their own.
async fn aside<T: Send + Default + 'static>(f: impl FnOnce() -> T + Send + 'static) -> T {
    tauri::async_runtime::spawn_blocking(f).await.unwrap_or_default()
}

#[tauri::command]
pub async fn media(action: String) -> bool {
    aside(move || desk::media(&action)).await
}

/// Spotify is open already or has just been started: waits until it plays.
#[tauri::command]
pub async fn spotify() -> bool {
    aside(|| desk::spotify(14)).await
}

#[tauri::command]
pub async fn now_playing() -> Option<desk::Song> {
    aside(desk::now).await
}

#[tauri::command]
pub async fn has_window(name: String) -> bool {
    aside(move || desk::has_window(&desk::here(&name))).await
}

/// -> how many windows it was done to; null: this system does not let him do that
#[tauri::command]
pub async fn window_action(target: String, action: String) -> Option<usize> {
    aside(move || desk::window(&desk::here(&target), &action)).await
}

#[tauri::command]
pub async fn desktop(action: String) -> bool {
    aside(move || desk::desktop(&action)).await
}

#[tauri::command]
pub async fn screenshot() -> bool {
    aside(desk::screenshot).await
}

#[tauri::command]
pub async fn theme(dark: bool) -> bool {
    aside(move || desk::theme(dark)).await
}

#[tauri::command]
pub async fn microphone(on: bool) -> bool {
    aside(move || desk::microphone(on)).await
}

#[tauri::command]
pub async fn power(action: String) -> bool {
    aside(move || desk::power(&action)).await
}

#[tauri::command]
pub async fn empty_trash() -> bool {
    aside(desk::empty_trash).await
}

#[tauri::command]
pub async fn ring() {
    aside(desk::ring).await
}

#[tauri::command]
pub fn settings_panel(panel: String) -> bool {
    desk::settings(&panel).is_some_and(|uri| tauri_plugin_opener::open_url(uri, None::<&str>).is_ok())
}

#[tauri::command]
pub fn clipboard_set(text: String) -> bool {
    arboard::Clipboard::new().and_then(|mut c| c.set_text(text)).is_ok()
}

/// Memory and disk in bytes, the processor in percent, the uptime in seconds.
#[tauri::command]
pub async fn computer() -> Value {
    aside(|| {
        let mut s = System::new();
        s.refresh_memory();
        s.refresh_cpu_usage();
        std::thread::sleep(sysinfo::MINIMUM_CPU_UPDATE_INTERVAL + Duration::from_millis(200));
        s.refresh_cpu_usage();
        let disks = Disks::new_with_refreshed_list();
        let root = std::path::Path::new(if cfg!(windows) { "C:\\" } else { "/" });
        let disk = disks.iter().find(|d| d.mount_point() == root).map(|d| json!({"free": d.available_space(), "all": d.total_space()}));
        json!({"memory": {"free": s.available_memory(), "all": s.total_memory()}, "disk": disk, "cpu": s.global_cpu_usage(), "uptime": System::uptime()})
    })
    .await
}

/// Only whether a connection opens; nothing is sent.
#[tauri::command]
pub async fn online() -> bool {
    aside(|| [[1, 1, 1, 1], [8, 8, 8, 8]].iter().any(|ip| std::net::TcpStream::connect_timeout(&(*ip, 443).into(), Duration::from_millis(1500)).is_ok())).await
}

// ---------------------------------------------------------------- notes: one plain text file
fn notes(app: &AppHandle, file: &str) -> Option<PathBuf> {
    let name = ["Заметки призрачка.txt", "Ghostling notes.txt"].into_iter().find(|n| *n == file)?;
    // a Mac would ask for a permission to write into Documents
    let dir = if cfg!(windows) { app.path().document_dir() } else { app.path().home_dir() };
    dir.ok().map(|d| d.join(name))
}

#[tauri::command]
pub fn note(app: AppHandle, file: String, line: String) -> Result<(), String> {
    use std::io::Write;
    let path = notes(&app, &file).ok_or("no such file")?;
    let mut f = std::fs::OpenOptions::new().create(true).append(true).open(path).map_err(|e| e.to_string())?;
    let end = if cfg!(windows) { "\r\n" } else { "\n" };
    f.write_all(format!("{}{end}", line.replace(['\r', '\n'], " ")).as_bytes()).map_err(|e| e.to_string())
}

/// -> false: there are no notes yet
#[tauri::command]
pub fn open_notes(app: AppHandle, file: String) -> Result<bool, String> {
    match notes(&app, &file).filter(|p| p.exists()) {
        Some(p) => tauri_plugin_opener::open_path(p, None::<&str>).map(|()| true).map_err(|e| e.to_string()),
        None => Ok(false),
    }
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
