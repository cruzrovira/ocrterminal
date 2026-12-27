import type { Ajustes } from './ajustes.ts';
import type { ComandoTerminado } from './avisos.ts';
import type { EspacioGuardado } from './espacio.ts';
import type { Conversacion, Envio, EstadoProveedor, EventoAgente, Modelo, ProveedorId, RespuestaPermiso, ResumenConversacion } from './ia.ts';
import type { Completado, DatosWorkflow, Notebook, ResumenNotebook, Workflow } from './productividad.ts';
import type { ServidorMcp, Skill } from './mcp.ts';
import type { Bloque, EntradaHistorial, NuevaSesion, Sesion, Shell } from './terminal.ts';

export type Quitar = () => void;
export type AccionVentana = 'minimizar' | 'maximizar' | 'cerrar';

/** Todo lo que la interfaz puede pedir al proceso principal (`window.ocr`). */
export interface ApiOcr {
  ajustes: {
    leer(): Promise<Ajustes>;
    guardar(cambios: Partial<Ajustes>): Promise<Ajustes>;
    alCambiar(f: (a: Ajustes) => void): Quitar;
  };
  espacio: {
    /** Pestañas de la última vez; null si no hay o el ajuste está desactivado. */
    leer(): Promise<EspacioGuardado | null>;
    guardar(e: EspacioGuardado): void;
  };
  avisos: {
    /** Muestra una notificación si el comando fue largo y la ventana no está en primer plano. */
    comandoTerminado(c: ComandoTerminado): void;
    /** El usuario pulsó la notificación de un comando de ese panel. */
    alPulsar(f: (panel: number) => void): Quitar;
  };
  version: {
    /** Versión posterior a la instalada, si la hay. Consulta GitHub como mucho una vez al día. */
    nueva(): Promise<string | null>;
    /** Abre la página de descargas en el navegador. */
    abrir(): void;
  };
  terminal: {
    shells(): Promise<Shell[]>;
    crear(o: NuevaSesion): Promise<Sesion>;
    escribir(id: string, datos: string): void;
    redimensionar(id: string, cols: number, rows: number): void;
    /** Confirma caracteres ya dibujados; permite frenar salidas enormes. */
    confirmar(id: string, cantidad: number): void;
    cerrar(id: string): void;
    alRecibir(f: (id: string, datos: string) => void): Quitar;
    alTerminar(f: (id: string, codigo: number) => void): Quitar;
  };
  historial: {
    guardar(b: Bloque): Promise<void>;
    buscar(texto: string, limite?: number): Promise<EntradaHistorial[]>;
  };
  ia: {
    proveedores(): Promise<EstadoProveedor[]>;
    /** Comprueba la clave antes de guardarla cifrada. No hay forma de volver a leerla desde la interfaz. */
    guardarClave(id: ProveedorId, clave: string): Promise<void>;
    /** Abre el navegador para iniciar sesión con la cuenta del usuario. */
    conectarCuenta(id: 'chatgpt'): Promise<void>;
    desconectar(id: ProveedorId): Promise<void>;
    modelos(id: ProveedorId): Promise<Modelo[]>;
    /** Resuelve al empezar; el avance llega por alEvento. */
    enviar(e: Envio): Promise<{ conversacionId: string }>;
    responderPermiso(conversacionId: string, solicitudId: string, r: RespuestaPermiso): void;
    cancelar(conversacionId: string): void;
    alEvento(f: (conversacionId: string, e: EventoAgente) => void): Quitar;
    conversaciones(): Promise<ResumenConversacion[]>;
    abrir(id: string): Promise<Conversacion | null>;
    borrar(id: string): Promise<void>;
    /** Se invocan escribiendo «/nombre» al inicio del mensaje. */
    skills(cwd: string | null): Promise<Skill[]>;
  };
  mcp: {
    /** Crea o sustituye. `secretos` son los valores nuevos; los que falten conservan el guardado. */
    guardar(s: ServidorMcp, secretos: Record<string, string>): Promise<void>;
    borrar(id: string): Promise<void>;
    /** Conecta y devuelve los nombres de sus herramientas. */
    probar(id: string): Promise<string[]>;
  };
  completar(linea: string, cwd: string | null): Promise<Completado>;
  workflows: {
    /** Los personales y los de `.ocr/workflows` de la carpeta actual. */
    listar(cwd: string | null): Promise<Workflow[]>;
    /** Sin id crea uno nuevo; devuelve el id. */
    guardar(w: DatosWorkflow, id?: string): Promise<string>;
    borrar(id: string): Promise<void>;
  };
  notebooks: {
    listar(): Promise<ResumenNotebook[]>;
    abrir(id: string): Promise<Notebook | null>;
    /** `id` puede ser nuevo (un UUID elegido por la interfaz): así un guardado no depende de la respuesta del anterior. */
    guardar(contenido: string, id?: string): Promise<string>;
    borrar(id: string): Promise<void>;
  };
  ventana(accion: AccionVentana): void;
  copiar(texto: string): Promise<void>;
  pegar(): Promise<string>;
}
