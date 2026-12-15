import { expect, test, type Page } from '@playwright/test';
import type { Server } from 'node:http';
import type { MemoryStore } from '../worker/src/memory-store';
import { startMock, TOKEN } from './mock-server';

const API = 'http://localhost:8787';
let mock: { server: Server; store: MemoryStore };

test.use({
  permissions: ['microphone'],
  launchOptions: {
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  },
});

test.beforeAll(async () => {
  mock = await startMock(8787);
});
test.afterAll(async () => {
  await new Promise((r) => mock.server.close(r));
});
test.beforeEach(() => {
  mock.store.items.clear();
  mock.store.seen.clear();
  mock.store.counters.clear();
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

/** Simula el atajo de iPhone: «Obtener contenido de URL» con cuerpo JSON. */
async function shortcut(text: string) {
  const r = await fetch(`${API}/v1/capture`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  return { status: r.status, body: (await r.json()) as { ok: boolean; id: string; duplicado: boolean; mensaje: string } };
}

test('ajustes: conectar el servidor, probar conexión y detectar llave incorrecta', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page, false);
  await page.goto('./#/ajustes');
  await page.getByLabel('Dirección del servidor').fill(API);
  await page.getByLabel('Llave personal').fill('mala'.repeat(8));
  await page.getByRole('button', { name: 'Probar conexión' }).click();
  await expect(page.getByText(/Token incorrecto/)).toBeVisible();
  await page.getByLabel('Llave personal').fill(TOKEN);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('button', { name: 'Probar conexión' }).click();
  await expect(page.getByText(/Conexión correcta/)).toBeVisible();
  // la guía de atajos muestra la dirección correcta
  await page.goto('./#/atajos');
  await expect(page.getByText(`${API}/v1/capture`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('atajo → servidor (sin duplicados) → bandeja → confirmar → finanzas', async ({ page }) => {
  const errors = collectErrors(page);
  const a = await shortcut('He gastado 45 euros en la cena con mis amigos');
  expect(a.status).toBe(201);
  expect(a.body.mensaje).toMatch(/Recibido en LIFE OS/);
  expect(a.body.mensaje).toMatch(/Gasto · Finanzas/);
  const b = await shortcut('He gastado 45 euros en la cena con mis amigos');
  expect(b.body.duplicado).toBe(true);
  await shortcut('Idea: app para organizar entrenos de pádel');
  expect(mock.store.items.size).toBe(2);

  await start(page);
  await page.goto('./#/bandeja');
  await expect(page.getByText('He gastado 45 euros en la cena con mis amigos')).toBeVisible();
  await expect(page.getByText(/Pendientes de revisar \(2\)/)).toBeVisible();
  // tras sincronizar, el servidor ya no guarda nada
  await expect.poll(() => mock.store.items.size).toBe(0);
  // nada se ha guardado todavía en Finanzas
  expect(await page.evaluate(() => new Promise<number>((ok) => {
    const r = indexedDB.open('lifeos');
    r.onsuccess = () => {
      const q = r.result.transaction('transactions').objectStore('transactions').count();
      q.onsuccess = () => ok(q.result);
    };
  }))).toBe(0);

  const card = page.locator('div.rounded-2xl', { hasText: 'He gastado 45 euros' }).filter({ has: page.getByRole('button', { name: /Confirmar y guardar/ }) }).first();
  await expect(card.getByLabel('Importe (€)')).toHaveValue('45');
  await expect(card.getByText('Finanzas · movimientos')).toBeVisible();
  await card.getByRole('button', { name: /Confirmar y guardar/ }).click();
  await expect(page.getByText('Gasto registrado')).toBeVisible();

  // la idea: cambiar el tipo a Tarea antes de confirmar
  const idea = page.locator('div.rounded-2xl', { hasText: 'app para organizar entrenos' }).filter({ has: page.getByRole('button', { name: /Confirmar y guardar/ }) }).first();
  await idea.getByLabel('Tipo').selectOption('tarea');
  await idea.getByRole('button', { name: /Confirmar y guardar/ }).click();
  await expect(page.getByText('Bandeja vacía')).toBeVisible();

  await page.goto('./#/pilar/finanzas?tab=movimientos');
  await expect(page.getByText('−45,00 €').first()).toBeVisible();
  await page.goto('./#/planificador?vista=pendientes');
  await page.getByRole('tab', { name: 'Pendientes' }).click().catch(() => {});
  await expect(page.getByText(/app para organizar entrenos/).first()).toBeVisible();

  // persiste tras recargar
  await page.reload();
  await page.goto('./#/bandeja');
  await expect(page.getByText('Procesado recientemente')).toBeVisible();
  expect(errors).toEqual([]);
});

test('captura en la app sin conexión y descarte', async ({ page, context }) => {
  await start(page, false);
  await page.goto('./#/bandeja');
  await context.setOffline(true);
  await page.getByLabel('Captura rápida').fill('Nota: probar la nueva ruta del domingo');
  await page.getByRole('button', { name: 'Capturar' }).click();
  await expect(page.getByRole('paragraph').filter({ hasText: 'Nota: probar la nueva ruta del domingo' })).toBeVisible();
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByText('Bandeja vacía')).toBeVisible();
  await context.setOffline(false);
});

test('diario: grabar con pausa, transcribir, analizar sin inventar, llevar a LIFE OS y planificar mañana', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page);
  await page.goto('./#/diario');
  await page.getByRole('button', { name: 'Grabar mi día' }).click();
  await page.getByRole('button', { name: 'Empezar a grabar' }).click();
  await expect(page.getByText('Grabando…')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.getByText('En pausa')).toBeVisible();
  await page.getByRole('button', { name: 'Reanudar' }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.getByText(/Audio listo/)).toBeVisible();
  await expect(page.locator('audio')).toHaveCount(1);
  await page.getByRole('button', { name: 'Transcribir', exact: true }).click();

  await expect(page.getByText('Borrador · revisa y guarda')).toBeVisible();
  await expect(page.getByRole('button', { name: /Ver texto original/ })).toBeVisible();
  await page.getByRole('button', { name: 'Analizar con IA' }).click();

  await expect(page.getByText('Terminaste el informe del cliente')).toBeVisible();
  await expect(page.getByText('Fuiste al gimnasio por la mañana')).toHaveCount(0); // inventado → descartado
  await expect(page.getByText(/Se ha descartado 1 elemento que no aparecía/)).toBeVisible();
  await expect(page.getByText('Reducir el tiempo con el móvil por la mañana')).toBeVisible();
  await expect(page.getByText('Empezar por lo difícil te hace rendir más')).toBeVisible();
  await expect(page.getByText('No mencionado hoy').first()).toBeVisible();

  // llevar el gasto a Finanzas
  const gasto = page.locator('div.rounded-2xl', { hasText: '→ Finanzas · movimientos' }).first();
  await gasto.getByRole('button', { name: 'Añadir' }).click();
  await expect(page.getByText('Gasto registrado')).toBeVisible();
  // descartar el entreno
  const entreno = page.locator('div.rounded-2xl', { hasText: '→ Salud · sesiones' }).first();
  await entreno.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByText('Descartado')).toBeVisible();

  // mañana: hora y al planificador
  await page.getByLabel('Hora').first().fill('09:30');
  await page.getByRole('button', { name: /Añadir al planificador/ }).click();
  await expect(page.getByText('Añadido al planificador de mañana')).toBeVisible();
  await expect(page.getByText(/En tu planificador/)).toBeVisible();

  await page.getByRole('button', { name: 'Guardar en mi diario' }).click();
  await expect(page.getByText('Guardado en tu diario').first()).toBeVisible();

  // planificador de mañana
  await page.goto('./#/planificador');
  await page.getByRole('tab', { name: 'Semana' }).click().catch(() => {});
  await expect(page.getByText('Estudiar inglés 2 horas').first()).toBeVisible();

  // portada del diario, persistencia y evolución
  await page.reload();
  await page.goto('./#/diario');
  await expect(page.getByText('Informe y carrera')).toBeVisible();
  await expect(page.getByText(/1\s*días? seguidos?|1día seguido/).first()).toBeVisible();
  await page.goto('./#/evolucion');
  await expect(page.getByRole('heading', { name: 'Evolución' })).toBeVisible();
  await expect(page.getByText('Terminaste el informe del cliente')).toBeVisible();
  await page.getByText('¿Qué objetivos llevo varias semanas sin avanzar?').click();
  await expect(page.getByText('No tienes objetivos activos registrados.')).toBeVisible();
  await page.getByLabel('Pregunta libre').fill('¿Qué he hecho esta semana?');
  await page.getByRole('button', { name: 'Preguntar' }).click();
  await expect(page.getByText('Respuesta de prueba basada en tus datos.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('diario escrito con análisis básico sin conexión', async ({ page, context }) => {
  await start(page, false);
  await page.goto('./#/diario/nuevo?modo=escribir');
  await page.getByLabel('Tu día').fill('Hoy he terminado el temario de matemáticas. Me ha costado concentrarme por la tarde. Mañana quiero repasar los ejercicios del tema 3.');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await context.setOffline(true);
  await expect(page.getByRole('button', { name: 'Analizar con IA' })).toBeDisabled();
  await page.getByRole('button', { name: /Análisis básico/ }).click();
  await expect(page.getByText('Análisis básico sin IA', { exact: true })).toBeVisible();
  await expect(page.getByText('Hoy he terminado el temario de matemáticas.', { exact: true })).toBeVisible();
  await expect(page.getByText('Me ha costado concentrarme por la tarde.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Propuesta para mañana')).toHaveValue(/repasar los ejercicios/);
  await page.getByRole('button', { name: 'Guardar en mi diario' }).click();
  await context.setOffline(false);
});

test('atajo «Diario de voz» → borrador en el diario; errores de transcripción no pierden el audio', async ({ page }) => {
  const r = await fetch(`${API}/v1/diary-audio`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'audio/x-m4a' }, body: new Uint8Array(4000).fill(7) });
  const j = (await r.json()) as { mensaje: string };
  expect(r.status).toBe(201);
  expect(j.mensaje).toMatch(/Diario recibido/);

  await start(page);
  await page.goto('./#/bandeja'); // sincroniza
  await page.goto('./#/diario');
  await expect(page.getByText('Pendientes de revisar')).toBeVisible();
  await expect(page.getByText(/Desde el atajo Diario de voz/)).toBeVisible();

  // servidor caído durante la transcripción
  await page.goto('./#/diario/nuevo?modo=grabar');
  await page.getByRole('button', { name: 'Empezar a grabar' }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Terminar' }).click();
  await page.evaluate(() => localStorage.setItem('lifeos-server', JSON.stringify({ url: 'http://localhost:9', token: 'x'.repeat(30) })));
  await page.getByRole('button', { name: 'Transcribir', exact: true }).click();
  await expect(page.getByText(/No se ha podido transcribir/)).toBeVisible({ timeout: 20000 });
  await expect(page.locator('audio')).toHaveCount(1);
  await page.getByRole('button', { name: 'Guardar sin transcribir' }).click();
  await expect(page.getByText('Borrador · revisa y guarda')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Eliminar audio' })).toBeVisible();
});

test('exportar incluye diario y capturas; borrar todo elimina audios y la llave', async ({ page }) => {
  await start(page);
  await page.goto('./#/diario/nuevo?modo=escribir');
  await page.getByLabel('Tu día').fill('Hoy he paseado con mi familia por el parque y ha sido un buen día.');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Guardar en mi diario' }).click();
  await page.goto('./#/bandeja');
  await page.getByLabel('Captura rápida').fill('Idea: escribir un blog');
  await page.getByRole('button', { name: 'Capturar' }).click();

  await page.goto('./#/ajustes');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar JSON' }).click();
  const { readFileSync } = await import('node:fs');
  const json = JSON.parse(readFileSync((await (await dl).path())!, 'utf8'));
  expect(json.tables.journal).toHaveLength(1);
  expect(json.tables.captures).toHaveLength(1);
  expect(JSON.stringify(json)).not.toContain(TOKEN);

  await page.getByRole('button', { name: 'Borrar todo' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Borrar todo' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, borrar todo' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('lifeos-server'))).toBeNull();
});
