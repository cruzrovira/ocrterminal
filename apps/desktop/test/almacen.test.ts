import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { AlmacenAjustes } from '../src/main/ajustes.ts';
import { abrirBase, Historial } from '../src/main/historial.ts';

const nuevo = (n: string) => path.join(mkdtempSync(path.join(os.tmpdir(), 'ocr-alm-')), n);
const bloque = (comando: string) => ({ id: 'x', comando, salida: '', codigo: 0, cwd: 'C:\\', inicio: Date.now(), ms: 5, truncado: false, sinHistorial: false });

test('los ajustes se conservan y empiezan en español', () => {
  const f = nuevo('a.json'), a = new AlmacenAjustes(f);
  expect(a.leer().idioma).toBe('es'); a.guardar({ idioma: 'en', opacidad: 40 });
  expect(new AlmacenAjustes(f).leer()).toMatchObject({ idioma: 'en', opacidad: 40 });
});
test('un ajuste dañado no arrastra a los demás', () => {
  const f = nuevo('a.json'); writeFileSync(f, '{"idioma":"xx","opacidad":30}');
  expect(new AlmacenAjustes(f).leer()).toMatchObject({ idioma: 'es', opacidad: 30 });
  writeFileSync(f, '{roto'); expect(new AlmacenAjustes(f).leer().opacidad).toBe(85);
});
test('historial: sin repetidos, reciente primero y comodines literales', () => {
  const f = nuevo('h.db'), h = new Historial(abrirBase(f));
  for (const c of ['git status', 'echo 100%', 'dir', 'git status', '  ']) h.guardar(bloque(c));
  expect(h.buscar('').map((x) => x.comando)).toEqual(['git status', 'dir', 'echo 100%']);
  expect(h.buscar('%').map((x) => x.comando)).toEqual(['echo 100%']);
  expect(new Historial(abrirBase(f)).buscar('git')).toHaveLength(1);
});
test('no abre una base de una versión posterior', () => {
  const f = nuevo('h.db'), d = new DatabaseSync(f); d.exec('PRAGMA user_version = 999'); d.close();
  expect(() => abrirBase(f)).toThrow(/versión posterior/);
});
