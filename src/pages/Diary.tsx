import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Lightbulb,
  Loader2,
  Mic,
  Pause,
  PenLine,
  Play,
  Plus,
  Quote,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { db } from '../db/db';
import type { DayAnalysis, EvidenceItem, JournalEntry, PillarId, Proposal, TomorrowItem } from '../db/types';
import { PageHeader } from '../components/Layout';
import { Button, Card, Chip, cx, Empty, Field, Input, PillarChip, SectionTitle, Select, Textarea, useUI } from '../components/ui';
import { fmtDuration, recorderSupported, useRecorder } from '../hooks/useRecorder';
import { useServer } from '../hooks/useServer';
import { useOnline } from '../hooks/useOnline';
import { transcribe } from '../lib/api';
import { destinationLabel } from '../lib/capture';
import { addDays, DAYS_SHORT, fmtLong, fmtMonth, fmtShort, monthGrid, monthKey, today } from '../lib/dates';
import { analyzeEntry, applyProposal, createDraft, deleteAudio, deleteEntry, journalStreak, planTomorrow, updateAnalysis } from '../lib/journal';
import { PILLAR_MAP, PILLARS } from '../lib/pillars';

const pillarOptions = PILLARS.map((p) => ({ value: p.id, label: p.name }));
const PROPOSAL_LABEL: Record<Proposal['type'], string> = {
  tarea: 'Tarea',
  objetivo: 'Objetivo',
  idea: 'Idea',
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  entreno: 'Entrenamiento',
  habito: 'Hábito',
  aprendizaje: 'Aprendizaje',
  experiencia: 'Experiencia',
};

// ============================================================================
// Portada del diario
// ============================================================================

