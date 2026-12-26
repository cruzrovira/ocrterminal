import type { Skill } from '@ocr/contracts';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { infoActiva } from '../../estado/espacio.ts';
import { detener, enviar, quitarAdjunto, usarIa } from '../../estado/ia.ts';
import { Modelos, useEleccion } from './Modelos.tsx';

/** Última petición de foco atendida: reabrir el panel por un permiso no mueve el teclado. */
let atendido = 0;

export function Compositor() {
  const { t } = useTranslation();
  const { borrador, adjuntos, enCurso, plan, foco } = usarIa();
  const { proveedor, modelo } = useEleccion();
  const caja = useRef<HTMLTextAreaElement>(null);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [elegida, setElegida] = useState(0);
  const [cerradas, setCerradas] = useState(false);
  const poner = (b: string) => usarIa.setState({ borrador: b });

  useEffect(() => { if (foco !== atendido) { atendido = foco; caja.current?.focus(); } }, [foco]);
  const prefijo = /^\/([\w-]*)$/.exec(borrador)?.[1];
  const buscando = prefijo !== undefined;
  useEffect(() => {
    if (!buscando) return setCerradas(false);
    void window.ocr.ia.skills(infoActiva().cwd).then(setSkills, () => setSkills([]));
  }, [buscando]);
  const sugeridas = buscando && !cerradas ? skills.filter((s) => s.nombre.toLowerCase().startsWith(prefijo.toLowerCase())) : [];
  const actual = Math.min(elegida, sugeridas.length - 1);

  const mandar = () => { if (proveedor && modelo) void enviar(borrador, proveedor.id, modelo.id); };
  const completar = (s: Skill) => { poner(`/${s.nombre} `); setElegida(0); caja.current?.focus(); };
  const teclas = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (sugeridas.length) {
      const paso = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (paso) { e.preventDefault(); return setElegida((actual + paso + sugeridas.length) % sugeridas.length); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return setCerradas(true); }
      // Con el nombre ya completo, Intro envía.
      if ((e.key === 'Tab' && !e.shiftKey) || (e.key === 'Enter' && !e.shiftKey && sugeridas[actual]!.nombre !== prefijo)) { e.preventDefault(); return completar(sugeridas[actual]!); }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); mandar(); }
  };

  return (
    <div className="ia-compositor">
      {adjuntos.length > 0 && (
        <ul className="ia-adjuntos" aria-label={t('ia.adjuntos')}>
          {adjuntos.map((a, i) => (
            <li key={i}><span title={a.titulo}>{a.titulo}</span><button type="button" aria-label={t('ia.quitarAdjunto', { titulo: a.titulo })} onClick={() => { quitarAdjunto(i); caja.current?.focus(); }}>✕</button></li>
          ))}
        </ul>
      )}
      {sugeridas.length > 0 && (
        <ul className="ia-skills" role="listbox" id="ia-skills" aria-label={t('ia.skills')}>
          {sugeridas.map((s, i) => (
            <li key={s.nombre} id={`ia-skill-${i}`} role="option" aria-selected={i === actual} onMouseDown={(e) => { e.preventDefault(); completar(s); }}>
              <strong>/{s.nombre}</strong> <span>{s.descripcion}</span>
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={caja} rows={2} value={borrador} aria-label={t('ia.mensaje')} placeholder={t('ia.ayuda')}
        aria-autocomplete="list" aria-controls={sugeridas.length ? 'ia-skills' : undefined} aria-activedescendant={sugeridas.length ? `ia-skill-${actual}` : undefined}
        onChange={(e) => { poner(e.target.value); setElegida(0); }} onKeyDown={teclas}
      />
      <div className="ia-envio">
        <div className="ia-modo" role="group" aria-label={t('ia.modo.titulo')}>
          <button type="button" aria-pressed={!plan} onClick={() => usarIa.setState({ plan: false })}>{t('ia.modo.normal')}</button>
          <button type="button" aria-pressed={plan} title={t('ia.modo.ayudaPlan')} onClick={() => usarIa.setState({ plan: true })}>{t('ia.modo.plan')}</button>
        </div>
        {enCurso
          ? <button key="detener" type="button" onClick={() => { detener(); caja.current?.focus(); }}>{t('ia.detener')}</button>
          : <button key="enviar" type="button" className="principal" disabled={!modelo || (!borrador.trim() && !adjuntos.length)} onClick={() => { mandar(); caja.current?.focus(); }}>{t('ia.enviar')}</button>}
      </div>
      <Modelos />
    </div>
  );
}
