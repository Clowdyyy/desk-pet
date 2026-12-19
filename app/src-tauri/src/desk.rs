//! Windows of other programs, music, the look of the system and power: the parts that differ on Windows and macOS.
//! Nothing here runs a command line made from somebody's words: the actions are fixed lists.
//! The answers are honest: None/false means that it did not happen.
use serde::Serialize;

#[derive(Serialize, Default)]
pub struct Song {
    pub title: String,
    pub playing: bool,
}

/// Is this program meant? "chrome" fits "Google Chrome" and "chrome.exe", but not a page about chrome.
#[cfg(any(windows, target_os = "macos", test))]
fn same(have: &str, want: &str) -> bool {
    let have = have.to_lowercase();
    let have = have.trim_end_matches(".exe");
    have == want || have.split([' ', '-', '_', '.']).any(|w| w == want)
}

/// The usual English name of a program -> how this system calls it.
pub fn here(name: &str) -> String {
    let n = name.trim().to_lowercase();
    let list: &[(&str, &str)] = if cfg!(windows) {
        &[("text editor", "notepad"), ("files", "explorer"), ("visual studio code", "code"), ("clocks", "clock")]
    } else {
        &[("text editor", "textedit"), ("files", "finder"), ("settings", "system settings"), ("visual studio code", "code"), ("clocks", "clock")]
    };
    list.iter().find(|(k, _)| *k == n).map_or(n, |(_, v)| (*v).to_string())
}

