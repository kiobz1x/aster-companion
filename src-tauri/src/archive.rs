//! Extração e criação de `.zip` em Rust puro (crate `zip`), sem abrir o PowerShell.
//!
//! A extração recusa entradas que escapariam da pasta de destino (`../`, caminho absoluto),
//! links simbólicos e arquivos grandes demais (zip bomb).

use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// Teto do total descompactado. Atualização e skins (com vídeo) ficam bem abaixo disso.
pub const MAX_UNPACKED_BYTES: u64 = 2 * 1024 * 1024 * 1024;

/// Extrai `zip_path` dentro de `dest` (criada se preciso). Devolve quantos arquivos saíram.
pub fn extract_zip(zip_path: &Path, dest: &Path) -> Result<usize, String> {
    extract_zip_limited(zip_path, dest, MAX_UNPACKED_BYTES)
}

fn extract_zip_limited(zip_path: &Path, dest: &Path, max_bytes: u64) -> Result<usize, String> {
    let file = File::open(zip_path).map_err(|e| format!("Erro abrindo .zip: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Arquivo .zip inválido: {e}"))?;
    fs::create_dir_all(dest).map_err(|e| format!("Erro criando pasta de destino: {e}"))?;

    let mut total: u64 = 0;
    let mut files = 0;
    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("Erro lendo .zip: {e}"))?;
        let name = String::from_utf8_lossy(entry.name_raw()).into_owned();
        let Some(rel) = entry.enclosed_name() else {
            return Err(format!("Entrada insegura no .zip: {name}"));
        };
        if entry.is_symlink() {
            return Err(format!("Link simbólico não é permitido no .zip: {name}"));
        }
        let out_path = dest.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| format!("Erro criando pasta: {e}"))?;
            continue;
        }
        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("Erro criando pasta: {e}"))?;
        }
        // Conta o que realmente sai, não o tamanho declarado no cabeçalho (que pode mentir).
        let budget = max_bytes - total;
        let mut out = File::create(&out_path).map_err(|e| format!("Erro criando {name}: {e}"))?;
        let written = io::copy(&mut (&mut entry).take(budget + 1), &mut out)
            .map_err(|e| format!("Erro extraindo {name}: {e}"))?;
        if written > budget {
            drop(out);
            let _ = fs::remove_file(&out_path);
            return Err("Conteúdo do .zip grande demais.".into());
        }
        total += written;
        files += 1;
    }
    Ok(files)
}

