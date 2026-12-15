/**
 * Asistente: convierte lo que la IA ha entendido en PROPUESTAS que la persona revisa.
 * Todo lo que no se apoye en el texto dicho (citas, plazos, cantidades, prioridades) se elimina.
 */
import type { GoalIndicator, PillarId, Priority } from '../db/types';
import { evidenceFound } from './analysis';
import { classify, extractAmount, normalize } from './classify';
import { today } from './dates';
import { parseTime, parseWhen } from './when';

export interface AssistantItem {
  id: string;
  type: 'objetivo' | 'tarea';
  title: string;
  pillar: PillarId;
  quote: string;
  whenText: string; // expresión literal dicha («dentro de cuatro meses»)
  date: string; // fecha calculada a partir de whenText ('' si no la dijo)
  time: string;
  priority: Priority | '';
  amount?: number;
  indicators: GoalIndicator[];
  reference?: string; // referencia calculada (no es un compromiso)
  group?: number;
  status: 'pendiente' | 'guardado' | 'descartado';
  savedId?: string;
}

export interface Interpretation {
  items: AssistantItem[];
  questions: string[];
  discarded: number;
  source: 'ia' | 'basica';
}

const PILLARS: PillarId[] = ['vision', 'trabajo', 'finanzas', 'formacion', 'salud', 'personal', 'relaciones', 'experiencias'];
const rid = () => Math.random().toString(36).slice(2, 10);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

const NUMWORDS: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cincuenta: 50, cien: 100 };

/** ¿Aparece esta cantidad en el texto (en cifras o en palabras)? */
export function numberSaid(n: number, text: string): boolean {
  const t = normalize(text);
  const digits = t.replace(/(\d)\.(\d{3})/g, '$1$2');
  if (new RegExp(`(^|[^\\d])${n}([^\\d]|$)`).test(digits)) return true;
  return Object.entries(NUMWORDS).some(([w, v]) => v === n && new RegExp(`\\b${w}\\b`).test(t));
}

function phraseSaid(phrase: string, text: string): boolean {
  const p = normalize(phrase);
  return !!p && normalize(text).includes(p);
}

function asPillar(v: unknown): PillarId | undefined {
  const n = normalize(str(v));
  return PILLARS.find((p) => p === n || (n.length >= 5 && n.startsWith(p.slice(0, 5))));
}

export function verifyInterpretation(raw: unknown, text: string, ref = today()): Interpretation {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(r.elementos) ? (r.elementos as Record<string, unknown>[]) : [];
  let discarded = 0;
  const items: AssistantItem[] = [];
  const saidPriority = /\b(prioritari|prioridad|important|urgente)/.test(normalize(text));
  for (const e of list) {
    const quote = str(e.cita);
    const title = str(e.titulo);
    const type = str(e.tipo) === 'tarea' ? 'tarea' : str(e.tipo) === 'objetivo' ? 'objetivo' : null;
    if (!type || !title || !evidenceFound(quote, text)) {
      discarded++;
      continue;
    }
    const whenText = phraseSaid(str(e.plazo_texto), text) ? str(e.plazo_texto) : '';
    const timeText = phraseSaid(str(e.hora_texto), text) ? str(e.hora_texto) : '';
    const amount = typeof e.importe === 'number' && e.importe > 0 && numberSaid(e.importe, text) ? e.importe : undefined;
    const indicators: GoalIndicator[] = (Array.isArray(e.indicadores) ? (e.indicadores as Record<string, unknown>[]) : [])
      .map((i) => ({ kind: str(i.tipo) === 'actividad' ? ('actividad' as const) : ('resultado' as const), text: str(i.texto), target: typeof i.cantidad === 'number' && numberSaid(i.cantidad, text) ? i.cantidad : undefined }))
      .filter((i) => i.text && (i.target !== undefined || !/\d/.test(i.text) || /\d+/.test(i.text) && (i.text.match(/\d+/g) ?? []).every((d) => numberSaid(Number(d), text))));
    const prio = str(e.prioridad).toLowerCase();
    items.push({
      id: rid(),
      type,
      title,
      pillar: asPillar(e.pilar) ?? classify(quote).pillar,
      quote,
      whenText,
      date: whenText ? (parseWhen(whenText, ref) ?? '') : '',
      time: type === 'tarea' && timeText ? (parseTime(timeText) ?? '') : '',
      priority: saidPriority && ['alta', 'media', 'baja'].includes(prio) ? (prio as Priority) : '',
      amount,
      indicators,
      reference: str(e.referencia_calculada) || undefined,
      group: typeof e.grupo === 'number' ? e.grupo : undefined,
      status: 'pendiente',
    });
  }
  const questions = (Array.isArray(r.aclaraciones) ? r.aclaraciones : []).map(str).filter(Boolean).slice(0, 3);
  return { items, questions, discarded, source: 'ia' };
}

/** Interpretación básica sin IA (sin conexión o sin servidor): una sola propuesta con lo que se puede deducir con seguridad. */
export function localInterpret(text: string, ref = today()): Interpretation {
  const t = text.trim();
  if (t.length < 3) return { items: [], questions: ['No he entendido ninguna instrucción.'], discarded: 0, source: 'basica' };
  const c = classify(t);
  const n = normalize(t);
  const isTask = c.kind === 'tarea' || /\b(anade|apunta|crea) una tarea\b/.test(n);
  const isGoal = !isTask && (c.kind === 'objetivo' || /\b(quiero|me gustaria|necesito|mi objetivo)\b/.test(n));
  if (!isTask && !isGoal) return { items: [], questions: ['No sé si quieres registrar un objetivo o una tarea. Empieza por «Quiero…» o «Añade una tarea…».'], discarded: 0, source: 'basica' };
  const title = t.replace(/^(oye,?\s*)?(life ?os,?\s*)?(añade|apunta|crea)\s+una\s+tarea\s+(para|de)?\s*/i, '').replace(/^\w/, (x) => x.toUpperCase());
  const date = parseWhen(t, ref) ?? '';
  return {
    items: [
      {
        id: rid(),
        type: isTask ? 'tarea' : 'objetivo',
        title: title.length > 120 ? `${title.slice(0, 117)}…` : title,
        pillar: c.pillar,
        quote: t,
        whenText: date ? 'detectado en el texto' : '',
        date,
        time: isTask ? (parseTime(t) ?? '') : '',
        priority: '',
        amount: extractAmount(t),
        indicators: [],
        status: 'pendiente',
      },
    ],
    questions: [],
    discarded: 0,
    source: 'basica',
  };
}
