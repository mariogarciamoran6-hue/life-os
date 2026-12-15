import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Inbox as InboxIcon, RefreshCw, Send, Smartphone, Trash2, X } from 'lucide-react';
import { db } from '../db/db';
import type { Capture, CaptureKind, PillarId } from '../db/types';
import { PageHeader } from '../components/Layout';
import { Button, Card, Chip, Empty, Field, Input, SectionTitle, Select, Textarea, useUI } from '../components/ui';
import { useServer } from '../hooks/useServer';
import { useOnline } from '../hooks/useOnline';
import { addLocalCapture, destinationLabel, KIND_OPTIONS, saveCapture, syncInbox } from '../lib/capture';
import { PILLAR_MAP, PILLARS } from '../lib/pillars';

const pillarOptions = PILLARS.map((p) => ({ value: p.id, label: p.name }));

/** Sincroniza la bandeja con el servidor (si está configurado). Devuelve un mensaje legible. */
export function useInboxSync() {
  const cfg = useServer();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (silent = false) => {
    if (!cfg || !online || busy) return null;
    setBusy(true);
    setError(null);
    try {
      const r = await syncInbox();
      const n = r.captures + r.diaries;
      return n ? `${n} ${n === 1 ? 'elemento nuevo' : 'elementos nuevos'}` : silent ? null : 'No hay nada nuevo';
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { cfg, online, busy, error, run };
}

export function InboxPage() {
  const pending = useLiveQuery(() => db.captures.where('status').equals('pendiente').reverse().sortBy('receivedAt'), []) ?? [];
  const done = useLiveQuery(async () => (await db.captures.where('status').anyOf('guardada', 'descartada').reverse().sortBy('updatedAt')).slice(0, 15), []) ?? [];
  const sync = useInboxSync();
  const { toast } = useUI();
  const [text, setText] = useState('');
  const first = useRef(true);

  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    sync.run(true).then((m) => m && toast(m));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const add = async () => {
    if (!text.trim()) return;
    await addLocalCapture(text);
    setText('');
  };

  return (
    <>
      <PageHeader
        title="Bandeja de entrada"
        subtitle="Lo que capturas llega aquí. Tú decides dónde se guarda."
        back
        action={
          sync.cfg && (
            <Button variant="secondary" size="sm" onClick={() => sync.run().then((m) => m && toast(m))} disabled={sync.busy || !sync.online} aria-label="Sincronizar">
              <RefreshCw size={16} className={sync.busy ? 'animate-spin' : ''} />
            </Button>
          )
        }
      />

      <Card className="space-y-2">
        <Textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Escribe una idea, tarea, gasto… (funciona sin conexión)"
          aria-label="Captura rápida"
          onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && add()}
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-ink-400">Atajos: «tarea:», «idea:», «gasto:», «objetivo:», «nota:»…</p>
          <Button size="sm" onClick={add} disabled={!text.trim()}>
            <Send size={15} /> Capturar
          </Button>
        </div>
      </Card>

      {sync.error && <p className="mt-3 rounded-xl bg-red-500/10 p-3 text-sm text-red-500">No se ha podido sincronizar: {sync.error} Lo que enviaste sigue a salvo en el servidor; se reintentará.</p>}
      {!sync.cfg && (
        <Link to="/atajos" className="mt-3 flex items-center gap-3 rounded-2xl border border-dashed border-ink-200 p-3 text-sm text-ink-500 dark:border-white/10">
          <Smartphone size={18} className="text-accent" />
          <span className="flex-1">Conecta el atajo del iPhone para capturar sin abrir la app.</span>
          <ArrowRight size={16} />
        </Link>
      )}

      <SectionTitle>Pendientes de revisar {pending.length > 0 && `(${pending.length})`}</SectionTitle>
      {pending.length === 0 ? (
        <Empty icon={<InboxIcon size={28} />} title="Bandeja vacía" text="Todo lo capturado está en su sitio." />
      ) : (
        <div className="space-y-3">
          {pending.map((c) => (
            <CaptureCard key={c.id} c={c} />
          ))}
        </div>
      )}

      {done.length > 0 && (
        <>
          <SectionTitle>Procesado recientemente</SectionTitle>
          <Card className="divide-y divide-ink-100 p-0 dark:divide-white/[.05]">
            {done.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                {c.status === 'guardada' ? <Check size={16} className="shrink-0 text-emerald-500" /> : <X size={16} className="shrink-0 text-ink-400" />}
                <span className="line-clamp-2 flex-1 text-ink-600 dark:text-ink-200">{c.text}</span>
                <span className="shrink-0 text-xs text-ink-400">{c.status === 'guardada' ? KIND_OPTIONS.find((k) => k.value === c.kind)?.label : 'Descartada'}</span>
              </div>
            ))}
          </Card>
        </>
      )}
    </>
  );
}

