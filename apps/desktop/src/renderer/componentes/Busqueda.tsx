import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../estado/ajustes.ts';
import { controladores } from '../estado/controlador.ts';
import { actualizarPanel } from '../estado/espacio.ts';
import { temaDe } from '../estado/temas.ts';

export function Busqueda({ panel }: { panel: number }) {
  const { t } = useTranslation();
  const [texto, setTexto] = useState('');
  const [resultado, setResultado] = useState({ resultIndex: -1, resultCount: 0 });
  const tema = temaDe(usarAjustes((a) => a.tema));
  const control = controladores.get(panel)!;
  const decorations = { matchBackground: tema.oscuro ? '#6b5a1f' : '#ffe08a', activeMatchBackground: tema.oscuro ? '#b58900' : '#ffb000', matchOverviewRuler: '#b58900', activeMatchColorOverviewRuler: '#ffb000' };
  const buscar = (q: string, atras = false, incremental = false) => {
    if (!q) return control.busqueda.clearDecorations();
    if (atras) control.busqueda.findPrevious(q, { decorations }); else control.busqueda.findNext(q, { decorations, incremental });
  };
  const cerrar = () => { control.busqueda.clearDecorations(); actualizarPanel(panel, { buscando: false }); control.term.clearSelection(); control.term.focus(); };
  useEffect(() => { const s = control.busqueda.onDidChangeResults(setResultado); return () => s.dispose(); }, [control]);

  return (
    <div className="flotante busqueda" role="search">
      <input
        autoFocus aria-label={t('busqueda.etiqueta')} placeholder={t('busqueda.etiqueta')} value={texto}
        onChange={(e) => { setTexto(e.target.value); buscar(e.target.value, false, true); }}
        onKeyDown={(e) => { if (e.key === 'Enter') buscar(texto, e.shiftKey); else if (e.key === 'Escape') cerrar(); }}
      />
      <span role="status">{texto && (resultado.resultCount ? `${resultado.resultIndex + 1}/${resultado.resultCount}` : t('busqueda.nada'))}</span>
      <button aria-label={t('busqueda.anterior')} title={t('busqueda.anterior')} onClick={() => buscar(texto, true)}>↑</button>
      <button aria-label={t('busqueda.siguiente')} title={t('busqueda.siguiente')} onClick={() => buscar(texto)}>↓</button>
      <button aria-label={t('busqueda.cerrar')} title={t('busqueda.cerrar')} onClick={cerrar}>✕</button>
    </div>
  );
}
