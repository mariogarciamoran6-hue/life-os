import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { saveGoal, stamp, toggleHabit, toggleTop, deleteGoal } from '../db/repo';
import type { Goal, Habit, Task } from '../db/types';
import { addDays, addMonths, isoWeek, monthGrid, nextYearly, startOfWeek, today, weekday } from './dates';
import { computeIndex, DEFAULT_WEIGHTS, goalProgress, habitCompliance, habitStreak } from './metrics';
import { buildBackup, BackupError, parseBackup, restoreBackup, wipeAll, createSnapshot } from './backup';
import { countDemo, loadDemo, removeDemo } from './demo';

const goal = (p: Partial<Goal> = {}): Goal =>
  stamp({ title: 'G', description: '', pillar: 'salud', priority: 'media', horizon: 'corto', status: 'activo', startDate: '2026-01-01', dueDate: '', progressMode: 'manual', progress: 0, why: '', nextActions: [], history: [], ...p }) as Goal;
const task = (p: Partial<Task> = {}): Task => stamp({ title: 'T', notes: '', pillar: 'salud', priority: 'media', date: today(), time: '', done: false, ...p }) as Task;

beforeEach(async () => {
  await wipeAll();
});

describe('fechas', () => {
  it('calcula semanas que empiezan en lunes', () => {
    expect(weekday('2026-12-14')).toBe(0); // lunes
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14');
    expect(isoWeek('2026-01-01')).toBe('2026-W01');
  });
  it('suma meses sin desbordar', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('cuadrícula mensual completa de semanas', () => {
    expect(monthGrid('2026-12-10').length % 7).toBe(0);
  });
  it('próxima fecha anual', () => {
    expect(nextYearly('2000-03-05', '2026-03-06')).toBe('2027-03-05');
    expect(nextYearly('2000-03-05', '2026-03-05')).toBe('2026-03-05');
  });
});

describe('objetivos', () => {
  it('progreso automático = media de subobjetivos y tareas', () => {
    const parent = goal({ progressMode: 'auto' });
    const child = goal({ parentId: parent.id, progress: 50 });
    const tasks = [task({ goalId: parent.id, done: true }), task({ goalId: parent.id, done: false })];
    expect(goalProgress(parent, [parent, child], tasks)).toBe(50);
    expect(goalProgress({ ...parent, status: 'completado' }, [parent, child], tasks)).toBe(100);
  });
  it('guarda historial al cambiar progreso y borra subobjetivos en cascada', async () => {
    const g = goal();
    await saveGoal(g);
    await saveGoal({ ...(await db.goals.get(g.id))!, progress: 40 });
    const saved = await db.goals.get(g.id);
    expect(saved!.history.map((h) => h.progress)).toEqual([0, 40]);
    const child = goal({ parentId: g.id });
    await saveGoal(child);
    const t = task({ goalId: child.id });
    await db.tasks.add(t);
    await deleteGoal(g.id);
    expect(await db.goals.count()).toBe(0);
    expect((await db.tasks.get(t.id))!.goalId).toBeUndefined();
  });
});

describe('tareas y hábitos', () => {
  it('limita las prioridades del día a 3', async () => {
    const ts = [task(), task(), task(), task()];
    await db.tasks.bulkAdd(ts);
    for (let i = 0; i < 3; i++) expect(await toggleTop((await db.tasks.get(ts[i].id))!)).toBe(true);
    expect(await toggleTop(ts[3])).toBe(false);
  });
  it('rachas y cumplimiento', async () => {
    const h = stamp({ name: 'H', pillar: 'personal', kind: 'adquirir', days: [0, 1, 2, 3, 4, 5, 6], archived: false }) as Habit;
    h.createdAt = new Date(Date.now() - 10 * 864e5).toISOString();
    await db.habits.add(h);
    for (const d of [addDays(today(), -2), addDays(today(), -1)]) await toggleHabit(h, d);
    const logs = await db.habitLogs.toArray();
    expect(habitStreak(h, logs)).toBe(2);
    const c = habitCompliance([h], logs, addDays(today(), -2), today());
    expect(c).toEqual({ done: 2, due: 3, rate: 67 });
    await toggleHabit(h, addDays(today(), -1)); // desmarcar
    expect(await db.habitLogs.count()).toBe(1);
  });
  it('el índice excluye componentes sin datos', () => {
    const r = computeIndex([goal({ progress: 80 })], [], [], [], DEFAULT_WEIGHTS);
    expect(r.value).toBe(80);
    expect(r.components.find((c) => c.key === 'habits')!.value).toBeNull();
    expect(computeIndex([], [], [], [], DEFAULT_WEIGHTS).value).toBeNull();
  });
});

describe('copias de seguridad', () => {
  it('exporta, borra e importa sin pérdidas ni duplicados', async () => {
    await loadDemo();
    const b = await buildBackup();
    const counts = Object.fromEntries(Object.entries(b.tables).map(([k, v]) => [k, v!.length]));
    await wipeAll();
    expect(await db.goals.count()).toBe(0);
    const parsed = parseBackup(JSON.stringify(b));
    await restoreBackup(parsed, 'replace');
    await restoreBackup(parsed, 'merge'); // segunda vez: no debe duplicar
    for (const [k, n] of Object.entries(counts)) expect(await db.table(k).count()).toBe(n);
  });
  it('rechaza archivos inválidos con mensajes claros', () => {
    expect(() => parseBackup('no json')).toThrow(BackupError);
    expect(() => parseBackup('{"format":"otra"}')).toThrow(/no es una copia/);
    expect(() => parseBackup('{"format":"lifeos-backup","version":99,"tables":{}}')).toThrow(/más reciente/);
    expect(() => parseBackup('{"format":"lifeos-backup","version":1,"tables":{"goals":[{"x":1}]}}')).toThrow(/identificador/);
  });
  it('crea instantáneas antes de importar', async () => {
    await db.tasks.add(task());
    expect(await createSnapshot('manual')).not.toBeNull();
    await restoreBackup(await buildBackup(), 'replace');
    expect(await db.snapshots.count()).toBe(2);
  });
});

describe('datos de ejemplo', () => {
  it('se eliminan por completo sin tocar los datos del usuario', async () => {
    const mine = task({ title: 'Mía' });
    await db.tasks.add(mine);
    await loadDemo();
    expect(await countDemo()).toBeGreaterThan(50);
    await removeDemo();
    expect(await countDemo()).toBe(0);
    expect(await db.tasks.count()).toBe(1);
    expect(await db.habitLogs.count()).toBe(0);
    expect(await db.docs.count()).toBe(0);
  });
});
