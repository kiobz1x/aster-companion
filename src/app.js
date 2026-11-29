// Aster Companion - frontend principal
const invoke = window.__TAURI__?.core?.invoke;
const tauriWindow = window.__TAURI__?.window?.getCurrentWindow?.();
const tauriEvent = window.__TAURI__?.event;

const speechText = document.getElementById('speech-text');
const speechBubble = document.getElementById('speech-bubble');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const micBtn = document.getElementById('mic-btn');
const cfgBtn = document.getElementById('cfg-btn');
const micIndicator = document.getElementById('mic-indicator');
const statusPill = document.getElementById('status-pill');
const modeLabel = document.getElementById('mode-label');
const dragHeader = document.getElementById('drag-header');
const wrapper = document.getElementById('aster-wrapper');
const sprite = document.getElementById('aster-sprite');
const inputBox = document.getElementById('input-box');

const DEFAULT_SPRITES = {
  idle:      'sprites/aster_idle.png',
  blink:     'sprites/aster_blink.png',
  talk:      'sprites/aster_talk.png',
  talk_calm: 'sprites/aster_talk_calm.png',
  smug:      'sprites/aster_smug.png',
  angry:     'sprites/aster_angry.png',
  sleepy:    'sprites/aster_sleepy.png',
  think:     'sprites/aster_think.png',
  drag:      'sprites/aster_drag.png',
  sit:       'sprites/aster_sit.png',
  listen:    'sprites/aster_listen.png',
  music:     'sprites/aster_music.png',
  walk1:     'sprites/aster_walk_1.png',
  walk2:     'sprites/aster_walk_2.png',
  walk3:     'sprites/aster_walk_3.png',
  walk4:     'sprites/aster_walk_4.png',
  walk5:     'sprites/aster_walk_5.png',
  walk6:     'sprites/aster_walk_6.png',
  walk7:     'sprites/aster_walk_7.png',
  walk8:     'sprites/aster_walk_8.png',
};

const SPRITES = { ...DEFAULT_SPRITES };

let WALK_FRAMES = [
  SPRITES.walk1,
  SPRITES.walk2,
  SPRITES.walk3,
  SPRITES.walk4,
  SPRITES.walk5,
  SPRITES.walk6,
  SPRITES.walk7,
  SPRITES.walk8,
];

function rebuildWalkFrames() {
  WALK_FRAMES = [
    SPRITES.walk1,
    SPRITES.walk2,
    SPRITES.walk3,
    SPRITES.walk4,
    SPRITES.walk5,
    SPRITES.walk6,
    SPRITES.walk7,
    SPRITES.walk8,
  ];
}

function preloadSprites() {
  Object.values(SPRITES).forEach((src) => {
    const img = new Image();
    img.src = src;
  });
}

let currentSkinId = 'padrao';
let currentSkinHasWalk = true;
let userName = '';
let userCity = '';
let fullscreenMode = 'off';
let isFullscreenActive = false;
let currentPersonality = 'original';
let personalityCustom = '';
let nowPlaying = { playing: false, title: '', artist: '', app: '' };
let lastTrackKey = '';
let lastMusicCommentAt = 0;
let lolEnabled = true;
let lolState = { in_game: false, summoner: '', champion: '', kills: 0, deaths: 0, assists: 0 };
let activeGameName = '';
let announcedGames = new Map();
let lolProbeCounter = 0;
let lastLolEventId = -1;
let lastLolCommentAt = 0;
let pendingMultikill = 0;
let pendingMultikillTimer = null;
let lastAnnouncedMultikill = 0;
let lastMultikillResetAt = 0;
let activeSkinBlobUrls = [];
let skinLoadSeq = 0;

function dataUriToBlobUrl(dataUri, bucket) {
  if (!dataUri || !dataUri.startsWith('data:')) return dataUri;
  const comma = dataUri.indexOf(',');
  if (comma === -1) return dataUri;
  const header = dataUri.slice(5, comma);
  const mime = header.split(';')[0] || 'image/png';
  const bin = atob(dataUri.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  bucket.push(url);
  return url;
}

async function applySkin(skinId) {
  const seq = ++skinLoadSeq;
  const newBlobs = [];
  const nextSprites = { ...DEFAULT_SPRITES };

  if (invoke) {
    try {
      let targetSkin = currentSkinId;
      if (typeof skinId === 'string' && skinId.trim()) {
        targetSkin = skinId.trim();
      } else {
        const cfg = await invoke('get_settings').catch(() => null);
        targetSkin = (cfg?.active_skin || 'padrao').trim();
      }
      const rawOverrides = (await invoke('skins_get_overrides', { skinId: targetSkin || null })) || {};
      // Se outra chamada mais recente começou durante o await, aborta esta sem revogar nada
      if (seq !== skinLoadSeq) return;
      currentSkinId = targetSkin;

      const overrides = {};
      for (const [key, dataUri] of Object.entries(rawOverrides)) {
        if (key in nextSprites && dataUri) {
          const blobUrl = dataUriToBlobUrl(dataUri, newBlobs);
          overrides[key] = blobUrl;
          nextSprites[key] = blobUrl;
        }
      }
      const hasAny = Object.keys(overrides).length > 0;
      const hasWalkOverride = [1, 2, 3, 4, 5, 6, 7, 8].some((i) => Boolean(overrides[`walk${i}`]));
      currentSkinHasWalk = !hasAny || hasWalkOverride;
      if (hasAny) {
        const skinBase = overrides.idle || Object.values(overrides)[0];
        if (!overrides.talk && overrides.talk_calm) nextSprites.talk = overrides.talk_calm;
        if (!overrides.talk_calm && overrides.talk) nextSprites.talk_calm = overrides.talk;
        if (!overrides.talk && !overrides.talk_calm) {
          nextSprites.talk = skinBase;
          nextSprites.talk_calm = skinBase;
        }
        if (!overrides.listen) nextSprites.listen = overrides.think || skinBase;
        if (!overrides.sleepy) nextSprites.sleepy = overrides.blink || skinBase;
        if (!overrides.blink) nextSprites.blink = overrides.sleepy || skinBase;
        if (!overrides.smug) nextSprites.smug = skinBase;
        if (!overrides.angry) nextSprites.angry = skinBase;
        if (!overrides.music) nextSprites.music = overrides.smug || skinBase;
        if (!overrides.think) nextSprites.think = skinBase;
        if (!overrides.drag) nextSprites.drag = skinBase;
        if (!overrides.sit) nextSprites.sit = skinBase;
      }
    } catch (e) {
      console.warn('[applySkin]', e);
    }
  }

  if (seq !== skinLoadSeq) {
    newBlobs.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_) {} });
    return;
  }

  const oldBlobs = activeSkinBlobUrls;
  activeSkinBlobUrls = newBlobs;
  Object.assign(SPRITES, nextSprites);
  rebuildWalkFrames();
  preloadSprites();
  if (sprite && !isWalking) {
    sprite.src = SPRITES[currentMood] || SPRITES.idle;
  }
  // Só revoga os Blob URLs antigos depois que o DOM já aponta pros novos
  setTimeout(() => {
    oldBlobs.forEach((u) => { try { URL.revokeObjectURL(u); } catch (_) {} });
  }, 1500);
}

preloadSprites();

function ownerLabel() {
  return userName || 'usuário';
}

function ownerOf() {
  return userName ? `de ${userName}` : 'do usuário';
}

function vocative(prefix = ', ') {
  return userName ? `${prefix}${userName}` : '';
}

// [MODULAR] Presets de personalidade (Aster Original sempre preservada como padrão)
const PERSONALITIES = {
  original: {
    tone: 'direta, humor seco, informal em PT-BR e respostas curtas (1 a 2 frases).',
    headpat: (voc) => [
      { mood: 'angry', text: 'Ei, vai bagunçar meu cabelo.' },
      { mood: 'smug',  text: 'Tô fingindo que não gostei.' },
      { mood: 'angry', text: 'Mais um carinho e eu muto seu Spotify.' },
      { mood: 'smug',  text: `Tá carente hoje${voc}?` },
      { mood: 'music', text: 'Hmph... tá, mais dois segundos.' },
      { mood: 'smug',  text: 'Não me trata como bicho de estimação... mas continua.' },
    ],
  },
  calma: {
    tone: 'calma, serena, objetiva, educada em PT-BR e respostas curtas (1 a 2 frases) focadas em ajudar sem distrair.',
    headpat: (voc) => [
      { mood: 'idle', text: `Valeu pelo carinho${voc}. Precisando de foco, tô aqui.` },
      { mood: 'smug', text: 'Pausa rápida merecida.' },
      { mood: 'idle', text: 'Tudo certo por aí? Respira fundo.' },
    ],
  },
  zueira: {
    tone: 'bem zueira, sarcástica, provocativa de um jeito divertido, informal em PT-BR e respostas curtas (1 a 2 frases).',
    headpat: (voc) => [
      { mood: 'angry', text: 'Tira a mão da minha franja, meu consagrado.' },
      { mood: 'smug',  text: `Procrastinando fazendo carinho em mim${voc}?` },
      { mood: 'angry', text: 'Se continuar eu fecho sua aba sem salvar.' },
      { mood: 'smug',  text: 'Confessa que não vive sem mim.' },
    ],
  },
  estrategista: {
    tone: 'elegante, analítica, confiante e estratégica em PT-BR, com respostas curtas (1 a 2 frases) e postura imponente.',
    headpat: (voc) => [
      { mood: 'smug',  text: `Um gesto ousado${voc}. Vou permitir... por enquanto.` },
      { mood: 'angry', text: 'Mantenha a compostura. Ainda temos planos a executar.' },
      { mood: 'smug',  text: 'Apreciação aceita. Qual o próximo movimento?' },
    ],
  },
  gentil: {
    tone: 'gentil, acolhedora, leve e encorajadora em PT-BR, com respostas curtas (1 a 2 frases).',
    headpat: (voc) => [
      { mood: 'smug',  text: `Obrigada pelo carinho${voc}! Como você tá hoje?` },
      { mood: 'music', text: 'Hihi, gostei! Tô sempre por aqui se precisar.' },
      { mood: 'smug',  text: 'Você tá mandando bem hoje, continua assim!' },
    ],
  },
};

