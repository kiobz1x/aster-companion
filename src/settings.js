const invoke = window.__TAURI__?.core?.invoke;
const tauriEvent = window.__TAURI__?.event;
const statusMsg = document.getElementById('status-msg');
const saveBtn = document.getElementById('save-btn');
const memList = document.getElementById('mem-list');
const docsList = document.getElementById('docs-list');
const skinsList = document.getElementById('skins-list');
const themesGrid = document.getElementById('themes-grid');
const newMemInput = document.getElementById('new-mem-input');
const ttsCb = document.getElementById('tts_enabled_cb');
const particlesCb = document.getElementById('particles_enabled_cb');
const lolCb = document.getElementById('lol_enabled_cb');
const spriteScaleInput = document.getElementById('sprite_scale');
const spriteScaleLabel = document.getElementById('sprite_scale_label');
const aiProviderSel = document.getElementById('ai_provider');
const ollamaCard = document.getElementById('ollama-card');
const cloudCard = document.getElementById('cloud-card');
const cloudPresetSel = document.getElementById('cloud_preset');
const ttsVolumeInput = document.getElementById('tts_volume');
const ttsVolumeLabel = document.getElementById('tts_volume_label');
let loadedActiveSkin = 'padrao';
let loadedUiTheme = 'gothic';
let hasUnsavedChanges = false;

const CLOUD_PRESETS = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    model: 'gemini-3.5-flash-lite',
    models: ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
  },
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'llama-3.1-8b-instant',
    models: ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile', 'meta-llama/llama-4-scout-17b-16e-instruct'],
  },
  openrouter: {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'google/gemini-2.5-flash',
    models: ['google/gemini-2.5-flash', 'openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku'],
  },
  openai: {
    url: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1-nano'],
  },
};

const TEXT_FIELDS = [
  'ai_provider', 'ollama_url', 'ollama_model', 'ollama_vision_model',
  'cloud_url', 'cloud_model', 'cloud_api_key',
  'hermes_url', 'hermes_model', 'hermes_key', 'discord_webhook_url',
  'whisper_model', 'tts_provider', 'fish_api_key', 'fish_voice_id', 'fish_model',
  'user_name', 'user_city', 'custom_accent', 'custom_bg', 'fullscreen_mode', 'personality', 'personality_custom'
];

function setStatus(msg, isErr = false) {
  statusMsg.textContent = msg;
  statusMsg.style.color = isErr ? '#fca5a5' : 'var(--accent-soft)';
}

function markDirty() {
  saveBtn.style.display = 'inline-flex';
  if (hasUnsavedChanges) return;
  hasUnsavedChanges = true;
  saveBtn.classList.add('dirty');
  setStatus('Alterações não salvas — clique em Salvar Configurações.');
}

function clearDirty() {
  hasUnsavedChanges = false;
  saveBtn.classList.remove('dirty');
}

// Navegação principal (5 abas)
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    const needsSave = btn.dataset.tab === 'cerebro' || btn.dataset.tab === 'voz' || btn.dataset.tab === 'integracoes' || hasUnsavedChanges;
    saveBtn.style.display = needsSave ? 'inline-flex' : 'none';
    // Sem botão Salvar, avisa que a aba grava sozinha (antes parecia que o botão tinha sumido).
    if (!hasUnsavedChanges) {
      setStatus(needsSave ? 'Salvo localmente no .env' : '✓ Nesta aba as mudanças são salvas na hora.');
    }
    if (btn.dataset.tab === 'visual') { loadSkins(); renderThemes(); }
    if (btn.dataset.tab === 'memoria') { loadMemories(); loadDocs(); loadTasks(); }
  });
});

// Sub-abas internas (Visual)
document.querySelectorAll('.subtabs').forEach((group) => {
  const buttons = group.querySelectorAll('.subtab-btn');
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const section = group.closest('.panel');
      buttons.forEach((b) => b.classList.remove('active'));
      section.querySelectorAll('.subpanel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`sub-${btn.dataset.sub}`).classList.add('active');
      if (btn.dataset.sub === 'skins') loadSkins();
      if (btn.dataset.sub === 'cores') renderThemes();
      if (btn.dataset.sub === 'pomodoro') requestRemindersList();
      if (btn.dataset.sub === 'tarefas') loadTasks();
    });
  });
});

function syncProviderCards() {
  const isCloud = aiProviderSel.value === 'cloud';
  ollamaCard.style.display = isCloud ? 'none' : 'flex';
  cloudCard.style.display = isCloud ? 'flex' : 'none';
}
aiProviderSel.addEventListener('change', () => { syncProviderCards(); markDirty(); });
cloudPresetSel.addEventListener('change', () => {
  const p = CLOUD_PRESETS[cloudPresetSel.value];
  if (!p) return;
  document.getElementById('cloud_url').value = p.url;
  populateModelSelect(document.getElementById('cloud_model'), p.models, p.model, p.model);
  markDirty();
});

// Marca como "não salvo" quando qualquer campo manual for editado
TEXT_FIELDS.forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', markDirty);
});
ttsCb.addEventListener('change', markDirty);
ttsVolumeInput.addEventListener('input', () => {
  ttsVolumeLabel.textContent = `${ttsVolumeInput.value}%`;
  markDirty();
});

['toggle-key:hermes_key', 'toggle-fish-key:fish_api_key', 'toggle-cloud-key:cloud_api_key'].forEach((pair) => {
  const [btnId, inputId] = pair.split(':');
  document.getElementById(btnId).addEventListener('click', () => {
    const el = document.getElementById(inputId);
    el.type = el.type === 'password' ? 'text' : 'password';
  });
});

