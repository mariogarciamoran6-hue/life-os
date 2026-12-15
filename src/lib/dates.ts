// Utilidades de fechas en hora local. Formato de día: YYYY-MM-DD.

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(k: string): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function today(): string {
  return toKey(new Date());
}

export function addDays(k: string, n: number): string {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function addMonths(k: string, n: number): string {
  const d = fromKey(k);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return toKey(d);
}

/** 0 = lunes ... 6 = domingo */
export function weekday(k: string): number {
  return (fromKey(k).getDay() + 6) % 7;
}

export function startOfWeek(k: string): string {
  return addDays(k, -weekday(k));
}

export function weekDays(k: string): string[] {
  const s = startOfWeek(k);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
}

export function monthKey(k: string): string {
  return k.slice(0, 7);
}

export function monthDays(k: string): string[] {
  const d = fromKey(k);
  const n = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => toKey(new Date(d.getFullYear(), d.getMonth(), i + 1)));
}

/** Cuadrícula de mes empezando en lunes (con días del mes anterior/siguiente). */
export function monthGrid(k: string): string[] {
  const first = `${monthKey(k)}-01`;
  const start = startOfWeek(first);
  const days = monthDays(k);
  const end = addDays(startOfWeek(days[days.length - 1]), 6);
  const out: string[] = [];
  for (let c = start; c <= end; c = addDays(c, 1)) out.push(c);
  return out;
}

/** Semana ISO: YYYY-Www */
export function isoWeek(k: string): string {
  const d = fromKey(k);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${pad(w)}`;
}

export function diffDays(a: string, b: string): number {
  return Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86400000);
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const DAYS_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export function fmtLong(k: string): string {
  const d = fromKey(k);
  return `${DAYS[weekday(k)]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
}

export function fmtShort(k: string): string {
  if (!k) return '';
  const d = fromKey(k);
  const y = d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}${y}`;
}

export function fmtMonth(k: string): string {
  const d = fromKey(k.length === 7 ? `${k}-01` : k);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtMonthShort(k: string): string {
  const d = fromKey(k.length === 7 ? `${k}-01` : k);
  return MONTHS_SHORT[d.getMonth()];
}

export function relDay(k: string): string {
  const n = diffDays(today(), k);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  if (n > 1 && n < 7) return `En ${n} días`;
  if (n < -1 && n > -7) return `Hace ${-n} días`;
  return fmtShort(k);
}

/** Próxima ocurrencia (>= hoy) de una fecha anual. */
export function nextYearly(k: string, from = today()): string {
  const y = Number(from.slice(0, 4));
  let c = `${y}${k.slice(4)}`;
  if (c < from) c = `${y + 1}${k.slice(4)}`;
  return c;
}

export function lastNMonths(n: number, from = today()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(monthKey(addMonths(`${monthKey(from)}-01`, -i)));
  return out;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 14) return 'Buenos días';
  if (h < 21) return 'Buenas tardes';
  return 'Buenas noches';
}
