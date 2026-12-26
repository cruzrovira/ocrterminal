// Convierte las marcas de la shell en bloques { comando, salida, codigo, ms }.
class Bloques {
  constructor(term, alCambiar = () => {}) {
    this.term = term; this.lista = []; this.actual = null; this.alCambiar = alCambiar;
    term.parser.registerOscHandler(133, (d) => { this.marca(d); return true; });
    term.parser.registerOscHandler(6973, (d) => {
      this.comando = new TextDecoder().decode(Uint8Array.from(atob(d), (c) => c.charCodeAt(0)));
      return true;
    });
  }
  marca(d) {
    const [tipo, valor] = d.split(';');
    const x = this.term.buffer.normal.cursorX;
    if (tipo === 'A') { this.prompt?.dispose(); this.prompt = this.term.registerMarker(0); }
    if (tipo === 'C') {
      this.actual = { comando: this.comando, inicio: this.prompt, cuerpo: this.term.registerMarker(0), t: performance.now(), codigo: null };
      this.prompt = null;
      const b = this.actual;
      this.lista.push(b);
    }
    if (tipo === 'D' && this.actual) {
      const b = this.actual; this.actual = null;
      b.codigo = Number(valor); b.ms = performance.now() - b.t;
      b.fin = this.term.registerMarker(0); b.finX = x;
      // Si el cuerpo ya no existe se borró la pantalla o la salida superó el historial.
      b.truncado = b.cuerpo.isDisposed;
      b.salida = this.leer(b);
    }
    this.alCambiar();
  }
  leer(b) {
    const buf = this.term.buffer.normal, lineas = [];
    const desde = Math.max(0, b.cuerpo.line);
    for (let y = desde; y <= b.fin.line; y++) {
      const l = buf.getLine(y); if (!l) continue;
      if (y === b.fin.line && b.finX === 0) break;
      const sigue = buf.getLine(y + 1)?.isWrapped;
      const t = l.translateToString(!sigue);
      if (l.isWrapped && lineas.length) lineas[lineas.length - 1] += t; else lineas.push(t);
    }
    return lineas.join('\n').trimEnd();
  }
}
globalThis.Bloques = Bloques;
