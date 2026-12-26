/** Estado del panel del agente. Vive fuera de React: cerrar el panel no pierde la respuesta en curso. */
import { leerErrorIa, type Adjunto, type Bloque, type CodigoErrorIa, type Conversacion, type EstadoProveedor, type EventoAgente, type Mensaje, type Modelo, type ProveedorId, type ResumenConversacion, type SolicitudPermiso } from '@ocr/contracts';
import { crearTraductor } from '@ocr/i18n';
import { create } from 'zustand';
import { usarAjustes } from './ajustes.ts';
import { infoActiva, usarEspacio } from './espacio.ts';

export type Elemento =
  | { tipo: 'usuario'; texto: string; adjuntos: Adjunto[] }
  | { tipo: 'texto'; texto: string }
  | { tipo: 'herramienta'; id: string; nombre: string; entrada: Record<string, unknown>; resultado: string | null; error: boolean; denegado?: boolean }
  | { tipo: 'error'; codigo: CodigoErrorIa; mensaje: string }
  | { tipo: 'nota'; motivo: 'limite' | 'rechazo' | 'pasos' | 'cancelado' };

/** Lo que se anuncia a los lectores de pantalla: nunca fragmento a fragmento. */
export interface Anuncio { clave: string; datos?: Record<string, string> }

interface EstadoIa {
  abierto: boolean;
  /** Cambia cada vez que el usuario pide escribir: el compositor toma el foco. */
  foco: number;
  lista: ResumenConversacion[] | null;
  conversacionId: string | null;
  elementos: Elemento[];
  enCurso: boolean;
  permiso: SolicitudPermiso | null;
  /** Carpeta de trabajo del último envío, tal como la ve Windows. */
  raiz: string | null;
  borrador: string;
  adjuntos: Adjunto[];
  plan: boolean;
  /** El último turno fue un plan completo y se puede ejecutar. */
  planListo: boolean;
  anuncio: Anuncio | null;
  proveedores: EstadoProveedor[] | null;
  modelos: { de: ProveedorId; lista: Modelo[]; error: { codigo: CodigoErrorIa; mensaje: string } | null } | null;
  /** Abrir los ajustes en la sección de IA. */
  irAAjustes: boolean;
}

export const usarIa = create<EstadoIa>(() => ({
  abierto: false, foco: 0, lista: null, conversacionId: null, elementos: [], enCurso: false, permiso: null, raiz: null,
  borrador: '', adjuntos: [], plan: false, planListo: false, anuncio: null, proveedores: null, modelos: null, irAAjustes: false,
}));
const { setState: poner, getState: leer } = usarIa;

export const abrirPanelIa = () => poner((e) => ({ abierto: true, foco: e.foco + 1 }));
export const cerrarPanelIa = () => poner({ abierto: false });
export const abrirAjustesIa = () => { poner({ irAAjustes: true }); usarEspacio.setState({ ajustesAbiertos: true }); };

const MAXIMO_SALIDA = 20_000;
function adjuntar(a: Adjunto) {
  poner((e) => ({ adjuntos: [...e.adjuntos, a] }));
  abrirPanelIa();
}
/** Comando, código y salida; de salidas enormes se conserva el final, que es donde suele estar el error. */
export function adjuntarBloque(b: Bloque) {
  const { t } = crearTraductor(usarAjustes.getState().idioma);
  const contenido = t('ia.adjunto.contenido', { comando: b.comando, codigo: b.codigo ?? '—', salida: b.salida.slice(-MAXIMO_SALIDA) });
  adjuntar({ tipo: 'bloque', titulo: b.comando.split('\n')[0]!.slice(0, 80), contenido });
}
export const quitarAdjunto = (i: number) => poner((e) => ({ adjuntos: e.adjuntos.filter((_, n) => n !== i) }));

// Proveedores y modelos
export async function cargarProveedores() {
  poner({ proveedores: await window.ocr.ia.proveedores().catch(() => []) });
}

/** El de los ajustes si está conectado; si no, el primero que lo esté. */
export const proveedorElegido = (lista: EstadoProveedor[] | null, guardado: string | null) =>
  lista?.find((p) => p.id === guardado && p.conectado) ?? lista?.find((p) => p.conectado);
export const modeloElegido = (lista: Modelo[], guardado: string | null) => lista.find((m) => m.id === guardado) ?? lista[0];

let peticionModelos = 0;
export async function cargarModelos(id: ProveedorId) {
  const n = ++peticionModelos;
  poner({ modelos: null });
  try {
    const lista = await window.ocr.ia.modelos(id);
    if (n === peticionModelos) poner({ modelos: { de: id, lista, error: null } });
  } catch (x) {
    const { codigo, message } = leerErrorIa(x);
    if (n === peticionModelos) poner({ modelos: { de: id, lista: [], error: { codigo, mensaje: message } } });
  }
}

