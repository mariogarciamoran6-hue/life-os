import { useState } from 'react';
import { cx } from './ui';

/** Gráficos SVG ligeros, sin dependencias externas. Tocar una barra/punto muestra su valor. */

export interface Series {
  name: string;
  color: string;
  values: (number | null)[];
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return m * p;
}

const fmt = (v: number, unit = '') => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(v)}${unit}`;

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      {series.map((s) => (
        <span key={s.name} className="flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-300">
          <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

function Tip({ label, series, i, unit }: { label: string; series: Series[]; i: number; unit?: string }) {
  return (
    <div className="mb-1 flex min-h-[20px] flex-wrap items-center gap-x-3 text-xs">
      <span className="font-medium text-ink-700 dark:text-ink-100">{label}</span>
      {series.map((s) => (
        <span key={s.name} className="flex items-center gap-1 text-ink-500 dark:text-ink-300">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
          {s.values[i] === null ? '—' : fmt(s.values[i] as number, unit)}
        </span>
      ))}
    </div>
  );
}

export function BarChart({ labels, series, height = 160, unit }: { labels: string[]; series: Series[]; height?: number; unit?: string }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 320;
  const H = height;
  const pad = { t: 8, b: 20, l: 0, r: 0 };
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0))));
  const groupW = (W - pad.l - pad.r) / Math.max(1, labels.length);
  const barW = Math.min(18, (groupW * 0.7) / series.length);
  const ih = H - pad.t - pad.b;
  const shown = sel ?? labels.length - 1;
  return (
    <div>
      {labels.length > 0 && <Tip label={labels[shown]} series={series} i={shown} unit={unit} />}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} role="img" aria-label="Gráfico de barras">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={pad.t + ih * (1 - f)} y2={pad.t + ih * (1 - f)} className="stroke-ink-100 dark:stroke-white/[.05]" strokeDasharray="2 4" />
        ))}
        {labels.map((l, i) => {
          const gx = pad.l + i * groupW + (groupW - barW * series.length) / 2;
          return (
            <g key={i} onClick={() => setSel(i)} className="cursor-pointer">
              <rect x={pad.l + i * groupW} y={0} width={groupW} height={H} fill="transparent" />
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                const h = (Math.abs(v) / max) * ih;
                return <rect key={si} x={gx + si * barW + 1} y={pad.t + ih - h} width={barW - 2} height={Math.max(h, v ? 2 : 0)} rx={3} fill={s.color} opacity={sel === null || sel === i ? 1 : 0.35} />;
              })}
              <text x={pad.l + i * groupW + groupW / 2} y={H - 5} textAnchor="middle" className={cx('fill-ink-400 text-[10px]', sel === i && 'fill-ink-700 dark:fill-ink-100')}>
                {l}
              </text>
            </g>
          );
        })}
      </svg>
      <Legend series={series} />
    </div>
  );
}

export function LineChart({ labels, series, height = 160, unit, area = true }: { labels: string[]; series: Series[]; height?: number; unit?: string; area?: boolean }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 320;
  const H = height;
  const pad = { t: 10, b: 20, l: 4, r: 4 };
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const rawMin = Math.min(0, ...all);
  const rawMax = Math.max(...all, 1);
  const min = rawMin < 0 ? -niceMax(-rawMin) : Math.min(...all) > rawMax * 0.6 ? Math.floor(Math.min(...all) * 0.9) : 0;
  const max = rawMax <= 0 ? 1 : rawMax * 1.1;
  const ih = H - pad.t - pad.b;
  const n = Math.max(1, labels.length - 1);
  const x = (i: number) => pad.l + (i / n) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ih - ((v - min) / (max - min || 1)) * ih;
  const shown = sel ?? labels.length - 1;
  const step = Math.ceil(labels.length / 7);
  return (
    <div>
      {labels.length > 0 && <Tip label={labels[shown]} series={series} i={shown} unit={unit} />}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full overflow-visible" style={{ height }} role="img" aria-label="Gráfico de evolución">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={pad.t + ih * (1 - f)} y2={pad.t + ih * (1 - f)} className="stroke-ink-100 dark:stroke-white/[.05]" strokeDasharray="2 4" />
        ))}
        {min < 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="stroke-ink-300 dark:stroke-white/20" />}
        {series.map((s, si) => {
          const pts = s.values.map((v, i) => (v === null ? null : [x(i), y(v)])).filter(Boolean) as number[][];
          if (!pts.length) return null;
          const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
          const gid = `g${si}${s.color.replace('#', '')}`;
          return (
            <g key={si}>
              {area && series.length === 1 && (
                <>
                  <defs>
                    <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor={s.color} stopOpacity=".25" />
                      <stop offset="1" stopColor={s.color} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path d={`${d} L${pts[pts.length - 1][0]},${pad.t + ih} L${pts[0][0]},${pad.t + ih} Z`} fill={`url(#${gid})`} />
                </>
              )}
              <path d={d} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
              {pts.length <= 31 && pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={2.5} fill={s.color} />)}
            </g>
          );
        })}
        {labels.map((l, i) => (
          <g key={i} onClick={() => setSel(i)} className="cursor-pointer">
            <rect x={x(i) - W / labels.length / 2} y={0} width={W / labels.length} height={H} fill="transparent" />
            {sel === i && <line x1={x(i)} x2={x(i)} y1={pad.t} y2={pad.t + ih} className="stroke-ink-300 dark:stroke-white/20" />}
            {(i % step === 0 || i === labels.length - 1) && (
              <text x={x(i)} y={H - 5} textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'} className="fill-ink-400 text-[10px]">
                {l}
              </text>
            )}
          </g>
        ))}
      </svg>
      <Legend series={series} />
    </div>
  );
}

