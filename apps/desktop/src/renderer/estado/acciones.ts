/** Registro único de acciones de la interfaz: de aquí salen los atajos y, más adelante, la paleta de comandos. */
import { usarAjustes } from './ajustes.ts';
import { controladorActivo } from './controlador.ts';
import { abrirPanelIa, cerrarPanelIa, usarIa } from './ia.ts';
import { abrirPestana, actualizarPanel, cerrarPanel, cerrarPestana, dividirPanel, infoActiva, pestanaActual, rotarPanel, rotarPestana, usarEspacio } from './espacio.ts';
import { abrirNotebooks, abrirWorkflows, guardarComoWorkflow, usarProductividad } from './productividad.ts';

export interface Accion {
  id: string;
  /** Clave i18n del nombre visible. */
  titulo: string;
  atajo?: string;
  /** Otras combinaciones con el mismo efecto (cambian según la distribución del teclado). */
  tambien?: readonly string[];
  ejecutar(): void;
  /** Si devuelve false, la combinación de teclas sigue su camino hasta la shell. */
  disponible?(): boolean;
}

const enPrompt = () => infoActiva().enPrompt && !infoActiva().alterna;
const enTerminal = () => !!document.activeElement?.closest('.panel-terminal') && !document.activeElement.closest('.flotante');
const haySeleccion = () => infoActiva().seleccionado !== null;
const panelActivo = () => pestanaActual().activo;
/** Lo que se guardaría como workflow: el bloque seleccionado o lo escrito en el editor. */
const comandoActual = () => controladorActivo()?.comandoSeleccionado() ?? (controladorActivo()?.editor.texto().trim() || undefined);
const TAMANO = 14;
/** Cambia el tamaño de letra; 0 vuelve al inicial. */
const letra = (paso: number) => {
  const actual = usarAjustes.getState().tamanoFuente, nuevo = paso ? Math.min(32, Math.max(8, actual + paso)) : TAMANO;
  if (nuevo !== actual) void window.ocr.ajustes.guardar({ tamanoFuente: nuevo });
};
/** Cierra solo si ya se está en el panel; si no, lo abre y lleva allí el teclado. */
const alternarPanelIa = () => {
  if (!usarIa.getState().abierto || !document.activeElement?.closest('.agente')) return abrirPanelIa();
  cerrarPanelIa();
  requestAnimationFrame(() => controladorActivo()?.enfocar());
};

