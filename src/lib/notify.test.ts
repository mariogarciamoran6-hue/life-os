import { describe, expect, it } from 'vitest';
import type { Task } from '../db/types';
import { computeReminders, taskInstant } from './notify';

const base = (p: Partial<Task>): Task => ({ id: 't1', createdAt: '', updatedAt: '', title: 'Llamar a tres clínicas', notes: '', pillar: 'trabajo', priority: 'media', date: '2026-12-15', time: '12:00', done: false, ...p });
const prefs = { defaultLead: 15, privacy: 'detalle' as const };

describe('recordatorios: cálculo', () => {
  const now = taskInstant('2026-12-15', '09:00');
  it('aviso 15 min antes por defecto, con el texto pedido', () => {
    const [r] = computeReminders([base({})], prefs, now);
    expect(r.fireAt).toBe(taskInstant('2026-12-15', '11:45'));
    expect(r.body).toBe('Tienes una tarea pendiente dentro de 15 minutos: Llamar a tres clínicas');
    expect(r.url).toBe('./#/tarea/t1');
  });
  it('antelación personalizada por tarea (30 min, 1 h, 1 día)', () => {
    const rs = computeReminders([base({ id: 'a', reminder: 30 }), base({ id: 'b', reminder: 60 }), base({ id: 'c', date: '2026-12-17', reminder: 1440 })], prefs, now);
    expect(rs.find((r) => r.id === 'a')!.fireAt).toBe(taskInstant('2026-12-15', '11:30'));
    expect(rs.find((r) => r.id === 'b')!.body).toMatch(/dentro de 1 hora/);
    expect(rs.find((r) => r.id === 'c')!.fireAt).toBe(taskInstant('2026-12-16', '12:00'));
  });
  it('sin aviso, sin hora, completada o pasada: no hay recordatorio', () => {
    const rs = computeReminders([base({ id: 'a', reminder: null }), base({ id: 'b', time: '' }), base({ id: 'c', done: true }), base({ id: 'd', time: '08:00' }), base({ id: 'e', date: '' })], prefs, now);
    expect(rs).toEqual([]);
  });
  it('si el momento del aviso ya pasó pero la tarea no, avisa enseguida con el tiempo real', () => {
    const [r] = computeReminders([base({ time: '09:10' })], prefs, now);
    expect(r.fireAt).toBe(now + 5000);
    expect(r.body).toMatch(/dentro de 10 minutos/);
  });
  it('modo privado: sin el texto de la tarea', () => {
    const [r] = computeReminders([base({})], { ...prefs, privacy: 'generico' }, now);
    expect(r.body).not.toMatch(/clínicas/);
  });
  it('respeta el cambio de hora (horario de verano en Madrid)', () => {
    // 29 mar 2026: a las 2:00 pasan a ser las 3:00. Aviso de 1 día para una tarea a las 10:00 → 28 mar a las 10:00 locales.
    const [r] = computeReminders([base({ date: '2026-03-29', time: '10:00', reminder: 1440 })], prefs, taskInstant('2026-03-20', '10:00'));
    expect(r.fireAt).toBe(taskInstant('2026-03-28', '10:00'));
    expect(new Date(r.fireAt).getHours()).toBe(10);
  });
});
