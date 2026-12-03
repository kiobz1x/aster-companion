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
