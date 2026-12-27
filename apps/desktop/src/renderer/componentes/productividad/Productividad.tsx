import { PanelLateral } from '../PanelLateral.tsx';
import { useTranslation } from 'react-i18next';
import '../../estilos-productividad.css';
import { pestanaActual, usarEspacio } from '../../estado/espacio.ts';
import { cerrarLado, descartarPendiente, usarProductividad } from '../../estado/productividad.ts';
import { Notebooks } from './Notebooks.tsx';
import { Paleta } from './Paleta.tsx';
import { Workflows } from './Workflows.tsx';

export function Productividad() {
  const { t } = useTranslation();
  const lado = usarProductividad((e) => e.lado), paleta = usarProductividad((e) => e.paleta);
  const panel = usarEspacio((e) => pestanaActual(e).activo);
  const pendiente = usarProductividad((e) => e.pendientes[panel]);
  return (
    <>
      {lado && (
        <PanelLateral nombre="lado" className="lado" aria-label={t(`${lado === 'workflows' ? 'workflow' : 'notebook'}.titulo`)} onKeyDown={(e) => { if (e.key === 'Escape') cerrarLado(); }}>
          <header>
            <h2>{t(`${lado === 'workflows' ? 'workflow' : 'notebook'}.titulo`)}</h2>
            <button aria-label={t('paleta.cerrarPanel')} title={t('paleta.cerrarPanel')} onClick={cerrarLado}>✕</button>
          </header>
          {lado === 'workflows' ? <Workflows /> : <Notebooks />}
        </PanelLateral>
      )}
      {pendiente !== undefined && (
        <div className="pendiente" role="status">
          <span>{t('paleta.pendiente')}</span>
          <button onClick={() => void window.ocr.copiar(pendiente)}>{t('paleta.copiar')}</button>
          <button onClick={() => descartarPendiente(panel)}>{t('paleta.descartar')}</button>
        </div>
      )}
      {paleta && <Paleta />}
    </>
  );
}
