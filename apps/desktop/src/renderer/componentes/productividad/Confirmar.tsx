import { useTranslation } from 'react-i18next';

/** Confirmación en línea de un borrado; el foco empieza en la opción que no destruye. */
export function Confirmar({ pregunta, si, no }: { pregunta: string; si(): void; no(): void }) {
  const { t } = useTranslation();
  return (
    <div className="confirmar" role="alertdialog" aria-label={pregunta} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); no(); } }}>
      <span>{pregunta}</span>
      <button autoFocus onClick={no}>{t('workflow.cancelar')}</button>
      <button className="peligro" onClick={si}>{t('workflow.confirmarBorrar')}</button>
    </div>
  );
}
