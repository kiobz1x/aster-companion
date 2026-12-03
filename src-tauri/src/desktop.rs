//! Posição da Aster na área de trabalho: limites do monitor, arrastar com física,
//! sentar em bordas de janelas ("perch") e contexto da janela ativa (tela cheia).

use serde::Serialize;
use tauri::PhysicalPosition;

use crate::config;

#[derive(Debug, Clone, Serialize)]
pub struct DesktopBounds {
    pub min_x: i32,
    pub max_x: i32,
    pub floor_y: i32,
    pub win_x: i32,
    pub win_y: i32,
    pub scale: f64,
}

#[tauri::command]
pub fn get_desktop_bounds(window: tauri::WebviewWindow) -> Result<DesktopBounds, String> {
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .or_else(|| window.primary_monitor().ok().flatten())
        .ok_or_else(|| "Monitor não encontrado".to_string())?;

    let work = monitor.work_area();
    let scale = monitor.scale_factor();
    let size = window.outer_size().map_err(|e| e.to_string())?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;

    let margin_x = (12.0 * scale) as i32;
    let margin_y = (10.0 * scale) as i32;
    let min_x = work.position.x + margin_x;
    let max_x =
        (work.position.x + work.size.width as i32 - size.width as i32 - margin_x).max(min_x);
    let floor_y = work.position.y + work.size.height as i32 - size.height as i32 - margin_y;

    Ok(DesktopBounds {
        min_x,
        max_x,
        floor_y,
        win_x: pos.x,
        win_y: pos.y,
        scale,
    })
}

#[derive(Debug, Clone, Serialize)]
pub struct DragStartInfo {
    pub grab_dx: i32,
    pub grab_dy: i32,
    pub last_cx: i32,
    pub scale: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct DragPollResult {
    pub pressed: bool,
    pub cx: i32,
    pub cy: i32,
    pub vx: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct PerchTarget {
    pub hwnd: isize,
    pub snap_x: i32,
    pub snap_y: i32,
    pub win_left: i32,
}

#[derive(Debug, Clone, Serialize)]
pub struct AutoPerchTarget {
    pub hwnd: isize,
    pub snap_x: i32,
    pub snap_y: i32,
    pub win_left: i32,
}

#[derive(Debug, Clone, Serialize)]
pub struct PerchPos {
    pub x: i32,
    pub y: i32,
}

fn calc_sit_offset_px(scale: f64) -> i32 {
    // Chamado a cada checagem de "sentada": lê só o campo, sem clonar a config inteira
    sit_offset_px(config::AppConfig::read(|c| c.sprite_scale), scale)
}

/// Distância (px físicos) do topo da janela da Aster até a linha onde ela senta.
/// Em 100% dá 382px; escala proporcionalmente pra 75%..130% sem flutuar nem afundar na borda.
fn sit_offset_px(sprite_scale_pct: u32, dpi_scale: f64) -> i32 {
    let pct = f64::from(sprite_scale_pct.clamp(75, 130)) / 100.0;
    ((536.0 - 154.0 * pct) * dpi_scale).round() as i32
}

#[derive(Debug, Clone, Serialize)]
pub struct ActiveWindowContext {
    pub title: String,
    pub is_fullscreen: bool,
}

/// Retângulo de janela no formato do Win32 (`RECT`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Rect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Rect {
    pub fn width(&self) -> i32 {
        self.right - self.left
    }

    pub fn height(&self) -> i32 {
        self.bottom - self.top
    }

    pub fn contains(&self, x: i32, y: i32) -> bool {
        x >= self.left && x <= self.right && y >= self.top && y <= self.bottom
    }
}

// ---------- Regras de geometria (puras, testáveis sem Win32) ----------

/// Janelas do próprio shell do Windows que nunca servem de assento.
fn is_shell_window_title(title: &str) -> bool {
    title == "Program Manager" || title == "Windows Input Experience"
}

/// Borda superior onde a Aster pode sentar ao ser solta perto dela (após arrastar).
fn is_perch_edge(rect: &Rect, center_x: i32, sit_line_y: i32, snap_dist: i32) -> bool {
    rect.width() >= 260
        && rect.height() >= 160
        && rect.top >= 15
        && center_x >= rect.left + 40
        && center_x <= rect.right - 40
        && (rect.top - sit_line_y).abs() <= snap_dist
}

/// Janela grande o bastante e na faixa certa da tela para o pulo automático.
fn is_auto_perch_window(
    rect: &Rect,
    min_top: i32,
    max_top: i32,
    min_left: i32,
    max_right: i32,
) -> bool {
    rect.width() >= 360
        && rect.height() >= 220
        && rect.top >= min_top
        && rect.top <= max_top
        && rect.right > min_left + 120
        && rect.left < max_right - 120
}

/// Ponto da borda onde a Aster está sentada (usado para ver se algo cobriu o assento).
fn seat_point(rect: &Rect, seat_x_hint: i32) -> (i32, i32) {
    let px = seat_x_hint.clamp(rect.left + 20, (rect.right - 20).max(rect.left + 20));
    (px, rect.top + 14)
}

/// Janela por cima que cobre o assento (popups pequenos são ignorados).
fn covers_point(rect: &Rect, px: i32, py: i32) -> bool {
    rect.width() >= 200 && rect.height() >= 120 && rect.contains(px, py)
}

/// Janela ocupando o monitor inteiro (tolerância de 2px para bordas).
fn is_fullscreen(rect: &Rect, mon_x: i32, mon_y: i32, mon_w: i32, mon_h: i32) -> bool {
    rect.left <= mon_x + 2
        && rect.top <= mon_y + 2
        && rect.right >= mon_x + mon_w - 2
        && rect.bottom >= mon_y + mon_h - 2
}

#[cfg(windows)]
mod win32 {
    use super::{
        covers_point, is_auto_perch_window, is_fullscreen, is_perch_edge, is_shell_window_title,
        seat_point, Rect,
    };
    use std::ffi::c_void;
    use windows::core::BOOL;
    use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetCursorPos, GetForegroundWindow, GetWindowRect, GetWindowTextW,
        GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    };

