/** Servidor local que ejecuta el MISMO código del Worker con una IA simulada, para las pruebas E2E. */
import { createServer, type Server } from 'node:http';
import type { AIProvider } from '../worker/src/ai';
import { handle } from '../worker/src/handler';
import { MemoryStore } from '../worker/src/memory-store';

export const TOKEN = 'e2e'.repeat(12);
export const TRANSCRIPT =
  'Hoy he terminado el informe para el cliente y he corrido 8 km por la tarde. Me he distraído demasiado con el móvil por la mañana. He aprendido que si empiezo por lo difícil rindo más. He gastado 45 euros en la cena con mis amigos. Mañana quiero estudiar dos horas de inglés.';

export const ANALYSIS = {
  titulo: 'Informe y carrera',
  resumen: 'Hoy has terminado el informe y has corrido 8 km.',
  logros: [
    { texto: 'Terminaste el informe del cliente', evidencia: 'he terminado el informe para el cliente', pilar: 'trabajo' },
    { texto: 'Fuiste al gimnasio por la mañana', evidencia: 'fui al gimnasio a primera hora', pilar: 'salud' },
  ],
  mejoras: [{ texto: 'Reducir el tiempo con el móvil por la mañana', evidencia: 'Me he distraído demasiado con el móvil' }],
  aprendizajes: [{ texto: 'Empezar por lo difícil te hace rendir más', evidencia: 'si empiezo por lo difícil rindo más' }],
  pilares: [
    { pilar: 'trabajo', nota: 'Informe terminado', evidencia: 'he terminado el informe' },
    { pilar: 'salud', nota: 'Carrera de 8 km', evidencia: 'he corrido 8 km por la tarde' },
  ],
  acciones: [
    { tipo: 'gasto', texto: 'Cena con amigos', pilar: 'finanzas', importe: 45, evidencia: 'He gastado 45 euros en la cena' },
    { tipo: 'entreno', texto: 'Carrera 8 km', pilar: 'salud', evidencia: 'he corrido 8 km por la tarde' },
  ],
  manana: [{ texto: 'Estudiar inglés 2 horas', pilar: 'formacion', motivo: 'Lo has dicho en tu diario' }],
  reflexion: 'Has cerrado algo importante y te has movido.',
};

export function startMock(port = 8787): Promise<{ server: Server; store: MemoryStore }> {
  const store = new MemoryStore();
  const ai: AIProvider = {
    name: 'IA simulada (pruebas)',
    transcribe: async () => TRANSCRIPT,
    json: async () => ANALYSIS,
    text: async () => 'Respuesta de prueba basada en tus datos.',
  };
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
    const r = await handle(new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body }), {
      token: TOKEN,
      allowedOrigins: ['http://localhost:4173'],
      store,
      ai,
    });
    res.writeHead(r.status, Object.fromEntries(r.headers.entries()));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  return new Promise((ok) => server.listen(port, () => ok({ server, store })));
}
