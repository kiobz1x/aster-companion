// Palavras de ativação ("Aster") - sem 'estar' para evitar falso positivo
const WAKE_WORDS = new Set([
  'aster', 'asters', 'astor', 'asther', 'esther', 'ester', 'haster', 'hastor',
  'asta', 'aste', 'astra', 'astre', 'aces', 'after', 'easter', 'master',
]);

function playVoiceBeep(freq = 740, durSec = 0.11) {
  try {
    const ctx = ttsAudioCtx || new AudioContext();
    if (!ttsAudioCtx) ttsAudioCtx = ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.04, Math.min(0.22, ttsVolume * 0.25)), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durSec + 0.02);
  } catch (_) {}
}

function normWord(s) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

function isWakeWord(w) {
  return !!w && (WAKE_WORDS.has(w) || levenshtein(w, 'aster') <= 1);
}

function findWake(text) {
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < Math.min(words.length, 3); i++) {
    const w = normWord(words[i]);
    if (isWakeWord(w)) {
      return words.slice(i + 1).join(' ').replace(/^[,:;.!?\s]+/, '').trim();
    }
    if (i + 1 < words.length && isWakeWord(w + normWord(words[i + 1]))) {
      return words.slice(i + 2).join(' ').replace(/^[,:;.!?\s]+/, '').trim();
    }
  }
  return null;
}

function runVoiceCommand(command) {
  voiceBusy = true;
  Promise.resolve(askAster(command))
    .catch((e) => console.error(e))
    .finally(() => {
      voiceBusy = false;
      voiceIgnoreUntil = Date.now() + 350;
    });
}

function handleSpokenText(transcript) {
  const clean = transcript.replace(/^[.,!?\s]+|[.,!?\s]+$/g, '');
  if (!clean) return;

  if (awaitingCommand) {
    awaitingCommand = false;
    clearTimeout(directVoiceTimeout);
    directVoiceTimeout = null;
    const wasOneshot = directVoiceOneshot;
    directVoiceOneshot = false;
    if (wasOneshot) {
      voiceEnabled = false;
      micBtn.classList.remove('listening');
      micIndicator?.classList.remove('active');
      stopMicCapture();
    }
    if (Date.now() < awaitingUntil) {
      runVoiceCommand(clean);
      return;
    }
  }

  const command = findWake(clean);
  if (command === null) {
    showBubble(`Ouvi "${clean}" (diga "Aster" antes ou use Alt+V)`, 4500);
    return;
  }

  if (command.length > 1) {
    isListeningVoice = false;
    runVoiceCommand(command);
  } else {
    awaitingCommand = true;
    awaitingUntil = Date.now() + WAKE_WINDOW_MS;
    isListeningVoice = true;
    resetIdleTimer();
    triggerBounce();
    playVoiceBeep(780, 0.12);
    sprite.src = SPRITES.listen;
    showBubble(`Tô ouvindo${vocative()}. Manda.`, 16000);
    speakVoice('Tô ouvindo.');
  }
}

async function finishPhrase(frames) {
  isTranscribing = true;
  try {
    const total = frames.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(total);
    let pos = 0;
    let sq = 0;
    for (const c of frames) {
      merged.set(c, pos);
      pos += c.length;
      for (let i = 0; i < c.length; i++) sq += c[i] * c[i];
    }
    const meanRms = Math.sqrt(sq / total);
    const inputRate = micAudioCtx?.sampleRate || SAMPLE_RATE;
    const wavBase64 = encodeWAVBase64(merged, inputRate);

    showBubble('Processando voz...', 0);
    const heard = await invoke('transcribe_audio', { wavBase64 });
    vlog('whisper:', JSON.stringify(heard));

    if (!voiceEnabled) return;

    if (heard) {
      handleSpokenText(heard);
    } else {
      voiceState.noise = Math.min(0.025, Math.max(voiceState.noise, meanRms * 0.45));
      showBubble('Escutando... (diga "Aster" + pedido)', 4000);
    }
  } catch (err) {
    console.error('[STT]', err);
    if (voiceEnabled) {
      showBubble(`Erro STT: ${String(err).slice(0, 75)}`, 8000);
    }
  } finally {
    isTranscribing = false;
  }
}

