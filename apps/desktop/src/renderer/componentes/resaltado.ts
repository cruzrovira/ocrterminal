/** Colorea el comando mientras se escribe: programa, subcomando, opciones, textos, variables, rutas… */
import { StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';

export type Clase = 'comando' | 'opcion' | 'cadena' | 'variable' | 'numero' | 'ruta' | 'operador' | 'clave' | 'comentario';
export interface Trozo { desde: number; hasta: number; clase: Clase }

const CLAVES_PS = new Set('if else elseif foreach for while do until switch function param return try catch finally throw in begin process end break continue class enum using'.split(' '));
const CLAVES_SH = new Set('if then else elif fi for while until do done case esac function in return select time'.split(' '));
/** Tras estas palabras empieza otro comando. */
const ANTES_DE_COMANDO = new Set('if then else elif while until do time try finally begin process end'.split(' '));

/** Análisis tolerante: el comando casi siempre está a medio escribir. */
export function analizar(texto: string, ps: boolean): Trozo[] {
  const r: Trozo[] = [], claves = ps ? CLAVES_PS : CLAVES_SH, escape = ps ? '`' : '\\';
  let i = 0, enComando = true;
  const poner = (hasta: number, clase: Clase) => { if (hasta > i) r.push({ desde: i, hasta, clase }); i = hasta; };
  const casa = (re: RegExp) => { re.lastIndex = i; return re.exec(texto)?.[0] ?? null; };
  const variable = ps ? /\$(?:\{[^}\n]*\}?|[\w:]+|[$?^_])/y : /\$(?:\{[^}\n]*\}?|\w+|[$?!#@*-])/y;

  /** Texto entre comillas; las variables de dentro van en su propio color. */
  const comillas = () => {
    const c = texto[i]!; let j = i + 1;
    const cortar = (hasta: number) => poner(hasta, 'cadena');
    for (; j < texto.length; j++) {
      if (texto[j] === escape && (ps || c === '"')) { j++; continue; }
      if (texto[j] === c) { if (ps && texto[j + 1] === c) { j++; continue; } j++; break; }
      if (c === '"' && texto[j] === '$') {
        variable.lastIndex = j; const v = variable.exec(texto)?.[0];
        if (v) { cortar(j); poner(j + v.length, 'variable'); j = i - 1; }
      }
    }
    cortar(Math.min(j, texto.length));
  };

  while (i < texto.length) {
    const c = texto[i]!, inicioPalabra = i === 0 || /[\s|;&(){}]/.test(texto[i - 1]!);
    let t: string | null;
    if (c === '\n') { enComando = true; i++; }
    else if (/\s/.test(c)) i++;
    else if (c === '#' && inicioPalabra) poner(texto.indexOf('\n', i) < 0 ? texto.length : texto.indexOf('\n', i), 'comentario');
    else if (c === '"' || c === "'") { comillas(); enComando = false; }
    else if ((t = casa(variable))) {
      poner(i + t.length, 'variable');
      // «$x = orden» y «X=1 orden»: lo que sigue a la asignación es un comando.
      const igual = casa(/\s*=(?!=)/y);
      if (enComando && igual) poner(i + igual.length, 'operador'); else enComando = false;
    }
    else if ((t = casa(/&&|\|\||\$\(|@\(|[|;&(){}]/y))) { poner(i + t.length, 'operador'); enComando = t !== ')'; }
    else if ((t = casa(/\d?(?:>>|>&\d|>|<<?)/y))) poner(i + t.length, 'operador');
    else {
      const fin = new RegExp(`(?:\\${escape}[\\s\\S]|[^\\s|;&(){}<>"'$${ps ? '`' : '\\\\'}])+`, 'y');
      t = casa(fin) ?? c;
      const asigna = !ps && enComando ? /^\w+=/.exec(t)?.[0] : undefined;
      if (asigna) { poner(i + asigna.length, 'variable'); i += t.length - asigna.length; continue; }
      const hasta = i + t.length;
      if (!inicioPalabra) i = hasta; // continuación de una palabra que ya tiene color
      else if (enComando && claves.has(t)) { poner(hasta, 'clave'); enComando = ANTES_DE_COMANDO.has(t); }
      else if (enComando) { poner(hasta, 'comando'); enComando = false; }
      else if (claves.has(t) && t === 'in') poner(hasta, 'clave');
      else if (/^-/.test(t)) poner(hasta, 'opcion');
      else if (/^\d[\d.]*(?:[kmgt]b)?$/i.test(t)) poner(hasta, 'numero');
      else if (/[\\/]|^~$|^\.{1,2}$|^[A-Za-z]:/.test(t)) poner(hasta, 'ruta');
      else i = hasta;
    }
  }
  return r;
}

const marcas = Object.fromEntries((['comando', 'opcion', 'cadena', 'variable', 'numero', 'ruta', 'operador', 'clave', 'comentario'] as const).map((c) => [c, Decoration.mark({ class: `tk-${c}` })])) as Record<Clase, Decoration>;

export function resaltado(ps: boolean): Extension {
  const pintar = (e: EditorState): DecorationSet => Decoration.set(analizar(e.doc.toString(), ps).map((t) => marcas[t.clase].range(t.desde, t.hasta)));
  return StateField.define<DecorationSet>({ create: pintar, update: (v, tr) => (tr.docChanged ? pintar(tr.state) : v), provide: (f) => EditorView.decorations.from(f) });
}
