#!/usr/bin/env bash
# Genera public/index.html a partir de app.html (la app completa en un único archivo)
# y añade lo necesario para instalarla en el móvil (manifest e icono).
set -e
cd "$(dirname "$0")"
python3 - app.html public/index.html <<'PY'
import sys
s = open(sys.argv[1], encoding='utf-8').read()
tag = '<meta name="apple-mobile-web-app-title" content="Mi Control Financiero">'
assert tag in s, 'No se encuentra la etiqueta de título para iOS'
extra = ('\n<meta name="apple-mobile-web-app-status-bar-style" content="default">'
         '\n<link rel="manifest" href="manifest.webmanifest">'
         '\n<link rel="apple-touch-icon" href="apple-touch-icon.png">'
         '\n<link rel="icon" type="image/png" href="icon-192.png">')
open(sys.argv[2], 'w', encoding='utf-8').write(s.replace(tag, tag + extra, 1))
PY
echo "public/index.html generado"
