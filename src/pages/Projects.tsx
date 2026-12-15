import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate, useParams } from 'react-router-dom';
import { Briefcase, Pencil, Plus, Trash2 } from 'lucide-react';
import { db } from '../db/db';
import { now, stamp, uid } from '../db/repo';
import type { Project, ProjectStatus, Task } from '../db/types';
import { BarChart } from '../components/charts';
import { useEditor } from '../components/forms';
import { sortTasks, TaskList } from '../components/items';
import { PageHeader } from '../components/Layout';
import { Button, Card, Check3, Chip, Empty, Field, Input, ProgressBar, SectionTitle, Select, Sheet, Textarea, useUI } from '../components/ui';
import { fmtShort, lastNMonths, fmtMonthShort, today } from '../lib/dates';
import { fmtMoney } from '../lib/metrics';

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; color: string }> = {
  idea: { label: 'Idea', color: '#a78bfa' },
  planificado: { label: 'Planificado', color: '#60a5fa' },
  'en-curso': { label: 'En curso', color: '#34d399' },
  pausado: { label: 'Pausado', color: '#fbbf24' },
  completado: { label: 'Completado', color: '#7a8499' },
  descartado: { label: 'Descartado', color: '#7a8499' },
};

export function projectProgress(p: Project, tasks: Task[]): number | null {
  const pt = tasks.filter((t) => t.projectId === p.id);
  const parts: number[] = [];
  if (pt.length) parts.push(pt.filter((t) => t.done).length / pt.length);
  if (p.milestones.length) parts.push(p.milestones.filter((m) => m.done).length / p.milestones.length);
  if (p.status === 'completado') return 100;
  return parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) : null;
}

