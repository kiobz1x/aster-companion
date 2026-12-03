// Arrastar janela e animações
let bounceTimer = null;
function triggerBounce() {
  clearTimeout(bounceTimer);
  wrapper.classList.remove('bounce');
  void wrapper.offsetWidth;
  wrapper.classList.add('bounce');
  // Remove .bounce ao terminar (0.42s) para não sobrescrever .music-groove nem breathe!
  bounceTimer = setTimeout(() => {
    wrapper.classList.remove('bounce');
    bounceTimer = null;
  }, 450);
}

let angryShakeTimer = null;
function setMood(mood) {
  const prevMood = currentMood;
  const effectiveMood = (perchedHwnd !== null && mood !== 'drag') ? 'sit' : mood;
  currentMood = SPRITES[effectiveMood] ? effectiveMood : 'idle';
  wrapper.classList.toggle('music-groove', currentMood === 'music' && !isWalking && !isDragging);
  wrapper.classList.toggle('angry-state', currentMood === 'angry');
  if (currentMood === 'angry' && prevMood !== 'angry' && !gamePerfMode) {
    clearTimeout(angryShakeTimer);
    wrapper.classList.remove('bounce', 'angry-shake');
    void wrapper.offsetWidth;
    wrapper.classList.add('angry-shake');
    angryShakeTimer = setTimeout(() => wrapper.classList.remove('angry-shake'), 500);
  }
  if (!isWalking) {
    sprite.src = SPRITES[currentMood];
  }
}

function resetIdleTimer() {
  wrapper.classList.remove('sleeping');
  if (!isSpeaking && !ttsPlaying && !isWalking && currentMood === 'sleepy') {
    setMood('idle');
  }
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    // Não dorme enquanto está curtindo música
    if (!isSpeaking && !ttsPlaying && !isWalking && !(nowPlaying.playing && currentMood === 'music')) {
      wrapper.classList.add('sleeping');
      setMood('sleepy');
    }
  }, 45000);
}

// Passeio pela barra de tarefas
function stopWalking(restoreIdle = true) {
  if (!isWalking) return;
  isWalking = false;
  clearInterval(walkMoveTimer);
  clearInterval(walkFrameTimer);
  walkMoveTimer = null;
  walkFrameTimer = null;
  wrapper.classList.remove('shimeji-hop');
  sprite.style.setProperty('--flip', '1');
  sprite.style.setProperty('--tilt', '0deg');
  if (restoreIdle && !isDragging) {
    if (perchedHwnd === null && currentMood !== 'sit') {
      currentMood = 'idle';
    }
    sprite.src = SPRITES[currentMood] || SPRITES.idle;
  }
}

async function startWalk(force = false) {
  if (!invoke || isWalking) return;
  const hopMode = !currentSkinHasWalk;
  if (!force) {
    const busy =
      !roamingEnabled ||
      currentMood !== 'idle' ||
      isSpeaking ||
      isThinking ||
      isDragging ||
      isListeningVoice ||
      ttsPlaying ||
      wrapper.classList.contains('sleeping') ||
      !inputBox.classList.contains('ui-hidden') ||
      !speechBubble.classList.contains('ui-hidden');
    if (busy) return;
  }

  let bounds;
  try {
    bounds = await invoke('get_desktop_bounds');
  } catch {
    return;
  }

  const span = bounds.max_x - bounds.min_x;
  if (span < 120) return;

  // Escolhe um destino natural entre 180px e 520px (evita ficar presa nas bordas)
  const minDist = Math.round(180 * bounds.scale);
  const maxDist = Math.round(520 * bounds.scale);
  let targetX = bounds.win_x;
  for (let i = 0; i < 8; i++) {
    const dir =
      bounds.win_x < bounds.min_x + span * 0.2
        ? 1
        : bounds.win_x > bounds.max_x - span * 0.2
          ? -1
          : Math.random() < 0.5
            ? -1
            : 1;
    const dist = minDist + Math.random() * (maxDist - minDist);
    const cand = Math.max(bounds.min_x, Math.min(bounds.max_x, Math.round(bounds.win_x + dir * dist)));
    if (Math.abs(cand - bounds.win_x) >= minDist * 0.6) {
      targetX = cand;
      break;
    }
  }
  if (Math.abs(targetX - bounds.win_x) < 40) return;

  isWalking = true;
  wrapper.classList.remove('music-groove');
  resetIdleTimer();
  scheduleBubbleAutoHide(2500);
  const dir = targetX > bounds.win_x ? 1 : -1;
  sprite.style.setProperty('--flip', hopMode ? (dir > 0 ? '-1' : '1') : (dir > 0 ? '1' : '-1'));
  sprite.style.setProperty('--tilt', hopMode ? '-4deg' : '0deg');

  if (hopMode) {
    sprite.src = SPRITES.idle;
    wrapper.classList.add('shimeji-hop');
  } else {
    let frameIdx = 0;
    sprite.src = WALK_FRAMES[0];
    walkFrameTimer = setInterval(() => {
      if (!isWalking) return;
      frameIdx = (frameIdx + 1) % WALK_FRAMES.length;
      sprite.src = WALK_FRAMES[frameIdx];
    }, 125);
  }

  let curX = bounds.win_x;
  const walkY = bounds.win_y;
  const stepPx = Math.max(2, Math.round((hopMode ? 3.1 : 2.6) * bounds.scale));
  let moveInFlight = false;

  walkMoveTimer = setInterval(() => {
    if (!isWalking || moveInFlight) return;
    const remaining = targetX - curX;
    if (Math.abs(remaining) <= stepPx) {
      curX = targetX;
      invoke('move_window_pos', { x: curX, y: walkY }).catch(() => {});
      stopWalking(true);
      resetIdleTimer();
      return;
    }
    curX += dir * stepPx;
    moveInFlight = true;
    invoke('move_window_pos', { x: curX, y: walkY })
      .catch(() => stopWalking(true))
      .finally(() => {
        moveInFlight = false;
      });
  }, 33);
}

