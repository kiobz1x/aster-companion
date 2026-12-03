//! "Iniciar com o Windows" via chave Run do registro do usuário (HKCU).
//!
//! Usa a API do registro direto (crate `windows-registry`), sem abrir `reg.exe`.
//! Também respeita o liga/desliga do Gerenciador de Tarefas (aba "Aplicativos de
//! inicialização"), que o Windows guarda à parte em `StartupApproved\Run`.

#[cfg(windows)]
const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
#[cfg(windows)]
const APPROVED_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
#[cfg(windows)]
const VALUE_NAME: &str = "AsterCompanion";

/// Valor gravado em `StartupApproved\Run` para "habilitado".
#[cfg(windows)]
const APPROVED_ENABLED: [u8; 12] = [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

/// Linha de comando gravada na chave Run: caminho do exe entre aspas (pode ter espaços).
#[cfg_attr(not(windows), allow(dead_code))]
fn run_value_for(exe: &std::path::Path) -> String {
    format!("\"{}\"", exe.display())
}

/// Interpreta o valor binário de `StartupApproved\Run`.
/// Primeiro byte par e os 8 últimos zerados = habilitado; o Gerenciador de Tarefas grava
/// 3 + a data em que o usuário desligou.
#[cfg_attr(not(windows), allow(dead_code))]
fn startup_approved_enabled(bytes: &[u8]) -> bool {
    match bytes.first() {
        None => true,
        Some(first) if first % 2 == 1 => false,
        Some(_) => bytes.len() < 12 || bytes[bytes.len() - 8..].iter().all(|b| *b == 0),
    }
}

pub fn is_autostart_enabled() -> bool {
    #[cfg(windows)]
    {
        use windows_registry::CURRENT_USER;
        let registered = CURRENT_USER
            .open(RUN_KEY)
            .and_then(|k| k.get_string(VALUE_NAME))
            .is_ok_and(|v| !v.trim().is_empty());
        // Sem entrada em StartupApproved = o usuário nunca mexeu = habilitado.
        let approved = CURRENT_USER
            .open(APPROVED_KEY)
            .and_then(|k| k.get_value(VALUE_NAME))
            .map(|v| startup_approved_enabled(&v))
            .unwrap_or(true);
        registered && approved
    }
    #[cfg(not(windows))]
    {
        false
    }
}

pub fn set_autostart_enabled(enable: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        use windows_registry::{Type, CURRENT_USER};
        fn err(e: impl std::fmt::Display) -> String {
            format!("Falha ao atualizar registro de inicialização do Windows: {e}")
        }
        let run = CURRENT_USER.create(RUN_KEY).map_err(err)?;
        if enable {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            run.set_string(VALUE_NAME, run_value_for(&exe))
                .map_err(err)?;
            // Se o usuário tinha desligado pelo Gerenciador de Tarefas, religa lá também.
            if let Ok(approved) = CURRENT_USER.options().read().write().open(APPROVED_KEY) {
                if approved.get_type(VALUE_NAME).is_ok() {
                    approved
                        .set_bytes(VALUE_NAME, Type::Bytes, &APPROVED_ENABLED)
                        .map_err(err)?;
                }
            }
        } else if run.get_type(VALUE_NAME).is_ok() {
            run.remove_value(VALUE_NAME).map_err(err)?;
        }
        Ok(enable)
    }
    #[cfg(not(windows))]
    {
        let _ = enable;
        Err("Inicialização automática disponível apenas no Windows.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caminho_vai_entre_aspas() {
        let exe = std::path::Path::new(r"C:\Program Files\Aster Companion\aster.exe");
        assert_eq!(
            run_value_for(exe),
            r#""C:\Program Files\Aster Companion\aster.exe""#
        );
    }

    #[test]
    fn le_estado_do_gerenciador_de_tarefas() {
        assert!(startup_approved_enabled(&[]));
        assert!(startup_approved_enabled(&[
            2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
        ]));
        assert!(startup_approved_enabled(&[
            6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
        ]));
        // desligado pelo Gerenciador: 3 + data
        assert!(!startup_approved_enabled(&[
            3, 0, 0, 0, 0x10, 0x5c, 0x3a, 0x1f, 0x8e, 0x4b, 0xdb, 0x01
        ]));
        assert!(!startup_approved_enabled(&[
            3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
        ]));
        assert!(!startup_approved_enabled(&[
            2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1
        ]));
    }

    /// Só lê o registro real (não liga nem desliga nada).
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn le_registro_real() {
        println!("autostart habilitado: {}", is_autostart_enabled());
    }
}
