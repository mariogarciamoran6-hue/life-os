import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Clock, ExternalLink, Flag, Image as ImageIcon, Plus, Star, Target } from 'lucide-react';
import { db } from '../db/db';
import { toggleHabit, toggleTask, toggleTop } from '../db/repo';
import type { Entry, Goal, Habit, HabitLog, PillarId, Task } from '../db/types';
import { COLLECTION_MAP, isDone, type CollectionDef } from '../lib/collections';
import { addDays, fmtShort, relDay, startOfWeek, today } from '../lib/dates';
import { goalProgress, habitStreak, isHabitDue } from '../lib/metrics';
import { GOAL_STATUS_LABEL, HORIZON_LABEL, PILLAR_MAP, PRIORITY_COLOR } from '../lib/pillars';
import { BarChart, LineChart } from './charts';
import { useEditor } from './forms';
import { Button, Card, Check3, Chip, cx, Empty, PillarChip, ProgressBar, Ring, SectionTitle, Segmented, Stars, useUI } from './ui';

// ---------------- Tareas ----------------

export function TaskRow({ task, showDate = true, showTop = true }: { task: Task; showDate?: boolean; showTop?: boolean }) {
  const open = useEditor();
  const { toast } = useUI();
  const overdue = !task.done && task.date && task.date < today();
  const isTop = task.topDate === today();
  return (
    <div className="flex items-center gap-3 px-1 py-2.5" data-testid="task-row">
      <Check3 checked={task.done} onChange={() => toggleTask(task)} color={PILLAR_MAP[task.pillar]?.color} label={`Completar ${task.title}`} />
      <button className="min-w-0 flex-1 text-left" onClick={() => open({ type: 'task', item: task })}>
        <p className={cx('truncate text-[15px]', task.done && 'text-ink-400 line-through')}>{task.title}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: PRIORITY_COLOR[task.priority] }} title={`Prioridad ${task.priority}`} />
          <span>{PILLAR_MAP[task.pillar]?.short}</span>
          {showDate && task.date && <span className={cx(overdue && 'font-medium text-red-500')}>· {overdue ? `Atrasada (${fmtShort(task.date)})` : relDay(task.date)}</span>}
          {task.time && (
            <span className="flex items-center gap-0.5">
              · <Clock size={11} /> {task.time}
            </span>
          )}
          {task.goalId && <Target size={11} className="text-accent" />}
        </div>
      </button>
      {showTop && !task.done && (
        <button
          aria-label={isTop ? 'Quitar de mis 3 prioridades' : 'Marcar como prioridad de hoy'}
          onClick={async () => {
            if (!(await toggleTop(task))) toast('Ya tienes 3 prioridades hoy. Quita una primero.', 'error');
          }}
          className={cx('grid h-8 w-8 place-items-center rounded-lg transition', isTop ? 'text-amber-400' : 'text-ink-300 hover:text-ink-500 dark:text-ink-600')}
        >
          <Star size={18} fill={isTop ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  );
}

export function TaskList({ tasks, empty, showDate, showTop }: { tasks: Task[]; empty?: string; showDate?: boolean; showTop?: boolean }) {
  if (!tasks.length) return empty ? <p className="px-1 py-3 text-sm text-ink-400">{empty}</p> : null;
  return (
    <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
      {tasks.map((t) => (
        <TaskRow key={t.id} task={t} showDate={showDate} showTop={showTop} />
      ))}
    </div>
  );
}

export function sortTasks(a: Task, b: Task) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  const pr = { alta: 0, media: 1, baja: 2 };
  if ((a.date || '9') !== (b.date || '9')) return (a.date || '9').localeCompare(b.date || '9');
  if ((a.time || '99') !== (b.time || '99')) return (a.time || '99').localeCompare(b.time || '99');
  return pr[a.priority] - pr[b.priority];
}

// ---------------- Objetivos ----------------

export function GoalCard({ goal, goals, tasks }: { goal: Goal; goals: Goal[]; tasks: Task[] }) {
  const nav = useNavigate();
  const p = PILLAR_MAP[goal.pillar];
  const prog = goalProgress(goal, goals, tasks);
  const subs = goals.filter((g) => g.parentId === goal.id).length;
  const overdue = goal.status === 'activo' && goal.dueDate && goal.dueDate < today();
  return (
    <Card as="button" onClick={() => nav(`/objetivos/${goal.id}`)} className="!p-3.5">
      <div className="flex items-center gap-3.5">
        <Ring value={prog} size={48} stroke={5} color={p.color}>
          <span className="text-[11px] font-semibold tabular-nums">{prog}%</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className={cx('truncate font-medium', goal.status === 'completado' && 'text-ink-400 line-through')}>{goal.title}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <PillarChip pillar={goal.pillar} />
            <Chip>{HORIZON_LABEL[goal.horizon]}</Chip>
            {goal.status !== 'activo' && <Chip>{GOAL_STATUS_LABEL[goal.status]}</Chip>}
            {goal.priority === 'alta' && (
              <Chip color="#f87171">
                <Flag size={10} /> Alta
              </Chip>
            )}
            {subs > 0 && <Chip>{subs} sub</Chip>}
            {goal.dueDate && <span className={cx('text-xs', overdue ? 'font-medium text-red-500' : 'text-ink-400')}>{overdue ? 'Vencido' : 'Hasta'} {fmtShort(goal.dueDate)}</span>}
          </div>
        </div>
      </div>
    </Card>
  );
}

