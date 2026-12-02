#!/usr/bin/env node
/* Pulls one version's section out of the changelog, to use as the release
   notes. That way the notes are written once, in CHANGELOG.md. */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const tag = (process.argv[2] || '').replace(/^v/, '');
if (!tag) process.exit(1);

const path = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'CHANGELOG.md');
if (!existsSync(path)) process.exit(1);

const lines = readFileSync(path, 'utf8').split('\n');
const isHeading = l => /^##\s/.test(l);
const start = lines.findIndex(l => isHeading(l) && l.includes(tag));
if (start === -1) process.exit(1);

const rest = lines.slice(start + 1);
const cut = rest.findIndex(isHeading);
const body = (cut === -1 ? rest : rest.slice(0, cut)).join('\n').trim();
if (!body) process.exit(1);
console.log(body);