export const ACCIONES: readonly Accion[] = [
  { id: 'paleta', titulo: 'paleta.titulo', atajo: 'Ctrl+Shift+P', ejecutar: () => usarProductividad.setState({ paleta: true }) },
  { id: 'workflows', titulo: 'workflow.abrir', ejecutar: () => abrirWorkflows() },
  { id: 'workflow.guardar', titulo: 'workflow.guardarComo', disponible: () => !!comandoActual(), ejecutar: () => guardarComoWorkflow(comandoActual() ?? '') },
  { id: 'notebooks', titulo: 'notebook.abrir', ejecutar: () => abrirNotebooks() },
  { id: 'pestana.nueva', titulo: 'accion.pestanaNueva', atajo: 'Ctrl+Shift+T', ejecutar: () => abrirPestana() },
  { id: 'pestana.cerrar', titulo: 'accion.pestanaCerrar', ejecutar: () => cerrarPestana(pestanaActual().id) },
  { id: 'pestana.siguiente', titulo: 'accion.pestanaSiguiente', atajo: 'Ctrl+Tab', ejecutar: () => rotarPestana(1) },
  { id: 'pestana.anterior', titulo: 'accion.pestanaAnterior', atajo: 'Ctrl+Shift+Tab', ejecutar: () => rotarPestana(-1) },
  { id: 'panel.cerrar', titulo: 'accion.panelCerrar', atajo: 'Ctrl+Shift+W', ejecutar: () => cerrarPanel(panelActivo()) },
  { id: 'panel.derecha', titulo: 'accion.dividirDerecha', atajo: 'Ctrl+Shift+D', ejecutar: () => dividirPanel('fila') },
  { id: 'panel.abajo', titulo: 'accion.dividirAbajo', atajo: 'Ctrl+Shift+E', ejecutar: () => dividirPanel('columna') },
  { id: 'panel.siguiente', titulo: 'accion.panelSiguiente', atajo: 'Ctrl+Alt+ArrowRight', ejecutar: () => rotarPanel(1) },
  { id: 'panel.anterior', titulo: 'accion.panelAnterior', atajo: 'Ctrl+Alt+ArrowLeft', ejecutar: () => rotarPanel(-1) },
  { id: 'ajustes', titulo: 'accion.ajustes', atajo: 'Ctrl+,', ejecutar: () => usarEspacio.setState((e) => ({ ajustesAbiertos: !e.ajustesAbiertos })) },
  { id: 'buscar', titulo: 'accion.buscar', atajo: 'Ctrl+Shift+F', ejecutar: () => actualizarPanel(panelActivo(), { buscando: true }) },
  { id: 'limpiar', titulo: 'accion.limpiar', atajo: 'Ctrl+L', disponible: () => enPrompt() && enTerminal(), ejecutar: () => controladorActivo()?.limpiar() },
  { id: 'limpiar.todo', titulo: 'accion.limpiarTodo', atajo: 'Ctrl+Shift+K', disponible: () => enPrompt() && enTerminal(), ejecutar: () => controladorActivo()?.limpiar(true) },
  { id: 'letra.mayor', titulo: 'accion.letraMayor', atajo: 'Ctrl++', tambien: ['Ctrl+Shift++', 'Ctrl+='], ejecutar: () => letra(1) },
  { id: 'letra.menor', titulo: 'accion.letraMenor', atajo: 'Ctrl+-', ejecutar: () => letra(-1) },
  { id: 'letra.inicial', titulo: 'accion.letraInicial', atajo: 'Ctrl+0', ejecutar: () => letra(0) },
  { id: 'historial', titulo: 'accion.historial', atajo: 'Ctrl+R', disponible: () => enPrompt() && enTerminal(), ejecutar: () => actualizarPanel(panelActivo(), { historial: true }) },
  { id: 'copiar', titulo: 'accion.copiar', atajo: 'Ctrl+Shift+C', disponible: enTerminal, ejecutar: () => controladorActivo()?.copiarSeleccion() },
  { id: 'pegar', titulo: 'accion.pegar', atajo: 'Ctrl+Shift+V', disponible: enTerminal, ejecutar: () => void controladorActivo()?.pegar() },
  { id: 'bloque.anterior', titulo: 'accion.bloqueAnterior', atajo: 'Ctrl+ArrowUp', disponible: () => enPrompt() && enTerminal(), ejecutar: () => controladorActivo()?.recorrerBloques(-1) },
  { id: 'bloque.siguiente', titulo: 'accion.bloqueSiguiente', atajo: 'Ctrl+ArrowDown', disponible: () => enPrompt() && enTerminal(), ejecutar: () => controladorActivo()?.recorrerBloques(1) },
  { id: 'bloque.copiarComando', titulo: 'bloque.copiarComando', disponible: haySeleccion, ejecutar: () => controladorActivo()?.accionBloque('comando') },
  { id: 'bloque.copiarSalida', titulo: 'bloque.copiar', disponible: haySeleccion, ejecutar: () => controladorActivo()?.accionBloque('salida') },
  { id: 'bloque.repetir', titulo: 'bloque.repetir', disponible: () => haySeleccion() && enPrompt(), ejecutar: () => controladorActivo()?.accionBloque('repetir') },
  { id: 'ia.panel', titulo: 'ia.accion.panel', atajo: 'Ctrl+Shift+A', ejecutar: alternarPanelIa },
  { id: 'ia.adjuntarBloque', titulo: 'ia.accion.adjuntarBloque', disponible: haySeleccion, ejecutar: () => controladorActivo()?.accionBloque('adjuntar') },
];

const combinacion = (e: KeyboardEvent) => [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.key.length === 1 ? e.key.toUpperCase() : e.key].filter(Boolean).join('+');

/** Atiende los atajos antes que la terminal y el editor. */
export function escucharAtajos() {
  const antes = (e: KeyboardEvent) => {
    const c = combinacion(e), accion = ACCIONES.find((a) => a.atajo === c || a.tambien?.includes(c));
    if (!accion || accion.disponible?.() === false) return;
    e.preventDefault(); e.stopPropagation();
    accion.ejecutar();
  };
  // El menú predeterminado de Electron recargaría la ventana (y mataría las sesiones) si nadie consume estas teclas.
  const despues = (e: KeyboardEvent) => { if (['Ctrl+R', 'Ctrl+Shift+R', 'Ctrl+W'].includes(combinacion(e))) e.preventDefault(); };
  window.addEventListener('keydown', antes, true);
  window.addEventListener('keydown', despues);
  return () => { window.removeEventListener('keydown', antes, true); window.removeEventListener('keydown', despues); };
}
