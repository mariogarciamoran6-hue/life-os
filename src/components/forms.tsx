import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { db } from '../db/db';
import { deleteGoal, deleteHabit, now, saveGoal, stamp } from '../db/repo';
import type { Entry, Goal, GoalIndicator, Habit, LifeEvent, PillarId, Task, Transaction } from '../db/types';
import { notifyCreated } from '../lib/notify';
import { useNotifyPrefs } from '../hooks/useNotifyPrefs';
import { COLLECTION_MAP, emptyEntry, type CollectionDef } from '../lib/collections';
import { DAYS_SHORT, today } from '../lib/dates';
import { compressImage } from '../lib/image';
import { GOAL_STATUS_LABEL, HORIZON_LABEL, PILLARS, PRIORITY_LABEL } from '../lib/pillars';
import { Button, cx, Field, Input, Select, Sheet, Stars, Textarea, Toggle, useUI } from './ui';

const pillarOptions = PILLARS.map((p) => ({ value: p.id, label: p.name }));
const priorityOptions = (['alta', 'media', 'baja'] as const).map((v) => ({ value: v, label: PRIORITY_LABEL[v] }));

// ====================== Contexto de editores ======================

type EditorState =
  | { type: 'task'; item?: Task; defaults?: Partial<Task> }
  | { type: 'goal'; item?: Goal; defaults?: Partial<Goal> }
  | { type: 'habit'; item?: Habit; defaults?: Partial<Habit> }
  | { type: 'event'; item?: LifeEvent; defaults?: Partial<LifeEvent> }
  | { type: 'entry'; kind: string; item?: Entry; defaults?: Partial<Entry> }
  | { type: 'tx'; item?: Transaction; defaults?: Partial<Transaction> }
  | null;

const EditorCtx = createContext<(s: EditorState) => void>(() => {});
export const useEditor = () => useContext(EditorCtx);

export function EditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EditorState>(null);
  const close = () => setState(null);
  return (
    <EditorCtx.Provider value={setState}>
      {children}
      {state?.type === 'task' && <TaskForm item={state.item} defaults={state.defaults} onClose={close} />}
      {state?.type === 'goal' && <GoalForm item={state.item} defaults={state.defaults} onClose={close} />}
      {state?.type === 'habit' && <HabitForm item={state.item} defaults={state.defaults} onClose={close} />}
      {state?.type === 'event' && <EventForm item={state.item} defaults={state.defaults} onClose={close} />}
      {state?.type === 'entry' && <EntryForm def={COLLECTION_MAP[state.kind]} item={state.item} defaults={state.defaults} onClose={close} />}
      {state?.type === 'tx' && <TxForm item={state.item} defaults={state.defaults} onClose={close} />}
    </EditorCtx.Provider>
  );
}

function Footer({ onDelete, onCancel, saving }: { onDelete?: () => void; onCancel: () => void; saving?: boolean }) {
  return (
    <>
      {onDelete && (
        <Button type="button" variant="danger" onClick={onDelete} aria-label="Eliminar">
          <Trash2 size={18} />
        </Button>
      )}
      <Button type="button" variant="secondary" className="flex-1" onClick={onCancel}>
        Cancelar
      </Button>
      <Button type="submit" form="editor-form" className="flex-1" disabled={saving}>
        Guardar
      </Button>
    </>
  );
}

