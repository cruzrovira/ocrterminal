import { z } from 'zod';

export const IDIOMAS = ['es', 'en'] as const;
export type Idioma = (typeof IDIOMAS)[number];

/** Cada campo tiene `.catch`: un valor dañado o de otra versión vuelve al predeterminado sin perder el resto. */
export const esquemaAjustes = z.object({
  idioma: z.enum(IDIOMAS).catch('es'),
  opacidad: z.number().min(0).max(100).catch(85),
  desenfoque: z.boolean().catch(true),
  tema: z.string().min(1).catch('ocr-oscuro'),
  fuente: z.string().min(1).catch('Cascadia Mono, Consolas, monospace'),
  tamanoFuente: z.number().int().min(8).max(32).catch(14),
  /** Identificador de la shell predeterminada; null = la primera disponible. */
  shell: z.string().nullable().catch(null),
});
export type Ajustes = z.infer<typeof esquemaAjustes>;
export const leerAjustes = (v: unknown): Ajustes => esquemaAjustes.parse(typeof v === 'object' && v ? v : {});
