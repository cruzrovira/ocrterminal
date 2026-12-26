import type { Ajustes } from './ajustes.ts';
import type { Conversacion, Envio, EstadoProveedor, EventoAgente, Modelo, ProveedorId, RespuestaPermiso, ResumenConversacion } from './ia.ts';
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
  };
  ventana(accion: AccionVentana): void;
  copiar(texto: string): Promise<void>;
  pegar(): Promise<string>;
}
