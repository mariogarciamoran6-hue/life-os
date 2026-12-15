import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { syncReminders } from '../lib/notify';

/** Mantiene los recordatorios del servidor sincronizados con las tareas reales. */
export function useReminderSync() {
  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const prefs = useLiveQuery(() => db.settings.get('notifications'), []);
  useEffect(() => {
    if (!tasks) return;
    const t = setTimeout(() => void syncReminders(), 1200);
    return () => clearTimeout(t);
  }, [tasks, prefs]);
  useEffect(() => {
    const again = () => void syncReminders();
    const vis = () => document.visibilityState === 'visible' && again();
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', vis);
    // si la app sigue abierta, recalcular cada 10 min (avisos inmediatos, cambio de zona horaria…)
    const iv = setInterval(again, 10 * 60 * 1000);
    // abrir la tarea cuando el service worker lo pide
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'lifeos-open' && typeof e.data.url === 'string') window.location.href = e.data.url;
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', vis);
      clearInterval(iv);
      navigator.serviceWorker?.removeEventListener('message', onMsg);
    };
  }, []);
}
