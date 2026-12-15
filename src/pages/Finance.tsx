import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, PiggyBank, Plus, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { db } from '../db/db';
import { now, stamp } from '../db/repo';
import type { Holding, HoldingKind, SavingsGoal, Transaction } from '../db/types';
import { BarChart, HBars, LineChart } from '../components/charts';
import { useEditor } from '../components/forms';
import { Button, Card, Chip, cx, Empty, Field, Input, ProgressBar, SectionTitle, Select, Sheet, useUI } from '../components/ui';
import { addMonths, fmtMonth, fmtMonthShort, fmtShort, lastNMonths, monthKey, today } from '../lib/dates';
import { fmtMoney } from '../lib/metrics';
import { HORIZON_LABEL } from '../lib/pillars';

const CAT_COLORS = ['#60a5fa', '#34d399', '#fbbf24', '#f87171', '#a78bfa', '#f472b6', '#22d3ee', '#818cf8', '#fb923c', '#a3e635', '#e879f9', '#94a3b8', '#2dd4bf'];

export function monthTotals(txs: Transaction[], m: string) {
  const inM = txs.filter((t) => t.date.startsWith(m));
  const income = inM.filter((t) => t.type === 'ingreso').reduce((a, t) => a + t.amount, 0);
  const expense = inM.filter((t) => t.type === 'gasto').reduce((a, t) => a + t.amount, 0);
  return { income, expense, saving: income - expense, rate: income > 0 ? Math.round(((income - expense) / income) * 100) : null };
}

/** Patrimonio neto al final de cada mes, usando el último valor registrado de cada activo hasta esa fecha. */
export function netWorthSeries(holdings: Holding[], months: string[]) {
  return months.map((m) => {
    const end = `${m}-31`;
    let total = 0;
    let any = false;
    for (const h of holdings) {
      const hist = [...h.history].filter((x) => x.date <= end).sort((a, b) => a.date.localeCompare(b.date));
      const last = hist[hist.length - 1];
      if (!last) continue;
      any = true;
      total += h.kind === 'deuda' ? -last.value : last.value;
    }
    return any ? Math.round(total) : null;
  });
}

