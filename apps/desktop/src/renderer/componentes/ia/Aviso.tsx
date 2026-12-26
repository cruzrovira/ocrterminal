import type { CodigoErrorIa } from '@ocr/contracts';
import { useTranslation } from 'react-i18next';

/** Error traducido por su código; el mensaje original queda como detalle. */
export function Aviso({ codigo, mensaje }: { codigo: CodigoErrorIa; mensaje: string }) {
  const { t } = useTranslation();
  return (
    <div className="ia-error" role="alert">
      <p>{t(`ia.error.${codigo}`, { defaultValue: t('ia.error.otro') })}</p>
      <details><summary>{t('ia.error.detalle')}</summary><p>{mensaje}</p></details>
    </div>
  );
}
