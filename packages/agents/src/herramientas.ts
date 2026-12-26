import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import type { Accion, Herramienta } from '@ocr/contracts';
import { diffUnificado } from './diff.ts';
import { esSensible, estaEnAlguna, resolverRuta, type Ruta } from './rutas.ts';

const MAXIMO_ARCHIVO = 5_000_000;
const MAXIMO_BUSCABLE = 1_000_000;
const MAXIMO_SALIDA = 40_000;
const MAXIMO_DIFF = 200_000;
const IGNORADAS = new Set(['.git', 'node_modules', 'dist', 'out', 'build']);

/** Lo que hará una llamada, para decidir el permiso antes de ejecutarla. */
export interface Preparada {
  accion: Accion;
  titulo: string;
  comando?: string;
  ruta?: string;
  /** Calcula el diff de una edición. Lee el archivo: exige antes el permiso de lectura. */
  calcularDiff?(): Promise<string>;
  /** Fuera de la raíz o archivo sensible: se pregunta siempre. */
  obligatorio: boolean;
  fuera?: boolean;
  /** Devuelve el resultado para el modelo; los fallos se lanzan como Error. */
  ejecutar(senal: AbortSignal): Promise<string>;
}
export interface HerramientaLocal extends Herramienta { preparar(entrada: Record<string, unknown>): Promise<Preparada> }
export interface OpcionesHerramientas {
  raiz: string;
  /** Debe ejecutar el comando en `raiz`. */
  ejecutar: (comando: string, senal: AbortSignal) => Promise<{ salida: string; codigo: number }>;
  /** Carpetas en las que siempre se pregunta (la configuración de la propia aplicación). */
  protegidas?: string[];
}

type Campo = { type: 'string' | 'integer'; description: string; opcional?: true };

/** Declara la herramienta y valida los argumentos con la misma definición. */
function definir(
  nombre: string, descripcion: string, campos: Record<string, Campo>,
  preparar: (e: any) => Promise<Preparada>,
): HerramientaLocal {
  return {
    nombre,
    descripcion,
    esquema: {
      type: 'object',
      properties: Object.fromEntries(Object.entries(campos).map(([k, { type, description }]) => [k, { type, description }])),
      required: Object.keys(campos).filter((k) => !campos[k]!.opcional),
      additionalProperties: false,
    },
    async preparar(entrada) {
      for (const k of Object.keys(entrada)) {
        if (!Object.hasOwn(campos, k)) throw new Error(`Argumentos no válidos: sobra «${k}».`);
      }
      for (const [k, c] of Object.entries(campos)) {
        const v = entrada[k];
        if (v === undefined || v === null) {
          if (!c.opcional) throw new Error(`Argumentos no válidos: falta «${k}».`);
        } else if (c.type === 'string' ? typeof v !== 'string' : !Number.isInteger(v)) {
          throw new Error(`Argumentos no válidos: «${k}» debe ser ${c.type}.`);
        }
      }
      return preparar(entrada);
    },
  };
}

function recortar(texto: string, maximo = MAXIMO_SALIDA): string {
  if (texto.length <= maximo) return texto;
  const mitad = Math.floor(maximo / 2);
  return `${texto.slice(0, mitad)}\n[... salida recortada: ${texto.length - mitad * 2} caracteres omitidos ...]\n${texto.slice(-mitad)}`;
}

/** Texto UTF-8 del archivo, o null si no existe. Rechaza binarios para no corromperlos. */
async function leerTexto(ruta: string, maximo = MAXIMO_ARCHIVO): Promise<string | null> {
  const info = await stat(ruta).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return null;
    throw e;
  });
  if (!info) return null;
  if (!info.isFile()) throw new Error('No es un archivo.');
  if (info.size > maximo) throw new Error(`Archivo demasiado grande (${info.size} bytes; máximo ${maximo}).`);
  const bytes = await readFile(ruta);
  try {
    if (bytes.includes(0)) throw new Error();
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error('El archivo no es texto UTF-8.');
  }
}

