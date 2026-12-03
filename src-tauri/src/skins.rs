use crate::config::{find_project_root, AppConfig};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, UNIX_EPOCH};
use tauri::{Emitter, Manager};

const GALLERY_BASE_URL: &str = "https://kiobz1x.github.io/aster-skins/";

fn gallery_http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(25))
            .user_agent("Aster-Companion-Skins/1.4")
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

fn preview_cache() -> &'static Mutex<HashMap<PathBuf, (u64, String)>> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, (u64, String)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn read_cached_preview(path: &PathBuf, mime: &str) -> Option<String> {
    let mtime = fs::metadata(path)
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);

    if let Ok(cache) = preview_cache().lock() {
        if let Some((cached_mtime, uri)) = cache.get(path) {
            if *cached_mtime == mtime {
                return Some(uri.clone());
            }
        }
    }

    let bytes = fs::read(path).ok()?;
    let uri = format!("data:{mime};base64,{}", BASE64.encode(&bytes));
    if let Ok(mut cache) = preview_cache().lock() {
        cache.insert(path.clone(), (mtime, uri.clone()));
    }
    Some(uri)
}

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
pub struct SkinInfo {
    pub id: String,
    pub name: String,
    pub sprite_count: usize,
    pub active: bool,
    pub present_keys: Vec<String>,
    pub preview: Option<String>,
}

pub fn skins_dir_path() -> Result<PathBuf, String> {
    let base = if let Some(root) = find_project_root() {
        root
    } else if let Ok(exe) = std::env::current_exe() {
        exe.parent()
            .map(|p| p.to_path_buf())
            .ok_or_else(|| "Pasta do executável não encontrada.".to_string())?
    } else {
        std::env::current_dir().map_err(|e| e.to_string())?
    };

    let dir = base.join("skins");
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| format!("Erro criando pasta skins/: {e}"))?;
    }
    Ok(dir)
}

fn sprite_mime_and_priority(filename: &str) -> Option<(&'static str, u8)> {
    let low = filename.to_lowercase();
    if low.ends_with(".gif") {
        Some(("image/gif", 3))
    } else if low.ends_with(".webp") {
        Some(("image/webp", 2))
    } else if low.ends_with(".png") {
        Some(("image/png", 1))
    } else {
        None
    }
}

fn map_filename_to_key(filename: &str) -> Option<&'static str> {
    let low = filename.to_lowercase();
    let stem = low
        .strip_suffix(".png")
        .or_else(|| low.strip_suffix(".webp"))
        .or_else(|| low.strip_suffix(".gif"))?;
    match stem {
        "aster_idle" | "idle" => Some("idle"),
        "aster_blink" | "blink" => Some("blink"),
        "aster_talk" | "talk" => Some("talk"),
        "aster_talk_calm" | "talk_calm" => Some("talk_calm"),
        "aster_smug" | "smug" => Some("smug"),
        "aster_angry" | "angry" => Some("angry"),
        "aster_sleepy" | "sleepy" => Some("sleepy"),
        "aster_think" | "think" => Some("think"),
        "aster_drag" | "drag" => Some("drag"),
        "aster_sit" | "sit" => Some("sit"),
        "aster_listen" | "listen" => Some("listen"),
        "aster_music" | "music" => Some("music"),
        "aster_walk_1" | "walk_1" => Some("walk1"),
        "aster_walk_2" | "walk_2" => Some("walk2"),
        "aster_walk_3" | "walk_3" => Some("walk3"),
        "aster_walk_4" | "walk_4" => Some("walk4"),
        "aster_walk_5" | "walk_5" => Some("walk5"),
        "aster_walk_6" | "walk_6" => Some("walk6"),
        "aster_walk_7" | "walk_7" => Some("walk7"),
        "aster_walk_8" | "walk_8" => Some("walk8"),
        _ => None,
    }
}

fn prettify_name(id: &str) -> String {
    let mut chars = id.replace(['_', '-'], " ");
    if let Some(first) = chars.get_mut(0..1) {
        first.make_ascii_uppercase();
    }
    chars
}

#[tauri::command]
pub async fn skins_list() -> Result<Vec<SkinInfo>, String> {
    tauri::async_runtime::spawn_blocking(skins_list_sync)
        .await
        .map_err(|e| format!("Erro interno listando skins: {e}"))?
}

