import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorIa } from '@ocr/contracts';
import { CLAVE, PROVEEDORES, fallo, flujo, peticion, recoger, servidor } from './simulado.ts';

afterEach(() => vi.useRealTimers());

const texto = (e: Awaited<ReturnType<typeof recoger>>) => e.map((x) => (x.tipo === 'texto' ? x.delta : '')).join('');

/** Espera la promesa avanzando los temporizadores de los reintentos. */
async function sinEsperas<T>(f: () => Promise<T>): Promise<T> {
  vi.useFakeTimers();
  const p = f();
  p.catch(() => {});
  await vi.runAllTimersAsync();
  return p;
}

describe.each(PROVEEDORES)('contrato común: $nombre', ({ sse, crear }) => {
  it('texto con trozos de 1 byte, CRLF y UTF-8', async () => {
    const s = servidor(flujo(sse({ texto: 'canción 🐢 ñandú' }), 1));
    const eventos = await recoger(crear(s.fetch));
    expect(texto(eventos)).toBe('canción 🐢 ñandú');
    expect(eventos.filter((e) => e.tipo === 'fin')).toEqual([{
      tipo: 'fin', motivo: 'completo', uso: { entrada: 10, salida: 7 },
      mensaje: { rol: 'asistente', partes: [{ tipo: 'texto', texto: 'canción 🐢 ñandú' }] },
    }]);
  });

  it('herramientas fragmentadas y varios pasos', async () => {
    const llamadas = [{ id: 'a1', nombre: 'leer', args: '{"ruta":"a.txt"}' }, { id: 'a2', nombre: 'leer', args: '{"ruta":"b.txt"}' }];
    const s = servidor(flujo(sse({ llamadas }), 7), flujo(sse({ texto: 'listo' })));
    const p = crear(s.fetch);
    const herramientas = [{ nombre: 'leer', descripcion: 'd', esquema: { type: 'object' } }];
    const [fin] = await recoger(p, { herramientas });
    if (fin?.tipo !== 'fin') throw new Error('sin fin');
    expect(fin.motivo).toBe('herramientas');
    expect(fin.mensaje.partes).toEqual([
      { tipo: 'herramienta', id: 'a1', nombre: 'leer', entrada: { ruta: 'a.txt' } },
      { tipo: 'herramienta', id: 'a2', nombre: 'leer', entrada: { ruta: 'b.txt' } },
    ]);
    const mensajes = [...peticion().mensajes, fin.mensaje, {
      rol: 'usuario' as const, partes: [{ tipo: 'resultado' as const, id: 'a1', contenido: 'uno', error: false }, { tipo: 'resultado' as const, id: 'a2', contenido: 'dos', error: true }],
    }];
    expect(texto(await recoger(p, { herramientas, mensajes }))).toBe('listo');
    const enviado = JSON.stringify(s.registro[1]!.cuerpo);
    for (const trozo of ['a1', 'a2', 'uno', 'dos', 'a.txt']) expect(enviado).toContain(trozo);
  });

  it('respuesta cortada por longitud', async () => {
    const eventos = await recoger(crear(servidor(flujo(sse({ texto: 'a medi', motivo: 'limite' }))).fetch));
    expect(eventos.at(-1)).toMatchObject({ tipo: 'fin', motivo: 'limite' });
  });

  it.each([
    [401, { error: { type: 'authentication_error', message: `Incorrect API key ${CLAVE}` } }, 'autenticacion', 1],
    [402, { error: { type: 'billing_error', message: 'pago' } }, 'saldo', 1],
    [429, { error: { type: 'insufficient_quota', code: 'insufficient_quota', message: 'quota' } }, 'saldo', 1],
    [429, { error: { type: 'rate_limit_error', message: `lento ${CLAVE}` } }, 'limite', 3],
    [529, { error: { type: 'overloaded_error', message: 'Overloaded' } }, 'limite', 3],
    [500, {}, 'red', 3],
    [404, { error: { type: 'not_found_error', message: 'model' } }, 'modelo', 1],
    [400, { error: { type: 'invalid_request_error', message: `mal ${CLAVE}` } }, 'otro', 1],
  ])('HTTP %i -> %s', async (estado, cuerpo, codigo, intentos) => {
    const s = servidor(...Array.from({ length: 4 }, () => () => fallo(estado, cuerpo)));
    const e = await sinEsperas(() => recoger(crear(s.fetch))).catch((x) => x);
    expect(e).toBeInstanceOf(ErrorIa);
    expect(e.codigo).toBe(codigo);
    expect(e.message).not.toContain(CLAVE);
    expect(s.registro).toHaveLength(intentos);
  });

  it('reintenta fallos de red y 429 respetando Retry-After con tope de 20 s', async () => {
    vi.useFakeTimers();
    const s = servidor(fallo(429, {}, { 'retry-after': '3600' }), () => { throw new TypeError('red'); }, flujo(sse({ texto: 'ok' })));
    const p = recoger(crear(s.fetch));
    await vi.advanceTimersByTimeAsync(19_999);
    expect(s.registro).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(s.registro).toHaveLength(2);
    await vi.runAllTimersAsync();
    expect(texto(await p)).toBe('ok');
  });

  it('no reintenta si ya emitió texto; flujo sin final es error de red', async () => {
    const entero = sse({ texto: 'hola mundo' });
    const s = servidor(flujo(entero.slice(0, entero.indexOf('mundo') + 40)), flujo(entero));
    const eventos: string[] = [];
    const error = await (async () => {
      for await (const e of crear(s.fetch).generar(peticion())) eventos.push(e.tipo);
    })().catch((x) => x);
    expect(error).toMatchObject({ codigo: 'red' });
    expect(eventos).toContain('texto');
    expect(eventos).not.toContain('fin');
    expect(s.registro).toHaveLength(1);
  });

  it('el error de red final no filtra la clave', async () => {
    const e = await sinEsperas(() => recoger(crear(servidor().fetch))).catch((x) => x);
    expect(e.codigo).toBe('red');
    expect(e.message).not.toContain(CLAVE);
  });

  it('cancelar a mitad del flujo lanza cancelado', async () => {
    const control = new AbortController();
    const entero = sse({ texto: 'hola mundo' });
    const s = servidor(flujo(entero.slice(0, entero.indexOf('mundo') + 40), 0, true));
    const e = await (async () => {
      for await (const _ of crear(s.fetch).generar(peticion({ senal: control.signal }))) control.abort();
    })().catch((x) => x);
    expect(e.codigo).toBe('cancelado');
  });

  it('cancelar durante la espera de reintento', async () => {
    const control = new AbortController();
    const s = servidor(fallo(429, {}, { 'retry-after': '20' }));
    const p = recoger(crear(s.fetch), { senal: control.signal }).catch((x) => x);
    setTimeout(() => control.abort(), 20);
    expect((await p).codigo).toBe('cancelado');
  });

  it('omite las partes crudas de otro proveedor', async () => {
    const s = servidor(flujo(sse({ texto: 'ok' })));
    await recoger(crear(s.fetch), {
      mensajes: [...peticion().mensajes, { rol: 'asistente', partes: [{ tipo: 'crudo', proveedor: 'compatible:otro', datos: { secreto: 'AJENO' } }, { tipo: 'texto', texto: 'ya' }] }],
    });
    expect(JSON.stringify(s.registro[0]!.cuerpo)).not.toContain('AJENO');
  });
});
