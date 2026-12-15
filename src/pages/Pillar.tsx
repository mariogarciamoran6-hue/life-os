import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db } from '../db/db';
import type { PillarId } from '../db/types';
import { PillarEvents, PillarHabits } from '../components/blocks';
import { DocEditor } from '../components/DocEditor';
import { CollectionView, PillarGoals, PillarTasks } from '../components/items';
import { PageHeader } from '../components/Layout';
import { Card, Empty, PillarIcon, ProgressBar, Tabs } from '../components/ui';
import { COLLECTION_MAP } from '../lib/collections';
import { pillarSummaries } from '../lib/metrics';
import { PILLAR_MAP, PILLARS } from '../lib/pillars';
import { FinanceSummary, NetWorth, SavingsGoals, Transactions } from './Finance';
import { ProjectsList } from './Projects';

interface TabDef {
  id: string;
  label: string;
  render: () => ReactNode;
}

const col = (kind: string): TabDef => ({ id: kind, label: COLLECTION_MAP[kind].label, render: () => <CollectionView kind={kind} /> });
const goals = (pillar: PillarId, label = 'Objetivos'): TabDef => ({ id: 'objetivos', label, render: () => <PillarGoals pillar={pillar} label={label} /> });

const BASE_TABS: Record<PillarId, TabDef[]> = {
  vision: [
    {
      id: 'mi-vision',
      label: 'Mi visión',
      render: () => (
        <div className="space-y-3">
          <DocEditor id="vision.main" rows={8} />
          <div className="grid gap-3 sm:grid-cols-2">
            {['vision.1', 'vision.3', 'vision.5', 'vision.10'].map((id) => (
              <DocEditor key={id} id={id} rows={4} compact />
            ))}
          </div>
        </div>
      ),
    },
    {
      id: 'identidad',
      label: 'Día ideal y éxito',
      render: () => (
        <div className="space-y-3">
          <DocEditor id="vision.dia-ideal" rows={6} />
          <DocEditor id="vision.exito" rows={4} />
          <DocEditor id="vision.persona" rows={4} />
        </div>
      ),
    },
    col('valores'),
    col('prioridades'),
    goals('vision', 'Objetivos vitales'),
    col('experiencias-vida'),
  ],
  trabajo: [{ id: 'proyectos', label: 'Proyectos', render: () => <ProjectsList /> }, goals('trabajo', 'Objetivos profesionales'), { id: 'tareas', label: 'Tareas', render: () => <PillarTasks pillar="trabajo" /> }, col('ideas'), col('habilidades-pro')],
  finanzas: [
    { id: 'resumen', label: 'Resumen', render: () => <FinanceSummary /> },
    { id: 'movimientos', label: 'Movimientos', render: () => <Transactions /> },
    { id: 'patrimonio', label: 'Patrimonio e inversiones', render: () => <NetWorth /> },
    { id: 'ahorro', label: 'Ahorro', render: () => <SavingsGoals /> },
    goals('finanzas', 'Objetivos económicos'),
  ],
  formacion: [col('estudios'), col('asignaturas'), col('entregas'), col('cursos'), col('libros'), col('horas-estudio'), col('habilidades'), col('recursos'), goals('formacion', 'Objetivos académicos')],
  salud: [
    col('sesiones'),
    col('plan-entreno'),
    col('marcas'),
    goals('salud', 'Objetivos deportivos'),
    { id: 'habitos', label: 'Hábitos saludables', render: () => <PillarHabits pillar="salud" label="hábitos saludables" /> },
    col('descanso'),
    { id: 'competiciones', label: 'Competiciones', render: () => <PillarEvents pillar="salud" kind="competicion" label="competiciones ni eventos" /> },
  ],
  personal: [
    { id: 'habitos', label: 'Hábitos', render: () => <PillarHabits pillar="personal" /> },
    goals('personal', 'Objetivos personales'),
    col('reflexiones'),
    col('retos'),
    col('aprendizajes'),
  ],
  relaciones: [
    goals('relaciones'),
    { id: 'fechas', label: 'Fechas importantes', render: () => <PillarEvents pillar="relaciones" label="fechas importantes" /> },
    { id: 'recordatorios', label: 'Recordatorios', render: () => <PillarTasks pillar="relaciones" label="Recordatorios" /> },
    col('compartidas'),
    col('planes'),
    col('calidad'),
  ],
  experiencias: [col('suenos'), col('viajes'), col('experiencias'), col('lugares'), col('vivienda'), col('compras'), col('antes-de'), { id: 'estilo', label: 'Estilo de vida', render: () => <DocEditor id="experiencias.estilo" rows={8} /> }, goals('experiencias')],
};

