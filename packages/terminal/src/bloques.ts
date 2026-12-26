import type { IMarker, Terminal } from '@xterm/xterm';
import type { Bloque } from '@ocr/contracts';

/** Bloque con su posición en el búfer de xterm. */
export interface BloqueVivo extends Bloque { marcaInicio?: IMarker; marcaCuerpo?: IMarker; marcaFin?: IMarker; finX: number }

const texto = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

/** Convierte las marcas de la integración de shell en bloques. */
export class Bloques {
  readonly lista: BloqueVivo[] = [];
  cwd: string | null = null;
  /** La shell espera un comando. */
  enPrompt = false;
  private actual: BloqueVivo | null = null;
  private prompt: IMarker | undefined;
  private comando = '';

  constructor(
    private readonly term: Pick<Terminal, 'buffer' | 'parser' | 'registerMarker'>,
    private readonly secreto: string,
    private readonly avisos: { alCambiar?: () => void; alTerminar?: (b: BloqueVivo) => void } = {},
    private readonly maximo = 2000,
  ) {
    term.parser.registerOscHandler(6973, (datos) => {
      const [secretoRecibido, tipo, valor = ''] = datos.split(';');
      if (secretoRecibido === this.secreto) { this.marca(tipo!, valor); this.avisos.alCambiar?.(); }
      return true;
    });
  }

  private marca(tipo: string, valor: string) {
    if (tipo === 'P') this.cwd = texto(valor);
    else if (tipo === 'A') { this.prompt?.dispose(); this.prompt = this.term.registerMarker(0); }
    else if (tipo === 'B') this.enPrompt = true;
    else if (tipo === 'E') this.comando = texto(valor);
    else if (tipo === 'C') this.empezar();
    else if (tipo === 'D') this.terminar(Number(valor));
  }

  private empezar() {
    this.enPrompt = false;
    this.actual = {
      id: crypto.randomUUID(), comando: this.comando, salida: '', codigo: null, cwd: this.cwd, inicio: Date.now(), ms: 0,
      truncado: false, finX: 0, marcaInicio: this.prompt, marcaCuerpo: this.term.registerMarker(0),
    };
    this.prompt = undefined; this.comando = '';
    this.lista.push(this.actual);
    if (this.lista.length > this.maximo) this.lista.shift();
  }

  private terminar(codigo: number) {
    const b = this.actual;
    if (!b) return;
    this.actual = null;
    b.codigo = codigo; b.ms = Date.now() - b.inicio;
    b.marcaFin = this.term.registerMarker(0); b.finX = this.term.buffer.normal.cursorX;
    b.truncado = !b.marcaCuerpo || b.marcaCuerpo.isDisposed;
    b.salida = this.leer(b);
    this.avisos.alTerminar?.(b);
  }

  private leer(b: BloqueVivo): string {
    const buf = this.term.buffer.normal, lineas: string[] = [], fin = b.marcaFin!.line;
    for (let y = Math.max(0, b.marcaCuerpo?.line ?? 0); y <= fin; y++) {
      const l = buf.getLine(y);
      if (!l || (y === fin && b.finX === 0)) continue;
      const t = l.translateToString(!buf.getLine(y + 1)?.isWrapped);
      if (l.isWrapped && lineas.length) lineas[lineas.length - 1] += t; else lineas.push(t);
    }
    return lineas.join('\n').trimEnd();
  }
}
/** Quita los datos de xterm para guardar o enviar el bloque. */
export const aBloque = ({ marcaInicio: _i, marcaCuerpo: _c, marcaFin: _f, finX: _x, ...b }: BloqueVivo): Bloque => b;
