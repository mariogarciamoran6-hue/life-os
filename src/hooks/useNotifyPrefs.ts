import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { DEFAULT_PREFS, type NotifyPrefs } from '../lib/notify';

export function useNotifyPrefs(): NotifyPrefs {
  const row = useLiveQuery(() => db.settings.get('notifications'), []);
  return { ...DEFAULT_PREFS, ...((row?.value as Partial<NotifyPrefs>) ?? {}) };
}
