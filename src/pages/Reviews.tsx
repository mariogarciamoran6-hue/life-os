import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarCheck, ChevronRight, ClipboardList, Trash2 } from 'lucide-react';
import { db } from '../db/db';
import { now, stamp } from '../db/repo';
import type { PillarId, Review, ReviewType } from '../db/types';
import { HBars, Radar } from '../components/charts';
import { PageHeader } from '../components/Layout';
import { Button, Card, Chip, Empty, SectionTitle, Segmented, Textarea, useUI } from '../components/ui';
import { addDays, addMonths, fmtLong, fmtMonth, fmtShort, monthDays, monthKey, startOfWeek, today } from '../lib/dates';
import { goalProgress, habitCompliance, neglectedPillars, pillarSummaries } from '../lib/metrics';
import { PILLAR_MAP, PILLARS } from '../lib/pillars';

export const QUESTIONS: Record<ReviewType, { key: string; q: string }[]> = {
  diaria: [
    { key: 'logros', q: '¿Qué he conseguido hoy?' },
    { key: 'pendiente', q: '¿Qué ha quedado pendiente?' },
    { key: 'aprendido', q: '¿Qué he aprendido?' },
    { key: 'mejorar', q: '¿Qué puedo mejorar mañana?' },
  ],
  semanal: [
    { key: 'avances', q: '¿Qué objetivos he avanzado?' },
    { key: 'descuidados', q: '¿Qué pilares he descuidado?' },
    { key: 'funcionado', q: '¿Qué ha funcionado?' },
    { key: 'cambiar', q: '¿Qué debo cambiar?' },
    { key: 'p1', q: 'Prioridad 1 para la próxima semana' },
    { key: 'p2', q: 'Prioridad 2 para la próxima semana' },
    { key: 'p3', q: 'Prioridad 3 para la próxima semana' },
  ],
  mensual: [
    { key: 'objetivos', q: 'Evolución de mis objetivos' },
    { key: 'habitos', q: 'Evolución de mis hábitos' },
    { key: 'logros', q: 'Principales logros' },
    { key: 'dificultades', q: 'Dificultades' },
    { key: 'prioridades', q: 'Nuevas prioridades' },
  ],
};

const TYPE_LABEL: Record<ReviewType, string> = { diaria: 'Diaria', semanal: 'Semanal', mensual: 'Mensual' };

export function currentPeriod(type: ReviewType, d = today()) {
  return type === 'diaria' ? d : type === 'semanal' ? startOfWeek(d) : monthKey(d);
}

export function periodLabel(type: ReviewType, p: string) {
  if (type === 'diaria') return fmtLong(p);
  if (type === 'semanal') return `Semana del ${fmtShort(p)} al ${fmtShort(addDays(p, 6))}`;
  return fmtMonth(p);
}

function periodRange(type: ReviewType, p: string): [string, string] {
  if (type === 'diaria') return [p, p];
  if (type === 'semanal') return [p, addDays(p, 6)];
  const days = monthDays(`${p}-01`);
  return [days[0], days[days.length - 1]];
}