spriteScaleInput.addEventListener('input', () => {
  spriteScaleLabel.textContent = `${spriteScaleInput.value}%`;
});
spriteScaleInput.addEventListener('change', async () => {
  const ok = await saveAll(true);
  if (ok) setStatus(`Tamanho da Aster ajustado para ${spriteScaleInput.value}%.`);
});
particlesCb.addEventListener('change', async () => {
  const ok = await saveAll(true);
  if (ok) setStatus(particlesCb.checked ? 'Partículas sutis ativadas.' : 'Partículas desativadas.');
});
lolCb.addEventListener('change', async () => {
  const ok = await saveAll(true);
  if (ok) setStatus(lolCb.checked ? 'Modo Jogo ativado.' : 'Modo Jogo desativado.');
});
document.getElementById('fullscreen_mode').addEventListener('change', async () => {
  const ok = await saveAll(true);
  if (ok) setStatus('Comportamento em tela cheia atualizado.');
});
document.getElementById('personality').addEventListener('change', async () => {
  const ok = await saveAll(true);
  if (ok) setStatus('Personalidade da Aster atualizada.');
});
const fishFieldsWrap = document.getElementById('fish-fields-wrap');
function syncTtsProviderUI() {
  const prov = document.getElementById('tts_provider')?.value || 'auto';
  if (fishFieldsWrap) fishFieldsWrap.style.display = prov === 'edge' ? 'none' : 'flex';
}
document.getElementById('tts_provider').addEventListener('change', async () => {
  syncTtsProviderUI();
  const ok = await saveAll(true);
  if (ok) setStatus('Motor de voz atualizado.');
});
const customAccentInput = document.getElementById('custom_accent');
const customAccentPicker = document.getElementById('custom_accent_picker');
const customBgInput = document.getElementById('custom_bg');
const customBgPicker = document.getElementById('custom_bg_picker');
customAccentPicker.addEventListener('input', () => {
  customAccentInput.value = customAccentPicker.value;
  window.applyAsterTheme?.(loadedUiTheme, customAccentInput.value, customBgInput.value);
});
customAccentPicker.addEventListener('change', async () => {
  const ok = await saveAll(true);
  if (ok) setStatus('Cor de destaque atualizada.');
});
customBgPicker.addEventListener('input', () => {
  customBgInput.value = customBgPicker.value;
  window.applyAsterTheme?.(loadedUiTheme, customAccentInput.value, customBgInput.value);
});
customBgPicker.addEventListener('change', async () => {
  const ok = await saveAll(true);
  if (ok) setStatus('Cor de fundo atualizada.');
});
document.getElementById('reset-accent-btn').addEventListener('click', async () => {
  customAccentInput.value = '';
  customBgInput.value = '';
  const t = window.applyAsterTheme?.(loadedUiTheme, '', '');
  if (t?.accent) customAccentPicker.value = t.accent;
  if (t?.bgMid) customBgPicker.value = t.bgMid;
  const ok = await saveAll(true);
  if (ok) setStatus('Cores padrão do tema restauradas.');
});

function populateModelSelect(selectEl, models, currentValue, fallbackDefault) {
  const target = (currentValue || fallbackDefault || '').trim();
  const set = new Set(models || []);
  if (target) set.add(target);
  selectEl.innerHTML = '';
  Array.from(set).forEach((name) => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    selectEl.appendChild(opt);
  });
  if (target) selectEl.value = target;
}

async function refreshOllamaModels(keepChatVal, keepVisionVal) {
  const chatSel = document.getElementById('ollama_model');
  const visionSel = document.getElementById('ollama_vision_model');
  const curChat = keepChatVal !== undefined ? keepChatVal : chatSel.value;
  const curVision = keepVisionVal !== undefined ? keepVisionVal : visionSel.value;
  let models = [];
  try {
    models = (await invoke('list_ollama_models')) || [];
  } catch (_) {}
  populateModelSelect(chatSel, models, curChat, 'qwen3:4b-instruct');
  populateModelSelect(visionSel, models, curVision, 'qwen2.5vl:3b');
  return models.length;
}
document.getElementById('refresh-models-btn').addEventListener('click', async () => {
  const n = await refreshOllamaModels();
  setStatus(n ? `${n} modelo(s) encontrado(s) no Ollama.` : 'Ollama offline ou sem modelos instalados.', !n);
});

const cloudModelSel = document.getElementById('cloud_model');
cloudModelSel.addEventListener('change', markDirty);
document.getElementById('refresh-cloud-models-btn').addEventListener('click', async () => {
  const btn = document.getElementById('refresh-cloud-models-btn');
  btn.disabled = true;
  setStatus('Consultando modelos disponíveis na sua conta...');
  const ok = await saveAll(true);
  if (!ok) {
    btn.disabled = false;
    return;
  }
  try {
    const models = (await invoke('list_cloud_models')) || [];
    if (!models.length) {
      setStatus('Nenhum modelo retornado por este provedor.', true);
      return;
    }
    const cur = cloudModelSel.value.trim();
    populateModelSelect(cloudModelSel, models, cur, models[0]);
    setStatus(`${models.length} modelo(s) carregado(s) na lista!`);
  } catch (e) {
    setStatus(`Erro listando modelos: ${e}`, true);
  } finally {
    btn.disabled = false;
  }
});

async function refreshHealth() {
  try {
    const h = await invoke('check_services_health');
    const setDot = (id, state) => {
      const el = document.getElementById(id);
      el.classList.remove('ok', 'off', 'idle');
      el.classList.add(state);
    };
    const usingCloud = h.ai_provider === 'cloud';
    // Só fica vermelho se o motor PRINCIPAL escolhido estiver indisponível; opcionais ficam cinza neutro
    setDot('dot-ollama', h.ollama_ok ? 'ok' : (usingCloud ? 'idle' : 'off'));
    setDot('dot-cloud', h.cloud_configured ? 'ok' : (usingCloud ? 'off' : 'idle'));
    setDot('dot-fish', h.fish_configured ? 'ok' : 'idle');
    setDot('dot-hermes', h.hermes_ok ? 'ok' : 'idle');
    const obCard = document.getElementById('onboarding-card');
    if (obCard && !obCard.dataset.dismissed) {
      obCard.style.display = (!h.ollama_ok && !h.cloud_configured) ? 'flex' : 'none';
    }
  } catch (_) {}
}
document.getElementById('refresh-health').addEventListener('click', refreshHealth);

const onboardingCard = document.getElementById('onboarding-card');
document.getElementById('toggle-onboarding-btn').addEventListener('click', () => {
  const opening = onboardingCard.style.display === 'none';
  onboardingCard.style.display = opening ? 'flex' : 'none';
  if (!opening) onboardingCard.dataset.dismissed = '1';
});
document.getElementById('close-onboarding-btn').addEventListener('click', () => {
  onboardingCard.style.display = 'none';
  onboardingCard.dataset.dismissed = '1';
});
const pickCloudOnboarding = (presetKey, keyUrl) => {
  aiProviderSel.value = 'cloud';
  syncProviderCards();
  cloudPresetSel.value = presetKey;
  const p = CLOUD_PRESETS[presetKey];
  if (p) {
    document.getElementById('cloud_url').value = p.url;
    populateModelSelect(cloudModelSel, p.models, p.model, p.model);
  }
  markDirty();
  invoke?.('open_url', { url: keyUrl })?.catch(() => {});
  document.getElementById('cloud_api_key')?.focus();
};
document.getElementById('ob-pick-gemini').addEventListener('click', () => {
  pickCloudOnboarding('gemini', 'https://aistudio.google.com/apikey');
});
document.getElementById('ob-pick-groq').addEventListener('click', () => {
  pickCloudOnboarding('groq', 'https://console.groq.com/keys');
});

