import { describe, expect, it } from 'vitest';
import { localInterpret, numberSaid, verifyInterpretation } from './interpret';

const R = '2026-12-15';

describe('asistente: verificación', () => {
  it('ejemplo 1: llamadas comerciales (hoy, 5 llamadas, al menos 1 interesado)', () => {
    const text = 'Hoy quiero llamar a cinco clientes y conseguir que al menos uno me diga que está interesado en mi producto';
    const raw = {
      elementos: [
        {
          tipo: 'objetivo',
          titulo: 'Contactar con cinco clientes y conseguir al menos una muestra de interés',
          pilar: 'trabajo',
          cita: 'quiero llamar a cinco clientes',
          plazo_texto: 'Hoy',
          hora_texto: '',
          prioridad: 'alta', // no lo ha dicho → se elimina
          indicadores: [
            { tipo: 'actividad', texto: '5 llamadas', cantidad: 5 },
            { tipo: 'resultado', texto: 'al menos 1 interesado', cantidad: 1 },
          ],
        },
      ],
      aclaraciones: [],
    };
    const r = verifyInterpretation(raw, text, R);
    expect(r.items).toHaveLength(1);
    const g = r.items[0];
    expect(g.pillar).toBe('trabajo');
    expect(g.date).toBe(R);
    expect(g.priority).toBe('');
    expect(g.indicators.map((i) => i.target)).toEqual([5, 1]);
  });

  it('ejemplo 2: viaje + ahorro → dos pilares vinculados, referencia calculada marcada', () => {
    const text = 'Quiero irme de viaje dentro de cuatro meses con mi novia y necesito ahorrar 400 euros';
    const raw = {
      elementos: [
        { tipo: 'objetivo', titulo: 'Ahorrar 400 € para el viaje', pilar: 'finanzas', cita: 'necesito ahorrar 400 euros', plazo_texto: 'dentro de cuatro meses', importe: 400, referencia_calculada: '100 € al mes durante 4 meses', grupo: 1 },
        { tipo: 'objetivo', titulo: 'Viaje con mi novia', pilar: 'experiencias', cita: 'Quiero irme de viaje dentro de cuatro meses con mi novia', plazo_texto: 'dentro de cuatro meses', grupo: 1 },
      ],
      aclaraciones: [],
    };
    const r = verifyInterpretation(raw, text, R);
    expect(r.items.map((i) => i.pillar)).toEqual(['finanzas', 'experiencias']);
    expect(r.items[0].amount).toBe(400);
    expect(r.items[0].reference).toMatch(/100/);
    expect(r.items.every((i) => i.date === '2027-04-15' && i.group === 1)).toBe(true);
  });

  it('elimina elementos inventados, plazos no dichos y cantidades no dichas', () => {
    const text = 'Añade una tarea para llamar mañana a tres clínicas';
    const raw = {
      elementos: [
        { tipo: 'tarea', titulo: 'Llamar a tres clínicas', pilar: 'trabajo', cita: 'llamar mañana a tres clínicas', plazo_texto: 'mañana', hora_texto: 'a las 10' },
        { tipo: 'tarea', titulo: 'Preparar guion de llamada', pilar: 'trabajo', cita: 'preparar un guion para las llamadas', plazo_texto: '' },
        { tipo: 'objetivo', titulo: 'Captar 10 clínicas', pilar: 'trabajo', cita: 'llamar mañana a tres clínicas', plazo_texto: 'este mes', importe: 200 },
      ],
      aclaraciones: [],
    };
    const r = verifyInterpretation(raw, text, R);
    expect(r.discarded).toBe(1);
    expect(r.items[0]).toMatchObject({ type: 'tarea', date: '2026-12-16', time: '' });
    expect(r.items[1]).toMatchObject({ date: '', amount: undefined });
  });

  it('instrucción ambigua → sin propuestas y con aclaración', () => {
    const r = verifyInterpretation({ elementos: [], aclaraciones: ['¿Quieres registrar un objetivo o una tarea?'] }, 'lo de mañana', R);
    expect(r.items).toEqual([]);
    expect(r.questions).toHaveLength(1);
  });

  it('números en cifras y en palabras', () => {
    expect(numberSaid(5, 'llamar a cinco clientes')).toBe(true);
    expect(numberSaid(400, 'ahorrar 400 euros')).toBe(true);
    expect(numberSaid(1000, 'ahorrar 1.000 euros')).toBe(true);
    expect(numberSaid(7, 'ahorrar 400 euros')).toBe(false);
  });
});

describe('asistente: interpretación básica sin IA', () => {
  it('tarea con fecha y hora', () => {
    const r = localInterpret('Añade una tarea para llamar mañana a tres clínicas a las 12', R);
    expect(r.items[0]).toMatchObject({ type: 'tarea', date: '2026-12-16', time: '12:00' });
    expect(r.items[0].title).toMatch(/^Llamar mañana a tres clínicas/);
  });
  it('objetivo', () => {
    const r = localInterpret('Quiero conseguir cinco nuevos clientes este mes', R);
    expect(r.items[0]).toMatchObject({ type: 'objetivo', date: '2026-12-31' });
  });
  it('ambiguo', () => {
    expect(localInterpret('lo de ayer', R).items).toEqual([]);
  });
});
