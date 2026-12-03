// Click-through e auto-hide da UI
const ctxMenu = document.getElementById('ctx-menu');
const bubbleTools = document.getElementById('bubble-tools');
const histPrevBtn = document.getElementById('hist-prev');
const histNextBtn = document.getElementById('hist-next');
const histPosEl = document.getElementById('hist-pos');
const bubbleCopyBtn = document.getElementById('bubble-copy-btn');
const HIT_ELEMENTS = [dragHeader, speechBubble, sprite, inputBox, ctxMenu];
let bubbleHistory = [];
let bubbleHistoryIdx = -1;
let bubbleHideTimer = null;
let chatHideTimer = null;
let bubbleHovered = false;
let chatHovered = false;

function updateBubbleHistoryUI() {
  if (!histPosEl || !histPrevBtn || !histNextBtn) return;
  const total = bubbleHistory.length;
  if (total <= 1) {
    histPosEl.textContent = total ? '1/1' : '0/0';
    histPrevBtn.disabled = true;
    histNextBtn.disabled = true;
    return;
  }
  histPosEl.textContent = `${bubbleHistoryIdx + 1}/${total}`;
  histPrevBtn.disabled = bubbleHistoryIdx <= 0;
  histNextBtn.disabled = bubbleHistoryIdx >= total - 1;
}

function recordBubbleMessage(text) {
  const clean = String(text || '').trim();
  if (!clean || clean === '...' || /^(?:Pensando|Olhando sua tela|Iniciando microfone|Pode falar direto)/i.test(clean)) return;
  if (bubbleHistory[bubbleHistory.length - 1] === clean) return;
  bubbleHistory.push(clean);
  if (bubbleHistory.length > 12) bubbleHistory.shift();
  bubbleHistoryIdx = bubbleHistory.length - 1;
  updateBubbleHistoryUI();
}

histPrevBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (bubbleHistoryIdx > 0) {
    bubbleHistoryIdx--;
    setBubbleText(bubbleHistory[bubbleHistoryIdx]);
    updateBubbleHistoryUI();
    scheduleBubbleAutoHide(9000);
  }
});
histNextBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (bubbleHistoryIdx < bubbleHistory.length - 1) {
    bubbleHistoryIdx++;
    setBubbleText(bubbleHistory[bubbleHistoryIdx]);
    updateBubbleHistoryUI();
    scheduleBubbleAutoHide(9000);
  }
});
bubbleCopyBtn?.addEventListener('click', async (e) => {
  e.stopPropagation();
  const txt = (speechText?.innerText || '').trim();
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    bubbleCopyBtn.textContent = 'Copiado!';
    setTimeout(() => { bubbleCopyBtn.textContent = 'Copiar'; }, 1400);
  } catch (_) {}
});

function applyFullscreenBehavior(active) {
  isFullscreenActive = Boolean(active);
  const wantHide = isFullscreenActive && fullscreenMode === 'hide';
  document.body.classList.toggle('fs-hidden', wantHide);
  if (wantHide) {
    closeCtxMenu();
    closeChat();
  }
  syncHitRects();
}

function closeCtxMenu() {
  if (!ctxMenu || !ctxMenu.classList.contains('open')) return;
  ctxMenu.classList.remove('open');
  syncHitRects();
}

