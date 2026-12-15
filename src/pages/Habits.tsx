import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Flame, Plus } from 'lucide-react';
import { db } from '../db/db';
import { toggleHabit } from '../db/repo';
import type { Habit, HabitLog } from '../db/types';
import { BarChart } from '../components/charts';
import { useEditor } from '../components/forms';
import { HabitRow } from '../components/items';
import { PageHeader } from '../components/Layout';
import { Button, Card, Chip, cx, Empty, SectionTitle } from '../components/ui';
import { addDays, addMonths, DAYS_SHORT, fmtMonth, fmtShort, monthGrid, monthKey, relDay, startOfWeek, today } from '../lib/dates';
import { habitCompliance, habitStreak, isHabitDue } from '../lib/metrics';
import { PILLAR_MAP } from '../lib/pillars';

function bestStreak(h: Habit, logs: HabitLog[]): number {
  const set = new Set(logs.filter((l) => l.habitId === h.id).map((l) => l.date));
  let best = 0;
  let cur = 0;
  for (let d = h.createdAt.slice(0, 10); d <= today(); d = addDays(d, 1)) {
    if (!isHabitDue(h, d)) continue;
    if (set.has(d)) best = Math.max(best, ++cur);
    else if (d !== today()) cur = 0;
  }
  return best;
}

