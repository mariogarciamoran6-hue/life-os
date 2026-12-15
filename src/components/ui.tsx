import { lockScroll } from '../hooks/useViewport';
import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { PILLAR_MAP } from '../lib/pillars';
import type { PillarId } from '../db/types';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// ---------------- Básicos ----------------

export function Card({ children, className, onClick, as = 'div' }: { children: ReactNode; className?: string; onClick?: () => void; as?: 'div' | 'button' }) {
  const Cmp = as as 'div';
  return (
    <Cmp
      onClick={onClick}
      className={cx(
        'rounded-2xl border border-ink-200/70 bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,.04)] dark:border-white/[.06] dark:bg-ink-850 dark:shadow-none',
        onClick && 'w-full text-left transition active:scale-[.99] hover:border-ink-300 dark:hover:border-white/[.12]',
        className,
      )}
    >
      {children}
    </Cmp>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  children,
  variant = 'primary',
  className,
  size = 'md',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' }) {
  return (
    <button
      {...rest}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-xl font-medium transition active:scale-[.97] disabled:pointer-events-none disabled:opacity-40',
        size === 'md' ? 'h-11 px-4 text-[15px]' : 'h-9 px-3 text-sm',
        variant === 'primary' && 'bg-accent text-white hover:bg-accent-deep',
        variant === 'secondary' && 'bg-ink-100 text-ink-900 hover:bg-ink-200 dark:bg-white/[.07] dark:text-ink-100 dark:hover:bg-white/[.1]',
        variant === 'ghost' && 'text-ink-500 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-white/[.06]',
        variant === 'danger' && 'bg-red-500/10 text-red-500 hover:bg-red-500/20',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function IconButton({ children, label, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...rest}
      className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink-500 transition hover:bg-ink-100 active:scale-95 dark:text-ink-300 dark:hover:bg-white/[.07]', className)}
    >
      {children}
    </button>
  );
}

const inputCls =
  'w-full rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-base text-ink-900 placeholder:text-ink-400 outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20 dark:border-white/[.08] dark:bg-ink-900 dark:text-ink-50';

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputCls, props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={4} {...props} className={cx(inputCls, 'resize-y leading-relaxed', props.className)} />;
}

export function Select({ options, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[] }) {
  return (
    <select {...props} className={cx(inputCls, 'appearance-none bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9', props.className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237a8499' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  const id = useId();
  const child = isValidElement(children) && (['input', 'textarea', 'select'].includes(children.type as string) || [Input, Textarea, Select].includes(children.type as never));
  return (
    <div className="block">
      <label htmlFor={child ? id : undefined} className="mb-1.5 block text-[13px] font-medium text-ink-500 dark:text-ink-300">
        {label}
      </label>
      {child ? cloneElement(children as React.ReactElement<{ id?: string }>, { id }) : children}
      {hint && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cx('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-accent' : 'bg-ink-200 dark:bg-white/[.12]')}>
      <span className={cx('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return (
    <div className={cx('flex rounded-xl bg-ink-100 p-1 dark:bg-white/[.05]', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition', value === o.value ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-700 dark:text-white' : 'text-ink-500 dark:text-ink-300')}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Pestañas desplazables horizontalmente (secciones de un pilar). */
export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector('[aria-selected="true"]') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [value]);
  return (
    <div ref={ref} className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition',
            value === o.value ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-ink-100 text-ink-500 hover:text-ink-900 dark:bg-white/[.05] dark:text-ink-300 dark:hover:text-white',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, color = '#3b82f6', className, height = 6 }: { value: number; color?: string; className?: string; height?: number }) {
  return (
    <div className={cx('w-full overflow-hidden rounded-full bg-ink-100 dark:bg-white/[.06]', className)} style={{ height }} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function Ring({ value, size = 56, stroke = 6, color = '#3b82f6', children }: { value: number | null; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = value ?? 0;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-ink-100 dark:stroke-white/[.07]" />
        {value !== null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset .6s ease' }} />}
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Chip({ children, color, className }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span
      className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium', !color && 'bg-ink-100 text-ink-500 dark:bg-white/[.06] dark:text-ink-300', className)}
      style={color ? { background: `${color}1f`, color } : undefined}
    >
      {children}
    </span>
  );
}

export function PillarChip({ pillar }: { pillar: PillarId }) {
  const p = PILLAR_MAP[pillar];
  if (!p) return null;
  const Icon = p.icon;
  return (
    <Chip color={p.color}>
      <Icon size={11} />
      {p.short}
    </Chip>
  );
}

export function PillarIcon({ pillar, size = 36 }: { pillar: PillarId; size?: number }) {
  const p = PILLAR_MAP[pillar];
  const Icon = p.icon;
  return (
    <div className="grid shrink-0 place-items-center rounded-xl" style={{ width: size, height: size, background: `${p.color}1a`, color: p.color }}>
      <Icon size={size * 0.5} />
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-ink-200 px-6 py-8 text-center dark:border-white/[.08]">
      {icon && <div className="mb-2 text-ink-400">{icon}</div>}
      <p className="font-medium text-ink-700 dark:text-ink-200">{title}</p>
      {text && <p className="mt-1 max-w-xs text-sm text-ink-400">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2.5 mt-6 flex items-center justify-between first:mt-0">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-ink-400">{children}</h2>
      {action}
    </div>
  );
}

export function Check3({ checked, onChange, color = '#3b82f6', label }: { checked: boolean; onChange: () => void; color?: string; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition active:scale-90', !checked && 'border-ink-300 dark:border-ink-500')}
      style={checked ? { background: color, borderColor: color } : undefined}
    >
      {checked && <Check size={14} strokeWidth={3} className="text-white" />}
    </button>
  );
}

export function Stars({ value, max = 5, onChange }: { value: number; max?: number; onChange?: (v: number) => void }) {
  return (
    <div className="flex gap-1">
      {Array.from({ length: max }, (_, i) => (
        <button
          key={i}
          type="button"
          disabled={!onChange}
          aria-label={`${i + 1} de ${max}`}
          onClick={() => onChange?.(value === i + 1 ? 0 : i + 1)}
          className={cx('text-xl leading-none transition', i < value ? 'text-amber-400' : 'text-ink-200 dark:text-ink-600', onChange && 'active:scale-90')}
        >
          ★
        </button>
      ))}
    </div>
  );
}

// ---------------- Hoja inferior (modal) ----------------

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const unlock = lockScroll();
    return () => {
      window.removeEventListener('keydown', onKey);
      unlock();
    };
  }, [open, onClose]);
  if (!open) return null;
  // La hoja ocupa exactamente el área visible (visual viewport): con el teclado abierto, el pie con
  // «Guardar» queda justo encima del teclado y el contenido se desplaza dentro de la hoja.
  return (
    <div className="fixed inset-x-0 z-50 flex items-end justify-center sm:items-center" style={{ top: 'var(--vv-top, 0px)', height: 'var(--vvh, 100dvh)' }} role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 animate-fadeIn bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative flex w-full animate-sheetUp flex-col rounded-t-3xl bg-white shadow-2xl dark:bg-ink-850 sm:max-w-lg sm:rounded-3xl" style={{ maxHeight: 'calc(var(--vvh, 100dvh) - max(env(safe-area-inset-top), 12px))' }}>
        <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
          <h3 className="text-lg font-semibold">{title}</h3>
          <IconButton label="Cerrar" onClick={onClose} className="-mr-2">
            <X size={20} />
          </IconButton>
        </div>
        <div data-sheet-body className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4" style={{ scrollPaddingTop: 16, scrollPaddingBottom: 16, WebkitOverflowScrolling: 'touch' }}>
          {children}
        </div>
        {footer && <div className="flex shrink-0 gap-2 border-t border-ink-100 px-5 pt-3 pb-safe dark:border-white/[.06]">{footer}</div>}
      </div>
    </div>
  );
}

// ---------------- Confirmación y avisos ----------------

interface ConfirmOpts {
  title: string;
  text?: string;
  confirm?: string;
  danger?: boolean;
}

interface UICtx {
  confirm: (o: ConfirmOpts) => Promise<boolean>;
  toast: (msg: string, kind?: 'ok' | 'error') => void;
}

const Ctx = createContext<UICtx>({ confirm: async () => false, toast: () => {} });
export const useUI = () => useContext(Ctx);

export function UIProvider({ children }: { children: ReactNode }) {
  const [dlg, setDlg] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: 'ok' | 'error' }[]>([]);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })), []);
  const toast = useCallback((msg: string, kind: 'ok' | 'error' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 2600);
  }, []);
  const close = (v: boolean) => {
    dlg?.resolve(v);
    setDlg(null);
  };
  return (
    <Ctx.Provider value={{ confirm, toast }}>
      {children}
      {dlg && (
        <div className="fixed inset-0 z-[60] grid place-items-center p-6" role="alertdialog" aria-modal="true" aria-label={dlg.title}>
          <div className="absolute inset-0 animate-fadeIn bg-black/50" onClick={() => close(false)} />
          <div className="relative w-full max-w-sm animate-fadeUp rounded-3xl bg-white p-6 shadow-2xl dark:bg-ink-850">
            {dlg.danger && (
              <div className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-red-500/10 text-red-500">
                <AlertTriangle size={22} />
              </div>
            )}
            <h3 className="text-lg font-semibold">{dlg.title}</h3>
            {dlg.text && <p className="mt-1.5 text-[15px] text-ink-500 dark:text-ink-300">{dlg.text}</p>}
            <div className="mt-5 flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => close(false)}>
                Cancelar
              </Button>
              <Button variant={dlg.danger ? 'danger' : 'primary'} className={cx('flex-1', dlg.danger && '!bg-red-500 !text-white')} onClick={() => close(true)}>
                {dlg.confirm ?? 'Aceptar'}
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className="pointer-events-none fixed inset-x-0 top-safe z-[70] flex flex-col items-center gap-2 px-4 pt-3">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={cx('pointer-events-auto flex animate-fadeUp items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium shadow-lg', t.kind === 'ok' ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-red-500 text-white')}>
            {t.kind === 'ok' ? <Check size={16} /> : <AlertTriangle size={16} />}
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