export function FinanceSummary() {
  const txs = useLiveQuery(() => db.transactions.toArray(), []) ?? [];
  const holdings = useLiveQuery(() => db.holdings.toArray(), []) ?? [];
  const [month, setMonth] = useState(monthKey(today()));
  const open = useEditor();
  const t = monthTotals(txs, month);
  const months = lastNMonths(12, `${month}-01`);
  const series = months.map((m) => monthTotals(txs, m));
  const nw = netWorthSeries(holdings, months);
  const netWorth = holdings.reduce((a, h) => a + (h.kind === 'deuda' ? -h.value : h.value), 0);
  const byCat = useMemo(() => {
    const map = new Map<string, number>();
    txs.filter((x) => x.type === 'gasto' && x.date.startsWith(month)).forEach((x) => map.set(x.category, (map.get(x.category) ?? 0) + x.amount));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [txs, month]);
  const avgSaving = (() => {
    const withData = series.filter((s) => s.income || s.expense);
    return withData.length ? withData.reduce((a, s) => a + s.saving, 0) / withData.length : null;
  })();

  return (
    <div>
      <MonthNav month={month} setMonth={setMonth} />
      <div className="grid grid-cols-2 gap-2.5">
        <Stat label="Ingresos" value={fmtMoney(t.income)} icon={<TrendingUp size={16} />} color="#34d399" />
        <Stat label="Gastos" value={fmtMoney(t.expense)} icon={<TrendingDown size={16} />} color="#f87171" />
        <Stat label="Capacidad de ahorro" value={fmtMoney(t.saving)} sub={t.rate !== null ? `${t.rate}% de los ingresos` : 'Sin ingresos este mes'} icon={<PiggyBank size={16} />} color="#60a5fa" />
        <Stat label="Patrimonio neto" value={fmtMoney(netWorth)} sub={holdings.length ? `${holdings.length} activos y deudas` : 'Añádelo en Patrimonio'} icon={<Wallet size={16} />} color="#a78bfa" />
      </div>
      {!txs.length && (
        <div className="mt-3">
          <Empty title="Aún no has registrado movimientos" text="El registro es manual: tus datos bancarios nunca salen de este dispositivo." action={<Button size="sm" onClick={() => open({ type: 'tx' })}>Registrar movimiento</Button>} />
        </div>
      )}
      {txs.length > 0 && (
        <>
          <SectionTitle>Ingresos y gastos (12 meses)</SectionTitle>
          <Card>
            <BarChart
              labels={months.map(fmtMonthShort)}
              series={[
                { name: 'Ingresos', color: '#34d399', values: series.map((s) => s.income) },
                { name: 'Gastos', color: '#f87171', values: series.map((s) => s.expense) },
              ]}
              unit=" €"
            />
          </Card>
          <SectionTitle>Ahorro mensual</SectionTitle>
          <Card>
            <LineChart labels={months.map(fmtMonthShort)} series={[{ name: 'Ahorro', color: '#60a5fa', values: series.map((s) => (s.income || s.expense ? Math.round(s.saving) : null)) }]} unit=" €" />
            {avgSaving !== null && <p className="mt-2 text-xs text-ink-400">Media de los meses con datos: {fmtMoney(avgSaving)} al mes.</p>}
          </Card>
          {byCat.length > 0 && (
            <>
              <SectionTitle>Gastos por categoría · {fmtMonth(month)}</SectionTitle>
              <Card>
                <HBars unit=" €" items={byCat.map(([label, value], i) => ({ label, value: Math.round(value), color: CAT_COLORS[i % CAT_COLORS.length] }))} />
              </Card>
            </>
          )}
        </>
      )}
      {nw.some((v) => v !== null) && (
        <>
          <SectionTitle>Evolución patrimonial</SectionTitle>
          <Card>
            <LineChart labels={months.map(fmtMonthShort)} series={[{ name: 'Patrimonio', color: '#a78bfa', values: nw }]} unit=" €" />
          </Card>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, icon, color }: { label: string; value: string; sub?: string; icon: React.ReactNode; color: string }) {
  return (
    <Card className="!p-3.5">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-400">
        <span style={{ color }}>{icon}</span>
        {label}
      </div>
      <p className="text-xl font-semibold tabular-nums tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-ink-400">{sub}</p>}
    </Card>
  );
}

function MonthNav({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <Button variant="ghost" size="sm" aria-label="Mes anterior" onClick={() => setMonth(monthKey(addMonths(`${month}-01`, -1)))}>
        <ChevronLeft size={18} />
      </Button>
      <button className="text-[15px] font-semibold capitalize" onClick={() => setMonth(monthKey(today()))}>
        {fmtMonth(month)}
      </button>
      <Button variant="ghost" size="sm" aria-label="Mes siguiente" onClick={() => setMonth(monthKey(addMonths(`${month}-01`, 1)))}>
        <ChevronRight size={18} />
      </Button>
    </div>
  );
}

export function Transactions() {
  const [month, setMonth] = useState(monthKey(today()));
  const txs = useLiveQuery(() => db.transactions.where('date').startsWith(month).toArray(), [month]) ?? [];
  const open = useEditor();
  const [type, setType] = useState<'' | 'ingreso' | 'gasto'>('');
  const list = txs.filter((t) => !type || t.type === type).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const tot = monthTotals(txs, month);
  return (
    <div>
      <MonthNav month={month} setMonth={setMonth} />
      <div className="mb-3 flex items-center gap-2">
        <div className="flex flex-1 gap-1.5">
          {[
            ['', 'Todos'],
            ['ingreso', `Ingresos ${fmtMoney(tot.income)}`],
            ['gasto', `Gastos ${fmtMoney(tot.expense)}`],
          ].map(([v, l]) => (
            <button key={v} onClick={() => setType(v as typeof type)} className={cx('rounded-full px-3 py-1.5 text-xs font-medium', type === v ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-ink-100 text-ink-500 dark:bg-white/[.05]')}>
              {l}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={() => open({ type: 'tx', defaults: { date: month === monthKey(today()) ? today() : `${month}-01` } })}>
          <Plus size={16} />
        </Button>
      </div>
      {!list.length ? (
        <Empty title="Sin movimientos este mes" />
      ) : (
        <Card className="!p-0">
          <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
            {list.map((t) => (
              <button key={t.id} onClick={() => open({ type: 'tx', item: t })} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <div className={cx('grid h-9 w-9 place-items-center rounded-xl', t.type === 'ingreso' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-red-500/10 text-red-500')}>{t.type === 'ingreso' ? <TrendingUp size={16} /> : <TrendingDown size={16} />}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px]">{t.note || t.category}</p>
                  <p className="text-xs text-ink-400">
                    {t.category} · {fmtShort(t.date)}
                  </p>
                </div>
                <span className={cx('font-semibold tabular-nums', t.type === 'ingreso' ? 'text-emerald-500' : '')}>
                  {t.type === 'ingreso' ? '+' : '−'}
                  {fmtMoney(t.amount, 2)}
                </span>
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

const HOLDING_KINDS: Record<HoldingKind, string> = { liquidez: 'Liquidez / cuentas', inversion: 'Inversión', inmueble: 'Inmueble', otro: 'Otro activo', deuda: 'Deuda' };

function HoldingForm({ item, onClose }: { item?: Holding; onClose: () => void }) {
  const [h, setH] = useState({ name: item?.name ?? '', kind: item?.kind ?? ('liquidez' as HoldingKind), value: item ? String(item.value) : '', invested: item?.invested ? String(item.invested) : '', date: today() });
  const { confirm, toast } = useUI();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(h.value.replace(',', '.'));
    const invested = Number(h.invested.replace(',', '.') || 0);
    if (!h.name.trim() || !Number.isFinite(value) || value < 0) return toast('Revisa el nombre y el valor.', 'error');
    if (item) {
      const history = item.value !== value || h.date !== today() ? [...item.history.filter((x) => x.date !== h.date), { date: h.date, value }] : item.history;
      const latest = [...history].sort((a, b) => a.date.localeCompare(b.date)).pop();
      await db.holdings.put({ ...item, name: h.name.trim(), kind: h.kind, value: latest?.value ?? value, invested, history, updatedAt: now() });
    } else {
      await db.holdings.add(stamp({ name: h.name.trim(), kind: h.kind, value, invested, history: [{ date: h.date, value }] }));
    }
    toast('Patrimonio actualizado');
    onClose();
  };
  const del = async () => {
    if (!item || !(await confirm({ title: '¿Eliminar este elemento y su historial?', confirm: 'Eliminar', danger: true }))) return;
    await db.holdings.delete(item.id);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={item ? 'Actualizar valor' : 'Nuevo activo o deuda'}
      footer={
        <>
          {item && (
            <Button variant="danger" onClick={del}>
              Eliminar
            </Button>
          )}
          <Button type="submit" form="holding-form" className="flex-1">
            Guardar
          </Button>
        </>
      }
    >
      <form id="holding-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Nombre">
          <Input autoFocus={!item} value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} required placeholder="p. ej. Cuenta de ahorro, Fondo indexado" />
        </Field>
        <Field label="Tipo">
          <Select value={h.kind} onChange={(e) => setH({ ...h, kind: e.target.value as HoldingKind })} options={Object.entries(HOLDING_KINDS).map(([value, label]) => ({ value, label }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={h.kind === 'deuda' ? 'Importe pendiente (€)' : 'Valor actual (€)'}>
            <Input autoFocus={!!item} inputMode="decimal" value={h.value} onChange={(e) => setH({ ...h, value: e.target.value })} required />
          </Field>
          <Field label="Fecha del valor">
            <Input type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} />
          </Field>
        </div>
        {h.kind === 'inversion' && (
          <Field label="Capital aportado (€)" hint="Para calcular la rentabilidad de la inversión.">
            <Input inputMode="decimal" value={h.invested} onChange={(e) => setH({ ...h, invested: e.target.value })} />
          </Field>
        )}
        {item && item.history.length > 0 && (
          <div>
            <p className="mb-1 text-[13px] font-medium text-ink-500">Historial</p>
            <div className="max-h-40 space-y-1 overflow-y-auto text-sm">
              {[...item.history].sort((a, b) => b.date.localeCompare(a.date)).map((x) => (
                <div key={x.date} className="flex justify-between text-ink-500">
                  <span>{fmtShort(x.date)}</span>
                  <span className="tabular-nums">{fmtMoney(x.value)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </Sheet>
  );
}

export function NetWorth() {
  const holdings = useLiveQuery(() => db.holdings.toArray(), []) ?? [];
  const [form, setForm] = useState<{ item?: Holding } | null>(null);
  const assets = holdings.filter((h) => h.kind !== 'deuda').reduce((a, h) => a + h.value, 0);
  const debts = holdings.filter((h) => h.kind === 'deuda').reduce((a, h) => a + h.value, 0);
  const investments = holdings.filter((h) => h.kind === 'inversion');
  const months = lastNMonths(12);
  const nw = netWorthSeries(holdings, months);
  return (
    <div>
      <Card className="mb-3">
        <p className="text-xs font-medium text-ink-400">Patrimonio neto</p>
        <p className="text-3xl font-bold tabular-nums tracking-tight">{fmtMoney(assets - debts)}</p>
        <p className="mt-1 text-sm text-ink-400">
          Activos {fmtMoney(assets)} · Deudas {fmtMoney(debts)}
        </p>
        {nw.filter((v) => v !== null).length > 1 && (
          <div className="mt-3">
            <LineChart labels={months.map(fmtMonthShort)} series={[{ name: 'Patrimonio', color: '#a78bfa', values: nw }]} unit=" €" height={120} />
          </div>
        )}
      </Card>
      <div className="mb-2 flex justify-between">
        <p className="pt-1 text-sm text-ink-400">Actualiza los valores de vez en cuando para ver la evolución.</p>
        <Button size="sm" onClick={() => setForm({})} className="shrink-0">
          <Plus size={16} /> Añadir
        </Button>
      </div>
      {!holdings.length ? (
        <Empty title="Sin activos registrados" text="Cuentas, inversiones, inmuebles y deudas." />
      ) : (
        <Card className="!p-0">
          <div className="divide-y divide-ink-100 dark:divide-white/[.05]">
            {holdings
              .sort((a, b) => Object.keys(HOLDING_KINDS).indexOf(a.kind) - Object.keys(HOLDING_KINDS).indexOf(b.kind))
              .map((h) => (
                <button key={h.id} onClick={() => setForm({ item: h })} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px]">{h.name}</p>
                    <p className="text-xs text-ink-400">
                      {HOLDING_KINDS[h.kind]}
                      {h.history.length > 0 && ` · actualizado ${fmtShort([...h.history].sort((a, b) => a.date.localeCompare(b.date)).pop()!.date)}`}
                    </p>
                  </div>
                  <span className={cx('font-semibold tabular-nums', h.kind === 'deuda' && 'text-red-500')}>
                    {h.kind === 'deuda' && '−'}
                    {fmtMoney(h.value)}
                  </span>
                </button>
              ))}
          </div>
        </Card>
      )}
      {investments.length > 0 && (
        <>
          <SectionTitle>Seguimiento de inversiones</SectionTitle>
          <Card className="space-y-3">
            {investments.map((h) => {
              const ret = h.invested > 0 ? ((h.value - h.invested) / h.invested) * 100 : null;
              return (
                <div key={h.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[15px]">{h.name}</p>
                    <p className="text-xs text-ink-400">Aportado {fmtMoney(h.invested)} · Valor {fmtMoney(h.value)}</p>
                  </div>
                  {ret !== null ? <Chip color={ret >= 0 ? '#34d399' : '#f87171'}>{`${ret >= 0 ? '+' : ''}${ret.toFixed(1)}%`}</Chip> : <Chip>Sin aportación</Chip>}
                </div>
              );
            })}
            <p className="text-[11px] text-ink-400">Rentabilidad simple = (valor − aportado) / aportado. No es asesoramiento financiero.</p>
          </Card>
        </>
      )}
      {form && <HoldingForm item={form.item} onClose={() => setForm(null)} />}
    </div>
  );
}

function SavingsForm({ item, onClose }: { item?: SavingsGoal; onClose: () => void }) {
  const [s, setS] = useState({ name: item?.name ?? '', target: item ? String(item.target) : '', current: item ? String(item.current) : '', dueDate: item?.dueDate ?? '', horizon: item?.horizon ?? ('medio' as SavingsGoal['horizon']) });
  const { confirm, toast } = useUI();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(s.target.replace(',', '.'));
    const current = Number(s.current.replace(',', '.') || 0);
    if (!s.name.trim() || !(target > 0) || current < 0) return toast('Revisa el nombre y los importes.', 'error');
    const data = { name: s.name.trim(), target, current, dueDate: s.dueDate, horizon: s.horizon };
    if (item) await db.savings.put({ ...item, ...data, updatedAt: now() });
    else await db.savings.add(stamp(data));
    onClose();
  };
  const del = async () => {
    if (!item || !(await confirm({ title: '¿Eliminar objetivo de ahorro?', confirm: 'Eliminar', danger: true }))) return;
    await db.savings.delete(item.id);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={item ? 'Editar objetivo de ahorro' : 'Nuevo objetivo de ahorro'}
      footer={
        <>
          {item && (
            <Button variant="danger" onClick={del}>
              Eliminar
            </Button>
          )}
          <Button type="submit" form="savings-form" className="flex-1">
            Guardar
          </Button>
        </>
      }
    >
      <form id="savings-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Nombre">
          <Input autoFocus value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} required />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Meta (€)">
            <Input inputMode="decimal" value={s.target} onChange={(e) => setS({ ...s, target: e.target.value })} required />
          </Field>
          <Field label="Ahorrado (€)">
            <Input inputMode="decimal" value={s.current} onChange={(e) => setS({ ...s, current: e.target.value })} />
          </Field>
          <Field label="Plazo">
            <Select value={s.horizon} onChange={(e) => setS({ ...s, horizon: e.target.value as SavingsGoal['horizon'] })} options={(['corto', 'medio', 'largo'] as const).map((v) => ({ value: v, label: HORIZON_LABEL[v] }))} />
          </Field>
          <Field label="Fecha objetivo">
            <Input type="date" value={s.dueDate} onChange={(e) => setS({ ...s, dueDate: e.target.value })} />
          </Field>
        </div>
      </form>
    </Sheet>
  );
}

export function SavingsGoals() {
  const goals = useLiveQuery(() => db.savings.toArray(), []) ?? [];
  const [form, setForm] = useState<{ item?: SavingsGoal } | null>(null);
  const [add, setAdd] = useState<{ g: SavingsGoal; v: string } | null>(null);
  const { toast } = useUI();
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <Button size="sm" onClick={() => setForm({})}>
          <Plus size={16} /> Objetivo de ahorro
        </Button>
      </div>
      {!goals.length ? (
        <Empty icon={<PiggyBank size={26} />} title="Sin objetivos de ahorro" text="Fondo de emergencia, entrada de una casa, un viaje…" />
      ) : (
        <div className="space-y-2">
          {(['corto', 'medio', 'largo'] as const).map((hz) => {
            const list = goals.filter((g) => g.horizon === hz);
            if (!list.length) return null;
            return (
              <div key={hz}>
                <SectionTitle>{HORIZON_LABEL[hz]}</SectionTitle>
                <div className="space-y-2">
                  {list.map((g) => {
                    const pct = Math.min(100, Math.round((g.current / g.target) * 100));
                    const monthsLeft = g.dueDate ? Math.max(1, (Number(g.dueDate.slice(0, 4)) - Number(today().slice(0, 4))) * 12 + Number(g.dueDate.slice(5, 7)) - Number(today().slice(5, 7))) : null;
                    const perMonth = monthsLeft && g.current < g.target ? (g.target - g.current) / monthsLeft : null;
                    return (
                      <Card key={g.id}>
                        <button className="block w-full text-left" onClick={() => setForm({ item: g })}>
                          <div className="flex justify-between gap-2">
                            <p className="font-medium">{g.name}</p>
                            <span className="text-sm font-semibold tabular-nums">{pct}%</span>
                          </div>
                          <ProgressBar value={pct} color="#34d399" className="my-2" height={8} />
                          <p className="text-xs text-ink-400">
                            {fmtMoney(g.current)} de {fmtMoney(g.target)}
                            {g.dueDate && ` · hasta ${fmtShort(g.dueDate)}`}
                            {perMonth !== null && ` · necesitas ${fmtMoney(perMonth)}/mes`}
                          </p>
                        </button>
                        <Button size="sm" variant="secondary" className="mt-2.5 w-full" onClick={() => setAdd({ g, v: '' })}>
                          <Plus size={15} /> Añadir aportación
                        </Button>
                      </Card>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {form && <SavingsForm item={form.item} onClose={() => setForm(null)} />}
      {add && (
        <Sheet open onClose={() => setAdd(null)} title={`Aportar a ${add.g.name}`}>
          <form
            className="space-y-3 pb-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const n = Number(add.v.replace(',', '.'));
              if (!Number.isFinite(n) || n === 0) return toast('Introduce un importe.', 'error');
              await db.savings.update(add.g.id, { current: Math.max(0, Math.round((add.g.current + n) * 100) / 100), updatedAt: now() });
              toast('Aportación registrada');
              setAdd(null);
            }}
          >
            <Field label="Importe (€)" hint="Usa un número negativo para retirar.">
              <Input autoFocus inputMode="decimal" value={add.v} onChange={(e) => setAdd({ ...add, v: e.target.value })} />
            </Field>
            <Button type="submit" className="w-full">
              Guardar
            </Button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
