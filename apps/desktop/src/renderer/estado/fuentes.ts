/** Fuentes instaladas en el sistema, separadas en monoespaciadas y proporcionales. */
export interface Fuentes { mono: string[]; otras: string[] }

/** Nombre de la fuente principal de una lista CSS. */
export const principal = (css: string) => css.split(',')[0]!.trim().replace(/^["']|["']$/g, '');
export const aCss = (familia: string) => `"${familia.replace(/["\\]/g, '')}", "Cascadia Mono", Consolas, monospace`;

/** Las monoespaciadas dan el mismo ancho a la letra más estrecha y a la más ancha. */
function esMono(ctx: CanvasRenderingContext2D, familia: string) {
  // Una fuente de símbolos sin letras recurre a la alternativa: con serif no pasa por monoespaciada.
  ctx.font = `32px "${familia.replace(/["\\]/g, '')}", serif`;
  const ancho = ctx.measureText('i').width;
  return ['W', 'm', '.', 'a', 'Q', '@', '5', 'l'].every((c) => Math.abs(ctx.measureText(c).width - ancho) < 0.05);
}

/** Una fuente que no existe toma las medidas de la alternativa. */
function existe(ctx: CanvasRenderingContext2D, nombre: string) {
  const [a, b] = ['serif', 'monospace'].map((alternativa) => { ctx.font = `32px "${nombre.replace(/["\\]/g, '')}", ${alternativa}`; return ctx.measureText('iWmQ@58').width; });
  return a === b;
}

let lista: Promise<Fuentes> | undefined;
export const fuentesDelSistema = () => (lista ??= leer().catch((e) => { lista = undefined; throw e; }));
async function leer(): Promise<Fuentes> {
  const datos = await (window as unknown as { queryLocalFonts(): Promise<{ family: string; fullName: string; style: string }[]> }).queryLocalFonts();
  const ctx = document.createElement('canvas').getContext('2d')!;
  // Las variantes de grosor o anchura («Light», «Condensed») se ofrecen aparte, si se pueden usar por su nombre. Negrita y cursiva las elige la terminal.
  const variantes = datos.filter((f) => !/italic|oblique|^(regular|normal|bold)$/i.test(f.style)).flatMap((f) => [f.fullName, `${f.family} ${f.style}`]).filter((n) => existe(ctx, n));
  const familias = [...new Set([...datos.map((f) => f.family), ...variantes])].sort((a, b) => a.localeCompare(b));
  const r: Fuentes = { mono: [], otras: [] };
  for (const f of familias) (esMono(ctx, f) ? r.mono : r.otras).push(f);
  return r;
}
