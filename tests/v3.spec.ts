import { createECDH, randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import type { Server } from 'node:http';
import type { MemoryStore } from '../worker/src/memory-store';
import { deliverDue } from '../worker/src/reminders';
import { control, startMock, TOKEN } from './mock-server';

const API = 'http://localhost:8787';
let mock: { server: Server; store: MemoryStore };

test.use({
  permissions: ['microphone', 'notifications'],
  launchOptions: {
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

test.beforeAll(async () => {
  mock = await startMock(8787);
});
test.afterAll(async () => {
  await new Promise((r) => mock.server.close(r));
});
test.beforeEach(() => {
  for (const m of [mock.store.items, mock.store.seen, mock.store.counters, mock.store.subs, mock.store.reminders]) m.clear();
  control.transcribeCalls = 0;
});

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return errors;
}

async function start(page: Page, connect = true) {
  await page.goto('./');
  await page.getByPlaceholder('Tu nombre').fill('Tester');
  await page.getByRole('button', { name: 'Empezar desde cero' }).click();
  await expect(page.getByRole('heading', { name: /Tester/ })).toBeVisible();
  if (connect) await page.evaluate(([url, token]) => localStorage.setItem('lifeos-server', JSON.stringify({ url, token })), [API, TOKEN]);
}

const count = (page: Page, table: string) =>
  page.evaluate(
    (t) =>
      new Promise<number>((ok) => {
        const r = indexedDB.open('lifeos');
        r.onsuccess = () => {
          const q = r.result.transaction(t).objectStore(t).count();
          q.onsuccess = () => ok(q.result);
        };
      }),
    table,
  );

async function save(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

// ============================ A · Inicio con los 8 pilares ============================

test('A · el inicio muestra los 8 pilares con datos reales', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page, false);
  const board = page.getByRole('region', { name: 'Mis 8 pilares' });
  for (const name of ['Visión de vida', 'Trabajo y negocios', 'Finanzas', 'Formación', 'Salud y deporte', 'Desarrollo personal', 'Relaciones y vida social', 'Experiencias y estilo de vida']) {
    await expect(board.getByRole('button', { name: `Abrir ${name}` })).toBeVisible();
  }
  await expect(board.getByText('Todavía no tiene objetivos')).toHaveCount(8);
  await expect(board.getByText(/%/)).toHaveCount(0); // ningún porcentaje inventado

  // objetivo principal de Trabajo con progreso manual
  await page.goto('./#/objetivos');
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre').fill('Conseguir 5 clientes nuevos');
  await dlg.getByLabel('Pilar', { exact: true }).selectOption('trabajo');
  await dlg.getByLabel('Objetivo principal del pilar').click();
  await dlg.getByRole('slider', { name: 'Progreso' }).fill('40');
  await save(page);
  // segundo objetivo automático sin tareas → sin datos de progreso
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
  await dlg.getByLabel('Nombre').fill('Lanzar la web');
  await dlg.getByLabel('Pilar', { exact: true }).selectOption('trabajo');
  await dlg.getByLabel('Cómo se mide el progreso').selectOption('auto');
  await save(page);

  await page.goto('./#/');
  const trabajo = board.locator('div.rounded-2xl', { has: page.getByRole('button', { name: 'Abrir Trabajo y negocios' }) });
  await expect(trabajo.getByText('Conseguir 5 clientes nuevos')).toBeVisible();
  await expect(trabajo.getByLabel('Principal')).toBeVisible();
  await expect(trabajo.getByText('40%', { exact: true })).toBeVisible();
  await expect(trabajo.getByText('Lanzar la web')).toBeVisible();
  await expect(trabajo.getByText('Sin datos de progreso todavía')).toBeVisible();
  await expect(trabajo.getByText(/2 objetivos activos/)).toBeVisible();
  await expect(board.getByText('Todavía no tiene objetivos')).toHaveCount(7);
  // acceso directo al pilar
  await board.getByRole('button', { name: 'Abrir Finanzas' }).click();
  await expect(page.getByRole('heading', { name: 'Finanzas' })).toBeVisible();
  // las funciones del inicio siguen ahí
  await page.goto('./#/');
  await expect(page.getByText('Índice de progreso')).toBeVisible();
  await expect(page.getByText('Mi objetivo principal')).toBeVisible();
  expect(errors).toEqual([]);
});

// ============================ B · Asistente de voz ============================

async function speak(page: Page, transcript: string) {
  control.transcript = transcript;
  await page.goto('./#/');
  await page.getByRole('button', { name: 'Hablar con LIFE OS' }).click();
  await expect(page.getByText(/Escuchando/)).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Terminar' }).click();
}

test('B1/C · objetivo de llamadas: propone, descarta lo inventado y solo guarda al confirmar', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page);
  await speak(page, 'Hoy quiero llamar a cinco clientes y conseguir que al menos uno me diga que está interesado en mi producto');
  const card = page.locator('div.rounded-2xl', { has: page.getByRole('button', { name: 'Confirmar y guardar' }) }).first();
  await expect(card.getByLabel('Título')).toHaveValue('Contactar con cinco clientes y conseguir al menos una muestra de interés');
  await expect(card.getByLabel('Pilar', { exact: true })).toHaveValue('trabajo');
  await expect(card.getByText(/Plazo que dijiste: «Hoy»/)).toBeVisible();
  await expect(card.getByText('5 llamadas')).toBeVisible();
  await expect(card.getByText('Al menos 1 persona interesada')).toBeVisible();
  await expect(card.getByLabel('Prioridad')).toHaveValue(''); // no dijo prioridad
  await expect(page.getByText(/Se ha descartado 1 propuesta/)).toBeVisible();
  await expect(page.getByText('Preparar un guion de llamada')).toHaveCount(0);
  // nada guardado todavía
  expect(await count(page, 'goals')).toBe(0);
  expect(await count(page, 'tasks')).toBe(0);
  await card.getByRole('button', { name: 'Confirmar y guardar' }).click();
  await expect(page.getByText('Objetivo guardado')).toBeVisible();
  expect(await count(page, 'goals')).toBe(1);
  expect(await count(page, 'tasks')).toBe(0); // no se crean tareas por su cuenta
  await page.getByRole('link', { name: 'Ver', exact: true }).click();
  await expect(page.getByText('Actividad · ')).toBeVisible();
  expect(control.transcribeCalls).toBe(1);
  expect(errors).toEqual([]);
});

