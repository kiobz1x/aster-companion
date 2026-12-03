import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../src/js/pending-actions.js');

test('extrai WhatsApp e Discord do texto da IA', () => {
  const acts = P.extractOutboundActions(
    '[MOOD: smug] Bora! [WPP: Mãe | chego às 19h] e [DISCORD_DM: joao.dev | gg wp]'
  );
  assert.deepEqual(acts, [
    { kind: 'whatsapp', target: 'Mãe', message: 'chego às 19h' },
    { kind: 'discord', target: 'joao.dev', message: 'gg wp' },
  ]);
});

test('ignora tags incompletas e texto sem tags', () => {
  assert.deepEqual(P.extractOutboundActions('[WPP: só contato]'), []);
  assert.deepEqual(P.extractOutboundActions('[WPP:  | msg]'), []);
  assert.deepEqual(P.extractOutboundActions('oi tudo bem'), []);
  assert.deepEqual(P.extractOutboundActions(undefined), []);
});

test('"sim" confirma e esvazia a pendência', () => {
  const store = P.createPendingStore();
  const acts = [{ kind: 'whatsapp', target: 'Ana', message: 'oi' }];
  store.set(acts);
  for (const yes of ['sim', 'Sim!', 'pode mandar', 'ok']) {
    store.set(acts);
    assert.deepEqual(store.resolve(yes), { decision: 'yes', actions: acts }, yes);
    assert.equal(store.peek(), null);
  }
});

test('"não" cancela', () => {
  const store = P.createPendingStore();
  for (const no of ['não', 'nao', 'Cancela', 'esquece.']) {
    store.set([{ kind: 'discord', target: 'x', message: 'y' }]);
    assert.equal(store.resolve(no).decision, 'no', no);
  }
});

test('qualquer outra mensagem descarta (não envia por engano)', () => {
  const store = P.createPendingStore();
  store.set([{ kind: 'whatsapp', target: 'Ana', message: 'oi' }]);
  assert.equal(store.resolve('sim, mas antes abre o spotify').decision, 'dropped');
  // e um "sim" depois disso não envia mais nada
  assert.equal(store.resolve('sim').decision, 'none');
});

test('pendência expira depois do TTL', () => {
  let t = 1_000;
  const store = P.createPendingStore(() => t);
  store.set([{ kind: 'whatsapp', target: 'Ana', message: 'oi' }]);
  t += P.TTL_MS + 1;
  assert.equal(store.peek(), null);
  assert.equal(store.resolve('sim').decision, 'none');
});

test('sem pendência, "sim" não faz nada', () => {
  assert.equal(P.createPendingStore().resolve('sim').decision, 'none');
});

test('prompt de confirmação descreve destino e mensagem', () => {
  const txt = P.confirmationPrompt([{ kind: 'whatsapp', target: 'Ana', message: 'oi' }]);
  assert.match(txt, /mandar "oi" pra Ana no WhatsApp/);
  assert.match(txt, /"sim"/);
});
