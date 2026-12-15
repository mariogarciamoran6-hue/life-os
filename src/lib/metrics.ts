import type { Goal, Habit, HabitLog, PillarId, Task } from '../db/types';
import { addDays, today, weekday } from './dates';
import { PILLARS } from './pillars';

/**
 * Progreso de un objetivo.
 * - manual: el valor que indica el usuario.
 * - auto: media de (subobjetivos) + (tareas completadas / tareas totales), cada uno como un elemento.
 *   Si no hay subobjetivos ni tareas, vale 0.
 * - completado siempre es 100.
 */
export function goalProgress(goal: Goal, goals: Goal[], tasks: Task[], depth = 0): number {
  if (goal.status === 'completado') return 100;
  if (goal.progressMode === 'manual' || depth > 8) return clamp(goal.progress);
  const children = goals.filter((g) => g.parentId === goal.id);
  const linked = tasks.filter((t) => t.goalId === goal.id);
  const parts: number[] = children.map((c) => goalProgress(c, goals, tasks, depth + 1));
  if (linked.length) parts.push((linked.filter((t) => t.done).length / linked.length) * 100);
  if (!parts.length) return 0;
  return Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
}

export const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : 0));

export function isHabitDue(h: Habit, date: string): boolean {
  if (h.archived) return false;
  if (h.createdAt.slice(0, 10) > date) return false;
  return h.days.includes(weekday(date));
}

/** Cumplimiento de hábitos entre dos fechas (inclusive). null si no había ningún hábito programado. */
export function habitCompliance(habits: Habit[], logs: HabitLog[], from: string, to: string): { done: number; due: number; rate: number | null } {
  const set = new Set(logs.filter((l) => l.done).map((l) => l.id));
  let due = 0;
  let done = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const h of habits) {
      if (!isHabitDue(h, d)) continue;
      due++;
      if (set.has(`${h.id}|${d}`)) done++;
    }
  }
  return { done, due, rate: due ? Math.round((done / due) * 100) : null };
}

/** Racha actual de un hábito (días programados consecutivos cumplidos, hasta hoy). */
export function habitStreak(h: Habit, logs: HabitLog[], to = today()): number {
  const set = new Set(logs.filter((l) => l.habitId === h.id && l.done).map((l) => l.date));
  let streak = 0;
  let d = to;
  // si hoy aún no está hecho, no rompe la racha
  if (isHabitDue(h, d) && !set.has(d)) d = addDays(d, -1);
  for (let i = 0; i < 730; i++, d = addDays(d, -1)) {
    if (h.createdAt.slice(0, 10) > d) break;
    if (!h.days.includes(weekday(d))) continue;
    if (set.has(d)) streak++;
    else break;
  }
  return streak;
}

/** Tareas con fecha en el rango: completadas / totales. */
export function taskCompliance(tasks: Task[], from: string, to: string): { done: number; total: number; rate: number | null } {
  const inRange = tasks.filter((t) => t.date && t.date >= from && t.date <= to);
  const done = inRange.filter((t) => t.done).length;
  return { done, total: inRange.length, rate: inRange.length ? Math.round((done / inRange.length) * 100) : null };
}

export interface IndexWeights {
  goals: number;
  habits: number;
  tasks: number;
  pillars: Record<PillarId, number>;
}

export const DEFAULT_WEIGHTS: IndexWeights = {
  goals: 50,
  habits: 25,
  tasks: 25,
  pillars: Object.fromEntries(PILLARS.map((p) => [p.id, 1])) as Record<PillarId, number>,
};

export interface IndexResult {
  value: number | null;
  components: { key: 'goals' | 'habits' | 'tasks'; label: string; value: number | null; weight: number; detail: string }[];
}

/**
 * Índice de progreso general. Es una media ponderada transparente de:
 *  1. Objetivos: progreso medio de los objetivos activos de primer nivel, ponderado por el peso de su pilar.
 *  2. Hábitos: % de hábitos programados cumplidos en los últimos 7 días.
 *  3. Tareas: % de tareas con fecha en los últimos 7 días que están completadas.
 * Los componentes sin datos no cuentan (no se inventan valores).
 */
export function computeIndex(goals: Goal[], tasks: Task[], habits: Habit[], logs: HabitLog[], w: IndexWeights, day = today()): IndexResult {
  const top = goals.filter((g) => g.status === 'activo' && !g.parentId);
  let gSum = 0;
  let gW = 0;
  for (const g of top) {
    const pw = w.pillars[g.pillar] ?? 1;
    gSum += goalProgress(g, goals, tasks) * pw;
    gW += pw;
  }
  const goalsVal = gW ? Math.round(gSum / gW) : null;
  const from = addDays(day, -6);
  const hc = habitCompliance(habits, logs, from, day);
  const tc = taskCompliance(tasks, from, day);
  const components: IndexResult['components'] = [
    { key: 'goals', label: 'Objetivos', value: goalsVal, weight: w.goals, detail: top.length ? `${top.length} objetivos activos` : 'Sin objetivos activos' },
    { key: 'habits', label: 'Hábitos 7d', value: hc.rate, weight: w.habits, detail: hc.due ? `${hc.done} de ${hc.due} cumplidos` : 'Sin hábitos programados' },
    { key: 'tasks', label: 'Tareas 7d', value: tc.rate, weight: w.tasks, detail: tc.total ? `${tc.done} de ${tc.total} completadas` : 'Sin tareas con fecha' },
  ];
  const valid = components.filter((c) => c.value !== null && c.weight > 0);
  const tw = valid.reduce((a, c) => a + c.weight, 0);
  const value = tw ? Math.round(valid.reduce((a, c) => a + (c.value as number) * c.weight, 0) / tw) : null;
  return { value, components };
}

export interface PillarSummary {
  pillar: PillarId;
  activeGoals: number;
  avgProgress: number | null;
  pendingTasks: number;
  lastActivity: string | null; // ISO
}

export function pillarSummaries(goals: Goal[], tasks: Task[], activity: { pillar: PillarId; updatedAt: string }[]): Record<PillarId, PillarSummary> {
  const out = {} as Record<PillarId, PillarSummary>;
  for (const p of PILLARS) {
    const pg = goals.filter((g) => g.pillar === p.id && g.status === 'activo' && !g.parentId);
    const progresses = pg.map((g) => goalProgress(g, goals, tasks));
    const items = [...goals, ...tasks, ...activity].filter((x) => x.pillar === p.id).map((x) => x.updatedAt);
    out[p.id] = {
      pillar: p.id,
      activeGoals: pg.length,
      avgProgress: progresses.length ? Math.round(progresses.reduce((a, b) => a + b, 0) / progresses.length) : null,
      pendingTasks: tasks.filter((t) => t.pillar === p.id && !t.done).length,
      lastActivity: items.sort().pop() ?? null,
    };
  }
  return out;
}

/** Pilares sin actividad desde `since` (ISO). */
export function neglectedPillars(summaries: Record<PillarId, PillarSummary>, since: string): PillarId[] {
  return PILLARS.filter((p) => !summaries[p.id].lastActivity || (summaries[p.id].lastActivity as string) < since).map((p) => p.id);
}

export function fmtMoney(n: number, decimals = 0): string {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: decimals, minimumFractionDigits: decimals }).format(n || 0);
}