async function openCtxMenu(clientX, clientY) {
  if (!ctxMenu) return;
  let skins = [];
  try {
    skins = (await invoke?.('skins_list')) || [];
  } catch (_) {}

  ctxMenu.innerHTML = '';
  const addItem = (label, badge, onClick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ctx-item';
    const sp1 = document.createElement('span');
    sp1.textContent = label;
    btn.appendChild(sp1);
    if (badge) {
      const sp2 = document.createElement('span');
      sp2.className = 'ctx-badge';
      sp2.textContent = badge;
      btn.appendChild(sp2);
    }
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeCtxMenu();
      onClick();
    });
    ctxMenu.appendChild(btn);
  };

  if (scheduledShutdownAt > Date.now() + 1000) {
    const remStr = formatRemainingMs(scheduledShutdownAt - Date.now());
    addItem(`Desligar PC (${remStr})`, 'Cancelar', async () => {
      await invoke('cancel_shutdown').catch(() => {});
      scheduledShutdownAt = 0;
      broadcastReminders();
      showBubble('Desligamento agendado cancelado.', 3500);
    });
    const sepShut = document.createElement('div');
    sepShut.className = 'ctx-sep';
    ctxMenu.appendChild(sepShut);
  }

  addItem(perchedHwnd !== null || currentMood === 'sit' ? 'Descer pra barra' : 'Sentar na janela', '', () => {
    if (perchedHwnd !== null || currentMood === 'sit') returnToTaskbar();
    else tryAutoPerchOnWindow().then((ok) => { if (!ok) setMood('sit'); });
  });
  addItem('Passeio automático', roamingEnabled ? 'ON' : 'OFF', () => {
    roamingEnabled = !roamingEnabled;
    if (!roamingEnabled) stopWalking(true);
    else scheduleNextRoam(3500);
    showBubble(roamingEnabled ? 'Passeio automático ligado.' : 'Passeio pausado.', 3200);
  });
  addItem('Falas espontâneas', spontaneousEnabled ? 'ON' : 'OFF', () => {
    spontaneousEnabled = !spontaneousEnabled;
    if (spontaneousEnabled) scheduleNextChatter();
    showBubble(spontaneousEnabled ? 'Falas espontâneas ligadas.' : 'Modo silencioso ligado.', 3200);
  });

  if (skins.length > 0) {
    const sep = document.createElement('div');
    sep.className = 'ctx-sep';
    ctxMenu.appendChild(sep);

    const toggleSkinsBtn = document.createElement('button');
    toggleSkinsBtn.type = 'button';
    toggleSkinsBtn.className = 'ctx-item';
    const spLbl = document.createElement('span');
    spLbl.textContent = `Skins (${skins.length})`;
    const spArrow = document.createElement('span');
    spArrow.className = 'ctx-badge';
    spArrow.textContent = '▸';
    toggleSkinsBtn.append(spLbl, spArrow);

    const listWrap = document.createElement('div');
    listWrap.className = 'ctx-skins';
    skins.forEach((s) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ctx-item';
      const sp1 = document.createElement('span');
      sp1.textContent = s.name;
      btn.appendChild(sp1);
      if (s.active || s.id === currentSkinId) {
        const sp2 = document.createElement('span');
        sp2.className = 'ctx-badge';
        sp2.textContent = '✓';
        btn.appendChild(sp2);
      }
      btn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        closeCtxMenu();
        try {
          await invoke('skins_set_active', { skinId: s.id });
          await applySkin(s.id);
        } catch (_) {}
      });
      listWrap.appendChild(btn);
    });

    toggleSkinsBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const opening = !listWrap.classList.contains('open');
      listWrap.classList.toggle('open', opening);
      spArrow.textContent = opening ? '▾' : '▸';
      // Reposiciona caso o menu passe da borda inferior ao expandir
      const mh = ctxMenu.offsetHeight || 240;
      const curTop = parseInt(ctxMenu.style.top, 10) || 8;
      if (curTop + mh > window.innerHeight - 8) {
        ctxMenu.style.top = `${Math.max(8, window.innerHeight - mh - 8)}px`;
      }
      syncHitRects();
    });

    ctxMenu.append(toggleSkinsBtn, listWrap);
  }

  const sep2 = document.createElement('div');
  sep2.className = 'ctx-sep';
  ctxMenu.appendChild(sep2);
  addItem('Configurações...', '', () => invoke?.('open_settings')?.catch(() => {}));

  ctxMenu.classList.add('open');
  const mw = ctxMenu.offsetWidth || 185;
  const mh = ctxMenu.offsetHeight || 220;
  const left = Math.max(8, Math.min(window.innerWidth - mw - 8, clientX));
  const top = Math.max(8, Math.min(window.innerHeight - mh - 8, clientY - mh * 0.4));
  ctxMenu.style.left = `${Math.round(left)}px`;
  ctxMenu.style.top = `${Math.round(top)}px`;
  syncHitRects();
}

