use crate::launcher;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::util::CREATE_NO_WINDOW;

#[cfg(windows)]
fn shell_open(target: &str) -> Result<(), String> {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOW;

    let ret = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            &HSTRING::from(target),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOW,
        )
    };
    // Valores até 32 são códigos de erro (documentação do ShellExecute).
    let code = ret.0 as isize;
    if code <= 32 {
        Err(format!("Falha ao abrir '{target}' (código Win32: {code})"))
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn shell_open(_target: &str) -> Result<(), String> {
    Err("Ações locais suportadas apenas no Windows.".into())
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

pub(crate) fn normalize_app_key(raw: &str) -> String {
    raw.trim()
        .to_lowercase()
        .replace('ç', "c")
        .replace(['á', 'à', 'ã', 'â'], "a")
        .replace(['é', 'ê'], "e")
        .replace('í', "i")
        .replace(['ó', 'õ', 'ô'], "o")
        .replace('ú', "u")
}

// Helper PowerShell reutilizável: espera a janela abrir de verdade (inclusive apps Store/UWP
// como WhatsApp), traz pro foco e valida por título/processo antes de enviar qualquer tecla.
const PS_WIN_HELPER: &str = r#"
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class AsterWin32 {
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
}
"@

function Find-AppProcess([string]$procPattern, [string]$titlePattern) {
    Get-Process -ErrorAction SilentlyContinue | Where-Object {
        $_.MainWindowHandle -ne [IntPtr]::Zero -and (
            $_.ProcessName -like $procPattern -or
            ($titlePattern -and $_.MainWindowTitle -like $titlePattern)
        )
    } | Select-Object -First 1
}

function Is-ForegroundApp([string]$procPattern, [string]$titlePattern) {
    $fg = [AsterWin32]::GetForegroundWindow()
    if ($fg -eq [IntPtr]::Zero) { return $false }
    $sb = New-Object System.Text.StringBuilder 256
    [AsterWin32]::GetWindowText($fg, $sb, 256) | Out-Null
    $title = $sb.ToString()
    if ($titlePattern -and $title -like $titlePattern) { return $true }
    $fgPid = [uint32]0
    [AsterWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid) | Out-Null
    if ($fgPid -gt 0) {
        $fgProc = Get-Process -Id $fgPid -ErrorAction SilentlyContinue
        if ($null -ne $fgProc -and $fgProc.ProcessName -like $procPattern) { return $true }
    }
    return $false
}

function Focus-AppWindow($proc, $wshell, [string]$procPattern, [string]$titlePattern) {
    if (Is-ForegroundApp $procPattern $titlePattern) { return $true }
    if ($null -ne $proc) {
        $hwnd = $proc.MainWindowHandle
        if ([AsterWin32]::IsIconic($hwnd)) {
            [AsterWin32]::ShowWindow($hwnd, 9) | Out-Null
            Start-Sleep -Milliseconds 200
        }
        [AsterWin32]::SetForegroundWindow($hwnd) | Out-Null
        $null = $wshell.AppActivate($proc.Id)
        Start-Sleep -Milliseconds 200
    }
    if (-not (Is-ForegroundApp $procPattern $titlePattern) -and $titlePattern) {
        $cleanTitle = $titlePattern.Trim('*')
        $null = $wshell.AppActivate($cleanTitle)
        Start-Sleep -Milliseconds 200
    }
    return (Is-ForegroundApp $procPattern $titlePattern)
}

function Wait-AppReady([string]$procPattern, [string]$titlePattern, [int]$timeoutMs = 15000) {
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($sw.ElapsedMilliseconds -lt $timeoutMs) {
        $p = Find-AppProcess $procPattern $titlePattern
        if ($null -ne $p) { return $p }
        if (Is-ForegroundApp $procPattern $titlePattern) {
            return [PSCustomObject]@{ Id = 0; MainWindowHandle = [AsterWin32]::GetForegroundWindow() }
        }
        Start-Sleep -Milliseconds 250
    }
    return $null
}
"#;

fn run_ps_hidden(script: &str, envs: &[(&str, &str)]) {
    let full_script = format!("{PS_WIN_HELPER}\n{script}");
    let envs_owned: Vec<(String, String)> = envs
        .iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

    std::thread::spawn(move || {
        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &full_script,
        ]);
        for (k, v) in envs_owned {
            cmd.env(k, v);
        }
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.status();
    });
}

