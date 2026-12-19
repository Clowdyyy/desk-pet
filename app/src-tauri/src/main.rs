#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod desk;
mod engine;
mod hear;
mod limits;
mod menu;
mod mic;
mod screen;
mod store;
mod system;
mod update;
mod voice;

use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

/// The window around the ghost. It is much larger than he is, so that bubbles fit on every side;
/// the empty part lets every click through.
pub const PET_W: f64 = 820.0;
pub const PET_H: f64 = 860.0;

#[tauri::command]
async fn open_settings(app: tauri::AppHandle, page: Option<String>, title: Option<String>) -> Result<(), String> {
    let page: String = page.unwrap_or_default().chars().filter(char::is_ascii_lowercase).collect();
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.emit("page", page);
        return w.set_focus().map_err(|e| e.to_string());
    }
    // as tall as on Linux, but never taller than the screen
    let room = app.primary_monitor().ok().flatten().map_or(900.0, |m| f64::from(m.work_area().size.height) / m.scale_factor());
    // where the page also draws the round corners and the shadow, they take this much on every side
    let edge = if cfg!(target_os = "macos") { 0.0 } else { 20.0 };
    let w = WebviewWindowBuilder::new(&app, "settings", WebviewUrl::App(format!("settings.html#{page}").into()))
        .title(title.unwrap_or_else(|| "Ghostling".into()))
        .inner_size(820.0 + edge, (room - 40.0).clamp(420.0, 840.0) + edge)
        .min_inner_size(580.0 + edge, 400.0 + edge)
        .center();
    // the page draws the top of the window itself, with the tabs in it
    #[cfg(target_os = "macos")]
    let w = w.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true).traffic_light_position(tauri::LogicalPosition::new(16.0, 23.0));
    #[cfg(not(target_os = "macos"))]
    let w = w.decorations(false).transparent(true).shadow(false);
    w.build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn close_settings(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.close();
    }
}

#[tauri::command]
fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            // started a second time: "--settings=look" opens that page, otherwise he shows where he is
            let _ = match args.iter().find_map(|a| a.strip_prefix("--settings")) {
                Some(page) => app.emit_to("pet", "menu", format!("settings {}", page.trim_start_matches('='))),
                None => app.emit("call", ()),
            };
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .manage(store::Settings::default())
        .manage(screen::Pet::default())
        .manage(ai::Client::default())
        .manage(update::Found::default())
        .manage(voice::Voice::default())
        .invoke_handler(tauri::generate_handler![
            open_settings,
            close_settings,
            quit,
            ai::ai_send,
            ai::key_has,
            ai::key_set,
            limits::limits,
            menu::tray_menu,
            screen::cursor,
            screen::drag_end,
            screen::drag_start,
            screen::keyboard,
            screen::monitors,
            screen::place,
            screen::set_hits,
            screen::set_layer,
            screen::show_pet,
            store::debug_log,
            store::settings_get,
            store::settings_patch,
            system::autostart,
            system::clipboard,
            system::clipboard_set,
            system::computer,
            system::desktop,
            system::empty_trash,
            system::has_app,
            system::has_window,
            system::lock_screen,
            system::media,
            system::microphone,
            system::note,
            system::now_playing,
            system::online,
            system::open_app,
            system::open_folder,
            system::open_notes,
            system::open_web,
            system::power,
            system::ring,
            system::screenshot,
            system::settings_panel,
            system::spotify,
            system::status,
            system::theme,
            system::volume,
            system::window_action,
            update::update_check,
            update::update_install,
            voice::voice_load,
            voice::voice_order,
            voice::voice_ready,
            voice::voice_start,
            voice::voice_stop,
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory); // no icon in the Dock
            store::load(app.handle());
            let w = WebviewWindowBuilder::new(app, "pet", WebviewUrl::App("pet.html".into()))
                .title("Ghostling")
                .inner_size(PET_W, PET_H)
                .transparent(true)
                .decorations(false)
                .shadow(false)
                .resizable(false)
                .skip_taskbar(true)
                .always_on_top(true)
                .visible_on_all_workspaces(true)
                .focused(false)
                .focusable(false)
                .visible(false)
                .build()?;
            #[cfg(target_os = "macos")]
            screen::let_out(&w);
            w.set_ignore_cursor_events(true)?;
            menu::tray(app.handle())?;
            screen::watch(app.handle().clone());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Ghostling could not start")
        .run(|_, event| {
            // closing the settings window must not end the pet
            if let tauri::RunEvent::ExitRequested { api, code: None, .. } = event {
                api.prevent_exit();
            }
        });
}
