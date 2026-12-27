import { rmSync } from 'node:fs';
import { leerEspacio, type EspacioGuardado } from '@ocr/contracts';
import { guardarJson, leerJson } from './archivo.ts';

/** Pestañas de la última vez. Con el ajuste desactivado no queda rastro de las carpetas en el disco. */
export class AlmacenEspacio {
  constructor(private readonly archivo: string, private readonly activo: () => boolean) {}
  leer(): EspacioGuardado | null { return this.activo() ? leerEspacio(leerJson(this.archivo)) : null; }
  guardar(e: unknown) { const valido = this.activo() && leerEspacio(e); if (valido) guardarJson(this.archivo, valido); }
  olvidar() { rmSync(this.archivo, { force: true }); }
}
