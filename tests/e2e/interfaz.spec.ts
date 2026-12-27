import type { Page } from '@playwright/test';
import { ejecutar, expect, test } from './app.ts';

const panel = (p: Page) => p.locator('.vista:not(.escondida) [role=group][aria-current=true]');
const editor = (p: Page) => panel(p).getByRole('textbox', { name: 'Comando' });
const filas = (p: Page) => panel(p).locator('.xterm-rows');
const bloque = (p: Page, nombre: string) => p.getByRole('article', { name: nombre });
const listo = (p: Page) => expect(editor(p)).toBeVisible({ timeout: 20000 });
async function enEditor(p: Page, comando: string) {
  await listo(p); await editor(p).click();
  await p.keyboard.type(comando); await p.keyboard.press('Enter');
}

test('ejecuta desde el editor, en una línea y en varias', async ({ pagina }) => {
  await listo(pagina);
  await expect(editor(pagina)).toBeFocused();
  await enEditor(pagina, 'echo desde-editor');
  await expect(bloque(pagina, 'echo desde-editor: Correcto')).toBeVisible({ timeout: 20000 });
  await expect(editor(pagina)).toHaveText(/Escribe un comando/);
  await editor(pagina).click();
  await pagina.keyboard.type('echo linea-uno'); await pagina.keyboard.press('Shift+Enter'); await pagina.keyboard.type('echo linea-dos');
  await expect(editor(pagina).locator('.cm-line')).toHaveCount(2);
  await pagina.keyboard.press('Enter');
  await expect(filas(pagina)).toContainText(/linea-uno[\s\S]*linea-dos[\s\S]*linea-dos/, { timeout: 20000 });
});

test('el editor solo se ve en el prompt y la terminal sigue admitiendo escritura', async ({ pagina }) => {
  await enEditor(pagina, 'Start-Sleep 3');
  await expect(editor(pagina)).toBeHidden();
  await expect(panel(pagina).locator('.xterm-helper-textarea')).toBeFocused();
  await listo(pagina);
  await expect(editor(pagina)).toBeFocused();
  await enEditor(pagina, '$r = Read-Host Nombre');
  await expect(filas(pagina)).toContainText('Nombre:', { timeout: 20000 });
  await pagina.keyboard.type('Ana'); await pagina.keyboard.press('Enter');
  await expect(editor(pagina)).toBeFocused({ timeout: 20000 });
  await ejecutar(pagina, 'echo directo');
  await expect(bloque(pagina, 'echo directo: Correcto')).toBeVisible({ timeout: 20000 });
});

test('Ctrl+C sin selección limpia el editor y llega a la shell', async ({ pagina }) => {
  await listo(pagina);
  await editor(pagina).click();
  await pagina.keyboard.type('a medias'); await pagina.keyboard.press('Control+c');
  await expect(editor(pagina)).toHaveText(/Escribe un comando/);
  await enEditor(pagina, 'Start-Sleep 30');
  await expect(editor(pagina)).toBeHidden();
  // El editor se oculta al enviar; el bloque aparece cuando el comando ya está en marcha.
  await expect(bloque(pagina, 'Start-Sleep 30: En ejecución')).toBeVisible({ timeout: 20000 });
  await pagina.keyboard.press('Control+c');
  await expect(editor(pagina)).toBeVisible({ timeout: 15000 });
});

test('recorre el historial con las flechas y con Ctrl+R', async ({ pagina }) => {
  await enEditor(pagina, 'echo primero');
  await expect(bloque(pagina, 'echo primero: Correcto')).toBeVisible({ timeout: 20000 });
  await enEditor(pagina, 'echo segundo');
  await expect(bloque(pagina, 'echo segundo: Correcto')).toBeVisible({ timeout: 20000 });
  await pagina.keyboard.press('ArrowUp');
  await expect(editor(pagina)).toHaveText('echo segundo');
  await pagina.keyboard.press('ArrowUp');
  await expect(editor(pagina)).toHaveText('echo primero');
  await pagina.keyboard.press('ArrowDown'); await pagina.keyboard.press('ArrowDown');
  await expect(editor(pagina)).toHaveText(/Escribe un comando/);
  await pagina.keyboard.press('Control+r');
  const buscador = pagina.getByRole('combobox', { name: 'Buscar en el historial' });
  await buscador.fill('prim');
  await expect(pagina.getByRole('option')).toHaveText(['echo primero']);
  await buscador.press('Enter');
  await expect(editor(pagina)).toHaveText('echo primero');
  await expect(editor(pagina)).toBeFocused();
});

