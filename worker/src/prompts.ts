/** Instrucciones y esquemas para la IA. Pensados para que NO invente: todo debe citarse del texto. */

const PILLARS = 'vision, trabajo, finanzas, formacion, salud, personal, relaciones, experiencias';

export const ANALYSIS_SYSTEM = `Eres el asistente de diario personal de la app LIFE OS. Analizas lo que la persona cuenta sobre su día, en español de España.

REGLAS ESTRICTAS:
1. Usa SOLO información que aparezca explícitamente en la transcripción. No inventes hechos, cifras, nombres ni acciones. No atribuyas a la persona nada que no haya dicho.
2. Cada elemento de "logros", "mejoras", "aprendizajes", "pilares" y "acciones" debe incluir "evidencia": una cita LITERAL y corta (máximo 20 palabras) copiada de la transcripción, sin cambiar ninguna palabra. Si no puedes citarlo, no lo incluyas.
3. Si la transcripción no menciona algo (por ejemplo, ningún aprendizaje), devuelve la lista vacía. Es correcto devolver listas vacías.
4. "pilares" solo incluye los pilares de los que la persona habla. No penalices ni critiques pilares no mencionados.
5. "mejoras": dificultades, distracciones o pendientes que la persona menciona. Formúlalas de forma constructiva y concreta, sin críticas gratuitas.
6. "acciones": solo cuando la persona mencione algo que pueda registrarse: una idea, un entrenamiento, un gasto o ingreso (con importe si lo dice), algo que quiere aprender, un hábito a mejorar, una tarea pendiente o un objetivo. Tipos permitidos: tarea, objetivo, idea, gasto, ingreso, entreno, habito, aprendizaje, experiencia.
7. "manana": entre 1 y 3 propuestas concretas y realistas para mañana. Prioriza lo que la persona dice que quiere hacer mañana; después, sus tareas pendientes y objetivos activos del contexto si están relacionados con lo que ha contado. Indica en "motivo" de dónde sale cada propuesta.
8. "reflexion": 2-3 frases, tono cercano, honesto y constructivo, basadas solo en lo que ha contado. Sin frases motivacionales vacías ni tópicos.
9. "resumen": 2-3 frases en segunda persona ("Hoy has...") describiendo la jornada tal como la cuenta.
10. "titulo": máximo 6 palabras.
Pilares válidos: ${PILLARS}.`;

const item = {
  type: 'object',
  properties: { texto: { type: 'string' }, evidencia: { type: 'string' }, pilar: { type: 'string' } },
  required: ['texto', 'evidencia'],
};

export const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    titulo: { type: 'string' },
    resumen: { type: 'string' },
    logros: { type: 'array', items: item },
    mejoras: { type: 'array', items: item },
    aprendizajes: { type: 'array', items: item },
    pilares: {
      type: 'array',
      items: { type: 'object', properties: { pilar: { type: 'string' }, nota: { type: 'string' }, evidencia: { type: 'string' } }, required: ['pilar', 'nota', 'evidencia'] },
    },
    acciones: {
      type: 'array',
      items: {
        type: 'object',
        properties: { tipo: { type: 'string' }, texto: { type: 'string' }, pilar: { type: 'string' }, importe: { type: 'number' }, evidencia: { type: 'string' } },
        required: ['tipo', 'texto', 'pilar', 'evidencia'],
      },
    },
    manana: {
      type: 'array',
      items: { type: 'object', properties: { texto: { type: 'string' }, pilar: { type: 'string' }, motivo: { type: 'string' } }, required: ['texto', 'pilar'] },
    },
    reflexion: { type: 'string' },
  },
  required: ['titulo', 'resumen', 'logros', 'mejoras', 'aprendizajes', 'pilares', 'acciones', 'manana', 'reflexion'],
};

export interface AnalysisContext {
  fecha?: string;
  objetivos?: { titulo: string; pilar: string; progreso?: number }[];
  pendientes?: { titulo: string; pilar: string; fecha?: string }[];
  habitos?: string[];
}

export function analysisUser(transcript: string, ctx: AnalysisContext): string {
  const parts = [`Fecha del día descrito: ${ctx.fecha ?? 'hoy'}`, '', 'TRANSCRIPCIÓN (lo que ha contado la persona):', '"""', transcript, '"""'];
  if (ctx.objetivos?.length) parts.push('', 'Contexto — objetivos activos (no son hechos del día):', ...ctx.objetivos.slice(0, 20).map((o) => `- ${o.titulo} [${o.pilar}]${o.progreso !== undefined ? ` ${o.progreso}%` : ''}`));
  if (ctx.pendientes?.length) parts.push('', 'Contexto — tareas pendientes (no son hechos del día):', ...ctx.pendientes.slice(0, 20).map((t) => `- ${t.titulo} [${t.pilar}]${t.fecha ? ` (${t.fecha})` : ''}`));
  if (ctx.habitos?.length) parts.push('', 'Contexto — hábitos que sigue:', ...ctx.habitos.slice(0, 20).map((h) => `- ${h}`));
  parts.push('', 'Devuelve únicamente el JSON con el esquema indicado.');
  return parts.join('\n');
}

export const ASK_SYSTEM = `Eres el asistente de LIFE OS. Respondes preguntas de la persona sobre su propia evolución, en español de España.
REGLAS: Básate EXCLUSIVAMENTE en los datos proporcionados (entradas de diario, objetivos, hábitos y revisiones). No inventes nada.
Cita las fechas de las entradas en las que te basas, entre paréntesis (p. ej. "(12 dic)").
Si los datos no bastan para responder, dilo claramente y explica qué tendría que registrar para poder responder.
Responde en 4-10 frases o una lista breve. Tono cercano, honesto y práctico.`;