#[tauri::command]
pub fn open_app(name: String) -> Result<(), String> {
    let key = normalize_app_key(&name);

    let mapped: Option<&str> = match key.as_str() {
        "brave" | "navegador" => Some("brave"),
        "vivaldi" => Some("vivaldi"),
        "chrome" => Some("chrome"),
        "edge" => Some("msedge"),
        "discord" | "dc" => Some("discord:"),
        "spotify" | "spot" => Some("spotify:"),
        "whatsapp" | "zap" | "wpp" => Some("whatsapp:"),
        "vscode" | "vs code" | "code" => Some("code"),
        "steam" => Some("steam:"),
        "calculadora" | "calc" => Some("calc"),
        "bloco de notas" | "notepad" => Some("notepad"),
        "explorador" | "arquivos" | "explorer" => Some("explorer"),
        "gerenciador de tarefas" | "taskmgr" => Some("taskmgr"),
        "configuracoes" | "settings" => Some("ms-settings:"),
        "terminal" | "wt" => Some("wt"),
        _ => None,
    };

    if let Some(target) = mapped {
        return shell_open(target);
    }

    // Tenta abrir qualquer jogo instalado na biblioteca Steam pelo nome
    if let Some(appid) = launcher::find_steam_game_appid(&name) {
        return shell_open(&format!("steam://rungameid/{appid}"));
    }

    // Tenta abrir qualquer aplicativo/jogo instalado via atalho (.lnk) do Menu Iniciar
    if let Some(lnk_path) = launcher::find_start_menu_shortcut(&name) {
        return shell_open(&lnk_path);
    }

    // Fallback direto para Roblox Player caso o atalho do Menu Iniciar tenha sido removido
    if matches!(key.as_str(), "roblox" | "roblox player") {
        if let Some(roblox_exe) = launcher::find_roblox_player_exe() {
            return shell_open(&roblox_exe);
        }
    }

    // Fallback seguro: apenas nomes simples alfanuméricos sem metacaracteres de shell
    let trimmed = name.trim();
    if !is_safe_fallback_name(trimmed) {
        return Err(format!("Aplicativo bloqueado por segurança: '{trimmed}'"));
    }

    shell_open(trimmed)
}

/// Nome aceito no fallback do ShellExecute: só alfanumérico ASCII, espaço, `-`, `_` e `.`.
fn is_safe_fallback_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '-' | '_' | '.'))
}

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err(format!(
            "URL bloqueada (apenas http/https permitido): '{trimmed}'"
        ));
    }
    shell_open(trimmed)
}

#[tauri::command]
pub fn media_control(action: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::Input::KeyboardAndMouse::{
            keybd_event, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, VK_MEDIA_NEXT_TRACK,
            VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK, VK_VOLUME_DOWN, VK_VOLUME_MUTE, VK_VOLUME_UP,
        };
        let (vk, repeat) = match action.trim().to_lowercase().as_str() {
            "playpause" | "play" | "pause" => (VK_MEDIA_PLAY_PAUSE, 1),
            "next" => (VK_MEDIA_NEXT_TRACK, 1),
            "prev" | "previous" => (VK_MEDIA_PREV_TRACK, 1),
            "mute" => (VK_VOLUME_MUTE, 1),
            "volup" => (VK_VOLUME_UP, 4),     // ~+8%
            "voldown" => (VK_VOLUME_DOWN, 4), // ~-8%
            other => return Err(format!("Ação de mídia desconhecida: '{other}'")),
        };

        // Teclas virtuais cabem em um byte (VK_* vão até 0xFE).
        let vk = vk.0 as u8;
        unsafe {
            for _ in 0..repeat {
                keybd_event(vk, 0, KEYBD_EVENT_FLAGS(0), 0);
                keybd_event(vk, 0, KEYEVENTF_KEYUP, 0);
            }
        }
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = action;
        Err("Controle de mídia disponível apenas no Windows.".into())
    }
}

