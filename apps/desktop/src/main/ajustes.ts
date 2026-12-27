import { leerAjustes, type Ajustes } from '@ocr/contracts';
import { guardarJson, leerJson } from './archivo.ts';

export class AlmacenAjustes {
  private valor: Ajustes;
  constructor(private readonly archivo: string) { this.valor = leerAjustes(leerJson(archivo)); }
  leer() { return this.valor; }
  guardar(cambios: Partial<Ajustes>) {
    this.valor = leerAjustes({ ...this.valor, ...cambios });
    guardarJson(this.archivo, this.valor);
    return this.valor;
  }
}
