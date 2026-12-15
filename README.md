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

## Versión 2: captura rápida y diario

- **Bandeja de entrada** (`#/bandeja`): lo que envías desde el atajo del iPhone o escribes en la app llega aquí con una propuesta de tipo y pilar. Nada se guarda en los apartados hasta que lo confirmas.
- **Diario** (`#/diario`): grabar (con pausa y reanudación), escribir o subir un audio; transcripción, análisis (A–G), propuestas para llevar a otros apartados y «Mañana quiero conseguir» para el planificador.
- **Evolución** (`#/evolucion`): resúmenes por semana, mes y año, y preguntas respondidas solo con tus datos.
- **Atajos** (`#/atajos`): guía paso a paso para los atajos «LIFE OS» y «Diario de voz».

### Servidor (opcional)

`worker/` contiene un Cloudflare Worker (plan gratuito) que recibe las capturas, guarda temporalmente la bandeja (Durable Object con SQLite), transcribe con Whisper y analiza con Llama 3.3 en Cloudflare Workers AI. Se despliega solo con GitHub Actions cuando existen los secretos `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y `LIFEOS_TOKEN`. Ninguna clave está en el código.

El análisis con IA se verifica en el dispositivo: cada logro, mejora, aprendizaje, pilar o acción debe traer una cita literal de lo que contaste; lo que no aparece en tu texto se descarta.
