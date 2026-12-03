// Aster Companion - confirmação de ações sensíveis pedidas pela IA.
//
// Tags como [WPP: ...] e [DISCORD_DM: ...] vêm do texto gerado pelo modelo. Esse texto pode
// ter sido influenciado por conteúdo externo (clipboard, docs/, leitura de tela, Hermes),
// então mensagens para outras pessoas só saem depois que o usuário responde "sim".
//
// Script clássico (sem bundler): expõe window.AsterPending; em Node exporta via module.exports
// para os testes em tests/pending-actions.test.mjs.
(function (root) {
  const TTL_MS = 2 * 60 * 1000;
  const YES_RE = /^(?:sim|s|pode|pode\s+mandar|confirmo|confirma|manda|envia|ok|isso|yes|y)[\s!.]*$/i;
  const NO_RE = /^(?:n[ãa]o|n|cancela(?:r)?|para|deixa|esquece|no)[\s!.]*$/i;

  const OUTBOUND_TAGS = [
    { kind: 'whatsapp', re: /\[WPP:\s*([^|\]]+)\|\s*(.+?)\]/gi },
    { kind: 'discord', re: /\[DISCORD_DM:\s*([^|\]]+)\|\s*(.+?)\]/gi },
  ];

  /** Extrai do texto da IA as ações que enviam mensagem para terceiros. */
  function extractOutboundActions(rawText) {
    const out = [];
    for (const { kind, re } of OUTBOUND_TAGS) {
      for (const m of String(rawText || '').matchAll(re)) {
        const target = m[1].trim();
        const message = m[2].trim();
        if (target && message) out.push({ kind, target, message });
      }
    }
    return out;
  }

  function describe(action) {
    const where = action.kind === 'whatsapp' ? 'no WhatsApp' : 'no Discord';
    return `mandar "${action.message}" pra ${action.target} ${where}`;
  }

  function confirmationPrompt(actions) {
    const list = actions.map(describe).join('; ');
    return `Confirma: ${list}? Responde "sim" pra enviar ou "não" pra cancelar.`;
  }

  /**
   * Guarda no máximo um lote de ações pendentes.
   * resolve(textoDoUsuario) -> { decision: 'none' | 'yes' | 'no' | 'dropped', actions }
   *  - 'dropped': havia pendência mas o usuário falou outra coisa; a pendência é descartada.
   */
  function createPendingStore(now = () => Date.now()) {
    let pending = null;
    return {
      set(actions) {
        pending = actions && actions.length ? { actions: [...actions], createdAt: now() } : null;
        return pending;
      },
      peek() {
        if (pending && now() - pending.createdAt > TTL_MS) pending = null;
        return pending;
      },
      resolve(userText) {
        const p = this.peek();
        if (!p) return { decision: 'none', actions: [] };
        pending = null;
        const t = String(userText || '').trim();
        if (YES_RE.test(t)) return { decision: 'yes', actions: p.actions };
        if (NO_RE.test(t)) return { decision: 'no', actions: p.actions };
        return { decision: 'dropped', actions: p.actions };
      },
    };
  }

  const api = { TTL_MS, extractOutboundActions, describe, confirmationPrompt, createPendingStore };
  root.AsterPending = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
