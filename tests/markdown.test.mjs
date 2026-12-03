import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MD = require('../src/js/markdown.js');

// DOM mínimo, sem innerHTML: se render() tentasse usar innerHTML, o texto não apareceria.
function fakeDocument() {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const node = (tag) => ({
    tag,
    attrs: {},
    children: [],
    className: '',
    textContent: '',
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
  });
  const html = (n) => {
    if (n.text !== undefined) return esc(n.text);
    const inner = n.textContent ? esc(n.textContent) : n.children.map(html).join('');
    if (!n.tag) return inner;
    const attrs = Object.entries({ ...(n.className ? { class: n.className } : {}), ...n.attrs })
      .map(([k, v]) => ` ${k}="${esc(v)}"`)
      .join('');
    return n.tag === 'br' ? '<br>' : `<${n.tag}${attrs}>${inner}</${n.tag}>`;
  };
  return {
    createElement: node,
    createTextNode: (text) => ({ text }),
    createDocumentFragment: () => node(null),
    html,
  };
}

const renderHtml = (text) => {
  const doc = fakeDocument();
  return doc.html(MD.render(text, doc));
};

test('negrito, itálico, riscado e código', () => {
  assert.equal(
    renderHtml('Isso é **forte**, *leve*, _também_, ~~velho~~ e `cmd /c`.'),
    '<p>Isso é <strong>forte</strong>, <em>leve</em>, <em>também</em>, <del>velho</del> e <code>cmd /c</code>.</p>'
  );
  assert.equal(renderHtml('**negrito com *itálico* dentro**'), '<p><strong>negrito com <em>itálico</em> dentro</strong></p>');
});

test('não confunde asterisco e sublinhado soltos com marcação', () => {
  assert.equal(renderHtml('2 * 3 * 4 = 24'), '<p>2 * 3 * 4 = 24</p>');
  assert.equal(renderHtml('arquivo meu_arquivo_final.txt'), '<p>arquivo meu_arquivo_final.txt</p>');
  assert.equal(renderHtml('nota 5*'), '<p>nota 5*</p>');
});

test('marcação ainda sem fechar (streaming) aparece como texto', () => {
  assert.equal(renderHtml('Olha só **isso aqui'), '<p>Olha só **isso aqui</p>');
  assert.equal(renderHtml('```js\nconst a = 1;'), '<pre><code>const a = 1;</code></pre>');
});

test('listas, títulos, quebras de linha e parágrafos', () => {
  assert.equal(
    renderHtml('# Resumo\nlinha 1\nlinha 2\n\n- um\n- **dois**\n\n3. três\n4. quatro'),
    '<p class="md-h">Resumo</p><p>linha 1<br>linha 2</p><ul><li>um</li><li><strong>dois</strong></li></ul>' +
      '<ol start="3"><li>três</li><li>quatro</li></ol>'
  );
  assert.equal(renderHtml('* item\n* outro'), '<ul><li>item</li><li>outro</li></ul>');
});

test('links viram <a> sem href e só aceitam http/https', () => {
  assert.equal(
    renderHtml('Veja [o site](https://exemplo.com/a_b) ou https://outro.com/x.'),
    '<p>Veja <a class="md-link" data-href="https://exemplo.com/a_b" title="https://exemplo.com/a_b">o site</a> ou ' +
      '<a class="md-link" data-href="https://outro.com/x" title="https://outro.com/x">https://outro.com/x</a>.</p>'
  );
  assert.equal(renderHtml('[clique](javascript:alert(1))'), '<p>[clique](javascript:alert(1))</p>');
});

test('HTML vindo da IA continua sendo texto', () => {
  assert.equal(
    renderHtml('<img src=x onerror=alert(1)> **<b>oi</b>**'),
    '<p>&lt;img src=x onerror=alert(1)&gt; <strong>&lt;b&gt;oi&lt;/b&gt;</strong></p>'
  );
});

test('texto para a voz: sem marcação, sem URL e com pausas nas listas', () => {
  assert.equal(
    MD.toPlain('**Claro!** Passos:\n- abrir o *app*\n- clicar em [Salvar](https://x.com)\n\nMais em https://docs.x.com/a.'),
    'Claro! Passos: abrir o app. clicar em Salvar. Mais em o link.'
  );
  assert.equal(MD.toPlain('Trecho cortado **no meio'), 'Trecho cortado no meio');
  assert.equal(MD.toPlain('Já tem ponto: fim!'), 'Já tem ponto: fim!');
});
