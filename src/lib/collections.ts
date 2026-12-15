import type { Entry, PillarId } from '../db/types';

/**
 * Colecciones genéricas: cada lista de un pilar (libros, viajes, entrenos...) se
 * define aquí de forma declarativa. Añadir una nueva lista = añadir una entrada.
 */

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'url' | 'image' | 'progress' | 'rating';

export interface FieldDef {
  key: keyof Entry;
  label: string;
  type: FieldType;
  options?: string[];
  placeholder?: string;
  required?: boolean;
  suffix?: string;
  min?: number;
  max?: number;
}

export interface CollectionDef {
  kind: string;
  pillar: PillarId;
  label: string;
  singular: string;
  hint: string;
  view: 'list' | 'gallery';
  fields: FieldDef[];
  /** estados que se consideran "hechos" (para tachar / contar) */
  doneStatuses?: string[];
  /** orden por defecto */
  sort?: 'date-desc' | 'date-asc' | 'created' | 'number-asc';
  /** gráfico opcional */
  chart?: { type: 'sum-by-week' | 'series-by-title' | 'value-by-date'; field: 'number' | 'number2'; label: string; unit?: string };
}

const T = (label = 'Título', placeholder?: string): FieldDef => ({ key: 'title', label, type: 'text', required: true, placeholder });
const BODY = (label = 'Notas', placeholder?: string): FieldDef => ({ key: 'body', label, type: 'textarea', placeholder });
const STATUS = (options: string[], label = 'Estado'): FieldDef => ({ key: 'status', label, type: 'select', options });
const DATE = (label = 'Fecha'): FieldDef => ({ key: 'date', label, type: 'date' });
const PROGRESS: FieldDef = { key: 'progress', label: 'Progreso', type: 'progress' };
const IMAGE: FieldDef = { key: 'image', label: 'Imagen', type: 'image' };
const URL_F: FieldDef = { key: 'url', label: 'Enlace', type: 'url', placeholder: 'https://' };

