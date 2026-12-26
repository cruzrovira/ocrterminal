import { aBloque, Bloques, type BloqueVivo } from '@ocr/terminal/bloques';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as Xterm } from '@xterm/xterm';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../estado/ajustes.ts';

interface Marco { b: BloqueVivo; arriba: number; alto: number }

/** Posición en pantalla de los bloques visibles. */
function marcos(term: Xterm, bloques: Bloques): Marco[] {
  const buf = term.buffer.active;
  if (buf.type === 'alternate') return []; // vim y similares ocupan toda la pantalla
  const linea = (term.element?.querySelector('.xterm-screen')?.clientHeight ?? 0) / term.rows, r: Marco[] = [];
  for (const b of bloques.lista) {
    if (b.marcaFin?.isDisposed) continue;
    const ini = Math.max(0, b.marcaInicio?.line ?? 0);
    const fin = b.marcaFin ? b.marcaFin.line + (b.finX ? 1 : 0) : buf.baseY + term.rows;
    if (fin > buf.viewportY && ini < buf.viewportY + term.rows) r.push({ b, arriba: (ini - buf.viewportY) * linea, alto: (fin - ini) * linea });
  }
  return r;
}

export function Terminal() {
  const { t } = useTranslation();
  const caja = useRef<HTMLDivElement>(null);
  const [visibles, setVisibles] = useState<Marco[]>([]);
  const [fin, setFin] = useState<string | null>(null);
  const traducir = useRef(t); traducir.current = t;

  useEffect(() => {
    const { fuente, tamanoFuente } = usarAjustes.getState();
    const term = new Xterm({ allowTransparency: true, scrollback: 10000, fontFamily: fuente, fontSize: tamanoFuente, windowsPty: { backend: 'conpty', buildNumber: 26300 }, theme: { background: '#00000000', foreground: '#e6e8ec' } });
    const ajuste = new FitAddon();
    term.loadAddon(ajuste); term.open(caja.current!); ajuste.fit();
    let bloques: Bloques | undefined, id: string | undefined, vivo = true, cuadro = 0;
    const antes: [string, string][] = [];
    const pintar = () => { cuadro ||= requestAnimationFrame(() => { cuadro = 0; if (vivo && bloques) setVisibles(marcos(term, bloques)); }); };
    const recibir = (d: string) => term.write(d, () => { if (id) window.ocr.terminal.confirmar(id, d.length); });
    const quitar = [
      // Los primeros datos pueden llegar antes que la respuesta de crear().
      window.ocr.terminal.alRecibir((i, d) => { if (!id) antes.push([i, d]); else if (i === id) recibir(d); }),
      window.ocr.terminal.alTerminar((i, codigo) => { if (i === id) setFin(traducir.current('terminal.terminada', { codigo })); }),
    ];
    term.onRender(pintar); term.onScroll(pintar); term.buffer.onBufferChange(pintar);
    term.onData((d) => { if (id) window.ocr.terminal.escribir(id, d); });
    term.onResize(({ cols, rows }) => { if (id) window.ocr.terminal.redimensionar(id, cols, rows); });
    const observador = new ResizeObserver(() => ajuste.fit());
    observador.observe(caja.current!);
    void window.ocr.terminal.crear({ cols: term.cols, rows: term.rows }).then((s) => {
      if (!vivo) { window.ocr.terminal.cerrar(s.id); return; }
      id = s.id;
      bloques = new Bloques(term, s.secreto, { alCambiar: pintar, alTerminar: (b) => void window.ocr.historial.guardar(aBloque(b)) });
      for (const [i, d] of antes.splice(0)) if (i === id) recibir(d);
      window.ocr.terminal.redimensionar(id, term.cols, term.rows);
      term.focus();
    }, () => setFin(traducir.current('terminal.sinShell')));
    return () => { vivo = false; quitar.forEach((q) => q()); observador.disconnect(); cancelAnimationFrame(cuadro); if (id) window.ocr.terminal.cerrar(id); term.dispose(); };
  }, []);

  return (
    <section className="terminal">
      <div ref={caja} className="lienzo" />
      <div className="marcos">
        {visibles.map(({ b, arriba, alto }) => {
          const estado = b.codigo === null ? t('bloque.enCurso') : b.codigo === 0 ? t('bloque.correcto') : t('bloque.error', { codigo: b.codigo });
          return (
            <article key={b.id} className={`bloque ${b.codigo === null ? '' : b.codigo === 0 ? 'bien' : 'mal'}`} style={{ top: arriba, height: alto }} aria-label={`${b.comando}: ${estado}`}>
              {b.codigo !== null && <button onClick={() => void window.ocr.copiar(b.salida)} title={b.truncado ? t('bloque.truncado') : estado}>{t('bloque.copiar')} · {(b.ms / 1000).toFixed(1)} s</button>}
            </article>
          );
        })}
      </div>
      {fin && <p role="status" className="aviso">{fin}</p>}
    </section>
  );
}