// Liga/desliga vindo do Rust: booleano (atual) ou '0'/'1' (versões antigas). Ausente = ligado.
function isOn(v) {
  return v !== false && v !== '0' && v !== 0;
}

function collectConfig() {
  const cfg = {
    tts_enabled: ttsCb.checked,
    tts_volume: Number(ttsVolumeInput.value || 70),
    active_skin: loadedActiveSkin || 'padrao',
    ui_theme: loadedUiTheme || 'gothic',
    particles_enabled: particlesCb.checked,
    sprite_scale: Number(spriteScaleInput.value || 100),
    lol_enabled: lolCb.checked,
  };
  TEXT_FIELDS.forEach((k) => {
    cfg[k] = document.getElementById(k).value.trim();
  });
  return cfg;
}

async function loadSettings() {
  try {
    const cfg = await invoke('get_settings');
    await refreshOllamaModels(cfg.ollama_model, cfg.ollama_vision_model);
    TEXT_FIELDS.forEach((k) => {
      const el = document.getElementById(k);
      if (el && cfg[k] !== undefined && k !== 'ollama_model' && k !== 'ollama_vision_model' && k !== 'cloud_model') {
        el.value = cfg[k];
      }
    });
    const matchedPreset = Object.entries(CLOUD_PRESETS).find(([, p]) => (cfg.cloud_url || '').includes(new URL(p.url).hostname));
    if (matchedPreset) {
      cloudPresetSel.value = matchedPreset[0];
      populateModelSelect(cloudModelSel, matchedPreset[1].models, cfg.cloud_model, matchedPreset[1].model);
    } else {
      populateModelSelect(cloudModelSel, [cfg.cloud_model || 'gemini-3.5-flash-lite'], cfg.cloud_model, 'gemini-3.5-flash-lite');
    }
    syncProviderCards();
    ttsCb.checked = isOn(cfg.tts_enabled);
    particlesCb.checked = isOn(cfg.particles_enabled);
    lolCb.checked = isOn(cfg.lol_enabled);
    const vol = Number(cfg.tts_volume ?? 70);
    const clampedVol = Number.isFinite(vol) ? Math.max(0, Math.min(100, vol)) : 70;
    ttsVolumeInput.value = String(clampedVol);
    ttsVolumeLabel.textContent = `${clampedVol}%`;
    const sc = Number(cfg.sprite_scale ?? 100);
    const clampedSc = Number.isFinite(sc) ? Math.max(75, Math.min(130, sc)) : 100;
    spriteScaleInput.value = String(clampedSc);
    spriteScaleLabel.textContent = `${clampedSc}%`;
    loadedActiveSkin = cfg.active_skin || 'padrao';
    loadedUiTheme = cfg.ui_theme || 'gothic';
    const cAcc = (cfg.custom_accent || '').trim();
    const cBg = (cfg.custom_bg || '').trim();
    const applied = window.applyAsterTheme?.(loadedUiTheme, cAcc, cBg);
    customAccentPicker.value = /^#[0-9a-f]{6}$/i.test(cAcc) ? cAcc : (applied?.accent || '#8b5cf6');
    customBgPicker.value = /^#[0-9a-f]{6}$/i.test(cBg) ? cBg : (applied?.bgMid || '#0b0914');
    syncTtsProviderUI();
    renderThemes();
    clearDirty();
  } catch (e) {
    setStatus(`Erro ao carregar: ${e}`, true);
  }
}

async function saveAll(silent = false) {
  try {
    await invoke('save_settings', { cfg: collectConfig() });
    await invoke('stop_voice').catch(() => {});
    clearDirty();
    refreshHealth();
    if (!silent) setStatus('Configurações salvas.');
    return true;
  } catch (e) {
    setStatus(`Erro ao salvar: ${e}`, true);
    return false;
  }
}
saveBtn.addEventListener('click', () => saveAll(false));

