import { useEffect, useState } from 'react';
import { Bell, BellOff, CheckCircle2, Info, Loader2, Send, XCircle } from 'lucide-react';
import { useNotifyPrefs } from '../hooks/useNotifyPrefs';
import { useServer } from '../hooks/useServer';
import { disableNotifications, enableNotifications, lastSync, permission, sendTest, serverStatus, setPrefs, showLocal, support, syncReminders, type SyncState } from '../lib/notify';
import { leadLabel } from './forms';
import { Button, Card, Field, SectionTitle, Select, Toggle, useUI } from './ui';

const LEADS = [5, 10, 15, 30, 60, 120, 1440];

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1">
      <span>
        <span className="block text-[15px]">{label}</span>
        {hint && <span className="block text-xs text-ink-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function NotificationSettings() {
  const prefs = useNotifyPrefs();
  const server = useServer();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [perm, setPerm] = useState(permission());
  const [sync, setSync] = useState<SyncState | null>(lastSync());
  const [srv, setSrv] = useState<Awaited<ReturnType<typeof serverStatus>> | null>(null);
  const sup = support();

  useEffect(() => {
    const on = () => setSync(lastSync());
    window.addEventListener('lifeos-reminders', on);
    return () => window.removeEventListener('lifeos-reminders', on);
  }, []);
  useEffect(() => {
    if (prefs.enabled && server) serverStatus().then(setSrv).catch(() => setSrv(null));
  }, [prefs.enabled, server, sync]);

  const toggle = async (v: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      if (v) {
        const r = await enableNotifications();
        setMsg({ ok: r.ok, text: r.message });
      } else {
        await disableNotifications();
        setMsg({ ok: true, text: 'Notificaciones desactivadas. Se han cancelado los recordatorios pendientes.' });
      }
    } finally {
      setPerm(permission());
      setSync(lastSync());
      setBusy(false);
    }
  };

  const test = async (delay: number) => {
    setBusy(true);
    try {
      if (!server || !srv?.subscribed) {
        const ok = await showLocal('LIFE OS · prueba', 'Las notificaciones locales funcionan en este dispositivo.', './#/ajustes');
        toast(ok ? 'Notificación local enviada' : 'No se ha podido mostrar la notificación', ok ? 'ok' : 'error');
      } else {
        const r = await sendTest(delay);
        toast(delay ? `Programada para las ${new Date(r.fireAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}. Cierra LIFE OS o bloquea el móvil.` : 'Enviada desde el servidor');
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const permLabel = perm === 'granted' ? 'Concedido' : perm === 'denied' ? 'Denegado' : perm === 'default' ? 'Sin solicitar' : 'No disponible';
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <>
      <SectionTitle>Notificaciones y recordatorios</SectionTitle>
      <Card className="space-y-3">
        <Row label="Activar notificaciones" hint={busy ? 'Configurando…' : undefined}>
          <Toggle label="Activar notificaciones" checked={prefs.enabled && perm === 'granted'} onChange={toggle} />
        </Row>
        {msg && (
          <p className={`flex gap-2 text-sm ${msg.ok ? 'text-emerald-500' : 'text-red-500'}`}>
            {msg.ok ? <CheckCircle2 size={18} className="shrink-0" /> : <XCircle size={18} className="shrink-0" />}
            {msg.text}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-ink-50 p-2.5 dark:bg-white/[.04]">
            <p className="text-ink-400">Permiso del dispositivo</p>
            <p className={`font-semibold ${perm === 'granted' ? 'text-emerald-500' : perm === 'denied' ? 'text-red-500' : ''}`}>{permLabel}</p>
          </div>
          <div className="rounded-xl bg-ink-50 p-2.5 dark:bg-white/[.04]">
            <p className="text-ink-400">Avisos con la app cerrada</p>
            <p className={`font-semibold ${srv?.subscribed ? 'text-emerald-500' : ''}`}>{!server ? 'Falta el servidor' : srv?.subscribed ? `Activos · ${srv.pending} programados` : prefs.enabled ? 'No activos' : 'Desactivados'}</p>
          </div>
        </div>
        {srv?.lastError && <p className="text-sm text-red-500">{srv.lastError}</p>}
        {sync && !sync.ok && <p className="text-sm text-amber-500">No se han podido actualizar los avisos: {sync.error}</p>}

        <Field label="Aviso predeterminado de las tareas">
          <Select value={String(prefs.defaultLead)} onChange={(e) => setPrefs({ defaultLead: Number(e.target.value) })} options={LEADS.map((m) => ({ value: String(m), label: leadLabel(m) }))} />
        </Field>
        <p className="-mt-1 text-xs text-ink-400">Cada tarea puede tener su propio aviso (o ninguno) al editarla. Solo se avisa de tareas con fecha y hora.</p>
        <Row label="Al crear un objetivo">
          <Toggle label="Notificar al crear un objetivo" checked={prefs.onGoal} onChange={(v) => setPrefs({ onGoal: v })} />
        </Row>
        <Row label="Al crear una tarea">
          <Toggle label="Notificar al crear una tarea" checked={prefs.onTask} onChange={(v) => setPrefs({ onTask: v })} />
        </Row>
        <Row label="Mostrar el texto de la tarea" hint="Si lo desactivas, el aviso dirá solo «Tienes una tarea pendiente».">
          <Toggle label="Mostrar el texto de la tarea" checked={prefs.privacy === 'detalle'} onChange={(v) => setPrefs({ privacy: v ? 'detalle' : 'generico' }).then(() => syncReminders(true))} />
        </Row>

        {prefs.enabled && perm === 'granted' && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => test(0)} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Probar ahora
            </Button>
            {server && srv?.subscribed && (
              <Button size="sm" variant="secondary" onClick={() => test(60)} disabled={busy}>
                <Bell size={15} /> Probar en 1 minuto (con la app cerrada)
              </Button>
            )}
          </div>
        )}
        <p className="text-xs text-ink-400">Zona horaria de este dispositivo: {tz}. Los avisos usan la hora local; si viajas, se recalculan al abrir la app.</p>
      </Card>

      <Card className="mt-3 space-y-2 text-sm text-ink-600 dark:text-ink-200">
        <p className="flex items-center gap-2 font-semibold text-ink-900 dark:text-white">
          <Info size={17} className="text-accent" /> Cómo funcionan en el iPhone
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Necesitan iOS 16.4 o posterior y abrir LIFE OS desde su icono de la pantalla de inicio (no desde Safari).{sup === 'ios-not-installed' && <b> Ahora mismo estás en Safari.</b>}</li>
          <li>Si denegaste el permiso: Ajustes del iPhone → Notificaciones → LIFE OS → Permitir notificaciones.</li>
          <li>Los recordatorios con la app cerrada los envía tu servidor de Cloudflare a su hora a través del servicio de notificaciones de Apple. Para ello el servidor guarda la hora del aviso, el texto del aviso y un identificador de la tarea; nada más. Se borran tras enviarse.</li>
          <li>Si el móvil no tiene conexión a la hora del aviso, Apple lo entrega en cuanto vuelva (hasta 1 hora). Si cambias tareas sin conexión, los avisos se actualizan al volver a conectarte.</li>
          <li>El modo concentración o «No molestar» del iPhone puede silenciarlas.</li>
        </ul>
        {!prefs.enabled && (
          <p className="flex items-center gap-2 text-xs text-ink-400">
            <BellOff size={14} /> Mientras estén desactivadas, no se envía nada al servidor.
          </p>
        )}
      </Card>
    </>
  );
}
