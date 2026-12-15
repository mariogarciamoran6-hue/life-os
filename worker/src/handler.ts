import { classify, KIND_LABEL, normalize } from '../../src/lib/classify';
import type { AIProvider } from './ai';
import { allowedEndpoint, type PushSubscriptionJSON } from './push';
import { MAX_REMINDERS, type PushStore, type Reminder } from './reminders';
import { INTERPRET_SCHEMA, INTERPRET_SYSTEM, interpretUser, analysisUser, ANALYSIS_SCHEMA, ANALYSIS_SYSTEM, ASK_SYSTEM, type AnalysisContext } from './prompts';

/** Elemento de la bandeja temporal del servidor. Se borra cuando la app confirma que lo ha recibido. */
export interface InboxItem {
  id: string;
  kind: 'captura' | 'diario';
  text: string;
  source: string;
  receivedAt: string;
}

export interface Store {
  put(item: InboxItem): Promise<'nuevo' | 'duplicado'>;
  list(): Promise<InboxItem[]>;
  ack(ids: string[]): Promise<number>;
  /** cuenta y suma una petición del día; devuelve el total */
  hit(bucket: string): Promise<number>;
}

export interface Ctx {
  token: string | undefined;
  allowedOrigins: string[];
  store: Store & PushStore;
  ai: AIProvider | null;
  now?: () => Date;
}

export const LIMITS = {
  textChars: 5000,
  audioBytes: 25 * 1024 * 1024,
  transcriptChars: 60000,
  dailyRequests: 600,
  dailyAI: 120,
};

const PILLAR_NAME: Record<string, string> = {
  vision: 'Visión',
  trabajo: 'Trabajo',
  finanzas: 'Finanzas',
  formacion: 'Formación',
  salud: 'Salud',
  personal: 'Desarrollo personal',
  relaciones: 'Relaciones',
  experiencias: 'Experiencias',
};

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function cors(origin: string | null, allowed: string[]): Record<string, string> {
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Audio-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}

/** Comparación en tiempo constante para no filtrar información del token. */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Identificador de una captura: el que envía el cliente o, si no hay, un hash del texto normalizado
 * en una ventana de 10 minutos. Así, si el atajo reintenta o se pulsa dos veces, no se duplica.
 */
export async function captureId(text: string, clientId: string | undefined, now: Date): Promise<string> {
  if (clientId && /^[\w-]{6,80}$/.test(clientId)) return `c-${clientId}`;
  const bucket = Math.floor(now.getTime() / (10 * 60 * 1000));
  return `h-${(await sha256(`${normalize(text)}|${bucket}`)).slice(0, 32)}`;
}

async function readText(req: Request): Promise<{ text: string; id?: string; source?: string }> {
  const type = req.headers.get('Content-Type') ?? '';
  const raw = await req.text();
  if (raw.length > LIMITS.textChars * 4) throw new HttpError(413, 'El texto es demasiado largo.');
  if (type.includes('application/json')) {
    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'El cuerpo no es un JSON válido.');
    }
    const text = body.text ?? body.texto ?? body.contenido;
    return { text: typeof text === 'string' ? text : '', id: typeof body.id === 'string' ? body.id : undefined, source: typeof body.source === 'string' ? body.source : undefined };
  }
  if (type.includes('application/x-www-form-urlencoded')) {
    const p = new URLSearchParams(raw);
    const named = p.get('text') ?? p.get('texto');
    if (named === null) {
      // Cuerpo sin campos (p. ej. curl -d "texto libre"): se usa el texto tal cual.
      let plain = raw;
      try { plain = decodeURIComponent(raw.replace(/\+/g, ' ')); } catch { /* deja el texto original */ }
      return { text: plain };
    }
    return { text: named, id: p.get('id') ?? undefined, source: p.get('source') ?? undefined };
  }
  return { text: raw };
}

