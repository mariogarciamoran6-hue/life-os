import { expect, test, type Page } from '@playwright/test';

async function start(page: Page, demo = false) {
  await page.goto('./');
  await page.getByPlaceholder('Tu nombre').fill('Tester');
  await page.getByRole('button', { name: demo ? /datos de ejemplo/ : 'Empezar desde cero' }).click();
  await expect(page.getByRole('heading', { name: /Tester/ })).toBeVisible();
}

async function save(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('favicon') && errors.push(m.text()));
  return errors;
}

test('todas las pantallas cargan sin errores (con datos de ejemplo)', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page, true);
  const routes = ['planificador', 'objetivos', 'pilares', 'habitos', 'revisiones', 'revisiones/semanal/2026-12-14', 'revisiones/mensual/2026-12', 'estadisticas', 'ajustes'];
  for (const p of ['vision', 'trabajo', 'finanzas', 'formacion', 'salud', 'personal', 'relaciones', 'experiencias']) routes.push(`pilar/${p}`);
  for (const r of routes) {
    await page.goto(`./#/${r}`);
    await expect(page.locator('h1').first()).toBeVisible();
  }
  // todas las pestañas de cada pilar
  for (const p of ['vision', 'trabajo', 'finanzas', 'formacion', 'salud', 'personal', 'relaciones', 'experiencias']) {
    await page.goto(`./#/pilar/${p}`);
    const tabs = page.getByRole('tablist').first().getByRole('tab');
    const n = await tabs.count();
    for (let i = 0; i < n; i++) {
      await tabs.nth(i).click();
      await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
    }
  }
  expect(errors).toEqual([]);
});

test('objetivos: crear, editar, pausar, completar y eliminar', async ({ page }) => {
  await start(page);
  await page.getByRole('link', { name: 'Objetivos', exact: true }).click();
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.getByLabel('Nombre').fill('Aprender a nadar');
  await page.getByRole('dialog').getByLabel('Pilar', { exact: true }).selectOption('salud');
  await page.getByLabel('¿Por qué quiero conseguirlo?').fill('Seguridad');
  await page.getByPlaceholder('Añadir acción').fill('Apuntarme a clases');
  await save(page);
  await page.getByText('Aprender a nadar').click();
  await expect(page.getByText('Apuntarme a clases')).toBeVisible();
  // progreso manual
  await page.getByLabel('Progreso del objetivo').fill('40');
  await page.getByRole('button', { name: 'Guardar progreso' }).click();
  await expect(page.getByText('40%').first()).toBeVisible();
  // subobjetivo
  await page.getByRole('button', { name: 'Subobjetivo' }).click();
  await page.getByLabel('Nombre').fill('Nadar 25 m');
  await save(page);
  await expect(page.getByText('Nadar 25 m')).toBeVisible();
  // editar
  await page.getByRole('button', { name: 'Editar objetivo' }).click();
  await page.getByLabel('Nombre').fill('Aprender a nadar bien');
  await save(page);
  await expect(page.getByRole('heading', { name: 'Aprender a nadar bien' })).toBeVisible();
  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.getByText('Pausado', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reactivar' }).click();
  await page.getByRole('button', { name: 'Hacer principal' }).click();
  await page.getByRole('button', { name: 'Completar' }).click();
  await expect(page.getByText('100%').first()).toBeVisible();
  // persiste tras recargar
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Aprender a nadar bien' })).toBeVisible();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar' }).click();
  await expect(page).toHaveURL(/#\/objetivos$/);
  await page.getByRole('tab', { name: 'Todos' }).click();
  await expect(page.getByText('Aprender a nadar bien')).toHaveCount(0);
});

test('tareas: crear, completar, prioridades y persistencia', async ({ page }) => {
  await start(page);
  await page.getByRole('link', { name: 'Plan' }).click();
  for (const t of ['Tarea A', 'Tarea B']) {
    await page.getByRole('button', { name: 'Tarea' }).first().click();
    await page.getByLabel('Tarea', { exact: true }).fill(t);
    await save(page);
  }
  await expect(page.getByTestId('task-row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Marcar como prioridad de hoy' }).first().click();
  await page.getByRole('checkbox', { name: 'Completar Tarea B' }).first().click();
  await expect(page.getByRole('checkbox', { name: 'Completar Tarea B' }).first()).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Completar Tarea B' }).first()).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Mis 3 prioridades de hoy').locator('..').locator('..')).toContainText(/Tarea [AB]/);
  // vistas
  for (const v of ['Semana', 'Mes', 'Pendientes']) await page.getByRole('tab', { name: v }).click();
  await expect(page.getByText('Tarea A')).toBeVisible();
  // eliminar
  await page.getByText('Tarea A').click();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByText('Tarea A')).toHaveCount(0);
});

