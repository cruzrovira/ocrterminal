import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { AccesoMenu, CLSID_INSTALADA, identificador } from '../src/main/acceso.ts';

// El «acceso» es un archivo cuyo contenido es su destino.
let d: string, ruta: string, portable: string, instalada: string, acceso: AccesoMenu;
beforeEach(() => {
  d = mkdtempSync(path.join(os.tmpdir(), 'ocr-acc-')); ruta = path.join(d, 'ocrterminal.lnk'); portable = path.join(d, 'portable.exe'); instalada = path.join(d, 'instalada.exe');
  writeFileSync(portable, ''); writeFileSync(instalada, '');
  acceso = new AccesoMenu(ruta, portable, (r) => readFileSync(r, 'utf8') || null);
});
const electronLoCambia = () => writeFileSync(ruta, portable);

test('quita el acceso si no había ninguno', () => { acceso.recordar(); electronLoCambia(); expect(acceso.revertir()).toBe(true); expect(existsSync(ruta)).toBe(false); });
test('devuelve el de la versión instalada', () => { writeFileSync(ruta, instalada); acceso.recordar(); electronLoCambia(); acceso.revertir(); expect(readFileSync(ruta, 'utf8')).toBe(instalada); });
test('no toca un acceso ajeno', () => { acceso.recordar(); writeFileSync(ruta, instalada); expect(acceso.revertir()).toBe(false); expect(existsSync(ruta)).toBe(true); });
test('no devuelve uno roto que dejó un cierre brusco', () => { writeFileSync(ruta, path.join(d, 'ya-no-existe.exe')); acceso.recordar(); electronLoCambia(); acceso.revertir(); expect(existsSync(ruta)).toBe(false); });
test('espera a que Electron lo cree', async () => { acceso.recordar(); acceso.vigilar(); setTimeout(electronLoCambia, 250); await new Promise((r) => setTimeout(r, 600)); expect(existsSync(ruta)).toBe(false); });
test('el desinstalador borra el mismo identificador', () => expect(readFileSync(path.resolve(import.meta.dirname, '../recursos/installer.nsh'), 'utf8')).toContain(CLSID_INSTALADA));
test('solo la aplicación empaquetada usa el identificador del instalador', () => {
  const appId = /^appId: (.+)$/m.exec(readFileSync(path.resolve(import.meta.dirname, '../electron-builder.yml'), 'utf8'))![1]!.trim();
  expect(identificador(true)).toBe(appId); expect(identificador(false)).not.toBe(appId);
});
