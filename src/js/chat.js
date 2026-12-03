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
    // 0. Resposta "sim"/"não" a um envio pendente (qualquer outra mensagem descarta a pendência)
    const pendingReply = await handlePendingOutbound(message);
    if (pendingReply) {
      history.push({ role: 'user', content: message }, { role: 'assistant', content: pendingReply });
      await speakText(pendingReply);
      return;
    }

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