fn skins_list_sync() -> Result<Vec<SkinInfo>, String> {
    let cfg = AppConfig::load();
    let active_id = if cfg.active_skin.is_empty() {
        "padrao".to_string()
    } else {
        cfg.active_skin
    };

    let all_default_keys: Vec<String> = [
        "idle",
        "blink",
        "talk",
        "talk_calm",
        "smug",
        "angry",
        "sleepy",
        "think",
        "drag",
        "sit",
        "listen",
        "music",
        "walk1",
        "walk2",
        "walk3",
        "walk4",
        "walk5",
        "walk6",
        "walk7",
        "walk8",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();

    let mut list = vec![SkinInfo {
        id: "padrao".to_string(),
        name: "Aster Padrão".to_string(),
        sprite_count: 20,
        active: active_id == "padrao",
        present_keys: all_default_keys,
        preview: None,
    }];

    let dir = skins_dir_path()?;
    if let Ok(entries) = fs::read_dir(&dir) {
        let mut custom = Vec::new();
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_dir() {
                continue;
            }
            let id = entry.file_name().to_string_lossy().to_string();
            if id.starts_with('.') || id.starts_with('_') || id.eq_ignore_ascii_case("padrao") {
                continue;
            }
            let mut keys: Vec<String> = Vec::new();
            let mut preview_path: Option<(PathBuf, &'static str, u8)> = None;
            if let Ok(rd) = fs::read_dir(&p) {
                for e in rd.flatten() {
                    let ep = e.path();
                    if !ep.is_file() {
                        continue;
                    }
                    let Some(fname) = e.file_name().to_str().map(|s| s.to_string()) else {
                        continue;
                    };
                    if let (Some(key), Some((mime, prio))) = (
                        map_filename_to_key(&fname),
                        sprite_mime_and_priority(&fname),
                    ) {
                        keys.push(key.to_string());
                        if key == "idle" {
                            let replace = preview_path
                                .as_ref()
                                .map(|(_, _, p0)| prio > *p0)
                                .unwrap_or(true);
                            if replace {
                                preview_path = Some((ep, mime, prio));
                            }
                        }
                    }
                }
            }
            keys.sort();
            keys.dedup();
            let count = keys.len();
            let preview = preview_path.and_then(|(pp, mime, _)| read_cached_preview(&pp, mime));

            custom.push(SkinInfo {
                name: prettify_name(&id),
                active: active_id.eq_ignore_ascii_case(&id),
                id,
                sprite_count: count,
                present_keys: keys,
                preview,
            });
        }
        custom.sort_by_key(|a| a.id.to_lowercase());
        list.extend(custom);
    }

    Ok(list)
}

#[tauri::command]
pub async fn skins_get_overrides(
    skin_id: Option<String>,
) -> Result<HashMap<String, String>, String> {
    tauri::async_runtime::spawn_blocking(move || skins_get_overrides_sync(skin_id))
        .await
        .map_err(|e| format!("Erro interno carregando skin: {e}"))?
}

fn skins_get_overrides_sync(skin_id: Option<String>) -> Result<HashMap<String, String>, String> {
    let id = match skin_id {
        Some(s) if !s.trim().is_empty() => s.trim().to_string(),
        _ => AppConfig::load().active_skin,
    };

    let mut map = HashMap::new();
    if id.is_empty() || id.eq_ignore_ascii_case("padrao") {
        return Ok(map);
    }

    // Bloqueia path traversal
    if id.contains("..") || id.contains('/') || id.contains('\\') {
        return Err("Nome de skin inválido.".into());
    }

    let skin_dir = skins_dir_path()?.join(&id);
    if !skin_dir.is_dir() {
        return Ok(map);
    }

    let mut priorities: HashMap<&'static str, u8> = HashMap::new();
    if let Ok(entries) = fs::read_dir(&skin_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(fname) = entry.file_name().to_str().map(|s| s.to_string()) else {
                continue;
            };
            let (Some(key), Some((mime, prio))) = (
                map_filename_to_key(&fname),
                sprite_mime_and_priority(&fname),
            ) else {
                continue;
            };
            if priorities.get(key).copied().unwrap_or(0) > prio {
                continue;
            }
            if let Ok(bytes) = fs::read(&path) {
                let data_uri = format!("data:{mime};base64,{}", BASE64.encode(&bytes));
                map.insert(key.to_string(), data_uri);
                priorities.insert(key, prio);
            }
        }
    }

    Ok(map)
}

