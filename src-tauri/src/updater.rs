use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::sync::OnceLock;
use std::time::Duration;
use tauri::AppHandle;

fn updater_http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(180))
            .pool_idle_timeout(Duration::from_secs(60))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::util::CREATE_NO_WINDOW;

const GITHUB_LATEST_WEB_URL: &str = "https://github.com/kiobz1x/aster-companion/releases/latest";
const GITHUB_LATEST_URL: &str =
    "https://api.github.com/repos/kiobz1x/aster-companion/releases/latest";
const ALLOWED_DOWNLOAD_PREFIX: &str =
    "https://github.com/kiobz1x/aster-companion/releases/download/";

fn no_redirect_http() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(12))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub download_url: String,
    pub release_url: String,
}

fn parse_semver(raw: &str) -> (u32, u32, u32) {
    let clean = raw.trim().trim_start_matches(['v', 'V']);
    let mut parts = clean.split('.').map(|p| {
        p.chars()
            .take_while(|c| c.is_ascii_digit())
            .collect::<String>()
            .parse::<u32>()
            .unwrap_or(0)
    });
    let major = parts.next().unwrap_or(0);
    let minor = parts.next().unwrap_or(0);
    let patch = parts.next().unwrap_or(0);
    (major, minor, patch)
}

/// Extrai a tag de `.../releases/tag/v1.2.3?x#y`. Só aceita caracteres seguros, porque a tag
/// vira parte da URL de download.
fn tag_from_location(location: &str) -> Option<&str> {
    let tag = location
        .split("/releases/tag/")
        .nth(1)?
        .split(['?', '#'])
        .next()?
        .trim();
    let safe = !tag.is_empty()
        && tag
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'));
    safe.then_some(tag)
}

async fn check_via_web_redirect(current: &str) -> Result<UpdateInfo, String> {
    let res = no_redirect_http()
        .head(GITHUB_LATEST_WEB_URL)
        .header("User-Agent", format!("Aster-Companion/{current}"))
        .send()
        .await
        .map_err(|e| format!("Sem conexão com o GitHub: {e}"))?;

    let location = res
        .headers()
        .get(reqwest::header::LOCATION)
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| format!("GitHub HTTP {}", res.status()))?;

    let Some(raw_tag) = tag_from_location(location) else {
        return Err("Tag da última release não encontrada no redirect.".into());
    };

    let latest = raw_tag.trim_start_matches(['v', 'V']).to_string();
    let release_url = format!("https://github.com/kiobz1x/aster-companion/releases/tag/{raw_tag}");
    let download_url =
        format!("{ALLOWED_DOWNLOAD_PREFIX}{raw_tag}/Aster-Companion-v{latest}-win64.zip");
    let has_update = !latest.is_empty() && parse_semver(&latest) > parse_semver(current);

    Ok(UpdateInfo {
        current_version: current.to_string(),
        latest_version: if latest.is_empty() {
            current.to_string()
        } else {
            latest
        },
        has_update,
        download_url,
        release_url,
    })
}

#[tauri::command]
pub async fn check_for_update() -> Result<UpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();

    // Tenta primeiro via redirect web (/releases/latest -> /releases/tag/vX.Y.Z),
    // que não sofre limite de 60 req/h por IP da api.github.com (403 Forbidden).
    if let Ok(info) = check_via_web_redirect(&current).await {
        return Ok(info);
    }

    let res = updater_http()
        .get(GITHUB_LATEST_URL)
        .timeout(Duration::from_secs(12))
        .header("User-Agent", format!("Aster-Companion/{current}"))
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Sem conexão com o GitHub: {e}"))?;

    if !res.status().is_success() {
        return Err(format!("GitHub HTTP {}", res.status()));
    }

    let body: serde_json::Value = res
        .json()
        .await
        .map_err(|e| format!("Resposta inválida do GitHub: {e}"))?;

    let tag = body["tag_name"].as_str().unwrap_or("").trim().to_string();
    let latest = tag.trim_start_matches(['v', 'V']).to_string();
    let release_url = body["html_url"]
        .as_str()
        .unwrap_or("https://github.com/kiobz1x/aster-companion/releases")
        .to_string();

    let download_url = body["assets"]
        .as_array()
        .and_then(|arr| {
            arr.iter().find_map(|a| {
                let name = a["name"].as_str().unwrap_or("").to_lowercase();
                if name.ends_with(".zip") {
                    a["browser_download_url"].as_str().map(|s| s.to_string())
                } else {
                    None
                }
            })
        })
        .unwrap_or_default();

    let has_update = !latest.is_empty() && parse_semver(&latest) > parse_semver(&current);

    Ok(UpdateInfo {
        current_version: current,
        latest_version: if latest.is_empty() {
            env!("CARGO_PKG_VERSION").to_string()
        } else {
            latest
        },
        has_update,
        download_url,
        release_url,
    })
}

