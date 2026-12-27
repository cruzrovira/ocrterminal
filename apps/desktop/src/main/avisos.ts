import { duracionLarga, type ComandoTerminado } from '@ocr/contracts';
import type { TFunction } from 'i18next';

/** Texto del aviso, o null si el comando no lo merece. */
export function textoAviso(c: ComandoTerminado, t: TFunction): { title: string; body: string } | null {
  if (!duracionLarga(c.ms)) return null;
  const s = Math.round(c.ms / 1000), linea = c.comando.split('\n')[0]!;
  const tiempo = s < 60 ? t('aviso.segundos', { s }) : s < 3600 ? t('aviso.minutos', { m: Math.floor(s / 60), s: s % 60 }) : t('aviso.horas', { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
  return {
    title: c.codigo === 0 ? t('aviso.correcto') : t('aviso.error', { codigo: c.codigo }),
    body: `${linea.length > 120 ? `${linea.slice(0, 119)}…` : linea}\n${tiempo}`,
  };
}
