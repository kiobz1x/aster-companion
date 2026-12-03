//! Tipos dos campos da configuração e a conversão de/para o texto do `.env`.
//!
//! A desserialização é tolerante de propósito: aceita `true`/`false`, `1`/`0` e números
//! como texto. Assim `.env` antigos e versões antigas da tela de configurações continuam
//! funcionando.

use serde::{Deserialize, Deserializer, Serialize, Serializer};

/// Conversão de um campo para a linha `CHAVE=valor` do `.env` e de volta.
pub trait EnvValue: Sized {
    fn to_env(&self) -> String;
    /// `None` = valor inválido no arquivo; o campo fica com o valor padrão.
    fn from_env(raw: &str) -> Option<Self>;
    /// Normaliza antes de gravar. Só texto livre precisa.
    fn clean(&mut self) {}
}

impl EnvValue for String {
    fn to_env(&self) -> String {
        self.clone()
    }

    fn from_env(raw: &str) -> Option<Self> {
        Some(raw.to_string())
    }

    /// Remove quebras de linha (que injetariam chaves novas no `.env`) e espaços das pontas.
    fn clean(&mut self) {
        *self = self.replace(['\r', '\n'], "").trim().to_string();
    }
}

impl EnvValue for bool {
    fn to_env(&self) -> String {
        if *self { "1" } else { "0" }.to_string()
    }

    fn from_env(raw: &str) -> Option<Self> {
        parse_bool(raw)
    }
}

impl EnvValue for u32 {
    fn to_env(&self) -> String {
        self.to_string()
    }

    fn from_env(raw: &str) -> Option<Self> {
        raw.trim().parse().ok()
    }
}

pub fn parse_bool(raw: &str) -> Option<bool> {
    match raw.trim().to_lowercase().as_str() {
        "1" | "true" | "on" | "sim" => Some(true),
        "0" | "false" | "off" | "nao" | "não" => Some(false),
        _ => None,
    }
}

/// Liga/desliga vindo do frontend ou de JSON antigo: `true`, `1` ou `"1"`.
/// Texto desconhecido conta como ligado (mesma regra de antes: só `"0"` desligava).
pub fn de_bool<'de, D: Deserializer<'de>>(d: D) -> Result<bool, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum BoolLike {
        Bool(bool),
        Num(f64),
        Text(String),
    }
    Ok(match BoolLike::deserialize(d)? {
        BoolLike::Bool(b) => b,
        BoolLike::Num(n) => n != 0.0,
        BoolLike::Text(s) => parse_bool(&s).unwrap_or(true),
    })
}

/// Número vindo do frontend: `70`, `70.4` ou `"70"`.
pub fn de_u32<'de, D: Deserializer<'de>>(d: D) -> Result<u32, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum NumLike {
        Num(f64),
        Text(String),
    }
    match NumLike::deserialize(d)? {
        NumLike::Num(n) if n.is_finite() => Ok(n.round().clamp(0.0, u32::MAX as f64) as u32),
        NumLike::Text(s) => s
            .trim()
            .parse()
            .map_err(|_| serde::de::Error::custom(format!("número inválido: '{s}'"))),
        NumLike::Num(n) => Err(serde::de::Error::custom(format!("número inválido: {n}"))),
    }
}

/// Enum guardado como texto minúsculo. `parse` nunca falha: valor desconhecido vira o padrão.
macro_rules! text_enum {
    ($(#[$doc:meta])* $name:ident { $($variant:ident => $text:literal),+ $(,)? } default $default:ident, parse |$raw:ident| $parse:expr) => {
        $(#[$doc])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub enum $name {
            $($variant),+
        }

        impl Default for $name {
            fn default() -> Self {
                Self::$default
            }
        }

        impl $name {
            pub fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $text,)+
                }
            }

            pub fn parse($raw: &str) -> Self {
                $parse
            }
        }

        impl EnvValue for $name {
            fn to_env(&self) -> String {
                self.as_str().to_string()
            }

            fn from_env(raw: &str) -> Option<Self> {
                Some(Self::parse(raw))
            }
        }

        impl Serialize for $name {
            fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
                s.serialize_str(self.as_str())
            }
        }

        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
                Ok(Self::parse(&String::deserialize(d)?))
            }
        }
    };
}

text_enum! {
    /// Motor de IA. Qualquer valor diferente de "cloud" é Ollama local (regra de sempre).
    AiProvider { Ollama => "ollama", Cloud => "cloud" } default Ollama,
    parse |raw| if raw.trim().eq_ignore_ascii_case("cloud") { Self::Cloud } else { Self::Ollama }
}

text_enum! {
    /// Voz da Aster: automático, voz neural do Windows/Edge ou Fish Audio.
    TtsProvider { Auto => "auto", Edge => "edge", Fish => "fish" } default Auto,
    parse |raw| match raw.trim().to_lowercase().as_str() {
        "edge" | "windows" => Self::Edge,
        "fish" => Self::Fish,
        _ => Self::Auto,
    }
}

text_enum! {
    /// O que fazer quando um app entra em tela cheia.
    FullscreenMode { Off => "off", Hide => "hide" } default Off,
    parse |raw| if raw.trim().eq_ignore_ascii_case("hide") { Self::Hide } else { Self::Off }
}
