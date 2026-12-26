const { app } = require('electron');
const path = require('node:path');
app.setPath('userData', path.join(app.getPath('temp'), `ocr-fase0-${process.pid}`));
// Sin esto Chromium deja de pintar las ventanas tapadas y falsea las capturas.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const js = (w, c) => w.webContents.executeJavaScript(c);
async function hasta(f, que, ms = 20000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await f()) return; await esperar(100); }
  throw new Error(`Tiempo agotado: ${que}`);
}
const escribir = (w, t) => js(w, `ocr.escribir(${JSON.stringify(t)})`);
const lista = (w) => js(w, 'prueba.bloques.lista.map(b=>({comando:b.comando,salida:b.salida,codigo:b.codigo,truncado:b.truncado}))');
const listo = (w) => hasta(() => js(w, 'globalThis.prueba && !!prueba.bloques.prompt'), 'prompt inicial');
async function ejecutar(w, cmd, { ms, durante } = {}) {
  const n = (await lista(w)).length;
  await escribir(w, `${cmd}\r`);
  if (durante) await durante();
  await hasta(async () => { const l = await lista(w); return l.length > n && l.at(-1).codigo !== null; }, cmd, ms);
  await hasta(() => js(w, '!!prueba.bloques.prompt'), 'prompt');
  return (await lista(w)).at(-1);
}
const res = [];
const comprobar = (n, ok, d = '') => { res.push(ok); console.log(`${ok ? 'BIEN ' : 'FALLA'} ${n}${d !== '' ? ` → ${typeof d === 'string' ? d : JSON.stringify(d)}` : ''}`); };
const correr = (f) => app.whenReady().then(f).catch((e) => { console.log('FALLA', e.stack); res.push(false); })
  .finally(() => { console.log(`${res.filter(Boolean).length}/${res.length} comprobaciones correctas`); app.exit(res.every(Boolean) ? 0 : 1); });
app.on('window-all-closed', () => {});
module.exports = { esperar, js, hasta, escribir, lista, listo, ejecutar, comprobar, correr };
