import { db } from '../db/db';
import { now, stamp, uid } from '../db/repo';
import type { DayAnalysis, JournalEntry, PillarId, Proposal, TomorrowItem } from '../db/types';
import { analyzeRemote } from './api';
import { localAnalysis, verifyAnalysis } from './analysis';
import { saveTo } from './capture';
import { notifyCreated } from './notify';
import { addDays, diffDays, today } from './dates';

export async function createDraft(opts: { transcript: string; source: JournalEntry['source']; date?: string; audio?: Blob; durationSec?: number }): Promise<string> {
  let audioId: string | undefined;
  if (opts.audio) {
    audioId = uid();
    await db.audio.add({ id: audioId, blob: opts.audio, mime: opts.audio.type, durationSec: opts.durationSec ?? 0, createdAt: now() });
  }
  const e = stamp({ date: opts.date ?? today(), title: '', transcript: opts.transcript.trim(), source: opts.source, audioId, durationSec: opts.durationSec, pillars: [] as PillarId[], status: 'borrador' as const });
  await db.journal.add(e);
  return e.id;
}

/** Contexto real (objetivos, tareas pendientes, hábitos) para que las propuestas de mañana sean pertinentes. */
async function buildContext(date: string) {
  const [goals, tasks, habits] = await Promise.all([db.goals.where('status').equals('activo').toArray(), db.tasks.filter((t) => !t.done).toArray(), db.habits.filter((h) => !h.archived).toArray()]);
  return {
    fecha: date,
    objetivos: goals.filter((g) => !g.demo).slice(0, 15).map((g) => ({ titulo: g.title, pilar: g.pillar, progreso: g.progress })),
    pendientes: tasks
      .filter((t) => !t.demo && (!t.date || t.date <= addDays(date, 2)))
      .slice(0, 15)
      .map((t) => ({ titulo: t.title, pilar: t.pillar, fecha: t.date || undefined })),
    habitos: habits.filter((h) => !h.demo).map((h) => h.name).slice(0, 15),
  };
}

export async function analyzeEntry(e: JournalEntry, mode: 'ia' | 'local'): Promise<DayAnalysis> {
  let a: DayAnalysis & { title: string };
  if (mode === 'ia') {
    const r = await analyzeRemote(e.transcript, await buildContext(e.date));
    a = verifyAnalysis(r.analysis, e.transcript, r.modelo);
  } else a = localAnalysis(e.transcript);
  const { title, ...analysis } = a;
  await db.journal.update(e.id, {
    analysis,
    title: e.title || title || defaultTitle(e.transcript),
    pillars: analysis.pillarsWorked.map((p) => p.pillar),
    updatedAt: now(),
  });
  return analysis;
}

export function defaultTitle(t: string) {
  const first = t.trim().split(/[.!?\n]/)[0] ?? '';
  const w = first.split(/\s+/).slice(0, 6).join(' ');
  return w.length > 3 ? w.charAt(0).toUpperCase() + w.slice(1) : 'Mi día';
}

export async function updateAnalysis(id: string, fn: (a: DayAnalysis) => DayAnalysis) {
  const e = await db.journal.get(id);
  if (!e?.analysis) return;
  const analysis = fn(e.analysis);
  await db.journal.update(id, { analysis, pillars: analysis.pillarsWorked.map((p) => p.pillar), updatedAt: now() });
}

export async function applyProposal(entry: JournalEntry, p: Proposal) {
  const s = await saveTo({ kind: p.type, text: p.text, pillar: p.pillar, amount: p.amount, date: entry.date });
  await updateAnalysis(entry.id, (a) => ({ ...a, proposals: a.proposals.map((x) => (x.id === p.id ? { ...p, status: 'aplicada', savedTo: s.savedTo } : x)) }));
  return s;
}

export async function planTomorrow(entry: JournalEntry, item: TomorrowItem) {
  const date = addDays(entry.date, 1);
  const t = stamp({ title: item.text, notes: item.reason ? `Del diario: ${item.reason}` : 'Propuesto desde el diario', pillar: item.pillar, priority: 'media' as const, date, time: item.time, done: false });
  await db.tasks.add(t);
  void notifyCreated('task', t.title, t.pillar, `/tarea/${t.id}`);
  await updateAnalysis(entry.id, (a) => ({ ...a, tomorrow: a.tomorrow.map((x) => (x.id === item.id ? { ...item, status: 'planificada', taskId: t.id } : x)) }));
  return t.id;
}

export async function deleteEntry(e: JournalEntry) {
  await db.transaction('rw', db.journal, db.audio, async () => {
    if (e.audioId) await db.audio.delete(e.audioId);
    await db.journal.delete(e.id);
  });
}

export async function deleteAudio(e: JournalEntry) {
  if (!e.audioId) return;
  await db.audio.delete(e.audioId);
  await db.journal.update(e.id, { audioId: undefined, updatedAt: now() });
}

/** Racha de días seguidos con diario guardado (hasta hoy o ayer). */
export function journalStreak(dates: string[], from = today()): number {
  const set = new Set(dates);
  let d = set.has(from) ? from : addDays(from, -1);
  let n = 0;
  while (set.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function daysWithEntries(dates: string[], fromKey: string, toKey: string) {
  return new Set(dates.filter((d) => d >= fromKey && d <= toKey)).size / Math.max(1, diffDays(fromKey, toKey) + 1);
}
