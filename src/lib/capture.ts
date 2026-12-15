/**
 * Captura rápida: bandeja de entrada, sincronización con el servidor y guardado en su sitio.
 * Nada se guarda en los apartados principales sin que la persona lo confirme.
 */
import { db } from '../db/db';
import { now, saveGoal, stamp, uid } from '../db/repo';
import type { Capture, CaptureKind, JournalEntry, PillarId, ProposalType } from '../db/types';
import { classify } from './classify';
import { COLLECTION_MAP, emptyEntry } from './collections';
import { addDays, today, toKey } from './dates';
import { notifyCreated } from './notify';
import { ackInbox, fetchInbox, getServer } from './api';

export const KIND_OPTIONS: { value: CaptureKind; label: string }[] = [
  { value: 'tarea', label: 'Tarea' },
  { value: 'objetivo', label: 'Objetivo' },
  { value: 'idea', label: 'Idea' },
  { value: 'nota', label: 'Nota' },
  { value: 'reflexion', label: 'Reflexión' },
  { value: 'aprendizaje', label: 'Aprendizaje' },
  { value: 'gasto', label: 'Gasto' },
  { value: 'ingreso', label: 'Ingreso' },
  { value: 'experiencia', label: 'Experiencia' },
  { value: 'entreno', label: 'Entrenamiento' },
  { value: 'cambio-objetivo', label: 'Cambio en un objetivo' },
];

export function newCapture(text: string, source: Capture['source'], receivedAt = now(), id = uid()): Capture {
  const c = classify(text);
  const t = now();
  return {
    id,
    createdAt: t,
    updatedAt: t,
    text: text.trim(),
    source,
    receivedAt,
    status: 'pendiente',
    kind: c.kind,
    pillar: c.pillar,
    confidence: c.confidence,
    amount: c.amount,
    date: c.date === 'mañana' ? addDays(today(), 1) : c.date === 'hoy' ? today() : undefined,
  };
}

/** Guarda una captura escrita en la propia app (funciona sin conexión). */
export async function addLocalCapture(text: string): Promise<Capture> {
  const c = newCapture(text, 'app');
  await db.captures.add(c);
  return c;
}

export interface SyncResult {
  captures: number;
  diaries: number;
  duplicates: number;
}

/**
 * Descarga la bandeja del servidor, la guarda en el dispositivo y después confirma la
 * recepción para que el servidor la borre. Si algo falla antes de guardar, no se confirma
 * nada y los elementos siguen en el servidor (se reintentará).
 */
export async function syncInbox(): Promise<SyncResult> {
  if (!getServer()) return { captures: 0, diaries: 0, duplicates: 0 };
  const { items } = await fetchInbox();
  const res: SyncResult = { captures: 0, diaries: 0, duplicates: 0 };
  if (!items?.length) return res;
  await db.transaction('rw', db.captures, db.journal, async () => {
    for (const it of items) {
      if (it.kind === 'diario') {
        if (await db.journal.get(it.id)) {
          res.duplicates++;
          continue;
        }
        const t = now();
        const entry: JournalEntry = { id: it.id, createdAt: t, updatedAt: t, date: toKey(new Date(it.receivedAt)), title: '', transcript: it.text, source: 'atajo', pillars: [], status: 'borrador' };
        await db.journal.add(entry);
        res.diaries++;
      } else {
        if (await db.captures.get(it.id)) {
          res.duplicates++;
          continue;
        }
        await db.captures.add(newCapture(it.text, it.source === 'app' ? 'app' : 'atajo', it.receivedAt, it.id));
        res.captures++;
      }
    }
  });
  await ackInbox(items.map((i) => i.id));
  return res;
}

// ---------------------------------------------------------------------------
// Guardar en su sitio
// ---------------------------------------------------------------------------

export interface SaveInput {
  kind: CaptureKind | ProposalType;
  text: string;
  title?: string;
  pillar: PillarId;
  amount?: number;
  date?: string;
  time?: string;
  goalId?: string;
}

export interface Saved {
  savedTo: string;
  route: string;
  label: string;
}

const shortTitle = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  return t.length > 90 ? `${t.slice(0, 87).trim()}…` : t;
};

async function addEntry(kind: string, fields: Partial<ReturnType<typeof emptyEntry>>): Promise<string> {
  const def = COLLECTION_MAP[kind];
  const e = stamp({ ...emptyEntry(def), ...fields });
  await db.entries.add(e);
  return e.id;
}

/** Destino legible de cada tipo, para enseñarlo ANTES de guardar. */
export function destinationLabel(kind: SaveInput['kind'], pillar: PillarId): string {
  switch (kind) {
    case 'tarea':
      return 'Planificador · tareas';
    case 'objetivo':
      return 'Objetivos';
    case 'idea':
      return pillar === 'trabajo' ? 'Trabajo · ideas de negocio' : 'Notas del pilar';
    case 'nota':
      return 'Notas del pilar';
    case 'reflexion':
      return 'Personal · reflexiones';
    case 'aprendizaje':
      return 'Personal · aprendizajes';
    case 'gasto':
    case 'ingreso':
      return 'Finanzas · movimientos';
    case 'experiencia':
      return pillar === 'relaciones' ? 'Relaciones · experiencias compartidas' : 'Experiencias';
    case 'entreno':
      return 'Salud · sesiones';
    case 'habito':
      return 'Hábitos';
    case 'cambio-objetivo':
      return 'Historial del objetivo elegido';
  }
}

