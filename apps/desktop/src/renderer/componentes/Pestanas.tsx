import type { Shell } from '@ocr/contracts';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { abrirPestana, cerrarPestana, elegirPestana, rotarPestana, tituloDe, usarEspacio } from '../estado/espacio.ts';

export function Pestanas() {
  const { t } = useTranslation();
  const { pestanas, actual, paneles } = usarEspacio();
  const lista = useRef<HTMLDivElement>(null);
  const flechas = (e: KeyboardEvent) => {
    const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!paso) return;
    e.preventDefault(); rotarPestana(paso);
    requestAnimationFrame(() => lista.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  };
  return (
    <nav className="pestanas">
      <div ref={lista} role="tablist" aria-label={t('pestana.lista')}>
        {pestanas.map((p) => {
          const titulo = tituloDe(paneles[p.activo]) || t('pestana.sinTitulo'), elegida = p.id === actual;
          return (
            <span key={p.id} className={`pestana${elegida ? ' elegida' : ''}`} role="presentation">
              <button id={`pestana-${p.id}`} role="tab" aria-selected={elegida} aria-controls={`vista-${p.id}`} tabIndex={elegida ? 0 : -1} title={titulo} onClick={() => elegirPestana(p.id)} onKeyDown={flechas}>{titulo}</button>
              {pestanas.length > 1 && <button className="cerrar-pestana" aria-label={t('pestana.cerrar', { titulo })} onClick={() => cerrarPestana(p.id)}>✕</button>}
            </span>
          );
        })}
      </div>
      <button className="nueva" aria-label={t('accion.pestanaNueva')} title={`${t('accion.pestanaNueva')} (Ctrl+Shift+T)`} onClick={() => abrirPestana()}>+</button>
      <MenuShells />
    </nav>
  );
}

function MenuShells() {
  const { t } = useTranslation();
  const [shells, setShells] = useState<Shell[] | null>(null);
  const boton = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const cerrar = () => { setShells(null); boton.current?.focus(); };
  useEffect(() => { menu.current?.querySelector<HTMLElement>('button')?.focus(); }, [shells]);
  const teclas = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return cerrar();
    const paso = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!paso) return;
    e.preventDefault();
    const items = [...menu.current!.querySelectorAll<HTMLElement>('button')];
    items[(items.indexOf(document.activeElement as HTMLElement) + paso + items.length) % items.length]?.focus();
  };
  return (
    <span className="menu-shells" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setShells(null); }}>
      <button ref={boton} aria-label={t('pestana.elegirShell')} title={t('pestana.elegirShell')} aria-haspopup="menu" aria-expanded={!!shells} onClick={() => shells ? cerrar() : void window.ocr.terminal.shells().then(setShells)}>▾</button>
      {shells && (
        <div ref={menu} className="flotante" role="menu" onKeyDown={teclas}>
          {shells.map((s) => <button key={s.id} role="menuitem" onClick={() => { setShells(null); abrirPestana({ shellId: s.id }); }}>{s.nombre}</button>)}
        </div>
      )}
    </span>
  );
}
