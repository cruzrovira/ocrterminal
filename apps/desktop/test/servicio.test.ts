import { mkdtempSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { leerAjustes, type EventoAgente, type Shell } from '@ocr/contracts';
import { detectarShells } from '@ocr/terminal/nodo';
import { afterEach, expect, test } from 'vitest';
import { abrirBase } from '../src/main/historial.ts';
import type { CuentaChatGPT } from '../src/main/ia/chatgpt.ts';
import { Conversaciones } from '../src/main/ia/conversaciones.ts';
import { Credenciales } from '../src/main/ia/credenciales.ts';
import { ServiciosMcp } from '../src/main/ia/mcp.ts';
import { ServicioIa } from '../src/main/ia/servicio.ts';

const cerrar: (() => void)[] = []; afterEach(() => cerrar.splice(0).forEach((f) => f()));
const cifrador = { isEncryptionAvailable: () => true, encryptString: (t: string) => Buffer.from(t), decryptString: (b: Buffer) => b.toString() };
const trozo = (d: object, fin: string | null = null) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: fin }] })}\n\n`;
const uso = (nombre: string, a: object) => trozo({ tool_calls: [{ index: 0, id: `c${Math.random()}`, function: { name: nombre, arguments: JSON.stringify(a) } }] }) + trozo({}, 'tool_calls') + 'data: [DONE]\n\n';
const texto = (t: string) => trozo({ content: t }) + trozo({}, 'stop') + 'data: [DONE]\n\n';

/** Servicio completo contra un endpoint local compatible con OpenAI. */
async function montar(respuestas: string[], espera = 0, shell?: Shell) {
  const recibido: { messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] }[] = [];
  const s = http.createServer((q, r) => { let c = ''; q.on('data', (d) => (c += d)); q.on('end', () => { if (q.url!.endsWith('/models')) return r.end('{"data":[{"id":"m1"}]}'); recibido.push(JSON.parse(c)); setTimeout(() => r.writeHead(200, { 'content-type': 'text/event-stream' }).end(respuestas.shift() ?? texto('fin')), espera); }); });
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); cerrar.push(() => { s.closeAllConnections(); s.close(); });
  const datos = mkdtempSync(path.join(os.tmpdir(), 'ocr-srv-')), base = abrirBase(path.join(datos, 'x.db')); cerrar.push(() => base.close());
  const ajustes = leerAjustes({ compatibles: [{ id: 'l', nombre: 'Local', url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/v1` }] });
  const credenciales = new Credenciales(path.join(datos, 'c.json'), cifrador), conversaciones = new Conversaciones(base), eventos: EventoAgente[] = [];
  const ia = new ServicioIa({ credenciales, conversaciones, datos, ajustes: () => ajustes, mcp: new ServiciosMcp({ servidores: () => [], credenciales }), chatgpt: { conectada: false } as CuentaChatGPT, shell: async () => shell ?? (await detectarShells())[0], emitir: (_id, e) => eventos.push(e) });
  const hasta = async (f: () => boolean) => { for (let i = 0; !f(); i++) { if (i > 300) throw new Error(`Tiempo agotado: ${JSON.stringify(eventos)}`); await new Promise((r) => setTimeout(r, 20)); } };
  const enviar = (cwd: string, o: object = {}) => { eventos.length = 0; return ia.enviar({ proveedor: 'compatible:l', modelo: 'm1', texto: 'Hola\nmás', adjuntos: [], cwd, ...o }); };
  const fin = () => hasta(() => eventos.some((e) => e.tipo === 'fin' || e.tipo === 'error')), permiso = async () => { await hasta(() => eventos.some((e) => e.tipo === 'permiso')); return eventos.find((e) => e.tipo === 'permiso')!.solicitud; };
  return { ia, eventos, enviar, fin, permiso, recibido, conversaciones, carpeta: () => mkdtempSync(path.join(os.tmpdir(), 'ocr-raiz-')) };
}

test('conversación completa: permiso único, resultado y guardado', async () => {
  const { ia, eventos, enviar, fin, permiso, conversaciones, carpeta } = await montar([uso('ejecutar_comando', { comando: 'echo ñu' }), texto('listo')]);
  const { conversacionId: id } = await enviar(carpeta()); const p = await permiso(); expect(p).toMatchObject({ accion: 'ejecutar', comando: 'echo ñu' });
  ia.responderPermiso(id, p.id, 'permitir'); await fin();
  expect(eventos.filter((e) => e.tipo === 'permiso')).toHaveLength(1); expect(eventos.find((e) => e.tipo === 'resultado')).toMatchObject({ error: false, contenido: expect.stringContaining('ñu') });
  await new Promise((r) => setTimeout(r, 20)); expect(conversaciones.abrir(id)).toMatchObject({ titulo: 'Hola', mensajes: { length: 4 } });
});
test('lo permitido para la sesión no vale en otra carpeta', async () => {
  const w = { ruta: 'a.txt', contenido: 'x' }, { ia, eventos, enviar, fin, permiso, carpeta } = await montar([uso('escribir_archivo', w), texto('.'), uso('escribir_archivo', { ...w, ruta: 'b.txt' }), texto('.'), uso('escribir_archivo', w), texto('.')]);
  const a = carpeta(), { conversacionId } = await enviar(a); ia.responderPermiso(conversacionId, (await permiso()).id, 'permitirSesion'); await fin(); await new Promise((r) => setTimeout(r, 30));
  await enviar(a, { conversacionId }); await fin(); expect(eventos.some((e) => e.tipo === 'permiso')).toBe(false); await new Promise((r) => setTimeout(r, 30));
  await enviar(carpeta(), { conversacionId }); expect((await permiso()).accion).toBe('editar'); ia.cancelar(conversacionId); await fin();
});
test('borrar una conversación en curso no la recrea', async () => {
  const { ia, enviar, fin, conversaciones, carpeta } = await montar([texto('tarde')], 300); const { conversacionId } = await enviar(carpeta());
  await new Promise((r) => setTimeout(r, 60)); ia.borrar(conversacionId); await fin(); await new Promise((r) => setTimeout(r, 400)); expect(conversaciones.listar()).toEqual([]);
});
test('el modo plan solo ofrece herramientas de lectura', async () => {
  const { enviar, fin, recibido, carpeta } = await montar([texto('plan')]); await enviar(carpeta(), { modo: 'plan' }); await fin();
  const n = recibido[0]!.tools!.map((t) => t.function.name); expect(n).toContain('leer_archivo'); expect(n.some((x) => /editar|escribir|ejecutar|mcp/.test(x))).toBe(false); expect(recibido[0]!.messages[0]!.content).toContain('MODO PLAN');
});
test('en un panel SSH el agente no tiene herramientas sobre este equipo', async () => {
  const { enviar, fin, recibido } = await montar([texto('ok')], 0, { id: 'ssh:x', nombre: 'SSH · x', tipo: 'ssh', ruta: 'ssh.exe', servidor: 'x' }); await enviar('/home/u'); await fin();
  expect(recibido[0]!.tools ?? []).toEqual([]); expect(recibido[0]!.messages[0]!.content).toContain('SSH');
});
