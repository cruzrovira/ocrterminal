const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Puntuación de una coincidencia difusa (letras en orden), o null si no coincide. */
export function puntuar(consulta: string, texto: string): number | null {
  const q = plano(consulta).replace(/\s+/g, ''), t = plano(texto);
  let total = 0, anterior = -2, desde = 0;
  for (const c of q) {
    const i = t.indexOf(c, desde);
    if (i < 0) return null;
    total += 1 + (i === anterior + 1 ? 5 : 0) + (i === 0 || /[\s\-_/\\.:]/.test(t[i - 1]!) ? 3 : 0);
    anterior = i; desde = i + 1;
  }
  // La coincidencia literal gana; entre iguales, el texto más corto.
  return total + (q && plano(texto).includes(plano(consulta)) ? 100 : 0) - t.length / 1000;
}