export function crearHerramientas({ raiz, ejecutar, protegidas = [] }: OpcionesHerramientas): HerramientaLocal[] {
  const ruta = { type: 'string', description: 'Ruta relativa a la carpeta de trabajo, o absoluta.' } as const;

  /** Resuelve la ruta y devuelve una comprobación de que sigue apuntando al mismo sitio al ejecutar. */
  async function situar(entrada: string) {
    const r: Ruta = await resolverRuta(raiz, entrada);
    const confirmar = async () => {
      if ((await resolverRuta(raiz, entrada)).real !== r.real) throw new Error('La ruta cambió de destino; no se hizo nada.');
    };
    return { ...r, confirmar, obligatorio: r.fuera || r.sensible || (await estaEnAlguna(protegidas, r.real)) };
  }

  async function cambio(nombre: string, entrada: string, calcular: (antes: string | null) => string): Promise<Preparada> {
    const s = await situar(entrada);
    let antes: string | null = null, despues: string | undefined;
    const enGit = s.real.toLowerCase().split(/[\\/]/).includes('.git');
    return {
      accion: 'editar', titulo: `${nombre}: ${entrada}`, ruta: s.real,
      // Escribir en .git permite instalar ganchos que ejecutan código.
      obligatorio: s.obligatorio || enGit, fuera: s.fuera,
      async calcularDiff() {
        await s.confirmar();
        antes = await leerTexto(s.real);
        despues = calcular(antes);
        return recortar(diffUnificado(entrada.replaceAll('\\', '/'), antes ?? '', despues), MAXIMO_DIFF);
      },
      async ejecutar() {
        if (despues === undefined) throw new Error('Edición sin preparar.');
        await s.confirmar();
        if ((await leerTexto(s.real)) !== antes) throw new Error('El archivo cambió desde que se preparó la edición; vuelve a leerlo.');
        await mkdir(dirname(s.real), { recursive: true });
        await writeFile(s.real, despues, { flag: antes === null ? 'wx' : 'w' });
        return `${antes === null ? 'Creado' : 'Modificado'}: ${entrada}`;
      },
    };
  }

  async function buscar(inicio: string, texto: string, incluirSensibles: boolean, senal: AbortSignal): Promise<string> {
    const aguja = texto.toLowerCase();
    const hallados: string[] = [];
    let archivos = 0;
    let incompleto = false;
    async function mirar(archivo: string) {
      if (++archivos > 5000) { incompleto = true; return; }
      const contenido = await leerTexto(archivo, MAXIMO_BUSCABLE).catch(() => null);
      contenido?.split('\n').forEach((l, i) => {
        if (hallados.length >= 200) incompleto = true;
        else if (l.toLowerCase().includes(aguja)) hallados.push(`${relative(inicio, archivo) || archivo}:${i + 1}: ${l.trim().slice(0, 300)}`);
      });
    }
    async function recorrer(carpeta: string) {
      for (const e of await readdir(carpeta, { withFileTypes: true }).catch(() => [])) {
        senal.throwIfAborted();
        if (incompleto) return;
        const completa = join(carpeta, e.name);
        // Los enlaces no se siguen: podrían salir de la carpeta autorizada.
        if (e.isDirectory() && !IGNORADAS.has(e.name)) await recorrer(completa);
        else if (e.isFile() && (incluirSensibles || !esSensible(completa))) await mirar(completa);
      }
    }
    if ((await stat(inicio)).isDirectory()) await recorrer(inicio);
    else await mirar(inicio);
    const salida = hallados.join('\n') || 'Sin coincidencias.';
    return incompleto ? `${salida}\n[resultados incompletos: acota la búsqueda]` : salida;
  }

  return [
    definir('leer_archivo', 'Lee un archivo de texto. Admite un rango de líneas (desde 1, ambas incluidas).', {
      ruta,
      desde: { type: 'integer', description: 'Primera línea.', opcional: true },
      hasta: { type: 'integer', description: 'Última línea.', opcional: true },
    }, async (e) => {
      const s = await situar(e.ruta);
      return {
        accion: 'leer', titulo: `leer_archivo: ${e.ruta}`, ruta: s.real, obligatorio: s.obligatorio, fuera: s.fuera,
        async ejecutar() {
          await s.confirmar();
          const texto = await leerTexto(s.real);
          if (texto === null) throw new Error(`No existe: ${e.ruta}`);
          if (e.desde == null && e.hasta == null) return recortar(texto);
          return recortar(texto.split('\n').slice(Math.max(1, e.desde ?? 1) - 1, e.hasta ?? undefined).join('\n'));
        },
      };
    }),

    definir('listar_carpeta', 'Lista el contenido de una carpeta. Las subcarpetas acaban en «/».', {
      ruta: { ...ruta, opcional: true },
    }, async (e) => {
      const s = await situar(e.ruta || '.');
      return {
        accion: 'leer', titulo: `listar_carpeta: ${e.ruta || '.'}`, ruta: s.real, obligatorio: s.obligatorio, fuera: s.fuera,
        async ejecutar() {
          await s.confirmar();
          const todo = await readdir(s.real, { withFileTypes: true });
          const nombres = todo.map((d) => d.name + (d.isDirectory() ? '/' : '')).sort();
          const extra = nombres.length > 500 ? `\n[... ${nombres.length - 500} entradas más ...]` : '';
          return nombres.slice(0, 500).join('\n') + extra || 'Carpeta vacía.';
        },
      };
    }),

    definir('buscar_texto', 'Busca un texto literal (sin distinguir mayúsculas) en los archivos. Omite dependencias, compilados y secretos.', {
      texto: { type: 'string', description: 'Texto a buscar.' },
      ruta: { ...ruta, opcional: true },
    }, async (e) => {
      const s = await situar(e.ruta || '.');
      if (!e.texto) throw new Error('Argumentos no válidos: «texto» está vacío.');
      return {
        accion: 'leer', titulo: `buscar_texto: ${e.texto}`, ruta: s.real, obligatorio: s.obligatorio, fuera: s.fuera,
        async ejecutar(senal) {
          await s.confirmar();
          return recortar(await buscar(s.real, e.texto, s.sensible, senal));
        },
      };
    }),

    definir('editar_archivo', 'Sustituye un fragmento exacto que aparezca una sola vez en el archivo.', {
      ruta,
      antiguo: { type: 'string', description: 'Texto exacto actual, con contexto suficiente para ser único.' },
      nuevo: { type: 'string', description: 'Texto que lo sustituye.' },
    }, (e) => cambio('editar_archivo', e.ruta, (antes) => {
      if (antes === null) throw new Error(`No existe: ${e.ruta}`);
      // El modelo suele escribir LF aunque el archivo use CRLF.
      const crlf = !antes.includes(e.antiguo) && antes.includes('\r\n');
      const [antiguo, nuevo] = [e.antiguo, e.nuevo].map((t: string) => (crlf ? t.replace(/\r?\n/g, '\r\n') : t)) as [string, string];
      const posicion = antiguo ? antes.indexOf(antiguo) : -1;
      if (posicion < 0) throw new Error('El texto «antiguo» no aparece en el archivo.');
      if (antes.indexOf(antiguo, posicion + 1) >= 0) throw new Error('El texto «antiguo» aparece varias veces; añade contexto.');
      return antes.slice(0, posicion) + nuevo + antes.slice(posicion + antiguo.length);
    })),

    definir('escribir_archivo', 'Crea un archivo o reemplaza todo su contenido.', {
      ruta,
      contenido: { type: 'string', description: 'Contenido completo.' },
    }, (e) => cambio('escribir_archivo', e.ruta, () => e.contenido)),

    definir('ejecutar_comando', 'Ejecuta un comando en la shell del usuario, dentro de la carpeta de trabajo.', {
      comando: { type: 'string', description: 'Comando completo.' },
    }, async (e) => ({
      accion: 'ejecutar', titulo: `ejecutar_comando: ${e.comando}`, comando: e.comando, obligatorio: false,
      async ejecutar(senal) {
        const { salida, codigo } = await ejecutar(e.comando, senal);
        const texto = `${recortar(salida)}\n[código de salida: ${codigo}]`;
        if (codigo !== 0) throw new Error(texto);
        return texto;
      },
    })),
  ];
}