function buildBaseSystemPrompt() {
  const nameHint = userName
    ? `Chame a pessoa de "${userName}" naturalmente quando fizer sentido.`
    : 'Não invente um nome para a pessoa; trate-a de forma natural em segunda pessoa ("você").';
  const sampleUser = userName || 'Usuário';
  const preset = PERSONALITIES[currentPersonality] || PERSONALITIES.original;
  const extraHint = personalityCustom ? ` Instrução extra de estilo: ${personalityCustom}.` : '';
  return `Você é Aster, assistente pessoal de desktop ${ownerOf()} no Windows 11.
Você TEM controle total do PC ${ownerOf()} através das tags de ação abaixo. Nunca diga que não consegue fazer algo no PC.
Personalidade: ${preset.tone} ${nameHint}${extraHint}

Toda resposta DEVE começar com [MOOD: idle], [MOOD: smug] ou [MOOD: angry].

Tags disponíveis:
- [OPEN_APP: nome] -> brave, vivaldi, discord, spotify, whatsapp, vscode, steam, calculadora, notepad, explorador, terminal, configuracoes
- [CLOSE_APP: nome] -> fecha apps abertos (spotify, discord, whatsapp, brave, chrome, edge, vivaldi, firefox, navegador, vscode, steam, calculadora, notepad, obs, vlc, telegram, terminal)
- [OPEN_URL: https://...] -> abre qualquer site ou busca no navegador
- [SPOTIFY_PLAY: nome da musica ou artista] -> abre o Spotify e toca a música
- [WPP: contato | mensagem] -> envia mensagem no WhatsApp
- [DISCORD_DM: usuario | mensagem] -> envia DM no Discord
- [MEDIA: playpause], [MEDIA: next], [MEDIA: prev], [MEDIA: mute], [MEDIA: volup], [MEDIA: voldown] -> controla reprodução e volume
- [REMEMBER: fato curto] -> salva um fato útil e duradouro sobre ${ownerLabel()} na memória persistente (só use quando contar uma preferência, apelido de contato ou projeto importante)
- [DELEGATE: tarefa] -> use APENAS se pedir programação complexa, leitura de arquivos ou pesquisa profunda na web (delegação para o Hermes).

Exemplos de como responder:
${sampleUser}: "tá muito alto isso aí" -> [MOOD: idle] [MEDIA: mute] Mutado.
${sampleUser}: "bota um linkin park pra tocar" -> [MOOD: smug] [SPOTIFY_PLAY: Linkin Park] Colocando Linkin Park.
${sampleUser}: "pausa o som" -> [MOOD: idle] [MEDIA: playpause] Pausado.
${sampleUser}: "pesquisa no youtube como configurar docker" -> [MOOD: idle] [OPEN_URL: https://www.youtube.com/results?search_query=como+configurar+docker] Abrindo a busca no YouTube.`;
}

const HERMES_DIRECT_REGEX = /(?:pede|pe[çc]a|fala|manda|passa|delega|chama)\s+(?:pro|para\s+o|pra|para)\s+(?:o\s+)?hermes\b(?:\s+(?:pra|para)\s+)?(.*)/i;
const HERMES_TRIGGERS = /\b(audita|auditar|pesquisa na web|pesquisar na web|refatora|refatorar|cria um projeto|script complexo)\b/i;
const DISCORD_WEBHOOK_REGEX = /(?:posta|postar|publica|publicar|manda|mandar|envia|enviar)\s+.*?\b(?:no\s+canal|no\s+servidor|via\s+webhook)\b.*?\bdiscord\b|\bdiscord\b.*?\b(?:no\s+canal|no\s+servidor|via\s+webhook)\b/i;
const VISION_TRIGGER_REGEX = /^(?:\/ver|\/tela)\b(.*)|(?:\b(?:olha|olhe|v[êe]|veja|analisa|analise|l[êe]|leia|me\s+ajuda\s+com|o\s+que\s+(?:t[áa]|est[áa]|tem|voc[êe]\s+(?:v[êe]|acha\s+d(?:isso|esse|essa))))\b.*\b(?:minha\s+tela|na\s+tela|essa\s+tela|da\s+tela|aqui\s+na\s+tela)\b)/i;

let savedMemories = [];
let history = [{ role: 'system', content: buildBaseSystemPrompt() }];

function buildSystemPrompt() {
  let prompt = buildBaseSystemPrompt();
  if (currentSkinId && currentSkinId !== 'padrao') {
    prompt += `\n\n[Visual atual: você está vestindo a skin "${currentSkinId}". Se perguntarem qual roupa ou skin você está usando, responda naturalmente no personagem sobre ela.]`;
  } else {
    prompt += `\n\n[Visual atual: você está usando seu visual padrão (suéter escuro casual/gótico).]`;
  }
  if (nowPlaying.playing && (nowPlaying.title || nowPlaying.artist)) {
    const faixa = nowPlaying.artist ? `"${nowPlaying.title}" de ${nowPlaying.artist}` : `"${nowPlaying.title}"`;
    prompt += `\n[Música tocando agora no PC ${ownerOf()}: ${faixa}. Se perguntarem o que tá tocando ou comentarem sobre a música, use essa informação real.]`;
  }
  if (lolEnabled && lolState.in_game && lolState.champion) {
    prompt += `\n[Partida de League of Legends ativa: ${ownerLabel()} está jogando de ${lolState.champion} com KDA ${lolState.kills}/${lolState.deaths}/${lolState.assists}.]`;
  } else if (lolEnabled && activeGameName) {
    prompt += `\n[Jogo ativo agora no PC ${ownerOf()}: ${activeGameName}.]`;
  }
  if (!savedMemories.length) return prompt;
  const list = savedMemories.map((f, i) => `${i + 1}. ${f}`).join('\n');
  return `${prompt}\n\n[Memórias salvas — SEMPRE use estes dados reais ao preencher tags como [SPOTIFY_PLAY: ...], [WPP: ...] ou [DISCORD_DM: ...], inclusive quando pedir "sua/minha música favorita" ou usar apelidos]:\n${list}`;
}

async function refreshMemories() {
  if (!invoke) return;
  try {
    savedMemories = (await invoke('memory_list')) || [];
    history[0] = { role: 'system', content: buildSystemPrompt() };
  } catch (e) {
    console.warn('[memory_list]', e);
  }
}
let currentMood = 'idle';
let idleTimer = null;
let blinkTimer = null;
let isSpeaking = false;
let isThinking = false;
let isDragging = false;
let isListeningVoice = false;
let isWalking = false;
let roamingEnabled = true;
let walkMoveTimer = null;
let walkFrameTimer = null;
let roamScheduleTimer = null;
let perchedHwnd = null;
let perchedRelX = null;
let perchWatchTimer = null;
let perchLeaveTimer = null;
let spontaneousEnabled = true;
let chatterTimer = null;
let ttsVolume = 0.7;
let currentUiTheme = 'gothic';
let customAccent = '';
let customBg = '';
let scheduledShutdownAt = 0;
let particlesEnabled = true;
let gamePerfMode = false;
const ambientLayer = document.getElementById('ambient-particles');

function setGamePerfMode(active) {
  const next = Boolean(active);
  if (next === gamePerfMode) return;
  gamePerfMode = next;
  document.body.classList.toggle('game-perf', gamePerfMode);
  if (gamePerfMode && ambientLayer) {
    ambientLayer.innerHTML = '';
  }
}

