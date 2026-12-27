/** Autocompletado con Tab y sugerencia en gris del historial para el editor de comandos. */
import { acceptCompletion, autocompletion, completionStatus, startCompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType } from '@codemirror/view';
import type { Completado, Sugerencia } from '@ocr/contracts';

export interface OpcionesExtras {
  completar(linea: string): Promise<Completado>;
  /** El comando del historial más reciente que empieza igual, o null. */
  sugerir(texto: string): Promise<string | null>;
  nombreTipo(tipo: Sugerencia['tipo']): string;
  /** El cambio viene de recorrer el historial: no se sugiere nada encima. */
  esRecorrido(t: import('@codemirror/state').Transaction): boolean;
}

const sugerido = StateEffect.define<string | null>();

class Fantasma extends WidgetType {
  constructor(private readonly texto: string) { super(); }
  eq(otro: Fantasma) { return otro.texto === this.texto; }
  toDOM() {
    const e = document.createElement('span');
    e.className = 'cm-fantasma'; e.textContent = this.texto;
    // Ni se anuncia ni forma parte del documento.
    e.setAttribute('aria-hidden', 'true');
    return e;
  }
  ignoreEvent() { return false; }
}

/** Sugerencia completa vigente; solo existe si prolonga el texto y el cursor está al final. */
const fantasma = StateField.define<string | null>({
  create: () => null,
  update(valor, tr) {
    for (const e of tr.effects) if (e.is(sugerido)) valor = e.value;
    // Con la lista abierta sobraría: serían dos propuestas a la vez.
    if (completionStatus(tr.state)) return null;
    const texto = tr.state.doc.toString(), c = tr.state.selection.main;
    return valor && texto && tr.state.doc.lines === 1 && c.empty && c.head === texto.length && valor.length > texto.length && valor.startsWith(texto) && !valor.includes('\n') ? valor : null;
  },
  provide: (f) => EditorView.decorations.from(f, (valor) => (vista) => valor
    ? Decoration.set([Decoration.widget({ widget: new Fantasma(valor.slice(vista.state.doc.length)), side: 1 }).range(vista.state.doc.length)])
    : Decoration.none),
});

/** Acepta todo o, con `palabra`, hasta el final de la siguiente. */
function aceptar(vista: EditorView, palabra = false) {
  const valor = vista.state.field(fantasma), fin = vista.state.doc.length;
  if (!valor) return false;
  const resto = valor.slice(fin), trozo = palabra ? /^\s*\S+/.exec(resto)?.[0] ?? resto : resto;
  vista.dispatch({ changes: { from: fin, insert: trozo }, selection: { anchor: fin + trozo.length }, userEvent: 'input.complete', scrollIntoView: true });
  return true;
}

const comun = (textos: string[]) => textos.reduce((a, b) => { let i = 0; while (i < a.length && a[i]!.toLowerCase() === b[i]?.toLowerCase()) i++; return a.slice(0, i); });

export function extras(o: OpcionesExtras): Extension {
  /** Respuesta ya pedida al pulsar Tab, para no repetir la consulta al abrir la lista. */
  let preparada: { linea: string; r: Completado } | null = null;

  const fuente = async (c: CompletionContext): Promise<CompletionResult | null> => {
    const linea = c.state.sliceDoc(0, c.pos), r = preparada?.linea === linea ? preparada.r : await o.completar(linea);
    preparada = null;
    return c.aborted || !r.sugerencias.length ? null
      : { from: r.desde, filter: false, options: r.sugerencias.map((s) => ({ label: s.texto, detail: o.nombreTipo(s.tipo) })) };
  };

  async function completar(vista: EditorView) {
    const { doc, selection } = vista.state, cursor = selection.main.head, linea = doc.sliceString(0, cursor);
    const r = await o.completar(linea).catch(() => null);
    // Si mientras tanto cambió el texto, la respuesta ya no vale.
    if (!r?.sugerencias.length || vista.state.doc !== doc || vista.state.selection.main.head !== cursor || !vista.hasFocus) return;
    const escrito = linea.slice(r.desde), textos = r.sugerencias.map((s) => s.texto), prefijo = comun(textos);
    // La comilla que abre una ruta con espacios no cuenta al comparar con lo escrito.
    const sinComilla = (t: string) => t.replace(/^["']/, '').toLowerCase();
    const poner = textos.length === 1 || (sinComilla(prefijo).length > sinComilla(escrito).length && sinComilla(prefijo).startsWith(sinComilla(escrito)));
    if (poner) vista.dispatch({ changes: { from: r.desde, to: cursor, insert: prefijo }, selection: { anchor: r.desde + prefijo.length }, userEvent: 'input.complete', scrollIntoView: true });
    if (textos.length === 1) return;
    preparada = { linea: vista.state.sliceDoc(0, vista.state.selection.main.head), r };
    startCompletion(vista);
  }

  const pedir = ViewPlugin.define(() => ({
    update(u) {
      if (!u.docChanged || u.transactions.some((t) => o.esRecorrido(t))) return;
      const { doc } = u.state, texto = doc.toString();
      if (!texto.trim() || doc.lines > 1) return;
      void o.sugerir(texto).then((s) => { if (u.view.state.doc === doc && s !== u.view.state.field(fantasma)) u.view.dispatch({ effects: sugerido.of(s) }); });
    },
  }));

  return [
    autocompletion({ override: [fuente], activateOnTyping: false, icons: false, interactionDelay: 0 }),
    fantasma, pedir,
    Prec.high(keymap.of([
      {
        key: 'Tab',
        run: (v) => {
          const estado = completionStatus(v.state);
          if (estado) return estado === 'pending' || acceptCompletion(v);
          // Con el editor vacío, Tab sigue moviendo el foco.
          if (!v.state.doc.toString().trim()) return false;
          void completar(v);
          return true;
        },
      },
      { key: 'ArrowRight', run: (v) => aceptar(v) },
      { key: 'End', run: (v) => aceptar(v) },
      { key: 'Ctrl-ArrowRight', run: (v) => aceptar(v, true) },
    ])),
  ];
}