function useSaveGuard() {
  const [saving, setSaving] = useState(false);
  const { toast } = useUI();
  const run = async (fn: () => Promise<void>, ok?: string) => {
    if (saving) return false;
    setSaving(true);
    try {
      await fn();
      if (ok) toast(ok);
      return true;
    } catch (e) {
      console.error(e);
      toast(`No se pudo guardar: ${(e as Error).message || 'error desconocido'}`, 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { saving, run };
}

// ====================== Tarea ======================

export function TaskForm({ item, defaults, onClose }: { item?: Task; defaults?: Partial<Task>; onClose: () => void }) {
  const [t, setT] = useState<Omit<Task, 'id' | 'createdAt' | 'updatedAt'>>(
    item ?? { title: '', notes: '', pillar: 'personal', priority: 'media', date: today(), time: '', done: false, ...defaults },
  );
  const goals = useLiveQuery(() => db.goals.where('status').notEqual('completado').toArray(), []) ?? [];
  const projects = useLiveQuery(() => db.projects.toArray(), []) ?? [];
  const { confirm } = useUI();
  const { saving, run } = useSaveGuard();
  const up = (p: Partial<Task>) => setT((x) => ({ ...x, ...p }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!t.title.trim()) return;
    const ok = await run(async () => {
      if (t.reminder !== undefined && t.reminder !== null && (!t.date || !t.time)) throw new Error('para programar un aviso, indica fecha y hora');
      if (item) await db.tasks.put({ ...item, ...t, title: t.title.trim(), updatedAt: now() });
      else {
        const created = stamp({ ...t, title: t.title.trim() });
        await db.tasks.add(created);
        void notifyCreated('task', created.title, created.pillar, `/tarea/${created.id}`);
      }
    }, item ? 'Tarea actualizada' : 'Tarea creada');
    if (ok) onClose();
  };
  const del = async () => {
    if (!item || !(await confirm({ title: '¿Eliminar tarea?', text: 'Esta acción no se puede deshacer.', confirm: 'Eliminar', danger: true }))) return;
    await db.tasks.delete(item.id);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={item ? 'Editar tarea' : 'Nueva tarea'} footer={<Footer onCancel={onClose} onDelete={item ? del : undefined} saving={saving} />}>
      <form id="editor-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Tarea">
          <Input autoFocus value={t.title} onChange={(e) => up({ title: e.target.value })} placeholder="¿Qué tienes que hacer?" required maxLength={200} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pilar">
            <Select value={t.pillar} onChange={(e) => up({ pillar: e.target.value as PillarId })} options={pillarOptions} />
          </Field>
          <Field label="Prioridad">
            <Select value={t.priority} onChange={(e) => up({ priority: e.target.value as Task['priority'] })} options={priorityOptions} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={t.date} onChange={(e) => up({ date: e.target.value })} />
          </Field>
          <Field label="Hora">
            <Input type="time" value={t.time} onChange={(e) => up({ time: e.target.value })} />
          </Field>
        </div>
        <ReminderField task={t} onChange={(reminder) => up({ reminder })} />
        <Field label="Objetivo asociado">
          <Select
            value={t.goalId ?? ''}
            onChange={(e) => {
              const g = goals.find((x) => x.id === e.target.value);
              up({ goalId: e.target.value || undefined, ...(g ? { pillar: g.pillar } : {}) });
            }}
            options={[{ value: '', label: 'Ninguno' }, ...goals.map((g) => ({ value: g.id, label: g.title }))]}
          />
        </Field>
        {(t.pillar === 'trabajo' || t.projectId) && projects.length > 0 && (
          <Field label="Proyecto">
            <Select value={t.projectId ?? ''} onChange={(e) => up({ projectId: e.target.value || undefined })} options={[{ value: '', label: 'Ninguno' }, ...projects.map((p) => ({ value: p.id, label: p.name }))]} />
          </Field>
        )}
        <Field label="Notas">
          <Textarea rows={3} value={t.notes} onChange={(e) => up({ notes: e.target.value })} />
        </Field>
        {item && (
          <label className="flex items-center justify-between rounded-xl bg-ink-50 px-3.5 py-3 dark:bg-white/[.04]">
            <span className="text-[15px]">Completada</span>
            <Toggle label="Completada" checked={t.done} onChange={(v) => up({ done: v, doneAt: v ? now() : undefined })} />
          </label>
        )}
      </form>
    </Sheet>
  );
}

const LEADS = [5, 10, 15, 30, 60, 120, 1440];
export const leadLabel = (m: number) => (m >= 1440 && m % 1440 === 0 ? `${m / 1440} ${m === 1440 ? 'día' : 'días'} antes` : m >= 60 && m % 60 === 0 ? `${m / 60} ${m === 60 ? 'hora' : 'horas'} antes` : `${m} min antes`);

function ReminderField({ task, onChange }: { task: Pick<Task, 'date' | 'time' | 'reminder'>; onChange: (v: number | null | undefined) => void }) {
  const prefs = useNotifyPrefs();
  const [custom, setCustom] = useState(task.reminder != null && !LEADS.includes(task.reminder));
  const value = task.reminder === undefined ? 'def' : task.reminder === null ? 'none' : custom ? 'custom' : String(task.reminder);
  const canRemind = !!task.date && !!task.time;
  return (
    <Field label="Aviso" hint={!canRemind ? 'Pon fecha y hora para poder recibir un aviso.' : !prefs.enabled ? 'Las notificaciones están desactivadas en Ajustes.' : undefined}>
      <div className="flex gap-2">
        <Select
          aria-label="Aviso"
          disabled={!canRemind}
          value={canRemind ? value : 'none'}
          onChange={(e) => {
            const v = e.target.value;
            setCustom(v === 'custom');
            onChange(v === 'def' ? undefined : v === 'none' ? null : v === 'custom' ? (task.reminder ?? prefs.defaultLead) : Number(v));
          }}
          options={[
            { value: 'def', label: `Predeterminado (${leadLabel(prefs.defaultLead)})` },
            { value: 'none', label: 'Sin aviso' },
            ...LEADS.map((m) => ({ value: String(m), label: leadLabel(m) })),
            { value: 'custom', label: 'Personalizado…' },
          ]}
        />
        {custom && canRemind && (
          <Input type="number" min={1} max={10080} inputMode="numeric" aria-label="Minutos antes" className="!w-28" value={task.reminder ?? ''} onChange={(e) => onChange(Math.max(1, Math.min(10080, Number(e.target.value) || 1)))} />
        )}
      </div>
    </Field>
  );
}

// ====================== Objetivo ======================

export function GoalForm({ item, defaults, onClose }: { item?: Goal; defaults?: Partial<Goal>; onClose: () => void }) {
  const [g, setG] = useState<Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>>(
    item ?? {
      title: '',
      description: '',
      pillar: 'vision',
      priority: 'media',
      horizon: 'medio',
      status: 'activo',
      startDate: today(),
      dueDate: '',
      progressMode: 'manual',
      progress: 0,
      why: '',
      nextActions: [],
      history: [],
      ...defaults,
    },
  );
  const [na, setNa] = useState('');
  const [note, setNote] = useState('');
  const goals = useLiveQuery(() => db.goals.toArray(), []) ?? [];
  const { confirm } = useUI();
  const { saving, run } = useSaveGuard();
  const up = (p: Partial<Goal>) => setG((x) => ({ ...x, ...p }));

  // no permitir ciclos: excluir el propio objetivo y sus descendientes
  const excluded = new Set<string>();
  if (item) {
    excluded.add(item.id);
    let added = true;
    while (added) {
      added = false;
      for (const x of goals) if (x.parentId && excluded.has(x.parentId) && !excluded.has(x.id)) excluded.add(x.id), (added = true);
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!g.title.trim()) return;
    const actions = na.trim() ? [...g.nextActions, na.trim()] : g.nextActions;
    const ok = await run(async () => {
      const full: Goal = item ? { ...item, ...g, nextActions: actions, title: g.title.trim() } : { ...stamp({ ...g, nextActions: actions, title: g.title.trim() }) };
      if (full.dueDate && full.startDate && full.dueDate < full.startDate) throw new Error('la fecha límite es anterior a la de inicio');
      await saveGoal(full, note.trim() || undefined);
      if (full.pillarMain) {
        // solo puede haber un objetivo principal por pilar
        const others = await db.goals.filter((x) => x.pillar === full.pillar && x.id !== full.id && !!x.pillarMain).toArray();
        for (const o of others) await db.goals.update(o.id, { pillarMain: false });
      }
      if (!item) void notifyCreated('goal', full.title, full.pillar, `/objetivos/${full.id}`);
    }, item ? 'Objetivo actualizado' : 'Objetivo creado');
    if (ok) onClose();
  };
  const del = async () => {
    if (!item) return;
    const children = goals.filter((x) => x.parentId === item.id).length;
    if (!(await confirm({ title: '¿Eliminar objetivo?', text: children ? `También se eliminarán sus ${children} subobjetivos. Las tareas asociadas se conservan.` : 'Las tareas asociadas se conservan. Esta acción no se puede deshacer.', confirm: 'Eliminar', danger: true }))) return;
    await deleteGoal(item.id);
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={item ? 'Editar objetivo' : 'Nuevo objetivo'} footer={<Footer onCancel={onClose} onDelete={item ? del : undefined} saving={saving} />}>
      <form id="editor-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Nombre">
          <Input autoFocus value={g.title} onChange={(e) => up({ title: e.target.value })} required maxLength={160} placeholder="p. ej. Correr una media maratón" />
        </Field>
        <Field label="Descripción">
          <Textarea rows={2} value={g.description} onChange={(e) => up({ description: e.target.value })} />
        </Field>
        <Field label="¿Por qué quiero conseguirlo?">
          <Textarea rows={2} value={g.why} onChange={(e) => up({ why: e.target.value })} placeholder="Tu motivo profundo" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pilar">
            <Select value={g.pillar} onChange={(e) => up({ pillar: e.target.value as PillarId })} options={pillarOptions} />
          </Field>
          <Field label="Prioridad">
            <Select value={g.priority} onChange={(e) => up({ priority: e.target.value as Goal['priority'] })} options={priorityOptions} />
          </Field>
          <Field label="Plazo">
            <Select value={g.horizon} onChange={(e) => up({ horizon: e.target.value as Goal['horizon'] })} options={(['corto', 'medio', 'largo'] as const).map((v) => ({ value: v, label: HORIZON_LABEL[v] }))} />
          </Field>
          <Field label="Estado">
            <Select value={g.status} onChange={(e) => up({ status: e.target.value as Goal['status'] })} options={(['activo', 'pausado', 'completado'] as const).map((v) => ({ value: v, label: GOAL_STATUS_LABEL[v] }))} />
          </Field>
          <Field label="Fecha de inicio">
            <Input type="date" value={g.startDate} onChange={(e) => up({ startDate: e.target.value })} />
          </Field>
          <Field label="Fecha límite">
            <Input type="date" value={g.dueDate} onChange={(e) => up({ dueDate: e.target.value })} />
          </Field>
        </div>
        <label className="flex items-center justify-between rounded-xl bg-ink-50 px-3.5 py-3 dark:bg-white/[.04]">
          <span className="text-[15px]">Objetivo principal de {PILLARS.find((p) => p.id === g.pillar)?.short ?? 'su pilar'}</span>
          <Toggle label="Objetivo principal del pilar" checked={!!g.pillarMain} onChange={(v) => up({ pillarMain: v })} />
        </label>
        <IndicatorsEditor value={g.indicators ?? []} onChange={(indicators) => up({ indicators })} />
        <Field label="Objetivos relacionados (opcional)" hint="Por ejemplo, un ahorro vinculado a un viaje.">
          <div className="space-y-1.5">
            {(g.linkedGoalIds ?? []).map((id) => {
              const x = goals.find((y) => y.id === id);
              return (
                <div key={id} className="flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 text-[15px] dark:bg-white/[.04]">
                  <span className="flex-1">{x ? x.title : 'Objetivo eliminado'}</span>
                  <button type="button" aria-label="Quitar relación" onClick={() => up({ linkedGoalIds: (g.linkedGoalIds ?? []).filter((y) => y !== id) })} className="text-ink-400">
                    <X size={16} />
                  </button>
                </div>
              );
            })}
            <Select
              aria-label="Añadir objetivo relacionado"
              value=""
              onChange={(e) => e.target.value && up({ linkedGoalIds: [...(g.linkedGoalIds ?? []), e.target.value] })}
              options={[{ value: '', label: 'Vincular con…' }, ...goals.filter((x) => x.id !== item?.id && !(g.linkedGoalIds ?? []).includes(x.id)).map((x) => ({ value: x.id, label: x.title }))]}
            />
          </div>
        </Field>
        <Field label="Objetivo superior (opcional)" hint="Divide objetivos grandes en objetivos más pequeños.">
          <Select
            value={g.parentId ?? ''}
            onChange={(e) => up({ parentId: e.target.value || undefined })}
            options={[{ value: '', label: 'Ninguno (objetivo principal)' }, ...goals.filter((x) => !excluded.has(x.id)).map((x) => ({ value: x.id, label: x.title }))]}
          />
        </Field>
        <Field label="Cómo se mide el progreso">
          <Select
            value={g.progressMode}
            onChange={(e) => up({ progressMode: e.target.value as Goal['progressMode'] })}
            options={[
              { value: 'manual', label: 'Lo indico yo manualmente' },
              { value: 'auto', label: 'Automático: subobjetivos y tareas' },
            ]}
          />
        </Field>
        {g.progressMode === 'manual' && (
          <Field label={`Progreso: ${g.progress}%`}>
            <input type="range" min={0} max={100} step={5} value={g.progress} onChange={(e) => up({ progress: Number(e.target.value) })} className="w-full accent-accent" aria-label="Progreso" />
          </Field>
        )}
        {item && (
          <Field label="Nota para el historial (opcional)">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="¿Qué ha cambiado?" />
          </Field>
        )}
        <div>
          <span className="mb-1.5 block text-[13px] font-medium text-ink-500 dark:text-ink-300">Próximas acciones</span>
          <div className="space-y-1.5">
            {g.nextActions.map((a, i) => (
              <div key={i} className="flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 text-[15px] dark:bg-white/[.04]">
                <span className="flex-1">{a}</span>
                <button type="button" aria-label="Quitar acción" onClick={() => up({ nextActions: g.nextActions.filter((_, j) => j !== i) })} className="text-ink-400">
                  <X size={16} />
                </button>
              </div>
            ))}
            <div className="flex gap-2">
              <Input
                value={na}
                onChange={(e) => setNa(e.target.value)}
                placeholder="Añadir acción"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (na.trim()) up({ nextActions: [...g.nextActions, na.trim()] }), setNa('');
                  }
                }}
              />
              <Button type="button" variant="secondary" aria-label="Añadir acción" onClick={() => na.trim() && (up({ nextActions: [...g.nextActions, na.trim()] }), setNa(''))}>
                <Plus size={18} />
              </Button>
            </div>
          </div>
        </div>
      </form>
    </Sheet>
  );
}

