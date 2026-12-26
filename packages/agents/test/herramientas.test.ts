import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearHerramientas } from '../src/index.ts';
import { diffUnificado } from '../src/diff.ts';
import { esSensible, resolverRuta } from '../src/rutas.ts';

let base: string;
let raiz: string;
const enWindows = it.runIf(process.platform === 'win32');

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'ocr-agentes-'));
  raiz = join(base, 'Proyecto');
  await mkdir(join(raiz, 'src'), { recursive: true });
  await mkdir(join(base, 'fuera'));
  await writeFile(join(base, 'fuera', 'ajeno.txt'), 'aguja ajena');
  await writeFile(join(raiz, 'src', 'a.txt'), 'uno\r\naguja\r\ntres\r\n');
  await writeFile(join(raiz, '.env'), 'aguja=secreta');
  // En Windows una junction no requiere privilegios.
  await symlink(join(base, 'fuera'), join(raiz, 'salida'), 'junction');
});
afterAll(() => rm(base, { recursive: true, force: true }));

const usar = async (nombre: string, entrada: Record<string, unknown>, salida = { salida: '', codigo: 0 }) => {
  const h = crearHerramientas({ raiz, ejecutar: async () => salida }).find((x) => x.nombre === nombre)!;
  const p = await h.preparar(entrada);
  return { ...p, diff: await p.calcularDiff?.() };
};
const senal = new AbortController().signal;

describe('rutas', () => {
  it('dentro, fuera y archivos nuevos', async () => {
    expect(await resolverRuta(raiz, 'src/a.txt')).toMatchObject({ fuera: false, sensible: false });
    expect(await resolverRuta(raiz, 'nuevo/sub/b.txt')).toMatchObject({ fuera: false });
    expect(await resolverRuta(raiz, '.')).toMatchObject({ fuera: false });
    expect(await resolverRuta(raiz, '..')).toMatchObject({ fuera: true });
    expect(await resolverRuta(raiz, 'src/../../fuera/ajeno.txt')).toMatchObject({ fuera: true });
    expect(await resolverRuta(raiz, join(base, 'Proyecto-otro', 'x'))).toMatchObject({ fuera: true });
  });

  it('una junction que sale de la raíz cuenta como fuera, también para archivos nuevos', async () => {
    expect(await resolverRuta(raiz, 'salida/ajeno.txt')).toMatchObject({ fuera: true });
    expect(await resolverRuta(raiz, 'salida/nuevo/x.txt')).toMatchObject({ fuera: true });
  });

  it('un enlace roto se rechaza', async () => {
    await symlink(join(base, 'no-existe'), join(raiz, 'roto'), 'junction');
    await expect(resolverRuta(raiz, 'roto/x')).rejects.toThrow();
  });

  enWindows('mayúsculas, UNC, dispositivos, unidades y flujos alternativos', async () => {
    expect(await resolverRuta(raiz, join(raiz.toUpperCase(), 'SRC', 'A.TXT'))).toMatchObject({ fuera: false });
    expect(await resolverRuta(raiz, '\\\\servidor.invalid\\c\\x')).toMatchObject({ fuera: true });
    expect(await resolverRuta(raiz, '//servidor.invalid/c/x')).toMatchObject({ fuera: true });
    for (const mala of ['\\\\?\\C:\\x', '\\\\.\\pipe\\x', 'C:x', 'src/a.txt:flujo', 'src/a.txt::$DATA', '.env.', '.env ', 'NUL']) {
      await expect(resolverRuta(raiz, mala), mala).rejects.toThrow();
    }
  });

  it('detecta archivos sensibles', () => {
    for (const s of ['.env', 'a/.ENV.local', 'prod.env', 'k.pem', 'id_ed25519', '.ssh/config', '.aws\\credentials', 'secrets.yaml', '.npmrc', '.git/config']) expect(esSensible(s), s).toBe(true);
    for (const s of ['src/a.ts', 'id_ed25519.pub', 'environment.ts', 'credentials.ts']) expect(esSensible(s), s).toBe(false);
  });
});