    // Fora deste módulo a janela é só um número (`isize`), que vai e volta para o JS.
    fn hwnd(raw: isize) -> HWND {
        HWND(raw as *mut c_void)
    }

    pub fn cursor_pos() -> Option<(i32, i32)> {
        let mut pt = POINT::default();
        unsafe { GetCursorPos(&mut pt) }.ok().map(|_| (pt.x, pt.y))
    }

    pub fn left_mouse_down() -> bool {
        let state = unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON.0)) };
        ((state as u16) & 0x8000) != 0
    }

    fn window_pid(raw: isize) -> u32 {
        let mut pid: u32 = 0;
        unsafe { GetWindowThreadProcessId(hwnd(raw), Some(&mut pid)) };
        pid
    }

    fn window_title(raw: isize, max_chars: usize) -> String {
        let mut buf = vec![0u16; max_chars];
        let len = unsafe { GetWindowTextW(hwnd(raw), &mut buf) };
        if len <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize])
    }

    fn window_rect(raw: isize) -> Option<Rect> {
        let mut r = RECT::default();
        unsafe { GetWindowRect(hwnd(raw), &mut r) }.ok()?;
        Some(Rect {
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
        })
    }

    /// Janelas UWP ocultas ("cloaked") do Windows 11 continuam "visíveis" para a API.
    fn is_cloaked(raw: isize) -> bool {
        let mut cloaked: u32 = 0;
        let res = unsafe {
            DwmGetWindowAttribute(
                hwnd(raw),
                DWMWA_CLOAKED,
                (&mut cloaked as *mut u32).cast::<c_void>(),
                std::mem::size_of::<u32>() as u32,
            )
        };
        res.is_ok() && cloaked != 0
    }

    fn is_shown(raw: isize) -> bool {
        unsafe { IsWindowVisible(hwnd(raw)).as_bool() && !IsIconic(hwnd(raw)).as_bool() }
    }

    /// Só a visibilidade: aqui janela minimizada ainda conta.
    fn is_visible(raw: isize) -> bool {
        unsafe { IsWindowVisible(hwnd(raw)).as_bool() }
    }

    /// Janela "de verdade" de outro processo: visível, não minimizada, não cloaked e com título.
    fn foreign_window(hwnd: isize, self_pid: u32, title_chars: usize) -> Option<(String, Rect)> {
        if !is_shown(hwnd) || window_pid(hwnd) == self_pid || is_cloaked(hwnd) {
            return None;
        }
        let title = window_title(hwnd, title_chars);
        if title.is_empty() {
            return None;
        }
        Some((title, window_rect(hwnd)?))
    }

    /// Percorre as janelas de cima para baixo no Z-order até `f` devolver `true`.
    fn enum_windows_until<F: FnMut(isize) -> bool>(mut f: F) {
        unsafe extern "system" fn callback<F: FnMut(isize) -> bool>(
            hwnd: HWND,
            lparam: LPARAM,
        ) -> BOOL {
            // SAFETY: `lparam` é o `&mut f` abaixo, vivo durante toda a chamada de EnumWindows.
            let f = unsafe { &mut *(lparam.0 as *mut F) };
            BOOL::from(!f(hwnd.0 as isize))
        }
        // Parar no meio faz EnumWindows devolver "erro"; não é falha de verdade.
        let _ = unsafe { EnumWindows(Some(callback::<F>), LPARAM(&mut f as *mut F as isize)) };
    }

    pub fn find_perch_edge(
        self_pid: u32,
        center_x: i32,
        sit_line_y: i32,
        snap_dist: i32,
    ) -> Option<(isize, i32, i32)> {
        let mut found = None;
        enum_windows_until(|hwnd| {
            let Some((title, rect)) = foreign_window(hwnd, self_pid, 128) else {
                return false;
            };
            if !is_shell_window_title(&title)
                && is_perch_edge(&rect, center_x, sit_line_y, snap_dist)
            {
                found = Some((hwnd, rect.left, rect.top));
                return true; // Primeira janela no Z-order (mais acima) vence!
            }
            false
        });
        found
    }

    pub fn find_auto_perch_window(
        self_pid: u32,
        min_top: i32,
        max_top: i32,
        min_left: i32,
        max_right: i32,
    ) -> Option<(isize, i32, i32, i32)> {
        let mut found = None;
        enum_windows_until(|hwnd| {
            let Some((title, rect)) = foreign_window(hwnd, self_pid, 128) else {
                return false;
            };
            if !is_shell_window_title(&title)
                && is_auto_perch_window(&rect, min_top, max_top, min_left, max_right)
            {
                found = Some((hwnd, rect.left, rect.right, rect.top));
                return true;
            }
            false
        });
        found
    }

    pub fn get_alive_window_rect(
        self_pid: u32,
        target_hwnd: isize,
        min_top: i32,
        seat_x_hint: i32,
    ) -> Option<(i32, i32, i32)> {
        if !is_shown(target_hwnd) {
            return None;
        }
        let rect = window_rect(target_hwnd)?;
        if rect.top < min_top || rect.width() < 260 {
            return None;
        }

        // Verifica no Z-order se alguma janela visível acima cobriu o ponto de assento
        let (px, py) = seat_point(&rect, seat_x_hint);
        let mut covered = false;
        enum_windows_until(|hwnd| {
            if hwnd == target_hwnd {
                return true; // Chegou na janela alvo sem nada cobrindo
            }
            if let Some((_, r)) = foreign_window(hwnd, self_pid, 64) {
                if covers_point(&r, px, py) {
                    covered = true;
                    return true;
                }
            }
            false
        });
        (!covered).then_some((rect.left, rect.right, rect.top))
    }

    pub fn get_foreground_info(
        self_pid: u32,
        mon_x: i32,
        mon_y: i32,
        mon_w: i32,
        mon_h: i32,
    ) -> (String, bool) {
        let fg = unsafe { GetForegroundWindow() };
        let hwnd = fg.0 as isize;
        if fg.is_invalid() || !is_visible(hwnd) || window_pid(hwnd) == self_pid {
            return (String::new(), false);
        }
        let title = window_title(hwnd, 256);
        if title.is_empty() || title == "Program Manager" {
            return (String::new(), false);
        }
        let fullscreen = window_rect(hwnd)
            .map(|r| is_fullscreen(&r, mon_x, mon_y, mon_w, mon_h))
            .unwrap_or(false);
        (title, fullscreen)
    }
}

