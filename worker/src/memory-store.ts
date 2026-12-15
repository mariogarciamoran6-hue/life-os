/** Almacén en memoria (pruebas y servidor local de desarrollo). */
import type { InboxItem, Store } from './handler';
import { generateVapidKeys, type PushSubscriptionJSON, type VapidKeys } from './push';
import type { DeviceStatus, DueReminder, Reminder } from './reminders';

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

  // --- notificaciones ---
  keys?: VapidKeys;
  subs = new Map<string, PushSubscriptionJSON>();
  reminders = new Map<string, Reminder & { device: string; sentAt: number | null }>();
  errors = new Map<string, string | null>();
  scheduled = 0;
  async vapid() {
    return (this.keys ??= await generateVapidKeys());
  }
  async subscribe(device: string, sub: PushSubscriptionJSON) {
    this.subs.set(device, sub);
  }
  async unsubscribe(device: string) {
    this.subs.delete(device);
    for (const [k, r] of this.reminders) if (r.device === device) this.reminders.delete(k);
  }
  async syncReminders(device: string, list: Reminder[]) {
    const keep = new Set(list.map((r) => `${device}|${r.id}`));
    for (const [k, r] of this.reminders) if (r.device === device && !keep.has(k) && !r.id.startsWith('prueba')) this.reminders.delete(k);
    for (const r of list) {
      const k = `${device}|${r.id}`;
      const prev = this.reminders.get(k);
      this.reminders.set(k, { ...r, device, sentAt: prev && prev.fireAt === r.fireAt ? prev.sentAt : null });
    }
    return [...this.reminders.values()].filter((r) => r.device === device && r.sentAt === null).length;
  }
  async addTest(device: string, r: Reminder) {
    this.reminders.set(`${device}|${r.id}`, { ...r, device, sentAt: null });
  }
  async due(now: number): Promise<DueReminder[]> {
    return [...this.reminders.values()].filter((r) => r.sentAt === null && r.fireAt <= now && this.subs.has(r.device)).map((r) => ({ ...r, sub: this.subs.get(r.device)! }));
  }
  async markSent(device: string, id: string, fireAt: number, now: number) {
    const r = this.reminders.get(`${device}|${id}`);
    if (r && r.fireAt === fireAt) r.sentAt = now;
  }
  async setError(device: string, error: string | null) {
    this.errors.set(device, error);
  }
  async status(device: string): Promise<DeviceStatus> {
    const mine = [...this.reminders.values()].filter((r) => r.device === device);
    const pending = mine.filter((r) => r.sentAt === null);
    const sent = mine.filter((r) => r.sentAt !== null).map((r) => r.sentAt!);
    return { subscribed: this.subs.has(device), pending: pending.length, next: pending.length ? Math.min(...pending.map((r) => r.fireAt)) : null, lastError: this.errors.get(device) ?? null, lastSent: sent.length ? Math.max(...sent) : null };
  }
  async schedule() {
    this.scheduled++;
  }
}
