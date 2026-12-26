import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Ajustes } from './componentes/Ajustes.tsx';
import { Terminal } from './componentes/Terminal.tsx';

export function App() {
  const { t } = useTranslation();
  const [ajustes, setAjustes] = useState(false);
  return (
    <>
      <header className="barra">
        <strong>ocrterminal</strong>
        <span className="controles">
          <button aria-label={t('ajustes.abrir')} aria-expanded={ajustes} onClick={() => setAjustes(!ajustes)}>⚙</button>
          <button aria-label={t('ventana.minimizar')} onClick={() => window.ocr.ventana('minimizar')}>–</button>
          <button aria-label={t('ventana.maximizar')} onClick={() => window.ocr.ventana('maximizar')}>□</button>
          <button aria-label={t('ventana.cerrar')} onClick={() => window.ocr.ventana('cerrar')}>✕</button>
        </span>
      </header>
      <main><Terminal />{ajustes && <Ajustes />}</main>
    </>
  );
}