#[cfg(windows)]
mod os {
    use super::{same, Song};
    use std::{ffi::c_void, process::Command, sync::Mutex, time::Duration};
    use windows::{
        core::{w, BOOL, PCWSTR, PWSTR},
        Media::Control::{
            GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
        },
        Win32::{
            Media::Audio::{eCapture, eConsole, Endpoints::IAudioEndpointVolume, IMMDeviceEnumerator, MMDeviceEnumerator, PlaySoundW, SND_FILENAME, SND_SYNC},
            Foundation::{CloseHandle, HWND, LPARAM, RECT, WPARAM},
            Graphics::{
                Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED},
                Gdi::{EnumDisplayMonitors, GetMonitorInfoW, MonitorFromWindow, HDC, HMONITOR, MONITORINFO, MONITOR_DEFAULTTONEAREST},
            },
            System::{
                Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED},
                Power::SetSuspendState,
                Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_DWORD},
                Threading::{GetCurrentProcessId, OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION},
            },
            UI::{
                Shell::{SHEmptyRecycleBinW, SHQueryRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND, SHQUERYRBINFO},
                Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_KEYUP, VIRTUAL_KEY, VK_CONTROL, VK_LEFT, VK_LWIN, VK_RIGHT, VK_SNAPSHOT, VK_TAB},
                WindowsAndMessaging::{
                    EnumWindows, GetWindowLongW, GetWindowRect, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow, IsWindowVisible, PostMessageW,
                    SendMessageTimeoutW, SetForegroundWindow, SetWindowPos, ShowWindowAsync, GWL_EXSTYLE, HWND_BROADCAST, SMTO_ABORTIFHUNG, SWP_NOACTIVATE, SWP_NOZORDER,
                    SW_MAXIMIZE, SW_MINIMIZE, SW_RESTORE, WM_CLOSE, WM_SETTINGCHANGE, WS_EX_TOOLWINDOW,
                },
            },
        },
    };

    static SWEPT: Mutex<Vec<isize>> = Mutex::new(Vec::new()); // what he has put away together

    fn hwnd(h: isize) -> HWND {
        HWND(h as *mut c_void)
    }

    unsafe extern "system" fn collect(h: HWND, list: LPARAM) -> BOOL {
        let list = &mut *(list.0 as *mut Vec<isize>);
        let mut cloaked = 0u32; // a suspended store app or a window of another desktop
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), 4);
        let mut pid = 0;
        GetWindowThreadProcessId(h, Some(&mut pid));
        let tool = GetWindowLongW(h, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0;
        if IsWindowVisible(h).as_bool() && cloaked == 0 && !tool && GetWindowTextLengthW(h) > 0 && pid != GetCurrentProcessId() && program(h) != "progman" {
            list.push(h.0 as isize);
        }
        true.into()
    }

    /// The windows a person sees in the task bar, the front one first; never his own.
    fn all() -> Vec<isize> {
        let mut list: Vec<isize> = Vec::new();
        let _ = unsafe { EnumWindows(Some(collect), LPARAM(&mut list as *mut _ as isize)) };
        list
    }

    fn is(h: HWND, want: &str) -> bool {
        let name = program(h);
        if !name.eq_ignore_ascii_case("applicationframehost.exe") {
            return same(&name, want);
        }
        let mut title = [0u16; 200]; // programs of the Store share one frame: the title tells which one it is
        let n = unsafe { GetWindowTextW(h, &mut title) } as usize;
        same(&String::from_utf16_lossy(&title[..n]), want)
    }

    /// The file name of the program a window belongs to; "progman" for the desktop itself.
    fn program(h: HWND) -> String {
        let mut name = [0u16; 32];
        let n = unsafe { windows::Win32::UI::WindowsAndMessaging::GetClassNameW(h, &mut name) } as usize;
        if ["Progman", "WorkerW"].contains(&String::from_utf16_lossy(&name[..n]).as_str()) {
            return "progman".into();
        }
        let mut pid = 0;
        let mut path = [0u16; 512];
        let mut len = path.len() as u32;
        unsafe {
            GetWindowThreadProcessId(h, Some(&mut pid));
            let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else { return String::new() };
            let ok = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut len).is_ok();
            let _ = CloseHandle(p);
            if !ok {
                return String::new();
            }
        }
        String::from_utf16_lossy(&path[..len as usize]).rsplit('\\').next().unwrap_or_default().to_string()
    }

    fn down(h: isize) -> bool {
        unsafe { IsIconic(hwnd(h)) }.as_bool()
    }

    unsafe extern "system" fn monitor(_: HMONITOR, _: HDC, r: *mut RECT, list: LPARAM) -> BOOL {
        (*(list.0 as *mut Vec<RECT>)).push(*r);
        true.into()
    }

    fn area(h: HWND) -> Option<MONITORINFO> {
        let mut m = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        unsafe { GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), &mut m) }.as_bool().then_some(m)
    }

    fn put(h: HWND, x: i32, y: i32, w: i32, height: i32) -> bool {
        unsafe {
            let _ = ShowWindowAsync(h, SW_RESTORE);
            std::thread::sleep(Duration::from_millis(150));
            SetWindowPos(h, None, x, y, w, height, SWP_NOZORDER | SWP_NOACTIVATE).is_ok()
        }
    }

    fn to_other_monitor(h: HWND) -> bool {
        let (mut list, mut r): (Vec<RECT>, RECT) = (Vec::new(), RECT::default());
        unsafe {
            let _ = EnumDisplayMonitors(None, None, Some(monitor), LPARAM(&mut list as *mut _ as isize));
            let Some(now) = area(h).map(|m| m.rcMonitor) else { return false };
            let Some(i) = list.iter().position(|m| *m == now) else { return false };
            if list.len() < 2 || GetWindowRect(h, &mut r).is_err() {
                return false;
            }
            let to = list[(i + 1) % list.len()];
            put(h, to.left + (r.left - now.left).max(0), to.top + (r.top - now.top).max(0), (r.right - r.left).min(to.right - to.left), (r.bottom - r.top).min(to.bottom - to.top))
        }
    }

    pub fn has_window(target: &str) -> bool {
        all().into_iter().any(|h| is(hwnd(h), target))
    }

    /// target: "all", "" (the window in front) or a program -> how many windows it was done to
    pub fn window(target: &str, action: &str) -> Option<usize> {
        let windows = all();
        let list: Vec<isize> = match (target, action) {
            ("all", "minimize") => {
                let up: Vec<isize> = windows.into_iter().filter(|h| !down(*h)).collect();
                if !up.is_empty() {
                    *SWEPT.lock().unwrap() = up.clone();
                }
                up
            }
            ("all", "restore") => {
                let mut mine = std::mem::take(&mut *SWEPT.lock().unwrap());
                mine.retain(|h| unsafe { IsWindow(Some(hwnd(*h))) }.as_bool() && down(*h));
                if mine.is_empty() {
                    mine = windows.into_iter().filter(|h| down(*h)).collect();
                }
                mine.reverse(); // the front one comes last
                mine
            }
            ("all", _) => return None,
            ("", "restore") => windows.into_iter().filter(|h| down(*h)).take(1).collect(),
            ("", _) => windows.into_iter().filter(|h| !down(*h)).take(1).collect(),
            _ => windows.into_iter().filter(|h| is(hwnd(*h), target)).collect(),
        };
        let many = matches!(action, "minimize" | "restore" | "close" | "quit");
        let mut done = 0;
        for h in list.into_iter().take(if many { usize::MAX } else { 1 }).map(hwnd) {
            let ok = unsafe {
                match action {
                    "minimize" => ShowWindowAsync(h, SW_MINIMIZE).as_bool(),
                    "restore" | "unmaximize" => ShowWindowAsync(h, SW_RESTORE).as_bool(),
                    "maximize" => ShowWindowAsync(h, SW_MAXIMIZE).as_bool(),
                    "close" | "quit" => PostMessageW(Some(h), WM_CLOSE, WPARAM(0), LPARAM(0)).is_ok(),
                    "focus" => {
                        if IsIconic(h).as_bool() {
                            let _ = ShowWindowAsync(h, SW_RESTORE);
                        }
                        keys(&[VIRTUAL_KEY(0)]); // Windows lets only the program with the last key press choose the front window
                        SetForegroundWindow(h).as_bool()
                    }
                    "left" | "right" => area(h).is_some_and(|m| {
                        let (r, half) = (m.rcWork, (m.rcWork.right - m.rcWork.left) / 2);
                        put(h, if action == "left" { r.left } else { r.right - half }, r.top, half, r.bottom - r.top)
                    }),
                    "other_monitor" => to_other_monitor(h),
                    _ => return None,
                }
            };
            done += usize::from(ok);
        }
        Some(done)
    }

    fn keys(list: &[VIRTUAL_KEY]) -> bool {
        let press = |k: VIRTUAL_KEY, up: bool| INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: k, dwFlags: if up { KEYEVENTF_KEYUP } else { Default::default() }, ..Default::default() } },
        };
        let all: Vec<INPUT> = list.iter().map(|k| press(*k, false)).chain(list.iter().rev().map(|k| press(*k, true))).collect();
        unsafe { SendInput(&all, std::mem::size_of::<INPUT>() as i32) as usize == all.len() }
    }

    pub fn desktop(action: &str) -> bool {
        match action {
            "overview" => keys(&[VK_LWIN, VK_TAB]),
            "apps" => keys(&[VK_LWIN]),
            "next" => keys(&[VK_LWIN, VK_CONTROL, VK_RIGHT]),
            "previous" => keys(&[VK_LWIN, VK_CONTROL, VK_LEFT]),
            _ => false,
        }
    }

    /// Windows itself saves it to Pictures\Screenshots.
    pub fn screenshot() -> bool {
        keys(&[VK_LWIN, VK_SNAPSHOT])
    }

    pub fn theme(dark: bool) -> bool {
        let light = u32::from(!dark);
        let set = |name: PCWSTR| unsafe {
            RegSetKeyValueW(HKEY_CURRENT_USER, w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"), name, REG_DWORD.0, Some((&light as *const u32).cast()), 4).is_ok()
        };
        let ok = set(w!("AppsUseLightTheme")) && set(w!("SystemUsesLightTheme"));
        unsafe { SendMessageTimeoutW(HWND_BROADCAST, WM_SETTINGCHANGE, WPARAM(0), LPARAM(w!("ImmersiveColorSet").as_ptr() as isize), SMTO_ABORTIFHUNG, 500, None) };
        ok
    }

    pub fn settings(panel: &str) -> Option<&'static str> {
        Some(match panel {
            "wifi" => "ms-settings:network-wifi",
            "bluetooth" => "ms-settings:bluetooth",
            "sound" => "ms-settings:sound",
            "display" => "ms-settings:display",
            "power" => "ms-settings:powersleep",
            "keyboard" => "ms-settings:regionlanguage",
            "mouse" => "ms-settings:mousetouchpad",
            "notifications" => "ms-settings:notifications",
            "background" => "ms-settings:personalization",
            "night" => "ms-settings:nightlight",
            _ => return None,
        })
    }

    /// Asked about before. No waiting time here: with one, Windows would also close programs that have unsaved work.
    pub fn power(action: &str) -> bool {
        use std::os::windows::process::CommandExt;
        let how = match action {
            "shutdown" => "/s",
            "reboot" => "/r",
            "suspend" => return unsafe { SetSuspendState(false, false, false) },
            _ => return false,
        };
        let exe = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into()) + "\\System32\\shutdown.exe";
        Command::new(exe).args([how, "/t", "0"]).creation_flags(0x0800_0000).status().is_ok_and(|s| s.success())
    }

    pub fn empty_trash() -> bool {
        let quiet = SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND;
        unsafe {
            let mut now = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
            let empty = SHQueryRecycleBinW(None, &mut now).is_ok() && now.i64NumItems == 0; // emptying an empty one is an error for Windows
            empty || SHEmptyRecycleBinW(None, None, quiet).is_ok()
        }
    }

    pub fn microphone(on: bool) -> bool {
        let set = || -> windows::core::Result<()> {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                let all: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
                let v: IAudioEndpointVolume = all.GetDefaultAudioEndpoint(eCapture, eConsole)?.Activate(CLSCTX_ALL, None)?;
                v.SetMute(!on, std::ptr::null())
            }
        };
        set().is_ok()
    }

    pub fn ring() {
        let file = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into()) + "\\Media\\Alarm01.wav\0";
        let file: Vec<u16> = file.encode_utf16().collect();
        let _ = unsafe { PlaySoundW(PCWSTR(file.as_ptr()), None, SND_FILENAME | SND_SYNC) };
    }

    // ---------- music: the same list of players that the volume panel of Windows shows ----------
    fn sessions() -> Vec<Session> {
        let get = || -> windows::core::Result<Vec<Session>> { Ok(Manager::RequestAsync()?.get()?.GetSessions()?.into_iter().collect()) };
        get().unwrap_or_default()
    }

    fn plays(s: &Session) -> bool {
        s.GetPlaybackInfo().and_then(|i| i.PlaybackStatus()).is_ok_and(|p| p == Status::Playing)
    }

    fn is_spotify(s: &Session) -> bool {
        s.SourceAppUserModelId().is_ok_and(|n| n.to_string().to_lowercase().contains("spotify"))
    }

    fn pick() -> Option<Session> {
        let all = sessions();
        all.iter().find(|s| plays(s)).or_else(|| all.iter().find(|s| is_spotify(s))).or(all.first()).cloned()
    }

    pub fn now() -> Option<Song> {
        let s = pick()?;
        let p = s.TryGetMediaPropertiesAsync().and_then(|a| a.get()).ok()?;
        let (artist, title) = (p.Artist().ok()?.to_string(), p.Title().ok()?.to_string());
        Some(Song { title: [artist, title].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" — "), playing: plays(&s) })
    }

    pub fn media(action: &str) -> bool {
        let done = |r: windows::core::Result<bool>| r.unwrap_or(false);
        match action {
            "pause" => {
                let on: Vec<Session> = sessions().into_iter().filter(plays).collect();
                !on.is_empty() && on.iter().filter(|s| done(s.TryPauseAsync().and_then(|a| a.get()))).count() == on.len()
            }
            "play" => pick().is_some_and(|s| plays(&s) || done(s.TryPlayAsync().and_then(|a| a.get()))),
            "next" => pick().is_some_and(|s| done(s.TrySkipNextAsync().and_then(|a| a.get()))),
            "previous" => pick().is_some_and(|s| done(s.TrySkipPreviousAsync().and_then(|a| a.get()))),
            _ => false,
        }
    }

    /// Spotify has just been started: waits for it, then Play.
    pub fn spotify(tries: u32) -> bool {
        for _ in 0..tries {
            if let Some(s) = sessions().iter().find(|s| is_spotify(s)) {
                if plays(s) {
                    return true;
                }
                let _ = s.TryPlayAsync().and_then(|a| a.get());
            }
            std::thread::sleep(Duration::from_millis(700));
        }
        false
    }
}

