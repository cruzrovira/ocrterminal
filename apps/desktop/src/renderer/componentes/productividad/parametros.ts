import type { DatosWorkflow } from '@ocr/contracts';

const PARAMETRO = /\{\{(\w+)\}\}/g;

/** Los parámetros que aparecen en el comando, con lo declarado sobre cada uno. */
export function parametrosDe(w: DatosWorkflow): DatosWorkflow['argumentos'] {
  return [...new Set([...w.comando.matchAll(PARAMETRO)].map((m) => m[1]!))]
    .map((nombre) => w.argumentos.find((a) => a.nombre === nombre) ?? { nombre, descripcion: '', predeterminado: '' });
}

/** Sustituye en una sola pasada; lo que no tenga valor se queda como {{nombre}}. */
export const rellenar = (comando: string, valores: Record<string, string>) => comando.replace(PARAMETRO, (todo, n: string) => valores[n] || todo);
