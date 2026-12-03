// Eventos de input e inicialização
sendBtn.addEventListener('click', () => {
  const text = userInput.value.trim();
  if (!text) return;
  userInput.value = '';
  sendBtn.classList.remove('ready');
  askAster(text);
});

userInput.addEventListener('input', () => {
  sendBtn.classList.toggle('ready', userInput.value.trim().length > 0);
});

userInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendBtn.click();
  if (e.key === 'Escape') closeChat();
});

cfgBtn?.addEventListener('click', () => {
  invoke?.('open_settings')?.catch(() => {});
});

// Placeholders dinâmicos na pílula de chat
const CHAT_PLACEHOLDERS = [
  'Falar com Aster...',
  'Toca algo no Spotify...',
  'Peça pro Hermes...',
  'Lembra que...',
  '/walk • /sit • /comentar',
];
let placeholderIdx = 0;
setInterval(() => {
  if (document.activeElement !== userInput && !userInput.value) {
    placeholderIdx = (placeholderIdx + 1) % CHAT_PLACEHOLDERS.length;
    userInput.placeholder = CHAT_PLACEHOLDERS[placeholderIdx];
  }
}, 5000);

function isDedicatedMusicApp(info) {
  if (!info || !info.playing) return false;
  const app = String(info.app || '').toLowerCase();
  const title = String(info.title || '').toLowerCase();
  // Ignora apps de mensagem/chamada e vídeos/ASMR/podcasts
  if (/(whatsapp|discord|telegram|teams|zoom|skype)/i.test(app)) return false;
  if (/\b(asmr|podcast|aula|tutorial|gameplay|live|cortes|epis[oó]dio|ep\.?\s*\d+)\b/i.test(title)) return false;
  // Só ativa dança/fone em players dedicados de música (não em abas genéricas do navegador)
  return /(spotify|applemusic|itunes|tidal|deezer|soundcloud|foobar|aimp|winamp|cider|plexamp|amazonmusic|youtubemusic|ytmusic|music\.ui|zune|groove)/i.test(app);
}

async function pollNowPlaying() {
  if (!invoke || document.hidden) return;
  try {
    const rawInfo = (await invoke('get_now_playing')) || { playing: false, title: '', artist: '', app: '' };
    const info = {
      ...rawInfo,
      playing: isDedicatedMusicApp(rawInfo),
    };
    const wasPlaying = nowPlaying.playing;
    nowPlaying = info;

    const busy =
      isSpeaking ||
      isThinking ||
      ttsPlaying ||
      ttsPending ||
      isDragging ||
      isWalking ||
      isListeningVoice ||
      perchedHwnd !== null ||
      wrapper.classList.contains('sleeping');

    if (info.playing) {
      // Troca automaticamente pro sprite de fone quando está ociosa em idle
      if (!busy && currentMood === 'idle') {
        setMood('music');
      }

      // Detecta troca de faixa para comentar ocasionalmente (cooldown de 8 min)
      const trackKey = `${info.title}||${info.artist}`.toLowerCase();
      if (trackKey !== '||' && trackKey !== lastTrackKey) {
        const isFirstCheck = lastTrackKey === '';
        lastTrackKey = trackKey;
        const now = Date.now();
        if (
          !isFirstCheck &&
          spontaneousEnabled &&
          !busy &&
          now - lastMusicCommentAt > 8 * 60 * 1000 &&
          Math.random() < 0.28
        ) {
          let isFullscreen = false;
          try {
            const ctx = await invoke('get_active_window_context');
            isFullscreen = Boolean(ctx?.is_fullscreen);
          } catch (_) {}
          if (!isFullscreen) {
            lastMusicCommentAt = now;
            const faixa = info.artist ? `"${info.title}" de ${info.artist}` : `"${info.title}"`;
            try {
              const reply = await invoke('chat_ollama', {
                messages: [
                  {
                    role: 'system',
                    content: `Você é Aster, assistente de desktop ${ownerOf()}. Personalidade seca, bem-humorada e informal em PT-BR. Comece com [MOOD: music] seguido de 1 frase bem curta comentando a música que começou a tocar.`,
                  },
                  { role: 'user', content: `${ownerLabel()} acabou de colocar pra tocar: ${faixa}. Faça um comentário espontâneo bem curto.` },
                ],
                temperature: 0.85,
                numCtx: 1024,
              });
              if (reply && reply.trim()) {
                await speakText(reply, true);
              }
            } catch (_) {}
          }
        }
      }
    } else if (wasPlaying && currentMood === 'music' && !busy) {
      // Pausou a música -> tira o fone e volta pro idle
      setMood('idle');
    }
  } catch (_) {}
}

