import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Mic, BookHeart, Inbox, TrendingUp, BarChart3, CalendarDays, CheckSquare, ClipboardList, Flame, Home, LayoutGrid, MoreHorizontal, Plus, Receipt, Settings, Target, CalendarPlus, NotebookPen, ChevronLeft } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { PILLARS } from '../lib/pillars';
import { useEditor } from './forms';
import { cx, Sheet } from './ui';

const MAIN = [
  { to: '/', label: 'Inicio', icon: Home, end: true },
  { to: '/planificador', label: 'Plan', icon: CalendarDays, end: false },
  { to: '/objetivos', label: 'Objetivos', icon: Target, end: false },
];
const PILLARS_LINK = { to: '/pilares', label: 'Pilares', icon: LayoutGrid, end: false };
const ASSISTANT_LINK = { to: '/asistente', label: 'Asistente de voz', icon: Mic, end: false };

const MORE = [
  PILLARS_LINK,
  { to: '/diario', label: 'Diario', icon: BookHeart, end: false },
  { to: '/bandeja', label: 'Bandeja', icon: Inbox, end: false },
  { to: '/evolucion', label: 'Evolución', icon: TrendingUp, end: false },
  { to: '/habitos', label: 'Hábitos', icon: Flame, end: false },
  { to: '/revisiones', label: 'Revisiones', icon: ClipboardList, end: false },
  { to: '/estadisticas', label: 'Estadísticas', icon: BarChart3, end: false },
  { to: '/ajustes', label: 'Ajustes y datos', icon: Settings, end: false },
];

