import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Plus, Star } from 'lucide-react';
import { db } from '../db/db';
import type { LifeEvent, Task } from '../db/types';
import { EVENT_KIND_LABEL, useEditor } from '../components/forms';
import { sortTasks, TaskList } from '../components/items';
import { PageHeader } from '../components/Layout';
import { Button, Card, Chip, cx, SectionTitle, Segmented } from '../components/ui';
import { addDays, addMonths, DAYS_SHORT, fmtLong, fmtMonth, fmtShort, monthGrid, monthKey, nextYearly, today, weekDays } from '../lib/dates';
import { PILLAR_MAP } from '../lib/pillars';

type View = 'dia' | 'semana' | 'mes' | 'pendientes';

function eventsOn(events: LifeEvent[], d: string) {
  return events.filter((e) => (e.yearly ? nextYearly(e.date, d) === d : e.date === d));
}

export function TopThree({ tasks }: { tasks: Task[] }) {
  const t = today();
  const top = tasks.filter((x) => x.topDate === t);
  const open = useEditor();
  return (
    <Card className="border-amber-400/20 bg-gradient-to-br from-amber-400/[.07] to-transparent">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold">
          <Star size={16} className="text-amber-400" fill="currentColor" /> Mis 3 prioridades de hoy
        </h3>
        <span className="text-xs text-ink-400">{top.filter((x) => x.done).length}/{top.length}</span>
      </div>
      {top.length ? (
        <TaskList tasks={top.sort(sortTasks)} showDate={false} />
      ) : (
        <p className="py-2 text-sm text-ink-400">Marca con ★ hasta tres tareas: las acciones que harían que hoy merezca la pena.</p>
      )}
      {top.length < 3 && (
        <button onClick={() => open({ type: 'task', defaults: { date: t, topDate: t, priority: 'alta' } })} className="mt-1 flex items-center gap-1 text-sm font-medium text-accent">
          <Plus size={15} /> Añadir prioridad
        </button>
      )}
    </Card>
  );
}

export function PlannerPage() {
  const [view, setView] = useState<View>('dia');
  const [date, setDate] = useState(today());
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const events = useLiveQuery(() => db.events.toArray(), []) ?? [];
  const open = useEditor();
  const t = today();
  const overdue = tasks.filter((x) => !x.done && x.date && x.date < t).sort(sortTasks);
  const step = (n: number) => setDate(view === 'mes' ? addMonths(date, n) : addDays(date, view === 'semana' ? 7 * n : n));
  const title = view === 'mes' ? fmtMonth(date) : view === 'semana' ? `Semana del ${fmtShort(weekDays(date)[0])}` : date === t ? 'Hoy' : fmtLong(date);

  return (
    <div>
      <PageHeader
        title="Planificador"
        subtitle={`${tasks.filter((x) => !x.done).length} pendientes${overdue.length ? ` · ${overdue.length} atrasadas` : ''}`}
        action={
          <Button size="sm" onClick={() => open({ type: 'task', defaults: { date: view === 'pendientes' ? t : date } })}>
            <Plus size={16} /> Tarea
          </Button>
        }
      />
      <Segmented
        value={view}
        onChange={setView}
        className="mb-4"
        options={[
          { value: 'dia', label: 'Día' },
          { value: 'semana', label: 'Semana' },
          { value: 'mes', label: 'Mes' },
          { value: 'pendientes', label: 'Pendientes' },
        ]}
      />
      {view !== 'pendientes' && (
        <div className="mb-3 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => step(-1)} aria-label="Anterior">
            <ChevronLeft size={18} />
          </Button>
          <button onClick={() => setDate(t)} className="text-[15px] font-semibold capitalize" title="Volver a hoy">
            {title}
          </button>
          <Button variant="ghost" size="sm" onClick={() => step(1)} aria-label="Siguiente">
            <ChevronRight size={18} />
          </Button>
        </div>
      )}

      {view === 'dia' && (
        <div className="space-y-3">
          {date === t && <TopThree tasks={tasks} />}
          {date === t && overdue.length > 0 && (
            <Card className="!py-2">
              <p className="pt-1 text-sm font-semibold text-red-500">Atrasadas ({overdue.length})</p>
              <TaskList tasks={overdue} />
            </Card>
          )}
          <DayBlock date={date} tasks={tasks} events={events} />
        </div>
      )}

      {view === 'semana' && (
        <div className="space-y-2">
          {weekDays(date).map((d) => {
            const dt = tasks.filter((x) => x.date === d).sort(sortTasks);
            const de = eventsOn(events, d);
            return (
              <Card key={d} className={cx('!py-2.5', d === t && 'ring-1 ring-accent/50')}>
                <div className="flex items-center justify-between">
                  <button onClick={() => (setDate(d), setView('dia'))} className="text-left">
                    <span className={cx('font-semibold capitalize', d === t && 'text-accent')}>{fmtLong(d)}</span>
                    <span className="ml-2 text-xs text-ink-400">
                      {dt.filter((x) => x.done).length}/{dt.length}
                    </span>
                  </button>
                  <button aria-label={`Añadir tarea el ${fmtLong(d)}`} onClick={() => open({ type: 'task', defaults: { date: d } })} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 dark:hover:bg-white/[.06]">
                    <Plus size={16} />
                  </button>
                </div>
                {de.map((e) => (
                  <EventLine key={e.id} e={e} />
                ))}
                <TaskList tasks={dt} showDate={false} />
              </Card>
            );
          })}
        </div>
      )}

      {view === 'mes' && <MonthView date={date} setDate={setDate} tasks={tasks} events={events} />}

      {view === 'pendientes' && <PendingView tasks={tasks} />}
    </div>
  );
}