#[tauri::command]
pub fn drag_start(window: tauri::WebviewWindow) -> Result<DragStartInfo, String> {
    #[cfg(windows)]
    {
        let (cx, cy) = win32::cursor_pos().ok_or_else(|| "Sem posição do cursor".to_string())?;
        let pos = window.outer_position().map_err(|e| e.to_string())?;
        let scale = window.scale_factor().unwrap_or(1.0);
        Ok(DragStartInfo {
            grab_dx: cx - pos.x,
            grab_dy: cy - pos.y,
            last_cx: cx,
            scale,
        })
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Err("Drag físico disponível apenas no Windows.".into())
    }
}

#[tauri::command]
pub fn drag_poll(
    window: tauri::WebviewWindow,
    grab_dx: i32,
    grab_dy: i32,
    last_cx: i32,
) -> Result<DragPollResult, String> {
    #[cfg(windows)]
    {
        let (cx, cy) = win32::cursor_pos().ok_or_else(|| "Sem posição do cursor".to_string())?;
        let pressed = win32::left_mouse_down();
        let scale = window.scale_factor().unwrap_or(1.0);
        if pressed {
            let _ = window.set_position(PhysicalPosition::new(cx - grab_dx, cy - grab_dy));
        }
        Ok(DragPollResult {
            pressed,
            cx,
            cy,
            vx: (cx - last_cx) as f64 / scale,
        })
    }
    #[cfg(not(windows))]
    {
        let _ = (window, grab_dx, grab_dy, last_cx);
        Err("Drag físico disponível apenas no Windows.".into())
    }
}

