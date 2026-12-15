/**
 * Análisis del diario.
 * - verifyAnalysis: valida la respuesta de la IA contra la transcripción. Todo elemento cuya
 *   «evidencia» no aparezca en el texto se DESCARTA (y se cuenta), para no mostrar nada inventado.
 * - localAnalysis: análisis básico sin IA (reglas y palabras clave). Solo extrae frases que
 *   la persona ha dicho; no redacta conclusiones.
 */
import type { DayAnalysis, EvidenceItem, PillarId, Proposal, ProposalType, TomorrowItem } from '../db/types';
import { classify, extractAmount, normalize, scorePillars } from './classify';

const PILLAR_IDS: PillarId[] = ['vision', 'trabajo', 'finanzas', 'formacion', 'salud', 'personal', 'relaciones', 'experiencias'];
const PROPOSAL_TYPES: ProposalType[] = ['tarea', 'objetivo', 'idea', 'gasto', 'ingreso', 'entreno', 'habito', 'aprendizaje', 'experiencia'];

const rid = () => Math.random().toString(36).slice(2, 10);

function asPillar(v: unknown): PillarId | undefined {
  if (typeof v !== 'string') return undefined;
  const n = normalize(v);
  return PILLAR_IDS.find((p) => p === n || n.startsWith(p.slice(0, 5)));
}

const words = (s: string) =>
  normalize(s)
    .replace(/[^a-z0-9ñ€ ]/g, ' ')
    .split(' ')
    .filter(Boolean);

/** ¿Aparece la cita en la transcripción? Literal (normalizada) o, como mínimo, el 85 % de sus palabras en orden cercano. */
export function evidenceFound(evidence: string | undefined, transcript: string): boolean {
  if (!evidence) return false;
  const ev = words(evidence);
  if (ev.length === 0) return false;
  const tr = words(transcript);
  const evS = ev.join(' ');
  if (tr.join(' ').includes(evS)) return true;
  if (ev.length < 3) return false;
  // ventana deslizante: tolera pequeñas diferencias de transcripción (artículos, tildes, puntuación)
  const win = ev.length + 4;
  for (let i = 0; i + 1 <= tr.length; i++) {
    const slice = new Set(tr.slice(i, i + win));
    const hits = ev.filter((w) => slice.has(w)).length;
    if (hits / ev.length >= 0.85) return true;
  }
  return false;
}

type Raw = Record<string, unknown>;
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === 'object') : []);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function verifyAnalysis(raw: unknown, transcript: string, model?: string): DayAnalysis & { title: string } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Raw;
  let discarded = 0;
  const keep = <T>(items: Raw[], map: (x: Raw) => T | null): T[] => {
    const out: T[] = [];
    for (const x of items) {
      if (!evidenceFound(str(x.evidencia), transcript)) {
        discarded++;
        continue;
      }
      const m = map(x);
      if (m) out.push(m);
    }
    return out;
  };
  const ev = (x: Raw): EvidenceItem | null => (str(x.texto) ? { text: str(x.texto), evidence: str(x.evidencia), pillar: asPillar(x.pilar) } : null);

  const pillarsWorked = keep(arr(r.pilares), (x) => {
    const p = asPillar(x.pilar);
    return p ? { pillar: p, note: str(x.nota), evidence: str(x.evidencia) } : null;
  }).filter((p, i, a) => a.findIndex((q) => q.pillar === p.pillar) === i);

  const proposals = keep(arr(r.acciones), (x): Proposal | null => {
    const type = PROPOSAL_TYPES.find((t) => t === normalize(str(x.tipo)));
    const text = str(x.texto);
    if (!type || !text) return null;
    const pillar = asPillar(x.pilar) ?? classify(text).pillar;
    // el importe solo se acepta si aparece en la cita o en el texto original
    let amount = typeof x.importe === 'number' && x.importe > 0 ? x.importe : undefined;
    if (amount !== undefined && extractAmount(str(x.evidencia)) !== amount && !transcript.includes(String(amount))) amount = undefined;
    return { id: rid(), type, text, pillar, amount, evidence: str(x.evidencia), status: 'pendiente' };
  });

  const tomorrow: TomorrowItem[] = arr(r.manana)
    .slice(0, 3)
    .map((x) => ({ id: rid(), text: str(x.texto), pillar: asPillar(x.pilar) ?? classify(str(x.texto)).pillar, time: '', reason: str(x.motivo) || undefined, status: 'pendiente' as const }))
    .filter((t) => t.text);

  return {
    title: str(r.titulo).slice(0, 60),
    source: 'ia',
    model,
    createdAt: new Date().toISOString(),
    summary: str(r.resumen),
    achievements: keep(arr(r.logros), ev),
    improvements: keep(arr(r.mejoras), ev),
    learnings: keep(arr(r.aprendizajes), ev),
    pillarsWorked,
    proposals,
    tomorrow,
    reflection: str(r.reflexion),
    discarded,
  };
}

