// Aster Companion - lista de seleção no tema do app.
//
// O <select> do Windows abre uma lista branca que destoa do tema escuro. Aqui cada <select>
// ganha um botão + lista próprios, mas o <select> original continua no DOM (escondido) e é a
// fonte da verdade: o código que lê/grava `.value`, troca as <option> ou escuta `change`
// continua igual. A lista é montada a partir das <option> toda vez que abre.
//
// Script clássico: expõe window.AsterSelect.
(function (root) {
  'use strict';

  const CHEVRON =
    '<svg class="ns-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  let openState = null; // { select, trigger, list, active }
  let uid = 0;

  function selectedText(select) {
    const opt = select.options[select.selectedIndex];
    return opt ? opt.textContent : '';
  }

  function refresh(select, trigger) {
    const label = trigger.querySelector('.ns-label');
    const text = selectedText(select);
    label.textContent = text || '—';
    label.classList.toggle('ns-empty', !text);
    trigger.title = text;
    trigger.disabled = select.disabled;
  }

  // Valor definido por código (`select.value = x`) não dispara evento: intercepta no próprio elemento.
  function watchProgrammaticChanges(select, onChange) {
    for (const prop of ['value', 'selectedIndex']) {
      const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
      Object.defineProperty(select, prop, {
        configurable: true,
        get() { return desc.get.call(this); },
        set(v) { desc.set.call(this, v); onChange(); },
      });
    }
    new MutationObserver(onChange).observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'selected', 'label'],
    });
    select.addEventListener('change', onChange);
  }

  function close(focusTrigger = false) {
    if (!openState) return;
    const { trigger, list } = openState;
    list.remove();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.classList.remove('open');
    openState = null;
    if (focusTrigger) trigger.focus();
  }

  function setActive(idx) {
    if (!openState) return;
    const items = openState.list.querySelectorAll('.ns-option:not(.disabled)');
    if (!items.length) return;
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    items.forEach((el, i) => el.classList.toggle('active', i === clamped));
    openState.active = clamped;
    items[clamped].scrollIntoView({ block: 'nearest' });
    openState.trigger.setAttribute('aria-activedescendant', items[clamped].id);
  }

  function choose(select, value) {
    if (select.value !== value) {
      select.value = value;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    close(true);
  }

  function position(trigger, list) {
    const r = trigger.getBoundingClientRect();
    const margin = 6;
    const below = window.innerHeight - r.bottom - margin;
    const above = r.top - margin;
    const want = Math.min(list.scrollHeight, 280);
    const openUp = below < Math.min(want, 160) && above > below;
    list.style.minWidth = `${Math.round(r.width)}px`;
    list.style.left = `${Math.round(Math.min(r.left, window.innerWidth - Math.max(r.width, list.offsetWidth) - margin))}px`;
    list.style.maxHeight = `${Math.round(Math.max(120, Math.min(280, openUp ? above : below)))}px`;
    if (openUp) {
      list.style.top = '';
      list.style.bottom = `${Math.round(window.innerHeight - r.top + 4)}px`;
    } else {
      list.style.bottom = '';
      list.style.top = `${Math.round(r.bottom + 4)}px`;
    }
  }

  function open(select, trigger) {
    if (select.disabled) return;
    close();
    const list = document.createElement('div');
    list.className = 'ns-list';
    list.setAttribute('role', 'listbox');
    list.id = `${trigger.id}-list`;

    let activeIdx = 0;
    let enabledIdx = 0;
    const addOption = (opt, parent) => {
      const item = document.createElement('div');
      item.className = 'ns-option';
      item.id = `${trigger.id}-opt-${opt.index}`;
      item.setAttribute('role', 'option');
      item.textContent = opt.textContent;
      const selected = opt.index === select.selectedIndex;
      item.setAttribute('aria-selected', String(selected));
      if (selected) item.classList.add('selected');
      if (opt.disabled) {
        item.classList.add('disabled');
      } else {
        if (selected) activeIdx = enabledIdx;
        enabledIdx++;
        item.addEventListener('mousedown', (e) => e.preventDefault()); // mantém o foco no botão
        item.addEventListener('click', () => choose(select, opt.value));
        item.addEventListener('mousemove', () => {
          const items = Array.from(list.querySelectorAll('.ns-option:not(.disabled)'));
          setActive(items.indexOf(item));
        });
      }
      parent.appendChild(item);
    };
    for (const child of select.children) {
      if (child.tagName === 'OPTGROUP') {
        const group = document.createElement('div');
        group.className = 'ns-group';
        group.textContent = child.label;
        list.appendChild(group);
        for (const opt of child.children) addOption(opt, list);
      } else if (child.tagName === 'OPTION') {
        addOption(child, list);
      }
    }
    if (!select.options.length) {
      const empty = document.createElement('div');
      empty.className = 'ns-option disabled';
      empty.textContent = 'Nenhuma opção';
      list.appendChild(empty);
    }

    document.body.appendChild(list);
    position(trigger, list);
    trigger.setAttribute('aria-expanded', 'true');
    trigger.setAttribute('aria-controls', list.id);
    trigger.classList.add('open');
    openState = { select, trigger, list, active: activeIdx };
    setActive(activeIdx);
  }

  function enhance(select) {
    if (select.dataset.nsEnhanced) return;
    select.dataset.nsEnhanced = '1';
    const id = select.id || `ns-${++uid}`;

    const wrap = document.createElement('span');
    wrap.className = 'ns';
    // Larguras definidas no próprio <select> (style="width:74px") passam para o componente.
    wrap.style.cssText = select.style.cssText;
    select.style.cssText = '';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'ns-trigger';
    trigger.id = `${id}-ns`;
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = `<span class="ns-label"></span>${CHEVRON}`;
    if (select.title) trigger.dataset.hint = select.title;

    select.classList.add('ns-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    select.parentNode.insertBefore(wrap, select);
    wrap.append(trigger, select);

    const sync = () => refresh(select, trigger);
    watchProgrammaticChanges(select, sync);
    sync();

    // <label for="x"> passa a focar o botão novo.
    if (select.id) {
      document.querySelectorAll(`label[for="${CSS.escape(select.id)}"]`).forEach((label) => {
        label.addEventListener('click', (e) => {
          e.preventDefault();
          trigger.focus();
        });
      });
    }

    trigger.addEventListener('click', () => {
      if (openState?.trigger === trigger) close();
      else open(select, trigger);
    });
    trigger.addEventListener('keydown', (e) => {
      const isOpen = openState?.trigger === trigger;
      if (!isOpen) {
        if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
          e.preventDefault();
          open(select, trigger);
        }
        return;
      }
      const items = openState.list.querySelectorAll('.ns-option:not(.disabled)');
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive(openState.active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(openState.active - 1); }
      else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
      else if (e.key === 'End') { e.preventDefault(); setActive(items.length - 1); }
      else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const item = items[openState.active];
        if (item) item.click();
      } else if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'Tab') { close(); }
      else if (e.key.length === 1) {
        // Digitar uma letra pula para a primeira opção que começa com ela.
        const key = e.key.toLowerCase();
        const idx = Array.from(items).findIndex((el) => el.textContent.trim().toLowerCase().startsWith(key));
        if (idx >= 0) setActive(idx);
      }
    });
  }

  function enhanceAll(scope = document) {
    scope.querySelectorAll('select:not([multiple]):not([size])').forEach(enhance);
  }

  // Fecha ao clicar fora, rolar a página (a lista é fixa na tela) ou redimensionar.
  document.addEventListener('mousedown', (e) => {
    if (openState && !openState.list.contains(e.target) && !openState.trigger.contains(e.target)) close();
  }, true);
  document.addEventListener('scroll', (e) => {
    if (openState && !openState.list.contains(e.target)) close();
  }, true);
  window.addEventListener('resize', () => close());
  window.addEventListener('blur', () => close());

  root.AsterSelect = { enhance, enhanceAll };
})(window);