#[tauri::command]
pub fn play_spotify(query: String) -> Result<(), String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Err("Nome da música vazio.".into());
    }

    let uri = format!("spotify:search:{}", percent_encode(trimmed));

    // Usa UI Automation filtrando pela área principal (ignora a barra lateral "Sua Biblioteca"
    // e a barra inferior) e prioriza o botão cujo nome bate com os termos da busca.
    let ps = r#"
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

function Norm-Text([string]$s) {
    if ([string]::IsNullOrWhiteSpace($s)) { return "" }
    $n = $s.Normalize([System.Text.NormalizationForm]::FormD)
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $n.ToCharArray()) {
        if ([System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch) -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
            [void]$sb.Append($ch)
        }
    }
    return $sb.ToString().ToLowerInvariant()
}

$wshell = New-Object -ComObject WScript.Shell
$wasOpen = ($null -ne (Find-AppProcess "Spotify*" "*Spotify*"))

Start-Process $env:ASTER_SPOTIFY_URI
$proc = Wait-AppReady "Spotify*" "*Spotify*" 15000
if ($null -eq $proc) { exit 0 }

if (-not $wasOpen) {
    Start-Sleep -Milliseconds 4200
    Start-Process $env:ASTER_SPOTIFY_URI
    Start-Sleep -Milliseconds 1600
} else {
    Start-Sleep -Milliseconds 1200
}

$null = Focus-AppWindow $proc $wshell "Spotify*" "*Spotify*"

$queryNorm = Norm-Text $env:ASTER_SPOTIFY_QUERY
$tokens = @($queryNorm -split '[^a-z0-9]+' | Where-Object { $_.Length -ge 2 })

$hwnd = $proc.MainWindowHandle
$btnCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Button
)

$playBtn = $null
for ($try = 0; $try -lt 24; $try++) {
    try {
        $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
        if ($null -ne $root) {
            $winRect = $root.Current.BoundingRectangle
            $minLeft = $winRect.Left + [Math]::Max(280, $winRect.Width * 0.22)
            $minTop  = $winRect.Top + 115
            $maxTop  = $winRect.Bottom - 115

            $buttons = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
            $bestMatch = $null
            $bestScore = 0
            $firstMainBtn = $null

            foreach ($b in $buttons) {
                $name = $b.Current.Name
                if ([string]::IsNullOrWhiteSpace($name)) { continue }
                if ($name -notmatch '^(Tocar|Reproduzir|Play)\s+.+') { continue }
                if ($name -match '(aleat.ri|shuffle|pr.xim|anterior|next|prev|playlist vazia)') { continue }

                $rect = $b.Current.BoundingRectangle
                if ($rect.Width -lt 10 -or $rect.Height -lt 10) { continue }
                # Ignora a barra lateral esquerda (Sua Biblioteca), cabeçalho e player inferior
                if ($rect.Left -lt $minLeft -or $rect.Top -lt $minTop -or $rect.Top -gt $maxTop) { continue }

                if ($null -eq $firstMainBtn) { $firstMainBtn = $b }

                $nameNorm = Norm-Text $name
                $score = 0
                foreach ($t in $tokens) {
                    if ($nameNorm.Contains($t)) { $score++ }
                }
                if ($score -gt $bestScore) {
                    $bestScore = $score
                    $bestMatch = $b
                }
            }

            if ($null -ne $bestMatch) {
                $playBtn = $bestMatch
                break
            }
            # Só usa fallback do 1º botão da área central depois de dar tempo pra nova busca renderizar
            if ($try -ge 8 -and $null -ne $firstMainBtn) {
                $playBtn = $firstMainBtn
                break
            }
        }
    } catch {}
    Start-Sleep -Milliseconds 350
}

