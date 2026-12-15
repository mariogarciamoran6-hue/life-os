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

// ---------------------------------------------------------------------------
// Asistente de voz: interpretar una instrucción (objetivos y tareas)
// ---------------------------------------------------------------------------

export const INTERPRET_SYSTEM = `Eres el asistente de organización de la app LIFE OS. La persona te dicta, en español de España, objetivos o tareas que ELLA ha decidido. Tu trabajo es SOLO interpretar y estructurar lo que dice; nunca decides por ella.

REGLAS ESTRICTAS:
1. Devuelve únicamente los objetivos y tareas que la persona pide de forma explícita. No añadas tareas, pasos, planes de acción, hábitos ni objetivos adicionales por tu cuenta.
2. "tipo" = "tarea" solo si pide una tarea concreta (p. ej. «añade una tarea», «tengo que llamar…»). Si expresa algo que quiere conseguir, es "objetivo".
3. "titulo": redacción clara y breve que NO cambie el significado. No añadas cantidades, fechas ni detalles que no haya dicho.
4. "cita": copia LITERAL (sin cambiar palabras) del fragmento del texto en el que se basa el elemento.
5. "plazo_texto": copia LITERAL de la expresión de tiempo que haya dicho para ese elemento (p. ej. «hoy», «mañana», «este mes», «dentro de cuatro meses», «el 20 de enero»). Si no ha dicho ninguna, cadena vacía. NUNCA inventes plazos.
6. "hora_texto": copia literal de la hora si la dice (p. ej. «a las 12»). Si no, cadena vacía.
7. "indicadores": solo si la persona menciona cantidades medibles. "actividad" = lo que hará (p. ej. 5 llamadas); "resultado" = lo que quiere obtener (p. ej. al menos 1 interesado). "cantidad" solo si la dice.
8. "importe": solo si dice una cantidad de dinero. Si no, omítelo.
9. Si intervienen varios pilares (p. ej. ahorrar para un viaje), crea un elemento por pilar con el mismo número de "grupo" para que la app pueda vincularlos.
10. "referencia_calculada": opcional. Solo una cuenta aritmética directa con datos que ha dicho (p. ej. 400 € en 4 meses → «100 € al mes»). Es una referencia, no un compromiso.
11. "prioridad": solo si la persona la dice («es prioritario», «importante»…). Si no, cadena vacía.
12. Si la instrucción es ambigua o no queda claro qué quiere registrar, devuelve "elementos" vacío y escribe en "aclaraciones" qué necesitas saber.
Pilares válidos: vision, trabajo, finanzas, formacion, salud, personal, relaciones, experiencias.`;

export const INTERPRET_SCHEMA = {
  type: 'object',
  properties: {
    elementos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tipo: { type: 'string' },
          titulo: { type: 'string' },
          pilar: { type: 'string' },
          cita: { type: 'string' },
          plazo_texto: { type: 'string' },
          hora_texto: { type: 'string' },
          prioridad: { type: 'string' },
          importe: { type: 'number' },
          referencia_calculada: { type: 'string' },
          grupo: { type: 'number' },
          indicadores: {
            type: 'array',
            items: { type: 'object', properties: { tipo: { type: 'string' }, texto: { type: 'string' }, cantidad: { type: 'number' } }, required: ['tipo', 'texto'] },
          },
        },
        required: ['tipo', 'titulo', 'pilar', 'cita', 'plazo_texto'],
      },
    },
    aclaraciones: { type: 'array', items: { type: 'string' } },
  },
  required: ['elementos', 'aclaraciones'],
};

export function interpretUser(text: string, today: string, goals: string[]): string {
  return `Fecha de hoy: ${today}.\n${goals.length ? `Objetivos que ya existen (solo como contexto, no los modifiques): ${goals.join(' | ')}\n` : ''}INSTRUCCIÓN DE LA PERSONA:\n"""${text}"""`;
}