document.getElementById('test-ai-btn').addEventListener('click', async () => {
  const btn = document.getElementById('test-ai-btn');
  btn.disabled = true;
  setStatus('Testando conexão com a IA...');
  const ok = await saveAll(true);
  if (!ok) {
    btn.disabled = false;
    return;
  }
  try {
    const res = await invoke('test_ai_connection');
    setStatus(res || 'Conexão com a IA OK.');
  } catch (e) {
    setStatus(`Erro na IA: ${e}`, true);
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('test-voice-btn').addEventListener('click', async () => {
  setStatus('Testando voz no Fish Audio...');
  const ok = await saveAll(true);
  if (!ok) return;
  try {
    const nm = document.getElementById('user_name')?.value?.trim();
    const payload = await invoke('synthesize_fish_speech', {
      text: nm ? `E aí ${nm}, teste de voz da Aster no Fish Audio.` : 'E aí, teste de voz da Aster no Fish Audio.'
    });
    if (!payload || !payload.audio_base64) {
      setStatus('Ative a voz primeiro.', true);
      return;
    }
    if (payload.mime === 'edge-neural') {
      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices();
      const pick =
        voices.find((v) => /thalita.*natural|francisca.*natural/i.test(v.name)) ||
        voices.find((v) => /natural/i.test(v.name) && /pt-BR/i.test(v.lang)) ||
        voices.find((v) => /pt-BR/i.test(v.lang));
      const utt = new SpeechSynthesisUtterance(payload.audio_base64);
      utt.lang = 'pt-BR';
      if (pick) utt.voice = pick;
      utt.rate = 1.04;
      utt.pitch = 1.05;
      utt.volume = Math.max(0, Math.min(1, Number(ttsVolumeInput.value || 70) / 100));
      window.speechSynthesis.speak(utt);
      setStatus(`Voz neural grátis reproduzida (${pick ? pick.name : 'pt-BR'}).`);
      return;
    }
    const bin = atob(payload.audio_base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: payload.mime }));
    const audio = new Audio(url);
    audio.volume = Math.max(0, Math.min(1, Number(ttsVolumeInput.value || 70) / 100));
    audio.onended = () => URL.revokeObjectURL(url);
    await audio.play();
    setStatus('Áudio reproduzido com sucesso.');
  } catch (e) {
    setStatus(`Erro Fish Audio: ${e}`, true);
  }
});

function renderThemes() {
  if (!themesGrid || !window.ASTER_THEMES) return;
  themesGrid.innerHTML = '';
  Object.entries(window.ASTER_THEMES).forEach(([id, t]) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `theme-card ${loadedUiTheme === id ? 'active' : ''}`;
    card.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;width:100%">
        <div class="swatches">
          <span class="swatch" style="background:${t.bgGlow}"></span>
          <span class="swatch" style="background:${t.accent}"></span>
          <span class="swatch" style="background:${t.accentSoft}"></span>
        </div>
        ${loadedUiTheme === id ? '<span class="badge">Ativo</span>' : ''}
      </div>
      <div style="font-size:12.5px;font-weight:600;color:#f5f3ff">${t.name}</div>
      <div style="font-size:11px;color:#a1a1aa;line-height:1.35">${t.desc}</div>
    `;
    card.addEventListener('click', async () => {
      loadedUiTheme = id;
      customAccentInput.value = '';
      customBgInput.value = '';
      const applied = window.applyAsterTheme?.(id, '', '');
      if (applied?.accent) customAccentPicker.value = applied.accent;
      if (applied?.bgMid) customBgPicker.value = applied.bgMid;
      renderThemes();
      const ok = await saveAll(true);
      if (ok) setStatus(`Tema "${t.name}" aplicado.`);
    });
    themesGrid.appendChild(card);
  });
}

async function loadMemories() {
  try {
    const facts = (await invoke('memory_list')) || [];
    document.getElementById('mem-count').textContent = String(facts.length);
    memList.innerHTML = '';
    if (!facts.length) {
      memList.innerHTML = '<div class="mem-empty">Nenhum fato salvo ainda. Adicione acima ou diga "Aster, lembra que...".</div>';
      return;
    }
    facts.forEach((fact, idx) => {
      const row = document.createElement('div');
      row.className = 'mem-item';
      const span = document.createElement('span');
      span.textContent = `${idx + 1}. ${fact}`;
      const del = makeTrashButton('Apagar este fato', async () => {
        await invoke('memory_remove', { query: String(idx + 1) });
        await invoke('notify_memories_updated').catch(() => {});
        loadMemories();
        setStatus('Memória removida.');
      });
      row.append(span, del);
      memList.appendChild(row);
    });
  } catch (e) {
    setStatus(`Erro nas memórias: ${e}`, true);
  }
}

async function addMemory() {
  const fact = newMemInput.value.trim();
  if (!fact) return;
  newMemInput.value = '';
  await invoke('memory_add', { fact });
  await invoke('notify_memories_updated').catch(() => {});
  loadMemories();
  setStatus('Memória adicionada.');
}
document.getElementById('add-mem-btn').addEventListener('click', addMemory);
newMemInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addMemory(); });

async function loadDocs() {
  try {
    const docs = (await invoke('docs_list')) || [];
    document.getElementById('doc-count').textContent = String(docs.length);
    docsList.innerHTML = '';
    if (!docs.length) {
      docsList.innerHTML = '<div class="mem-empty">Nenhum arquivo de apoio. Clique em "Abrir pasta" e solte arquivos .txt, .md, .json ou .csv lá dentro.</div>';
      return;
    }
    docs.forEach((d) => {
      const row = document.createElement('div');
      row.className = 'mem-item';
      row.innerHTML = `<span style="display:inline-flex;align-items:center;gap:7px"><svg class="ico ico-sm" style="color:var(--accent-bright)" viewBox="0 0 24 24"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>${escHtml(d.name)}</span><small class="mono" style="color:#a1a1aa">${d.size_kb} KB</small>`;
      docsList.appendChild(row);
    });
  } catch (e) {
    setStatus(`Erro lendo arquivos: ${e}`, true);
  }
}
document.getElementById('open-docs-btn').addEventListener('click', () => invoke('docs_open_folder').catch(() => {}));
document.getElementById('refresh-docs-btn').addEventListener('click', loadDocs);

const tasksList = document.getElementById('tasks-list');
const newTaskInput = document.getElementById('new-task-input');

async function loadTasks() {
  if (!tasksList) return;
  try {
    const items = (await invoke('tasks_list')) || [];
    const pendingCount = items.filter((t) => !t.done).length;
    document.getElementById('task-count').textContent = `${pendingCount}/${items.length}`;
    tasksList.innerHTML = '';
    if (!items.length) {
      tasksList.innerHTML = '<div class="mem-empty">Nenhuma tarefa ainda. Adicione acima ou peça no chat ("adiciona na lista: ...").</div>';
      return;
    }
    items.forEach((t) => {
      const row = document.createElement('div');
      row.className = 'mem-item';
      const left = document.createElement('label');
      left.style.cssText = 'display:inline-flex;align-items:center;gap:8px;cursor:pointer;flex:1;min-width:0';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(t.done);
      cb.style.accentColor = 'var(--accent)';
      cb.addEventListener('change', async () => {
        await invoke('tasks_toggle', { id: t.id });
        loadTasks();
      });
      const span = document.createElement('span');
      span.textContent = t.text;
      if (t.done) {
        span.style.textDecoration = 'line-through';
        span.style.color = '#71717a';
      }
      left.append(cb, span);
      const del = makeTrashButton('Apagar esta tarefa', async () => {
        await invoke('tasks_remove', { query: String(t.id) });
        loadTasks();
      });
      row.append(left, del);
      tasksList.appendChild(row);
    });
  } catch (e) {
    setStatus(`Erro nas tarefas: ${e}`, true);
  }
}

async function addTask() {
  const txt = (newTaskInput?.value || '').trim();
  if (!txt) return;
  newTaskInput.value = '';
  await invoke('tasks_add', { text: txt });
  loadTasks();
  setStatus('Tarefa adicionada.');
}
document.getElementById('add-task-btn')?.addEventListener('click', addTask);
newTaskInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') addTask(); });
document.getElementById('clear-done-tasks-btn')?.addEventListener('click', async () => {
  await invoke('tasks_clear_done');
  loadTasks();
  setStatus('Tarefas concluídas limpas.');
});

const SKIN_ESSENTIALS = [
  { key: 'idle',   file: 'aster_idle.png',   label: 'Parada (base)' },
  { key: 'talk',   file: 'aster_talk.png',   label: 'Falando (ou talk_calm)', alt: 'talk_calm' },
  { key: 'think',  file: 'aster_think.png',  label: 'Pensando (serve p/ escutando)' },
  { key: 'sleepy', file: 'aster_sleepy.png', label: 'Com sono / inativa' },
  { key: 'drag',   file: 'aster_drag.png',   label: 'Sendo segurada' },
  { key: 'sit',    file: 'aster_sit.png',    label: 'Sentada na janela' },
];
const SKIN_EXPRESSIONS = [
  { key: 'smug',  file: 'aster_smug.png',  label: 'Convencida / zueira' },
  { key: 'angry', file: 'aster_angry.png', label: 'Irritada / chacoalhada' },
  { key: 'blink', file: 'aster_blink.png', label: 'Piscando' },
];
const SKIN_EXTRAS = [
  { key: 'talk_calm', file: 'aster_talk_calm.png', label: 'Fala calma (variação)' },
  { key: 'listen',    file: 'aster_listen.png',    label: 'Escutando no microfone' },
  { key: 'music',     file: 'aster_music.png',     label: 'Curtindo música' },
];

const SVG_CHECK_OK = `<svg class="ico ico-sm" style="color:#34d399" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>`;
const SVG_CHECK_EMPTY = `<svg class="ico ico-sm" style="color:#52525b" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/></svg>`;
const SVG_SPARKLE = `<svg class="ico ico-sm" style="color:var(--accent-bright)" viewBox="0 0 24 24"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>`;
const SVG_LIST = `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg>`;
const SVG_UPLOAD = `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>`;
const SVG_EXPORT = `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>`;
const SVG_TRASH = `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`;

// Botão de lixeira discreto para listas (Memória, Tarefas): aparece forte ao passar o mouse.
function makeTrashButton(label, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-del';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = SVG_TRASH;
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      await onClick();
    } finally {
      btn.disabled = false;
    }
  });
  return btn;
}

let installedSkinIds = new Set();

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderChecklistGroup(title, items, keySet) {
  const rows = items.map((it) => {
    const ok = keySet.has(it.key) || (it.alt && keySet.has(it.alt));
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:${ok ? '#e4e4e7' : '#a1a1aa'}">
      <span style="display:inline-flex;align-items:center;gap:6px">${ok ? SVG_CHECK_OK : SVG_CHECK_EMPTY} ${it.label}</span>
      <span class="file-pill ${ok ? 'ok' : ''}">${it.file}</span>
    </div>`;
  }).join('');
  return `<div style="margin-top:8px"><div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--accent-bright);margin-bottom:5px">${title}</div><div style="display:flex;flex-direction:column;gap:4px">${rows}</div></div>`;
}

