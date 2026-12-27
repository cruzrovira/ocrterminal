import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearTraductor } from '@ocr/i18n';
import { expect, test, vi } from 'vitest';
import { textoAviso } from '../src/main/avisos.ts';
import { esPosterior, Versiones } from '../src/main/versiones.ts';

const es = crearTraductor('es').t, terminado = { panel: 1, comando: 'pnpm build', codigo: 0, ms: 12_000 };

test('solo avisa de comandos largos y dice cómo terminaron', () => {
  expect(textoAviso({ ...terminado, ms: 9_999 }, es)).toBeNull();
  expect(textoAviso(terminado, es)).toEqual({ title: 'Comando terminado', body: 'pnpm build\nTardó 12 s' });
  expect(textoAviso({ ...terminado, codigo: 2, ms: 125_000 }, es)).toEqual({ title: 'Comando terminado con error (2)', body: 'pnpm build\nTardó 2 min 5 s' });
  expect(textoAviso({ ...terminado, ms: 3_720_000 }, crearTraductor('en').t)!.body).toContain('1 h 2 min');
});
test('un comando de varias líneas o muy largo se resume', () => {
  expect(textoAviso({ ...terminado, comando: 'uno\ndos' }, es)!.body).toBe('uno\nTardó 12 s');
  expect(textoAviso({ ...terminado, comando: 'x'.repeat(500) }, es)!.body.split('\n')[0]).toHaveLength(120);
});

test('compara versiones por número, no por texto', () => {
  expect(esPosterior('v0.10.0', '0.9.9')).toBe(true); expect(esPosterior('1.0.0', '0.9.9')).toBe(true);
  for (const v of ['0.1.2', '0.1.1', 'v0.0.9', '0.2.0-beta', '', 'x']) expect(esPosterior(v, '0.1.2'), v).toBe(false);
});

function montar(respuesta: () => Promise<Response>) {
  const archivo = path.join(mkdtempSync(path.join(os.tmpdir(), 'ocr-ver-')), 'version.json'), pedir = vi.fn((_url: string, _o: RequestInit) => respuesta());
  let hora = 1_000_000_000_000;
  const crear = (actual = '0.1.2') => new Versiones({ actual, archivo, pedir, ahora: () => hora });
  return { crear, pedir, archivo, pasar: (horas: number) => { hora += horas * 3_600_000; } };
}
const publicada = (tag_name: unknown) => () => Promise.resolve(Response.json({ tag_name }));

test('consulta como mucho una vez al día, también entre arranques', async () => {
  const { crear, pedir, pasar } = montar(publicada('v0.2.0'));
  expect(await crear().nueva()).toBe('0.2.0'); expect(await crear().nueva()).toBe('0.2.0'); expect(pedir).toHaveBeenCalledTimes(1);
  // Recién actualizado, la respuesta guardada ya no es una novedad.
  expect(await crear('0.2.0').nueva()).toBeNull();
  pasar(25); await crear().nueva(); expect(pedir).toHaveBeenCalledTimes(2);
  pasar(-900); await crear().nueva(); expect(pedir).toHaveBeenCalledTimes(3);
});
test('sin conexión no falla y vuelve a intentarlo', async () => {
  const { crear, pedir } = montar(() => Promise.reject(new Error('sin red')));
  expect(await crear().nueva()).toBeNull(); expect(await crear().nueva()).toBeNull(); expect(pedir).toHaveBeenCalledTimes(2);
});
test('una respuesta inesperada no produce avisos', async () => {
  for (const x of [7, null, '<b>9.9.9</b>', undefined]) expect(await montar(publicada(x)).crear().nueva()).toBeNull();
  expect(await montar(() => Promise.resolve(new Response('no', { status: 403 }))).crear().nueva()).toBeNull();
});
test('la consulta no lleva datos del usuario', async () => {
  const { crear, pedir, archivo } = montar(publicada('v0.2.0')); await crear().nueva();
  expect(pedir.mock.calls[0]![0]).toBe('https://api.github.com/repos/cruzrovira/ocrterminal/releases/latest');
  expect(pedir.mock.calls[0]![1]).toMatchObject({ credentials: 'omit', headers: { Accept: 'application/vnd.github+json' } });
  expect(Object.keys(JSON.parse(readFileSync(archivo, 'utf8')))).toEqual(['fecha', 'version']);
});
