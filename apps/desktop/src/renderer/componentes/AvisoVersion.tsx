import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../estado/ajustes.ts';

/** Franja que avisa de una versión posterior. Solo enlaza a la descarga: no instala nada. */
export function AvisoVersion() {
  const { t } = useTranslation();
  const buscar = usarAjustes((a) => a.buscarVersiones), omitida = usarAjustes((a) => a.versionOmitida);
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!buscar) return;
    const mirar = () => void window.ocr.version.nueva().then(setVersion, console.error);
    mirar();
    // Para quien deja el programa abierto varios días.
    const cada = setInterval(mirar, 6 * 60 * 60 * 1000);
    return () => clearInterval(cada);
  }, [buscar]);
  if (!buscar || !version || version === omitida) return null;
  return (
    <div className="aviso-version" role="status">
      <span>{t('version.nueva', { version })}</span>
      <button className="principal" onClick={() => window.ocr.version.abrir()}>{t('version.descargar')}</button>
      <button onClick={() => void window.ocr.ajustes.guardar({ versionOmitida: version })}>{t('version.omitir')}</button>
    </div>
  );
}
