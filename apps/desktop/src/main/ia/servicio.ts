import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { crearAnthropic, crearCompatible, crearHerramientas, crearOpenAI, ejecutarAgente, promptSistema } from '@ocr/agents';
import { ErrorIa, type AgentProvider, type Ajustes, type Conversacion, type Envio, type EstadoProveedor, type EventoAgente, type Modelo, type ProveedorId, type RespuestaPermiso, type Shell } from '@ocr/contracts';
import { expandirSkill, herramientaSkill, instruccionPlan, LECTURA, reglas, skills } from './contexto.ts';
import type { ServiciosMcp } from './mcp.ts';
import type { CuentaChatGPT } from './chatgpt.ts';
import { ejecutarComando } from './comandos.ts';
import type { Conversaciones } from './conversaciones.ts';
import type { Credenciales } from './credenciales.ts';

/** La clave de un endpoint propio queda ligada a su origen: cambiar la URL obliga a escribirla de nuevo. */
interface ClaveGuardada { clave: string; origen?: string }
interface Curso { control: AbortController; permisos: Map<string, (r: RespuestaPermiso) => void> }
export interface OpcionesIa {
  credenciales: Credenciales; chatgpt: CuentaChatGPT; conversaciones: Conversaciones; ajustes: () => Ajustes;
  mcp: ServiciosMcp; datos: string;
  shell: () => Promise<Shell | undefined>; emitir: (conversacionId: string, e: EventoAgente) => void;
}

export class ServicioIa {
  private readonly cursos = new Map<string, Curso>();
  /** Permisos «para esta sesión», por conversación. No se guardan en disco. */
  private readonly concedidos = new Map<string, Set<string>>();
  constructor(private readonly o: OpcionesIa) {}

  proveedores(): EstadoProveedor[] {
    const con = (id: string) => this.o.credenciales.leer(id) !== null;
    return [
      { id: 'anthropic', nombre: 'Claude (Anthropic)', via: 'clave', conectado: con('anthropic') },
      { id: 'openai', nombre: 'OpenAI API', via: 'clave', conectado: con('openai') },
      { id: 'chatgpt', nombre: 'ChatGPT', via: 'cuenta', conectado: this.o.chatgpt.conectada },
      // Muchos endpoints locales no necesitan clave.
      ...this.o.ajustes().compatibles.map((c): EstadoProveedor => ({ id: `compatible:${c.id}`, nombre: c.nombre, via: 'clave', conectado: true })),
    ];
  }

  private compatible(id: ProveedorId) {
    const c = this.o.ajustes().compatibles.find((x) => `compatible:${x.id}` === id);
    if (!c) throw new ErrorIa('autenticacion', 'El proveedor no está configurado');
    return c;
  }
  private crear(id: ProveedorId, clave?: string): AgentProvider {
    if (id === 'chatgpt') return crearOpenAI({ id, obtenerToken: () => this.o.chatgpt.token() });
    const g = clave !== undefined ? null : this.o.credenciales.leer<ClaveGuardada>(id);
    if (id !== 'anthropic' && id !== 'openai') {
      const c = this.compatible(id);
      return crearCompatible({ id, nombre: c.nombre, url: c.url, clave: clave ?? (g?.origen === new URL(c.url).origin ? g.clave : undefined) });
    }
    const k = clave ?? g?.clave;
    if (!k) throw new ErrorIa('autenticacion', 'Falta la clave de API');
    return id === 'anthropic' ? crearAnthropic({ clave: k }) : crearOpenAI({ id, obtenerToken: async () => k });
  }

  async guardarClave(id: ProveedorId, clave: string) {
    const k = clave.trim();
    if (!k || id === 'chatgpt') throw new ErrorIa('autenticacion', 'Clave no válida');
    await this.crear(id, k).modelos(AbortSignal.timeout(20000));
    this.o.credenciales.guardar(id, { clave: k, ...(id.startsWith('compatible:') ? { origen: new URL(this.compatible(id).url).origin } : {}) } satisfies ClaveGuardada);
  }
  async desconectar(id: ProveedorId) { if (id === 'chatgpt') await this.o.chatgpt.desconectar(); else this.o.credenciales.borrar(id); }
  modelos(id: ProveedorId): Promise<Modelo[]> { return this.crear(id).modelos(AbortSignal.timeout(20000)); }

