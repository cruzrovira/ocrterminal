import { mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, expect, test } from 'vitest';
// @ts-expect-error: script sin tipos
import { limpiarDist } from '../../../scripts/limpiar-dist.mjs';

let d: string; const inicio = Date.now() - 60_000;
const archivo = (n: string, viejo = false) => { writeFileSync(path.join(d, n), 'x'); if (viejo) utimesSync(path.join(d, n), new Date(inicio - 60_000), new Date(inicio - 60_000)); };
beforeEach(() => {
  d = mkdtempSync(path.join(os.tmpdir(), 'ocr-dist-'));
  for (const c of ['win-unpacked', 'win-arm64-unpacked', 'win-arm64-unpacked.tmp', '.icon-ico', 'ocrterminal-datos', 'mis cosas']) { mkdirSync(path.join(d, c)); archivo(`${c}/a.txt`, true); }
  archivo('builder-debug.yml'); archivo('ocrterminal-instalador-x64.exe.blockmap');
  archivo('ocrterminal-instalador-x64.exe'); archivo('ocrterminal-0.1.0-x64.exe', true); archivo('SHA256SUMS.txt', true); archivo('notas.txt', true);
});

test('deja solo los instaladores nuevos y respeta los datos de la portable y lo ajeno', () => {
  expect(limpiarDist(d, { desde: inicio }).fallos).toEqual([]);
  expect(readdirSync(d).sort()).toEqual(['mis cosas', 'notas.txt', 'ocrterminal-datos', 'ocrterminal-instalador-x64.exe']);
  expect(readdirSync(path.join(d, 'ocrterminal-datos'))).toEqual(['a.txt']);
});
test('si el empaquetado falla, conserva los instaladores anteriores', () => {
  limpiarDist(d);
  expect(readdirSync(d)).toContain('ocrterminal-0.1.0-x64.exe'); expect(readdirSync(d)).not.toContain('win-unpacked');
});
test('no falla si la carpeta no existe', () => expect(limpiarDist(path.join(d, 'nada')).borrados).toEqual([]));
