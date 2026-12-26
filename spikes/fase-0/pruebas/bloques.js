const { esperar, js, hasta, escribir, lista, listo, ejecutar, comprobar, correr } = require('./comun');
const { crearVentana } = require('../src/ventana');
correr(async () => {
  const w = crearVentana('transparente', { conptyDll: !process.argv.includes('--conpty-sistema') });
  await listo(w);
  const parte = process.argv.find((a) => a.startsWith('--parte='))?.slice(8);
  let b, l, n;
  if (!parte || parte === '1') {
  b = await ejecutar(w, 'echo hola');
  comprobar('comando y salida', b.comando === 'echo hola' && b.salida === 'hola' && b.codigo === 0, b);
  b = await ejecutar(w, 'cmd /c "echo x & exit 3"'); comprobar('código nativo 3', b.codigo === 3 && b.salida.trim() === 'x', b);
  b = await ejecutar(w, 'echo $LASTEXITCODE'); comprobar('LASTEXITCODE se conserva', b.salida === '3', b);
  b = await ejecutar(w, 'Get-Item C:/no-existe'); comprobar('error de cmdlet = 1, no 3', b.codigo === 1, b.codigo);
  b = await ejecutar(w, 'echo "ñandú, acción, ¿qué? 日本 🚀"'); comprobar('tildes, eñes y emoji', b.salida === 'ñandú, acción, ¿qué? 日本 🚀', b);
  b = await ejecutar(w, '[Console]::Write("sin salto")'); comprobar('salida sin salto final', b.salida === 'sin salto', b);
  b = await ejecutar(w, '$null'); comprobar('salida vacía', b.salida === '', b);
  b = await ejecutar(w, '"a" * 300'); comprobar('línea larga sin cortes', b.salida === 'a'.repeat(300), b.salida.length);
  b = await ejecutar(w, 'if (1) {\recho dos\r}'); comprobar('comando multilínea', /\n/.test(b.comando) && b.salida === 'dos', b);
  }
  if (!parte || parte === '2') {
  b = await ejecutar(w, '1..3000'); l = b.salida.split('\n'); comprobar('3000 líneas íntegras', l.length === 3000 && l.every((v, i) => v === String(i + 1)), { lineas: l.length, malas: l.map((v, i) => [i + 1, v]).filter(([i, v]) => v !== String(i)).slice(0, 5) });
  }
  if (!parte || parte === '3') {
  n = (await lista(w)).length; await escribir(w, '\r\r'); await esperar(800);
  comprobar('Intro vacío no crea bloques', (await lista(w)).length === n);
  b = await ejecutar(w, 'Start-Sleep 30', { durante: async () => { await esperar(1200); await escribir(w, '\x03'); } }); comprobar('Ctrl+C en cmdlet = 130', b.codigo === 130, b.codigo);
  b = await ejecutar(w, 'ping -n 30 127.0.0.1', { durante: async () => { await esperar(1500); await escribir(w, '\x03'); } }); comprobar('Ctrl+C en programa nativo ≠ 0', b.codigo !== 0, b.codigo);
  b = await ejecutar(w, '1..40 | % { $_; Start-Sleep -m 50 }', { durante: async () => { for (const a of [700, 1200, 850]) { await esperar(400); w.setSize(a, 500); } } });
  l = b.salida.split('\n'); comprobar('redimensionar durante la salida', l.length === 40 && l[0] === '1' && l[39] === '40', { lineas: l.length, inicio: l.slice(0, 3), fin: l.slice(-3) });
  b = await ejecutar(w, 'echo después'); comprobar('bloque correcto tras redimensionar', b.salida === 'después', b);
  }
  if (!parte || parte === '4') {
  await ejecutar(w, '1..12000', { ms: 40000 }); b = (await lista(w)).at(-1); comprobar('salida mayor que el historial se marca truncada', b.truncado && b.salida.endsWith('12000'), b.truncado);
  await ejecutar(w, 'cls'); b = await ejecutar(w, 'echo limpio'); comprobar('funciona tras cls', b.salida === 'limpio', b);
  w.moveTop(); await ejecutar(w, 'Get-Item C:/no-existe'); await ejecutar(w, 'Get-Date'); await esperar(400);
  if (process.argv.includes('--captura')) require('node:fs').writeFileSync('resultados/bloques.png', (await w.webContents.capturePage()).toPNG());
  }
});
