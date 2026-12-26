/** Chat Completions en streaming para OpenRouter, Ollama y otros. `url` incluye la versión (p. ej. `.../v1`). */
import type { AgentProvider, Mensaje, Parte, EventoModelo, Peticion } from '@ocr/contracts';
import { argumentos, conReintentos, cortado, detalle, errorDe, json, pedir, pedirJson, sse } from './comun.ts';

export interface OpcionesCompatible { id: string; nombre: string; url: string; clave?: string; fetch?: typeof fetch }

function convertir(m: Mensaje): unknown[] {
  const texto = m.partes.flatMap((p) => (p.tipo === 'texto' ? [p.texto] : [])).join('\n');
  if (m.rol === 'asistente') {
    const llamadas = m.partes.flatMap((p) => (p.tipo === 'herramienta'
      ? [{ id: p.id, type: 'function', function: { name: p.nombre, arguments: JSON.stringify(p.entrada) } }] : []));
    if (!texto && !llamadas.length) return [];
    return [{ role: 'assistant', content: texto || null, ...(llamadas.length && { tool_calls: llamadas }) }];
  }
  return [
    ...m.partes.flatMap((p) => (p.tipo === 'resultado' ? [{ role: 'tool', tool_call_id: p.id, content: p.contenido }] : [])),
    ...(texto ? [{ role: 'user', content: texto }] : []),
  ];
}

export function crearCompatible({ id, nombre, url, clave, fetch: f = fetch }: OpcionesCompatible): AgentProvider {
  const base = url.replace(/\/+$/, '');
  const headers: Record<string, string> = { 'content-type': 'application/json', ...(clave && { authorization: `Bearer ${clave}` }) };

  async function* intento(p: Peticion): AsyncGenerator<EventoModelo> {
    const r = await pedir(f, `${base}/chat/completions`, {
      method: 'POST', headers, signal: p.senal,
      body: JSON.stringify({
        model: p.modelo,
        messages: [{ role: 'system', content: p.sistema }, ...p.mensajes.flatMap(convertir)],
        ...(p.herramientas.length && {
          tools: p.herramientas.map((h) => ({ type: 'function', function: { name: h.nombre, description: h.descripcion, parameters: h.esquema } })),
        }),
        stream: true,
        stream_options: { include_usage: true },
      }),
    }, clave);

    let texto = '';
    let parada = '';
    let rechazo = false;
    let terminado = false;
    let uso = { entrada: 0, salida: 0 };
    const llamadas = new Map<number, { id: string; nombre: string; args: string }>();
    let ultima = 0;
    for await (const datos of sse(r, p.senal)) {
      if (datos === '[DONE]') { terminado = true; break; }
      const e = json(datos);
      if (e.error) {
        const d = detalle(e);
        throw errorDe(typeof d.codigo === 'number' ? d.codigo : 400, d, clave);
      }
      if (e.usage) uso = { entrada: e.usage.prompt_tokens ?? 0, salida: e.usage.completion_tokens ?? 0 };
      const opcion = e.choices?.[0];
      if (!opcion) continue;
      const d = opcion.delta ?? {};
      if (d.refusal) rechazo = true;
      const delta: string = d.content || d.refusal || '';
      if (delta) { texto += delta; yield { tipo: 'texto', delta }; }
      for (const t of d.tool_calls ?? []) {
        // Algunos servidores omiten `index`: un `id` nuevo abre otra llamada.
        const i: number = t.index ?? (t.id && t.id !== llamadas.get(ultima)?.id ? llamadas.size : ultima);
        const actual = llamadas.get(i) ?? { id: '', nombre: '', args: '' };
        llamadas.set(i, actual);
        ultima = i;
        if (t.id) actual.id = t.id;
        if (t.function?.name && !actual.nombre) actual.nombre = t.function.name;
        actual.args += t.function?.arguments ?? '';
      }
      if (opcion.finish_reason) parada = opcion.finish_reason;
    }
    if (!terminado && !parada) throw cortado();

    const partes: Parte[] = texto ? [{ tipo: 'texto', texto }] : [];
    for (const l of llamadas.values()) {
      // Los identificadores deben ser únicos en toda la conversación.
      partes.push({ tipo: 'herramienta', id: l.id || `llamada_${crypto.randomUUID()}`, nombre: l.nombre, entrada: argumentos(l.args) });
    }
    const motivo = parada === 'length' ? 'limite'
      : parada === 'content_filter' || rechazo ? 'rechazo'
      : llamadas.size ? 'herramientas' : 'completo';
    yield { tipo: 'fin', mensaje: { rol: 'asistente', partes }, motivo, uso };
  }

  return {
    id: `compatible:${id}`,
    async modelos(senal) {
      const r = await pedirJson(f, `${base}/models`, { headers, signal: senal }, clave).catch((e) => {
        if (e instanceof Error) e.message = `${nombre}: ${e.message}`;
        throw e;
      });
      return r.data.map((m: any) => ({ id: m.id, nombre: m.name ?? m.id }));
    },
    generar: (p) => conReintentos(p.senal, () => intento(p)),
  };
}
