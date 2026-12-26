/** Diff unificado mínimo para la solicitud de permiso. */
const CONTEXTO = 3;
const MAXIMO_CELDAS = 4_000_000;

type Linea = [' ' | '-' | '+', string];

const lineas = (t: string) => {
  if (!t) return [];
  const l = t.split('\n');
  if (t.endsWith('\n')) l.pop();
  else l[l.length - 1] += '\n\\ No newline at end of file';
  return l;
};

function comparar(a: string[], b: string[]): Linea[] {
  let ini = 0;
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++;
  let fin = 0;
  while (fin < a.length - ini && fin < b.length - ini && a[a.length - 1 - fin] === b[b.length - 1 - fin]) fin++;
  const x = a.slice(ini, a.length - fin);
  const y = b.slice(ini, b.length - fin);
  const medio: Linea[] = [];
  let i = 0;
  let j = 0;
  if (x.length * y.length <= MAXIMO_CELDAS) {
    // Subsecuencia común más larga, calculada desde el final.
    const t = Array.from({ length: x.length + 1 }, () => new Int32Array(y.length + 1));
    for (let p = x.length - 1; p >= 0; p--) {
      for (let q = y.length - 1; q >= 0; q--) {
        t[p]![q] = x[p] === y[q] ? t[p + 1]![q + 1]! + 1 : Math.max(t[p + 1]![q]!, t[p]![q + 1]!);
      }
    }
    while (i < x.length && j < y.length) {
      if (x[i] === y[j]) { medio.push([' ', x[i]!]); i++; j++; }
      else if (t[i + 1]![j]! >= t[i]![j + 1]!) medio.push(['-', x[i++]!]);
      else medio.push(['+', y[j++]!]);
    }
  }
  while (i < x.length) medio.push(['-', x[i++]!]);
  while (j < y.length) medio.push(['+', y[j++]!]);
  const igual = (l: string): Linea => [' ', l];
  return [...a.slice(0, ini).map(igual), ...medio, ...a.slice(a.length - fin).map(igual)];
}

export function diffUnificado(nombre: string, antes: string, despues: string): string {
  const todo = comparar(lineas(antes), lineas(despues));
  const cambios = todo.flatMap(([s], i) => (s === ' ' ? [] : [i]));
  const salida = [`--- a/${nombre}`, `+++ b/${nombre}`];
  let viejas = 0;
  let nuevas = 0;
  let visto = 0;
  for (let k = 0; k < cambios.length;) {
    const desde = Math.max(0, cambios[k]! - CONTEXTO);
    let ultimo = cambios[k]!;
    while (k < cambios.length && cambios[k]! - ultimo <= CONTEXTO * 2 + 1) ultimo = cambios[k++]!;
    const hasta = Math.min(todo.length, ultimo + CONTEXTO + 1);
    for (; visto < desde; visto++) { viejas++; nuevas++; }
    const trozo = todo.slice(desde, hasta);
    const a = trozo.filter(([s]) => s !== '+').length;
    const b = trozo.filter(([s]) => s !== '-').length;
    salida.push(`@@ -${a ? viejas + 1 : viejas},${a} +${b ? nuevas + 1 : nuevas},${b} @@`, ...trozo.map(([s, l]) => s + l));
    viejas += a;
    nuevas += b;
    visto = hasta;
  }
  return salida.join('\n');
}
