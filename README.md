# LIFE OS

Centro de control personal: visión de vida, objetivos, planificador, hábitos, revisiones y estadísticas de los **8 pilares** (Visión, Trabajo, Finanzas, Formación, Salud, Desarrollo personal, Relaciones y Experiencias).

PWA instalable que funciona **sin conexión**. Todos los datos se guardan **solo en el dispositivo** (IndexedDB). Sin servidor, sin cuentas, sin analítica.

## Instalar en iPhone
1. Abre la URL de la app en **Safari**.
2. Compartir → **Añadir a pantalla de inicio**.
3. Úsala siempre desde el icono (en iOS, Safari y la app instalada tienen datos separados).

## Tecnología
- React 18 + TypeScript + Tailwind CSS (Vite)
- Dexie (IndexedDB) para la base de datos local
- vite-plugin-pwa (Workbox) para el service worker y el manifest
- Gráficos SVG propios (sin dependencias externas)

## Estructura
```
src/
  db/          modelo de datos (types.ts), esquema (db.ts) y operaciones (repo.ts)
  lib/         fechas, métricas, copias de seguridad, colecciones de cada pilar, datos de ejemplo
  components/  UI base, gráficos, formularios, listas y layout
  pages/       pantallas (Inicio, Planificador, Objetivos, Pilares, Finanzas, Hábitos, Revisiones, Estadísticas, Ajustes)
```
Para añadir una nueva lista a un pilar basta con declararla en `src/lib/collections.ts` y añadir la pestaña en `src/pages/Pillar.tsx`.
Para cambiar el esquema de la base de datos, añade una nueva versión en `src/db/db.ts` (`this.version(2)...upgrade()`).

## Desarrollo
```bash
npm install
npm run dev        # servidor de desarrollo
npm test           # pruebas unitarias (Vitest)
npm run e2e        # pruebas de extremo a extremo (Playwright)
npm run build      # build de producción en dist/
```
Cada push a `main` ejecuta las pruebas y publica la app en GitHub Pages.

## Copias de seguridad
Ajustes → **Exportar JSON** / **Importar copia**. Además, la app guarda copias internas automáticas (una al día y antes de cada importación) que se pueden restaurar.
