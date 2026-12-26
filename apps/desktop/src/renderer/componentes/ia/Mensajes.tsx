import type { Adjunto } from '@ocr/contracts';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { usarIa, type Elemento } from '../../estado/ia.ts';
import { Markdown } from '../Markdown.tsx';
import { Aviso } from './Aviso.tsx';

const Etiqueta = ({ adjunto }: { adjunto: Adjunto }) => (
  <details className="ia-adjunto"><summary>{adjunto.titulo}</summary><pre tabIndex={0}>{adjunto.contenido}</pre></details>
);

function Herramienta({ h, esperando }: { h: Extract<Elemento, { tipo: 'herramienta' }>; esperando: boolean }) {
  const { t } = useTranslation();
  const enCurso = usarIa((e) => e.enCurso);
  const estado = h.denegado ? 'denegado' : h.resultado !== null ? (h.error ? 'error' : 'bien') : esperando ? 'permiso' : enCurso ? 'enCurso' : 'sinResultado';
  const principal = h.entrada.comando ?? h.entrada.ruta ?? h.entrada.texto ?? h.entrada.nombre;
  return (
    <details className={`ia-herramienta ${estado}`}>
      <summary><strong>{h.nombre}</strong> {typeof principal === 'string' && <code>{principal}</code>} <span className="ia-estado">{t(`ia.herramienta.${estado}`)}</span></summary>
      <pre tabIndex={0} aria-label={t('ia.herramienta.entrada')}>{JSON.stringify(h.entrada, null, 2)}</pre>
      {h.resultado !== null && <pre tabIndex={0} aria-label={t('ia.herramienta.resultado')}>{h.resultado}</pre>}
    </details>
  );
}

export function Mensajes({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  const elementos = usarIa((e) => e.elementos), permiso = usarIa((e) => e.permiso), enCurso = usarIa((e) => e.enCurso), planListo = usarIa((e) => e.planListo);
  const caja = useRef<HTMLDivElement>(null), abajo = useRef(true), previo = useRef(0);
  // Sigue la respuesta mientras el usuario no haya subido a leer.
  useLayoutEffect(() => { if (elementos.at(-1)?.tipo === 'usuario') abajo.current = true; if (abajo.current) caja.current!.scrollTop = caja.current!.scrollHeight; }, [elementos, planListo]);
  // Una petición de permiso o la ventana cambian el alto disponible sin que haya mensajes nuevos.
  useEffect(() => {
    const o = new ResizeObserver(() => { if (abajo.current) caja.current!.scrollTop = caja.current!.scrollHeight; });
    o.observe(caja.current!);
    return () => o.disconnect();
  }, []);
  return (
    <div
      ref={caja} className="ia-mensajes" tabIndex={0} role="log" aria-live="off" aria-label={t('ia.mensajes')} aria-busy={enCurso}
      onScroll={(e) => { const c = e.currentTarget; 
        // El evento llega tarde: para entonces puede haber más texto o menos alto. Solo cuenta si el usuario ha subido.
        if (c.scrollHeight - c.scrollTop - c.clientHeight < 40) abajo.current = true; else if (c.scrollTop < previo.current) abajo.current = false;
        previo.current = c.scrollTop;
      }}
    >
      {elementos.map((x, i) => {
        if (x.tipo === 'usuario') {
          return (
            <article key={i} className="ia-usuario" aria-label={t('ia.tu')}>
              {x.adjuntos.map((a, n) => <Etiqueta key={n} adjunto={a} />)}
              <p>{x.texto}</p>
            </article>
          );
        }
        if (x.tipo === 'texto') return <article key={i} className="ia-respuesta" aria-label={t('ia.agente')}><Markdown texto={x.texto} /></article>;
        if (x.tipo === 'herramienta') return <Herramienta key={x.id} h={x} esperando={!!permiso && permiso.id.split(':')[0] === x.id} />;
        if (x.tipo === 'error') return <Aviso key={i} codigo={x.codigo} mensaje={x.mensaje} />;
        return <p key={i} className="ia-nota">{t(`ia.nota.${x.motivo}`)}</p>;
      })}
      {children}
    </div>
  );
}
