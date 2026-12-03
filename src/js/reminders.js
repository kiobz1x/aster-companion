// Lembretes, timers e Pomodoro
let activeReminders = [];
let nextReminderId = 1;

function playReminderChime() {
  try {
    const ctx = ttsAudioCtx || new AudioContext();
    if (!ttsAudioCtx) ttsAudioCtx = ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const vol = Math.max(0.05, Math.min(0.45, ttsVolume * 0.4));
    [659.25, 880.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(vol, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.45);
    });
  } catch (_) {}
}

function formatRemainingMs(ms) {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}min` : `${h}h`;
  if (m > 0) return s > 0 && m < 3 ? `${m}min ${s}s` : `${m}min`;
  return `${s}s`;
}

function broadcastReminders() {
  if (!invoke) return;
  const list = activeReminders.map((r) => ({
    id: r.id,
    label: r.label,
    kind: r.kind,
    fireAt: r.fireAt,
  }));
  invoke('reminders_broadcast_list', {
    list: { list, shutdownAt: scheduledShutdownAt > Date.now() ? scheduledShutdownAt : 0 },
  }).catch(() => {});
}

function scheduleReminder(label, delayMs, { kind = 'reminder', onTrigger = null } = {}) {
  const id = nextReminderId++;
  const fireAt = Date.now() + delayMs;
  const entry = { id, label, kind, fireAt, timerId: null };
  entry.timerId = setTimeout(async () => {
    activeReminders = activeReminders.filter((r) => r.id !== id);
    broadcastReminders();
    stopWalking(true);
    resetIdleTimer();
    playReminderChime();
    if (typeof onTrigger === 'function') {
      await onTrigger();
    } else {
      await speakText(`[MOOD: smug] Ei${vocative(' ')}, hora do seu lembrete: ${label}!`, true);
    }
  }, delayMs);
  activeReminders.push(entry);
  broadcastReminders();
  return entry;
}

function startPomodoroCycle(focusMin = 25, breakMin = 5) {
  // Cancela pomodoro anterior se houver
  activeReminders
    .filter((r) => r.kind === 'pomodoro')
    .forEach((r) => clearTimeout(r.timerId));
  activeReminders = activeReminders.filter((r) => r.kind !== 'pomodoro');

  scheduleReminder(`Foco Pomodoro (${focusMin}min)`, focusMin * 60 * 1000, {
    kind: 'pomodoro',
    onTrigger: async () => {
      await speakText(`[MOOD: smug] Pomodoro concluído${vocative()}! Hora de uma pausa de ${breakMin} minutos.`, true);
      scheduleReminder(`Pausa Pomodoro (${breakMin}min)`, breakMin * 60 * 1000, {
        kind: 'pomodoro',
        onTrigger: async () => {
          await speakText(`[MOOD: idle] Pausa encerrada${vocative()}. Bora voltar pro foco ou mandar outro pomodoro?`, true);
        },
      });
    },
  });
}

function parseDurationToMs(numStr, unitStr) {
  const n = Number(String(numStr).replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return 0;
  const u = (unitStr || '').toLowerCase();
  if (u.startsWith('h')) return Math.round(n * 3600 * 1000);
  if (u.startsWith('s')) return Math.round(n * 1000);
  return Math.round(n * 60 * 1000);
}
