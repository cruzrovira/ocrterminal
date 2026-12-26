import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Ajustes } from './componentes/Ajustes.tsx';
import { Espacio } from './componentes/Espacio.tsx';
import { Pestanas } from './componentes/Pestanas.tsx';
import { escucharAtajos } from './estado/acciones.ts';
import { usarEspacio } from './estado/espacio.ts';

export function App() {
  const { t } = useTranslation();
  const ajustes = usarEspacio((e) => e.ajustesAbiertos);
  useEffect(escucharAtajos, []);
  return (
    <>
      <header className="barra">
        <Pestanas />
        <span className="controles">
          <button aria-label={t('ajustes.abrir')} aria-expanded={ajustes} onClick={() => usarEspacio.setState({ ajustesAbiertos: !ajustes })}>⚙</button>
          <button aria-label={t('ventana.minimizar')} onClick={() => window.ocr.ventana('minimizar')}>–</button>
          <button aria-label={t('ventana.maximizar')} onClick={() => window.ocr.ventana('maximizar')}>□</button>
          <button aria-label={t('ventana.cerrar')} onClick={() => window.ocr.ventana('cerrar')}>✕</button>
        </span>
      </header>
      <main><Espacio />{ajustes && <Ajustes />}</main>
    </>
  );
}
