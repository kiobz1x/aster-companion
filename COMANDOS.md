# Guia de Comandos — Aster Companion

Referência rápida de todos os comandos slash (`/`), frases naturais (por texto ou voz), atalhos globais e interações disponíveis na Aster Companion.

## Índice
- [Atalhos e Interações Diretas](#atalhos-e-interações-diretas)
- [Conversa & Visão](#conversa--visão)
- [Clima & Tarefas](#clima--tarefas)
- [Música & Mídia](#música--mídia)
- [Apps & Web](#apps--web)
- [Foco & Energia](#foco--energia)
- [Jogos & Sistema](#jogos--sistema)
- [Recursos Automáticos](#recursos-automáticos)

> [!TIP]
> **Comandos com `/` vs. Linguagem Natural**
> - **Comandos slash (`/`)** executam a ação diretamente de forma rápida e previsível (ex.: `/pomodoro 50 10`, `/ver`).
> - **Falar naturalmente** (digitando no chat ou usando voz via `Alt + V` ou `"Aster ..."`) permite pedir a mesma coisa com suas próprias palavras (ex.: *"inicia um pomodoro de 50 min"* ou *"olha minha tela"*).

---

## Atalhos e Interações Diretas

| Ação | Como fazer | O que faz |
| :--- | :--- | :--- |
| Abrir / focar chat | `Alt + A` (global) ou clicar na Aster | Abre a pílula de chat de qualquer janela do Windows |
| Enviar / fechar chat | `Enter` / `Esc` | Envia a mensagem digitada ou recolhe a barra de chat |
| Mover / sentar na janela | Arrastar a Aster com o mouse | Move pela tela com física de pêndulo; soltar perto do topo de uma janela aberta faz ela sentar na borda |
| Chacoalhar | Sacudir rápido enquanto arrasta | Dispara reação irritada (`angry`) com fala |
| Carinho (*headpat*) | Passar o mouse repetidamente no topo da cabeça | Solta partículas e uma resposta aleatória |
| Comando por voz (direto) | `Alt + V` (global, de qualquer janela ou jogo) | Toca um bip suave e escuta seu comando **direto** (sem precisar clicar na Aster nem dizer `"Aster"`) |
| Comando por voz (contínuo) | Ativar microfone e dizer `"Aster ..."` | Transcreve via Groq Whisper ou Whisper offline e executa qualquer comando deste guia |
| Menu rápido | Clique direito direto na Aster | Trocar skin, sentar/descer, passeio, falas espontâneas, cancelar desligamento agendado e abrir Configurações |
| Bandeja do Windows | Clique direito no ícone da Aster (System Tray) | Acesso rápido a Chat, Configurações, Trazer pra tela principal, Passeio automático, Falas espontâneas, Iniciar com o Windows, Sempre no topo, Mostrar/Esconder e Sair |

---

## Conversa & Visão

> [!NOTE]
> Os fatos memorizados ficam salvos em `memory.json` e também podem ser editados em **Configurações → Memória → Perfil & Fatos**.

| Comando | Alternativas naturais / Exemplos | O que faz |
| :--- | :--- | :--- |
| `/ver [pergunta]` | `/tela [pergunta]`, `"olha minha tela..."`, `"o que tem na minha tela?"` | Captura um print em memória da tela principal e analisa com a IA (Nuvem ou Ollama) |
| Leitura de `Ctrl+C` | Mencionar `"copiei"`, `"ctrl+c"` ou `"clipboard"` na pergunta | Anexa automaticamente o texto da sua área de transferência ao contexto da resposta |
| `/lembrar <fato>` | `"lembra que minha banda favorita é..."`, `"anota que..."` | Salva um fato fixo na memória permanente da Aster |
| `/memoria` | `"o que você lembra de mim?"`, `"mostra suas memórias"` | Lista todos os fatos salvos atualmente |
| `/esquecer <termo ou número>` | `"esquece que..."`, `"apaga da memória..."` | Remove memórias que contenham o termo informado (ou pelo índice da lista) |
| `/limpar-memoria` | `—` | Apaga todas as memórias salvas (preserva sua lista de tarefas) |

---

## Clima & Tarefas

> [!NOTE]
> Suas tarefas também podem ser gerenciadas visualmente com checkboxes em **Configurações → Memória → Tarefas (To-Do)**.

| Comando | Alternativas naturais / Exemplos | O que faz |
| :--- | :--- | :--- |
| `/clima [cidade]` | `"como tá o tempo hoje?"`, `"vai chover em São Paulo?"` | Mostra temperatura, sensação térmica, umidade, vento e máxima/mínima ao vivo via Open-Meteo (sem API Key) |
| `/tarefa <texto>` | `"anota tarefa estudar inglês"`, `"nova tarefa comprar café"` | Adiciona uma tarefa na sua lista rápida (To-Do) |
| `/tarefas` | `"minhas tarefas"`, `"lista de tarefas"` | Lista suas tarefas numeradas no balão |
| Concluir / apagar tarefa | `"concluir tarefa 1"`, `"fiz a tarefa 1"`, `"remover tarefa 1"` | Marca uma tarefa como concluída ou remove da lista |

---

## Música & Mídia

| Comando | Exemplos | O que faz |
| :--- | :--- | :--- |
| Tocar no Spotify | `"toca Linkin Park no spotify"`, `"bota lo-fi no spot"` | Abre o Spotify e inicia a reprodução da busca |
| Play / Pause | `"pausa"`, `"despausa"`, `"play"`, `"para a música"` | Pausa ou retoma a mídia atual do Windows |
| Trocar faixa | `"próxima"`, `"pula"`, `"volta"`, `"música anterior"` | Avança ou volta a faixa atual |
| Volume | `"muta"`, `"silencia"`, `"aumenta o volume"`, `"abaixa o volume"` | Controla o volume e o mudo do sistema via Win32 |

---

## Apps & Web

| Comando | Alternativas naturais / Exemplos | O que faz |
| :--- | :--- | :--- |
| Abrir aplicativo | `"abre o brave"`, `"abre o discord"` (aceita `spot` / `dc`) | Abre aplicativos instalados no Windows |
| Fechar aplicativo | `"fecha o spotify"`, `"fecha o discord"`, `"fecha o navegador"`, `"fecha a calculadora"` | Encerra aplicativos conhecidos abertos no Windows de forma segura |
| Abrir site / busca | `"pesquisa no youtube como configurar docker"`, `"abre o github"` | Abre URLs ou buscas diretamente no navegador padrão (via IA) |
| WhatsApp | `"manda pro João no whatsapp dizendo cheguei"` (`wpp` / `zap`) | Abre a conversa no WhatsApp e envia a mensagem |
| Discord DM | `"manda pro Alex no discord dizendo bora duo"` (`dc`) | Abre a DM no Discord e envia a mensagem (preservando seu `Ctrl+C`) |
| `/discord <mensagem>` | `"posta no canal do discord que a live começou"` | Envia a mensagem para o canal via Discord Webhook (se configurado) |
| `/hermes <tarefa>` | `"pede pro hermes refatorar..."` | Delega tarefas pesadas (código, auditoria, pesquisa profunda) ao agente Hermes (opcional) |

---

## Foco & Energia

> [!NOTE]
> Timers, Pomodoros e desligamento também podem ser gerenciados visualmente em **Configurações → Integrações → Timers & Energia**.

| Comando | Alternativas naturais / Exemplos | O que faz |
| :--- | :--- | :--- |
| `/pomodoro` | `"inicia um pomodoro"` | Inicia um ciclo Pomodoro padrão de 25 min de foco e 5 min de pausa |
| `/pomodoro <foco> <pausa>` | `"inicia um pomodoro de 50 min"`, `/pomodoro 50 10` | Inicia um ciclo Pomodoro personalizado |
| `/foco` | `"modo foco"`, `"ativa o modo foco"` | Inicia Pomodoro 25/5 e ativa o modo silencioso |
| `/lembrete <tempo> <texto>` | `/timer 15m ...`, `"me lembra em 20 minutos de beber água"` | Agenda um lembrete relativo usando `s` (segundos), `m` (minutos) ou `h` (horas) |
| Horário fixo | `"me lembra às 22:30 de dormir"`, `"me avisa às 18h da reunião"` | Agenda um lembrete para o horário exato informado |
| `/lembretes` ou `/timers` | `"meus lembretes"`, `"quais são os timers?"` | Lista todos os lembretes e Pomodoros ativos com o tempo restante |
| `/cancelar-pomodoro` | `"cancela o pomodoro"` | Cancela apenas o Pomodoro em andamento |
| `/cancelar-lembretes` | `/cancelar-timers`, `"cancela os lembretes"` | Cancela todos os lembretes e timers ativos |
| `/desligar <tempo>` | `"desliga o pc em 1h"`, `"desligar 30m"` | Agenda o desligamento automático do Windows (`30s` a `24h`) |
| `/cancelar-desligar` | `"cancelar desligamento"` | Cancela o desligamento agendado do Windows |

---

## Jogos & Sistema

| Comando | Alternativas naturais / Exemplos | O que faz |
| :--- | :--- | :--- |
| Abrir jogo da Steam | `"abre o stardew valley"`, `"abre o elden ring"` | Lança automaticamente qualquer jogo instalado na sua Steam |
| `/config` ou `/settings` | `"abre as configurações da aster"` | Abre o painel de Configurações |
| `/skin <nome>` | `"coloca a skin natalina"`, `"volta pra skin padrão"` | Troca a skin ativa ao vivo (`padrao`, `natalina` ou qualquer pasta em `skins/`) |
| `/skins` | `"abre a pasta skins"` | Abre a pasta `skins/` no Explorador de Arquivos |
| `/docs` | `"abre a pasta docs"` | Abre a pasta `docs/` onde ficam os arquivos de apoio (RAG local) |
| `/walk` | `"anda aí"`, `"vai passear"`, `"dá uma volta"` | Faz a Aster caminhar pela barra de tarefas |
| Pausar passeio | `"para de andar"`, `"fica quieta"`, `"fica parada"` | Pausa o passeio automático |
| Retomar passeio | `"pode andar"`, `"pode passear"`, `"volta a andar"` | Reativa o passeio automático |
| `/sit` | `"senta aí"`, `"senta na janela"` | Senta na borda superior de uma janela aberta (ou no lugar atual) |
| Descer / levantar | `"levanta"`, `"desce"`, `"fica em pé"` | Faz a Aster descer de volta para a barra de tarefas |
| `/mood <nome>` | `—` | Troca a expressão manualmente (`idle`, `smug`, `angry`, `sleepy`, `think`, `music`, `listen`, `drag`, `sit`, `blink`) |
| `/comentar` | `—` | Dispara imediatamente um comentário espontâneo (janela ativa, curiosidade ou horário) |
| Silenciar falas espontâneas | `"modo silencioso"`, `"para de falar sozinha"`, `"fica calada"` | Desativa comentários espontâneos (ela só fala quando chamada) |
| Reativar falas espontâneas | `"pode falar sozinha"`, `"volta a comentar"` | Reativa os comentários espontâneos |

---

## Recursos Automáticos

Estes comportamentos funcionam automaticamente em segundo plano, sem precisar de comandos:

- **Detecção de música (Windows SMTC):** quando uma música toca em players dedicados (Spotify, Apple Music, Tidal, Deezer, YouTube Music, SoundCloud, etc.), a Aster coloca o fone (`music`) com animação rítmica e pode comentar a faixa ocasionalmente; ao pausar, volta para `idle`.
- **Modo Jogo:** reconhece jogos abertos (Valorant, CS2, Minecraft, Elden Ring, GTA V, Fortnite, entre outros) e acompanha partidas de **League of Legends** ao vivo (First Blood, Multikills, Ace, Dragão, Barão, Vitória/Derrota). Pode ser ligado ou desligado em **Configurações → Integrações**.
- **Arquivos de apoio (`docs/`):** qualquer arquivo `.txt`, `.md`, `.json`, `.csv` ou `.log` colocado na pasta `docs/` é consultado automaticamente quando você pergunta sobre o assunto.