/** Objetivos de un pilar (usado en cada página de pilar). */
export function PillarGoals({ pillar, label = 'Objetivos' }: { pillar: PillarId; label?: string }) {
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const open = useEditor();
  const [filter, setFilter] = useState<'activo' | 'todos'>('activo');
  const list = goals.filter((g) => g.pillar === pillar && !g.parentId && (filter === 'todos' || g.status === 'activo'));
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Segmented
          className="flex-1"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'activo', label: 'Activos' },
            { value: 'todos', label: 'Todos' },
          ]}
        />
        <Button size="sm" onClick={() => open({ type: 'goal', defaults: { pillar } })}>
          <Plus size={16} /> Objetivo
        </Button>
      </div>
      {list.length ? (
        <div className="space-y-2">
          {list.map((g) => (
            <GoalCard key={g.id} goal={g} goals={goals} tasks={tasks} />
          ))}
        </div>
      ) : (
        <Empty icon={<Target size={28} />} title={`Sin ${label.toLowerCase()} todavía`} text="Define qué quieres conseguir en este pilar." action={<Button size="sm" onClick={() => open({ type: 'goal', defaults: { pillar } })}>Crear objetivo</Button>} />
      )}
    </div>
  );
}

/** Tareas de un pilar (recordatorios, tareas pendientes). */
export function PillarTasks({ pillar, label = 'Tareas' }: { pillar: PillarId; label?: string }) {
  const tasks = useLiveQuery(() => db.tasks.where('pillar').equals(pillar).toArray(), [pillar]) ?? [];
  const open = useEditor();
  const [showDone, setShowDone] = useState(false);
  const pending = tasks.filter((t) => !t.done).sort(sortTasks);
  const done = tasks.filter((t) => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <Button size="sm" onClick={() => open({ type: 'task', defaults: { pillar, date: '' } })}>
          <Plus size={16} /> {label === 'Recordatorios' ? 'Recordatorio' : 'Tarea'}
        </Button>
      </div>
      <Card className="!py-1">
        <TaskList tasks={pending} empty={`No hay ${label.toLowerCase()} pendientes.`} />
      </Card>
      {done.length > 0 && (
        <button className="mt-3 text-sm text-ink-400" onClick={() => setShowDone(!showDone)}>
          {showDone ? 'Ocultar' : 'Ver'} completadas ({done.length})
        </button>
      )}
      {showDone && (
        <Card className="mt-2 !py-1">
          <TaskList tasks={done.slice(0, 50)} />
        </Card>
      )}
    </div>
  );
}

// ---------------- Hábitos ----------------

export function HabitRow({ habit, logs, date = today() }: { habit: Habit; logs: HabitLog[]; date?: string }) {
  const open = useEditor();
  const done = logs.some((l) => l.id === `${habit.id}|${date}` && l.done);
  const streak = habitStreak(habit, logs);
  const p = PILLAR_MAP[habit.pillar];
  const week = startOfWeek(date);
  return (
    <div className="flex items-center gap-3 py-2.5" data-testid="habit-row">
      <Check3 checked={done} onChange={() => toggleHabit(habit, date)} color={p.color} label={`Cumplir ${habit.name}`} />
      <button className="min-w-0 flex-1 text-left" onClick={() => open({ type: 'habit', item: habit })}>
        <p className="truncate text-[15px]">{habit.name}</p>
        <p className="text-xs text-ink-400">
          {habit.kind === 'eliminar' ? 'Evitar' : 'Adquirir'} · {streak > 0 ? `🔥 ${streak} ${streak === 1 ? 'día' : 'días'}` : 'Sin racha'}
        </p>
      </button>
      <div className="hidden gap-1 sm:flex" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(week, i);
          const ok = logs.some((l) => l.id === `${habit.id}|${d}`);
          const due = isHabitDue(habit, d);
          return <span key={i} className={cx('h-2 w-2 rounded-full', ok ? '' : due ? 'bg-ink-200 dark:bg-white/10' : 'bg-transparent')} style={ok ? { background: p.color } : undefined} />;
        })}
      </div>
    </div>
  );
}

