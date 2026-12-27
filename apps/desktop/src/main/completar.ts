import { readdirSync, readFileSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Completado, Sugerencia } from '@ocr/contracts';

const SUBCOMANDOS: Record<string, string> = {
  git: 'add bisect blame branch checkout cherry-pick clean clone commit config diff fetch init log merge mv pull push rebase remote reset restore revert rm show stash status switch tag worktree',
  npm: 'audit ci exec init install link list outdated pack publish run start test uninstall update version view', pnpm: 'add audit dlx exec init install list outdated publish remove run start store test update why',
  yarn: 'add dlx init install remove run start test up why', docker: 'attach build compose container cp exec image images inspect kill logs network ps pull push restart rm rmi run start stop tag volume',
  kubectl: 'apply config create delete describe edit exec explain expose get logs port-forward rollout scale top', cargo: 'add bench build check clean clippy doc fmt init install new publish remove run test tree update',
  dotnet: 'add build clean new nuget pack publish restore run sln test tool watch', winget: 'configure export import install list search show uninstall upgrade',
  gh: 'api auth browse gist issue pr release repo run workflow', claude: 'agents auth config mcp plugin update', codex: 'exec login logout mcp resume',
};
const CON_RAMAS = new Set(['checkout', 'switch', 'merge', 'rebase', 'branch', 'log', 'diff', 'cherry-pick']);
const INTERNOS = ['cd', 'ls', 'dir', 'cat', 'cls', 'clear', 'echo', 'mkdir', 'rm', 'cp', 'mv', 'pwd', 'exit', 'history'];
const MAXIMO = 60, CAMBIA_CARPETA = /^(cd|chdir|sl|Set-Location|pushd)$/i;

let ejecutables: Promise<string[]> | undefined;
const comandos = () => (ejecutables ??= Promise.all((process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((d) => readdir(d).catch(() => [])))
  .then((l) => [...new Set([...INTERNOS, ...Object.keys(SUBCOMANDOS), ...l.flat().filter((f) => /\.(exe|cmd|bat|ps1)$/i.test(f)).map((f) => f.replace(/\.\w+$/, ''))])].sort()));

/** Última palabra respetando comillas. */
export function palabraActual(linea: string) {
  let desde = 0, comilla = '';
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]!;
    if (comilla) { if (c === comilla) comilla = ''; } else if (c === '"' || c === "'") comilla = c; else if (/\s/.test(c)) desde = i + 1;
  }
  return { desde, palabra: linea.slice(desde).replace(/^(["'])(.*?)\1?$/, '$2') };
}
function haciaArriba(cwd: string, nombre: string) {
  for (let d = cwd; ; d = path.dirname(d)) { try { statSync(path.join(d, nombre)); return path.join(d, nombre); } catch { if (d === path.dirname(d)) return null; } }
}
function ramas(cwd: string): string[] {
  let git = haciaArriba(cwd, '.git');
  if (!git) return [];
  try {
    if (statSync(git).isFile()) git = path.resolve(path.dirname(git), readFileSync(git, 'utf8').replace(/^gitdir:\s*/, '').trim(), '../..'); // worktree
    const base = path.join(git, 'refs/heads');
    const sueltas = readdirSync(base, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(base, path.join(e.parentPath, e.name)).replaceAll('\\', '/'));
    let empaquetadas: string[] = [];
    try { empaquetadas = [...readFileSync(path.join(git, 'packed-refs'), 'utf8').matchAll(/ refs\/heads\/(.+)$/gm)].map((m) => m[1]!); } catch { /* no hay */ }
    return [...new Set([...sueltas, ...empaquetadas])].sort();
  } catch { return []; }
}
function scripts(cwd: string): string[] {
  const f = haciaArriba(cwd, 'package.json');
  try { return f ? Object.keys((JSON.parse(readFileSync(f, 'utf8')) as { scripts?: object }).scripts ?? {}) : []; } catch { return []; }
}
async function archivos(cwd: string | null, palabra: string, soloCarpetas: boolean): Promise<Sugerencia[]> {
  if (!cwd) return []; // desconocida, de red o de WSL
  const corte = Math.max(palabra.lastIndexOf('/'), palabra.lastIndexOf('\\')) + 1, prefijo = palabra.slice(0, corte), resto = palabra.slice(corte).toLowerCase();
  const dir = path.resolve(cwd, prefijo.replace(/^~(?=[/\\])/, os.homedir()));
  if (dir.startsWith('\\\\')) return []; // consultar un recurso de red enviaría las credenciales de Windows
  const lista = await readdir(dir, { withFileTypes: true }).catch(() => []);
  return lista.filter((e) => e.name.toLowerCase().startsWith(resto) && (resto.startsWith('.') || !e.name.startsWith('.')) && (!soloCarpetas || e.isDirectory())).slice(0, MAXIMO).map((e) => {
    const t = prefijo + e.name + (e.isDirectory() ? (prefijo.includes('/') ? '/' : path.sep) : '');
    return { texto: /[\s'&()]/.test(t) ? `"${t}"` : t, tipo: e.isDirectory() ? 'carpeta' : 'archivo' };
  });
}

export async function completar(linea: string, cwd: string | null): Promise<Completado> {
  // Solo interesa el último tramo de una tubería o lista de comandos.
  const inicio = Math.max(...['|', ';', '&&', '\n'].map((s) => { const i = linea.lastIndexOf(s); return i < 0 ? 0 : i + s.length; }));
  const tramo = linea.slice(inicio), { desde, palabra } = palabraActual(tramo), antes = tramo.slice(0, desde).trim().split(/\s+/).filter(Boolean);
  const dir = cwd && path.isAbsolute(cwd) && !cwd.startsWith('\\\\') ? cwd : null; // sin carpeta conocida no se inventa otra
  const filtrar = (l: string[], tipo: Sugerencia['tipo']): Sugerencia[] => l.filter((x) => x.toLowerCase().startsWith(palabra.toLowerCase())).slice(0, MAXIMO).map((texto) => ({ texto, tipo }));
  let r: Sugerencia[] = [];
  const esRuta = /^[.~]?[/\\]|^\.\.?[/\\]|^[A-Za-z]:/.test(palabra);
  if (!antes.length) r = palabra && !esRuta ? filtrar(await comandos(), 'comando') : esRuta ? await archivos(dir, palabra, false) : [];
  else {
    const [cmd, sub] = antes as [string, string?];
    if (antes.length === 1 && SUBCOMANDOS[cmd]) r = filtrar(SUBCOMANDOS[cmd].split(' '), 'subcomando');
    if (cmd === 'git' && sub && CON_RAMAS.has(sub)) r = filtrar(dir ? ramas(dir) : [], 'rama');
    if (/^(npm|pnpm|yarn)$/.test(cmd) && (sub === 'run' || (antes.length === 1 && cmd !== 'npm'))) r.push(...filtrar(dir ? scripts(dir) : [], 'script'));
    if (!r.length || (antes.length > 1 && sub !== 'run')) r.push(...(await archivos(dir, palabra, CAMBIA_CARPETA.test(cmd))));
  }
  return { desde: inicio + desde, sugerencias: r.slice(0, MAXIMO) };
}
