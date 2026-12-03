// Aster Companion - markdown leve para o balão de fala.
//
// Cobre o que os modelos costumam mandar: **negrito**, *itálico*, ~~riscado~~, `código`,
// blocos ```, listas (- / 1.), títulos (#) e links. Marcação sem fechamento (texto ainda
// chegando no streaming) aparece como texto normal até fechar.
//
// Segurança: o HTML é montado só com createElement/textContent, nunca com innerHTML, então
// texto da IA não vira tag. Links não têm href (o WebView não navega); quem abre é ui.js,
// pelo comando open_url, que só aceita http/https.
//
// Script clássico: expõe window.AsterMarkdown; em Node exporta via module.exports
// (tests/markdown.test.mjs).
(function (root) {
  'use strict';

  // Ordem = prioridade quando dois padrões começam na mesma posição.
  const INLINE_RULES = [
    { type: 'code', re: /`([^`\n]+)`/ },
    { type: 'link', re: /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/ },
    { type: 'url', re: /https?:\/\/[^\s<>()[\]]*[^\s<>()[\].,;:!?'"*_]/ },
    { type: 'b', re: /\*\*(?=\S)([^\n]*?\S)\*\*/ },
    { type: 'b', re: /(?<![\w_])__(?=\S)([^\n]*?\S)__(?![\w_])/ },
    { type: 's', re: /~~(?=\S)([^\n]*?\S)~~/ },
    { type: 'i', re: /(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/ },
    { type: 'i', re: /(?<![\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w_])/ },
  ];

  /** Texto de uma linha -> lista de nós: {t:'text',v} {t:'code',v} {t:'a',href,c} {t:'b'|'i'|'s',c}. */
  function parseInline(text) {
    const out = [];
    let rest = String(text ?? '');
    while (rest) {
      let best = null;
      for (const rule of INLINE_RULES) {
        const m = rule.re.exec(rest);
        if (m && (!best || m.index < best.m.index)) best = { rule, m };
      }
      if (!best) {
        out.push({ t: 'text', v: rest });
        break;
      }
      const { rule, m } = best;
      if (m.index > 0) out.push({ t: 'text', v: rest.slice(0, m.index) });
      if (rule.type === 'code') out.push({ t: 'code', v: m[1] });
      else if (rule.type === 'url') out.push({ t: 'a', href: m[0], c: [{ t: 'text', v: m[0] }] });
      else if (rule.type === 'link') out.push({ t: 'a', href: m[2], c: parseInline(m[1]) });
      else out.push({ t: rule.type, c: parseInline(m[1]) });
      rest = rest.slice(m.index + m[0].length);
    }
    return mergeText(out);
  }

  function mergeText(nodes) {
    const out = [];
    for (const n of nodes) {
      const last = out[out.length - 1];
      if (n.t === 'text' && last?.t === 'text') last.v += n.v;
      else out.push(n);
    }
    return out;
  }

  const RE_FENCE = /^\s*```/;
  const RE_UL = /^\s*[-*•]\s+(.*)$/;
  const RE_OL = /^\s*(\d{1,3})[.)]\s+(.*)$/;
  const RE_HEADING = /^\s{0,3}#{1,6}\s+(.*)$/;

  /**
   * Texto -> blocos: {type:'p', lines:[inline]} {type:'h', inline} {type:'ul', items:[inline]}
   * {type:'ol', start, items:[inline]} {type:'code', text}.
   */
  function parse(text) {
    const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let para = null;
    let list = null;
    const flush = () => {
      para = null;
      list = null;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (RE_FENCE.test(line)) {
        flush();
        const code = [];
        for (i++; i < lines.length && !RE_FENCE.test(lines[i]); i++) code.push(lines[i]);
        blocks.push({ type: 'code', text: code.join('\n') });
        continue;
      }
      if (!line.trim()) {
        flush();
        continue;
      }
      let m;
      if ((m = RE_HEADING.exec(line))) {
        flush();
        blocks.push({ type: 'h', inline: parseInline(m[1].trim()) });
      } else if ((m = RE_UL.exec(line))) {
        if (list?.type !== 'ul') {
          para = null;
          list = { type: 'ul', items: [] };
          blocks.push(list);
        }
        list.items.push(parseInline(m[1].trim()));
      } else if ((m = RE_OL.exec(line))) {
        if (list?.type !== 'ol') {
          para = null;
          list = { type: 'ol', start: Number(m[1]), items: [] };
          blocks.push(list);
        }
        list.items.push(parseInline(m[2].trim()));
      } else {
        list = null;
        if (!para) {
          para = { type: 'p', lines: [] };
          blocks.push(para);
        }
        para.lines.push(parseInline(line.trim()));
      }
    }
    return blocks;
  }

  function renderInline(doc, parent, nodes) {
    for (const n of nodes) {
      if (n.t === 'text') {
        parent.appendChild(doc.createTextNode(n.v));
      } else if (n.t === 'code') {
        const el = doc.createElement('code');
        el.textContent = n.v;
        parent.appendChild(el);
      } else if (n.t === 'a') {
        const el = doc.createElement('a');
        el.className = 'md-link';
        el.setAttribute('data-href', n.href);
        el.setAttribute('title', n.href);
        renderInline(doc, el, n.c);
        parent.appendChild(el);
      } else {
        const el = doc.createElement({ b: 'strong', i: 'em', s: 'del' }[n.t]);
        renderInline(doc, el, n.c);
        parent.appendChild(el);
      }
    }
  }

  /** Monta os nós do DOM do texto (em um DocumentFragment). */
  function render(text, doc = root.document) {
    const frag = doc.createDocumentFragment();
    for (const block of parse(text)) {
      if (block.type === 'code') {
        const pre = doc.createElement('pre');
        const code = doc.createElement('code');
        code.textContent = block.text;
        pre.appendChild(code);
        frag.appendChild(pre);
      } else if (block.type === 'h') {
        const p = doc.createElement('p');
        p.className = 'md-h';
        renderInline(doc, p, block.inline);
        frag.appendChild(p);
      } else if (block.type === 'ul' || block.type === 'ol') {
        const listEl = doc.createElement(block.type);
        if (block.type === 'ol' && block.start !== 1) listEl.setAttribute('start', String(block.start));
        for (const item of block.items) {
          const li = doc.createElement('li');
          renderInline(doc, li, item);
          listEl.appendChild(li);
        }
        frag.appendChild(listEl);
      } else {
        const p = doc.createElement('p');
        block.lines.forEach((line, idx) => {
          if (idx > 0) p.appendChild(doc.createElement('br'));
          renderInline(doc, p, line);
        });
        frag.appendChild(p);
      }
    }
    return frag;
  }

  function inlinePlain(nodes) {
    return nodes
      .map((n) => {
        if (n.t === 'text' || n.t === 'code') return n.v;
        if (n.t === 'a') {
          const label = inlinePlain(n.c);
          return label === n.href ? 'o link' : label;
        }
        return inlinePlain(n.c);
      })
      .join('');
  }

  const endSentence = (s) => (/[.!?:;…]$/.test(s) ? s : `${s}.`);

  /** Versão para a voz ler: sem marcação, URL vira "o link", item de lista vira frase. */
  function toPlain(text) {
    const parts = [];
    for (const block of parse(text)) {
      if (block.type === 'code') parts.push(block.text);
      else if (block.type === 'h') parts.push(endSentence(inlinePlain(block.inline)));
      else if (block.type === 'ul' || block.type === 'ol') {
        for (const item of block.items) parts.push(endSentence(inlinePlain(item)));
      } else parts.push(block.lines.map(inlinePlain).join(' '));
    }
    // Sobras de marcação sem fechamento (trecho de streaming cortado no meio).
    return parts
      .join(' ')
      .replace(/\*\*|__|~~|`/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const api = { parse, parseInline, render, toPlain };
  root.AsterMarkdown = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