// ---------------- Colecciones genéricas ----------------

function entrySubtitle(def: CollectionDef, e: Entry): string {
  const parts: string[] = [];
  for (const f of def.fields) {
    if (f.key === 'title' || f.key === 'body' || f.type === 'image' || f.type === 'rating' || f.type === 'progress') continue;
    const v = e[f.key];
    if (v === '' || v === undefined || v === null || (typeof v === 'number' && v === 0)) continue;
    if (f.type === 'date') parts.push(fmtShort(String(v)));
    else if (f.type === 'number') parts.push(`${f.key === 'number' && f.label === 'Antes de los' ? 'Antes de los ' : ''}${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(Number(v))}${f.suffix ? ` ${f.suffix}` : ''}${f.label === 'Valor' && e.text1 ? ` ${e.text1}` : ''}`);
    else if (f.type === 'url') continue;
    else if (f.key === 'text1' && f.label === 'Unidad') continue;
    else parts.push(String(v));
  }
  return parts.join(' · ');
}

function sortEntries(def: CollectionDef, list: Entry[]) {
  const l = [...list];
  switch (def.sort) {
    case 'date-desc':
      return l.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt.localeCompare(a.createdAt));
    case 'date-asc':
      return l.sort((a, b) => (isDone(def, a) ? 1 : 0) - (isDone(def, b) ? 1 : 0) || (a.date || '9999').localeCompare(b.date || '9999'));
    case 'number-asc':
      return l.sort((a, b) => (a.number || 9999) - (b.number || 9999));
    default:
      return l.sort((a, b) => (isDone(def, a) ? 1 : 0) - (isDone(def, b) ? 1 : 0) || b.createdAt.localeCompare(a.createdAt));
  }
}

