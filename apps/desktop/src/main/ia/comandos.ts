import { execFile, spawn } from 'node:child_process';
import type { Shell } from '@ocr/contracts';

const TOPE = 200_000, LIMITE_MS = 600_000;

/** Ejecuta un comando del agente aparte de las terminales del usuario, sin interacción. */
export function ejecutarComando(shell: Shell, cwd: string, comando: string, senal: AbortSignal): Promise<{ salida: string; codigo: number }> {
  if (shell.tipo === 'ssh') return Promise.reject(new Error('El agente no ejecuta comandos en servidores remotos.'));
  // Con -EncodedCommand, PowerShell 5.1 devuelve los errores en XML.
  const args = shell.tipo === 'bash' ? ['-lc', comando]
    : shell.tipo === 'wsl' ? ['-d', shell.distro!, '--cd', cwd, '--exec', 'bash', '-lc', comando]
    : ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', `$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8\n${comando}\nif(-not $?){if($LASTEXITCODE){exit $LASTEXITCODE};exit 1}`];
  return new Promise((ok, mal) => {
    if (senal.aborted) return mal(senal.reason);
    const env = { ...process.env, CHERE_INVOKING: '1', GIT_TERMINAL_PROMPT: '0', NO_COLOR: '1' };
    const p = spawn(shell.ruta, args, { cwd: shell.tipo === 'wsl' ? undefined : cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let salida = '', recortada = false;
    // En Windows kill() no alcanza a los procesos hijos.
    const parar = () => { if (p.pid) execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {}); };
    const reloj = setTimeout(parar, LIMITE_MS);
    const sumar = (d: string) => { salida += d; if (salida.length > TOPE) { recortada = true; salida = salida.slice(-TOPE); } };
    for (const s of [p.stdout, p.stderr]) { s.setEncoding('utf8'); s.on('data', sumar); }
    senal.addEventListener('abort', parar, { once: true });
    const fin = () => { clearTimeout(reloj); senal.removeEventListener('abort', parar); };
    p.on('error', (e) => { fin(); mal(e); });
    // Un proceso lanzado en segundo plano puede heredar la salida y retener 'close' indefinidamente.
    p.on('exit', () => setTimeout(() => { p.stdout.destroy(); p.stderr.destroy(); }, 500));
    p.on('close', (c) => { fin(); if (senal.aborted) mal(senal.reason); else ok({ salida: (recortada ? '[…]\n' : '') + salida.trimEnd(), codigo: c ?? 1 }); });
  });
}