wrapper.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  e.stopPropagation();
  openCtxMenu(e.clientX, e.clientY);
});
window.addEventListener('mousedown', (e) => {
  if (ctxMenu?.classList.contains('open') && !ctxMenu.contains(e.target)) {
    closeCtxMenu();
  }
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeCtxMenu();
});

let hitRectsRaf = null;
let lastHitRectsSig = '';

function syncHitRects() {
  if (!invoke || hitRectsRaf !== null) return;
  hitRectsRaf = requestAnimationFrame(() => {
    hitRectsRaf = null;
    const rects = HIT_ELEMENTS
      .filter((el) => el && !el.classList.contains('ui-hidden') && (el !== ctxMenu || el.classList.contains('open')))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0)
      .map((r) => ({
        x: Math.round(r.left),
        y: Math.round(r.top),
        width: Math.round(r.width),
        height: Math.round(r.height),
      }));

    const sig = rects.map((r) => `${r.x},${r.y},${r.width},${r.height}`).join('|');
    if (sig === lastHitRectsSig) return;
    lastHitRectsSig = sig;
    invoke('update_hit_rects', { rects }).catch(() => {});
  });
}

function scheduleBubbleAutoHide(delayMs = 9000) {
  clearTimeout(bubbleHideTimer);
  bubbleHideTimer = setTimeout(() => {
    const busy = isSpeaking || isThinking || ttsPlaying || ttsPending || isListeningVoice || bubbleHovered;
    if (busy) {
      scheduleBubbleAutoHide(3000);
      return;
    }
    speechBubble.classList.add('ui-hidden');
    syncHitRects();
  }, delayMs);
}

// Único lugar que escreve no balão: "..." vira a animação de "pensando", o resto passa pelo markdown.
function setBubbleText(text) {
  const raw = String(text ?? '');
  speechText.classList.toggle('is-typing', raw === '...');
  if (raw === '...') {
    const dots = document.createElement('span');
    dots.className = 'typing-dots';
    dots.setAttribute('aria-label', 'Pensando');
    dots.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    speechText.replaceChildren(dots);
  } else if (window.AsterMarkdown) {
    speechText.replaceChildren(AsterMarkdown.render(raw));
  } else {
    speechText.textContent = raw;
  }
}

function showBubble(text, autoHideMs = 9000) {
  if (typeof text === 'string') {
    setBubbleText(text);
    if (autoHideMs > 0) recordBubbleMessage(text);
  }
  speechBubble.classList.remove('ui-hidden');
  syncHitRects();
  if (autoHideMs > 0) scheduleBubbleAutoHide(autoHideMs);
  else clearTimeout(bubbleHideTimer);
}

function scheduleChatAutoHide(delayMs = 14000) {
  clearTimeout(chatHideTimer);
  chatHideTimer = setTimeout(() => {
    const busy =
      document.activeElement === userInput ||
      userInput.value.trim().length > 0 ||
      chatHovered ||
      isThinking;
    if (busy) {
      scheduleChatAutoHide(5000);
      return;
    }
    closeChat();
  }, delayMs);
}

function openChat(focusInput = true) {
  dragHeader.classList.remove('ui-hidden');
  inputBox.classList.remove('ui-hidden');
  syncHitRects();
  if (focusInput) {
    setTimeout(() => userInput.focus(), 40);
  }
  scheduleChatAutoHide(14000);
}

function closeChat() {
  clearTimeout(chatHideTimer);
  dragHeader.classList.add('ui-hidden');
  inputBox.classList.add('ui-hidden');
  userInput.blur();
  syncHitRects();
}

function toggleChat() {
  if (inputBox.classList.contains('ui-hidden')) {
    openChat(true);
  } else {
    closeChat();
  }
}

