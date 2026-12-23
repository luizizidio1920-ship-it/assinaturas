import { parseMoney, chargesIn, summary, monthGrid, isoOf, validSub, parseBackup } from './core.js';

const KEY = 'assinaturas.v1';
const COLORS = ['#1f9d61', '#d93a2b', '#2563d9', '#7a45d1', '#e07a12', '#d63c86', '#0f8b98', '#2a2b29'];
const $ = id => document.getElementById(id);
const brl = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const today = () => isoOf(new Date());
const local = date => new Date(`${date}T12:00:00`);
const monthName = (y, m) => new Date(y, m, 1).toLocaleDateString('pt-BR', { month: 'long' });
const capital = s => s[0].toUpperCase() + s.slice(1);
const longDate = date => capital(local(date).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }));

/** Cria elementos sem innerHTML, para que nomes digitados nunca virem HTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.filter(c => c != null));
  return node;
}

// ---------- dados ----------
let subs = load();
const now = new Date();
const view = { y: now.getFullYear(), m: now.getMonth() };
let currentDay = today();

function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  try {
    return parseBackup(raw);
  } catch {
    // Guarda uma cópia do que não deu para ler, em vez de sobrescrever.
    localStorage.setItem(`${KEY}.danificado`, raw);
    try { return JSON.parse(raw).subs.filter(validSub); } catch { return []; }
  }
}

const serialize = () => JSON.stringify({ version: 1, subs });

function commit(next) {
  const before = subs;
  subs = next;
  try {
    localStorage.setItem(KEY, serialize());
  } catch {
    subs = before;
    toast('Não foi possível salvar neste aparelho.');
    return false;
  }
  navigator.storage?.persist?.().catch(() => {});
  render();
  return true;
}

// ---------- partes visuais ----------
const segmenter = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
const firstGrapheme = s => [...segmenter.segment(s.trim())][0]?.segment ?? '';

function tile({ name, color, emoji }) {
  const node = el('span', { className: 'tile', textContent: emoji || firstGrapheme(name).toUpperCase() || '?' });
  node.setAttribute('aria-hidden', 'true');
  node.style.background = color;
  node.style.color = '#fff';
  return node;
}

function item(sub, detail, off, onclick) {
  return el('li', {}, el('button', { className: `item${off ? ' off' : ''}`, onclick },
    tile(sub),
    el('span', { className: 'who' }, el('b', { textContent: sub.name }), el('small', { textContent: detail })),
    el('span', { className: 'price', textContent: brl(sub.cents) })));
}

function icon(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}

function dayCell(cell, charges) {
  if (!cell.inMonth) return el('span', { className: 'day out', textContent: cell.day });
  const [first] = charges;
  const isToday = cell.date === currentDay;
  const label = `${longDate(cell.date)}${isToday ? ', hoje' : ''}${charges.map(c => `, ${c.sub.name} ${brl(c.sub.cents)}`).join('')}`;
  const content = first
    ? el('span', { className: 'pin' }, tile(first.sub),
      el('span', { className: 'badge', textContent: `${first.paid ? '✓ ' : ''}${cell.day}` }),
      charges.length > 1 ? el('span', { className: 'more', textContent: charges.length }) : null)
    : el('span', { className: 'num', textContent: cell.day });
  return el('button', { className: `day${isToday ? ' today' : ''}`, 'aria-label': label, onclick: () => openDay(cell.date) }, content);
}

function leaf(y, m) {
  const charges = chargesIn(subs, y, m, currentDay);
  const front = el('div', { className: 'face front' },
    el('div', { className: 'month' },
      el('button', { className: 'month-name', title: 'Voltar para hoje', onclick: goToday },
        `${capital(monthName(y, m))} `, el('span', { textContent: y })),
      el('div', { className: 'bar' },
        el('button', { className: 'round', 'aria-label': 'Mês anterior', onclick: () => move(-1) }, icon('M14 6l-6 6 6 6')),
        el('button', { className: 'round', 'aria-label': 'Próximo mês', onclick: () => move(1) }, icon('M10 6l6 6-6 6')))),
    el('div', { className: 'week', 'aria-hidden': 'true' },
      ...['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(d => el('span', { textContent: d }))),
    el('div', { className: 'days' },
      ...monthGrid(y, m).map(c => dayCell(c, c.inMonth ? charges.filter(x => x.date === c.date) : []))));
  return el('div', { className: 'leaf' }, front, el('div', { className: 'face back' }));
}

// ---------- tela ----------
let shownTotal = null;
let totalFrame = 0;
let totalTimer = 0;

function setTotal(cents) {
  cancelAnimationFrame(totalFrame);
  clearTimeout(totalTimer);
  const from = shownTotal;
  const finish = () => {
    cancelAnimationFrame(totalFrame);
    shownTotal = cents;
    $('total').textContent = brl(cents);
  };
  if (from === null || from === cents || reduced.matches || document.hidden) return finish();
  totalTimer = setTimeout(finish, 600); // garantia, caso o sistema pause a animação
  const start = performance.now();
  const step = t => {
    const p = Math.min(1, Math.max(0, (t - start) / 450));
    shownTotal = Math.round(from + (cents - from) * (1 - (1 - p) ** 3));
    $('total').textContent = brl(shownTotal);
    if (p < 1) totalFrame = requestAnimationFrame(step);
  };
  totalFrame = requestAnimationFrame(step);
}

const isCurrent = () => currentDay.startsWith(isoOf(new Date(view.y, view.m, 1)).slice(0, 7));

function renderInfo() {
  const charges = chargesIn(subs, view.y, view.m, currentDay);
  const current = isCurrent();
  setTotal(summary(charges, current));
  $('total-label').textContent = current ? 'Restante este mês' : `Total em ${monthName(view.y, view.m)}`;
  $('list-title').textContent = current ? 'Próximas' : 'Cobranças';

  const byValue = $('sort').value === 'value';
  const sorted = [...charges].sort((a, b) =>
    (current ? a.paid - b.paid : 0) || (byValue ? b.sub.cents - a.sub.cents : 0) || a.day - b.day);
  const rows = sorted.map(c => item(c.sub,
    c.date === currentDay ? 'Hoje' : current && c.paid ? `Paga em ${c.day} de ${monthName(view.y, view.m)}` : longDate(c.date),
    current && c.paid, () => openForm(c.sub)));
  if (!subs.length) {
    rows.push(el('li', { className: 'empty' }, 'Cadastre uma assinatura e ela aparece no dia da cobrança.',
      el('button', { className: 'wide', onclick: () => openForm() }, 'Adicionar assinatura')));
  } else if (!rows.length) {
    rows.push(el('li', { className: 'empty', textContent: 'Nenhuma cobrança neste mês.' }));
  }
  $('list').replaceChildren(...rows);
}

let running = [];
function settle() {
  running.forEach(a => a.cancel());
  running = [];
  const pages = $('pages');
  pages.replaceChildren(leaf(view.y, view.m));
}

function render() {
  settle();
  renderInfo();
  if ($('all-sheet').open) renderAll();
}

/** Avançar: a folha atual sobe por cima das argolas. Voltar: a anterior desce. */
function show(y, m) {
  const dir = Math.sign((y * 12 + m) - (view.y * 12 + view.m));
  if (!dir) return;
  settle();
  const old = $('pages').firstChild;
  view.y = y;
  view.m = m;
  const fresh = leaf(y, m);
  if (reduced.matches || document.hidden) {
    $('pages').replaceChildren(fresh);
    renderInfo();
    return;
  }
  const flying = dir > 0 ? old : fresh;
  $('pages').replaceChildren(...(dir > 0 ? [fresh, old] : [old, fresh]));
  old.inert = true;
  const opts = { duration: 720, easing: 'cubic-bezier(.45, .05, .25, 1)', fill: 'both', direction: dir > 0 ? 'normal' : 'reverse' };
  const turn = flying.animate([
    { transform: 'translateZ(1px) rotateX(0deg)' },
    { transform: 'translateZ(1px) rotateX(168deg)' },
  ], opts);
  const fade = flying.querySelector('.back').animate(
    [{ opacity: 1 }, { opacity: 1, offset: .72 }, { opacity: 0 }], opts);
  running = [turn, fade];
  const done = () => {
    if (running[0] !== turn) return; // outra virada já começou
    old.remove();
    running.forEach(a => a.cancel());
    running = [];
  };
  turn.onfinish = done;
  setTimeout(done, 1000); // garantia, caso o sistema pause a animação
  renderInfo();
}

