/**
 * Notificaciones de LIFE OS.
 * - Confirmaciones al crear (la app está abierta): notificación local del sistema mediante el service worker.
 * - Recordatorios con la app CERRADA: Web Push. La app envía a tu servidor (Cloudflare) la lista de avisos
 *   y el servidor los entrega a su hora a través del servicio push de Apple/Google/Mozilla.
 *   En iPhone requiere iOS 16.4+ y LIFE OS añadida a la pantalla de inicio.
 */
import { db } from '../db/db';
import { getSetting, setSetting } from '../db/repo';
import type { PillarId, Task } from '../db/types';
import { api, getServer } from './api';
import { PILLAR_MAP } from './pillars';

export interface NotifyPrefs {
  enabled: boolean;
  defaultLead: number; // minutos
  onGoal: boolean;
  onTask: boolean;
  /** 'detalle' = el aviso incluye el título de la tarea; 'generico' = sin texto de la tarea */
  privacy: 'detalle' | 'generico';
}

export const DEFAULT_PREFS: NotifyPrefs = { enabled: false, defaultLead: 15, onGoal: true, onTask: true, privacy: 'detalle' };

export async function getPrefs(): Promise<NotifyPrefs> {
  return { ...DEFAULT_PREFS, ...(await getSetting<Partial<NotifyPrefs>>('notifications', {})) };
}
export async function setPrefs(p: Partial<NotifyPrefs>) {
  await setSetting('notifications', { ...(await getPrefs()), ...p });
}

export function deviceId(): string {
  let id = localStorage.getItem('lifeos-device');
  if (!id) {
    id = crypto.randomUUID().toLowerCase();
    localStorage.setItem('lifeos-device', id);
  }
  return id;
}

export type Support = 'ok' | 'no-api' | 'ios-not-installed' | 'insecure';

export function support(): Support {
  if (typeof window === 'undefined') return 'no-api';
  if (!window.isSecureContext) return 'insecure';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return 'ios-not-installed';
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return 'no-api';
  return 'ok';
}

export function permission(): NotificationPermission | 'unsupported' {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? (await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]));
}

/** Notificación local inmediata (solo si la persona la tiene activada y concedida). Devuelve si se mostró. */
export async function showLocal(title: string, body: string, url: string, tag?: string): Promise<boolean> {
  if (permission() !== 'granted') return false;
  const reg = await registration();
  if (!reg) return false;
  await reg.showNotification(title, { body, tag, icon: './pwa-192.png', badge: './pwa-192.png', data: { url } });
  return true;
}

/** Se llama SOLO después de guardar correctamente. */
export async function notifyCreated(kind: 'goal' | 'task', title: string, pillar: PillarId, url: string): Promise<boolean> {
  try {
    const p = await getPrefs();
    if (!p.enabled || (kind === 'goal' ? !p.onGoal : !p.onTask)) return false;
    const pn = PILLAR_MAP[pillar].name;
    return await showLocal(kind === 'goal' ? 'Nuevo objetivo' : 'Nueva tarea', kind === 'goal' ? `Nuevo objetivo añadido correctamente a ${pn}: ${title}` : `Nueva tarea añadida: ${title}`, `./#${url}`, `creado-${url}`);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Activar / desactivar (suscripción Web Push)
// ---------------------------------------------------------------------------

function keyToBytes(b64: string): Uint8Array {
  const p = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  return Uint8Array.from(atob(p), (c) => c.charCodeAt(0));
}

/** Debe llamarse desde un toque del usuario (requisito de Safari). */
export async function enableNotifications(): Promise<{ ok: boolean; message: string; push: boolean }> {
  const s = support();
  if (s === 'ios-not-installed') return { ok: false, push: false, message: 'En iPhone, las notificaciones solo funcionan con LIFE OS añadida a la pantalla de inicio. Ábrela desde su icono y actívalas allí.' };
  if (s !== 'ok') return { ok: false, push: false, message: 'Este navegador no admite notificaciones push.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, push: false, message: perm === 'denied' ? 'Has denegado el permiso. Actívalo en Ajustes del iPhone → Notificaciones → LIFE OS.' : 'No se ha concedido el permiso.' };
  await setPrefs({ enabled: true });
  if (!getServer()) return { ok: true, push: false, message: 'Notificaciones activadas en este dispositivo. Para recibir recordatorios con la app cerrada, configura el servidor en «Captura rápida y diario».' };
  try {
    const reg = await registration();
    if (!reg) throw new Error('el service worker no está activo; recarga la app');
    const { publicKey } = await api<{ publicKey: string }>('/v1/push/key');
    let sub = await reg.pushManager.getSubscription();
    const current = sub?.options?.applicationServerKey ? btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : null;
    if (sub && current && current !== publicKey) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) as unknown as BufferSource });
    await api('/v1/push/subscribe', { method: 'POST', json: { device: deviceId(), subscription: sub.toJSON() } });
    localStorage.removeItem('lifeos-reminders-hash');
    await syncReminders(true);
    return { ok: true, push: true, message: 'Notificaciones y recordatorios activados.' };
  } catch (e) {
    return { ok: true, push: false, message: `Notificaciones locales activadas, pero no se han podido activar los recordatorios con la app cerrada: ${(e as Error).message}` };
  }
}

