import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Carpeta de datos de la versión portable: junto al `.exe`, para llevarla en un USB sin tocar el equipo.
 * Devuelve null si no es la portable o si esa carpeta no admite escritura (se usan entonces los datos del usuario).
 */
export function datosPortables(env: NodeJS.ProcessEnv): string | null {
  const junto = env.PORTABLE_EXECUTABLE_DIR;
  // Los programas abiertos desde la terminal no deben heredarlo: una ocrterminal instalada usaría estos datos.
  for (const k of ['PORTABLE_EXECUTABLE_DIR', 'PORTABLE_EXECUTABLE_FILE', 'PORTABLE_EXECUTABLE_APP_FILENAME']) delete env[k];
  if (!junto) return null;
  const datos = path.join(junto, 'ocrterminal-datos'), prueba = path.join(datos, `.escritura-${process.pid}`);
  try { mkdirSync(datos, { recursive: true }); writeFileSync(prueba, ''); rmSync(prueba); return datos; } catch { return null; }
}
