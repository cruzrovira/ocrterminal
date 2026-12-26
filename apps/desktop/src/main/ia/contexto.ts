import { existsSync, readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Idioma, Skill } from '@ocr/contracts';
import type { HerramientaLocal } from '@ocr/agents';
import { parse } from 'yaml';

const ARCHIVOS = ['AGENTS.md', 'CLAUDE.md', 'WARP.md'], TOPE = 60_000;
const leer = (f: string) => { try { return readFileSync(f, 'utf8'); } catch { return null; } };

/** De la raíz del proyecto (la que tiene .git) a la carpeta actual. Sin proyecto, solo la carpeta actual. */
function carpetas(cwd: string): string[] {
  const r: string[] = [];
  for (let d = cwd; ; d = path.dirname(d)) { r.unshift(d); if (existsSync(path.join(d, '.git'))) return r; if (d === path.dirname(d)) return [cwd]; }
}

/** Reglas globales y del proyecto; las más cercanas a la carpeta actual van al final y prevalecen. */
export function reglas(cwd: string, datos: string): string {
  const partes = [leer(path.join(datos, 'AGENTS.md')), ...carpetas(cwd).map((d) => { for (const a of ARCHIVOS) { const t = leer(path.join(d, a)); if (t) return `(${path.join(d, a)})\n${t}`; } return null; })];
  return partes.filter((x) => x?.trim()).join('\n\n').slice(0, TOPE);
}

export type SkillLocal = Skill & { contenido: string; carpeta: string };
export function skills(cwd: string): SkillLocal[] {
  const r = new Map<string, SkillLocal>();
  const cargar = (dir: string, origen: Skill['origen']) => {
    let l: string[] = []; try { l = readdirSync(dir); } catch { return; }
    for (const n of l) {
      const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(leer(path.join(dir, n, 'SKILL.md')) ?? '');
      if (!m) continue;
      try { const c = parse(m[1]!) as { name?: unknown; description?: unknown }; const nombre = String(c.name ?? n); if (/^[\w-]+$/.test(nombre)) r.set(nombre, { nombre, descripcion: String(c.description ?? '').slice(0, 1000), origen, contenido: m[2]!.slice(0, TOPE), carpeta: path.join(dir, n) }); } catch { /* cabecera mal escrita */ }
    }
  };
  for (const b of ['.agents/skills', '.claude/skills']) cargar(path.join(os.homedir(), b), 'personal');
  for (const d of carpetas(cwd)) for (const b of ['.agents/skills', '.claude/skills']) cargar(path.join(d, b), 'proyecto');
  return [...r.values()];
}
const textoSkill = (s: SkillLocal) => `<skill nombre="${s.nombre}" carpeta=${JSON.stringify(s.carpeta)}>\n${s.contenido}\n</skill>`;

/** «/nombre texto» al inicio del mensaje incluye la skill completa. */
export function expandirSkill(texto: string, disponibles: SkillLocal[]): string {
  const m = /^\/([\w-]+)(?:\s+([\s\S]*))?$/.exec(texto.trim()), s = m && disponibles.find((x) => x.nombre === m[1]);
  return s ? `${textoSkill(s)}\n\n${m[2] ?? ''}`.trim() : texto;
}
export function herramientaSkill(disponibles: SkillLocal[], idioma: Idioma): HerramientaLocal[] {
  if (!disponibles.length) return [];
  const intro = idioma === 'es' ? 'Carga las instrucciones de una skill cuando la tarea coincida con su descripción. Disponibles:' : 'Loads the instructions of a skill when the task matches its description. Available:';
  return [{
    nombre: 'usar_skill', descripcion: `${intro}\n${disponibles.map((s) => `- ${s.nombre}: ${s.descripcion}`).join('\n')}`,
    esquema: { type: 'object', properties: { nombre: { type: 'string', enum: disponibles.map((s) => s.nombre) } }, required: ['nombre'], additionalProperties: false },
    preparar: async ({ nombre }) => {
      const s = disponibles.find((x) => x.nombre === nombre);
      if (!s) throw new Error('No existe esa skill.');
      return { accion: 'leer', titulo: s.nombre, obligatorio: false, ejecutar: async () => textoSkill(s) };
    },
  }];
}

export const LECTURA = new Set(['leer_archivo', 'listar_carpeta', 'buscar_texto', 'usar_skill']);
export const instruccionPlan = (i: Idioma) => i === 'es'
  ? 'MODO PLAN: solo puedes leer. Investiga lo necesario y termina con un plan en Markdown: objetivo, pasos numerados con los archivos afectados, cómo comprobarlo y riesgos. No afirmes haber cambiado nada; el usuario decidirá si se ejecuta.'
  : 'PLAN MODE: you can only read. Investigate what you need and finish with a Markdown plan: goal, numbered steps with affected files, how to verify it, and risks. Do not claim to have changed anything; the user will decide whether to run it.';
