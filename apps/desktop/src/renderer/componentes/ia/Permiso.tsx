import type { SolicitudPermiso } from '@ocr/contracts';
import { useTranslation } from 'react-i18next';
import { responderPermiso } from '../../estado/ia.ts';

/** Deja a la vista los caracteres invisibles o que invierten el orden del texto. */
const visible = (t: string) => t.replace(/[\x00-\x08\x0b-\x1f\x7f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

interface Linea { clase: 'mas' | 'menos' | 'igual' | 'salto'; antes?: number; despues?: number; signo: string; texto: string }
export function lineasDiff(diff: string): Linea[] {
  let antes = 0, despues = 0;
  return diff.split('\n').flatMap((l, i): Linea[] => {
    if (i < 2 && /^(---|\+\+\+) /.test(l)) return [];
    const trozo = /^@@ -(\d+),\d+ \+(\d+),\d+ @@/.exec(l);
    if (trozo) { antes = Number(trozo[1]); despues = Number(trozo[2]); return [{ clase: 'salto', signo: '', texto: l }]; }
    if (l.startsWith('+')) return [{ clase: 'mas', despues: despues++, signo: '+', texto: l.slice(1) }];
    if (l.startsWith('-')) return [{ clase: 'menos', antes: antes++, signo: '-', texto: l.slice(1) }];
    if (l.startsWith(' ')) return [{ clase: 'igual', antes: antes++, despues: despues++, signo: ' ', texto: l.slice(1) }];
    return [{ clase: 'salto', signo: '', texto: l }];
  });
}

/** El foco no se mueve aquí: un Intro que ya estaba en camino no puede aprobar nada. */
export function Permiso({ solicitud }: { solicitud: SolicitudPermiso }) {
  const { t } = useTranslation();
  const { titulo, comando, diff, ruta, accion, fuera, unico } = solicitud;
  return (
    <section className="ia-permiso" aria-label={t('ia.permiso.titulo')}>
      {/* Antes de calcular un cambio se pide permiso para leer el archivo. */}
      <h3>{t(`ia.permiso.accion.${solicitud.id.endsWith(':leer') ? 'previa' : accion}`)}</h3>
      {comando === undefined && <p>{visible(titulo)}</p>}
      {ruta && <p className="ia-ruta">{visible(ruta)}</p>}
      {fuera && <p className="ia-fuera" role="alert">⚠ {t('ia.permiso.fuera')}</p>}
      {comando !== undefined && <pre className="ia-comando" tabIndex={0} aria-label={t('ia.permiso.comando')}>{visible(comando)}</pre>}
      {diff !== undefined && (
        <div className="ia-diff" tabIndex={0} role="region" aria-label={t('ia.permiso.diff')}>
          {lineasDiff(diff).map((l, i) => (
            <div key={i} className={l.clase}>
              <span className="n">{l.antes}</span><span className="n">{l.despues}</span><span className="s">{l.signo}</span><code>{visible(l.texto)}</code>
            </div>
          ))}
        </div>
      )}
      <div className="ia-botones">
        <button type="button" className="principal" onClick={() => responderPermiso('permitir')}>{t('ia.permiso.permitir')}</button>
        {!unico && <button type="button" onClick={() => responderPermiso('permitirSesion')}>{t('ia.permiso.sesion')}</button>}
        <button type="button" onClick={() => responderPermiso('denegar')}>{t('ia.permiso.denegar')}</button>
      </div>
    </section>
  );
}
