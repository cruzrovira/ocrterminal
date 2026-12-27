import type { Page } from '@playwright/test';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { CLSID_SUELTA } from '../../apps/desktop/src/main/acceso.ts';
import { abrir, carpeta, expect, test } from './app.ts';

const vista = (p: Page) => p.locator('.vista:not(.escondida)');
const panel = (p: Page) => vista(p).locator('[role=group][aria-current=true]');
const editor = (p: Page) => panel(p).getByRole('textbox', { name: 'Comando' });
const pestanas = (p: Page) => p.getByRole('tab');
async function enEditor(p: Page, comando: string) {
  await expect(editor(p)).toBeVisible({ timeout: 20000 }); await editor(p).click();
  await p.keyboard.type(comando); await p.keyboard.press('Enter');
}
const terminado = (p: Page, comando: string, espera = 20000) => expect(panel(p).getByRole('article', { name: comando })).toBeVisible({ timeout: espera });

for (const shell of ['powershell', 'pwsh']) test.describe(shell, () => {
  test.use({ ajustes: { shell } });
  test('tras cambiar el ancho, la shell no escribe encima de otra línea', async ({ pagina }) => {
    test.slow();
    test.skip(!(await pagina.evaluate(() => window.ocr.terminal.shells())).some((s) => s.id === shell), 'Shell no instalada');
    // Líneas que al estrechar ocupan dos filas: ahí la terminal y Windows contaban distinto.
    await enEditor(pagina, "1..25 | % { 'x' * 100 }"); await terminado(pagina, '1..25');
    for (let i = 0; i < 4; i++) { await pagina.keyboard.press('Control+,'); await pagina.waitForTimeout(700); }
    await enEditor(pagina, "'fin' + 'al'"); await terminado(pagina, "'fin' + 'al'");
    const lineas = await panel(pagina).locator('.xterm-rows > div').allTextContents();
    expect(lineas.map((l) => l.trim())).toContain('final');
    expect(lineas.filter((l) => /x/.test(l) && !/^x+$/.test(l.trim()))).toEqual([]);
  });
});

