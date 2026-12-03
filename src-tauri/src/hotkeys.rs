//! Atalhos globais do Windows: Alt+A abre o chat e Alt+V liga o microfone direto.

#[cfg(windows)]
use tauri::{Emitter, Manager};

#[cfg(windows)]
pub fn spawn_global_hotkey(app_handle: tauri::AppHandle) {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        RegisterHotKey, MOD_ALT, MOD_NOREPEAT, VK_A, VK_V,
    };
    use windows::Win32::UI::WindowsAndMessaging::{GetMessageW, MSG, WM_HOTKEY};

    const HOTKEY_CHAT: i32 = 1;
    const HOTKEY_VOICE: i32 = 2;

    std::thread::spawn(move || unsafe {
        // Sem janela: as mensagens WM_HOTKEY chegam na fila desta thread.
        let ok_chat =
            RegisterHotKey(None, HOTKEY_CHAT, MOD_ALT | MOD_NOREPEAT, u32::from(VK_A.0)).is_ok();
        let ok_voice = RegisterHotKey(
            None,
            HOTKEY_VOICE,
            MOD_ALT | MOD_NOREPEAT,
            u32::from(VK_V.0),
        )
        .is_ok();
        if !ok_chat && !ok_voice {
            return;
        }
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            if msg.message != WM_HOTKEY {
                continue;
            }
            match msg.wParam.0 as i32 {
                HOTKEY_CHAT => crate::open_chat_window(&app_handle),
                HOTKEY_VOICE => {
                    if let Some(win) = app_handle.get_webview_window("main") {
                        let _ = win.show();
                        let _ = win.emit("aster-voice-push", ());
                    }
                }
                _ => {}
            }
        }
    });
}