export function DiaryPage() {
  const all = useLiveQuery(() => db.journal.orderBy('date').reverse().toArray(), []);
  const nav = useNavigate();
  const [month, setMonth] = useState(monthKey(today()));
  const entries = all ?? [];
  const saved = entries.filter((e) => e.status === 'guardada');
  const drafts = entries.filter((e) => e.status === 'borrador');
  const dates = saved.map((e) => e.date);
  const streak = journalStreak(dates);
  const thisMonth = new Set(dates.filter((d) => d.startsWith(monthKey(today())))).size;
  const byDate = useMemo(() => {
    const m = new Map<string, JournalEntry>();
    for (const e of entries) if (!m.has(e.date) || e.status === 'guardada') m.set(e.date, e);
    return m;
  }, [entries]);
  const shiftMonth = (n: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  return (
    <>
      <PageHeader title="Diario" subtitle="Cuenta tu día. LIFE OS te ayuda a entenderlo." action={<Link to="/evolucion" className="mt-1 flex items-center gap-1 text-sm font-medium text-accent"><TrendingUp size={16} /> Evolución</Link>} />

      <Card className="relative overflow-hidden py-8 text-center">
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-accent/[.07] to-transparent" />
        <button onClick={() => nav('/diario/nuevo?modo=grabar')} className="group relative mx-auto grid h-28 w-28 place-items-center" aria-label="Grabar mi día">
          <span className="absolute inset-0 animate-breathe rounded-full bg-accent/40" />
          <span className="relative grid h-24 w-24 place-items-center rounded-full bg-accent text-white shadow-xl shadow-accent/30 transition group-active:scale-95">
            <Mic size={38} />
          </span>
        </button>
        <p className="relative mt-4 text-lg font-semibold">Grabar mi día</p>
        <p className="relative mx-auto mt-1 max-w-xs text-sm text-ink-400">Habla con naturalidad: qué has hecho, cómo te has sentido, qué ha costado y qué quieres mañana.</p>
        <div className="relative mt-5 flex justify-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => nav('/diario/nuevo?modo=escribir')}>
            <PenLine size={15} /> Escribir
          </Button>
          <Button variant="secondary" size="sm" onClick={() => nav('/diario/nuevo?modo=subir')}>
            <Upload size={15} /> Subir audio
          </Button>
        </div>
      </Card>

      {drafts.length > 0 && (
        <>
          <SectionTitle>Pendientes de revisar</SectionTitle>
          <div className="space-y-2">
            {drafts.map((e) => (
              <Card key={e.id} as="button" onClick={() => nav(`/diario/${e.id}`)} className="flex items-center gap-3 border-amber-400/30">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-500">{e.source === 'audio' || e.source === 'atajo' ? <Mic size={18} /> : <PenLine size={18} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{e.title || fmtLong(e.date)}</span>
                  <span className="block text-xs text-ink-400">{e.source === 'atajo' ? 'Desde el atajo Diario de voz' : 'Borrador'} · {e.transcript ? `${e.transcript.split(/\s+/).length} palabras` : 'sin texto'}{e.analysis ? ' · analizado' : ''}</span>
                </span>
                <ChevronRight size={18} className="text-ink-400" />
              </Card>
            ))}
          </div>
        </>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2">
        <Stat icon={<Flame size={16} className="text-orange-400" />} value={streak} label={streak === 1 ? 'día seguido' : 'días seguidos'} />
        <Stat icon={<CalendarPlus size={16} className="text-accent" />} value={thisMonth} label="días este mes" />
        <Stat icon={<PenLine size={16} className="text-violet-400" />} value={saved.length} label="entradas" />
      </div>

      <SectionTitle
        action={
          <div className="flex items-center gap-1">
            <button aria-label="Mes anterior" onClick={() => shiftMonth(-1)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 dark:hover:bg-white/[.06]">
              <ChevronLeft size={18} />
            </button>
            <button aria-label="Mes siguiente" onClick={() => shiftMonth(1)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 dark:hover:bg-white/[.06]">
              <ChevronRight size={18} />
            </button>
          </div>
        }
      >
        <span className="capitalize">{fmtMonth(month)}</span>
      </SectionTitle>
      <Card>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-ink-400">
          {DAYS_SHORT.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {monthGrid(`${month}-01`).map((d) => {
            const e = byDate.get(d);
            const inMonth = d.startsWith(month);
            const color = e?.pillars[0] ? PILLAR_MAP[e.pillars[0]].color : '#3b82f6';
            return (
              <button
                key={d}
                disabled={!e}
                onClick={() => e && nav(`/diario/${e.id}`)}
                aria-label={e ? `${fmtLong(d)}: ${e.title || 'entrada'}` : fmtLong(d)}
                className={cx('relative grid aspect-square place-items-center rounded-lg text-[13px]', !inMonth && 'opacity-30', d === today() && 'ring-1 ring-accent', e ? 'font-semibold' : 'text-ink-400')}
                style={e ? { background: `${color}${e.status === 'guardada' ? '26' : '10'}`, color } : undefined}
              >
                {Number(d.slice(8))}
                {e?.status === 'borrador' && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" />}
              </button>
            );
          })}
        </div>
      </Card>

      <SectionTitle>Últimos días</SectionTitle>
      {all === undefined ? null : saved.length === 0 ? (
        <Empty icon={<PenLine size={28} />} title="Aún no hay entradas" text="Graba o escribe tu primer día. Solo tú lo verás." />
      ) : (
        <div className="space-y-2">
          {saved.slice(0, 14).map((e) => (
            <EntryCard key={e.id} e={e} />
          ))}
        </div>
      )}
    </>
  );
}

function Stat({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  return (
    <Card className="p-3">
      <div className="flex items-center gap-1.5 text-xl font-bold">
        {icon}
        {value}
      </div>
      <p className="mt-0.5 text-[11px] text-ink-400">{label}</p>
    </Card>
  );
}

export function EntryCard({ e }: { e: JournalEntry }) {
  const nav = useNavigate();
  return (
    <Card as="button" onClick={() => nav(`/diario/${e.id}`)}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold">{e.title || 'Mi día'}</p>
        <span className="shrink-0 text-xs text-ink-400">{fmtShort(e.date)}</span>
      </div>
      {e.analysis?.summary && <p className="mt-1 line-clamp-2 text-sm text-ink-500 dark:text-ink-300">{e.analysis.summary}</p>}
      {e.pillars.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {e.pillars.map((p) => (
            <PillarChip key={p} pillar={p} />
          ))}
        </div>
      )}
    </Card>
  );
}

// ============================================================================
// Nueva entrada: grabar, escribir o subir
// ============================================================================

function Waveform({ level, active }: { level: number[]; active: boolean }) {
  const bars = [...Array(Math.max(0, 60 - level.length)).fill(0), ...level];
  return (
    <div className="flex h-16 items-center justify-center gap-[3px]" aria-hidden>
      {bars.map((v, i) => (
        <span key={i} className={cx('w-[3px] rounded-full transition-[height] duration-75', active ? 'bg-accent' : 'bg-ink-300 dark:bg-white/20')} style={{ height: `${Math.max(4, v * 64)}px` }} />
      ))}
    </div>
  );
}

export function DiaryNewPage() {
  const [params] = useSearchParams();
  const mode = (params.get('modo') ?? 'grabar') as 'grabar' | 'escribir' | 'subir';
  const nav = useNavigate();
  const [date, setDate] = useState(today());
  const [text, setText] = useState('');
  const { toast } = useUI();

  const saveText = async () => {
    if (text.trim().length < 3) return;
    const id = await createDraft({ transcript: text, source: 'texto', date });
    nav(`/diario/${id}`, { replace: true });
  };

  return (
    <>
      <PageHeader title={mode === 'escribir' ? 'Escribir mi día' : mode === 'subir' ? 'Subir un audio' : 'Grabar mi día'} back />
      <Field label="Día que describes">
        <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} />
      </Field>
      <div className="mt-4">
        {mode === 'escribir' ? (
          <Card className="space-y-3">
            <Textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder="¿Qué has hecho hoy? ¿Qué ha ido bien? ¿Qué te ha costado? ¿Qué has aprendido? ¿Qué quieres conseguir mañana?" aria-label="Tu día" autoFocus />
            <p className="text-xs text-ink-400">Consejo: en el iPhone puedes dictar con el micrófono del teclado.</p>
            <Button className="w-full" onClick={saveText} disabled={text.trim().length < 3}>
              Continuar
            </Button>
          </Card>
        ) : (
          <AudioCapture date={date} upload={mode === 'subir'} onError={(m) => toast(m, 'error')} />
        )}
      </div>
    </>
  );
}

function AudioCapture({ date, upload, onError }: { date: string; upload: boolean; onError: (m: string) => void }) {
  const r = useRecorder();
  const nav = useNavigate();
  const server = useServer();
  const online = useOnline();
  const [file, setFile] = useState<{ blob: Blob; duration: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const blob = file?.blob ?? r.blob;
  const duration = file?.duration ?? r.elapsed;
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : ''), [blob]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const onFile = (f?: File) => {
    if (!f) return;
    if (f.size > 25 * 1024 * 1024) return onError('El audio supera 25 MB. Recórtalo o divídelo.');
    const a = new Audio(URL.createObjectURL(f));
    a.onloadedmetadata = () => setFile({ blob: f, duration: Number.isFinite(a.duration) ? Math.round(a.duration) : 0 });
    a.onerror = () => setFile({ blob: f, duration: 0 });
  };

  const go = async (doTranscribe: boolean) => {
    if (!blob) return;
    setBusy(true);
    setErr(null);
    try {
      let transcript = '';
      if (doTranscribe) {
        transcript = await transcribe(blob);
        if (!transcript.trim()) throw new Error('No se ha detectado voz en el audio.');
      }
      const id = await createDraft({ transcript, source: 'audio', date, audio: blob, durationSec: duration });
      nav(`/diario/${id}`, { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const canTranscribe = !!server && online;

  if (blob)
    return (
      <Card className="space-y-4">
        <p className="text-sm font-medium">Audio listo · {fmtDuration(duration)}</p>
        <audio controls src={url} className="w-full" />
        {err && (
          <p className="flex gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-500">
            <AlertTriangle size={18} className="shrink-0" />
            <span>
              No se ha podido transcribir: {err} Tu audio no se ha perdido: puedes reintentarlo o guardarlo y escribir tú el resumen.
            </span>
          </p>
        )}
        {busy ? (
          <div className="flex items-center justify-center gap-2 py-3 text-sm text-ink-400">
            <Loader2 size={18} className="animate-spin" /> Transcribiendo… puede tardar unos segundos por minuto de audio.
          </div>
        ) : (
          <div className="space-y-2">
            <Button className="w-full" onClick={() => go(true)} disabled={!canTranscribe}>
              <Wand2 size={16} /> Transcribir
            </Button>
            {!canTranscribe && <p className="text-center text-xs text-ink-400">{!online ? 'Sin conexión. Puedes guardar el audio y transcribirlo más tarde.' : 'La transcripción necesita el servidor configurado en Ajustes.'}</p>}
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => (setFile(null), r.reset())}>
                <RotateCcw size={15} /> {upload ? 'Otro archivo' : 'Repetir'}
              </Button>
              <Button variant="secondary" className="flex-1" onClick={() => go(false)}>
                Guardar sin transcribir
              </Button>
            </div>
          </div>
        )}
      </Card>
    );

  if (upload)
    return (
      <Card className="space-y-3 text-center">
        <p className="text-sm text-ink-500 dark:text-ink-300">Elige un audio de Notas de voz, Archivos o cualquier grabadora (m4a, mp3, wav…). Máximo 25 MB.</p>
        <input ref={inputRef} type="file" accept="audio/*,.m4a,.mp3,.wav,.aac,.ogg,.webm" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Archivo de audio" />
        <Button className="w-full" onClick={() => inputRef.current?.click()}>
          <Upload size={16} /> Elegir audio
        </Button>
      </Card>
    );

  return (
    <Card className="py-6 text-center">
      <Waveform level={r.level} active={r.state === 'recording'} />
      <p className="mt-3 font-mono text-4xl font-light tabular-nums">{fmtDuration(r.elapsed)}</p>
      <p className="mt-1 text-sm text-ink-400">{r.state === 'idle' ? 'Pulsa para empezar' : r.state === 'paused' ? 'En pausa' : 'Grabando…'}</p>
      {r.error && <p className="mx-auto mt-3 max-w-sm rounded-xl bg-red-500/10 p-3 text-left text-sm text-red-500">{r.error}</p>}
      <div className="mt-6 flex items-center justify-center gap-5">
        {r.state === 'idle' ? (
          <button onClick={r.start} aria-label="Empezar a grabar" className="relative grid h-20 w-20 place-items-center">
            <span className="absolute inset-0 animate-breathe rounded-full bg-red-500/40" />
            <span className="relative grid h-[72px] w-[72px] place-items-center rounded-full bg-red-500 text-white shadow-lg shadow-red-500/30 active:scale-95">
              <Mic size={30} />
            </span>
          </button>
        ) : (
          <>
            {r.state === 'recording' ? (
              <RoundBtn label="Pausar" onClick={r.pause}>
                <Pause size={24} />
              </RoundBtn>
            ) : (
              <RoundBtn label="Reanudar" onClick={r.resume}>
                <Play size={24} />
              </RoundBtn>
            )}
            <button onClick={r.stop} aria-label="Terminar" className="grid h-[72px] w-[72px] place-items-center rounded-full bg-red-500 text-white shadow-lg shadow-red-500/30 active:scale-95">
              <Square size={26} fill="currentColor" />
            </button>
          </>
        )}
      </div>
      {!recorderSupported() && <p className="mt-4 text-xs text-ink-400">Este navegador no permite grabar. Usa «Subir audio» o el atajo «Diario de voz».</p>}
      <p className="mx-auto mt-6 max-w-xs text-xs text-ink-400">
        En el iPhone, si la app instalada no consigue grabar, usa el atajo <Link className="text-accent" to="/atajos">Diario de voz</Link> o sube una nota de voz.
      </p>
    </Card>
  );
}

function RoundBtn({ children, label, onClick }: { children: ReactNode; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label={label} className="grid h-14 w-14 place-items-center rounded-full bg-ink-100 text-ink-700 active:scale-95 dark:bg-white/[.08] dark:text-ink-100">
      {children}
    </button>
  );
}

// ============================================================================
// Entrada: revisión del análisis
// ============================================================================

export function DiaryEntryPage() {
  const { id = '' } = useParams();
  const e = useLiveQuery(() => db.journal.get(id), [id]);
  const audio = useLiveQuery(async () => (e?.audioId ? db.audio.get(e.audioId) : undefined), [e?.audioId]);
  const nav = useNavigate();
  const server = useServer();
  const online = useOnline();
  const { confirm, toast } = useUI();
  const [busy, setBusy] = useState<'ia' | 'local' | 'transcribe' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio.blob) : ''), [audio]);
  useEffect(() => () => { if (audioUrl) URL.revokeObjectURL(audioUrl); }, [audioUrl]);

  if (e === undefined) return null;
  if (e === null || !e) return <Empty title="Entrada no encontrada" action={<Button onClick={() => nav('/diario')}>Volver al diario</Button>} />;

  const draft = e.status === 'borrador';
  const a = e.analysis;
  const canIA = !!server && online;

  const run = async (mode: 'ia' | 'local') => {
    if (a && !(await confirm({ title: '¿Volver a analizar?', text: 'Se sustituirá el análisis actual. Lo que ya hayas añadido a LIFE OS se queda donde está.', confirm: 'Analizar' }))) return;
    setBusy(mode);
    setErr(null);
    try {
      await analyzeEntry(e, mode);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const retranscribe = async () => {
    if (!audio) return;
    setBusy('transcribe');
    setErr(null);
    try {
      const t = await transcribe(audio.blob);
      if (!t.trim()) throw new Error('No se ha detectado voz en el audio.');
      await db.journal.update(e.id, { transcript: t, updatedAt: new Date().toISOString() });
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const save = async () => {
    await db.journal.update(e.id, { status: 'guardada', title: e.title || 'Mi día', updatedAt: new Date().toISOString() });
    toast('Guardado en tu diario');
  };
  const remove = async () => {
    if (!(await confirm({ title: '¿Eliminar esta entrada?', text: 'Se borran el texto, el análisis y el audio. Lo que ya añadiste a otros apartados se mantiene.', confirm: 'Eliminar', danger: true }))) return;
    await deleteEntry(e);
    nav('/diario', { replace: true });
  };
  const removeAudio = async () => {
    if (!(await confirm({ title: '¿Eliminar el audio?', text: 'Se conserva la transcripción y el análisis.', confirm: 'Eliminar audio', danger: true }))) return;
    await deleteAudio(e);
  };

  return (
    <>
      <PageHeader title={fmtLong(e.date)} subtitle={draft ? 'Borrador · revisa y guarda' : 'Guardado en tu diario'} back />

      <Card className="space-y-3">
        <Field label="Título">
          <Input value={e.title} onChange={(x) => db.journal.update(e.id, { title: x.target.value })} placeholder="Ponle un título a tu día" />
        </Field>
        {audio && (
          <div className="flex items-center gap-2">
            <audio controls src={audioUrl} className="h-10 min-w-0 flex-1" />
            <button onClick={removeAudio} aria-label="Eliminar audio" className="grid h-10 w-10 place-items-center rounded-xl text-ink-400 hover:bg-red-500/10 hover:text-red-500">
              <Trash2 size={18} />
            </button>
          </div>
        )}
        <div>
          <button onClick={() => setShowText((s) => !s)} className="text-sm font-medium text-accent">
            {showText || !e.transcript ? 'Texto original' : `Ver texto original (${e.transcript.split(/\s+/).filter(Boolean).length} palabras)`}
          </button>
          {(showText || !e.transcript) && (
            <Textarea className="mt-2" rows={8} value={e.transcript} onChange={(x) => db.journal.update(e.id, { transcript: x.target.value })} placeholder="Escribe aquí tu día o corrige la transcripción." aria-label="Texto original" />
          )}
        </div>
        {!e.transcript && audio && (
          <Button variant="secondary" className="w-full" onClick={retranscribe} disabled={!canIA || busy !== null}>
            {busy === 'transcribe' ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />} Transcribir el audio
          </Button>
        )}
      </Card>

      {err && <p className="mt-3 flex gap-2 rounded-xl bg-red-500/10 p-3 text-sm text-red-500"><AlertTriangle size={18} className="shrink-0" />{err}</p>}

      {busy === 'ia' || busy === 'local' ? (
        <Card className="mt-4 flex flex-col items-center gap-3 py-10 text-center">
          <Loader2 size={28} className="animate-spin text-accent" />
          <p className="font-medium">{busy === 'ia' ? 'Analizando tu día…' : 'Preparando el análisis básico…'}</p>
          <p className="max-w-xs text-xs text-ink-400">Solo se usará lo que has contado. Todo lo que no aparezca en tu texto se descarta.</p>
        </Card>
      ) : !a ? (
        <Card className="mt-4 space-y-3 text-center">
          <Sparkles size={26} className="mx-auto text-accent" />
          <p className="font-semibold">Analiza tu día</p>
          <p className="text-sm text-ink-400">Obtendrás resumen, logros, aspectos a mejorar, aprendizajes, tus pilares y propuestas para mañana. Nada se guarda sin tu confirmación.</p>
          <Button className="w-full" onClick={() => run('ia')} disabled={!canIA || e.transcript.trim().length < 20}>
            <Sparkles size={16} /> Analizar con IA
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => run('local')} disabled={e.transcript.trim().length < 20}>
            Análisis básico (sin IA, sin conexión)
          </Button>
          {!canIA && <p className="text-xs text-ink-400">{!online ? 'Sin conexión: puedes usar el análisis básico.' : 'El análisis con IA necesita el servidor configurado en Ajustes.'}</p>}
          {e.transcript.trim().length < 20 && <p className="text-xs text-ink-400">Escribe o transcribe al menos unas frases.</p>}
        </Card>
      ) : (
        <AnalysisView e={e} a={a} onReanalyze={run} canIA={canIA} />
      )}

      <div className="mt-6 flex gap-2">
        <Button variant="danger" onClick={remove} aria-label="Eliminar entrada">
          <Trash2 size={18} />
        </Button>
        {draft ? (
          <Button className="flex-1" onClick={save} disabled={!e.transcript.trim()}>
            <Check size={16} /> Guardar en mi diario
          </Button>
        ) : (
          <Button variant="secondary" className="flex-1" onClick={() => nav('/diario')}>
            Volver al diario
          </Button>
        )}
      </div>
    </>
  );
}

function Section({ letter, title, icon, children, empty }: { letter: string; title: string; icon: ReactNode; children?: ReactNode; empty?: string }) {
  return (
    <section className="mt-5">
      <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
        <span className="grid h-6 w-6 place-items-center rounded-lg bg-ink-100 text-[11px] font-bold text-ink-500 dark:bg-white/[.06] dark:text-ink-300">{letter}</span>
        {icon}
        {title}
      </h2>
      {children ?? <p className="rounded-2xl border border-dashed border-ink-200 p-3 text-sm text-ink-400 dark:border-white/10">{empty}</p>}
    </section>
  );
}

function EvidenceList({ items, onRemove, tone }: { items: EvidenceItem[]; onRemove: (i: number) => void; tone: string }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <Card key={i} className="p-3">
          <div className="flex items-start gap-2">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: tone }} />
            <p className="flex-1 text-[15px]">{it.text}</p>
            <button onClick={() => onRemove(i)} aria-label="Quitar" className="-mr-1 -mt-1 grid h-8 w-8 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 dark:hover:bg-white/[.06]">
              <X size={15} />
            </button>
          </div>
          {it.evidence && it.evidence !== it.text && (
            <p className="mt-1.5 flex gap-1.5 pl-4 text-xs italic text-ink-400">
              <Quote size={12} className="mt-0.5 shrink-0" />«{it.evidence}»
            </p>
          )}
        </Card>
      ))}
    </div>
  );
}

function AnalysisView({ e, a, onReanalyze, canIA }: { e: JournalEntry; a: DayAnalysis; onReanalyze: (m: 'ia' | 'local') => void; canIA: boolean }) {
  const upd = (fn: (a: DayAnalysis) => DayAnalysis) => updateAnalysis(e.id, fn);
  const rm = (key: 'achievements' | 'improvements' | 'learnings') => (i: number) => upd((x) => ({ ...x, [key]: x[key].filter((_, j) => j !== i) }));
  const worked = new Map(a.pillarsWorked.map((p) => [p.pillar, p]));
  const pendingProps = a.proposals.filter((p) => p.status === 'pendiente');
  const doneProps = a.proposals.filter((p) => p.status !== 'pendiente');

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-400">
        <Chip color={a.source === 'ia' ? '#a78bfa' : undefined}>{a.source === 'ia' ? 'Análisis con IA · Cloudflare Workers AI' : 'Análisis básico sin IA'}</Chip>
        {a.discarded > 0 && <span>{a.discarded === 1 ? 'Se ha descartado 1 elemento que no aparecía' : `Se han descartado ${a.discarded} elementos que no aparecían`} en lo que contaste.</span>}
        <span className="flex-1" />
        <button className="font-medium text-accent" onClick={() => onReanalyze(canIA ? 'ia' : 'local')}>
          Volver a analizar
        </button>
      </div>

      <Section letter="A" title="Resumen" icon={null}>
        <Textarea rows={3} value={a.summary} onChange={(x) => upd((y) => ({ ...y, summary: x.target.value }))} aria-label="Resumen" />
      </Section>

      <Section letter="B" title="Logros" icon={<Trophy size={16} className="text-amber-400" />} empty="No has mencionado logros concretos hoy.">
        {a.achievements.length > 0 && <EvidenceList items={a.achievements} onRemove={rm('achievements')} tone="#fbbf24" />}
      </Section>

      <Section letter="C" title="Aspectos a mejorar" icon={<TrendingUp size={16} className="text-sky-400" />} empty="No has mencionado dificultades hoy.">
        {a.improvements.length > 0 && <EvidenceList items={a.improvements} onRemove={rm('improvements')} tone="#38bdf8" />}
      </Section>

      <Section letter="D" title="Aprendizajes" icon={<Lightbulb size={16} className="text-violet-400" />} empty="No has mencionado aprendizajes hoy.">
        {a.learnings.length > 0 && <EvidenceList items={a.learnings} onRemove={rm('learnings')} tone="#a78bfa" />}
      </Section>

      <Section letter="E" title="Tus 8 pilares hoy" icon={null}>
        <div className="grid grid-cols-2 gap-2">
          {PILLARS.map((p) => {
            const w = worked.get(p.id);
            return (
              <div key={p.id} className={cx('rounded-2xl border p-3', w ? 'border-transparent' : 'border-ink-200/70 dark:border-white/[.06]')} style={w ? { background: `${p.color}1f` } : undefined}>
                <div className="flex items-center gap-1.5 text-sm font-semibold" style={w ? { color: p.color } : undefined}>
                  <p.icon size={15} className={w ? '' : 'text-ink-400'} />
                  <span className={w ? '' : 'text-ink-400'}>{p.short}</span>
                </div>
                <p className="mt-1 text-xs text-ink-500 dark:text-ink-300">{w ? w.note || 'Trabajado hoy' : 'No mencionado hoy'}</p>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-ink-400">No todos los pilares se trabajan cada día. Esto solo refleja lo que has contado.</p>
      </Section>

      <section className="mt-5">
        <h2 className="mb-2 flex items-center gap-2 text-[15px] font-semibold">
          <Plus size={16} className="text-accent" /> Llevar a LIFE OS
        </h2>
        {a.proposals.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-ink-200 p-3 text-sm text-ink-400 dark:border-white/10">No hay nada concreto que registrar en otros apartados.</p>
        ) : (
          <div className="space-y-2">
            {pendingProps.map((p) => (
              <ProposalCard key={p.id} e={e} p={p} />
            ))}
            {doneProps.map((p) => (
              <div key={p.id} className="flex items-center gap-2 px-1 text-sm text-ink-400">
                {p.status === 'aplicada' ? <Check size={15} className="text-emerald-500" /> : <X size={15} />}
                <span className="line-clamp-1 flex-1">
                  {PROPOSAL_LABEL[p.type]}: {p.text}
                </span>
                <span className="text-xs">{p.status === 'aplicada' ? 'Añadido' : 'Descartado'}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <Section letter="F" title="Mañana quiero conseguir" icon={null}>
        <div className="space-y-2">
          {a.tomorrow.map((t) => (
            <TomorrowCard key={t.id} e={e} t={t} />
          ))}
          {a.tomorrow.filter((t) => t.status !== 'descartada').length < 3 && (
            <Button variant="ghost" size="sm" onClick={() => upd((x) => ({ ...x, tomorrow: [...x.tomorrow, { id: Math.random().toString(36).slice(2, 10), text: '', pillar: 'personal', time: '', status: 'pendiente' }] }))}>
              <Plus size={15} /> Añadir propuesta
            </Button>
          )}
        </div>
      </Section>

      <Section letter="G" title="Reflexión final" icon={null}>
        <Textarea rows={3} value={a.reflection} onChange={(x) => upd((y) => ({ ...y, reflection: x.target.value }))} placeholder="Escribe tu propia reflexión." aria-label="Reflexión final" />
      </Section>
    </div>
  );
}

function ProposalCard({ e, p }: { e: JournalEntry; p: Proposal }) {
  const { toast } = useUI();
  const [amount, setAmount] = useState(p.amount ? String(p.amount) : '');
  const money = p.type === 'gasto' || p.type === 'ingreso';
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const s = await applyProposal(e, { ...p, amount: money ? Number(amount.replace(',', '.')) || undefined : p.amount });
      toast(s.label);
    } catch (x) {
      toast((x as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const discard = () => updateAnalysis(e.id, (a) => ({ ...a, proposals: a.proposals.map((x) => (x.id === p.id ? { ...x, status: 'descartada' } : x)) }));
  return (
    <Card className="space-y-2 p-3">
      <div className="flex items-center gap-2">
        <Chip color={PILLAR_MAP[p.pillar].color}>{PROPOSAL_LABEL[p.type]}</Chip>
        <span className="text-xs text-ink-400">→ {destinationLabel(p.type, p.pillar)}</span>
      </div>
      <Input value={p.text} onChange={(x) => updateAnalysis(e.id, (a) => ({ ...a, proposals: a.proposals.map((y) => (y.id === p.id ? { ...y, text: x.target.value } : y)) }))} aria-label="Texto de la propuesta" />
      {money && (
        <Field label="Importe (€)">
          <Input inputMode="decimal" value={amount} onChange={(x) => setAmount(x.target.value)} placeholder="No lo has dicho: indícalo" />
        </Field>
      )}
      {p.evidence && (
        <p className="flex gap-1.5 text-xs italic text-ink-400">
          <Quote size={12} className="mt-0.5 shrink-0" />«{p.evidence}»
        </p>
      )}
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={discard}>
          Descartar
        </Button>
        <Button size="sm" className="flex-1" onClick={add} disabled={busy || !p.text.trim()}>
          <Check size={15} /> Añadir
        </Button>
      </div>
    </Card>
  );
}

function TomorrowCard({ e, t }: { e: JournalEntry; t: TomorrowItem }) {
  const { toast } = useUI();
  const set = (patch: Partial<TomorrowItem>) => updateAnalysis(e.id, (a) => ({ ...a, tomorrow: a.tomorrow.map((x) => (x.id === t.id ? { ...x, ...patch } : x)) }));
  if (t.status === 'descartada') return null;
  if (t.status === 'planificada')
    return (
      <Card className="flex items-center gap-3 p-3">
        <Check size={18} className="text-emerald-500" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t.text}</p>
          <p className="text-xs text-ink-400">
            En tu planificador · {fmtShort(addDays(e.date, 1))}
            {t.time && ` · ${t.time}`}
          </p>
        </div>
        <Link to="/planificador" className="text-sm font-medium text-accent">
          Ver
        </Link>
      </Card>
    );
  return (
    <Card className="space-y-2 p-3">
      <Input value={t.text} onChange={(x) => set({ text: x.target.value })} placeholder="¿Qué quieres conseguir mañana?" aria-label="Propuesta para mañana" />
      {t.reason && <p className="text-xs text-ink-400">{t.reason}</p>}
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Select value={t.pillar} onChange={(x) => set({ pillar: x.target.value as PillarId })} options={pillarOptions} aria-label="Pilar" />
        <Input type="time" value={t.time} onChange={(x) => set({ time: x.target.value })} aria-label="Hora" className="w-28" />
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={() => set({ status: 'descartada' })}>
          Descartar
        </Button>
        <Button
          size="sm"
          className="flex-1"
          disabled={!t.text.trim()}
          onClick={async () => {
            await planTomorrow(e, t);
            toast('Añadido al planificador de mañana');
          }}
        >
          <CalendarPlus size={15} /> Añadir al planificador
        </Button>
      </div>
    </Card>
  );
}