if ($null -ne $playBtn) {
    $invoked = $false
    try {
        $pat = $playBtn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
        $pat.Invoke()
        $invoked = $true
    } catch {}

    if (-not $invoked) {
        $null = Focus-AppWindow $proc $wshell "Spotify*" "*Spotify*"
        $rect = $playBtn.Current.BoundingRectangle
        $cx = [int]($rect.Left + $rect.Width / 2)
        $cy = [int]($rect.Top + $rect.Height / 2)
        [AsterWin32]::SetCursorPos($cx, $cy) | Out-Null
        Start-Sleep -Milliseconds 80
        [AsterWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero) # LEFTDOWN
        [AsterWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero) # LEFTUP
    }
}
"#;

    run_ps_hidden(
        ps,
        &[
            ("ASTER_SPOTIFY_URI", &uri),
            ("ASTER_SPOTIFY_QUERY", trimmed),
        ],
    );
    Ok(())
}

#[tauri::command]
pub fn send_whatsapp(contact: String, message: String) -> Result<(), String> {
    let contact_trim = contact.trim();
    let msg_trim = message.trim();
    if contact_trim.is_empty() || msg_trim.is_empty() {
        return Err("Contato e mensagem são obrigatórios.".into());
    }

    let digits: String = contact_trim
        .chars()
        .filter(|c| c.is_ascii_digit())
        .collect();
    if digits.len() >= 10 {
        let phone = if digits.starts_with("55") {
            digits
        } else {
            format!("55{digits}")
        };
        let uri = format!(
            "whatsapp://send?phone={}&text={}",
            phone,
            percent_encode(msg_trim)
        );
        let ps = r#"
$wshell = New-Object -ComObject WScript.Shell
$wasOpen = ($null -ne (Find-AppProcess "WhatsApp*" "*WhatsApp*"))
Start-Process $env:ASTER_WPP_URI

$proc = Wait-AppReady "WhatsApp*" "*WhatsApp*" 15000
if ($null -eq $proc) { exit 0 }

if (-not $wasOpen) {
    Start-Sleep -Milliseconds 3500
    Start-Process $env:ASTER_WPP_URI
    Start-Sleep -Milliseconds 1200
} else {
    Start-Sleep -Milliseconds 900
}

if (Focus-AppWindow $proc $wshell "WhatsApp*" "*WhatsApp*") {
    $wshell.SendKeys('{ENTER}')
}
"#;
        run_ps_hidden(ps, &[("ASTER_WPP_URI", &uri)]);
        return Ok(());
    }

    // Espera o WhatsApp abrir de verdade (inclusive no cold start), garante foco e preserva Ctrl+C
    let ps = r#"
$oldClip = $null
try { $oldClip = Get-Clipboard -Raw -ErrorAction SilentlyContinue } catch {}
try {
    $wshell = New-Object -ComObject WScript.Shell
    $wasOpen = ($null -ne (Find-AppProcess "WhatsApp*" "*WhatsApp*"))
    Start-Process "whatsapp:"

    $proc = Wait-AppReady "WhatsApp*" "*WhatsApp*" 15000
    if ($null -eq $proc) { exit 0 }

    # Se abriu do zero, espera a lista de conversas carregar antes de digitar
    if (-not $wasOpen) {
        Start-Sleep -Milliseconds 3500
    } else {
        Start-Sleep -Milliseconds 500
    }

    # Só envia teclas se o WhatsApp estiver realmente em primeiro plano (nunca digita em outro app)
    if (-not (Focus-AppWindow $proc $wshell "WhatsApp*" "*WhatsApp*")) {
        Start-Sleep -Milliseconds 400
        if (-not (Focus-AppWindow $proc $wshell "WhatsApp*" "*WhatsApp*")) { exit 0 }
    }

    $wshell.SendKeys('^f')
    Start-Sleep -Milliseconds 450

    $wshell.SendKeys('^a{BACKSPACE}')
    Set-Clipboard -Value $env:ASTER_CONTACT
    $wshell.SendKeys('^v')
    Start-Sleep -Milliseconds 1300

    $wshell.SendKeys('{DOWN}')
    Start-Sleep -Milliseconds 250
    $wshell.SendKeys('{ENTER}')
    Start-Sleep -Milliseconds 700

    if (-not (Focus-AppWindow $proc $wshell "WhatsApp*" "*WhatsApp*")) { exit 0 }

    Set-Clipboard -Value $env:ASTER_MSG
    $wshell.SendKeys('^v')
    Start-Sleep -Milliseconds 350
    $wshell.SendKeys('{ENTER}')
} finally {
    Start-Sleep -Milliseconds 300
    if ($null -ne $oldClip) {
        try { Set-Clipboard -Value $oldClip } catch {}
    }
}
"#;
    run_ps_hidden(
        ps,
        &[("ASTER_CONTACT", contact_trim), ("ASTER_MSG", msg_trim)],
    );
    Ok(())
}

