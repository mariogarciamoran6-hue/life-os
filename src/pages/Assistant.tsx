import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, Keyboard, Link2, Loader2, Mic, Quote, RotateCcw, Square, X } from 'lucide-react';
import { db } from '../db/db';
import { now, saveGoal, stamp } from '../db/repo';
import type { Goal, PillarId, Priority } from '../db/types';
import { PageHeader } from '../components/Layout';
import { Button, Card, Chip, cx, Field, Input, Select, Textarea, useUI } from '../components/ui';
import { fmtDuration, recorderSupported, useRecorder } from '../hooks/useRecorder';
import { useServer } from '../hooks/useServer';
import { useOnline } from '../hooks/useOnline';
import { api, transcribe } from '../lib/api';
import { fmtShort, today } from '../lib/dates';
import { localInterpret, verifyInterpretation, type AssistantItem, type Interpretation } from '../lib/interpret';
import { notifyCreated } from '../lib/notify';
import { PILLAR_MAP, PILLARS } from '../lib/pillars';

const pillarOptions = PILLARS.map((p) => ({ value: p.id, label: p.name }));

type Phase = 'idle' | 'recording' | 'transcribing' | 'interpreting' | 'review';

export function AssistantPage() {
  const [params] = useSearchParams();
  const rec = useRecorder();
  const server = useServer();
  const online = useOnline();
  const [phase, setPhase] = useState<Phase>('idle');
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [result, setResult] = useState<Interpretation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const goals = useLiveQuery(() => db.goals.where('status').equals('activo').toArray(), []) ?? [];
  const canAI = !!server && online;

  // al llegar desde el botón central, empezar a grabar directamente
  useEffect(() => {
    if (started.current || params.get('grabar') !== '1' || !recorderSupported()) return;
    started.current = true;
    void rec.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (rec.state === 'recording') setPhase('recording');
  }, [rec.state]);

  // al terminar la grabación: transcribir y descartar el audio (no se guarda)
  useEffect(() => {
    if (!rec.blob || phase !== 'recording') return;
    const blob = rec.blob;
    (async () => {
      setError(null);
      if (!canAI) {
        setPhase('idle');
        setTyping(true);
        setError(!online ? 'Sin conexión no se puede transcribir. Escribe o dicta con el teclado tu instrucción.' : 'Para transcribir la voz hace falta el servidor (Ajustes → Captura rápida). Puedes escribir o dictar con el teclado.');
        rec.reset();
        return;
      }
      setPhase('transcribing');
      try {
        const t = await transcribe(blob);
        rec.reset(); // el audio se descarta: no se guarda en ningún sitio
        setText(t);
        await interpret(t);
      } catch (e) {
        rec.reset();
        setPhase('idle');
        setTyping(true);
        setError(`No se ha podido transcribir: ${(e as Error).message} Puedes escribir la instrucción.`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec.blob]);

  const interpret = async (t: string) => {
    if (t.trim().length < 3) return;
    setError(null);
    setPhase('interpreting');
    try {
      if (canAI) {
        const r = await api<{ result: unknown }>('/v1/interpret', { method: 'POST', json: { text: t, today: today(), goals: goals.map((g) => g.title) }, timeoutMs: 60000 });
        setResult(verifyInterpretation(r.result, t));
      } else setResult(localInterpret(t));
    } catch (e) {
      setError(`La IA no ha respondido (${(e as Error).message}). Se muestra la interpretación básica.`);
      setResult(localInterpret(t));
    }
    setPhase('review');
  };

  const cancel = () => {
    rec.reset();
    setPhase('idle');
    setError(null);
  };
  const restart = () => {
    setResult(null);
    setText('');
    setPhase('idle');
    setError(null);
  };

  return (
    <>
      <PageHeader title="Asistente" subtitle="Dime un objetivo o una tarea. Nada se guarda sin tu confirmación." back />

      {phase === 'idle' || phase === 'recording' ? (
        <Card className="py-6 text-center">
          {phase === 'recording' ? (
            <>
              <div className="flex h-14 items-center justify-center gap-[3px]" aria-hidden>
                {[...Array(Math.max(0, 40 - rec.level.length)).fill(0), ...rec.level.slice(-40)].map((v, i) => (
                  <span key={i} className={cx('w-[3px] rounded-full', rec.state === 'recording' ? 'bg-accent' : 'bg-ink-300')} style={{ height: `${Math.max(4, v * 56)}px` }} />
                ))}
              </div>
              <p className="mt-2 font-mono text-3xl font-light tabular-nums">{fmtDuration(rec.elapsed)}</p>
              <p className="text-sm text-ink-400">Escuchando… explica qué quieres conseguir o qué tarea añadir.</p>
              <div className="mt-5 flex items-center justify-center gap-4">
                <Button variant="secondary" onClick={cancel}>
                  <X size={16} /> Cancelar
                </Button>
                <button onClick={rec.stop} aria-label="Terminar" className="grid h-16 w-16 place-items-center rounded-full bg-red-500 text-white shadow-lg shadow-red-500/30 active:scale-95">
                  <Square size={22} fill="currentColor" />
                </button>
              </div>
            </>
          ) : (
            <>
              <button onClick={() => void rec.start()} aria-label="Hablar con el asistente" className="relative mx-auto grid h-24 w-24 place-items-center" disabled={!recorderSupported()}>
                <span className="absolute inset-0 animate-breathe rounded-full bg-accent/40" />
                <span className="relative grid h-20 w-20 place-items-center rounded-full bg-accent text-white shadow-xl shadow-accent/30 active:scale-95">
                  <Mic size={32} />
                </span>
              </button>
              <p className="mt-3 font-semibold">Pulsa y habla</p>
              <p className="mx-auto mt-1 max-w-xs text-xs text-ink-400">«Quiero ahorrar 400 euros en cuatro meses» · «Añade una tarea para llamar mañana a tres clínicas»</p>
              <button onClick={() => setTyping((v) => !v)} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
                <Keyboard size={15} /> Escribir en lugar de hablar
              </button>
            </>
          )}
          {rec.error && <p className="mx-auto mt-3 max-w-sm rounded-xl bg-red-500/10 p-3 text-left text-sm text-red-500">{rec.error}</p>}
        </Card>
      ) : phase !== 'review' ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <Loader2 size={28} className="animate-spin text-accent" />
          <p className="font-medium">{phase === 'transcribing' ? 'Transcribiendo…' : 'Entendiendo lo que has dicho…'}</p>
          <p className="max-w-xs text-xs text-ink-400">{phase === 'transcribing' ? 'El audio se envía a tu servidor de Cloudflare solo para transcribirlo y no se guarda.' : 'Solo se usará lo que has dicho.'}</p>
        </Card>
      ) : null}

      {error && (
        <p className="mt-3 flex gap-2 rounded-xl bg-amber-500/10 p-3 text-sm text-amber-600 dark:text-amber-400">
          <AlertTriangle size={18} className="shrink-0" />
          {error}
        </p>
      )}

      {(typing || phase === 'review') && (
        <Card className="mt-3 space-y-2">
          <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Escribe o dicta con el micrófono del teclado" aria-label="Instrucción" />
          <div className="flex gap-2">
            {phase === 'review' && (
              <Button variant="ghost" size="sm" onClick={restart}>
                <RotateCcw size={15} /> Empezar de nuevo
              </Button>
            )}
            <Button size="sm" className="flex-1" onClick={() => interpret(text)} disabled={text.trim().length < 3}>
              {phase === 'review' ? 'Volver a interpretar' : 'Interpretar'}
            </Button>
          </div>
          {!canAI && <p className="text-xs text-ink-400">Sin servidor o sin conexión se usa una interpretación básica, sin IA.</p>}
        </Card>
      )}

      {phase === 'review' && result && <Review result={result} setResult={setResult} />}
    </>
  );
}

function Review({ result, setResult }: { result: Interpretation; setResult: (r: Interpretation) => void }) {
  const { toast } = useUI();
  const [link, setLink] = useState(true);
  const set = (id: string, patch: Partial<AssistantItem>) => setResult({ ...result, items: result.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const pending = result.items.filter((i) => i.status === 'pendiente');
  const groups = new Set(result.items.filter((i) => i.type === 'objetivo' && i.group !== undefined).map((i) => i.group));
  const hasLinkable = [...groups].some((g) => result.items.filter((i) => i.group === g && i.type === 'objetivo').length > 1);

  const save = async (it: AssistantItem): Promise<string | null> => {
    if (!it.title.trim()) {
      toast('Escribe un título', 'error');
      return null;
    }
    try {
      if (it.type === 'tarea') {
        const t = stamp({ title: it.title.trim(), notes: `Dictado: «${it.quote}»`, pillar: it.pillar, priority: (it.priority || 'media') as Priority, date: it.date, time: it.time, done: false });
        await db.tasks.add(t);
        void notifyCreated('task', t.title, t.pillar, `/tarea/${t.id}`);
        toast('Tarea guardada');
        return t.id;
      }
      const g: Goal = stamp({
        title: it.title.trim(),
        description: [it.amount ? `Importe: ${it.amount} €` : '', it.reference ? `Referencia calculada (no confirmada): ${it.reference}` : ''].filter(Boolean).join('\n'),
        pillar: it.pillar,
        priority: (it.priority || 'media') as Priority,
        horizon: 'corto' as const,
        status: 'activo' as const,
        startDate: today(),
        dueDate: it.date,
        progressMode: 'manual' as const,
        progress: 0,
        why: '',
        nextActions: [],
        history: [],
        indicators: it.indicators,
      });
      await saveGoal(g, 'Creado con el asistente de voz');
      void notifyCreated('goal', g.title, g.pillar, `/objetivos/${g.id}`);
      toast('Objetivo guardado');
      return g.id;
    } catch (e) {
      toast(`No se pudo guardar: ${(e as Error).message}`, 'error');
      return null;
    }
  };

  const linkGroup = async (items: AssistantItem[]) => {
    if (!link) return;
    for (const g of groups) {
      const ids = items.filter((i) => i.group === g && i.type === 'objetivo' && i.savedId).map((i) => i.savedId!);
      if (ids.length < 2) continue;
      for (const id of ids) {
        const goal = await db.goals.get(id);
        if (goal) await db.goals.update(id, { linkedGoalIds: [...new Set([...(goal.linkedGoalIds ?? []), ...ids.filter((x) => x !== id)])], updatedAt: now() });
      }
    }
  };

  const confirmOne = async (it: AssistantItem) => {
    const id = await save(it);
    if (!id) return;
    const items = result.items.map((i) => (i.id === it.id ? { ...i, status: 'guardado' as const, savedId: id } : i));
    setResult({ ...result, items });
    await linkGroup(items);
  };
  const confirmAll = async () => {
    let items = result.items;
    for (const it of pending) {
      const id = await save(it);
      if (id) items = items.map((i) => (i.id === it.id ? { ...i, status: 'guardado' as const, savedId: id } : i));
    }
    setResult({ ...result, items });
    await linkGroup(items);
  };

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-400">
        <Chip color={result.source === 'ia' ? '#a78bfa' : undefined}>{result.source === 'ia' ? 'Interpretado con IA · Cloudflare Workers AI' : 'Interpretación básica sin IA'}</Chip>
        {result.discarded > 0 && <span>{result.discarded === 1 ? 'Se ha descartado 1 propuesta que no estaba en lo que dijiste.' : `Se han descartado ${result.discarded} propuestas que no estaban en lo que dijiste.`}</span>}
      </div>

      {result.questions.length > 0 && (
        <Card className="space-y-1 border-amber-400/40 text-sm">
          <p className="font-semibold">Necesito que me aclares algo</p>
          {result.questions.map((q, i) => (
            <p key={i} className="text-ink-500 dark:text-ink-300">
              {q}
            </p>
          ))}
          <p className="text-xs text-ink-400">Completa tu instrucción arriba y pulsa «Volver a interpretar».</p>
        </Card>
      )}

      {result.items.length === 0 && result.questions.length === 0 && <Card className="text-sm text-ink-400">No he encontrado ningún objetivo ni tarea en lo que has dicho.</Card>}

      {result.items.map((it) => (
        <ItemCard key={it.id} it={it} set={(p) => set(it.id, p)} onConfirm={() => confirmOne(it)} />
      ))}

      {hasLinkable && (
        <label className="flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2.5 text-sm dark:bg-white/[.04]">
          <input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} className="h-4 w-4 accent-accent" />
          <Link2 size={15} className="text-accent" /> Vincular entre sí los objetivos relacionados
        </label>
      )}
      {pending.length > 1 && (
        <Button className="w-full" onClick={confirmAll}>
          <Check size={16} /> Confirmar y guardar las {pending.length} propuestas
        </Button>
      )}
      {result.items.length > 0 && pending.length === 0 && (
        <p className="text-center text-sm text-ink-400">
          Listo. <Link to="/" className="font-medium text-accent">Volver al inicio</Link>
        </p>
      )}
      <p className="text-center text-xs text-ink-400">Si sales de esta pantalla sin confirmar, no se guarda nada.</p>
    </div>
  );
}

function ItemCard({ it, set, onConfirm }: { it: AssistantItem; set: (p: Partial<AssistantItem>) => void; onConfirm: () => void }) {
  if (it.status !== 'pendiente')
    return (
      <Card className="flex items-center gap-3 !py-3 text-sm">
        {it.status === 'guardado' ? <Check size={18} className="text-emerald-500" /> : <X size={18} className="text-ink-400" />}
        <span className="flex-1">
          {it.type === 'objetivo' ? 'Objetivo' : 'Tarea'}: {it.title}
        </span>
        {it.status === 'guardado' && it.savedId && (
          <Link to={it.type === 'objetivo' ? `/objetivos/${it.savedId}` : `/tarea/${it.savedId}`} className="font-medium text-accent">
            Ver
          </Link>
        )}
      </Card>
    );
  const color = PILLAR_MAP[it.pillar].color;
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg bg-ink-100 p-0.5 text-xs font-medium dark:bg-white/[.06]" role="tablist" aria-label="Tipo">
          {(['objetivo', 'tarea'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={it.type === t} onClick={() => set({ type: t })} className={cx('rounded-md px-2.5 py-1', it.type === t ? 'bg-white shadow-sm dark:bg-ink-700' : 'text-ink-400')}>
              {t === 'objetivo' ? 'Objetivo' : 'Tarea'}
            </button>
          ))}
        </div>
        <span className="h-2 w-2 rounded-full" style={{ background: color }} />
        <span className="text-xs text-ink-400">{PILLAR_MAP[it.pillar].name}</span>
      </div>
      <Field label="Título">
        <Input value={it.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <p className="flex gap-1.5 text-xs italic text-ink-400">
        <Quote size={12} className="mt-0.5 shrink-0" />«{it.quote}»
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Pilar">
          <Select value={it.pillar} onChange={(e) => set({ pillar: e.target.value as PillarId })} options={pillarOptions} />
        </Field>
        <Field label={it.type === 'objetivo' ? 'Fecha límite' : 'Fecha'}>
          <Input type="date" value={it.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        {it.type === 'tarea' && (
          <Field label="Hora">
            <Input type="time" value={it.time} onChange={(e) => set({ time: e.target.value })} />
          </Field>
        )}
        <Field label="Prioridad">
          <Select value={it.priority} onChange={(e) => set({ priority: e.target.value as Priority | '' })} options={[{ value: '', label: 'Sin indicar (media)' }, { value: 'alta', label: 'Alta' }, { value: 'media', label: 'Media' }, { value: 'baja', label: 'Baja' }]} />
        </Field>
      </div>
      <p className="-mt-1 text-xs text-ink-400">{it.whenText ? `Plazo que dijiste: «${it.whenText}»${it.date ? ` → ${fmtShort(it.date)}` : ' (no he sabido calcular la fecha: indícala tú)'}` : 'No has indicado plazo.'}</p>
      {it.type === 'objetivo' && it.indicators.length > 0 && (
        <div className="space-y-1">
          <p className="text-[13px] font-medium text-ink-500 dark:text-ink-300">Indicadores</p>
          {it.indicators.map((ind, i) => (
            <div key={i} className="flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 text-sm dark:bg-white/[.04]">
              <span className="text-xs text-ink-400">{ind.kind === 'actividad' ? 'Actividad' : 'Resultado'}</span>
              <span className="flex-1">{ind.text}</span>
              <button aria-label="Quitar indicador" onClick={() => set({ indicators: it.indicators.filter((_, j) => j !== i) })} className="text-ink-400">
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
      {it.amount !== undefined && <p className="text-sm">Importe que dijiste: <b>{it.amount} €</b></p>}
      {it.reference && (
        <p className="rounded-xl bg-sky-500/10 p-2.5 text-xs text-sky-600 dark:text-sky-300">
          <b>Referencia calculada, no es un compromiso:</b> {it.reference}. Se guardará como nota; tú decides si la conviertes en un plan.
        </p>
      )}
      <div className="flex gap-2">
        <Button variant="secondary" onClick={() => set({ status: 'descartado' })}>
          Descartar
        </Button>
        <Button className="flex-1" onClick={onConfirm}>
          <Check size={16} /> Confirmar y guardar
        </Button>
      </div>
    </Card>
  );
}
