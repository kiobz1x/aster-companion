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
- [WPP: contato | mensagem] -> envia mensagem no WhatsApp (o usuário confirma antes de sair)
- [DISCORD_DM: usuario | mensagem] -> envia DM no Discord (o usuário confirma antes de sair)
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
    particlesEnabled = isOn(cfg?.particles_enabled);
    if (!particlesEnabled && ambientLayer) ambientLayer.innerHTML = '';
    const scalePct = Number(cfg?.sprite_scale ?? 100);
    if (Number.isFinite(scalePct)) {
      document.documentElement.style.setProperty('--sprite-scale', String(Math.max(0.75, Math.min(1.3, scalePct / 100))));
    }
    lolEnabled = isOn(cfg?.lol_enabled);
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
