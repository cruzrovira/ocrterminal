import { z } from 'zod';
import { esquemaPermisos } from './ia.ts';
import { esquemaServidorMcp } from './mcp.ts';

export const IDIOMAS = ['es', 'en'] as const;
export type Idioma = (typeof IDIOMAS)[number];

/** Descarta los elementos no válidos sin perder los demás. */
const lista = <T extends z.ZodType>(e: T) => z.unknown().optional().transform((v): z.output<T>[] => (Array.isArray(v) ? v : []).flatMap((x) => { const r = e.safeParse(x); return r.success ? [r.data] : []; }));

const ancho = z.number().int().min(240).max(4000).optional().catch(undefined);

/** Cada campo tiene `.catch`: un valor dañado o de otra versión vuelve al predeterminado sin perder el resto. */
export const esquemaAjustes = z.object({
  idioma: z.enum(IDIOMAS).catch('es'),
  opacidad: z.number().min(0).max(100).catch(85),
  desenfoque: z.boolean().catch(true),
  tema: z.string().min(1).catch('ocr-oscuro'),
  fuente: z.string().min(1).catch('Cascadia Mono, Consolas, monospace'),
  tamanoFuente: z.number().int().min(8).max(32).catch(14),
  /** Ancho en píxeles de los paneles laterales; ausente = el inicial. */
  anchos: z.object({ ajustes: ancho, agente: ancho, lado: ancho }).catch({}),
  /** Identificador de la shell predeterminada; null = la primera disponible. */
  shell: z.string().nullable().catch(null),
  /** Volver a abrir las pestañas, divisiones y carpetas de la última vez. */
  restaurarPestanas: z.boolean().catch(true),
  /** Notificación de Windows al terminar un comando largo con la ventana en segundo plano. */
  avisarComandos: z.boolean().catch(true),
  buscarVersiones: z.boolean().catch(true),
  /** Versión de la que el usuario no quiere más avisos. */
  versionOmitida: z.string().nullable().catch(null),
  proveedor: z.string().nullable().catch(null),
  modelo: z.string().nullable().catch(null),
  permisos: z.unknown().optional().transform((v) => esquemaPermisos.parse(typeof v === 'object' && v ? v : {})),
  /** Fragmentos de comando que el agente nunca ejecuta; prevalecen sobre cualquier permiso. */
  comandosProhibidos: z.array(z.string().min(1)).catch(['rm -rf /', 'Format-Volume', 'format c:', 'diskpart', 'Remove-Item -Recurse C:\\', 'git push --force', 'shutdown']),
  /** Endpoints compatibles con OpenAI (OpenRouter, Ollama…). La clave se guarda aparte, cifrada. */
  compatibles: lista(z.object({ id: z.string().regex(/^[\w-]+$/), nombre: z.string().min(1), url: z.url({ protocol: /^https?$/ }) })),
  mcp: lista(esquemaServidorMcp),
});
export type NombrePanel = keyof Ajustes['anchos'];
export type Ajustes = z.infer<typeof esquemaAjustes>;
export const leerAjustes = (v: unknown): Ajustes => esquemaAjustes.parse(typeof v === 'object' && v ? v : {});