test('hábitos, finanzas, colecciones y revisiones guardan datos', async ({ page }) => {
  await start(page);
  // hábito
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hábito' }).click();
  await page.getByRole('textbox', { name: 'Hábito' }).fill('Meditar');
  await save(page);
  await page.getByRole('checkbox', { name: 'Cumplir Meditar' }).click();
  await expect(page.getByText('Hábitos de hoy · 1/1')).toBeVisible();
  // gasto
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Gasto / ingreso' }).click();
  await page.getByLabel('Importe (€)').fill('42,50');
  await save(page);
  await page.goto('./#/pilar/finanzas');
  await expect(page.getByText('-43 €', { exact: true })).toBeVisible();
  // libro
  await page.goto('./#/pilar/formacion?tab=libros');
  await page.getByRole('button', { name: 'Añadir', exact: true }).first().click();
  await page.getByLabel('Título').fill('Un libro');
  await save(page);
  await expect(page.getByText('Un libro')).toBeVisible();
  // texto libre de visión con guardado automático
  await page.goto('./#/pilar/vision');
  await page.getByLabel('Mi visión').fill('Vivir con calma');
  await expect(page.locator('main').getByText('Guardado', { exact: true })).toBeVisible();
  // revisión diaria
  await page.goto('./#/revisiones');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await page.getByLabel('¿Qué he conseguido hoy?').fill('Muchas cosas');
  await page.getByRole('button', { name: 'Guardar revisión' }).click();
  await expect(page.getByText('Muchas cosas')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Muchas cosas')).toBeVisible();
  await page.goto('./#/pilar/vision');
  await expect(page.getByLabel('Mi visión')).toHaveValue('Vivir con calma');
});

test('copia de seguridad: exportar, borrar todo e importar', async ({ page }) => {
  await start(page, true);
  await page.goto('./#/ajustes');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar JSON' }).click();
  const file = await (await dl).path();
  expect(file).toBeTruthy();
  // eliminar ejemplo
  await page.getByRole('button', { name: /Eliminar \(\d+\)/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar' }).click();
  await expect(page.getByRole('button', { name: 'Eliminar (0)' })).toBeDisabled();
  // borrar todo
  await page.getByRole('button', { name: 'Borrar todo' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Borrar todo' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sí, borrar todo' }).click();
  await page.goto('./#/');
  await expect(page.getByPlaceholder('Tu nombre')).toBeVisible();
  // importar
  await page.goto('./#/ajustes');
  await page.getByTestId('import-input').setInputFiles(file!);
  await page.getByRole('button', { name: 'Reemplazar mis datos por la copia' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Reemplazar' }).click();
  await expect(page.getByRole('button', { name: /Eliminar \(\d{2,}\)/ })).toBeEnabled();
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: /Tester/ })).toBeVisible();
  // archivo no válido
  await page.goto('./#/ajustes');
  await page.getByTestId('import-input').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hola":1}') });
  await expect(page.getByText('Este archivo no es una copia de seguridad de LIFE OS.')).toBeVisible();
});

test('PWA: manifest, service worker y funcionamiento sin conexión', async ({ page, context }) => {
  await page.goto('./');
  const manifest = await (await page.request.get('./manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  expect((await page.request.get('./apple-touch-icon.png')).ok()).toBe(true);
  await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 15000 });
  await page.getByPlaceholder('Tu nombre').fill('Offline');
  await page.getByRole('button', { name: 'Empezar desde cero' }).click();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Offline/ })).toBeVisible();
  await expect(page.getByText('Sin conexión')).toBeVisible();
  await page.getByRole('link', { name: 'Objetivos', exact: true }).click();
  await page.getByRole('button', { name: 'Nuevo' }).click();
  await page.getByLabel('Nombre').fill('Creado sin conexión');
  await save(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Creado sin conexión')).toBeVisible();
  await context.setOffline(false);
});