async function pollLolGame() {
  if (!invoke || document.hidden) return;
  try {
    // 1. Detecta tela cheia / jogos conhecidos pela janela ativa (ativa Modo Jogo Leve automaticamente)
    let isFullscreenApp = false;
    try {
      const ctx = await invoke('get_active_window_context');
      isFullscreenApp = Boolean(ctx?.is_fullscreen);
      applyFullscreenBehavior(isFullscreenApp);
      const detected = ctx?.title ? await invoke('detect_known_game', { windowTitle: ctx.title }) : null;
      if (detected) {
        activeGameName = detected;
        const busyNow = isSpeaking || isThinking || ttsPlaying || ttsPending || isDragging || isListeningVoice;
        const lastAnnounced = announcedGames.get(detected) || 0;
        const canAnnounceAgain = Date.now() - lastAnnounced > 20 * 60 * 1000;
        if (lolEnabled && canAnnounceAgain && !busyNow && spontaneousEnabled && Date.now() - lastLolCommentAt > 25000) {
          announcedGames.set(detected, Date.now());
          lastLolCommentAt = Date.now();
          await speakText(`[MOOD: smug] ${detected} aberto! Boa partida${vocative()} — vou ficar de olho.`, true);
        }
      } else if (!lolState.in_game) {
        // Não desliga o Modo Jogo só porque o usuário clicou na Aster para digitar
        const isAsterWin = /aster/i.test(ctx?.title || '');
        if (!isAsterWin) activeGameName = '';
      }
    } catch (_) {}

    if (!lolEnabled) {
      setGamePerfMode(Boolean(activeGameName || isFullscreenApp));
      return;
    }

    // Só consulta a API local do LoL (porta 2999) se LoL estiver ativo/em partida, ou 1x a cada 30s em background
    lolProbeCounter++;
    const shouldProbeLol = lolState.in_game || activeGameName === 'League of Legends' || (lolProbeCounter % 6 === 0);
    if (!shouldProbeLol) {
      setGamePerfMode(Boolean(activeGameName || isFullscreenApp));
      return;
    }

    // 2. API ao vivo oficial do League of Legends (kills, dragão, barão, vitória/derrota)
    const st = await invoke('get_lol_state');
    if (!st || !st.in_game) {
      lolState = { in_game: false, summoner: '', champion: '', kills: 0, deaths: 0, assists: 0 };
      lastLolEventId = -1;
      pendingMultikill = 0;
      lastAnnouncedMultikill = 0;
      clearTimeout(pendingMultikillTimer);
      pendingMultikillTimer = null;
      setGamePerfMode(Boolean(activeGameName || isFullscreenApp));
      return;
    }
    activeGameName = 'League of Legends';
    setGamePerfMode(true);
    const wasInGame = lolState.in_game;
    lolState = st;

    const events = Array.isArray(st.events) ? st.events : [];
    if (!wasInGame) {
      lastLolEventId = events.length ? events[events.length - 1].id : 0;
      return;
    }

    const busy = isSpeaking || isThinking || ttsPlaying || ttsPending || isDragging || isListeningVoice;
    const now = Date.now();
    if (now - lastMultikillResetAt > 25000) lastAnnouncedMultikill = 0;

    let reaction = null;
    let bypassCooldown = false;
    let bestMultikill = 0;

    const announceMultikill = async (streak) => {
      if (!spontaneousEnabled || streak < 2) return;
      const names = { 2: 'Double Kill', 3: 'Triple Kill', 4: 'Quadra Kill', 5: 'PENTAKILL' };
      const label = names[streak] || `${streak} kills`;
      const isEscalation = streak > lastAnnouncedMultikill;
      const nowMs = Date.now();
      if (!isEscalation && nowMs - lastLolCommentAt <= 35000) return;
      lastLolCommentAt = nowMs;
      lastAnnouncedMultikill = streak;
      lastMultikillResetAt = nowMs;
      const msg = streak >= 5
        ? `[MOOD: smug] PENTAKILL!! Amassou geral${vocative()}!`
        : `[MOOD: smug] ${label}!! Jogou muito${vocative()}!`;
      await speakText(msg, true);
    };

    for (const ev of events) {
      if (ev.id <= lastLolEventId) continue;
      lastLolEventId = ev.id;
      const isMe = st.summoner && ev.killer && ev.killer.toLowerCase().includes(st.summoner.toLowerCase());
      if (ev.name === 'FirstBlood' && isMe) {
        reaction = `[MOOD: smug] First Blood de ${st.champion || 'campeão'}! Começou amassando${vocative()}.`;
      } else if (ev.name === 'Multikill' && isMe && ev.streak >= 2) {
        bestMultikill = Math.max(bestMultikill, ev.streak);
      } else if (ev.name === 'Ace') {
        bypassCooldown = true;
        reaction = `[MOOD: smug] ACE!! Time inteiro apagado do mapa${vocative()}!`;
      } else if (ev.name === 'BaronKill') {
        reaction = '[MOOD: smug] Barão na conta! Agora é fechar esse jogo.';
      } else if (ev.name === 'DragonKill' && isMe) {
        reaction = '[MOOD: idle] Dragão garantido. Controle de mapa em dia.';
      } else if (ev.name === 'GameEnd') {
        bypassCooldown = true;
        reaction = ev.result === 'Win'
          ? `[MOOD: smug] Vitória de ${st.champion || 'boa'} (${st.kills}/${st.deaths}/${st.assists})! GG demais${vocative()}.`
          : `[MOOD: idle] Derrota dessa vez (${st.kills}/${st.deaths}/${st.assists}). Respira que a próxima sai.`;
      }
    }

    if (bestMultikill >= 5) {
      clearTimeout(pendingMultikillTimer);
      pendingMultikillTimer = null;
      pendingMultikill = 0;
      await announceMultikill(bestMultikill);
      return;
    } else if (bestMultikill >= 2) {
      pendingMultikill = Math.max(pendingMultikill, bestMultikill);
      clearTimeout(pendingMultikillTimer);
      // Espera 6s pra ver se a jogada sobe pra Triple / Quadra / Penta antes de anunciar
      pendingMultikillTimer = setTimeout(async () => {
        const streakToSay = pendingMultikill;
        pendingMultikill = 0;
        pendingMultikillTimer = null;
        if (streakToSay >= 2 && !(isThinking || isDragging || isListeningVoice)) {
          await announceMultikill(streakToSay);
        }
      }, 6000);
    }

    if (reaction && !busy && spontaneousEnabled && (bypassCooldown || now - lastLolCommentAt > 35000)) {
      lastLolCommentAt = now;
      await speakText(reaction, true);
    }
  } catch (_) {}
}