// Cada pilar termina con su lista de notas (destino de la captura rápida).
const TABS = Object.fromEntries(Object.entries(BASE_TABS).map(([p, tabs]) => [p, [...tabs, col(`notas-${p}`)]])) as Record<PillarId, TabDef[]>;

export function PillarPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const pillar = PILLAR_MAP[id as PillarId];
  const goalsAll = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  if (!pillar) return <Empty title="Pilar no encontrado" />;
  const tabs = TABS[pillar.id];
  const current = tabs.find((t) => t.id === params.get('tab')) ?? tabs[0];
  const s = pillarSummaries(goalsAll, tasks, [])[pillar.id];

  return (
    <div>
      <PageHeader back title={pillar.name} subtitle={pillar.description} action={<PillarIcon pillar={pillar.id} size={44} />} />
      <div className="mb-4 grid grid-cols-3 gap-2 text-center">
        <Card className="!p-2.5">
          <p className="text-lg font-semibold tabular-nums">{s.activeGoals}</p>
          <p className="text-[11px] text-ink-400">Objetivos activos</p>
        </Card>
        <Card className="!p-2.5">
          <p className="text-lg font-semibold tabular-nums">{s.avgProgress === null ? '—' : `${s.avgProgress}%`}</p>
          <p className="text-[11px] text-ink-400">Progreso medio</p>
        </Card>
        <Card className="!p-2.5">
          <p className="text-lg font-semibold tabular-nums">{s.pendingTasks}</p>
          <p className="text-[11px] text-ink-400">Tareas pendientes</p>
        </Card>
      </div>
      <div className="sticky top-0 z-10 -mx-4 bg-ink-50/90 px-4 pb-2 pt-2 backdrop-blur-md dark:bg-ink-900/90" style={{ top: 'env(safe-area-inset-top)' }}>
        <Tabs value={current.id} onChange={(v) => setParams({ tab: v }, { replace: true })} options={tabs.map((t) => ({ value: t.id, label: t.label }))} />
      </div>
      <div key={current.id} className="mt-3 animate-fadeUp">
        {current.render()}
      </div>
    </div>
  );
}

export function PillarsIndex() {
  const goalsAll = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const nav = useNavigate();
  const sums = pillarSummaries(goalsAll, tasks, []);
  return (
    <div>
      <PageHeader title="Pilares" subtitle="Las ocho áreas de tu vida." />
      <div className="grid gap-2.5 sm:grid-cols-2">
        {PILLARS.map((p) => {
          const s = sums[p.id];
          return (
            <Card key={p.id} as="button" onClick={() => nav(`/pilar/${p.id}`)}>
              <div className="flex items-center gap-3">
                <PillarIcon pillar={p.id} size={42} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.name}</p>
                  <p className="truncate text-xs text-ink-400">{p.description}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <ProgressBar value={s.avgProgress ?? 0} color={p.color} />
                <span className="w-9 text-right text-xs tabular-nums text-ink-400">{s.avgProgress === null ? '—' : `${s.avgProgress}%`}</span>
              </div>
              <p className="mt-1.5 text-xs text-ink-400">
                {s.activeGoals} objetivos activos · {s.pendingTasks} tareas pendientes
              </p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