#[tauri::command]
pub fn send_discord_dm(user: String, message: String) -> Result<(), String> {
    let user_trim = user.trim();
    let msg_trim = message.trim();
    if user_trim.is_empty() || msg_trim.is_empty() {
        return Err("Usuário e mensagem são obrigatórios.".into());
    }

    // Espera o Discord abrir de verdade (inclusive no cold start), garante foco e preserva Ctrl+C
    let ps = r#"
$oldClip = $null
try { $oldClip = Get-Clipboard -Raw -ErrorAction SilentlyContinue } catch {}
try {
    $wshell = New-Object -ComObject WScript.Shell
    $wasOpen = ($null -ne (Find-AppProcess "Discord*" "*Discord*"))
    Start-Process "discord:"

    $proc = Wait-AppReady "Discord*" "*Discord*" 15000
    if ($null -eq $proc) { exit 0 }

    if (-not $wasOpen) {
        Start-Sleep -Milliseconds 4000
    } else {
        Start-Sleep -Milliseconds 500
    }

    if (-not (Focus-AppWindow $proc $wshell "Discord*" "*Discord*")) {
        Start-Sleep -Milliseconds 400
        if (-not (Focus-AppWindow $proc $wshell "Discord*" "*Discord*")) { exit 0 }
    }

    $wshell.SendKeys('^k')
    Start-Sleep -Milliseconds 500

    Set-Clipboard -Value $env:ASTER_USER
    $wshell.SendKeys('^v')
    Start-Sleep -Milliseconds 1100

    $wshell.SendKeys('{ENTER}')
    Start-Sleep -Milliseconds 700

    if (-not (Focus-AppWindow $proc $wshell "Discord*" "*Discord*")) { exit 0 }

    Set-Clipboard -Value $env:ASTER_MSG
    $wshell.SendKeys('^v')
    Start-Sleep -Milliseconds 350
    $wshell.SendKeys('{ENTER}')
} finally {
    Start-Sleep -Milliseconds 300
    if ($null -ne $oldClip) {
        try { Set-Clipboard -Value $oldClip } catch {}
    }
}
"#;
    run_ps_hidden(ps, &[("ASTER_USER", user_trim), ("ASTER_MSG", msg_trim)]);
    Ok(())
}

#[tauri::command]
pub fn close_app(name: String) -> Result<String, String> {
    let key = normalize_app_key(&name);
    let targets: &[&str] = match key.as_str() {
        "spotify" | "spot" => &["Spotify.exe"],
        "discord" | "dc" => &["Discord.exe"],
        "whatsapp" | "wpp" | "zap" => &["WhatsApp.exe"],
        "brave" => &["brave.exe"],
        "vivaldi" => &["vivaldi.exe"],
        "chrome" | "google chrome" => &["chrome.exe"],
        "edge" | "microsoft edge" => &["msedge.exe"],
        "firefox" => &["firefox.exe"],
        "opera" | "opera gx" => &["opera.exe"],
        "navegador" | "browser" => &[
            "brave.exe",
            "chrome.exe",
            "msedge.exe",
            "vivaldi.exe",
            "firefox.exe",
            "opera.exe",
        ],
        "vscode" | "vs code" | "code" => &["Code.exe"],
        "steam" => &["steam.exe"],
        "calculadora" | "calc" => &["CalculatorApp.exe", "Calculator.exe"],
        "notepad" | "bloco de notas" => &["Notepad.exe"],
        "paint" => &["mspaint.exe"],
        "obs" | "obs studio" => &["obs64.exe"],
        "vlc" => &["vlc.exe"],
        "telegram" => &["Telegram.exe"],
        "terminal" | "powershell" | "cmd" => &["WindowsTerminal.exe"],
        _ => {
            return Err(format!(
                "Por segurança, não fecho '{name}' automaticamente."
            ))
        }
    };

    #[cfg(windows)]
    {
        let mut closed_any = false;
        for exe in targets {
            let mut cmd = Command::new("taskkill");
            cmd.args(["/IM", exe, "/F"]);
            cmd.creation_flags(CREATE_NO_WINDOW);
            if let Ok(out) = cmd.output() {
                if out.status.success() {
                    closed_any = true;
                }
            }
        }
        if closed_any {
            Ok(format!("Fechado: {name}"))
        } else {
            Ok(format!("{name} não estava aberto."))
        }
    }
    #[cfg(not(windows))]
    {
        let _ = targets;
        Err("Fechar aplicativos suportado apenas no Windows.".into())
    }
}