test('B2/B4 · viaje + ahorro: dos pilares, referencia calculada marcada y objetivos vinculados', async ({ page }) => {
  await start(page);
  await speak(page, 'Quiero irme de viaje dentro de cuatro meses con mi novia y necesito ahorrar 400 euros');
  await expect(page.getByText(/Referencia calculada, no es un compromiso/)).toBeVisible();
  await expect(page.getByText('Importe que dijiste:')).toBeVisible();
  await expect(page.getByText(/Vincular entre sí/)).toBeVisible();
  await page.getByRole('button', { name: /Confirmar y guardar las 2 propuestas/ }).click();
  await expect.poll(() => count(page, 'goals')).toBe(2);
  const goals = await page.evaluate(
    () =>
      new Promise<{ pillar: string; linkedGoalIds?: string[]; dueDate: string }[]>((ok) => {
        const r = indexedDB.open('lifeos');
        r.onsuccess = () => {
          const q = r.result.transaction('goals').objectStore('goals').getAll();
          q.onsuccess = () => ok(q.result);
        };
      }),
  );
  expect(goals.map((g) => g.pillar).sort()).toEqual(['experiencias', 'finanzas']);
  expect(goals.every((g) => g.linkedGoalIds?.length === 1)).toBe(true);
  expect(goals.every((g) => g.dueDate === goals[0].dueDate && g.dueDate.length === 10)).toBe(true);
});

test('B3/C · «Añade una tarea…» crea solo esa tarea, sin tocar lo existente', async ({ page }) => {
  await start(page);
  await speak(page, 'Añade una tarea para llamar mañana a tres clínicas a las 12');
  const card = page.locator('div.rounded-2xl', { has: page.getByRole('button', { name: 'Confirmar y guardar' }) }).first();
  await expect(card.getByRole('tab', { name: 'Tarea' })).toHaveAttribute('aria-selected', 'true');
  await expect(card.getByLabel('Hora')).toHaveValue('12:00');
  await card.getByRole('button', { name: 'Confirmar y guardar' }).click();
  await expect(page.getByText('Tarea guardada')).toBeVisible();
  expect(await count(page, 'tasks')).toBe(1);
  expect(await count(page, 'goals')).toBe(0);
});

