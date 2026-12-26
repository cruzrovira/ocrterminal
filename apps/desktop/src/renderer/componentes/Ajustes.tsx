import { IDIOMAS, type Idioma } from '@ocr/contracts';
import { NOMBRES_IDIOMA } from '@ocr/i18n';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../estado/ajustes.ts';

export function Ajustes() {
  const { t } = useTranslation();
  const a = usarAjustes();
  const guardar = window.ocr.ajustes.guardar;
  return (
    <aside className="panel" aria-label={t('ajustes.titulo')}>
      <h2>{t('ajustes.titulo')}</h2>
      <label>{t('ajustes.idioma')}
        <select value={a.idioma} onChange={(e) => void guardar({ idioma: e.target.value as Idioma })}>
          {IDIOMAS.map((i) => <option key={i} value={i}>{NOMBRES_IDIOMA[i]}</option>)}
        </select>
      </label>
      <label>{t('ajustes.opacidad')}
        <input type="range" min={0} max={100} value={a.opacidad} onChange={(e) => void guardar({ opacidad: Number(e.target.value) })} />
      </label>
      <label>{t('ajustes.desenfoque')}
        <input type="checkbox" checked={a.desenfoque} onChange={(e) => void guardar({ desenfoque: e.target.checked })} />
      </label>
    </aside>
  );
}