const SVG_MORE = `<svg class="ico ico-sm" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>`;
const SVG_CHECK_BADGE = `<svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>`;

// Menu "⋯" e janela de checklist: só um aberto por vez, fecham com clique fora ou Esc.
function closeSkinMenus() {
  document.querySelectorAll('.skin-menu.open').forEach((m) => m.classList.remove('open'));
}
function closeSkinDialog() {
  document.querySelector('.skin-dialog')?.remove();
}
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('.skin-menu, .skin-more-btn')) closeSkinMenus();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeSkinMenus();
    closeSkinDialog();
  }
});

function openSkinChecklist(s, keySet, walkCount) {
  closeSkinDialog();
  const overlay = document.createElement('div');
  overlay.className = 'skin-dialog';
  const box = document.createElement('div');
  box.className = 'skin-dialog-box';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', `Checklist da skin ${s.name}`);

  const head = document.createElement('div');
  head.className = 'skin-dialog-head';
  const title = document.createElement('strong');
  title.textContent = `Checklist — ${s.name}`;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn btn-ghost btn-sm';
  closeBtn.type = 'button';
  closeBtn.textContent = 'Fechar';
  closeBtn.addEventListener('click', closeSkinDialog);
  head.append(title, closeBtn);

  const body = document.createElement('div');
  body.className = 'skin-dialog-body';
  // Só textos fixos e números aqui; o nome da skin entra via textContent acima.
  body.innerHTML =
    renderChecklistGroup('Essenciais (mínimo para ficar completa)', SKIN_ESSENTIALS, keySet) +
    renderChecklistGroup('Expressões recomendadas', SKIN_EXPRESSIONS, keySet) +
    renderChecklistGroup('Extras opcionais', SKIN_EXTRAS, keySet) +
    `<div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;font-size:11.5px;color:${walkCount === 8 ? '#e4e4e7' : '#a1a1aa'}">
      <span style="display:inline-flex;align-items:center;gap:6px">${walkCount === 8 ? SVG_CHECK_OK : SVG_CHECK_EMPTY} Caminhada (walk ${walkCount}/8 frames)</span>
      <span class="file-pill ${walkCount === 8 ? 'ok' : ''}">aster_walk_1..8.png</span>
    </div>`;

  box.append(head, body);
  overlay.appendChild(box);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeSkinDialog(); });
  document.body.appendChild(overlay);
  closeBtn.focus();
}

async function activateSkin(s) {
  try {
    await invoke('skins_set_active', { skinId: s.id });
    loadedActiveSkin = s.id;
    setStatus(`Skin "${s.name}" ativada.`);
    loadSkins();
  } catch (e) {
    setStatus(`Erro ao trocar skin: ${e}`, true);
  }
}

function skinMenuItem(label, svg, onClick, extraClass = '') {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = `skin-menu-item ${extraClass}`.trim();
  item.innerHTML = `${svg}<span></span>`;
  item.querySelector('span').textContent = label;
  item.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick(item);
  });
  return item;
}