test('recupera pestañas, divisiones y carpetas, también tras un cierre brusco', async () => {
  test.slow();
  const datos = carpeta({ shell: 'powershell' }), nombres = ['uno', 'dos', 'tres'];
  for (const n of nombres) mkdirSync(path.join(datos, n));
  let { app, pagina } = await abrir(datos);
  await enEditor(pagina, `cd '${path.join(datos, 'uno')}'`); await expect(pestanas(pagina)).toHaveText(['uno'], { timeout: 20000 });
  await pagina.keyboard.press('Control+Shift+T');
  await enEditor(pagina, `cd '${path.join(datos, 'dos')}'`); await expect(pestanas(pagina)).toHaveText(['uno', 'dos'], { timeout: 20000 });
  await pagina.keyboard.press('Control+Shift+D'); await expect(vista(pagina).getByRole('group')).toHaveCount(2);
  await enEditor(pagina, `cd '${path.join(datos, 'tres')}'`); await expect(pestanas(pagina)).toHaveText(['uno', 'tres'], { timeout: 20000 });
  await expect.poll(() => readFileSync(path.join(datos, 'espacio.json'), 'utf8')).toMatch(/uno[\s\S]*dos[\s\S]*tres/);
  // `app.process()` es un intermediario: hay que terminar el proceso principal de verdad.
  const fin = once(app.process(), 'exit'); process.kill(await app.evaluate(() => process.pid)); await fin;

  ({ app, pagina } = await abrir(datos));
  await expect(pestanas(pagina)).toHaveText(['uno', 'tres'], { timeout: 20000 });
  await expect(pestanas(pagina).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(vista(pagina).getByRole('group')).toHaveCount(2);
  // Con el ajuste desactivado se empieza de cero.
  await pagina.keyboard.press('Control+,'); await pagina.getByRole('checkbox', { name: 'Recuperar pestañas al abrir' }).uncheck();
  await expect.poll(() => pagina.evaluate(() => window.ocr.espacio.leer())).toBeNull();
  await app.close();
  ({ app, pagina } = await abrir(datos));
  await expect(editor(pagina)).toBeVisible({ timeout: 20000 }); await expect(pestanas(pagina)).toHaveCount(1);
  await app.close();
});

test('un archivo de pestañas dañado o con carpetas borradas no impide abrir', async () => {
  test.slow();
  const datos = carpeta(), abrirCon = async (texto: string) => {
    writeFileSync(path.join(datos, 'espacio.json'), texto);
    const { app, pagina } = await abrir(datos);
    await expect(editor(pagina)).toBeVisible({ timeout: 20000 }); await expect(pestanas(pagina)).toHaveCount(1); await app.close();
  };
  await abrirCon('{roto');
  await abrirCon(JSON.stringify({ actual: 0, pestanas: [{ arbol: { shellId: 'no-existe', cwd: 'Z:\\no\\existe' }, activo: 0 }] }));
});

test('avisa al terminar un comando largo en segundo plano y lleva a su panel', async ({ app, pagina }) => {
  await app.evaluate(({ BrowserWindow, Notification }) => {
    const g = globalThis as any; g.avisos = [];
    g.enfocada = false; BrowserWindow.getAllWindows()[0]!.isFocused = () => g.enfocada;
    // Se registran en lugar de enseñarlas en el escritorio de quien ejecuta las pruebas.
    Notification.prototype.show = function () { g.avisos.push(this); };
  });
  const avisos = () => app.evaluate(() => (globalThis as any).avisos.map((n: Electron.Notification) => [n.title, n.body]));
  await enEditor(pagina, 'echo corto'); await terminado(pagina, 'echo corto: Correcto');
  await enEditor(pagina, 'Start-Sleep 11'); await pagina.waitForTimeout(500);
  await pagina.keyboard.press('Control+Shift+T'); await expect(pestanas(pagina).nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect.poll(avisos, { timeout: 25000 }).toEqual([['Comando terminado', expect.stringMatching(/^Start-Sleep 11\nTardó 1\d s$/)]]);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]!; w.show = () => {}; w.focus = () => {}; (globalThis as any).avisos[0].emit('click'); });
  await expect(pestanas(pagina).nth(0)).toHaveAttribute('aria-selected', 'true');
  // Con la ventana en primer plano, o con el ajuste desactivado, no molesta.
  const largo = () => pagina.evaluate(() => window.ocr.avisos.comandoTerminado({ panel: 1, comando: 'x', codigo: 1, ms: 60000 }));
  await app.evaluate(() => { (globalThis as any).enfocada = true; }); await largo();
  await pagina.evaluate(() => window.ocr.ajustes.guardar({ avisarComandos: false })); await app.evaluate(() => { (globalThis as any).enfocada = false; }); await largo();
  await pagina.evaluate(() => window.ocr.ajustes.leer()); expect(await avisos()).toHaveLength(1);
  // No quedan rastros en el equipo: ni acceso en el menú Inicio ni entrada en el registro.
  const acceso = path.join(process.env.APPDATA!, 'Microsoft/Windows/Start Menu/Programs/Electron.lnk');
  const clave = () => spawnSync('reg.exe', ['query', `HKCU\\Software\\Classes\\CLSID\\${CLSID_SUELTA}`]).status;
  // Electron la escribe en segundo plano: puede tardar algo más que el aviso.
  await expect.poll(clave, { timeout: 15000 }).toBe(0); await expect.poll(() => existsSync(acceso)).toBe(false); await app.close(); expect(clave()).toBe(1); expect(existsSync(acceso)).toBe(false);
});