function move(delta) {
  const d = new Date(view.y, view.m + delta, 1);
  show(d.getFullYear(), d.getMonth());
}
function goToday() {
  const d = new Date();
  show(d.getFullYear(), d.getMonth());
}

// ---------- painéis ----------
document.querySelectorAll('dialog').forEach(d => {
  d.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) d.close();
    const box = d.getBoundingClientRect();
    if (e.target === d && e.clientY > 0 && e.clientY < box.top) d.close();
  });
});

let toastTimer;
function toast(text) {
  const t = $('toast');
  clearTimeout(toastTimer);
  t.textContent = text;
  if (t.matches(':popover-open')) t.hidePopover();
  t.showPopover();
  toastTimer = setTimeout(() => t.hidePopover(), 3500);
}

function openDay(date) {
  const [y, m] = date.split('-').map(Number);
  const charges = chargesIn(subs, y, m - 1, currentDay).filter(c => c.date === date);
  $('day-title').textContent = longDate(date);
  $('day-list').replaceChildren(...(charges.length
    ? charges.map(c => item(c.sub, c.paid ? 'Paga' : c.sub.freq === 'yearly' ? 'Anual' : 'Mensal', false, () => {
      $('day-sheet').close();
      openForm(c.sub);
    }))
    : [el('li', { className: 'empty', textContent: 'Nenhuma cobrança neste dia.' })]));
  $('day-add').onclick = () => { $('day-sheet').close(); openForm(null, date); };
  $('day-sheet').showModal();
}

