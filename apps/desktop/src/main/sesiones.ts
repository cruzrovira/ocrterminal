import { randomUUID } from 'node:crypto';
import type { WebContents } from 'electron';
import type { NuevaSesion, Sesion, Shell } from '@ocr/contracts';
import { abrirSesion, detectarShells, type SesionPty } from '@ocr/terminal/nodo';

const MAX_PENDIENTE = 400_000, MIN_PENDIENTE = 100_000;

export class Sesiones {
  private readonly vivas = new Map<string, { pty: SesionPty; pendiente: number; pausada: boolean }>();
  private lista?: Promise<Shell[]>;
  constructor(private readonly dirIntegracion: string) {}

  shells() { return (this.lista ??= detectarShells()); }

  async preferida(id?: string | null) { const l = await this.shells(); return l.find((s) => s.id === id) ?? l[0]; }

  async crear(wc: WebContents, o: NuevaSesion, preferida: string | null): Promise<Sesion> {
    const shell = await this.preferida(o.shellId ?? preferida);
    if (!shell) throw new Error('SIN_SHELL');
    const id = randomUUID(), pty = abrirSesion({ shell, cols: o.cols, rows: o.rows, cwd: o.cwd, dirIntegracion: this.dirIntegracion });
    const v = { pty, pendiente: 0, pausada: false };
    this.vivas.set(id, v);
    let acumulado = '', temporizador: NodeJS.Timeout | undefined;
    const enviar = () => {
      temporizador = undefined;
      if (!acumulado || wc.isDestroyed()) return;
      v.pendiente += acumulado.length; wc.send('terminal:datos', id, acumulado); acumulado = '';
      if (!v.pausada && v.pendiente > MAX_PENDIENTE) { v.pausada = true; pty.pausar(); }
    };
    pty.alRecibir((d) => { acumulado += d; temporizador ??= setTimeout(enviar, 4); });
    pty.alTerminar((codigo) => { enviar(); this.vivas.delete(id); if (!wc.isDestroyed()) wc.send('terminal:fin', id, codigo); });
    return { id, shell, secreto: pty.secreto };
  }
  escribir(id: string, d: string) { this.vivas.get(id)?.pty.escribir(d); }
  redimensionar(id: string, c: number, r: number) { this.vivas.get(id)?.pty.redimensionar(c, r); }
  confirmar(id: string, n: number) {
    const v = this.vivas.get(id); if (!v) return;
    v.pendiente = Math.max(0, v.pendiente - n);
    if (v.pausada && v.pendiente < MIN_PENDIENTE) { v.pausada = false; v.pty.reanudar(); }
  }
  cerrar(id: string) { this.vivas.get(id)?.pty.cerrar(); this.vivas.delete(id); }
  cerrarTodas() { for (const id of [...this.vivas.keys()]) this.cerrar(id); }
}