function buildSkinMenu(s, keySet, walkCount) {
  const menu = document.createElement('div');
  menu.className = 'skin-menu';
  menu.setAttribute('role', 'menu');

  const checklist = skinMenuItem('Checklist de sprites', SVG_LIST, () => {
    closeSkinMenus();
    openSkinChecklist(s, keySet, walkCount);
  });

  const importItem = skinMenuItem('Importar sprites (Beta)', SVG_UPLOAD, async (item) => {
    closeSkinMenus();
    item.disabled = true;
    const addOutline = Boolean(document.getElementById('import-outline-cb')?.checked);
    setStatus(`Processando sprites para "${s.name}"...`);
    try {
      const msg = await invoke('skins_import_folder', { skinId: s.id, addOutline });
      setStatus(msg);
      await loadSkins();
      if (s.active) {
        await invoke('skins_set_active', { skinId: s.id }).catch(() => {});
      }
    } catch (e) {
      setStatus(`Erro na importação: ${e}`, true);
    } finally {
      item.disabled = false;
    }
  });

  const exportItem = skinMenuItem('Exportar .zip', SVG_EXPORT, async (item) => {
    closeSkinMenus();
    item.disabled = true;
    setStatus(`Gerando ${s.id}.zip na Área de Trabalho...`);
    try {
      setStatus(await invoke('skins_export_zip', { skinId: s.id }));
    } catch (e) {
      setStatus(`Erro ao exportar: ${e}`, true);
    } finally {
      item.disabled = false;
    }
  });

  // Apagar pede um segundo clique (o menu continua aberto mostrando "Confirmar?").
  let confirmTimer = null;
  const deleteItem = skinMenuItem('Apagar skin', SVG_TRASH, async (item) => {
    const label = item.querySelector('span');
    if (!item.dataset.confirm) {
      item.dataset.confirm = '1';
      label.textContent = 'Clique de novo para apagar';
      confirmTimer = setTimeout(() => {
        delete item.dataset.confirm;
        label.textContent = 'Apagar skin';
      }, 3500);
      return;
    }
    clearTimeout(confirmTimer);
    item.disabled = true;
    try {
      const msg = await invoke('skins_delete', { skinId: s.id });
      if (loadedActiveSkin === s.id) loadedActiveSkin = 'padrao';
      setStatus(msg);
      await loadSkins();
      if (galleryBox.classList.contains('open')) loadGallery();
    } catch (e) {
      setStatus(`Erro ao apagar skin: ${e}`, true);
      delete item.dataset.confirm;
      label.textContent = 'Apagar skin';
      item.disabled = false;
    }
  }, 'danger');

  const sep = document.createElement('div');
  sep.className = 'skin-menu-sep';
  menu.append(checklist, importItem, exportItem, sep, deleteItem);
  return menu;
}

function buildSkinCard(s) {
  const keySet = new Set(s.present_keys || []);
  const essCount = SKIN_ESSENTIALS.filter((it) => keySet.has(it.key) || (it.alt && keySet.has(it.alt))).length;
  const walkCount = [1, 2, 3, 4, 5, 6, 7, 8].filter((i) => keySet.has(`walk${i}`)).length;
  const essDone = essCount === SKIN_ESSENTIALS.length;

  const card = document.createElement('div');
  card.className = `skin-card${s.active ? ' is-active' : ''}`;
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', s.active ? `${s.name} (em uso)` : `Usar a skin ${s.name}`);

  // Arte grande: é o que diferencia uma skin da outra.
  const art = document.createElement('div');
  art.className = 'skin-art';
  const thumbSrc = s.id === 'padrao' ? 'sprites/aster_idle.png' : (s.preview || '');
  if (thumbSrc) {
    const img = document.createElement('img');
    img.src = thumbSrc;
    img.alt = '';
    img.loading = 'lazy';
    art.appendChild(img);
  } else {
    art.innerHTML = `<div class="skin-art-empty">${SVG_SPARKLE}<span>Sem sprites ainda</span></div>`;
  }
  if (s.active) {
    const badge = document.createElement('span');
    badge.className = 'skin-badge';
    badge.innerHTML = `${SVG_CHECK_BADGE}<span>Em uso</span>`;
    art.appendChild(badge);
  }

  const info = document.createElement('div');
  info.className = 'skin-info';
  const name = document.createElement('div');
  name.className = 'skin-name';
  name.textContent = s.name;
  name.title = s.name;
  const sub = document.createElement('div');
  sub.className = 'skin-sub';
  if (s.id === 'padrao') {
    sub.textContent = 'Original • completa';
  } else {
    const ess = document.createElement('span');
    ess.className = essDone ? 'ok' : 'warn';
    ess.textContent = `${essCount}/${SKIN_ESSENTIALS.length} essenciais`;
    sub.append(ess, ` • ${walkCount ? `walk ${walkCount}/8` : `${s.sprite_count} sprites`}`);
  }
  info.append(name, sub);

  const actions = document.createElement('div');
  actions.className = 'skin-actions';
  const useBtn = document.createElement('button');
  useBtn.type = 'button';
  if (s.active) {
    useBtn.className = 'btn btn-ghost btn-sm';
    useBtn.textContent = 'Em uso';
    useBtn.disabled = true;
  } else {
    useBtn.className = 'btn btn-sm';
    useBtn.textContent = 'Usar';
    useBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      activateSkin(s);
    });
  }
  actions.appendChild(useBtn);

  if (s.id !== 'padrao') {
    const menu = buildSkinMenu(s, keySet, walkCount);
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'btn btn-ghost btn-sm skin-more-btn';
    moreBtn.title = 'Mais opções';
    moreBtn.setAttribute('aria-haspopup', 'menu');
    moreBtn.innerHTML = SVG_MORE;
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = menu.classList.contains('open');
      closeSkinMenus();
      menu.classList.toggle('open', !wasOpen);
    });
    actions.append(moreBtn, menu);
  }

  // Clicar em qualquer parte do card (fora dos botões) também ativa.
  const activateFromCard = () => { if (!s.active) activateSkin(s); };
  card.addEventListener('click', (e) => {
    if (!e.target.closest('button, .skin-menu')) activateFromCard();
  });
  card.addEventListener('keydown', (e) => {
    if (e.target === card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      activateFromCard();
    }
  });

  card.append(art, info, actions);
  return card;
}

async function loadSkins() {
  try {
    const skins = (await invoke('skins_list')) || [];
    installedSkinIds = new Set(skins.map((x) => String(x.id || '').toLowerCase()));
    closeSkinDialog();
    skinsList.replaceChildren(...skins.map(buildSkinCard));
  } catch (e) {
    setStatus(`Erro lendo skins: ${e}`, true);
  }
}

const newSkinInput = document.getElementById('new-skin-input');
async function createNewSkin() {
  const name = newSkinInput.value.trim();
  if (!name) return;
  try {
    const slug = await invoke('skins_create', { name });
    newSkinInput.value = '';
    setStatus(`Pasta skins/${slug} criada. Abra o Checklist para acompanhar.`);
    loadSkins();
  } catch (e) {
    setStatus(`Erro criando skin: ${e}`, true);
  }
}
document.getElementById('create-skin-btn').addEventListener('click', createNewSkin);
newSkinInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') createNewSkin(); });
document.getElementById('open-skins-btn').addEventListener('click', () => invoke('skins_open_folder').catch(() => {}));
document.getElementById('refresh-skins-btn').addEventListener('click', loadSkins);