#[cfg(target_os = "macos")]
mod os {
    use super::{same, Song};
    use objc2::rc::Retained;
    use objc2_app_kit::{NSApplicationActivationPolicy, NSRunningApplication, NSWorkspace};
    use std::{process::Command, sync::Mutex, time::Duration};

    static SWEPT: Mutex<Vec<i32>> = Mutex::new(Vec::new());

    /// Ordinary programs (those in the Dock), never himself.
    fn all() -> Vec<Retained<NSRunningApplication>> {
        let me = std::process::id() as i32;
        NSWorkspace::sharedWorkspace()
            .runningApplications()
            .iter()
            .filter(|a| a.activationPolicy() == NSApplicationActivationPolicy::Regular && a.processIdentifier() != me)
            .collect()
    }

    fn called(a: &NSRunningApplication, want: &str) -> bool {
        a.localizedName().is_some_and(|n| same(&n.to_string(), want)) || a.bundleIdentifier().is_some_and(|n| same(&n.to_string(), want))
    }

    pub fn has_window(target: &str) -> bool {
        all().iter().any(|a| called(a, target))
    }

    /// A Mac lets a program hide, show and quit the others without asking for a permission; moving their windows needs one.
    pub fn window(target: &str, action: &str) -> Option<usize> {
        let apps = all();
        let list: Vec<_> = match (target, action) {
            ("all", "minimize") => {
                let up: Vec<_> = apps.into_iter().filter(|a| !a.isHidden()).collect();
                if !up.is_empty() {
                    *SWEPT.lock().unwrap() = up.iter().map(|a| a.processIdentifier()).collect();
                }
                up
            }
            ("all", "restore") => {
                let mine = std::mem::take(&mut *SWEPT.lock().unwrap());
                apps.into_iter().filter(|a| a.isHidden() && (mine.is_empty() || mine.contains(&a.processIdentifier()))).collect()
            }
            ("all", _) => return None,
            // while he is asked something, the menu bar still belongs to the program that was in front
            ("", _) => NSWorkspace::sharedWorkspace().menuBarOwningApplication().filter(|a| a.processIdentifier() != std::process::id() as i32).into_iter().collect(),
            _ => apps.into_iter().filter(|a| called(a, target)).collect(),
        };
        for a in &list {
            match action {
                "minimize" => a.hide(),
                "restore" => a.unhide(),
                "quit" | "close" if !target.is_empty() => a.terminate(),
                _ => return None,
            };
        }
        if !matches!(action, "minimize" | "restore") {
            return Some(list.len());
        }
        let want = action == "minimize"; // look whether it has really happened
        for _ in 0..8 {
            std::thread::sleep(Duration::from_millis(100));
            if list.iter().all(|a| a.isHidden() == want) {
                break;
            }
        }
        Some(list.iter().filter(|a| a.isHidden() == want).count())
    }

