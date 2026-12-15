import { describe, expect, it } from 'vitest';
import type { AIProvider } from './ai';
import { parseJSONLoose, toBase64 } from './ai';
import { captureId, handle, LIMITS, safeEqual, type InboxItem, type Store } from './handler';

const TOKEN = 'x'.repeat(40);

export class MemoryStore implements Store {
  items = new Map<string, InboxItem>();
  seen = new Set<string>();
  counters = new Map<string, number>();
  async put(i: InboxItem) {
    if (this.seen.has(i.id)) return 'duplicado' as const;
    this.seen.add(i.id);
    this.items.set(i.id, i);
    return 'nuevo' as const;
  }
  async list() {
    return [...this.items.values()];
  }
  async ack(ids: string[]) {
    let n = 0;
    for (const id of ids) if (this.items.delete(id)) n++;
    return n;
  }
  async hit(b: string) {
    const n = (this.counters.get(b) ?? 0) + 1;
    this.counters.set(b, n);
    return n;
  }
}

const fakeAI = (over: Partial<AIProvider> = {}): AIProvider => ({
  name: 'fake',
  transcribe: async () => 'Hoy he entrenado y he avanzado con el negocio.',
  json: async () => ({ titulo: 't', resumen: 'r', logros: [], mejoras: [], aprendizajes: [], pilares: [], acciones: [], manana: [], reflexion: 'x' }),
  text: async () => 'respuesta',
  ...over,
});

function req(path: string, init: RequestInit & { token?: string | null } = {}) {
  const headers = new Headers(init.headers);
  if (init.token !== null) headers.set('Authorization', `Bearer ${init.token ?? TOKEN}`);
  return new Request(`https://api.test${path}`, { ...init, headers });
}

const ctx = (store = new MemoryStore(), ai: AIProvider | null = fakeAI()) => ({ token: TOKEN, allowedOrigins: ['https://app.test'], store, ai });

