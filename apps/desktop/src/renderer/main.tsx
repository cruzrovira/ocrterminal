import { crearTraductor } from '@ocr/i18n';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import '@xterm/xterm/css/xterm.css';
import './estilos.css';
import { App } from './App.tsx';
import { usarAjustes } from './estado/ajustes.ts';
import { guardarAlCambiar, irAPanel, restaurarEspacio } from './estado/espacio.ts';
import { aplicarTema, temaDe } from './estado/temas.ts';

const inicial = await window.ocr.ajustes.leer();
const traductor = crearTraductor(inicial.idioma);
const aplicar = (a: typeof inicial) => {
  usarAjustes.setState(a);
  document.documentElement.lang = a.idioma;
  aplicarTema(temaDe(a.tema), document.documentElement);
  document.documentElement.style.setProperty('--fuente', a.fuente);
  document.documentElement.style.setProperty('--tamano', `${a.tamanoFuente}px`);
  document.documentElement.style.setProperty('--opacidad', String(a.opacidad / 100));
  if (traductor.language !== a.idioma) void traductor.changeLanguage(a.idioma);
};
aplicar(inicial);
window.ocr.ajustes.alCambiar(aplicar);
const guardado = await window.ocr.espacio.leer();
if (guardado) restaurarEspacio(guardado);
guardarAlCambiar((f) => usarAjustes.subscribe((a, antes) => { if (a.restaurarPestanas && !antes.restaurarPestanas) f(); }));
window.ocr.avisos.alPulsar(irAPanel);
createRoot(document.getElementById('raiz')!).render(<I18nextProvider i18n={traductor}><App /></I18nextProvider>);