export function ReviewsPage() {
  const [type, setType] = useState<ReviewType>('diaria');
  const reviews = useLiveQuery(() => db.reviews.where('type').equals(type).toArray(), [type]) ?? [];
  const nav = useNavigate();
  const cur = currentPeriod(type);
  const done = reviews.some((r) => r.period === cur);
  const sorted = [...reviews].sort((a, b) => b.period.localeCompare(a.period));
  const prevPeriod = type === 'diaria' ? addDays(cur, -1) : type === 'semanal' ? addDays(cur, -7) : monthKey(addMonths(`${cur}-01`, -1));
  const prevDone = reviews.some((r) => r.period === prevPeriod);

  return (
    <div>
      <PageHeader back title="Revisiones" subtitle="Reflexiona, aprende y ajusta el rumbo." />
      <Segmented value={type} onChange={setType} className="mb-4" options={(['diaria', 'semanal', 'mensual'] as ReviewType[]).map((v) => ({ value: v, label: TYPE_LABEL[v] }))} />
      <Card className="border-accent/20 bg-gradient-to-br from-accent/[.08] to-transparent">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-accent/15 text-accent">
            <CalendarCheck size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Revisión {TYPE_LABEL[type].toLowerCase()}</p>
            <p className="truncate text-sm capitalize text-ink-400">{periodLabel(type, cur)}</p>
          </div>
          <Button size="sm" onClick={() => nav(`/revisiones/${type}/${cur}`)}>
            {done ? 'Editar' : 'Empezar'}
          </Button>
        </div>
        {!prevDone && (
          <button onClick={() => nav(`/revisiones/${type}/${prevPeriod}`)} className="mt-3 text-sm text-accent">
            ¿Te faltó la anterior? Hacer revisión de {type === 'diaria' ? 'ayer' : type === 'semanal' ? 'la semana pasada' : 'el mes pasado'} →
          </button>
        )}
      </Card>
      <SectionTitle>Historial ({reviews.length})</SectionTitle>
      {!sorted.length ? (
        <Empty icon={<ClipboardList size={26} />} title="Aún no hay revisiones" text="Todas tus revisiones quedan guardadas para consultar tu evolución." />
      ) : (
        <Card className="!p-0">
          <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
            {sorted.map((r) => {
              const first = QUESTIONS[type].map((q) => r.answers[q.key]).find(Boolean);
              return (
                <button key={r.id} onClick={() => nav(`/revisiones/${type}/${r.period}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium capitalize">{periodLabel(type, r.period)}</p>
                    {first && <p className="truncate text-sm text-ink-400">{first}</p>}
                  </div>
                  <ChevronRight size={16} className="text-ink-300" />
                </button>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}

export function ReviewEditor() {
  const { type = 'diaria', period = '' } = useParams() as { type: ReviewType; period: string };
  const existing = useLiveQuery(() => db.reviews.where('[type+period]').equals([type, period]).first(), [type, period]);
  const prevMonth = type === 'mensual' ? monthKey(addMonths(`${period}-01`, -1)) : '';
  const prevReview = useLiveQuery(() => (prevMonth ? db.reviews.where('[type+period]').equals(['mensual', prevMonth]).first() : undefined), [prevMonth]);
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const habits = useLiveQuery(() => db.habits.toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []) ?? [];
  const entries = useLiveQuery(() => db.entries.toArray(), []) ?? [];
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [ratings, setRatings] = useState<Partial<Record<PillarId, number>>>({});
  const [loaded, setLoaded] = useState(false);
  const nav = useNavigate();
  const { toast, confirm } = useUI();
  const valid = QUESTIONS[type] && (type === 'mensual' ? /^\d{4}-\d{2}$/.test(period) : /^\d{4}-\d{2}-\d{2}$/.test(period));

  useEffect(() => {
    if (existing === undefined || loaded) return;
    setAnswers(existing?.answers ?? {});
    setRatings(existing?.ratings ?? {});
    setLoaded(true);
  }, [existing, loaded]);

  const [from, to] = valid ? periodRange(type, period) : ['', ''];
  const ctx = useMemo(() => {
    if (!valid) return null;
    const fromIso = new Date(`${from}T00:00:00`).toISOString();
    const toIso = new Date(`${addDays(to, 1)}T00:00:00`).toISOString();
    const inRange = (iso: string) => iso >= fromIso && iso < toIso;
    const advanced = goals.filter((g) => g.history.some((h) => inRange(h.date)));
    const doneTasks = tasks.filter((t) => t.done && t.doneAt && inRange(t.doneAt));
    const plannedTasks = tasks.filter((t) => t.date >= from && t.date <= to);
    const activity = [...entries.filter((e) => inRange(e.updatedAt)), ...goals.filter((g) => inRange(g.updatedAt)), ...tasks.filter((t) => inRange(t.updatedAt))];
    const sums = pillarSummaries([], [], activity.map((a) => ({ pillar: a.pillar, updatedAt: a.updatedAt })));
    const neglected = neglectedPillars(sums, fromIso);
    const hc = habitCompliance(habits.filter((h) => !h.archived), logs, from, to > today() ? today() : to);
    const perHabit = habits
      .filter((h) => !h.archived)
      .map((h) => ({ label: h.name, value: habitCompliance([h], logs, from, to > today() ? today() : to).rate, color: PILLAR_MAP[h.pillar].color }));
    const goalEvolution = goals
      .filter((g) => !g.parentId && g.status !== 'pausado')
      .map((g) => {
        const before = [...g.history].filter((h) => h.date < fromIso).sort((a, b) => a.date.localeCompare(b.date)).pop()?.progress ?? 0;
        return { g, before, now: goalProgress(g, goals, tasks) };
      })
      .filter((x) => x.now !== x.before || x.g.history.some((h) => inRange(h.date)));
    return { advanced, doneTasks, plannedTasks, neglected, hc, perHabit, goalEvolution };
  }, [valid, from, to, goals, tasks, habits, logs, entries]);

  if (!valid) return <Empty title="Revisión no válida" action={<Button onClick={() => nav('/revisiones')}>Volver</Button>} />;

  const save = async () => {
    const clean = Object.fromEntries(Object.entries(answers).filter(([, v]) => v.trim()));
    if (!Object.keys(clean).length && !Object.keys(ratings).length) return toast('Escribe al menos una respuesta.', 'error');
    try {
      if (existing) await db.reviews.put({ ...existing, answers: clean, ratings, updatedAt: now() });
      else await db.reviews.add(stamp({ type, period, answers: clean, ratings }) as Review);
      toast('Revisión guardada');
      nav('/revisiones', { replace: true });
    } catch (e) {
      toast(`No se pudo guardar: ${(e as Error).message}`, 'error');
    }
  };
  const del = async () => {
    if (!existing || !(await confirm({ title: '¿Eliminar esta revisión?', confirm: 'Eliminar', danger: true }))) return;
    await db.reviews.delete(existing.id);
    nav('/revisiones', { replace: true });
  };

  return (
    <div>
      <PageHeader
        back
        title={`Revisión ${TYPE_LABEL[type].toLowerCase()}`}
        subtitle={<span className="capitalize">{periodLabel(type, period)}</span>}
        action={
          existing ? (
            <Button variant="ghost" size="sm" onClick={del} aria-label="Eliminar revisión">
              <Trash2 size={18} />
            </Button>
          ) : undefined
        }
      />

      {ctx && type !== 'diaria' && (
        <Card className="mb-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Datos del periodo</p>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-ink-50 p-2 dark:bg-white/[.04]">
              <p className="text-lg font-semibold">{ctx.doneTasks.length}</p>
              <p className="text-[11px] text-ink-400">Tareas hechas</p>
            </div>
            <div className="rounded-xl bg-ink-50 p-2 dark:bg-white/[.04]">
              <p className="text-lg font-semibold">{ctx.advanced.length}</p>
              <p className="text-[11px] text-ink-400">Objetivos con avances</p>
            </div>
            <div className="rounded-xl bg-ink-50 p-2 dark:bg-white/[.04]">
              <p className="text-lg font-semibold">{ctx.hc.rate === null ? '—' : `${ctx.hc.rate}%`}</p>
              <p className="text-[11px] text-ink-400">Hábitos</p>
            </div>
          </div>
          {ctx.advanced.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {ctx.advanced.map((g) => (
                <Chip key={g.id} color={PILLAR_MAP[g.pillar].color}>
                  {g.title}
                </Chip>
              ))}
            </div>
          )}
          <div>
            <p className="mb-1 text-sm">Pilares sin actividad registrada en el periodo:</p>
            {ctx.neglected.length ? (
              <div className="flex flex-wrap gap-1.5">
                {ctx.neglected.map((p) => (
                  <Chip key={p} color="#fbbf24">
                    {PILLAR_MAP[p].short}
                  </Chip>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-400">Has tenido actividad en los ocho pilares. 👏</p>
            )}
          </div>
          {type === 'mensual' && ctx.goalEvolution.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm">Evolución de objetivos este mes:</p>
              <div className="space-y-1 text-sm">
                {ctx.goalEvolution.map(({ g, before, now: n }) => (
                  <div key={g.id} className="flex justify-between gap-2">
                    <span className="truncate">{g.title}</span>
                    <span className="shrink-0 tabular-nums text-ink-400">
                      {before}% → <b className={n > before ? 'text-emerald-500' : ''}>{n}%</b>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {type === 'mensual' && ctx.perHabit.length > 0 && (
            <div>
              <p className="mb-1.5 text-sm">Cumplimiento de hábitos este mes:</p>
              <HBars items={ctx.perHabit} max={100} />
            </div>
          )}
        </Card>
      )}

      <div className="space-y-3">
        {QUESTIONS[type].map((q) => (
          <Card key={q.key} className="!p-3.5">
            <label className="block">
              <span className="mb-1.5 block font-medium">{q.q}</span>
              <Textarea rows={q.key.match(/^p\d$/) ? 1 : 3} value={answers[q.key] ?? ''} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.value })} className="!border-0 !bg-ink-50 dark:!bg-white/[.04]" />
            </label>
          </Card>
        ))}
      </div>

      {type === 'mensual' && (
        <>
          <SectionTitle>Balance de mis ocho pilares</SectionTitle>
          <Card>
            <p className="mb-3 text-sm text-ink-400">Puntúa de 1 a 10 tu satisfacción en cada pilar este mes. {prevReview && 'La línea discontinua es el mes anterior.'}</p>
            <Radar axes={PILLARS.map((p) => ({ label: p.short, color: p.color }))} values={PILLARS.map((p) => ratings[p.id] ?? null)} compare={prevReview ? PILLARS.map((p) => prevReview.ratings[p.id] ?? null) : undefined} />
            <div className="mt-3 space-y-2.5">
              {PILLARS.map((p) => (
                <div key={p.id} className="flex items-center gap-3">
                  <span className="w-24 truncate text-sm">{p.short}</span>
                  <input type="range" min={1} max={10} value={ratings[p.id] ?? 5} onChange={(e) => setRatings({ ...ratings, [p.id]: Number(e.target.value) })} className="flex-1" style={{ accentColor: p.color }} aria-label={`Puntuación ${p.short}`} />
                  <span className="w-6 text-right text-sm font-semibold tabular-nums">{ratings[p.id] ?? '–'}</span>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 mt-4 bg-gradient-to-t from-ink-50 via-ink-50 to-transparent px-4 pb-2 pt-6 dark:from-ink-900 dark:via-ink-900" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 64px)' }}>
        <Button className="w-full" onClick={save}>
          Guardar revisión
        </Button>
      </div>
    </div>
  );
}

export { monthKey };
