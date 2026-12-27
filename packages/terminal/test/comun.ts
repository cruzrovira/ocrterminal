// Integración con las shells reales instaladas en el equipo. Cada shell tiene su archivo para que corran en paralelo.
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { TipoShell } from '@ocr/contracts';
import xterm from '@xterm/headless';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { Bloques, PREGUNTAR_FILA, teclasDe } from '../src/bloques.ts';
import { abrirSesion, detectarShells, prepararIntegracion, type SesionPty } from '../src/nodo.ts';

// Con el equipo cargado, el prompt Starship del usuario intercala avisos de lentitud en la salida que se compara.
process.env.STARSHIP_LOG = 'error';
const dir = path.join(mkdtempSync(path.join(os.tmpdir(), 'ocr-int-')), 'con espacio');
prepararIntegracion(dir);
export const shells = (await detectarShells()).filter((s) => s.tipo !== 'wsl' && s.tipo !== 'ssh');

// Git Bash hace de servidor: el «servidor» es un script que ejecuta la orden recibida, como hace sshd.
const bash = shells.find((s) => s.tipo === 'bash');
if (bash) { const servidor = path.join(dir, 'servidor').replaceAll('\\', '/'); writeFileSync(servidor, 'exec bash -c "$1"\n'); shells.push({ id: 'ssh', nombre: 'SSH', tipo: 'ssh', ruta: bash.ruta, servidor }); }

export const probar = (tipo: TipoShell) => describe.each(shells.filter((s) => s.tipo === tipo))('$nombre', (shell) => {
  const esPs = shell.tipo === 'pwsh' || shell.tipo === 'powershell';
  let s: SesionPty, b: Bloques;
  const filas: number[] = [];
  const term = new xterm.Terminal({ cols: 100, rows: 30, scrollback: 5000, allowProposedApi: true });
  const hasta = async (f: () => boolean, que: string) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 25000) throw new Error(`Tiempo agotado: ${que}`); await new Promise((r) => setTimeout(r, 30)); } };
  const ejecutar = async (c: string) => { const n = b.lista.length; s.escribir(`${c}\r`); await hasta(() => b.lista.length > n && b.lista.at(-1)!.codigo !== null && b.enPrompt, c); return b.lista.at(-1)!; };
  beforeAll(async () => {
    s = abrirSesion({ shell, cols: 100, rows: 30, cwd: shell.tipo === 'ssh' ? '/tmp' : os.tmpdir(), dirIntegracion: dir });
    b = new Bloques(term as never, s.secreto, { alSaberFila: (f) => filas.push(f) });
    s.alRecibir((d) => term.write(d)); term.onData((d) => s.escribir(d));
    await hasta(() => b.enPrompt, 'prompt');
  });
  afterAll(() => s?.cerrar());

  test('comando, salida y carpeta', async () => { const x = await ejecutar('echo hola'); expect(x).toMatchObject({ comando: 'echo hola', salida: 'hola', codigo: 0, sinHistorial: false }); expect(x.cwd!.toLowerCase()).toContain('temp'); });
  test('código de salida', async () => expect((await ejecutar(esPs ? 'cmd /c exit 3' : '(exit 3)')).codigo).toBe(3));
  test('tildes y eñes', async () => expect((await ejecutar('echo "acción ñandú ¿qué?"')).salida).toBe('acción ñandú ¿qué?'));
  test('muchas líneas sin alterar', async () => { const l = (await ejecutar(esPs ? '1..2000' : 'seq 2000')).salida.split('\n'); expect(l).toHaveLength(2000); expect(l.every((v, i) => v === String(i + 1))).toBe(true); });
  test('el secreto no queda en el entorno', async () => expect((await ejecutar(esPs ? '"[$env:OCR_SECRETO]"' : 'echo "[$OCR_SECRETO]"')).salida).toBe('[]'));
  test('caracteres especiales en el comando', async () => { const c = `echo 'a;b\\c'`; expect(await ejecutar(c)).toMatchObject({ comando: c, salida: 'a;b\\c' }); });
  test('repetir un comando conserva su texto', async () => { await ejecutar('echo uno'); expect(await ejecutar('echo uno')).toMatchObject({ comando: 'echo uno', salida: 'uno' }); });
  if (!esPs) test('un comando privado se ve pero no va al historial', async () => { await ejecutar('HISTCONTROL=ignorespace'); expect(await ejecutar(' echo secreto')).toMatchObject({ comando: 'echo secreto', sinHistorial: true }); });
  if (esPs) test('error de cmdlet tras un código nativo', async () => { await ejecutar('cmd /c exit 3'); expect((await ejecutar('Get-Item C:/no-existe')).codigo).toBe(1); });
  test('varias líneas de una vez', async () => {
    const n = b.lista.length, c = 'echo uno\necho dos', nuevos = () => b.lista.slice(n); s.escribir(teclasDe(c, shell.tipo, term.modes.bracketedPasteMode));
    await hasta(() => nuevos().map((x) => x.salida).join('\n') === 'uno\ndos' && b.enPrompt, c);
    // PowerShell las trata como una orden; bash ejecuta cada una por separado.
    if (esPs) expect(nuevos()).toMatchObject([{ comando: c, salida: 'uno\ndos', codigo: 0 }]); else expect(nuevos().map((x) => x.salida)).toEqual(['uno', 'dos']);
  });
  if (esPs) test('dice en qué fila está el cursor sin ensuciar la línea', async () => {
    expect(b.sincroniza).toBe(true);
    const n = filas.length; s.escribir(PREGUNTAR_FILA); await hasta(() => filas.length > n, 'fila');
    expect(filas.at(-1)).toBe(term.buffer.active.cursorY);
    expect(await ejecutar('echo limpio')).toMatchObject({ comando: 'echo limpio', salida: 'limpio' });
  });
  test('Ctrl+C interrumpe', async () => { setTimeout(() => s.escribir('\x03'), 1200); expect((await ejecutar(esPs ? 'Start-Sleep 30' : 'sleep 30')).codigo).toBe(130); });
});
