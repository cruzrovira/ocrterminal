import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ServidorMcp } from '@ocr/contracts';
import { afterAll, expect, test } from 'vitest';
import { expandirSkill, herramientaSkill, reglas, skills } from '../src/main/ia/contexto.ts';
import { Credenciales } from '../src/main/ia/credenciales.ts';
import { ServiciosMcp } from '../src/main/ia/mcp.ts';

const raiz = mkdtempSync(path.join(os.tmpdir(), 'ocr-ctx-')), sub = path.join(raiz, 'a/b'), datos = path.join(raiz, 'datos');
const poner = (f: string, t: string) => { mkdirSync(path.dirname(path.join(raiz, f)), { recursive: true }); writeFileSync(path.join(raiz, f), t); };
poner('.git/HEAD', ''); poner('AGENTS.md', 'regla raíz'); poner('CLAUDE.md', 'no se lee: ya hay AGENTS'); poner('a/b/CLAUDE.md', 'regla cercana'); poner('datos/AGENTS.md', 'regla global');
poner('.agents/skills/publicar/SKILL.md', '---\nname: publicar\ndescription: Publica una versión\n---\nPasos: uno'); poner('.agents/skills/rota/SKILL.md', '---\nname: [\n---\nx');

test('reglas: global, raíz y carpeta actual, en ese orden', () => {
  const r = reglas(sub, datos); expect(r.indexOf('regla global')).toBeLessThan(r.indexOf('regla raíz')); expect(r.indexOf('regla raíz')).toBeLessThan(r.indexOf('regla cercana')); expect(r).not.toContain('no se lee');
});
test('fuera de un proyecto no se leen las carpetas superiores', () => {
  const x = mkdtempSync(path.join(os.tmpdir(), 'ocr-sin-')); mkdirSync(path.join(x, 'h')); writeFileSync(path.join(x, 'AGENTS.md'), 'ajena'); expect(reglas(path.join(x, 'h'), datos)).not.toContain('ajena');
});
test('skills: se descubren desde subcarpetas, se expanden y se cargan bajo demanda', async () => {
  const s = skills(sub).filter((x) => x.origen === 'proyecto'); expect(s.map((x) => x.nombre)).toEqual(['publicar']);
  expect(expandirSkill('/publicar la 2', s)).toMatch(/Pasos: uno[\s\S]*la 2$/); expect(expandirSkill('/otra', s)).toBe('/otra');
  expect(await (await herramientaSkill(s, 'es')[0]!.preparar({ nombre: 'publicar' })).ejecutar(new AbortController().signal)).toContain('Pasos: uno');
});

const cifrador = { isEncryptionAvailable: () => true, encryptString: (t: string) => Buffer.from(t), decryptString: (b: Buffer) => b.toString() };
let lista: ServidorMcp[] = [];
const mcp = new ServiciosMcp({ servidores: () => lista, credenciales: new Credenciales(path.join(raiz, 'cred.json'), cifrador) });
afterAll(() => mcp.cerrarTodo());
test('MCP: herramientas, secretos y aislamiento del entorno', async () => {
  process.env.OCR_AJENA = 'privada';
  const s: ServidorMcp = { tipo: 'comando', id: 'p', nombre: 'Prueba', activo: true, comando: process.execPath, args: [path.join(import.meta.dirname, 'servidor-mcp.mjs')], secretos: ['CLAVE'] };
  const roto: ServidorMcp = { ...s, id: 'roto', comando: 'no-existe-este-programa', secretos: [] };
  lista = [s, roto]; await mcp.cambiar(s, { CLAVE: 'secreto-3' });
  expect(await mcp.probar('p')).toEqual(['saludar', 'fallar']); await expect(mcp.probar('roto')).rejects.toMatchObject({ codigo: 'red' });
  const h = await mcp.herramientas(), senal = new AbortController().signal; expect(h.map((x) => x.nombre)).toEqual(['mcp__p__saludar', 'mcp__p__fallar']);
  const p = await h[0]!.preparar({ a: 'ñ' }); expect(p.accion).toBe('mcp'); expect(await p.ejecutar(senal)).toBe('hola ñ ••• -');
  await expect((await h[1]!.preparar({})).ejecutar(senal)).rejects.toThrow('malo');
  // Al cambiar el programa, el secreto anterior no se entrega al nuevo.
  const otro = { ...s, args: [...s.args, 'x'] }; lista = [otro]; await mcp.cambiar(otro, {});
  expect(await (await (await mcp.herramientas())[0]!.preparar({ a: 'b' })).ejecutar(senal)).toBe('hola b - -');
});