/// Compacta o conteúdo de `src_dir` (sem a pasta em si) em `zip_path`.
/// Grava num arquivo temporário e só troca no fim, então um erro não deixa `.zip` pela metade.
pub fn zip_dir(src_dir: &Path, zip_path: &Path) -> Result<usize, String> {
    let mut entries = Vec::new();
    collect_files(src_dir, src_dir, &mut entries)
        .map_err(|e| format!("Erro lendo a pasta: {e}"))?;
    entries.sort();

    let tmp_path = zip_path.with_extension("zip.tmp");
    let result = (|| -> Result<(), String> {
        let file = File::create(&tmp_path).map_err(|e| format!("Erro criando .zip: {e}"))?;
        let mut writer = ZipWriter::new(file);
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        let err = |e: zip::result::ZipError| format!("Erro gravando .zip: {e}");
        for (name, path) in &entries {
            writer.start_file(name.as_str(), options).map_err(err)?;
            let mut src = File::open(path).map_err(|e| format!("Erro lendo {name}: {e}"))?;
            io::copy(&mut src, &mut writer).map_err(|e| format!("Erro gravando {name}: {e}"))?;
        }
        writer
            .finish()
            .map_err(err)?
            .flush()
            .map_err(|e| e.to_string())?;
        fs::rename(&tmp_path, zip_path).map_err(|e| format!("Erro salvando .zip: {e}"))
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    result.map(|_| entries.len())
}

/// Lista arquivos com o nome relativo usado dentro do zip (sempre com `/`).
fn collect_files(root: &Path, dir: &Path, out: &mut Vec<(String, PathBuf)>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let kind = entry.file_type()?;
        if kind.is_dir() {
            collect_files(root, &path, out)?;
        } else if kind.is_file() {
            let rel = path.strip_prefix(root).unwrap_or(&path);
            let name = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/");
            out.push((name, path));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("aster_archive_test_{name}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn write_zip(path: &Path, entries: &[(&str, &[u8])]) {
        let mut w = ZipWriter::new(File::create(path).unwrap());
        for (name, data) in entries {
            w.start_file(*name, SimpleFileOptions::default()).unwrap();
            w.write_all(data).unwrap();
        }
        w.finish().unwrap();
    }

    #[test]
    fn compacta_e_extrai_de_volta_igual() {
        let base = scratch("ida_volta");
        let src = base.join("skin");
        fs::create_dir_all(src.join("sub pasta")).unwrap();
        fs::write(src.join("aster_idle.png"), b"png").unwrap();
        fs::write(src.join("sub pasta").join("walk.mp4"), vec![7u8; 100_000]).unwrap();

        let zip = base.join("skin.zip");
        assert_eq!(zip_dir(&src, &zip).unwrap(), 2);
        assert!(!base.join("skin.zip.tmp").exists());

        let out = base.join("out");
        assert_eq!(extract_zip(&zip, &out).unwrap(), 2);
        assert_eq!(fs::read(out.join("aster_idle.png")).unwrap(), b"png");
        assert_eq!(
            fs::read(out.join("sub pasta").join("walk.mp4")).unwrap(),
            vec![7u8; 100_000]
        );
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn recusa_caminho_que_sai_da_pasta() {
        let base = scratch("traversal");
        let zip = base.join("evil.zip");
        let out = base.join("out");
        for evil in ["../fora.txt", "a/../../fora.txt"] {
            write_zip(&zip, &[("ok.txt", b"ok"), (evil, b"mal")]);
            let err = extract_zip(&zip, &out).unwrap_err();
            assert!(err.contains("insegura"), "{evil}: {err}");
            assert!(!base.join("fora.txt").exists());
        }
        // Caminho absoluto vira relativo: fica dentro do destino, não na raiz do disco
        write_zip(&zip, &[("/abs.txt", b"x"), ("C:/Windows/x.txt", b"y")]);
        extract_zip(&zip, &out).unwrap();
        assert_eq!(fs::read(out.join("abs.txt")).unwrap(), b"x");
        assert_eq!(fs::read(out.join("Windows").join("x.txt")).unwrap(), b"y");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn recusa_conteudo_grande_demais() {
        let base = scratch("bomba");
        let zip = base.join("big.zip");
        write_zip(&zip, &[("a.bin", &[0u8; 600]), ("b.bin", &[0u8; 600])]);
        let out = base.join("out");
        assert!(extract_zip_limited(&zip, &out, 1000)
            .unwrap_err()
            .contains("grande demais"));
        assert!(!out.join("b.bin").exists());
        assert_eq!(extract_zip_limited(&zip, &out, 1200).unwrap(), 2);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn arquivo_que_nao_e_zip_da_erro_claro() {
        let base = scratch("nao_zip");
        let fake = base.join("x.zip");
        fs::write(&fake, b"isto nao e um zip").unwrap();
        assert!(extract_zip(&fake, &base.join("out"))
            .unwrap_err()
            .contains("inválido"));
        let _ = fs::remove_dir_all(&base);
    }
}

#[cfg(test)]
mod compat_tests {
    /// Extrai um .zip real (ex.: feito pelo Compress-Archive antigo): `ASTER_TEST_ZIP=caminho`.
    #[test]
    #[ignore]
    fn extrai_zip_real() {
        let zip = std::path::PathBuf::from(std::env::var("ASTER_TEST_ZIP").unwrap());
        let out = std::env::temp_dir().join("aster_archive_compat_out");
        let _ = std::fs::remove_dir_all(&out);
        let n = super::extract_zip(&zip, &out).unwrap();
        let mut files: Vec<_> = walk(&out);
        files.sort();
        println!("{n} arquivos: {files:?}");
        let _ = std::fs::remove_dir_all(&out);
    }

    /// Gera um .zip de uma pasta real para conferir em outro programa: `ASTER_TEST_SRC` / `ASTER_TEST_OUT`.
    #[test]
    #[ignore]
    fn gera_zip_real() {
        let src = std::path::PathBuf::from(std::env::var("ASTER_TEST_SRC").unwrap());
        let out = std::path::PathBuf::from(std::env::var("ASTER_TEST_OUT").unwrap());
        println!("{} arquivos", super::zip_dir(&src, &out).unwrap());
    }

    fn walk(dir: &std::path::Path) -> Vec<String> {
        let mut v = Vec::new();
        for e in std::fs::read_dir(dir).unwrap() {
            let p = e.unwrap().path();
            if p.is_dir() {
                v.extend(walk(&p));
            } else {
                v.push(
                    p.strip_prefix(std::env::temp_dir())
                        .unwrap()
                        .display()
                        .to_string(),
                );
            }
        }
        v
    }
}