test('las pestañas conservan su sesión', async ({ pagina }) => {
  await enEditor(pagina, '$marca = "valor-de-la-primera"');
  await listo(pagina);
  await pagina.keyboard.press('Control+Shift+T');
  await expect(pagina.getByRole('tab')).toHaveCount(2);
  await expect(filas(pagina)).not.toContainText('valor-de-la-primera');
  await enEditor(pagina, 'echo otra');
  await expect(bloque(pagina, 'echo otra: Correcto')).toBeVisible({ timeout: 20000 });
  await pagina.keyboard.press('Control+Tab');
  await enEditor(pagina, 'echo "sigue $marca"');
  await expect(filas(pagina)).toContainText('sigue valor-de-la-primera', { timeout: 20000 });
  await pagina.getByRole('button', { name: /^Cerrar pestaña/ }).last().click();
  await expect(pagina.getByRole('tab')).toHaveCount(1);
  await expect(filas(pagina)).toContainText('sigue valor-de-la-primera');
});

test('el menú abre una pestaña con la shell elegida', async ({ pagina }) => {
  await listo(pagina);
  await pagina.getByRole('button', { name: 'Elegir shell' }).click();
  await pagina.getByRole('menuitem', { name: 'Windows PowerShell' }).click();
  await expect(pagina.getByRole('tab')).toHaveCount(2);
  await expect(pagina.getByRole('group', { name: 'Panel Windows PowerShell' })).toBeVisible();
  await enEditor(pagina, '$PSVersionTable.PSEdition');
  await expect(filas(pagina)).toContainText('Desktop', { timeout: 20000 });
});

test('dividir y cerrar paneles no reinicia las demás sesiones', async ({ pagina }) => {
  await enEditor(pagina, '$marca = "intacta"');
  await listo(pagina);
  await pagina.keyboard.press('Control+Shift+D');
  await expect(pagina.locator('.panel-terminal')).toHaveCount(2);
  await listo(pagina);
  await pagina.keyboard.press('Control+Shift+E');
  await expect(pagina.locator('.panel-terminal')).toHaveCount(3);
  await listo(pagina);
  const divisor = pagina.getByRole('separator').first();
  await divisor.focus(); await pagina.keyboard.press('ArrowLeft');
  await expect(divisor).toHaveAttribute('aria-valuenow', '46');
  const caja = (await divisor.boundingBox())!;
  await pagina.mouse.move(caja.x + caja.width / 2, caja.y + 100); await pagina.mouse.down();
  await pagina.mouse.move(caja.x + 120, caja.y + 100); await pagina.mouse.up();
  expect(Number(await divisor.getAttribute('aria-valuenow'))).toBeGreaterThan(52);
  await pagina.keyboard.press('Control+Alt+ArrowRight');
  await enEditor(pagina, 'echo "marca $marca"');
  await expect(filas(pagina)).toContainText('marca intacta', { timeout: 20000 });
  await pagina.keyboard.press('Control+Alt+ArrowRight');
  await pagina.keyboard.press('Control+Shift+W');
  await expect(pagina.locator('.panel-terminal')).toHaveCount(2);
  await expect(editor(pagina)).toBeFocused();
  await enEditor(pagina, 'echo "aún $marca"');
  await expect(filas(pagina)).toContainText('aún intacta', { timeout: 20000 });
});

test('selecciona bloques, copia y vuelve a ejecutar', async ({ pagina, app }) => {
  await enEditor(pagina, 'echo uno');
  await expect(bloque(pagina, 'echo uno: Correcto')).toBeVisible({ timeout: 20000 });
  await enEditor(pagina, 'echo dos');
  await expect(bloque(pagina, 'echo dos: Correcto')).toBeVisible({ timeout: 20000 });
  await listo(pagina);
  await pagina.keyboard.press('Control+ArrowUp');
  await expect(bloque(pagina, 'echo dos: Correcto')).toHaveAttribute('aria-current', 'true');
  await pagina.keyboard.press('Control+ArrowUp');
  const uno = bloque(pagina, 'echo uno: Correcto');
  await expect(uno).toHaveAttribute('aria-current', 'true');
  const portapapeles = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const previo = await portapapeles();
  await uno.getByRole('button', { name: 'Copiar comando' }).click();
  await expect.poll(portapapeles).toBe('echo uno');
  await uno.getByRole('button', { name: 'Copiar salida' }).click();
  await expect.poll(portapapeles).toBe('uno');
  await uno.getByRole('button', { name: 'Volver a ejecutar' }).click();
  await expect(uno).toHaveCount(2, { timeout: 20000 });
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), 'echo pegado');
  await listo(pagina); await editor(pagina).click();
  await pagina.keyboard.press('Control+Shift+V');
  await expect(editor(pagina)).toHaveText('echo pegado');
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), previo);
});