// ---------------------------------------------------------------------------
// Análisis básico sin IA
// ---------------------------------------------------------------------------

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…])\s+|\s*\n+\s*|;\s+/)
    .flatMap((s) => (s.length > 220 ? s.split(/,\s+(?:y |pero |aunque |luego |después )/i) : [s]))
    .map((s) => s.trim().replace(/^(y|pero|luego|después|entonces)\s+/i, ''))
    .filter((s) => s.split(' ').length >= 3);
}

const ACHIEVE = ['he terminado', 'termine', 'he acabado', 'acabe', 'he conseguido', 'consegui', 'he logrado', 'logre', 'he completado', 'complete', 'he entrenado', 'entrene', 'he corrido', 'he hecho', 'he avanzado', 'he estudiado', 'he leido', 'he enviado', 'he cerrado', 'he aprobado', 'he ido al gimnasio', 'he cumplido', 'he ahorrado', 'he vendido', 'he cobrado'];
const IMPROVE = ['no he podido', 'no he hecho', 'no he ido', 'no he entrenado', 'no he estudiado', 'no pude', 'no me ha dado tiempo', 'me ha costado', 'me cuesta', 'me he distraido', 'distraccion', 'he perdido el tiempo', 'perdi el tiempo', 'procrastin', 'deberia', 'se me ha olvidado', 'olvide', 'he dejado', 'he dormido mal', 'demasiado tiempo', 'el movil', 'redes sociales', 'me he saltado', 'sin hacer'];
const LEARNED = ['he aprendido', 'aprendi', 'me he dado cuenta', 'leccion', 'he descubierto', 'descubri', 'ahora entiendo', 'he entendido', 'me llevo'];
const TOMORROW = /\bmanana\b.*\b(quiero|tengo que|voy a|debo|me gustaria|intentare|me propongo|hare)\b|\b(quiero|tengo que|voy a|debo|me gustaria|intentare|me propongo|hare)\b.*\bmanana\b/;

const PROPOSAL_FROM_KIND: Partial<Record<string, ProposalType>> = { gasto: 'gasto', ingreso: 'ingreso', idea: 'idea', entreno: 'entreno', aprendizaje: 'aprendizaje', objetivo: 'objetivo' };

export function localAnalysis(transcript: string): DayAnalysis & { title: string } {
  const sentences = splitSentences(transcript);
  const achievements: EvidenceItem[] = [];
  const improvements: EvidenceItem[] = [];
  const learnings: EvidenceItem[] = [];
  const proposals: Proposal[] = [];
  const tomorrow: TomorrowItem[] = [];
  const pillarHits = new Map<PillarId, string>();

  for (const s of sentences) {
    const n = normalize(s);
    const c = classify(s);
    const scores = scorePillars(n).filter(([, v]) => v > 0);
    const pillar = (scores[0]?.[0] as PillarId | undefined) ?? undefined;
    for (const [p] of scores.slice(0, 2)) if (!pillarHits.has(p as PillarId)) pillarHits.set(p as PillarId, s);
    const item = { text: s, evidence: s, pillar };
    const isTomorrow = TOMORROW.test(n);
    if (isTomorrow) {
      if (tomorrow.length < 3) tomorrow.push({ id: rid(), text: s.replace(/^(mañana|manana)\s*,?\s*/i, ''), pillar: pillar ?? c.pillar, time: '', reason: 'Lo has dicho en tu diario.', status: 'pendiente' });
      continue;
    }
    if (LEARNED.some((w) => n.includes(w))) learnings.push(item);
    else if (IMPROVE.some((w) => n.includes(w))) improvements.push(item);
    else if (ACHIEVE.some((w) => n.includes(w))) achievements.push(item);
    const pt = PROPOSAL_FROM_KIND[c.kind];
    if (pt && c.confidence >= 0.6) proposals.push({ id: rid(), type: pt, text: c.title, pillar: c.pillar, amount: c.amount, evidence: s, status: 'pendiente' });
  }

  const pillarsWorked = [...pillarHits.entries()].map(([p, ev]) => ({ pillar: p, note: 'Lo mencionas en tu diario.', evidence: ev }));
  const words = transcript.trim().split(/\s+/).filter(Boolean).length;
  return {
    title: '',
    source: 'local',
    createdAt: new Date().toISOString(),
    summary: `Análisis básico sin IA de ${words} palabras: se han señalado las frases de tu diario que parecen logros, dificultades, aprendizajes y planes para mañana. Revísalo y corrige lo que no encaje.`,
    achievements,
    improvements,
    learnings,
    pillarsWorked,
    proposals,
    tomorrow,
    reflection: '',
    discarded: 0,
  };
}
