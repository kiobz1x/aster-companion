// Aster Companion - frontend principal

// Liga/desliga vindo do Rust: booleano (atual) ou '0'/'1' (versões antigas). Ausente = ligado.
function isOn(v) {
  return v !== false && v !== '0' && v !== 0;
}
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
