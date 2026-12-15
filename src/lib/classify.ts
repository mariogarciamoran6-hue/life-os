/**
 * Clasificador local de capturas (sin IA, sin red). Se usa en la app y en el servidor.
 * Determina el TIPO (tarea, idea, objetivo, gasto...) y el PILAR por palabras clave en español,
 * con una confianza orientativa. Nunca guarda nada: solo PROPONE. El usuario confirma.
 *
 * Atajos de escritura: empezar con «tarea:», «idea:», «objetivo:», «gasto:», «ingreso:», «nota:»,
 * «reflexión:», «aprendí:», «entreno:» o «experiencia:» fuerza el tipo.
 */

export type Pillar = 'vision' | 'trabajo' | 'finanzas' | 'formacion' | 'salud' | 'personal' | 'relaciones' | 'experiencias';
export type Kind = 'tarea' | 'objetivo' | 'idea' | 'nota' | 'reflexion' | 'aprendizaje' | 'gasto' | 'ingreso' | 'experiencia' | 'entreno' | 'cambio-objetivo';

export interface Classification {
  kind: Kind;
  pillar: Pillar;
  confidence: number;
  amount?: number;
  date?: 'hoy' | 'mañana';
  title: string;
  reason: string;
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const PREFIX: [RegExp, Kind][] = [
  [/^(tarea|pendiente|recordar|recuerdame|todo)\s*[:,-]\s*/, 'tarea'],
  [/^(idea)\s*[:,-]\s*/, 'idea'],
  [/^(objetivo|meta)\s*[:,-]\s*/, 'objetivo'],
  [/^(gasto|he gastado|pague)\s*[:,-]\s*/, 'gasto'],
  [/^(ingreso|cobro|he cobrado)\s*[:,-]\s*/, 'ingreso'],
  [/^(nota|apunte)\s*[:,-]\s*/, 'nota'],
  [/^(reflexion|pensamiento)\s*[:,-]\s*/, 'reflexion'],
  [/^(aprendi|aprendizaje|he aprendido)\s*[:,-]\s*/, 'aprendizaje'],
  [/^(entreno|entrenamiento)\s*[:,-]\s*/, 'entreno'],
  [/^(experiencia|recuerdo)\s*[:,-]\s*/, 'experiencia'],
];

const PILLAR_WORDS: Record<Pillar, string[]> = {
  finanzas: ['euro', 'euros', '€', 'ahorr', 'gast', 'pag', 'dinero', 'invers', 'invert', 'nomina', 'sueldo', 'cobr', 'factura', 'hipoteca', 'presupuesto', 'deuda', 'banco', 'fondo', 'acciones', 'cripto', 'patrimonio', 'compra', 'precio', 'impuesto', 'alquiler'],
  trabajo: ['negocio', 'empresa', 'cliente', 'proyecto', 'trabajo', 'reunion', 'jefe', 'venta', 'vender', 'producto', 'startup', 'emprend', 'marketing', 'web', 'app', 'socio', 'oficina', 'propuesta', 'facturar', 'servicio', 'marca personal', 'linkedin', 'carrera profesional'],
  formacion: ['estudi', 'examen', 'curso', 'libro', 'leer', 'lectura', 'aprender', 'asignatura', 'universidad', 'clase', 'master', 'idioma', 'ingles', 'apuntes', 'entrega', 'tfg', 'tfm', 'certificac', 'formacion'],
  salud: ['entren', 'gimnasio', 'gym', 'correr', 'carrera', 'km', 'kilometros', 'pesas', 'sentadilla', 'futbol', 'padel', 'tenis', 'nadar', 'natacion', 'bici', 'ciclismo', 'deporte', 'dormir', 'sueno', 'descanso', 'dieta', 'comer sano', 'medico', 'salud', 'peso', 'marca', 'yoga', 'estiramiento', 'competicion', 'maraton', 'partido'],
  personal: ['habito', 'disciplina', 'meditar', 'meditacion', 'movil', 'redes sociales', 'procrastin', 'constancia', 'mejorar como persona', 'diario', 'gratitud', 'autoestima', 'ansiedad', 'organizar', 'reto', 'madrugar', 'pantalla'],
  relaciones: ['familia', 'madre', 'padre', 'mama', 'papa', 'herman', 'amig', 'pareja', 'novia', 'novio', 'abuel', 'hijo', 'hija', 'cumpleanos', 'aniversario', 'cena con', 'quedar con', 'llamar a', 'visitar a', 'primo', 'prima', 'tio', 'tia'],
  experiencias: ['viaje', 'viajar', 'vacaciones', 'visitar', 'conocer', 'concierto', 'festival', 'casa', 'piso', 'vivienda', 'coche', 'sueno con', 'experiencia', 'aventura', 'paracaidas', 'restaurante', 'escapada', 'japon', 'playa', 'montana'],
  vision: ['vida', 'futuro', 'valores', 'proposito', 'mision', 'vision', 'quiero ser', 'tipo de persona', 'exito', 'prioridad', 'dentro de 5', 'dentro de 10', 'legado'],
};

export function scorePillars(t: string): [Pillar, number][] {
  const scores = (Object.keys(PILLAR_WORDS) as Pillar[]).map((p) => {
    let s = 0;
    for (const w of PILLAR_WORDS[p]) if (t.includes(w)) s += w.length > 5 ? 1.2 : 1;
    return [p, s] as [Pillar, number];
  });
  return scores.sort((a, b) => b[1] - a[1]);
}

/** Extrae un importe en euros: «300 euros», «12,50€», «€40». */
export function extractAmount(raw: string): number | undefined {
  const t = raw.replace(/\./g, '').toLowerCase();
  const m = t.match(/(\d+(?:,\d{1,2})?)\s*(?:€|euros?|eur\b|pavos)/) ?? t.match(/€\s*(\d+(?:,\d{1,2})?)/);
  if (!m) return undefined;
  const n = Number(m[1].replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function has(t: string, words: string[]) {
  return words.some((w) => t.includes(w));
}

const GOAL = ['quiero conseguir', 'quiero lograr', 'mi objetivo', 'objetivo de', 'meta de', 'quiero empezar a', 'quiero llegar a', 'me propongo', 'antes de fin de', 'este ano quiero', 'quiero ser capaz', 'al mes', 'cada mes', 'cada semana', 'quiero aprender'];
const TASK = ['tengo que', 'hay que', 'recordar', 'recuerdame', 'no olvidar', 'no olvides', 'pendiente', 'debo ', 'llamar a', 'enviar', 'comprar ', 'pagar ', 'reservar', 'pedir cita', 'mandar', 'hacer la', 'preparar'];
const IDEA = ['idea', 'se me ha ocurrido', 'se me ocurre', 'y si ', 'podria hacer', 'podriamos', 'estaria bien', 'una app', 'un negocio de'];
const LEARN = ['he aprendido', 'aprendi', 'me he dado cuenta', 'leccion', 'descubri', 'he descubierto', 'ahora entiendo'];
const REFLECT = ['siento', 'me siento', 'pienso que', 'creo que', 'reflexion', 'me preocupa', 'estoy agradecido', 'me ha hecho pensar'];
const SPEND = ['he gastado', 'gaste', 'he pagado', 'pague', 'compre', 'he comprado', 'gasto de'];
const EARN = ['he cobrado', 'cobre', 'me han pagado', 'he ingresado', 'ingreso de', 'he ganado', 'he vendido', 'venta de'];
const TRAIN = ['he entrenado', 'entrene', 'he corrido', 'corri ', 'he hecho pesas', 'gimnasio', 'entrenamiento', 'he nadado', 'partido de', 'mi marca', 'nueva marca', 'record personal'];
const EXPERIENCE = ['hoy he estado en', 'hemos ido', 'he ido a', 'he visitado', 'fuimos a', 'he conocido', 'concierto', 'viaje a'];
const GOAL_CHANGE = ['cambiar mi objetivo', 'cambiar el objetivo', 'modificar mi objetivo', 'ya no quiero', 'retrasar el objetivo', 'pausar el objetivo', 'abandonar el objetivo', 'ajustar mi objetivo'];

export function classify(raw: string): Classification {
  let text = raw.trim();
  let t = normalize(text);
  let forced: Kind | undefined;
  for (const [re, k] of PREFIX) {
    if (re.test(t)) {
      forced = k;
      t = t.replace(re, '');
      text = text.replace(/^[^:,-]+[:,-]\s*/, '');
      break;
    }
  }

  const amount = extractAmount(text);
  const date = /\bmanana\b/.test(t) && !/\bmanana por la\b.*\bayer\b/.test(t) ? 'mañana' : /\bhoy\b/.test(t) ? 'hoy' : undefined;
  const pillars = scorePillars(t);
  let pillar: Pillar = pillars[0][1] > 0 ? pillars[0][0] : 'personal';
  const r = { kind: 'nota' as Kind, confidence: 0.35, reason: 'No hay señales claras: se propone guardarlo como nota.' };
  const set = (k: Kind, c: number, why: string) => {
    r.kind = k;
    r.confidence = c;
    r.reason = why;
  };

  if (forced) set(forced, 0.95, 'Has indicado el tipo al principio del texto.');
  else if (has(t, GOAL_CHANGE)) set('cambio-objetivo', 0.7, 'Hablas de modificar un objetivo existente.');
  else if (has(t, SPEND) || (amount && has(t, ['gasto', 'pagar', 'factura', 'compra', 'costado', 'cuesta', 'costo']) && !has(t, GOAL))) set('gasto', 0.8, 'Mencionas un pago o gasto con importe.');
  else if (has(t, EARN)) set('ingreso', 0.8, 'Mencionas un cobro o ingreso.');
  else if (has(t, GOAL)) set('objetivo', 0.6, 'Expresas algo que quieres conseguir. Confirma si es un objetivo o solo una intención.');
  else if (has(t, IDEA)) set('idea', 0.7, 'Describes una idea.');
  else if (has(t, TRAIN)) set('entreno', 0.7, 'Hablas de un entrenamiento o una marca.');
  else if (has(t, LEARN)) set('aprendizaje', 0.7, 'Cuentas algo que has aprendido.');
  else if (has(t, TASK) || date === 'mañana') set('tarea', 0.65, 'Parece algo concreto que tienes que hacer.');
  else if (has(t, EXPERIENCE)) set('experiencia', 0.6, 'Cuentas una experiencia vivida.');
  else if (has(t, REFLECT)) set('reflexion', 0.6, 'Parece una reflexión personal.');

  const kind = r.kind;
  let confidence = r.confidence;
  const reason = r.reason;
  // coherencia tipo → pilar
  if (kind === 'gasto' || kind === 'ingreso') pillar = 'finanzas';
  if (kind === 'entreno') pillar = 'salud';
  if (kind === 'aprendizaje' && pillars[0][1] === 0) pillar = 'personal';
  if (kind === 'idea' && pillars[0][1] === 0) pillar = 'trabajo';
  if (kind === 'reflexion' && pillars[0][1] === 0) pillar = 'personal';
  // una experiencia con personas es una experiencia compartida (Relaciones); si no, Experiencias
  if (kind === 'experiencia') pillar = (pillars.find(([p]) => p === 'relaciones')?.[1] ?? 0) > 0 ? 'relaciones' : 'experiencias';
  // si hay empate de pilares, bajar confianza
  if (pillars[0][1] > 0 && pillars[1][1] === pillars[0][1]) confidence = Math.min(confidence, 0.5);

  const title = text.length > 90 ? `${text.slice(0, 87).trim()}…` : text;
  return { kind, pillar, confidence: Math.round(confidence * 100) / 100, amount, date, title: title.charAt(0).toUpperCase() + title.slice(1), reason };
}

export const KIND_LABEL: Record<Kind, string> = {
  tarea: 'Tarea',
  objetivo: 'Objetivo',
  idea: 'Idea',
  nota: 'Nota',
  reflexion: 'Reflexión',
  aprendizaje: 'Aprendizaje',
  gasto: 'Gasto',
  ingreso: 'Ingreso',
  experiencia: 'Experiencia',
  entreno: 'Entrenamiento',
  'cambio-objetivo': 'Cambio en un objetivo',
};
