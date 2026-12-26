import { execFile } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Shell } from '@ocr/contracts';

/** lstat y no exists: los accesos de Microsoft Store (WindowsApps) son enlaces que Node no puede seguir. */
const existe = (p: string) => { try { lstatSync(p); return true; } catch { return false; } };
const enPath = (exe: string) => (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe)).find((p) => existe(p));

function distros(): Promise<string[]> {
  return new Promise((ok) => {
    const wsl = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\wsl.exe');
    if (!existe(wsl)) return ok([]);
    execFile(wsl, ['--list', '--quiet'], { encoding: 'buffer', timeout: 5000, windowsHide: true }, (e, s) =>
      ok(e ? [] : s.toString('utf16le').split(/\r?\n/).map((d) => d.replaceAll('\0', '').trim()).filter((d) => d && !/^docker-desktop/.test(d))));
  });
}

/** Servidores con nombre propio en la configuración de SSH; se omiten los patrones (`*`, `?`, `!`). */
export function servidoresSsh(config: string): string[] {
  const nombres = config.split(/\r?\n/).flatMap((l) => /^\s*Host(?:\s+|\s*=\s*)(.+)$/i.exec(l)?.[1]!.replace(/\s#.*$/, '').split(/\s+/) ?? []).map((n) => n.replace(/^"(.*)"$/, '$1'));
  return [...new Set(nombres)].filter((n) => /^\w[\w.@-]*$/.test(n));
}

/** Shells compatibles, en orden de preferencia. cmd.exe queda fuera, igual que en Warp. */
export async function detectarShells(): Promise<Shell[]> {
  const r: Shell[] = [];
  const pwsh = [path.join(process.env.ProgramFiles ?? '', 'PowerShell\\7\\pwsh.exe')].find((p) => existe(p)) ?? enPath('pwsh.exe');
  if (pwsh) r.push({ id: 'pwsh', nombre: 'PowerShell 7', tipo: 'pwsh', ruta: pwsh });
  const ps5 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  if (existe(ps5)) r.push({ id: 'powershell', nombre: 'Windows PowerShell', tipo: 'powershell', ruta: ps5 });
  const git = enPath('git.exe');
  const bash = [
    ...(git ? [path.resolve(path.dirname(git), '..\\bin\\bash.exe'), path.resolve(path.dirname(git), '..\\..\\bin\\bash.exe')] : []),
    path.join(process.env.ProgramFiles ?? '', 'Git\\bin\\bash.exe'), path.join(process.env.LOCALAPPDATA ?? '', 'Programs\\Git\\bin\\bash.exe'),
  ].find((p) => existe(p));
  if (bash) r.push({ id: 'bash', nombre: 'Git Bash', tipo: 'bash', ruta: bash });
  for (const d of await distros()) r.push({ id: `wsl:${d}`, nombre: `WSL · ${d}`, tipo: 'wsl', distro: d, ruta: path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\wsl.exe') });
  const ssh = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\OpenSSH\\ssh.exe');
  if (existe(ssh)) {
    let config = ''; try { config = readFileSync(path.join(os.homedir(), '.ssh', 'config'), 'utf8'); } catch { /* sin configuración */ }
    for (const h of servidoresSsh(config)) r.push({ id: `ssh:${h}`, nombre: `SSH · ${h}`, tipo: 'ssh', servidor: h, ruta: ssh });
  }
  return r;
}