#[tauri::command]
pub fn skins_set_active(app: tauri::AppHandle, skin_id: String) -> Result<(), String> {
    let clean = skin_id.trim().to_string();
    if clean.contains("..") || clean.contains('/') || clean.contains('\\') {
        return Err("Nome de skin inválido.".into());
    }
    let mut cfg = AppConfig::load();
    cfg.active_skin = if clean.is_empty() {
        "padrao".to_string()
    } else {
        clean.clone()
    };
    crate::config::save_settings(app.clone(), cfg)?;

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.emit("aster-skin-changed", clean);
    }
    Ok(())
}

#[tauri::command]
pub fn skins_create(name: String) -> Result<String, String> {
    let slug = sanitize_skin_slug(&name);
    if slug.is_empty() || slug == "padrao" {
        return Err("Informe um nome válido para a nova skin.".into());
    }
    let dir = skins_dir_path()?.join(&slug);
    fs::create_dir_all(&dir).map_err(|e| format!("Erro criando pasta da skin: {e}"))?;

    let readme = dir.join("README.txt");
    if !readme.exists() {
        let _ = fs::write(
            &readme,
            "=== GUIA DE SPRITES DA SKIN ===\n\
             Coloque aqui os PNGs com fundo transparente.\n\
             Com apenas os 6 ESSENCIAIS a skin já funciona 100% sem voltar pro padrão!\n\n\
             [ESSENCIAIS - 6]\n\
             - aster_idle.png    (parada)\n\
             - aster_talk.png    (falando)\n\
             - aster_think.png   (pensando)\n\
             - aster_sleepy.png  (com sono)\n\
             - aster_drag.png    (sendo segurada)\n\
             - aster_sit.png     (sentada na janela)\n\n\
             [EXPRESSOES RECOMENDADAS - 3]\n\
             - aster_smug.png    (convencida/zueira)\n\
             - aster_angry.png   (irritada)\n\
             - aster_blink.png   (piscando)\n\n\
             [EXTRAS OPCIONAIS]\n\
             - aster_talk_calm.png (fala calma)\n\
             - aster_listen.png    (ouvindo microfone)\n\
             - aster_music.png     (curtindo musica)\n\
             - aster_walk_1.png .. aster_walk_8.png (caminhada)\n",
        );
    }

    #[cfg(windows)]
    {
        let mut cmd = Command::new("explorer");
        cmd.arg(&dir);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.spawn();
    }

    Ok(slug)
}

#[tauri::command]
pub async fn skins_import_folder(skin_id: String, add_outline: bool) -> Result<String, String> {
    let clean = skin_id.trim().to_string();
    if clean.is_empty()
        || clean.eq_ignore_ascii_case("padrao")
        || clean.contains("..")
        || clean.contains('/')
        || clean.contains('\\')
    {
        return Err("Skin inválida para importação.".into());
    }

    let root =
        find_project_root().ok_or_else(|| "Pasta raiz do projeto não encontrada.".to_string())?;
    let py_exe = root.join(".venv").join("Scripts").join("python.exe");
    let script = root.join("processar_skin.py");
    if !py_exe.is_file() {
        return Err(
            "Ambiente .venv não encontrado. Crie o .venv e instale rembg + onnxruntime.".into(),
        );
    }
    if !script.is_file() {
        return Err("Script processar_skin.py não encontrado na raiz do projeto.".into());
    }

    let skin_dir = skins_dir_path()?.join(&clean);
    fs::create_dir_all(&skin_dir).map_err(|e| format!("Erro criando pasta da skin: {e}"))?;

    // Abre seletor nativo de pasta do Windows
    let selected_dir =
        tauri::async_runtime::spawn_blocking(move || -> Result<Option<String>, String> {
            #[cfg(windows)]
            {
                let ps = r#"
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = 'Selecione a pasta com os sprites crus (.webp, .png, .jpg) e/ou .mp4 do walk'
$dlg.ShowNewFolderButton = $false
$res = $dlg.ShowDialog()
if ($res -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dlg.SelectedPath
}
"#;
                let mut cmd = Command::new("powershell");
                cmd.args(["-NoProfile", "-STA", "-Command", ps]);
                cmd.creation_flags(CREATE_NO_WINDOW);
                let out = cmd
                    .output()
                    .map_err(|e| format!("Erro abrindo seletor de pasta: {e}"))?;
                let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if path.is_empty() {
                    Ok(None)
                } else {
                    Ok(Some(path))
                }
            }
            #[cfg(not(windows))]
            {
                Err("Importador disponível apenas no Windows.".into())
            }
        })
        .await
        .map_err(|e| format!("Erro no seletor: {e}"))??;

    let Some(input_dir) = selected_dir else {
        return Ok("Importação cancelada.".into());
    };

    let outline_arg = if add_outline { "2" } else { "0" };
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let mut cmd = Command::new(&py_exe);
        cmd.arg(&script)
            .arg("--input-dir")
            .arg(&input_dir)
            .arg("--skin-dir")
            .arg(&skin_dir)
            .arg("--outline")
            .arg(outline_arg);
        #[cfg(windows)]
        {
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let out = cmd
            .output()
            .map_err(|e| format!("Erro executando processar_skin.py: {e}"))?;
        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!(
                "Falha no processamento: {}",
                err.chars().take(240).collect::<String>()
            ));
        }
        let msg = String::from_utf8_lossy(&out.stdout).trim().to_string();
        Ok(if msg.is_empty() {
            "Importação concluída.".into()
        } else {
            msg
        })
    })
    .await
    .map_err(|e| format!("Erro na thread de importação: {e}"))?
}

