import { describe, expect, it } from 'vitest';
import { evidenceFound, localAnalysis, splitSentences, verifyAnalysis } from './analysis';

const T = 'Hoy he terminado el informe para el cliente y he corrido 8 km por la tarde. Me he distraído demasiado con el móvil por la mañana. He aprendido que si empiezo por lo difícil rindo más. He gastado 45 euros en la cena con mis amigos. Mañana quiero estudiar dos horas de inglés.';

describe('evidenceFound', () => {
  it('acepta citas literales aunque cambien tildes o puntuación', () => {
    expect(evidenceFound('he corrido 8 km por la tarde', T)).toBe(true);
    expect(evidenceFound('Me he distraido demasiado con el movil', T)).toBe(true);
  });
  it('rechaza lo que no se ha dicho', () => {
    expect(evidenceFound('he ido al gimnasio a las siete', T)).toBe(false);
    expect(evidenceFound('', T)).toBe(false);
    expect(evidenceFound('cliente', 'nada que ver aquí')).toBe(false);
  });
});

describe('verifyAnalysis', () => {
  const raw = {
    titulo: 'Día productivo',
    resumen: 'Hoy has terminado el informe y has corrido.',
    logros: [
      { texto: 'Terminaste el informe', evidencia: 'he terminado el informe para el cliente' },
      { texto: 'Fuiste al gimnasio', evidencia: 'he ido al gimnasio por la mañana' }, // inventado
    ],
    mejoras: [{ texto: 'Reducir el móvil', evidencia: 'Me he distraído demasiado con el móvil' }],
    aprendizajes: [{ texto: 'Empezar por lo difícil', evidencia: 'si empiezo por lo difícil rindo más' }],
    pilares: [
      { pilar: 'trabajo', nota: 'Informe', evidencia: 'he terminado el informe' },
      { pilar: 'salud', nota: 'Carrera', evidencia: 'he corrido 8 km' },
      { pilar: 'finanzas', nota: 'Inversión', evidencia: 'he invertido en bolsa' }, // inventado
    ],
    acciones: [
      { tipo: 'gasto', texto: 'Cena con amigos', pilar: 'finanzas', importe: 45, evidencia: 'He gastado 45 euros en la cena' },
      { tipo: 'gasto', texto: 'Zapatillas', pilar: 'finanzas', importe: 120, evidencia: 'compré unas zapatillas' }, // inventado
      { tipo: 'entreno', texto: 'Carrera 8 km', pilar: 'salud', evidencia: 'he corrido 8 km por la tarde' },
    ],
    manana: [{ texto: 'Estudiar inglés 2 h', pilar: 'formacion', motivo: 'Lo has dicho' }],
    reflexion: 'Buen día.',
  };
  it('descarta todo lo que no tiene cita real', () => {
    const a = verifyAnalysis(raw, T, 'modelo');
    expect(a.achievements.map((x) => x.text)).toEqual(['Terminaste el informe']);
    expect(a.pillarsWorked.map((p) => p.pillar)).toEqual(['trabajo', 'salud']);
    expect(a.proposals.map((p) => p.type)).toEqual(['gasto', 'entreno']);
    expect(a.proposals[0].amount).toBe(45);
    expect(a.discarded).toBe(3);
    expect(a.tomorrow).toHaveLength(1);
    expect(a.source).toBe('ia');
  });
  it('tolera respuestas vacías o mal formadas', () => {
    const a = verifyAnalysis(null, T);
    expect(a.achievements).toEqual([]);
    expect(a.discarded).toBe(0);
  });
});

describe('localAnalysis', () => {
  it('solo usa frases que se han dicho', () => {
    const a = localAnalysis(T);
    const all = [...a.achievements, ...a.improvements, ...a.learnings].map((x) => x.evidence!);
    for (const e of all) expect(T).toContain(e.replace(/^(y|pero) /i, ''));
    expect(a.achievements.length).toBeGreaterThan(0);
    expect(a.improvements[0].text).toMatch(/móvil/);
    expect(a.learnings[0].text).toMatch(/aprendido/);
    expect(a.tomorrow[0].text).toMatch(/inglés/);
    expect(a.proposals.find((p) => p.type === 'gasto')?.amount).toBe(45);
    expect(a.source).toBe('local');
  });
  it('no inventa nada con un texto neutro', () => {
    const a = localAnalysis('Hoy ha sido un día normal sin más.');
    expect(a.achievements).toEqual([]);
    expect(a.proposals).toEqual([]);
    expect(a.tomorrow).toEqual([]);
  });
  it('divide frases', () => {
    expect(splitSentences('Uno dos tres. Cuatro cinco seis!\nSiete ocho nueve')).toHaveLength(3);
  });
});
