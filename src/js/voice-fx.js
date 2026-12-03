// Aster Companion - ondinha de áudio perto da Aster.
//
// Vermelha quando o microfone está ouvindo, na cor do tema quando ela está falando.
// O volume vem de quem já mede o áudio: o RMS do microfone (wake-word.js) e o analisador
// do lip-sync da voz (voice.js). Quando a voz não tem analisador (voz do Windows/Edge),
// as barras animam sozinhas pelo CSS.
//
// Usa globais de outros arquivos só em tempo de execução (ttsPlaying, gamePerfMode, micBtn).
const VoiceFx = (() => {
  const wave = document.getElementById('mic-indicator');
  const bars = wave ? Array.from(wave.querySelectorAll('i')) : [];
  // Cada barra reage um pouco diferente, para não subirem todas juntas.
  const WEIGHTS = [0.55, 0.85, 1, 0.8, 0.6];
  const SPEEDS = [5.1, 7.3, 6.2, 8.1, 5.7];
  const MIN_H = 3;
  const MAX_H = 16;
  const STALE_MS = 450;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  const levels = { mic: { value: 0, at: 0 }, tts: { value: 0, at: 0 } };
  let shown = 0;
  let raf = null;
  let mode = 'off';
  let modeKey = 'off:false';

  function setLevel(source, value) {
    const slot = levels[source];
    if (!slot) return;
    slot.value = Math.max(0, Math.min(1, Number(value) || 0));
    slot.at = performance.now();
  }

  function currentMode() {
    if (typeof ttsPlaying !== 'undefined' && ttsPlaying) return 'speaking';
    if (typeof micBtn !== 'undefined' && micBtn?.classList.contains('listening')) return 'listening';
    return 'off';
  }

  function frame(now) {
    raf = null;
    if (mode === 'off') return;
    const slot = levels[mode === 'speaking' ? 'tts' : 'mic'];
    const fresh = now - slot.at < STALE_MS;
    // Sem medição recente: barras se mexem sozinhas pelo CSS.
    wave.classList.toggle('auto', !fresh);
    const target = fresh ? slot.value : 0;
    shown += (target - shown) * (target > shown ? 0.45 : 0.18);
    document.documentElement.style.setProperty('--voice-level', shown.toFixed(3));
    if (fresh) {
      const still = reduceMotion?.matches;
      bars.forEach((bar, k) => {
        const wobble = still ? 1 : 0.7 + 0.3 * Math.sin((now / 1000) * SPEEDS[k]);
        bar.style.height = `${(MIN_H + (MAX_H - MIN_H) * shown * WEIGHTS[k] * wobble).toFixed(1)}px`;
      });
    }
    raf = requestAnimationFrame(frame);
  }

  function sync() {
    if (!wave) return;
    // Modo Jogo: a ondinha continua avisando que o microfone está ligado, só que parada.
    const still = typeof gamePerfMode !== 'undefined' && Boolean(gamePerfMode);
    const next = currentMode();
    const nextKey = `${next}:${still}`;
    if (nextKey === modeKey) return;
    modeKey = nextKey;
    mode = still && next !== 'off' ? 'static' : next;
    wave.classList.toggle('static', mode === 'static');
    if (mode === 'static') wave.classList.remove('auto');
    wave.classList.toggle('speaking', next === 'speaking');
    wave.classList.toggle('listening', next === 'listening');
    if (mode === 'off' || mode === 'static') {
      shown = 0;
      document.documentElement.style.setProperty('--voice-level', '0');
      bars.forEach((bar) => { bar.style.height = ''; });
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    } else if (!raf) {
      raf = requestAnimationFrame(frame);
    }
  }

  // Estado de fala/escuta muda em vários arquivos; olhar 8x por segundo é barato e não perde nada.
  setInterval(sync, 120);

  return { setLevel };
})();