test('busca dentro de la terminal', async ({ pagina }) => {
  await enEditor(pagina, 'echo aguja; echo pajar; echo aguja');
  await expect(bloque(pagina, 'echo aguja; echo pajar; echo aguja: Correcto')).toBeVisible({ timeout: 20000 });
  await pagina.keyboard.press('Control+Shift+F');
  const campo = pagina.getByRole('textbox', { name: 'Buscar en la terminal' });
  await campo.fill('aguja');
  await expect(pagina.getByRole('search').getByRole('status')).toHaveText(/^\d\/4$/);
  await campo.fill('no-existe-esto');
  await expect(pagina.getByRole('search').getByRole('status')).toHaveText('Sin resultados');
  await campo.press('Escape');
  await expect(pagina.getByRole('search')).toHaveCount(0);
});

test('aplica tema claro, fuente y tamaño a las terminales abiertas', async ({ pagina }) => {
  await listo(pagina);
  await pagina.keyboard.press('Control+,');
  await pagina.getByLabel('Tema').selectOption('ocr-claro');
  await expect(pagina.locator('#raiz')).toHaveCSS('background-color', 'rgba(248, 249, 251, 0.85)');
  await expect(filas(pagina)).toHaveCSS('color', 'rgb(28, 32, 41)');
  await expect(pagina.locator('.xterm-scrollable-element')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const fuente = pagina.getByRole('combobox', { name: /^Fuente/ });
  await expect(fuente).toHaveValue('Cascadia Mono');
  // Todas las del sistema, sin repetir y separadas por tipo.
  // Con el equipo cargado, Windows tarda varios segundos en enumerarlas.
  await expect(fuente.locator('optgroup').first().getByText('Courier New', { exact: true })).toBeAttached({ timeout: 25000 });
  await expect(fuente.getByText('Cargando fuentes…')).toHaveCount(0);
  for (const f of ['Arial', 'Segoe UI', 'Webdings']) await expect(fuente.locator('optgroup').last().getByText(f, { exact: true })).toBeAttached();
  const todas = await fuente.locator('option').allTextContents(); expect(new Set(todas).size).toBe(todas.length);
  await fuente.selectOption('Arial'); await expect(filas(pagina)).toHaveCSS('font-family', /^"?Arial/);
  await fuente.selectOption('Consolas');
  await expect(pagina.locator('.editor .cm-scroller')).toHaveCSS('font-family', /^"?Consolas/);
  await pagina.getByLabel('Tamaño de fuente').fill('19');
  await expect(filas(pagina)).toHaveCSS('font-size', '19px');
  await expect(filas(pagina)).toHaveCSS('font-family', /^"?Consolas/);
});

test('los paneles laterales cambian de ancho con ratón y teclado, y lo recuerdan', async ({ pagina }) => {
  await listo(pagina); await pagina.keyboard.press('Control+,');
  const panel = pagina.getByRole('complementary', { name: 'Ajustes' }), tirador = pagina.getByRole('separator', { name: 'Ancho del panel' });
  const ancho = () => panel.evaluate((e) => Math.round(e.getBoundingClientRect().width)), columnas = async () => (await filas(pagina).boundingBox())!.width;
  expect(await ancho()).toBe(330); const antes = await columnas();
  const c = (await tirador.boundingBox())!, x = c.x + c.width / 2;
  await pagina.mouse.move(x, 300); await pagina.mouse.down(); await pagina.mouse.move(x - 60, 300); await pagina.mouse.move(x - 120, 300); await pagina.mouse.up();
  await expect.poll(ancho).toBe(450); await expect.poll(columnas).toBeLessThan(antes);
  await tirador.focus(); await pagina.keyboard.press('ArrowRight'); await expect.poll(ancho).toBe(426);
  await pagina.reload(); await listo(pagina); await pagina.keyboard.press('Control+,'); await expect.poll(ancho).toBe(426);
  // Al máximo, la terminal conserva un ancho útil.
  const d = (await tirador.boundingBox())!; await pagina.mouse.move(d.x + 4, 300); await pagina.mouse.down(); await pagina.mouse.move(5, 300); await pagina.mouse.up();
  await expect.poll(() => pagina.locator('.espacio').evaluate((e) => Math.round(e.getBoundingClientRect().width))).toBe(200);
  await tirador.dblclick(); await expect.poll(ancho).toBe(330);
});

test('colorea el comando mientras se escribe', async ({ pagina }) => {
  await listo(pagina); await editor(pagina).click();
  await pagina.keyboard.type('git commit -m "hola $env:USERNAME" | sort');
  const ed = editor(pagina);
  await expect(ed.locator('.tk-comando')).toHaveText(['git', 'sort']); await expect(ed.locator('.tk-opcion')).toHaveText('-m');
  await expect(ed.locator('.tk-variable')).toHaveText('$env:USERNAME');
  const color = (c: string) => ed.locator(c).first().evaluate((e) => getComputedStyle(e).color);
  expect(new Set([await color('.tk-comando'), await color('.tk-opcion'), await color('.tk-cadena'), await color('.tk-variable')]).size).toBe(4);
  await expect(ed).toHaveText('git commit -m "hola $env:USERNAME" | sort');
});

for (const shell of ['pwsh', 'powershell', 'bash']) test.describe(`limpiar en ${shell}`, () => {
  test.use({ ajustes: { shell } });
  test('Ctrl+L vacía la pantalla sin perder lo escrito ni lo anterior; Ctrl+Mayús+K lo borra todo', async ({ pagina }) => {
    await enEditor(pagina, 'echo antes-de-limpiar');
    await expect(bloque(pagina, 'echo antes-de-limpiar: Correcto')).toBeVisible({ timeout: 20000 });
    await listo(pagina); await pagina.keyboard.type('a medias'); await pagina.keyboard.press('Control+l');
    await expect(filas(pagina)).not.toContainText('antes-de-limpiar'); await expect(bloque(pagina, 'echo antes-de-limpiar: Correcto')).toHaveCount(0);
    await expect(editor(pagina)).toHaveText('a medias'); await expect(editor(pagina)).toBeFocused();
    // El prompt vuelve arriba y no abajo ni partido.
    const primera = () => filas(pagina).evaluate((e) => [...e.children].findIndex((f) => f.textContent!.trim()));
    await expect.poll(primera).toBeLessThan(2); await expect.poll(primera).toBeGreaterThanOrEqual(0);
    await pagina.screenshot({ path: `test-results/limpiar-${shell}.png` });
    await pagina.keyboard.press('Control+c'); await enEditor(pagina, 'echo despues');
    await expect(bloque(pagina, 'echo despues: Correcto')).toBeVisible({ timeout: 20000 });
    await listo(pagina); await pagina.keyboard.press('Control+ArrowUp'); await pagina.keyboard.press('Control+ArrowUp');
    await expect(bloque(pagina, 'echo antes-de-limpiar: Correcto')).toBeVisible();
    await pagina.keyboard.press('Control+Shift+K');
    await expect(pagina.getByRole('article')).toHaveCount(0); await expect(filas(pagina)).not.toContainText('despues');
    await pagina.mouse.move(300, 200); await pagina.mouse.wheel(0, -3000); await expect(filas(pagina)).not.toContainText('antes-de-limpiar');
    await enEditor(pagina, 'echo final'); await expect(bloque(pagina, 'echo final: Correcto')).toBeVisible({ timeout: 20000 });
  });
});

test('atajos de edición y tamaño de letra', async ({ pagina }) => {
  await listo(pagina); await editor(pagina).click();
  await pagina.keyboard.type('uno dos tres'); await pagina.keyboard.press('Control+w'); await expect(editor(pagina)).toHaveText('uno dos ');
  await pagina.keyboard.press('Home'); await pagina.keyboard.press('Control+ArrowRight'); await pagina.keyboard.press('Control+k'); await expect(editor(pagina)).toHaveText('uno');
  await pagina.keyboard.press('Control+u'); await expect(editor(pagina)).toHaveText(/Escribe un comando/);
  const tamano = () => pagina.evaluate(() => window.ocr.ajustes.leer().then((a) => a.tamanoFuente));
  const alto = async () => (await editor(pagina).boundingBox())!.height, antes = await alto();
  await pagina.keyboard.press('Control++'); await pagina.keyboard.press('Control+='); await expect.poll(tamano).toBe(16); await expect.poll(alto).toBeGreaterThan(antes);
  await pagina.keyboard.press('Control+-'); await expect.poll(tamano).toBe(15);
  await pagina.keyboard.press('Control+0'); await expect.poll(tamano).toBe(14);
});

test.describe('en inglés', () => {
  test.use({ ajustes: { idioma: 'en' } });
  test('la interfaz se muestra traducida', async ({ pagina }) => {
    await expect(pagina.getByRole('textbox', { name: 'Command' })).toBeVisible({ timeout: 20000 });
    await expect(pagina.getByRole('button', { name: 'New tab' })).toBeVisible();
    await expect(pagina.getByRole('button', { name: 'Choose shell' })).toBeVisible();
    await pagina.keyboard.press('Control+Shift+D');
    await expect(pagina.getByRole('separator', { name: 'Pane size' })).toBeVisible();
    await expect(pagina.getByRole('button', { name: 'Close pane' })).toHaveCount(2);
    await pagina.keyboard.press('Control+Shift+F');
    await expect(pagina.getByRole('textbox', { name: 'Search in terminal' })).toBeVisible();
  });
});