tauriEvent?.listen?.('aster-reminder-action', (ev) => {
  const p = ev?.payload;
  if (!p || typeof p !== 'object') return;
  if (p.action === 'list') {
    broadcastReminders();
  } else if (p.action === 'pomodoro') {
    const f = Math.max(1, Math.min(180, Number(p.focus || 25)));
    const b = Math.max(1, Math.min(60, Number(p.brk || 5)));
    startPomodoroCycle(f, b);
    showBubble(`Pomodoro iniciado: ${f}min foco / ${b}min pausa.`, 5000);
  } else if (p.action === 'add') {
    const delayMs = Number(p.delayMs || (Number(p.minutes || 0) * 60 * 1000));
    const label = String(p.label || '').trim() || 'seu lembrete';
    if (Number.isFinite(delayMs) && delayMs >= 1000 && delayMs <= 48 * 3600 * 1000) {
      scheduleReminder(label, Math.round(delayMs));
      showBubble(`Lembrete marcado em ${formatRemainingMs(delayMs)}: "${label}".`, 5000);
    }
  } else if (p.action === 'cancel') {
    const id = Number(p.id);
    const found = activeReminders.find((r) => r.id === id);
    if (found) {
      clearTimeout(found.timerId);
      activeReminders = activeReminders.filter((r) => r.id !== id);
      broadcastReminders();
    }
  } else if (p.action === 'cancel_all') {
    activeReminders.forEach((r) => clearTimeout(r.timerId));
    activeReminders = [];
    broadcastReminders();
  } else if (p.action === 'shutdown') {
    const secs = Math.max(30, Math.min(86400, Math.round(Number(p.seconds || 3600))));
    invoke('schedule_shutdown', { seconds: secs })
      .then(() => {
        scheduledShutdownAt = Date.now() + secs * 1000;
        broadcastReminders();
        showBubble(`PC agendado pra desligar em ${formatRemainingMs(secs * 1000)}.`, 5000);
      })
      .catch(() => {});
  } else if (p.action === 'cancel_shutdown') {
    invoke('cancel_shutdown')
      .then(() => {
        scheduledShutdownAt = 0;
        broadcastReminders();
        showBubble('Desligamento agendado cancelado.', 4000);
      })
      .catch(() => {});
  }
});

function scheduleNextMediaPoll() {
  const delay = gamePerfMode ? 10000 : (nowPlaying.playing ? 4000 : 8000);
  setTimeout(async () => {
    await pollNowPlaying();
    scheduleNextMediaPoll();
  }, delay);
}