/** Radar de 8 ejes para el equilibrio entre pilares (0-10). */
export function Radar({ axes, values, compare, size = 260 }: { axes: { label: string; color: string }[]; values: (number | null)[]; compare?: (number | null)[]; size?: number }) {
  const c = size / 2;
  const r = c - 38;
  const pt = (i: number, v: number) => {
    const a = (Math.PI * 2 * i) / axes.length - Math.PI / 2;
    return [c + Math.cos(a) * r * (v / 10), c + Math.sin(a) * r * (v / 10)];
  };
  const poly = (vals: (number | null)[]) => vals.map((v, i) => pt(i, v ?? 0).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto w-full max-w-[300px]" role="img" aria-label="Equilibrio de los pilares">
      {[2.5, 5, 7.5, 10].map((lvl) => (
        <polygon key={lvl} points={poly(axes.map(() => lvl))} fill="none" className="stroke-ink-200 dark:stroke-white/[.08]" />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, 10);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} className="stroke-ink-200 dark:stroke-white/[.08]" />;
      })}
      {compare && <polygon points={poly(compare)} fill="#7a8499" fillOpacity=".12" stroke="#7a8499" strokeDasharray="3 3" />}
      <polygon points={poly(values)} fill="#3b82f6" fillOpacity=".22" stroke="#3b82f6" strokeWidth={2} />
      {values.map((v, i) => {
        if (v === null) return null;
        const [x, y] = pt(i, v);
        return <circle key={i} cx={x} cy={y} r={3} fill={axes[i].color} />;
      })}
      {axes.map((a, i) => {
        const [x, y] = pt(i, 12.6);
        return (
          <text key={i} x={x} y={y} textAnchor="middle" dominantBaseline="middle" className="fill-ink-500 text-[10px] font-medium dark:fill-ink-300">
            {a.label}
            {values[i] !== null && <tspan className="fill-ink-400"> {values[i]}</tspan>}
          </text>
        );
      })}
    </svg>
  );
}

/** Barras horizontales simples (comparativas). */
export function HBars({ items, unit = '%', max }: { items: { label: string; value: number | null; color: string }[]; unit?: string; max?: number }) {
  const m = max ?? Math.max(1, ...items.map((i) => i.value ?? 0));
  return (
    <div className="space-y-2.5">
      {items.map((it) => (
        <div key={it.label}>
          <div className="mb-1 flex justify-between text-[13px]">
            <span className="text-ink-600 dark:text-ink-200">{it.label}</span>
            <span className="tabular-nums text-ink-400">{it.value === null ? 'sin datos' : fmt(it.value, unit)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ink-100 dark:bg-white/[.06]">
            <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${((it.value ?? 0) / m) * 100}%`, background: it.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