// Conversación
const agregar = (...e: Elemento[]) => poner((s) => ({ elementos: [...s.elementos, ...e] }));
const cambiarHerramienta = (id: string, cambios: Partial<Extract<Elemento, { tipo: 'herramienta' }>>) =>
  poner((s) => ({ elementos: s.elementos.map((x) => (x.tipo === 'herramienta' && x.id === id ? { ...x, ...cambios } : x)) }));

let enPlan = false;
/** Eventos llegados antes de conocer el identificador de una conversación nueva. */
let pendientes: [string, EventoAgente][] = [];
let cancelarAlEmpezar = false;

const extracto = (e: Elemento[]) => { const u = e.at(-1); return u?.tipo === 'texto' ? u.texto.slice(0, 400) : ''; };
const acabar = () => ({ enCurso: false, permiso: null });

function aplicar(ev: EventoAgente) {
  if (ev.tipo === 'texto') {
    poner((s) => {
      const u = s.elementos.at(-1);
      return { elementos: u?.tipo === 'texto' ? [...s.elementos.slice(0, -1), { tipo: 'texto', texto: u.texto + ev.delta }] : [...s.elementos, { tipo: 'texto', texto: ev.delta }] };
    });
  } else if (ev.tipo === 'herramienta') {
    agregar({ tipo: 'herramienta', id: ev.id, nombre: ev.nombre, entrada: ev.entrada, resultado: null, error: false });
  } else if (ev.tipo === 'permiso') {
    // Con el panel cerrado el agente quedaría esperando sin que se vea.
    poner({ abierto: true, permiso: ev.solicitud, anuncio: { clave: 'ia.anuncio.permiso', datos: { titulo: ev.solicitud.titulo } } });
  } else if (ev.tipo === 'resultado') {
    cambiarHerramienta(ev.id, { resultado: ev.contenido, error: ev.error });
    // La lectura previa a una edición pide permiso con un identificador derivado.
    poner((s) => (s.permiso && (s.permiso.id === ev.id || s.permiso.id.startsWith(`${ev.id}:`)) ? { permiso: null } : {}));
  } else if (ev.tipo === 'error') {
    agregar({ tipo: 'error', codigo: ev.codigo, mensaje: ev.mensaje });
    poner(acabar());
  } else {
    const texto = extracto(leer().elementos);
    if (ev.motivo !== 'completo') agregar({ tipo: 'nota', motivo: ev.motivo });
    poner({ ...acabar(), planListo: enPlan && ev.motivo === 'completo', anuncio: { clave: 'ia.anuncio.fin', datos: { texto } } });
  }
}

window.ocr.ia.alEvento((id, ev) => {
  const { conversacionId, enCurso } = leer();
  if (id === conversacionId) aplicar(ev);
  else if (conversacionId === null && enCurso) pendientes.push([id, ev]);
});

/** Raíz con la que se comparan las rutas; las de WSL se ven desde Windows por su recurso local. */
async function raizDe(cwd: string | null, shellId: string | null) {
  if (!cwd?.startsWith('/')) return cwd;
  const distro = (await window.ocr.terminal.shells()).find((s) => s.id === shellId)?.distro;
  return distro ? `\\\\wsl.localhost\\${distro}${cwd.replaceAll('/', '\\')}` : cwd;
}

export async function enviar(texto: string, proveedor: ProveedorId, modelo: string, plan = leer().plan) {
  const { enCurso, adjuntos, conversacionId, borrador } = leer();
  if (enCurso || (!texto.trim() && !adjuntos.length)) return;
  const { cwd, shellId } = infoActiva();
  enPlan = plan; cancelarAlEmpezar = false; pendientes = [];
  agregar({ tipo: 'usuario', texto, adjuntos });
  poner({ enCurso: true, planListo: false, plan, borrador: borrador === texto ? '' : borrador, adjuntos: [], lista: null, anuncio: { clave: 'ia.anuncio.respondiendo' } });
  void window.ocr.ajustes.guardar({ proveedor, modelo });
  try {
    poner({ raiz: await raizDe(cwd, shellId) });
    const r = await window.ocr.ia.enviar({ conversacionId: conversacionId ?? undefined, proveedor, modelo, texto, adjuntos, cwd, shellId, modo: plan ? 'plan' : 'normal' });
    poner({ conversacionId: r.conversacionId });
    for (const [id, ev] of pendientes.splice(0)) if (id === r.conversacionId) aplicar(ev);
    if (cancelarAlEmpezar) window.ocr.ia.cancelar(r.conversacionId);
  } catch (x) {
    const { codigo, message } = leerErrorIa(x);
    agregar({ tipo: 'error', codigo, mensaje: message });
    // Se devuelve lo escrito para poder reintentar.
    poner((s) => ({ ...acabar(), borrador: s.borrador || texto, adjuntos: s.adjuntos.length ? s.adjuntos : adjuntos }));
  }
}

