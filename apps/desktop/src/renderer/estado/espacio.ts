import type { TipoShell } from '@ocr/contracts';
import type { BloqueVivo } from '@ocr/terminal/bloques';
import type { EspacioGuardado } from '@ocr/contracts';
import { create } from 'zustand';
import { dividir, hojas, quitar, redimensionar, type Direccion, type Nodo } from './disposicion.ts';
import { aGuardado, desdeGuardado } from './guardado.ts';

export interface Pestana { id: number; arbol: Nodo; activo: number }
/** Con qué se abre la sesión de un panel. */
export interface Origen { shellId?: string | null; cwd?: string }
export interface Marco { b: BloqueVivo; arriba: number; alto: number }
export interface InfoPanel {
  shell: string; shellId: string | null; tipo: TipoShell | null; cwd: string | null; comando: string | null;
  enPrompt: boolean; alterna: boolean; fin: number | 'sinShell' | null;
  marcos: Marco[]; seleccionado: string | null; resaltado: string | null;
  buscando: boolean; historial: boolean;
}
export const INFO_INICIAL: InfoPanel = { shell: '', shellId: null, tipo: null, cwd: null, comando: null, enPrompt: false, alterna: false, fin: null, marcos: [], seleccionado: null, resaltado: null, buscando: false, historial: false };

interface Espacio {
  pestanas: Pestana[];
  actual: number;
  origenes: Record<number, Origen>;
  paneles: Record<number, InfoPanel>;
  ajustesAbiertos: boolean;
}

let siguiente = 1;
const nueva = (): Pestana => { const panel = siguiente++; return { id: siguiente++, arbol: { panel }, activo: panel }; };
const primera = nueva();
export const usarEspacio = create<Espacio>(() => ({ pestanas: [primera], actual: primera.id, origenes: {}, paneles: {}, ajustesAbiertos: false }));
const { setState: poner, getState: leer } = usarEspacio;

export const pestanaActual = (e = leer()) => e.pestanas.find((p) => p.id === e.actual)!;
export const infoActiva = (e = leer()) => e.paneles[pestanaActual(e).activo] ?? INFO_INICIAL;
const cambiarPestana = (id: number, f: (p: Pestana) => Pestana) => poner((e) => ({ pestanas: e.pestanas.map((p) => p.id === id ? f(p) : p) }));

export function actualizarPanel(panel: number, cambios: Partial<InfoPanel>) {
  poner((e) => ({ paneles: { ...e.paneles, [panel]: { ...(e.paneles[panel] ?? INFO_INICIAL), ...cambios } } }));
}

export function olvidarPanel(panel: number) {
  poner((e) => {
    const paneles = { ...e.paneles }, origenes = { ...e.origenes };
    delete paneles[panel]; delete origenes[panel];
    return { paneles, origenes };
  });
}

export function abrirPestana(origen: Origen = {}) {
  const p = nueva(), cwd = infoActiva().cwd ?? undefined;
  poner((e) => ({ pestanas: [...e.pestanas, p], actual: p.id, origenes: { ...e.origenes, [p.activo]: { cwd, ...origen } } }));
}

export function cerrarPestana(id: number) {
  const { pestanas, actual } = leer(), i = pestanas.findIndex((p) => p.id === id), resto = pestanas.filter((p) => p.id !== id);
  if (i < 0) return;
  if (!resto.length) return window.ocr.ventana('cerrar');
  poner({ pestanas: resto, actual: actual === id ? resto[Math.min(i, resto.length - 1)]!.id : actual });
}

export const elegirPestana = (id: number) => poner({ actual: id });
export function rotarPestana(paso: number) {
  const { pestanas, actual } = leer(), i = pestanas.findIndex((p) => p.id === actual);
  elegirPestana(pestanas[(i + paso + pestanas.length) % pestanas.length]!.id);
}

export function dividirPanel(dir: Direccion) {
  const p = pestanaActual(), nuevo = siguiente++, division = siguiente++;
  const info = infoActiva(), origen = { shellId: leer().origenes[p.activo]?.shellId, cwd: info.cwd ?? undefined };
  poner((e) => ({ origenes: { ...e.origenes, [nuevo]: origen } }));
  cambiarPestana(p.id, (x) => ({ ...x, activo: nuevo, arbol: dividir(x.arbol, x.activo, nuevo, dir, division) }));
}

export function cerrarPanel(panel: number) {
  const p = leer().pestanas.find((x) => hojas(x.arbol).includes(panel));
  if (!p) return;
  const arbol = quitar(p.arbol, panel);
  if (!arbol) return cerrarPestana(p.id);
  const antes = hojas(p.arbol), vecino = hojas(arbol)[Math.max(0, antes.indexOf(panel) - 1)]!;
  cambiarPestana(p.id, (x) => ({ ...x, arbol, activo: x.activo === panel ? vecino : x.activo }));
}

export function activarPanel(panel: number) {
  const p = pestanaActual();
  if (p.activo !== panel && hojas(p.arbol).includes(panel)) cambiarPestana(p.id, (x) => ({ ...x, activo: panel }));
}
export function rotarPanel(paso: number) {
  const p = pestanaActual(), h = hojas(p.arbol);
  activarPanel(h[(h.indexOf(p.activo) + paso + h.length) % h.length]!);
}
export const moverDivisor = (pestana: number, division: number, razon: number) => cambiarPestana(pestana, (p) => ({ ...p, arbol: redimensionar(p.arbol, division, razon) }));

/** Lleva a un panel aunque esté en otra pestaña. */
export function irAPanel(panel: number) {
  const p = leer().pestanas.find((x) => hojas(x.arbol).includes(panel));
  if (p) { elegirPestana(p.id); activarPanel(panel); }
}

/** Antes de dibujar la interfaz: vuelve a las pestañas de la última vez. */
export const restaurarEspacio = (g: EspacioGuardado) => poner(desdeGuardado(g, () => siguiente++));

/** Guarda las pestañas al cambiar, sin esperar al cierre: así tampoco se pierden si Windows se apaga. */
export function guardarAlCambiar(suscribirAjustes: (f: () => void) => void) {
  let ultimo = '', espera: ReturnType<typeof setTimeout> | undefined;
  const guardar = () => {
    clearTimeout(espera); espera = undefined;
    const g = aGuardado(leer()), texto = JSON.stringify(g);
    if (texto !== ultimo) { ultimo = texto; window.ocr.espacio.guardar(g); }
  };
  // El estado cambia con cada línea que se dibuja; se compara como mucho unas pocas veces por segundo.
  usarEspacio.subscribe(() => { espera ??= setTimeout(guardar, 300); });
  // Al volver a activar el ajuste hay que guardarlo aunque nada haya cambiado.
  suscribirAjustes(() => { ultimo = ''; espera ??= setTimeout(guardar, 300); });
  window.addEventListener('beforeunload', guardar);
}

/** Última parte de la ruta; en la raíz, la unidad o «/». */
export const nombreCarpeta = (ruta: string) => ruta.split(/[\\/]/).filter(Boolean).at(-1) ?? ruta;

/** Nombre corto de una pestaña: el comando en curso o la carpeta actual. */
export function tituloDe(info: InfoPanel | undefined): string {
  if (!info) return '';
  return info.comando?.split('\n')[0] || (info.cwd && nombreCarpeta(info.cwd)) || info.shell;
}
