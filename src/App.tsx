import { Component, useEffect, type ReactNode } from 'react';
import { createHashRouter, RouterProvider } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { EditorProvider } from './components/forms';
import { Layout } from './components/Layout';
import { Button, Empty, UIProvider } from './components/ui';
import { useApplyTheme, useSettings } from './hooks/useSettings';
import { autoSnapshot } from './lib/backup';
import { Dashboard } from './pages/Dashboard';
import { GoalDetail, GoalsPage } from './pages/Goals';
import { HabitsPage } from './pages/Habits';
import { PillarPage, PillarsIndex } from './pages/Pillar';
import { PlannerPage } from './pages/Planner';
import { ProjectDetail } from './pages/Projects';
import { ReviewEditor, ReviewsPage } from './pages/Reviews';
import { SettingsPage } from './pages/Settings';
import { StatsPage } from './pages/Stats';
import { DiaryEntryPage, DiaryNewPage, DiaryPage } from './pages/Diary';
import { EvolutionPage } from './pages/Evolution';
import { InboxPage } from './pages/Inbox';
import { ShortcutsPage } from './pages/Shortcuts';
import { useOnline } from './hooks/useOnline';
import { useReminderSync } from './hooks/useReminderSync';
import { useViewport } from './hooks/useViewport';
import { TaskPage } from './pages/TaskPage';
import { AssistantPage } from './pages/Assistant';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error(error);
  }
  render() {
    if (this.state.error)
      return (
        <div className="grid min-h-[100dvh] place-items-center bg-ink-900 p-6 text-ink-50">
          <div className="max-w-sm text-center">
            <h1 className="text-xl font-semibold">Algo ha fallado</h1>
            <p className="mt-2 text-sm text-ink-300">Tus datos siguen guardados en el dispositivo. Vuelve a cargar la app; si el problema continúa, exporta una copia desde Ajustes.</p>
            <p className="mt-3 break-words rounded-lg bg-white/5 p-2 text-left font-mono text-xs text-ink-400">{this.state.error.message}</p>
            <Button className="mt-4 w-full" onClick={() => (window.location.hash = '#/', window.location.reload())}>
              Recargar
            </Button>
          </div>
        </div>
      );
    return this.props.children;
  }
}

const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <Empty title="Página no encontrada" text="Vuelve al inicio desde el menú." />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'planificador', element: <PlannerPage /> },
      { path: 'objetivos', element: <GoalsPage /> },
      { path: 'objetivos/:id', element: <GoalDetail /> },
      { path: 'pilares', element: <PillarsIndex /> },
      { path: 'pilar/:id', element: <PillarPage /> },
      { path: 'proyectos/:id', element: <ProjectDetail /> },
      { path: 'habitos', element: <HabitsPage /> },
      { path: 'revisiones', element: <ReviewsPage /> },
      { path: 'revisiones/:type/:period', element: <ReviewEditor /> },
      { path: 'estadisticas', element: <StatsPage /> },
      { path: 'ajustes', element: <SettingsPage /> },
      { path: 'diario', element: <DiaryPage /> },
      { path: 'diario/nuevo', element: <DiaryNewPage /> },
      { path: 'diario/:id', element: <DiaryEntryPage /> },
      { path: 'evolucion', element: <EvolutionPage /> },
      { path: 'bandeja', element: <InboxPage /> },
      { path: 'atajos', element: <ShortcutsPage /> },
      { path: 'tarea/:id', element: <TaskPage /> },
      { path: 'asistente', element: <AssistantPage /> },
      { path: '*', element: <Empty title="Página no encontrada" /> },
    ],
  },
]);

function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // buscar actualizaciones cada hora mientras la app está abierta
      if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
    },
  });
  const online = useOnline();
  return (
    <>
      {needRefresh && (
        <div className="hide-on-kb fixed inset-x-3 z-40 mx-auto flex max-w-md animate-fadeUp items-center gap-3 rounded-2xl bg-ink-900 p-3 pl-4 text-sm text-white shadow-xl dark:bg-white dark:text-ink-900" style={{ bottom: 'calc(env(safe-area-inset-bottom) + 84px)' }}>
          <RefreshCw size={16} />
          <span className="flex-1">Hay una nueva versión de LIFE OS.</span>
          <Button size="sm" onClick={() => updateServiceWorker(true)}>
            Actualizar
          </Button>
        </div>
      )}
      {!online && (
        <div className="fixed left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-ink-700/90 px-3 py-1 text-xs text-white backdrop-blur" style={{ top: 'calc(env(safe-area-inset-top) + 6px)' }}>
          <WifiOff size={12} /> Sin conexión · todo sigue funcionando
        </div>
      )}
    </>
  );
}

function Shell() {
  const s = useSettings();
  useReminderSync();
  useViewport();
  useApplyTheme(s.theme);
  useEffect(() => {
    // Copia interna diaria y petición de almacenamiento persistente (si el navegador lo permite).
    const t = setTimeout(() => {
      autoSnapshot().catch((e) => console.warn('Copia automática no realizada', e));
      navigator.storage?.persisted?.().then((p) => !p && navigator.storage.persist?.()).catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      <RouterProvider router={router} />
      <UpdateBanner />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <UIProvider>
        <EditorProvider>
          <Shell />
        </EditorProvider>
      </UIProvider>
    </ErrorBoundary>
  );
}
