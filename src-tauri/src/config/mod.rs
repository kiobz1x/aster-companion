//! Configuração do usuário, persistida no `.env` ao lado do executável.
//!
//! Cada campo aparece num único lugar: no `impl Default` (valor padrão) e na tabela
//! `env_fields!` (nome da chave no `.env`). Leitura, gravação e sanitização usam essa tabela.
//! Os tipos de cada campo (liga/desliga, números, opções) ficam em [`value`].

mod value;

use value::{de_bool, de_u32, EnvValue};
pub use value::{AiProvider, FullscreenMode, TtsProvider};

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{OnceLock, RwLock};
use tauri::{Emitter, Manager};

static CONFIG_CACHE: OnceLock<RwLock<AppConfig>> = OnceLock::new();

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct AppConfig {
    pub ai_provider: AiProvider,
    pub ollama_url: String,
    pub ollama_model: String,
    pub ollama_vision_model: String,
    pub cloud_url: String,
    pub cloud_model: String,
    pub cloud_api_key: String,
    pub hermes_url: String,
    pub hermes_model: String,
    pub hermes_key: String,
    pub discord_webhook_url: String,
    pub whisper_model: String,
    pub fish_api_key: String,
    pub fish_voice_id: String,
    pub fish_model: String,
    #[serde(deserialize_with = "de_bool")]
    pub tts_enabled: bool,
    pub tts_provider: TtsProvider,
    /// 0..=100
    #[serde(deserialize_with = "de_u32")]
    pub tts_volume: u32,
    pub active_skin: String,
    pub ui_theme: String,
    pub custom_accent: String,
    pub custom_bg: String,
    #[serde(deserialize_with = "de_bool")]
    pub particles_enabled: bool,
    /// Porcentagem, 75..=130
    #[serde(deserialize_with = "de_u32")]
    pub sprite_scale: u32,
    #[serde(deserialize_with = "de_bool")]
    pub lol_enabled: bool,
    pub user_name: String,
    pub user_city: String,
    pub fullscreen_mode: FullscreenMode,
    pub personality: String,
    pub personality_custom: String,
}

impl Default for AppConfig {
    fn default() -> Self {
        let s = |v: &str| v.to_string();
        Self {
            ai_provider: AiProvider::Ollama,
            ollama_url: s("http://127.0.0.1:11434/api/chat"),
            ollama_model: s("qwen3:4b-instruct"),
            ollama_vision_model: s("qwen2.5vl:3b"),
            cloud_url: s(
                "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            ),
            cloud_model: s("gemini-3.5-flash-lite"),
            cloud_api_key: String::new(),
            hermes_url: s("http://127.0.0.1:8642/v1/chat/completions"),
            hermes_model: s("hermes-agent"),
            hermes_key: String::new(),
            discord_webhook_url: String::new(),
            whisper_model: s("base"),
            fish_api_key: String::new(),
            fish_voice_id: String::new(),
            fish_model: s("s1"),
            tts_enabled: true,
            tts_provider: TtsProvider::Auto,
            tts_volume: 70,
            active_skin: s("padrao"),
            ui_theme: s("gothic"),
            custom_accent: String::new(),
            custom_bg: String::new(),
            particles_enabled: true,
            sprite_scale: 100,
            lol_enabled: true,
            user_name: String::new(),
            user_city: String::new(),
            fullscreen_mode: FullscreenMode::Off,
            personality: s("original"),
            personality_custom: String::new(),
        }
    }
}

/// Gera a tabela chave-do-.env <-> campo (na ordem em que o arquivo é gravado).
macro_rules! env_fields {
    ($($key:literal => $field:ident),* $(,)?) => {
        impl AppConfig {
            const ENV_KEYS: &'static [&'static str] = &[$($key),*];

            /// Valor do campo como texto do `.env`.
            fn env_get(&self, key: &str) -> Option<String> {
                match key {
                    $($key => Some(self.$field.to_env()),)*
                    _ => None,
                }
            }

            /// Grava um valor lido do `.env`; valor inválido mantém o atual.
            fn env_set(&mut self, key: &str, raw: &str) {
                match key {
                    $($key => {
                        if let Some(v) = EnvValue::from_env(raw) {
                            self.$field = v;
                        }
                    })*
                    _ => {}
                }
            }

            fn clean_all(&mut self) {
                $(self.$field.clean();)*
            }
        }
    };
}

