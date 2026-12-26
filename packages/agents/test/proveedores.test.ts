import { describe, expect, it } from 'vitest';
import { crearAnthropic, crearCompatible, crearOpenAI } from '../src/index.ts';
import { CLAVE, fallo, flujo, peticion, recoger, servidor } from './simulado.ts';

const sse = (...e: unknown[]) => e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join('');
const json = (x: unknown) => new Response(JSON.stringify(x));
const pensar = sse(
  { type: 'message_start', message: {} },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'mmm' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'FIRMA' } },
  { type: 'content_block_start', index: 1, content_block: { type: 'redacted_thinking', data: 'XX' } },
  { type: 'content_block_start', index: 2, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 2, delta: { type: 'text_delta', text: 'hola' } },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
  { type: 'message_stop' },
);

describe('Anthropic', () => {
  it('conserva el razonamiento firmado, lo devuelve en orden y usa caché y el tope del modelo', async () => {
    const s = servidor(flujo(pensar), flujo(pensar));
    const p = crearAnthropic({ clave: CLAVE, fetch: s.fetch });
    const [, fin] = await recoger(p);
    if (fin?.tipo !== 'fin') throw new Error('sin fin');
    await recoger(p, { mensajes: [...peticion().mensajes, fin.mensaje] });
    const { cuerpo, cabeceras } = s.registro[1]!;
    expect(cuerpo.messages[1].content).toEqual([
      { type: 'thinking', thinking: 'mmm', signature: 'FIRMA' }, { type: 'redacted_thinking', data: 'XX' }, { type: 'text', text: 'hola' },
    ]);
    expect(cuerpo).toMatchObject({ max_tokens: 1234, cache_control: { type: 'ephemeral' }, stream: true });
    expect(cuerpo.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(cabeceras['x-api-key']).toBe(CLAVE);
  });

  it('si el razonamiento ya no vale para la conversación, lo omite y repite', async () => {
    const s = servidor(fallo(400, { error: { type: 'invalid_request_error', message: 'messages.1.content.0: The block is bound to a different conversation.' } }), flujo(pensar));
    await recoger(crearAnthropic({ clave: CLAVE, fetch: s.fetch }), {
      mensajes: [...peticion().mensajes, { rol: 'asistente', partes: [{ tipo: 'crudo', proveedor: 'anthropic', datos: { type: 'thinking', signature: 'F' } }, { tipo: 'texto', texto: 'a' }] }],
    });
    expect(s.registro[1]!.cuerpo.messages[1].content).toEqual([{ type: 'text', text: 'a' }]);
  });

  it('un error dentro del flujo antes de emitir texto se reintenta', async () => {
    const s = servidor(flujo(sse({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })), flujo(pensar));
    expect((await recoger(crearAnthropic({ clave: CLAVE, fetch: s.fetch }))).at(-1)?.tipo).toBe('fin');
    expect(s.registro).toHaveLength(2);
  });

  it('lista los modelos de la API, con paginación', async () => {
    const s = servidor(
      json({ data: [{ id: 'uno', display_name: 'Uno' }], has_more: true, last_id: 'uno' }),
      json({ data: [{ id: 'dos', display_name: 'Dos' }], has_more: false }),
    );
    expect(await crearAnthropic({ clave: CLAVE, fetch: s.fetch }).modelos()).toEqual([{ id: 'uno', nombre: 'Uno' }, { id: 'dos', nombre: 'Dos' }]);
    expect(s.registro[1]!.url).toContain('after_id=uno');
  });
});

describe('OpenAI y ChatGPT', () => {
  const chatgpt = (s: ReturnType<typeof servidor>) => crearOpenAI({ id: 'chatgpt', obtenerToken: async () => CLAVE, fetch: s.fetch });
  const razonamiento = { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'CIFRADO' };

  it('envía store:false y stream:true y devuelve intacto el razonamiento cifrado', async () => {
    const respuesta = sse(
      { type: 'response.output_item.done', output_index: 0, item: razonamiento },
      { type: 'response.output_item.done', output_index: 1, item: { type: 'function_call', call_id: 'c1', name: 'leer', arguments: '{}' } },
      { type: 'response.completed', response: {} },
    );
    const s = servidor(flujo(respuesta), flujo(respuesta));
    const p = chatgpt(s);
    const [fin] = await recoger(p);
    if (fin?.tipo !== 'fin') throw new Error('sin fin');
    expect(fin.mensaje.partes[0]).toEqual({ tipo: 'crudo', proveedor: 'chatgpt', datos: razonamiento });
    await recoger(p, { mensajes: [...peticion().mensajes, fin.mensaje] });
    expect(s.registro[1]!.cuerpo).toMatchObject({ store: false, stream: true });
    expect(s.registro[1]!.cuerpo.input.slice(1)).toEqual([razonamiento, { type: 'function_call', call_id: 'c1', name: 'leer', arguments: '{}' }]);
  });

  it('solo muestra los modelos visibles del plan', async () => {
    const s = servidor(json({ models: [{ slug: 'a', display_name: 'A', visibility: 'list' }, { slug: 'b', visibility: 'hide' }] }));
    expect(await chatgpt(s).modelos()).toEqual([{ id: 'a', nombre: 'A' }]);
  });

  it('el límite del plan es «limite» y no se reintenta, por HTTP o dentro del flujo', async () => {
    const error = { code: 'subscription_sharing_usage_limit_exceeded', message: 'x' };
    for (const respuesta of [fallo(429, { error }), flujo(sse({ type: 'response.failed', response: { error } }))]) {
      const s = servidor(respuesta);
      await expect(recoger(chatgpt(s))).rejects.toMatchObject({ codigo: 'limite' });
      expect(s.registro).toHaveLength(1);
    }
  });
});

describe('compatible', () => {
  it('funciona sin clave y sin índices en las llamadas', async () => {
    const trozo = (tool_calls: unknown[], finish_reason: string | null = null) => ({ choices: [{ delta: { tool_calls }, finish_reason }] });
    const s = servidor(flujo(sse(
      trozo([{ id: 'a', function: { name: 'f', arguments: '{"x":' } }]),
      trozo([{ function: { arguments: '1}' } }]),
      trozo([{ id: 'b', function: { name: 'g', arguments: 'roto' } }], 'stop'),
    )));
    const [fin] = await recoger(crearCompatible({ id: 'o', nombre: 'Ollama', url: 'http://localhost:11434/v1/', fetch: s.fetch }));
    expect(fin).toMatchObject({
      motivo: 'herramientas',
      mensaje: { partes: [{ id: 'a', nombre: 'f', entrada: { x: 1 } }, { id: 'b', nombre: 'g', entrada: { _json_invalido: 'roto' } }] },
    });
    expect(s.registro[0]!.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(s.registro[0]!.cabeceras).not.toHaveProperty('authorization');
  });
});
