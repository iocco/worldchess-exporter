#!/usr/bin/env bash
# Genera el zip que se instala en Chrome: solo el contenido de src/, sin nada
# del repo (scripts, workflows, documentación). Al descomprimirlo queda una
# carpeta con el manifest dentro, que es lo que pide "Cargar descomprimida".
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$raiz"

if [ ! -f src/manifest.json ]; then
  echo "No existe src/manifest.json. Los ficheros de la extensión van en src/." >&2
  exit 1
fi

version="$(node -p "require('./src/manifest.json').version")"
nombre="worldchess-exporter-v${version}"

rm -rf "dist/${nombre}" "dist/${nombre}.zip"
mkdir -p "dist/${nombre}"
cp -R src/. "dist/${nombre}/"
rm -f "dist/${nombre}/.gitkeep"

cd dist
zip -q -r "${nombre}.zip" "${nombre}" -x '*.DS_Store'
rm -rf "${nombre}"

echo "dist/${nombre}.zip"
unzip -l "${nombre}.zip"