describe('herramientas', () => {
  it('lee por rango, y marca como obligatorio lo externo y lo sensible', async () => {
    const p = await usar('leer_archivo', { ruta: 'src/a.txt', desde: 2, hasta: 2 });
    expect(p.obligatorio).toBe(false);
    expect(await p.ejecutar(senal)).toBe('aguja\r');
    expect((await usar('leer_archivo', { ruta: '.env' })).obligatorio).toBe(true);
    expect((await usar('leer_archivo', { ruta: 'salida/ajeno.txt' })).obligatorio).toBe(true);
    expect((await usar('escribir_archivo', { ruta: '.git/hooks/pre-commit', contenido: 'x' })).obligatorio).toBe(true);
  });

  it('busca sin seguir junctions ni leer secretos', async () => {
    const r = await (await usar('buscar_texto', { texto: 'AGUJA' })).ejecutar(senal);
    expect(r).toContain('a.txt:2');
    expect(r).not.toContain('secreta');
    expect(r).not.toContain('ajena');
  });

  it('edita de forma única, respetando CRLF, y muestra el diff', async () => {
    const p = await usar('editar_archivo', { ruta: 'src/a.txt', antiguo: 'aguja\ntres', nuevo: 'pajar\ntres' });
    expect(p.diff).toContain('-aguja\r\n+pajar\r');
    await p.ejecutar(senal);
    expect(await readFile(join(raiz, 'src', 'a.txt'), 'utf8')).toBe('uno\r\npajar\r\ntres\r\n');
    await expect(usar('editar_archivo', { ruta: 'src/a.txt', antiguo: '\r\n', nuevo: '' })).rejects.toThrow('varias veces');
    await expect(usar('editar_archivo', { ruta: 'src/a.txt', antiguo: 'nada', nuevo: '' })).rejects.toThrow('no aparece');
  });

  it('no escribe si el archivo cambió después del diff', async () => {
    await writeFile(join(raiz, 'c.txt'), 'v1');
    const p = await usar('escribir_archivo', { ruta: 'c.txt', contenido: 'mío' });
    await writeFile(join(raiz, 'c.txt'), 'del usuario');
    await expect(p.ejecutar(senal)).rejects.toThrow('cambió');
    expect(await readFile(join(raiz, 'c.txt'), 'utf8')).toBe('del usuario');
  });

  it('crea carpetas, recorta salidas y trata un código distinto de 0 como error', async () => {
    await (await usar('escribir_archivo', { ruta: 'n/m.txt', contenido: 'x' })).ejecutar(senal);
    expect(await readFile(join(raiz, 'n', 'm.txt'), 'utf8')).toBe('x');
    const largo = await (await usar('ejecutar_comando', { comando: 'x' }, { salida: 'a'.repeat(100_000), codigo: 0 })).ejecutar(senal);
    expect(largo).toContain('salida recortada');
    expect(largo.length).toBeLessThan(41_000);
    await expect((await usar('ejecutar_comando', { comando: 'x' }, { salida: 'mal', codigo: 2 })).ejecutar(senal)).rejects.toThrow('código de salida: 2');
  });

  it('rechaza argumentos no válidos', async () => {
    await expect(usar('leer_archivo', {})).rejects.toThrow('falta');
    await expect(usar('leer_archivo', { ruta: 3 })).rejects.toThrow('debe ser');
    await expect(usar('listar_carpeta', { _json_invalido: '{' })).rejects.toThrow('sobra');
  });

  it('diff con varios bloques', () => {
    const antes = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n') + '\n';
    const d = diffUnificado('f', antes, antes.replace('l1\n', 'X\n').replace('l18\n', ''));
    expect(d).toContain('@@ -1,5 +1,5 @@');
    expect(d).toContain('@@ -16,5 +16,4 @@');
    expect(diffUnificado('f', '', 'a\n')).toContain('@@ -0,0 +1,1 @@');
  });

  it('protege la carpeta de datos aunque se indique por un enlace y aún no exista', async () => {
    // Mismo caso que un nombre corto de Windows (RUNNER~1): la ruta indicada y la real difieren.
    const enlace = join(base, 'enlace'); await symlink(raiz, enlace, 'junction');
    const h = crearHerramientas({ raiz, protegidas: [join(enlace, 'datos-nuevos')], ejecutar: async () => ({ salida: '', codigo: 0 }) }).find((x) => x.nombre === 'escribir_archivo')!;
    expect((await h.preparar({ ruta: 'datos-nuevos/ajustes.json', contenido: '{}' })).obligatorio).toBe(true);
    expect((await h.preparar({ ruta: 'otra/ajustes.json', contenido: '{}' })).obligatorio).toBe(false);
  });
});
