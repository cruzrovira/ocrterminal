// Todas las comprobaciones previas a integrar. Tipos, unitarias y compilación van a la vez.
import { spawn } from 'node:child_process';
const correr = (n, c) => new Promise((ok) => {
  let s = ''; const t = Date.now(); const p = spawn(c, { shell: true });
  p.stdout.on('data', (d) => (s += d)); p.stderr.on('data', (d) => (s += d));
  p.on('close', (k) => { console.log(`${k ? 'FALLA' : 'BIEN '} ${n} (${((Date.now() - t) / 1000).toFixed(1)} s)`); if (k) console.log(s.slice(-6000)); ok(!k); });
});
const base = await Promise.all([correr('tipos', 'pnpm -s tipos'), correr('unitarias e integración', 'pnpm -s test'), correr('compilación', 'pnpm -s build')]);
const e2e = base.every(Boolean) && (await correr('extremo a extremo', 'pnpm -s exec playwright test'));
process.exit(e2e ? 0 : 1);