const importZipBtn = document.getElementById('import-zip-btn');
importZipBtn.addEventListener('click', async () => {
  importZipBtn.disabled = true;
  setStatus('Selecione o arquivo .zip da skin...');
  try {
    const msg = await invoke('skins_import_zip');
    setStatus(msg);
    await loadSkins();
    if (galleryBox.classList.contains('open')) loadGallery();
  } catch (e) {
    setStatus(`Erro importando .zip: ${e}`, true);
  } finally {
    importZipBtn.disabled = false;
  }
});

const galleryBox = document.getElementById('gallery-box');
const galleryList = document.getElementById('gallery-list');
const toggleGalleryBtn = document.getElementById('toggle-gallery-btn');
const refreshGalleryBtn = document.getElementById('refresh-gallery-btn');

async function loadGallery() {
  galleryList.innerHTML = '<div class="mem-empty">Carregando catálogo online...</div>';
  try {
    const items = (await invoke('skins_gallery_list')) || [];
    galleryList.innerHTML = '';
    if (!items.length) {
      galleryList.innerHTML = '<div class="mem-empty">Nenhuma skin publicada na galeria ainda.</div>';
      return;
    }
    items.forEach((g) => {
      const isInstalled = installedSkinIds.has(String(g.id || '').toLowerCase());
      const row = document.createElement('div');
      row.className = 'gallery-item';

      const meta = document.createElement('div');
      meta.className = 'skin-meta';
      const thumbHtml = g.preview_url
        ? `<div class="skin-thumb"><img src="${escHtml(g.preview_url)}" alt="${escHtml(g.name)}" /></div>`
        : `<div class="skin-thumb" style="align-items:center">${SVG_SPARKLE}</div>`;
      const infoText = `${g.sprites_count || 0} sprites${g.has_walk ? ' • walk' : ''}${g.size_mb ? ` • ${g.size_mb} MB` : ''}${g.author ? ` • por ${escHtml(g.author)}` : ''}`;
      meta.innerHTML = `${thumbHtml}<div style="min-width:0"><div class="skin-name">${escHtml(g.name)}</div><div class="skin-sub">${infoText}</div></div>`;

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      if (isInstalled) {
        actionBtn.className = 'btn btn-ghost btn-sm';
        actionBtn.textContent = 'Instalada';
        actionBtn.disabled = true;
      } else {
        actionBtn.className = 'btn btn-sm';
        actionBtn.textContent = 'Instalar';
        actionBtn.addEventListener('click', async () => {
          actionBtn.disabled = true;
          actionBtn.textContent = 'Baixando...';
          setStatus(`Baixando "${g.name}" da galeria...`);
          try {
            const msg = await invoke('skins_gallery_install', {
              skinId: g.id,
              downloadUrl: g.download_url,
            });
            setStatus(msg);
            await loadSkins();
            await loadGallery();
          } catch (e) {
            setStatus(`Erro ao instalar "${g.name}": ${e}`, true);
            actionBtn.disabled = false;
            actionBtn.textContent = 'Instalar';
          }
        });
      }

      row.append(meta, actionBtn);
      galleryList.appendChild(row);
    });
  } catch (e) {
    galleryList.innerHTML = `<div class="mem-empty">Erro ao carregar galeria: ${escHtml(e)}</div>`;
  }
}

toggleGalleryBtn.addEventListener('click', () => {
  const opening = !galleryBox.classList.contains('open');
  galleryBox.classList.toggle('open', opening);
  if (opening) loadGallery();
});
refreshGalleryBtn.addEventListener('click', loadGallery);

// Painel ao vivo de Pomodoro & Lembretes
const remListEl = document.getElementById('rem-list');
const remCountEl = document.getElementById('rem-count');
let cachedReminders = [];

function formatCountdown(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function renderReminders() {
  if (!remListEl) return;
  const now = Date.now();
  const alive = cachedReminders.filter((r) => r.fireAt > now);
  remCountEl.textContent = String(alive.length);
  remListEl.innerHTML = '';
  if (!alive.length) {
    remListEl.innerHTML = '<div class="mem-empty">Nenhum timer ou Pomodoro ativo agora.</div>';
    return;
  }
  alive.forEach((r) => {
    const row = document.createElement('div');
    row.className = 'mem-item';
    const left = document.createElement('div');
    left.innerHTML = `<div style="font-weight:600;color:#f5f3ff">${escHtml(r.label)}</div><small class="mono" style="color:var(--accent-soft)">${formatCountdown(r.fireAt - now)} restantes</small>`;
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn btn-danger';
    cancelBtn.textContent = 'Cancelar';
    cancelBtn.addEventListener('click', () => {
      invoke('reminders_send_action', { payload: { action: 'cancel', id: r.id } }).catch(() => {});
    });
    row.append(left, cancelBtn);
    remListEl.appendChild(row);
  });
}

function requestRemindersList() {
  invoke?.('reminders_send_action', { payload: { action: 'list' } })?.catch(() => {});
}

const shutdownBadge = document.getElementById('shutdown-badge');
let cachedShutdownAt = 0;

function renderShutdownBadge() {
  if (!shutdownBadge) return;
  const rem = cachedShutdownAt - Date.now();
  if (rem > 1000) {
    shutdownBadge.style.display = 'inline-block';
    shutdownBadge.textContent = `Desliga em ${formatCountdown(rem)}`;
  } else {
    shutdownBadge.style.display = 'none';
  }
}

tauriEvent?.listen?.('aster-reminders-list', (ev) => {
  const p = ev?.payload;
  if (Array.isArray(p)) {
    cachedReminders = p;
  } else if (p && typeof p === 'object') {
    cachedReminders = Array.isArray(p.list) ? p.list : [];
    cachedShutdownAt = Number(p.shutdownAt || 0);
  }
  renderReminders();
  renderShutdownBadge();
});
setInterval(() => {
  if (cachedReminders.length) renderReminders();
  if (cachedShutdownAt > 0) renderShutdownBadge();
}, 1000);

document.querySelectorAll('.shut-quick-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const secs = Number(btn.dataset.sec || 3600);
    invoke('reminders_send_action', { payload: { action: 'shutdown', seconds: secs } }).catch(() => {});
    setStatus(`Desligamento agendado em ${formatCountdown(secs * 1000)}.`);
  });
});
document.getElementById('shut-custom-btn').addEventListener('click', () => {
  const raw = document.getElementById('shut-custom-input').value;
  const ms = parseReminderInputMs(raw, 'm');
  const secs = Math.round(ms / 1000);
  if (!Number.isFinite(secs) || secs < 30 || secs > 86400) {
    setStatus('Informe um tempo entre 30s e 24h (ex: 45m, 1h30m).', true);
    return;
  }
  invoke('reminders_send_action', { payload: { action: 'shutdown', seconds: secs } }).catch(() => {});
  document.getElementById('shut-custom-input').value = '';
  setStatus(`Desligamento agendado em ${formatCountdown(secs * 1000)}.`);
});
document.getElementById('shut-cancel-btn').addEventListener('click', () => {
  invoke('reminders_send_action', { payload: { action: 'cancel_shutdown' } }).catch(() => {});
  setStatus('Desligamento agendado cancelado.');
});

