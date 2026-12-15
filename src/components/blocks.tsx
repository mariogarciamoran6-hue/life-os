import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { CalendarPlus, Flame, Plus, Repeat } from 'lucide-react';
import { db } from '../db/db';
import type { LifeEvent, PillarId } from '../db/types';
import { fmtShort, nextYearly, relDay, today } from '../lib/dates';
import { EVENT_KIND_LABEL, useEditor } from './forms';
import { HabitRow } from './items';
import { Button, Card, Chip, Empty } from './ui';

/** Fechas, competiciones y eventos de un pilar. */
export function PillarEvents({ pillar, kind, label = 'eventos' }: { pillar: PillarId; kind?: LifeEvent['kind']; label?: string }) {
  const events = useLiveQuery(() => db.events.where('pillar').equals(pillar).toArray(), [pillar]) ?? [];
  const open = useEditor();
  const t = today();
  const list = events
    .filter((e) => !kind || e.kind === kind)
    .map((e) => ({ e, next: e.yearly ? nextYearly(e.date) : e.date }))
    .sort((a, b) => {
      const ap = a.next < t ? 1 : 0;
      const bp = b.next < t ? 1 : 0;
      return ap - bp || (ap ? b.next.localeCompare(a.next) : a.next.localeCompare(b.next));
    });
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <Button size="sm" onClick={() => open({ type: 'event', defaults: { pillar, kind: kind ?? 'evento', yearly: kind === 'fecha-importante' } })}>
          <Plus size={16} /> Añadir
        </Button>
      </div>
      {!list.length ? (
        <Empty icon={<CalendarPlus size={26} />} title={`Sin ${label}`} text="Las próximas fechas aparecerán también en tu inicio." />
      ) : (
        <Card className="!p-0">
          <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
            {list.map(({ e, next }) => (
              <button key={e.id} onClick={() => open({ type: 'event', item: e })} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <div className="w-12 shrink-0 text-center">
                  <p className="text-lg font-semibold leading-none">{Number(next.slice(8))}</p>
                  <p className="mt-0.5 text-[11px] uppercase text-ink-400">{fmtShort(next).split(' ')[1]}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <p className={next < t ? 'text-ink-400' : 'font-medium'}>{e.title}</p>
                  <p className="text-xs text-ink-400">
                    {relDay(next)}
                    {e.time && ` · ${e.time}`}
                  </p>
                </div>
                {e.yearly && <Repeat size={14} className="text-ink-400" aria-label="Anual" />}
                <Chip>{EVENT_KIND_LABEL[e.kind]}</Chip>
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

/** Hábitos de un pilar con acceso al calendario completo. */
export function PillarHabits({ pillar, label = 'hábitos' }: { pillar: PillarId; label?: string }) {
  const habits = useLiveQuery(() => db.habits.where('pillar').equals(pillar).toArray(), [pillar]) ?? [];
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []) ?? [];
  const open = useEditor();
  const active = habits.filter((h) => !h.archived);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <Link to="/habitos" className="text-sm font-medium text-accent">
          Calendario y estadísticas →
        </Link>
        <Button size="sm" onClick={() => open({ type: 'habit', defaults: { pillar } })}>
          <Plus size={16} /> Hábito
        </Button>
      </div>
      {!active.length ? (
        <Empty icon={<Flame size={26} />} title={`Sin ${label}`} text="Crea hábitos y márcalos cada día." />
      ) : (
        <Card className="!py-1">
          <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
            {active.map((h) => (
              <HabitRow key={h.id} habit={h} logs={logs} />
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