speechBubble.addEventListener('mouseenter', () => { bubbleHovered = true; });
speechBubble.addEventListener('mouseleave', () => { bubbleHovered = false; scheduleBubbleAutoHide(4000); });
// Links do balão (markdown) abrem no navegador padrão; open_url só aceita http/https.
speechText.addEventListener('click', (e) => {
  const link = e.target.closest?.('.md-link');
  if (!link) return;
  e.preventDefault();
  e.stopPropagation();
  invoke?.('open_url', { url: link.dataset.href }).catch(() => {});
});
inputBox.addEventListener('mouseenter', () => { chatHovered = true; });
inputBox.addEventListener('mouseleave', () => { chatHovered = false; scheduleChatAutoHide(8000); });
userInput.addEventListener('blur', () => scheduleChatAutoHide(6000));

if (tauriEvent?.listen) {
  tauriEvent.listen('aster-open-chat', () => {
    stopWalking();
    resetIdleTimer();
    triggerBounce();
    openChat(true);
  });
  tauriEvent.listen('aster-voice-push', async () => {
    if (voiceInitInProgress || isThinking) return;
    stopWalking();
    resetIdleTimer();
    triggerBounce();
    try {
      if (!voiceEnabled) {
        directVoiceOneshot = true;
        voiceEnabled = true;
        micBtn.classList.add('listening');
        micIndicator?.classList.add('active');
        if (!voiceWorkersReady) {
          voiceInitInProgress = true;
          showBubble('Iniciando microfone...', 0);
          await invoke('init_voice');
          voiceWorkersReady = true;
          voiceInitInProgress = false;
        }
        await startMicCapture();
      }
      awaitingCommand = true;
      awaitingUntil = Date.now() + WAKE_WINDOW_MS;
      clearTimeout(directVoiceTimeout);
      if (directVoiceOneshot) {
        directVoiceTimeout = setTimeout(() => {
          directVoiceTimeout = null;
          if (directVoiceOneshot && awaitingCommand && !isTranscribing) {
            awaitingCommand = false;
            directVoiceOneshot = false;
            voiceEnabled = false;
            isListeningVoice = false;
            micBtn.classList.remove('listening');
            micIndicator?.classList.remove('active');
            stopMicCapture();
            if (!isSpeaking && !isThinking && !isWalking) {
              sprite.src = SPRITES[currentMood] || SPRITES.idle;
            }
          }
        }, WAKE_WINDOW_MS + 500);
      }
      sprite.src = SPRITES.listen;
      playVoiceBeep(740, 0.12);
      showBubble('Pode falar direto... (Alt+V)', 16000);
    } catch (err) {
      voiceInitInProgress = false;
      directVoiceOneshot = false;
      voiceEnabled = false;
      micBtn.classList.remove('listening');
      micIndicator?.classList.remove('active');
      setMood('angry');
      showBubble(`Erro na voz: ${err?.message || err}`, 9000);
    }
  });
  tauriEvent.listen('aster-toggle-roam', () => {
    roamingEnabled = !roamingEnabled;
    if (!roamingEnabled) {
      stopWalking();
      showBubble('Passeio automático pausado.', 3500);
    } else {
      showBubble('Passeio automático ligado!', 3500);
      scheduleNextRoam(4000);
    }
  });
  tauriEvent.listen('aster-autostart-changed', (ev) => {
    const enabled = Boolean(ev?.payload);
    showBubble(
      enabled
        ? 'Beleza, agora eu abro junto com o Windows.'
        : 'Tirei da inicialização automática do Windows.',
      4500
    );
  });
  tauriEvent.listen('aster-memories-updated', () => {
    refreshMemories();
  });
  tauriEvent.listen('aster-toggle-chatter', (ev) => {
    spontaneousEnabled = Boolean(ev?.payload);
    showBubble(
      spontaneousEnabled
        ? 'Falas espontâneas ligadas. Vou comentar de vez em quando.'
        : 'Modo silencioso ligado. Só falo quando você me chamar.',
      4000
    );
    if (spontaneousEnabled) scheduleNextChatter();
  });
}

const ro = new ResizeObserver(() => {
  if (!isSpeaking) syncHitRects();
});
HIT_ELEMENTS.forEach((el) => ro.observe(el));
window.addEventListener('resize', syncHitRects);
sprite.addEventListener('load', syncHitRects);
setTimeout(syncHitRects, 150);
