import { useEffect, useState, type KeyboardEvent } from 'react';
import { PanelLateral } from '../PanelLateral.tsx';
import { useTranslation } from 'react-i18next';
import { controladorActivo } from '../../estado/controlador.ts';
import { abrirAjustesIa, abrirConversacion, borrarConversacion, cargarProveedores, cerrarPanelIa, detener, enviar, nuevaConversacion, usarIa, verConversaciones } from '../../estado/ia.ts';
import { Compositor } from './Compositor.tsx';
import { Cuentas } from './Cuentas.tsx';
import { Mensajes } from './Mensajes.tsx';
import { useEleccion } from './Modelos.tsx';
import { Permiso } from './Permiso.tsx';

const cerrar = () => { cerrarPanelIa(); requestAnimationFrame(() => controladorActivo()?.enfocar()); };

export function PanelIa() {
  const { t } = useTranslation();
  const { lista, enCurso, permiso, planListo, anuncio, proveedores, elementos } = usarIa();
  const { proveedor, modelo } = useEleccion();
  useEffect(() => { void cargarProveedores(); }, []);
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    e.preventDefault();
    if (usarIa.getState().enCurso) detener(); else cerrar();
  };
  return (
    <PanelLateral nombre="agente" className="agente" aria-label={t('ia.titulo')} onKeyDown={teclas}>
      <div className="ia-cabecera">
        <h2>{t('ia.titulo')}</h2>
        <button type="button" disabled={enCurso} onClick={nuevaConversacion}>{t('ia.nueva')}</button>
        <button type="button" aria-expanded={!!lista} onClick={() => void verConversaciones()}>{t('ia.conversaciones')}</button>
        <button type="button" aria-label={t('ia.cerrar')} title={t('ia.cerrar')} onClick={cerrar}>✕</button>
      </div>
      {lista ? <Conversaciones /> : (
        <Mensajes>
          {proveedores && !proveedor && (
            <div className="ia-vacio">
              <p>{t('ia.sinProveedor')}</p>
              <Cuentas />
              <p>{t('ia.otrasFormas')}</p>
              <button type="button" onClick={abrirAjustesIa}>{t('ia.abrirAjustes')}</button>
            </div>
          )}
          {proveedor && !elementos.length && <p className="ia-vacio">{t('ia.vacio')}</p>}
          {planListo && (
            <button type="button" className="principal ia-ejecutar" disabled={!modelo} onClick={() => void enviar(t('ia.plan.mensaje'), proveedor!.id, modelo!.id, false)}>{t('ia.plan.ejecutar')}</button>
          )}
        </Mensajes>
      )}
      {permiso && <Permiso key={permiso.id} solicitud={permiso} />}
      <Compositor />
      <p className="solo-lector" role="status">{anuncio && t(anuncio.clave, { ...anuncio.datos })}</p>
    </PanelLateral>
  );
}

function Conversaciones() {
  const { t, i18n } = useTranslation();
  const lista = usarIa((e) => e.lista)!, actual = usarIa((e) => e.conversacionId), enCurso = usarIa((e) => e.enCurso);
  const [aBorrar, setABorrar] = useState<string | null>(null);
  const fecha = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short', timeStyle: 'short' });
  return (
    <ul className="ia-lista" aria-label={t('ia.conversaciones')}>
      {!lista.length && <li>{t('ia.sinConversaciones')}</li>}
      {lista.map((c) => (
        <li key={c.id}>
          <button type="button" className="abrir" disabled={enCurso} aria-current={c.id === actual || undefined} onClick={() => void abrirConversacion(c.id)}>
            <span>{c.titulo || t('ia.sinTitulo')}</span><small>{fecha.format(c.actualizada)}</small>
          </button>
          <button
            type="button" aria-label={t(aBorrar === c.id ? 'ia.confirmarBorrado' : 'ia.borrar', { titulo: c.titulo })}
            onBlur={() => setABorrar(null)} onClick={() => (aBorrar === c.id ? void borrarConversacion(c.id) : setABorrar(c.id))}
          >{aBorrar === c.id ? t('ia.confirmar') : '🗑'}</button>
        </li>
      ))}
    </ul>
  );
}
