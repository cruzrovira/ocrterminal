import { DatabaseSync } from 'node:sqlite';
import type { Bloque, EntradaHistorial } from '@ocr/contracts';

/** Cada entrada lleva la base a la versión siguiente. Nunca se editan las ya publicadas: se añaden nuevas. */
const MIGRACIONES = [
  `CREATE TABLE historial (id INTEGER PRIMARY KEY, comando TEXT NOT NULL, cwd TEXT, codigo INTEGER, inicio INTEGER NOT NULL, ms INTEGER NOT NULL);
   CREATE INDEX historial_inicio ON historial (inicio DESC);`,
  `CREATE TABLE conversaciones (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, proveedor TEXT NOT NULL, modelo TEXT NOT NULL, cwd TEXT, actualizada INTEGER NOT NULL, mensajes TEXT NOT NULL);`,
];

export function abrirBase(archivo: string) {
  const db = new DatabaseSync(archivo);
  db.exec('PRAGMA journal_mode = WAL');
  const { user_version: v } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (v > MIGRACIONES.length) { db.close(); throw new Error(`Base de datos de una versión posterior (${v})`); }
  MIGRACIONES.slice(v).forEach((sql, i) => db.exec(`BEGIN; ${sql} PRAGMA user_version = ${v + i + 1}; COMMIT;`));
  return db;
}

export class Historial {
  constructor(private readonly db: DatabaseSync) {}
  guardar(b: Bloque) {
    if (!b.comando.trim() || b.sinHistorial) return;
    this.db.prepare('INSERT INTO historial (comando, cwd, codigo, inicio, ms) VALUES (?, ?, ?, ?, ?)').run(b.comando, b.cwd, b.codigo, b.inicio, b.ms);
  }
  /** Sin repetidos, del más reciente al más antiguo. */
  buscar(texto: string, limite = 100) {
    const patron = `%${texto.replace(/[\\%_]/g, '\\$&')}%`;
    return this.db.prepare(`SELECT id, comando, cwd, codigo, inicio, ms FROM historial WHERE id IN (SELECT MAX(id) FROM historial WHERE comando LIKE ? ESCAPE '\\' GROUP BY comando) ORDER BY id DESC LIMIT ?`)
      .all(patron, Math.min(1000, Math.max(1, limite))) as unknown as EntradaHistorial[];
  }
}