#[tauri::command]
pub async fn install_update(app: AppHandle, download_url: String) -> Result<String, String> {
    #[cfg(not(windows))]
    {
        let _ = (app, download_url);
        return Err("Auto-atualização disponível apenas no Windows.".into());
    }

    #[cfg(windows)]
    {
        if !download_url.starts_with(ALLOWED_DOWNLOAD_PREFIX) || !download_url.ends_with(".zip") {
            return Err("Link de atualização inválido ou fora do repositório oficial.".into());
        }

        let current_exe = std::env::current_exe()
            .map_err(|e| format!("Não foi possível localizar o Aster.exe: {e}"))?;
        let app_dir: PathBuf = current_exe
            .parent()
            .ok_or_else(|| "Pasta do executável não encontrada.".to_string())?
            .to_path_buf();

        let tmp = std::env::temp_dir();
        let zip_path = tmp.join("aster_update_pkg.zip");
        let stage_dir = tmp.join("aster_update_stage");
        let script_path = tmp.join("aster_apply_update.cmd");

        let res = updater_http()
            .get(&download_url)
            .header("User-Agent", "Aster-Companion-Updater")
            .send()
            .await
            .map_err(|e| format!("Erro baixando atualização: {e}"))?;

        if !res.status().is_success() {
            return Err(format!("Falha no download (HTTP {}).", res.status()));
        }

        let bytes = res
            .bytes()
            .await
            .map_err(|e| format!("Erro lendo pacote da atualização: {e}"))?;
        if bytes.len() < 100_000 {
            return Err("Arquivo baixado parece incompleto.".into());
        }
        let zip_for_extract = zip_path.clone();
        let stage_for_extract = stage_dir.clone();
        let src_dir = tauri::async_runtime::spawn_blocking(move || -> Result<PathBuf, String> {
            fs::write(&zip_for_extract, &bytes)
                .map_err(|e| format!("Erro salvando zip temporário: {e}"))?;

            if stage_for_extract.exists() {
                let _ = fs::remove_dir_all(&stage_for_extract);
            }

            crate::archive::extract_zip(&zip_for_extract, &stage_for_extract)
                .map_err(|e| format!("Falha ao extrair o pacote da atualização: {e}"))?;

            // Suporta tanto zip com pasta raiz (Aster-Companion\Aster.exe) quanto direto na raiz (Aster.exe)
            if stage_for_extract.join("Aster.exe").is_file() {
                Ok(stage_for_extract)
            } else {
                let nested = stage_for_extract.join("Aster-Companion");
                if nested.join("Aster.exe").is_file() {
                    Ok(nested)
                } else {
                    Err("Pacote de atualização não contém Aster.exe.".into())
                }
            }
        })
        .await
        .map_err(|e| format!("Erro na thread de extração: {e}"))??;

        let pid = std::process::id();
        let exe_name = current_exe
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Aster.exe");

        // Robocopy sem /MIR nem /PURGE: copia por cima os arquivos novos e NUNCA apaga .env, memory.json, docs ou skins próprias!
        let cmd_content = format!(
            "@echo off\r\n\
            timeout /t 2 /nobreak >nul\r\n\
            taskkill /PID {pid} /F >nul 2>&1\r\n\
            timeout /t 1 /nobreak >nul\r\n\
            robocopy \"{src}\" \"{dst}\" /E /R:3 /W:1 /NFL /NDL /NJH /NJS /NP >nul\r\n\
            del /f /q \"{zip}\" >nul 2>&1\r\n\
            rmdir /s /q \"{stage}\" >nul 2>&1\r\n\
            start \"\" \"{dst}\\{exe}\"\r\n\
            del /f /q \"%~f0\" >nul 2>&1\r\n",
            pid = pid,
            src = src_dir.display(),
            dst = app_dir.display(),
            zip = zip_path.display(),
            stage = stage_dir.display(),
            exe = exe_name,
        );

        fs::write(&script_path, cmd_content)
            .map_err(|e| format!("Erro criando script de atualização: {e}"))?;

        let mut launch = Command::new("cmd");
        launch.args(["/C", &script_path.to_string_lossy()]);
        launch.creation_flags(CREATE_NO_WINDOW);
        launch
            .spawn()
            .map_err(|e| format!("Erro iniciando atualizador: {e}"))?;

        app.exit(0);
        Ok("Atualizando e reiniciando a Aster...".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compara_versoes_semver() {
        assert_eq!(parse_semver("v1.4.1"), (1, 4, 1));
        assert_eq!(parse_semver("1.10.0-beta"), (1, 10, 0));
        assert_eq!(parse_semver("2"), (2, 0, 0));
        assert_eq!(parse_semver("lixo"), (0, 0, 0));
        assert!(parse_semver("1.10.0") > parse_semver("1.9.9")); // não compara como texto
        assert!(parse_semver("v1.4.1") == parse_semver("1.4.1"));
    }

    #[test]
    fn extrai_tag_do_redirect() {
        let base = "https://github.com/kiobz1x/aster-companion/releases/tag/";
        assert_eq!(tag_from_location(&format!("{base}v1.4.1")), Some("v1.4.1"));
        assert_eq!(
            tag_from_location(&format!("{base}v1.5.0?foo=1#bar")),
            Some("v1.5.0")
        );
        assert_eq!(
            tag_from_location("https://github.com/kiobz1x/aster-companion/releases"),
            None
        );
        assert_eq!(tag_from_location(base), None);
        // nada que escape da pasta de download
        assert_eq!(tag_from_location(&format!("{base}../../evil")), None);
        assert_eq!(tag_from_location(&format!("{base}v1 2")), None);
    }
}
