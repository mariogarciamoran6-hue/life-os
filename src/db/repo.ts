import { db } from './db';
import type { Goal, GoalHistoryEntry, Habit, HabitLog, Task } from './types';
import { today } from '../lib/dates';

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const now = () => new Date().toISOString();

type Stamped = { id: string; createdAt: string; updatedAt: string };

/** Crea una entidad con id y marcas de tiempo. */
export function stamp<T extends object>(data: T): T & Stamped {
  const t = now();
  return { ...data, id: uid(), createdAt: t, updatedAt: t };
}

// ---------------- Objetivos ----------------

export async function saveGoal(goal: Goal, note?: string): Promise<void> {
  const prev = await db.goals.get(goal.id);
  const history: GoalHistoryEntry[] = [...(goal.history ?? [])];
  const changedProgress = !prev || prev.progress !== goal.progress;
  const changedStatus = prev && prev.status !== goal.status;
  if (changedProgress || changedStatus || note) {
    history.push({
      date: now(),
      progress: goal.progress,
      note: note ?? (!prev ? 'Objetivo creado' : changedStatus ? `Estado: ${goal.status}` : undefined),
    });
  }
  await db.goals.put({ ...goal, history, updatedAt: now() });
}

/** Borra un objetivo y sus subobjetivos; desvincula tareas. */
export async function deleteGoal(id: string): Promise<void> {
  await db.transaction('rw', db.goals, db.tasks, async () => {
    const ids = [id];
    for (let i = 0; i < ids.length; i++) {
      const children = await db.goals.where('parentId').equals(ids[i]).primaryKeys();
      ids.push(...children);
    }
    await db.goals.bulkDelete(ids);
    const tasks = await db.tasks.where('goalId').anyOf(ids).toArray();
    await db.tasks.bulkPut(tasks.map((t) => ({ ...t, goalId: undefined, updatedAt: now() })));
  });
}

// ---------------- Tareas ----------------

export async function toggleTask(t: Task): Promise<void> {
  const done = !t.done;
  await db.tasks.update(t.id, { done, doneAt: done ? now() : undefined, updatedAt: now() });
}

/** Marca/desmarca una tarea como prioridad del día (máximo 3). Devuelve false si ya hay 3. */
export async function toggleTop(t: Task, day = today()): Promise<boolean> {
  if (t.topDate === day) {
    await db.tasks.update(t.id, { topDate: undefined, updatedAt: now() });
    return true;
  }
  const count = await db.tasks.where('topDate').equals(day).count();
  if (count >= 3) return false;
  await db.tasks.update(t.id, { topDate: day, date: t.date || day, updatedAt: now() });
  return true;
}

// ---------------- Hábitos ----------------

export function habitLogId(habitId: string, date: string) {
  return `${habitId}|${date}`;
}

export async function toggleHabit(h: Habit, date = today()): Promise<void> {
  const id = habitLogId(h.id, date);
  const log = await db.habitLogs.get(id);
  if (log?.done) await db.habitLogs.delete(id);
  else await db.habitLogs.put({ id, habitId: h.id, date, done: true } as HabitLog);
}

export async function deleteHabit(id: string): Promise<void> {
  await db.transaction('rw', db.habits, db.habitLogs, async () => {
    await db.habitLogs.where('habitId').equals(id).delete();
    await db.habits.delete(id);
  });
}

// ---------------- Ajustes ----------------

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s?.value as T) ?? fallback;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}
