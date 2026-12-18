//! Where he is. Positions are the centre of his window in real screen pixels, the same on every monitor.
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewWindow};

#[derive(Default)]
struct Inner {
    centre: (f64, f64),
    /// rectangles that take clicks: x, y, width, height from the corner of the window
    hits: Vec<[f64; 4]>,
    drag: Option<(f64, f64)>,
    solid: bool,
    side: i8,
    fullscreen: bool,
    away: bool,
}

/// the same five minutes as AWAY_MS in pet.js
const AWAY_MS: u64 = 300_000;

#[derive(Default)]
pub struct Pet {
    inner: Mutex<Inner>,
    dragging: AtomicBool,
}

#[derive(Serialize)]
pub struct Screen {
    name: String,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    scale: f64,
    primary: bool,
}

fn pet(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("pet")
}

fn put(w: &WebviewWindow, centre: (f64, f64)) {
    if let Ok(size) = w.outer_size() {
        let x = (centre.0 - f64::from(size.width) / 2.0).round() as i32;
        let y = (centre.1 - f64::from(size.height) / 2.0).round() as i32;
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

/// macOS keeps the bottom of a tall window on the screen, so he could not go up. His window is mostly
/// empty and may stick out on every side: its class answers "this place is fine" to every question.
#[cfg(target_os = "macos")]
pub fn let_out(w: &WebviewWindow) {
    use objc2::{ffi, runtime::{AnyObject, Imp, Sel}, sel};
    use objc2_foundation::NSRect;
    unsafe extern "C-unwind" fn anywhere(_: *mut AnyObject, _: Sel, frame: NSRect, _: *mut AnyObject) -> NSRect {
        frame
    }
    let Ok(window) = w.ns_window() else { return };
    // SAFETY: a live NSWindow on the main thread; the function has the arguments this selector has
    unsafe {
        let class = ffi::object_getClass(window.cast::<AnyObject>());
        let same = std::mem::transmute::<unsafe extern "C-unwind" fn(*mut AnyObject, Sel, NSRect, *mut AnyObject) -> NSRect, Imp>(anywhere);
        let types = c"{CGRect={CGPoint=dd}{CGSize=dd}}56@0:8{CGRect={CGPoint=dd}{CGSize=dd}}16@48";
        ffi::class_replaceMethod(class.cast_mut(), sel!(constrainFrameRect:toScreen:), same, types.as_ptr());
    }
}

/// The monitors without their taskbars and menu bars.
#[tauri::command]
pub fn monitors(app: AppHandle) -> Vec<Screen> {
    let main = app.primary_monitor().ok().flatten().map(|m| *m.position());
    app.available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let a = m.work_area();
            Screen {
                name: m.name().cloned().unwrap_or_default(),
                x: a.position.x,
                y: a.position.y,
                w: a.size.width,
                h: a.size.height,
                scale: m.scale_factor(),
                primary: main == Some(*m.position()),
            }
        })
        .collect()
}

#[tauri::command]
pub fn cursor(app: AppHandle) -> Option<(f64, f64)> {
    app.cursor_position().ok().map(|c| (c.x, c.y))
}

#[tauri::command]
pub fn place(app: AppHandle, state: State<Pet>, x: f64, y: f64) {
    if state.dragging.load(Ordering::Relaxed) || !x.is_finite() || !y.is_finite() {
        return;
    }
    state.inner.lock().unwrap().centre = (x, y);
    if let Some(w) = pet(&app) {
        put(&w, (x, y));
    }
}

#[tauri::command]
pub fn set_hits(state: State<Pet>, rects: Vec<[f64; 4]>) {
    state.inner.lock().unwrap().hits = rects;
}

#[tauri::command]
pub fn drag_start(app: AppHandle, state: State<Pet>, dx: f64, dy: f64) {
    if let Ok(c) = app.cursor_position() {
        // how far the pointer went before this counted as carrying; he catches up
        let k = pet(&app).and_then(|w| w.scale_factor().ok()).unwrap_or(1.0);
        let mut s = state.inner.lock().unwrap();
        s.drag = Some((s.centre.0 - c.x + dx * k, s.centre.1 - c.y + dy * k));
        state.dragging.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn drag_end(state: State<Pet>) -> (f64, f64) {
    state.dragging.store(false, Ordering::Relaxed);
    let mut s = state.inner.lock().unwrap();
    s.drag = None;
    s.centre
}

/// He never takes the keyboard from the program you work in, except while you type to him.
#[tauri::command]
pub fn keyboard(app: AppHandle, on: bool) {
    if let Some(w) = pet(&app) {
        let _ = w.set_focusable(on);
        if on {
            let _ = w.set_focus();
        }
    }
}

#[tauri::command]
pub fn set_layer(app: AppHandle, top: bool) {
    if let Some(w) = pet(&app) {
        let _ = w.set_always_on_bottom(!top);
        let _ = w.set_always_on_top(top);
    }
}

#[tauri::command]
pub fn show_pet(app: AppHandle, on: bool) {
    if let Some(w) = pet(&app) {
        let _ = if on { w.show() } else { w.hide() };
    }
}

/// One look at the pointer: is it on him (then his window takes clicks), which side is it on, is he being carried?
fn look(app: &AppHandle) {
    let (Some(w), Ok(c)) = (pet(app), app.cursor_position()) else { return };
    let state = app.state::<Pet>();
    let mut s = state.inner.lock().unwrap();
    if let Some((dx, dy)) = s.drag {
        let to = (c.x + dx, c.y + dy);
        let moved = to.0 - s.centre.0;
        if to != s.centre {
            s.centre = to;
            put(&w, to);
            let _ = app.emit_to("pet", "dragged", (to.0, to.1, moved));
        }
        return;
    }
    let (Ok(size), Ok(scale)) = (w.outer_size(), w.scale_factor()) else { return };
    let x = (c.x - s.centre.0 + f64::from(size.width) / 2.0) / scale;
    let y = (c.y - s.centre.1 + f64::from(size.height) / 2.0) / scale;
    let on = s.hits.iter().any(|r| x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]);
    if on != s.solid && w.set_ignore_cursor_events(!on).is_ok() {
        s.solid = on;
        let _ = app.emit_to("pet", "over", on);
    }
    let away = (c.x - s.centre.0) / scale;
    let side = if away.abs() < 40.0 { 0 } else { away.signum() as i8 };
    if side != s.side {
        s.side = side;
        let _ = app.emit_to("pet", "gaze", side);
    }
}

pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        let (done, wait) = mpsc::channel();
        let mut n: u32 = 0;
        loop {
            let dragging = app.state::<Pet>().dragging.load(Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(if dragging { 8 } else { 40 }));
            let (h, done) = (app.clone(), done.clone());
            let sent = app.run_on_main_thread(move || {
                look(&h);
                let _ = done.send(());
            });
            if sent.is_err() {
                return;
            }
            let _ = wait.recv_timeout(Duration::from_secs(10)); // an open menu may hold the main thread
            n = n.wrapping_add(1);
            if n % 50 == 0 && !dragging {
                let (full, away) = (crate::system::fullscreen(), crate::system::idle() > AWAY_MS);
                let state = app.state::<Pet>();
                let mut s = state.inner.lock().unwrap();
                if full != s.fullscreen {
                    s.fullscreen = full;
                    let _ = app.emit_to("pet", "fullscreen", full);
                }
                if away != s.away {
                    s.away = away;
                    let _ = app.emit_to("pet", "away", away);
                }
            }
        }
    });
}
