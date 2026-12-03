//! Ícone e menu da bandeja do Windows (system tray).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, PhysicalPosition};

use crate::autostart::{is_autostart_enabled, set_autostart_enabled};
use crate::{open_chat_window, open_settings_window_inner, toggle_window_visibility};

pub fn build_tray(
    app: &tauri::App,
    always_on_top_flag: &Arc<AtomicBool>,
    chatter_flag: &Arc<AtomicBool>,
) -> tauri::Result<()> {
    let autostart_initial = is_autostart_enabled();
    let autostart_label = if autostart_initial {
        "Iniciar com o Windows: ON"
    } else {
        "Iniciar com o Windows: OFF"
    };
    let chat_i = MenuItem::with_id(app, "chat", "Abrir Chat (Alt+A)", true, None::<&str>)?;
    let settings_i = MenuItem::with_id(
        app,
        "settings",
        "Configurações & Memória",
        true,
        None::<&str>,
    )?;
    let chatter_i = MenuItem::with_id(app, "chatter", "Falas Espontâneas: ON", true, None::<&str>)?;
    let roam_i = MenuItem::with_id(
        app,
        "roam",
        "Alternar Passeio Automático",
        true,
        None::<&str>,
    )?;
    let autostart_i = MenuItem::with_id(app, "autostart", autostart_label, true, None::<&str>)?;
    let recenter_i = MenuItem::with_id(
        app,
        "recenter",
        "Trazer pra tela principal",
        true,
        None::<&str>,
    )?;
    let toggle_i = MenuItem::with_id(
        app,
        "toggle",
        "Mostrar / Esconder Aster",
        true,
        None::<&str>,
    )?;
    let top_i = MenuItem::with_id(app, "top", "Alternar Sempre no Topo", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &chat_i,
            &settings_i,
            &chatter_i,
            &roam_i,
            &autostart_i,
            &recenter_i,
            &toggle_i,
            &top_i,
            &quit_i,
        ],
    )?;

    let top_flag_menu = Arc::clone(always_on_top_flag);
    let chatter_flag_menu = Arc::clone(chatter_flag);
    let chatter_item_clone = chatter_i.clone();
    let autostart_item_clone = autostart_i.clone();
    let mut tray_builder = TrayIconBuilder::new()
        .tooltip("Aster Companion (Alt+A)")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "chat" => open_chat_window(app),
            "settings" => open_settings_window_inner(app),
            "chatter" => {
                let next = !chatter_flag_menu.load(Ordering::Relaxed);
                chatter_flag_menu.store(next, Ordering::Relaxed);
                let _ = chatter_item_clone.set_text(if next {
                    "Falas Espontâneas: ON"
                } else {
                    "Falas Espontâneas: OFF"
                });
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.emit("aster-toggle-chatter", next);
                }
            }
            "roam" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.emit("aster-toggle-roam", ());
                }
            }
            "autostart" => {
                let next = !is_autostart_enabled();
                if set_autostart_enabled(next).is_ok() {
                    let _ = autostart_item_clone.set_text(if next {
                        "Iniciar com o Windows: ON"
                    } else {
                        "Iniciar com o Windows: OFF"
                    });
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.emit("aster-autostart-changed", next);
                    }
                }
            }
            "recenter" => {
                if let Some(win) = app.get_webview_window("main") {
                    if let Ok(Some(mon)) = win.primary_monitor() {
                        let work = mon.work_area();
                        let scale = mon.scale_factor();
                        if let Ok(size) = win.outer_size() {
                            let mx = (18.0 * scale) as i32;
                            let my = (10.0 * scale) as i32;
                            let x =
                                work.position.x + work.size.width as i32 - size.width as i32 - mx;
                            let y =
                                work.position.y + work.size.height as i32 - size.height as i32 - my;
                            let _ = win.set_position(PhysicalPosition::new(x, y));
                        }
                    }
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            }
            "toggle" => toggle_window_visibility(app),
            "top" => {
                let next = !top_flag_menu.load(Ordering::Relaxed);
                top_flag_menu.store(next, Ordering::Relaxed);
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.set_always_on_top(next);
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_window_visibility(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        tray_builder = tray_builder.icon(icon.clone());
    }
    tray_builder.build(app)?;
    Ok(())
}
