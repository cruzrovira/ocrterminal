import { aBloque, alinear, Bloques, PREGUNTAR_FILA, teclasDe, type BloqueVivo } from '@ocr/terminal/bloques';
import { duracionLarga, type TipoShell } from '@ocr/contracts';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal as Xterm } from '@xterm/xterm';
import { EditorComandos } from '../componentes/editor.ts';
import { usarAjustes } from './ajustes.ts';
import { adjuntarBloque } from './ia.ts';
import { actualizarPanel, olvidarPanel, pestanaActual, usarEspacio, type Marco, type Origen } from './espacio.ts';
import { temaDe } from './temas.ts';

/** Controladores vivos por panel; las acciones globales operan sobre el activo. */
export const controladores = new Map<number, Controlador>();
export const controladorActivo = () => controladores.get(pestanaActual().activo);

export interface Cajas { zona: HTMLElement; lienzo: HTMLElement; editor: HTMLElement }

const apariencia = () => {
  const { fuente, tamanoFuente, tema } = usarAjustes.getState();
  // PowerShell pinta carpetas sobre fondo azul: xterm ajusta el texto para que se lea en cualquier tema.
  return { fontFamily: fuente, fontSize: tamanoFuente, theme: temaDe(tema).terminal, minimumContrastRatio: 4.5 };
};

/** Dueño de una sesión: xterm, bloques y editor viven aquí, fuera del ciclo de React. */
export class Controlador {
  readonly term: Xterm;
  readonly busqueda = new SearchAddon();
  readonly editor: EditorComandos;
  private readonly ajuste = new FitAddon();
  private bloques: Bloques | undefined;
  private sesion: string | undefined;
  private tipo: TipoShell | null = null;
  private vivo = true;
  private cuadro = 0;
  /** Hubo un cambio de tamaño desde la última vez que se comparó la fila con la shell. */
  private desalineada = false;
  private espera: ReturnType<typeof setTimeout> | undefined;
  /** Lo tecleado antes de que exista la sesión. */
  private pendiente = '';
  private enPrompt = false;
  /** El usuario está escribiendo en el prompt de la propia terminal: no se le quita el foco. */
  private tecleado = false;
  private readonly quitar: (() => void)[] = [];

