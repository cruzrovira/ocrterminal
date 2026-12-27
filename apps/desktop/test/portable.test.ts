import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { datosPortables } from '../src/main/portable.ts';

const carpeta = () => mkdtempSync(path.join(os.tmpdir(), 'ocr-port-'));
test('la portable guarda los datos junto al ejecutable y no lo hereda nadie', () => {
  const d = carpeta(), env: NodeJS.ProcessEnv = { PORTABLE_EXECUTABLE_DIR: d, PORTABLE_EXECUTABLE_FILE: 'x', OTRA: '1' };
  expect(datosPortables(env)).toBe(path.join(d, 'ocrterminal-datos')); expect(env).toEqual({ OTRA: '1' });
  expect(readdirSync(path.join(d, 'ocrterminal-datos'))).toEqual([]);
});
test('la versión instalada no cambia de carpeta', () => expect(datosPortables({})).toBeNull());
test('si no se puede escribir al lado, usa los datos del usuario', () => {
  const d = carpeta(); writeFileSync(path.join(d, 'ocrterminal-datos'), 'un archivo impide crear la carpeta');
  expect(datosPortables({ PORTABLE_EXECUTABLE_DIR: d })).toBeNull(); expect(existsSync(d)).toBe(true);
});