#[tauri::command]
pub fn skins_open_folder() -> Result<(), String> {
    let dir = skins_dir_path()?;
    #[cfg(windows)]
    {
        let mut cmd = Command::new("explorer");
        cmd.arg(&dir);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("Erro abrindo pasta skins/: {e}"))?;
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = dir;
        Err("Disponível apenas no Windows.".into())
    }
}

fn sanitize_skin_slug(raw: &str) -> String {
    let slug: String = raw
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    slug.trim_matches('_').to_string()
}

fn find_sprite_dir_in_extracted(root: &Path) -> Option<PathBuf> {
    let has_sprites = |dir: &Path| -> bool {
        fs::read_dir(dir)
            .ok()
            .map(|rd| {
                rd.flatten().any(|e| {
                    e.path().is_file()
                        && e.file_name()
                            .to_str()
                            .map(|f| map_filename_to_key(f).is_some())
                            .unwrap_or(false)
                })
            })
            .unwrap_or(false)
    };

    if has_sprites(root) {
        return Some(root.to_path_buf());
    }
    if let Ok(entries) = fs::read_dir(root) {
        for e in entries.flatten() {
            let p = e.path();
            if p.is_dir() && has_sprites(&p) {
                return Some(p);
            }
        }
    }
    None
}

fn extract_zip_into_skin(zip_path: &Path, target_slug: &str) -> Result<(String, usize), String> {
    let slug = sanitize_skin_slug(target_slug);
    if slug.is_empty() || slug == "padrao" {
        return Err("Nome de skin inválido no arquivo .zip.".into());
    }

    let tmp_dir = std::env::temp_dir().join(format!(
        "aster_skin_extract_{}",
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    ));
    let _ = fs::remove_dir_all(&tmp_dir);
    fs::create_dir_all(&tmp_dir).map_err(|e| format!("Erro criando pasta temporária: {e}"))?;

    #[cfg(windows)]
    {
        let zip_esc = zip_path.to_string_lossy().replace('\'', "''");
        let dst_esc = tmp_dir.to_string_lossy().replace('\'', "''");
        let ps = format!(
            "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
            zip_esc, dst_esc
        );
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-Command", &ps]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd
            .output()
            .map_err(|e| format!("Erro extraindo .zip: {e}"))?;
        if !out.status.success() {
            let _ = fs::remove_dir_all(&tmp_dir);
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("Falha ao extrair .zip: {}", err.trim()));
        }
    }
    #[cfg(not(windows))]
    {
        let _ = fs::remove_dir_all(&tmp_dir);
        return Err("Extração de .zip disponível apenas no Windows.".into());
    }

    let Some(src_dir) = find_sprite_dir_in_extracted(&tmp_dir) else {
        let _ = fs::remove_dir_all(&tmp_dir);
        return Err(
            "Nenhum sprite válido (aster_idle.png, etc.) encontrado dentro do .zip.".into(),
        );
    };

    let dest_dir = skins_dir_path()?.join(&slug);
    fs::create_dir_all(&dest_dir).map_err(|e| {
        let _ = fs::remove_dir_all(&tmp_dir);
        format!("Erro criando pasta da skin: {e}")
    })?;

    let mut copied = 0usize;
    if let Ok(entries) = fs::read_dir(&src_dir) {
        for e in entries.flatten() {
            let p = e.path();
            if !p.is_file() {
                continue;
            }
            let Some(fname) = e.file_name().to_str().map(|s| s.to_string()) else {
                continue;
            };
            if map_filename_to_key(&fname).is_some() {
                fs::copy(&p, dest_dir.join(&fname))
                    .map_err(|err| format!("Erro copiando {fname}: {err}"))?;
                copied += 1;
            }
        }
    }

    let _ = fs::remove_dir_all(&tmp_dir);
    if copied == 0 {
        return Err("Nenhum sprite válido foi copiado do .zip.".into());
    }
    Ok((slug, copied))
}

