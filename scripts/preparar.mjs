// Descarga Electron para la arquitectura real del equipo. Un Node x64 emulado en Windows ARM64
// declara process.arch = 'x64', y se instalaría un Electron emulado.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const arm = process.arch === 'arm64' || /ARMv8|ARM64/i.test(`${process.env.PROCESSOR_IDENTIFIER} ${process.env.PROCESSOR_ARCHITEW6432}`);
const arch = process.env.ELECTRON_INSTALL_ARCH ?? (arm ? 'arm64' : 'x64');
const requerir = createRequire(path.resolve('apps/desktop/package.json'));
const dir = path.dirname(requerir.resolve('electron/package.json'));
const exe = path.join(dir, 'dist/electron.exe');

const actual = () => {
  if (!existsSync(exe)) return null;
  const b = readFileSync(exe).subarray(0, 4096);
  return b.readUInt16LE(b.readUInt32LE(60) + 4) === 0xaa64 ? 'arm64' : 'x64';
};
if (actual() !== arch) {
  if (existsSync(path.join(dir, 'dist'))) rmSync(path.join(dir, 'dist'), { recursive: true });
  execFileSync(process.execPath, [path.join(dir, 'install.js')], { stdio: 'inherit', env: { ...process.env, ELECTRON_INSTALL_ARCH: arch, npm_config_arch: arch } });
}
if (actual() !== arch) throw new Error(`Electron no quedó instalado para ${arch}`);
console.log(`Electron listo (${arch})`);
