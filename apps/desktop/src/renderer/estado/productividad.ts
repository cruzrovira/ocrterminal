/** Estado de la paleta, los paneles de workflows y notebooks y lo que espera al próximo prompt. */
import type { DatosWorkflow, Workflow } from '@ocr/contracts';
import { create } from 'zustand';
import { controladorActivo, controladores } from './controlador.ts';
import { pestanaActual, usarEspacio } from './espacio.ts';

export type VistaWorkflow = { tipo: 'lista' } | { tipo: 'usar'; w: Workflow } | { tipo: 'editar'; id?: string; datos: DatosWorkflow };
export interface Nota { id: string; contenido: string; editando: boolean }

interface Productividad {
  paleta: boolean;
  lado: 'workflows' | 'notebooks' | null;
  workflow: VistaWorkflow;
  nota: Nota | null;
  /** Fallo al guardar el notebook: el texto sigue en memoria. */
  errorNota: boolean;
  /** Cambia tras cada guardado para refrescar la lista. */
  version: number;
  /** Texto por insertar, por panel, mientras no haya prompt. */
  pendientes: Record<number, string>;
}
export const usarProductividad = create<Productividad>(() => ({ paleta: false, lado: null, workflow: { tipo: 'lista' }, nota: null, errorNota: false, version: 0, pendientes: {} }));
const { setState: poner, getState: leer } = usarProductividad;

/** Devuelve el teclado a la terminal desde un panel o un diálogo. */
export function volverALaTerminal() {
  (document.activeElement as HTMLElement | null)?.blur();
  controladorActivo()?.enfocar();
}

const hayEditor = (panel: number) => { const i = usarEspacio.getState().paneles[panel]; return !!i?.enPrompt && !i.alterna && i.fin === null; };
function alEditor(panel: number, texto: string, enfocar: boolean) {
  const c = controladores.get(panel);
  if (!c) return;
  c.editor.poner(texto);
  if (enfocar) c.editor.enfocar();
}

/** Deja el texto en el editor, sin ejecutarlo. Nunca se escribe en el programa en curso: espera al prompt. */
export function insertarEnTerminal(texto: string) {
  const limpio = texto.replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\n+$/, '');
  const panel = pestanaActual().activo;
  if (hayEditor(panel)) alEditor(panel, limpio, true);
  else poner((e) => ({ pendientes: { ...e.pendientes, [panel]: limpio } }));
}

export function descartarPendiente(panel: number) {
  poner((e) => { const pendientes = { ...e.pendientes }; delete pendientes[panel]; return { pendientes }; });
}

usarEspacio.subscribe(() => {
  for (const [clave, texto] of Object.entries(leer().pendientes)) {
    const panel = Number(clave);
    if (!hayEditor(panel)) continue;
    descartarPendiente(panel);
    // El controlador muestra el editor justo después de publicar el estado.
    queueMicrotask(() => alEditor(panel, texto, false));
  }
});

export function abrirWorkflows(workflow: VistaWorkflow = { tipo: 'lista' }) {
  guardarNota();
  usarEspacio.setState({ ajustesAbiertos: false });
  poner({ lado: 'workflows', workflow });
}

export function guardarComoWorkflow(comando: string) {
  abrirWorkflows({ tipo: 'editar', datos: { nombre: '', descripcion: '', comando, etiquetas: [], argumentos: [] } });
}

export function abrirNotebooks() {
  usarEspacio.setState({ ajustesAbiertos: false });
  poner({ lado: 'notebooks' });
}

export function cerrarLado() {
  guardarNota();
  poner({ lado: null });
  volverALaTerminal();
}

const ESPERA = 600;
let reloj: ReturnType<typeof setTimeout> | undefined;
/** Lo que ya está en disco, para no reescribir sin cambios. */
let guardado = '';

/** Escribe ya lo pendiente. La llamada sale en el acto para que llegue incluso al cerrar la ventana. */
export function guardarNota() {
  clearTimeout(reloj);
  const n = leer().nota;
  if (!n || n.contenido === guardado) return;
  guardado = n.contenido;
  window.ocr.notebooks.guardar(n.contenido, n.id).then(
    () => poner((e) => ({ version: e.version + 1, errorNota: false })),
    () => { guardado = ''; poner({ errorNota: true }); },
  );
}
window.addEventListener('beforeunload', guardarNota);

export function escribirNota(contenido: string) {
  const n = leer().nota;
  if (!n) return;
  poner({ nota: { ...n, contenido } });
  clearTimeout(reloj);
  reloj = setTimeout(guardarNota, ESPERA);
}

export async function abrirNota(id: string) {
  guardarNota();
  const n = await window.ocr.notebooks.abrir(id);
  if (!n) return;
  guardarNota();
  guardado = n.contenido;
  abrirNotebooks();
  poner({ nota: { id, contenido: n.contenido, editando: false }, errorNota: false });
}

export function crearNota(titulo: string) {
  guardarNota();
  // El identificador se elige aquí: así un guardado nunca depende de la respuesta del anterior.
  const nota = { id: crypto.randomUUID(), contenido: `# ${titulo}\n\n`, editando: true };
  guardado = '';
  poner({ nota, errorNota: false });
  guardarNota();
}

export function cerrarNota() {
  guardarNota();
  poner({ nota: null });
}

export async function borrarNota(id: string) {
  if (leer().nota?.id === id) { clearTimeout(reloj); poner({ nota: null }); }
  await window.ocr.notebooks.borrar(id);
  poner((e) => ({ version: e.version + 1 }));
}
