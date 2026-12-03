//! Descoberta de apps e jogos instalados para o comando "abre X":
//! biblioteca da Steam, atalhos do Menu Iniciar e o Roblox Player.

use crate::actions::normalize_app_key;
use std::path::PathBuf;

pub(crate) fn parse_vdf_quoted_value(line: &str, key: &str) -> Option<String> {
    let mut parts = line.split('"');
    let _ = parts.next()?;
    let k = parts.next()?;
    if !k.eq_ignore_ascii_case(key) {
        return None;
    }
    let _ = parts.next()?;
    let val = parts.next()?;
    Some(val.replace("\\\\", "\\"))
}

pub(crate) fn norm_game_query(s: &str) -> String {
    normalize_app_key(s)
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { ' ' })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn collect_steamapps_dirs() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    let defaults = [
        r"C:\Program Files (x86)\Steam\steamapps",
        r"C:\Program Files\Steam\steamapps",
        r"D:\SteamLibrary\steamapps",
        r"E:\SteamLibrary\steamapps",
    ];
    for d in defaults {
        let p = PathBuf::from(d);
        if p.is_dir() && !dirs.contains(&p) {
            dirs.push(p);
        }
    }

    // Lê libraryfolders.vdf para descobrir bibliotecas da Steam em qualquer HD/SSD
    for base in [
        r"C:\Program Files (x86)\Steam\steamapps\libraryfolders.vdf",
        r"C:\Program Files\Steam\steamapps\libraryfolders.vdf",
    ] {
        if let Ok(content) = std::fs::read_to_string(base) {
            for line in content.lines() {
                if let Some(lib_path) = parse_vdf_quoted_value(line, "path") {
                    let sa = PathBuf::from(lib_path).join("steamapps");
                    if sa.is_dir() && !dirs.contains(&sa) {
                        dirs.push(sa);
                    }
                }
            }
        }
    }
    dirs
}

pub(crate) fn find_steam_game_appid(query: &str) -> Option<String> {
    let q = norm_game_query(query);
    if q.len() < 2 {
        return None;
    }
    let mut best = BestMatch::new();

    for dir in collect_steamapps_dirs() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            let fname = path.file_name().and_then(|s| s.to_str()).unwrap_or("");
            if !fname.starts_with("appmanifest_") || !fname.ends_with(".acf") {
                continue;
            }
            let Ok(text) = std::fs::read_to_string(&path) else {
                continue;
            };
            let Some((appid, gname)) = parse_app_manifest(&text) else {
                continue;
            };
            let n = norm_game_query(&gname);
            if n.contains("steamworks common redistributables") || n.starts_with("proton ") {
                continue;
            }
            best.offer(steam_score(&n, &q), n.len(), appid);
        }
    }

    best.into_value()
}

/// Lê `appid` e `name` de um `appmanifest_*.acf` da Steam.
fn parse_app_manifest(text: &str) -> Option<(String, String)> {
    let mut appid = None;
    let mut name = None;
    for line in text.lines() {
        if appid.is_none() {
            appid = parse_vdf_quoted_value(line, "appid");
        }
        if name.is_none() {
            name = parse_vdf_quoted_value(line, "name");
        }
        if appid.is_some() && name.is_some() {
            break;
        }
    }
    Some((appid?, name?))
}

/// Pontua um nome de jogo da Steam (já normalizado) contra a busca normalizada. 0 = não serve.
fn steam_score(name: &str, query: &str) -> u8 {
    if name == query {
        3
    } else if name.contains(query) {
        2
    } else if all_words_present(name, query) {
        1
    } else {
        0
    }
}

/// Pontua o nome de um atalho do Menu Iniciar (já normalizado). 0 = não serve.
fn shortcut_score(name: &str, query: &str) -> u8 {
    if name == query {
        4
    } else if name == format!("{query} player") || name == format!("{query} launcher") {
        3
    } else if name.starts_with(query) {
        2
    } else if name.contains(query) || all_words_present(name, query) {
        1
    } else {
        0
    }
}

fn all_words_present(name: &str, query: &str) -> bool {
    let mut words = query.split_whitespace().peekable();
    words.peek().is_some() && words.all(|w| name.contains(w))
}

/// Atalhos que nunca devem ser abertos por engano (desinstaladores, manuais, sites...).
fn is_noise_shortcut(name: &str, wants_studio: bool) -> bool {
    const NOISE: [&str; 7] = [
        "uninstall",
        "desinstalar",
        "readme",
        "manual",
        "website",
        "documentation",
        "changelog",
    ];
    name.is_empty()
        || NOISE.iter().any(|w| name.contains(w))
        || (!wants_studio && name.contains("roblox studio"))
}

/// Guarda o melhor candidato: maior pontuação; no empate, o nome mais curto.
struct BestMatch<T> {
    best: Option<(u8, usize, T)>,
}

impl<T> BestMatch<T> {
    fn new() -> Self {
        Self { best: None }
    }

    fn offer(&mut self, score: u8, name_len: usize, value: T) {
        if score == 0 {
            return;
        }
        let replace = match &self.best {
            None => true,
            Some((bs, blen, _)) => score > *bs || (score == *bs && name_len < *blen),
        };
        if replace {
            self.best = Some((score, name_len, value));
        }
    }

    fn into_value(self) -> Option<T> {
        self.best.map(|(_, _, v)| v)
    }
}

