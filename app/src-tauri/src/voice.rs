//! Calling him by name. Everything up to the request stays on this computer; the request itself goes where
//! the typed ones go. One thread listens; it sends "voice" to the page of the pet and takes orders from there.
use crate::{
    engine::{self, Model},
    hear::{Heard, Listener, State as Ear, CHUNK, RATE},
    mic::{self, Mic, Sound},
    store,
};
use base64::Engine as _;
use serde_json::{json, Value};
use sherpa_onnx::LinearResampler;
use std::{
    path::PathBuf,
    sync::{
        mpsc::{channel, Receiver, RecvTimeoutError, Sender, TryRecvError},
        Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, State};

const MODELS: &str = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models";
const LOOK_AGAIN: Duration = Duration::from_secs(30); // another microphone may have come

enum Order {
    Pause,
    Resume,
    Train(u32),
    Names(Vec<String>),
}

#[derive(Default)]
pub struct Voice {
    thread: Mutex<Option<Sender<Order>>>, // letting go of it ends the thread
    loading: Mutex<bool>,
}

fn lang_of(lang: &str) -> &'static str {
    if lang == "en" { "en" } else { "ru" }
}
fn folder(app: &AppHandle, lang: &str) -> PathBuf {
    store::dir(app).join(format!("speech-{}", lang_of(lang)))
}
fn tell(app: &AppHandle, what: Value) {
    let _ = app.emit_to("pet", "voice", what);
}

#[tauri::command]
pub fn voice_ready(app: AppHandle, lang: String) -> bool {
    engine::installed(&folder(&app, &lang))
}

/// Sends "voice-load" (0..1) to both windows.
#[tauri::command]
pub async fn voice_load(app: AppHandle, voice: State<'_, Voice>, lang: String) -> Result<(), String> {
    if std::mem::replace(&mut *voice.loading.lock().unwrap(), true) {
        return Err("busy".into());
    }
    let done = load(&app, lang_of(&lang)).await;
    *voice.loading.lock().unwrap() = false;
    done
}

async fn load(app: &AppHandle, lang: &str) -> Result<(), String> {
    let (file, sum) = engine::archive(lang);
    let text = |e: reqwest::Error| e.without_url().to_string();
    let client = reqwest::Client::builder().user_agent("desk-pet").connect_timeout(Duration::from_secs(20)).read_timeout(Duration::from_secs(40)).build().map_err(text)?;
    let mut r = client.get(format!("{MODELS}/{file}")).send().await.and_then(|r| r.error_for_status()).map_err(text)?;
    let total = r.content_length().unwrap_or(0).max(1);
    let (mut data, mut shown) = (Vec::new(), Instant::now());
    while let Some(part) = r.chunk().await.map_err(text)? {
        data.extend_from_slice(&part);
        if data.len() > 200 << 20 {
            return Err("the file is too big".into());
        }
        if shown.elapsed() > Duration::from_millis(60) {
            shown = Instant::now();
            let _ = app.emit("voice-load", (data.len() as f64 / total as f64).min(1.0) * 0.95);
        }
    }
    let dir = folder(app, lang);
    tauri::async_runtime::spawn_blocking(move || engine::unpack(&data, sum, &dir)).await.map_err(|e| e.to_string())??;
    let _ = app.emit("voice-load", 1.0);
    Ok(())
}

#[tauri::command]
pub fn voice_start(app: AppHandle, voice: State<Voice>, name: String, lang: String, variants: Vec<String>) {
    let (orders, rx) = channel();
    *voice.thread.lock().unwrap() = Some(orders);
    std::thread::spawn(move || {
        if let Err(e) = listen(&app, &rx, &name, &lang, variants) {
            tell(&app, json!({"type": "error", "text": e}));
        }
    });
}

#[tauri::command]
pub fn voice_stop(voice: State<Voice>) {
    *voice.thread.lock().unwrap() = None;
}

#[tauri::command]
pub fn voice_order(voice: State<Voice>, order: String, names: Option<Vec<String>>) {
    let order = match order.as_str() {
        "pause" => Order::Pause,
        "resume" => Order::Resume,
        "train" => Order::Train(4),
        _ => Order::Names(names.unwrap_or_default()),
    };
    if let Some(t) = &*voice.thread.lock().unwrap() {
        let _ = t.send(order);
    }
}

