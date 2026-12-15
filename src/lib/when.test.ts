import { describe, expect, it } from 'vitest';
import { parseTime, parseWhen } from './when';

const R = '2026-12-15'; // martes
describe('parseWhen', () => {
  it.each([
    ['hoy', '2026-12-15'],
    ['mañana', '2026-12-16'],
    ['pasado mañana', '2026-12-17'],
    ['esta semana', '2026-12-20'],
    ['la semana que viene', '2026-12-27'],
    ['este mes', '2026-12-31'],
    ['el mes que viene', '2027-01-31'],
    ['dentro de cuatro meses', '2027-04-15'],
    ['en 10 días', '2026-12-25'],
    ['dentro de dos semanas', '2026-12-29'],
    ['el lunes', '2026-12-21'],
    ['el 20 de enero', '2027-01-20'],
    ['el 20 de diciembre', '2026-12-20'],
    ['antes de fin de año', '2026-12-31'],
  ])('%s → %s', (e, d) => expect(parseWhen(e, R)).toBe(d));
  it('no inventa', () => {
    expect(parseWhen('pronto', R)).toBeNull();
    expect(parseWhen('algún día', R)).toBeNull();
    expect(parseWhen('', R)).toBeNull();
    expect(parseWhen('llamar por la mañana', R)).toBeNull();
    expect(parseWhen('mañana por la mañana', R)).toBe('2026-12-16');
    expect(parseWhen('el 31 de febrero', R)).toBeNull();
  });
});

describe('parseTime', () => {
  it.each([
    ['a las 12', '12:00'],
    ['a las 12:30', '12:30'],
    ['a las 5 de la tarde', '17:00'],
    ['a las 9 y media', '09:30'],
    ['a mediodía', '12:00'],
  ])('%s → %s', (e, h) => expect(parseTime(e)).toBe(h));
  it('sin hora', () => expect(parseTime('mañana')).toBeNull());
});
