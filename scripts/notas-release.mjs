#!/usr/bin/env node
/* Saca del CHANGELOG el trozo de una versión, para usarlo como notas de la
   release. Así las notas se escriben una sola vez, en el CHANGELOG. */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const etiqueta = (process.argv[2] || '').replace(/^v/, '');
if (!etiqueta) process.exit(1);

const ruta = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'CHANGELOG.md');
if (!existsSync(ruta)) process.exit(1);

const lineas = readFileSync(ruta, 'utf8').split('\n');
const esCabecera = l => /^##\s/.test(l);
const empieza = lineas.findIndex(l => esCabecera(l) && l.includes(etiqueta));
if (empieza === -1) process.exit(1);

const resto = lineas.slice(empieza + 1);
const corta = resto.findIndex(esCabecera);
const cuerpo = (corta === -1 ? resto : resto.slice(0, corta)).join('\n').trim();
if (!cuerpo) process.exit(1);
console.log(cuerpo);
