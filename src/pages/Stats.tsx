import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db/db';
import { BarChart, HBars, LineChart, Radar } from '../components/charts';
import { PageHeader } from '../components/Layout';
import { Card, SectionTitle } from '../components/ui';
import { addDays, fmtMonthShort, fmtShort, lastNMonths, startOfWeek, today } from '../lib/dates';
import { goalProgress, habitCompliance } from '../lib/metrics';
import { PILLAR_MAP, PILLARS } from '../lib/pillars';
import { monthTotals } from './Finance';

export function StatsPage() {
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const habits = useLiveQuery(() => db.habits.toArray(), []) ?? [];
  const logs = useLiveQuery(() => db.habitLogs.toArray(), []) ?? [];
  const entries = useLiveQuery(() => db.entries.toArray(), []) ?? [];
  const txs = useLiveQuery(() => db.transactions.toArray(), []) ?? [];
  const reviews = useLiveQuery(() => db.reviews.toArray(), []) ?? [];
  const t = today();

  const weeks = Array.from({ length: 8 }, (_, i) => startOfWeek(addDays(t, -7 * (7 - i))));
  const wl = weeks.map((w) => fmtShort(w));
  const doneByWeek = weeks.map((w) => tasks.filter((x) => x.done && x.doneAt && x.doneAt.slice(0, 10) >= w && x.doneAt.slice(0, 10) <= addDays(w, 6)).length);
  const plannedByWeek = weeks.map((w) => tasks.filter((x) => x.date >= w && x.date <= addDays(w, 6)).length);
  const active = habits.filter((h) => !h.archived);
  const habitByWeek = weeks.map((w) => habitCompliance(active, logs, w, addDays(w, 6) > t ? t : addDays(w, 6)).rate);

  const top = goals.filter((g) => !g.parentId);
  const byStatus = [
    { label: 'Activos', value: top.filter((g) => g.status === 'activo').length, color: '#60a5fa' },
    { label: 'En pausa', value: top.filter((g) => g.status === 'pausado').length, color: '#fbbf24' },
    { label: 'Completados', value: top.filter((g) => g.status === 'completado').length, color: '#34d399' },
  ];
  const byPillar = PILLARS.map((p) => {
    const gs = top.filter((g) => g.pillar === p.id && g.status === 'activo');
    return { label: p.short, value: gs.length ? Math.round(gs.reduce((a, g) => a + goalProgress(g, goals, tasks), 0) / gs.length) : null, color: p.color };
  });

  // actividad en los últimos 30 días por pilar (registros creados o modificados)
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const activity = PILLARS.map((p) => ({
    label: p.short,
    color: p.color,
    value: [...goals, ...tasks, ...entries, ...habits].filter((x) => x.pillar === p.id && x.updatedAt >= since).length + logs.filter((l) => l.date >= since.slice(0, 10) && habits.find((h) => h.id === l.habitId)?.pillar === p.id).length,
  }));

  const monthly = reviews.filter((r) => r.type === 'mensual' && Object.keys(r.ratings).length).sort((a, b) => b.period.localeCompare(a.period));
  const last = monthly[0];
  const prev = monthly[1];

  const months = lastNMonths(6);
  const fin = months.map((m) => monthTotals(txs, m));

  return (
    <div>
      <PageHeader back title="Estadísticas" subtitle="Tu evolución en datos." />

      <SectionTitle>Equilibrio de los pilares</SectionTitle>
      <Card>
        {last ? (
          <>
            <Radar axes={PILLARS.map((p) => ({ label: p.short, color: p.color }))} values={PILLARS.map((p) => last.ratings[p.id] ?? null)} compare={prev ? PILLARS.map((p) => prev.ratings[p.id] ?? null) : undefined} />
            <p className="mt-1 text-center text-xs text-ink-400">Tu valoración (1-10) en la revisión mensual de {last.period}{prev ? `, comparada con ${prev.period}` : ''}.</p>
          </>
        ) : (
          <p className="py-2 text-sm text-ink-400">
            El radar se basa en tu propia valoración de cada pilar. Haz una <Link to="/revisiones" className="font-medium text-accent">revisión mensual</Link> para verlo.
          </p>
        )}
      </Card>

      <SectionTitle>Actividad por pilar (30 días)</SectionTitle>
      <Card>
        <HBars items={activity} unit="" />
        <p className="mt-3 text-[11px] text-ink-400">Número de registros creados o actualizados (tareas, objetivos, hábitos y entradas). Un pilar sin actividad puede estar descuidado.</p>
      </Card>

      <SectionTitle>Tareas por semana</SectionTitle>
      <Card>
        <BarChart
          labels={wl}
          series={[
            { name: 'Planificadas', color: '#4b5568', values: plannedByWeek },
            { name: 'Completadas', color: '#3b82f6', values: doneByWeek },
          ]}
        />
      </Card>

      <SectionTitle>Cumplimiento de hábitos</SectionTitle>
      <Card>
        {habitByWeek.some((v) => v !== null) ? <LineChart labels={wl} series={[{ name: 'Hábitos', color: '#a78bfa', values: habitByWeek }]} unit="%" /> : <p className="text-sm text-ink-400">Sin hábitos registrados.</p>}
      </Card>

      <SectionTitle>Objetivos</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <p className="mb-3 text-sm font-medium">Por estado</p>
          <HBars items={byStatus} unit="" />
        </Card>
        <Card>
          <p className="mb-3 text-sm font-medium">Progreso medio por pilar</p>
          <HBars items={byPillar} max={100} />
        </Card>
      </div>

      {txs.length > 0 && (
        <>
          <SectionTitle>Tasa de ahorro (6 meses)</SectionTitle>
          <Card>
            <LineChart labels={months.map(fmtMonthShort)} series={[{ name: 'Tasa de ahorro', color: PILLAR_MAP.finanzas.color, values: fin.map((f) => f.rate) }]} unit="%" />
          </Card>
        </>
      )}

      <SectionTitle>Revisiones realizadas</SectionTitle>
      <Card className="grid grid-cols-3 gap-2 text-center">
        {(['diaria', 'semanal', 'mensual'] as const).map((k) => (
          <div key={k}>
            <p className="text-xl font-semibold">{reviews.filter((r) => r.type === k).length}</p>
            <p className="text-xs capitalize text-ink-400">{k}s</p>
          </div>
        ))}
      </Card>
    </div>
  );
}
