/** Recordatorios programados: almacenamiento abstracto y envío de los que vencen. */
import { sendPush, type PushSubscriptionJSON, type VapidKeys } from './push';

export interface Reminder {
  id: string; // id de la tarea (o 'prueba')
  fireAt: number; // epoch ms (hora absoluta: la app la calcula con su zona horaria)
  title: string;
  body: string;
  url: string;
}

export interface DueReminder extends Reminder {
  device: string;
  sub: PushSubscriptionJSON;
}

export interface DeviceStatus {
  subscribed: boolean;
  pending: number;
  next: number | null;
  lastError: string | null;
  lastSent: number | null;
}

export interface PushStore {
  vapid(): Promise<VapidKeys>;
  subscribe(device: string, sub: PushSubscriptionJSON): Promise<void>;
  unsubscribe(device: string): Promise<void>;
  syncReminders(device: string, list: Reminder[]): Promise<number>;
  /** recordatorio de prueba (no lo borra la sincronización) */
  addTest(device: string, r: Reminder): Promise<void>;
  due(now: number): Promise<DueReminder[]>;
  markSent(device: string, id: string, fireAt: number, now: number): Promise<void>;
  setError(device: string, error: string | null): Promise<void>;
  status(device: string): Promise<DeviceStatus>;
  /** programa la próxima alarma (Durable Object) para el recordatorio más próximo */
  schedule(): Promise<void>;
}

export const SUBJECT = 'https://mariogarciamoran6-hue.github.io/life-os/';
export const MAX_REMINDERS = 500;

/** Envía los recordatorios vencidos. Cada uno se marca como enviado aunque falle, para no repetirlo en bucle. */
export async function deliverDue(store: PushStore, now: number, fetcher: typeof fetch = fetch): Promise<{ sent: number; failed: number }> {
  const due = await store.due(now);
  if (!due.length) return { sent: 0, failed: 0 };
  const keys = await store.vapid();
  let sent = 0;
  let failed = 0;
  for (const r of due) {
    // demasiado tarde (más de 6 h): no tiene sentido avisar
    if (now - r.fireAt > 6 * 3600e3) {
      await store.markSent(r.device, r.id, r.fireAt, now);
      continue;
    }
    try {
      const res = await sendPush(r.sub, { title: r.title, body: r.body, url: r.url, tag: `tarea-${r.id}` }, keys, SUBJECT, fetcher);
      if (res.ok) {
        sent++;
        await store.setError(r.device, null);
      } else {
        failed++;
        await store.setError(r.device, res.gone ? 'El iPhone ha retirado el permiso o la suscripción ha caducado. Vuelve a activar las notificaciones.' : `El servicio de notificaciones respondió ${res.status}.`);
        if (res.gone) await store.unsubscribe(r.device);
      }
    } catch (e) {
      failed++;
      await store.setError(r.device, `No se pudo enviar: ${(e as Error).message}`);
    }
    await store.markSent(r.device, r.id, r.fireAt, now);
  }
  return { sent, failed };
}
