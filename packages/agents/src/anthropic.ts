/** Messages API: https://platform.claude.com/docs/en/build-with-claude/streaming */
import type { AgentProvider, Mensaje, Modelo, Parte, Peticion, EventoModelo } from '@ocr/contracts';
import { ErrorTransporte, argumentos, cancelado, conReintentos, cortado, detalle, errorDe, json, pedir, pedirJson, sse } from './comun.ts';

export interface OpcionesAnthropic { clave: string; fetch?: typeof fetch; base?: string }

/** Solo se usa si la API de modelos no informa del tope. */
const TOPE_SIN_DATOS = 8192;
const ESTADO_DE_TIPO: Record<string, number> = {
  authentication_error: 401, billing_error: 402, permission_error: 403, not_found_error: 404,
  rate_limit_error: 429, api_error: 500, timeout_error: 504, overloaded_error: 529,
};

const idSeguro = (id: string) => id.replace(/[^\w-]/g, '_');

function bloque(p: Parte, conCrudo: boolean): unknown {
  switch (p.tipo) {
    case 'texto': return p.texto ? { type: 'text', text: p.texto } : undefined;
    case 'herramienta': return { type: 'tool_use', id: idSeguro(p.id), name: p.nombre, input: p.entrada };
    case 'resultado': return { type: 'tool_result', tool_use_id: idSeguro(p.id), content: p.contenido, is_error: p.error };
    case 'crudo': return conCrudo && p.proveedor === 'anthropic' ? p.datos : undefined;
  }
}

const convertir = (mensajes: Mensaje[], conCrudo: boolean) => mensajes.flatMap((m) => {
  const content = m.partes.map((p) => bloque(p, conCrudo)).filter(Boolean);
  return content.length ? [{ role: m.rol === 'usuario' ? 'user' : 'assistant', content }] : [];
});

export function crearAnthropic({ clave, fetch: f = fetch, base = 'https://api.anthropic.com' }: OpcionesAnthropic): AgentProvider {
  const topes = new Map<string, number>();
  const cabeceras = { 'x-api-key': clave, 'anthropic-version': '2026-10-21', 'content-type': 'application/json' };
  const recordar = (m: any) => { if (typeof m?.max_tokens === 'number' && m.max_tokens > 0) topes.set(m.id, m.max_tokens); };

  async function tope(modelo: string, senal: AbortSignal): Promise<number> {
    if (!topes.has(modelo)) {
      try {
        recordar(await pedirJson(f, `${base}/v1/models/${encodeURIComponent(modelo)}`, { headers: cabeceras, signal: senal }, clave));
      } catch {
        // Si el fallo es serio (clave, red), lo dará la petición principal.
        if (senal.aborted) throw cancelado();
      }
    }
    return topes.get(modelo) ?? TOPE_SIN_DATOS;
  }

  async function* intento(p: Peticion, maximo: number, conCrudo: boolean): AsyncGenerator<EventoModelo> {
    const r = await pedir(f, `${base}/v1/messages`, {
      method: 'POST', headers: cabeceras, signal: p.senal,
      body: JSON.stringify({
        model: p.modelo,
        max_tokens: maximo,
        stream: true,
        // Caché: un punto fijo en herramientas + sistema y otro automático que avanza con la conversación.
        cache_control: { type: 'ephemeral' },
        system: [{ type: 'text', text: p.sistema, cache_control: { type: 'ephemeral' } }],
        tools: p.herramientas.map((h) => ({ name: h.nombre, description: h.descripcion, input_schema: h.esquema })),
        messages: convertir(p.mensajes, conCrudo),
      }),
    }, clave);

    const bloques: any[] = [];
    const parciales: string[] = [];
    let parada = '';
    let entrada = 0;
    let salida = 0;
    let terminado = false;
    for await (const datos of sse(r, p.senal)) {
      const e = json(datos);
      if (e.type === 'error') {
        const d = detalle(e);
        throw errorDe(ESTADO_DE_TIPO[String(d.tipo)] ?? 400, d, clave);
      } else if (e.type === 'message_start') {
        const u = e.message.usage ?? {};
        entrada = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
      } else if (e.type === 'content_block_start') {
        bloques[e.index] = { ...e.content_block };
        parciales[e.index] = '';
        if (e.content_block.type === 'text' && e.content_block.text) yield { tipo: 'texto', delta: e.content_block.text };
      } else if (e.type === 'content_block_delta') {
        const b = bloques[e.index];
        const d = e.delta;
        if (!b) continue;
        if (d.type === 'text_delta') { b.text += d.text; yield { tipo: 'texto', delta: d.text }; }
        else if (d.type === 'input_json_delta') parciales[e.index] += d.partial_json;
        else if (d.type === 'thinking_delta') b.thinking += d.thinking;
        else if (d.type === 'signature_delta') b.signature = d.signature;
      } else if (e.type === 'message_delta') {
        parada = e.delta?.stop_reason ?? parada;
        salida = e.usage?.output_tokens ?? salida;
      } else if (e.type === 'message_stop') {
        terminado = true;
        break;
      }
    }
    if (!terminado) throw cortado();

    const partes: Parte[] = [];
    bloques.forEach((b, i) => {
      if (b.type === 'text') { if (b.text) partes.push({ tipo: 'texto', texto: b.text }); }
      else if (b.type === 'tool_use') partes.push({ tipo: 'herramienta', id: b.id, nombre: b.name, entrada: parciales[i] ? argumentos(parciales[i]!) : b.input ?? {} });
      // Un razonamiento cortado llega sin firma y la API lo rechazaría al devolverlo.
      else if ((b.type === 'thinking' && b.signature) || b.type === 'redacted_thinking') partes.push({ tipo: 'crudo', proveedor: 'anthropic', datos: b });
    });
    const motivo = parada === 'tool_use' ? 'herramientas'
      : parada === 'refusal' ? 'rechazo'
      : parada === 'max_tokens' || parada === 'model_context_window_exceeded' ? 'limite'
      : 'completo';
    yield { tipo: 'fin', mensaje: { rol: 'asistente', partes }, motivo, uso: { entrada, salida } };
  }

  return {
    id: 'anthropic',
    async modelos(senal) {
      const lista: Modelo[] = [];
      let cursor = '';
      do {
        const r = await pedirJson(f, `${base}/v1/models?limit=1000${cursor}`, { headers: cabeceras, signal: senal }, clave);
        for (const m of r.data) {
          recordar(m);
          lista.push({ id: m.id, nombre: m.display_name ?? m.id });
        }
        cursor = r.has_more && r.last_id ? `&after_id=${encodeURIComponent(r.last_id)}` : '';
      } while (cursor);
      return lista;
    },
    generar(p) {
      return conReintentos(p.senal, async function* () {
        const maximo = await tope(p.modelo, p.senal);
        try {
          yield* intento(p, maximo, true);
        } catch (e) {
          // Cambió el sistema o el historial (p. ej. otra carpeta): el razonamiento guardado ya no vale y se omite.
          if (!(e instanceof ErrorTransporte && e.message.includes('bound to a different conversation'))) throw e;
          yield* intento(p, maximo, false);
        }
      });
    },
  };
}
