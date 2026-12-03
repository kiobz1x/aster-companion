// Headpat e partículas de carinho (adaptado pelo preset de personalidade sem if/else gigante)
function getHeadpatLines() {
  const preset = PERSONALITIES[currentPersonality] || PERSONALITIES.original;
  return preset.headpat(vocative());
}

let patAccum = 0;
let patLastX = null;
let patLastTime = 0;
let patCooldownUntil = 0;
let patResetTimer = null;

function spawnPatParticles() {
  const symbols = ['✦', '💜', '★', '✧', '♡'];
  const sRect = sprite.getBoundingClientRect();
  const wRect = wrapper.getBoundingClientRect();
  const baseX = sRect.left - wRect.left + sRect.width * 0.5;
  const baseY = sRect.top - wRect.top + sRect.height * 0.14;

  for (let i = 0; i < 6; i++) {
    setTimeout(() => {
      const p = document.createElement('span');
      p.className = 'pat-particle';
      p.textContent = symbols[Math.floor(Math.random() * symbols.length)];
      const rx = (Math.random() - 0.5) * 76;
      const ry = (Math.random() - 0.5) * 24;
      const dx = Math.round((Math.random() - 0.5) * 34);
      p.style.left = `${Math.round(baseX + rx)}px`;
      p.style.top = `${Math.round(baseY + ry)}px`;
      p.style.setProperty('--dx', `${dx}px`);
      wrapper.appendChild(p);
      setTimeout(() => p.remove(), 1200);
    }, i * 95);
  }
}

function triggerHeadpat() {
  patCooldownUntil = Date.now() + 4500;
  patAccum = 0;
  patLastX = null;

  stopWalking(false);
  resetIdleTimer();
  triggerBounce();
  spawnPatParticles();

  const lines = getHeadpatLines();
  const pick = lines[Math.floor(Math.random() * lines.length)];
  setMood(pick.mood);
  showBubble(pick.text, 4500);
  if (spontaneousEnabled) speakVoice(pick.text);

  clearTimeout(patResetTimer);
  patResetTimer = setTimeout(() => {
    if (!isSpeaking && !isThinking && !ttsPlaying && !isWalking) {
      setMood('idle');
    }
  }, 3600);
}

wrapper.addEventListener('mousemove', (e) => {
  if (isDragging || isSpeaking || isThinking || Date.now() < patCooldownUntil) {
    patLastX = null;
    patAccum = 0;
    return;
  }

  const rect = sprite.getBoundingClientRect();
  const inHeadX = e.clientX >= rect.left + rect.width * 0.15 && e.clientX <= rect.right - rect.width * 0.15;
  const inHeadY = e.clientY >= rect.top && e.clientY <= rect.top + rect.height * 0.28;

  if (!inHeadX || !inHeadY) {
    patLastX = null;
    patAccum = 0;
    return;
  }

  const now = Date.now();
  if (now - patLastTime > 650) {
    patAccum = 0;
  }
  if (patLastX !== null) {
    patAccum += Math.abs(e.clientX - patLastX);
  }
  patLastX = e.clientX;
  patLastTime = now;

  if (patAccum >= 260) {
    triggerHeadpat();
  }
});

function setMode(isHermes) {
  if (isHermes) {
    statusPill?.classList.add('hermes');
    modeLabel.innerText = '✦ Hermes';
  } else {
    statusPill?.classList.remove('hermes');
    modeLabel.innerText = 'Aster';
  }
}