export async function saveTo(input: SaveInput): Promise<Saved> {
  const title = shortTitle(input.title || input.text);
  const body = input.title && input.title !== input.text ? input.text : '';
  const d = input.date || today();
  switch (input.kind) {
    case 'tarea': {
      const t = stamp({ title, notes: body, pillar: input.pillar, priority: 'media' as const, date: input.date ?? '', time: input.time ?? '', done: false });
      await db.tasks.add(t);
      void notifyCreated('task', t.title, t.pillar, `/tarea/${t.id}`);
      return { savedTo: `tasks:${t.id}`, route: '/planificador', label: 'Tarea creada' };
    }
    case 'objetivo': {
      const g = stamp({ title, description: body, pillar: input.pillar, priority: 'media' as const, horizon: 'medio' as const, status: 'activo' as const, startDate: today(), dueDate: '', progressMode: 'manual' as const, progress: 0, why: '', nextActions: [], history: [] });
      await saveGoal(g);
      void notifyCreated('goal', g.title, g.pillar, `/objetivos/${g.id}`);
      return { savedTo: `goals:${g.id}`, route: `/objetivos/${g.id}`, label: 'Objetivo creado' };
    }
    case 'cambio-objetivo': {
      const g = input.goalId ? await db.goals.get(input.goalId) : undefined;
      if (!g) throw new Error('Elige el objetivo al que se refiere.');
      await saveGoal(g, input.text.trim());
      return { savedTo: `goals:${g.id}`, route: `/objetivos/${g.id}`, label: 'Nota añadida al historial del objetivo' };
    }
    case 'idea': {
      if (input.pillar === 'trabajo') {
        const id = await addEntry('ideas', { title, body });
        return { savedTo: `entries:${id}`, route: '/pilar/trabajo?tab=ideas', label: 'Idea guardada' };
      }
      const id = await addEntry(`notas-${input.pillar}`, { title, body, date: d });
      return { savedTo: `entries:${id}`, route: `/pilar/${input.pillar}?tab=notas-${input.pillar}`, label: 'Idea guardada en notas' };
    }
    case 'nota': {
      const id = await addEntry(`notas-${input.pillar}`, { title, body, date: d });
      return { savedTo: `entries:${id}`, route: `/pilar/${input.pillar}?tab=notas-${input.pillar}`, label: 'Nota guardada' };
    }
    case 'reflexion': {
      const id = await addEntry('reflexiones', { title, body: input.text, date: d });
      return { savedTo: `entries:${id}`, route: '/pilar/personal?tab=reflexiones', label: 'Reflexión guardada' };
    }
    case 'aprendizaje': {
      const id = await addEntry('aprendizajes', { title, body, date: d });
      return { savedTo: `entries:${id}`, route: '/pilar/personal?tab=aprendizajes', label: 'Aprendizaje guardado' };
    }
    case 'gasto':
    case 'ingreso': {
      if (!input.amount || input.amount <= 0) throw new Error('Indica el importe.');
      const tx = stamp({ date: d, type: input.kind, amount: input.amount, category: input.kind === 'gasto' ? 'Otros gastos' : 'Otros ingresos', note: title });
      await db.transactions.add(tx);
      return { savedTo: `transactions:${tx.id}`, route: '/pilar/finanzas?tab=movimientos', label: input.kind === 'gasto' ? 'Gasto registrado' : 'Ingreso registrado' };
    }
    case 'experiencia': {
      if (input.pillar === 'relaciones') {
        const id = await addEntry('compartidas', { title, body, date: d });
        return { savedTo: `entries:${id}`, route: '/pilar/relaciones?tab=compartidas', label: 'Experiencia guardada' };
      }
      const id = await addEntry('experiencias', { title, body, date: d, status: 'Vivida' });
      return { savedTo: `entries:${id}`, route: '/pilar/experiencias?tab=experiencias', label: 'Experiencia guardada' };
    }
    case 'entreno': {
      const id = await addEntry('sesiones', { title, body, date: d });
      return { savedTo: `entries:${id}`, route: '/pilar/salud?tab=sesiones', label: 'Entrenamiento registrado' };
    }
    case 'habito': {
      const h = stamp({ name: title, pillar: input.pillar, kind: 'adquirir' as const, days: [0, 1, 2, 3, 4, 5, 6], archived: false });
      await db.habits.add(h);
      return { savedTo: `habits:${h.id}`, route: '/habitos', label: 'Hábito creado' };
    }
  }
}

export async function saveCapture(c: Capture, input: SaveInput): Promise<Saved> {
  const saved = await saveTo(input);
  await db.captures.update(c.id, { status: 'guardada', kind: input.kind as CaptureKind, pillar: input.pillar, savedTo: saved.savedTo, updatedAt: now() });
  return saved;
}