#[tauri::command]
pub fn schedule_shutdown(seconds: u32) -> Result<String, String> {
    let clamped = seconds.clamp(30, 86_400);
    #[cfg(windows)]
    {
        let mut cmd = Command::new("shutdown");
        cmd.args(["/s", "/t", &clamped.to_string()]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd
            .output()
            .map_err(|e| format!("Erro agendando desligamento: {e}"))?;
        if out.status.success() {
            Ok(format!("Desligamento agendado em {} segundos.", clamped))
        } else {
            Err("Não foi possível agendar o desligamento (já pode existir um agendado).".into())
        }
    }
    #[cfg(not(windows))]
    {
        let _ = clamped;
        Err("Desligamento agendado suportado apenas no Windows.".into())
    }
}

#[tauri::command]
pub fn cancel_shutdown() -> Result<String, String> {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("shutdown");
        cmd.arg("/a");
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd
            .output()
            .map_err(|e| format!("Erro cancelando desligamento: {e}"))?;
        if out.status.success() {
            Ok("Desligamento agendado cancelado.".into())
        } else {
            Ok("Nenhum desligamento estava agendado.".into())
        }
    }
    #[cfg(not(windows))]
    {
        Err("Cancelamento suportado apenas no Windows.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normaliza_nome_de_app() {
        assert_eq!(normalize_app_key("  Configurações "), "configuracoes");
        assert_eq!(normalize_app_key("Calculadora"), "calculadora");
        assert_eq!(normalize_app_key("ÚLTIMO"), "ultimo");
    }

    #[test]
    fn percent_encode_utf8_e_reservados() {
        assert_eq!(percent_encode("abc-_.~123"), "abc-_.~123");
        assert_eq!(percent_encode("oi tudo bem?"), "oi%20tudo%20bem%3F");
        assert_eq!(percent_encode("ação"), "a%C3%A7%C3%A3o");
        assert_eq!(percent_encode("a&b=c#d"), "a%26b%3Dc%23d");
    }

    #[test]
    fn open_url_bloqueia_esquemas_perigosos() {
        for url in [
            "file:///C:/Windows/System32/cmd.exe",
            "javascript:alert(1)",
            "ms-settings:",
            "  ",
        ] {
            assert!(open_url(url.to_string()).is_err(), "{url}");
        }
    }

    #[test]
    fn fallback_bloqueia_metacaracteres_de_shell() {
        // Testa a validação pura: chamar open_app() aqui poderia abrir atalhos reais da máquina.
        let longo = "a".repeat(65);
        for name in [
            "calc & del x",
            "a|b",
            "../../evil",
            "x;y",
            r"C:\Windows",
            "",
            "'a'",
            &longo,
        ] {
            assert!(!is_safe_fallback_name(name), "{name}");
        }
        for name in ["notepad", "mspaint.exe", "my-app_2"] {
            assert!(is_safe_fallback_name(name), "{name}");
        }
    }

    #[test]
    fn close_app_recusa_processo_desconhecido() {
        assert!(close_app("explorer".into()).is_err());
        assert!(close_app("svchost".into()).is_err());
    }

    #[test]
    fn media_control_recusa_acao_desconhecida() {
        assert!(media_control("formatar".into()).is_err());
    }
}
