import { DurableObject } from 'cloudflare:workers';
import { WorkersAI, type WorkersAIBinding } from './ai';
import { handle, type InboxItem, type Store } from './handler';
import { generateVapidKeys, type PushSubscriptionJSON, type VapidKeys } from './push';
import { deliverDue, type DeviceStatus, type DueReminder, type PushStore, type Reminder } from './reminders';

export interface Env {
  LIFEOS_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
  TRANSCRIBE_MODEL?: string;
  ANALYSIS_MODEL?: string;
  AI?: WorkersAIBinding;
  INBOX: DurableObjectNamespace<Inbox>;
}

/**
 * Bandeja de entrada temporal (SQLite dentro de un Durable Object).
 * Solo guarda las capturas hasta que la app las descarga y confirma; después se borran.
 * Los audios NO se guardan: se transcriben en memoria y se descartan.
 */
export class Inbox extends DurableObject<Env> implements Store, PushStore {
  private sql: SqlStorage;

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, source TEXT NOT NULL, received_at TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS counters (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL)`);
    // ids ya recibidos (30 días) para que un reintento tardío no duplique aunque ya se haya entregado
    this.sql.exec(`CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at TEXT NOT NULL)`);
    // notificaciones: claves VAPID propias (generadas aquí, nunca salen del servidor salvo la pública),
    // suscripciones por dispositivo y recordatorios programados
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS subs (device TEXT PRIMARY KEY, sub TEXT NOT NULL, error TEXT, updated INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reminders (device TEXT NOT NULL, id TEXT NOT NULL, fire_at INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL, sent_at INTEGER, PRIMARY KEY (device, id))`);
  }

  // ---------------- notificaciones ----------------

  async vapid(): Promise<VapidKeys> {
    const row = this.sql.exec("SELECT v FROM kv WHERE k = 'vapid'").toArray()[0] as { v: string } | undefined;
    if (row) return JSON.parse(row.v) as VapidKeys;
    const keys = await generateVapidKeys();
    this.sql.exec("INSERT OR IGNORE INTO kv (k, v) VALUES ('vapid', ?)", JSON.stringify(keys));
    return JSON.parse((this.sql.exec("SELECT v FROM kv WHERE k = 'vapid'").one() as { v: string }).v) as VapidKeys;
  }

  async subscribe(device: string, sub: PushSubscriptionJSON): Promise<void> {
    this.sql.exec('INSERT INTO subs (device, sub, error, updated) VALUES (?, ?, NULL, ?) ON CONFLICT(device) DO UPDATE SET sub = excluded.sub, error = NULL, updated = excluded.updated', device, JSON.stringify(sub), Date.now());
  }

  async unsubscribe(device: string): Promise<void> {
    this.sql.exec('DELETE FROM subs WHERE device = ?', device);
    this.sql.exec('DELETE FROM reminders WHERE device = ?', device);
  }

  async syncReminders(device: string, list: Reminder[]): Promise<number> {
    const ids = new Set(list.map((r) => r.id));
    const existing = this.sql.exec('SELECT id, fire_at, sent_at FROM reminders WHERE device = ?', device).toArray() as { id: string; fire_at: number; sent_at: number | null }[];
    for (const e of existing) if (!ids.has(e.id) && !e.id.startsWith('prueba')) this.sql.exec('DELETE FROM reminders WHERE device = ? AND id = ?', device, e.id);
    const prev = new Map(existing.map((e) => [e.id, e]));
    for (const r of list) {
      const p = prev.get(r.id);
      // si la hora no cambia, se conserva «enviado» para no repetir el aviso
      const sent = p && p.fire_at === r.fireAt ? p.sent_at : null;
      this.sql.exec('INSERT OR REPLACE INTO reminders (device, id, fire_at, title, body, url, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)', device, r.id, r.fireAt, r.title, r.body, r.url, sent);
    }
    // limpieza: enviados hace más de 2 días
    this.sql.exec('DELETE FROM reminders WHERE sent_at IS NOT NULL AND sent_at < ?', Date.now() - 2 * 864e5);
    return (this.sql.exec('SELECT COUNT(*) AS n FROM reminders WHERE device = ? AND sent_at IS NULL', device).one() as { n: number }).n;
  }

  async addTest(device: string, r: Reminder): Promise<void> {
    this.sql.exec('INSERT OR REPLACE INTO reminders (device, id, fire_at, title, body, url, sent_at) VALUES (?, ?, ?, ?, ?, ?, NULL)', device, r.id, r.fireAt, r.title, r.body, r.url);
  }

  async due(now: number): Promise<DueReminder[]> {
    const rows = this.sql
      .exec('SELECT r.device, r.id, r.fire_at, r.title, r.body, r.url, s.sub FROM reminders r JOIN subs s ON s.device = r.device WHERE r.sent_at IS NULL AND r.fire_at <= ? ORDER BY r.fire_at LIMIT 100', now)
      .toArray() as { device: string; id: string; fire_at: number; title: string; body: string; url: string; sub: string }[];
    return rows.map((r) => ({ device: r.device, id: r.id, fireAt: r.fire_at, title: r.title, body: r.body, url: r.url, sub: JSON.parse(r.sub) as PushSubscriptionJSON }));
  }

  async markSent(device: string, id: string, fireAt: number, now: number): Promise<void> {
    this.sql.exec('UPDATE reminders SET sent_at = ? WHERE device = ? AND id = ? AND fire_at = ?', now, device, id, fireAt);
  }

  async setError(device: string, error: string | null): Promise<void> {
    this.sql.exec('UPDATE subs SET error = ? WHERE device = ?', error, device);
  }

  async status(device: string): Promise<DeviceStatus> {
    const sub = this.sql.exec('SELECT error FROM subs WHERE device = ?', device).toArray()[0] as { error: string | null } | undefined;
    const p = this.sql.exec('SELECT COUNT(*) AS n, MIN(fire_at) AS next FROM reminders WHERE device = ? AND sent_at IS NULL', device).one() as { n: number; next: number | null };
    const last = this.sql.exec('SELECT MAX(sent_at) AS t FROM reminders WHERE device = ?', device).one() as { t: number | null };
    return { subscribed: !!sub, pending: p.n, next: p.next, lastError: sub?.error ?? null, lastSent: last.t };
  }

  async schedule(): Promise<void> {
    const r = this.sql.exec('SELECT MIN(r.fire_at) AS t FROM reminders r JOIN subs s ON s.device = r.device WHERE r.sent_at IS NULL').one() as { t: number | null };
    if (r.t === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(Date.now() + 500, r.t));
  }

  /** Se ejecuta a la hora del recordatorio más próximo, aunque la app esté cerrada. */
  async alarm(): Promise<void> {
    await deliverDue(this, Date.now());
    await this.schedule();
  }

  async put(item: InboxItem): Promise<'nuevo' | 'duplicado'> {
    const exists = this.sql.exec('SELECT 1 FROM seen WHERE id = ?', item.id).toArray().length > 0;
    if (exists) return 'duplicado';
    this.sql.exec('INSERT INTO inbox (id, kind, text, source, received_at) VALUES (?, ?, ?, ?, ?)', item.id, item.kind, item.text, item.source, item.receivedAt);
    this.sql.exec('INSERT INTO seen (id, at) VALUES (?, ?)', item.id, item.receivedAt);
    this.sql.exec('DELETE FROM seen WHERE at < ?', new Date(Date.now() - 30 * 864e5).toISOString());
    return 'nuevo';
  }

  async list(): Promise<InboxItem[]> {
    return this.sql
      .exec('SELECT id, kind, text, source, received_at AS receivedAt FROM inbox ORDER BY received_at ASC LIMIT 500')
      .toArray() as unknown as InboxItem[];
  }

  async ack(ids: string[]): Promise<number> {
    let n = 0;
    for (const id of ids) n += this.sql.exec('DELETE FROM inbox WHERE id = ?', id).rowsWritten;
    return n;
  }

  async hit(bucket: string): Promise<number> {
    this.sql.exec('INSERT INTO counters (bucket, n) VALUES (?, 1) ON CONFLICT(bucket) DO UPDATE SET n = n + 1', bucket);
    // limpieza de contadores antiguos (más de 7 días)
    const old = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    this.sql.exec("DELETE FROM counters WHERE (bucket LIKE 'req:%' OR bucket LIKE 'ai:%') AND substr(bucket, instr(bucket, ':') + 1) < ?", old);
    return (this.sql.exec('SELECT n FROM counters WHERE bucket = ?', bucket).one() as { n: number }).n;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const stub = env.INBOX.get(env.INBOX.idFromName('main'));
    return handle(req, {
      token: env.LIFEOS_TOKEN,
      allowedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      store: stub as unknown as Store & PushStore,
      ai: env.AI ? new WorkersAI(env.AI, env.TRANSCRIBE_MODEL ?? '@cf/openai/whisper-large-v3-turbo', env.ANALYSIS_MODEL ?? '@cf/meta/llama-3.3-70b-instruct-fp8-fast') : null,
    });
  },
} satisfies ExportedHandler<Env>;