function renderAll() {
  const sorted = [...subs].sort((a, b) => a.paused - b.paused || a.name.localeCompare(b.name, 'pt-BR'));
  $('all-list').replaceChildren(...(sorted.length
    ? sorted.map(s => item(s, `${s.freq === 'yearly' ? 'Anual' : 'Mensal'}${s.paused ? ', pausada' : ''}`, s.paused, () => {
      $('all-sheet').close();
      openForm(s);
    }))
    : [el('li', { className: 'empty', textContent: 'Nenhuma assinatura cadastrada.' })]));
}

const form = $('form');
const field = name => form.elements[name];
let editing = null;

$('colors').append(...COLORS.map((c, i) => {
  const input = el('input', { type: 'radio', name: 'color', value: c, 'aria-label': `Cor ${i + 1}` });
  input.style.setProperty('--c', c);
  return input;
}));

function preview() {
  $('preview').replaceChildren(tile({ name: field('name').value, color: field('color').value, emoji: firstGrapheme(field('emoji').value) }));
}

function openForm(sub = null, date = currentDay) {
  editing = sub;
  form.reset();
  $('form-title').textContent = sub ? 'Editar' : 'Nova assinatura';
  $('form-error').textContent = '';
  field('name').value = sub?.name ?? '';
  field('price').value = sub ? (sub.cents / 100).toFixed(2).replace('.', ',') : '';
  field('start').value = sub?.start ?? date;
  field('freq').value = sub?.freq ?? 'monthly';
  field('emoji').value = sub?.emoji ?? '';
  field('color').value = COLORS.includes(sub?.color) ? sub.color : COLORS[subs.length % COLORS.length];
  $('edit-actions').hidden = !sub;
  $('pause').textContent = sub?.paused ? 'Reativar' : 'Pausar';
  $('delete').textContent = 'Excluir';
  delete $('delete').dataset.sure;
  preview();
  $('form-sheet').showModal();
}