test('B5 · instrucción ambigua: pide aclaración y no propone nada', async ({ page }) => {
  await start(page);
  await speak(page, 'Apunta lo de ayer');
  await expect(page.getByText('Necesito que me aclares algo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirmar y guardar' })).toHaveCount(0);
});

test('B6 · cancelar una grabación no envía nada', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Hablar con LIFE OS' }).click();
  await expect(page.getByText(/Escuchando/)).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText('Pulsa y habla')).toBeVisible();
  await page.waitForTimeout(500);
  expect(control.transcribeCalls).toBe(0);
});

test('B7 · micrófono denegado: mensaje claro y alternativa escrita', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
  });
  await start(page);
  await page.getByRole('button', { name: 'Hablar con LIFE OS' }).click();
  await expect(page.getByText(/No hay permiso para usar el micrófono/)).toBeVisible();
  await page.getByRole('button', { name: /Escribir en lugar de hablar/ }).click();
  await page.getByLabel('Instrucción').fill('Quiero leer más');
  await page.getByRole('button', { name: 'Interpretar' }).click();
  await expect(page.getByLabel('Título').first()).toHaveValue('Leer más libros');
});

test('B8 · salir sin confirmar no guarda nada; sin servidor usa la interpretación básica', async ({ page }) => {
  await start(page, false);
  await page.goto('./#/asistente');
  await page.getByRole('button', { name: /Escribir en lugar de hablar/ }).click();
  await page.getByLabel('Instrucción').fill('Quiero conseguir cinco nuevos clientes este mes');
  await page.getByRole('button', { name: 'Interpretar' }).click();
  await expect(page.getByText('Interpretación básica sin IA')).toBeVisible();
  await expect(page.getByLabel('Fecha límite')).not.toHaveValue('');
  await page.goto('./#/');
  expect(await count(page, 'goals')).toBe(0);
});

// ============================ D · Teclado y desplazamiento ============================

