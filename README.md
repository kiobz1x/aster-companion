<div align="center">

<img width="872" height="720" alt="aster_actions" src="https://github.com/user-attachments/assets/b61fc976-78a8-49bf-b3e6-d58c374c733a" />

# Aster Companion

Assistente virtual de desktop para Windows 11 feita em Tauri v2 + Rust, com animações interativas, IA híbrida e automação nativa do sistema.

<p>
  <a href="https://github.com/kiobz1x/aster-companion/releases"><img src="https://img.shields.io/badge/Versão-v1.4.0-7c3aed?style=flat-square" alt="Versão v1.4.0" /></a>
  <img src="https://img.shields.io/badge/Windows-11-18181b?style=flat-square&logo=windows11&logoColor=c4b5fd" alt="Windows 11" />
  <img src="https://img.shields.io/badge/Tauri-v2-18181b?style=flat-square&logo=tauri&logoColor=c4b5fd" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-Native-18181b?style=flat-square&logo=rust&logoColor=c4b5fd" alt="Rust" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/Licença-MIT-7c3aed?style=flat-square" alt="Licença MIT" /></a>
</p>

<p>
  <a href="#instalação-rápida">Instalação</a> •
  <a href="#funcionalidades">Funcionalidades</a> •
  <a href="COMANDOS.md">Comandos</a> •
  <a href="https://kiobz1x.github.io/aster-skins/">Galeria de Skins</a> •
  <a href="https://github.com/kiobz1x/aster-companion/releases">Releases</a> •
  <a href="CHANGELOG.md">Changelog</a>
</p>

<sub>Inspirado no projeto open-source <a href="https://github.com/lachydotmcg/capri-desktop">capri-desktop</a>.</sub>

</div>

---

## Instalação Rápida

