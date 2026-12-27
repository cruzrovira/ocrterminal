// Crea los instaladores y portables en «dist», y deja solo los nuevos: sin versiones anteriores ni carpetas intermedias.
// Si algo falla, los anteriores se conservan. Uso: pnpm empaquetar [--conservar]  (--conservar deja las carpetas intermedias)
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { limpiarDist } from './limpiar-dist.mjs';

const conservar = process.argv.includes('--conservar'), inicio = Date.now();
const correr = (c) => spawnSync(c, { shell: true, stdio: 'inherit' }).status === 0;
const bien = correr('pnpm build') && correr('pnpm --filter @ocr/desktop exec electron-builder --win --publish never');
if (!conservar) {
  const { borrados, fallos } = limpiarDist('dist', { desde: bien ? inicio : 0 });
  if (borrados.length) console.log(`Borrado: ${borrados.join(', ')}`);
  if (fallos.length) console.warn(`No se pudo borrar: ${fallos.join(', ')}. ¿Está abierto?`);
}
if (!bien) { console.error('No se crearon los instaladores; los anteriores siguen en «dist».'); process.exit(1); }
console.log(`Versión ${JSON.parse(readFileSync('apps/desktop/package.json', 'utf8')).version} en «dist»:\n${readdirSync('dist').filter((n) => n.endsWith('.exe')).map((n) => `  ${n}`).join('\n')}`);