function spawnAmbientParticle() {
  if (document.hidden || gamePerfMode || !ambientLayer || !particlesEnabled) return;
  if (ambientLayer.childElementCount >= 7) return;

  const isSleeping = wrapper.classList.contains('sleeping') || currentMood === 'sleepy';
  const isMusic = currentMood === 'music' && nowPlaying.playing;
  const isNatal = /natal/i.test(currentSkinId || '');
  const isSakura = currentUiTheme === 'sakura';
  const el = document.createElement('span');
  el.className = 'ambient-dot';

  const leftPct = 14 + Math.random() * 72;
  const dx = (Math.random() * 36 - 18).toFixed(0) + 'px';
  const dur = (5.5 + Math.random() * 3.5).toFixed(2) + 's';

  if (isSleeping) {
    el.textContent = Math.random() < 0.55 ? 'z' : 'Z';
    el.style.left = `${48 + Math.random() * 24}%`;
    el.style.bottom = '210px';
    el.style.fontSize = `${10 + Math.random() * 5}px`;
    el.style.fontWeight = '700';
    el.style.color = 'var(--accent-soft)';
    el.style.textShadow = '0 0 6px rgba(var(--accent-rgb), 0.7)';
    el.style.setProperty('--p-op', '0.6');
    el.style.setProperty('--p-dx', `${(10 + Math.random() * 18).toFixed(0)}px`);
    el.style.animation = `ambientRise 3.8s ease-out forwards`;
  } else if (isMusic) {
    el.textContent = Math.random() < 0.5 ? '♪' : '♫';
    el.style.left = `${22 + Math.random() * 56}%`;
    el.style.bottom = '160px';
    el.style.fontSize = `${11 + Math.random() * 5}px`;
    el.style.color = 'var(--accent-bright)';
    el.style.textShadow = '0 0 8px rgba(var(--accent-rgb), 0.85)';
    el.style.setProperty('--p-op', '0.68');
    el.style.setProperty('--p-dx', dx);
    el.style.animation = `ambientRise 3.4s ease-out forwards`;
  } else if (isNatal) {
    el.textContent = Math.random() < 0.5 ? '❄' : '•';
    el.style.left = `${leftPct}%`;
    el.style.top = '180px';
    el.style.fontSize = `${8 + Math.random() * 6}px`;
    el.style.color = '#f8fafc';
    el.style.textShadow = '0 0 6px rgba(255,255,255,0.75)';
    el.style.setProperty('--p-op', '0.62');
    el.style.setProperty('--p-dx', dx);
    el.style.animation = `ambientFall ${dur} ease-in-out forwards`;
  } else if (isSakura) {
    el.textContent = '❀';
    el.style.left = `${leftPct}%`;
    el.style.top = '180px';
    el.style.fontSize = `${9 + Math.random() * 5}px`;
    el.style.color = '#f9a8d4';
    el.style.textShadow = '0 0 6px rgba(244,114,182,0.55)';
    el.style.setProperty('--p-op', '0.52');
    el.style.setProperty('--p-dx', `${(14 + Math.random() * 24).toFixed(0)}px`);
    el.style.animation = `ambientFall ${dur} ease-in-out forwards`;
  } else {
    el.textContent = Math.random() < 0.45 ? '✦' : '•';
    el.style.left = `${leftPct}%`;
    el.style.bottom = '70px';
    el.style.fontSize = `${7 + Math.random() * 5}px`;
    el.style.color = 'var(--accent-soft)';
    el.style.textShadow = '0 0 8px rgba(var(--accent-soft-rgb), 0.75)';
    el.style.setProperty('--p-op', '0.45');
    el.style.setProperty('--p-dx', dx);
    el.style.animation = `ambientRise ${dur} ease-out forwards`;
  }

  ambientLayer.appendChild(el);
  el.addEventListener('animationend', () => el.remove(), { once: true });
}

setInterval(spawnAmbientParticle, 1650);