> [!IMPORTANT]
> Em [Releases](https://github.com/kiobz1x/aster-companion/releases), baixe apenas o pacote **`Aster-Companion-v*-win64.zip`** (não é necessário baixar o *Source code*).

### 1. Extrair e executar

Extraia o `.zip` em uma pasta de sua preferência e execute **`Aster.exe`**.

> [!TIP]
> Opcionalmente, execute **`Instalar_Extras.bat`** para criar um atalho na Área de Trabalho ou instalar extras offline.

> [!NOTE]
> - **SmartScreen na primeira abertura:** clique em **Mais informações → Executar assim mesmo**.
> - **Falso positivo do Windows Defender:** adicione a pasta `Aster-Companion` nas exclusões da Segurança do Windows.

### 2. Conectar a IA (1 minuto)

Abra **Configurações** (ícone de engrenagem ou `/config`) → **Cérebro (IA)** e escolha um dos modos abaixo:

| Modo | Como configurar | Observação |
| :--- | :--- | :--- |
| **Na Nuvem (recomendado)** | Escolha **Groq** ([console.groq.com/keys](https://console.groq.com/keys)) ou **Google Gemini** ([aistudio.google.com/apikey](https://aistudio.google.com/apikey)), cole a chave, selecione o modelo e clique em **Testar IA**. | A chave da Groq é gratuita e libera o microfone nativo sem precisar de Python. |
| **Offline no PC (Ollama)** | Instale o [Ollama](https://ollama.com/download), execute `ollama pull qwen3:4b-instruct`, mantenha em **Ollama Local** e clique em **Testar IA**. | Roda 100% localmente no seu computador. |

### 3. Personalizar

1. Defina seu nome e cidade em **Memória → Perfil & Fatos**.
2. Escolha uma skin na **Galeria Online** (*Visual → Skins*).
3. Selecione um tema pronto ou personalize as cores em *Visual → Cores & Efeitos*.
4. Use a **Voz Neural Grátis PT-BR** nativa ou conecte sua chave do [Fish Audio](https://fish.audio).

Para consultar todos os atalhos, comandos slash e frases naturais, acesse o [Guia de Comandos](COMANDOS.md).

---

## Funcionalidades

| Área | Recursos principais |
| :--- | :--- |
| **Desktop Companion** | Overlay transparente com *click-through*, atalhos globais `Alt + A` (chat) e `Alt + V` (voz direta), menu de clique direito, mini-histórico com copiar no balão, caminhada em 8 frames (ou pulinho Shimeji automático), **Poeira Estelar**, física de pêndulo com gravidade suave, acompanhamento X/Y ao sentar em janelas, resgate para o monitor principal na bandeja e opção de auto-esconder em tela cheia. |
| **IA Híbrida & Personalidade** | Alterna entre **Ollama local** e **API na Nuvem** (Groq, Gemini, OpenRouter, OpenAI) com streaming, visão de tela (`/ver`), seletor de personalidade (*Aster Original*, *Calma*, *Zueira*, *Estrategista*, *Gentil* + instrução extra), memória persistente (`memory.json`), busca em arquivos locais (`docs/`) e delegação opcional para o **Hermes**. |
| **Voz (Fala & Microfone)** | **Voz Neural Grátis PT-BR** nativa de fábrica (sem conta nem chave) ou **Fish Audio** para maior expressividade, com controle de volume e lip-sync. Microfone nativo via **Groq Whisper** (sem Python) ou offline via `faster-whisper`. |
| **Skins & Temas** | **Galeria Online integrada** (instalação com 1 clique sob demanda), importar/exportar `.zip`, suporte a `.png`/`.webp`/`.gif`, Skin Natalina inclusa, site comunitário em [kiobz1x.github.io/aster-skins](https://kiobz1x.github.io/aster-skins/), **7 temas prontos** (incluindo *Zero Imperial*), **2 seletores de cor** (Destaque + Fundo), escala (`75%`–`130%`) e partículas sutis por estado. |
| **Automação, Rotina & Jogos** | Abre e fecha apps, lança jogos da Steam pelo nome, controla mídia e volume via Win32, envia mensagens no WhatsApp e Discord, consulta **clima ao vivo grátis** (Open-Meteo), gerencia **lista de tarefas (To-Do)**, acompanha **League of Legends** ao vivo com **Modo Jogo Leve**, detecta players dedicados de música (SMTC) e traz painel de **Timers & Energia** (Pomodoro, lembretes com voz, `/foco` e desligamento agendado do PC). |
| **Auto-atualizador** | Notifica quando há nova versão no GitHub e atualiza com 1 clique, preservando `.env`, `memory.json`, `docs/` e suas skins próprias. |

O histórico completo de versões está disponível em [CHANGELOG.md](CHANGELOG.md).

---

## Para Desenvolvedores

<details>
<summary><strong>Stack, Compilação Local e Estrutura do Projeto</strong></summary>

### Stack
- **Backend & Desktop:** Rust, [Tauri v2](https://v2.tauri.app/), Win32 e WinRT (`user32`, `shell32`, `dwmapi`, `Windows.Media.Control`)
- **Frontend:** HTML5, CSS3 e JavaScript puro (WebView2 nativo do Windows 11)
- **Voz:** WebView2 Neural Speech (PT-BR grátis) / Fish Audio API (TTS) + Groq Whisper / `faster-whisper` (STT)
- **IA:** [Ollama](https://ollama.com/) (local) + APIs OpenAI-compatible na Nuvem (Groq, Gemini, OpenRouter, OpenAI) + Hermes (opcional)

### Compilação local
Requer [Node.js](https://nodejs.org/) (v18+), [Rust (`rustup`)](https://rustup.rs/) e Visual Studio C++ Build Tools.

```powershell
npm install
Copy-Item .env.example .env
npm run dev       # modo desenvolvimento
npm run build:exe # compila Aster.exe na raiz
```

### Estrutura do repositório

```text
Aster-Companion/
├── src/                  # Frontend WebView2 (index.html, app.js, settings.html, themes.js, sprites/)
├── skins/                # Skins customizáveis ao vivo (ex: skins/natalina/)
├── src-tauri/
│   ├── src/
│   │   ├── lib.rs        # Janela, click-through, System Tray, hotkeys, drag físico e perch X/Y + Z-order
│   │   ├── actions.rs    # Win32 mídia, abrir/fechar apps, jogos Steam, shutdown agendado, Spotify, WhatsApp e Discord
│   │   ├── brain.rs      # IA híbrida (Ollama + Cloud), streaming, visão, listar modelos, health check e Hermes
│   │   ├── config.rs     # Leitura, cache em RAM e gravação segura do .env
│   │   ├── media.rs      # Detecção nativa de música no Windows (SMTC / WinRT)
│   │   ├── memory.rs     # Memória persistente e lista de tarefas (memory.json)
│   │   ├── docs.rs       # Busca assíncrona em documentos locais (RAG com stemming PT-BR)
│   │   ├── games.rs      # Modo Jogo (API ao vivo do LoL + detecção de jogos) e clima ao vivo (Open-Meteo)
│   │   ├── skins.rs      # Galeria Online sob demanda, importar/exportar .zip, apagar, cache e troca ao vivo
│   │   ├── updater.rs    # Verificação de versão no GitHub e auto-atualizador de 1 clique
│   │   └── voice.rs      # Groq Whisper, faster-whisper, Voz Neural PT-BR e Fish Audio
│   └── tauri.conf.json
├── Instalar_Extras.bat   # Assistente de 1 clique (atalho, microfone offline, importador)
├── pack_release.ps1      # Empacotador automático da Release (.zip)
├── processar_skin.py     # Processador de skins (Chroma-Key, rembg, recorte de grade e walk MP4)
├── transcrever.py        # Worker offline de Speech-to-Text (faster-whisper)
├── build_exe.ps1         # Script de build release -> Aster.exe
├── COMANDOS.md           # Guia completo de comandos e interações
├── CHANGELOG.md          # Histórico de versões
├── LICENSE               # MIT License
└── .env.example          # Template de configuração (sem chaves reais)
```

</details>

---

## Privacidade

- A Aster Companion não coleta telemetria, analytics nem envia dados para servidores próprios.
- Todas as chaves de API (`.env`), memórias e tarefas (`memory.json`), documentos (`docs/`) e skins ficam armazenados 100% localmente no seu PC.
- Requisições externas ocorrem apenas para os serviços configurados pelo próprio usuário (ex.: Groq, Google Gemini, OpenAI, Fish Audio, Discord Webhook), para o Open-Meteo quando você consulta o clima, para a Galeria Online de skins quando aberta manualmente e para a verificação opcional de atualizações no GitHub Releases.

## Licença & Créditos

- **Código-fonte:** distribuído sob a [MIT License](LICENSE).
- **Arte e identidade visual:** os sprites originais e a identidade visual da personagem Aster são de uso pessoal / não comercial.
- Inspirado no projeto open-source [capri-desktop](https://github.com/lachydotmcg/capri-desktop).
