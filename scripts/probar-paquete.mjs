// Abre la aplicación ya empaquetada, con sus protecciones activas, y ejecuta un comando real.
// Uso: node scripts/probar-paquete.mjs [ruta del ejecutable]
import './motivo.mjs';
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exe = process.argv[2] ?? path.resolve('dist/win-arm64-unpacked/ocrterminal.exe');
const datos = mkdtempSync(path.join(os.tmpdir(), 'ocr-paq-')), puerto = 40000 + Math.floor(Math.random() * 20000);
const b = readFileSync(exe).subarray(0, 4096), arch = b.readUInt16LE(b.readUInt32LE(60) + 4) === 0xaa64 ? 'arm64' : 'x64';
const nativos = readdirSync(path.join(path.dirname(exe), 'resources/app.asar.unpacked/node_modules/node-pty/prebuilds'));
if (nativos.join() !== `win32-${arch}`) throw new Error(`Binarios de otra arquitectura: ${nativos}`);
const p = spawn(exe, [`--remote-debugging-port=${puerto}`], { env: { ...process.env, OCR_DATOS: datos }, stdio: 'ignore' });
try {
  let nav; for (let i = 0; !nav; i++) { try { nav = await chromium.connectOverCDP(`http://127.0.0.1:${puerto}`); } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 250)); } }
  const pag = nav.contexts()[0].pages()[0];
  await pag.locator('.xterm-rows').getByText(/\S/).first().waitFor({ timeout: 20000 });
  await pag.locator('.xterm-helper-textarea').focus(); await pag.keyboard.type('echo ñandú'); await pag.keyboard.press('Enter');
  await pag.getByRole('article', { name: 'echo ñandú: Correcto' }).waitFor({ timeout: 20000 });
  console.log(`Paquete ${arch} correcto`);
  await nav.close();
} finally { p.kill(); }
