import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as pty from 'node-pty';
import type { Shell } from '@ocr/contracts';
import ps1 from '../integracion/powershell.ps1?raw';
import sh from '../integracion/bash.sh?raw';

/** Escribe los scripts de integración en disco (dentro del paquete instalado no son accesibles para la shell). */
export function prepararIntegracion(dir: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'powershell.ps1'), `\uFEFF${ps1}`); // PowerShell 5.1 necesita BOM para leer UTF-8
  writeFileSync(path.join(dir, 'bash.sh'), sh.replaceAll('\r\n', '\n'));
}

const rutaWsl = (p: string) => p.replace(/^([A-Za-z]):/, (_, d: string) => `/mnt/${d.toLowerCase()}`).replaceAll('\\', '/');

/**
 * Orden que prepara la integración en el servidor SSH, sin instalar nada: el script viaja en la orden y se borra al leerlo.
 * El secreto va dentro, codificado; `exec` hace que la orden deje de verse en la lista de procesos remota.
 */
export function ordenRemota(secreto: string, cwd: string | null): string {
  const b64 = (t: string) => Buffer.from(t).toString('base64');
  const script = `${cwd ? `cd '${cwd.replaceAll("'", "'\\''")}' 2>/dev/null\n` : ''}export TERM_PROGRAM=ocrterminal COLORTERM=truecolor
if bash -c '[ "\${BASH_VERSINFO[0]}\${BASH_VERSINFO[1]}" -ge 44 ]' 2>/dev/null && f=$(mktemp); then
  echo ${b64(`rm -f -- "$OCR_RC"; unset OCR_RC\n${sh.replaceAll('\r\n', '\n')}`)} | base64 -d > "$f"
  OCR_RC="$f" OCR_SECRETO=${secreto} exec bash --rcfile "$f" -i
fi
exec "\${SHELL:-sh}" -l
`;
  return `exec sh -c 'eval "$(echo ${b64(script)} | base64 -d)"'`;
}

export function argumentos(shell: Shell, dir: string, cwd: string, secreto = ''): string[] {
  if (shell.tipo === 'ssh') return ['-t', '--', shell.servidor!, ordenRemota(secreto, cwd.startsWith('/') ? cwd : null)];
  if (shell.tipo === 'bash') return ['--rcfile', path.join(dir, 'bash.sh').replaceAll('\\', '/'), '-i'];
  if (shell.tipo === 'wsl') return ['-d', shell.distro!, '--cd', cwd, '--exec', 'bash', '--rcfile', rutaWsl(path.join(dir, 'bash.sh')), '-i'];
  // Se carga como texto para no cambiar la política de ejecución del usuario.
  const ruta = path.join(dir, 'powershell.ps1').replaceAll("'", "''");
  return ['-NoLogo', '-NoExit', '-Command', `. ([scriptblock]::Create((Get-Content -Raw -Encoding UTF8 -LiteralPath '${ruta}')))`];
}

export interface OpcionesSesion { shell: Shell; cols: number; rows: number; cwd?: string; dirIntegracion: string }
export interface SesionPty {
  secreto: string; pid: number;
  escribir(d: string): void; redimensionar(cols: number, rows: number): void; pausar(): void; reanudar(): void; cerrar(): void;
  alRecibir(f: (d: string) => void): void; alTerminar(f: (codigo: number) => void): void;
}

export function abrirSesion({ shell, cols, rows, cwd, dirIntegracion }: OpcionesSesion): SesionPty {
  const secreto = randomBytes(16).toString('hex');
  // En WSL y SSH la carpeta es una ruta de Linux que Windows no puede comprobar.
  const linux = (shell.tipo === 'wsl' || shell.tipo === 'ssh') && cwd?.startsWith('/') ? cwd : null;
  const dir = cwd && !linux && existsSync(cwd) ? cwd : os.homedir();
  const env: Record<string, string | undefined> = { ...process.env, OCR_SECRETO: secreto, TERM_PROGRAM: 'ocrterminal', COLORTERM: 'truecolor', TERM: 'xterm-256color' };
  for (const k of Object.keys(env)) if (/^(ELECTRON_|VITE_|CLAUDECODE$|CLAUDE_CODE_)/i.test(k)) delete env[k];
  if (shell.tipo === 'ssh') delete env.OCR_SECRETO;
  if (shell.tipo === 'wsl') env.WSLENV = `${env.WSLENV ? `${env.WSLENV}:` : ''}OCR_SECRETO:TERM_PROGRAM:COLORTERM`;
  // useConptyDll: el ConPTY de Windows añade espacios al final de algunas líneas (ver spikes/fase-0).
  const p = pty.spawn(shell.ruta, argumentos(shell, dirIntegracion, linux ?? dir, secreto), { name: 'xterm-256color', cols, rows, cwd: dir, env, useConptyDll: true });
  let vivo = true;
  p.onExit(() => { vivo = false; });
  return {
    secreto, pid: p.pid,
    escribir: (d) => { if (vivo) p.write(d); },
    redimensionar: (c, r) => { if (vivo && c > 0 && r > 0) p.resize(c, r); },
    pausar: () => p.pause(), reanudar: () => p.resume(),
    cerrar: () => { if (vivo) { vivo = false; p.kill(); } },
    alRecibir: (f) => { p.onData(f); }, alTerminar: (f) => { p.onExit((e) => f(e.exitCode)); },
  };
}
