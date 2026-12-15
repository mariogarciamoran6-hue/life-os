import { DurableObject } from 'cloudflare:workers';
import { WorkersAI, type WorkersAIBinding } from './ai';
import { handle, type InboxItem, type Store } from './handler';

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
export class Inbox extends DurableObject<Env> implements Store {
  private sql: SqlStorage;

  constructor(state: DurableObjectState, env: Env) {
    super(state, env);
    this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS inbox (id TEXT PRIMARY KEY, kind TEXT NOT NULL, text TEXT NOT NULL, source TEXT NOT NULL, received_at TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS counters (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL)`);
    // ids ya recibidos (30 días) para que un reintento tardío no duplique aunque ya se haya entregado
    this.sql.exec(`CREATE TABLE IF NOT EXISTS seen (id TEXT PRIMARY KEY, at TEXT NOT NULL)`);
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
      store: stub as unknown as Store,
      ai: env.AI ? new WorkersAI(env.AI, env.TRANSCRIBE_MODEL ?? '@cf/openai/whisper-large-v3-turbo', env.ANALYSIS_MODEL ?? '@cf/meta/llama-3.3-70b-instruct-fp8-fast') : null,
    });
  },
} satisfies ExportedHandler<Env>;