function IndicatorsEditor({ value, onChange }: { value: GoalIndicator[]; onChange: (v: GoalIndicator[]) => void }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<GoalIndicator['kind']>('resultado');
  const add = () => {
    if (!text.trim()) return;
    onChange([...value, { kind, text: text.trim() }]);
    setText('');
  };
  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-medium text-ink-500 dark:text-ink-300">Indicadores (opcional)</span>
      <div className="space-y-1.5">
        {value.map((ind, i) => (
          <div key={i} className="flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 text-[15px] dark:bg-white/[.04]">
            <span className="text-xs text-ink-400">{ind.kind === 'actividad' ? 'Actividad' : 'Resultado'}</span>
            <span className="flex-1">{ind.text}</span>
            <button type="button" aria-label="Quitar indicador" onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-ink-400">
              <X size={16} />
            </button>
          </div>
        ))}
        <div className="flex gap-2">
          <Select aria-label="Tipo de indicador" className="!w-32 shrink-0" value={kind} onChange={(e) => setKind(e.target.value as GoalIndicator['kind'])} options={[{ value: 'actividad', label: 'Actividad' }, { value: 'resultado', label: 'Resultado' }]} />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="p. ej. 5 llamadas" aria-label="Indicador" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
          <Button type="button" variant="secondary" aria-label="Añadir indicador" onClick={add}>
            <Plus size={18} />
          </Button>
        </div>
      </div>
    </div>
  );
}

