//! Ponto de entrada da Aster Companion: registra os módulos, estado global,
//! bandeja, atalhos e todos os comandos expostos ao frontend.

mod actions;
mod archive;
mod autostart;
mod brain;
mod click_through;
mod config;
mod desktop;
mod docs;
mod games;
#[cfg(windows)]
mod hotkeys;
mod launcher;
mod media;
mod memory;
mod skins;
mod tray;
mod updater;
mod util;
mod voice;

use click_through::{HitRect, HitState};
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager, PhysicalPosition, RunEvent, WebviewUrl, WebviewWindowBuilder};

pub(crate) fn toggle_window_visibility(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(true) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

pub(crate) fn open_chat_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("aster-open-chat", ());
    }
}

pub(crate) fn open_settings_window_inner(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }
    let _ = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings.html".into()))
        .title("Aster • Configurações")
        .inner_size(760.0, 600.0)
        .resizable(true)
        .min_inner_size(700.0, 540.0)
        .additional_browser_args("--autoplay-policy=no-user-gesture-required")
        .center()
        .build();
}

#[tauri::command]
async fn open_settings(app: tauri::AppHandle) {
    open_settings_window_inner(&app);
}

#[tauri::command]
fn notify_memories_updated(app: tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.emit("aster-memories-updated", ());
    }
}

#[tauri::command]
fn reminders_send_action(app: tauri::AppHandle, payload: serde_json::Value) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.emit("aster-reminder-action", payload);
    }
}

#[tauri::command]
fn reminders_broadcast_list(app: tauri::AppHandle, list: serde_json::Value) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.emit("aster-reminders-list", list);
    }
}

/// Posiciona a janela principal no canto inferior direito, respeitando a barra de tarefas.
fn place_main_window_bottom_right(window: &tauri::WebviewWindow) {
    // Posiciona no canto inferior direito respeitando a barra de tarefas
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let work_area = monitor.work_area();
        let scale = monitor.scale_factor();
        let win_w = (340.0 * scale) as i32;
        let win_h = (580.0 * scale) as i32;
        let margin_x = (20.0 * scale) as i32;
        let margin_y = (10.0 * scale) as i32;

        let x = work_area.position.x + work_area.size.width as i32 - win_w - margin_x;
        let y = work_area.position.y + work_area.size.height as i32 - win_h - margin_y;

        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let hit_rects: Arc<Mutex<Vec<HitRect>>> = Arc::new(Mutex::new(Vec::new()));
    let rects_for_thread = Arc::clone(&hit_rects);
    let voice_manager = Arc::new(voice::VoiceManager::new());
    let voice_for_exit = Arc::clone(&voice_manager);
    let always_on_top_flag = Arc::new(AtomicBool::new(true));
    let chatter_flag = Arc::new(AtomicBool::new(true));

    let app = tauri::Builder::default()
        .manage(HitState { rects: hit_rects })
        .manage(voice_manager)
        .setup(move |app| {
            // Atalhos globais Alt+A (chat) e Alt+V (voz) de qualquer tela
            #[cfg(windows)]
            hotkeys::spawn_global_hotkey(app.handle().clone());

            tray::build_tray(app, &always_on_top_flag, &chatter_flag)?;

            if let Some(window) = app.get_webview_window("main") {
                place_main_window_bottom_right(&window);
                let _ = window.set_always_on_top(true);
                click_through::spawn_watcher(window.clone(), Arc::clone(&rects_for_thread));
            }

            // Garante Ollama rodando em segundo plano apenas quando o motor escolhido é Ollama local
            tauri::async_runtime::spawn(async {
                let cfg = config::AppConfig::load();
                if !cfg.is_cloud() {
                    brain::ensure_ollama_running().await;
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            click_through::update_hit_rects,
            desktop::get_desktop_bounds,
            desktop::move_window_pos,
            desktop::drag_start,
            desktop::drag_poll,
            desktop::find_window_perch,
            desktop::find_auto_perch,
            desktop::check_perch_alive,
            desktop::get_active_window_context,
            open_settings,
            notify_memories_updated,
            reminders_send_action,
            reminders_broadcast_list,
            config::get_settings,
            config::save_settings,
            docs::docs_list,
            docs::docs_open_folder,
            docs::docs_search,
            brain::chat_ollama,
            brain::chat_ollama_stream,
            brain::ask_ollama_vision,
            brain::list_ollama_models,
            brain::list_cloud_models,
            brain::test_ai_connection,
            brain::ask_hermes,
            brain::post_discord_webhook,
            brain::read_clipboard,
            brain::check_services_health,
            actions::open_app,
            actions::close_app,
            actions::schedule_shutdown,
            actions::cancel_shutdown,
            actions::open_url,
            actions::media_control,
            actions::play_spotify,
            actions::send_whatsapp,
            actions::send_discord_dm,
            voice::init_voice,
            voice::transcribe_audio,
            voice::synthesize_fish_speech,
            voice::stop_voice,
            memory::memory_list,
            memory::memory_add,
            memory::memory_remove,
            memory::memory_clear,
            memory::tasks_list,
            memory::tasks_add,
            memory::tasks_toggle,
            memory::tasks_remove,
            memory::tasks_clear_done,
            skins::skins_list,
            skins::skins_get_overrides,
            skins::skins_set_active,
            skins::skins_create,
            skins::skins_import_folder,
            skins::skins_open_folder,
            skins::skins_import_zip,
            skins::skins_export_zip,
            skins::skins_delete,
            skins::skins_gallery_list,
            skins::skins_gallery_install,
            media::get_now_playing,
            games::get_lol_state,
            games::detect_known_game,
            games::get_weather,
            updater::check_for_update,
            updater::install_update,
        ])
        .build(tauri::generate_context!())
        .expect("erro ao construir Aster Companion");

    app.run(move |_app_handle, event| {
        if let RunEvent::Exit = event {
            // Encerra os workers Python limpinho sem deixar processos órfãos
            voice_for_exit.shutdown();
        }
    });
}
