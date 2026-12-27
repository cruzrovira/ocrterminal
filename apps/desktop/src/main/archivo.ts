import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Escritura atómica: un cierre a mitad no deja el archivo a medias. */
export function guardarJson(archivo: string, valor: unknown) {
  mkdirSync(path.dirname(archivo), { recursive: true });
  writeFileSync(`${archivo}.tmp`, JSON.stringify(valor, null, 2));
  renameSync(`${archivo}.tmp`, archivo);
}
/** null si no existe o está dañado. */
export function leerJson(archivo: string): unknown {
  try { return JSON.parse(readFileSync(archivo, 'utf8')); } catch { return null; }
}