export function CollectionChart({ def, entries }: { def: CollectionDef; entries: Entry[] }) {
  const ch = def.chart!;
  const [series, setSeries] = useState<string>('');
  const data = useMemo(() => {
    if (ch.type === 'sum-by-week') {
      const weeks = Array.from({ length: 8 }, (_, i) => startOfWeek(addDays(today(), -7 * (7 - i))));
      const vals = weeks.map((w) => entries.filter((e) => e.date >= w && e.date <= addDays(w, 6)).reduce((a, e) => a + (e[ch.field] || 0), 0));
      return { labels: weeks.map((w) => fmtShort(w).replace(/ \d{4}$/, '')), values: vals };
    }
    if (ch.type === 'value-by-date') {
      const sorted = entries.filter((e) => e.date && e[ch.field]).sort((a, b) => a.date.localeCompare(b.date)).slice(-30);
      return { labels: sorted.map((e) => fmtShort(e.date)), values: sorted.map((e) => e[ch.field]) };
    }
    const titles = [...new Set(entries.map((e) => e.title))];
    const t = series && titles.includes(series) ? series : titles[0];
    const sorted = entries.filter((e) => e.title === t && e.date).sort((a, b) => a.date.localeCompare(b.date));
    return { labels: sorted.map((e) => fmtShort(e.date)), values: sorted.map((e) => e[ch.field]), titles, current: t, unit: sorted[0]?.text1 };
  }, [entries, ch, series]);
  if (!data.values.length || data.values.every((v) => !v)) return null;
  const color = PILLAR_MAP[def.pillar].color;
  return (
    <Card className="mb-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{ch.label}</p>
        {'titles' in data && data.titles && data.titles.length > 1 && (
          <select value={data.current} onChange={(e) => setSeries(e.target.value)} className="max-w-[50%] truncate rounded-lg bg-ink-100 px-2 py-1 text-sm dark:bg-white/[.06]" aria-label="Elegir prueba">
            {data.titles.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        )}
      </div>
      {ch.type === 'sum-by-week' ? (
        <BarChart labels={data.labels} series={[{ name: ch.label, color, values: data.values }]} unit={ch.unit ? ` ${ch.unit}` : ''} height={130} />
      ) : (
        <LineChart labels={data.labels} series={[{ name: ch.label, color, values: data.values }]} unit={'unit' in data && data.unit ? ` ${data.unit}` : ch.unit ? ` ${ch.unit}` : ''} height={130} />
      )}
    </Card>
  );
}

export function CollectionView({ kind }: { kind: string }) {
  const def = COLLECTION_MAP[kind];
  const entries = useLiveQuery(() => db.entries.where('[pillar+kind]').equals([def.pillar, kind]).toArray(), [kind]) ?? [];
  const open = useEditor();
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const statuses = def.fields.find((f) => f.key === 'status')?.options ?? [];
  const list = sortEntries(
    def,
    entries.filter((e) => (!q || `${e.title} ${e.body} ${e.text1}`.toLowerCase().includes(q.toLowerCase())) && (!statusFilter || e.status === statusFilter)),
  );
  const done = entries.filter((e) => isDone(def, e)).length;

  return (
    <div>
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="pt-1 text-sm text-ink-400">
          {def.hint}
          {def.doneStatuses && entries.length > 0 && (
            <span className="ml-1 text-ink-500 dark:text-ink-300">
              {done}/{entries.length} {def.doneStatuses[0].toLowerCase()}
            </span>
          )}
        </p>
        <Button size="sm" onClick={() => open({ type: 'entry', kind })} className="shrink-0">
          <Plus size={16} /> Añadir
        </Button>
      </div>
      {def.chart && <CollectionChart def={def} entries={entries} />}
      {entries.length > 6 && (
        <div className="mb-3 flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar…" className="h-9 min-w-0 flex-1 rounded-xl bg-ink-100 px-3 text-base outline-none dark:bg-white/[.05]" aria-label="Buscar" />
          {statuses.length > 0 && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 rounded-xl bg-ink-100 px-2 text-sm dark:bg-white/[.05]" aria-label="Filtrar por estado">
              <option value="">Todos</option>
              {statuses.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </div>
      )}
      {!entries.length ? (
        <Empty title={`Aún no hay ${def.label.toLowerCase()}`} text="Empieza añadiendo el primero." action={<Button size="sm" onClick={() => open({ type: 'entry', kind })}>Añadir {def.singular}</Button>} />
      ) : def.view === 'gallery' ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {list.map((e) => (
            <button key={e.id} onClick={() => open({ type: 'entry', kind, item: e })} className="group overflow-hidden rounded-2xl border border-ink-200/70 bg-white text-left transition active:scale-[.98] dark:border-white/[.06] dark:bg-ink-850">
              <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-ink-100 to-ink-200 dark:from-ink-800 dark:to-ink-700">
                {e.image ? <img src={e.image} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" loading="lazy" /> : <ImageIcon className="absolute inset-0 m-auto text-ink-300 dark:text-ink-600" size={28} />}
                {e.status && <span className={cx('absolute left-2 top-2 rounded-md px-1.5 py-0.5 text-[10px] font-semibold backdrop-blur', isDone(def, e) ? 'bg-emerald-500/90 text-white' : 'bg-black/50 text-white')}>{e.status}</span>}
              </div>
              <div className="p-2.5">
                <p className="truncate text-sm font-medium">{e.title}</p>
                {e.body && <p className="line-clamp-2 mt-0.5 text-xs text-ink-400">{e.body}</p>}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <Card className="!p-0">
          <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
            {list.map((e) => {
              const prog = def.fields.some((f) => f.type === 'progress');
              const rating = def.fields.find((f) => f.type === 'rating');
              const sub = entrySubtitle(def, e);
              return (
                <button key={e.id} onClick={() => open({ type: 'entry', kind, item: e })} className="block w-full px-4 py-3 text-left transition hover:bg-ink-50 dark:hover:bg-white/[.02]">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className={cx('text-[15px] font-medium', isDone(def, e) && 'text-ink-400')}>{e.title || fmtShort(e.date) || 'Sin título'}</p>
                      {sub && <p className="mt-0.5 truncate text-xs text-ink-400">{sub}</p>}
                      {e.body && <p className="line-clamp-2 mt-1 text-sm text-ink-500 dark:text-ink-300">{e.body}</p>}
                    </div>
                    {e.status && <Chip color={isDone(def, e) ? '#34d399' : undefined}>{e.status}</Chip>}
                    {e.url && (
                      <a href={e.url} target="_blank" rel="noreferrer noopener" onClick={(x) => x.stopPropagation()} className="text-accent" aria-label="Abrir enlace">
                        <ExternalLink size={16} />
                      </a>
                    )}
                  </div>
                  {rating && e[rating.key] ? <div className="mt-1 scale-75 origin-left"><Stars value={Number(e[rating.key])} max={rating.max} /></div> : null}
                  {prog && (
                    <div className="mt-2 flex items-center gap-2">
                      <ProgressBar value={e.progress} color={PILLAR_MAP[def.pillar].color} />
                      <span className="w-9 text-right text-xs tabular-nums text-ink-400">{e.progress}%</span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </Card>
      )}
      {list.length === 0 && entries.length > 0 && <p className="py-4 text-center text-sm text-ink-400">Sin resultados.</p>}
    </div>
  );
}

export { SectionTitle };
