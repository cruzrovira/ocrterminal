import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { esquemaWorkflow, type DatosWorkflow, type Notebook, type ResumenNotebook, type Workflow } from '@ocr/contracts';
import { parse, stringify } from 'yaml';

const NOMBRE = /^[\w-]+$/;
const guardarArchivo = (f: string, t: string) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(`${f}.tmp`, t); renameSync(`${f}.tmp`, f); };
const listar = (dir: string, ext: RegExp) => { try { return readdirSync(dir).filter((f) => ext.test(f)); } catch { return []; } };

/** Workflows (YAML) y notebooks (Markdown) en archivos corrientes: se pueden copiar, versionar y editar fuera. */
export class Biblioteca {
  constructor(private readonly dir: string) {}
  private ruta(tipo: 'workflows' | 'notebooks', id: string) {
    if (!NOMBRE.test(id)) throw new Error('Identificador no válido');
    return path.join(this.dir, tipo, `${id}.${tipo === 'workflows' ? 'yaml' : 'md'}`);
  }

  workflows(cwd: string | null): Workflow[] {
    const leer = (dir: string, origen: Workflow['origen']) => listar(dir, /\.ya?ml$/).flatMap((f): Workflow[] => {
      try { return [{ ...esquemaWorkflow.parse(parse(readFileSync(path.join(dir, f), 'utf8'))), id: f.replace(/\.ya?ml$/, ''), origen }]; } catch { return []; } // uno mal escrito no oculta los demás
    });
    const proyecto = cwd && path.isAbsolute(cwd) && !cwd.startsWith('\\\\') ? leer(path.join(cwd, '.ocr/workflows'), 'proyecto') : [];
    return [...proyecto, ...leer(path.join(this.dir, 'workflows'), 'personal')].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }
  guardarWorkflow(d: DatosWorkflow, id: string = randomUUID()): string { guardarArchivo(this.ruta('workflows', id), stringify(esquemaWorkflow.parse(d))); return id; }
  borrarWorkflow(id: string) { rmSync(this.ruta('workflows', id), { force: true }); }

  notebooks(): ResumenNotebook[] {
    const dir = path.join(this.dir, 'notebooks');
    return listar(dir, /\.md$/).filter((f) => NOMBRE.test(f.slice(0, -3))).map((f) => this.resumen(f.slice(0, -3), readFileSync(path.join(dir, f), 'utf8'))).sort((a, b) => b.actualizado - a.actualizado);
  }
  private resumen(id: string, contenido: string): ResumenNotebook {
    return { id, titulo: /^#\s+(.+)$/m.exec(contenido)?.[1]?.trim() ?? contenido.trim().split('\n')[0]!.slice(0, 80), actualizado: statSync(this.ruta('notebooks', id)).mtimeMs };
  }
  abrirNotebook(id: string): Notebook | null {
    const f = this.ruta('notebooks', id);
    if (!existsSync(f)) return null;
    const contenido = readFileSync(f, 'utf8');
    return { ...this.resumen(id, contenido), contenido };
  }
  guardarNotebook(contenido: string, id: string = randomUUID()): string { guardarArchivo(this.ruta('notebooks', id), contenido); return id; }
  borrarNotebook(id: string) { rmSync(this.ruta('notebooks', id), { force: true }); }
}
