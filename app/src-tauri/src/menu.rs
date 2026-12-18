//! His menu: the page says what is in it, the system draws it. The tray shows the same one.
use serde::Deserialize;
use tauri::{
    menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, Wry,
};

#[derive(Deserialize)]
pub struct Item {
    #[serde(default)]
    id: String,
    /// empty: a line between groups
    #[serde(default)]
    text: String,
    checked: Option<bool>,
    #[serde(default)]
    items: Vec<Item>,
}

type Made = Box<dyn IsMenuItem<Wry>>;

fn make(app: &AppHandle, items: &[Item]) -> tauri::Result<Vec<Made>> {
    items
        .iter()
        .map(|i| -> tauri::Result<Made> {
            Ok(if i.text.is_empty() {
                Box::new(PredefinedMenuItem::separator(app)?)
            } else if !i.items.is_empty() {
                let sub = make(app, &i.items)?;
                Box::new(Submenu::with_items(app, &i.text, true, &refs(&sub))?)
            } else if let Some(on) = i.checked {
                Box::new(CheckMenuItem::with_id(app, &i.id, &i.text, true, on, None::<&str>)?)
            } else {
                Box::new(MenuItem::with_id(app, &i.id, &i.text, true, None::<&str>)?)
            })
        })
        .collect()
}

fn refs(items: &[Made]) -> Vec<&dyn IsMenuItem<Wry>> {
    items.iter().map(AsRef::as_ref).collect()
}

#[tauri::command]
pub fn popup_menu(app: AppHandle, items: Vec<Item>) -> Result<(), String> {
    let w = app.get_webview_window("pet").ok_or("no window")?;
    let menu = make(&app, &items).and_then(|m| Menu::with_items(&app, &refs(&m))).map_err(|e| e.to_string())?;
    w.popup_menu(&menu).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn tray_menu(app: AppHandle, items: Vec<Item>, tooltip: String) -> Result<(), String> {
    let tray = app.tray_by_id("main").ok_or("no tray")?;
    let menu = make(&app, &items).and_then(|m| Menu::with_items(&app, &refs(&m))).map_err(|e| e.to_string())?;
    let _ = tray.set_tooltip(Some(tooltip));
    tray.set_menu(Some(menu)).map_err(|e| e.to_string())
}

pub fn tray(app: &AppHandle) -> tauri::Result<()> {
    let mut t = TrayIconBuilder::with_id("main").tooltip("Ghostling");
    if let Some(icon) = app.default_window_icon() {
        t = t.icon(icon.clone());
    }
    t.build(app)?;
    app.on_menu_event(|app, e| {
        let _ = app.emit_to("pet", "menu", e.id().as_ref());
    });
    Ok(())
}
