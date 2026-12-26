import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const escritorio = path.resolve(import.meta.dirname, '../../apps/desktop');
const electron = createRequire(path.join(escritorio, 'package.json'))('electron') as unknown as string;

export async function abrir(datos: string, env: Record<string, string> = {}) {
  const app = await _electron.launch({ executablePath: electron, args: ['--disable-features=CalculateNativeWinOcclusion', escritorio], env: { ...process.env, ...env, OCR_DATOS: datos } as Record<string, string> });
  const pagina = await app.firstWindow();
  return { app, pagina };
}
export const carpeta = (ajustes?: object) => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'ocr-e2e-'));
  if (ajustes) writeFileSync(path.join(d, 'ajustes.json'), JSON.stringify(ajustes));
  return d;
};
export const test = base.extend<{ ajustes: object; datos: string; app: ElectronApplication; pagina: Page }>({
  ajustes: [{}, { option: true }],
  datos: async ({ ajustes }, usar) => usar(carpeta(ajustes)),
  app: async ({ datos }, usar) => { const { app } = await abrir(datos); await usar(app); await app.close(); },
  pagina: async ({ app }, usar) => usar(await app.firstWindow()),
});
export { expect } from '@playwright/test';
/** Escribe en la terminal cuando está lista. */
export async function ejecutar(p: Page, comando: string) {
  await p.locator('.xterm-rows').getByText(/\S/).first().waitFor();
  await p.locator('.xterm-helper-textarea').focus();
  await p.keyboard.type(comando); await p.keyboard.press('Enter');
}