function CaptureCard({ c }: { c: Capture }) {
  const [kind, setKind] = useState<CaptureKind>(c.kind);
  const [pillar, setPillar] = useState<PillarId>(c.pillar);
  const [title, setTitle] = useState(c.text.length > 90 ? '' : c.text);
  const [amount, setAmount] = useState(c.amount ? String(c.amount) : '');
  const [date, setDate] = useState(c.date ?? '');
  const [goalId, setGoalId] = useState('');
  const goals = useLiveQuery(() => db.goals.where('status').notEqual('completado').toArray(), []) ?? [];
  const { toast } = useUI();
  const [saving, setSaving] = useState(false);

  const money = kind === 'gasto' || kind === 'ingreso';
  const save = async () => {
    setSaving(true);
    try {
      const s = await saveCapture(c, { kind, pillar: money ? 'finanzas' : kind === 'entreno' ? 'salud' : pillar, text: c.text, title: title.trim() || undefined, amount: Number(amount.replace(',', '.')) || undefined, date: date || undefined, goalId });
      toast(s.label);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };
  const discard = () => db.captures.update(c.id, { status: 'descartada', updatedAt: new Date().toISOString() });
  const conf = Math.round(c.confidence * 100);

  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-2">
        <p className="flex-1 whitespace-pre-wrap text-[15px]">{c.text}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
        <Chip>{c.source === 'atajo' ? 'Desde el atajo' : 'Escrita en la app'}</Chip>
        <span>{new Date(c.receivedAt).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
        <span>· propuesta con confianza {conf < 50 ? 'baja' : conf < 75 ? 'media' : 'alta'}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Tipo">
          <Select value={kind} onChange={(e) => setKind(e.target.value as CaptureKind)} options={KIND_OPTIONS} />
        </Field>
        {!money && kind !== 'entreno' && kind !== 'cambio-objetivo' && (
          <Field label="Pilar">
            <Select value={pillar} onChange={(e) => setPillar(e.target.value as PillarId)} options={pillarOptions} />
          </Field>
        )}
        {money && (
          <Field label="Importe (€)">
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        )}
        {kind === 'cambio-objetivo' && (
          <Field label="Objetivo">
            <Select value={goalId} onChange={(e) => setGoalId(e.target.value)} options={[{ value: '', label: 'Elige…' }, ...goals.map((g) => ({ value: g.id, label: g.title }))]} />
          </Field>
        )}
      </div>
      {kind !== 'cambio-objetivo' && (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Field label="Título">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={c.text.slice(0, 60)} />
          </Field>
          {(kind === 'tarea' || money || kind === 'entreno') && (
            <Field label="Fecha">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          )}
        </div>
      )}
      <p className="text-xs text-ink-400">
        Se guardará en: <b className="text-ink-600 dark:text-ink-200">{destinationLabel(kind, money ? 'finanzas' : pillar)}</b>
        {kind !== 'cambio-objetivo' && !money && kind !== 'entreno' && <> · {PILLAR_MAP[pillar].short}</>}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={discard} aria-label="Descartar">
          <Trash2 size={16} /> Descartar
        </Button>
        <Button className="flex-1" onClick={save} disabled={saving}>
          <Check size={16} /> Confirmar y guardar
        </Button>
      </div>
    </Card>
  );
}