async function readAudio(req: Request): Promise<{ bytes: Uint8Array; mime: string }> {
  const type = req.headers.get('Content-Type') ?? '';
  const len = Number(req.headers.get('Content-Length') ?? 0);
  if (len > LIMITS.audioBytes) throw new HttpError(413, 'El audio supera 25 MB. Graba fragmentos más cortos.');
  if (type.includes('multipart/form-data')) {
    const form = await req.formData();
    const cand = form.get('audio') ?? form.get('file') ?? form.get('archivo');
    const file = cand && typeof cand === 'object' ? (cand as File) : null;
    if (!file) throw new HttpError(400, 'No se ha recibido ningún archivo de audio.');
    if (file.size > LIMITS.audioBytes) throw new HttpError(413, 'El audio supera 25 MB.');
    return { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type || 'audio/mp4' };
  }
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > LIMITS.audioBytes) throw new HttpError(413, 'El audio supera 25 MB.');
  return { bytes, mime: req.headers.get('X-Audio-Type') || type || 'audio/mp4' };
}

async function transcribeOrFail(ai: AIProvider | null, audio: { bytes: Uint8Array; mime: string }): Promise<string> {
  if (!ai) throw new HttpError(503, 'La transcripción no está configurada en el servidor.');
  if (audio.bytes.length < 1000) throw new HttpError(400, 'El audio está vacío o es demasiado corto.');
  let text: string;
  try {
    text = await ai.transcribe(audio.bytes, audio.mime);
  } catch (e) {
    throw new HttpError(502, `El servicio de transcripción ha fallado: ${(e as Error).message || 'error desconocido'}. Inténtalo de nuevo.`);
  }
  if (!text) throw new HttpError(422, 'No se ha detectado voz en el audio.');
  return text.slice(0, LIMITS.transcriptChars);
}

function validDevice(d: string | undefined): string {
  if (!d || !/^[a-z0-9-]{8,64}$/.test(d)) throw new HttpError(400, 'Identificador de dispositivo no válido.');
  return d;
}

