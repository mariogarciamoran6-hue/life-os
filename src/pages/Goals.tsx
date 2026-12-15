import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, CircleDot, ListPlus, Pause, Pencil, Play, Plus, Star, Target, Trash2 } from 'lucide-react';
import { db } from '../db/db';
import { deleteGoal, saveGoal } from '../db/repo';
import type { Goal, GoalStatus, Horizon, PillarId } from '../db/types';
import { LineChart } from '../components/charts';
import { useEditor } from '../components/forms';
import { GoalCard, sortTasks, TaskList } from '../components/items';
import { PageHeader } from '../components/Layout';
import { Button, Card, Chip, Empty, PillarChip, Ring, SectionTitle, Segmented, Select, useUI } from '../components/ui';
import { useSettings } from '../hooks/useSettings';
import { fmtShort, diffDays, today } from '../lib/dates';
import { goalProgress } from '../lib/metrics';
import { GOAL_STATUS_LABEL, HORIZON_LABEL, PILLAR_MAP, PILLARS, PRIORITY_COLOR, PRIORITY_LABEL } from '../lib/pillars';

export function GoalsPage() {
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const open = useEditor();
  const [status, setStatus] = useState<GoalStatus | 'todos'>('activo');
  const [pillar, setPillar] = useState<PillarId | ''>('');
  const list = goals.filter((g) => !g.parentId && (status === 'todos' || g.status === status) && (!pillar || g.pillar === pillar));
  const prio = { alta: 0, media: 1, baja: 2 };
  const counts = { activo: 0, pausado: 0, completado: 0 } as Record<GoalStatus, number>;
  goals.filter((g) => !g.parentId).forEach((g) => counts[g.status]++);

  return (
    <div>
      <PageHeader
        title="Objetivos"
        subtitle={`${counts.activo} activos · ${counts.pausado} en pausa · ${counts.completado} completados`}
        action={
          <Button size="sm" onClick={() => open({ type: 'goal', defaults: pillar ? { pillar } : undefined })}>
            <Plus size={16} /> Nuevo
          </Button>
        }
      />
      <div className="mb-4 space-y-2">
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'activo', label: 'Activos' },
            { value: 'pausado', label: 'Pausados' },
            { value: 'completado', label: 'Hechos' },
            { value: 'todos', label: 'Todos' },
          ]}
        />
        <Select value={pillar} onChange={(e) => setPillar(e.target.value as PillarId | '')} options={[{ value: '', label: 'Todos los pilares' }, ...PILLARS.map((p) => ({ value: p.id, label: p.name }))]} aria-label="Filtrar por pilar" />
      </div>
      {!list.length ? (
        <Empty icon={<Target size={28} />} title="No hay objetivos aquí" text="Un buen objetivo tiene un porqué claro y una próxima acción concreta." action={<Button size="sm" onClick={() => open({ type: 'goal' })}>Crear objetivo</Button>} />
      ) : (
        (['corto', 'medio', 'largo'] as Horizon[]).map((h) => {
          const items = list.filter((g) => g.horizon === h).sort((a, b) => prio[a.priority] - prio[b.priority] || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
          if (!items.length) return null;
          return (
            <div key={h}>
              <SectionTitle>{HORIZON_LABEL[h]}</SectionTitle>
              <div className="space-y-2">
                {items.map((g) => (
                  <GoalCard key={g.id} goal={g} goals={goals} tasks={tasks} />
                ))}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

export function GoalDetail() {
  const { id = '' } = useParams();
  const goal = useLiveQuery(() => db.goals.get(id), [id]);
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const settings = useSettings();
  const open = useEditor();
  const nav = useNavigate();
  const { confirm, toast } = useUI();
  const [quick, setQuick] = useState<number | null>(null);

  if (goal === undefined) return null;
  if (!goal) return <Empty title="Objetivo no encontrado" text="Puede que se haya eliminado." action={<Button onClick={() => nav('/objetivos')}>Ver objetivos</Button>} />;

  const p = PILLAR_MAP[goal.pillar];
  const prog = goalProgress(goal, goals, tasks);
  const subs = goals.filter((g) => g.parentId === goal.id);
  const linked = tasks.filter((t) => t.goalId === goal.id).sort(sortTasks);
  const parent = goal.parentId ? goals.find((g) => g.id === goal.parentId) : undefined;
  const isMain = settings.mainGoalId === goal.id;
  const daysLeft = goal.dueDate ? diffDays(today(), goal.dueDate) : null;

  const setStatus = async (status: GoalStatus) => {
    await saveGoal({ ...goal, status, progress: status === 'completado' && goal.progressMode === 'manual' ? 100 : goal.progress });
    toast(status === 'completado' ? '¡Objetivo completado! 🎉' : status === 'pausado' ? 'Objetivo en pausa' : 'Objetivo reactivado');
  };
  const del = async () => {
    if (!(await confirm({ title: '¿Eliminar objetivo?', text: subs.length ? `También se eliminarán ${subs.length} subobjetivos. Las tareas se conservan.` : 'Las tareas asociadas se conservan.', confirm: 'Eliminar', danger: true }))) return;
    await deleteGoal(goal.id);
    if (isMain) await settings.set('mainGoalId', '');
    toast('Objetivo eliminado');
    nav('/objetivos', { replace: true });
  };
  const doneAction = async (i: number) => {
    const a = goal.nextActions[i];
    await saveGoal({ ...goal, nextActions: goal.nextActions.filter((_, j) => j !== i) }, `Acción hecha: ${a}`);
  };
  const actionToTask = async (i: number) => {
    const a = goal.nextActions[i];
    const { stamp } = await import('../db/repo');
    await db.tasks.add(stamp({ title: a, notes: '', pillar: goal.pillar, priority: goal.priority, date: today(), time: '', done: false, goalId: goal.id }));
    await saveGoal({ ...goal, nextActions: goal.nextActions.filter((_, j) => j !== i) });
    toast('Convertida en tarea para hoy');
  };
  const hist = [...goal.history].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div>
      <PageHeader
        back
        title={goal.title}
        subtitle={parent ? <button className="text-accent" onClick={() => nav(`/objetivos/${parent.id}`)}>↳ {parent.title}</button> : undefined}
        action={
          <Button variant="ghost" size="sm" onClick={() => open({ type: 'goal', item: goal })} aria-label="Editar objetivo">
            <Pencil size={18} />
          </Button>
        }
      />
      <Card>
        <div className="flex items-center gap-4">
          <Ring value={prog} size={84} stroke={8} color={p.color}>
            <span className="text-xl font-bold tabular-nums">{prog}%</span>
          </Ring>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap gap-1.5">
              <PillarChip pillar={goal.pillar} />
              <Chip>{HORIZON_LABEL[goal.horizon]}</Chip>
              <Chip color={PRIORITY_COLOR[goal.priority]}>Prioridad {PRIORITY_LABEL[goal.priority].toLowerCase()}</Chip>
              <Chip color={goal.status === 'completado' ? '#34d399' : goal.status === 'pausado' ? '#fbbf24' : '#60a5fa'}>{GOAL_STATUS_LABEL[goal.status]}</Chip>
            </div>
            <p className="text-xs text-ink-400">
              {goal.startDate && `Desde ${fmtShort(goal.startDate)}`}
              {goal.dueDate && ` · Hasta ${fmtShort(goal.dueDate)}`}
              {daysLeft !== null && goal.status === 'activo' && (daysLeft >= 0 ? ` · quedan ${daysLeft} días` : ` · vencido hace ${-daysLeft} días`)}
            </p>
            <p className="text-[11px] text-ink-400">{goal.progressMode === 'auto' ? 'Progreso automático: media de subobjetivos y tareas completadas.' : 'Progreso indicado manualmente.'}</p>
          </div>
        </div>
        {goal.progressMode === 'manual' && goal.status !== 'completado' && (
          <div className="mt-4 rounded-xl bg-ink-50 p-3 dark:bg-white/[.04]">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-500 dark:text-ink-300">Actualizar progreso</span>
              <span className="font-semibold tabular-nums">{quick ?? goal.progress}%</span>
            </div>
            <input type="range" min={0} max={100} step={5} value={quick ?? goal.progress} onChange={(e) => setQuick(Number(e.target.value))} className="mt-2 w-full accent-accent" aria-label="Progreso del objetivo" />
            {quick !== null && quick !== goal.progress && (
              <Button
                size="sm"
                className="mt-2 w-full"
                onClick={async () => {
                  await saveGoal({ ...goal, progress: quick });
                  setQuick(null);
                  toast('Progreso registrado en el historial');
                }}
              >
                Guardar progreso
              </Button>
            )}
          </div>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {goal.status !== 'completado' && (
            <Button size="sm" variant="secondary" onClick={() => setStatus('completado')}>
              <CheckCircle2 size={16} /> Completar
            </Button>
          )}
          {goal.status === 'activo' && (
            <Button size="sm" variant="secondary" onClick={() => setStatus('pausado')}>
              <Pause size={16} /> Pausar
            </Button>
          )}
          {goal.status !== 'activo' && (
            <Button size="sm" variant="secondary" onClick={() => setStatus('activo')}>
              <Play size={16} /> Reactivar
            </Button>
          )}
          {!goal.parentId && (
            <Button size="sm" variant="secondary" onClick={() => settings.set('mainGoalId', isMain ? '' : goal.id).then(() => toast(isMain ? 'Ya no es tu objetivo principal' : 'Objetivo principal del momento'))}>
              <Star size={16} fill={isMain ? 'currentColor' : 'none'} className={isMain ? 'text-amber-400' : ''} /> {isMain ? 'Principal' : 'Hacer principal'}
            </Button>
          )}
          <Button size="sm" variant="danger" onClick={del}>
            <Trash2 size={16} /> Eliminar
          </Button>
        </div>
      </Card>

      {(goal.description || goal.why) && (
        <Card className="mt-3 space-y-3">
          {goal.description && <p className="whitespace-pre-wrap text-[15px]">{goal.description}</p>}
          {goal.why && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Por qué lo quiero</p>
              <p className="mt-1 whitespace-pre-wrap text-[15px]">{goal.why}</p>
            </div>
          )}
        </Card>
      )}

      {((goal.indicators?.length ?? 0) > 0 || (goal.linkedGoalIds?.length ?? 0) > 0) && (
        <Card className="mt-3 space-y-3">
          {(goal.indicators?.length ?? 0) > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Indicadores</p>
              <ul className="mt-1 space-y-1 text-[15px]">
                {goal.indicators!.map((ind, i) => (
                  <li key={i}>
                    <span className="text-xs text-ink-400">{ind.kind === 'actividad' ? 'Actividad · ' : 'Resultado · '}</span>
                    {ind.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(goal.linkedGoalIds?.length ?? 0) > 0 && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">Objetivos relacionados</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {goal.linkedGoalIds!.map((id) => {
                  const g = goals.find((x) => x.id === id);
                  return g ? (
                    <Link key={id} to={`/objetivos/${id}`} className="rounded-lg px-2 py-1 text-sm font-medium" style={{ background: `${PILLAR_MAP[g.pillar].color}22`, color: PILLAR_MAP[g.pillar].color }}>
                      {g.title}
                    </Link>
                  ) : null;
                })}
              </div>
            </div>
          )}
        </Card>
      )}

      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => open({ type: 'goal', item: goal })}><Plus size={16} /> Acción</Button>}>Próximas acciones</SectionTitle>
      <Card className="!py-1">
        {!goal.nextActions.length ? (
          <p className="py-3 text-sm text-ink-400">Sin próximas acciones. ¿Cuál es el siguiente paso concreto?</p>
        ) : (
          goal.nextActions.map((a, i) => (
            <div key={i} className="flex items-center gap-2 border-b border-ink-100 py-2.5 last:border-0 dark:border-white/[.05]">
              <button aria-label={`Marcar hecha: ${a}`} onClick={() => doneAction(i)} className="text-ink-300 hover:text-emerald-500">
                <CircleDot size={20} />
              </button>
              <span className="flex-1 text-[15px]">{a}</span>
              <button onClick={() => actionToTask(i)} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-accent hover:bg-accent/10" aria-label="Convertir en tarea">
                <ListPlus size={14} /> Tarea
              </button>
            </div>
          ))
        )}
      </Card>

      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => open({ type: 'goal', defaults: { parentId: goal.id, pillar: goal.pillar, horizon: 'corto', dueDate: goal.dueDate } })}><Plus size={16} /> Subobjetivo</Button>}>Subobjetivos</SectionTitle>
      {subs.length ? (
        <div className="space-y-2">
          {subs.map((s) => (
            <GoalCard key={s.id} goal={s} goals={goals} tasks={tasks} />
          ))}
        </div>
      ) : (
        <p className="px-1 text-sm text-ink-400">Divide este objetivo en metas más pequeñas.</p>
      )}

      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => open({ type: 'task', defaults: { goalId: goal.id, pillar: goal.pillar } })}><Plus size={16} /> Tarea</Button>}>Tareas</SectionTitle>
      <Card className="!py-1">
        <TaskList tasks={linked} empty="Sin tareas asociadas." />
      </Card>

      <SectionTitle>Historial de evolución</SectionTitle>
      <Card>
        {hist.filter((h) => typeof h.progress === 'number').length > 1 && (
          <div className="mb-3">
            <LineChart labels={hist.map((h) => fmtShort(h.date.slice(0, 10)))} series={[{ name: 'Progreso', color: p.color, values: hist.map((h) => h.progress) }]} unit="%" height={120} />
          </div>
        )}
        <ol className="space-y-2.5">
          {[...hist].reverse().map((h, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} />
              <div>
                <p>
                  <span className="font-medium tabular-nums">{h.progress}%</span>
                  {h.note && <span className="text-ink-500 dark:text-ink-300"> · {h.note}</span>}
                </p>
                <p className="text-xs text-ink-400">{new Date(h.date).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}</p>
              </div>
            </li>
          ))}
          {!hist.length && <li className="text-sm text-ink-400">Sin cambios registrados todavía.</li>}
        </ol>
      </Card>
    </div>
  );
}

export type { Goal };
