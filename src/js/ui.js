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

  ctxMenu.replaceChildren();
  const svgIcon = (paths) =>
    `<svg class="ctx-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = {
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
    sit: '<path d="M7 18v-6a5 5 0 1 1 10 0v6"/><path d="M5 21a1 1 0 0 0 1-1v-1a2 2 0 0 0-4 0v1a1 1 0 0 0 1 1z"/><path d="M21 21a1 1 0 0 0 1-1v-1a2 2 0 0 0-4 0v1a1 1 0 0 0 1 1z"/><path d="M5 18h14"/>',
    down: '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
    walk: '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/>',
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    shirt: '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
  };

  // Item: ícone à esquerda, texto, e à direita um interruptor, um texto ou uma seta.
  const makeItem = ({ icon, label, trailing, onClick, keepOpen = false, className = '' }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ctx-item ${className}`.trim();
    if (icon) btn.insertAdjacentHTML('beforeend', svgIcon(ICONS[icon]));
    const text = document.createElement('span');
    text.className = 'ctx-text';
    text.textContent = label;
    btn.appendChild(text);
    if (trailing) btn.appendChild(trailing);
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!keepOpen) closeCtxMenu();
      onClick(btn);
    });
    ctxMenu.appendChild(btn);
    return btn;
  };
  const badge = (txt) => {
    const el = document.createElement('span');
    el.className = 'ctx-badge';
    el.textContent = txt;
    return el;
  };
  const toggle = (on) => {
    const el = document.createElement('span');
    el.className = `ctx-switch${on ? ' on' : ''}`;
    el.setAttribute('aria-hidden', 'true');
    return el;
  };
  const separator = () => {
    const sep = document.createElement('div');
    sep.className = 'ctx-sep';
    ctxMenu.appendChild(sep);
  };
  // Liga/desliga: o interruptor anima primeiro e o menu fecha logo depois.
  const toggleItem = (icon, label, isOn, flip) => {
    const sw = toggle(isOn);
    const item = makeItem({
      icon,
      label,
      trailing: sw,
      keepOpen: true,
      onClick: () => {
        const nowOn = flip();
        sw.classList.toggle('on', nowOn);
        item.setAttribute('aria-checked', String(nowOn));
        setTimeout(closeCtxMenu, 220);
      },
    });
    item.setAttribute('role', 'menuitemcheckbox');
    item.setAttribute('aria-checked', String(isOn));
  };

  if (scheduledShutdownAt > Date.now() + 1000) {
    const remStr = formatRemainingMs(scheduledShutdownAt - Date.now());
    makeItem({
      icon: 'power',
      label: `Desligar PC (${remStr})`,
      trailing: badge('Cancelar'),
      className: 'danger',
      onClick: async () => {
        await invoke('cancel_shutdown').catch(() => {});
        scheduledShutdownAt = 0;
        broadcastReminders();
        showBubble('Desligamento agendado cancelado.', 3500);
      },
    });
    separator();
  }

  const seated = perchedHwnd !== null || currentMood === 'sit';
  makeItem({
    icon: seated ? 'down' : 'sit',
    label: seated ? 'Descer pra barra' : 'Sentar na janela',
    onClick: () => {
      if (seated) returnToTaskbar();
      else tryAutoPerchOnWindow().then((ok) => { if (!ok) setMood('sit'); });
    },
  });
  toggleItem('walk', 'Passeio automático', roamingEnabled, () => {
    roamingEnabled = !roamingEnabled;
    if (!roamingEnabled) stopWalking(true);
    else scheduleNextRoam(3500);
    showBubble(roamingEnabled ? 'Passeio automático ligado.' : 'Passeio pausado.', 3200);
    return roamingEnabled;
  });
  toggleItem('chat', 'Falas espontâneas', spontaneousEnabled, () => {
    spontaneousEnabled = !spontaneousEnabled;
    if (spontaneousEnabled) scheduleNextChatter();
    showBubble(spontaneousEnabled ? 'Falas espontâneas ligadas.' : 'Modo silencioso ligado.', 3200);
    return spontaneousEnabled;
  });

  if (skins.length > 0) {
    separator();
    const arrow = document.createElement('span');
    arrow.className = 'ctx-chevron';
    arrow.innerHTML = svgIcon(ICONS.chevron);
    const countBadge = badge(String(skins.length));
    const trailing = document.createElement('span');
    trailing.className = 'ctx-trailing';
    trailing.append(countBadge, arrow);

    const listWrap = document.createElement('div');
    listWrap.className = 'ctx-skins';
    const toggleSkinsBtn = makeItem({
      icon: 'shirt',
      label: 'Skins',
      trailing,
      keepOpen: true,
      onClick: () => {
        const opening = !listWrap.classList.contains('open');
        listWrap.classList.toggle('open', opening);
        toggleSkinsBtn.classList.toggle('expanded', opening);
        toggleSkinsBtn.setAttribute('aria-expanded', String(opening));
        // Reposiciona caso o menu passe da borda inferior ao expandir
        const mh = ctxMenu.offsetHeight || 240;
        const curTop = parseInt(ctxMenu.style.top, 10) || 8;
        if (curTop + mh > window.innerHeight - 8) {
          ctxMenu.style.top = `${Math.max(8, window.innerHeight - mh - 8)}px`;
        }
        syncHitRects();
      },
    });
    toggleSkinsBtn.setAttribute('aria-expanded', 'false');

    skins.forEach((s) => {
      const active = s.active || s.id === currentSkinId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ctx-item ctx-skin${active ? ' active' : ''}`;
      const thumb = document.createElement('span');
      thumb.className = 'ctx-thumb';
      const src = s.id === 'padrao' ? 'sprites/aster_idle.png' : (s.preview || '');
      if (src) {
        const img = document.createElement('img');
        img.src = src;
        img.alt = '';
        thumb.appendChild(img);
      }
      const name = document.createElement('span');
      name.className = 'ctx-text';
      name.textContent = s.name;
      btn.append(thumb, name);
      if (active) {
        const ok = document.createElement('span');
        ok.className = 'ctx-check';
        ok.innerHTML = svgIcon(ICONS.check);
        btn.appendChild(ok);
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
    ctxMenu.appendChild(listWrap);
  }

  separator();
  makeItem({ icon: 'gear', label: 'Configurações...', onClick: () => invoke?.('open_settings')?.catch(() => {}) });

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
