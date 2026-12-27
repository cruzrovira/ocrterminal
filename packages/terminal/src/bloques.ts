import type { IMarker, Terminal } from '@xterm/xterm';
import type { Bloque, TipoShell } from '@ocr/contracts';

/** Teclas que envían un comando completo, con sus saltos de línea, como una sola orden. */
export function teclasDe(comando: string, tipo: TipoShell | null, pegadoEntreCorchetes: boolean): string {
  // Sin caracteres de control: un comando guardado no debe poder enviar secuencias a la shell.
  const lineas = comando.replace(/\r?\n/g, '\r').replace(/[\x00-\x08\x0a-\x0c\x0e-\x1f\x7f]/g, '').replace(/\r+$/, '');
  if (!lineas.includes('\r')) return `${lineas}\r`;
  if (tipo === 'pwsh' || tipo === 'powershell') return `${lineas.replaceAll('\r', '\x1b\r')}\r`;
  return pegadoEntreCorchetes ? `\x1b[200~${lineas}\x1b[201~\r` : `${lineas}\r`;
}

/** Ctrl+Alt+Mayús+F12: la integración de PowerShell contesta con la marca R. */
export const PREGUNTAR_FILA = '\x1b[24;8~';
/** Lleva el cursor a la fila en la que lo cree la shell, desplazando el contenido con él. */
export function alinear(cursor: { cursorY: number; cursorX: number }, filaShell: number, filas: number): string {
  const d = cursor.cursorY - filaShell;
  if (!d || !Number.isInteger(filaShell) || filaShell < 0 || filaShell >= filas) return '';
  // Lo que sobra por arriba pasa al desplazamiento; si falta, se abren líneas vacías.
  return `${d > 0 ? `\x1b[${filas};1H${'\n'.repeat(d)}` : `\x1b[H\x1b[${-d}L`}\x1b[${filaShell + 1};${cursor.cursorX + 1}H`;
}

/** Bloque con su posición en el búfer de xterm. */
export interface BloqueVivo extends Bloque { marcaInicio?: IMarker; marcaCuerpo?: IMarker; marcaFin?: IMarker; finX: number }

/** Los valores que empiezan por ':' van escapados (\xNN); el resto, en base64. */
const texto = (v: string) => v.startsWith(':') ? v.slice(1).replace(/\\x([0-9a-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : deBase64(v);
const deBase64 = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

/** Convierte las marcas de la integración de shell en bloques. */
export class Bloques {
  readonly lista: BloqueVivo[] = [];
  cwd: string | null = null;
  /** La shell espera un comando. */
  enPrompt = false;
  /** La shell sabe responder en qué fila está su cursor (ver PREGUNTAR_FILA). */
  sincroniza = false;
  private actual: BloqueVivo | null = null;
  private prompt: IMarker | undefined;
  private finPrompt: { marca: IMarker | undefined; x: number } | undefined;
  private comando = '';
  private ultimoNumero: string | undefined;

  constructor(
    private readonly term: Pick<Terminal, 'buffer' | 'parser' | 'registerMarker'>,
    private readonly secreto: string,
    private readonly avisos: { alCambiar?: () => void; alTerminar?: (b: BloqueVivo) => void; alSaberFila?: (fila: number) => void } = {},
    private readonly maximo = 2000,
  ) {
    term.parser.registerOscHandler(6973, (datos) => {
      const [secretoRecibido, tipo, valor = '', numero] = datos.split(';');
      if (secretoRecibido === this.secreto) { this.marca(tipo!, valor, numero); this.avisos.alCambiar?.(); }
      return true;
    });
  }

  /** Olvida los bloques terminados; se usa al borrar todo el contenido. */
  vaciar() {
    for (const b of this.lista.splice(0)) if (b !== this.actual) { b.marcaInicio?.dispose(); b.marcaCuerpo?.dispose(); b.marcaFin?.dispose(); }
    if (this.actual) this.lista.push(this.actual);
  }

  private marca(tipo: string, valor: string, numero?: string) {
    if (tipo === 'S') this.sincroniza = true;
    else if (tipo === 'R') this.avisos.alSaberFila?.(Number(valor));
    else if (tipo === 'P') this.cwd = texto(valor);
    else if (tipo === 'A') { this.prompt?.dispose(); this.prompt = this.term.registerMarker(0); }
    else if (tipo === 'B') {
      this.enPrompt = true;
      this.finPrompt?.marca?.dispose();
      this.finPrompt = { marca: this.term.registerMarker(0), x: this.term.buffer.normal.cursorX };
    }
    else if (tipo === 'N') this.ultimoNumero = valor;
    else if (tipo === 'E') {
      // Mismo número que el anterior: bash no guardó este comando y el texto es del previo.
      this.comando = numero !== undefined && numero === this.ultimoNumero ? '' : texto(valor);
      this.ultimoNumero = numero;
    }
    else if (tipo === 'C') { if (this.actual) this.terminar(Number(valor || 0)); this.empezar(); }
    else if (tipo === 'D') this.terminar(Number(valor));
  }

  private empezar() {
    this.enPrompt = false;
    const cuerpo = this.term.registerMarker(0);
    this.actual = {
      // La shell no informa de comandos que decide no guardar (HISTCONTROL en bash): se leen de la pantalla.
      id: crypto.randomUUID(), comando: this.comando || this.leerComando(), sinHistorial: !this.comando, salida: '', codigo: null, cwd: this.cwd, inicio: Date.now(), ms: 0,
      truncado: false, finX: 0, marcaInicio: this.prompt ?? cuerpo, marcaCuerpo: cuerpo,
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

  private leerComando(): string {
    const buf = this.term.buffer.normal, p = this.finPrompt;
    if (!p?.marca || p.marca.isDisposed) return '';
    let t = '';
    for (let y = p.marca.line; y < buf.baseY + buf.cursorY; y++) {
      const l = buf.getLine(y); if (!l) continue;
      const sigue = buf.getLine(y + 1)?.isWrapped;
      t += (y > p.marca.line && !l.isWrapped ? '\n' : '') + l.translateToString(!sigue, y === p.marca.line ? p.x : 0);
    }
    return t.trim();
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
