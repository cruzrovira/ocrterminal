const term = new Terminal({
  allowTransparency: true, allowProposedApi: true, scrollback: 10000, fontFamily: 'Cascadia Mono, Consolas, monospace', fontSize: 14,
  theme: { background: '#00000000', foreground: '#e6e8ec' }, windowsPty: { backend: 'conpty', buildNumber: 26300 },
});
const ajuste = new FitAddon.FitAddon();
term.loadAddon(ajuste);
term.open(document.getElementById('term'));
ajuste.fit();
const marcos = document.getElementById('marcos');

function pintar() {
  marcos.replaceChildren();
  if (term.buffer.active.type === 'alternate') return; // vim, claude…: sin adornos
  const alto = document.querySelector('.xterm-screen').clientHeight / term.rows;
  const arriba = term.buffer.active.viewportY;
  for (const b of bloques.lista) {
    if (b.fin?.isDisposed) continue;
    const ini = Math.max(0, b.inicio?.line ?? 0);
    const fin = b.fin ? b.fin.line + (b.finX ? 1 : 0) : term.buffer.active.baseY + term.rows;
    if (fin <= arriba || ini >= arriba + term.rows) continue;
    const el = document.createElement('div');
    el.className = `bloque ${b.codigo === null ? '' : b.codigo === 0 ? 'bien' : 'mal'}`;
    el.style.top = `${(ini - arriba) * alto}px`; el.style.height = `${(fin - ini) * alto}px`;
    if (b.codigo !== null) {
      const boton = document.createElement('button');
      boton.textContent = `${b.codigo === 0 ? '✓' : `✕ ${b.codigo}`} · ${(b.ms / 1000).toFixed(1)} s · Copiar`;
      boton.onclick = () => navigator.clipboard.writeText(b.salida);
      el.append(boton);
    }
    marcos.append(el);
  }
}
let pendiente = false;
const pedir = () => { if (!pendiente) { pendiente = true; requestAnimationFrame(() => { pendiente = false; pintar(); }); } };
const bloques = new Bloques(term, pedir);
term.onRender(pedir); term.onScroll(pedir); term.buffer.onBufferChange(pedir);
term.onData((d) => ocr.escribir(d));
term.onResize(({ cols, rows }) => ocr.tam({ cols, rows }));
new ResizeObserver(() => ajuste.fit()).observe(document.getElementById('term'));
ocr.alRecibir((d) => term.write(d));
ocr.iniciar({ cols: term.cols, rows: term.rows });

document.getElementById('modo').textContent = new URLSearchParams(location.search).get('modo');
const deslizador = document.getElementById('opacidad');
const opacidad = (v) => { deslizador.value = v; document.documentElement.style.setProperty('--opacidad', v / 100); localStorage.setItem('opacidad', v); };
deslizador.oninput = () => opacidad(deslizador.value);
opacidad(localStorage.getItem('opacidad') ?? 70);
const desenfoque = document.getElementById('desenfoque');
desenfoque.checked = ['acrilico', 'mixta'].includes(document.getElementById('modo').textContent);
desenfoque.onchange = () => ocr.ventana(desenfoque.checked ? 'desenfocar' : 'enfocar');
document.querySelectorAll('header button').forEach((b) => { b.onclick = () => ocr.ventana(b.dataset.a); });
globalThis.prueba = { term, bloques, opacidad };
term.focus();
