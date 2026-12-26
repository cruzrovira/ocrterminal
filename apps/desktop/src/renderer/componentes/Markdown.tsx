/** Markdown reducido y seguro: genera elementos de React, nunca HTML; no carga imágenes ni enlaces que no sean http(s). */
import { memo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { controladorActivo } from '../estado/controlador.ts';
import { INFO_INICIAL, pestanaActual, usarEspacio } from '../estado/espacio.ts';
import '../estilos-ia.css';

export interface PropsMarkdown { texto: string; accionCodigo?: (codigo: string, lenguaje: string) => ReactNode }

export const Markdown = memo(function Markdown({ texto, accionCodigo }: PropsMarkdown) {
  return <div className="markdown">{bloques(texto.replace(/\r\n?/g, '\n').split('\n'), accionCodigo)}</div>;
});

const esWeb = (url: string) => /^https?:\/\//i.test(url);
const Enlace = ({ url, children }: { url: string; children: ReactNode }) => <a href={url} title={url} target="_blank" rel="noreferrer">{children}</a>;

// Las longitudes van acotadas: un texto con miles de asteriscos sueltos no debe bloquear la ventana.
const DESTINO = String.raw`\(\s*((?:[^()\s]|\([^()\s]*\))*)(?:\s+"[^"\n]*")?\s*\)`;
const LINEA = new RegExp([
  String.raw`(\`+)([\s\S]{0,2000}?[^\`])\1(?!\`)`,
  String.raw`!\[([^\]\n]{0,500})\]${DESTINO}`,
  String.raw`\[((?:[^\[\]\n]|\[[^\[\]\n]*\]){0,500})\]${DESTINO}`,
  String.raw`\*\*(?=\S)([\s\S]{0,1000}?\S)\*\*`,
  String.raw`(?<!\w)__(?=\S)([\s\S]{0,1000}?\S)__(?!\w)`,
  String.raw`\*(?=[^\s*])([\s\S]{0,1000}?[^\s*])\*`,
  String.raw`(?<!\w)_(?=[^\s_])([\s\S]{0,1000}?[^\s_])_(?!\w)`,
  String.raw`(https?:\/\/[^\s<>"'\`]*[^\s<>"'\`.,;:!?()\[\]*_])`,
  String.raw`\\([\\\`*_{}\[\]()<>#+\-.!|~])`,
].join('|'), 'g');

function enLinea(t: string, nivel = 0): ReactNode[] {
  const r: ReactNode[] = [], re = new RegExp(LINEA);
  let desde = 0, k = 0;
  const dentro = (x: string) => (nivel > 4 ? [x] : enLinea(x, nivel + 1));
  for (let m = re.exec(t); m; m = re.exec(t)) {
    const [todo, , codigo, alt, imagen, etiqueta, destino, fuerte1, fuerte2, cursiva1, cursiva2, url, escape] = m;
    if (m.index > desde) r.push(t.slice(desde, m.index));
    desde = m.index + todo.length;
    k++;
    if (codigo !== undefined) r.push(<code key={k}>{codigo}</code>);
    else if (imagen !== undefined) r.push(esWeb(imagen) ? <Imagen key={k} url={imagen} alt={alt ?? ''} /> : todo);
    else if (destino !== undefined) r.push(esWeb(destino) ? <Enlace key={k} url={destino}>{dentro(etiqueta!)}</Enlace> : todo);
    else if (fuerte1 !== undefined || fuerte2 !== undefined) r.push(<strong key={k}>{dentro((fuerte1 ?? fuerte2)!)}</strong>);
    else if (cursiva1 !== undefined || cursiva2 !== undefined) r.push(<em key={k}>{dentro((cursiva1 ?? cursiva2)!)}</em>);
    else if (url !== undefined) r.push(<Enlace key={k} url={url}>{url}</Enlace>);
    else r.push(escape);
  }
  if (desde < t.length) r.push(t.slice(desde));
  return r;
}

function Imagen({ url, alt }: { url: string; alt: string }) {
  const { t } = useTranslation();
  return <Enlace url={url}>{t('ia.markdown.imagen', { alt: alt || url })}</Enlace>;
}

const VALLA = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)/;
const TITULO = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const REGLA = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ELEMENTO = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const CITA = /^ {0,3}>\s?/;
const SEPARADOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const celdas = (l: string) => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replaceAll('\\|', '|'));
const esTabla = (l: string[], i: number) => l[i]!.includes('|') && i + 1 < l.length && l[i + 1]!.includes('-') && SEPARADOR.test(l[i + 1]!) && celdas(l[i]!).length === celdas(l[i + 1]!).length;
const empieza = (l: string[], i: number) => VALLA.test(l[i]!) || TITULO.test(l[i]!) || REGLA.test(l[i]!) || ELEMENTO.test(l[i]!) || CITA.test(l[i]!) || esTabla(l, i);

