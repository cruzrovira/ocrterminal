import type { HerramientaLocal } from '@ocr/agents';
import { ErrorIa, type ServidorMcp } from '@ocr/contracts';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { Credenciales } from './credenciales.ts';

const ESPERA = 20_000, TOPE = 40_000;
/** Los secretos quedan ligados al destino: si cambia el programa o el servidor, hay que escribirlos de nuevo. */
interface Guardado { destino: string; valores: Record<string, string> }
const tachar = (t: string, secretos: Record<string, string>) => Object.values(secretos).filter((v) => v.length > 3).reduce((x, v) => x.replaceAll(v, '•••'), t);
const destino = (s: ServidorMcp) => (s.tipo === 'http' ? new URL(s.url).origin : JSON.stringify([s.comando, s.args]));

export class ServiciosMcp {
  private readonly conexiones = new Map<string, Promise<Client>>();
  constructor(private readonly o: { servidores: () => ServidorMcp[]; credenciales: Credenciales }) {}

  async cambiar(s: ServidorMcp, nuevos: Record<string, string>) {
    const previos: Record<string, string> = this.secretos(s);
    const valores = Object.fromEntries(s.secretos.flatMap((k) => { const v = nuevos[k] || previos[k]; return v ? [[k, v]] : []; }));
    if (s.secretos.length) this.o.credenciales.guardar(`mcp:${s.id}`, { destino: destino(s), valores } satisfies Guardado);
    await this.cerrar(s.id);
  }
  async quitar(id: string) { this.o.credenciales.borrar(`mcp:${id}`); await this.cerrar(id); }

  private secretos(s: ServidorMcp) { const g = this.o.credenciales.leer<Guardado>(`mcp:${s.id}`); return g?.destino === destino(s) ? g.valores : {}; }

  private conectar(s: ServidorMcp): Promise<Client> {
    const previa = this.conexiones.get(s.id);
    if (previa) return previa;
    const secretos = this.secretos(s), nueva = (async () => {
      const c = new Client({ name: 'ocrterminal', version: '1' });
      c.onclose = () => { if (this.conexiones.get(s.id) === nueva) this.conexiones.delete(s.id); };
      await c.connect(s.tipo === 'http'
        ? new StreamableHTTPClientTransport(new URL(s.url), { requestInit: { headers: secretos } })
        // Solo el entorno mínimo: el resto de variables del usuario no se comparten con el servidor.
        : new StdioClientTransport({ command: s.comando, args: s.args, env: { ...getDefaultEnvironment(), ...secretos }, stderr: 'ignore' }), { timeout: ESPERA });
      return c;
    })();
    this.conexiones.set(s.id, nueva);
    nueva.catch(() => { if (this.conexiones.get(s.id) === nueva) this.conexiones.delete(s.id); });
    return nueva;
  }

  async probar(id: string): Promise<string[]> {
    const s = this.o.servidores().find((x) => x.id === id);
    if (!s) throw new ErrorIa('otro', 'El servidor no existe');
    try { return (await (await this.conectar(s)).listTools(undefined, { timeout: ESPERA })).tools.map((t) => tachar(t.name, this.secretos(s))); }
    catch (e) { throw new ErrorIa('red', tachar(e instanceof Error ? e.message : String(e), this.secretos(s))); }
  }

  /** Herramientas de los servidores activos. Uno que falle no impide usar los demás. */
  async herramientas(): Promise<HerramientaLocal[]> {
    const l = await Promise.allSettled(this.o.servidores().filter((s) => s.activo).map(async (s) => {
      const c = await this.conectar(s);
      return (await c.listTools(undefined, { timeout: ESPERA })).tools.map((t): HerramientaLocal => ({
        nombre: `mcp__${s.id}__${t.name}`.replace(/[^\w-]/g, '_').slice(0, 64), descripcion: (t.description ?? '').slice(0, 2000), esquema: t.inputSchema,
        preparar: async (entrada) => ({
          accion: 'mcp', titulo: `${s.nombre} · ${t.name}`, obligatorio: false,
          ejecutar: async (senal) => {
            const r = await c.callTool({ name: t.name, arguments: entrada }, { signal: senal, timeout: 300_000 });
            const texto = tachar(r.content.map((x) => (x.type === 'text' ? x.text : `[${x.type}]`)).join('\n'), this.secretos(s)).slice(0, TOPE);
            if (r.isError) throw new Error(texto);
            return texto;
          },
        }),
      }));
    }));
    return l.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  }
  private async cerrar(id: string) { const c = this.conexiones.get(id); this.conexiones.delete(id); await c?.then((x) => x.close()).catch(() => {}); }
  async cerrarTodo() { await Promise.all([...this.conexiones.keys()].map((id) => this.cerrar(id))); }
}