export async function disableNotifications() {
  await setPrefs({ enabled: false });
  try {
    const reg = await registration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch {
    /* sin suscripción */
  }
  if (getServer()) await api('/v1/push/unsubscribe', { method: 'POST', json: { device: deviceId() } }).catch(() => {});
  localStorage.removeItem('lifeos-reminders-hash');
}

// ---------------------------------------------------------------------------
// Recordatorios
// ---------------------------------------------------------------------------

export interface ReminderOut {
  id: string;
  fireAt: number;
  title: string;
  body: string;
  url: string;
}

const fmtLead = (m: number) => (m >= 1440 && m % 1440 === 0 ? (m === 1440 ? '1 día' : `${m / 1440} días`) : m >= 60 && m % 60 === 0 ? (m === 60 ? '1 hora' : `${m / 60} horas`) : `${m} minutos`);

/** Hora local de la tarea → instante absoluto (el navegador aplica la zona horaria y el horario de verano). */
export function taskInstant(date: string, time: string, minusMinutes = 0): number {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  // restar en hora local: «1 día antes» es a la misma hora del día anterior aunque cambie el horario de verano
  return new Date(y, mo - 1, d, h, mi - minusMinutes, 0, 0).getTime();
}

export function computeReminders(tasks: Task[], prefs: Pick<NotifyPrefs, 'defaultLead' | 'privacy'>, now = Date.now()): ReminderOut[] {
  const out: ReminderOut[] = [];
  const horizon = now + 62 * 864e5;
  for (const t of tasks) {
    if (t.done || !t.date || !t.time || t.reminder === null || t.demo) continue;
    const at = taskInstant(t.date, t.time);
    if (!Number.isFinite(at) || at <= now || at > horizon) continue;
    const lead = t.reminder ?? prefs.defaultLead;
    let fireAt = taskInstant(t.date, t.time, lead);
    let leadTxt = fmtLead(lead);
    if (fireAt < now) {
      // ya ha pasado el momento del aviso pero la tarea sigue en el futuro: avisar enseguida con el tiempo real
      fireAt = now + 5000;
      leadTxt = fmtLead(Math.max(1, Math.round((at - now) / 60000)));
    }
    out.push({
      id: t.id,
      fireAt,
      title: 'LIFE OS · recordatorio',
      body: prefs.privacy === 'generico' ? `Tienes una tarea pendiente dentro de ${leadTxt}.` : `Tienes una tarea pendiente dentro de ${leadTxt}: ${t.title}`,
      url: `./#/tarea/${t.id}`,
    });
  }
  return out.sort((a, b) => a.fireAt - b.fireAt).slice(0, 500);
}

export interface SyncState {
  ok: boolean;
  at: number;
  count: number;
  error?: string;
}

let running: Promise<SyncState | null> | null = null;

/** Envía al servidor la lista completa de avisos (sustituye a la anterior: sin duplicados, cancela lo que ya no existe). */
export function syncReminders(force = false): Promise<SyncState | null> {
  running ??= (async () => {
    try {
      const prefs = await getPrefs();
      if (!prefs.enabled || !getServer() || permission() !== 'granted') return null;
      const tasks = await db.tasks.toArray();
      // la lista se recalcula con «ahora», pero el hash ignora los avisos inmediatos para no reenviar sin cambios
      const list = computeReminders(tasks, prefs);
      const hash = JSON.stringify(list.map((r) => [r.id, Math.round(r.fireAt / 60000), r.body]));
      if (!force && localStorage.getItem('lifeos-reminders-hash') === hash) return null;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const st: SyncState = { ok: false, at: Date.now(), count: list.length, error: 'Sin conexión: los cambios en los avisos se enviarán al recuperar la conexión.' };
        localStorage.setItem('lifeos-reminders-state', JSON.stringify(st));
        return st;
      }
      await api('/v1/push/sync', { method: 'POST', json: { device: deviceId(), reminders: list } });
      localStorage.setItem('lifeos-reminders-hash', hash);
      const st: SyncState = { ok: true, at: Date.now(), count: list.length };
      localStorage.setItem('lifeos-reminders-state', JSON.stringify(st));
      window.dispatchEvent(new Event('lifeos-reminders'));
      return st;
    } catch (e) {
      const st: SyncState = { ok: false, at: Date.now(), count: 0, error: (e as Error).message };
      localStorage.setItem('lifeos-reminders-state', JSON.stringify(st));
      window.dispatchEvent(new Event('lifeos-reminders'));
      return st;
    } finally {
      running = null;
    }
  })();
  return running;
}

export function lastSync(): SyncState | null {
  try {
    return JSON.parse(localStorage.getItem('lifeos-reminders-state') ?? 'null');
  } catch {
    return null;
  }
}

export const sendTest = (delaySec: number) => api<{ fireAt: number }>('/v1/push/test', { method: 'POST', json: { device: deviceId(), delaySec } });
export const serverStatus = () => api<{ subscribed: boolean; pending: number; next: number | null; lastError: string | null; lastSent: number | null }>(`/v1/push/status?device=${deviceId()}`, { retries: 0 });