env_fields! {
    "AI_PROVIDER" => ai_provider,
    "OLLAMA_URL" => ollama_url,
    "OLLAMA_MODEL" => ollama_model,
    "OLLAMA_VISION_MODEL" => ollama_vision_model,
    "CLOUD_URL" => cloud_url,
    "CLOUD_MODEL" => cloud_model,
    "CLOUD_API_KEY" => cloud_api_key,
    "HERMES_URL" => hermes_url,
    "HERMES_MODEL" => hermes_model,
    "HERMES_KEY" => hermes_key,
    "DISCORD_WEBHOOK_URL" => discord_webhook_url,
    "WHISPER_MODEL" => whisper_model,
    "TTS_ENABLED" => tts_enabled,
    "TTS_PROVIDER" => tts_provider,
    "TTS_VOLUME" => tts_volume,
    "FISH_API_KEY" => fish_api_key,
    "FISH_VOICE_ID" => fish_voice_id,
    "FISH_MODEL" => fish_model,
    "USER_NAME" => user_name,
    "USER_CITY" => user_city,
    "ACTIVE_SKIN" => active_skin,
    "UI_THEME" => ui_theme,
    "CUSTOM_ACCENT" => custom_accent,
    "CUSTOM_BG" => custom_bg,
    "PARTICLES_ENABLED" => particles_enabled,
    "SPRITE_SCALE" => sprite_scale,
    "LOL_ENABLED" => lol_enabled,
    "FULLSCREEN_MODE" => fullscreen_mode,
    "PERSONALITY" => personality,
    "PERSONALITY_CUSTOM" => personality_custom,
}

/// Comentários de seção gravados no `.env` antes da chave indicada.
const ENV_SECTIONS: &[(&str, &str)] = &[
    (
        "AI_PROVIDER",
        "# Configuração local da Aster Companion (NÃO subir para o Git!)",
    ),
    (
        "CLOUD_URL",
        "\n# API na Nuvem (OpenAI-compatible: Gemini, Groq, OpenRouter, OpenAI)",
    ),
    ("HERMES_URL", ""),
    ("DISCORD_WEBHOOK_URL", ""),
    (
        "WHISPER_MODEL",
        "\n# Voz (STT Whisper + TTS Windows/Fish Audio)",
    ),
    (
        "USER_NAME",
        "\n# Aparência, perfil, personalidade, partículas e jogos",
    ),
];

pub fn find_project_root() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.to_path_buf());
            if let Some(p1) = dir.parent() {
                if let Some(p2) = p1.parent() {
                    if let Some(p3) = p2.parent() {
                        candidates.push(p3.to_path_buf());
                    }
                }
            }
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.clone());
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.to_path_buf());
        }
    }

    candidates
        .into_iter()
        .find(|dir| dir.join("transcrever.py").is_file() || dir.join(".env").is_file())
}

fn find_env_file() -> Option<PathBuf> {
    if let Some(root) = find_project_root() {
        let p = root.join(".env");
        if p.is_file() {
            return Some(p);
        }
    }

    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join(".env"));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join(".env"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join(".env"));
        }
    }

    candidates.into_iter().find(|p| p.is_file())
}

fn target_env_path() -> Result<PathBuf, String> {
    if let Some(p) = find_env_file() {
        return Ok(p);
    }
    if let Some(root) = find_project_root() {
        return Ok(root.join(".env"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            return Ok(dir.join(".env"));
        }
    }
    Err("Não foi possível localizar o caminho do .env.".into())
}

/// Lê o conteúdo de um `.env` (ignora comentários; tira aspas simples/duplas do valor).
fn parse_env_str(content: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = line.split_once('=') {
            let val = v.trim().trim_matches('"').trim_matches('\'').to_string();
            map.insert(k.trim().to_string(), val);
        }
    }
    map
}

fn parse_env_file() -> HashMap<String, String> {
    find_env_file()
        .and_then(|path| fs::read_to_string(path).ok())
        .map(|content| parse_env_str(&content))
        .unwrap_or_default()
}

