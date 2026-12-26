// vim y claude dentro de la terminal. A claude no se le envía ninguna petición.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { esperar, js, hasta, escribir, listo, lista, ejecutar, comprobar, correr } = require('./comun');
const { crearVentana } = require('../src/ventana');
const pantalla = (w) => js(w, `(()=>{const b=prueba.term.buffer.active;return Array.from({length:prueba.term.rows},(_,i)=>b.getLine(b.viewportY+i)?.translateToString(true)??'').join('\\n')})()`);
const tipo = (w) => js(w, 'prueba.term.buffer.active.type');
const foto = async (w, n) => fs.writeFileSync(`resultados/${n}.png`, (await w.webContents.capturePage()).toPNG());
const abrir = async (y) => { const w = crearVentana('transparente', { show: false, x: 40, y }); w.showInactive(); await listo(w); return w; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr0-'));

async function vim() {
  const w = await abrir(40), f = path.join(dir, 'nota.txt');
  await ejecutar(w, 'echo antes');
  const b = await ejecutar(w, `& 'C:/Program Files/Git/usr/bin/vim.exe' -u NONE '${f}'`, { durante: async () => {
    await hasta(async () => await tipo(w) === 'alternate', 'vim');
    await esperar(600);
    comprobar('vim: sin marcos de bloque encima', await js(w, "document.querySelectorAll('.bloque').length") === 0);
    await escribir(w, 'i'); await escribir(w, 'mañana, acción'); await esperar(300);
    w.setSize(820, 480); await esperar(800);
    await escribir(w, '\x1b'); await esperar(300); await escribir(w, ':echo "tam" &columns &lines\r'); await esperar(400);
    const tam = await js(w, '`tam ${prueba.term.cols} ${prueba.term.rows}`');
    comprobar('vim: se adapta al nuevo tamaño', (await pantalla(w)).includes(tam), tam);
    await foto(w, 'vim'); await escribir(w, '\x1b'); await esperar(300); await escribir(w, ':wq\r');
  } });
  comprobar('vim: guarda tildes y eñes', fs.readFileSync(f, 'utf8').trim() === 'mañana, acción', fs.readFileSync(f, 'utf8').trim());
  comprobar('vim: vuelve a la pantalla normal con código 0', await tipo(w) === 'normal' && b.codigo === 0, b.codigo);
  comprobar('vim: no ensucia el bloque', b.salida === '', b.salida);
  comprobar('vim: el bloque anterior sigue intacto', (await lista(w))[0].salida === 'antes');
}
async function claude() {
  const w = await abrir(120);
  await ejecutar(w, `cd '${dir}'`);
  const b = await ejecutar(w, 'claude', { ms: 45000, durante: async () => {
    await hasta(async () => (await pantalla(w)).split('\n').filter((l) => l.trim()).length > 6, 'interfaz de claude', 25000);
    await esperar(2000);
    const t = await pantalla(w);
    comprobar('claude: dibuja su interfaz', /claude/i.test(t) && /[─│╭❯]/.test(t), { buffer: await tipo(w), confianza: /trust|conf/i.test(t) });
    await foto(w, 'claude');
    w.setSize(820, 520); await esperar(1200);
    comprobar('claude: sigue dibujada tras redimensionar', (await pantalla(w)).split('\n').filter((l) => l.trim()).length > 4);
    for (let i = 0; i < 6 && (await lista(w)).at(-1).codigo === null; i++) { await escribir(w, '\x03'); await esperar(500); }
  } });
  comprobar('claude: al salir cierra su bloque', b.codigo !== null, b.codigo);
  comprobar('la terminal sigue funcionando después', (await ejecutar(w, 'echo sigo')).salida === 'sigo');
}
correr(async () => {
  for (const r of await Promise.allSettled([vim(), claude()])) if (r.status === 'rejected') comprobar('recorrido completo', false, r.reason.message);
});
