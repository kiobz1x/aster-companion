// Voz: microfone (Whisper), TTS (Fish Audio) e lip-sync
const DEBUG_VOICE = false;
const SAMPLE_RATE = 16000;
const VOICE_FRAME = 2048;
const FRAME_MS = (VOICE_FRAME / SAMPLE_RATE) * 1000;
const PREROLL_FRAMES = 4;
const START_FRAMES = 2;
const MIN_VOICED_FRAMES = 3;
const END_SILENCE_MS = 1600;
const MAX_PHRASE_MS = 15000;
const MIN_START_RMS = 0.008;
const MIN_KEEP_RMS = 0.005;
const WAKE_WINDOW_MS = 16000;

let voiceEnabled = false;
let voiceWorkersReady = false;
let voiceInitInProgress = false;
let awaitingCommand = false;
let awaitingUntil = 0;
let directVoiceOneshot = false;
let directVoiceTimeout = null;

let micStream = null;
let micAudioCtx = null;
let micProcessor = null;
let micMuteGain = null;
let isTranscribing = false;
let voiceBusy = false;

let ttsAudioCtx = null;
let audioSuspendTimer = null;
let currentAudioPlayer = null;
let currentAudioUrl = null;
let lipSyncTimer = null;

function scheduleAudioCtxSuspend() {
  clearTimeout(audioSuspendTimer);
  audioSuspendTimer = setTimeout(() => {
    if (ttsAudioCtx && ttsAudioCtx.state === 'running' && !ttsPlaying && !ttsPending && !ttsQueueRunning) {
      ttsAudioCtx.suspend().catch(() => {});
    }
  }, 30000);
}
let ttsPending = false;
let ttsPlaying = false;
let ttsPendingTimer = null;
let voiceIgnoreUntil = 0;

const voiceState = { noise: 0.01 };

function vlog(...args) {
  if (DEBUG_VOICE) console.log('[voz]', ...args);
}

function setTtsPending(v) {
  ttsPending = v;
  if (ttsPendingTimer) {
    clearTimeout(ttsPendingTimer);
    ttsPendingTimer = null;
  }
  if (v) {
    ttsPendingTimer = setTimeout(() => {
      ttsPending = false;
    }, 25000);
  }
}

function uint8ToBase64(bytes) {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

function base64ToBlobUrl(base64, mime) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

function downsampleTo16k(samples, inputRate) {
  if (!inputRate || inputRate === SAMPLE_RATE) return samples;
  const ratio = inputRate / SAMPLE_RATE;
  const newLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = pos - i0;
    out[i] = samples[i0] * (1 - frac) + samples[i1] * frac;
  }
  return out;
}

function encodeWAVBase64(samples, inputRate) {
  const pcm16k = downsampleTo16k(samples, inputRate);
  const buffer = new ArrayBuffer(44 + pcm16k.length * 2);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm16k.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm16k.length * 2, true);

  let offset = 44;
  for (let i = 0; i < pcm16k.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, pcm16k[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return uint8ToBase64(new Uint8Array(buffer));
}

let ttsSessionId = 0;
let ttsQueue = [];
let ttsQueueRunning = false;

function stopCurrentAudio() {
  ttsSessionId++;
  ttsQueue = [];
  ttsQueueRunning = false;
  try { window.speechSynthesis?.cancel(); } catch (_) {}
  if (lipSyncTimer) {
    clearInterval(lipSyncTimer);
    lipSyncTimer = null;
  }
  if (currentAudioPlayer) {
    try {
      currentAudioPlayer.pause();
    } catch (_) {}
    currentAudioPlayer = null;
  }
  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }
  ttsPlaying = false;
  setTtsPending(false);
}

