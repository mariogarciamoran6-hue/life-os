import { describe, expect, it } from 'vitest';
import { classify, extractAmount } from './classify';

describe('clasificador de capturas', () => {
  const cases: [string, string, string][] = [
    ['Quiero empezar a ahorrar 300 euros al mes', 'objetivo', 'finanzas'],
    ['Se me ha ocurrido una idea para mejorar mi negocio', 'idea', 'trabajo'],
    ['Hoy he conseguido mejorar mi marca personal en el entrenamiento', 'entreno', 'salud'],
    ['He gastado 45,90 € en la compra del súper', 'gasto', 'finanzas'],
    ['Me ha costado 30 euros el taxi', 'gasto', 'finanzas'],
    ['Me ha costado mucho concentrarme hoy', 'nota', 'personal'],
    ['Me han pagado 600 euros por el proyecto web', 'ingreso', 'finanzas'],
    ['Tengo que llamar a mi madre mañana', 'tarea', 'relaciones'],
    ['He aprendido que dormir poco me hace rendir peor', 'aprendizaje', 'salud'],
    ['Me siento más tranquilo desde que medito', 'reflexion', 'personal'],
    ['Quiero cambiar mi objetivo de la maratón a una media', 'cambio-objetivo', 'salud'],
    ['tarea: renovar el DNI', 'tarea', 'personal'],
    ['Hoy hemos ido al concierto con mis amigos', 'experiencia', 'relaciones'],
  ];
  it.each(cases)('«%s» → %s / %s', (text, kind, pillar) => {
    const c = classify(text);
    expect(c.kind).toBe(kind);
    expect(c.pillar).toBe(pillar);
  });
  it('nunca propone objetivo con confianza alta sin prefijo (pide confirmación)', () => {
    expect(classify('Quiero empezar a correr').confidence).toBeLessThan(0.9);
    expect(classify('objetivo: correr 10 km').confidence).toBeGreaterThan(0.9);
  });
  it('extrae importes', () => {
    expect(extractAmount('he pagado 1.250,50 euros')).toBe(1250.5);
    expect(extractAmount('€40 de gasolina')).toBe(40);
    expect(extractAmount('sin dinero')).toBeUndefined();
  });
  it('lo que no reconoce queda como nota', () => {
    expect(classify('Azul').kind).toBe('nota');
  });
});
