import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

/**
 * Identificador con el que Windows devuelve la pulsación de un aviso. Fijo: por defecto, Electron inventa uno en cada
 * arranque y deja una entrada nueva en el registro. Las copias sin instalar usan otro para no tocar el de la instalada.
 */
export const CLSID_INSTALADA = '{7D3E0C52-9A41-4B7E-8E0B-2F6C51A9D3B4}';
export const CLSID_SUELTA = '{B1F4A6D8-3C27-4E95-A6D0-90E7C48B5F12}';

/**
 * Windows guarda el icono del menú Inicio por identificador. En desarrollo el ejecutable es el de Electron: con el mismo
 * identificador, la versión instalada aparecería después con el icono de Electron.
 */
export const identificador = (empaquetada: boolean) => (empaquetada ? 'ocrterminal' : 'ocrterminal.desarrollo');

/**
 * Para mostrar avisos, Electron crea un acceso en el menú Inicio o cambia el que haya, que pasaría a apuntar a la copia
 * temporal de la portable. Los avisos no necesitan que siga ahí: se deja el menú como estaba.
 */
export class AccesoMenu {
  private antes: Buffer | null = null;
  private espera: NodeJS.Timeout | undefined;
  constructor(private readonly ruta: string, private readonly programa: string, private readonly destino: (ruta: string) => string | null) {}

  /** Antes del primer aviso. */
  recordar() { this.antes = existsSync(this.ruta) && !this.sobra() ? readFileSync(this.ruta) : null; }

  /** Electron lo crea en segundo plano, poco después: se vigila unos segundos. */
  vigilar(intentos = 50) {
    if (!this.revertir() && intentos) this.espera = setTimeout(() => this.vigilar(intentos - 1), 100);
  }

  /** Devuelve si había algo que deshacer. */
  revertir(): boolean {
    clearTimeout(this.espera);
    try {
      if (!existsSync(this.ruta) || !this.sobra()) return false;
      if (this.antes) writeFileSync(this.ruta, this.antes); else rmSync(this.ruta);
      return true;
    } catch { return false; } // a medio escribir: el siguiente intento lo resuelve
  }

  /** Es nuestro, o quedó de una copia que ya no existe. */
  private sobra() {
    const d = this.destino(this.ruta);
    return !!d && (d.toLowerCase() === this.programa.toLowerCase() || !existsSync(d));
  }
}

export function olvidarClsid(clsid: string) {
  try { execFileSync('reg.exe', ['delete', `HKCU\\Software\\Classes\\CLSID\\${clsid}`, '/f'], { stdio: 'ignore', timeout: 3000, windowsHide: true }); } catch { /* no estaba */ }
}
