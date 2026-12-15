/**
 * Cliente del servidor de LIFE OS (Cloudflare Worker).
 * La dirección y la llave se guardan SOLO en este dispositivo (localStorage) y
 * nunca se incluyen en las copias de seguridad ni en el código público.
 */

export interface ServerConfig {
  url: string;
  token: string;
}

const KEY = 'lifeos-server';
export const DEFAULT_SERVER_URL = 'https://life-os-api.mariogarciamoran6.workers.dev';

export function getServer(): ServerConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as ServerConfig;
    return c.url && c.token ? c : null;
  } catch {
    return null;
  }
}

export function setServer(c: ServerConfig | null) {
  if (!c) localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify({ url: c.url.replace(/\/+$/, ''), token: c.token.trim() }));
  window.dispatchEvent(new Event('lifeos-server'));
}

/** Llave aleatoria de 32 bytes (hex) generada en el propio dispositivo. */
export function generateToken(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

interface CallOpts {
  method?: 'GET' | 'POST';
  body?: BodyInit;
  json?: unknown;
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function api<T = Record<string, unknown>>(path: string, opts: CallOpts = {}, cfg = getServer()): Promise<T> {
  if (!cfg) throw new ApiError('El servidor no está configurado. Ve a Ajustes → Captura rápida y diario.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ApiError('Sin conexión a internet.');
  const retries = opts.retries ?? (opts.method === 'POST' ? 1 : 2);
  let last: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20000);
    try {
      const headers: Record<string, string> = { Authorization: `Bearer ${cfg.token}`, ...(opts.headers ?? {}) };
      let body = opts.body;
      if (opts.json !== undefined) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(opts.json);
      }
      const res = await fetch(`${cfg.url}${path}`, { method: opts.method ?? 'GET', headers, body, signal: ctrl.signal });
      const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
      if (!res.ok || data.ok === false) {
        const err = new ApiError(data.error || `Error del servidor (${res.status}).`, res.status);
        // Solo se reintentan errores temporales (5xx salvo 501/503 de configuración).
        if (res.status >= 500 && res.status !== 503 && res.status !== 501 && attempt < retries) {
          last = err;
          await sleep(800 * (attempt + 1));
          continue;
        }
        throw err;
      }
      return data;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      last = (e as Error).name === 'AbortError' ? new ApiError('El servidor ha tardado demasiado en responder.') : new ApiError('No se ha podido conectar con el servidor.');
      if (attempt < retries) await sleep(800 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw last instanceof Error ? last : new ApiError('Error de conexión.');
}

export interface InboxItem {
  id: string;
  kind: 'captura' | 'diario';
  text: string;
  source: string;
  receivedAt: string;
}

export const ping = (cfg?: ServerConfig) => api<{ ok: boolean; ia?: boolean }>('/v1/ping', { retries: 0, timeoutMs: 10000 }, cfg ?? getServer());
export const fetchInbox = () => api<{ items: InboxItem[] }>('/v1/inbox');
export const ackInbox = (ids: string[]) => api<{ borrados: number }>('/v1/inbox/ack', { method: 'POST', json: { ids } });

export async function transcribe(blob: Blob): Promise<string> {
  const r = await api<{ text: string }>('/v1/transcribe', { method: 'POST', body: blob, headers: { 'Content-Type': blob.type || 'audio/mp4' }, timeoutMs: 180000, retries: 1 });
  return r.text;
}

export const analyzeRemote = (transcript: string, context: unknown) =>
  api<{ analysis: unknown; modelo?: string }>('/v1/analyze', { method: 'POST', json: { transcript, context }, timeoutMs: 120000 });

export const askRemote = (question: string, data: string) => api<{ answer: string; modelo?: string }>('/v1/ask', { method: 'POST', json: { question, data }, timeoutMs: 90000 });