test('avisa de una versión nueva, abre las descargas y se puede omitir', async () => {
  let consultas = 0;
  const servidor = createServer((_q, r) => { consultas++; r.setHeader('content-type', 'application/json'); r.end('{"tag_name":"v99.1.0"}'); });
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r));
  const { app, pagina } = await abrir(carpeta(), { OCR_VERSIONES: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/` });
  const aviso = pagina.getByRole('status').filter({ hasText: 'Hay una versión nueva: 99.1.0' });
  await expect(aviso).toBeVisible();
  await app.evaluate(({ shell }) => { shell.openExternal = async (u) => { (globalThis as any).abierta = u; }; });
  await aviso.getByRole('button', { name: 'Ver descargas' }).click();
  await expect.poll(() => app.evaluate(() => (globalThis as any).abierta)).toBe('https://github.com/cruzrovira/ocrterminal/releases/latest');
  await aviso.getByRole('button', { name: 'Omitir esta versión' }).click(); await expect(aviso).toBeHidden();
  await pagina.reload(); await expect(editor(pagina)).toBeVisible({ timeout: 20000 }); await expect(aviso).toBeHidden();
  expect(consultas).toBe(1);
  await app.close(); servidor.close();
});

for (const shell of ['pwsh', 'bash']) test.describe(`teclas en ${shell}`, () => {
  test.use({ ajustes: { shell } });
  test('no se pierde ninguna letra al abrir, tras Intro ni tras cambiar el ancho', async ({ pagina }) => {
    test.slow();
    // Se teclea antes de que la shell exista.
    await expect(pagina.locator('.xterm-helper-textarea')).toBeFocused(); await pagina.keyboard.type('echo Al-abrir');
    await expect(editor(pagina)).toBeVisible({ timeout: 20000 }); await pagina.waitForTimeout(300);
    await pagina.keyboard.press('Enter'); await terminado(pagina, 'echo Al-abrir: Correcto');
    // Seguido del Intro anterior, sin esperar.
    await enEditor(pagina, 'sleep 2'); await pagina.keyboard.type('echo Seguido');
    await terminado(pagina, 'sleep 2: Correcto'); await expect(editor(pagina)).toBeVisible(); await pagina.waitForTimeout(300);
    await expect(editor(pagina)).toHaveText(/Escribe un comando/);
    await pagina.keyboard.press('Enter'); await terminado(pagina, 'echo Seguido: Correcto');
    // Intro sin nada no deja el editor oculto.
    await editor(pagina).click(); await pagina.keyboard.press('Enter'); await expect(editor(pagina)).toBeVisible({ timeout: 10000 });
    for (const ms of [0, 60, 250]) {
      await pagina.keyboard.press('Control+,'); await pagina.waitForTimeout(ms);
      await enEditor(pagina, `echo Ancho${ms}`); await terminado(pagina, `echo Ancho${ms}: Correcto`);
    }
  });
});

test('las acciones de un bloque caben en un panel estrecho', async ({ pagina }) => {
  test.slow();
  await expect(editor(pagina)).toBeVisible({ timeout: 20000 });
  for (let i = 0; i < 3; i++) { await pagina.keyboard.press('Control+Shift+D'); await expect(vista(pagina).getByRole('group')).toHaveCount(i + 2); await expect(editor(pagina)).toBeVisible({ timeout: 20000 }); }
  await enEditor(pagina, 'echo estrecho'); await terminado(pagina, 'echo estrecho: Correcto');
  const bloque = panel(pagina).getByRole('article', { name: 'echo estrecho' }), caja = (await bloque.boundingBox())!, borde = (await panel(pagina).boundingBox())!;
  await pagina.mouse.move(caja.x + 30, caja.y + caja.height - 6);
  for (const nombre of ['Copiar comando', 'Copiar salida', 'Volver a ejecutar', 'Preguntar a la IA', 'Guardar como workflow']) {
    const b = (await bloque.getByRole('button', { name: nombre }).boundingBox())!;
    expect(b.x, nombre).toBeGreaterThanOrEqual(borde.x); expect(b.x + b.width, nombre).toBeLessThanOrEqual(borde.x + borde.width);
  }
  await pagina.screenshot({ path: 'test-results/estrecho.png' });
  await bloque.getByRole('button', { name: 'Copiar comando' }).click(); await expect(bloque.getByRole('button', { name: 'Copiado' })).toBeVisible();
});

for (const shell of ['pwsh', 'bash']) test.describe(`carpeta en ${shell}`, () => {
  test.use({ ajustes: { shell } });
  test('la carpeta actual se ve sobre el editor y cambia con cd', async ({ pagina, datos }) => {
    const destino = path.join(datos, 'Mis notas'), carpetaActual = panel(pagina).locator('.carpeta'); mkdirSync(destino);
    await enEditor(pagina, `cd '${destino}'`);
    await expect(carpetaActual).toHaveText('Mis notas', { timeout: 20000 });
    await expect(panel(pagina).getByRole('img', { name: /^Carpeta actual: .*Mis notas$/ })).toBeVisible();
    // Con muchas líneas el editor se desplaza y la carpeta sigue a la vista.
    await editor(pagina).click(); for (let i = 0; i < 14; i++) await pagina.keyboard.press('Shift+Enter');
    await expect(carpetaActual).toBeInViewport({ ratio: 1 });
    await pagina.keyboard.press('Control+a'); await pagina.keyboard.press('Delete');
    await pagina.screenshot({ path: `test-results/carpeta-${shell}.png` });
    await enEditor(pagina, 'cd /'); await expect(carpetaActual).toHaveText(shell === 'pwsh' ? 'C:' : /\S/, { timeout: 20000 });
    await expect(carpetaActual).not.toHaveText('Mis notas');
  });
});