pub(crate) fn find_start_menu_shortcut(query: &str) -> Option<String> {
    let q = norm_game_query(query);
    if q.len() < 2 {
        return None;
    }
    let wants_studio = q.contains("studio");

    let mut roots: Vec<PathBuf> = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        let p = PathBuf::from(appdata)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs");
        if p.is_dir() {
            roots.push(p);
        }
    }
    let progdata = std::env::var("PROGRAMDATA").unwrap_or_else(|_| r"C:\ProgramData".to_string());
    let common = PathBuf::from(progdata)
        .join("Microsoft")
        .join("Windows")
        .join("Start Menu")
        .join("Programs");
    if common.is_dir() && !roots.contains(&common) {
        roots.push(common);
    }

    let mut best = BestMatch::new();
    let mut stack: Vec<(PathBuf, u8)> = roots.into_iter().map(|r| (r, 0)).collect();

    while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                if depth < 3 {
                    stack.push((path, depth + 1));
                }
                continue;
            }
            let is_lnk = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("lnk"))
                .unwrap_or(false);
            if !is_lnk {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let n = norm_game_query(stem);
            if is_noise_shortcut(&n, wants_studio) {
                continue;
            }
            best.offer(
                shortcut_score(&n, &q),
                n.len(),
                path.to_string_lossy().to_string(),
            );
        }
    }

    best.into_value()
}

pub(crate) fn find_roblox_player_exe() -> Option<String> {
    let local = std::env::var("LOCALAPPDATA").ok()?;
    let versions_dir = PathBuf::from(local).join("Roblox").join("Versions");
    let entries = std::fs::read_dir(versions_dir).ok()?;
    let mut best: Option<(std::time::SystemTime, String)> = None;
    for entry in entries.flatten() {
        let exe = entry.path().join("RobloxPlayerBeta.exe");
        if exe.is_file() {
            let mtime = exe
                .metadata()
                .and_then(|m| m.modified())
                .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            let replace = match &best {
                None => true,
                Some((bm, _)) => mtime > *bm,
            };
            if replace {
                best = Some((mtime, exe.to_string_lossy().to_string()));
            }
        }
    }
    best.map(|(_, p)| p)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_valor_entre_aspas_do_vdf() {
        assert_eq!(
            parse_vdf_quoted_value("\t\"path\"\t\t\"D:\\SteamLibrary\"", "path"),
            Some(r"D:\SteamLibrary".to_string())
        );
        assert_eq!(
            parse_vdf_quoted_value("\t\"Name\"\t\"Hades\"", "name"),
            Some("Hades".into())
        );
        assert_eq!(parse_vdf_quoted_value("\t\"appid\"\t\"123\"", "name"), None);
        assert_eq!(parse_vdf_quoted_value("sem aspas", "name"), None);
    }

    #[test]
    fn le_appmanifest() {
        let acf = "\"AppState\"\n{\n\t\"appid\"\t\t\"1145360\"\n\t\"Universe\"\t\t\"1\"\n\t\"name\"\t\t\"Hades\"\n}";
        assert_eq!(
            parse_app_manifest(acf),
            Some(("1145360".into(), "Hades".into()))
        );
        assert_eq!(parse_app_manifest("\"appid\" \"1\""), None);
    }

    #[test]
    fn normaliza_busca_de_jogo() {
        assert_eq!(norm_game_query("  Counter-Strike: 2 "), "counter strike 2");
        assert_eq!(norm_game_query("Pokémon Ação"), "pokemon acao");
    }

    #[test]
    fn pontuacao_steam() {
        assert_eq!(steam_score("hades", "hades"), 3);
        assert_eq!(steam_score("hades ii", "hades"), 2);
        assert_eq!(steam_score("counter strike 2", "strike counter"), 1);
        assert_eq!(steam_score("hollow knight", "hades"), 0);
        assert_eq!(steam_score("x", ""), 2); // "" está contido em tudo; busca vazia é barrada antes
    }

    #[test]
    fn pontuacao_atalho_prefere_exato_depois_player() {
        assert_eq!(shortcut_score("roblox", "roblox"), 4);
        assert_eq!(shortcut_score("roblox player", "roblox"), 3);
        assert_eq!(shortcut_score("roblox studio", "roblox"), 2);
        assert_eq!(shortcut_score("epic roblox tools", "roblox"), 1);
        assert_eq!(shortcut_score("obs", "roblox"), 0);
    }

    #[test]
    fn ignora_atalhos_lixo_e_roblox_studio() {
        assert!(is_noise_shortcut("uninstall discord", false));
        assert!(is_noise_shortcut("", false));
        assert!(is_noise_shortcut("roblox studio", false));
        assert!(!is_noise_shortcut("roblox studio", true));
        assert!(!is_noise_shortcut("discord", false));
    }

    /// Roda contra o disco real: `cargo test -- --ignored --nocapture busca_real`
    #[test]
    #[ignore]
    fn busca_real_no_disco() {
        for q in [
            "discord",
            "steam",
            "roblox",
            "spotify",
            "visual studio code",
            "xyz inexistente 123",
        ] {
            println!(
                "{q:>22} -> atalho={:?} steam={:?}",
                find_start_menu_shortcut(q),
                find_steam_game_appid(q)
            );
        }
    }

    #[test]
    fn best_match_maior_pontuacao_e_desempate_por_nome_curto() {
        let mut b = BestMatch::new();
        b.offer(0, 1, "zero");
        b.offer(2, 10, "longo");
        b.offer(2, 5, "curto");
        b.offer(1, 1, "pior");
        assert_eq!(b.into_value(), Some("curto"));
        assert_eq!(BestMatch::<&str>::new().into_value(), None);
    }
}
