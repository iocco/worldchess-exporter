#!/usr/bin/env bash
# Builds the zip that gets loaded into Chrome: the contents of src/ plus
# setup.sh, and nothing else from the repository (scripts, workflows, docs).
# Unzipping leaves one folder with the manifest inside, which is what "Load
# unpacked" expects, and setup.sh sits right next to config.js so it can be run
# from there.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

if [ ! -f src/manifest.json ]; then
  echo "src/manifest.json is missing. The extension files live in src/." >&2
  exit 1
fi

version="$(node -p "require('./src/manifest.json').version")"
name="worldchess-exporter-v${version}"

rm -rf "dist/${name}" "dist/${name}.zip"
mkdir -p "dist/${name}"
cp -R src/. "dist/${name}/"
rm -f "dist/${name}/.gitkeep"
cp setup.sh "dist/${name}/setup.sh"
chmod +x "dist/${name}/setup.sh"

cd dist
zip -q -r "${name}.zip" "${name}" -x '*.DS_Store'
rm -rf "${name}"

echo "dist/${name}.zip"
unzip -l "${name}.zip"
