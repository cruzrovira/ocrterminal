import { z } from 'zod';

/** 'anthropic' y 'openai' usan clave de API; 'chatgpt', la cuenta del usuario; 'compatible:<id>', un endpoint propio. */
export type ProveedorId = 'anthropic' | 'openai' | 'chatgpt' | `compatible:${string}`;
export interface Modelo { id: string; nombre: string }
export interface EstadoProveedor { id: ProveedorId; nombre: string; via: 'clave' | 'cuenta'; conectado: boolean }

export type Parte =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'herramienta'; id: string; nombre: string; entrada: Record<string, unknown> }
  | { tipo: 'resultado'; id: string; contenido: string; error: boolean }
  /** Datos propios de un proveedor (razonamiento, firmas) que hay que devolverle intactos. Los demás los ignoran. */
  | { tipo: 'crudo'; proveedor: ProveedorId; datos: unknown };
export interface Mensaje { rol: 'usuario' | 'asistente'; partes: Parte[] }
export interface Herramienta { nombre: string; descripcion: string; esquema: Record<string, unknown> }
export interface Uso { entrada: number; salida: number }

export interface Peticion { modelo: string; sistema: string; mensajes: Mensaje[]; herramientas: Herramienta[]; senal: AbortSignal }
export type EventoModelo =
  | { tipo: 'texto'; delta: string }
  | { tipo: 'fin'; mensaje: Mensaje; motivo: 'completo' | 'herramientas' | 'limite' | 'rechazo'; uso: Uso };

export type CodigoErrorIa = 'autenticacion' | 'saldo' | 'limite' | 'red' | 'modelo' | 'cancelado' | 'otro';
/** `message` nunca contiene claves ni cabeceras. */
export class ErrorIa extends Error {
  constructor(readonly codigo: CodigoErrorIa, mensaje: string) { super(mensaje); this.name = 'ErrorIa'; }
}
/** Los errores cruzan el IPC como texto: así la interfaz recupera el código para traducirlo. */
export const errorATexto = (e: ErrorIa) => `IA:${e.codigo}:${e.message}`;
export function leerErrorIa(e: unknown): ErrorIa {
  const m = /IA:(\w+):([\s\S]*)$/.exec(e instanceof Error ? e.message : String(e));
  return m ? new ErrorIa(m[1] as CodigoErrorIa, m[2]!) : new ErrorIa('otro', e instanceof Error ? e.message : String(e));
}
export interface AgentProvider {
  readonly id: ProveedorId;
  modelos(senal?: AbortSignal): Promise<Modelo[]>;
  /** Emite texto a medida que llega y exactamente un 'fin'. Los fallos se lanzan como ErrorIa. */
  generar(p: Peticion): AsyncIterable<EventoModelo>;
}

export const ACCIONES = ['leer', 'editar', 'ejecutar', 'mcp'] as const;
export type Accion = (typeof ACCIONES)[number];
export const NIVELES = ['preguntar', 'siempre', 'nunca'] as const;
export type Nivel = (typeof NIVELES)[number];
/** Ausente toma el predeterminado; un valor dañado pasa a preguntar, nunca a algo más permisivo. */
const nivel = (inicial: Nivel) => z.unknown().optional().transform((v): Nivel => (v === undefined ? inicial : NIVELES.find((n) => n === v) ?? 'preguntar'));
export const esquemaPermisos = z.object({ leer: nivel('siempre'), editar: nivel('preguntar'), ejecutar: nivel('preguntar'), mcp: nivel('preguntar') });
export type Permisos = z.infer<typeof esquemaPermisos>;

export interface SolicitudPermiso { id: string; accion: Accion; titulo: string; comando?: string; diff?: string; ruta?: string; /** La ruta real, con los enlaces resueltos, queda fuera de la carpeta de trabajo. */ fuera?: boolean; /** Solo se puede permitir esta vez: «permitirSesion» no se recordaría. */ unico?: boolean }
export type RespuestaPermiso = 'permitir' | 'permitirSesion' | 'denegar';

export type EventoAgente =
  | { tipo: 'texto'; delta: string }
  | { tipo: 'herramienta'; id: string; nombre: string; entrada: Record<string, unknown> }
  | { tipo: 'permiso'; solicitud: SolicitudPermiso }
  | { tipo: 'resultado'; id: string; contenido: string; error: boolean }
  | { tipo: 'fin'; motivo: 'completo' | 'limite' | 'rechazo' | 'pasos' | 'cancelado'; uso: Uso }
  | { tipo: 'error'; codigo: CodigoErrorIa; mensaje: string };

export interface Adjunto { tipo: 'bloque' | 'archivo'; titulo: string; contenido: string }
export interface Envio { conversacionId?: string; proveedor: ProveedorId; modelo: string; texto: string; adjuntos: Adjunto[]; cwd: string | null; /** Shell del panel: se usa para los comandos y para interpretar `cwd`. */ shellId?: string | null; /** En 'plan' el agente solo lee y termina con un plan. */ modo?: 'normal' | 'plan' }
export interface ResumenConversacion { id: string; titulo: string; proveedor: ProveedorId; modelo: string; actualizada: number }
export interface Conversacion extends ResumenConversacion { mensajes: Mensaje[]; cwd: string | null }
