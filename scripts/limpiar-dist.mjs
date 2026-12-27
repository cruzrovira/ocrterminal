import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

// Solo se borra lo que crea el empaquetado. Cualquier otra cosa se respeta, en especial «ocrterminal-datos»: es la
// carpeta con los ajustes y el historial de quien abre la portable desde aquí.
const INTERMEDIO = /^(win(-\w+)?-unpacked(\.tmp)?|\.icon-ico|builder-debug\.yml|builder-effective-config\.yaml|latest(-\w+)?\.yml|.+\.blockmap|.+\.nsis\.7z)$/;
const ENTREGABLE = /^(ocrterminal-.+\.exe|SHA256SUMS\.txt)$/;

/** Quita lo intermedio y, si se indica `desde` (ms), los instaladores anteriores a ese momento. */
export function limpiarDist(dist, { desde = 0 } = {}) {
  const borrados = [], fallos = [];
  for (const n of existsSync(dist) ? readdirSync(dist) : []) {
    const ruta = path.join(dist, n);
    if (!INTERMEDIO.test(n) && !(ENTREGABLE.test(n) && statSync(ruta).isFile() && statSync(ruta).mtimeMs < desde)) continue;
    // Un programa abierto o el antivirus pueden retenerlo: se avisa, sin dar por fallido el empaquetado.
    try { rmSync(ruta, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); borrados.push(n); } catch (e) { fallos.push(`${n} (${e.code})`); }
  }
  return { borrados, fallos };
}
