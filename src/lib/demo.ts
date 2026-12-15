import { db, DATA_TABLES } from '../db/db';
import { now, uid } from '../db/repo';
import type { Entry, Goal, Habit, HabitLog, Holding, LifeEvent, PillarId, Project, Review, SavingsGoal, Task, Transaction } from '../db/types';
import { addDays, addMonths, lastNMonths, today, weekday } from './dates';

/**
 * Datos ficticios de prueba. Todo lleva `demo: true` y el texto «(ejemplo)»,
 * de modo que no se confunde con información real y se puede borrar de golpe.
 */

const EX = ' (ejemplo)';

function base() {
  const t = now();
  return { id: uid(), createdAt: t, updatedAt: t, demo: true as const };
}

function entry(pillar: PillarId, kind: string, p: Partial<Entry>): Entry {
  return { ...base(), pillar, kind, body: '', status: '', date: '', progress: 0, number: 0, number2: 0, text1: '', text2: '', url: '', ...p, title: (p.title ?? '') + EX };
}

export async function loadDemo(): Promise<void> {
  const d = today();
  const goals: Goal[] = [];
  const mkGoal = (p: Partial<Goal>): Goal => {
    const g: Goal = {
      ...base(),
      title: '',
      description: '',
      pillar: 'vision',
      priority: 'media',
      horizon: 'medio',
      status: 'activo',
      startDate: addDays(d, -30),
      dueDate: addMonths(d, 6),
      progressMode: 'manual',
      progress: 0,
      why: '',
      nextActions: [],
      history: [],
      ...p,
    };
    g.title += EX;
    g.history = [
      { date: new Date(Date.now() - 20 * 864e5).toISOString(), progress: Math.max(0, g.progress - 20), note: 'Objetivo creado' },
      { date: new Date(Date.now() - 5 * 864e5).toISOString(), progress: g.progress },
    ];
    goals.push(g);
    return g;
  };
  const fin = mkGoal({ title: 'Fondo de emergencia de 6 meses', pillar: 'finanzas', priority: 'alta', horizon: 'medio', progress: 45, why: 'Tranquilidad ante imprevistos.', nextActions: ['Automatizar transferencia mensual'] });
  const proj = mkGoal({ title: 'Lanzar proyecto paralelo', pillar: 'trabajo', priority: 'alta', horizon: 'medio', progressMode: 'auto', why: 'Crear una segunda fuente de ingresos.', nextActions: ['Validar la idea con 5 personas'] });
  mkGoal({ title: 'Definir propuesta de valor', pillar: 'trabajo', parentId: proj.id, horizon: 'corto', progress: 80 });
  mkGoal({ title: 'Primera versión publicada', pillar: 'trabajo', parentId: proj.id, horizon: 'corto', progress: 20 });
  mkGoal({ title: 'Correr una media maratón', pillar: 'salud', horizon: 'largo', progress: 30, why: 'Demostrarme constancia.' });
  mkGoal({ title: 'Leer 12 libros este año', pillar: 'formacion', horizon: 'corto', progress: 50 });
  mkGoal({ title: 'Cena mensual con la familia', pillar: 'relaciones', horizon: 'corto', progress: 60 });
  mkGoal({ title: 'Viaje largo de dos semanas', pillar: 'experiencias', horizon: 'largo', progress: 10, status: 'pausado' });

  const tasks: Task[] = [
    ['Revisar presupuesto del mes', 'finanzas', d, 'alta', true, fin.id],
    ['Entrevista de validación', 'trabajo', d, 'alta', false, proj.id],
    ['Entreno de fuerza', 'salud', d, 'media', false, undefined],
    ['Leer 20 páginas', 'formacion', d, 'baja', true, undefined],
    ['Llamar para organizar la cena', 'relaciones', addDays(d, 1), 'media', false, undefined],
    ['Preparar landing page', 'trabajo', addDays(d, 2), 'alta', false, proj.id],
    ['Tarea atrasada de prueba', 'personal', addDays(d, -2), 'media', false, undefined],
    ['Comparar seguros', 'finanzas', addDays(d, -3), 'baja', true, undefined],
  ].map(([title, pillar, date, priority, done, goalId], i) => ({
    ...base(),
    title: (title as string) + EX,
    notes: '',
    pillar: pillar as PillarId,
    priority: priority as Task['priority'],
    date: date as string,
    time: i === 1 ? '10:00' : '',
    done: done as boolean,
    doneAt: done ? now() : undefined,
    goalId: goalId as string | undefined,
    topDate: i < 3 ? d : undefined,
  }));

  const habits: Habit[] = [
    { name: 'Leer 20 minutos', pillar: 'formacion', kind: 'adquirir', days: [0, 1, 2, 3, 4, 5, 6] },
    { name: 'Entrenar', pillar: 'salud', kind: 'adquirir', days: [0, 2, 4] },
    { name: 'Sin redes sociales antes de dormir', pillar: 'personal', kind: 'eliminar', days: [0, 1, 2, 3, 4, 5, 6] },
  ].map((h) => ({ ...base(), ...h, name: h.name + EX, archived: false, pillar: h.pillar as PillarId, kind: h.kind as Habit['kind'], createdAt: new Date(Date.now() - 40 * 864e5).toISOString() }));

  const logs: HabitLog[] = [];
  for (let i = 1; i <= 35; i++) {
    const day = addDays(d, -i);
    habits.forEach((h, hi) => {
      if (!h.days.includes(weekday(day))) return;
      if ((i * 7 + hi * 3) % 10 < 7) logs.push({ id: `${h.id}|${day}`, habitId: h.id, date: day, done: true, demo: true });
    });
  }

  const events: LifeEvent[] = [
    { title: 'Cumpleaños de un amigo', date: addDays(d, 5), kind: 'fecha-importante', pillar: 'relaciones', yearly: true },
    { title: 'Carrera popular 10 km', date: addDays(d, 20), kind: 'competicion', pillar: 'salud', yearly: false },
    { title: 'Reunión de proyecto', date: addDays(d, 3), kind: 'evento', pillar: 'trabajo', yearly: false },
  ].map((e) => ({ ...base(), ...e, title: e.title + EX, time: '', notes: '', kind: e.kind as LifeEvent['kind'], pillar: e.pillar as PillarId }));

  const project: Project = {
    ...base(),
    name: 'Proyecto paralelo' + EX,
    description: 'Un producto digital pequeño para validar un nicho.',
    objective: 'Conseguir los primeros 10 clientes.',
    startDate: addDays(d, -45),
    dueDate: addMonths(d, 3),
    status: 'en-curso',
    milestones: [
      { id: uid(), title: 'Prototipo', date: addDays(d, -10), done: true },
      { id: uid(), title: 'Lanzamiento beta', date: addDays(d, 30), done: false },
    ],
    incomes: [
      { id: uid(), date: addDays(d, -20), amount: 120, note: 'Primera venta' },
      { id: uid(), date: addDays(d, -4), amount: 240, note: 'Dos ventas' },
    ],
    results: '',
  };
  tasks.filter((t) => t.goalId === proj.id).forEach((t) => (t.projectId = project.id));

  const txs: Transaction[] = [];
  lastNMonths(6).forEach((m, i) => {
    const mk = (day: string, type: Transaction['type'], amount: number, category: string) =>
      txs.push({ ...base(), date: `${m}-${day}`, type, amount, category, note: 'Dato de ejemplo' });
    mk('01', 'ingreso', 2000 + i * 25, 'Nómina');
    mk('03', 'gasto', 750, 'Vivienda');
    mk('10', 'gasto', 260 + (i % 3) * 30, 'Alimentación');
    mk('15', 'gasto', 90 + i * 10, 'Ocio');
    mk('20', 'gasto', 60, 'Transporte');
  });

  const holdings: Holding[] = [
    { name: 'Cuenta de ahorro', kind: 'liquidez', value: 5400, invested: 0 },
    { name: 'Fondo indexado', kind: 'inversion', value: 3200, invested: 2800 },
    { name: 'Préstamo coche', kind: 'deuda', value: 2100, invested: 0 },
  ].map((h, i) => ({
    ...base(),
    ...h,
    name: h.name + EX,
    kind: h.kind as Holding['kind'],
    history: lastNMonths(6).map((m, j) => ({ date: `${m}-28`, value: Math.round(h.value * (0.8 + j * 0.04) * (i === 2 ? 1.6 - j * 0.12 : 1)) })),
  }));

  const savings: SavingsGoal[] = [
    { ...base(), name: 'Fondo de emergencia' + EX, target: 12000, current: 5400, dueDate: addMonths(d, 10), horizon: 'medio' },
  ];

  const entries: Entry[] = [
    entry('vision', 'valores', { body: 'Decidir cómo uso mi tiempo.', title: 'Libertad' }),
    entry('vision', 'valores', { title: 'Salud', body: 'Base de todo lo demás.' }),
    entry('vision', 'prioridades', { title: 'Estabilidad financiera', number: 1 }),
    entry('formacion', 'libros', { title: 'Libro de hábitos', text1: 'Autor ficticio', status: 'Leído', number: 4, date: addDays(d, -12) }),
    entry('formacion', 'libros', { title: 'Libro de finanzas', text1: 'Autor ficticio', status: 'Leyendo' }),
    entry('formacion', 'cursos', { title: 'Curso de diseño', text1: 'Plataforma online', status: 'En curso', progress: 40 }),
    ...[1, 3, 6, 9, 13, 16, 20].map((n, i) => entry('formacion', 'horas-estudio', { title: 'Inglés', date: addDays(d, -n), number: 1 + (i % 3) * 0.5 })),
    entry('formacion', 'entregas', { title: 'Trabajo final', text1: 'Asignatura', date: addDays(d, 9), status: 'Pendiente' }),
    ...[2, 4, 7, 9, 11, 14, 16, 18].map((n, i) => entry('salud', 'sesiones', { title: i % 2 ? 'Fuerza' : 'Carrera', date: addDays(d, -n), number: 40 + (i % 3) * 10, number2: i % 2 ? 0 : 6 + i * 0.3, text1: 'Moderada' })),
    ...[60, 40, 20, 5].map((n, i) => entry('salud', 'marcas', { title: '5 km', number: 27.5 - i * 0.8, text1: 'min', date: addDays(d, -n) })),
    ...[1, 2, 3, 4, 5, 6, 7].map((n, i) => entry('salud', 'descanso', { title: '', date: addDays(d, -n), number: 6.5 + (i % 3) * 0.5, number2: 3 + (i % 2) })),
    entry('personal', 'reflexiones', { title: 'Semana productiva', date: addDays(d, -2), body: 'Texto de reflexión ficticio.' }),
    entry('personal', 'retos', { title: '30 días sin azúcar', date: addDays(d, -10), number: 30, progress: 33, status: 'En curso' }),
    entry('relaciones', 'planes', { title: 'Escapada de fin de semana', date: addDays(d, 25), text1: 'Amigos', status: 'Organizando' }),
    entry('relaciones', 'calidad', { title: 'Buen mes', date: addDays(d, -7), number: 7 }),
    entry('experiencias', 'viajes', { title: 'Japón', status: 'Pendiente', number: 3500 }),
    entry('experiencias', 'suenos', { title: 'Casa con jardín', status: 'Soñando', body: 'Imagen de ejemplo opcional.' }),
    entry('experiencias', 'antes-de', { title: 'Saltar en paracaídas', number: 35, status: 'Pendiente' }),
    entry('experiencias', 'compras', { title: 'Bicicleta', number: 900, number2: 300, status: 'Ahorrando' }),
  ];

  const reviews: Review[] = [
    { ...base(), type: 'diaria', period: addDays(d, -1), answers: { logros: 'Contenido de ejemplo' + EX, pendiente: 'Ejemplo', aprendido: 'Ejemplo', mejorar: 'Ejemplo' }, ratings: {} },
  ];

  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    await db.goals.bulkPut(goals);
    await db.tasks.bulkPut(tasks);
    await db.habits.bulkPut(habits);
    await db.habitLogs.bulkPut(logs);
    await db.events.bulkPut(events);
    await db.projects.bulkPut([project]);
    await db.transactions.bulkPut(txs);
    await db.holdings.bulkPut(holdings);
    await db.savings.bulkPut(savings);
    await db.entries.bulkPut(entries);
    if (!(await db.reviews.where('[type+period]').equals(['diaria', addDays(d, -1)]).count())) await db.reviews.bulkPut(reviews);
    if (!(await db.docs.get('vision.main'))) await db.docs.put({ id: 'vision.main', content: 'Texto de ejemplo de visión. Sustitúyelo por el tuyo.' + EX, updatedAt: now(), demo: true });
  });
}

