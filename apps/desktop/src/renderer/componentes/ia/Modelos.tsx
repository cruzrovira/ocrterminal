import type { ProveedorId } from '@ocr/contracts';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../../estado/ajustes.ts';
import { cargarModelos, modeloElegido, proveedorElegido, usarIa } from '../../estado/ia.ts';
import { Aviso } from './Aviso.tsx';

/** Proveedor y modelo con los que se enviará. */
export function useEleccion() {
  const proveedores = usarIa((e) => e.proveedores), modelos = usarIa((e) => e.modelos);
  const guardado = usarAjustes((a) => a.proveedor), modeloGuardado = usarAjustes((a) => a.modelo);
  const proveedor = proveedorElegido(proveedores, guardado);
  const lista = modelos && modelos.de === proveedor?.id ? modelos.lista : [];
  return { proveedor, lista, modelo: modeloElegido(lista, modeloGuardado) };
}

export function Modelos() {
  const { t } = useTranslation();
  const proveedores = usarIa((e) => e.proveedores), modelos = usarIa((e) => e.modelos), enCurso = usarIa((e) => e.enCurso);
  const { proveedor, lista, modelo } = useEleccion();
  const [filtro, setFiltro] = useState('');
  useEffect(() => { setFiltro(''); if (proveedor) void cargarModelos(proveedor.id); }, [proveedor?.id]);
  if (!proveedor) return null;
  const q = filtro.trim().toLowerCase();
  const vistos = lista.filter((m) => m === modelo || `${m.id} ${m.nombre}`.toLowerCase().includes(q));
  const primero = lista.find((m) => `${m.id} ${m.nombre}`.toLowerCase().includes(q));
  return (
    <div className="ia-modelos">
      <select aria-label={t('ia.proveedor')} disabled={enCurso} value={proveedor.id} onChange={(e) => void window.ocr.ajustes.guardar({ proveedor: e.target.value as ProveedorId, modelo: null })}>
        {proveedores!.filter((p) => p.conectado).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
      </select>
      <select aria-label={t('ia.modelo')} disabled={enCurso || !lista.length} value={modelo?.id ?? ''} onChange={(e) => void window.ocr.ajustes.guardar({ proveedor: proveedor.id, modelo: e.target.value })}>
        {!lista.length && <option value="">{modelos ? t('ia.sinModelos') : t('ia.cargando')}</option>}
        {vistos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
      </select>
      {lista.length > 10 && (
        <input
          type="search" aria-label={t('ia.filtrar')} placeholder={t('ia.filtrar')} value={filtro} disabled={enCurso} onChange={(e) => setFiltro(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && filtro) { e.preventDefault(); e.stopPropagation(); setFiltro(''); }
            if (e.key === 'Enter' && primero) { void window.ocr.ajustes.guardar({ proveedor: proveedor.id, modelo: primero.id }); setFiltro(''); }
          }}
        />
      )}
      {modelos?.error && <Aviso {...modelos.error} />}
      {proveedor.id === 'chatgpt' && (
        <p className="ia-plan-chatgpt">{t('ia.chatgpt.usando')} · <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">{t('ia.chatgpt.uso')}</a></p>
      )}
    </div>
  );
}
