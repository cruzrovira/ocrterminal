import type { DatabaseSync } from 'node:sqlite';
import type { Conversacion, ResumenConversacion } from '@ocr/contracts';

export class Conversaciones {
  constructor(private readonly db: DatabaseSync) {}
  guardar(c: Conversacion) {
    this.db.prepare(`INSERT INTO conversaciones (id, titulo, proveedor, modelo, cwd, actualizada, mensajes) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET proveedor = excluded.proveedor, modelo = excluded.modelo, actualizada = excluded.actualizada, mensajes = excluded.mensajes`)
      .run(c.id, c.titulo, c.proveedor, c.modelo, c.cwd, c.actualizada, JSON.stringify(c.mensajes));
  }
  listar() { return this.db.prepare('SELECT id, titulo, proveedor, modelo, actualizada FROM conversaciones ORDER BY actualizada DESC LIMIT 200').all() as unknown as ResumenConversacion[]; }
  abrir(id: string): Conversacion | null {
    const f = this.db.prepare('SELECT * FROM conversaciones WHERE id = ?').get(id) as (Omit<Conversacion, 'mensajes'> & { mensajes: string }) | undefined;
    return f ? { ...f, mensajes: JSON.parse(f.mensajes) as Conversacion['mensajes'] } : null;
  }
  borrar(id: string) { this.db.prepare('DELETE FROM conversaciones WHERE id = ?').run(id); }
}
