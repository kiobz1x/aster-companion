//! Utilitários compartilhados entre os módulos (constantes Win32, buffers de stream, etc).

/// Flag do `CreateProcess` que impede abrir uma janela de console para processos filhos.
#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x08000000;

/// Acumula bytes de uma resposta em streaming e devolve somente linhas completas.
///
/// Trabalhar em bytes (e não em `String`) é importante: um caractere UTF-8 de vários
/// bytes (ex.: `ç`, `ã`, emojis) pode chegar dividido entre dois chunks da rede.
/// Converter cada chunk separadamente gerava `�` no meio do texto.
#[derive(Debug, Default)]
pub struct LineBuffer {
    buf: Vec<u8>,
}

impl LineBuffer {
    pub fn new() -> Self {
        Self::default()
    }

    /// Adiciona um chunk e devolve as linhas que ficaram completas (sem o `\n`, já com `trim`).
    pub fn push(&mut self, chunk: &[u8]) -> Vec<String> {
        self.buf.extend_from_slice(chunk);
        let mut lines = Vec::new();
        while let Some(nl) = self.buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = self.buf.drain(..=nl).collect();
            let line = String::from_utf8_lossy(&line_bytes[..line_bytes.len() - 1])
                .trim()
                .to_string();
            lines.push(line);
        }
        lines
    }

    /// Devolve o que sobrou sem `\n` final (fim do stream) e esvazia o buffer.
    pub fn finish(&mut self) -> Option<String> {
        if self.buf.is_empty() {
            return None;
        }
        let rest = String::from_utf8_lossy(&std::mem::take(&mut self.buf))
            .trim()
            .to_string();
        if rest.is_empty() {
            None
        } else {
            Some(rest)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn junta_linhas_simples() {
        let mut lb = LineBuffer::new();
        assert_eq!(lb.push(b"ola\nmun"), vec!["ola"]);
        assert_eq!(lb.push(b"do\n"), vec!["mundo"]);
        assert_eq!(lb.finish(), None);
    }

    #[test]
    fn caractere_multibyte_dividido_entre_chunks_nao_corrompe() {
        let texto = "ação\n".as_bytes();
        // "ç" = 0xC3 0xA7 — corta exatamente no meio dele
        let corte = texto.iter().position(|&b| b == 0xC3).unwrap() + 1;
        let mut lb = LineBuffer::new();
        assert!(lb.push(&texto[..corte]).is_empty());
        assert_eq!(lb.push(&texto[corte..]), vec!["ação"]);
    }

    #[test]
    fn emoji_dividido_byte_a_byte() {
        let texto = "oi 😊\n".as_bytes();
        let mut lb = LineBuffer::new();
        let mut out = Vec::new();
        for b in texto {
            out.extend(lb.push(std::slice::from_ref(b)));
        }
        assert_eq!(out, vec!["oi 😊"]);
    }

    #[test]
    fn varias_linhas_no_mesmo_chunk_e_crlf() {
        let mut lb = LineBuffer::new();
        assert_eq!(lb.push(b"a\r\nb\n\nc"), vec!["a", "b", ""]);
        assert_eq!(lb.finish(), Some("c".to_string()));
        assert_eq!(lb.finish(), None);
    }
}
