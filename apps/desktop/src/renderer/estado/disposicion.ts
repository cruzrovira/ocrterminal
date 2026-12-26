/** Árbol de paneles de una pestaña y su geometría en fracciones del área disponible. */
export type Direccion = 'fila' | 'columna';
export type Nodo = { panel: number } | { division: number; dir: Direccion; razon: number; a: Nodo; b: Nodo };
export interface Caja { x: number; y: number; ancho: number; alto: number }
export interface Divisor { id: number; dir: Direccion; razon: number; caja: Caja }

export const hojas = (n: Nodo): number[] => 'panel' in n ? [n.panel] : [...hojas(n.a), ...hojas(n.b)];

export const dividir = (n: Nodo, panel: number, nuevo: number, dir: Direccion, division: number): Nodo =>
  'panel' in n
    ? n.panel === panel ? { division, dir, razon: 0.5, a: n, b: { panel: nuevo } } : n
    : { ...n, a: dividir(n.a, panel, nuevo, dir, division), b: dividir(n.b, panel, nuevo, dir, division) };

/** El hermano del panel quitado ocupa su sitio; null si no queda ninguno. */
export function quitar(n: Nodo, panel: number): Nodo | null {
  if ('panel' in n) return n.panel === panel ? null : n;
  const a = quitar(n.a, panel), b = quitar(n.b, panel);
  return a && b ? { ...n, a, b } : a ?? b;
}

export const limitar = (razon: number) => Math.min(0.85, Math.max(0.15, razon));

export const redimensionar = (n: Nodo, division: number, razon: number): Nodo =>
  'panel' in n ? n
    : n.division === division ? { ...n, razon: limitar(razon) }
    : { ...n, a: redimensionar(n.a, division, razon), b: redimensionar(n.b, division, razon) };

export function geometria(n: Nodo, caja: Caja = { x: 0, y: 0, ancho: 1, alto: 1 }, paneles = new Map<number, Caja>(), divisores: Divisor[] = []) {
  if ('panel' in n) paneles.set(n.panel, caja);
  else {
    const fila = n.dir === 'fila';
    const a = fila ? { ...caja, ancho: caja.ancho * n.razon } : { ...caja, alto: caja.alto * n.razon };
    const b = fila ? { ...caja, x: caja.x + a.ancho, ancho: caja.ancho - a.ancho } : { ...caja, y: caja.y + a.alto, alto: caja.alto - a.alto };
    divisores.push({ id: n.division, dir: n.dir, razon: n.razon, caja });
    geometria(n.a, a, paneles, divisores); geometria(n.b, b, paneles, divisores);
  }
  return { paneles, divisores };
}
