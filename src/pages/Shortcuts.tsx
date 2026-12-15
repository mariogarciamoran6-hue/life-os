import type { ReactNode } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { PageHeader } from '../components/Layout';
import { ServerSettings } from '../components/ServerSettings';
import { Card, SectionTitle, useUI } from '../components/ui';
import { useServer } from '../hooks/useServer';
import { DEFAULT_SERVER_URL } from '../lib/api';

const REPO_SECRETS = 'https://github.com/mariogarciamoran6-hue/life-os/settings/secrets/actions/new';
const WORKFLOW = 'https://github.com/mariogarciamoran6-hue/life-os/actions/workflows/deploy-worker.yml';

function CopyValue({ value, label }: { value: string; label?: string }) {
  const { toast } = useUI();
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast('Copiado');
        } catch {
          toast('No se pudo copiar', 'error');
        }
      }}
      className="mt-1 flex w-full items-center gap-2 rounded-lg bg-ink-100 px-3 py-2 text-left font-mono text-[13px] dark:bg-white/[.06]"
    >
      <span className="min-w-0 flex-1 break-all">{label ?? value}</span>
      <Copy size={14} className="shrink-0 text-ink-400" />
    </button>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/15 text-xs font-bold text-accent">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5">{children}</div>
    </li>
  );
}

const Btn = ({ children }: { children: ReactNode }) => <b className="text-ink-900 dark:text-white">{children}</b>;

