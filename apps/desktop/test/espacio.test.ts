import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { leerEspacio, type EspacioGuardado } from '@ocr/contracts';
import { expect, test } from 'vitest';
import { AlmacenEspacio } from '../src/main/espacio.ts';
import { aGuardado, desdeGuardado } from '../src/renderer/estado/guardado.ts';

const hoja = (cwd: string | null, shellId: string | null = null) => ({ shellId, cwd });
const ejemplo: EspacioGuardado = {
  actual: 1,
  pestanas: [
    { arbol: hoja('C:\\uno'), activo: 0 },
    { arbol: { dir: 'fila', razon: 0.3, a: hoja('C:\\dos', 'bash'), b: { dir: 'columna', razon: 0.5, a: hoja('C:\\tres'), b: hoja(null) } }, activo: 2 },
  ],
};
const contador = () => { let n = 1; return () => n++; };

test('guardar y recuperar deja las mismas pestañas, divisiones y carpetas', () => {
  const e = desdeGuardado(ejemplo, contador());
  expect(aGuardado({ ...e, paneles: {} })).toEqual(ejemplo);
  expect(new Set(e.pestanas.map((p) => p.id)).size).toBe(2);
});
test('se guarda la carpeta actual, no aquella en la que se abrió', () => {
  const e = desdeGuardado({ actual: 0, pestanas: [{ arbol: hoja('C:\\antes'), activo: 0 }] }, contador());
  expect(aGuardado({ ...e, paneles: { [e.pestanas[0]!.activo]: { cwd: 'C:\\ahora' } } }).pestanas[0]!.arbol).toEqual(hoja('C:\\ahora'));
});
test('un panel activo que no existe no deja la pestaña sin foco', () => {
  const e = desdeGuardado({ actual: 9, pestanas: [{ arbol: hoja(null), activo: 7 }] }, contador());
  expect(e.actual).toBe(e.pestanas[0]!.id); expect(e.pestanas[0]!.arbol).toEqual({ panel: e.pestanas[0]!.activo });
});
test('una pestaña dañada no arrastra a las demás ni cambia la elegida', () => {
  const buena = { arbol: hoja('C:\\'), activo: 0 };
  expect(leerEspacio({ actual: 2, pestanas: [buena, { arbol: { dir: 'fila', a: 7 } }, buena] })).toEqual({ actual: 1, pestanas: [buena, buena] });
  for (const malo of [null, 7, {}, { pestanas: 'x' }, { pestanas: [3] }]) expect(leerEspacio(malo)).toBeNull();
});
test('con el ajuste desactivado ni se lee ni se guarda, y se borra lo anterior', () => {
  const f = path.join(mkdtempSync(path.join(os.tmpdir(), 'ocr-esp-')), 'espacio.json');
  let activo = true;
  const a = new AlmacenEspacio(f, () => activo);
  expect(a.leer()).toBeNull();
  a.guardar(ejemplo); expect(a.leer()).toEqual(ejemplo);
  activo = false; expect(a.leer()).toBeNull();
  a.olvidar(); a.guardar(ejemplo); expect(existsSync(f)).toBe(false);
  activo = true; writeFileSync(f, '{roto'); expect(a.leer()).toBeNull();
});
