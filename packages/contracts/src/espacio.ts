import { z } from 'zod';

/** Una sesión sin nada en marcha: solo con qué shell y en qué carpeta volver a abrirla. */
export interface HojaGuardada { shellId: string | null; cwd: string | null }
export type NodoGuardado = HojaGuardada | { dir: 'fila' | 'columna'; razon: number; a: NodoGuardado; b: NodoGuardado };

// Estricta: una división dañada no debe pasar por panel.
const hoja = z.strictObject({ shellId: z.string().nullable().catch(null), cwd: z.string().nullable().catch(null) });
const nodo: z.ZodType<NodoGuardado> = z.lazy(() => z.union([
  z.object({ dir: z.enum(['fila', 'columna']), razon: z.number().min(0.15).max(0.85).catch(0.5), a: nodo, b: nodo }),
  hoja,
]));
/** `activo` y `actual` son posiciones: los identificadores internos cambian en cada arranque. */
const pestana = z.object({ arbol: nodo, activo: z.number().int().min(0).catch(0) });
export type PestanaGuardada = z.infer<typeof pestana>;
export interface EspacioGuardado { pestanas: PestanaGuardada[]; actual: number }

/** Descarta las pestañas dañadas y conserva las demás; null si no queda ninguna. */
export function leerEspacio(v: unknown): EspacioGuardado | null {
  const { pestanas, actual } = (typeof v === 'object' && v ? v : {}) as { pestanas?: unknown; actual?: unknown };
  const validas: PestanaGuardada[] = [];
  let elegida = 0;
  for (const [i, x] of (Array.isArray(pestanas) ? pestanas : []).entries()) {
    const r = pestana.safeParse(x);
    if (!r.success) continue;
    if (i === actual) elegida = validas.length;
    validas.push(r.data);
  }
  return validas.length ? { pestanas: validas, actual: elegida } : null;
}
