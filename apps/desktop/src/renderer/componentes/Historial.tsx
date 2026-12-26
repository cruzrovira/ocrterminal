import type { EntradaHistorial } from '@ocr/contracts';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { controladores } from '../estado/controlador.ts';
import { actualizarPanel } from '../estado/espacio.ts';

/** Buscador del historial: Intro lleva el comando al editor, sin ejecutarlo. */
export function Historial({ panel }: { panel: number }) {
  const { t } = useTranslation();
  const [texto, setTexto] = useState(() => controladores.get(panel)!.editor.texto());
  const [entradas, setEntradas] = useState<EntradaHistorial[]>([]);
  const [elegida, setElegida] = useState(0);

  useEffect(() => {
    let vigente = true;
    void window.ocr.historial.buscar(texto, 50).then((r) => { if (vigente) { setEntradas(r); setElegida(0); } });
    return () => { vigente = false; };
  }, [texto]);
  useEffect(() => { document.getElementById(`historial-${panel}-${elegida}`)?.scrollIntoView({ block: 'nearest' }); }, [elegida, panel]);

  const cerrar = (comando?: string) => {
    const c = controladores.get(panel)!;
    actualizarPanel(panel, { historial: false });
    if (comando !== undefined) c.editor.poner(comando);
    c.editor.enfocar();
  };
  const teclas: Record<string, () => void> = {
    ArrowUp: () => setElegida(Math.max(0, elegida - 1)),
    ArrowDown: () => setElegida(Math.min(entradas.length - 1, elegida + 1)),
    Enter: () => cerrar(entradas[elegida]?.comando),
    Escape: () => cerrar(),
  };

  return (
    <div className="flotante historial" role="dialog" aria-label={t('historial.titulo')}>
      <input
        autoFocus role="combobox" aria-expanded aria-controls={`historial-${panel}`} aria-activedescendant={entradas.length ? `historial-${panel}-${elegida}` : undefined}
        aria-label={t('historial.titulo')} placeholder={t('historial.titulo')} value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => { const f = teclas[e.key]; if (f) { e.preventDefault(); f(); } }}
      />
      <ul role="listbox" id={`historial-${panel}`}>
        {entradas.map((h, i) => (
          <li key={h.id} id={`historial-${panel}-${i}`} role="option" aria-selected={i === elegida} onMouseDown={(e) => { e.preventDefault(); cerrar(h.comando); }}>{h.comando}</li>
        ))}
      </ul>
      {!entradas.length && <p>{t('historial.vacio')}</p>}
    </div>
  );
}