describe('servidor LIFE OS', () => {
  it('rechaza peticiones sin token o con token incorrecto', async () => {
    const r1 = await handle(req('/v1/inbox', { token: null }), ctx());
    expect(r1.status).toBe(401);
    const r2 = await handle(req('/v1/inbox', { token: 'otro'.repeat(10) }), ctx());
    expect(r2.status).toBe(401);
    expect((await r2.json()).mensaje).toMatch(/Token incorrecto/);
  });

  it('exige que el servidor tenga un token configurado', async () => {
    const r = await handle(req('/v1/inbox'), { ...ctx(), token: undefined });
    expect(r.status).toBe(503);
  });

  it('recibe una captura JSON, la clasifica y evita duplicados', async () => {
    const store = new MemoryStore();
    const body = JSON.stringify({ text: 'Quiero empezar a ahorrar 300 euros al mes' });
    const r = await handle(req('/v1/capture', { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }), ctx(store));
    expect(r.status).toBe(201);
    const j = await r.json();
    expect(j.propuesta).toMatchObject({ tipo: 'objetivo', pilar: 'finanzas' });
    expect(j.mensaje).toMatch(/Recibido/);
    const again = await (await handle(req('/v1/capture', { method: 'POST', body, headers: { 'Content-Type': 'application/json' } }), ctx(store))).json();
    expect(again.duplicado).toBe(true);
    expect(store.items.size).toBe(1);
  });

  it('acepta texto plano y formularios', async () => {
    const store = new MemoryStore();
    await handle(req('/v1/capture', { method: 'POST', body: 'Idea: app de recetas' }), ctx(store));
    await handle(req('/v1/capture', { method: 'POST', body: 'text=Llamar+a+mam%C3%A1', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), ctx(store));
    await handle(req('/v1/capture', { method: 'POST', body: 'Comprar pan y leche', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), ctx(store));
    expect([...store.items.values()].map((i) => i.text)).toEqual(['Idea: app de recetas', 'Llamar a mamá', 'Comprar pan y leche']);
  });

  it('valida texto vacío y demasiado largo', async () => {
    expect((await handle(req('/v1/capture', { method: 'POST', body: '   ' }), ctx())).status).toBe(400);
    expect((await handle(req('/v1/capture', { method: 'POST', body: 'a'.repeat(LIMITS.textChars + 1) }), ctx())).status).toBe(413);
  });

  it('entrega la bandeja y borra lo confirmado', async () => {
    const store = new MemoryStore();
    await handle(req('/v1/capture', { method: 'POST', body: 'uno' }), ctx(store));
    await handle(req('/v1/capture', { method: 'POST', body: 'dos' }), ctx(store));
    const list = await (await handle(req('/v1/inbox'), ctx(store))).json();
    expect(list.items).toHaveLength(2);
    const ack = await (await handle(req('/v1/inbox/ack', { method: 'POST', body: JSON.stringify({ ids: [list.items[0].id] }) }), ctx(store))).json();
    expect(ack.borrados).toBe(1);
    expect(store.items.size).toBe(1);
    // un reintento tardío del mismo texto (misma ventana) no vuelve a entrar
    const retry = await (await handle(req('/v1/capture', { method: 'POST', body: 'uno' }), ctx(store))).json();
    expect(retry.duplicado).toBe(true);
  });

  it('transcribe audio del atajo de diario y lo deja en la bandeja', async () => {
    const store = new MemoryStore();
    const audio = new Uint8Array(5000).fill(7);
    const r = await handle(req('/v1/diary-audio', { method: 'POST', body: audio, headers: { 'Content-Type': 'audio/m4a' } }), ctx(store));
    expect(r.status).toBe(201);
    expect([...store.items.values()][0]).toMatchObject({ kind: 'diario', text: 'Hoy he entrenado y he avanzado con el negocio.' });
  });

  it('informa de errores de transcripción sin inventar texto', async () => {
    const audio = new Uint8Array(5000);
    const failing = fakeAI({ transcribe: async () => { throw new Error('timeout'); } });
    const r = await handle(req('/v1/transcribe', { method: 'POST', body: audio }), ctx(new MemoryStore(), failing));
    expect(r.status).toBe(502);
    const empty = fakeAI({ transcribe: async () => '' });
    expect((await handle(req('/v1/transcribe', { method: 'POST', body: audio }), ctx(new MemoryStore(), empty))).status).toBe(422);
    expect((await handle(req('/v1/transcribe', { method: 'POST', body: new Uint8Array(10) }), ctx())).status).toBe(400);
    expect((await handle(req('/v1/transcribe', { method: 'POST', body: audio }), ctx(new MemoryStore(), null))).status).toBe(503);
  });

  it('analiza y responde preguntas', async () => {
    const a = await handle(req('/v1/analyze', { method: 'POST', body: JSON.stringify({ transcript: 'Hoy he entrenado una hora y he estudiado.' }) }), ctx());
    expect((await a.json()).analysis.titulo).toBe('t');
    const q = await handle(req('/v1/ask', { method: 'POST', body: JSON.stringify({ question: '¿Qué he mejorado?', data: '...' }) }), ctx());
    expect((await q.json()).answer).toBe('respuesta');
  });

  it('aplica CORS solo al origen permitido y límites diarios', async () => {
    const ok = await handle(new Request('https://api.test/v1/inbox', { method: 'OPTIONS', headers: { Origin: 'https://app.test' } }), ctx());
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://app.test');
    const bad = await handle(new Request('https://api.test/v1/inbox', { method: 'OPTIONS', headers: { Origin: 'https://evil.test' } }), ctx());
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const store = new MemoryStore();
    store.counters.set(`req:${new Date().toISOString().slice(0, 10)}`, LIMITS.dailyRequests);
    expect((await handle(req('/v1/inbox'), ctx(store))).status).toBe(429);
  });

  it('utilidades', async () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(toBase64(new Uint8Array([104, 111, 108, 97]))).toBe('aG9sYQ==');
    expect(parseJSONLoose('texto {"a":1} fin')).toEqual({ a: 1 });
    const now = new Date('2026-12-15T10:00:00Z');
    expect(await captureId('Hola', undefined, now)).toBe(await captureId('  hola ', undefined, now));
    expect(await captureId('Hola', 'abc-123456', now)).toBe('c-abc-123456');
  });
});
