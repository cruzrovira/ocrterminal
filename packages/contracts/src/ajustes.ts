import { z } from 'zod';
import { esquemaPermisos } from './ia.ts';
import { esquemaServidorMcp } from './mcp.ts';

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
  proveedor: z.string().nullable().catch(null),
  modelo: z.string().nullable().catch(null),
  permisos: esquemaPermisos.catch({ leer: 'siempre', editar: 'preguntar', ejecutar: 'preguntar', mcp: 'preguntar' }),
  /** Fragmentos de comando que el agente nunca ejecuta; prevalecen sobre cualquier permiso. */
  comandosProhibidos: z.array(z.string().min(1)).catch(['rm -rf /', 'format ', 'diskpart', 'Remove-Item -Recurse C:\\', 'git push --force', 'shutdown']),
  /** Endpoints compatibles con OpenAI (OpenRouter, Ollama…). La clave se guarda aparte, cifrada. */
  compatibles: z.array(z.object({ id: z.string().regex(/^[\w-]+$/), nombre: z.string().min(1), url: z.url({ protocol: /^https?$/ }) })).catch([]),
  mcp: z.array(esquemaServidorMcp).catch([]),
});
export type Ajustes = z.infer<typeof esquemaAjustes>;
export const leerAjustes = (v: unknown): Ajustes => esquemaAjustes.parse(typeof v === 'object' && v ? v : {});