fn is_hex_color(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

impl AppConfig {
    /// Prioridade de cada chave: valor no `.env` > variável de ambiente > padrão (vazio conta como ausente).
    fn from_sources(
        file_vars: &HashMap<String, String>,
        env: impl Fn(&str) -> Option<String>,
    ) -> Self {
        let mut cfg = Self::default();
        for key in Self::ENV_KEYS {
            let found = file_vars
                .get(*key)
                .filter(|v| !v.is_empty())
                .cloned()
                .or_else(|| env(key).filter(|v| !v.is_empty()));
            if let Some(v) = found {
                cfg.env_set(key, &v);
            }
        }
        cfg
    }

    fn load_from_disk() -> Self {
        Self::from_sources(&parse_env_file(), |k| std::env::var(k).ok())
    }

    fn cache() -> &'static RwLock<AppConfig> {
        CONFIG_CACHE.get_or_init(|| RwLock::new(Self::load_from_disk()))
    }

    pub fn load() -> Self {
        Self::read(Self::clone)
    }

    /// Lê do cache sem clonar a configuração inteira (ex.: `AppConfig::read(|c| c.sprite_scale)`).
    pub fn read<T>(f: impl FnOnce(&AppConfig) -> T) -> T {
        match Self::cache().read() {
            Ok(guard) => f(&guard),
            Err(_) => f(&Self::load_from_disk()),
        }
    }

    pub fn is_cloud(&self) -> bool {
        self.ai_provider == AiProvider::Cloud
    }

    /// Normaliza tudo que vem da tela de configurações antes de gravar.
    fn sanitized(&self) -> Self {
        let mut c = self.clone();
        c.clean_all();
        c.tts_volume = c.tts_volume.min(100);
        c.sprite_scale = c.sprite_scale.clamp(75, 130);
        if c.ui_theme.is_empty() {
            c.ui_theme = "gothic".into();
        }
        for color in [&mut c.custom_accent, &mut c.custom_bg] {
            if !is_hex_color(color) {
                color.clear();
            }
        }
        c.personality = c.personality.to_lowercase();
        if c.personality.is_empty() {
            c.personality = "original".into();
        }
        c
    }

    /// Conteúdo do `.env` (espera uma config já sanitizada).
    fn to_env_string(&self) -> String {
        let mut out = String::new();
        for key in Self::ENV_KEYS {
            if let Some((_, header)) = ENV_SECTIONS.iter().find(|(k, _)| k == key) {
                if !header.is_empty() {
                    out.push_str(header);
                }
                out.push('\n');
            }
            let value = self.env_get(key).unwrap_or_default();
            out.push_str(&format!("{key}={value}\n"));
        }
        out
    }

    /// Campos que a janela principal aplica ao vivo quando as configurações mudam.
    fn live_update_payload(&self) -> serde_json::Value {
        serde_json::json!({
            "tts_volume": self.tts_volume,
            "ui_theme": self.ui_theme,
            "custom_accent": self.custom_accent,
            "custom_bg": self.custom_bg,
            "particles_enabled": self.particles_enabled,
            "sprite_scale": self.sprite_scale,
            "lol_enabled": self.lol_enabled,
            "user_name": self.user_name,
            "user_city": self.user_city,
            "fullscreen_mode": self.fullscreen_mode,
            "personality": self.personality,
            "personality_custom": self.personality_custom
        })
    }
}

#[tauri::command]
pub fn get_settings() -> AppConfig {
    AppConfig::load()
}