export async function countDemo(): Promise<number> {
  let n = 0;
  for (const t of DATA_TABLES) {
    if (t === 'settings') continue;
    n += await db.table(t).filter((r: { demo?: boolean }) => r.demo === true).count();
  }
  return n;
}

export async function removeDemo(): Promise<void> {
  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) {
      if (t === 'settings') continue;
      await db.table(t).filter((r: { demo?: boolean }) => r.demo === true).delete();
    }
    // limpia referencias a objetivos/proyectos de ejemplo ya borrados
    const goalIds = new Set(await db.goals.toCollection().primaryKeys());
    const projectIds = new Set(await db.projects.toCollection().primaryKeys());
    const tasks = await db.tasks.toArray();
    const fix = tasks.filter((t) => (t.goalId && !goalIds.has(t.goalId)) || (t.projectId && !projectIds.has(t.projectId)));
    await db.tasks.bulkPut(fix.map((t) => ({ ...t, goalId: t.goalId && goalIds.has(t.goalId) ? t.goalId : undefined, projectId: t.projectId && projectIds.has(t.projectId) ? t.projectId : undefined })));
    const orphanGoals = (await db.goals.toArray()).filter((g) => g.parentId && !goalIds.has(g.parentId));
    await db.goals.bulkPut(orphanGoals.map((g) => ({ ...g, parentId: undefined })));
    const habitIds = new Set(await db.habits.toCollection().primaryKeys());
    await db.habitLogs.filter((l) => !habitIds.has(l.habitId)).delete();
  });
}
