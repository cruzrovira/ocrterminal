import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { Biblioteca } from '../src/main/biblioteca.ts';
import { completar } from '../src/main/completar.ts';

const dir = mkdtempSync(path.join(os.tmpdir(), 'ocr-prod-'));
beforeAll(() => {
  for (const d of ['src', 'mis docs', '.git/refs/heads/arreglo', '.oculta']) mkdirSync(path.join(dir, d), { recursive: true });
  for (const [f, t] of [['señal.txt', ''], ['.git/refs/heads/main', 'x'], ['.git/refs/heads/arreglo/uno', 'x'], ['.git/packed-refs', 'abc refs/heads/antigua\n'], ['package.json', '{"scripts":{"construir":"x","probar":"y"}}']] as const) writeFileSync(path.join(dir, f), t);
});
const textos = async (l: string) => (await completar(l, dir)).sugerencias.map((s) => s.texto);

test('comandos, subcomandos, ramas y scripts', async () => {
  expect(await textos('gi')).toContain('git'); expect(await textos('git ch')).toEqual(['checkout', 'cherry-pick']);
  expect(await textos('git switch ')).toEqual(expect.arrayContaining(['main', 'arreglo/uno', 'antigua'])); expect(await textos('npm run con')).toEqual(['construir']);
});
test('archivos con espacios, solo carpetas con cd y ocultos bajo demanda', async () => {
  expect(await textos('cat se')).toContain('señal.txt'); expect(await textos('cd mi')).toEqual(['"mis docs\\"']);
  expect(await textos('cd ')).not.toContain('.oculta\\'); expect(await textos('cd .o')).toEqual(['.oculta\\']);
});
test('cd solo ofrece carpetas de la carpeta actual, también tras una con espacios', async () => {
  mkdirSync(path.join(dir, 'mis docs/dentro'), { recursive: true });
  expect(await textos('cd ')).toEqual(['mis docs\\', 'src\\'].map((t) => (t.includes(' ') ? `"${t}"` : t)));
  expect(await textos('cd "mis docs\\"')).toEqual(['"mis docs\\dentro\\"']); expect(await textos('cd "mis docs\\de')).toEqual(['"mis docs\\dentro\\"']);
  for (const c of [null, '\\\\servidor\\x', '/home/u']) expect((await completar('cd ', c)).sugerencias).toEqual([]);
});
test('solo sustituye la última palabra del último comando', async () => { expect(await completar('echo a | git sta', dir)).toMatchObject({ desde: 13, sugerencias: [{ texto: 'stash' }, { texto: 'status' }] }); });
test('no consulta recursos de red', async () => expect(await textos('cat \\\\servidor\\x\\')).toEqual([]));
test('workflows personales y de proyecto; uno dañado no oculta el resto', () => {
  const b = new Biblioteca(path.join(dir, 'datos')); const id = b.guardarWorkflow({ nombre: 'Publicar', descripcion: '', comando: 'git push {{remoto}}', etiquetas: [], argumentos: [{ nombre: 'remoto', descripcion: '', predeterminado: 'origin' }] });
  mkdirSync(path.join(dir, '.ocr/workflows'), { recursive: true }); writeFileSync(path.join(dir, '.ocr/workflows/a.yaml'), 'nombre: Compilar\ncomando: pnpm build\n'); writeFileSync(path.join(dir, '.ocr/workflows/malo.yaml'), ': [');
  expect(b.workflows(dir).map((w) => [w.nombre, w.origen])).toEqual([['Compilar', 'proyecto'], ['Publicar', 'personal']]);
  b.borrarWorkflow(id); expect(b.workflows(null)).toEqual([]);
});
test('notebooks: título, edición y rutas maliciosas', () => {
  const b = new Biblioteca(path.join(dir, 'datos2')); const id = b.guardarNotebook('# Guía\n\ntexto'); expect(b.abrirNotebook(id)).toMatchObject({ titulo: 'Guía', contenido: '# Guía\n\ntexto' });
  b.guardarNotebook('# Otra', id); expect(b.notebooks()).toMatchObject([{ id, titulo: 'Otra' }]); expect(() => b.guardarNotebook('x', '..\\..\\fuera')).toThrow(); expect(() => b.borrarNotebook('../x')).toThrow();
});
