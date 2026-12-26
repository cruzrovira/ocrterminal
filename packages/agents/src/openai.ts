/**
 * Responses API, con clave ('openai') o con el plan ChatGPT ('chatgpt'):
 * https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
 */
import { ErrorIa, type AgentProvider, type Mensaje, type Parte, type EventoModelo, type Peticion, type ProveedorId } from '@ocr/contracts';
import { argumentos, conReintentos, cortado, detalle, errorDe, json, pedir, pedirJson, sse } from './comun.ts';

export interface OpcionesOpenAI { obtenerToken: () => Promise<string> | string; id: 'openai' | 'chatgpt'; fetch?: typeof fetch; base?: string }

/** El historial se reenvía entero (`store:false`), conservando el orden de razonamiento, texto y llamadas. */
function convertir(mensajes: Mensaje[], id: ProveedorId): unknown[] {
  return mensajes.flatMap((m) => m.partes.flatMap((p): unknown[] => {
    switch (p.tipo) {
      case 'texto': return p.texto ? [{ role: m.rol === 'usuario' ? 'user' : 'assistant', content: p.texto }] : [];
      case 'herramienta': return [{ type: 'function_call', call_id: p.id, name: p.nombre, arguments: JSON.stringify(p.entrada) }];
      case 'resultado': return [{ type: 'function_call_output', call_id: p.id, output: p.contenido }];
      case 'crudo': return p.proveedor === id ? [p.datos] : [];
    }
  }));
}

export function crearOpenAI({ obtenerToken, id, fetch: f = fetch, base = 'https://api.openai.com' }: OpcionesOpenAI): AgentProvider {
  async function credencial() {
    let token: string;
    try {
      token = await obtenerToken();
    } catch (e) {
      if (e instanceof ErrorIa) throw e; // un fallo de red al renovar no es una sesión caducada
      throw errorDe(401, {});
    }
    return { token, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } };
  }

  /** Los errores dentro del flujo no traen estado HTTP: se deduce del código. */
  function fallo(cuerpo: unknown, token: string) {
    const d = detalle(cuerpo);
    const codigo = String(d.codigo);
    const estado = /rate_limit/.test(codigo) ? 429 : /server_error|unavailable|overloaded/.test(codigo) ? 503
      : /invalid_api_key|invalid_user|authentication/.test(codigo) ? 401 : 400;
    return errorDe(estado, d, token);
  }

  async function* intento(p: Peticion): AsyncGenerator<EventoModelo> {
    const { token, headers } = await credencial();
    const r = await pedir(f, `${base}/v1/responses`, {
      method: 'POST', headers, signal: p.senal,
      body: JSON.stringify({
        model: p.modelo,
        instructions: p.sistema,
        input: convertir(p.mensajes, id),
        tools: p.herramientas.map((h) => ({ type: 'function', name: h.nombre, description: h.descripcion, parameters: h.esquema, strict: false })),
        store: false,
        stream: true,
      }),
    }, token);

    const items: any[] = [];
    let rechazo = false;
    for await (const datos of sse(r, p.senal)) {
      const e = json(datos);
      if (e.type === 'response.output_text.delta') yield { tipo: 'texto', delta: e.delta };
      else if (e.type === 'response.refusal.delta') { rechazo = true; yield { tipo: 'texto', delta: e.delta }; }
      else if (e.type === 'response.output_item.done') items[e.output_index] = e.item;
      else if (e.type === 'error') throw fallo(e.error ?? { code: e.code, message: e.message }, token);
      else if (e.type === 'response.failed') throw fallo(e.response?.error, token);
      else if (e.type === 'response.completed' || e.type === 'response.incomplete') {
        const salida: any[] = items.length ? items.filter(Boolean) : e.response.output ?? [];
        const partes: Parte[] = [];
        for (const item of salida) {
          if (item.type === 'message') {
            const texto = item.content.map((c: any) => c.text ?? c.refusal ?? '').join('');
            if (texto) partes.push({ tipo: 'texto', texto });
          } else if (item.type === 'function_call') {
            partes.push({ tipo: 'herramienta', id: item.call_id, nombre: item.name, entrada: argumentos(item.arguments) });
          } else if (item.type === 'reasoning' && item.encrypted_content) {
            partes.push({ tipo: 'crudo', proveedor: id, datos: item });
          }
        }
        const motivo = e.type === 'response.incomplete'
          ? e.response.incomplete_details?.reason === 'content_filter' ? 'rechazo' : 'limite'
          : partes.some((x) => x.tipo === 'herramienta') ? 'herramientas' : rechazo ? 'rechazo' : 'completo';
        const u = e.response.usage;
        yield { tipo: 'fin', mensaje: { rol: 'asistente', partes }, motivo, uso: { entrada: u?.input_tokens ?? 0, salida: u?.output_tokens ?? 0 } };
        return;
      }
    }
    throw cortado();
  }

  return {
    id,
    async modelos(senal) {
      const { token, headers } = await credencial();
      const r = await pedirJson(f, `${base}/v1/models`, { headers, signal: senal }, token);
      if (id === 'chatgpt') {
        return r.models.filter((m: any) => m.visibility === 'list').map((m: any) => ({ id: m.slug, nombre: m.display_name ?? m.slug }));
      }
      return r.data.map((m: any) => ({ id: m.id, nombre: m.id })).sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id));
    },
    generar: (p) => conReintentos(p.senal, () => intento(p)),
  };
}
