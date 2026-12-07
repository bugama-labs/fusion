// The menu bar icon, a white italic f on a pink rounded square (icons/tray.png, 22 pt at 2x): a click
// brings Fusion to the front. In colour, so not a template image.

use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::image::Image;
use tauri::{AppHandle, Manager};

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    TrayIconBuilder::with_id("fusion")
        .icon(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .icon_as_template(false)
        .tooltip("Fusion")
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                front(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn front(app: &AppHandle) {
    if let Some(w) = app.webview_windows().into_values().next() {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}
