import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Plus, Star } from 'lucide-react';
import type { Goal, Task } from '../db/types';
import { goalProgress } from '../lib/metrics';
import { PILLARS } from '../lib/pillars';
import { Card, ProgressBar } from './ui';

/**
 * ¿Hay datos para calcular el progreso? Manual: el usuario lo indica (siempre hay dato).
 * Automático: solo si tiene subobjetivos o tareas vinculadas.
 */
export function progressKnown(g: Goal, goals: Goal[], tasks: Task[]): boolean {
  if (g.status === 'completado' || g.progressMode === 'manual') return true;
  return goals.some((x) => x.parentId === g.id) || tasks.some((t) => t.goalId === g.id);
}

const order = { alta: 0, media: 1, baja: 2 } as const;

/** Objetivo principal del pilar: el marcado por la persona; si no, el principal global si es de este pilar. Nunca se elige uno por ella. */
export function pillarMainGoal(pillar: string, goals: Goal[], globalMainId?: string): Goal | undefined {
  const active = goals.filter((g) => g.pillar === pillar && g.status === 'activo');
  return active.find((g) => g.pillarMain) ?? active.find((g) => g.id === globalMainId);
}

export function PillarBoard({ goals, tasks, globalMainId }: { goals: Goal[]; tasks: Task[]; globalMainId?: string }) {
  const nav = useNavigate();
  return (
    <section aria-label="Mis 8 pilares">
      <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 lg:grid-cols-2 xl:grid-cols-4">
        {PILLARS.map((p) => {
          const active = goals.filter((g) => g.pillar === p.id && g.status === 'activo' && !g.parentId);
          const main = pillarMainGoal(p.id, goals, globalMainId);
          const others = active.filter((g) => g.id !== main?.id).sort((a, b) => order[a.priority] - order[b.priority]);
          const known = active.filter((g) => progressKnown(g, goals, tasks));
          const avg = known.length ? Math.round(known.reduce((s, g) => s + goalProgress(g, goals, tasks), 0) / known.length) : null;
          return (
            <Card key={p.id} className="flex flex-col !p-3.5">
              <button onClick={() => nav(`/pilar/${p.id}`)} className="flex items-start gap-2 text-left" aria-label={`Abrir ${p.name}`}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl" style={{ background: `${p.color}22`, color: p.color }}>
                  <p.icon size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold leading-tight [overflow-wrap:anywhere]">{p.name}</span>
                  <span className="block text-[11px] text-ink-400">
                    {active.length === 0 ? 'Sin objetivos' : `${active.length} ${active.length === 1 ? 'objetivo activo' : 'objetivos activos'}`}
                    {avg !== null && ` · ${avg}% medio`}
                  </span>
                </span>
                <ChevronRight size={16} className="mt-2 shrink-0 text-ink-300" />
              </button>

              {active.length === 0 ? (
                <Link to={`/pilar/${p.id}?tab=objetivos`} className="mt-3 flex items-center gap-1.5 rounded-xl border border-dashed border-ink-200 px-3 py-2 text-xs text-ink-400 dark:border-white/10">
                  <Plus size={14} /> Todavía no tiene objetivos
                </Link>
              ) : (
                <div className="mt-3 space-y-2">
                  {main ? <GoalLine g={main} goals={goals} tasks={tasks} color={p.color} main /> : <p className="text-[11px] text-ink-400">Sin objetivo principal elegido</p>}
                  {others.slice(0, main ? 1 : 2).map((g) => (
                    <GoalLine key={g.id} g={g} goals={goals} tasks={tasks} color={p.color} />
                  ))}
                  {others.length > (main ? 1 : 2) && (
                    <Link to={`/pilar/${p.id}?tab=objetivos`} className="block text-[11px] font-medium text-accent">
                      +{others.length - (main ? 1 : 2)} más
                    </Link>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}

function GoalLine({ g, goals, tasks, color, main }: { g: Goal; goals: Goal[]; tasks: Task[]; color: string; main?: boolean }) {
  const known = progressKnown(g, goals, tasks);
  const v = goalProgress(g, goals, tasks);
  return (
    <Link to={`/objetivos/${g.id}`} className="block">
      <p className={`flex items-center gap-1 ${main ? 'text-[13px] font-semibold' : 'text-xs text-ink-500 dark:text-ink-300'}`}>
        {main && <Star size={12} className="shrink-0 fill-amber-400 text-amber-400" aria-label="Principal" />}
        <span className="line-clamp-2">{g.title}</span>
      </p>
      {known ? (
        <div className="mt-1 flex items-center gap-2">
          <ProgressBar value={v} color={color} height={main ? 5 : 3} />
          <span className="w-8 text-right text-[11px] tabular-nums text-ink-400">{v}%</span>
        </div>
      ) : (
        <p className="mt-0.5 text-[10px] text-ink-400">Sin datos de progreso todavía</p>
      )}
    </Link>
  );
}