function bloques(l: string[], accion: PropsMarkdown['accionCodigo'], nivel = 0): ReactNode[] {
  const r: ReactNode[] = [];
  let i = 0;
  while (i < l.length) {
    const linea = l[i]!, k = i;
    let m: RegExpExecArray | null;
    if (!linea.trim()) i++;
    else if ((m = VALLA.exec(linea))) {
      const valla = m[1]!, sangria = linea.indexOf(valla), codigo: string[] = [];
      for (i++; i < l.length; i++) {
        const c = l[i]!.trim();
        if (c.startsWith(valla) && !c.replaceAll(valla[0]!, '')) { i++; break; }
        codigo.push(l[i]!.replace(new RegExp(`^ {0,${sangria}}`), ''));
      }
      r.push(<Codigo key={k} codigo={codigo.join('\n')} lenguaje={m[2] ?? ''} accion={accion} />);
    } else if ((m = TITULO.exec(linea))) {
      const H = `h${Math.min(6, m[1]!.length + 2)}` as 'h3';
      r.push(<H key={k}>{enLinea(m[2]!)}</H>); i++;
    } else if (REGLA.test(linea)) { r.push(<hr key={k} />); i++; }
    else if (CITA.test(linea) && nivel < 6) {
      const cita: string[] = [];
      while (i < l.length && CITA.test(l[i]!)) cita.push(l[i++]!.replace(CITA, ''));
      r.push(<blockquote key={k}>{bloques(cita, accion, nivel + 1)}</blockquote>);
    } else if ((m = ELEMENTO.exec(linea)) && nivel < 6) {
      const base = m[1]!.length, ordenada = /\d/.test(m[2]!), items: string[][] = [];
      while (i < l.length) {
        const e = ELEMENTO.exec(l[i]!);
        if (e && e[1]!.length <= base + 1) {
          if (e[1]!.length < base || /\d/.test(e[2]!) !== ordenada) break;
          items.push([e[3]!]); i++;
        } else if (l[i]!.trim() && /^\s/.test(l[i]!) && l[i]!.search(/\S/) > base) items.at(-1)!.push(l[i++]!.slice(base + 2));
        else if (!l[i]!.trim() && i + 1 < l.length && (l[i + 1]!.search(/\S/) > base || ELEMENTO.exec(l[i + 1]!)?.[1]!.length === base)) i++;
        else break;
      }
      const hijos = items.map((x, n) => <li key={n}>{enLinea(x[0]!)}{x.length > 1 && bloques(x.slice(1), accion, nivel + 1)}</li>);
      r.push(ordenada ? <ol key={k} start={Number.parseInt(m[2]!, 10)}>{hijos}</ol> : <ul key={k}>{hijos}</ul>);
    } else if (esTabla(l, i)) {
      const cabecera = celdas(linea), filas: string[][] = [];
      for (i += 2; i < l.length && l[i]!.includes('|') && l[i]!.trim(); i++) filas.push(celdas(l[i]!));
      r.push(
        <div key={k} className="tabla">
          <table>
            <thead><tr>{cabecera.map((c, n) => <th key={n}>{enLinea(c)}</th>)}</tr></thead>
            <tbody>{filas.map((f, j) => <tr key={j}>{cabecera.map((_, n) => <td key={n}>{enLinea(f[n] ?? '')}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else {
      const p = [linea];
      for (i++; i < l.length && l[i]!.trim() && !empieza(l, i); i++) p.push(l[i]!);
      r.push(<p key={k}>{enLinea(p.join('\n'))}</p>);
    }
  }
  return r;
}

function Codigo({ codigo, lenguaje, accion }: { codigo: string; lenguaje: string; accion: PropsMarkdown['accionCodigo'] }) {
  const { t } = useTranslation();
  const [copiado, setCopiado] = useState(false);
  // El editor solo está a la vista cuando la shell espera un comando.
  const libre = usarEspacio((e) => { const p = e.paneles[pestanaActual(e).activo] ?? INFO_INICIAL; return p.enPrompt && !p.alterna; });
  const insertar = () => {
    const editor = controladorActivo()?.editor;
    // Sin caracteres de control; se deja en el editor y decide el usuario si se ejecuta.
    editor?.insertar(codigo.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\n+$/, ''));
    editor?.enfocar();
  };
  return (
    <figure className="codigo">
      <figcaption>
        <span>{lenguaje}</span>
        <button type="button" onClick={() => { void window.ocr.copiar(codigo); setCopiado(true); setTimeout(() => setCopiado(false), 1200); }}>{copiado ? t('ia.markdown.copiado') : t('ia.markdown.copiar')}</button>
        <button type="button" disabled={!libre} onClick={insertar}>{t('ia.markdown.insertar')}</button>
        {accion?.(codigo, lenguaje)}
      </figcaption>
      <pre tabIndex={0}><code>{codigo}</code></pre>
    </figure>
  );
}
