import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { AlmacenAjustes } from '../src/main/ajustes.ts';
import { abrirBase, Historial } from '../src/main/historial.ts';
import { Conversaciones } from '../src/main/ia/conversaciones.ts';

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
test('listas y permisos dañados: se conserva lo válido y nunca se vuelve más permisivo', () => {
  const f = nuevo('a.json'), bueno = { id: 'a', nombre: 'A', url: 'http://localhost:1/v1' };
  writeFileSync(f, JSON.stringify({ compatibles: [bueno, { id: '../x' }], mcp: [7], permisos: { leer: 'xx', editar: 'siempre' } }));
  expect(new AlmacenAjustes(f).leer()).toMatchObject({ compatibles: [bueno], mcp: [], permisos: { leer: 'preguntar', editar: 'siempre', ejecutar: 'preguntar' } });
  expect(new AlmacenAjustes(nuevo('b.json')).leer().permisos.leer).toBe('siempre');
});
test('historial: sin repetidos, reciente primero y comodines literales', () => {
  const f = nuevo('h.db'), h = new Historial(abrirBase(f));
  for (const c of ['git status', 'echo 100%', 'dir', 'git status', '  ']) h.guardar(bloque(c));
  expect(h.buscar('').map((x) => x.comando)).toEqual(['git status', 'dir', 'echo 100%']);
  expect(h.buscar('%').map((x) => x.comando)).toEqual(['echo 100%']);
  expect(new Historial(abrirBase(f)).buscar('git')).toHaveLength(1);
});
test('los datos de versiones anteriores se conservan al actualizar', () => {
  // Esquema tal como lo creó la primera versión: no se modifica aunque cambien las migraciones.
  const f = nuevo('v1.db'), d = new DatabaseSync(f);
  d.exec(`CREATE TABLE historial (id INTEGER PRIMARY KEY, comando TEXT NOT NULL, cwd TEXT, codigo INTEGER, inicio INTEGER NOT NULL, ms INTEGER NOT NULL);
    CREATE INDEX historial_inicio ON historial (inicio DESC);
    INSERT INTO historial (comando, cwd, codigo, inicio, ms) VALUES ('echo ñandú', 'C:\\', 0, 1, 2); PRAGMA user_version = 1;`); d.close();
  const db = abrirBase(f); expect(new Historial(db).buscar('')).toMatchObject([{ comando: 'echo ñandú', codigo: 0 }]); expect(new Conversaciones(db).listar()).toEqual([]); db.close();
  const db2 = abrirBase(f); expect(new Historial(db2).buscar('')).toHaveLength(1); db2.close();
  const a = nuevo('a.json'); writeFileSync(a, '{"idioma":"en","opacidad":50,"desenfoque":false,"tema":"ocr-oscuro","campoAntiguo":1}');
  expect(new AlmacenAjustes(a).leer()).toMatchObject({ idioma: 'en', opacidad: 50, desenfoque: false, permisos: { ejecutar: 'preguntar' } });
});
test('no abre una base de una versión posterior', () => {
  const f = nuevo('h.db'), d = new DatabaseSync(f); d.exec('PRAGMA user_version = 999'); d.close();
  expect(() => abrirBase(f)).toThrow(/versión posterior/);
});