async function playTtsPayload(audioBase64, mime, { clearQueue = true } = {}) {
  if (clearQueue) stopCurrentAudio();
  const url = base64ToBlobUrl(audioBase64, mime);
  const audio = new Audio(url);
  audio.volume = ttsVolume;
  currentAudioPlayer = audio;
  currentAudioUrl = url;
  ttsPlaying = true;
  setTtsPending(false);

  // Conecta no AnalyserNode para lip-sync real com o volume da fala
  let srcNode = null;
  let analyser = null;
  let timeData = null;
  try {
    if (!ttsAudioCtx) ttsAudioCtx = new AudioContext();
    if (ttsAudioCtx.state === 'suspended') {
      await ttsAudioCtx.resume().catch(() => {});
    }
    // Só roteia pelo AnalyserNode se o AudioContext estiver realmente rodando (nunca muta o áudio)
    if (ttsAudioCtx.state === 'running') {
      srcNode = ttsAudioCtx.createMediaElementSource(audio);
      analyser = ttsAudioCtx.createAnalyser();
      analyser.fftSize = 256;
      srcNode.connect(analyser);
      analyser.connect(ttsAudioCtx.destination);
      timeData = new Uint8Array(analyser.frequencyBinCount);
    }
  } catch (e) {
    console.warn('[lip-sync] fallback simples:', e);
  }

  const startLipSync = () => {
    if (!analyser || !timeData) return;
    let smoothAmp = 0;
    let isTalkFrame = false;
    let lastSwitchAt = 0;
    const MIN_HOLD_MS = 240; // evita piscar rápido (troca suave e natural)

    const tick = () => {
      if (!ttsPlaying || currentAudioPlayer !== audio || audio.paused || audio.ended) {
        if (lipSyncTimer) {
          clearInterval(lipSyncTimer);
          lipSyncTimer = null;
        }
        return;
      }
      analyser.getByteTimeDomainData(timeData);
      let sum = 0;
      for (let i = 0; i < timeData.length; i++) sum += Math.abs(timeData[i] - 128);
      const amp = sum / timeData.length;
      smoothAmp = smoothAmp * 0.72 + amp * 0.28;
      VoiceFx.setLevel('tts', smoothAmp / 18);

      const now = performance.now();
      const isSeated = currentMood === 'sit' || perchedHwnd !== null;
      const talkSprite = currentMood === 'idle' ? SPRITES.talk_calm : SPRITES.talk;
      if (!gamePerfMode && !isWalking && !isSeated && now - lastSwitchAt >= MIN_HOLD_MS) {
        if (!isTalkFrame && smoothAmp > 6.0) {
          isTalkFrame = true;
          lastSwitchAt = now;
          sprite.src = talkSprite;
        } else if (isTalkFrame && smoothAmp < 3.2) {
          isTalkFrame = false;
          lastSwitchAt = now;
          sprite.src = SPRITES[currentMood] || SPRITES.idle;
        }
      }
    };
    if (lipSyncTimer) clearInterval(lipSyncTimer);
    lipSyncTimer = setInterval(tick, 120);
  };

  const finish = () => {
    if (lipSyncTimer) {
      clearInterval(lipSyncTimer);
      lipSyncTimer = null;
    }
    try { srcNode?.disconnect(); } catch (_) {}
    try { analyser?.disconnect(); } catch (_) {}
    if (currentAudioPlayer === audio) {
      currentAudioPlayer = null;
      ttsPlaying = false;
    }
    if (currentAudioUrl === url) {
      URL.revokeObjectURL(url);
      currentAudioUrl = null;
    }
    if (!isWalking) {
      sprite.src = SPRITES[currentMood] || SPRITES.idle;
    }
    voiceIgnoreUntil = Date.now() + 650; // trava anti-eco após terminar de falar
    scheduleBubbleAutoHide(7000);
    scheduleAudioCtxSuspend();
    resetIdleTimer();
  };

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      finish();
      resolve();
    };
    audio.onplay = startLipSync;
    audio.onended = done;
    audio.onerror = done;

    audio.play().catch((e) => {
      console.error('[TTS play]', e);
      done();
    });
  });
}

function pickSoftPtBrVoice() {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  return (
    voices.find((v) => /thalita.*natural/i.test(v.name)) ||
    voices.find((v) => /francisca.*natural/i.test(v.name)) ||
    voices.find((v) => /natural/i.test(v.name) && /pt-BR/i.test(v.lang)) ||
    voices.find((v) => /pt-BR/i.test(v.lang) && !/daniel|antonio/i.test(v.name)) ||
    voices.find((v) => /pt-BR/i.test(v.lang)) ||
    null
  );
}
if ('speechSynthesis' in window) {
  window.speechSynthesis.getVoices();
}