// ====================== Hábito ======================

export function HabitForm({ item, defaults, onClose }: { item?: Habit; defaults?: Partial<Habit>; onClose: () => void }) {
  const [h, setH] = useState<Omit<Habit, 'id' | 'createdAt' | 'updatedAt'>>(item ?? { name: '', pillar: 'personal', kind: 'adquirir', days: [0, 1, 2, 3, 4, 5, 6], archived: false, ...defaults });
  const { confirm } = useUI();
  const { saving, run } = useSaveGuard();
  const up = (p: Partial<Habit>) => setH((x) => ({ ...x, ...p }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!h.name.trim() || !h.days.length) return;
    const ok = await run(async () => {
      if (item) await db.habits.put({ ...item, ...h, name: h.name.trim(), updatedAt: now() });
      else await db.habits.add(stamp({ ...h, name: h.name.trim() }));
    }, item ? 'Hábito actualizado' : 'Hábito creado');
    if (ok) onClose();
  };
  const del = async () => {
    if (!item || !(await confirm({ title: '¿Eliminar hábito?', text: 'Se borrará también todo su historial. Si solo quieres dejar de seguirlo, archívalo.', confirm: 'Eliminar', danger: true }))) return;
    await deleteHabit(item.id);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={item ? 'Editar hábito' : 'Nuevo hábito'} footer={<Footer onCancel={onClose} onDelete={item ? del : undefined} saving={saving} />}>
      <form id="editor-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Hábito">
          <Input autoFocus value={h.name} onChange={(e) => up({ name: e.target.value })} required maxLength={120} placeholder={h.kind === 'adquirir' ? 'p. ej. Meditar 10 minutos' : 'p. ej. Sin pantallas tras las 23:00'} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo">
            <Select value={h.kind} onChange={(e) => up({ kind: e.target.value as Habit['kind'] })} options={[{ value: 'adquirir', label: 'Quiero adquirirlo' }, { value: 'eliminar', label: 'Quiero eliminarlo' }]} />
          </Field>
          <Field label="Pilar">
            <Select value={h.pillar} onChange={(e) => up({ pillar: e.target.value as PillarId })} options={pillarOptions} />
          </Field>
        </div>
        <p className="text-xs text-ink-400">{h.kind === 'eliminar' ? 'Marca el día como cumplido cuando NO hayas caído en el hábito.' : 'Marca el día como cumplido cuando lo hayas hecho.'}</p>
        <Field label="Días">
          <div className="flex gap-1.5">
            {DAYS_SHORT.map((d, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={h.days.includes(i)}
                onClick={() => up({ days: h.days.includes(i) ? h.days.filter((x) => x !== i) : [...h.days, i].sort() })}
                className={cx('h-10 flex-1 rounded-xl text-sm font-semibold transition', h.days.includes(i) ? 'bg-accent text-white' : 'bg-ink-100 text-ink-500 dark:bg-white/[.06]')}
              >
                {d}
              </button>
            ))}
          </div>
        </Field>
        {item && (
          <label className="flex items-center justify-between rounded-xl bg-ink-50 px-3.5 py-3 dark:bg-white/[.04]">
            <span className="text-[15px]">Archivado (oculto del día a día)</span>
            <Toggle label="Archivado" checked={h.archived} onChange={(v) => up({ archived: v })} />
          </label>
        )}
      </form>
    </Sheet>
  );
}

