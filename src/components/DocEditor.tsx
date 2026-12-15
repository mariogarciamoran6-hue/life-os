import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Loader2 } from 'lucide-react';
import { db } from '../db/db';
import { now } from '../db/repo';
import { DOCS } from '../lib/collections';
import { Card, cx } from './ui';

/** Texto libre con guardado automático (Mi visión, día ideal...). */
export function DocEditor({ id, rows = 6, compact }: { id: string; rows?: number; compact?: boolean }) {
  const meta = DOCS[id];
  const doc = useLiveQuery(() => db.docs.get(id), [id]);
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const timer = useRef<number>();
  const latest = useRef<string | null>(null);

  // carga inicial (y cuando se restaura una copia con el editor abierto, si no hay edición en curso)
  useEffect(() => {
    if (doc === undefined && text !== null) return;
    if (state === 'saving') return;
    setText(doc?.content ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.content]);

  const save = async (value: string) => {
    try {
      await db.docs.put({ id, content: value, updatedAt: now() });
      if (latest.current === value) setState('saved');
    } catch {
      setState('error');
    }
  };

  // guardar al salir aunque no haya pasado el retardo
  useEffect(
    () => () => {
      if (timer.current && latest.current !== null) {
        window.clearTimeout(timer.current);
        void db.docs.put({ id, content: latest.current, updatedAt: now() });
      }
    },
    [id],
  );

  const onChange = (v: string) => {
    setText(v);
    latest.current = v;
    setState('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      void save(v);
    }, 600);
  };

  return (
    <Card className={cx(compact && '!p-3.5')}>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold">{meta?.title ?? id}</h3>
        <span className="flex items-center gap-1 text-xs text-ink-400" aria-live="polite">
          {state === 'saving' && <Loader2 size={12} className="animate-spin" />}
          {state === 'saved' && (
            <>
              <Check size={12} /> Guardado
            </>
          )}
          {state === 'error' && <span className="text-red-500">Error al guardar</span>}
          {state === 'idle' && doc?.updatedAt && `Editado ${new Date(doc.updatedAt).toLocaleDateString('es-ES')}`}
        </span>
      </div>
      <textarea
        aria-label={meta?.title ?? id}
        value={text ?? ''}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={meta?.hint}
        className="w-full resize-y bg-transparent text-base leading-relaxed outline-none placeholder:text-ink-400"
      />
    </Card>
  );
}
