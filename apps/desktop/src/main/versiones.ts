import { guardarJson, leerJson } from './archivo.ts';

export const PAGINA_VERSIONES = 'https://github.com/cruzrovira/ocrterminal/releases';
const ULTIMA = 'https://api.github.com/repos/cruzrovira/ocrterminal/releases/latest';
const DIA = 24 * 60 * 60 * 1000;

const partes = (v: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
export function esPosterior(nueva: string, actual: string): boolean {
  const n = partes(nueva), a = partes(actual);
  if (!n || !a) return false;
  const i = n.findIndex((x, j) => x !== a[j]);
  return i >= 0 && n[i]! > a[i]!;
}

interface Opciones { actual: string; archivo: string; pedir: (url: string, o: RequestInit) => Promise<Response>; url?: string; ahora?: () => number }

/**
 * Consulta en GitHub si hay una versión posterior, como mucho una vez al día. Solo avisa: no descarga nada.
 * No envía datos del usuario ni del equipo. Sin conexión no molesta y lo intenta en la siguiente ocasión.
 */
export class Versiones {
  constructor(private readonly o: Opciones) {}
  async nueva(): Promise<string | null> {
    const { actual, archivo, pedir, url = ULTIMA, ahora = Date.now } = this.o;
    let { fecha, version } = (leerJson(archivo) ?? {}) as { fecha?: unknown; version?: unknown };
    const hace = ahora() - (typeof fecha === 'number' ? fecha : 0);
    if (hace < 0 || hace >= DIA) {
      try {
        const r = await pedir(url, { headers: { Accept: 'application/vnd.github+json' }, credentials: 'omit', signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error(String(r.status));
        version = ((await r.json()) as { tag_name?: unknown }).tag_name;
        guardarJson(archivo, { fecha: ahora(), version });
      } catch { /* sin conexión o servicio caído: vale lo último que se supo */ }
    }
    return typeof version === 'string' && esPosterior(version, actual) ? version.replace(/^v/, '') : null;
  }
}
