import xterm from '@xterm/headless';
import { expect, test, vi } from 'vitest';
import { aBloque, alinear, Bloques, teclasDe } from '../src/bloques.ts';

const b64 = (t: string) => Buffer.from(t).toString('base64');
const m = (x: string, s = 'ok') => `\x1b]6973;${s};${x}\x07`;
const prompt = (cwd = 'C:\\') => `${m(`P;${b64(cwd)}`)}${m('A')}> ${m('B')}`;
const comando = (c: string, salida: string, codigo = 0) => `${c}\r\n${m(`E;${b64(c)}`)}${m('C')}${salida}${m(`D;${codigo}`)}`;
function montar(cols = 40, scrollback = 100) {
  const term = new xterm.Terminal({ cols, rows: 10, scrollback, allowProposedApi: true });
  const alTerminar = vi.fn();
  const b = new Bloques(term as never, 'ok', { alTerminar });
  return { b, alTerminar, escribir: (d: string) => new Promise<void>((r) => term.write(d, r)), term };
}

test('separa comando, salida, código y carpeta', async () => {
  const { b, escribir, alTerminar } = montar();
  await escribir(prompt('C:\\año') + comando('echo ñ', 'ñ 日本\r\n', 3) + prompt());
  expect(aBloque(b.lista[0]!)).toMatchObject({ comando: 'echo ñ', salida: 'ñ 日本', codigo: 3, cwd: 'C:\\año', truncado: false });
  expect(alTerminar).toHaveBeenCalledOnce(); expect(b.enPrompt).toBe(true);
});
test('un programa no puede falsificar bloques', async () => {
  const { b, escribir } = montar();
  await escribir(prompt() + comando('ver', `${m('D;0', 'otro')}${m('D;0', '')}real\r\n`, 1));
  expect(b.lista).toHaveLength(1); expect(b.lista[0]).toMatchObject({ codigo: 1, salida: 'real' });
});
test('une las líneas partidas por el ancho', async () => {
  const { b, escribir } = montar(20);
  await escribir(prompt() + comando('x', `${'a'.repeat(55)}\r\n`));
  expect(b.lista[0]!.salida).toBe('a'.repeat(55));
});
test('salida vacía y sin salto final', async () => {
  const { b, escribir } = montar();
  await escribir(prompt() + comando('a', '') + prompt() + comando('b', 'fin') + prompt());
  expect(b.lista.map((x) => x.salida)).toEqual(['', 'fin']);
});
test('marca la salida que supera el historial', async () => {
  const { b, escribir } = montar(40, 20);
  await escribir(prompt() + comando('x', Array.from({ length: 200 }, (_, i) => `${i}\r\n`).join('')));
  expect(b.lista[0]!.truncado).toBe(true); expect(b.lista[0]!.salida.endsWith('199')).toBe(true);
});
test('un comando en curso no tiene código', async () => {
  const { b, escribir } = montar();
  await escribir(`${prompt()}x\r\n${m(`E;${b64('x')}`)}${m('C')}parcial`);
  expect(b.lista[0]!.codigo).toBeNull(); expect(b.enPrompt).toBe(false);
});
test('un comando guardado no puede enviar secuencias de control', () => { expect(teclasDe('echo\x1b]0;x\x07\x03 a\n', 'bash', true)).toBe('echo]0;x a\r'); });
test.each([[8, 5], [2, 6], [0, 9], [9, 0]])('alinea el cursor de la fila %i a la %i sin perder líneas', async (de, a) => {
  const { escribir, term } = montar();
  await escribir(Array.from({ length: de + 1 }, (_, i) => `l${i}`).join('\r\n'));
  await escribir(alinear(term.buffer.active, a, 10));
  const buf = term.buffer.active, texto = (y: number) => buf.getLine(y)?.translateToString(true);
  expect([buf.cursorY, buf.cursorX]).toEqual([a, 2]);
  expect(texto(buf.baseY + a)).toBe(`l${de}`);
  expect(Array.from({ length: buf.length }, (_, y) => texto(y)).filter(Boolean)).toEqual(Array.from({ length: de + 1 }, (_, i) => `l${i}`));
});
test('no mueve nada si ya coincide o la respuesta no es válida', () => {
  for (const f of [4, NaN, -1, 10]) expect(alinear({ cursorY: 4, cursorX: 0 }, f, 10)).toBe('');
});
