import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { Link } from 'react-router-dom';
import { CheckCircle2, Copy, KeyRound, Server, ShieldCheck, Smartphone, XCircle } from 'lucide-react';
import { useServer } from '../hooks/useServer';
import { DEFAULT_SERVER_URL, generateToken, ping, setServer } from '../lib/api';
import { Button, Card, Field, Input, SectionTitle, useUI } from './ui';

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function ServerSettings() {
  const cfg = useServer();
  const { toast, confirm } = useUI();
  const [url, setUrl] = useState(cfg?.url ?? DEFAULT_SERVER_URL);
  const [token, setToken] = useState(cfg?.token ?? '');
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const save = () => {
    if (!/^https:\/\//.test(url.trim()) && !/^http:\/\/localhost/.test(url.trim())) return toast('La dirección debe empezar por https://', 'error');
    if (token.trim().length < 24) return toast('La llave debe tener al menos 24 caracteres. Pulsa «Generar».', 'error');
    setServer({ url: url.trim(), token: token.trim() });
    toast('Guardado en este dispositivo');
  };
  const test = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const r = await ping({ url: url.trim().replace(/\/+$/, ''), token: token.trim() });
      setStatus({ ok: true, msg: r.ia ? 'Conexión correcta. Transcripción y análisis con IA disponibles.' : 'Conexión correcta. La IA no está activada en el servidor.' });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const gen = async () => {
    if (token && !(await confirm({ title: '¿Generar una llave nueva?', text: 'La anterior dejará de funcionar cuando actualices el secreto LIFEOS_TOKEN en GitHub y en tus atajos.', confirm: 'Generar' }))) return;
    const t = generateToken();
    setToken(t);
    setShow(true);
    if (await copy(t)) toast('Llave generada y copiada');
  };
  const remove = async () => {
    if (!(await confirm({ title: '¿Desconectar el servidor?', text: 'Se borra la dirección y la llave de este dispositivo. Tus datos no se tocan.', confirm: 'Desconectar', danger: true }))) return;
    setServer(null);
    setToken('');
    setStatus(null);
  };

  return (
    <>
      <SectionTitle>Captura rápida y diario por voz</SectionTitle>
      <Card className="space-y-4">
        <div className="flex gap-3 text-sm text-ink-600 dark:text-ink-200">
          <Server size={20} className="mt-0.5 shrink-0 text-accent" />
          <p>
            Para recibir notas desde el atajo del iPhone y transcribir audios, LIFE OS usa tu propio servidor en Cloudflare. Es opcional: sin él, todo lo demás funciona igual.
          </p>
        </div>
        <Field label="Dirección del servidor">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        </Field>
        <Field label="Llave personal" hint="Se guarda solo en este dispositivo. No se incluye en las copias de seguridad.">
          <div className="flex gap-2">
            <Input aria-label="Llave personal" value={token} type={show ? 'text' : 'password'} onChange={(e) => setToken(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="Pulsa Generar" />
            <Button variant="secondary" type="button" onClick={() => setShow((s) => !s)}>
              {show ? 'Ocultar' : 'Ver'}
            </Button>
          </div>
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={gen}>
            <KeyRound size={16} /> Generar
          </Button>
          {token && (
            <Button variant="secondary" onClick={async () => toast((await copy(token)) ? 'Llave copiada' : 'No se pudo copiar', 'ok')}>
              <Copy size={16} /> Copiar llave
            </Button>
          )}
          <Button onClick={save}>Guardar</Button>
          <Button variant="secondary" onClick={test} disabled={busy || !token}>
            {busy ? 'Probando…' : 'Probar conexión'}
          </Button>
          {cfg && (
            <Button variant="ghost" onClick={remove}>
              Desconectar
            </Button>
          )}
        </div>
        {status && (
          <p className={`flex items-start gap-2 text-sm ${status.ok ? 'text-emerald-500' : 'text-red-500'}`}>
            {status.ok ? <CheckCircle2 size={18} className="shrink-0" /> : <XCircle size={18} className="shrink-0" />}
            {status.msg}
          </p>
        )}
        <Link to="/atajos" className="flex items-center gap-2 text-sm font-medium text-accent">
          <Smartphone size={16} /> Configurar el servidor y los atajos del iPhone, paso a paso
        </Link>
      </Card>

      <Card className="mt-3 space-y-2 text-sm text-ink-600 dark:text-ink-200">
        <p className="flex items-center gap-2 font-semibold text-ink-900 dark:text-white">
          <ShieldCheck size={18} className="text-emerald-500" /> Quién procesa qué
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Tus datos (objetivos, tareas, diario…) siguen guardados solo en este dispositivo.</li>
          <li>Lo que envías con el atajo espera en tu servidor de Cloudflare hasta que la app lo descarga; después se borra de allí.</li>
          <li>Los audios del diario se envían a Cloudflare Workers AI (modelo Whisper) para transcribirlos. El audio no se guarda en el servidor.</li>
          <li>El análisis del día lo hace Cloudflare Workers AI (modelo Llama 3.3) solo cuando pulsas «Analizar con IA». Puedes usar el análisis básico, que funciona sin enviar nada.</li>
          <li>Cloudflare es el único servicio externo. Su plan gratuito incluye 10.000 «neuronas» de IA al día; un día normal de diario usa una parte pequeña.</li>
        </ul>
      </Card>
      <AudioStorage />
    </>
  );
}

function AudioStorage() {
  const clips = useLiveQuery(() => db.audio.toArray(), []) ?? [];
  const { confirm, toast } = useUI();
  const bytes = clips.reduce((a, c) => a + (c.blob?.size ?? 0), 0);
  const wipe = async () => {
    if (!(await confirm({ title: '¿Borrar todos los audios del diario?', text: 'Se conservan las transcripciones y los análisis. No se puede deshacer.', confirm: 'Borrar audios', danger: true }))) return;
    await db.transaction('rw', db.audio, db.journal, async () => {
      await db.audio.clear();
      await db.journal.toCollection().modify((e) => {
        delete e.audioId;
      });
    });
    toast('Audios borrados');
  };
  return (
    <Card className="mt-3 flex items-center gap-3 text-sm">
      <div className="flex-1">
        <p className="font-medium">Audios del diario</p>
        <p className="text-xs text-ink-400">
          {clips.length} {clips.length === 1 ? 'audio' : 'audios'} · {(bytes / 1048576).toFixed(1)} MB en este dispositivo. No se incluyen en las copias JSON.
        </p>
      </div>
      {clips.length > 0 && (
        <Button variant="danger" size="sm" onClick={wipe}>
          Borrar
        </Button>
      )}
    </Card>
  );
}