test('D · con el teclado abierto, la hoja cabe en el área visible y las barras fijas se ocultan', async ({ page }) => {
  // simulación del teclado de iPhone: el visual viewport encoge, el layout viewport no
  await page.addInitScript(() => {
    const t = new EventTarget() as EventTarget & { height: number; width: number; offsetTop: number; offsetLeft: number; scale: number; pageTop: number; pageLeft: number };
    Object.assign(t, { height: window.innerHeight, width: window.innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, 'visualViewport', { value: t, configurable: true });
    (window as unknown as { __kb: (h: number) => void }).__kb = (h: number) => {
      t.height = window.innerHeight - h;
      t.dispatchEvent(new Event('resize'));
    };
  });
  await start(page, false);
  const nav = page.locator('nav.hide-on-kb');
  await expect(nav).toBeVisible();
  await page.goto('./#/objetivos');
  await page.getByRole('button', { name: 'Nuevo', exact: true }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre').click();
  const vh = page.viewportSize()!.height;
  await page.evaluate(() => (window as unknown as { __kb: (h: number) => void }).__kb(336));
  await expect(page.locator('html')).toHaveAttribute('data-kb', '');
  await expect(nav).toBeHidden();
  const visible = vh - 336;
  const box = (await dlg.boundingBox())!;
  expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(visible + 1);
  // el botón Guardar sigue visible por encima del teclado
  const saveBox = (await dlg.getByRole('button', { name: 'Guardar' }).boundingBox())!;
  expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(visible + 1);
  // escribir un texto largo en un campo de abajo: el campo queda dentro del área visible
  const why = dlg.getByLabel('¿Por qué quiero conseguirlo?');
  await why.click();
  await why.fill('Porque quiero tener independencia económica. '.repeat(8));
  await page.waitForTimeout(700);
  const wb = (await why.boundingBox())!;
  expect(wb.y).toBeGreaterThanOrEqual(0);
  expect(wb.y).toBeLessThan(visible);
  // recorrer el formulario hasta el final
  await dlg.getByLabel('Añadir acción').first().scrollIntoViewIfNeeded();
  await expect(dlg.getByPlaceholder('Añadir acción')).toBeInViewport();
  // cerrar el teclado: todo vuelve a su sitio y el contenido se conserva
  await page.evaluate(() => (window as unknown as { __kb: (h: number) => void }).__kb(0));
  await expect(page.locator('html')).not.toHaveAttribute('data-kb', '');
  await dlg.getByLabel('Nombre').fill('Independencia');
  await expect(why).toHaveValue(/independencia económica/);
  // el fondo no se desplaza mientras la hoja está abierta
  expect(await page.evaluate(() => getComputedStyle(document.body).position)).toBe('fixed');
  await save(page);
  expect(await page.evaluate(() => getComputedStyle(document.body).position)).toBe('static');
});

// ============================ E · Notificaciones ============================

/** Suscripción push simulada (Chromium sin conexión no puede contactar con el servicio push real). */
async function installed(page: Page) {
  // emula LIFE OS abierta desde la pantalla de inicio del iPhone
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
}

/** Claves reales de un «dispositivo» de prueba para poder cifrar el aviso de verdad. */
const ecdh = createECDH('prime256v1');
ecdh.generateKeys();
const deviceKeys = { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') };

async function fakePush(page: Page) {
  await installed(page);
  await page.addInitScript((k) => {
    const sub = {
      endpoint: 'https://web.push.apple.com/e2e-device',
      options: { applicationServerKey: null },
      toJSON: () => ({ endpoint: 'https://web.push.apple.com/e2e-device', keys: { p256dh: k.p256dh, auth: k.auth } }),
      unsubscribe: async () => true,
    };
    const orig = PushManager.prototype.subscribe;
    PushManager.prototype.subscribe = async function () {
      return sub as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async () => null;
    void orig;
  }, deviceKeys);
}

const reminders = () => [...mock.store.reminders.values()].filter((r) => !r.id.startsWith('prueba'));

test('E · recordatorios: activar, crear, cambiar hora, completar, eliminar, sin hora, desactivar', async ({ page }) => {
  const errors = collectErrors(page);
  await fakePush(page);
  await start(page);
  await page.goto('./#/ajustes');
  await page.getByLabel('Activar notificaciones').click();
  await expect(page.getByText('Notificaciones y recordatorios activados.')).toBeVisible();
  expect(mock.store.subs.size).toBe(1);
  await expect(page.getByText('Concedido')).toBeVisible();

  // crear una tarea dentro de 30 minutos con el aviso predeterminado (15 min)
  const d = new Date(Date.now() + 30 * 60000);
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  await page.goto('./#/planificador');
  await page.getByRole('main').getByRole('button', { name: 'Tarea', exact: true }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Tarea').fill('Llamar a tres clínicas');
  await dlg.getByLabel('Fecha').fill(date);
  await dlg.getByLabel('Hora').fill(time);
  await save(page);
  // notificación local de confirmación tras guardar
  await expect.poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.body))).toContain('Nueva tarea añadida: Llamar a tres clínicas');
  await expect.poll(() => reminders().length, { timeout: 8000 }).toBe(1);
  const r1 = reminders()[0];
  expect(r1.body).toBe('Tienes una tarea pendiente dentro de 15 minutos: Llamar a tres clínicas');
  expect(Math.abs(r1.fireAt - (new Date(`${date}T${time}:00`).getTime() - 15 * 60000))).toBeLessThan(1000);
  const taskId = r1.id;

  // cambiar la antelación a 1 hora → el aviso pasa a «enseguida» porque ya ha pasado el momento
  await page.goto(`./#/tarea/${taskId}`);
  await page.getByRole('button', { name: 'Editar' }).click();
  await dlg.getByLabel('Aviso').selectOption('60');
  await save(page);
  await expect.poll(() => reminders()[0]?.body, { timeout: 8000 }).toMatch(/dentro de (29|30) minutos/);

  // cambiar la hora (+2 h) con aviso 30 min
  const d2 = new Date(Date.now() + 150 * 60000);
  const time2 = `${String(d2.getHours()).padStart(2, '0')}:${String(d2.getMinutes()).padStart(2, '0')}`;
  const date2 = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, '0')}-${String(d2.getDate()).padStart(2, '0')}`;
  await page.getByRole('button', { name: 'Editar' }).click();
  await dlg.getByLabel('Fecha').fill(date2);
  await dlg.getByLabel('Hora').fill(time2);
  await dlg.getByLabel('Aviso').selectOption('30');
  await save(page);
  await expect.poll(() => reminders()[0]?.fireAt, { timeout: 8000 }).toBe(new Date(`${date2}T${time2}:00`).getTime() - 30 * 60000);
  expect(reminders()).toHaveLength(1); // sin duplicados

  // el servidor lo entrega a su hora (alarma simulada) y no lo repite
  const pushes: string[] = [];
  const fetcher = (async (u: string) => (pushes.push(u), new Response(null, { status: 201 }))) as unknown as typeof fetch;
  await deliverDue(mock.store, reminders()[0].fireAt + 100, fetcher);
  await deliverDue(mock.store, reminders()[0].fireAt + 200, fetcher);
  expect(pushes).toEqual(['https://web.push.apple.com/e2e-device']);

  // tarea sin aviso / sin hora → no hay recordatorio
  await page.getByRole('button', { name: 'Editar' }).click();
  await dlg.getByLabel('Aviso').selectOption('none');
  await save(page);
  await expect.poll(() => reminders().length, { timeout: 8000 }).toBe(0);
  await page.getByRole('button', { name: 'Editar' }).click();
  await dlg.getByLabel('Aviso').selectOption('def');
  await save(page);
  await expect.poll(() => reminders().length, { timeout: 8000 }).toBe(1);

  // completar antes de la hora → se cancela
  await page.getByRole('checkbox').first().click().catch(async () => page.getByRole('button', { name: /Completar|Marcar/ }).first().click());
  await expect.poll(() => reminders().length, { timeout: 8000 }).toBe(0);
  await expect(page.getByText(/Ya la completaste/)).toBeVisible();

  // eliminar → la página de la tarea lo indica sin datos falsos
  await page.getByRole('button', { name: 'Editar' }).click();
  await dlg.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar' }).click();
  await page.goto(`./#/tarea/${taskId}`);
  await expect(page.getByText('Esta tarea ya no existe')).toBeVisible();

  // desactivar → el servidor borra suscripción y avisos
  await page.goto('./#/ajustes');
  await page.getByLabel('Activar notificaciones').click();
  await expect(page.getByText(/Notificaciones desactivadas/)).toBeVisible();
  expect(mock.store.subs.size).toBe(0);
  expect(errors).toEqual([]);
});