export async function handle(req: Request, ctx: Ctx): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('Origin');
  const h = cors(origin, ctx.allowedOrigins);
  const now = ctx.now?.() ?? new Date();

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });

  try {
    if (url.pathname === '/' || url.pathname === '/v1/health') {
      return json({ ok: true, servicio: 'LIFE OS', version: 1, ia: ctx.ai?.name ?? null }, 200, h);
    }
    if (!url.pathname.startsWith('/v1/')) throw new HttpError(404, 'Ruta no encontrada.');

    // --- autenticación ---
    if (!ctx.token || ctx.token.length < 24) throw new HttpError(503, 'El servidor no tiene configurado el token (secreto LIFEOS_TOKEN).');
    const auth = req.headers.get('Authorization') ?? '';
    const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : url.searchParams.get('token') ?? '';
    if (!given || !safeEqual(given, ctx.token)) throw new HttpError(401, 'Token incorrecto. Revisa la cabecera Authorization del atajo.');

    const day = now.toISOString().slice(0, 10);
    if ((await ctx.store.hit(`req:${day}`)) > LIMITS.dailyRequests) throw new HttpError(429, 'Límite diario de peticiones alcanzado. Vuelve a intentarlo mañana.');
    const aiQuota = async () => {
      if ((await ctx.store.hit(`ai:${day}`)) > LIMITS.dailyAI) throw new HttpError(429, 'Límite diario de uso de IA alcanzado.');
    };

    const route = `${req.method} ${url.pathname}`;
    switch (route) {
      case 'GET /v1/ping':
        return json({ ok: true, mensaje: 'Conexión correcta con LIFE OS', ia: ctx.ai?.name ?? null }, 200, h);

      case 'POST /v1/capture': {
        const body = await readText(req);
        const text = body.text.trim();
        if (!text) throw new HttpError(400, 'No has escrito nada.');
        if (text.length > LIMITS.textChars) throw new HttpError(413, `El texto supera ${LIMITS.textChars} caracteres.`);
        const id = await captureId(text, body.id, now);
        const result = await ctx.store.put({ id, kind: 'captura', text, source: body.source ?? 'atajo', receivedAt: now.toISOString() });
        const c = classify(text);
        const propuesta = `${KIND_LABEL[c.kind]} · ${PILLAR_NAME[c.pillar]}`;
        return json(
          {
            ok: true,
            id,
            duplicado: result === 'duplicado',
            propuesta: { tipo: c.kind, pilar: c.pillar, confianza: c.confidence },
            mensaje: result === 'duplicado' ? '✓ Ya lo tenía. No se ha duplicado.' : `✓ Recibido en LIFE OS\nPropuesta: ${propuesta}\nConfírmalo en la bandeja de entrada.`,
          },
          result === 'duplicado' ? 200 : 201,
          h,
        );
      }

      case 'POST /v1/diary-audio': {
        await aiQuota();
        const audio = await readAudio(req);
        const text = await transcribeOrFail(ctx.ai, audio);
        const id = await captureId(text, url.searchParams.get('id') ?? undefined, now);
        const result = await ctx.store.put({ id, kind: 'diario', text, source: 'atajo', receivedAt: now.toISOString() });
        const words = text.split(/\s+/).length;
        return json(
          { ok: true, id, duplicado: result === 'duplicado', palabras: words, mensaje: `✓ Diario recibido (${words} palabras transcritas).\nAbre LIFE OS → Diario para revisar el análisis.` },
          201,
          h,
        );
      }

      case 'POST /v1/transcribe': {
        await aiQuota();
        const audio = await readAudio(req);
        const text = await transcribeOrFail(ctx.ai, audio);
        return json({ ok: true, text, modelo: ctx.ai?.name }, 200, h);
      }

      case 'POST /v1/analyze': {
        await aiQuota();
        if (!ctx.ai) throw new HttpError(503, 'El análisis con IA no está configurado en el servidor.');
        const body = (await req.json().catch(() => null)) as { transcript?: string; context?: AnalysisContext } | null;
        const transcript = body?.transcript?.trim() ?? '';
        if (transcript.length < 20) throw new HttpError(400, 'El texto es demasiado corto para analizarlo.');
        if (transcript.length > LIMITS.transcriptChars) throw new HttpError(413, 'El texto es demasiado largo para analizarlo.');
        let result: unknown;
        try {
          result = await ctx.ai.json(ANALYSIS_SYSTEM, analysisUser(transcript, body?.context ?? {}), ANALYSIS_SCHEMA);
        } catch (e) {
          throw new HttpError(502, `El análisis ha fallado: ${(e as Error).message}. Puedes usar el análisis básico sin IA.`);
        }
        return json({ ok: true, analysis: result, modelo: ctx.ai.name }, 200, h);
      }

      case 'POST /v1/ask': {
        await aiQuota();
        if (!ctx.ai) throw new HttpError(503, 'Las preguntas con IA no están configuradas en el servidor.');
        const body = (await req.json().catch(() => null)) as { question?: string; data?: string } | null;
        const q = body?.question?.trim() ?? '';
        if (!q) throw new HttpError(400, 'Falta la pregunta.');
        const data = (body?.data ?? '').slice(0, 40000);
        let answer: string;
        try {
          answer = await ctx.ai.text(ASK_SYSTEM, `DATOS DE LA PERSONA:\n${data || '(sin datos)'}\n\nPREGUNTA: ${q.slice(0, 500)}`);
        } catch (e) {
          throw new HttpError(502, `No se ha podido responder: ${(e as Error).message}`);
        }
        return json({ ok: true, answer, modelo: ctx.ai.name }, 200, h);
      }

      case 'POST /v1/interpret': {
        await aiQuota();
        if (!ctx.ai) throw new HttpError(503, 'La interpretación con IA no está configurada en el servidor.');
        const body = (await req.json().catch(() => null)) as { text?: string; today?: string; goals?: string[] } | null;
        const text = body?.text?.trim() ?? '';
        if (text.length < 3) throw new HttpError(400, 'No se ha entendido ninguna instrucción.');
        if (text.length > LIMITS.textChars) throw new HttpError(413, 'La instrucción es demasiado larga.');
        let result: unknown;
        try {
          result = await ctx.ai.json(INTERPRET_SYSTEM, interpretUser(text, body?.today ?? now.toISOString().slice(0, 10), (body?.goals ?? []).slice(0, 40)), INTERPRET_SCHEMA);
        } catch (e) {
          throw new HttpError(502, `No se ha podido interpretar: ${(e as Error).message}`);
        }
        return json({ ok: true, result, modelo: ctx.ai.name }, 200, h);
      }

      // --- notificaciones push ---
      case 'GET /v1/push/key':
        return json({ ok: true, publicKey: (await ctx.store.vapid()).publicKey }, 200, h);

      case 'POST /v1/push/subscribe': {
        const body = (await req.json().catch(() => null)) as { device?: string; subscription?: PushSubscriptionJSON } | null;
        const device = validDevice(body?.device);
        const sub = body?.subscription;
        if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) throw new HttpError(400, 'Suscripción no válida.');
        if (!allowedEndpoint(sub.endpoint)) throw new HttpError(400, 'Servicio de notificaciones no reconocido.');
        await ctx.store.subscribe(device, { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
        await ctx.store.setError(device, null);
        return json({ ok: true }, 200, h);
      }

      case 'POST /v1/push/unsubscribe': {
        const body = (await req.json().catch(() => null)) as { device?: string } | null;
        await ctx.store.unsubscribe(validDevice(body?.device));
        await ctx.store.schedule();
        return json({ ok: true }, 200, h);
      }

      case 'POST /v1/push/sync': {
        const body = (await req.json().catch(() => null)) as { device?: string; reminders?: unknown } | null;
        const device = validDevice(body?.device);
        const list = Array.isArray(body?.reminders) ? body!.reminders : null;
        if (!list) throw new HttpError(400, 'Falta la lista de recordatorios.');
        if (list.length > MAX_REMINDERS) throw new HttpError(413, `Como máximo ${MAX_REMINDERS} recordatorios.`);
        const clean: Reminder[] = list.map((r) => {
          const x = r as Partial<Reminder>;
          if (typeof x.id !== 'string' || !x.id || x.id.length > 80 || x.id.startsWith('prueba')) throw new HttpError(400, 'Recordatorio con identificador no válido.');
          if (typeof x.fireAt !== 'number' || !Number.isFinite(x.fireAt)) throw new HttpError(400, 'Recordatorio con hora no válida.');
          if (typeof x.url !== 'string' || !/^\.?\/?#\//.test(x.url)) throw new HttpError(400, 'Recordatorio con enlace no válido.');
          return { id: x.id, fireAt: Math.round(x.fireAt), title: String(x.title ?? 'LIFE OS').slice(0, 120), body: String(x.body ?? '').slice(0, 300), url: x.url.slice(0, 200) };
        });
        const pending = await ctx.store.syncReminders(device, clean);
        await ctx.store.schedule();
        return json({ ok: true, pendientes: pending }, 200, h);
      }

      case 'GET /v1/push/status':
        return json({ ok: true, ...(await ctx.store.status(validDevice(url.searchParams.get('device') ?? undefined))) }, 200, h);

      case 'POST /v1/push/test': {
        const body = (await req.json().catch(() => null)) as { device?: string; delaySec?: number } | null;
        const device = validDevice(body?.device);
        const st = await ctx.store.status(device);
        if (!st.subscribed) throw new HttpError(409, 'Este dispositivo no tiene las notificaciones activadas en el servidor.');
        const delay = Math.max(0, Math.min(600, Math.round(body?.delaySec ?? 0)));
        const fireAt = now.getTime() + delay * 1000;
        await ctx.store.addTest(device, { id: `prueba-${fireAt}`, fireAt, title: 'LIFE OS · prueba', body: 'Las notificaciones funcionan. Así te llegarán los recordatorios de tus tareas.', url: './#/ajustes' });
        await ctx.store.schedule();
        return json({ ok: true, fireAt }, 200, h);
      }

      case 'GET /v1/inbox':
        return json({ ok: true, items: await ctx.store.list() }, 200, h);

      case 'POST /v1/inbox/ack': {
        const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
        const ids = Array.isArray(body?.ids) ? body!.ids.filter((x): x is string => typeof x === 'string').slice(0, 500) : [];
        return json({ ok: true, borrados: await ctx.store.ack(ids) }, 200, h);
      }
    }
    throw new HttpError(404, 'Ruta no encontrada.');
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof HttpError ? e.message : 'Error interno del servidor.';
    if (!(e instanceof HttpError)) console.error(e);
    return json({ ok: false, error: message, mensaje: `✗ ${message}` }, status, h);
  }
}
