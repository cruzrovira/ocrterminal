import { readFileSync, renameSync, writeFileSync } from 'node:fs';

export interface Cifrador { isEncryptionAvailable(): boolean; encryptString(t: string): Buffer; decryptString(b: Buffer): string }

/** Secretos cifrados con la cuenta de Windows del usuario (DPAPI, mediante safeStorage). */
export class Credenciales {
  private datos: Record<string, string> = {};
  constructor(private readonly archivo: string, private readonly cifrador: Cifrador) {
    try { this.datos = JSON.parse(readFileSync(archivo, 'utf8')) as Record<string, string>; } catch { /* aún no hay ninguna */ }
  }
  leer<T>(id: string): T | null {
    const c = this.datos[id];
    // Un archivo copiado de otro equipo no se puede descifrar: equivale a no tener credencial.
    try { return c ? (JSON.parse(this.cifrador.decryptString(Buffer.from(c, 'base64'))) as T) : null; } catch { return null; }
  }
  guardar(id: string, valor: unknown) {
    if (!this.cifrador.isEncryptionAvailable()) throw new Error('Windows no permite cifrar la credencial; no se ha guardado');
    this.datos[id] = this.cifrador.encryptString(JSON.stringify(valor)).toString('base64');
    this.escribir();
  }
  borrar(id: string) { delete this.datos[id]; this.escribir(); }
  private escribir() {
    writeFileSync(`${this.archivo}.tmp`, JSON.stringify(this.datos), { mode: 0o600 });
    renameSync(`${this.archivo}.tmp`, this.archivo);
  }
}
