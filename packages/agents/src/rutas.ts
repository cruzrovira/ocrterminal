/** Rutas del agente: se resuelven enlaces y junctions antes de decidir si quedan dentro de la raíz. */
import { lstat, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export interface Ruta { real: string; fuera: boolean; sensible: boolean }

const SENSIBLES = [
  /^\.env/, /\.env$/, /\.(pem|key|pfx|p12|ppk|jks|keystore)$/, /^id_(rsa|dsa|ecdsa|ed25519)(_sk)?$/,
  /^(\.npmrc|\.pypirc|\.netrc|_netrc|\.git-credentials|auth\.json)$/,
  /^(application_default_credentials\.json|hosts\.yml)$/,
  /^\.?(credentials|secrets?)(\.(json|ya?ml|ini|toml|txt|xml))?$/,
];
const CARPETAS_SENSIBLES = new Set(['.ssh', '.aws', '.gnupg', '.azure', '.kube', '.docker']);

export function esSensible(ruta: string): boolean {
  const partes = ruta.toLowerCase().split(/[\\/]+/);
  const nombre = partes.at(-1) ?? '';
  return SENSIBLES.some((r) => r.test(nombre)) || partes.some((p) => CARPETAS_SENSIBLES.has(p))
    || (partes.at(-2) === '.git' && nombre === 'config');
}

/** Compara también las rutas reales: la carpeta puede ser un enlace. */
export async function estaEnAlguna(carpetas: string[], ruta: string): Promise<boolean> {
  for (const c of carpetas) if (dentro(c, ruta) || dentro(await realpath(c).catch(() => c), ruta)) return true;
  return false;
}

function dentro(raiz: string, ruta: string): boolean {
  const r = relative(raiz, ruta);
  return r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r);
}

/** Formas de Windows que harían que la ruta comprobada no sea la que se abre. */
function comprobarForma(entrada: string): void {
  if (!entrada || entrada.includes('\0')) throw new Error('Ruta vacía o no válida.');
  if (process.platform !== 'win32') return;
  if (/^[\\/]{2}[?.]([\\/]|$)/.test(entrada)) throw new Error('No se admiten rutas de dispositivo (\\\\?\\, \\\\.\\).');
  if (/^[a-z]:($|[^\\/])/i.test(entrada)) throw new Error('No se admiten rutas relativas a una unidad (C:archivo).');
  if (entrada.replace(/^[a-z]:/i, '').includes(':')) throw new Error('No se admiten flujos alternativos (archivo:flujo).');
  for (const parte of entrada.split(/[\\/]+/)) {
    if (parte !== '.' && parte !== '..' && /[. ]$/.test(parte)) throw new Error('Ningún nombre puede acabar en punto o espacio.');
    if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(parte)) throw new Error('Nombre reservado de Windows.');
  }
}

/** realpath del ancestro existente más cercano, más lo que aún no existe. */
async function real(ruta: string): Promise<string> {
  const pendientes: string[] = [];
  for (let actual = ruta; ;) {
    try {
      return join(await realpath(actual), ...pendientes);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      // Existe pero no se puede resolver: enlace roto, que al escribir crearía su destino.
      if (await lstat(actual).then(() => true, () => false)) throw new Error('La ruta pasa por un enlace roto.');
      const padre = dirname(actual);
      if (padre === actual) throw e;
      pendientes.unshift(basename(actual));
      actual = padre;
    }
  }
}

export async function resolverRuta(raiz: string, entrada: string): Promise<Ruta> {
  comprobarForma(entrada);
  const absoluta = resolve(raiz, entrada);
  // Una ruta de red ajena a la raíz no se toca antes de tener permiso (resolverla ya contacta el servidor).
  if (/^[\\/]{2}/.test(absoluta) && !dentro(resolve(raiz), absoluta)) {
    return { real: absoluta, fuera: true, sensible: esSensible(absoluta) };
  }
  const destino = await real(absoluta);
  return {
    real: destino,
    fuera: !dentro(await realpath(raiz), destino),
    sensible: esSensible(destino) || esSensible(absoluta),
  };
}
