import { useCallback, useEffect, useRef, useState } from 'react';

export type RecState = 'idle' | 'recording' | 'paused' | 'stopped';

/** Formato que soporta el navegador (Safari en iPhone: audio/mp4; Chrome: audio/webm). */
function pickMime(): string {
  const c = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  if (typeof MediaRecorder === 'undefined') return '';
  return c.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
}

export function recorderSupported() {
  return typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export function useRecorder() {
  const [state, setState] = useState<RecState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<number[]>([]);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const raf = useRef<number>(0);
  const tick = useRef<number>(0);
  const acc = useRef(0); // ms acumulados (sin pausas)
  const since = useRef(0);

  const cleanup = useCallback(() => {
    cancelAnimationFrame(raf.current);
    clearInterval(tick.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const start = async () => {
    setError(null);
    setBlob(null);
    setLevel([]);
    if (!recorderSupported()) {
      setError('Este navegador no permite grabar audio. Usa «Subir audio» o el atajo «Diario de voz».');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      const mime = pickMime();
      const r = new MediaRecorder(s, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        setBlob(new Blob(chunks.current, { type: r.mimeType || mime || 'audio/mp4' }));
        cleanup();
      };
      r.onerror = () => setError('La grabación se ha interrumpido.');
      r.start(1000);
      rec.current = r;
      acc.current = 0;
      since.current = Date.now();
      tick.current = window.setInterval(() => setElapsed(Math.floor((acc.current + (rec.current?.state === 'recording' ? Date.now() - since.current : 0)) / 1000)), 250);
      // forma de onda
      try {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new Ctx();
        audioCtx.current = ctx;
        void ctx.resume?.().catch(() => {});
        const an = ctx.createAnalyser();
        an.fftSize = 512;
        ctx.createMediaStreamSource(s).connect(an);
        const buf = new Uint8Array(an.fftSize);
        let last = 0;
        const loop = (t: number) => {
          raf.current = requestAnimationFrame(loop);
          if (t - last < 70) return;
          last = t;
          an.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += (v - 128) ** 2;
          const rms = Math.min(1, Math.sqrt(sum / buf.length) / 40);
          setLevel((l) => [...l.slice(-59), rec.current?.state === 'recording' ? rms : 0]);
        };
        raf.current = requestAnimationFrame(loop);
      } catch {
        /* sin forma de onda: la grabación funciona igual */
      }
      setElapsed(0);
      setState('recording');
    } catch (e) {
      cleanup();
      const name = (e as Error).name;
      setError(
        name === 'NotAllowedError'
          ? 'No hay permiso para usar el micrófono. En el iPhone: Ajustes → Safari → Micrófono (o Ajustes → LIFE OS) y permite el acceso.'
          : name === 'NotFoundError'
            ? 'No se ha encontrado ningún micrófono.'
            : `No se ha podido empezar a grabar (${(e as Error).message}).`,
      );
    }
  };

  const pause = () => {
    if (rec.current?.state !== 'recording') return;
    rec.current.pause();
    acc.current += Date.now() - since.current;
    setState('paused');
  };
  const resume = () => {
    if (rec.current?.state !== 'paused') return;
    rec.current.resume();
    since.current = Date.now();
    setState('recording');
  };
  const stop = () => {
    const r = rec.current;
    if (!r || r.state === 'inactive') return;
    if (r.state === 'recording') acc.current += Date.now() - since.current;
    setElapsed(Math.floor(acc.current / 1000));
    r.stop();
    setState('stopped');
  };
  const reset = () => {
    cleanup();
    rec.current = null;
    setBlob(null);
    setElapsed(0);
    setLevel([]);
    setState('idle');
  };

  return { state, elapsed, blob, error, level, start, pause, resume, stop, reset };
}

export const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