document.getElementById('pomo-25-btn').addEventListener('click', () => {
  invoke('reminders_send_action', { payload: { action: 'pomodoro', focus: 25, brk: 5 } }).catch(() => {});
  setStatus('Pomodoro 25/5 iniciado.');
});
document.getElementById('pomo-50-btn').addEventListener('click', () => {
  invoke('reminders_send_action', { payload: { action: 'pomodoro', focus: 50, brk: 10 } }).catch(() => {});
  setStatus('Pomodoro 50/10 iniciado.');
});
document.getElementById('rem-clear-btn').addEventListener('click', () => {
  invoke('reminders_send_action', { payload: { action: 'cancel_all' } }).catch(() => {});
  setStatus('Todos os timers cancelados.');
});
function parseReminderInputMs(rawStr, defaultUnit) {
  const s = String(rawStr || '').trim().toLowerCase().replace(',', '.');
  if (!s) return 0;

  // Horário fixo tipo "22:30"
  const clock = s.match(/^(\d{1,2}):(\d{2})$/);
  if (clock) {
    const hh = Number(clock[1]);
    const mm = Number(clock[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const now = new Date();
      const target = new Date(now);
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
      return target.getTime() - now.getTime();
    }
    return 0;
  }

  // Com unidade explícita (suporta composto tipo "1h30m", "20h", "45s", "15m")
  const unitMatches = [...s.matchAll(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hora|horas|m|min|mins|minuto|minutos|s|seg|segs|segundo|segundos)\b/gi)];
  if (unitMatches.length > 0) {
    let totalMs = 0;
    for (const m of unitMatches) {
      const val = Number(m[1]);
      const u = m[2].toLowerCase();
      if (!Number.isFinite(val) || val <= 0) continue;
      if (u.startsWith('h')) totalMs += Math.round(val * 3600 * 1000);
      else if (u.startsWith('s')) totalMs += Math.round(val * 1000);
      else totalMs += Math.round(val * 60 * 1000);
    }
    return totalMs;
  }

  // Número puro -> usa a unidade escolhida no seletor (min / h / seg)
  const num = Number(s);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (defaultUnit === 'h') return Math.round(num * 3600 * 1000);
  if (defaultUnit === 's') return Math.round(num * 1000);
  return Math.round(num * 60 * 1000);
}

document.getElementById('rem-add-btn').addEventListener('click', () => {
  const rawTime = document.getElementById('rem-mins-input').value;
  const unit = document.getElementById('rem-unit-sel')?.value || 'm';
  const delayMs = parseReminderInputMs(rawTime, unit);
  const label = document.getElementById('rem-label-input').value.trim();
  if (!Number.isFinite(delayMs) || delayMs < 1000 || delayMs > 48 * 3600 * 1000) {
    setStatus('Informe um tempo válido (ex: 15, 2h, 30s, 1h30m ou 22:30).', true);
    return;
  }
  invoke('reminders_send_action', { payload: { action: 'add', delayMs, label } }).catch(() => {});
  document.getElementById('rem-mins-input').value = '';
  document.getElementById('rem-label-input').value = '';
  setStatus(`Lembrete agendado para daqui a ${formatCountdown(delayMs)}.`);
});

document.querySelectorAll('[data-open-url]').forEach((a) => {
  a.addEventListener('click', (e) => {
    e.preventDefault();
    const url = a.getAttribute('data-open-url');
    if (url) invoke?.('open_url', { url })?.catch(() => {});
  });
});

const updateBanner = document.getElementById('update-banner');
const updateTitle = document.getElementById('update-title');
const updateNowBtn = document.getElementById('update-now-btn');
const updateNotesBtn = document.getElementById('update-notes-btn');
const checkUpdateBtn = document.getElementById('check-update-btn');
let latestUpdateInfo = null;

async function checkForUpdates(manual = false) {
  if (!invoke) return;
  if (manual) {
    checkUpdateBtn.disabled = true;
    setStatus('Verificando atualizações no GitHub...');
  }
  try {
    const info = await invoke('check_for_update');
    latestUpdateInfo = info;
    if (info?.has_update) {
      updateTitle.textContent = `Nova versão disponível: v${info.latest_version} (atual: v${info.current_version})`;
      updateBanner.classList.add('visible');
      updateNowBtn.style.display = info.download_url ? 'inline-flex' : 'none';
      if (manual) setStatus(`Nova versão v${info.latest_version} disponível!`);
    } else {
      updateBanner.classList.remove('visible');
      if (manual) setStatus(`Você já está na versão mais recente (v${info?.current_version || '1.3.3'}).`);
    }
  } catch (e) {
    if (manual) setStatus(`Erro ao verificar atualizações: ${e}`, true);
  } finally {
    if (manual) checkUpdateBtn.disabled = false;
  }
}

checkUpdateBtn.addEventListener('click', () => checkForUpdates(true));
updateNotesBtn.addEventListener('click', () => {
  if (latestUpdateInfo?.release_url) {
    invoke?.('open_url', { url: latestUpdateInfo.release_url })?.catch(() => {});
  }
});
updateNowBtn.addEventListener('click', async () => {
  if (!latestUpdateInfo?.download_url) return;
  updateNowBtn.disabled = true;
  setStatus('Baixando atualização e preparando reinício automático...');
  try {
    const msg = await invoke('install_update', { downloadUrl: latestUpdateInfo.download_url });
    setStatus(msg || 'Atualizando...');
  } catch (e) {
    setStatus(`Erro na atualização: ${e}`, true);
    updateNowBtn.disabled = false;
  }
});

loadSettings();
loadMemories();
loadDocs();
loadTasks();
loadSkins();
refreshHealth();
requestRemindersList();
checkForUpdates(false);

// Listas de seleção no tema do app (o <select> original continua sendo a fonte da verdade).
AsterSelect.enhanceAll();