function clearAutoPerch() {
  perchedHwnd = null;
  perchedRelX = null;
  clearInterval(perchWatchTimer);
  clearTimeout(perchLeaveTimer);
  perchWatchTimer = null;
  perchLeaveTimer = null;
}

function startPerchMonitor(hwnd, relX, autoLeave = false) {
  perchedHwnd = hwnd;
  perchedRelX = typeof relX === 'number' ? relX : null;
  clearInterval(perchWatchTimer);
  let perchCheckInFlight = false;
  perchWatchTimer = setInterval(async () => {
    if (perchCheckInFlight) return;
    if (perchedHwnd === null || isDragging || currentMood !== 'sit') {
      clearAutoPerch();
      return;
    }
    perchCheckInFlight = true;
    try {
      const alivePos = await invoke('check_perch_alive', { hwnd: perchedHwnd, relX: perchedRelX });
      if (!alivePos) {
        returnToTaskbar();
      } else {
        const b = await invoke('get_desktop_bounds');
        if (Math.abs(b.win_x - alivePos.x) > 3 || Math.abs(b.win_y - alivePos.y) > 3) {
          invoke('move_window_pos', { x: alivePos.x, y: alivePos.y }).catch(() => {});
        }
      }
    } catch {
      clearAutoPerch();
    } finally {
      perchCheckInFlight = false;
    }
  }, 650);

  clearTimeout(perchLeaveTimer);
  if (autoLeave) {
    perchLeaveTimer = setTimeout(() => {
      if (perchedHwnd !== null && currentMood === 'sit' && !isSpeaking && !isThinking && !isDragging) {
        returnToTaskbar();
      }
    }, 45000 + Math.random() * 25000);
  }
}