    fn script(text: &str) -> Option<String> {
        let out = Command::new("/usr/bin/osascript").args(["-e", text]).output().ok()?;
        out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
    }

    pub fn desktop(action: &str) -> bool {
        let app = match action {
            "overview" => "Mission Control",
            "apps" => "/Applications",
            _ => return false,
        };
        let mut c = Command::new("/usr/bin/open");
        if action == "overview" {
            c.arg("-a");
        }
        c.arg(app).status().is_ok_and(|s| s.success())
    }

    pub fn screenshot() -> bool {
        false // needs a permission of its own, and without it the picture is empty
    }

    pub fn theme(dark: bool) -> bool {
        script(&format!("tell application \"System Events\" to tell appearance preferences to set dark mode to {dark}")).is_some()
    }

    pub fn settings(panel: &str) -> Option<&'static str> {
        Some(match panel {
            "wifi" => "x-apple.systempreferences:com.apple.wifi-settings-extension",
            "bluetooth" => "x-apple.systempreferences:com.apple.BluetoothSettings",
            "sound" => "x-apple.systempreferences:com.apple.Sound-Settings.extension",
            "display" | "night" => "x-apple.systempreferences:com.apple.Displays-Settings.extension",
            "power" => "x-apple.systempreferences:com.apple.Battery-Settings.extension",
            "keyboard" => "x-apple.systempreferences:com.apple.Keyboard-Settings.extension",
            "mouse" => "x-apple.systempreferences:com.apple.Mouse-Settings.extension",
            "notifications" => "x-apple.systempreferences:com.apple.Notifications-Settings.extension",
            "background" => "x-apple.systempreferences:com.apple.Wallpaper-Settings.extension",
            _ => return None,
        })
    }

    /// The system asks in its own window before it turns anything off.
    pub fn power(action: &str) -> bool {
        match action {
            "shutdown" => script("tell application \"loginwindow\" to «event aevtrsdn»").is_some(),
            "reboot" => script("tell application \"loginwindow\" to «event aevtrrst»").is_some(),
            "suspend" => Command::new("/usr/bin/pmset").arg("sleepnow").status().is_ok_and(|s| s.success()),
            _ => false,
        }
    }

    pub fn empty_trash() -> bool {
        script("tell application \"Finder\"\nif (count of items in trash) > 0 then empty trash\nend tell").is_some()
    }

    pub fn microphone(on: bool) -> bool {
        script(&format!("set volume input volume {}", if on { 75 } else { 0 })).is_some()
    }

    pub fn ring() {
        for _ in 0..4 {
            let _ = Command::new("/usr/bin/afplay").arg("/System/Library/Sounds/Glass.aiff").status();
        }
    }

    // ---------- music: Spotify or Music, only when they are already open ----------
    fn tell(app: &str, what: &str) -> Option<String> {
        script(&format!("if application \"{app}\" is running then\ntell application \"{app}\" to {what}\nelse\nerror \"off\"\nend if"))
    }

    fn state(app: &str) -> Option<bool> {
        tell(app, "return (player state is playing) as text").map(|s| s == "true")
    }

    fn pick() -> Option<&'static str> {
        let on: Vec<_> = ["Spotify", "Music"].into_iter().filter_map(|a| state(a).map(|p| (a, p))).collect();
        on.iter().find(|(_, p)| *p).or(on.first()).map(|(a, _)| *a)
    }

    pub fn now() -> Option<Song> {
        let app = pick()?;
        let title = tell(app, "return (artist of current track) & \" — \" & (name of current track)")?;
        Some(Song { title, playing: state(app)? })
    }

    pub fn media(action: &str) -> bool {
        let Some(app) = pick() else { return false };
        let verb = match action {
            "play" => "play",
            "pause" if state(app) == Some(true) => "pause",
            "next" => "next track",
            "previous" => "previous track",
            _ => return false,
        };
        tell(app, verb).is_some()
    }

    pub fn spotify(tries: u32) -> bool {
        for _ in 0..tries {
            if state("Spotify") == Some(true) {
                return true;
            }
            let _ = tell("Spotify", "play");
            std::thread::sleep(Duration::from_millis(700));
        }
        false
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod os {
    use super::Song;
    pub fn has_window(_: &str) -> bool {
        false
    }
    pub fn window(_: &str, _: &str) -> Option<usize> {
        None
    }
    pub fn desktop(_: &str) -> bool {
        false
    }
    pub fn screenshot() -> bool {
        false
    }
    pub fn theme(_: bool) -> bool {
        false
    }
    pub fn settings(_: &str) -> Option<&'static str> {
        None
    }
    pub fn power(_: &str) -> bool {
        false
    }
    pub fn empty_trash() -> bool {
        false
    }
    pub fn microphone(_: bool) -> bool {
        false
    }
    pub fn ring() {}
    pub fn now() -> Option<Song> {
        None
    }
    pub fn media(_: &str) -> bool {
        false
    }
    pub fn spotify(_: u32) -> bool {
        false
    }
}

pub use os::*;

#[cfg(test)]
mod tests {
    use super::same;

    #[test]
    fn knows_whose_window_is_meant() {
        assert!(same("chrome.exe", "chrome") && same("Google Chrome", "chrome") && same("com.tdesktop.Telegram", "telegram"));
        assert!(!same("chromedriver.exe", "chrome") && !same("notepad.exe", "note"));
    }
}
