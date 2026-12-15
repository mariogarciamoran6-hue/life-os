import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams } from 'react-router-dom';
import { BellRing, CheckCircle2 } from 'lucide-react';
import { db } from '../db/db';
import { PageHeader } from '../components/Layout';
import { TaskRow } from '../components/items';
import { Button, Card, Empty, PillarChip } from '../components/ui';
import { useEditor } from '../components/forms';
import { fmtLong } from '../lib/dates';

/** Destino de las notificaciones de recordatorio. */
export function TaskPage() {
  const { id = '' } = useParams();
  const task = useLiveQuery(() => db.tasks.get(id).then((t) => t ?? null), [id]);
  const open = useEditor();
  if (task === undefined) return null;
  if (task === null)
    return (
      <>
        <PageHeader title="Tarea" back />
        <Empty title="Esta tarea ya no existe" text="Se eliminó después de programar el aviso. No hay nada pendiente." action={<Link to="/planificador"><Button>Ir al planificador</Button></Link>} />
      </>
    );
  return (
    <>
      <PageHeader title="Tarea" subtitle={task.date ? `${fmtLong(task.date)}${task.time ? ` · ${task.time}` : ''}` : 'Sin fecha'} back />
      {task.done && (
        <p className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 size={18} /> Ya la completaste{task.doneAt ? ` el ${new Date(task.doneAt).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}.
        </p>
      )}
      <Card className="!p-1">
        <TaskRow task={task} />
      </Card>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-400">
        <PillarChip pillar={task.pillar} />
        {task.reminder !== null && task.time && (
          <span className="flex items-center gap-1">
            <BellRing size={14} /> Con aviso
          </span>
        )}
      </div>
      {task.notes && <p className="mt-3 whitespace-pre-wrap text-[15px] text-ink-600 dark:text-ink-200">{task.notes}</p>}
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={() => open({ type: 'task', item: task })}>
          Editar
        </Button>
        <Link to="/planificador" className="flex-1">
          <Button variant="secondary" className="w-full">
            Planificador
          </Button>
        </Link>
      </div>
    </>
  );
}