async function refreshTtsVolume() {
  if (!invoke) return;
  try {
    const cfg = await invoke('get_settings');
    const v = Number(cfg?.tts_volume ?? 70);
    if (Number.isFinite(v)) {
      ttsVolume = Math.max(0, Math.min(1, v / 100));
    }
    if (cfg?.ui_theme) {
      currentUiTheme = cfg.ui_theme;
    }
    customAccent = (cfg?.custom_accent || '').trim();
    customBg = (cfg?.custom_bg || '').trim();
    window.applyAsterTheme?.(currentUiTheme, customAccent, customBg);
    particlesEnabled = cfg?.particles_enabled !== '0';
    if (!particlesEnabled && ambientLayer) ambientLayer.innerHTML = '';
    const scalePct = Number(cfg?.sprite_scale ?? 100);
    if (Number.isFinite(scalePct)) {
      document.documentElement.style.setProperty('--sprite-scale', String(Math.max(0.75, Math.min(1.3, scalePct / 100))));
    }
    lolEnabled = cfg?.lol_enabled !== '0';
    userName = (cfg?.user_name || '').trim();
    userCity = (cfg?.user_city || '').trim();
    fullscreenMode = (cfg?.fullscreen_mode || 'off').trim().toLowerCase();
    currentPersonality = (cfg?.personality || 'original').trim().toLowerCase();
    personalityCustom = (cfg?.personality_custom || '').trim();
    applyFullscreenBehavior(isFullscreenActive);
    history[0] = { role: 'system', content: buildSystemPrompt() };
    if (userName && speechText && speechText.innerText === 'Tô na área. Clica em mim ou aperta Alt+A pra conversar.') {
      speechText.innerText = `Tô na área, ${userName}. Clica em mim ou aperta Alt+A pra conversar.`;
    }
  } catch (_) {}
}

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
    speechText.innerText = bubbleHistory[bubbleHistoryIdx];
    updateBubbleHistoryUI();
    scheduleBubbleAutoHide(9000);
  }
});
histNextBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (bubbleHistoryIdx < bubbleHistory.length - 1) {
    bubbleHistoryIdx++;
    speechText.innerText = bubbleHistory[bubbleHistoryIdx];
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

function showBubble(text, autoHideMs = 9000) {
  if (typeof text === 'string') {
    speechText.innerText = text;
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

// Ações locais do Windows (via Rust)
function runLocalActions(rawText) {
  for (const m of rawText.matchAll(/\[OPEN_APP:\s*(.+?)\]/gi)) {
    invoke('open_app', { name: m[1].trim() }).catch((e) => console.error('[open_app]', e));
  }

  for (const m of rawText.matchAll(/\[CLOSE_APP:\s*(.+?)\]/gi)) {
    invoke('close_app', { name: m[1].trim() }).catch((e) => console.error('[close_app]', e));
  }

  for (const m of rawText.matchAll(/\[SPOTIFY_PLAY:\s*(.+?)\]/gi)) {
    setMood('music');
    invoke('play_spotify', { query: m[1].trim() }).catch((e) => console.error('[play_spotify]', e));
  }

  for (const m of rawText.matchAll(/\[OPEN_URL:\s*(.+?)\]/gi)) {
    invoke('open_url', { url: m[1].trim() }).catch((e) => console.error('[open_url]', e));
  }

  for (const m of rawText.matchAll(/\[WPP:\s*([^|]+)\|\s*(.+?)\]/gi)) {
    invoke('send_whatsapp', { contact: m[1].trim(), message: m[2].trim() }).catch((e) =>
      console.error('[send_whatsapp]', e)
    );
  }

  for (const m of rawText.matchAll(/\[DISCORD_DM:\s*([^|]+)\|\s*(.+?)\]/gi)) {
    invoke('send_discord_dm', { user: m[1].trim(), message: m[2].trim() }).catch((e) =>
      console.error('[send_discord_dm]', e)
    );
  }

  for (const m of rawText.matchAll(/\[MEDIA:\s*(playpause|next|prev|mute|volup|voldown)\]/gi)) {
    invoke('media_control', { action: m[1].toLowerCase() }).catch((e) =>
      console.error('[media_control]', e)
    );
  }

  for (const m of rawText.matchAll(/\[REMEMBER:\s*(.+?)\]/gi)) {
    const fact = m[1].trim();
    if (fact) {
      invoke('memory_add', { fact })
        .then((list) => {
          savedMemories = list || savedMemories;
          history[0] = { role: 'system', content: buildSystemPrompt() };
        })
        .catch((e) => console.error('[memory_add]', e));
    }
  }
}

async function tryDirectLocalCommand(message) {
  const trimmed = message.trim();

  // 0.0. Abrir painel visual de configurações / pasta docs / testar comentário espontâneo
  if (/^(?:\/config|\/settings|abre\s+(?:as\s+)?configura[çc][õo]es\s+da\s+aster)$/i.test(trimmed)) {
    await invoke('open_settings');
    return '[MOOD: idle] Abrindo minhas configurações.';
  }
  if (/^(?:\/docs|abre\s+(?:a\s+)?pasta\s+docs)$/i.test(trimmed)) {
    await invoke('docs_open_folder');
    return '[MOOD: idle] Abrindo a pasta docs/. Joga seus .txt ou .md lá dentro.';
  }
  if (/^(?:\/skins|abre\s+(?:a\s+)?pasta\s+skins)$/i.test(trimmed)) {
    await invoke('skins_open_folder');
    return '[MOOD: idle] Abrindo a pasta skins/. Cria uma pasta por skin e joga os PNGs lá.';
  }
  const skinMatch =
    trimmed.match(/^\/skin\s+(.+)/i) ||
    trimmed.match(/^(?:coloca|usa|usar|troca|muda|ativa|veste)(?:\s+a|\s+para\s+a|\s+pra)?\s+skin\s+(?:da\s+|do\s+|de\s+)?(.+)/i) ||
    trimmed.match(/^volta\s+(?:para\s+a|pra)\s+skin\s+(padr[ãa]o|original|normal)/i);
  if (skinMatch) {
    const rawName = skinMatch[1].trim().replace(/[?.!]+$/, '').toLowerCase();
    const targetId = /^(?:padr[ãa]o|padrao|default|original|normal)$/.test(rawName) ? 'padrao' : rawName;
    try {
      await invoke('skins_set_active', { skinId: targetId });
      await applySkin(targetId);
      return targetId === 'padrao'
        ? '[MOOD: idle] Voltando pro meu visual padrão.'
        : `[MOOD: smug] Skin ${targetId} equipada.`;
    } catch (e) {
      return `[MOOD: angry] Não achei a skin "${rawName}". Confere se a pasta existe em skins/.`;
    }
  }
  if (/^\/comentar$/i.test(trimmed)) {
    return null;
  }

  // 0.07. Previsão do Tempo ao vivo (Open-Meteo grátis, sem API Key)
  const weatherMatch =
    trimmed.match(/^\/clima(?:\s+(.+))?$/i) ||
    trimmed.match(/^(?:como\s+(?:t[áa]|est[áa])\s+o\s+(?:tempo|clima)|qual\s+(?:[ée]\s+)?a\s+previs[ãa]o\s+do\s+tempo|vai\s+chover|quantos\s+graus(?:\s+(?:t[áa]|est[áa]|faz))?)(?:\s+(?:hoje|agora))?(?:\s+(?:em|na|no)\s+(.+?))?[?.!]*$/i);
  if (weatherMatch) {
    const cityArg = (weatherMatch[1] || '').trim().replace(/[?.!]+$/, '') || userCity;
    if (!cityArg) {
      return '[MOOD: idle] Me diz a cidade (ex: "/clima São Paulo") ou salva sua cidade em Configurações → Memória.';
    }
    try {
      const w = await invoke('get_weather', { city: cityArg });
      const t = Math.round(w.temp_c);
      const fl = Math.round(w.feels_like_c);
      const rainTxt = w.rain_chance >= 40 ? ` • ${w.rain_chance}% de chance de chuva` : '';
      return `[MOOD: smug] Em ${w.city} faz ${t}°C (sensação ${fl}°C), ${w.condition}, umidade ${w.humidity}%${rainTxt}.`;
    } catch (e) {
      return `[MOOD: angry] ${e}`;
    }
  }

  // 0.08. Lista de Tarefas (To-Do)
  if (/^(?:\/tarefas|minhas\s+tarefas|lista\s+de\s+tarefas|o\s+que\s+(?:eu\s+)?(?:tenho\s+pra|falta)\s+fazer(?:\s+hoje)?)[?.!]*$/i.test(trimmed)) {
    const items = (await invoke('tasks_list')) || [];
    const pending = items.filter((t) => !t.done);
    if (!pending.length) {
      return '[MOOD: smug] Nenhuma tarefa pendente na sua lista. Tudo em dia!';
    }
    const listStr = pending.slice(0, 8).map((t, i) => `${i + 1}) ${t.text}`).join(' • ');
    return `[MOOD: idle] Pendentes (${pending.length}): ${listStr}`;
  }
  const addTaskMatch =
    trimmed.match(/^\/tarefa\s+(.+)/i) ||
    trimmed.match(/^(?:adiciona|adicionar|coloca|colocar|anota|nova\s+tarefa)\s+(?:na\s+(?:minha\s+)?lista(?:\s+de\s+tarefas)?|nas\s+tarefas)?[:\s-]+(.+)/i);
  if (addTaskMatch && !/^lembra/i.test(trimmed)) {
    const txt = addTaskMatch[1].trim().replace(/[?.!]+$/, '');
    if (txt.length >= 2) {
      await invoke('tasks_add', { text: txt });
      return `[MOOD: smug] Tarefa adicionada: "${txt}".`;
    }
  }
  const doneTaskMatch = trimmed.match(/^(?:marca|marcar|conclui|concluir|feito|finaliza|finalizar)\s+(?:a\s+tarefa\s+)?(.+?)(?:\s+como\s+(?:feita?|conclu[íi]da?))?[?.!]*$/i);
  if (doneTaskMatch) {
    const q = doneTaskMatch[1].trim().toLowerCase();
    const items = (await invoke('tasks_list')) || [];
    const target = items.find((t) => !t.done && (String(t.id) === q || t.text.toLowerCase().includes(q)));
    if (target) {
      await invoke('tasks_toggle', { id: target.id });
      return `[MOOD: smug] Boa! Marquei "${target.text}" como concluída.`;
    }
  }
  const delTaskMatch = trimmed.match(/^(?:remove|remover|apaga|apagar)\s+(?:a\s+)?tarefa\s+(.+)/i);
  if (delTaskMatch) {
    const q = delTaskMatch[1].trim();
    await invoke('tasks_remove', { query: q });
    return `[MOOD: idle] Removi "${q}" da lista de tarefas.`;
  }

  // 0.06. Rotinas rápidas (Modo Foco & Desligamento agendado)
  if (/^(?:\/foco|modo\s+foco|ativa(?:r)?\s+(?:o\s+)?modo\s+foco)$/i.test(trimmed)) {
    spontaneousEnabled = false;
    startPomodoroCycle(25, 5);
    return '[MOOD: smug] Modo foco ativado: Pomodoro 25/5 iniciado e modo silencioso ligado. Bom foco!';
  }
  if (/^(?:\/cancelar-?desligar|cancela(?:r)?\s+(?:o\s+)?desligamento)$/i.test(trimmed)) {
    const msg = await invoke('cancel_shutdown');
    scheduledShutdownAt = 0;
    broadcastReminders();
    return `[MOOD: idle] ${msg}`;
  }
  const shutMatch = trimmed.match(/^(?:\/desligar|desliga(?:r)?(?:\s+(?:o\s+)?(?:pc|computador))?)\s+(?:(?:em|daqui\s+(?:a\s+)?)?\s*)(\d+(?:[.,]\d+)?)\s*(s|seg|segundos?|m|min|minutos?|h|hr|horas?)/i);
  if (shutMatch) {
    const ms = parseDurationToMs(shutMatch[1], shutMatch[2]);
    const secs = Math.round(ms / 1000);
    if (secs >= 30 && secs <= 86400) {
      await invoke('schedule_shutdown', { seconds: secs });
      scheduledShutdownAt = Date.now() + secs * 1000;
      broadcastReminders();
      return `[MOOD: smug] Fechado! O PC vai desligar em ${formatRemainingMs(ms)}. Se mudar de ideia, diz "cancelar desligamento".`;
    }
  }

  // 0.05. Lembretes, Timers & Pomodoro com voz
  if (/^(?:\/lembretes|\/timers|quais\s+(?:s[ãa]o\s+)?(?:os\s+|meus\s+)?(?:lembretes|timers)|meus\s+(?:lembretes|timers))$/i.test(trimmed)) {
    if (!activeReminders.length) {
      return '[MOOD: idle] Você não tem nenhum lembrete ou timer ativo agora.';
    }
    const now = Date.now();
    const list = activeReminders
      .map((r, i) => `${i + 1}) ${r.label} (em ${formatRemainingMs(r.fireAt - now)})`)
      .join(' • ');
    return `[MOOD: smug] Ativos agora: ${list}`;
  }

  if (/^(?:\/cancelar-?(?:lembretes|timers|pomodoro)|(?:cancela|para|parar|desliga)\s+(?:o\s+|os\s+|todos\s+os\s+)?(?:lembretes?|timers?|pomodoro))$/i.test(trimmed)) {
    const onlyPomo = /pomodoro/i.test(trimmed);
    const toCancel = onlyPomo
      ? activeReminders.filter((r) => r.kind === 'pomodoro')
      : [...activeReminders];
    if (!toCancel.length) {
      return onlyPomo
        ? '[MOOD: idle] Não tem nenhum pomodoro rodando agora.'
        : '[MOOD: idle] Não tem nenhum lembrete ativo pra cancelar.';
    }
    toCancel.forEach((r) => clearTimeout(r.timerId));
    activeReminders = onlyPomo ? activeReminders.filter((r) => r.kind !== 'pomodoro') : [];
    broadcastReminders();
    return onlyPomo
      ? '[MOOD: idle] Pomodoro cancelado.'
      : `[MOOD: idle] Cancelei ${toCancel.length} lembrete(s).`;
  }

  const pomoMatch =
    trimmed.match(/^\/pomodoro(?:\s+(\d+))?(?:\s+(\d+))?$/i) ||
    trimmed.match(/^(?:inicia|iniciar|come[çc]a|come[çc]ar|ativa|coloca|bota)\s+(?:um\s+|o\s+)?pomodoro(?:\s+de\s+(\d+)\s*(?:min|minutos?)?)?/i);
  if (pomoMatch) {
    const focusMin = Math.max(1, Math.min(180, Number(pomoMatch[1] || 25)));
    const breakMin = Math.max(1, Math.min(60, Number(pomoMatch[2] || 5)));
    startPomodoroCycle(focusMin, breakMin);
    return `[MOOD: smug] Pomodoro iniciado: ${focusMin} minutos de foco e ${breakMin} de pausa. Te aviso na hora!`;
  }

  // Lembrete por tempo relativo: "/lembrete 15m olhar o forno" ou "me lembra em 20 minutos de beber água"
  const relRemMatch =
    trimmed.match(/^\/(?:lembrete|timer)\s+(\d+(?:[.,]\d+)?)\s*(s|seg|segundos?|m|min|minutos?|h|hr|horas?)\s*(.*)/i) ||
    trimmed.match(/^(?:me\s+)?(?:lembra|lembre|avisa|avise|coloca\s+um\s+timer|cria\s+um\s+timer|timer)\s+(?:de\s+|em\s+|daqui\s+(?:a\s+)?)(\d+(?:[.,]\d+)?)\s*(s|seg|segundos?|m|min|minutos?|h|hr|horas?)(?:\s+(?:de|para|pra|sobre|:)\s+|\s+)?(.*)/i);
  if (relRemMatch) {
    const ms = parseDurationToMs(relRemMatch[1], relRemMatch[2]);
    const label = (relRemMatch[3] || '').trim().replace(/[?.!]+$/, '') || 'seu timer';
    if (ms >= 1000 && ms <= 24 * 3600 * 1000) {
      scheduleReminder(label, ms);
      return `[MOOD: smug] Fechado! Te aviso em ${formatRemainingMs(ms)}: "${label}".`;
    }
  }

  // Lembrete por horário fixo: "me lembra às 22:30 de dormir" ou "me avisa as 18h da reunião"
  const clockRemMatch = trimmed.match(
    /^(?:me\s+)?(?:lembra|lembre|avisa|avise)\s+(?:[àa]s|as)\s+(\d{1,2})(?:(?::|h)(\d{2})?|h)(?:\s+(?:de|para|pra|da|do|sobre)\s+|\s+)?(.*)/i
  );
  if (clockRemMatch) {
    const hh = Number(clockRemMatch[1]);
    const mm = Number(clockRemMatch[2] || 0);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const now = new Date();
      const target = new Date(now);
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      const ms = target.getTime() - now.getTime();
      const label = (clockRemMatch[3] || '').trim().replace(/[?.!]+$/, '') || `horário das ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      scheduleReminder(label, ms);
      const hhmm = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      return `[MOOD: smug] Marcado para às ${hhmm} (em ${formatRemainingMs(ms)}): "${label}".`;
    }
  }
  if (/^(?:para\s+de\s+falar\s+sozinha|modo\s+silencioso|fica\s+calada)$/i.test(trimmed)) {
    spontaneousEnabled = false;
    return '[MOOD: idle] Beleza, fico quieta até você me chamar.';
  }
  if (/^(?:pode\s+falar\s+sozinha|volta\s+a\s+comentar)$/i.test(trimmed)) {
    spontaneousEnabled = true;
    scheduleNextChatter();
    return '[MOOD: smug] Ótimo, vou dar meus pitacos de vez em quando.';
  }

  // 0. Comandos de passeio / sentar pela tela
  if (/^(?:\/sit|senta(?:\s+a[íi]|\s+na\s+janela)?)$/i.test(trimmed)) {
    stopWalking(false);
    const perched = await tryAutoPerchOnWindow();
    if (perched) return '[MOOD: sit] Acomodei aqui em cima.';
    setMood('sit');
    return '[MOOD: sit] Sentada e de boa.';
  }
  if (/^(?:levanta|fica\s+em\s+p[ée]|desce(?:\s+da[íi])?)$/i.test(trimmed)) {
    await returnToTaskbar();
    return '[MOOD: idle] Pronto, de pé.';
  }
  if (/^(?:\/walk|anda(?:\s+a[íi]|\s+pela\s+tela)?|vai\s+passear|d[áa]\s+uma\s+volta|passeia)$/i.test(trimmed)) {
    roamingEnabled = true;
    setMood('idle');
    closeChat();
    setTimeout(() => startWalk(true), 1500);
    return '[MOOD: smug] Beleza, vou dar uma volta por aí.';
  }
  if (/^(?:para\s+de\s+andar|fica\s+quieta|fica\s+parada|n[ãa]o\s+anda)$/i.test(trimmed)) {
    roamingEnabled = false;
    stopWalking(true);
    return '[MOOD: idle] Tá bom, fico quieta aqui.';
  }
  if (/^(?:pode\s+andar|pode\s+passear|volta\s+a\s+andar)$/i.test(trimmed)) {
    roamingEnabled = true;
    scheduleNextRoam(3500);
    return '[MOOD: smug] Liberada pra passear então.';
  }

  // 0.1. Memória persistente (salvar / listar / esquecer)
  const rememberMatch =
    trimmed.match(/^\/lembrar\s+(.+)/i) ||
    trimmed.match(/^(?:lembra|lembre|anota|anote|guarda|salva)(?:\s+na\s+mem[óo]ria)?\s+(?:que\s+|isso:\s*)?(.+)/i);
  if (rememberMatch) {
    const fact = rememberMatch[1].trim();
    if (fact.length >= 2) {
      savedMemories = await invoke('memory_add', { fact });
      history[0] = { role: 'system', content: buildSystemPrompt() };
      return `[MOOD: smug] Anotado na memória: "${fact}".`;
    }
  }

  const forgetMatch =
    trimmed.match(/^\/esquecer\s+(.+)/i) ||
    trimmed.match(/^(?:esquece|esque[çc]a|apaga\s+da\s+mem[óo]ria)\s+(?:que\s+|o\s+fato\s+|sobre\s+)?(.+)/i);
  if (forgetMatch) {
    const query = forgetMatch[1].trim();
    const removed = await invoke('memory_remove', { query });
    await refreshMemories();
    if (removed > 0) {
      return `[MOOD: idle] Apaguei ${removed} memória(s) sobre "${query}".`;
    }
    return `[MOOD: idle] Não achei nada salvo com "${query}".`;
  }

  if (/^\/limpar-?mem[óo]ria$/i.test(trimmed)) {
    await invoke('memory_clear');
    await refreshMemories();
    return '[MOOD: idle] Memória zerada.';
  }

  if (/^(?:\/mem[óo]ria|o\s+que\s+voc[êe]\s+lembra(?:\s+de\s+mim)?|mostra\s+(?:suas\s+|as\s+)?mem[óo]rias)$/i.test(trimmed)) {
    await refreshMemories();
    if (!savedMemories.length) {
      return '[MOOD: idle] Ainda não tenho nada salvo na memória. Diz "lembra que..." pra eu guardar algo.';
    }
    const resumo = savedMemories.map((f, i) => `${i + 1}) ${f}`).join(' • ');
    return `[MOOD: smug] Eu lembro disso: ${resumo}`;
  }

  // 1. Tocar música específica no Spotify (aceita "spotify" ou "spot"; se for referência à memória como "favorita", deixa o Ollama resolver!)
  const spotifyPlayMatch =
    trimmed.match(/(?:toca|tocar|coloca|colocar|bota|botar|p[õo]e|por|pesquisa|pesquisar|ouvir)\s+(.+?)\s+(?:no\s+(?:spotify|spot)|na\s+m[úu]sica)/i) ||
    trimmed.match(/(?:abre|abrir)\s+(?:o\s+)?(?:spotify|spot)\s+(?:e\s+)?(?:toca|tocar|coloca|p[õo]e|pesquisa|bota)\s+(.+)/i);
  if (spotifyPlayMatch) {
    const musica = spotifyPlayMatch[1].trim();
    const isMemoryRef = /\b(favorit[ao]|preferid[ao]|que\s+(?:eu|voc[êe])\s+gost|aquela\s+m[úu]sica)\b/i.test(musica);
    if (!isMemoryRef) {
      await invoke('play_spotify', { query: musica });
      return `[MOOD: music] Colocando "${musica}" no Spotify.`;
    }
  }

  // 2. Controles rápidos de mídia e volume (Win32 nativo, instantâneo)
  if (/^(?:pausa|pausar|para\s+a\s+m[úu]sica|despausa|despausar|continua\s+a\s+m[úu]sica|play|toca\s+a\s+m[úu]sica)$/i.test(trimmed)) {
    await invoke('media_control', { action: 'playpause' });
    return '[MOOD: idle] Feito.';
  }
  if (/^(?:pr[óo]xima|pula|pular|pr[óo]xima\s+m[úu]sica|pula\s+essa)$/i.test(trimmed)) {
    await invoke('media_control', { action: 'next' });
    return '[MOOD: idle] Pulando.';
  }
  if (/^(?:volta|voltar|anterior|m[úu]sica\s+anterior)$/i.test(trimmed)) {
    await invoke('media_control', { action: 'prev' });
    return '[MOOD: idle] Voltando a faixa.';
  }
  if (/^(?:muta|mutar|silencia|tira\s+o\s+som)$/i.test(trimmed)) {
    await invoke('media_control', { action: 'mute' });
    return '[MOOD: idle] Mutado.';
  }
  if (/^(?:aumenta|sobe)\s+(?:o\s+)?(?:som|volume)$/i.test(trimmed)) {
    await invoke('media_control', { action: 'volup' });
    return '[MOOD: idle] Subi o volume.';
  }
  if (/^(?:abaixa|baixa|diminui)\s+(?:o\s+)?(?:som|volume)$/i.test(trimmed)) {
    await invoke('media_control', { action: 'voldown' });
    return '[MOOD: idle] Baixei o volume.';
  }

  const normContact = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  const hasMemoryForContact = (name) => {
    const q = normContact(name);
    if (q.length < 2 || !savedMemories.length) return false;
    return savedMemories.some((fact) => normContact(fact).includes(q));
  };

  // 3. WhatsApp direto (se houver apelido/memória pro contato, deixa a IA resolver!)
  const wppRegex = /(?:whatsapp|wpp|zap).*?(?:pro|pra|para)\s+([a-zA-ZÀ-ÿ0-9_\s]+?)\s+(?:dizendo|falando|que|:)\s+(.+)/i;
  const wppAlt = /(?:manda|mandar|envia|enviar)\s+(?:uma\s+)?(?:mensagem\s+)?(?:pro|pra|para)\s+([a-zA-ZÀ-ÿ0-9_\s]+?)\s+(?:no\s+(?:whatsapp|wpp|zap)\s+)?(?:dizendo|falando|que|:)\s+(.+)/i;
  const wppMatch = trimmed.match(wppRegex) || trimmed.match(wppAlt);
  if (wppMatch && !/\b(?:discord|dc)\b/i.test(trimmed)) {
    const contato = wppMatch[1].replace(/\s+(?:no|na|pelo)\s+(?:whatsapp|wpp|zap)$/i, '').trim();
    const texto = wppMatch[2].trim();
    if (!hasMemoryForContact(contato)) {
      await invoke('send_whatsapp', { contact: contato, message: texto });
      return `[MOOD: smug] Abrindo o WhatsApp e mandando "${texto}" pro ${contato}.`;
    }
  }

  // 4. Discord DM direto (aceita "discord" ou "dc"; se houver apelido/memória pro contato, deixa a IA resolver!)
  if (/\b(?:discord|dc)\b/i.test(trimmed) && /(?:conversa\s+com|pro|pra|para|dm)\s+/i.test(trimmed)) {
    const dmRegex = /(?:conversa\s+com|pro|pra|para|dm\s+(?:pro|pra|para)?)\s+([a-zA-ZÀ-ÿ0-9_.\s]+?)(?:\s+e\s+(?:envia|enviar|manda|mandar|diz|diga)|\s+(?:dizendo|falando|que|:))\s+(.+)/i;
    const dmMatch = trimmed.match(dmRegex);
    if (dmMatch) {
      const usuario = dmMatch[1].replace(/\s+(?:no|na|pelo)\s+(?:discord|dc)$/i, '').trim();
      const texto = dmMatch[2].trim();
      if (!hasMemoryForContact(usuario)) {
        await invoke('send_discord_dm', { user: usuario, message: texto });
        return `[MOOD: smug] Abrindo o Discord, puxando a DM com ${usuario} e mandando "${texto}".`;
      }
    }
  }

  // 5. Abrir / fechar apps simples
  const closeAppMatch = trimmed.match(/^(?:fecha|fechar|encerra|encerrar)\s+(?:o\s+|a\s+|meu\s+|minha\s+)?([a-zA-ZÀ-ÿ0-9\s._-]+)$/i);
  if (closeAppMatch) {
    const appName = closeAppMatch[1].trim();
    try {
      const msg = await invoke('close_app', { name: appName });
      return `[MOOD: idle] ${msg || `Fechando ${appName}.`}`;
    } catch (e) {
      return `[MOOD: angry] ${e}`;
    }
  }

  const openAppMatch = trimmed.match(/^(?:abre|abrir|inicia|iniciar)\s+(?:o\s+|a\s+|meu\s+|minha\s+)?([a-zA-ZÀ-ÿ0-9\s._-]+)$/i);
  if (openAppMatch) {
    const appName = openAppMatch[1].trim();
    const looksLikeWebOrComplex = /\b(?:no|na|pelo|site|link|google|youtube|docs|gmail|drive|instagram|twitch|netflix|chatgpt|github)\b/i.test(appName);
    if (!looksLikeWebOrComplex) {
      try {
        await invoke('open_app', { name: appName });
        return `[MOOD: idle] Abrindo ${appName}.`;
      } catch (_) {
        // Se não achou programa/jogo da Steam, deixa a IA resolver (ex: abrir URL/site)
      }
    }
  }

  return null;
}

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
  const clean = text.replace(/\|/g, ' ').replace(/\r?\n/g, ' ').trim();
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

// Comentários espontâneos
let recentCuriosities = [];
let lastCuriosityTopic = '';
let lastIdleQuipIdx = -1;

const CURIOSITY_TOPICS = [
  'astronomia e espaço',
  'fundo do mar e criaturas abissais',
  'história antiga e civilizações perdidas',
  'bastidores de jogos clássicos e retrô',
  'invenções criadas por acidente',
  'fenômenos bizarros da física',
  'psicologia e funcionamento do cérebro humano',
  'mitologia grega, nórdica ou japonesa',
  'animais raros e comportamentos incomuns',
  'curiosidades sobre música e instrumentos',
  'bastidores do cinema e animações',
  'culinária e origem de comidas famosas',
  'corpo humano e sentidos',
  'geografia e lugares extremos da Terra',
  'computação antiga e história da internet',
  'arquitetura e monumentos antigos',
  'línguas, palavras curiosas e etimologia',
  'clima, tempestades e fenômenos naturais',
  'arte, pintura e obras famosas',
  'robótica e exploração espacial',
  'insetos e natureza microscópica',
  'esportes e recordes improváveis',
  'sonhos, sono e memória humana',
  'plantas e árvores fora do comum',
  'cultura japonesa e animes clássicos',
  'matemática curiosa no dia a dia',
  'navios, aviação e grandes viagens',
  'química no cotidiano',
  'economia e objetos que já foram moeda',
  'ilusões de ótica e percepção visual',
];

function getIdleQuips() {
  return [
    { mood: 'smug',  text: `Bebe uma água aí${vocative()}, antes que você vire uma uva passa.` },
    { mood: 'idle',  text: 'Tô só de olho no que você tá aprontando nessa tela.' },
    { mood: 'smug',  text: `Postura${vocative()}. Sua coluna agradece.` },
    { mood: 'music', text: 'Um sonzinho no Spotify agora caía bem, hein.' },
    { mood: 'smug',  text: 'Levanta um minutinho e estica as costas, nem que seja pra fingir que se cuida.' },
    { mood: 'smug',  text: 'Relaxa, não tô julgando o que tá aberto aí. Muito.' },
    { mood: 'smug',  text: 'Prometo que não vou contar pra ninguém quanto tempo você passou aqui hoje.' },
    { mood: 'idle',  text: 'Admiro a dedicação... mesmo sem saber se isso é produtivo.' },
  ];
}

function pickTimeQuip(hour) {
  if (hour >= 0 && hour < 6) {
    return { mood: 'sleepy', text: `Já é madrugada${vocative()}... não esquece que humanos precisam dormir.` };
  }
  if (hour >= 6 && hour < 12) {
    return { mood: 'idle', text: `Bom dia${vocative()}. Já tomou café ou tá rodando no ódio?` };
  }
  if (hour >= 18 && hour < 23) {
    return { mood: 'smug', text: 'Fim de dia já... vai descansar ou vai madrugar?' };
  }
  const quips = getIdleQuips();
  return quips[Math.floor(Math.random() * quips.length)];
}

function invokeWithTimeout(cmd, args, timeoutMs = 10000) {
  return Promise.race([
    invoke(cmd, args),
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
  ]);
}

async function triggerSpontaneousComment(force = false) {
  if (!invoke) return;
  if (!force) {
    const busy =
      !spontaneousEnabled ||
      isSpeaking ||
      isThinking ||
      ttsPlaying ||
      ttsPending ||
      isListeningVoice ||
      isDragging ||
      isWalking ||
      wrapper.classList.contains('sleeping');
    if (busy) return;
  }

  let ctx = { title: '', is_fullscreen: false };
  try {
    ctx = (await invoke('get_active_window_context')) || ctx;
  } catch (_) {}

  // Nunca interrompe jogos ou filmes em tela cheia
  if (!force && ctx.is_fullscreen) return;

  const now = new Date();
  const hour = now.getHours();
  const hhmm = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const roll = Math.random();

  const presetTone = (PERSONALITIES[currentPersonality] || PERSONALITIES.original).tone;
  const extraTone = personalityCustom ? ` ${personalityCustom}.` : '';

  // 45% comentário sobre a janela ativa na tela, 33% fato curioso/aleatório, 22% frase solta
  if (ctx.title && (roll < 0.45 || (force && roll < 0.5))) {
    try {
      const prompt = `Agora são ${hhmm}. A janela aberta ${ownerOf()} é: "${ctx.title.slice(0, 100)}". Faça UM comentário espontâneo bem curto (máximo 1 frase, sem tags de ação além de [MOOD: idle] ou [MOOD: smug]).`;
      const reply = await invokeWithTimeout('chat_ollama', {
        messages: [
          {
            role: 'system',
            content: `Você é Aster, assistente de desktop ${ownerOf()}. Personalidade: ${presetTone}${extraTone} Responda sempre com [MOOD: idle] ou [MOOD: smug] seguido de 1 única frase bem curta.`,
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.88,
        numCtx: 1024,
      }, 22000);
      if (reply && reply.trim()) {
        await speakText(reply, true);
        return;
      }
    } catch (_) {}
  } else if (roll < 0.78 || force) {
    try {
      let topic = CURIOSITY_TOPICS[Math.floor(Math.random() * CURIOSITY_TOPICS.length)];
      if (topic === lastCuriosityTopic) {
        topic = CURIOSITY_TOPICS[(CURIOSITY_TOPICS.indexOf(topic) + 7) % CURIOSITY_TOPICS.length];
      }
      lastCuriosityTopic = topic;
      const avoidLine = recentCuriosities.length
        ? ` NÃO repita nenhum destes assuntos já ditos recentemente: ${recentCuriosities.join(' | ')}.`
        : '';
      const prompt = `Conte UM fato curioso, real, verificado e pouco óbvio sobre "${topic}" em no máximo 1 frase curta em português brasileiro natural.${avoidLine}`;
      const reply = await invokeWithTimeout('chat_ollama', {
        messages: [
          {
            role: 'system',
            content: `Você é Aster, assistente de desktop ${ownerOf()}. Personalidade: ${presetTone}${extraTone} Comece com [MOOD: smug] ou [MOOD: idle] seguido de 1 frase curta, clara e correta em PT-BR (não invente palavras nem misture idiomas).`,
          },
          { role: 'user', content: prompt },
        ],
        temperature: 0.78,
        numCtx: 1024,
      }, 22000);
      if (reply && reply.trim()) {
        const cleanCur = reply.replace(/\[MOOD:[^\]]+\]/gi, '').trim().slice(0, 90);
        if (cleanCur) {
          recentCuriosities.push(cleanCur);
          if (recentCuriosities.length > 10) recentCuriosities.shift();
        }
        await speakText(reply, true);
        return;
      }
    } catch (_) {}
  }

  const quips = getIdleQuips();
  let pick;
  if (Math.random() < 0.35) {
    pick = pickTimeQuip(hour);
  } else {
    let idx = Math.floor(Math.random() * quips.length);
    if (idx === lastIdleQuipIdx && quips.length > 1) idx = (idx + 1) % quips.length;
    lastIdleQuipIdx = idx;
    pick = quips[idx];
  }
  await speakText(`[MOOD: ${pick.mood}] ${pick.text}`, true);
}

function scheduleNextChatter(customDelayMs) {
  clearTimeout(chatterTimer);
  // Entre 6 e 12 minutos (mais frequente e animada, sem ser chata)
  const delay = typeof customDelayMs === 'number' ? customDelayMs : (6 + Math.random() * 6) * 60 * 1000;
  chatterTimer = setTimeout(() => {
    triggerSpontaneousComment(false);
    scheduleNextChatter();
  }, delay);
}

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
        speechText.innerText = 'Escutando... (diga "Aster" + pedido)';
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

// Fala e roteamento (comandos locais, Ollama e Hermes)
let speakSeq = 0;

async function speakText(rawText, forceVoice = false) {
  const mySeq = ++speakSeq;
  resetIdleTimer();
  triggerBounce();
  isSpeaking = true;

  runLocalActions(rawText);

  let mood = 'idle';
  const moodMatch = rawText.match(/\[MOOD:\s*(smug|angry|idle|sleepy|think|music|listen|drag|sit|blink)\]/i);
  if (moodMatch) mood = moodMatch[1].toLowerCase();
  if (/\[SPOTIFY_PLAY:/i.test(rawText)) mood = 'music';
  if (perchedHwnd !== null) mood = 'sit';
  setMood(mood);
  const isSeated = currentMood === 'sit' || perchedHwnd !== null;
  if (isSeated && !isWalking) {
    sprite.src = SPRITES.sit;
  }

  const cleanText = rawText
    .replace(/\[(MOOD|OPEN_APP|CLOSE_APP|OPEN_URL|SPOTIFY_PLAY|WPP|DISCORD_DM|MEDIA|REMEMBER|DELEGATE):[^\]]+\]/gi, '')
    .trim();

  const textToShow = cleanText || '...';
  recordBubbleMessage(textToShow);

  // Dispara síntese Fish Audio em paralelo (silencioso se não configurado ou desligado)
  if (cleanText) {
    speakVoice(cleanText);
  }

  // Em Modo Jogo Leve, exibe o texto de uma vez (1 único repaint em vez de 100+ repaints em cima do DirectX)
  if (gamePerfMode) {
    showBubble(textToShow, 0);
    speechBubble.scrollTop = speechBubble.scrollHeight;
  } else {
    showBubble('', 0);
    let lastTalkToggle = 0;
    let talkOpen = false;
    const TEXT_TALK_INTERVAL_MS = 260;
    const talkSprite = currentMood === 'idle' ? SPRITES.talk_calm : SPRITES.talk;

    for (let i = 0; i < textToShow.length; i++) {
      if (mySeq !== speakSeq) return; // Interrompido por uma nova fala/comando -> aborta sem embaralhar!
      const char = textToShow[i];
      speechText.textContent += char;
      speechBubble.scrollTop = speechBubble.scrollHeight;

      // Só anima por texto se o lip-sync do áudio real não estiver ativo e ela não estiver sentada/andando
      if (!ttsPlaying && !isSeated && !isWalking) {
        const now = performance.now();
        if (/[.!?]/.test(char)) {
          talkOpen = false;
          lastTalkToggle = now;
          sprite.src = SPRITES[currentMood];
        } else if (now - lastTalkToggle >= TEXT_TALK_INTERVAL_MS) {
          talkOpen = !talkOpen;
          lastTalkToggle = now;
          sprite.src = talkOpen ? talkSprite : SPRITES[currentMood];
        }
      }

      await new Promise((r) => setTimeout(r, 24));
    }
  }

  if (mySeq !== speakSeq) return;
  isSpeaking = false;
  if (!ttsPlaying) {
    if (!isWalking) {
      sprite.src = SPRITES[currentMood];
    }
    scheduleBubbleAutoHide(9000);
  }
  syncHitRects();
  resetIdleTimer();
}

async function askHermes(task) {
  setMode(true);
  sprite.src = SPRITES.think;
  showBubble('✦ Escalando para Hermes...', 0);
  return await invoke('ask_hermes', { task });
}

async function sendToDiscordWebhook(userRequest) {
  setMode(false);
  showBubble('✦ Preparando post para o Discord...', 0);

  const discordMsg = await invoke('chat_ollama', {
    messages: [
      {
        role: 'system',
        content: 'Extraia ou escreva apenas o texto final para postar no canal do Discord conforme o pedido. Retorne SOMENTE a mensagem pura, sem aspas.',
      },
      { role: 'user', content: userRequest },
    ],
    temperature: 0.5,
    numCtx: 1024,
  });

  if (!discordMsg) throw new Error('Mensagem vazia para o Discord.');
  await invoke('post_discord_webhook', { content: discordMsg });
  return `[MOOD: smug] Postei no canal do Discord: "${discordMsg}"`;
}

async function askAster(message) {
  if (isThinking) return;
  stopWalking(false);
  isThinking = true;

  resetIdleTimer();
  triggerBounce();
  sprite.src = SPRITES.think;
  showBubble('...', 0);

  try {
    const moodCmd = message.match(/^\/mood\s+(idle|smug|angry|sleepy|think|music|listen|drag|sit|blink)$/i);
    if (moodCmd) {
      await speakText(`[MOOD: ${moodCmd[1].toLowerCase()}] Expressão alterada.`);
      return;
    }

    // 1. Delegação explícita para Hermes (/hermes ... ou "pede pro Hermes ...")
    if (message.toLowerCase().startsWith('/hermes ')) {
      const task = message.slice(8).trim();
      const reply = await askHermes(task);
      history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
      await speakText(reply);
      return;
    }

    const hermesDirect = message.match(HERMES_DIRECT_REGEX);
    if (hermesDirect) {
      const task = (hermesDirect[1] || message).trim();
      const reply = await askHermes(task);
      history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
      await speakText(reply);
      return;
    }

    // 2. Comandos locais instantâneos (sem gastar tempo do Ollama)
    const directReply = await tryDirectLocalCommand(message);
    if (directReply) {
      setMode(false);
      history.push({ role: 'user', content: message }, { role: 'assistant', content: directReply });
      await speakText(directReply);
      return;
    }
    if (/^\/comentar$/i.test(message.trim())) {
      await triggerSpontaneousComment(true);
      return;
    }

    // 3. Webhook do Discord (só com /discord ou intenção explícita de postar no canal)
    if (message.toLowerCase().startsWith('/discord ')) {
      const rawMsg = message.slice(9).trim();
      await invoke('post_discord_webhook', { content: rawMsg });
      await speakText(`[MOOD: smug] Postei no canal do Discord: "${rawMsg}"`);
      return;
    }
    if (DISCORD_WEBHOOK_REGEX.test(message)) {
      const reply = await sendToDiscordWebhook(message);
      history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
      await speakText(reply);
      return;
    }

    // 4. Gatilhos pesados vão direto para Hermes
    if (HERMES_TRIGGERS.test(message)) {
      const reply = await askHermes(message);
      history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
      await speakText(reply);
      return;
    }

    // 4.5. Visão de Tela Real (/ver, /tela ou "olha minha tela...")
    const visionMatch = message.match(VISION_TRIGGER_REGEX);
    if (visionMatch) {
      setMode(false);
      setMood('think');
      showBubble('Olhando sua tela...', 0);
      const userQuestion = (visionMatch[1]?.trim() || message).trim() || 'Descreva brevemente o que está na minha tela e comente.';
      const visionSystem = `Você é Aster, assistente de desktop ${ownerOf()} no Windows 11. Personalidade direta, humor seco, informal em PT-BR e respostas curtas (1 a 3 frases). Comece sempre com [MOOD: idle], [MOOD: smug] ou [MOOD: angry]. Você está vendo um print real da tela ${ownerOf()} agora.`;
      const visionReply = await invoke('ask_ollama_vision', {
        prompt: userQuestion,
        systemPrompt: visionSystem,
      });
      history.push({ role: 'user', content: `[Print da tela] ${userQuestion}` }, { role: 'assistant', content: visionReply });
      await speakText(visionReply || '[MOOD: idle] Vi sua tela, mas não entendi bem o que você quer.');
      return;
    }

    // 5. Anexa Ctrl+C se o usuário mencionar clipboard
    let promptToSend = message;
    if (/\b(copiei|ctrl\+c|clipboard|área de transferência|area de transferencia)\b/i.test(message)) {
      try {
        const clip = (await invoke('read_clipboard'))?.trim();
        if (clip) {
          promptToSend += `\n\n[Conteúdo atual do Ctrl+C ${ownerOf()}]:\n${clip.slice(0, 1500)}`;
        }
      } catch (e) {
        console.warn('Falha ao ler clipboard:', e);
      }
    }

    // 5.5. Busca trechos relevantes nos documentos locais (pasta docs/ - RAG)
    try {
      const docHits = (await invoke('docs_search', { query: message, maxChars: 1200 }))?.trim();
      if (docHits) {
        promptToSend += `\n\n[Trechos relevantes dos documentos locais ${ownerOf()}]:\n${docHits}`;
      }
    } catch (e) {
      console.warn('[docs_search]', e);
    }

    // 6. Cérebro local/híbrido (Ollama ou Cloud com streaming em tempo real)
    setMode(false);
    history[0] = { role: 'system', content: buildSystemPrompt() };
    history.push({ role: 'user', content: promptToSend });
    if (history.length > 19) history = [history[0], ...history.slice(-18)];

    let streamRaw = '';
    let streamedVisible = false;
    let streamMoodApplied = false;
    let streamLastTalkToggle = 0;
    let streamLastPaintAt = 0;
    let streamTalkOpen = false;
    let unlistenChunk = null;
    let spokenPrefixLen = 0;
    speakSeq++; // Cancela qualquer typewriter anterior de speakText() antes de começar o streaming
    stopCurrentAudio();
    const streamTtsSession = ttsSessionId;

    const sanitizeStreamingText = (raw) => {
      let s = raw.replace(/<think>[\s\S]*?<\/think>/gi, '');
      const openThink = s.indexOf('<think>');
      if (openThink !== -1) s = s.slice(0, openThink);
      // Remove tags completas [MOOD: ...], [OPEN_APP: ...], etc.
      s = s.replace(/\[(MOOD|OPEN_APP|CLOSE_APP|OPEN_URL|SPOTIFY_PLAY|WPP|DISCORD_DM|MEDIA|REMEMBER|DELEGATE):[^\]]+\]/gi, '');
      // Esconde qualquer tag parcial ainda sendo recebida no final (ex: "[MOOD: sm")
      const lastOpen = s.lastIndexOf('[');
      if (lastOpen !== -1 && s.indexOf(']', lastOpen) === -1) {
        s = s.slice(0, lastOpen);
      }
      return s.trimStart();
    };

    if (tauriEvent?.listen) {
      unlistenChunk = await tauriEvent.listen('ollama-chunk', (ev) => {
        const piece = typeof ev?.payload === 'string' ? ev.payload : '';
        if (!piece) return;
        streamRaw += piece;

        if (!streamMoodApplied) {
          const mm = streamRaw.match(/\[MOOD:\s*(smug|angry|idle|sleepy|think|music|listen|drag|sit|blink)\]/i);
          if (mm) {
            streamMoodApplied = true;
            setMood(mm[1].toLowerCase());
          }
        }
        if (/\[DELEGATE:/i.test(streamRaw)) return;

        const visible = sanitizeStreamingText(streamRaw);
        if (visible) {
          const nowMs = performance.now();
          const paintInterval = gamePerfMode ? 220 : 90;
          if (!streamedVisible) {
            streamedVisible = true;
            if (!gamePerfMode) triggerBounce();
            showBubble(visible, 0);
            streamLastPaintAt = nowMs;
          } else if (nowMs - streamLastPaintAt >= paintInterval) {
            streamLastPaintAt = nowMs;
            speechText.textContent = visible;
            speechBubble.scrollTop = speechBubble.scrollHeight;
          }

          // Pré-dispara a voz assim que a primeira frase fecha (. ! ?) durante o streaming!
          const remaining = visible.slice(spokenPrefixLen);
          const sentMatch = remaining.match(/^([\s\S]{14,}?[.!?])(?:\s|$)/);
          if (sentMatch) {
            const sentence = sentMatch[1].trim();
            spokenPrefixLen += sentMatch[0].length;
            enqueueVoiceChunk(sentence, streamTtsSession);
          }

          const isSeated = currentMood === 'sit' || perchedHwnd !== null;
          if (!gamePerfMode && !ttsPlaying && !isSeated && !isWalking) {
            if (nowMs - streamLastTalkToggle >= 240) {
              streamTalkOpen = !streamTalkOpen;
              streamLastTalkToggle = nowMs;
              const talkSprite = currentMood === 'idle' ? SPRITES.talk_calm : SPRITES.talk;
              sprite.src = streamTalkOpen ? talkSprite : (SPRITES[currentMood] || SPRITES.idle);
            }
          }
        }
      });
    }

    let reply = '';
    try {
      reply = await invoke('chat_ollama_stream', {
        messages: history,
        temperature: 0.7,
        numCtx: 4096,
      });
    } finally {
      if (typeof unlistenChunk === 'function') {
        try { unlistenChunk(); } catch (_) {}
      }
    }

    const delegateMatch = reply.match(/\[DELEGATE:\s*(.+?)\]/is);
    if (delegateMatch) {
      const hermesReply = await askHermes(delegateMatch[1].trim());
      history.push({ role: 'assistant', content: hermesReply });
      await speakText(hermesReply);
      return;
    }

    history.push({ role: 'assistant', content: reply });
    if (streamedVisible) {
      // Texto já apareceu ao vivo no balão -> executa ações, aplica mood final e dispara a voz!
      resetIdleTimer();
      runLocalActions(reply);
      let mood = currentMood || 'idle';
      const moodMatch = reply.match(/\[MOOD:\s*(smug|angry|idle|sleepy|think|music|listen|drag|sit|blink)\]/i);
      if (moodMatch) mood = moodMatch[1].toLowerCase();
      if (/\[SPOTIFY_PLAY:/i.test(reply)) mood = 'music';
      setMood(mood);

      const cleanFinal = reply
        .replace(/\[(MOOD|OPEN_APP|CLOSE_APP|OPEN_URL|SPOTIFY_PLAY|WPP|DISCORD_DM|MEDIA|REMEMBER|DELEGATE):[^\]]+\]/gi, '')
        .trim();
      speechText.textContent = cleanFinal || '...';
      recordBubbleMessage(cleanFinal);
      speechBubble.scrollTop = speechBubble.scrollHeight;
      const tailToSpeak = cleanFinal.slice(spokenPrefixLen).trim();
      if (tailToSpeak) {
        enqueueVoiceChunk(tailToSpeak, streamTtsSession);
      } else if (!ttsPlaying && !ttsQueueRunning) {
        scheduleBubbleAutoHide(7000);
      }
    } else {
      await speakText(reply || '...');
    }
  } catch (err) {
    setMood('angry');
    showBubble(`Erro: ${err?.message || err}`, 10000);
  } finally {
    isThinking = false;
    scheduleChatAutoHide(12000);
  }
}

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
