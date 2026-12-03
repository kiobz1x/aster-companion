// Confirmação de envios (WhatsApp/Discord) sugeridos pela IA
const pendingOutbound = window.AsterPending.createPendingStore();

function askOutboundConfirmation(actions) {
  const prompt = window.AsterPending.confirmationPrompt(actions);
  // Espera a fala atual terminar pra não atropelar o balão (máx ~30s)
  let waited = 0;
  const tick = () => {
    if (isSpeaking && waited < 30000) {
      waited += 300;
      setTimeout(tick, 300);
      return;
    }
    if (pendingOutbound.peek()) {
      setMood('think');
      showBubble(prompt, 60000);
    }
  };
  setTimeout(tick, 300);
}

function executeOutboundAction(action) {
  if (action.kind === 'whatsapp') {
    return invoke('send_whatsapp', { contact: action.target, message: action.message });
  }
  return invoke('send_discord_dm', { user: action.target, message: action.message });
}

// Devolve a resposta da Aster se a mensagem do usuário era um "sim"/"não" para envio pendente.
async function handlePendingOutbound(message) {
  const { decision, actions } = pendingOutbound.resolve(message);
  if (decision === 'yes') {
    for (const a of actions) {
      await executeOutboundAction(a).catch((e) => console.error(`[${a.kind}]`, e));
    }
    return `[MOOD: smug] Enviando: ${actions.map(window.AsterPending.describe).join('; ')}.`;
  }
  if (decision === 'no') {
    return '[MOOD: idle] Beleza, cancelei o envio.';
  }
  return null; // 'none' ou 'dropped' -> segue o fluxo normal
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

  // Mensagens para outras pessoas pedidas pela IA só saem depois do "sim" do usuário
  const outbound = window.AsterPending.extractOutboundActions(rawText);
  if (outbound.length) {
    pendingOutbound.set(outbound);
    askOutboundConfirmation(outbound);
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
