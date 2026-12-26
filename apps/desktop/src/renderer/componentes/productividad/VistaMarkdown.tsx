/** Renderizador mínimo y provisional: títulos, párrafos, listas y bloques de código, siempre como elementos React. */
import type { ReactNode } from 'react';

export function VistaMarkdown({ texto, accionCodigo }: { texto: string; accionCodigo?: (codigo: string, lenguaje: string) => ReactNode }) {
  const lineas = texto.split(/\r?\n/), bloques: ReactNode[] = [];
  const VALLA = /^\s{0,3}(```+|~~~+)\s*([^\s`]*)/, ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/, TITULO = /^(#{1,6})\s+(.*)$/;
  for (let i = 0; i < lineas.length;) {
    const linea = lineas[i]!, valla = VALLA.exec(linea), titulo = TITULO.exec(linea), item = ITEM.exec(linea), clave = i;
    if (valla) {
      const codigo: string[] = [];
      for (i++; i < lineas.length && !lineas[i]!.trim().startsWith(valla[1]!); i++) codigo.push(lineas[i]!);
      i++;
      const c = codigo.join('\n');
      bloques.push(<div key={clave} className="bloque-codigo"><pre tabIndex={0}><code>{c}</code></pre>{accionCodigo?.(c, valla[2]!)}</div>);
    } else if (titulo) {
      const H = `h${Math.min(6, titulo[1]!.length + 2)}` as 'h3';
      bloques.push(<H key={clave}>{titulo[2]}</H>);
      i++;
    } else if (item) {
      const items: string[] = [], Lista = /\d/.test(item[1]!) ? 'ol' : 'ul';
      for (let m; i < lineas.length && (m = ITEM.exec(lineas[i]!)); i++) items.push(m[2]!);
      bloques.push(<Lista key={clave}>{items.map((t, j) => <li key={j}>{t}</li>)}</Lista>);
    } else if (!linea.trim()) i++;
    else {
      const parrafo: string[] = [];
      for (; i < lineas.length && lineas[i]!.trim() && ![VALLA, ITEM, TITULO].some((r) => r.test(lineas[i]!)); i++) parrafo.push(lineas[i]!);
      bloques.push(<p key={clave}>{parrafo.join(' ')}</p>);
    }
  }
  return <div className="markdown">{bloques}</div>;
}
