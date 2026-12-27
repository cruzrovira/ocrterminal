import type { Sugerencia } from '@ocr/contracts';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Controlador, controladores } from '../estado/controlador.ts';
import type { Caja } from '../estado/disposicion.ts';
import { activarPanel, actualizarPanel, cerrarPanel, INFO_INICIAL, nombreCarpeta, usarEspacio } from '../estado/espacio.ts';
import { Bloques } from './Bloques.tsx';
import { Busqueda } from './Busqueda.tsx';
import { Historial } from './Historial.tsx';

const TIPOS: Sugerencia['tipo'][] = ['comando', 'subcomando', 'archivo', 'carpeta', 'rama', 'script', 'opcion'];
const pc = (n: number) => `${n * 100}%`;

export function Panel({ id, caja, activo, varios }: { id: number; caja: Caja; activo: boolean; varios: boolean }) {
  const { t, i18n } = useTranslation();
  const info = usarEspacio((e) => e.paneles[id] ?? INFO_INICIAL);
  const zona = useRef<HTMLDivElement>(null), lienzo = useRef<HTMLDivElement>(null), editor = useRef<HTMLDivElement>(null);
  const control = () => controladores.get(id);

  useEffect(() => {
    const c = new Controlador(id, usarEspacio.getState().origenes[id] ?? {}, { zona: zona.current!, lienzo: lienzo.current!, editor: editor.current! });
    return () => c.destruir();
  }, [id]);
  useEffect(() => { control()?.editor.rotular(t('editor.etiqueta'), t('editor.ayuda'), t('completar.lista'), Object.fromEntries(TIPOS.map((x) => [x, t(`completar.tipo.${x}`)])) as Record<Sugerencia['tipo'], string>); }, [id, i18n.language]);
  // Al cambiar de pestaña o de panel, el teclado sigue al que queda activo.
  useEffect(() => { if (activo && !zona.current!.parentElement!.contains(document.activeElement)) control()?.enfocar(); }, [activo]);

  return (
    <div
      className={`panel-terminal${activo && varios ? ' activo' : ''}${info.alterna ? ' alterna' : ''}`}
      style={{ left: pc(caja.x), top: pc(caja.y), width: pc(caja.ancho), height: pc(caja.alto) }}
      role="group" aria-label={t('panel.nombre', { nombre: info.shell })} aria-current={activo || undefined}
      onFocusCapture={() => activarPanel(id)} onPointerDownCapture={() => activarPanel(id)}
    >
      <div
        ref={zona} className="zona"
        onMouseMove={(e) => { const b = control()?.bloqueEn(e.clientY) ?? null; if (b !== info.resaltado) actualizarPanel(id, { resaltado: b }); }}
        onClick={(e) => { const c = control(); if (c && !(e.target as Element).closest('button') && !c.term.hasSelection()) c.seleccionar(c.bloqueEn(e.clientY)); }}
      >
        <div className="desplazable">
          <div ref={lienzo} className="lienzo" />
          <Bloques panel={id} />
        </div>
      </div>
      <div className="hueco-editor"><div ref={editor} className="editor oculto">
        {/* CodeMirror se añade debajo; esta fila está siempre para que React no toque lo que no es suyo. */}
        <div className="carpeta">
          {info.cwd && (
            <span title={info.cwd} role="img" aria-label={t('editor.carpeta', { ruta: info.cwd })}>
              <svg viewBox="0 0 16 16" aria-hidden><path d="M1.75 4.25c0-.83.67-1.5 1.5-1.5h2.9l1.6 1.75h5c.83 0 1.5.67 1.5 1.5v5.75c0 .83-.67 1.5-1.5 1.5h-9.5c-.83 0-1.5-.67-1.5-1.5z" /></svg>
              <span>{nombreCarpeta(info.cwd)}</span>
            </span>
          )}
        </div>
      </div></div>
      {info.buscando && <Busqueda panel={id} />}
      {info.historial && <Historial panel={id} />}
      {info.fin !== null && <p role="status" className="aviso">{info.fin === 'sinShell' ? t('terminal.sinShell') : t('terminal.terminada', { codigo: info.fin })}</p>}
      {varios && <button className="cerrar-panel" aria-label={t('panel.cerrar')} title={t('panel.cerrar')} onClick={() => cerrarPanel(id)}>✕</button>}
    </div>
  );
}
