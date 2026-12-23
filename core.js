// Regras de cobrança. Sem DOM: tudo aqui é testado em tests/core.test.mjs.

const pad = n => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
export const isoOf = date => iso(date.getFullYear(), date.getMonth(), date.getDate());
const lastDay = (y, m) => new Date(y, m + 1, 0).getDate();

/** "1.234,56", "12.90" ou "12,9" -> centavos. Inválido ou zero -> null. */
export function parseMoney(text) {
  const t = String(text).replace(/R\$|\s/g, '');
  let n;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) n = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d+([.,]\d{1,2})?$/.test(t)) n = t.replace(',', '.');
  else return null;
  const cents = Math.round(Number(n) * 100);
  return cents > 0 && Number.isSafeInteger(cents) ? cents : null;
}

/** Dia da cobrança no mês (0 a 11), ou null se não houver. */
export function chargeDay(sub, year, month) {
  const [y, m, d] = sub.start.split('-').map(Number);
  const startMonth = m - 1;
  if (year * 12 + month < y * 12 + startMonth) return null;
  if (sub.freq === 'yearly' && month !== startMonth) return null;
  return Math.min(d, lastDay(year, month));
}

export function chargesIn(subs, year, month, today) {
  return subs
    .filter(s => !s.paused)
    .map(sub => ({ sub, day: chargeDay(sub, year, month) }))
    .filter(c => c.day !== null)
    .map(c => {
      const date = iso(year, month, c.day);
      return { ...c, date, paid: date < today };
    })
    .sort((a, b) => a.day - b.day || a.sub.name.localeCompare(b.sub.name, 'pt-BR'));
}

/** Mês atual: só o que falta pagar. Outros meses: total. */
export function summary(charges, isCurrent) {
  return charges.reduce((sum, c) => sum + (isCurrent && c.paid ? 0 : c.sub.cents), 0);
}

/** Semanas completas, de segunda a domingo. */
export function monthGrid(year, month) {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells = Math.ceil((lead + lastDay(year, month)) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => {
    const d = new Date(year, month, 1 - lead + i);
    return { date: isoOf(d), day: d.getDate(), inMonth: d.getMonth() === month };
  });
}

function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m - 1);
}

export function validSub(s) {
  return !!s && typeof s === 'object'
    && typeof s.id === 'string' && s.id !== ''
    && typeof s.name === 'string' && s.name.trim() !== ''
    && Number.isSafeInteger(s.cents) && s.cents > 0
    && validDate(s.start)
    && (s.freq === 'monthly' || s.freq === 'yearly')
    && /^#[0-9a-f]{6}$/i.test(s.color)
    && typeof s.emoji === 'string'
    && typeof s.paused === 'boolean';
}

export function parseBackup(text) {
  const subs = JSON.parse(text)?.subs;
  if (!Array.isArray(subs) || !subs.every(validSub)) throw new Error('Backup inválido');
  if (new Set(subs.map(s => s.id)).size !== subs.length) throw new Error('Backup com itens repetidos');
  return subs;
}