export function ShortcutsPage() {
  const cfg = useServer();
  const base = cfg?.url ?? DEFAULT_SERVER_URL;
  const tokenLabel = cfg ? 'Bearer ••••••••  (toca para copiar)' : undefined;
  const bearer = cfg ? `Bearer ${cfg.token}` : 'Bearer TU_LLAVE';

  return (
    <>
      <PageHeader title="Atajos del iPhone" subtitle="Captura y diario de voz sin abrir la app" back />

      <SectionTitle>1 · Activar tu llave en el servidor (una sola vez)</SectionTitle>
      <Card className="text-sm text-ink-600 dark:text-ink-200">
        <ol className="space-y-3">
          <Step n={1}>
            Más abajo, en <Btn>Captura rápida y diario por voz</Btn>, pulsa <Btn>Generar</Btn> y después <Btn>Guardar</Btn>. La llave queda copiada.
          </Step>
          <Step n={2}>
            Abre{' '}
            <a className="inline-flex items-center gap-1 font-medium text-accent" href={REPO_SECRETS} target="_blank" rel="noreferrer">
              los secretos de GitHub <ExternalLink size={12} />
            </a>
            , crea uno llamado <code className="font-mono">LIFEOS_TOKEN</code> y pega la llave como valor.
          </Step>
          <Step n={3}>
            Abre{' '}
            <a className="inline-flex items-center gap-1 font-medium text-accent" href={WORKFLOW} target="_blank" rel="noreferrer">
              el despliegue del servidor <ExternalLink size={12} />
            </a>
            , pulsa <Btn>Run workflow</Btn> y espera a que termine (≈1 min).
          </Step>
          <Step n={4}>
            Vuelve aquí y pulsa <Btn>Probar conexión</Btn>. Debe salir «Conexión correcta».
          </Step>
        </ol>
      </Card>

      <ServerSettings />

      <SectionTitle>2 · Atajo «LIFE OS» (capturar texto o voz)</SectionTitle>
      <Card className="text-sm text-ink-600 dark:text-ink-200">
        <ol className="space-y-3">
          <Step n={1}>
            Abre la app <Btn>Atajos</Btn> → pestaña <Btn>Atajos</Btn> → <Btn>+</Btn>. Ponle de nombre <Btn>LIFE OS</Btn> (así podrás decir «Oye Siri, LIFE OS»).
          </Step>
          <Step n={2}>
            Añade la acción <Btn>Pedir entrada</Btn>. Tipo: <Btn>Texto</Btn>. Pregunta: «¿Qué quieres guardar?». (Puedes dictar con el micrófono del teclado.)
          </Step>
          <Step n={3}>
            Añade <Btn>Obtener contenido de URL</Btn> y pega esta dirección:
            <CopyValue value={`${base}/v1/capture`} />
            Toca la flecha <Btn>›</Btn> de la acción y configura:
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                Método: <Btn>POST</Btn>
              </li>
              <li>
                Encabezados → <Btn>Añadir nuevo encabezado</Btn>: clave <code className="font-mono">Authorization</code>, valor:
                <CopyValue value={bearer} label={tokenLabel} />
              </li>
              <li>
                Cuerpo de la solicitud: <Btn>JSON</Btn> → <Btn>Añadir nuevo campo</Btn> → <Btn>Texto</Btn>. Clave <code className="font-mono">text</code>, valor: la variable <Btn>Entrada proporcionada</Btn>.
              </li>
            </ul>
          </Step>
          <Step n={4}>
            Añade <Btn>Obtener valor del diccionario</Btn>: obtener <Btn>Valor</Btn> para la clave <code className="font-mono">mensaje</code> en <Btn>Contenido de la URL</Btn>.
          </Step>
          <Step n={5}>
            Añade <Btn>Mostrar notificación</Btn> con la variable <Btn>Valor del diccionario</Btn>. Verás «✓ Recibido en LIFE OS» y la propuesta, o el motivo del error.
          </Step>
          <Step n={6}>
            Para tenerlo a mano: en el atajo, toca el nombre → <Btn>Añadir a pantalla de inicio</Btn>. También puedes asignarlo al botón de Acción o al Centro de control.
          </Step>
        </ol>
        <p className="mt-4 rounded-xl bg-ink-100 p-3 text-xs dark:bg-white/[.05]">
          Si envías lo mismo dos veces en pocos minutos, el servidor lo detecta y no lo duplica. Si no hay cobertura, el atajo mostrará el error y no se perderá nada en LIFE OS: vuelve a lanzarlo cuando tengas conexión.
        </p>
      </Card>

      <SectionTitle>3 · Atajo «Diario de voz» (opcional)</SectionTitle>
      <Card className="text-sm text-ink-600 dark:text-ink-200">
        <p className="mb-3">
          Graba tu día con la grabadora nativa del iPhone, que es la más fiable para audios largos. El audio se transcribe en el servidor y aparece en LIFE OS → Diario como borrador para revisar y analizar.
        </p>
        <ol className="space-y-3">
          <Step n={1}>
            Nuevo atajo llamado <Btn>Diario de voz</Btn>.
          </Step>
          <Step n={2}>
            Añade <Btn>Grabar audio</Btn>. En sus opciones: Calidad de audio <Btn>Normal</Btn>, Iniciar grabación <Btn>Inmediatamente</Btn>, Finalizar grabación <Btn>Al tocar</Btn>.
          </Step>
          <Step n={3}>
            Añade <Btn>Obtener contenido de URL</Btn> con esta dirección:
            <CopyValue value={`${base}/v1/diary-audio`} />
            Método <Btn>POST</Btn>, el mismo encabezado <code className="font-mono">Authorization</code> del atajo anterior, y Cuerpo de la solicitud: <Btn>Archivo</Btn> → la variable <Btn>Audio grabado</Btn>.
          </Step>
          <Step n={4}>
            Igual que antes: <Btn>Obtener valor del diccionario</Btn> (clave <code className="font-mono">mensaje</code>) y <Btn>Mostrar notificación</Btn>.
          </Step>
        </ol>
        <p className="mt-4 rounded-xl bg-ink-100 p-3 text-xs dark:bg-white/[.05]">Límite: 25 MB por audio (unos 25-30 minutos en calidad normal). La transcripción tarda unos segundos por minuto de audio.</p>
      </Card>
    </>
  );
}
