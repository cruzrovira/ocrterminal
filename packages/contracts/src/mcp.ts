import { z } from 'zod';

/** Los valores secretos (variables de entorno o cabeceras) se guardan aparte, cifrados; aquí solo constan sus nombres. */
export const esquemaServidorMcp = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('comando'), id: z.string().regex(/^[\w-]{1,32}$/), nombre: z.string().min(1), activo: z.boolean().default(true), comando: z.string().min(1), args: z.array(z.string()).default([]), secretos: z.array(z.string()).default([]) }),
  z.object({ tipo: z.literal('http'), id: z.string().regex(/^[\w-]{1,32}$/), nombre: z.string().min(1), activo: z.boolean().default(true), url: z.url({ protocol: /^https?$/ }), secretos: z.array(z.string()).default([]) }),
]);
export type ServidorMcp = z.infer<typeof esquemaServidorMcp>;
export interface Skill { nombre: string; descripcion: string; origen: 'personal' | 'proyecto' }