// ====================== Evento ======================

export const EVENT_KIND_LABEL: Record<LifeEvent['kind'], string> = {
  evento: 'Evento',
  'fecha-importante': 'Fecha importante',
  competicion: 'Competición',
  plan: 'Plan',
  entrega: 'Entrega',
};

export function EventForm({ item, defaults, onClose }: { item?: LifeEvent; defaults?: Partial<LifeEvent>; onClose: () => void }) {
  const [ev, setEv] = useState<Omit<LifeEvent, 'id' | 'createdAt' | 'updatedAt'>>(item ?? { title: '', date: today(), time: '', pillar: 'relaciones', kind: 'evento', notes: '', yearly: false, ...defaults });
  const { confirm } = useUI();
  const { saving, run } = useSaveGuard();
  const up = (p: Partial<LifeEvent>) => setEv((x) => ({ ...x, ...p }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ev.title.trim() || !ev.date) return;
    const ok = await run(async () => {
      if (item) await db.events.put({ ...item, ...ev, title: ev.title.trim(), updatedAt: now() });
      else await db.events.add(stamp({ ...ev, title: ev.title.trim() }));
    }, 'Guardado');
    if (ok) onClose();
  };
  const del = async () => {
    if (!item || !(await confirm({ title: '¿Eliminar este evento?', confirm: 'Eliminar', danger: true }))) return;
    await db.events.delete(item.id);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={item ? 'Editar evento' : 'Nuevo evento'} footer={<Footer onCancel={onClose} onDelete={item ? del : undefined} saving={saving} />}>
      <form id="editor-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Título">
          <Input autoFocus value={ev.title} onChange={(e) => up({ title: e.target.value })} required maxLength={160} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha">
            <Input type="date" value={ev.date} onChange={(e) => up({ date: e.target.value })} required />
          </Field>
          <Field label="Hora">
            <Input type="time" value={ev.time} onChange={(e) => up({ time: e.target.value })} />
          </Field>
          <Field label="Tipo">
            <Select value={ev.kind} onChange={(e) => up({ kind: e.target.value as LifeEvent['kind'] })} options={Object.entries(EVENT_KIND_LABEL).map(([value, label]) => ({ value, label }))} />
          </Field>
          <Field label="Pilar">
            <Select value={ev.pillar} onChange={(e) => up({ pillar: e.target.value as PillarId })} options={pillarOptions} />
          </Field>
        </div>
        <label className="flex items-center justify-between rounded-xl bg-ink-50 px-3.5 py-3 dark:bg-white/[.04]">
          <span className="text-[15px]">Se repite cada año</span>
          <Toggle label="Se repite cada año" checked={ev.yearly} onChange={(v) => up({ yearly: v })} />
        </label>
        <Field label="Notas">
          <Textarea rows={3} value={ev.notes} onChange={(e) => up({ notes: e.target.value })} />
        </Field>
      </form>
    </Sheet>
  );
}

