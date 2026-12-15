import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownRight, ArrowUpRight, HelpCircle, Loader2, MessageCircleQuestion, Sparkles } from 'lucide-react';
import { db } from '../db/db';
import { PageHeader } from '../components/Layout';
import { HBars } from '../components/charts';
import { Button, Card, Chip, Empty, SectionTitle, Segmented, Textarea } from '../components/ui';
import { useServer } from '../hooks/useServer';
import { useOnline } from '../hooks/useOnline';
import { askRemote } from '../lib/api';
import { addDays, addMonths, fmtShort, today } from '../lib/dates';
import { answer, buildReport, dataForAI, QUESTIONS, type Data, type PeriodKind, type QuestionId } from '../lib/evolution';
import { PILLAR_MAP } from '../lib/pillars';

function useData(): Data | undefined {
  return useLiveQuery(async () => {
    const [journal, goals, tasks, habits, logs] = await Promise.all([db.journal.toArray(), db.goals.toArray(), db.tasks.toArray(), db.habits.toArray(), db.habitLogs.toArray()]);
    return { journal, goals, tasks, habits, logs };
  }, []);
}

function Delta({ now, prev, suffix = '' }: { now: number | null; prev: number | null; suffix?: string }) {
  if (now === null) return <span className="text-ink-400">—</span>;
  const d = prev === null ? null : now - prev;
  return (
    <span className="inline-flex items-baseline gap-1">
      <span className="text-xl font-bold">
        {now}
        {suffix}
      </span>
      {d !== null && d !== 0 && (
        <span className={`inline-flex items-center text-xs ${d > 0 ? 'text-emerald-500' : 'text-red-400'}`}>
          {d > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
          {Math.abs(d)}
          {suffix}
        </span>
      )}
    </span>
  );
}

export function EvolutionPage() {
  const data = useData();
  const [kind, setKind] = useState<PeriodKind>('semana');
  const [offset, setOffset] = useState(0);
  const ref = kind === 'semana' ? addDays(today(), offset * 7) : kind === 'mes' ? addMonths(today(), offset) : `${Number(today().slice(0, 4)) + offset}${today().slice(4)}`;
  const report = useMemo(() => (data ? buildReport(kind, data, ref) : null), [data, kind, ref]);
  const [q, setQ] = useState<QuestionId | null>(null);
  const ans = useMemo(() => (data && q ? answer(q, data) : null), [data, q]);

  if (!data || !report) return null;
  const prevLabel = kind === 'semana' ? 'semana anterior' : kind === 'mes' ? 'mes anterior' : 'año anterior';

  return (
    <>
      <PageHeader title="Evolución" subtitle="Cómo avanzas, con tus datos reales" back />
      <Segmented
        value={kind}
        onChange={(k) => {
          setKind(k);
          setOffset(0);
        }}
        options={[
          { value: 'semana', label: 'Semana' },
          { value: 'mes', label: 'Mes' },
          { value: 'año', label: 'Año' },
        ]}
      />
      <div className="mt-3 flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={() => setOffset((o) => o - 1)}>
          ‹ Anterior
        </Button>
        <span className="text-sm font-semibold capitalize">{report.range.label}</span>
        <Button variant="ghost" size="sm" onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset >= 0}>
          Siguiente ›
        </Button>
      </div>

      {!report.enoughData ? (
        <Empty title="Sin datos en este periodo" text="Cuando registres tu diario, tareas, hábitos u objetivos, aquí verás tu evolución." />
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <Card className="p-3">
              <Delta now={report.diaryDays} prev={null} />
              <p className="text-[11px] text-ink-400">de {report.totalDays} días con diario</p>
            </Card>
            <Card className="p-3">
              <Delta now={report.tasksDone} prev={report.tasksDonePrev} />
              <p className="text-[11px] text-ink-400">tareas hechas</p>
            </Card>
            <Card className="p-3">
              <Delta now={report.habitRate} prev={report.habitRatePrev} suffix="%" />
              <p className="text-[11px] text-ink-400">hábitos cumplidos</p>
            </Card>
          </div>
          <p className="mt-1 text-[11px] text-ink-400">Las flechas comparan con la {prevLabel}.</p>

          {report.pillarMentions.some((p) => p.count > 0) && (
            <>
              <SectionTitle>Pilares en tu diario</SectionTitle>
              <Card>
                <HBars items={report.pillarMentions.filter((p) => p.count > 0).map((p) => ({ label: PILLAR_MAP[p.pillar].short, value: p.count, color: PILLAR_MAP[p.pillar].color }))} unit=" días" />
              </Card>
            </>
          )}

          {report.goalChanges.length > 0 && (
            <>
              <SectionTitle>Progreso de objetivos</SectionTitle>
              <Card className="divide-y divide-ink-100 p-0 dark:divide-white/[.05]">
                {report.goalChanges.slice(0, 8).map((g) => (
                  <div key={g.goal.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: PILLAR_MAP[g.goal.pillar].color }} />
                    <span className="flex-1">{g.goal.title}</span>
                    <span className={g.to >= g.from ? 'text-emerald-500' : 'text-red-400'}>
                      {g.from}% → {g.to}%
                    </span>
                  </div>
                ))}
              </Card>
            </>
          )}

          {report.achievements.length > 0 && (
            <>
              <SectionTitle>Logros del periodo</SectionTitle>
              <Card className="space-y-1.5 text-sm">
                {report.achievements.slice(0, 10).map((a, i) => (
                  <p key={i}>
                    <span className="text-ink-400">{fmtShort(a.date)} · </span>
                    {a.text}
                  </p>
                ))}
              </Card>
            </>
          )}

          {report.themes.length > 0 && (
            <>
              <SectionTitle>Dificultades que se repiten</SectionTitle>
              <Card className="space-y-2 text-sm">
                {report.themes.map((t) => (
                  <div key={t.word}>
                    <Chip>{t.days} días</Chip> <span className="text-ink-600 dark:text-ink-200">{t.examples[0]}</span>
                  </div>
                ))}
              </Card>
            </>
          )}

          {report.learnings.length > 0 && (
            <>
              <SectionTitle>Aprendizajes</SectionTitle>
              <Card className="space-y-1.5 text-sm">
                {report.learnings.slice(0, 10).map((a, i) => (
                  <p key={i}>
                    <span className="text-ink-400">{fmtShort(a.date)} · </span>
                    {a.text}
                  </p>
                ))}
              </Card>
            </>
          )}

          {report.stalled.length > 0 && (
            <>
              <SectionTitle>Objetivos sin avances (3+ semanas)</SectionTitle>
              <Card className="space-y-1.5 text-sm">
                {report.stalled.map((s) => (
                  <p key={s.goal.id}>
                    {s.goal.title} <span className="text-ink-400">· {Math.floor(s.days / 7)} semanas</span>
                  </p>
                ))}
              </Card>
            </>
          )}
        </>
      )}

      <SectionTitle>Pregúntale a tus datos</SectionTitle>
      <div className="space-y-2">
        {QUESTIONS.map((x) => (
          <Card key={x.id} as="button" onClick={() => setQ(q === x.id ? null : x.id)} className={q === x.id ? 'border-accent/50' : ''}>
            <p className="flex items-center gap-2 font-medium">
              <HelpCircle size={16} className="shrink-0 text-accent" />
              {x.q}
            </p>
            {q === x.id && ans && (
              <div className={`mt-2 space-y-1 text-sm ${ans.insufficient ? 'text-ink-400' : 'text-ink-600 dark:text-ink-200'}`}>
                {ans.lines.map((l, i) => (
                  <p key={i}>{l}</p>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>
      <FreeQuestion data={data} />
    </>
  );
}

function FreeQuestion({ data }: { data: Data }) {
  const server = useServer();
  const online = useOnline();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const ask = async () => {
    setBusy(true);
    setRes(null);
    try {
      const r = await askRemote(text.trim(), dataForAI(data));
      setRes({ ok: true, text: r.answer });
    } catch (e) {
      setRes({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mt-3 space-y-2">
      <p className="flex items-center gap-2 font-medium">
        <MessageCircleQuestion size={16} className="text-violet-400" /> Pregunta libre (con IA)
      </p>
      <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="p. ej. ¿En qué semanas he entrenado más?" aria-label="Pregunta libre" />
      <p className="text-xs text-ink-400">Para responder se envía a Cloudflare Workers AI un resumen de tus objetivos, tareas, hábitos y diario. No se guarda allí. La IA solo puede usar esos datos y debe decir si no bastan.</p>
      <Button className="w-full" onClick={ask} disabled={!server || !online || busy || text.trim().length < 5}>
        {busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Preguntar
      </Button>
      {!server && <p className="text-xs text-ink-400">Necesita el servidor configurado en Ajustes.</p>}
      {res && <p className={`whitespace-pre-wrap rounded-xl p-3 text-sm ${res.ok ? 'bg-ink-100 dark:bg-white/[.05]' : 'bg-red-500/10 text-red-500'}`}>{res.text}</p>}
    </Card>
  );
}
