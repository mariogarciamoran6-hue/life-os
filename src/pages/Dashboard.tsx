import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate } from 'react-router-dom';
import { BookHeart, Inbox, CalendarClock, ChevronRight, Flame, Info, Plus, Sparkles, Star, Target } from 'lucide-react';
import { db } from '../db/db';
import { HabitRow, sortTasks, TaskList } from '../components/items';
import { useEditor } from '../components/forms';
import { Button, Card, Empty, Field, Input, PillarIcon, ProgressBar, Ring, SectionTitle, Sheet, useUI } from '../components/ui';
import { useSettings } from '../hooks/useSettings';
import { COLLECTION_MAP, isDone } from '../lib/collections';
import { addDays, fmtLong, greeting, nextYearly, relDay, today } from '../lib/dates';
import { loadDemo } from '../lib/demo';
import { computeIndex, DEFAULT_WEIGHTS, goalProgress, isHabitDue, pillarSummaries, type IndexWeights } from '../lib/metrics';
import { PILLAR_MAP, PILLARS } from '../lib/pillars';
import { TopThree } from './Planner';

interface Upcoming {
  id: string;
  date: string;
  title: string;
  kind: string;
  color: string;
  to?: string;
}

export function Dashboard() {
  const s = useSettings();
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const habits = useLiveQuery(() => db.habits.toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.habitLogs.where('date').aboveOrEqual(addDays(today(), -60)).toArray(), []) ?? [];
  const events = useLiveQuery(() => db.events.toArray(), []) ?? [];
  const datedEntries = useLiveQuery(() => db.entries.where('kind').anyOf(['entregas', 'planes', 'viajes', 'experiencias']).toArray(), []) ?? [];
  const recent = useLiveQuery(() => db.entries.orderBy('date').reverse().limit(300).toArray(), []) ?? [];
  const open = useEditor();
  const nav = useNavigate();
  const [explain, setExplain] = useState(false);
  const t = today();

  if (!s.loaded) return null;
  if (!s.onboarded && !s.name) return <Welcome />;

  const index = computeIndex(goals, tasks, habits, logs, s.weights);
  const sums = pillarSummaries(goals, tasks, recent);
  const main = goals.find((g) => g.id === s.mainGoalId);
  const active = goals.filter((g) => g.status === 'activo' && !g.parentId).sort((a, b) => ({ alta: 0, media: 1, baja: 2 })[a.priority] - ({ alta: 0, media: 1, baja: 2 })[b.priority] || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  const todayTasks = tasks.filter((x) => x.date === t && x.topDate !== t).sort(sortTasks);
  const overdue = tasks.filter((x) => !x.done && x.date && x.date < t);
  const habitsToday = habits.filter((h) => isHabitDue(h, t));
  const habitsDone = habitsToday.filter((h) => logs.some((l) => l.id === `${h.id}|${t}`)).length;

  const horizon = addDays(t, 30);
  const upcoming: Upcoming[] = [
    ...events.map((e) => ({ id: e.id, date: e.yearly ? nextYearly(e.date) : e.date, title: e.title, kind: 'Evento', color: PILLAR_MAP[e.pillar].color, to: '/planificador' })),
    ...goals.filter((g) => g.status === 'activo' && g.dueDate).map((g) => ({ id: g.id, date: g.dueDate, title: g.title, kind: 'Fecha límite', color: PILLAR_MAP[g.pillar].color, to: `/objetivos/${g.id}` })),
    ...datedEntries.filter((e) => e.date && !isDone(COLLECTION_MAP[e.kind], e)).map((e) => ({ id: e.id, date: e.date, title: e.title, kind: COLLECTION_MAP[e.kind].singular, color: PILLAR_MAP[e.pillar].color, to: `/pilar/${e.pillar}?tab=${e.kind}` })),
  ]
    .filter((u) => u.date >= t && u.date <= horizon)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  return (
    <div>
      <header className="mb-5">
        <p className="text-sm font-medium capitalize text-ink-400">{fmtLong(t)}</p>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">
          {greeting()}
          {s.name ? `, ${s.name}` : ''}
        </h1>
      </header>

      {/* Índice general + objetivo principal */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <div className="flex items-center gap-4">
            <Ring value={index.value} size={76} stroke={8}>
              <span className="text-lg font-bold tabular-nums">{index.value === null ? '—' : `${index.value}%`}</span>
            </Ring>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <p className="font-semibold">Índice de progreso</p>
                <button aria-label="Cómo se calcula" onClick={() => setExplain(true)} className="grid h-7 w-7 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 dark:hover:bg-white/[.06]">
                  <Info size={16} />
                </button>
              </div>
              <div className="mt-1 space-y-1">
                {index.components.map((c) => (
                  <div key={c.key} className="flex items-center gap-2 text-xs text-ink-400">
                    <span className="w-[68px] shrink-0 truncate">{c.label}</span>
                    <ProgressBar value={c.value ?? 0} height={4} />
                    <span className="w-8 text-right tabular-nums">{c.value === null ? '—' : `${c.value}%`}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
        <Card as={main ? 'button' : 'div'} onClick={main ? () => nav(`/objetivos/${main.id}`) : undefined}>
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-400">
            <Target size={13} /> Mi objetivo principal
          </p>
          {main ? (
            <>
              <p className="mt-1.5 text-lg font-semibold leading-snug">{main.title}</p>
              <div className="mt-2.5 flex items-center gap-2">
                <ProgressBar value={goalProgress(main, goals, tasks)} color={PILLAR_MAP[main.pillar].color} height={8} />
                <span className="text-sm font-semibold tabular-nums">{goalProgress(main, goals, tasks)}%</span>
              </div>
              {main.nextActions[0] && <p className="mt-2 truncate text-sm text-ink-400">Siguiente: {main.nextActions[0]}</p>}
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-400">
              Abre un objetivo y pulsa <b>«Hacer principal»</b> para tenerlo siempre aquí.{' '}
              <Link to="/objetivos" className="font-medium text-accent">
                Ver objetivos
              </Link>
            </p>
          )}
        </Card>
      </div>

      <SectionTitle>Hoy</SectionTitle>
      <div className="space-y-3">
        <DiaryStrip />
        <TopThree tasks={tasks} />
        <Card className="!py-2">
          <div className="flex items-center justify-between pt-1">
            <p className="text-sm font-semibold">
              Tareas del día{overdue.length > 0 && <Link to="/planificador" className="ml-2 text-xs font-medium text-red-500">{overdue.length} atrasadas</Link>}
            </p>
            <button onClick={() => open({ type: 'task', defaults: { date: t } })} className="flex items-center gap-1 text-sm font-medium text-accent">
              <Plus size={15} /> Tarea
            </button>
          </div>
          <TaskList tasks={todayTasks} showDate={false} empty="No hay más tareas para hoy." />
        </Card>
        <Card className="!py-2">
          <div className="flex items-center justify-between pt-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Flame size={15} className="text-orange-400" /> Hábitos de hoy · {habitsDone}/{habitsToday.length}
            </p>
            <Link to="/habitos" className="text-sm font-medium text-accent">
              Ver todos
            </Link>
          </div>
          {habitsToday.length ? (
            <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
              {habitsToday.map((h) => (
                <HabitRow key={h.id} habit={h} logs={logs} />
              ))}
            </div>
          ) : (
            <p className="py-3 text-sm text-ink-400">
              No hay hábitos programados para hoy.{' '}
              <button className="font-medium text-accent" onClick={() => open({ type: 'habit' })}>
                Crear hábito
              </button>
            </p>
          )}
        </Card>
      </div>

      <SectionTitle>Próximos acontecimientos</SectionTitle>
      <Card className="!py-1.5">
        {upcoming.length ? (
          upcoming.map((u) => (
            <button key={u.kind + u.id} onClick={() => u.to && nav(u.to)} className="flex w-full items-center gap-3 py-2 text-left">
              <CalendarClock size={16} style={{ color: u.color }} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate text-[15px]">{u.title}</span>
              <span className="shrink-0 text-xs capitalize text-ink-400">{u.kind}</span>
              <span className="w-16 shrink-0 text-right text-xs font-medium">{relDay(u.date)}</span>
            </button>
          ))
        ) : (
          <p className="py-2.5 text-sm text-ink-400">Nada en los próximos 30 días.</p>
        )}
      </Card>

      <SectionTitle action={<Link to="/objetivos" className="text-sm font-medium text-accent">Todos</Link>}>Objetivos activos</SectionTitle>
      {active.length ? (
        <Card className="!py-1">
          {active.slice(0, 5).map((g) => {
            const p = goalProgress(g, goals, tasks);
            return (
              <button key={g.id} onClick={() => nav(`/objetivos/${g.id}`)} className="flex w-full items-center gap-3 border-b border-ink-100 py-2.5 text-left last:border-0 dark:border-white/[.05]">
                <PillarIcon pillar={g.pillar} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px]">{g.title}</p>
                  <ProgressBar value={p} color={PILLAR_MAP[g.pillar].color} height={4} className="mt-1.5" />
                </div>
                <span className="w-10 text-right text-sm tabular-nums text-ink-400">{p}%</span>
              </button>
            );
          })}
        </Card>
      ) : (
        <Empty icon={<Target size={26} />} title="Sin objetivos activos" action={<Button size="sm" onClick={() => open({ type: 'goal' })}>Crear objetivo</Button>} />
      )}

      <SectionTitle action={<Link to="/estadisticas" className="text-sm font-medium text-accent">Estadísticas</Link>}>Los 8 pilares</SectionTitle>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PILLARS.map((p) => {
          const sm = sums[p.id];
          const stale = !sm.lastActivity || sm.lastActivity < new Date(Date.now() - 14 * 864e5).toISOString();
          return (
            <Card key={p.id} as="button" onClick={() => nav(`/pilar/${p.id}`)} className="!p-3">
              <div className="flex items-center justify-between">
                <PillarIcon pillar={p.id} size={32} />
                <ChevronRight size={16} className="text-ink-300" />
              </div>
              <p className="mt-2 text-sm font-semibold">{p.short}</p>
              <p className="text-[11px] text-ink-400">
                {sm.activeGoals} obj. · {sm.pendingTasks} tareas
              </p>
              <ProgressBar value={sm.avgProgress ?? 0} color={p.color} height={4} className="mt-2" />
              {stale && <p className="mt-1.5 text-[10px] font-medium text-amber-500">Sin actividad reciente</p>}
            </Card>
          );
        })}
      </div>

      {explain && <IndexExplain onClose={() => setExplain(false)} />}
    </div>
  );
}

function Welcome() {
  const s = useSettings();
  const [name, setName] = useState('');
  const { toast } = useUI();
  const start = async (demo: boolean) => {
    await s.set('name', name.trim());
    await s.set('onboarded', true);
    if (demo) {
      await loadDemo();
      toast('Datos de ejemplo cargados. Puedes borrarlos en Ajustes.');
    }
  };
  return (
    <div className="flex min-h-[70dvh] flex-col justify-center">
      <img src="./favicon.svg" alt="" className="mb-6 h-16 w-16" />
      <h1 className="text-4xl font-bold tracking-tight">LIFE OS</h1>
      <p className="mt-2 max-w-md text-lg text-ink-400">Tu centro de control personal. Convierte tu visión de futuro en acciones concretas.</p>
      <Card className="mt-8 max-w-md space-y-4">
        <Field label="¿Cómo te llamas?" hint="Solo se usa para saludarte. Se guarda en este dispositivo.">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" maxLength={40} autoFocus />
        </Field>
        <Button className="w-full" onClick={() => start(false)}>
          Empezar desde cero
        </Button>
        <Button variant="secondary" className="w-full" onClick={() => start(true)}>
          <Sparkles size={16} /> Explorar con datos de ejemplo
        </Button>
        <p className="text-xs text-ink-400">Los datos de ejemplo son ficticios, están marcados con «(ejemplo)» y se eliminan con un botón en Ajustes.</p>
      </Card>
    </div>
  );
}

function IndexExplain({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const [w, setW] = useState<IndexWeights>(s.weights);
  const { toast } = useUI();
  const save = async () => {
    await s.set('weights', w);
    toast('Ponderación guardada');
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Cómo se calcula el índice"
      footer={
        <>
          <Button variant="secondary" onClick={() => setW(DEFAULT_WEIGHTS)}>
            Restablecer
          </Button>
          <Button className="flex-1" onClick={save}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-[15px]">
        <p className="text-ink-500 dark:text-ink-300">
          No es una nota de éxito vital: es una media ponderada y transparente de tres medidas objetivas. Los componentes sin datos se excluyen en lugar de inventarse.
        </p>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-500 dark:text-ink-300">
          <li><b>Objetivos activos</b>: progreso medio de tus objetivos principales activos, ponderado por el peso de su pilar.</li>
          <li><b>Hábitos</b>: % de hábitos programados que cumpliste en los últimos 7 días.</li>
          <li><b>Tareas</b>: % de tareas con fecha en los últimos 7 días que están completadas.</li>
        </ol>
        <p className="rounded-xl bg-ink-50 p-3 text-sm dark:bg-white/[.04]">Índice = (Objetivos × peso + Hábitos × peso + Tareas × peso) ÷ suma de pesos</p>
        {(['goals', 'habits', 'tasks'] as const).map((k) => (
          <Field key={k} label={`${{ goals: 'Objetivos', habits: 'Hábitos', tasks: 'Tareas' }[k]}: peso ${w[k]}`}>
            <input type="range" min={0} max={100} step={5} value={w[k]} onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })} className="w-full accent-accent" aria-label={`Peso de ${k}`} />
          </Field>
        ))}
        <div>
          <p className="mb-2 text-[13px] font-medium text-ink-500 dark:text-ink-300">Importancia de cada pilar en el componente de objetivos (0 = no cuenta)</p>
          <div className="space-y-2">
            {PILLARS.map((p) => (
              <div key={p.id} className="flex items-center gap-3">
                <span className="w-28 truncate text-sm">{p.short}</span>
                <input type="range" min={0} max={3} step={0.5} value={w.pillars[p.id]} onChange={(e) => setW({ ...w, pillars: { ...w.pillars, [p.id]: Number(e.target.value) } })} className="flex-1 accent-accent" aria-label={`Peso de ${p.short}`} />
                <span className="w-8 text-right text-sm tabular-nums">×{w.pillars[p.id]}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-ink-400">
          <Star size={12} /> Ajusta los pesos según lo que hoy es importante para ti.
        </p>
      </div>
    </Sheet>
  );
}

function DiaryStrip() {
  const nav = useNavigate();
  const entry = useLiveQuery(() => db.journal.where('date').equals(today()).first(), []);
  const inbox = useLiveQuery(() => db.captures.where('status').equals('pendiente').count(), []) ?? 0;
  return (
    <div className="grid grid-cols-[1fr_auto] gap-2">
      <Card as="button" onClick={() => nav(entry ? `/diario/${entry.id}` : '/diario/nuevo?modo=grabar')} className="flex items-center gap-3 !py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
          <BookHeart size={20} />
        </span>
        <span className="min-w-0">
          <span className="block font-medium">{entry ? (entry.status === 'guardada' ? 'Diario de hoy guardado' : 'Diario de hoy por revisar') : 'Grabar mi día'}</span>
          <span className="block truncate text-xs text-ink-400">{entry ? entry.title || 'Abrir entrada' : 'Cuéntalo en voz alta o escríbelo'}</span>
        </span>
      </Card>
      <Card as="button" onClick={() => nav('/bandeja')} className="relative flex w-auto flex-col items-center justify-center gap-0.5 !px-4 !py-3">
        <Inbox size={20} className="text-ink-400" />
        <span className="text-[11px] text-ink-400">Bandeja</span>
        {inbox > 0 && <span className="absolute right-2 top-2 rounded-full bg-red-500 px-1.5 text-[11px] font-semibold leading-[18px] text-white">{inbox}</span>}
      </Card>
    </div>
  );
}
