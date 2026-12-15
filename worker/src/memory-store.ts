/** Almacén en memoria (pruebas y servidor local de desarrollo). */
import type { InboxItem, Store } from './handler';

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
