import { describe, expect, it } from 'vitest';
import { createECDH, randomBytes } from 'node:crypto';
import { handle } from './handler';
import { MemoryStore } from './memory-store';
import { b64url } from './push';
import { deliverDue } from './reminders';

const TOKEN = 'y'.repeat(40);
const DEV = 'device-1234abcd';
function sub() {
  const e = createECDH('prime256v1');
  e.generateKeys();
  return { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: b64url(e.getPublicKey()), auth: b64url(randomBytes(16)) } };
}
const call = (store: MemoryStore, path: string, body?: unknown, now = new Date('2026-12-15T10:00:00Z')) =>
  handle(new Request(`https://api.test${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), { token: TOKEN, allowedOrigins: [], store, ai: null, now: () => now });
const rem = (id: string, fireAt: number) => ({ id, fireAt, title: 'LIFE OS', body: `Tarea ${id}`, url: `./#/tarea/${id}` });

describe('recordatorios', () => {
  it('suscripción: valida el servicio push y el dispositivo', async () => {
    const s = new MemoryStore();
    expect((await call(s, '/v1/push/subscribe', { device: DEV, subscription: { ...sub(), endpoint: 'https://evil.test/x' } })).status).toBe(400);
    expect((await call(s, '/v1/push/subscribe', { device: 'x', subscription: sub() })).status).toBe(400);
    expect((await call(s, '/v1/push/subscribe', { device: DEV, subscription: sub() })).status).toBe(200);
    const key = await (await call(s, '/v1/push/key')).json();
    expect(key.publicKey).toHaveLength(87);
  });

  it('sincronizar: crea, actualiza, cancela y no duplica', async () => {
    const s = new MemoryStore();
    await call(s, '/v1/push/subscribe', { device: DEV, subscription: sub() });
    const t0 = Date.parse('2026-12-15T11:45:00Z');
    let r = await (await call(s, '/v1/push/sync', { device: DEV, reminders: [rem('a', t0), rem('b', t0 + 3600e3)] })).json();
    expect(r.pendientes).toBe(2);
    expect(s.scheduled).toBe(1);
    // se envía la A
    const sent: string[] = [];
    const fetcher = (async (_u: string) => (sent.push(_u), new Response(null, { status: 201 }))) as unknown as typeof fetch;
    expect(await deliverDue(s, t0 + 1000, fetcher)).toEqual({ sent: 1, failed: 0 });
    // volver a sincronizar lo mismo no la reenvía
    await call(s, '/v1/push/sync', { device: DEV, reminders: [rem('a', t0), rem('b', t0 + 3600e3)] });
    expect(await deliverDue(s, t0 + 2000, fetcher)).toEqual({ sent: 0, failed: 0 });
    // cambiar la hora de B y completar/eliminar A (deja de enviarse)
    r = await (await call(s, '/v1/push/sync', { device: DEV, reminders: [rem('b', t0 + 1800e3)] })).json();
    expect(r.pendientes).toBe(1);
    expect(await deliverDue(s, t0 + 1800e3 + 10, fetcher)).toEqual({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(2);
    // tarea eliminada antes de su hora: no se envía nada
    await call(s, '/v1/push/sync', { device: DEV, reminders: [rem('c', t0 + 7200e3)] });
    await call(s, '/v1/push/sync', { device: DEV, reminders: [] });
    expect(await deliverDue(s, t0 + 7200e3 + 10, fetcher)).toEqual({ sent: 0, failed: 0 });
  });

  it('rechaza recordatorios mal formados', async () => {
    const s = new MemoryStore();
    expect((await call(s, '/v1/push/sync', { device: DEV, reminders: [{ id: 'a', fireAt: 'mañana', url: './#/' }] })).status).toBe(400);
    expect((await call(s, '/v1/push/sync', { device: DEV, reminders: [{ id: 'a', fireAt: 1, url: 'https://evil.test' }] })).status).toBe(400);
  });

  it('suscripción caducada: se borra y se informa del error', async () => {
    const s = new MemoryStore();
    await call(s, '/v1/push/subscribe', { device: DEV, subscription: sub() });
    await call(s, '/v1/push/sync', { device: DEV, reminders: [rem('a', 1000)] });
    const r = await deliverDue(s, 2000, (async () => new Response('', { status: 410 })) as unknown as typeof fetch);
    expect(r.failed).toBe(1);
    const st = await (await call(s, `/v1/push/status?device=${DEV}`)).json();
    expect(st.subscribed).toBe(false);
  });

  it('notificación de prueba programada y que sobrevive a la sincronización', async () => {
    const s = new MemoryStore();
    expect((await call(s, '/v1/push/test', { device: DEV, delaySec: 60 })).status).toBe(409);
    await call(s, '/v1/push/subscribe', { device: DEV, subscription: sub() });
    const now = Date.parse('2026-12-15T10:00:00Z');
    const t = await (await call(s, '/v1/push/test', { device: DEV, delaySec: 60 })).json();
    expect(t.fireAt).toBe(now + 60000);
    await call(s, '/v1/push/sync', { device: DEV, reminders: [] });
    expect(await deliverDue(s, now + 61000, (async () => new Response(null, { status: 201 })) as unknown as typeof fetch)).toEqual({ sent: 1, failed: 0 });
  });

  it('no envía avisos con más de 6 horas de retraso', async () => {
    const s = new MemoryStore();
    await call(s, '/v1/push/subscribe', { device: DEV, subscription: sub() });
    await call(s, '/v1/push/sync', { device: DEV, reminders: [rem('a', 0)] });
    expect(await deliverDue(s, 7 * 3600e3, (async () => new Response(null, { status: 201 })) as unknown as typeof fetch)).toEqual({ sent: 0, failed: 0 });
  });
});
