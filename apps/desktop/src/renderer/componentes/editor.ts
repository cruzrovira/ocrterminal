import type { Sugerencia } from '@ocr/contracts';
import { extras, type OpcionesExtras } from './productividad/editorExtras.ts';
import { defaultKeymap, history, historyKeymap, insertNewline } from '@codemirror/commands';
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { powerShell } from '@codemirror/legacy-modes/mode/powershell';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { Annotation, Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import type { TipoShell } from '@ocr/contracts';

const resaltado = HighlightStyle.define([
  { tag: [tags.keyword, tags.operator], color: 'var(--acento)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--bien)' },
  { tag: tags.comment, color: 'var(--tenue)', fontStyle: 'italic' },
  { tag: [tags.variableName, tags.number, tags.atom], color: 'color-mix(in srgb, var(--mal) 55%, var(--texto))' },
  { tag: [tags.standard(tags.variableName), tags.attributeName], fontWeight: '600' },
]);
const lenguaje = (tipo: TipoShell) => StreamLanguage.define(tipo === 'pwsh' || tipo === 'powershell' ? powerShell : shell);
/** Marca los cambios que vienen del historial para no reiniciar el recorrido. */
const delHistorial = Annotation.define<boolean>();

export interface OpcionesEditor extends Pick<OpcionesExtras, 'completar' | 'sugerir'> { enviar(texto: string): void; interrumpir(): void; salir(): void; anteriores(): Promise<string[]> }

export class EditorComandos {
  private readonly vista: EditorView;
  private readonly idioma = new Compartment();
  private readonly textos = new Compartment();
  private lista: string[] | null = null;
  private indice = -1;
  private borrador = '';
  private nombresTipo: Partial<Record<Sugerencia['tipo'], string>> = {};
  private cola: Promise<void> = Promise.resolve();

  constructor(caja: HTMLElement, private readonly o: OpcionesEditor) {
    this.vista = new EditorView({
      parent: caja,
      state: EditorState.create({
        extensions: [
          Prec.high(keymap.of([
            { key: 'Enter', run: () => { const t = this.texto(); this.poner(''); o.enviar(t); return true; }, shift: insertNewline },
            { key: 'ArrowUp', run: () => this.recorrer(1) },
            { key: 'ArrowDown', run: () => this.recorrer(-1) },
            { key: 'Ctrl-c', run: (v) => { if (!v.state.selection.main.empty) return false; this.poner(''); o.interrumpir(); return true; } },
            { key: 'Escape', run: () => { o.salir(); return true; } },
          ])),
          extras({ completar: o.completar, sugerir: o.sugerir, nombreTipo: (t) => this.nombresTipo[t] ?? t, esRecorrido: (t) => !!t.annotation(delHistorial) }),
          history(), keymap.of([...defaultKeymap, ...historyKeymap]), EditorView.lineWrapping,
          this.idioma.of([]), this.textos.of([]), syntaxHighlighting(resaltado),
          EditorView.updateListener.of((u) => { if (u.docChanged && !u.transactions.some((t) => t.annotation(delHistorial))) { this.lista = null; this.indice = -1; } }),
        ],
      }),
    });
  }

  /** Recorre el historial solo con el cursor en el borde; dentro del texto, las flechas mueven. */
  private recorrer(paso: 1 | -1) {
    const { doc, selection } = this.vista.state, linea = doc.lineAt(selection.main.head).number;
    if (!selection.main.empty || linea !== (paso === 1 ? 1 : doc.lines) || (paso === -1 && this.indice < 0)) return false;
    this.cola = this.cola.then(async () => {
      if (!this.lista) { this.borrador = this.texto(); this.lista = await this.o.anteriores(); this.indice = -1; }
      const i = Math.min(this.lista.length - 1, Math.max(-1, this.indice + paso));
      if (i === this.indice) return;
      this.indice = i;
      this.reemplazar(i < 0 ? this.borrador : this.lista[i]!, true);
    });
    return true;
  }

  private reemplazar(texto: string, historico: boolean) {
    this.vista.dispatch({ changes: { from: 0, to: this.vista.state.doc.length, insert: texto }, selection: { anchor: texto.length }, annotations: delHistorial.of(historico), scrollIntoView: true });
  }

  texto() { return this.vista.state.doc.toString(); }
  poner(texto: string) { this.reemplazar(texto, false); }
  insertar(texto: string) { this.vista.dispatch(this.vista.state.replaceSelection(texto)); }
  seleccion() { const { from, to } = this.vista.state.selection.main; return this.vista.state.sliceDoc(from, to); }
  enfocar() { this.vista.focus(); }
  get enfocado() { return this.vista.hasFocus || this.vista.dom.contains(document.activeElement); }
  usarShell(tipo: TipoShell) { this.vista.dispatch({ effects: this.idioma.reconfigure(lenguaje(tipo)) }); }
  rotular(etiqueta: string, ayuda: string, lista: string, tipos: Record<Sugerencia['tipo'], string>) {
    this.nombresTipo = tipos;
    this.vista.dispatch({ effects: this.textos.reconfigure([EditorView.contentAttributes.of({ 'aria-label': etiqueta }), EditorState.phrases.of({ Completions: lista }), placeholder(ayuda)]) });
  }
  destruir() { this.vista.destroy(); }
}