#[tauri::command]
pub fn save_settings(app: tauri::AppHandle, cfg: AppConfig) -> Result<(), String> {
    let path = target_env_path()?;
    let clean = cfg.sanitized();
    fs::write(&path, clean.to_env_string()).map_err(|e| format!("Erro salvando .env: {e}"))?;
    if let Some(lock) = CONFIG_CACHE.get() {
        if let Ok(mut guard) = lock.write() {
            *guard = AppConfig::load_from_disk();
        }
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.emit("aster-settings-updated", clean.live_update_payload());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn no_env(_: &str) -> Option<String> {
        None
    }

    #[test]
    fn tabela_cobre_todos_os_campos() {
        // Se um campo novo entrar no struct e não na tabela, o JSON terá mais chaves que ENV_KEYS
        let json = serde_json::to_value(AppConfig::default()).unwrap();
        assert_eq!(json.as_object().unwrap().len(), AppConfig::ENV_KEYS.len());
        for key in AppConfig::ENV_KEYS {
            assert!(AppConfig::default().env_get(key).is_some(), "{key}");
        }
    }

    #[test]
    fn le_env_com_comentarios_e_aspas() {
        let vars =
            parse_env_str("# comentario\nA=1\n B = \"com espaço\" \nC='x'\nsem_igual\nD=a=b\n");
        assert_eq!(vars["A"], "1");
        assert_eq!(vars["B"], "com espaço");
        assert_eq!(vars["C"], "x");
        assert_eq!(vars["D"], "a=b");
        assert!(!vars.contains_key("sem_igual"));
    }

    #[test]
    fn prioridade_arquivo_depois_ambiente_depois_padrao() {
        let file = parse_env_str("OLLAMA_MODEL=llama\nCLOUD_MODEL=\n");
        let env = |k: &str| match k {
            "OLLAMA_MODEL" => Some("ignorado".to_string()),
            "CLOUD_MODEL" => Some("do-ambiente".to_string()),
            _ => None,
        };
        let cfg = AppConfig::from_sources(&file, env);
        assert_eq!(cfg.ollama_model, "llama");
        assert_eq!(cfg.cloud_model, "do-ambiente"); // vazio no arquivo não conta
        assert_eq!(cfg.whisper_model, "base"); // padrão
    }

    #[test]
    fn le_tipos_do_env_e_valor_invalido_fica_no_padrao() {
        let file = parse_env_str(
            "AI_PROVIDER=Cloud\nTTS_ENABLED=0\nTTS_PROVIDER=windows\nTTS_VOLUME=abc\n\
             SPRITE_SCALE=110\nLOL_ENABLED=talvez\nFULLSCREEN_MODE=HIDE\n",
        );
        let cfg = AppConfig::from_sources(&file, no_env);
        assert_eq!(cfg.ai_provider, AiProvider::Cloud);
        assert!(!cfg.tts_enabled);
        assert_eq!(cfg.tts_provider, TtsProvider::Edge);
        assert_eq!(cfg.tts_volume, 70); // "abc" -> padrão
        assert_eq!(cfg.sprite_scale, 110);
        assert!(cfg.lol_enabled); // "talvez" -> padrão
        assert_eq!(cfg.fullscreen_mode, FullscreenMode::Hide);
    }

    #[test]
    fn json_do_frontend_aceita_formato_novo_e_antigo() {
        let novo: AppConfig = serde_json::from_str(
            r#"{"tts_enabled":false,"tts_volume":55,"particles_enabled":true,"sprite_scale":120.4,
                "ai_provider":"cloud","tts_provider":"fish","fullscreen_mode":"hide"}"#,
        )
        .unwrap();
        let antigo: AppConfig = serde_json::from_str(
            r#"{"tts_enabled":"0","tts_volume":"55","particles_enabled":"1","sprite_scale":"120",
                "ai_provider":"cloud","tts_provider":"fish","fullscreen_mode":"hide"}"#,
        )
        .unwrap();
        assert_eq!(novo, antigo);
        assert!(!novo.tts_enabled);
        assert_eq!(novo.tts_volume, 55);
        assert_eq!(novo.sprite_scale, 120);
        assert_eq!(novo.tts_provider, TtsProvider::Fish);
        // opção desconhecida não quebra o salvamento
        let x: AppConfig =
            serde_json::from_str(r#"{"ai_provider":"???","tts_provider":"x"}"#).unwrap();
        assert_eq!(
            (x.ai_provider, x.tts_provider),
            (AiProvider::Ollama, TtsProvider::Auto)
        );
        // número que não é número é recusado com mensagem clara
        let err = serde_json::from_str::<AppConfig>(r#"{"tts_volume":"alto"}"#).unwrap_err();
        assert!(err.to_string().contains("número inválido"), "{err}");
    }

    #[test]
    fn json_para_o_frontend_usa_tipos_reais() {
        let json = serde_json::to_value(AppConfig::default()).unwrap();
        assert_eq!(json["tts_enabled"], true);
        assert_eq!(json["tts_volume"], 70);
        assert_eq!(json["sprite_scale"], 100);
        assert_eq!(json["ai_provider"], "ollama");
        assert_eq!(json["tts_provider"], "auto");
        assert_eq!(json["fullscreen_mode"], "off");
    }

    #[test]
    fn sanitiza_valores_invalidos() {
        let cfg = AppConfig {
            tts_volume: 250,
            ui_theme: "  ".into(),
            custom_accent: "#12ABef".into(),
            custom_bg: "red".into(),
            sprite_scale: 500,
            personality: "".into(),
            ..AppConfig::default()
        }
        .sanitized();
        assert_eq!(cfg.tts_volume, 100);
        assert_eq!(cfg.ui_theme, "gothic");
        assert_eq!(cfg.custom_accent, "#12ABef");
        assert_eq!(cfg.custom_bg, "");
        assert_eq!(cfg.sprite_scale, 130);
        assert_eq!(cfg.personality, "original");
        let small = AppConfig {
            sprite_scale: 10,
            ..AppConfig::default()
        }
        .sanitized();
        assert_eq!(small.sprite_scale, 75);
    }

    #[test]
    fn quebra_de_linha_nao_injeta_chave_nova() {
        let cfg = AppConfig {
            user_name: "Kio\nCLOUD_API_KEY=roubada".into(),
            ..AppConfig::default()
        }
        .sanitized();
        let reloaded = AppConfig::from_sources(&parse_env_str(&cfg.to_env_string()), no_env);
        assert_eq!(reloaded.cloud_api_key, "");
        assert_eq!(reloaded.user_name, "KioCLOUD_API_KEY=roubada");
    }

    #[test]
    fn gravar_e_ler_devolve_a_mesma_config() {
        let original = AppConfig {
            ai_provider: AiProvider::Cloud,
            cloud_api_key: "abc123".into(),
            tts_enabled: false,
            tts_provider: TtsProvider::Fish,
            tts_volume: 42,
            user_name: "Kio".into(),
            user_city: "São Paulo".into(),
            custom_accent: "#7c3aed".into(),
            particles_enabled: false,
            sprite_scale: 85,
            fullscreen_mode: FullscreenMode::Hide,
            personality: "zueira".into(),
            personality_custom: "fale curto".into(),
            ..AppConfig::default()
        }
        .sanitized();
        let text = original.to_env_string();
        assert!(text.starts_with("# Configuração local"));
        assert!(text.contains("\nTTS_ENABLED=0\n") && text.contains("\nTTS_PROVIDER=fish\n"));
        assert!(
            text.contains("\n# Voz (STT Whisper + TTS Windows/Fish Audio)\nWHISPER_MODEL=base\n")
        );
        assert_eq!(
            AppConfig::from_sources(&parse_env_str(&text), no_env),
            original
        );
    }

    #[test]
    fn env_example_so_usa_chaves_conhecidas() {
        let example = parse_env_str(include_str!("../../../.env.example"));
        for key in example.keys() {
            assert!(
                AppConfig::ENV_KEYS.contains(&key.as_str()),
                "chave desconhecida no .env.example: {key}"
            );
        }
        assert_eq!(example["CLOUD_MODEL"], AppConfig::default().cloud_model);
    }

    #[test]
    fn deserializa_json_parcial_com_padroes() {
        let cfg: AppConfig = serde_json::from_str(r#"{"user_name":"Kio"}"#).unwrap();
        assert_eq!(cfg.user_name, "Kio");
        assert_eq!(cfg.ollama_model, "qwen3:4b-instruct");
    }

    #[test]
    fn payload_ao_vivo_tem_tipos_que_o_frontend_espera() {
        let p = AppConfig::default().live_update_payload();
        assert_eq!(p["tts_volume"], 70);
        assert_eq!(p["sprite_scale"], 100);
        assert_eq!(p["particles_enabled"], true);
        assert_eq!(p["fullscreen_mode"], "off");
    }
}

#[cfg(test)]
mod compat_tests {
    use super::*;

    /// Confere que o `.env` real desta máquina é regravado idêntico (só imprime NOMES de chaves).
    /// `cargo test -- --ignored env_real`
    #[test]
    #[ignore]
    fn env_real_regravado_identico() {
        let Some(path) = find_env_file() else {
            println!("sem .env nesta máquina");
            return;
        };
        let original = fs::read_to_string(path).unwrap().replace("\r\n", "\n");
        let regenerated = AppConfig::from_sources(&parse_env_str(&original), |_| None)
            .sanitized()
            .to_env_string();
        let keys = |s: &str| -> Vec<String> {
            s.lines()
                .filter_map(|l| l.split_once('=').map(|(k, _)| k.to_string()))
                .collect()
        };
        let (a, b) = (parse_env_str(&original), parse_env_str(&regenerated));
        let diff: Vec<_> = AppConfig::ENV_KEYS
            .iter()
            .filter(|k| {
                a.get(**k).map(String::as_str).unwrap_or("")
                    != b.get(**k).map(String::as_str).unwrap_or("")
            })
            .collect();
        println!("chaves com valor diferente: {diff:?}");
        println!(
            "ordem/chaves iguais: {}",
            keys(&original) == keys(&regenerated)
        );
        println!("texto idêntico: {}", original == regenerated);
    }
}