function EventLine({ e }: { e: LifeEvent }) {
  const open = useEditor();
  return (
    <button onClick={() => open({ type: 'event', item: e })} className="mt-1.5 flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-sm">
      <span className="h-4 w-1 rounded-full" style={{ background: PILLAR_MAP[e.pillar].color }} />
      <span className="flex-1 truncate">{e.title}</span>
      {e.time && <span className="text-xs text-ink-400">{e.time}</span>}
      <Chip>{EVENT_KIND_LABEL[e.kind]}</Chip>
    </button>
  );
}

function DayBlock({ date, tasks, events }: { date: string; tasks: Task[]; events: LifeEvent[] }) {
  const open = useEditor();
  const dt = tasks.filter((x) => x.date === date).sort(sortTasks);
  const de = eventsOn(events, date);
  return (
    <>
      {de.length > 0 && (
        <Card className="!py-2">
          <p className="pt-1 text-sm font-semibold">Eventos</p>
          {de.map((e) => (
            <EventLine key={e.id} e={e} />
          ))}
        </Card>
      )}
      <Card className="!py-2">
        <div className="flex items-center justify-between pt-1">
          <p className="text-sm font-semibold">Tareas · {dt.filter((x) => x.done).length}/{dt.length}</p>
          <button onClick={() => open({ type: 'event', defaults: { date } })} className="text-xs font-medium text-accent">
            + Evento
          </button>
        </div>
        <TaskList tasks={dt} showDate={false} empty="Nada planificado para este día." />
      </Card>
    </>
  );
}

function MonthView({ date, setDate, tasks, events }: { date: string; setDate: (d: string) => void; tasks: Task[]; events: LifeEvent[] }) {
  const t = today();
  const m = monthKey(date);
  return (
    <div className="space-y-3">
      <Card className="!p-2.5">
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold text-ink-400">
          {DAYS_SHORT.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {monthGrid(date).map((d) => {
            const dt = tasks.filter((x) => x.date === d);
            const pending = dt.filter((x) => !x.done).length;
            const ev = eventsOn(events, d).length;
            const inMonth = d.startsWith(m);
            return (
              <button
                key={d}
                onClick={() => setDate(d)}
                aria-label={fmtLong(d)}
                className={cx('flex aspect-square flex-col items-center justify-center rounded-xl text-sm transition', !inMonth && 'opacity-30', d === date ? 'bg-accent text-white' : d === t ? 'text-accent font-bold' : 'hover:bg-ink-100 dark:hover:bg-white/[.05]')}
              >
                {Number(d.slice(8))}
                <span className="mt-0.5 flex h-1.5 gap-0.5">
                  {pending > 0 && <span className={cx('h-1.5 w-1.5 rounded-full', d === date ? 'bg-white' : d < t ? 'bg-red-400' : 'bg-accent')} />}
                  {dt.length > 0 && pending === 0 && <span className={cx('h-1.5 w-1.5 rounded-full', d === date ? 'bg-white/70' : 'bg-emerald-400')} />}
                  {ev > 0 && <span className={cx('h-1.5 w-1.5 rounded-full', d === date ? 'bg-white' : 'bg-amber-400')} />}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex justify-center gap-3 text-[11px] text-ink-400">
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-accent" /> Pendientes</span>
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Completado</span>
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Evento</span>
        </div>
      </Card>
      <p className="px-1 text-sm font-semibold capitalize">{fmtLong(date)}</p>
      <DayBlock date={date} tasks={tasks} events={events} />
    </div>
  );
}

function PendingView({ tasks }: { tasks: Task[] }) {
  const t = today();
  const pending = tasks.filter((x) => !x.done);
  const groups: [string, Task[]][] = [
    ['Atrasadas', pending.filter((x) => x.date && x.date < t)],
    ['Hoy', pending.filter((x) => x.date === t)],
    ['Próximos 7 días', pending.filter((x) => x.date > t && x.date <= addDays(t, 7))],
    ['Más adelante', pending.filter((x) => x.date > addDays(t, 7))],
    ['Sin fecha', pending.filter((x) => !x.date)],
  ];
  if (!pending.length) return <p className="py-8 text-center text-ink-400">No tienes tareas pendientes. 🎉</p>;
  return (
    <div>
      {groups.map(([label, list]) =>
        list.length ? (
          <div key={label}>
            <SectionTitle>
              <span className={label === 'Atrasadas' ? 'text-red-500' : ''}>
                {label} · {list.length}
              </span>
            </SectionTitle>
            <Card className="!py-1">
              <TaskList tasks={list.sort(sortTasks)} />
            </Card>
          </div>
        ) : null,
      )}
    </div>
  );
}
