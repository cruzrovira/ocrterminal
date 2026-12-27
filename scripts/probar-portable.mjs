// Abre la versión portable dos veces y comprueba que ejecuta comandos, guarda sus datos al lado,
// los conserva y no toca los de la versión instalada. Uso: node scripts/probar-portable.mjs <portable.exe>
import './motivo.mjs';
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const usb = path.join(mkdtempSync(path.join(os.tmpdir(), 'ocr portátil ')), 'ocrterminal.exe'); copyFileSync(process.argv[2], usb);
const ajustes = path.join(path.dirname(usb), 'ocrterminal-datos', 'ajustes.json');
const instalada = path.join(process.env.APPDATA, 'ocrterminal'), fecha = () => (existsSync(instalada) ? statSync(instalada).mtimeMs : null), antes = fecha();
const env = { ...process.env }; delete env.OCR_DATOS;

// Carpetas temporales con la aplicación descomprimida (unos 240 MB): no debe quedar ninguna nueva al cerrar.
const temporales = () => readdirSync(os.tmpdir()).filter((d) => /^ns\w+\.tmp$/i.test(d) && existsSync(path.join(os.tmpdir(), d, 'app')));
const previas = new Set(temporales());

async function abrir(accion) {
  const puerto = 40000 + Math.floor(Math.random() * 20000), t = Date.now(), p = spawn(usb, [`--remote-debugging-port=${puerto}`], { env, stdio: 'ignore' });
  const fin = new Promise((ok) => p.on('exit', ok));
  try {
    let nav; for (let i = 0; !nav; i++) { try { nav = await chromium.connectOverCDP(`http://127.0.0.1:${puerto}`); } catch (e) { if (i > 240) throw e; await new Promise((r) => setTimeout(r, 250)); } }
    const pag = nav.contexts()[0].pages()[0]; await pag.locator('.cm-content').waitFor({ timeout: 30000 });
    console.log(`Abierta en ${((Date.now() - t) / 1000).toFixed(1)} s`);
    await accion(pag); await pag.evaluate(() => window.ocr.ventana('cerrar')).catch(() => {});
    await Promise.race([fin, new Promise((_, mal) => setTimeout(() => mal(new Error('No se cerró')), 30000))]);
  } catch (e) { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ya terminó */ } throw e; }
}
await abrir(async (pag) => {
  await pag.locator('.cm-content').click(); await pag.keyboard.type('echo ñandú'); await pag.keyboard.press('Enter');
  await pag.getByRole('article', { name: 'echo ñandú: Correcto' }).waitFor({ timeout: 20000 });
  await pag.evaluate(() => window.ocr.ajustes.guardar({ idioma: 'en' }));
});
if (JSON.parse(readFileSync(ajustes, 'utf8')).idioma !== 'en') throw new Error('No guardó los datos junto al ejecutable');
await abrir(async (pag) => {
  await pag.getByRole('textbox', { name: 'Command' }).waitFor({ timeout: 10000 });
  if (!(await pag.evaluate(() => window.ocr.historial.buscar('ñandú'))).length) throw new Error('No conservó el historial');
});
const restos = temporales().filter((d) => !previas.has(d));
if (restos.length) {
  const dentro = restos.map((d) => { try { return `${d}: ${readdirSync(path.join(os.tmpdir(), d, 'app'), { recursive: true }).slice(0, 8).join(', ')}`; } catch (e) { return `${d}: ${e.code}`; } });
  throw new Error(`Dejó archivos temporales. ${dentro.join(' | ')}`);
}
if (fecha() !== antes) throw new Error('Cambiaron los datos de la versión instalada (si la tienes abierta, ciérrala y repite)');
console.log('Portable correcta');
