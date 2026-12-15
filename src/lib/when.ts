/**
 * Interpreta expresiones de tiempo en español («hoy», «mañana», «este mes», «dentro de cuatro meses»,
 * «el lunes», «el 20 de enero», «a las 5 de la tarde»). Si no entiende algo, devuelve null: nunca inventa.
 */
import { normalize } from './classify';
import { addDays, addMonths, startOfWeek, today as todayKey, toKey } from './dates';

const NUM: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30 };
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEKDAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM[s]);
const lastDayOfMonth = (k: string) => addDays(addMonths(`${k.slice(0, 7)}-01`, 1), -1);

export function parseWhen(expr: string, ref = todayKey()): string | null {
  const t = normalize(expr);
  if (!t) return null;
  if (/\bpasado manana\b/.test(t)) return addDays(ref, 2);
  if (/\b(hoy|esta (manana|tarde|noche))\b/.test(t)) return ref;
  // «por la mañana» / «de la mañana» es una franja del día, no «mañana»
  if (/\bmanana\b/.test(t.replace(/\b(por|de) la manana\b/g, ''))) return addDays(ref, 1);
  let m = t.match(/\b(?:dentro de|en)\s+(\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta)\s+(dias?|semanas?|mes(?:es)?|anos?)\b/);
  if (m) {
    const n = num(m[1]);
    if (!n) return null;
    if (m[2].startsWith('dia')) return addDays(ref, n);
    if (m[2].startsWith('semana')) return addDays(ref, n * 7);
    if (m[2].startsWith('mes')) return addMonths(ref, n);
    return addMonths(ref, n * 12);
  }
  if (/\b(esta semana|antes del? (fin|final) de semana|este fin de semana)\b/.test(t)) return addDays(startOfWeek(ref), 6);
  if (/\b(la semana que viene|la proxima semana|semana proxima)\b/.test(t)) return addDays(startOfWeek(ref), 13);
  if (/\b(este mes|antes de (fin|final) de mes|a (fin|final)(es)? de mes)\b/.test(t)) return lastDayOfMonth(ref);
  if (/\b(el mes que viene|el proximo mes|mes proximo)\b/.test(t)) return lastDayOfMonth(addMonths(ref, 1));
  if (/\b(este ano|antes de (fin|final) de ano|a (fin|final)(es)? de ano)\b/.test(t)) return `${ref.slice(0, 4)}-12-31`;
  m = t.match(/\b(?:el\s+)?(?:dia\s+)?(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:\s+de\s+(\d{4}))?/);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTHS.indexOf(m[2]);
    let y = m[3] ? Number(m[3]) : Number(ref.slice(0, 4));
    let k = toKey(new Date(y, mo, d));
    if (new Date(y, mo, d).getMonth() !== mo) return null;
    if (!m[3] && k < ref) k = toKey(new Date(++y, mo, d));
    return k;
  }
  m = t.match(/\bel dia (\d{1,2})\b/);
  if (m) {
    const d = Number(m[1]);
    const [y, mo] = ref.split('-').map(Number);
    let k = toKey(new Date(y, mo - 1, d));
    if (k < ref) k = toKey(new Date(y, mo, d));
    return d >= 1 && d <= 31 ? k : null;
  }
  m = t.match(/\b(?:el|este|el proximo|el siguiente)\s+(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/);
  if (m) {
    const target = WEEKDAYS.indexOf(m[1]);
    for (let i = 1; i <= 7; i++) {
      const k = addDays(ref, i);
      const wd = (new Date(`${k}T12:00:00`).getDay() + 6) % 7;
      if (wd === target) return k;
    }
  }
  return null;
}

/** «a las 12», «a las 12:30», «a las 5 de la tarde», «a mediodía» → HH:mm. */
export function parseTime(expr: string): string | null {
  const t = normalize(expr);
  if (/\bmediodia\b/.test(t)) return '12:00';
  const m = t.match(/\ba las? (\d{1,2})(?:[:.h](\d{2}))?(?:\s*(?:y (media|cuarto)))?(?:\s+de la (manana|tarde|noche))?/);
  if (!m) return null;
  let h = Number(m[1]);
  let mi = m[2] ? Number(m[2]) : m[3] === 'media' ? 30 : m[3] === 'cuarto' ? 15 : 0;
  if ((m[4] === 'tarde' || m[4] === 'noche') && h < 12) h += 12;
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}