#[tauri::command]
pub fn find_window_perch(window: tauri::WebviewWindow) -> Result<Option<PerchTarget>, String> {
    #[cfg(windows)]
    {
        let pos = window.outer_position().map_err(|e| e.to_string())?;
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let scale = window.scale_factor().unwrap_or(1.0);

        let sit_offset_px = calc_sit_offset_px(scale);
        let center_x = pos.x + (size.width as i32) / 2;
        let sit_line_y = pos.y + sit_offset_px;
        let snap_dist = (72.0 * scale) as i32;

        if let Some((hwnd, win_left, edge_top)) =
            win32::find_perch_edge(std::process::id(), center_x, sit_line_y, snap_dist)
        {
            return Ok(Some(PerchTarget {
                hwnd,
                snap_x: pos.x,
                snap_y: edge_top - sit_offset_px,
                win_left,
            }));
        }
        Ok(None)
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Ok(None)
    }
}

#[tauri::command]
pub fn find_auto_perch(window: tauri::WebviewWindow) -> Result<Option<AutoPerchTarget>, String> {
    #[cfg(windows)]
    {
        let monitor = window
            .current_monitor()
            .map_err(|e| e.to_string())?
            .or_else(|| window.primary_monitor().ok().flatten())
            .ok_or_else(|| "Monitor não encontrado".to_string())?;
        let work = monitor.work_area();
        let scale = monitor.scale_factor();
        let size = window.outer_size().map_err(|e| e.to_string())?;

        let sit_offset_px = calc_sit_offset_px(scale);
        // Garante espaço para a cabeça da Aster acima da borda da janela
        let min_top = work.position.y + (220.0 * scale) as i32;
        let max_top = work.position.y + work.size.height as i32 - (160.0 * scale) as i32;

        if let Some((hwnd, left, right, top)) = win32::find_auto_perch_window(
            std::process::id(),
            min_top,
            max_top,
            work.position.x,
            work.position.x + work.size.width as i32,
        ) {
            // Senta na parte direita da borda (sem tapar o X de fechar)
            let desired_center = left + ((right - left) as f64 * 0.65) as i32;
            let min_x = work.position.x + (12.0 * scale) as i32;
            let max_x = (work.position.x + work.size.width as i32
                - size.width as i32
                - (12.0 * scale) as i32)
                .max(min_x);
            let snap_x = (desired_center - (size.width as i32) / 2).clamp(min_x, max_x);
            let snap_y = top - sit_offset_px;
            return Ok(Some(AutoPerchTarget {
                hwnd,
                snap_x,
                snap_y,
                win_left: left,
            }));
        }
        Ok(None)
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Ok(None)
    }
}