#[tauri::command]
pub async fn skins_import_zip() -> Result<String, String> {
    let selected_zip =
        tauri::async_runtime::spawn_blocking(move || -> Result<Option<PathBuf>, String> {
            #[cfg(windows)]
            {
                let ps = r#"
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = 'Selecione o arquivo .zip da skin'
$dlg.Filter = 'Arquivos ZIP (*.zip)|*.zip'
$dlg.Multiselect = $false
$res = $dlg.ShowDialog()
if ($res -eq [System.Windows.Forms.DialogResult]::OK) {
    Write-Output $dlg.FileName
}
"#;
                let mut cmd = Command::new("powershell");
                cmd.args(["-NoProfile", "-STA", "-Command", ps]);
                cmd.creation_flags(CREATE_NO_WINDOW);
                let out = cmd
                    .output()
                    .map_err(|e| format!("Erro abrindo seletor de arquivo: {e}"))?;
                let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if path.is_empty() {
                    Ok(None)
                } else {
                    Ok(Some(PathBuf::from(path)))
                }
            }
            #[cfg(not(windows))]
            {
                Err("Importador .zip disponível apenas no Windows.".into())
            }
        })
        .await
        .map_err(|e| format!("Erro no seletor: {e}"))??;

    let Some(zip_path) = selected_zip else {
        return Ok("Importação cancelada.".into());
    };

    let stem = zip_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("skin_importada")
        .to_string();

    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let (slug, count) = extract_zip_into_skin(&zip_path, &stem)?;
        Ok(format!(
            "Skin \"{}\" importada com {} sprites!",
            prettify_name(&slug),
            count
        ))
    })
    .await
    .map_err(|e| format!("Erro importando .zip: {e}"))?
}

#[tauri::command]
pub async fn skins_export_zip(skin_id: String) -> Result<String, String> {
    let clean = skin_id.trim().to_string();
    if clean.is_empty()
        || clean.eq_ignore_ascii_case("padrao")
        || clean.contains("..")
        || clean.contains('/')
        || clean.contains('\\')
    {
        return Err("Skin inválida para exportação.".into());
    }

    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let skin_dir = skins_dir_path()?.join(&clean);
        if !skin_dir.is_dir() {
            return Err("Pasta da skin não encontrada.".into());
        }

        let desktop = std::env::var("USERPROFILE")
            .map(|p| PathBuf::from(p).join("Desktop"))
            .unwrap_or_else(|_| std::env::temp_dir());
        let out_dir = if desktop.is_dir() {
            desktop
        } else {
            std::env::temp_dir()
        };
        let zip_path = out_dir.join(format!("{clean}.zip"));

        #[cfg(windows)]
        {
            let src_esc = skin_dir.to_string_lossy().replace('\'', "''");
            let dst_esc = zip_path.to_string_lossy().replace('\'', "''");
            let ps = format!(
                "Compress-Archive -Path '{}\\*' -DestinationPath '{}' -Force",
                src_esc, dst_esc
            );
            let mut cmd = Command::new("powershell");
            cmd.args(["-NoProfile", "-Command", &ps]);
            cmd.creation_flags(CREATE_NO_WINDOW);
            let out = cmd
                .output()
                .map_err(|e| format!("Erro criando .zip: {e}"))?;
            if !out.status.success() {
                let err = String::from_utf8_lossy(&out.stderr);
                return Err(format!("Falha ao gerar .zip: {}", err.trim()));
            }

            let mut exp = Command::new("explorer");
            exp.arg(format!("/select,{}", zip_path.display()));
            exp.creation_flags(CREATE_NO_WINDOW);
            let _ = exp.spawn();

            Ok(format!("Exportado para {}", zip_path.display()))
        }
        #[cfg(not(windows))]
        {
            Err("Exportação .zip disponível apenas no Windows.".into())
        }
    })
    .await
    .map_err(|e| format!("Erro na exportação: {e}"))?
}

