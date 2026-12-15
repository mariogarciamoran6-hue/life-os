import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Database, Download, HardDrive, History, Moon, Shield, Smartphone, Sparkles, Sun, Trash2, Upload, Monitor } from 'lucide-react';
import { db } from '../db/db';
import { PageHeader } from '../components/Layout';
import { ServerSettings } from '../components/ServerSettings';
import { NotificationSettings } from '../components/NotificationSettings';
import { Button, Card, cx, Field, Input, SectionTitle, Sheet, useUI } from '../components/ui';
import { useSettings } from '../hooks/useSettings';
import { backupFilename, BackupError, buildBackup, countRows, createSnapshot, parseBackup, restoreBackup, shareOrDownload, wipeAll, type BackupFile } from '../lib/backup';
import { countDemo, loadDemo, removeDemo } from '../lib/demo';

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function SettingsPage() {
  const s = useSettings();
  const { confirm, toast } = useUI();
  const [name, setName] = useState(s.name);
  const [storage, setStorage] = useState<{ usage?: number; quota?: number; persisted?: boolean }>({});
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const snapshots = useLiveQuery(() => db.snapshots.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const demoCount = useLiveQuery(() => countDemo(), []) ?? 0;

  useEffect(() => setName(s.name), [s.name]);

  const refreshStorage = async () => {
    try {
      const est = await navigator.storage?.estimate?.();
      const persisted = await navigator.storage?.persisted?.();
      setStorage({ usage: est?.usage, quota: est?.quota, persisted });
    } catch {
      /* API no disponible */
    }
  };
  useEffect(() => {
    refreshStorage();
  }, [snapshots.length]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast((e as Error).message || 'Ha ocurrido un error', 'error');
    } finally {
      setBusy(false);
      refreshStorage();
    }
  };

  const exportNow = () =>
    run(async () => {
      const b = await buildBackup();
      const how = await shareOrDownload(b, backupFilename());
      toast(how === 'shared' ? 'Copia lista para guardar' : 'Copia descargada');
    });

  const onFile = async (f?: File) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!f) return;
    try {
      if (f.size > 200 * 1024 * 1024) throw new BackupError('El archivo es demasiado grande.');
      setPending(parseBackup(await f.text()));
    } catch (e) {
      toast(e instanceof BackupError ? e.message : 'No se pudo leer el archivo.', 'error');
    }
  };

  const doRestore = (mode: 'replace' | 'merge') =>
    run(async () => {
      if (!pending) return;
      if (mode === 'replace' && !(await confirm({ title: '¿Reemplazar todos tus datos?', text: 'Se sustituirán por los de la copia. Antes se guardará una copia interna del estado actual por si necesitas volver atrás.', confirm: 'Reemplazar', danger: true }))) return;
      await restoreBackup(pending, mode);
      setPending(null);
      toast(mode === 'replace' ? 'Copia restaurada' : 'Datos combinados sin duplicados');
    });

  const restoreSnapshot = (id: string) =>
    run(async () => {
      const snap = await db.snapshots.get(id);
      if (!snap) return;
      if (!(await confirm({ title: '¿Volver a este punto?', text: `Tus datos actuales se sustituirán por los del ${new Date(snap.createdAt).toLocaleString('es-ES')}. Antes se guardará una copia del estado actual.`, confirm: 'Restaurar', danger: true }))) return;
      await restoreBackup(parseBackup(snap.data), 'replace');
      toast('Datos restaurados');
    });

  const wipe = () =>
    run(async () => {
      if (!(await confirm({ title: '¿Borrar TODOS tus datos?', text: 'Se eliminará todo lo guardado en este dispositivo, incluidas las copias internas. Te recomendamos exportar una copia antes. No se puede deshacer.', confirm: 'Borrar todo', danger: true }))) return;
      if (!(await confirm({ title: 'Confirmación final', text: 'LIFE OS quedará vacía, como recién instalada.', confirm: 'Sí, borrar todo', danger: true }))) return;
      await wipeAll();
      try {
        localStorage.clear();
      } catch {
        /* nada */
      }
      toast('Todos los datos se han borrado');
    });

  const requestPersist = () =>
    run(async () => {
      const ok = await navigator.storage?.persist?.();
      toast(ok ? 'Almacenamiento persistente activado' : 'El navegador no lo ha concedido (ver nota abajo)', ok ? 'ok' : 'error');
    });

  const lastSnapshot = snapshots[0];

  return (
    <div>
      <PageHeader back title="Ajustes y datos" />

      <SectionTitle>Perfil y apariencia</SectionTitle>
      <Card className="space-y-4">
        <Field label="Tu nombre (para el saludo)">
          <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== s.name && s.set('name', name.trim()).then(() => toast('Nombre guardado'))} maxLength={40} />
        </Field>
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-ink-500 dark:text-ink-300">Tema</p>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['dark', 'Oscuro', Moon],
                ['light', 'Claro', Sun],
                ['system', 'Sistema', Monitor],
              ] as const
            ).map(([v, l, Icon]) => (
              <button key={v} onClick={() => s.set('theme', v)} className={cx('flex flex-col items-center gap-1.5 rounded-xl border py-3 text-sm font-medium transition', s.theme === v ? 'border-accent bg-accent/10 text-accent' : 'border-ink-200 dark:border-white/[.08]')} aria-pressed={s.theme === v}>
                <Icon size={18} />
                {l}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <SectionTitle>Copias de seguridad</SectionTitle>
      <Card className="space-y-3">
        <p className="text-sm text-ink-500 dark:text-ink-300">Exporta tus datos a un archivo JSON y guárdalo en un lugar seguro (Archivos de iCloud, Google Drive, tu ordenador…). Te recomendamos hacerlo cada semana.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={exportNow} disabled={busy}>
            <Download size={17} /> Exportar JSON
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Upload size={17} /> Importar copia
          </Button>
        </div>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="import-input" />
      </Card>

      <Card className="mt-3">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 font-medium">
            <History size={17} /> Copias internas automáticas
          </p>
          <Button size="sm" variant="ghost" onClick={() => run(async () => void ((await createSnapshot('manual')) ? toast('Punto de restauración creado') : toast('No hay datos que guardar', 'error')))}>
            Crear ahora
          </Button>
        </div>
        <p className="mt-1 text-xs text-ink-400">LIFE OS guarda una al día y otra antes de cada importación (máximo 10). Viven en este mismo dispositivo: no sustituyen a exportar.</p>
        <div className="mt-2 divide-y divide-ink-100 dark:divide-white/[.05]">
          {snapshots.map((sn) => (
            <div key={sn.id} className="flex items-center gap-2 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p>{new Date(sn.createdAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                <p className="text-xs text-ink-400">
                  {{ auto: 'Automática', manual: 'Manual', 'antes-de-importar': 'Antes de importar', 'antes-de-borrar': 'Antes de borrar' }[sn.reason]} · {fmtBytes(sn.size)}
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => run(async () => void (await shareOrDownload(JSON.parse(sn.data), `lifeos-punto-${sn.createdAt.slice(0, 10)}.json`)))} aria-label="Descargar copia interna">
                <Download size={15} />
              </Button>
              <Button size="sm" variant="secondary" onClick={() => restoreSnapshot(sn.id)}>
                Restaurar
              </Button>
            </div>
          ))}
          {!snapshots.length && <p className="py-2 text-sm text-ink-400">Todavía no hay copias internas.</p>}
        </div>
      </Card>

      <SectionTitle>Dónde se guardan tus datos</SectionTitle>
      <Card className="space-y-3 text-sm text-ink-600 dark:text-ink-200">
        <p className="flex gap-2">
          <Shield size={18} className="mt-0.5 shrink-0 text-emerald-500" />
          <span>
            Todo se guarda <b>solo en este dispositivo y navegador</b>, en una base de datos local (IndexedDB). LIFE OS no tiene servidor, no usa cuentas, no envía tus datos a nadie y no incluye analítica ni publicidad.
          </span>
        </p>
        <p className="flex gap-2">
          <HardDrive size={18} className="mt-0.5 shrink-0 text-accent" />
          <span>
            Espacio usado: <b>{storage.usage !== undefined ? fmtBytes(storage.usage) : 'desconocido'}</b>
            {storage.quota ? ` de ${fmtBytes(storage.quota)} disponibles` : ''}. Almacenamiento persistente: <b>{storage.persisted === undefined ? 'no disponible' : storage.persisted ? 'activado' : 'no activado'}</b>.
          </span>
        </p>
        {storage.persisted === false && (
          <Button size="sm" variant="secondary" onClick={requestPersist}>
            <Database size={15} /> Pedir almacenamiento persistente
          </Button>
        )}
        <div className="rounded-xl bg-amber-500/10 p-3 text-[13px] leading-relaxed text-amber-700 dark:text-amber-300">
          <p className="mb-1 font-semibold">Limitaciones importantes</p>
          <ul className="list-disc space-y-1 pl-4">
            <li>Los datos no se sincronizan entre dispositivos. El móvil y el ordenador tienen datos distintos; usa exportar/importar para pasarlos.</li>
            <li>Si borras los datos del navegador o desinstalas la app, se pierden. Exporta copias con regularidad.</li>
            <li>
              En iPhone, Safari puede borrar los datos de webs <b>no instaladas</b> tras 7 días sin uso. Instala LIFE OS en la pantalla de inicio para evitarlo: las apps instaladas quedan excluidas de ese borrado.
            </li>
            <li>La versión instalada y la abierta en Safari tienen almacenes separados en iOS.</li>
          </ul>
        </div>
        {lastSnapshot && <p className="text-xs text-ink-400">Última copia interna: {new Date(lastSnapshot.createdAt).toLocaleString('es-ES')}</p>}
      </Card>

      <InstallCard />

      <NotificationSettings />

      <ServerSettings />

      <SectionTitle>Datos de ejemplo</SectionTitle>
      <Card className="space-y-3">
        <p className="text-sm text-ink-500 dark:text-ink-300">Datos ficticios para probar la app, marcados con «(ejemplo)». Al eliminarlos no se toca nada de lo que hayas creado tú.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => run(async () => (await loadDemo(), toast('Datos de ejemplo cargados')))}>
            <Sparkles size={16} /> Cargar
          </Button>
          <Button
            variant="secondary"
            disabled={busy || !demoCount}
            onClick={() =>
              run(async () => {
                if (!(await confirm({ title: `¿Eliminar ${demoCount} registros de ejemplo?`, confirm: 'Eliminar', danger: true }))) return;
                await removeDemo();
                toast('Datos de ejemplo eliminados');
              })
            }
          >
            <Trash2 size={16} /> Eliminar ({demoCount})
          </Button>
        </div>
      </Card>

      <SectionTitle>Zona peligrosa</SectionTitle>
      <Card className="space-y-3">
        <p className="text-sm text-ink-500 dark:text-ink-300">Exporta una copia y borra todo para empezar desde cero.</p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={exportNow} disabled={busy}>
            <Download size={16} /> Exportar
          </Button>
          <Button variant="danger" onClick={wipe} disabled={busy}>
            <Trash2 size={16} /> Borrar todo
          </Button>
        </div>
      </Card>

      <p className="mt-8 text-center text-xs text-ink-400">LIFE OS · versión {__APP_VERSION__} · datos 100 % locales</p>

      {pending && (
        <Sheet open onClose={() => setPending(null)} title="Importar copia">
          <div className="space-y-3 pb-4 text-[15px]">
            <p>
              Copia del <b>{pending.exportedAt ? new Date(pending.exportedAt).toLocaleString('es-ES') : 'fecha desconocida'}</b> con <b>{countRows(pending)}</b> registros.
            </p>
            <Button className="w-full" onClick={() => doRestore('replace')} disabled={busy}>
              Reemplazar mis datos por la copia
            </Button>
            <Button variant="secondary" className="w-full" onClick={() => doRestore('merge')} disabled={busy}>
              Combinar (añadir sin duplicar)
            </Button>
            <p className="text-xs text-ink-400">«Combinar» añade lo que no tienes y actualiza los registros con el mismo identificador; no borra nada. En ambos casos se guarda antes una copia interna del estado actual.</p>
          </div>
        </Sheet>
      )}
    </div>
  );
}