setMode(false);
refreshMemories();
refreshTtsVolume();
applySkin();
pollNowPlaying().finally(scheduleNextMediaPoll);
pollLolGame();
setInterval(pollLolGame, 5000);
tauriEvent?.listen?.('aster-skin-changed', (ev) => {
  applySkin(typeof ev?.payload === 'string' ? ev.payload : null);
});
tauriEvent?.listen?.('aster-settings-updated', (ev) => {
  const payload = ev?.payload;
  if (typeof payload === 'number' && Number.isFinite(payload)) {
    ttsVolume = Math.max(0, Math.min(1, payload / 100));
    if (currentAudioPlayer) currentAudioPlayer.volume = ttsVolume;
  } else if (payload && typeof payload === 'object') {
    if (typeof payload.tts_volume === 'number' && Number.isFinite(payload.tts_volume)) {
      ttsVolume = Math.max(0, Math.min(1, payload.tts_volume / 100));
      if (currentAudioPlayer) currentAudioPlayer.volume = ttsVolume;
    }
    if (payload.ui_theme && window.applyAsterTheme) {
      currentUiTheme = payload.ui_theme;
      if (typeof payload.custom_accent === 'string') customAccent = payload.custom_accent.trim();
      if (typeof payload.custom_bg === 'string') customBg = payload.custom_bg.trim();
      window.applyAsterTheme(currentUiTheme, customAccent, customBg);
    } else if ((typeof payload.custom_accent === 'string' || typeof payload.custom_bg === 'string') && window.applyAsterTheme) {
      if (typeof payload.custom_accent === 'string') customAccent = payload.custom_accent.trim();
      if (typeof payload.custom_bg === 'string') customBg = payload.custom_bg.trim();
      window.applyAsterTheme(currentUiTheme, customAccent, customBg);
    }
    if (typeof payload.particles_enabled === 'boolean') {
      particlesEnabled = payload.particles_enabled;
      if (!particlesEnabled && ambientLayer) ambientLayer.innerHTML = '';
    }
    if (typeof payload.sprite_scale === 'number' && Number.isFinite(payload.sprite_scale)) {
      document.documentElement.style.setProperty('--sprite-scale', String(Math.max(0.75, Math.min(1.3, payload.sprite_scale / 100))));
      syncHitRects();
    }
    if (typeof payload.lol_enabled === 'boolean') {
      lolEnabled = payload.lol_enabled;
    }
    if (typeof payload.user_name === 'string') {
      userName = payload.user_name.trim();
      history[0] = { role: 'system', content: buildSystemPrompt() };
    }
    if (typeof payload.user_city === 'string') {
      userCity = payload.user_city.trim();
    }
    if (typeof payload.fullscreen_mode === 'string') {
      fullscreenMode = payload.fullscreen_mode.trim().toLowerCase();
      applyFullscreenBehavior(isFullscreenActive);
    }
    if (typeof payload.personality === 'string') {
      currentPersonality = payload.personality.trim().toLowerCase() || 'original';
      history[0] = { role: 'system', content: buildSystemPrompt() };
    }
    if (typeof payload.personality_custom === 'string') {
      personalityCustom = payload.personality_custom.trim();
      history[0] = { role: 'system', content: buildSystemPrompt() };
    }
  } else {
    refreshTtsVolume();
  }
});
resetIdleTimer();
scheduleBlink();
scheduleNextRoam(14000);
scheduleNextChatter(210000);
// Inicia mostrando saudação por 6s e depois recolhe para o modo tela limpa
scheduleBubbleAutoHide(6500);
scheduleChatAutoHide(6500);

// Aviso amigável na 1ª abertura caso nenhuma IA esteja configurada/ativa
setTimeout(async () => {
  if (!invoke) return;
  try {
    const h = await invoke('check_services_health');
    if (h && !h.ollama_ok && !h.cloud_configured) {
      openChat(false);
      showBubble('Oi! Pra começar a conversar, clica na engrenagem abaixo → Cérebro (IA) e cola uma chave grátis do Groq ou Gemini (ou inicia o Ollama).', 15000);
    }
  } catch (_) {}
}, 1600);

// Verifica silenciosamente se há nova versão disponível no GitHub
setTimeout(async () => {
  if (!invoke) return;
  try {
    const info = await invoke('check_for_update');
    if (info?.has_update && !isSpeaking && !isThinking) {
      showBubble(`Saiu a versão v${info.latest_version} da Aster! Abre as Configurações pra atualizar com 1 clique.`, 11000);
    }
  } catch (_) {}
}, 5000);