#[tauri::command]
pub fn check_perch_alive(
    window: tauri::WebviewWindow,
    hwnd: isize,
    rel_x: Option<i32>,
) -> Result<Option<PerchPos>, String> {
    #[cfg(windows)]
    {
        let scale = window.scale_factor().unwrap_or(1.0);
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let pos = window.outer_position().map_err(|e| e.to_string())?;
        let sit_offset_px = calc_sit_offset_px(scale);
        let min_top = (140.0 * scale) as i32;
        let seat_x_hint = pos.x + (size.width as i32) / 2;

        if let Some((left, right, top)) =
            win32::get_alive_window_rect(std::process::id(), hwnd, min_top, seat_x_hint)
        {
            let target_x = match rel_x {
                Some(dx) => left + dx,
                None => pos.x,
            };
            let min_allowed = left - (size.width as i32) / 3;
            let max_allowed = (right - (size.width as i32) * 2 / 3).max(min_allowed);
            let clamped_x = target_x.clamp(min_allowed, max_allowed);
            return Ok(Some(PerchPos {
                x: clamped_x,
                y: top - sit_offset_px,
            }));
        }
        Ok(None)
    }
    #[cfg(not(windows))]
    {
        let _ = (window, hwnd, rel_x);
        Ok(None)
    }
}

#[tauri::command]
pub fn get_active_window_context(
    window: tauri::WebviewWindow,
) -> Result<ActiveWindowContext, String> {
    #[cfg(windows)]
    {
        let monitor = window
            .current_monitor()
            .ok()
            .flatten()
            .or_else(|| window.primary_monitor().ok().flatten());

        let (mx, my, mw, mh) = if let Some(m) = monitor {
            let p = m.position();
            let s = m.size();
            (p.x, p.y, s.width as i32, s.height as i32)
        } else {
            (0, 0, 1920, 1080)
        };

        let (title, is_fullscreen) = win32::get_foreground_info(std::process::id(), mx, my, mw, mh);
        Ok(ActiveWindowContext {
            title,
            is_fullscreen,
        })
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Ok(ActiveWindowContext {
            title: String::new(),
            is_fullscreen: false,
        })
    }
}