function playEdgeNeuralSpeech(text, sessionId) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window) || sessionId !== ttsSessionId) {
      resolve();
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'pt-BR';
    const voice = pickSoftPtBrVoice();
    if (voice) utt.voice = voice;
    utt.rate = 1.04;
    utt.pitch = 1.06;
    utt.volume = ttsVolume;

    let mouthTimer = null;
    let safetyTimer = null;
    let mouthOpen = false;
    let done = false;
    const stopMouth = () => {
      if (done) return;
      done = true;
      if (mouthTimer) { clearInterval(mouthTimer); mouthTimer = null; }
      if (safetyTimer) { clearTimeout(safetyTimer); safetyTimer = null; }
      ttsPlaying = false;
      if (!isWalking && !isDragging) {
        sprite.src = SPRITES[currentMood] || SPRITES.idle;
      }
      resolve();
    };

    safetyTimer = setTimeout(() => {
      try { window.speechSynthesis.cancel(); } catch (_) {}
      stopMouth();
    }, Math.max(8000, text.length * 140));

    utt.onstart = () => {
      if (sessionId !== ttsSessionId) { window.speechSynthesis.cancel(); stopMouth(); return; }
      ttsPlaying = true;
      if (!gamePerfMode) {
        const talkSprite = currentMood === 'idle' ? SPRITES.talk_calm : SPRITES.talk;
        mouthTimer = setInterval(() => {
          if (sessionId !== ttsSessionId || !ttsPlaying || isWalking || isDragging || currentMood === 'sit' || perchedHwnd !== null) return;
          mouthOpen = !mouthOpen;
          sprite.src = mouthOpen ? talkSprite : (SPRITES[currentMood] || SPRITES.idle);
        }, 160);
      }
    };
    utt.onend = stopMouth;
    utt.onerror = stopMouth;
    window.speechSynthesis.speak(utt);
  });
}

async function drainTtsQueue(sessionId) {
  if (ttsQueueRunning) return;
  ttsQueueRunning = true;
  try {
    while (ttsQueue.length > 0 && sessionId === ttsSessionId) {
      const nextPromise = ttsQueue.shift();
      const payload = await nextPromise;
      if (sessionId !== ttsSessionId) break;
      if (payload && payload.audio_base64) {
        if (payload.mime === 'edge-neural') {
          await playEdgeNeuralSpeech(payload.audio_base64, sessionId);
        } else {
          await playTtsPayload(payload.audio_base64, payload.mime, { clearQueue: false });
        }
      }
    }
  } finally {
    if (sessionId === ttsSessionId) {
      ttsQueueRunning = false;
      setTtsPending(false);
      if (!ttsPlaying) scheduleBubbleAutoHide(5500);
    }
  }
}

function enqueueVoiceChunk(text, sessionId) {
  // A voz lê o texto sem marcação: nada de "asterisco" nem URL soletrada.
  const plain = window.AsterMarkdown ? AsterMarkdown.toPlain(text) : text;
  const clean = plain.replace(/\|/g, ' ').replace(/\r?\n/g, ' ').trim();
  if (!clean || sessionId !== ttsSessionId) return;
  setTtsPending(true);
  // Dispara síntese imediatamente em paralelo enquanto o áudio anterior ainda toca (ou texto ainda chega)
  const synthPromise = invoke('synthesize_fish_speech', { text: clean }).catch((e) => {
    console.error('[Fish Audio TTS]', e);
    return null;
  });
  ttsQueue.push(synthPromise);
  drainTtsQueue(sessionId);
}

async function speakVoice(text) {
  const clean = text.replace(/\|/g, ' ').replace(/\r?\n/g, ' ').trim();
  if (!clean) return;
  stopCurrentAudio();
  enqueueVoiceChunk(clean, ttsSessionId);
}
