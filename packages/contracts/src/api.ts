import type { Ajustes } from './ajustes.ts';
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
  ventana(accion: AccionVentana): void;
  copiar(texto: string): Promise<void>;
  pegar(): Promise<string>;
}
