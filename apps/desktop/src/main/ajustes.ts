import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { leerAjustes, type Ajustes } from '@ocr/contracts';

export class AlmacenAjustes {
  private valor: Ajustes;
  constructor(private readonly archivo: string) {
    let crudo: unknown = {};
    try { crudo = JSON.parse(readFileSync(archivo, 'utf8')); } catch { /* primera ejecución o archivo dañado: predeterminados */ }
    this.valor = leerAjustes(crudo);
  }
  leer() { return this.valor; }
  guardar(cambios: Partial<Ajustes>) {
    this.valor = leerAjustes({ ...this.valor, ...cambios });
    mkdirSync(path.dirname(this.archivo), { recursive: true });
    // Escritura atómica: un cierre a mitad no deja el archivo a medias.
    writeFileSync(`${this.archivo}.tmp`, JSON.stringify(this.valor, null, 2));
    renameSync(`${this.archivo}.tmp`, this.archivo);
    return this.valor;
  }
}