export function HabitsPage() {
  const habits = useLiveQuery(() => db.habits.toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []) ?? [];
  const open = useEditor();
  const [date, setDate] = useState(today());
  const [month, setMonth] = useState(today());
  const [showArchived, setShowArchived] = useState(false);
  const t = today();
  const active = habits.filter((h) => !h.archived);
  const archived = habits.filter((h) => h.archived);
  const due = active.filter((h) => isHabitDue(h, date));
  const c7 = habitCompliance(active, logs, addDays(t, -6), t);
  const c30 = habitCompliance(active, logs, addDays(t, -29), t);
  const weeks = Array.from({ length: 8 }, (_, i) => startOfWeek(addDays(t, -7 * (7 - i))));
  const weekly = weeks.map((w) => habitCompliance(active, logs, w, addDays(w, 6) > t ? t : addDays(w, 6)).rate);

  return (
    <div>
      <PageHeader
        back
        title="Hábitos"
        subtitle="Constancia y disciplina, día a día."
        action={
          <Button size="sm" onClick={() => open({ type: 'habit' })}>
            <Plus size={16} /> Hábito
          </Button>
        }
      />
      {!habits.length ? (
        <Empty icon={<Flame size={28} />} title="Aún no tienes hábitos" text="Crea hábitos que quieras adquirir o eliminar y márcalos cada día." action={<Button size="sm" onClick={() => open({ type: 'habit' })}>Crear hábito</Button>} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <Card className="!p-3.5">
              <p className="text-xs text-ink-400">Últimos 7 días</p>
              <p className="text-2xl font-bold tabular-nums">{c7.rate === null ? '—' : `${c7.rate}%`}</p>
              <p className="text-[11px] text-ink-400">{c7.done} de {c7.due} cumplidos</p>
            </Card>
            <Card className="!p-3.5">
              <p className="text-xs text-ink-400">Últimos 30 días</p>
              <p className="text-2xl font-bold tabular-nums">{c30.rate === null ? '—' : `${c30.rate}%`}</p>
              <p className="text-[11px] text-ink-400">{c30.done} de {c30.due} cumplidos</p>
            </Card>
          </div>

          <div className="mb-2 mt-5 flex items-center justify-between">
            <Button variant="ghost" size="sm" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>
              <ChevronLeft size={18} />
            </Button>
            <button className="font-semibold" onClick={() => setDate(t)}>
              {relDay(date)}
            </button>
            <Button variant="ghost" size="sm" aria-label="Día siguiente" disabled={date >= t} onClick={() => setDate(addDays(date, 1))}>
              <ChevronRight size={18} />
            </Button>
          </div>
          <Card className="!py-1">
            {due.length ? (
              <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
                {due.map((h) => (
                  <HabitRow key={h.id} habit={h} logs={logs} date={date} />
                ))}
              </div>
            ) : (
              <p className="py-3 text-sm text-ink-400">No hay hábitos programados este día.</p>
            )}
          </Card>

          <SectionTitle>Cumplimiento semanal</SectionTitle>
          <Card>
            <BarChart labels={weeks.map((w) => fmtShort(w))} series={[{ name: 'Cumplimiento', color: '#a78bfa', values: weekly }]} unit="%" height={130} />
          </Card>

          <div className="mb-2.5 mt-6 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-400">Calendario</h2>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" aria-label="Mes anterior" onClick={() => setMonth(addMonths(month, -1))}>
                <ChevronLeft size={16} />
              </Button>
              <span className="w-28 text-center text-sm font-medium capitalize">{fmtMonth(month)}</span>
              <Button variant="ghost" size="sm" aria-label="Mes siguiente" onClick={() => setMonth(addMonths(month, 1))}>
                <ChevronRight size={16} />
              </Button>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {active.map((h) => (
              <HabitCalendar key={h.id} habit={h} logs={logs} month={month} />
            ))}
          </div>

          {archived.length > 0 && (
            <>
              <button className="mt-5 text-sm text-ink-400" onClick={() => setShowArchived(!showArchived)}>
                {showArchived ? 'Ocultar' : 'Ver'} archivados ({archived.length})
              </button>
              {showArchived && (
                <Card className="mt-2 !py-1">
                  {archived.map((h) => (
                    <button key={h.id} onClick={() => open({ type: 'habit', item: h })} className="block w-full border-b border-ink-100 py-2.5 text-left text-ink-400 last:border-0 dark:border-white/[.05]">
                      {h.name}
                    </button>
                  ))}
                </Card>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function HabitCalendar({ habit, logs, month }: { habit: Habit; logs: HabitLog[]; month: string }) {
  const open = useEditor();
  const p = PILLAR_MAP[habit.pillar];
  const set = new Set(logs.filter((l) => l.habitId === habit.id).map((l) => l.date));
  const m = monthKey(month);
  const t = today();
  const days = monthGrid(month);
  const inMonth = days.filter((d) => d.startsWith(m) && d <= t);
  const dueM = inMonth.filter((d) => isHabitDue(habit, d));
  const doneM = dueM.filter((d) => set.has(d)).length;
  const streak = habitStreak(habit, logs);
  const best = bestStreak(habit, logs);
  return (
    <Card className="!p-3.5">
      <button className="mb-2 flex w-full items-center justify-between text-left" onClick={() => open({ type: 'habit', item: habit })}>
        <span className="truncate font-medium">{habit.name}</span>
        <Chip color={p.color}>{dueM.length ? `${Math.round((doneM / dueM.length) * 100)}%` : '—'}</Chip>
      </button>
      <div className="grid grid-cols-7 gap-1 text-center">
        {DAYS_SHORT.map((d) => (
          <span key={d} className="text-[9px] font-semibold text-ink-400">
            {d}
          </span>
        ))}
        {days.map((d) => {
          const out = !d.startsWith(m);
          const done = set.has(d);
          const due = isHabitDue(habit, d);
          const future = d > t;
          return (
            <button
              key={d}
              disabled={out || future}
              onClick={() => toggleHabit(habit, d)}
              aria-label={`${habit.name} ${d}${done ? ' cumplido' : ''}`}
              className={cx('aspect-square rounded-md text-[10px] tabular-nums transition', out && 'invisible', !done && (due && !future ? 'bg-ink-100 text-ink-400 dark:bg-white/[.06]' : 'text-ink-300 dark:text-ink-600'), d === t && 'ring-1 ring-accent')}
              style={done ? { background: p.color, color: '#fff' } : undefined}
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-ink-400">
        Racha actual {streak} · Mejor racha {best} · {habit.kind === 'eliminar' ? 'Hábito a eliminar' : 'Hábito a adquirir'}
      </p>
    </Card>
  );
}
