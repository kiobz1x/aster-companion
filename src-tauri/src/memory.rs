use crate::config::find_project_root;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

const MAX_FACTS: usize = 50;
const MAX_TASKS: usize = 50;

fn memory_lock() -> &'static Mutex<()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    LOCK.get_or_init(|| Mutex::new(()))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TodoItem {
    pub id: u64,
    pub text: String,
    pub done: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct MemoryStore {
    #[serde(default)]
    facts: Vec<String>,
    #[serde(default)]
    tasks: Vec<TodoItem>,
}

fn memory_file_path() -> Result<PathBuf, String> {
    if let Some(root) = find_project_root() {
        return Ok(root.join("memory.json"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            return Ok(dir.join("memory.json"));
        }
    }
    std::env::current_dir()
        .map(|d| d.join("memory.json"))
        .map_err(|e| format!("Não foi possível localizar pasta para memory.json: {e}"))
}

fn load_store() -> Result<MemoryStore, String> {
    let path = memory_file_path()?;
    if !path.is_file() {
        return Ok(MemoryStore::default());
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("Erro lendo memory.json: {e}"))?;
    serde_json::from_str(&content).map_err(|e| format!("memory.json inválido: {e}"))
}

fn save_store(store: &MemoryStore) -> Result<(), String> {
    let path = memory_file_path()?;
    let json = serde_json::to_string_pretty(store)
        .map_err(|e| format!("Erro serializando memória: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Erro salvando memory.json: {e}"))
}

#[tauri::command]
pub fn memory_list() -> Result<Vec<String>, String> {
    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    Ok(load_store()?.facts)
}

#[tauri::command]
pub fn memory_add(fact: String) -> Result<Vec<String>, String> {
    let clean = fact.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.is_empty() {
        return Err("Fato vazio.".into());
    }

    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    let mut store = load_store()?;
    let lower = clean.to_lowercase();
    if !store.facts.iter().any(|f| f.to_lowercase() == lower) {
        store.facts.push(clean);
        if store.facts.len() > MAX_FACTS {
            let excess = store.facts.len() - MAX_FACTS;
            store.facts.drain(0..excess);
        }
        save_store(&store)?;
    }
    Ok(store.facts)
}

#[tauri::command]
pub fn memory_remove(query: String) -> Result<usize, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(0);
    }

    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    let mut store = load_store()?;
    let before = store.facts.len();

    // Permite remover pelo número (1-based) ou por texto contido no fato
    if let Ok(idx) = trimmed.parse::<usize>() {
        if idx >= 1 && idx <= store.facts.len() {
            store.facts.remove(idx - 1);
            save_store(&store)?;
            return Ok(1);
        }
        return Ok(0);
    }

    let q_low = trimmed.to_lowercase();
    store.facts.retain(|f| !f.to_lowercase().contains(&q_low));
    let removed = before - store.facts.len();
    if removed > 0 {
        save_store(&store)?;
    }
    Ok(removed)
}

#[tauri::command]
pub fn memory_clear() -> Result<(), String> {
    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    let mut store = load_store()?;
    store.facts.clear();
    save_store(&store)
}

#[tauri::command]
pub fn tasks_list() -> Result<Vec<TodoItem>, String> {
    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    Ok(load_store()?.tasks)
}

#[tauri::command]
pub fn tasks_add(text: String) -> Result<Vec<TodoItem>, String> {
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.is_empty() {
        return Err("Tarefa vazia.".into());
    }
    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    let mut store = load_store()?;
    let next_id = store.tasks.iter().map(|t| t.id).max().unwrap_or(0) + 1;
    store.tasks.push(TodoItem {
        id: next_id,
        text: clean,
        done: false,
    });
    if store.tasks.len() > MAX_TASKS {
        let excess = store.tasks.len() - MAX_TASKS;
        store.tasks.drain(0..excess);
    }
    save_store(&store)?;
    Ok(store.tasks)
}

#[tauri::command]
pub fn tasks_toggle(id: u64) -> Result<Vec<TodoItem>, String> {
    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    let mut store = load_store()?;
    if let Some(item) = store.tasks.iter_mut().find(|t| t.id == id) {
        item.done = !item.done;
        save_store(&store)?;
    }
    Ok(store.tasks)
}

#[tauri::command]
pub fn tasks_remove(query: String) -> Result<Vec<TodoItem>, String> {
    let trimmed = query.trim();
    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    let mut store = load_store()?;
    let before = store.tasks.len();
    if let Ok(id) = trimmed.parse::<u64>() {
        store.tasks.retain(|t| t.id != id);
    } else {
        let low = trimmed.to_lowercase();
        store
            .tasks
            .retain(|t| !t.text.to_lowercase().contains(&low));
    }
    if store.tasks.len() != before {
        save_store(&store)?;
    }
    Ok(store.tasks)
}

#[tauri::command]
pub fn tasks_clear_done() -> Result<Vec<TodoItem>, String> {
    let _guard = memory_lock()
        .lock()
        .map_err(|_| "Lock memória falhou".to_string())?;
    let mut store = load_store()?;
    let before = store.tasks.len();
    store.tasks.retain(|t| !t.done);
    if store.tasks.len() != before {
        save_store(&store)?;
    }
    Ok(store.tasks)
}
