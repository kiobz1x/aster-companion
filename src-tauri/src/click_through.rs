//! Click-through inteligente: áreas transparentes da janela deixam o clique passar
//! para o desktop; só os retângulos de UI enviados pelo frontend capturam o mouse.

use serde::Deserialize;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::State;

#[derive(Debug, Clone, Deserialize)]
pub struct HitRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

pub struct HitState {
    pub rects: Arc<Mutex<Vec<HitRect>>>,
}

#[tauri::command]
pub fn update_hit_rects(state: State<'_, HitState>, rects: Vec<HitRect>) {
    if let Ok(mut guard) = state.rects.lock() {
        *guard = rects;
    }
}

/// Thread que liga/desliga o `ignore_cursor_events` conforme o mouse entra/sai da UI.
pub fn spawn_watcher(win_clone: tauri::WebviewWindow, rects_clone: Arc<Mutex<Vec<HitRect>>>) {
    std::thread::spawn(move || {
        let mut currently_ignoring = false;
        let mut last_cursor = (f64::NAN, f64::NAN);
        let mut last_win = (i32::MIN, i32::MIN);
        let mut idle_ticks: u8 = 0;
        let pad = 6.0;

        loop {
            std::thread::sleep(Duration::from_millis(35));

            if !win_clone.is_visible().unwrap_or(true) {
                continue;
            }

            let Ok(cursor) = win_clone.cursor_position() else {
                continue;
            };
            let cursor_moved =
                (cursor.x - last_cursor.0).abs() >= 1.0 || (cursor.y - last_cursor.1).abs() >= 1.0;

            if !cursor_moved {
                idle_ticks = idle_ticks.wrapping_add(1);
                // Com mouse parado, só recheca posição da janela a cada ~210ms
                if !idle_ticks.is_multiple_of(6) {
                    continue;
                }
            } else {
                idle_ticks = 0;
            }

            let Ok(win_pos) = win_clone.inner_position() else {
                continue;
            };
            let win_moved = win_pos.x != last_win.0 || win_pos.y != last_win.1;
            if !cursor_moved && !win_moved {
                continue;
            }
            last_cursor = (cursor.x, cursor.y);
            last_win = (win_pos.x, win_pos.y);

            let Ok(scale) = win_clone.scale_factor() else {
                continue;
            };

            let rel_x = (cursor.x - win_pos.x as f64) / scale;
            let rel_y = (cursor.y - win_pos.y as f64) / scale;

            let want_ignore = match rects_clone.lock() {
                Ok(rects) => should_pass_through(&rects, rel_x, rel_y, pad),
                Err(_) => false,
            };

            if want_ignore != currently_ignoring
                && win_clone.set_ignore_cursor_events(want_ignore).is_ok()
            {
                currently_ignoring = want_ignore;
            }
        }
    });
}

/// `true` quando o clique deve atravessar a janela (cursor fora de toda a UI).
/// Sem retângulos registrados ainda, nunca atravessa (evita a Aster "sumir" do mouse no boot).
fn should_pass_through(rects: &[HitRect], rel_x: f64, rel_y: f64, pad: f64) -> bool {
    if rects.is_empty() {
        return false;
    }
    !rects.iter().any(|r| {
        rel_x >= (r.x - pad)
            && rel_x <= (r.x + r.width + pad)
            && rel_y >= (r.y - pad)
            && rel_y <= (r.y + r.height + pad)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: f64, y: f64, w: f64, h: f64) -> HitRect {
        HitRect {
            x,
            y,
            width: w,
            height: h,
        }
    }

    #[test]
    fn sem_retangulos_nao_atravessa() {
        assert!(!should_pass_through(&[], 10.0, 10.0, 6.0));
    }

    #[test]
    fn dentro_da_ui_ou_na_margem_captura_o_clique() {
        let ui = [rect(100.0, 100.0, 50.0, 20.0)];
        assert!(!should_pass_through(&ui, 120.0, 110.0, 6.0));
        assert!(!should_pass_through(&ui, 95.0, 96.0, 6.0)); // dentro do pad
        assert!(!should_pass_through(&ui, 156.0, 126.0, 6.0)); // borda exata do pad
    }

    #[test]
    fn fora_de_toda_ui_atravessa() {
        let ui = [rect(100.0, 100.0, 50.0, 20.0), rect(0.0, 0.0, 10.0, 10.0)];
        assert!(should_pass_through(&ui, 300.0, 300.0, 6.0));
        assert!(should_pass_through(&ui, 157.0, 110.0, 6.0));
        assert!(!should_pass_through(&ui, 5.0, 5.0, 6.0)); // segundo retângulo
    }
}
