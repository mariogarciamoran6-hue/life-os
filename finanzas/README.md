# Mi Control Financiero (web instalable)

Gestor financiero personal universal: empieza vacío y cada persona registra sus propios datos.
Es una app aparte de LIFE OS (otra dirección y otros datos).

- `app.html`: la aplicación completa en un único archivo (también funciona abriéndolo directamente).
- `build.sh`: genera `public/index.html` añadiendo el manifest y el icono para instalarla.
- `public/`: lo que se publica (app, manifest, iconos y service worker para usarla sin conexión).
- `wrangler.toml`: publicación en Cloudflare Workers como web estática, sin servidor ni base de datos.

Cada push a `main` que toque `finanzas/` la publica con el flujo `.github/workflows/deploy-finanzas.yml`
(usa los mismos secretos CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID que el servidor de LIFE OS).

## Instalar en iPhone
1. Abre la dirección en **Safari**.
2. Compartir → **Añadir a pantalla de inicio**.
3. Úsala siempre desde el icono: Safari y la app instalada guardan los datos por separado.

## Datos
Se guardan solo en el dispositivo (localStorage). No hay cuentas ni sincronización.
Copias de seguridad: Ajustes y datos → Descargar copia (JSON) / Restaurar.
