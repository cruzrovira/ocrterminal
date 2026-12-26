// Integración con las shells reales instaladas en el equipo.
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import xterm from '@xterm/headless';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Bloques } from '../src/bloques.ts';
import { abrirSesion, detectarShells, prepararIntegracion, type SesionPty } from '../src/nodo.ts';

const dir = path.join(mkdtempSync(path.join(os.tmpdir(), 'ocr-int-')), 'con espacio');
prepararIntegracion(dir);
const shells = (await detectarShells()).filter((s) => s.tipo !== 'wsl');

test('hay al menos una shell', () => expect(shells.length).toBeGreaterThan(0));
describe.each(shells)('$nombre', (shell) => {
  const esPs = shell.tipo !== 'bash';
  let s: SesionPty, b: Bloques;
  const hasta = async (f: () => boolean, que: string) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 25000) throw new Error(`Tiempo agotado: ${que}`); await new Promise((r) => setTimeout(r, 30)); } };
  const ejecutar = async (c: string) => { const n = b.lista.length; s.escribir(`${c}\r`); await hasta(() => b.lista.length > n && b.lista.at(-1)!.codigo !== null && b.enPrompt, c); return b.lista.at(-1)!; };
  beforeAll(async () => {
    const term = new xterm.Terminal({ cols: 100, rows: 30, scrollback: 5000, allowProposedApi: true });
    s = abrirSesion({ shell, cols: 100, rows: 30, cwd: os.tmpdir(), dirIntegracion: dir });
    b = new Bloques(term as never, s.secreto);
    s.alRecibir((d) => term.write(d)); term.onData((d) => s.escribir(d));
    await hasta(() => b.enPrompt, 'prompt');
  });
  afterAll(() => s?.cerrar());

  test('comando, salida y carpeta', async () => { const x = await ejecutar('echo hola'); expect(x).toMatchObject({ comando: 'echo hola', salida: 'hola', codigo: 0 }); expect(x.cwd!.toLowerCase()).toContain('temp'); });
  test('código de salida', async () => expect((await ejecutar(esPs ? 'cmd /c exit 3' : '(exit 3)')).codigo).toBe(3));
  test('tildes y eñes', async () => expect((await ejecutar('echo "acción ñandú ¿qué?"')).salida).toBe('acción ñandú ¿qué?'));
  test('muchas líneas sin alterar', async () => { const l = (await ejecutar(esPs ? '1..2000' : 'seq 2000')).salida.split('\n'); expect(l).toHaveLength(2000); expect(l.every((v, i) => v === String(i + 1))).toBe(true); });
  test('el secreto no queda en el entorno', async () => expect((await ejecutar(esPs ? '"[$env:OCR_SECRETO]"' : 'echo "[$OCR_SECRETO]"')).salida).toBe('[]'));
  test('Ctrl+C interrumpe', async () => { setTimeout(() => s.escribir('\x03'), 1200); expect((await ejecutar(esPs ? 'Start-Sleep 30' : 'sleep 30')).codigo).toBe(130); });
});