export function ProjectForm({ item, onClose }: { item?: Project; onClose: (id?: string) => void }) {
  const [p, setP] = useState<Omit<Project, 'id' | 'createdAt' | 'updatedAt'>>(
    item ?? { name: '', description: '', objective: '', startDate: today(), dueDate: '', status: 'planificado', milestones: [], incomes: [], results: '' },
  );
  const { toast } = useUI();
  const up = (x: Partial<Project>) => setP((s) => ({ ...s, ...x }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!p.name.trim()) return;
    if (p.dueDate && p.startDate && p.dueDate < p.startDate) return toast('La fecha límite es anterior al inicio.', 'error');
    if (item) {
      await db.projects.put({ ...item, ...p, name: p.name.trim(), updatedAt: now() });
      onClose(item.id);
    } else {
      const n = stamp({ ...p, name: p.name.trim() });
      await db.projects.add(n);
      onClose(n.id);
    }
    toast('Proyecto guardado');
  };
  return (
    <Sheet
      open
      onClose={() => onClose()}
      title={item ? 'Editar proyecto' : 'Nuevo proyecto'}
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={() => onClose()}>
            Cancelar
          </Button>
          <Button type="submit" form="project-form" className="flex-1">
            Guardar
          </Button>
        </>
      }
    >
      <form id="project-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Nombre">
          <Input autoFocus value={p.name} onChange={(e) => up({ name: e.target.value })} required maxLength={120} />
        </Field>
        <Field label="Descripción">
          <Textarea rows={2} value={p.description} onChange={(e) => up({ description: e.target.value })} />
        </Field>
        <Field label="Objetivo del proyecto">
          <Input value={p.objective} onChange={(e) => up({ objective: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Inicio">
            <Input type="date" value={p.startDate} onChange={(e) => up({ startDate: e.target.value })} />
          </Field>
          <Field label="Fecha límite">
            <Input type="date" value={p.dueDate} onChange={(e) => up({ dueDate: e.target.value })} />
          </Field>
        </div>
        <Field label="Estado">
          <Select value={p.status} onChange={(e) => up({ status: e.target.value as ProjectStatus })} options={Object.entries(PROJECT_STATUS).map(([value, v]) => ({ value, label: v.label }))} />
        </Field>
      </form>
    </Sheet>
  );
}

export function ProjectsList() {
  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? [];
  const [form, setForm] = useState(false);
  const nav = useNavigate();
  const order: ProjectStatus[] = ['en-curso', 'planificado', 'idea', 'pausado', 'completado', 'descartado'];
  const sorted = [...projects].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
  const months = lastNMonths(6);
  const incomeByMonth = months.map((m) => projects.reduce((a, p) => a + p.incomes.filter((i) => i.date.startsWith(m)).reduce((s, i) => s + i.amount, 0), 0));
  const total = projects.reduce((a, p) => a + p.incomes.reduce((s, i) => s + i.amount, 0), 0);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm text-ink-400">{projects.filter((p) => p.status === 'en-curso').length} en curso · {fmtMoney(total)} generados</p>
        <Button size="sm" onClick={() => setForm(true)}>
          <Plus size={16} /> Proyecto
        </Button>
      </div>
      {total > 0 && (
        <Card className="mb-3">
          <p className="mb-1 text-sm font-medium">Ingresos por proyectos</p>
          <BarChart labels={months.map(fmtMonthShort)} series={[{ name: 'Ingresos', color: '#818cf8', values: incomeByMonth }]} unit=" €" height={120} />
        </Card>
      )}
      {!projects.length ? (
        <Empty icon={<Briefcase size={26} />} title="Sin proyectos" text="Crea una ficha para cada proyecto o negocio." action={<Button size="sm" onClick={() => setForm(true)}>Crear proyecto</Button>} />
      ) : (
        <div className="space-y-2">
          {sorted.map((p) => {
            const prog = projectProgress(p, tasks);
            const st = PROJECT_STATUS[p.status];
            const pending = tasks.filter((t) => t.projectId === p.id && !t.done).length;
            return (
              <Card key={p.id} as="button" onClick={() => nav(`/proyectos/${p.id}`)}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{p.name}</p>
                  <Chip color={st.color}>{st.label}</Chip>
                </div>
                {p.objective && <p className="mt-0.5 truncate text-sm text-ink-400">{p.objective}</p>}
                <div className="mt-2.5 flex items-center gap-2">
                  <ProgressBar value={prog ?? 0} color="#818cf8" />
                  <span className="w-10 text-right text-xs tabular-nums text-ink-400">{prog === null ? '—' : `${prog}%`}</span>
                </div>
                <p className="mt-1.5 text-xs text-ink-400">
                  {pending} tareas pendientes{p.dueDate && ` · Límite ${fmtShort(p.dueDate)}`}
                </p>
              </Card>
            );
          })}
        </div>
      )}
      {form && (
        <ProjectForm
          onClose={(id) => {
            setForm(false);
            if (id) nav(`/proyectos/${id}`);
          }}
        />
      )}
    </div>
  );
}

export function ProjectDetail() {
  const { id = '' } = useParams();
  const project = useLiveQuery(() => db.projects.get(id), [id]);
  const tasks = useLiveQuery(() => db.tasks.where('projectId').equals(id).toArray(), [id]) ?? [];
  const [edit, setEdit] = useState(false);
  const [ms, setMs] = useState({ title: '', date: '' });
  const [inc, setInc] = useState({ amount: '', date: today(), note: '' });
  const open = useEditor();
  const nav = useNavigate();
  const { confirm, toast } = useUI();
  if (project === undefined) return null;
  if (!project) return <Empty title="Proyecto no encontrado" action={<Button onClick={() => nav('/pilar/trabajo?tab=proyectos')}>Volver</Button>} />;
  const save = (p: Partial<Project>) => db.projects.update(project.id, { ...p, updatedAt: now() });
  const prog = projectProgress(project, tasks);
  const st = PROJECT_STATUS[project.status];
  const totalInc = project.incomes.reduce((a, i) => a + i.amount, 0);

  const del = async () => {
    if (!(await confirm({ title: '¿Eliminar proyecto?', text: 'Sus tareas se conservarán, pero dejarán de estar vinculadas.', confirm: 'Eliminar', danger: true }))) return;
    await db.transaction('rw', db.projects, db.tasks, async () => {
      await db.projects.delete(project.id);
      const ts = await db.tasks.where('projectId').equals(project.id).toArray();
      await db.tasks.bulkPut(ts.map((t) => ({ ...t, projectId: undefined })));
    });
    toast('Proyecto eliminado');
    nav('/pilar/trabajo?tab=proyectos', { replace: true });
  };

  return (
    <div>
      <PageHeader
        back
        title={project.name}
        subtitle={<Chip color={st.color}>{st.label}</Chip>}
        action={
          <div className="flex">
            <Button variant="ghost" size="sm" onClick={() => setEdit(true)} aria-label="Editar proyecto">
              <Pencil size={18} />
            </Button>
            <Button variant="ghost" size="sm" onClick={del} aria-label="Eliminar proyecto">
              <Trash2 size={18} />
            </Button>
          </div>
        }
      />
      <Card>
        {project.description && <p className="text-[15px] text-ink-600 dark:text-ink-200">{project.description}</p>}
        {project.objective && (
          <p className="mt-2 text-sm">
            <span className="text-ink-400">Objetivo: </span>
            {project.objective}
          </p>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-ink-50 p-2.5 dark:bg-white/[.04]">
            <p className="text-lg font-semibold tabular-nums">{prog === null ? '—' : `${prog}%`}</p>
            <p className="text-[11px] text-ink-400">Progreso</p>
          </div>
          <div className="rounded-xl bg-ink-50 p-2.5 dark:bg-white/[.04]">
            <p className="text-lg font-semibold tabular-nums">{fmtMoney(totalInc)}</p>
            <p className="text-[11px] text-ink-400">Ingresos</p>
          </div>
          <div className="rounded-xl bg-ink-50 p-2.5 dark:bg-white/[.04]">
            <p className="text-lg font-semibold">{project.dueDate ? fmtShort(project.dueDate) : '—'}</p>
            <p className="text-[11px] text-ink-400">Límite</p>
          </div>
        </div>
        <ProgressBar value={prog ?? 0} color="#818cf8" className="mt-3" />
        <p className="mt-1.5 text-[11px] text-ink-400">El progreso es la media de tareas completadas e hitos cumplidos.</p>
      </Card>

      <SectionTitle action={<Button size="sm" variant="ghost" onClick={() => open({ type: 'task', defaults: { pillar: 'trabajo', projectId: project.id, date: '' } })}><Plus size={16} /> Tarea</Button>}>Tareas y próximas acciones</SectionTitle>
      <Card className="!py-1">
        <TaskList tasks={[...tasks].sort(sortTasks)} empty="Sin tareas. Añade la próxima acción." />
      </Card>

      <SectionTitle>Hitos</SectionTitle>
      <Card className="space-y-1">
        {project.milestones.map((m) => (
          <div key={m.id} className="flex items-center gap-3 py-1.5">
            <Check3 checked={m.done} label={`Hito ${m.title}`} color="#818cf8" onChange={() => save({ milestones: project.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) })} />
            <span className={m.done ? 'flex-1 text-ink-400 line-through' : 'flex-1'}>{m.title}</span>
            {m.date && <span className="text-xs text-ink-400">{fmtShort(m.date)}</span>}
            <button aria-label="Eliminar hito" className="text-ink-400" onClick={() => save({ milestones: project.milestones.filter((x) => x.id !== m.id) })}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        <form
          className="flex gap-2 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ms.title.trim()) return;
            save({ milestones: [...project.milestones, { id: uid(), title: ms.title.trim(), date: ms.date, done: false }] });
            setMs({ title: '', date: '' });
          }}
        >
          <Input value={ms.title} onChange={(e) => setMs({ ...ms, title: e.target.value })} placeholder="Nuevo hito" />
          <Input type="date" value={ms.date} onChange={(e) => setMs({ ...ms, date: e.target.value })} className="!w-40" aria-label="Fecha del hito" />
          <Button type="submit" variant="secondary" aria-label="Añadir hito">
            <Plus size={18} />
          </Button>
        </form>
      </Card>

      <SectionTitle>Ingresos generados</SectionTitle>
      <Card className="space-y-1">
        {[...project.incomes].sort((a, b) => b.date.localeCompare(a.date)).map((i) => (
          <div key={i.id} className="flex items-center gap-3 py-1.5">
            <span className="w-16 text-xs text-ink-400">{fmtShort(i.date)}</span>
            <span className="flex-1 truncate text-sm">{i.note}</span>
            <span className="font-medium tabular-nums text-emerald-500">{fmtMoney(i.amount, 2)}</span>
            <button aria-label="Eliminar ingreso" className="text-ink-400" onClick={() => save({ incomes: project.incomes.filter((x) => x.id !== i.id) })}>
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        <form
          className="grid grid-cols-[1fr_auto] gap-2 pt-1 sm:grid-cols-[110px_150px_1fr_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(inc.amount.replace(',', '.'));
            if (!Number.isFinite(n) || n <= 0) return toast('Introduce un importe válido.', 'error');
            save({ incomes: [...project.incomes, { id: uid(), amount: Math.round(n * 100) / 100, date: inc.date || today(), note: inc.note.trim() }] });
            setInc({ amount: '', date: today(), note: '' });
          }}
        >
          <Input inputMode="decimal" value={inc.amount} onChange={(e) => setInc({ ...inc, amount: e.target.value })} placeholder="Importe €" aria-label="Importe" />
          <Input type="date" value={inc.date} onChange={(e) => setInc({ ...inc, date: e.target.value })} aria-label="Fecha del ingreso" className="max-sm:order-3 max-sm:col-span-2" />
          <Input value={inc.note} onChange={(e) => setInc({ ...inc, note: e.target.value })} placeholder="Concepto" className="max-sm:order-4 max-sm:col-span-2" />
          <Button type="submit" variant="secondary" aria-label="Añadir ingreso" className="max-sm:order-2">
            <Plus size={18} />
          </Button>
        </form>
        <p className="pt-1 text-[11px] text-ink-400">Estos ingresos son del proyecto. Si también quieres que cuenten en tus finanzas personales, regístralos en Finanzas.</p>
      </Card>

      <SectionTitle>Seguimiento de resultados</SectionTitle>
      <Card>
        <textarea
          aria-label="Resultados"
          defaultValue={project.results}
          onBlur={(e) => e.target.value !== project.results && save({ results: e.target.value })}
          rows={4}
          placeholder="Métricas, aprendizajes y resultados obtenidos…"
          className="w-full resize-y bg-transparent text-base outline-none placeholder:text-ink-400"
        />
      </Card>
      {edit && <ProjectForm item={project} onClose={() => setEdit(false)} />}
    </div>
  );
}