test('E · el service worker muestra la notificación push recibida', async ({ page, context }) => {
  await start(page, false);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await sw.evaluate(async () => {
    const data = { title: 'LIFE OS · recordatorio', body: 'Tienes una tarea pendiente dentro de 15 minutos: Llamar a tres clínicas', url: './#/tarea/abc' };
    const ev = new (self as unknown as { PushEvent: typeof PushEvent }).PushEvent('push', { data: JSON.stringify(data) });
    const waits: Promise<unknown>[] = [];
    Object.defineProperty(ev, 'waitUntil', { value: (p: Promise<unknown>) => waits.push(p) });
    self.dispatchEvent(ev);
    await Promise.all(waits);
  });
  const shown = await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ body: n.body, url: (n.data as { url: string }).url })));
  expect(shown).toContainEqual({ body: 'Tienes una tarea pendiente dentro de 15 minutos: Llamar a tres clínicas', url: './#/tarea/abc' });
});

test('E · permisos denegados: se informa sin fingir que funciona', async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: [] });
  const page = await ctx.newPage();
  await installed(page);
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'denied' });
    Notification.requestPermission = async () => 'denied';
  });
  await start(page);
  await page.goto('./#/ajustes');
  await page.getByLabel('Activar notificaciones').click();
  await expect(page.getByText(/Has denegado el permiso/)).toBeVisible();
  await expect(page.getByText('Denegado', { exact: true })).toBeVisible();
  expect(mock.store.subs.size).toBe(0);
  await ctx.close();
});