#[tauri::command]
pub fn skins_delete(app: tauri::AppHandle, skin_id: String) -> Result<String, String> {
    let clean = skin_id.trim().to_string();
    if clean.is_empty()
        || clean.eq_ignore_ascii_case("padrao")
        || clean.contains("..")
        || clean.contains('/')
        || clean.contains('\\')
    {
        return Err("Não é possível apagar esta skin.".into());
    }

    let dir = skins_dir_path()?.join(&clean);
    if !dir.is_dir() {
        return Err("Pasta da skin não encontrada.".into());
    }

    fs::remove_dir_all(&dir).map_err(|e| format!("Erro ao apagar pasta da skin: {e}"))?;

    if let Ok(mut cache) = preview_cache().lock() {
        cache.retain(|k, _| !k.starts_with(&dir));
    }

    let cfg = AppConfig::load();
    if cfg.active_skin.eq_ignore_ascii_case(&clean) {
        let _ = skins_set_active(app, "padrao".to_string());
    }

    Ok(format!("Skin \"{}\" removida.", prettify_name(&clean)))
}

#[derive(Debug, Clone, Deserialize)]
struct GalleryCatalogFile {
    #[serde(default)]
    skins: Vec<GallerySkinRaw>,
}

#[derive(Debug, Clone, Deserialize)]
struct GallerySkinRaw {
    id: String,
    name: String,
    #[serde(default)]
    author: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    sprites_count: usize,
    #[serde(default)]
    has_walk: bool,
    #[serde(default)]
    size_mb: f64,
    #[serde(default)]
    preview: String,
    #[serde(default)]
    download: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GallerySkin {
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub sprites_count: usize,
    pub has_walk: bool,
    pub size_mb: f64,
    pub preview_url: String,
    pub download_url: String,
}

fn resolve_gallery_url(rel: &str) -> String {
    let trimmed = rel.trim();
    if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        trimmed.to_string()
    } else {
        format!("{}{}", GALLERY_BASE_URL, trimmed.trim_start_matches('/'))
    }
}

#[tauri::command]
pub async fn skins_gallery_list() -> Result<Vec<GallerySkin>, String> {
    let url = format!("{GALLERY_BASE_URL}catalog.json");
    let resp = gallery_http()
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Não foi possível conectar à galeria online: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Galeria retornou HTTP {}", resp.status()));
    }

    let catalog: GalleryCatalogFile = resp
        .json()
        .await
        .map_err(|e| format!("Catálogo da galeria inválido: {e}"))?;

    Ok(catalog
        .skins
        .into_iter()
        .map(|s| GallerySkin {
            id: s.id,
            name: s.name,
            author: s.author,
            description: s.description,
            sprites_count: s.sprites_count,
            has_walk: s.has_walk,
            size_mb: s.size_mb,
            preview_url: resolve_gallery_url(&s.preview),
            download_url: resolve_gallery_url(&s.download),
        })
        .collect())
}

#[tauri::command]
pub async fn skins_gallery_install(
    skin_id: String,
    download_url: String,
) -> Result<String, String> {
    let slug = sanitize_skin_slug(&skin_id);
    if slug.is_empty() || slug == "padrao" {
        return Err("ID de skin inválido.".into());
    }
    if !download_url.starts_with(GALLERY_BASE_URL) {
        return Err("URL de download fora do domínio oficial da galeria.".into());
    }

    let resp = gallery_http()
        .get(&download_url)
        .send()
        .await
        .map_err(|e| format!("Erro baixando skin: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Download falhou (HTTP {}).", resp.status()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Erro lendo arquivo da skin: {e}"))?;

    let tmp_zip = std::env::temp_dir().join(format!(
        "aster_gallery_{}_{}.zip",
        slug,
        std::time::SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    ));
    fs::write(&tmp_zip, &bytes).map_err(|e| format!("Erro salvando download temporário: {e}"))?;

    let res = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let out = extract_zip_into_skin(&tmp_zip, &slug);
        let _ = fs::remove_file(&tmp_zip);
        let (final_slug, count) = out?;
        Ok(format!(
            "Skin \"{}\" instalada ({} sprites)!",
            prettify_name(&final_slug),
            count
        ))
    })
    .await
    .map_err(|e| format!("Erro instalando skin: {e}"))?;

    res
}