form.addEventListener('input', preview);
form.addEventListener('submit', e => {
  e.preventDefault();
  const fail = (name, text) => { $('form-error').textContent = text; field(name).focus(); };
  const name = field('name').value.trim();
  const cents = parseMoney(field('price').value);
  if (!name) return fail('name', 'Digite o nome da assinatura.');
  if (!cents) return fail('price', 'Digite um valor como 21,90.');
  const sub = {
    id: editing?.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    name, cents,
    start: field('start').value,
    freq: field('freq').value,
    color: field('color').value,
    emoji: firstGrapheme(field('emoji').value),
    paused: editing?.paused ?? false,
  };
  if (!validSub(sub)) return fail('start', 'Escolha a data da primeira cobrança.');
  if (commit(editing ? subs.map(s => (s.id === sub.id ? sub : s)) : [...subs, sub])) $('form-sheet').close();
});

$('pause').onclick = () => {
  const paused = !editing.paused;
  if (!commit(subs.map(s => (s.id === editing.id ? { ...s, paused } : s)))) return;
  $('form-sheet').close();
  toast(paused ? 'Pausada. Para reativar, abra o menu no canto superior esquerdo.' : 'Assinatura reativada.');
};

$('delete').onclick = e => {
  if (!e.currentTarget.dataset.sure) {
    e.currentTarget.dataset.sure = '1';
    e.currentTarget.textContent = 'Toque de novo para excluir';
    return;
  }
  if (commit(subs.filter(s => s.id !== editing.id))) $('form-sheet').close();
};

// ---------- backup ----------
let pending = null;
const resetImport = () => { pending = null; $('import').textContent = 'Importar backup'; };

$('export').onclick = async () => {
  const file = new File([serialize()], `assinaturas-${today()}.json`, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  el('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

$('import').onclick = () => {
  if (!pending) return $('file').click();
  const next = pending;
  resetImport();
  if (commit(next)) toast('Backup importado.');
};

$('file').onchange = async e => {
  const [file] = e.target.files;
  if (!file) return;
  try {
    pending = parseBackup(await file.text());
    $('import').textContent = `Substituir tudo pelo backup (${pending.length})`;
  } catch {
    resetImport();
    toast('Este arquivo não é um backup válido. Nada foi alterado.');
  }
  e.target.value = '';
};

// ---------- início ----------
$('open-new').onclick = () => openForm();
$('open-all').onclick = () => { resetImport(); renderAll(); $('all-sheet').showModal(); };
$('sort').onchange = renderInfo;
$('rings').append(...Array.from({ length: 11 }, () => el('i')));

let touch = null;
let swiped = false;
const calendar = $('calendar');
calendar.addEventListener('pointerdown', e => { touch = { x: e.clientX, y: e.clientY }; swiped = false; });
calendar.addEventListener('pointercancel', () => { touch = null; });
calendar.addEventListener('pointerup', e => {
  if (!touch) return;
  const dx = e.clientX - touch.x;
  const dy = e.clientY - touch.y;
  touch = null;
  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = true; move(dx < 0 ? 1 : -1); }
});
// Um deslize não pode também abrir o dia que estava sob o dedo.
calendar.addEventListener('click', e => { if (swiped) { e.stopPropagation(); swiped = false; } }, true);

document.addEventListener('visibilitychange', () => {
  if (document.hidden || currentDay === today()) return;
  const wasCurrent = isCurrent();
  currentDay = today();
  if (wasCurrent) { const d = new Date(); view.y = d.getFullYear(); view.m = d.getMonth(); }
  render();
});

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
