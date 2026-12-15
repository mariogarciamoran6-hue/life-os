/**
 * Evolución: resúmenes por periodo y respuestas a preguntas frecuentes calculadas SOLO con
 * datos reales del dispositivo. Si no hay datos suficientes, se dice.
 */
import type { Goal, Habit, HabitLog, JournalEntry, PillarId, Task } from '../db/types';
import { normalize } from './classify';
import { addDays, addMonths, diffDays, fmtMonth, fmtShort, monthKey, startOfWeek, today } from './dates';
import { habitCompliance } from './metrics';
import { PILLAR_MAP, PILLARS } from './pillars';

export type PeriodKind = 'semana' | 'mes' | 'año';

export interface Range {
  from: string;
  to: string;
  label: string;
}

export function periodRange(kind: PeriodKind, ref = today()): Range {
  if (kind === 'semana') {
    const from = startOfWeek(ref);
    return { from, to: addDays(from, 6), label: `Semana del ${fmtShort(from)}` };
  }
  if (kind === 'mes') {
    const from = `${monthKey(ref)}-01`;
    return { from, to: addDays(addMonths(from, 1), -1), label: fmtMonth(from) };
  }
  const y = ref.slice(0, 4);
  return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Año ${y}` };
}

export function previousRange(kind: PeriodKind, r: Range): Range {
  if (kind === 'semana') return periodRange(kind, addDays(r.from, -1));
  if (kind === 'mes') return periodRange(kind, addDays(r.from, -1));
  return periodRange(kind, addDays(r.from, -1));
}

export interface Data {
  journal: JournalEntry[];
  goals: Goal[];
  tasks: Task[];
  habits: Habit[];
  logs: HabitLog[];
}

const inR = (d: string | undefined, r: Range) => !!d && d >= r.from && d <= r.to;
const dayOf = (iso: string | undefined) => (iso ? iso.slice(0, 10) : undefined);

/** Progreso de un objetivo en una fecha según su historial (último valor registrado). */
function progressAt(g: Goal, day: string): number | null {
  const h = g.history.filter((x) => x.date.slice(0, 10) <= day);
  return h.length ? h[h.length - 1].progress : null;
}

const STOP = new Set('de la el en y a que con por para los las un una me he ha mi mis lo al del se no mas muy pero como hoy todo esto ese esa porque cuando tambien hay sido estado tengo tiene hacer hecho'.split(' '));

/** Temas que se repiten en «aspectos a mejorar» de días distintos (palabras significativas). */
export function recurringThemes(entries: JournalEntry[], min = 2): { word: string; days: number; examples: string[] }[] {
  const map = new Map<string, { days: Set<string>; examples: string[] }>();
  for (const e of entries) {
    for (const it of e.analysis?.improvements ?? []) {
      const ws = new Set(
        normalize(it.text)
          .replace(/[^a-z0-9ñ ]/g, ' ')
          .split(' ')
          .filter((w) => w.length > 3 && !STOP.has(w)),
      );
      for (const w of ws) {
        const m = map.get(w) ?? { days: new Set(), examples: [] };
        if (!m.days.has(e.date) && m.examples.length < 3) m.examples.push(it.text);
        m.days.add(e.date);
        map.set(w, m);
      }
    }
  }
  return [...map.entries()]
    .filter(([, v]) => v.days.size >= min)
    .map(([word, v]) => ({ word, days: v.days.size, examples: v.examples }))
    .sort((a, b) => b.days - a.days)
    .slice(0, 5);
}

export interface Report {
  range: Range;
  diaryDays: number;
  totalDays: number;
  pillarMentions: { pillar: PillarId; count: number; prev: number }[];
  achievements: { text: string; date: string }[];
  learnings: { text: string; date: string }[];
  themes: ReturnType<typeof recurringThemes>;
  tasksDone: number;
  tasksDonePrev: number;
  habitRate: number | null;
  habitRatePrev: number | null;
  goalChanges: { goal: Goal; from: number; to: number }[];
  goalsCompleted: Goal[];
  stalled: { goal: Goal; days: number }[];
  enoughData: boolean;
}

export function buildReport(kind: PeriodKind, d: Data, ref = today()): Report {
  const range = periodRange(kind, ref);
  const prev = previousRange(kind, range);
  const end = range.to < today() ? range.to : today();
  const saved = d.journal.filter((e) => e.status === 'guardada');
  const cur = saved.filter((e) => inR(e.date, range));
  const old = saved.filter((e) => inR(e.date, prev));
  const count = (list: JournalEntry[], p: PillarId) => list.filter((e) => e.pillars.includes(p)).length;
  const pillarMentions = PILLARS.map((p) => ({ pillar: p.id, count: count(cur, p.id), prev: count(old, p.id) })).sort((a, b) => b.count - a.count);
  const habits = d.habits.filter((h) => !h.archived);
  const hc = habitCompliance(habits, d.logs, range.from, end);
  const hp = habitCompliance(habits, d.logs, prev.from, prev.to);
  const goalChanges = d.goals
    .map((g) => ({ goal: g, from: progressAt(g, addDays(range.from, -1)) ?? 0, to: progressAt(g, end) ?? 0 }))
    .filter((x) => x.to !== x.from && x.goal.history.some((h) => inR(dayOf(h.date), range)))
    .sort((a, b) => b.to - b.from - (a.to - a.from));
  const goalsCompleted = d.goals.filter((g) => g.status === 'completado' && g.history.some((h) => inR(dayOf(h.date), range) && /completado/i.test(h.note ?? '')));
  const tasksDone = d.tasks.filter((t) => t.done && inR(dayOf(t.doneAt), range)).length;
  const tasksDonePrev = d.tasks.filter((t) => t.done && inR(dayOf(t.doneAt), prev)).length;
  const flat = (key: 'achievements' | 'learnings') => cur.flatMap((e) => (e.analysis?.[key] ?? []).map((x) => ({ text: x.text, date: e.date }))).sort((a, b) => b.date.localeCompare(a.date));
  const totalDays = diffDays(range.from, end) + 1;
  return {
    range,
    diaryDays: new Set(cur.map((e) => e.date)).size,
    totalDays: Math.max(0, totalDays),
    pillarMentions,
    achievements: flat('achievements'),
    learnings: flat('learnings'),
    themes: recurringThemes(cur),
    tasksDone,
    tasksDonePrev,
    habitRate: hc.rate,
    habitRatePrev: hp.rate,
    goalChanges,
    goalsCompleted,
    stalled: stalledGoals(d.goals),
    enoughData: cur.length + tasksDone + goalChanges.length + hc.done > 0,
  };
}

/** Objetivos activos sin ningún avance registrado en las últimas `weeks` semanas. */
export function stalledGoals(goals: Goal[], weeks = 3, ref = today()): { goal: Goal; days: number }[] {
  const limit = addDays(ref, -weeks * 7);
  return goals
    .filter((g) => g.status === 'activo' && !g.demo)
    .map((g) => {
      const last = [...g.history].reverse().find((h) => h.progress > 0 || h.note)?.date.slice(0, 10) ?? g.createdAt.slice(0, 10);
      return { goal: g, last };
    })
    .filter((x) => x.last < limit)
    .map((x) => ({ goal: x.goal, days: diffDays(x.last, ref) }))
    .sort((a, b) => b.days - a.days);
}

// ---------------------------------------------------------------------------
// Preguntas frecuentes (respuestas deterministas)
// ---------------------------------------------------------------------------

export const QUESTIONS = [
  { id: 'mejorado', q: '¿Qué he mejorado durante el último mes?' },
  { id: 'estancados', q: '¿Qué objetivos llevo varias semanas sin avanzar?' },
  { id: 'logros', q: '¿Cuáles han sido mis principales logros este año?' },
  { id: 'priorizar', q: '¿Qué debería priorizar la próxima semana?' },
] as const;

export type QuestionId = (typeof QUESTIONS)[number]['id'];

export interface Answer {
  lines: string[];
  insufficient: boolean;
}

const NO_DATA = 'Todavía no hay datos suficientes para responder con rigor. Sigue registrando tu diario, tareas, hábitos y objetivos y vuelve a preguntar.';

export function answer(id: QuestionId, d: Data, ref = today()): Answer {
  const lines: string[] = [];
  if (id === 'mejorado') {
    const r = buildReport('mes', d, addDays(ref, 0));
    // último mes = 30 días hacia atrás: se usan el mes en curso y el anterior como comparación
    for (const g of r.goalChanges.filter((x) => x.to > x.from).slice(0, 5)) lines.push(`Objetivo «${g.goal.title}»: del ${g.from}% al ${g.to}%.`);
    if (r.habitRate !== null && r.habitRatePrev !== null && r.habitRate > r.habitRatePrev) lines.push(`Cumplimiento de hábitos: ${r.habitRatePrev}% el mes anterior → ${r.habitRate}% este mes.`);
    if (r.tasksDone > r.tasksDonePrev && r.tasksDonePrev > 0) lines.push(`Tareas completadas: ${r.tasksDonePrev} el mes anterior → ${r.tasksDone} este mes.`);
    for (const p of r.pillarMentions.filter((x) => x.count > x.prev && x.prev > 0).slice(0, 3)) lines.push(`Has trabajado más ${PILLAR_MAP[p.pillar].short}: aparece en ${p.count} días del diario (antes ${p.prev}).`);
    if (r.learnings.length) lines.push(`Has registrado ${r.learnings.length} aprendizajes en tu diario este mes.`);
    return lines.length ? { lines, insufficient: false } : { lines: [NO_DATA], insufficient: true };
  }
  if (id === 'estancados') {
    const s = stalledGoals(d.goals, 3, ref);
    if (!d.goals.some((g) => g.status === 'activo' && !g.demo)) return { lines: ['No tienes objetivos activos registrados.'], insufficient: true };
    if (!s.length) return { lines: ['Todos tus objetivos activos han tenido algún avance o nota en las últimas 3 semanas.'], insufficient: false };
    return { lines: s.map((x) => `«${x.goal.title}» (${PILLAR_MAP[x.goal.pillar].short}): ${Math.floor(x.days / 7)} semanas sin avances registrados.`), insufficient: false };
  }
  if (id === 'logros') {
    const r = buildReport('año', d, ref);
    for (const g of d.goals.filter((g) => g.status === 'completado' && !g.demo && g.history.some((h) => inR(dayOf(h.date), r.range)))) lines.push(`Objetivo completado: «${g.title}».`);
    for (const a of r.achievements.slice(0, 8)) lines.push(`${fmtShort(a.date)}: ${a.text}`);
    if (r.tasksDone) lines.push(`${r.tasksDone} tareas completadas este año.`);
    return lines.length ? { lines, insufficient: false } : { lines: [NO_DATA], insufficient: true };
  }
  // priorizar
  const nextWeek = addDays(startOfWeek(ref), 7);
  const overdue = d.tasks.filter((t) => !t.done && !t.demo && t.date && t.date < ref);
  const upcoming = d.tasks.filter((t) => !t.done && !t.demo && t.date >= nextWeek && t.date <= addDays(nextWeek, 6));
  const stalled = stalledGoals(d.goals, 3, ref).filter((x) => x.goal.priority === 'alta');
  const month = buildReport('mes', d, ref);
  if (overdue.length) lines.push(`Tienes ${overdue.length} tareas atrasadas, por ejemplo: ${overdue.slice(0, 3).map((t) => `«${t.title}»`).join(', ')}.`);
  for (const s of stalled.slice(0, 3)) lines.push(`Objetivo de prioridad alta sin avances: «${s.goal.title}».`);
  if (upcoming.length) lines.push(`La próxima semana ya tienes ${upcoming.length} tareas planificadas.`);
  for (const t of month.themes.slice(0, 2)) lines.push(`Dificultad que se repite en tu diario (${t.days} días): «${t.examples[0]}».`);
  const mentioned = month.pillarMentions.filter((p) => p.count > 0).length;
  if (month.diaryDays >= 5 && mentioned > 0) {
    const absent = month.pillarMentions.filter((p) => p.count === 0).map((p) => PILLAR_MAP[p.pillar].short);
    if (absent.length && absent.length < 8) lines.push(`Pilares que no aparecen en tu diario este mes: ${absent.join(', ')}. Solo es un dato: valora si alguno te importa ahora.`);
  }
  return lines.length ? { lines: ['Según tus datos:', ...lines], insufficient: false } : { lines: [NO_DATA], insufficient: true };
}

/** Resumen compacto de datos reales para enviar a la IA cuando la persona hace una pregunta libre. */
export function dataForAI(d: Data, ref = today()): string {
  const from = addDays(ref, -365);
  const out: string[] = [`Fecha de hoy: ${ref}`];
  out.push('OBJETIVOS:');
  for (const g of d.goals.filter((g) => !g.demo)) out.push(`- ${g.title} [${g.pillar}] estado=${g.status} progreso=${g.progress}% historial=${g.history.slice(-6).map((h) => `${h.date.slice(0, 10)}:${h.progress}%${h.note ? `(${h.note})` : ''}`).join(', ')}`);
  out.push('TAREAS (últimos 60 días y pendientes):');
  for (const t of d.tasks.filter((t) => !t.demo && (!t.done || (t.doneAt ?? '') >= addDays(ref, -60))).slice(0, 120)) out.push(`- ${t.title} [${t.pillar}] fecha=${t.date || '-'} ${t.done ? `hecha=${dayOf(t.doneAt)}` : 'pendiente'}`);
  out.push('HÁBITOS:');
  for (const h of d.habits.filter((h) => !h.demo && !h.archived)) {
    const m = habitCompliance([h], d.logs, addDays(ref, -29), ref);
    out.push(`- ${h.name} [${h.pillar}] cumplimiento 30 días=${m.rate ?? '-'}%`);
  }
  out.push('DIARIO (resúmenes):');
  for (const e of d.journal.filter((e) => e.status === 'guardada' && e.date >= from).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 90)) {
    const a = e.analysis;
    out.push(`- ${e.date} «${e.title}» pilares=${e.pillars.join(',')} resumen=${a?.summary ?? ''} logros=${(a?.achievements ?? []).map((x) => x.text).join('; ')} mejoras=${(a?.improvements ?? []).map((x) => x.text).join('; ')} aprendizajes=${(a?.learnings ?? []).map((x) => x.text).join('; ')}`);
  }
  return out.join('\n').slice(0, 40000);
}
