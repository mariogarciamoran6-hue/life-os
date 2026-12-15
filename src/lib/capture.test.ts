import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { addLocalCapture, saveCapture, saveTo } from './capture';
import { stamp } from '../db/repo';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('captura rápida', () => {
  it('propone sin guardar nada en los apartados', async () => {
    const c = await addLocalCapture('He gastado 30 euros en gasolina');
    expect(c.kind).toBe('gasto');
    expect(c.amount).toBe(30);
    expect(await db.transactions.count()).toBe(0);
    expect(await db.captures.count()).toBe(1);
  });

  it('guarda en el destino al confirmar', async () => {
    const c = await addLocalCapture('Tarea: llamar al banco mañana');
    const s = await saveCapture(c, { kind: 'tarea', text: c.text, pillar: 'finanzas', date: c.date });
    expect(s.savedTo).toMatch(/^tasks:/);
    const t = (await db.tasks.toArray())[0];
    expect(t.title).toBe('Tarea: llamar al banco mañana');
    expect(t.date).toBe(c.date);
    expect((await db.captures.get(c.id))?.status).toBe('guardada');
  });

  it('cada tipo va a su sitio', async () => {
    await saveTo({ kind: 'idea', text: 'App de recetas', pillar: 'trabajo' });
    await saveTo({ kind: 'idea', text: 'Viajar a Japón en bici', pillar: 'experiencias' });
    await saveTo({ kind: 'entreno', text: 'Carrera 8 km', pillar: 'salud' });
    await saveTo({ kind: 'gasto', text: 'Cena', pillar: 'finanzas', amount: 45 });
    await saveTo({ kind: 'habito', text: 'Leer 20 minutos', pillar: 'formacion' });
    const kinds = (await db.entries.toArray()).map((e) => e.kind).sort();
    expect(kinds).toEqual(['ideas', 'notas-experiencias', 'sesiones']);
    expect((await db.transactions.toArray())[0].amount).toBe(45);
    expect(await db.habits.count()).toBe(1);
    await expect(saveTo({ kind: 'gasto', text: 'sin importe', pillar: 'finanzas' })).rejects.toThrow(/importe/);
  });

  it('un cambio de objetivo se añade a su historial, sin crear otro', async () => {
    const g = stamp({ title: 'Correr maratón', description: '', pillar: 'salud' as const, priority: 'media' as const, horizon: 'medio' as const, status: 'activo' as const, startDate: '2026-01-01', dueDate: '', progressMode: 'manual' as const, progress: 10, why: '', nextActions: [], history: [] });
    await db.goals.add(g);
    await saveTo({ kind: 'cambio-objetivo', text: 'Retrasar a otoño', pillar: 'salud', goalId: g.id });
    const after = await db.goals.get(g.id);
    expect(await db.goals.count()).toBe(1);
    expect(after?.history[after.history.length - 1]?.note).toBe('Retrasar a otoño');
  });
});
