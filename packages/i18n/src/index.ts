import i18next, { type i18n } from 'i18next';
import type { Idioma } from '@ocr/contracts';
import es from './es.json' with { type: 'json' };
import en from './en.json' with { type: 'json' };

export const recursos = { es: { translation: es }, en: { translation: en } };
/** Los nombres de los idiomas no se traducen: cada uno se muestra en su propia lengua. */
export const NOMBRES_IDIOMA: Record<Idioma, string> = { es: 'Español', en: 'English' };

export function crearTraductor(idioma: Idioma): i18n {
  const t = i18next.createInstance();
  void t.init({ lng: idioma, fallbackLng: 'es', resources: recursos, initAsync: false, interpolation: { escapeValue: false } });
  return t;
}
