import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import { crearTraductor, recursos } from '../src/index.ts';

const plano = (o: object, p = ''): Record<string, string> =>
  Object.assign({}, ...Object.entries(o).map(([k, v]) => (typeof v === 'object' ? plano(v, `${p}${k}.`) : { [p + k]: v })));
const es = plano(recursos.es.translation), en = plano(recursos.en.translation);

test('español e inglés tienen las mismas claves', () => expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort()));
test('ningún texto vacío y mismas variables', () => {
  const v = (s: string) => (s.match(/\{\{.*?\}\}/g) ?? []).sort();
  for (const k of Object.keys(es)) { expect(en[k], k).toBeTruthy(); expect(es[k], k).toBeTruthy(); expect(v(en[k]!), k).toEqual(v(es[k]!)); }
});
test('cambia de idioma en vivo', async () => {
  const t = crearTraductor('es'); expect(t.t('ajustes.titulo')).toBe('Ajustes');
  await t.changeLanguage('en'); expect(t.t('ajustes.titulo')).toBe('Settings');
});

const raiz = path.resolve(import.meta.dirname, '../../../apps/desktop/src');
const archivos = readdirSync(raiz, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
test('la interfaz no tiene textos fijos', () => {
  const malos: string[] = [];
  for (const f of archivos.filter((x) => x.endsWith('.tsx'))) {
    const s = readFileSync(path.join(raiz, f), 'utf8');
    for (const m of s.matchAll(/<\w[^<>]*[^=\-]>([^<>{}=;()]*\p{L}{2,}[^<>{}=;()]*)<\//gu)) malos.push(`${f}: ${m[1]!.trim()}`);
    for (const m of s.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]*\p{L}{2,}[^"]*)"/gu)) malos.push(`${f}: ${m[1]}`);
  }
  expect(malos.filter((m) => !m.endsWith(': ocrterminal'))).toEqual([]);
});
test('toda clave usada existe', () => {
  const faltan = archivos.flatMap((f) => [...readFileSync(path.join(raiz, f), 'utf8').matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]!).filter((k) => !(k in es) && !(`${k}_one` in es)));
  expect(faltan).toEqual([]);
});
