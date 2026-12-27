import type { EspacioGuardado, NodoGuardado } from '@ocr/contracts';
import { hojas, type Nodo } from './disposicion.ts';
import type { InfoPanel, Origen, Pestana } from './espacio.ts';

type Estado = { pestanas: Pestana[]; actual: number; origenes: Record<number, Origen>; paneles: Record<number, Pick<InfoPanel, 'cwd'>> };

export function aGuardado({ pestanas, actual, origenes, paneles }: Estado): EspacioGuardado {
  const nodo = (n: Nodo): NodoGuardado => 'panel' in n
    // Sin shell elegida se guarda null: así sigue valiendo la predeterminada, aunque cambie.
    ? { shellId: origenes[n.panel]?.shellId ?? null, cwd: paneles[n.panel]?.cwd ?? origenes[n.panel]?.cwd ?? null }
    : { dir: n.dir, razon: n.razon, a: nodo(n.a), b: nodo(n.b) };
  return { pestanas: pestanas.map((p) => ({ arbol: nodo(p.arbol), activo: hojas(p.arbol).indexOf(p.activo) })), actual: Math.max(0, pestanas.findIndex((p) => p.id === actual)) };
}

export function desdeGuardado(g: EspacioGuardado, id: () => number): Pick<Estado, 'pestanas' | 'actual' | 'origenes'> {
  const origenes: Record<number, Origen> = {};
  const nodo = (n: NodoGuardado): Nodo => {
    if ('dir' in n) return { division: id(), dir: n.dir, razon: n.razon, a: nodo(n.a), b: nodo(n.b) };
    const panel = id();
    origenes[panel] = { shellId: n.shellId, ...(n.cwd ? { cwd: n.cwd } : {}) };
    return { panel };
  };
  const pestanas = g.pestanas.map((p) => { const arbol = nodo(p.arbol), h = hojas(arbol); return { id: id(), arbol, activo: h[p.activo] ?? h[0]! }; });
  return { pestanas, actual: (pestanas[g.actual] ?? pestanas[0]!).id, origenes };
}