  async enviar(e: Envio): Promise<{ conversacionId: string }> {
    const previa = e.conversacionId ? this.o.conversaciones.abrir(e.conversacionId) : null;
    if (previa && this.cursos.has(previa.id)) throw new ErrorIa('otro', 'La conversación ya tiene una respuesta en curso');
    const proveedor = this.crear(e.proveedor), id = previa?.id ?? randomUUID();
    const curso: Curso = { control: new AbortController(), permisos: new Map() };
    this.cursos.set(id, curso);
    const adjuntos = e.adjuntos.map((a) => `<adjunto tipo="${a.tipo}" titulo=${JSON.stringify(a.titulo)}>\n${a.contenido}\n</adjunto>`);
    const c: Conversacion = previa ?? { id, titulo: e.texto.trim().split('\n')[0]!.slice(0, 80), proveedor: e.proveedor, modelo: e.modelo, cwd: e.cwd, actualizada: 0, mensajes: [] };
    Object.assign(c, { proveedor: e.proveedor, modelo: e.modelo, actualizada: Date.now() });
    c.mensajes.push({ rol: 'usuario', partes: [{ tipo: 'texto', texto: [...adjuntos, expandirSkill(e.texto, skills(e.cwd ?? c.cwd ?? os.homedir()))].join('\n\n') }] });
    this.o.conversaciones.guardar(c);
    // Se responde antes de empezar para que la interfaz conozca el identificador al llegar los eventos.
    setImmediate(() => void this.correr(proveedor, c, curso, e.cwd ?? c.cwd ?? os.homedir(), e.modo === 'plan'));
    return { conversacionId: id };
  }

  private async correr(proveedor: AgentProvider, c: Conversacion, curso: Curso, cwd: string, plan: boolean) {
    const emitir = (ev: EventoAgente) => this.o.emitir(c.id, ev), ajustes = this.o.ajustes(), senal = curso.control.signal;
    try {
      const shell = await this.o.shell();
      const locales = crearHerramientas({ raiz: cwd, ejecutar: (cmd, s) => { if (!shell) throw new Error('No hay ninguna shell'); return ejecutarComando(shell, cwd, cmd, s); } });
      const disponibles = [...locales, ...herramientaSkill(skills(cwd), ajustes.idioma), ...(plan ? [] : await this.o.mcp.herramientas())];
      const propias = reglas(cwd, this.o.datos);
      const sistema = [promptSistema({ cwd, shell: shell?.nombre ?? '', idioma: ajustes.idioma }), plan && instruccionPlan(ajustes.idioma), propias && `<reglas>\n${propias}\n</reglas>`].filter(Boolean).join('\n\n');
      const concedidos = this.concedidos.get(c.id) ?? new Set<string>(); this.concedidos.set(c.id, concedidos);
      const nuevos = await ejecutarAgente({
        proveedor, modelo: c.modelo, sistema, mensajes: c.mensajes, concedidos,
        herramientas: plan ? disponibles.filter((h) => LECTURA.has(h.nombre)) : disponibles,
        permisos: ajustes.permisos, comandosProhibidos: ajustes.comandosProhibidos, senal, emitir,
        pedirPermiso: (s) => new Promise((ok) => {
          const cerrar = (r: RespuestaPermiso) => { curso.permisos.delete(s.id); ok(r); };
          if (senal.aborted) return cerrar('denegar');
          curso.permisos.set(s.id, cerrar);
          senal.addEventListener('abort', () => cerrar('denegar'), { once: true });
        }),
      });
      this.o.conversaciones.guardar({ ...c, mensajes: [...c.mensajes, ...nuevos], actualizada: Date.now() });
    } catch (x) {
      emitir({ tipo: 'error', codigo: x instanceof ErrorIa ? x.codigo : 'otro', mensaje: x instanceof Error ? x.message : String(x) });
    } finally { this.cursos.delete(c.id); }
  }
  responderPermiso(id: string, solicitud: string, r: RespuestaPermiso) { this.cursos.get(id)?.permisos.get(solicitud)?.(r); }
  cancelar(id: string) { this.cursos.get(id)?.control.abort(new ErrorIa('cancelado', 'Cancelado')); }
  cancelarTodo() { for (const id of [...this.cursos.keys()]) this.cancelar(id); }
  conversaciones() { return this.o.conversaciones.listar(); }
  abrir(id: string) { return this.o.conversaciones.abrir(id); }
  skills(cwd: string | null) { return skills(cwd ?? os.homedir()).map(({ nombre, descripcion, origen }) => ({ nombre, descripcion, origen })); }
  borrar(id: string) { this.cancelar(id); this.concedidos.delete(id); this.o.conversaciones.borrar(id); }
}