  constructor(readonly panel: number, origen: Origen, private readonly cajas: Cajas) {
    const term = this.term = new Xterm({ ...apariencia(), allowTransparency: true, allowProposedApi: true, scrollback: 10000, windowsPty: { backend: 'conpty', buildNumber: 26300 } });
    term.loadAddon(this.ajuste); term.loadAddon(this.busqueda);
    term.loadAddon(new WebLinksAddon((_e, uri) => { window.open(uri); }));
    term.open(cajas.lienzo);
    this.ajuste.fit();
    this.editor = new EditorComandos(cajas.editor, {
      enviar: (t) => this.ejecutar(t),
      interrumpir: () => this.escribir('\x03'),
      salir: () => term.focus(),
      completar: (linea) => window.ocr.completar(linea, usarEspacio.getState().paneles[panel]?.cwd ?? null),
      sugerir: async (texto) => {
        const previos = (await window.ocr.historial.buscar(texto, 500)).map((x) => x.comando).filter((c) => c.length > texto.length && c.startsWith(texto) && !c.includes('\n'));
        const cambia = /^\s*(cd|chdir|sl|set-location|pushd)\s/i;
        if (!cambia.test(texto)) return previos.find((c) => !cambia.test(c)) ?? null;
        // Al cambiar de carpeta solo vale lo que existe en la actual; el historial decide cuál va primero.
        const { desde, sugerencias } = await window.ocr.completar(texto, usarEspacio.getState().paneles[panel]?.cwd ?? null);
        if (!texto.slice(desde)) return null;
        const limpio = (c: string) => c.replace(/["']/g, '').replace(/[\\/]+$/, '').toLowerCase();
        const opciones = sugerencias.map((s) => texto.slice(0, desde) + s.texto).filter((c) => c.startsWith(texto) && c.length > texto.length), usadas = previos.map(limpio);
        return opciones.sort((a, b) => (usadas.indexOf(limpio(a)) + 1 || Infinity) - (usadas.indexOf(limpio(b)) + 1 || Infinity) || 0)[0] ?? null;
      },
      anteriores: () => window.ocr.historial.buscar('', 500).then((h) => h.map((e) => e.comando)),
    });

    const antes: [string, string][] = [];
    const recibir = (d: string) => term.write(d, () => { if (this.sesion) window.ocr.terminal.confirmar(this.sesion, d.length); });
    this.quitar.push(
      // Los primeros datos pueden llegar antes que la respuesta de crear().
      window.ocr.terminal.alRecibir((i, d) => { if (!this.sesion) antes.push([i, d]); else if (i === this.sesion) recibir(d); }),
      window.ocr.terminal.alTerminar((i, codigo) => { if (i === this.sesion) { this.cambiarPrompt(false); actualizarPanel(panel, { fin: codigo, enPrompt: false }); } }),
      usarAjustes.subscribe(() => { Object.assign(term.options, apariencia()); this.ajustar(); }),
    );
    term.onRender(() => this.pintar()); term.onScroll(() => this.pintar());
    term.buffer.onBufferChange((b) => { actualizarPanel(panel, { alterna: b.type === 'alternate' }); if (b.type === 'alternate' && this.editor.enfocado) term.focus(); this.pintar(); });
    term.onKey(() => { this.tecleado = this.bloques?.lista.at(-1)?.codigo !== null; this.seleccionar(null); });
    term.onData((d) => this.escribir(d));
    // Con el editor a la vista, Tab recorre la interfaz; en un programa en curso sigue siendo suyo.
    term.attachCustomKeyEventHandler((e) => {
      const i = usarEspacio.getState().paneles[panel];
      return !(e.key === 'Tab' && !e.ctrlKey && !e.altKey && i?.enPrompt && !i.alterna);
    });
    term.onResize(({ cols, rows }) => { if (this.sesion) window.ocr.terminal.redimensionar(this.sesion, cols, rows); this.desalineada = true; this.alinearPronto(); });
    const observador = new ResizeObserver(() => this.ajustar());
    observador.observe(cajas.lienzo);
    const delEditor = new ResizeObserver(() => this.desplazar());
    delEditor.observe(cajas.editor);
    this.quitar.push(() => observador.disconnect(), () => delEditor.disconnect());

    void window.ocr.terminal.crear({ ...origen, cols: term.cols, rows: term.rows }).then((s) => {
      if (!this.vivo) { window.ocr.terminal.cerrar(s.id); return; }
      this.sesion = s.id; this.tipo = s.shell.tipo;
      actualizarPanel(panel, { shell: s.shell.nombre, shellId: s.shell.id, tipo: s.shell.tipo });
      this.editor.usarShell(s.shell.tipo);
      this.bloques = new Bloques(term, s.secreto, { alCambiar: () => this.alCambiar(), alSaberFila: (fila) => term.write(alinear(term.buffer.active, fila, term.rows)), alTerminar: (b) => {
        void window.ocr.historial.guardar(aBloque(b));
        if (duracionLarga(b.ms)) window.ocr.avisos.comandoTerminado({ panel, comando: b.comando, codigo: b.codigo!, ms: b.ms });
      } });
      for (const [i, d] of antes.splice(0)) if (i === this.sesion) recibir(d);
      window.ocr.terminal.redimensionar(s.id, term.cols, term.rows);
      if (this.pendiente) this.escribir(this.pendiente);
      this.pendiente = '';
    }, () => actualizarPanel(panel, { fin: 'sinShell' }));
    controladores.set(panel, this);
  }

  private get activo() { return pestanaActual().activo === this.panel; }

  private alCambiar() {
    const b = this.bloques!, ultimo = b.lista.at(-1);
    actualizarPanel(this.panel, { cwd: b.cwd, comando: ultimo?.codigo === null ? ultimo.comando : null, enPrompt: b.enPrompt });
    this.cambiarPrompt(b.enPrompt);
    if (b.enPrompt && this.desalineada) this.alinearPronto();
    this.pintar();
  }

  /** Muestra u oculta el editor y mueve el foco en el mismo instante, antes de que lleguen más teclas. */
  private cambiarPrompt(enPrompt: boolean) {
    if (enPrompt === this.enPrompt) return;
    this.enPrompt = enPrompt;
    const teniaFoco = this.editor.enfocado;
    this.cajas.editor.classList.toggle('oculto', !enPrompt);
    if (!enPrompt) { this.tecleado = false; if (teniaFoco) this.term.focus(); }
    else if (!this.tecleado && this.activo) this.enfocar();
  }

  /** Lleva el foco a donde toca escribir, sin robárselo a otros controles de la ventana. */
  enfocar() {
    const foco = document.activeElement;
    const ajeno = foco && foco !== document.body && !foco.closest('.panel-terminal, [role="tab"]');
    // Tampoco se interrumpe la búsqueda ni el historial.
    if (ajeno || foco?.closest('.flotante')) return;
    if (this.enPrompt && this.term.buffer.active.type !== 'alternate') this.editor.enfocar(); else this.term.focus();
  }

  /** Pregunta la fila a la shell cuando el tamaño deja de cambiar. Con un programa en curso, espera al siguiente prompt. */
  private alinearPronto() {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => {
      if (!this.vivo || !this.desalineada || !this.enPrompt || this.term.buffer.active.type === 'alternate') return;
      this.despertarBash();
      this.desalineada = false;
      if (this.bloques?.sincroniza) this.escribir(PREGUNTAR_FILA);
    }, 120);
  }

  /** Git Bash pierde la primera tecla tras un cambio de tamaño: se le da una sin efecto (Ctrl+@, poner marca). */
  private despertarBash() {
    if (this.tipo !== 'bash' || !this.desalineada) return;
    this.desalineada = false;
    this.escribir('\0');
  }

  escribir(datos: string) { if (this.sesion) window.ocr.terminal.escribir(this.sesion, datos); else this.pendiente += datos; }

  ejecutar(texto: string) {
    if (this.enPrompt) this.despertarBash();
    this.escribir(teclasDe(texto, this.tipo, this.term.modes.bracketedPasteMode));
    // Sin esperar a que la shell conteste: si no, las primeras letras siguientes irían al editor y el resto a la terminal.
    this.cambiarPrompt(false);
    this.seleccionar(null);
    this.term.scrollToBottom();
  }

  /**
   * Vacía la pantalla y deja el prompt arriba. Lo anterior sube al desplazamiento, o se borra con `todo`.
   * Lo escrito en el editor no se toca.
   */
  limpiar(todo = false) {
    this.seleccionar(null);
    const { rows } = this.term;
    // Se empuja la pantalla hacia arriba antes de que la shell la borre: así no se pierde ni descoloca los bloques.
    this.term.write(`\x1b7\x1b[${rows};1H${'\n'.repeat(rows)}\x1b8${todo ? '\x1b[3J' : ''}`, () => {
      if (todo) this.bloques?.vaciar();
      this.escribir('\f');
      this.term.scrollToBottom(); this.pintar();
    });
  }

  private ajustar() { if (this.vivo) { this.ajuste.fit(); this.desplazar(); this.pintar(); } }

  /** El editor crece hacia arriba sin redimensionar la shell; la salida sube lo justo para verse. */
  private desplazar() {
    const hueco = this.cajas.editor.parentElement!, extra = this.cajas.editor.offsetHeight - hueco.offsetHeight;
    const cursor = (this.term.buffer.active.cursorY + 1) * this.altoLinea() + 6;
    const sube = Math.max(0, Math.min(extra, cursor + extra - this.cajas.zona.offsetHeight));
    (this.cajas.zona.firstElementChild as HTMLElement).style.translate = `0 ${-sube}px`;
  }

  private altoLinea() { return (this.term.element?.querySelector('.xterm-screen')?.clientHeight ?? 0) / this.term.rows; }

  private pintar() {
    this.cuadro ||= requestAnimationFrame(() => { this.cuadro = 0; if (this.vivo) actualizarPanel(this.panel, { marcos: this.marcos() }); });
  }

  /** Posición en pantalla de los bloques visibles. */
  private marcos(): Marco[] {
    const buf = this.term.buffer.active, linea = this.altoLinea(), r: Marco[] = [];
    if (buf.type === 'alternate') return r; // vim y similares ocupan toda la pantalla
    for (const b of this.bloques?.lista ?? []) {
      const [ini, fin] = this.lineas(b);
      if (!b.marcaFin?.isDisposed && fin > buf.viewportY && ini < buf.viewportY + this.term.rows) r.push({ b, arriba: (ini - buf.viewportY) * linea, alto: (fin - ini) * linea });
    }
    return r;
  }

  private lineas(b: BloqueVivo): [number, number] {
    return [Math.max(0, b.marcaInicio?.line ?? 0), b.marcaFin ? b.marcaFin.line + (b.finX ? 1 : 0) : this.term.buffer.normal.baseY + this.term.rows];
  }

  /** Bloque que ocupa la altura `y` (en píxeles de la ventana). */
  bloqueEn(y: number): string | null {
    const caja = this.term.element?.querySelector('.xterm-screen')?.getBoundingClientRect();
    if (!caja) return null;
    const linea = this.term.buffer.active.viewportY + Math.floor((y - caja.top) / this.altoLinea());
    return this.marcos().find(({ b }) => { const [a, z] = this.lineas(b); return linea >= a && linea < z; })?.b.id ?? null;
  }

  seleccionar(id: string | null) {
    if ((usarEspacio.getState().paneles[this.panel]?.seleccionado ?? null) !== id) actualizarPanel(this.panel, { seleccionado: id });
  }

  private get seleccionado() {
    const id = usarEspacio.getState().paneles[this.panel]?.seleccionado;
    return this.bloques?.lista.find((b) => b.id === id);
  }

  comandoSeleccionado() { return this.seleccionado?.comando; }

  /** -1 sube al bloque anterior; 1 baja. Más allá del último, se quita la selección. */
  recorrerBloques(paso: -1 | 1) {
    const lista = (this.bloques?.lista ?? []).filter((b) => !b.marcaFin?.isDisposed), actual = this.seleccionado;
    const i = actual ? lista.indexOf(actual) : lista.length, b = lista[Math.max(0, i + paso)];
    this.seleccionar(b?.id ?? null);
    if (!b) return this.term.scrollToBottom();
    const [ini, fin] = this.lineas(b), vista = this.term.buffer.active.viewportY;
    if (ini < vista || fin > vista + this.term.rows) this.term.scrollToLine(ini);
  }

  accionBloque(accion: 'comando' | 'salida' | 'repetir' | 'adjuntar', b = this.seleccionado) {
    if (!b) return;
    if (accion === 'adjuntar') adjuntarBloque(b);
    else if (accion !== 'repetir') void window.ocr.copiar(accion === 'comando' ? b.comando : b.salida);
    else if (this.enPrompt) { this.ejecutar(b.comando); this.enfocar(); }
  }

  copiarSeleccion() {
    const texto = this.editor.enfocado ? this.editor.seleccion() : this.term.getSelection();
    if (texto) void window.ocr.copiar(texto);
  }

  async pegar() {
    const enEditor = this.editor.enfocado, texto = await window.ocr.pegar();
    if (enEditor) this.editor.insertar(texto.replace(/\r\n/g, '\n')); else this.term.paste(texto);
  }

  destruir() {
    this.vivo = false;
    clearTimeout(this.espera);
    controladores.delete(this.panel);
    this.quitar.forEach((q) => q());
    cancelAnimationFrame(this.cuadro);
    if (this.sesion) window.ocr.terminal.cerrar(this.sesion);
    this.editor.destruir();
    this.term.dispose();
    olvidarPanel(this.panel);
  }
}
