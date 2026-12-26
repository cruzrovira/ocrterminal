import { z } from 'zod';

export interface Sugerencia { texto: string; tipo: 'comando' | 'subcomando' | 'archivo' | 'carpeta' | 'rama' | 'script' | 'opcion' }
/** `desde` es la posición de la línea a partir de la cual se sustituye. */
export interface Completado { desde: number; sugerencias: Sugerencia[] }

export const esquemaWorkflow = z.object({
  nombre: z.string().trim().min(1).max(120),
  descripcion: z.string().default(''),
  /** Los parámetros se escriben {{asi}}. */
  comando: z.string().min(1),
  etiquetas: z.array(z.string()).default([]),
  argumentos: z.array(z.object({ nombre: z.string().regex(/^\w+$/), descripcion: z.string().default(''), predeterminado: z.string().default('') })).default([]),
});
export type DatosWorkflow = z.infer<typeof esquemaWorkflow>;
export interface Workflow extends DatosWorkflow { id: string; origen: 'personal' | 'proyecto' }

export interface ResumenNotebook { id: string; titulo: string; actualizado: number }
export interface Notebook extends ResumenNotebook { contenido: string }
