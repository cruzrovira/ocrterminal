/** Bucle del agente: modelo -> permisos -> herramientas, hasta que el modelo termina. */
import {
  ErrorIa, type Accion, type AgentProvider, type EventoAgente, type EventoModelo, type Mensaje, type Parte, type Permisos,
  type RespuestaPermiso, type SolicitudPermiso, type Uso,
} from '@ocr/contracts';
import type { HerramientaLocal, Preparada } from './herramientas.ts';

export interface OpcionesAgente {
  proveedor: AgentProvider;
  modelo: string;
  sistema: string;
  mensajes: Mensaje[];
  herramientas: HerramientaLocal[];
  permisos: Permisos;
  comandosProhibidos: string[];
  pedirPermiso: (solicitud: SolicitudPermiso) => Promise<RespuestaPermiso>;
  emitir: (evento: EventoAgente) => void;
  senal: AbortSignal;
  maxPasos?: number;
  /** Permisos «para la sesión». Quien llama conserva el mismo conjunto mientras dure la conversación. */
  concedidos?: Set<string>;
}

type Llamada = Extract<Parte, { tipo: 'herramienta' }>;

const normalizar = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');

/** Espera la promesa salvo que se cancele antes. */
function oCancelar<T>(promesa: Promise<T>, senal: AbortSignal): Promise<T> {
  return new Promise((resolver, rechazar) => {
    const abortar = () => rechazar(new Error('Cancelado por el usuario.'));
    if (senal.aborted) abortar();
    else senal.addEventListener('abort', abortar, { once: true });
    promesa.then(resolver, rechazar).finally(() => senal.removeEventListener('abort', abortar));
  });
}

async function autorizar(o: OpcionesAgente, concedidos: Set<string>, id: string, p: Omit<Preparada, 'ejecutar' | 'calcularDiff'>, calcularDiff?: () => Promise<string>): Promise<void> {
  // Los prohibidos van antes que cualquier permiso.
  if (p.comando !== undefined) {
    const comando = normalizar(p.comando);
    const prohibido = o.comandosProhibidos.find((x) => comando.includes(normalizar(x)));
    if (prohibido) throw new Error(`Comando prohibido por la configuración del usuario («${prohibido}»). No lo intentes de otra forma.`);
  }
  const accion: Accion = p.accion;
  const nivel = o.permisos[accion];
  if (nivel === 'nunca') throw new Error(`El usuario no permite la acción «${accion}».`);
  let diff: string | undefined;
  if (calcularDiff) {
    // Los errores de una edición revelan el contenido del archivo: antes de abrirlo hace falta permiso para leerlo.
    await autorizar(o, concedidos, `${id}:leer`, { ...p, accion: 'leer' });
    diff = await calcularDiff();
  }
  // Los comandos y las herramientas MCP se conceden de uno en uno; leer y editar, como acción.
  const clave = accion === 'mcp' ? `${accion}:${p.titulo}` : p.comando === undefined ? accion : `${accion}:${p.comando}`;
  if (!p.obligatorio && (nivel === 'siempre' || concedidos.has(clave))) return;
  const { titulo, comando, ruta } = p;
  const solicitud: SolicitudPermiso = { id, accion, titulo, comando, diff, ruta, fuera: p.fuera, unico: p.obligatorio };
  o.emitir({ tipo: 'permiso', solicitud });
  const respuesta = await oCancelar(o.pedirPermiso(solicitud), o.senal);
  if (respuesta === 'permitirSesion' && !p.obligatorio) concedidos.add(clave);
  else if (respuesta !== 'permitir' && respuesta !== 'permitirSesion') throw new Error('El usuario denegó el permiso.');
}

async function correr(o: OpcionesAgente, concedidos: Set<string>, l: Llamada): Promise<string> {
  const herramienta = o.herramientas.find((h) => h.nombre === l.nombre);
  if (!herramienta) throw new Error(`No existe la herramienta «${l.nombre}».`);
  const preparada = await herramienta.preparar(l.entrada);
  await autorizar(o, concedidos, l.id, preparada, preparada.calcularDiff);
  o.senal.throwIfAborted();
  return oCancelar(preparada.ejecutar(o.senal), o.senal);
}

/** Devuelve los mensajes nuevos; el historial resultante siempre empareja cada llamada con su resultado. */
export async function ejecutarAgente(o: OpcionesAgente): Promise<Mensaje[]> {
  const nuevos: Mensaje[] = [];
  const uso: Uso = { entrada: 0, salida: 0 };
  const concedidos = o.concedidos ?? new Set<string>();
  const terminar = (motivo: Extract<EventoAgente, { tipo: 'fin' }>['motivo']) => {
    o.emitir({ tipo: 'fin', motivo, uso });
    return nuevos;
  };

  for (let paso = 0; paso < (o.maxPasos ?? 40); paso++) {
    if (o.senal.aborted) return terminar('cancelado');
    let fin: Extract<EventoModelo, { tipo: 'fin' }> | undefined;
    let texto = '';
    const parcial = () => { if (texto) nuevos.push({ rol: 'asistente', partes: [{ tipo: 'texto', texto }] }); };
    try {
      const peticion = {
        modelo: o.modelo, sistema: o.sistema, mensajes: [...o.mensajes, ...nuevos], senal: o.senal,
        herramientas: o.herramientas.map(({ nombre, descripcion, esquema }) => ({ nombre, descripcion, esquema })),
      };
      for await (const e of o.proveedor.generar(peticion)) {
        if (e.tipo === 'fin') fin = e;
        else {
          texto += e.delta;
          o.emitir(e);
        }
      }
      if (!fin) throw new ErrorIa('red', 'La respuesta terminó antes de tiempo.');
    } catch (e) {
      parcial();
      if (o.senal.aborted || (e instanceof ErrorIa && e.codigo === 'cancelado')) return terminar('cancelado');
      const error = e instanceof ErrorIa ? e : new ErrorIa('otro', 'Error inesperado del proveedor.');
      o.emitir({ tipo: 'error', codigo: error.codigo, mensaje: error.message });
      return nuevos;
    }

    uso.entrada += fin.uso.entrada;
    uso.salida += fin.uso.salida;
    if (fin.mensaje.partes.length) nuevos.push(fin.mensaje);
    const llamadas = fin.mensaje.partes.filter((p): p is Llamada => p.tipo === 'herramienta');

    const resultados: Parte[] = [];
    for (const l of llamadas) {
      o.emitir({ tipo: 'herramienta', id: l.id, nombre: l.nombre, entrada: l.entrada });
      let contenido: string;
      let error = false;
      try {
        if (o.senal.aborted) throw new Error('Cancelado por el usuario.');
        // Con la respuesta cortada o rechazada los argumentos pueden estar incompletos.
        if (fin.motivo !== 'herramientas') throw new Error('Llamada no ejecutada: la respuesta quedó incompleta.');
        contenido = await correr(o, concedidos, l);
      } catch (e) {
        error = true;
        contenido = e instanceof Error ? e.message : String(e);
      }
      o.emitir({ tipo: 'resultado', id: l.id, contenido, error });
      resultados.push({ tipo: 'resultado', id: l.id, contenido, error });
    }
    if (resultados.length) nuevos.push({ rol: 'usuario', partes: resultados });

    if (o.senal.aborted) return terminar('cancelado');
    if (fin.motivo !== 'herramientas') return terminar(fin.motivo);
    if (!llamadas.length) return terminar('completo');
  }
  return terminar('pasos');
}
