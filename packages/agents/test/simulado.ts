/** Respuestas SSE simuladas de las tres APIs. Ninguna prueba usa red ni claves reales. */
import type { AgentProvider, EventoModelo, Peticion } from '@ocr/contracts';
import { crearAnthropic, crearCompatible, crearOpenAI } from '../src/index.ts';

export const CLAVE = 'sk-prueba-SECRETA-123';
export interface Guion { texto?: string; llamadas?: { id: string; nombre: string; args: string }[]; motivo?: 'limite' }
export interface Registro { url: string; cabeceras: Record<string, string>; cuerpo: any }

const datos = (...eventos: unknown[]) => eventos.map((e) => `event: x\r\ndata: ${typeof e === 'string' ? e : JSON.stringify(e)}\r\n\r\n`).join('');
const mitades = (s: string) => [s.slice(0, s.length >> 1), s.slice(s.length >> 1)];

function deAnthropic({ texto, llamadas = [], motivo }: Guion): string {
  const eventos: unknown[] = [{ type: 'message_start', message: { usage: { input_tokens: 4, cache_read_input_tokens: 6 } } }, { type: 'ping' }];
  let i = 0;
  const bloque = (content_block: unknown, ...deltas: unknown[]) => {
    eventos.push({ type: 'content_block_start', index: i, content_block },
      ...deltas.map((delta) => ({ type: 'content_block_delta', index: i, delta })), { type: 'content_block_stop', index: i });
    i++;
  };
  if (texto) bloque({ type: 'text', text: '' }, ...mitades(texto).map((t) => ({ type: 'text_delta', text: t })));
  for (const l of llamadas) {
    bloque({ type: 'tool_use', id: l.id, name: l.nombre, input: {} }, ...mitades(l.args).map((p) => ({ type: 'input_json_delta', partial_json: p })));
  }
  const stop_reason = motivo ? 'max_tokens' : llamadas.length ? 'tool_use' : 'end_turn';
  return datos(...eventos, { type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 7 } }, { type: 'message_stop' });
}

function deResponses({ texto, llamadas = [], motivo }: Guion): string {
  const eventos: unknown[] = [{ type: 'response.created', response: {} }];
  let i = 0;
  if (texto) {
    eventos.push(...mitades(texto).map((delta) => ({ type: 'response.output_text.delta', delta })),
      { type: 'response.output_item.done', output_index: i++, item: { type: 'message', content: [{ type: 'output_text', text: texto }] } });
  }
  for (const l of llamadas) {
    eventos.push({ type: 'response.output_item.done', output_index: i++, item: { type: 'function_call', call_id: l.id, name: l.nombre, arguments: l.args } });
  }
  const response = { usage: { input_tokens: 10, output_tokens: 7 }, ...(motivo && { incomplete_details: { reason: 'max_output_tokens' } }) };
  return datos(...eventos, { type: motivo ? 'response.incomplete' : 'response.completed', response });
}

function deChat({ texto, llamadas = [], motivo }: Guion): string {
  const eventos: unknown[] = [];
  const trozo = (delta: unknown, finish_reason: string | null = null) => eventos.push({ choices: [{ index: 0, delta, finish_reason }] });
  if (texto) for (const content of mitades(texto)) trozo({ content });
  llamadas.forEach((l, index) => {
    const [a, b] = mitades(l.args);
    trozo({ tool_calls: [{ index, id: l.id, type: 'function', function: { name: l.nombre, arguments: '' } }] });
    trozo({ tool_calls: [{ index, function: { arguments: a } }] });
    trozo({ tool_calls: [{ index, function: { arguments: b } }] });
  });
  trozo({}, motivo ? 'length' : llamadas.length ? 'tool_calls' : 'stop');
  eventos.push({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 7 } }, '[DONE]');
  return datos(...eventos);
}

/** Cuerpo en trozos de `tamano` bytes; con `abierto` no se cierra nunca. */
export function flujo(texto: string, tamano = 0, abierto = false): Response {
  const bytes = new TextEncoder().encode(texto);
  const paso = tamano || bytes.length || 1;
  let i = 0;
  return new Response(new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < bytes.length) c.enqueue(bytes.slice(i, (i += paso)));
      else if (!abierto) c.close();
      else return new Promise(() => {});
    },
  }));
}

export const fallo = (status: number, cuerpo: unknown, cabeceras?: Record<string, string>) =>
  new Response(JSON.stringify(cuerpo), { status, headers: cabeceras });

/** `fetch` que responde en orden; la consulta del tope de modelo de Anthropic se responde aparte. */
export function servidor(...respuestas: (Response | (() => Response))[]) {
  const registro: Registro[] = [];
  const falso = (async (url: string, init: RequestInit) => {
    if (/\/v1\/models\/[^?]+$/.test(url)) return new Response(JSON.stringify({ id: 'm', max_tokens: 1234 }));
    registro.push({ url, cabeceras: init.headers as Record<string, string>, cuerpo: init.body ? JSON.parse(init.body as string) : undefined });
    const r = respuestas.shift();
    if (!r) throw new TypeError(`sin respuesta preparada (${CLAVE})`);
    return typeof r === 'function' ? r() : r;
  }) as typeof fetch;
  return { fetch: falso, registro };
}

export const PROVEEDORES: { nombre: string; sse: (g: Guion) => string; crear: (f: typeof fetch) => AgentProvider }[] = [
  { nombre: 'anthropic', sse: deAnthropic, crear: (f) => crearAnthropic({ clave: CLAVE, fetch: f }) },
  { nombre: 'openai', sse: deResponses, crear: (f) => crearOpenAI({ id: 'openai', obtenerToken: () => CLAVE, fetch: f }) },
  { nombre: 'compatible', sse: deChat, crear: (f) => crearCompatible({ id: 'x', nombre: 'X', url: 'http://local/v1', clave: CLAVE, fetch: f }) },
];

export const peticion = (extra: Partial<Peticion> = {}): Peticion => ({
  modelo: 'm', sistema: 's', herramientas: [], senal: new AbortController().signal,
  mensajes: [{ rol: 'usuario', partes: [{ tipo: 'texto', texto: 'hola' }] }], ...extra,
});

export async function recoger(p: AgentProvider, extra?: Partial<Peticion>): Promise<EventoModelo[]> {
  const eventos: EventoModelo[] = [];
  for await (const e of p.generar(peticion(extra))) eventos.push(e);
  return eventos;
}