function spawnTransitionSparks(count = 10) {
  if (gamePerfMode || !wrapper || !sprite) return;
  const isNatal = /natal/i.test(currentSkinId || '');
  const isSakura = currentUiTheme === 'sakura';
  const symbols = isNatal ? ['❄', '✦', '•'] : isSakura ? ['❀', '✧', '•'] : ['✦', '✧', '★', '•'];
  const sRect = sprite.getBoundingClientRect();
  const wRect = wrapper.getBoundingClientRect();
  const cx = sRect.left - wRect.left + sRect.width * 0.5;
  const cy = sRect.top - wRect.top + sRect.height * 0.48;

  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'fx-spark';
    el.textContent = symbols[Math.floor(Math.random() * symbols.length)];
    el.style.left = `${Math.round(cx + (Math.random() - 0.5) * 90)}px`;
    el.style.top = `${Math.round(cy + (Math.random() - 0.5) * 140)}px`;
    el.style.fontSize = `${10 + Math.random() * 8}px`;
    el.style.color = isNatal ? '#f8fafc' : isSakura ? '#f9a8d4' : 'var(--accent-soft)';
    el.style.textShadow = '0 0 8px rgba(var(--accent-soft-rgb), 0.9)';
    el.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 70)}px`);
    el.style.setProperty('--dy', `${Math.round(-12 - Math.random() * 44)}px`);
    wrapper.appendChild(el);
    setTimeout(() => el.remove(), 600);
  }
}

async function starlightMoveTo(targetX, targetY) {
  if (!invoke || isDragging) return;
  spawnTransitionSparks(12);
  wrapper.classList.remove('starlight-in');
  wrapper.classList.add('starlight-out');
  await new Promise((r) => setTimeout(r, 240));
  if (isDragging) {
    wrapper.classList.remove('starlight-out');
    return;
  }
  await invoke('move_window_pos', { x: targetX, y: targetY }).catch(() => {});
  wrapper.classList.remove('starlight-out');
  wrapper.classList.add('starlight-in');
  spawnTransitionSparks(12);
  await new Promise((r) => setTimeout(r, 290));
  wrapper.classList.remove('starlight-in');
  syncHitRects();
}

async function returnToTaskbar() {
  clearAutoPerch();
  try {
    const bounds = await invoke('get_desktop_bounds');
    await starlightMoveTo(bounds.win_x, bounds.floor_y);
  } catch (_) {}
  if (!isSpeaking && !isThinking && !isDragging && !ttsPlaying) {
    setMood('idle');
  }
}

async function tryAutoPerchOnWindow() {
  if (!invoke || isWalking || isDragging) return false;
  let target;
  try {
    target = await invoke('find_auto_perch');
  } catch {
    return false;
  }
  if (!target) return false;

  resetIdleTimer();
  await starlightMoveTo(target.snap_x, target.snap_y);
  if (isDragging) return true;

  setMood('sit');
  syncHitRects();
  startPerchMonitor(target.hwnd, target.snap_x - target.win_left, true);

  return true;
}

function scheduleNextRoam(customDelayMs) {
  clearTimeout(roamScheduleTimer);
  const delay = typeof customDelayMs === 'number' ? customDelayMs : 18000 + Math.random() * 18000;
  roamScheduleTimer = setTimeout(async () => {
    const canRoam =
      roamingEnabled &&
      currentMood === 'idle' &&
      !isWalking &&
      !isSpeaking &&
      !isThinking &&
      !isDragging &&
      !isListeningVoice &&
      !ttsPlaying &&
      !wrapper.classList.contains('sleeping') &&
      inputBox.classList.contains('ui-hidden') &&
      speechBubble.classList.contains('ui-hidden');

    if (canRoam) {
      // ~35% de chance de subir e sentar numa janela aberta; senão passeia pela barra
      const perched = Math.random() < 0.35 ? await tryAutoPerchOnWindow() : false;
      if (!perched) startWalk(false);
    }
    scheduleNextRoam();
  }, delay);
}

function scheduleBlink() {
  clearTimeout(blinkTimer);
  const delay = 3200 + Math.random() * 3600;
  blinkTimer = setTimeout(() => {
    const canBlink =
      currentMood === 'idle' &&
      !isWalking &&
      !isSpeaking &&
      !isThinking &&
      !isDragging &&
      !isListeningVoice &&
      !ttsPlaying &&
      !wrapper.classList.contains('sleeping');

    if (canBlink) {
      sprite.src = SPRITES.blink;
      setTimeout(() => {
        if (currentMood === 'idle' && !isWalking && !isSpeaking && !isThinking && !isDragging && !isListeningVoice && !ttsPlaying) {
          sprite.src = SPRITES.idle;
        }
      }, 145);
    }
    scheduleBlink();
  }, delay);
}

let pendulumAngle = 0;
let pendulumVel = 0;
let pendulumRaf = null;

function stopPendulumDecay() {
  if (pendulumRaf) {
    cancelAnimationFrame(pendulumRaf);
    pendulumRaf = null;
  }
}

function startPendulumDecay() {
  stopPendulumDecay();
  const tick = () => {
    if (isDragging) return;
    const spring = -pendulumAngle * 0.11;
    pendulumVel = (pendulumVel + spring) * 0.85;
    pendulumAngle += pendulumVel;

    if (Math.abs(pendulumAngle) < 0.2 && Math.abs(pendulumVel) < 0.2) {
      pendulumAngle = 0;
      pendulumVel = 0;
      sprite.classList.remove('dragging-pendulum');
      sprite.style.setProperty('--tilt', '0deg');
      pendulumRaf = null;
      return;
    }
    sprite.style.setProperty('--tilt', `${pendulumAngle.toFixed(2)}deg`);
    pendulumRaf = requestAnimationFrame(tick);
  };
  pendulumRaf = requestAnimationFrame(tick);
}

async function beginPendulumDrag() {
  if (!invoke || isDragging) return;
  isDragging = true;
  wrapper.classList.remove('music-groove');
  clearAutoPerch();
  stopWalking(false);
  stopPendulumDecay();
  resetIdleTimer();

  sprite.src = SPRITES.drag;
  sprite.classList.add('dragging-pendulum');
  pendulumAngle = 0;
  pendulumVel = 0;

  let info;
  try {
    info = await invoke('drag_start');
  } catch {
    isDragging = false;
    sprite.classList.remove('dragging-pendulum');
    return;
  }

  let lastCx = info.last_cx;
  let lastVx = 0;
  let maxShake = 0;

  while (isDragging) {
    let res;
    try {
      res = await invoke('drag_poll', {
        grabDx: info.grab_dx,
        grabDy: info.grab_dy,
        lastCx,
      });
    } catch {
      break;
    }

    lastCx = res.cx;
    if (!res.pressed) break;

    // Física real de pêndulo (pivô no topo): arrastar pra direita (+vx) joga as pernas pra trás/esquerda (+ângulo horário)
    const vxClamped = Math.max(-45, Math.min(45, res.vx));
    lastVx = lastVx * 0.5 + vxClamped * 0.5;
    maxShake = Math.max(maxShake, Math.abs(vxClamped));
    const inertia = vxClamped * 0.18;
    const spring = -pendulumAngle * 0.10;
    pendulumVel = (pendulumVel + inertia + spring) * 0.84;
    pendulumAngle = Math.max(-24, Math.min(24, pendulumAngle + pendulumVel));
    sprite.style.setProperty('--tilt', `${pendulumAngle.toFixed(2)}deg`);

    await new Promise((r) => requestAnimationFrame(r));
  }

  isDragging = false;

  // Verifica se soltou perto da borda superior de alguma janela aberta -> senta nela e acompanha X+Y!
  let perched = null;
  try {
    const perch = await invoke('find_window_perch');
    if (perch) {
      await invoke('move_window_pos', { x: perch.snap_x, y: perch.snap_y });
      perched = perch;
    }
  } catch (_) {}

  if (perched) {
    setMood('sit');
    startPerchMonitor(perched.hwnd, perched.snap_x - perched.win_left, false);
    showBubble('Acomodei aqui em cima.', 3200);
    if (spontaneousEnabled) speakVoice('Acomodei aqui em cima.');
  } else {
    // Gravidade suave + arremesso até a barra de tarefas se soltou no ar
    let fellHard = false;
    try {
      const b = await invoke('get_desktop_bounds');
      if (b && b.win_y < b.floor_y - 12) {
        let fx = b.win_x;
        let fy = b.win_y;
        let vx = Math.max(-22, Math.min(22, lastVx * b.scale * 0.55));
        let vy = 0;
        const gravity = 0.72 * b.scale;
        const maxVy = 17 * b.scale;
        fellHard = Math.abs(lastVx) > 26 || (b.floor_y - b.win_y) > 360 * b.scale;
        for (let step = 0; step < 95; step++) {
          if (isDragging) break;
          vy = Math.min(maxVy, vy + gravity);
          fx += vx;
          fy += vy;
          vx *= 0.96;
          if (fx < b.min_x) { fx = b.min_x; vx = -vx * 0.4; }
          if (fx > b.max_x) { fx = b.max_x; vx = -vx * 0.4; }
          if (fy >= b.floor_y) {
            fy = b.floor_y;
            await invoke('move_window_pos', { x: Math.round(fx), y: Math.round(fy) }).catch(() => {});
            break;
          }
          await invoke('move_window_pos', { x: Math.round(fx), y: Math.round(fy) }).catch(() => {});
          await new Promise((r) => setTimeout(r, 16));
        }
        triggerBounce();
      }
    } catch (_) {}

    if ((maxShake > 32 || fellHard) && !isSpeaking && !isThinking) {
      setMood('angry');
      const msg = fellHard && maxShake <= 32 ? 'Ei, não me joga assim!' : 'Ei, não me chacoalha assim!';
      showBubble(msg, 3500);
      if (spontaneousEnabled) speakVoice(msg);
      setTimeout(() => {
        if (currentMood === 'angry' && !isSpeaking && !isThinking && !ttsPlaying) setMood('idle');
      }, 3200);
    } else if (!isSpeaking && !isThinking && !ttsPlaying) {
      setMood(currentMood === 'sit' ? 'idle' : (currentMood || 'idle'));
    }
  }

  startPendulumDecay();
  syncHitRects();
}

wrapper.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  stopWalking(true);
  const startX = e.screenX;
  const startY = e.screenY;
  let dragged = false;

  const onMove = (ev) => {
    if (!dragged && (Math.abs(ev.screenX - startX) > 4 || Math.abs(ev.screenY - startY) > 4)) {
      dragged = true;
      cleanup();
      beginPendulumDrag();
    }
  };
  const onUp = () => {
    cleanup();
    if (!dragged) {
      resetIdleTimer();
      triggerBounce();
      toggleChat();
    }
  };
  const cleanup = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
});

window.addEventListener('mousemove', (e) => {
  if (gamePerfMode || wrapper.classList.contains('sleeping') || isWalking || isDragging || pendulumRaf) return;
  const centerX = window.innerWidth / 2;
  const angle = ((e.clientX - centerX) / centerX) * 2.2;
  sprite.style.setProperty('--tilt', `${angle.toFixed(2)}deg`);
});
