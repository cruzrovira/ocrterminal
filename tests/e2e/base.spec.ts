import { abrir, ejecutar, expect, test } from './app.ts';

test('ejecuta un comando y crea su bloque', async ({ pagina }) => {
  await ejecutar(pagina, 'echo ñandú');
  await expect(pagina.getByRole('article', { name: 'echo ñandú: Correcto' })).toBeVisible({ timeout: 20000 });
  await expect(pagina.locator('.xterm-rows')).toContainText('ñandú');
});
test('un error se marca con su código', async ({ pagina }) => {
  await ejecutar(pagina, 'cmd /c exit 7');
  await expect(pagina.getByRole('article', { name: 'cmd /c exit 7: Error 7' })).toBeVisible({ timeout: 20000 });
});
test('cambia a inglés sin reiniciar y lo recuerda', async ({ pagina, app, datos }) => {
  await pagina.getByRole('button', { name: 'Abrir ajustes' }).click();
  await pagina.getByLabel('Idioma').selectOption('en');
  await expect(pagina.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(pagina.getByRole('button', { name: 'Close' })).toBeVisible();
  await app.close();
  const otra = await abrir(datos);
  await expect(otra.pagina.getByRole('button', { name: 'Open settings' })).toBeVisible();
  await otra.app.close();
});
test('la opacidad se aplica al momento y no al texto', async ({ pagina }) => {
  await pagina.getByRole('button', { name: 'Abrir ajustes' }).click();
  await pagina.getByLabel('Opacidad').fill('30');
  await expect(pagina.locator('#raiz')).toHaveCSS('background-color', 'rgba(16, 18, 24, 0.3)');
  await expect(pagina.locator('#raiz')).toHaveCSS('opacity', '1');
});
test('la interfaz no tiene acceso a Node', async ({ pagina }) => {
  expect(await pagina.evaluate(() => [typeof (globalThis as { require?: unknown }).require, typeof (globalThis as { process?: unknown }).process])).toEqual(['undefined', 'undefined']);
});