export function Layout() {
  const [more, setMore] = useState(false);
  const [add, setAdd] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const open = useEditor();
  const moreActive = MORE.some((m) => loc.pathname.startsWith(m.to));
  const hideFab = /^\/(revisiones\/.+|diario\/.+|asistente)/.test(loc.pathname);
  const pendingInbox = useLiveQuery(() => db.captures.where('status').equals('pendiente').count(), []) ?? 0;

  const quick = [
    { label: 'Grabar mi día', icon: BookHeart, run: () => nav('/diario/nuevo?modo=grabar') },
    { label: 'Captura rápida', icon: Inbox, run: () => nav('/bandeja') },
    { label: 'Tarea', icon: CheckSquare, run: () => open({ type: 'task' }) },
    { label: 'Objetivo', icon: Target, run: () => open({ type: 'goal' }) },
    { label: 'Hábito', icon: Flame, run: () => open({ type: 'habit' }) },
    { label: 'Gasto / ingreso', icon: Receipt, run: () => open({ type: 'tx' }) },
    { label: 'Evento', icon: CalendarPlus, run: () => open({ type: 'event' }) },
    { label: 'Reflexión', icon: NotebookPen, run: () => open({ type: 'entry', kind: 'reflexiones' }) },
  ];

  return (
    <div className="min-h-[100dvh] bg-ink-50 text-ink-900 dark:bg-ink-900 dark:text-ink-50">
      {/* Barra lateral (escritorio) */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-ink-200/70 bg-white px-3 py-5 dark:border-white/[.06] dark:bg-ink-950 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <img src="./favicon.svg" alt="" className="h-8 w-8" />
          <span className="text-[17px] font-semibold tracking-tight">LIFE OS</span>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto">
          {[...MAIN, ASSISTANT_LINK, ...MORE].map((m) => (
            <SideLink key={m.to} to={m.to} end={m.end} icon={<m.icon size={18} />}>
              {m.label}
              {m.to === '/bandeja' && pendingInbox > 0 && <Badge n={pendingInbox} />}
            </SideLink>
          ))}
          <p className="px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Pilares</p>
          {PILLARS.map((p) => (
            <SideLink key={p.id} to={`/pilar/${p.id}`} icon={<p.icon size={18} style={{ color: p.color }} />}>
              {p.short}
            </SideLink>
          ))}
        </nav>
        <button onClick={() => setAdd(true)} className="mt-3 flex h-11 items-center justify-center gap-2 rounded-xl bg-accent font-medium text-white transition hover:bg-accent-deep">
          <Plus size={18} /> Añadir
        </button>
      </aside>

      <main className="pb-nav pt-safe lg:pl-60 lg:pb-10">
        <div key={loc.pathname} className="mx-auto w-full max-w-3xl animate-fadeUp px-4 pt-4 lg:px-8 lg:pt-8">
          <Outlet />
        </div>
      </main>

      {/* Botón flotante (móvil) */}
      {!hideFab && (
      <button
        onClick={() => setAdd(true)}
        aria-label="Añadir"
        className="hide-on-kb fixed right-4 z-30 grid h-14 w-14 place-items-center rounded-full bg-accent text-white shadow-lg shadow-accent/30 transition active:scale-95 lg:hidden"
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 76px)' }}
      >
        <Plus size={26} />
      </button>
      )}

      {/* Barra inferior (móvil) */}
      <nav className="hide-on-kb fixed inset-x-0 bottom-0 z-30 border-t border-ink-200/70 bg-white/85 backdrop-blur-xl dark:border-white/[.06] dark:bg-ink-950/85 lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto flex h-16 max-w-lg">
          {MAIN.slice(0, 2).map((m) => (
            <BottomLink key={m.to} m={m} />
          ))}
          <div className="flex flex-1 items-start justify-center">
            <button
              onClick={() => nav('/asistente?grabar=1')}
              aria-label="Hablar con LIFE OS"
              className={cx('-mt-5 grid h-[60px] w-[60px] place-items-center rounded-full bg-accent text-white shadow-lg shadow-accent/40 ring-4 ring-white transition active:scale-95 dark:ring-ink-950', loc.pathname === '/asistente' && 'bg-accent-deep')}
            >
              <Mic size={26} />
            </button>
          </div>
          <BottomLink m={MAIN[2]} />
          <button onClick={() => setMore(true)} className={cx('flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium', moreActive ? 'text-accent' : 'text-ink-400')}>
            <span className="relative">
              <MoreHorizontal size={22} />
              {pendingInbox > 0 && <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-red-500" />}
            </span>
            Más
          </button>
        </div>
      </nav>

      <Sheet open={more} onClose={() => setMore(false)} title="Más">
        <div className="grid grid-cols-2 gap-2 pb-4">
          {MORE.map((m) => (
            <button
              key={m.to}
              onClick={() => {
                setMore(false);
                nav(m.to);
              }}
              className="flex items-center gap-3 rounded-2xl bg-ink-50 p-4 text-left font-medium transition active:scale-[.98] dark:bg-white/[.04]"
            >
              <m.icon size={20} className="text-accent" />
              {m.label}
              {m.to === '/bandeja' && pendingInbox > 0 && <Badge n={pendingInbox} />}
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={add} onClose={() => setAdd(false)} title="Añadir">
        <div className="grid grid-cols-2 gap-2 pb-4 sm:grid-cols-3">
          {quick.map((q) => (
            <button
              key={q.label}
              onClick={() => {
                setAdd(false);
                q.run();
              }}
              className="flex flex-col items-start gap-3 rounded-2xl bg-ink-50 p-4 text-left font-medium transition active:scale-[.98] dark:bg-white/[.04]"
            >
              <q.icon size={22} className="text-accent" />
              {q.label}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function BottomLink({ m }: { m: (typeof MAIN)[number] }) {
  return (
    <NavLink to={m.to} end={m.end} className={({ isActive }) => cx('flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition', isActive ? 'text-accent' : 'text-ink-400')}>
      <m.icon size={22} />
      {m.label}
    </NavLink>
  );
}

function Badge({ n }: { n: number }) {
  return <span className="ml-auto rounded-full bg-red-500 px-1.5 text-[11px] font-semibold leading-[18px] text-white">{n}</span>;
}

function SideLink({ to, end, icon, children }: { to: string; end?: boolean; icon: ReactNode; children: ReactNode }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium transition', isActive ? 'bg-ink-100 text-ink-900 dark:bg-white/[.07] dark:text-white' : 'text-ink-500 hover:bg-ink-100/70 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-white/[.04] dark:hover:text-white')}>
      {icon}
      {children}
    </NavLink>
  );
}

export function PageHeader({ title, subtitle, back, action }: { title: string; subtitle?: ReactNode; back?: boolean; action?: ReactNode }) {
  const nav = useNavigate();
  return (
    <header className="mb-5 flex items-start gap-2">
      {back && (
        <button onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))} aria-label="Volver" className="-ml-2 mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl text-ink-500 hover:bg-ink-100 dark:hover:bg-white/[.06]">
          <ChevronLeft size={24} />
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="break-words text-[26px] font-bold leading-tight tracking-tight sm:text-[28px]">{title}</h1>
        {subtitle && <div className="mt-0.5 text-[15px] text-ink-400">{subtitle}</div>}
      </div>
      {action}
    </header>
  );
}