export function detener() {
  const { conversacionId, enCurso } = leer();
  if (!enCurso) return;
  if (conversacionId) window.ocr.ia.cancelar(conversacionId); else cancelarAlEmpezar = true;
}

export function responderPermiso(r: 'permitir' | 'permitirSesion' | 'denegar') {
  const { conversacionId, permiso } = leer();
  if (!conversacionId || !permiso) return;
  window.ocr.ia.responderPermiso(conversacionId, permiso.id, r);
  if (r === 'denegar') cambiarHerramienta(permiso.id.split(':')[0]!, { denegado: true });
  poner((s) => ({ permiso: null, foco: s.foco + 1 }));
}

const VACIA = { conversacionId: null, elementos: [], permiso: null, planListo: false, lista: null, anuncio: null, raiz: null };
export function nuevaConversacion() {
  if (!leer().enCurso) poner((s) => ({ ...VACIA, foco: s.foco + 1 }));
}

/** Separa del texto guardado los adjuntos y la skill que se le añadieron al enviarlo. */
export function separarAdjuntos(guardado: string): { texto: string; adjuntos: Adjunto[] } {
  const adjuntos: Adjunto[] = [];
  let resto = guardado;
  for (;;) {
    const m = /^<adjunto tipo="(bloque|archivo)" titulo=("(?:[^"\\\n]|\\.)*")>\n([\s\S]*?)\n<\/adjunto>(?:\n\n|$)/.exec(resto);
    if (!m) break;
    adjuntos.push({ tipo: m[1] as Adjunto['tipo'], titulo: JSON.parse(m[2]!) as string, contenido: m[3]! });
    resto = resto.slice(m[0].length);
  }
  const skill = /^<skill nombre="([\w-]+)"[^\n]*>\n[\s\S]*\n<\/skill>(?:\n\n([\s\S]*))?$/.exec(resto);
  return { texto: skill ? `/${skill[1]} ${skill[2] ?? ''}`.trim() : resto, adjuntos };
}

/** Los datos `crudo` de cada proveedor no se muestran. */
export function elementosDe(mensajes: Mensaje[]): Elemento[] {
  const r: Elemento[] = [], llamadas = new Map<string, Extract<Elemento, { tipo: 'herramienta' }>>();
  for (const m of mensajes) {
    for (const p of m.partes) {
      if (p.tipo === 'texto') r.push(m.rol === 'usuario' ? { tipo: 'usuario', ...separarAdjuntos(p.texto) } : { tipo: 'texto', texto: p.texto });
      else if (p.tipo === 'herramienta') {
        const e = { tipo: 'herramienta' as const, id: p.id, nombre: p.nombre, entrada: p.entrada, resultado: null, error: false };
        llamadas.set(p.id, e); r.push(e);
      } else if (p.tipo === 'resultado') Object.assign(llamadas.get(p.id) ?? {}, { resultado: p.contenido, error: p.error });
    }
  }
  return r;
}

export async function verConversaciones() {
  if (leer().lista) return poner({ lista: null });
  poner({ lista: await window.ocr.ia.conversaciones() });
}

export async function abrirConversacion(id: string) {
  if (leer().enCurso) return;
  const c: Conversacion | null = await window.ocr.ia.abrir(id);
  if (!c || leer().enCurso) return;
  poner((s) => ({ ...VACIA, conversacionId: c.id, elementos: elementosDe(c.mensajes), raiz: c.cwd, foco: s.foco + 1 }));
  // La conversación sigue, si se puede, con el proveedor y modelo que usaba.
  if (proveedorElegido(leer().proveedores, c.proveedor)?.id === c.proveedor) void window.ocr.ajustes.guardar({ proveedor: c.proveedor, modelo: c.modelo });
}

export async function borrarConversacion(id: string) {
  await window.ocr.ia.borrar(id);
  if (leer().conversacionId === id) poner({ ...VACIA, ...acabar() });
  poner({ lista: await window.ocr.ia.conversaciones() });
}

// Al añadir o quitar endpoints en los ajustes cambia la lista de proveedores.
usarAjustes.subscribe((a, antes) => {
  if (JSON.stringify(a.compatibles) !== JSON.stringify(antes.compatibles)) void cargarProveedores();
});
