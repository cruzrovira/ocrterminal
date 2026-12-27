import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { abrir, carpeta, expect, test } from './app.ts';

const panel = (p: Page) => p.locator('.vista:not(.escondida) [role=group][aria-current=true]');
const editor = (p: Page) => panel(p).getByRole('textbox', { name: 'Comando' });
const filas = (p: Page) => panel(p).locator('.xterm-rows');
const bloque = (p: Page, nombre: string) => p.getByRole('article', { name: nombre });
const fantasma = (p: Page) => panel(p).locator('.cm-fantasma');
const paleta = (p: Page) => p.getByRole('combobox', { name: 'Paleta de comandos' });
const listo = (p: Page) => expect(editor(p)).toBeVisible({ timeout: 20000 });

async function escribir(p: Page, texto: string) {
  await listo(p); await editor(p).click();
  await p.keyboard.type(texto);
}
async function ejecutar(p: Page, comando: string) {
  await escribir(p, comando); await p.keyboard.press('Enter');
  await expect(bloque(p, `${comando}: Correcto`)).toBeVisible({ timeout: 20000 });
  await listo(p);
}
async function limpiar(p: Page) { await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace'); }
async function elegir(p: Page, consulta: string, opcion: string | RegExp) {
  await p.keyboard.press('Control+Shift+P');
  await paleta(p).fill(consulta);
  await expect(p.getByRole('option').first()).toContainText(opcion);
  await paleta(p).press('Enter');
}
/** Carpeta de trabajo con subcarpetas cuyos nombres llevan espacios. */
function trabajo() {
  const d = mkdtempSync(path.join(os.tmpdir(), 'ocr-trabajo-'));
  for (const n of ['mis docs', 'mis fotos', 'solo una carpeta']) mkdirSync(path.join(d, n));
  return d;
}

test('la paleta ejecuta acciones, muestra atajos, acota por prefijo y devuelve el foco', async ({ pagina }) => {
  await ejecutar(pagina, 'echo guardado-en-historial');
  await pagina.keyboard.press('Control+Shift+P');
  await expect(paleta(pagina)).toBeFocused();
  await expect(pagina.getByRole('option', { name: /Dividir a la derecha/ })).toContainText('Ctrl+Shift+D');
  // Sin bloque seleccionado no se ofrecen sus acciones.
  await expect(pagina.getByRole('option', { name: /Copiar salida/ })).toHaveCount(0);
  await paleta(pagina).press('Escape');
  await expect(paleta(pagina)).toHaveCount(0);
  await expect(editor(pagina)).toBeFocused();

  await elegir(pagina, 'divder', 'Dividir a la derecha');
  await expect(pagina.locator('.panel-terminal')).toHaveCount(2);
  await listo(pagina);

  await pagina.keyboard.press('Control+Shift+P');
  await paleta(pagina).fill('h:');
  await expect(pagina.getByRole('option')).toHaveText([/echo guardado-en-historial/]);
  await paleta(pagina).fill('>historial');
  await expect(pagina.getByRole('option').filter({ hasText: 'echo' })).toHaveCount(0);
  await paleta(pagina).fill('w:');
  await expect(pagina.getByRole('option')).toHaveCount(0);
  await paleta(pagina).fill('ghist');
  await expect(pagina.getByRole('option').first()).toContainText('echo guardado-en-historial');
  await paleta(pagina).press('Enter');
  await expect(editor(pagina)).toHaveText('echo guardado-en-historial');
  await expect(editor(pagina)).toBeFocused();
  // Solo se ha puesto en el editor.
  await expect(bloque(pagina, 'echo guardado-en-historial: Correcto')).toHaveCount(1);
});

test('mientras hay un programa en curso, el texto espera al prompt sin llegarle', async ({ pagina }) => {
  await ejecutar(pagina, 'echo para-luego');
  await escribir(pagina, '$x = Read-Host Dato'); await pagina.keyboard.press('Enter');
  await expect(filas(pagina)).toContainText('Dato:', { timeout: 20000 });
  await elegir(pagina, 'h:para-luego', 'echo para-luego');
  await expect(pagina.getByRole('status').filter({ hasText: 'programa en curso' })).toBeVisible();
  await pagina.keyboard.type('respuesta'); await pagina.keyboard.press('Enter');
  await expect(editor(pagina)).toHaveText('echo para-luego', { timeout: 20000 });
  await expect(filas(pagina)).toContainText('Dato: respuesta');
  await expect(filas(pagina)).not.toContainText('Dato: echo');
});

test('Tab completa una sola opción o abre la lista, con carpetas con espacios', async ({ pagina }) => {
  await ejecutar(pagina, `cd '${trabajo()}'`);
  await escribir(pagina, 'cd sol'); await pagina.keyboard.press('Tab');
  await expect(editor(pagina)).toHaveText('cd "solo una carpeta\\"');
  await limpiar(pagina);

  await pagina.keyboard.type('cd mi'); await pagina.keyboard.press('Tab');
  const lista = pagina.getByRole('listbox', { name: 'Sugerencias' });
  await expect(lista.getByRole('option')).toHaveText([/mis docs/, /mis fotos/]);
  await expect(editor(pagina)).toHaveText('cd "mis ');
  await pagina.keyboard.press('Escape');
  await expect(lista).toHaveCount(0);
  await expect(editor(pagina)).toBeFocused();
  await pagina.keyboard.press('Tab');
  await expect(lista).toBeVisible();
  await pagina.keyboard.press('ArrowDown'); await pagina.keyboard.press('Enter');
  await expect(editor(pagina)).toHaveText('cd "mis fotos\\"');
  await expect(lista).toHaveCount(0);

  // Con el editor vacío, Tab no retiene el foco.
  await limpiar(pagina);
  await pagina.keyboard.press('Tab');
  await expect(editor(pagina)).not.toBeFocused();
});

test('tras cd solo se sugieren carpetas que existen en la actual', async ({ pagina }) => {
  await ejecutar(pagina, `cd '${trabajo()}'`);
  await ejecutar(pagina, 'mkdir proyecto-uno'); await ejecutar(pagina, 'cd proyecto-uno');
  await escribir(pagina, 'cd pro'); await pagina.waitForTimeout(500);
  await expect(fantasma(pagina)).toHaveCount(0);
  await limpiar(pagina); await ejecutar(pagina, 'mkdir proyecto-dos');
  await escribir(pagina, 'cd pro'); await expect(fantasma(pagina)).toHaveText('yecto-dos\\');
});

test('sugiere en gris desde el historial y solo se envía si se acepta', async ({ pagina }) => {
  await ejecutar(pagina, 'echo sugerencia muy larga');
  await escribir(pagina, 'echo sug');
  await expect(fantasma(pagina)).toHaveText('erencia muy larga');
  await expect(fantasma(pagina)).toHaveAttribute('aria-hidden', 'true');
  await pagina.keyboard.press('Control+ArrowRight');
  await expect(fantasma(pagina)).toHaveText(' muy larga');
  await pagina.keyboard.press('ArrowRight');
  await expect(fantasma(pagina)).toHaveCount(0);
  await expect(editor(pagina)).toHaveText('echo sugerencia muy larga');
  await limpiar(pagina);
  await pagina.keyboard.type('echo sug');
  await expect(fantasma(pagina)).toBeVisible();
  await pagina.keyboard.press('End');
  await expect(editor(pagina)).toHaveText('echo sugerencia muy larga');
  await limpiar(pagina);
  await pagina.keyboard.type('echo su');
  await expect(fantasma(pagina)).toBeVisible();
  await pagina.keyboard.press('Enter');
  await expect(bloque(pagina, 'echo su: Correcto')).toBeVisible({ timeout: 20000 });
});

test('crea, usa y borra un workflow con parámetros; los del proyecto son de solo lectura', async ({ pagina }) => {
  const dir = trabajo();
  mkdirSync(path.join(dir, '.ocr/workflows'), { recursive: true });
  writeFileSync(path.join(dir, '.ocr/workflows/a.yaml'), 'nombre: Compilar todo\ncomando: pnpm build\n');
  await ejecutar(pagina, `cd '${dir}'`);

  await elegir(pagina, 'abrir workflows', 'Abrir workflows');
  const lado = pagina.getByRole('complementary', { name: 'Workflows' });
  await expect(lado.getByRole('listitem')).toHaveText([/Compilar todo\s*Proyecto/]);
  await expect(lado.getByRole('button', { name: /^(Editar|Borrar)/ })).toHaveCount(0);
  await lado.getByRole('button', { name: 'Nuevo workflow' }).click();
  await lado.getByLabel('Nombre', { exact: true }).fill('Saludar');
  await lado.getByLabel('Comando', { exact: true }).fill('echo {{saludo}} {{quien}}');
  await lado.getByLabel('Valor predeterminado de saludo').fill('hola');
  await lado.getByRole('button', { name: 'Guardar' }).click();
  await expect(lado.getByRole('listitem')).toHaveCount(2);

  await lado.getByRole('searchbox').fill('salu');
  await expect(lado.getByRole('listitem')).toHaveText([/Saludar\s*Personal/]);
  await lado.getByRole('button', { name: /^Saludar/ }).click();
  await expect(lado.getByRole('region', { name: 'Vista previa' })).toHaveText('echo hola {{quien}}');
  await lado.getByLabel('quien').fill('mundo');
  await expect(lado.getByRole('region', { name: 'Vista previa' })).toHaveText('echo hola mundo');
  await lado.getByRole('button', { name: 'Insertar' }).click();
  await expect(lado).toHaveCount(0);
  await expect(editor(pagina)).toHaveText('echo hola mundo');
  await expect(editor(pagina)).toBeFocused();
  await expect(bloque(pagina, 'echo hola mundo: Correcto')).toHaveCount(0);

  await elegir(pagina, 'w:salu', 'Saludar');
  await lado.getByRole('button', { name: 'Volver' }).click();
  await lado.getByRole('button', { name: 'Borrar Saludar' }).click();
  await lado.getByRole('alertdialog').getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(lado.getByRole('listitem')).toHaveCount(1);
  await lado.getByRole('searchbox').press('Escape');
  await expect(lado).toHaveCount(0);
  await expect(editor(pagina)).toBeFocused();
});

test('guarda como workflow el comando de un bloque seleccionado', async ({ pagina }) => {
  await ejecutar(pagina, 'echo desde-bloque');
  await pagina.keyboard.press('Control+ArrowUp');
  await elegir(pagina, 'guardar como', 'Guardar como workflow');
  const lado = pagina.getByRole('complementary', { name: 'Workflows' });
  await expect(lado.getByLabel('Comando', { exact: true })).toHaveValue('echo desde-bloque');
  await lado.getByLabel('Nombre', { exact: true }).fill('Del bloque');
  await lado.getByLabel('Nombre', { exact: true }).press('Enter');
  await expect(lado.getByRole('listitem')).toHaveText([/Del bloque/]);
});

test('el notebook se conserva al cerrar la app e inserta código sin ejecutarlo', async () => {
  const datos = carpeta();
  let { app, pagina } = await abrir(datos);
  await listo(pagina);
  await elegir(pagina, 'abrir notebooks', 'Abrir notebooks');
  let lado = pagina.getByRole('complementary', { name: 'Notebooks' });
  await lado.getByRole('button', { name: 'Nuevo notebook' }).click();
  const texto = () => lado.getByRole('textbox', { name: 'Texto del notebook en Markdown' });
  await texto().fill('# Despliegue\n\nPasos:\n\n- compilar\n\n```powershell\necho primera\necho segunda\n```\n');
  // Se cierra sin esperar al guardado automático.
  await app.close();

  ({ app, pagina } = await abrir(datos));
  await listo(pagina);
  await elegir(pagina, 'n:desp', 'Despliegue');
  lado = pagina.getByRole('complementary', { name: 'Notebooks' });
  await expect(lado.getByRole('heading', { name: 'Despliegue' })).toBeVisible();
  await expect(lado.getByRole('listitem')).toHaveText(['compilar']);
  await lado.getByRole('button', { name: 'Insertar en la terminal' }).click();
  await expect(editor(pagina).locator('.cm-line')).toHaveText(['echo primera', 'echo segunda']);
  await expect(editor(pagina)).toBeFocused();
  await expect(pagina.getByRole('article')).toHaveCount(0);

  // Cambiar de notebook justo después de escribir no pierde nada.
  await lado.getByRole('button', { name: 'Editar' }).click();
  await texto().fill('# Publicación\n\ncambiado');
  await lado.getByRole('button', { name: 'Todos' }).click();
  await lado.getByRole('button', { name: 'Nuevo notebook' }).click();
  await lado.getByRole('button', { name: 'Todos' }).click();
  await expect(lado.getByRole('listitem')).toHaveCount(2);
  await lado.getByRole('button', { name: 'Publicación', exact: true }).click();
  await expect(lado.getByText('cambiado')).toBeVisible();
  await app.close();
});

test.describe('en inglés', () => {
  test.use({ ajustes: { idioma: 'en' } });
  test('la paleta y los paneles están traducidos', async ({ pagina }) => {
    await expect(pagina.getByRole('textbox', { name: 'Command' })).toBeVisible({ timeout: 20000 });
    await pagina.keyboard.press('Control+Shift+P');
    const campo = pagina.getByRole('combobox', { name: 'Command palette' });
    await campo.fill('workflows');
    await expect(pagina.getByRole('option').first()).toContainText('Open workflows');
    await campo.press('Enter');
    const lado = pagina.getByRole('complementary', { name: 'Workflows' });
    await lado.getByRole('button', { name: 'New workflow' }).click();
    await expect(lado.getByText('Write parameters as {{nombre}}.')).toBeVisible();
    await pagina.keyboard.press('Control+Shift+P');
    await campo.fill('notebooks');
    await campo.press('Enter');
    await expect(pagina.getByRole('complementary', { name: 'Notebooks' }).getByRole('button', { name: 'New notebook' })).toBeVisible();
  });
});

test('la terminal no atrapa el foco con Tab mientras el editor está a la vista', async ({ pagina }) => {
  await expect(pagina.locator('.cm-content')).toBeVisible({ timeout: 20000 });
  const terminal = pagina.locator('.xterm-helper-textarea');
  for (const tecla of ['Tab', 'Shift+Tab']) { await terminal.focus(); await pagina.keyboard.press(tecla); await expect(terminal).not.toBeFocused(); }
});