fn listen(app: &AppHandle, orders: &Receiver<Order>, name: &str, lang: &str, variants: Vec<String>) -> Result<(), String> {
    let lang = lang_of(lang);
    let mut ear = Listener::new(Model::open(&folder(app, lang), name, lang)?, name, lang, variants);
    let (to, sound) = channel();
    let test = std::env::var_os("GHOSTLING_MIC").map(PathBuf::from);
    let (mut mic, mut thin, mut look) = (None::<Mic>, None::<LinearResampler>, Instant::now());
    let (mut waiting, mut zeros, mut complained) = (Vec::<f32>::new(), 0usize, false);
    if let Some(path) = test.clone() {
        mic::from_file(path, to.clone());
        tell(app, json!({"type": "ready", "mic": "test"}));
    }
    loop {
        loop {
            match orders.try_recv() {
                Ok(Order::Pause) => ear.set_state(Ear::Paused),
                Ok(Order::Resume) => ear.set_state(Ear::Idle),
                Ok(Order::Train(n)) => ear.train(n),
                Ok(Order::Names(n)) => ear.variants = n,
                Err(TryRecvError::Empty) => break,
                Err(TryRecvError::Disconnected) => return Ok(()),
            }
        }
        if test.is_none() && Instant::now() >= look {
            look = Instant::now() + LOOK_AGAIN;
            if mic.as_ref().map(|m| &m.name) != mic::best().as_ref() || mic.is_none() {
                drop(mic.take());
                while sound.try_recv().is_ok() {} // the rest of the old one
                waiting.clear();
                match Mic::open(&to) {
                    Ok(m) => {
                        thin = LinearResampler::create(m.rate, RATE as i32);
                        tell(app, json!({"type": "ready", "mic": m.name}));
                        (mic, zeros) = (Some(m), 0);
                    }
                    Err(e) => {
                        if !std::mem::replace(&mut complained, true) {
                            tell(app, json!({"type": "nomic", "text": e}));
                        }
                        look = Instant::now() + Duration::from_secs(10);
                    }
                }
            }
        }
        match sound.recv_timeout(Duration::from_millis(200)) {
            Ok(Sound::Some(part)) => {
                // a system that does not let him listen gives nothing but zeros
                zeros = if part.iter().all(|&x| x == 0.0) { zeros + part.len() } else { 0 };
                if test.is_none() && !complained && mic.as_ref().is_some_and(|m| zeros > m.rate as usize * 8) {
                    complained = true;
                    tell(app, json!({"type": "nomic", "text": "only silence"}));
                }
                waiting.extend(match &thin {
                    Some(t) if t.input_sample_rate() != RATE as i32 => t.resample(&part, false),
                    _ => part,
                });
            }
            Ok(Sound::Lost) => {
                mic = None;
                look = Instant::now() + Duration::from_secs(2);
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return Err("the microphone is gone".into()),
        }
        while waiting.len() >= CHUNK {
            let chunk: Vec<i16> = waiting.drain(..CHUNK).map(|x| (x * 32767.0).clamp(-32768.0, 32767.0) as i16).collect();
            match ear.feed(&chunk) {
                None => {}
                Some(Heard::Wake) if locked() => ear.set_state(Ear::Idle), // nobody is called while the screen is locked
                Some(Heard::Wake) => tell(app, json!({"type": "wake"})),
                Some(Heard::Silence) => tell(app, json!({"type": "silence"})),
                Some(Heard::Learned { variant, left }) => tell(app, json!({"type": "learned", "variant": variant, "left": left})),
                Some(Heard::Request { sound, text }) => {
                    let wav = base64::engine::general_purpose::STANDARD.encode(engine::wav(&sound));
                    tell(app, json!({"type": "request", "text": text, "sound": wav}));
                }
            }
        }
    }
}

#[cfg(windows)]
fn locked() -> bool {
    use windows::Win32::System::StationsAndDesktops::{CloseDesktop, OpenInputDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_SWITCHDESKTOP};
    // the lock screen is a desktop of its own that programs may not open
    unsafe {
        match OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_SWITCHDESKTOP) {
            Ok(d) => {
                let _ = CloseDesktop(d);
                false
            }
            Err(_) => true,
        }
    }
}

#[cfg(target_os = "macos")]
fn locked() -> bool {
    use objc2_foundation::{NSDictionary, NSNumber, NSString};
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGSessionCopyCurrentDictionary() -> *mut NSDictionary<NSString>;
    }
    let Some(d) = (unsafe { objc2::rc::Retained::from_raw(CGSessionCopyCurrentDictionary()) }) else { return false };
    let on = d.objectForKey(&NSString::from_str("CGSSessionScreenIsLocked"));
    on.and_then(|v| v.downcast::<NSNumber>().ok()).is_some_and(|n| n.boolValue())
}

#[cfg(not(any(windows, target_os = "macos")))]
fn locked() -> bool {
    false
}