async function startMicCapture() {
  if (micAudioCtx) return;

  micStream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  if (!voiceEnabled) {
    stopMicCapture();
    return;
  }

  // Usa a taxa nativa do dispositivo (ex: 48kHz) e faz downsample pra 16kHz no WAV
  // (evita áudio zerado em drivers Windows/WebView2 que rejeitam AudioContext 16kHz)
  micAudioCtx = new AudioContext();
  if (micAudioCtx.state === 'suspended') await micAudioCtx.resume();
  const actualFrameMs = (VOICE_FRAME / micAudioCtx.sampleRate) * 1000;
  const prerollMax = Math.max(4, Math.round(500 / actualFrameMs));

  const source = micAudioCtx.createMediaStreamSource(micStream);
  micProcessor = micAudioCtx.createScriptProcessor(VOICE_FRAME, 1, 1);
  micMuteGain = micAudioCtx.createGain();
  micMuteGain.gain.value = 0;

  let pre = [];
  let chunks = [];
  let consecutiveVoice = 0;
  let voicedFrames = 0;
  let silenceFrames = 0;
  let capturing = false;
  let calibFrames = 0;
  let calibSum = 0;

  const resetCapture = () => {
    pre = [];
    chunks = [];
    consecutiveVoice = 0;
    voicedFrames = 0;
    silenceFrames = 0;
    capturing = false;
  };

  micProcessor.onaudioprocess = (e) => {
    const botTalking =
      isSpeaking ||
      isThinking ||
      ttsPending ||
      ttsPlaying ||
      voiceBusy ||
      Date.now() < voiceIgnoreUntil;

    if (!voiceEnabled || !voiceWorkersReady || isTranscribing || botTalking) {
      resetCapture();
      return;
    }

    const input = e.inputBuffer.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    const rms = Math.sqrt(sum / input.length);
    VoiceFx.setLevel('mic', (rms - voiceState.noise) / 0.05);

    if (calibFrames < 8) {
      calibSum += rms;
      calibFrames++;
      if (calibFrames === 8) {
        voiceState.noise = Math.min(0.025, calibSum / 8);
        vlog(`calibrado: noise=${voiceState.noise.toFixed(4)} rate=${micAudioCtx.sampleRate}`);
      }
      return;
    }

    const startThr = Math.max(MIN_START_RMS, voiceState.noise * 2.0);
    const keepThr = Math.max(MIN_KEEP_RMS, voiceState.noise * 1.5);
    const voiced = rms > (capturing ? keepThr : startThr);
    const frame = new Float32Array(input);

    if (!capturing) {
      pre.push(frame);
      if (pre.length > prerollMax) pre.shift();

      if (voiced) {
        consecutiveVoice++;
        if (consecutiveVoice >= START_FRAMES) {
          stopWalking(false);
          capturing = true;
          isListeningVoice = true;
          chunks = [...pre];
          pre = [];
          voicedFrames = consecutiveVoice;
          silenceFrames = 0;
          sprite.src = SPRITES.listen;
          showBubble('Captando voz...', 0);
        }
      } else {
        consecutiveVoice = 0;
        voiceState.noise = voiceState.noise * 0.97 + rms * 0.03;
      }
      return;
    }

    chunks.push(frame);
    if (voiced) {
      voicedFrames++;
      silenceFrames = 0;
    } else {
      silenceFrames++;
    }

    const endedBySilence = silenceFrames * actualFrameMs >= END_SILENCE_MS;
    const endedByLength = chunks.length * actualFrameMs >= MAX_PHRASE_MS;
    if (endedBySilence || endedByLength) {
      const frames = chunks;
      const voicedCount = voicedFrames;
      resetCapture();

      if (voicedCount < MIN_VOICED_FRAMES) {
        isListeningVoice = false;
        sprite.src = SPRITES[currentMood] || SPRITES.idle;
        setBubbleText('Escutando... (diga "Aster" + pedido)');
        return;
      }
      isListeningVoice = false;
      finishPhrase(frames);
    }
  };

  source.connect(micProcessor);
  micProcessor.connect(micMuteGain);
  micMuteGain.connect(micAudioCtx.destination);
}

function stopMicCapture() {
  if (micProcessor) {
    micProcessor.onaudioprocess = null;
    micProcessor.disconnect();
    micProcessor = null;
  }
  if (micMuteGain) {
    micMuteGain.disconnect();
    micMuteGain = null;
  }
  if (micAudioCtx) {
    micAudioCtx.close().catch(() => {});
    micAudioCtx = null;
  }
  if (micStream) {
    micStream.getTracks().forEach((t) => t.stop());
    micStream = null;
  }
  isTranscribing = false;
}

micBtn.addEventListener('click', async () => {
  if (voiceInitInProgress) return;

  voiceEnabled = !voiceEnabled;
  if (voiceEnabled) {
    micBtn.classList.add('listening');
    micIndicator?.classList.add('active');
    try {
      if (!voiceWorkersReady) {
        voiceInitInProgress = true;
        showBubble('Iniciando microfone (1ª vez pode baixar modelo)...', 0);
        await invoke('init_voice');
        voiceWorkersReady = true;
        voiceInitInProgress = false;
      }
      if (!voiceEnabled) return; // usuário cancelou durante o carregamento
      await startMicCapture();
      showBubble('Escutando... (diga "Aster" + pedido)', 5000);
    } catch (err) {
      voiceInitInProgress = false;
      voiceEnabled = false;
      micBtn.classList.remove('listening');
      micIndicator?.classList.remove('active');
      setMood('angry');
      showBubble(`Erro na voz: ${err?.message || err}`, 9000);
    }
  } else {
    clearTimeout(directVoiceTimeout);
    directVoiceTimeout = null;
    directVoiceOneshot = false;
    micBtn.classList.remove('listening');
    micIndicator?.classList.remove('active');
    awaitingCommand = false;
    voiceBusy = false;
    stopMicCapture();
    stopCurrentAudio();
    showBubble('Microfone mutado.', 3500);
  }
});