// ====================== Movimiento financiero ======================

export const INCOME_CATS = ['Nómina', 'Proyecto / negocio', 'Freelance', 'Inversiones', 'Otros ingresos'];
export const EXPENSE_CATS = ['Vivienda', 'Alimentación', 'Transporte', 'Suministros', 'Salud', 'Formación', 'Ocio', 'Ropa', 'Viajes', 'Suscripciones', 'Regalos', 'Impuestos', 'Otros gastos'];

export function TxForm({ item, defaults, onClose }: { item?: Transaction; defaults?: Partial<Transaction>; onClose: () => void }) {
  const [tx, setTx] = useState<Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>>(item ?? { date: today(), type: 'gasto', amount: 0, category: 'Alimentación', note: '', ...defaults });
  const [amount, setAmount] = useState(item ? String(item.amount) : defaults?.amount ? String(defaults.amount) : '');
  const { confirm } = useUI();
  const { saving, run } = useSaveGuard();
  const up = (p: Partial<Transaction>) => setTx((x) => ({ ...x, ...p }));
  const cats = tx.type === 'ingreso' ? INCOME_CATS : EXPENSE_CATS;
  useEffect(() => {
    if (!cats.includes(tx.category)) up({ category: cats[0] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tx.type]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return;
    const ok = await run(async () => {
      const data = { ...tx, amount: Math.round(n * 100) / 100 };
      if (item) await db.transactions.put({ ...item, ...data, updatedAt: now() });
      else await db.transactions.add(stamp(data));
    }, 'Movimiento guardado');
    if (ok) onClose();
  };
  const del = async () => {
    if (!item || !(await confirm({ title: '¿Eliminar movimiento?', confirm: 'Eliminar', danger: true }))) return;
    await db.transactions.delete(item.id);
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={item ? 'Editar movimiento' : 'Nuevo movimiento'} footer={<Footer onCancel={onClose} onDelete={item ? del : undefined} saving={saving} />}>
      <form id="editor-form" onSubmit={submit} className="space-y-3.5">
        <div className="flex rounded-xl bg-ink-100 p-1 dark:bg-white/[.05]">
          {(['gasto', 'ingreso'] as const).map((t) => (
            <button key={t} type="button" onClick={() => up({ type: t })} className={cx('flex-1 rounded-lg py-2 text-sm font-semibold transition', tx.type === t ? (t === 'gasto' ? 'bg-red-500 text-white' : 'bg-emerald-500 text-white') : 'text-ink-500')}>
              {t === 'gasto' ? 'Gasto' : 'Ingreso'}
            </button>
          ))}
        </div>
        <Field label="Importe (€)">
          <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="0,00" required className="text-2xl font-semibold tabular-nums" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoría">
            <Select value={tx.category} onChange={(e) => up({ category: e.target.value })} options={cats.map((c) => ({ value: c, label: c }))} />
          </Field>
          <Field label="Fecha">
            <Input type="date" value={tx.date} onChange={(e) => up({ date: e.target.value })} required />
          </Field>
        </div>
        <Field label="Concepto">
          <Input value={tx.note} onChange={(e) => up({ note: e.target.value })} maxLength={160} />
        </Field>
      </form>
    </Sheet>
  );
}

// ====================== Elemento genérico de colección ======================

export function EntryForm({ def, item, defaults, onClose }: { def: CollectionDef; item?: Entry; defaults?: Partial<Entry>; onClose: () => void }) {
  const [e, setE] = useState<Omit<Entry, 'id' | 'createdAt' | 'updatedAt'>>(item ?? { ...emptyEntry(def), ...defaults });
  const { confirm, toast } = useUI();
  const { saving, run } = useSaveGuard();
  const up = (p: Partial<Entry>) => setE((x) => ({ ...x, ...p }));

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const requiresTitle = def.fields.find((f) => f.key === 'title')?.required;
    if (requiresTitle && !e.title.trim()) return;
    const ok = await run(async () => {
      if (item) await db.entries.put({ ...item, ...e, title: e.title.trim(), updatedAt: now() });
      else await db.entries.add(stamp({ ...e, title: e.title.trim() }));
    }, 'Guardado');
    if (ok) onClose();
  };
  const del = async () => {
    if (!item || !(await confirm({ title: `¿Eliminar ${def.singular}?`, text: 'Esta acción no se puede deshacer.', confirm: 'Eliminar', danger: true }))) return;
    await db.entries.delete(item.id);
    onClose();
  };
  const onImage = async (file?: File) => {
    if (!file) return;
    try {
      up({ image: await compressImage(file) });
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <Sheet open onClose={onClose} title={item ? `Editar ${def.singular}` : `Añadir ${def.singular}`} footer={<Footer onCancel={onClose} onDelete={item ? del : undefined} saving={saving} />}>
      <form id="editor-form" onSubmit={submit} className="grid grid-cols-2 gap-3.5">
        {def.fields.map((f, idx) => {
          const wide = ['text', 'textarea', 'image', 'progress', 'url'].includes(f.type) || f.key === 'title';
          const val = (e as Partial<Entry>)[f.key];
          let control: ReactNode = null;
          switch (f.type) {
            case 'text':
              control = <Input autoFocus={idx === 0} value={String(val ?? '')} onChange={(x) => up({ [f.key]: x.target.value })} required={f.required} placeholder={f.placeholder} maxLength={200} />;
              break;
            case 'url':
              control = <Input type="url" value={String(val ?? '')} onChange={(x) => up({ [f.key]: x.target.value })} placeholder={f.placeholder} />;
              break;
            case 'textarea':
              control = <Textarea rows={3} value={String(val ?? '')} onChange={(x) => up({ [f.key]: x.target.value })} placeholder={f.placeholder} />;
              break;
            case 'number':
              control = (
                <div className="relative">
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min={f.min}
                    max={f.max}
                    value={val === 0 && !item ? '' : String(val ?? '')}
                    onChange={(x) => up({ [f.key]: x.target.value === '' ? 0 : Number(x.target.value) })}
                    className={f.suffix ? 'pr-12' : ''}
                  />
                  {f.suffix && <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-400">{f.suffix}</span>}
                </div>
              );
              break;
            case 'date':
              control = <Input type="date" value={String(val ?? '')} onChange={(x) => up({ [f.key]: x.target.value })} />;
              break;
            case 'select':
              control = <Select value={String(val ?? '')} onChange={(x) => up({ [f.key]: x.target.value })} options={[...(f.key !== 'status' ? [{ value: '', label: '—' }] : []), ...(f.options ?? []).map((o) => ({ value: o, label: o }))]} />;
              break;
            case 'rating':
              control = <Stars value={Number(val) || 0} max={f.max ?? 5} onChange={(v) => up({ [f.key]: v })} />;
              break;
            case 'progress':
              control = <input type="range" min={0} max={100} step={5} value={Number(val) || 0} onChange={(x) => up({ [f.key]: Number(x.target.value) })} className="w-full accent-accent" aria-label={f.label} />;
              break;
            case 'image':
              control = (
                <div>
                  {e.image ? (
                    <div className="relative overflow-hidden rounded-xl">
                      <img src={e.image} alt="" className="max-h-56 w-full object-cover" />
                      <button type="button" onClick={() => up({ image: undefined })} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white" aria-label="Quitar imagen">
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <label className="flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-ink-300 text-sm text-ink-400 dark:border-white/10">
                      <ImagePlus size={22} />
                      Añadir imagen
                      <input type="file" accept="image/*" className="hidden" onChange={(x) => onImage(x.target.files?.[0])} />
                    </label>
                  )}
                </div>
              );
              break;
          }
          return (
            <div key={String(f.key)} className={wide ? 'col-span-2' : 'col-span-1'}>
              <Field label={f.type === 'progress' ? `${f.label}: ${Number(val) || 0}%` : f.label}>{control}</Field>
            </div>
          );
        })}
      </form>
    </Sheet>
  );
}
