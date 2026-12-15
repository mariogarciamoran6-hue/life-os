import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { db } from '../db/db';
import { setSetting } from '../db/repo';
import { DEFAULT_WEIGHTS, type IndexWeights } from '../lib/metrics';

export interface AppSettings {
  name: string;
  theme: 'dark' | 'light' | 'system';
  mainGoalId: string;
  weights: IndexWeights;
  onboarded: boolean;
}

const DEFAULTS: AppSettings = { name: '', theme: 'dark', mainGoalId: '', weights: DEFAULT_WEIGHTS, onboarded: false };

export function useSettings(): AppSettings & { loaded: boolean; set: <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => Promise<void> } {
  const rows = useLiveQuery(() => db.settings.toArray(), []);
  const map = Object.fromEntries((rows ?? []).map((r) => [r.key, r.value])) as Partial<AppSettings>;
  const s: AppSettings = {
    ...DEFAULTS,
    ...map,
    weights: { ...DEFAULT_WEIGHTS, ...(map.weights ?? {}), pillars: { ...DEFAULT_WEIGHTS.pillars, ...(map.weights?.pillars ?? {}) } },
  };
  return { ...s, loaded: rows !== undefined, set: (k, v) => setSetting(k, v) };
}

/** Aplica el tema (oscuro por defecto) y lo recuerda en localStorage para evitar parpadeos. */
export function useApplyTheme(theme: AppSettings['theme']) {
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0d0f14' : '#f5f7fa'));
      try {
        localStorage.setItem('lifeos-theme', dark ? 'dark' : 'light');
      } catch {
        /* sin almacenamiento local: no pasa nada */
      }
    };
    apply();
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}
