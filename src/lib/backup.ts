import { disableNotifications } from './notify';
import { db, DATA_TABLES, type DataTable } from '../db/db';
import { now, uid } from '../db/repo';
import type { Snapshot } from '../db/types';

export const BACKUP_FORMAT = 'lifeos-backup';
export const BACKUP_VERSION = 1;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tables: Partial<Record<DataTable, unknown[]>>;
}

export async function buildBackup(): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  await db.transaction('r', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) tables[t] = await db.table(t).toArray();
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now(), tables };
}

export class BackupError extends Error {}

/** Valida y normaliza un fichero de copia. Lanza BackupError con un mensaje legible. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('El archivo no es un JSON válido.');
  }
  if (!data || typeof data !== 'object') throw new BackupError('El archivo está vacío o no tiene el formato esperado.');
  const b = data as Partial<BackupFile>;
  if (b.format !== BACKUP_FORMAT) throw new BackupError('Este archivo no es una copia de seguridad de LIFE OS.');
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION)
    throw new BackupError('La copia procede de una versión más reciente de LIFE OS. Actualiza la app antes de importarla.');
  if (!b.tables || typeof b.tables !== 'object') throw new BackupError('La copia no contiene datos.');
  const tables: BackupFile['tables'] = {};
  for (const t of DATA_TABLES) {
    const rows = (b.tables as Record<string, unknown>)[t];
    if (rows === undefined) continue;
    if (!Array.isArray(rows)) throw new BackupError(`La tabla «${t}» está dañada.`);
    const key = t === 'settings' ? 'key' : 'id';
    for (const r of rows) {
      if (!r || typeof r !== 'object' || typeof (r as Record<string, unknown>)[key] !== 'string')
        throw new BackupError(`Hay registros sin identificador en «${t}». La copia parece dañada.`);
    }
    tables[t] = rows;
  }
  return { format: BACKUP_FORMAT, version: b.version, exportedAt: String(b.exportedAt ?? ''), tables };
}

export function countRows(b: BackupFile): number {
  return Object.values(b.tables).reduce((a, r) => a + (r?.length ?? 0), 0);
}

/**
 * Restaura una copia.
 * - replace: borra todo y deja exactamente lo que hay en la copia.
 * - merge: añade/actualiza por identificador (sin duplicados); no borra nada.
 * Antes de restaurar se guarda automáticamente una instantánea del estado actual.
 */
export async function restoreBackup(b: BackupFile, mode: 'replace' | 'merge'): Promise<void> {
  await createSnapshot('antes-de-importar');
  await db.transaction('rw', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) {
      const rows = b.tables[t];
      if (mode === 'replace') await db.table(t).clear();
      if (rows?.length) await db.table(t).bulkPut(rows);
    }
  });
}

export async function wipeAll(): Promise<void> {
  // cancelar en el servidor los recordatorios de este dispositivo antes de borrar
  await disableNotifications().catch(() => {});
  await db.transaction('rw', [...DATA_TABLES.map((t) => db.table(t)), db.snapshots, db.audio], async () => {
    for (const t of DATA_TABLES) await db.table(t).clear();
    await db.snapshots.clear();
    await db.audio.clear();
  });
  try {
    localStorage.removeItem('lifeos-server');
    localStorage.removeItem('lifeos-reminders-hash');
    localStorage.removeItem('lifeos-reminders-state');
  } catch {
    /* sin almacenamiento local */
  }
}

// ------------- Instantáneas automáticas (copias internas) -------------

const MAX_SNAPSHOTS = 10;

export async function createSnapshot(reason: Snapshot['reason']): Promise<Snapshot | null> {
  const backup = await buildBackup();
  if (countRows(backup) === 0) return null; // nada que guardar
  const data = JSON.stringify(backup);
  const snap: Snapshot = { id: uid(), createdAt: now(), reason, size: data.length, data };
  await db.snapshots.put(snap);
  const all = await db.snapshots.orderBy('createdAt').primaryKeys();
  if (all.length > MAX_SNAPSHOTS) await db.snapshots.bulkDelete(all.slice(0, all.length - MAX_SNAPSHOTS));
  return snap;
}

/** Crea como mucho una instantánea automática al día. */
export async function autoSnapshot(): Promise<void> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const lastAuto = (await db.snapshots.toArray()).filter((s) => s.reason === 'auto').sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (lastAuto && lastAuto.createdAt.slice(0, 10) === todayStr) return;
  await createSnapshot('auto');
}

export function downloadJSON(obj: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function backupFilename(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `lifeos-copia-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
}

/** Comparte el archivo (útil en iOS: "Guardar en Archivos") o lo descarga. */
export async function shareOrDownload(obj: unknown, filename: string): Promise<'shared' | 'downloaded'> {
  const json = JSON.stringify(obj, null, 2);
  const file = new File([json], filename, { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare?.({ files: [file] }) && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ files: [file], title: 'Copia de LIFE OS' });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
    }
  }
  downloadJSON(obj, filename);
  return 'downloaded';
}