#[tauri::command]
pub fn move_window_pos(window: tauri::WebviewWindow, x: i32, y: i32) -> Result<(), String> {
    window
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn r(left: i32, top: i32, right: i32, bottom: i32) -> Rect {
        Rect {
            left,
            top,
            right,
            bottom,
        }
    }

    #[test]
    fn offset_de_sentar_por_escala() {
        assert_eq!(sit_offset_px(100, 1.0), 382);
        assert_eq!(sit_offset_px(100, 1.5), 573);
        assert_eq!(sit_offset_px(75, 1.0), 421);
        assert_eq!(sit_offset_px(130, 1.0), 336);
        assert_eq!(sit_offset_px(500, 1.0), sit_offset_px(130, 1.0)); // fora da faixa é limitado
        assert_eq!(sit_offset_px(0, 1.0), sit_offset_px(75, 1.0));
    }

    #[test]
    fn rect_basico() {
        let a = r(10, 20, 110, 70);
        assert_eq!((a.width(), a.height()), (100, 50));
        assert!(a.contains(10, 20) && a.contains(110, 70));
        assert!(!a.contains(9, 20) && !a.contains(10, 71));
    }

    #[test]
    fn titulos_do_shell_sao_ignorados() {
        assert!(is_shell_window_title("Program Manager"));
        assert!(is_shell_window_title("Windows Input Experience"));
        assert!(!is_shell_window_title("Discord"));
    }

    #[test]
    fn borda_para_sentar_ao_soltar() {
        let w = r(100, 300, 900, 900);
        assert!(is_perch_edge(&w, 500, 330, 72)); // perto da borda
        assert!(!is_perch_edge(&w, 500, 400, 72)); // longe demais
        assert!(!is_perch_edge(&w, 120, 300, 72)); // muito na quina (precisa de 40px)
        assert!(!is_perch_edge(&r(100, 300, 300, 900), 200, 300, 72)); // janela estreita (<260)
        assert!(!is_perch_edge(&r(100, 10, 900, 900), 500, 10, 72)); // colada no topo da tela
    }

    #[test]
    fn janela_para_pulo_automatico() {
        let (min_top, max_top, min_left, max_right) = (220, 900, 0, 1920);
        assert!(is_auto_perch_window(
            &r(200, 400, 1000, 900),
            min_top,
            max_top,
            min_left,
            max_right
        ));
        assert!(!is_auto_perch_window(
            &r(200, 100, 1000, 900),
            min_top,
            max_top,
            min_left,
            max_right
        )); // alta demais
        assert!(!is_auto_perch_window(
            &r(200, 400, 500, 900),
            min_top,
            max_top,
            min_left,
            max_right
        )); // estreita
        assert!(!is_auto_perch_window(
            &r(1850, 400, 2400, 900),
            min_top,
            max_top,
            min_left,
            max_right
        )); // quase fora da tela
    }

    #[test]
    fn ponto_do_assento_fica_dentro_da_borda() {
        let w = r(100, 300, 900, 900);
        assert_eq!(seat_point(&w, 500), (500, 314));
        assert_eq!(seat_point(&w, 0), (120, 314));
        assert_eq!(seat_point(&w, 5000), (880, 314));
        // janela minúscula não pode gerar clamp inválido (min > max)
        assert_eq!(seat_point(&r(100, 300, 110, 400), 0), (120, 314));
    }

    #[test]
    fn cobertura_ignora_popups_pequenos() {
        assert!(covers_point(&r(0, 0, 400, 300), 100, 100));
        assert!(!covers_point(&r(0, 0, 150, 300), 100, 100)); // tooltip/popup
        assert!(!covers_point(&r(0, 0, 400, 300), 500, 100));
    }

    #[test]
    fn deteccao_de_tela_cheia() {
        assert!(is_fullscreen(&r(0, 0, 1920, 1080), 0, 0, 1920, 1080));
        assert!(is_fullscreen(&r(-1, -1, 1921, 1081), 0, 0, 1920, 1080));
        assert!(!is_fullscreen(&r(0, 0, 1920, 1040), 0, 0, 1920, 1080)); // maximizada c/ barra de tarefas
        assert!(is_fullscreen(&r(1920, 0, 3840, 1080), 1920, 0, 1920, 1080)); // segundo monitor
    }
}

/// Conferência manual contra a API real do Windows (só lê): `cargo test win32_real -- --ignored --nocapture`.
#[cfg(all(test, windows))]
mod win32_real_tests {
    use super::win32::*;

    #[test]
    #[ignore]
    fn win32_real() {
        let pos = cursor_pos();
        assert!(pos.is_some());
        println!("cursor: {pos:?}, botão esquerdo: {}", left_mouse_down());

        let (mon_w, mon_h) = (3840, 2160);
        let (title, full) = get_foreground_info(0, 0, 0, mon_w, mon_h);
        println!("janela ativa: {title:?} tela cheia: {full}");

        // Qualquer janela "de verdade" na área toda serve para provar que a enumeração funciona.
        let any = find_auto_perch_window(0, -100_000, 100_000, -100_000, 100_000);
        println!("janela p/ sentar: {any:?}");
        if let Some((hwnd, left, right, top)) = any {
            let alive = get_alive_window_rect(0, hwnd, -100_000, (left + right) / 2);
            println!("mesma janela pelo hwnd: {alive:?} (topo {top})");
        }
    }
}
