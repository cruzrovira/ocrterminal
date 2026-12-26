import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { controladores } from '../estado/controlador.ts';
import { INFO_INICIAL, usarEspacio, type Marco } from '../estado/espacio.ts';
import { guardarComoWorkflow } from '../estado/productividad.ts';

export function Bloques({ panel }: { panel: number }) {
  const { marcos, seleccionado, resaltado, enPrompt } = usarEspacio((e) => e.paneles[panel] ?? INFO_INICIAL);
  return (
    <div className="marcos">
      {marcos.map((m) => <BloqueMarco key={m.b.id} panel={panel} {...m} elegido={m.b.id === seleccionado} conAcciones={m.b.id === seleccionado || m.b.id === resaltado} enPrompt={enPrompt} />)}
    </div>
  );
}

function BloqueMarco({ panel, b, arriba, alto, elegido, conAcciones, enPrompt }: Marco & { panel: number; elegido: boolean; conAcciones: boolean; enPrompt: boolean }) {
  const { t } = useTranslation();
  const [copiado, setCopiado] = useState<string | null>(null);
  const estado = b.codigo === null ? t('bloque.enCurso') : b.codigo === 0 ? t('bloque.correcto') : t('bloque.error', { codigo: b.codigo });
  const boton = (accion: 'comando' | 'salida' | 'repetir', texto: string) => (
    <button
      disabled={accion === 'repetir' && !enPrompt}
      onClick={() => {
        controladores.get(panel)?.accionBloque(accion, b);
        if (accion !== 'repetir') { setCopiado(accion); setTimeout(() => setCopiado(null), 1200); }
      }}
    >{copiado === accion ? t('bloque.copiado') : texto}</button>
  );
  return (
    <article
      className={`bloque ${b.codigo === null ? '' : b.codigo === 0 ? 'bien' : 'mal'}${elegido ? ' elegido' : ''}`}
      style={{ top: arriba, height: alto }} aria-label={`${b.comando}: ${estado}`} aria-current={elegido || undefined}
    >
      {b.codigo !== null && (
        // Si el bloque empieza por encima de la vista, las acciones se quedan a la vista.
        <div className="acciones-bloque" style={{ top: Math.max(0, -arriba) + 1 }} title={b.truncado ? t('bloque.truncado') : estado}>
          <span>{(b.ms / 1000).toFixed(1)} s</span>
          {conAcciones && <>{boton('comando', t('bloque.copiarComando'))}{boton('salida', t('bloque.copiar'))}{boton('repetir', t('bloque.repetir'))}<button onClick={() => controladores.get(panel)?.accionBloque('adjuntar', b)}>{t('ia.preguntar')}</button><button onClick={() => guardarComoWorkflow(b.comando)}>{t('workflow.guardarComo')}</button></>}
        </div>
      )}
    </article>
  );
}