export const COLLECTIONS: CollectionDef[] = [
  // ---------- VISIÓN ----------
  { kind: 'valores', pillar: 'vision', label: 'Valores', singular: 'valor', hint: 'Los principios que guían tus decisiones.', view: 'list', fields: [T('Valor', 'p. ej. Libertad'), BODY('Qué significa para mí')] },
  { kind: 'prioridades', pillar: 'vision', label: 'Prioridades', singular: 'prioridad', hint: 'Ordena lo que más importa ahora mismo.', view: 'list', sort: 'number-asc', fields: [T('Prioridad'), { key: 'number', label: 'Orden', type: 'number', min: 1 }, BODY('Por qué')] },
  { kind: 'experiencias-vida', pillar: 'vision', label: 'Experiencias a vivir', singular: 'experiencia', hint: 'Lo que quieres vivir al menos una vez.', view: 'list', doneStatuses: ['Vivida'], fields: [T('Experiencia'), STATUS(['Pendiente', 'Vivida']), BODY()] },

  // ---------- TRABAJO ----------
  { kind: 'ideas', pillar: 'trabajo', label: 'Ideas de negocio', singular: 'idea', hint: 'Captura ideas y evalúa su potencial.', view: 'list', doneStatuses: ['Convertida en proyecto', 'Descartada'], fields: [T('Idea'), BODY('Descripción'), STATUS(['Nueva', 'Evaluando', 'Convertida en proyecto', 'Descartada']), { key: 'number', label: 'Potencial', type: 'rating', max: 5 }] },
  { kind: 'habilidades-pro', pillar: 'trabajo', label: 'Habilidades profesionales', singular: 'habilidad', hint: 'Competencias que quieres desarrollar.', view: 'list', fields: [T('Habilidad'), PROGRESS, BODY('Cómo la voy a desarrollar')] },

  // ---------- FORMACIÓN ----------
  { kind: 'estudios', pillar: 'formacion', label: 'Estudios', singular: 'estudio', hint: 'Grados, másteres, certificaciones…', view: 'list', doneStatuses: ['Completado'], fields: [T('Estudio'), { key: 'text1', label: 'Centro', type: 'text' }, STATUS(['Pendiente', 'En curso', 'Pausado', 'Completado']), PROGRESS, DATE('Fecha de inicio'), BODY()] },
  { kind: 'asignaturas', pillar: 'formacion', label: 'Asignaturas', singular: 'asignatura', hint: 'Organiza las materias de tus estudios.', view: 'list', doneStatuses: ['Aprobada'], fields: [T('Asignatura'), { key: 'text1', label: 'Estudio al que pertenece', type: 'text' }, STATUS(['Pendiente', 'Cursando', 'Aprobada', 'Suspendida']), PROGRESS, { key: 'number', label: 'Nota', type: 'number', min: 0, max: 10 }, BODY()] },
  { kind: 'entregas', pillar: 'formacion', label: 'Trabajos y entregas', singular: 'entrega', hint: 'Trabajos con fecha de entrega (aparecen en Próximos).', view: 'list', sort: 'date-asc', doneStatuses: ['Entregado'], fields: [T('Trabajo'), { key: 'text1', label: 'Asignatura', type: 'text' }, DATE('Fecha de entrega'), STATUS(['Pendiente', 'En progreso', 'Entregado']), BODY()] },
  { kind: 'cursos', pillar: 'formacion', label: 'Cursos', singular: 'curso', hint: 'Cursos online o presenciales.', view: 'list', doneStatuses: ['Completado'], fields: [T('Curso'), { key: 'text1', label: 'Plataforma / centro', type: 'text' }, STATUS(['Pendiente', 'En curso', 'Completado']), PROGRESS, URL_F, BODY()] },
  { kind: 'libros', pillar: 'formacion', label: 'Libros', singular: 'libro', hint: 'Lo que lees y lo que quieres leer.', view: 'list', doneStatuses: ['Leído'], fields: [T('Título'), { key: 'text1', label: 'Autor', type: 'text' }, STATUS(['Quiero leer', 'Leyendo', 'Leído']), DATE('Fecha de fin'), { key: 'number', label: 'Valoración', type: 'rating', max: 5 }, BODY('Ideas clave')] },
  { kind: 'habilidades', pillar: 'formacion', label: 'Habilidades a aprender', singular: 'habilidad', hint: 'Idiomas, herramientas, disciplinas…', view: 'list', fields: [T('Habilidad'), PROGRESS, BODY('Plan de aprendizaje')] },
  { kind: 'horas-estudio', pillar: 'formacion', label: 'Horas de estudio', singular: 'sesión de estudio', hint: 'Registra cada sesión para ver tu constancia.', view: 'list', sort: 'date-desc', chart: { type: 'sum-by-week', field: 'number', label: 'Horas por semana', unit: 'h' }, fields: [T('Materia'), DATE(), { key: 'number', label: 'Horas', type: 'number', min: 0, suffix: 'h' }, BODY()] },
  { kind: 'recursos', pillar: 'formacion', label: 'Recursos y apuntes', singular: 'recurso', hint: 'Enlaces, apuntes y materiales.', view: 'list', fields: [T('Recurso'), { key: 'text1', label: 'Tema', type: 'text' }, URL_F, BODY('Apuntes')] },

  // ---------- SALUD ----------
  { kind: 'sesiones', pillar: 'salud', label: 'Sesiones', singular: 'sesión', hint: 'Registro de entrenamientos de cualquier deporte.', view: 'list', sort: 'date-desc', chart: { type: 'sum-by-week', field: 'number', label: 'Minutos por semana', unit: 'min' }, fields: [T('Deporte / actividad', 'p. ej. Carrera, Fuerza, Pádel'), DATE(), { key: 'number', label: 'Duración', type: 'number', min: 0, suffix: 'min' }, { key: 'number2', label: 'Distancia', type: 'number', min: 0, suffix: 'km' }, { key: 'text1', label: 'Intensidad', type: 'select', options: ['Suave', 'Moderada', 'Alta', 'Máxima'] }, BODY('Sensaciones y rendimiento')] },
  { kind: 'plan-entreno', pillar: 'salud', label: 'Planificación', singular: 'sesión planificada', hint: 'Tu plan semanal, escrito por ti.', view: 'list', fields: [T('Sesión'), { key: 'text1', label: 'Día', type: 'select', options: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'] }, BODY('Contenido')] },
  { kind: 'marcas', pillar: 'salud', label: 'Marcas', singular: 'marca', hint: 'Registra marcas por prueba para ver su evolución.', view: 'list', sort: 'date-desc', chart: { type: 'series-by-title', field: 'number', label: 'Evolución de marcas' }, fields: [T('Prueba / ejercicio', 'p. ej. 10 km, Sentadilla'), { key: 'number', label: 'Valor', type: 'number' }, { key: 'text1', label: 'Unidad', type: 'text', placeholder: 'min, kg, reps…' }, DATE(), BODY()] },
  { kind: 'descanso', pillar: 'salud', label: 'Descanso', singular: 'registro de sueño', hint: 'Horas y calidad del sueño.', view: 'list', sort: 'date-desc', chart: { type: 'value-by-date', field: 'number', label: 'Horas de sueño', unit: 'h' }, fields: [{ ...T('Nota breve'), required: false }, DATE(), { key: 'number', label: 'Horas', type: 'number', min: 0, max: 24, suffix: 'h' }, { key: 'number2', label: 'Calidad', type: 'rating', max: 5 }] },

  // ---------- PERSONAL ----------
  { kind: 'reflexiones', pillar: 'personal', label: 'Reflexiones', singular: 'reflexión', hint: 'Tu diario personal.', view: 'list', sort: 'date-desc', fields: [T('Título'), DATE(), BODY('Reflexión')] },
  { kind: 'retos', pillar: 'personal', label: 'Retos', singular: 'reto', hint: 'Retos con duración definida.', view: 'list', doneStatuses: ['Superado', 'Abandonado'], fields: [T('Reto'), DATE('Inicio'), { key: 'number', label: 'Duración', type: 'number', min: 1, suffix: 'días' }, PROGRESS, STATUS(['En curso', 'Superado', 'Abandonado']), BODY()] },
  { kind: 'aprendizajes', pillar: 'personal', label: 'Lecturas y aprendizajes', singular: 'aprendizaje', hint: 'Lo que aprendes de libros, personas y experiencias.', view: 'list', sort: 'date-desc', fields: [T('Aprendizaje'), { key: 'text1', label: 'Fuente', type: 'text' }, DATE(), BODY()] },

  // ---------- RELACIONES ----------
  { kind: 'compartidas', pillar: 'relaciones', label: 'Experiencias compartidas', singular: 'experiencia', hint: 'Momentos con las personas que te importan.', view: 'gallery', sort: 'date-desc', fields: [T('Momento'), DATE(), { key: 'text1', label: 'Con quién', type: 'text' }, IMAGE, BODY()] },
  { kind: 'planes', pillar: 'relaciones', label: 'Planes', singular: 'plan', hint: 'Planes por organizar con familia y amistades.', view: 'list', sort: 'date-asc', doneStatuses: ['Hecho'], fields: [T('Plan'), DATE(), { key: 'text1', label: 'Con quién', type: 'text' }, STATUS(['Idea', 'Organizando', 'Confirmado', 'Hecho']), BODY()] },
  { kind: 'calidad', pillar: 'relaciones', label: 'Reflexión sobre mi tiempo', singular: 'reflexión', hint: '¿Qué calidad tiene el tiempo que dedico a mis relaciones?', view: 'list', sort: 'date-desc', chart: { type: 'value-by-date', field: 'number', label: 'Calidad percibida (1-10)' }, fields: [{ ...T('Resumen'), required: false }, DATE(), { key: 'number', label: 'Calidad (1-10)', type: 'number', min: 1, max: 10 }, BODY('Reflexión')] },

  // ---------- EXPERIENCIAS ----------
  { kind: 'suenos', pillar: 'experiencias', label: 'Galería de sueños', singular: 'sueño', hint: 'Tu tablero visual: añade imagen y descripción.', view: 'gallery', doneStatuses: ['Cumplido'], fields: [T('Sueño'), IMAGE, STATUS(['Soñando', 'En camino', 'Cumplido']), BODY('Descripción')] },
  { kind: 'viajes', pillar: 'experiencias', label: 'Viajes', singular: 'viaje', hint: 'Viajes pendientes y realizados.', view: 'gallery', doneStatuses: ['Realizado'], fields: [T('Destino'), STATUS(['Pendiente', 'Planificado', 'Realizado']), DATE('Fecha prevista'), { key: 'number', label: 'Presupuesto', type: 'number', min: 0, suffix: '€' }, IMAGE, BODY()] },
  { kind: 'experiencias', pillar: 'experiencias', label: 'Experiencias', singular: 'experiencia', hint: 'Cosas que quieres vivir.', view: 'gallery', doneStatuses: ['Vivida'], fields: [T('Experiencia'), STATUS(['Pendiente', 'Planificada', 'Vivida']), DATE(), IMAGE, BODY()] },
  { kind: 'lugares', pillar: 'experiencias', label: 'Lugares por conocer', singular: 'lugar', hint: 'Ciudades, rincones, restaurantes…', view: 'list', doneStatuses: ['Visitado'], fields: [T('Lugar'), { key: 'text1', label: 'País / ciudad', type: 'text' }, STATUS(['Pendiente', 'Visitado']), BODY()] },
  { kind: 'vivienda', pillar: 'experiencias', label: 'Vivienda', singular: 'objetivo de vivienda', hint: 'Cómo quieres vivir y qué necesitas para ello.', view: 'list', doneStatuses: ['Conseguido'], fields: [T('Objetivo'), STATUS(['Pendiente', 'En progreso', 'Conseguido']), PROGRESS, { key: 'number', label: 'Coste estimado', type: 'number', min: 0, suffix: '€' }, BODY()] },
  { kind: 'compras', pillar: 'experiencias', label: 'Compras importantes', singular: 'compra', hint: 'Compras planificadas y cuánto llevas ahorrado.', view: 'list', doneStatuses: ['Comprado'], fields: [T('Compra'), { key: 'number', label: 'Precio', type: 'number', min: 0, suffix: '€' }, { key: 'number2', label: 'Ahorrado', type: 'number', min: 0, suffix: '€' }, DATE('Fecha objetivo'), STATUS(['Pendiente', 'Ahorrando', 'Comprado'])] },
  { kind: 'antes-de', pillar: 'experiencias', label: 'Antes de cumplir…', singular: 'meta por edad', hint: 'Cosas que quieres hacer antes de ciertas edades.', view: 'list', sort: 'number-asc', doneStatuses: ['Hecho'], fields: [T('Qué quiero hacer'), { key: 'number', label: 'Antes de los', type: 'number', min: 1, suffix: 'años' }, STATUS(['Pendiente', 'Hecho']), BODY()] },

  // ---------- NOTAS (una por pilar; destino de la captura rápida) ----------
  ...(['vision', 'trabajo', 'finanzas', 'formacion', 'salud', 'personal', 'relaciones', 'experiencias'] as PillarId[]).map(
    (pillar): CollectionDef => ({ kind: `notas-${pillar}`, pillar, label: 'Notas', singular: 'nota', hint: 'Notas e ideas sueltas, también las que envías desde el atajo del iPhone.', view: 'list', sort: 'date-desc', fields: [T('Nota'), DATE(), BODY('Detalle')] }),
  ),
];

export const COLLECTION_MAP = Object.fromEntries(COLLECTIONS.map((c) => [c.kind, c])) as Record<string, CollectionDef>;

export function isDone(def: CollectionDef, e: Entry): boolean {
  return !!def.doneStatuses?.includes(e.status);
}

export function emptyEntry(def: CollectionDef): Omit<Entry, 'id' | 'createdAt' | 'updatedAt'> {
  const status = def.fields.find((f) => f.key === 'status')?.options?.[0] ?? '';
  const hasDate = def.fields.some((f) => f.key === 'date');
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    pillar: def.pillar,
    kind: def.kind,
    title: '',
    body: '',
    status,
    date: hasDate && def.sort?.startsWith('date') ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` : '',
    progress: 0,
    number: 0,
    number2: 0,
    text1: '',
    text2: '',
    url: '',
  };
}

/** Textos libres por pilar (claves de la tabla docs). */
export const DOCS: Record<string, { title: string; hint: string }> = {
  'vision.main': { title: 'Mi visión', hint: 'Escribe libremente la vida que quieres construir. Puedes modificarla cuando quieras.' },
  'vision.1': { title: 'Dentro de 1 año', hint: '¿Cómo es tu vida dentro de un año?' },
  'vision.3': { title: 'Dentro de 3 años', hint: '¿Cómo es tu vida dentro de tres años?' },
  'vision.5': { title: 'Dentro de 5 años', hint: '¿Cómo es tu vida dentro de cinco años?' },
  'vision.10': { title: 'Dentro de 10 años', hint: '¿Cómo es tu vida dentro de diez años?' },
  'vision.dia-ideal': { title: 'Mi día ideal', hint: 'Describe un día perfecto, de la mañana a la noche.' },
  'vision.exito': { title: 'Qué es el éxito para mí', hint: 'Tu definición personal de éxito.' },
  'vision.persona': { title: 'La persona que quiero ser', hint: 'Rasgos, actitudes y comportamientos de tu mejor versión.' },
  'experiencias.estilo': { title: 'Estilo de vida deseado', hint: 'Cómo quieres vivir: ritmo, entorno, lujos y renuncias.' },
};
