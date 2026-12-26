// Pone detrás una ventana de color conocido y captura la composición real de Windows.
// Si al cambiar el fondo cambian los píxeles de la terminal, el fondo se ve a través.
const { BrowserWindow, desktopCapturer, screen } = require('electron');
const execFile = require('node:util').promisify(require('node:child_process').execFile);
const fs = require('node:fs');
const { esperar, js, listo, ejecutar, comprobar, correr } = require('./comun');
const { crearVentana } = require('../src/ventana');

async function win32(win) { // zonas de redimensionado y estilos, sin mover el ratón
  const h = win.getNativeWindowHandle().readBigUInt64LE().toString();
  const c = `Add-Type -Name W -Namespace O -MemberDefinition '[DllImport("user32.dll")]public static extern IntPtr SendMessage(IntPtr h,int m,IntPtr w,IntPtr l);[DllImport("user32.dll")]public static extern int GetWindowLong(IntPtr h,int i);[DllImport("user32.dll")]public static extern bool SetProcessDpiAwarenessContext(IntPtr c);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);public struct R{public int L,T,Ri,B;}';
[void][O.W]::SetProcessDpiAwarenessContext(-4);$h=[IntPtr]${h};$r=New-Object O.W+R;[void][O.W]::GetWindowRect($h,[ref]$r);
$hit=foreach($d in 1,4){$l=(($r.B-$d) -shl 16) -bor (($r.Ri-$d) -band 0xffff);[int][O.W]::SendMessage($h,0x84,[IntPtr]::Zero,[IntPtr]$l)};
$s=[O.W]::GetWindowLong($h,-16);"$($hit -contains 17) $(($s -band 0x40000) -ne 0) $(($s -band 0x10000) -ne 0)"`;
  const [esquina, borde, maximizable] = (await execFile('powershell.exe', ['-NoProfile', '-Command', c], { timeout: 10000 })).stdout.trim().split(' ');
  return { esquina, borde, maximizable };
}
async function captura(win) {
  const d = screen.getPrimaryDisplay();
  const [f] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) } });
  const b = win.getBounds(), k = f.thumbnail.getSize().width / d.size.width;
  const x = Math.max(0, b.x), y = Math.max(0, b.y);
  return f.thumbnail.crop({ x: Math.round(x * k), y: Math.round(y * k), width: Math.round(Math.min(b.width, d.size.width - x) * k), height: Math.round(Math.min(b.height, d.size.height - y) * k) });
}
function zona(img) { // zona vacía, abajo a la derecha
  const { width: w, height: h } = img.getSize();
  const m = img.crop({ x: Math.round(w * 0.55), y: Math.round(h * 0.7), width: 200, height: 60 }).toBitmap();
  let r = 0, a = 0, v = 0, v2 = 0; const n = m.length / 4;
  for (let i = 0; i < m.length; i += 4) { a += m[i]; r += m[i + 2]; v += m[i + 1]; v2 += m[i + 1] ** 2; }
  return { r: r / n, a: a / n, contraste: Math.sqrt(Math.max(0, v2 / n - (v / n) ** 2)) };
}
correr(async () => {
  const d = screen.getPrimaryDisplay();
  const fondo = new BrowserWindow({ ...d.bounds, frame: false, skipTaskbar: true, focusable: false, enableLargerThanScreen: true, roundedCorners: false });
  await fondo.loadURL('data:text/html,<body></body>'); fondo.setAlwaysOnTop(true, 'floating');
  const pintar = async (c) => { await js(fondo, `document.body.style.background=${JSON.stringify(c)}`); await esperar(350); };
  // 0 = opaco, 1 = se ve el fondo tal cual
  const paso = async (w) => { await pintar('#f00'); const r = zona(await captura(w)); await pintar('#00f'); const a = zona(await captura(w)); return +(((r.r - a.r) + (a.a - r.a)) / 510).toFixed(2); };
  const solo = process.argv.find((a) => a.startsWith('--modo='))?.slice(7);
  for (const modo of solo ? [solo] : ['opaca', 'transparente', 'acrilico', 'mixta']) {
    console.log(`\n== ${modo} · Electron ${process.versions.electron} ${process.arch} · escala ${d.scaleFactor}`);
    const w = crearVentana(modo, { x: 80, y: 60 }); w.setAlwaysOnTop(true, 'pop-up-menu');
    await listo(w); await ejecutar(w, 'echo "Hola, ñandú"'); w.focus();
    const op = (v) => js(w, `prueba.opacidad(${v})`);
    const m = {};
    for (const v of [0, 70, 100]) { await op(v); m[`opacidad ${v}`] = await paso(w); }
    await op(40); m.normal = await paso(w);
    fondo.setFocusable(true); fondo.focus(); await esperar(300); m['sin foco'] = await paso(w); fondo.setFocusable(false); w.focus();
    w.setPosition(260, 140); m.movida = await paso(w);
    w.setSize(760, 520); await esperar(300); m.redimensionada = await paso(w);
    await pintar('repeating-linear-gradient(90deg,#fff 0 6px,#000 6px 12px)');
    const img = await captura(w); m['contraste de rayas'] = Math.round(zona(img).contraste);
    fs.writeFileSync(`resultados/${modo}.png`, img.toPNG());
    const antes = w.getBounds(), sis = await win32(w);
    w.maximize(); await esperar(700); m.maximizada = await paso(w);
    const mb = w.getBounds(), wa = d.workArea;
    sis.isMaximized = w.isMaximized(); sis.respetaBarra = mb.y + mb.height <= wa.y + wa.height + 12;
    w.unmaximize(); await esperar(700); m.restaurada = await paso(w);
    sis.restauraTam = JSON.stringify(w.getBounds()) === JSON.stringify(antes);
    if (modo === 'transparente') { // un solo tipo de ventana con desenfoque activable
      await pintar('repeating-linear-gradient(90deg,#fff 0 6px,#000 6px 12px)');
      const c = async () => Math.round(zona(await captura(w)).contraste);
      const sin = await c();
      const volver = {
        none: () => w.setBackgroundMaterial('none'),
        'none + color': () => { w.setBackgroundMaterial('none'); w.setBackgroundColor('#00000000'); },
        'auto + color': () => { w.setBackgroundMaterial('auto'); w.setBackgroundColor('#00000000'); },
        'none + ocultar/mostrar': () => { w.setBackgroundMaterial('none'); w.hide(); w.showInactive(); },
      };
      const boton = async () => { await js(w, "document.getElementById('desenfoque').click()"); await esperar(500); return c(); };
      const con1 = await boton(), sin1 = await boton();
      comprobar('casilla de desenfoque: activar y desactivar', con1 < 10 && sin1 > 40, { con1, sin1 });
      const r = {};
      for (const [k, f] of Object.entries(volver)) {
        w.setBackgroundMaterial('acrylic'); await esperar(400); const con = await c();
        f(); await esperar(500); r[k] = [con, await c()];
        await pintar('#f00'); r[k].push(Math.round(zona(await captura(w)).r)); await pintar('repeating-linear-gradient(90deg,#fff 0 6px,#000 6px 12px)');
      }
      comprobar('activar desenfoque en vivo', sin > 40 && r.none[0] < 10, { sin });
      console.log('volver a sin desenfoque [con, después, rojo]:', JSON.stringify(r));
    }
    m.fps = await js(w, `(async()=>{let n=0;const t=performance.now();while(performance.now()-t<2000){prueba.term.write('línea de prueba \\x1b[32mcolor\\x1b[0m 0123456789\\r\\n'.repeat(20));await new Promise(requestAnimationFrame);n++}return Math.round(n/2)})()`);
    console.log(JSON.stringify(m), JSON.stringify(sis));
    if (modo !== 'opaca') for (const e of ['normal', 'sin foco', 'movida', 'redimensionada', 'maximizada', 'restaurada']) comprobar(`${modo}: se ve el fondo · ${e}`, m[e] > 0.1, m[e]);
    comprobar(`${modo}: opacidad 100 = opaco`, m['opacidad 100'] < 0.03, m['opacidad 100']);
    comprobar(`${modo}: redimensionable y maximizable`, sis.esquina === 'True' && sis.maximizable === 'True' && sis.isMaximized && sis.respetaBarra && sis.restauraTam, sis);
    w.destroy(); await esperar(300);
  }
  fondo.destroy();
});