interface BIPEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

let deferred: BIPEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BIPEvent;
  });
}

function InstallCard() {
  const [canPrompt, setCanPrompt] = useState(!!deferred);
  const standalone = isStandalone();
  useEffect(() => {
    const h = () => setCanPrompt(true);
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  return (
    <>
      <SectionTitle>Instalar en el móvil</SectionTitle>
      <Card className="space-y-2 text-sm text-ink-600 dark:text-ink-200">
        {standalone ? (
          <p className="flex items-center gap-2">
            <Smartphone size={17} className="text-emerald-500" /> LIFE OS está instalada y funciona sin conexión.
          </p>
        ) : (
          <>
            {canPrompt && (
              <Button
                className="w-full"
                onClick={async () => {
                  await deferred?.prompt();
                  deferred = null;
                  setCanPrompt(false);
                }}
              >
                <Smartphone size={17} /> Instalar LIFE OS
              </Button>
            )}
            <p className="font-medium">iPhone / iPad (Safari)</p>
            <ol className="list-decimal space-y-0.5 pl-5 text-ink-500 dark:text-ink-300">
              <li>Abre esta página en Safari.</li>
              <li>Pulsa el botón Compartir (el cuadrado con la flecha hacia arriba).</li>
              <li>Elige «Añadir a pantalla de inicio» y confirma.</li>
            </ol>
            <p className="pt-1 font-medium">Android (Chrome)</p>
            <p className="text-ink-500 dark:text-ink-300">Menú ⋮ → «Instalar aplicación» o «Añadir a pantalla de inicio».</p>
            {isIOS() && <p className="text-xs text-amber-600 dark:text-amber-300">Importante en iPhone: los datos que crees en Safari no aparecen en la app instalada. Instálala antes de empezar a usarla en serio.</p>}
          </>
        )}
      </Card>
    </>
  );
}
