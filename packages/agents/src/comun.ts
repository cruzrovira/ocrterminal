/** Transporte común: errores sin secretos, reintentos, cancelación y SSE. */
import { ErrorIa, type CodigoErrorIa, type EventoModelo } from '@ocr/contracts';

const ESPERA_MAXIMA = 20_000;
const REINTENTOS = 2;

export class ErrorTransporte extends ErrorIa {
  constructor(codigo: CodigoErrorIa, mensaje: string, readonly reintentable = false, readonly espera?: number) {
    super(codigo, mensaje);
  }
}

export const cancelado = () => new ErrorIa('cancelado', 'Petición cancelada.');
const sinRed = () => new ErrorTransporte('red', 'No se pudo conectar con el proveedor o se cortó la respuesta.', true);

/** El texto del servidor puede repetir la credencial: se tacha antes de incluirlo en un mensaje. */
function limpiar(texto: string, secreto?: string): string {
  const sin = secreto ? texto.split(secreto).join('***') : texto;
  return sin.replace(/(sk-|Bearer\s+)[\w.*-]+/g, '***').slice(0, 500);
}

export interface Detalle { codigo?: unknown; tipo?: unknown; mensaje?: unknown }

/** Lee los formatos `{error:{type,code,message,details}}` y `{detail}`. */
export function detalle(cuerpo: any): Detalle {
  const e = cuerpo?.error ?? cuerpo;
  return {
    codigo: e?.details?.error_code ?? e?.code,
    tipo: e?.type,
    mensaje: typeof e === 'string' ? e : e?.message ?? cuerpo?.detail,
  };
}

export function errorDe(estado: number, d: Detalle, secreto?: string, espera?: number): ErrorTransporte {
  const marcas = `${d.codigo ?? ''} ${d.tipo ?? ''}`;
  const texto = typeof d.mensaje === 'string' ? limpiar(d.mensaje, secreto) : '';
  const con = (base: string) => (texto ? `${base} ${texto}` : base);

  if (/subscription_sharing_usage_limit_exceeded/.test(marcas)) {
    return new ErrorTransporte('limite', con('Se alcanzó el límite de uso del plan.'));
  }
  if (estado === 402 || /insufficient_quota|billing_error|enforced_spend_limit|credit_balance|spend_limit|usage_limit_exceeded/.test(marcas)) {
    return new ErrorTransporte('saldo', con('Sin saldo o límite de gasto alcanzado.'));
  }
  // Sin detalle del servidor: es donde más suele repetirse la clave.
  if (estado === 401 || estado === 403) return new ErrorTransporte('autenticacion', `El proveedor rechazó la credencial (HTTP ${estado}).`);
  if (estado === 404 || /model_not_found/.test(marcas)) return new ErrorTransporte('modelo', con('Modelo o ruta no disponible.'));
  if (estado === 429 || estado === 529 || /rate_limit|overloaded/.test(marcas)) {
    return new ErrorTransporte('limite', con('El proveedor limitó las peticiones o está saturado.'), true, espera);
  }
  if (estado >= 500) return new ErrorTransporte('red', con(`Error del proveedor (HTTP ${estado}).`), true, espera);
  return new ErrorTransporte('otro', con(`El proveedor devolvió un error (HTTP ${estado}).`));
}

function retryAfter(valor: string | null): number | undefined {
  if (!valor) return undefined;
  const segundos = Number(valor);
  const ms = Number.isFinite(segundos) ? segundos * 1000 : Date.parse(valor) - Date.now();
  return Number.isFinite(ms) ? Math.max(0, ms) : undefined;
}

export async function pedir(f: typeof fetch, url: string, init: RequestInit, secreto?: string): Promise<Response> {
  let r: Response;
  try {
    r = await f(url, init);
  } catch {
    // El error original puede citar cabeceras: no se propaga.
    throw init.signal?.aborted ? cancelado() : sinRed();
  }
  if (r.ok) return r;
  const texto = await r.text().catch(() => '');
  let cuerpo: unknown = texto;
  try { cuerpo = JSON.parse(texto); } catch { /* cuerpo no JSON */ }
  throw errorDe(r.status, detalle(cuerpo), secreto, retryAfter(r.headers.get('retry-after')));
}

export async function pedirJson(f: typeof fetch, url: string, init: RequestInit, secreto?: string): Promise<any> {
  const r = await pedir(f, url, init, secreto);
  try {
    return await r.json();
  } catch {
    throw init.signal?.aborted ? cancelado() : sinRed();
  }
}

/** Devuelve el contenido de `data:` de cada evento SSE. */
export async function* sse(r: Response, senal: AbortSignal): AsyncGenerator<string> {
  if (!r.body) throw sinRed();
  const lector = r.body.getReader();
  const abortar = () => void lector.cancel().catch(() => {});
  senal.addEventListener('abort', abortar);
  const decodificador = new TextDecoder();
  let resto = '';
  let datos: string[] = [];
  try {
    for (let fin = false; !fin;) {
      if (senal.aborted) throw cancelado();
      let trozo: ReadableStreamReadResult<Uint8Array>;
      try {
        trozo = await lector.read();
      } catch {
        throw senal.aborted ? cancelado() : sinRed();
      }
      if (senal.aborted) throw cancelado();
      fin = trozo.done;
      resto += trozo.done ? decodificador.decode() + '\n\n' : decodificador.decode(trozo.value, { stream: true });
      // Un '\r' final puede ser la primera mitad de un CRLF: se deja para el siguiente trozo.
      const lineas = resto.split(/\r\n|\n|\r(?!$)/);
      resto = lineas.pop()!;
      for (const linea of lineas) {
        if (linea === '') {
          if (datos.length) yield datos.join('\n');
          datos = [];
        } else if (linea.startsWith('data:')) {
          datos.push(linea.slice(linea[5] === ' ' ? 6 : 5));
        }
      }
    }
  } finally {
    senal.removeEventListener('abort', abortar);
    abortar();
  }
}

export function json(datos: string): any {
  try {
    return JSON.parse(datos);
  } catch {
    throw sinRed();
  }
}

/** Argumentos de herramienta. Si no son un objeto JSON se conservan para que la herramienta los rechace. */
export function argumentos(texto: string): Record<string, unknown> {
  if (!texto.trim()) return {};
  try {
    const v: unknown = JSON.parse(texto);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch { /* se informa abajo */ }
  return { _json_invalido: texto };
}

export const cortado = sinRed;

function dormir(ms: number, senal: AbortSignal): Promise<void> {
  return new Promise((resolver, rechazar) => {
    if (senal.aborted) return rechazar(cancelado());
    const abortar = () => { clearTimeout(t); rechazar(cancelado()); };
    const t = setTimeout(() => { senal.removeEventListener('abort', abortar); resolver(); }, ms);
    senal.addEventListener('abort', abortar, { once: true });
  });
}

/** Reintenta 429, 5xx y fallos de red mientras no se haya emitido nada. */
export async function* conReintentos(senal: AbortSignal, intento: () => AsyncIterable<EventoModelo>): AsyncGenerator<EventoModelo> {
  for (let n = 0; ; n++) {
    let emitido = false;
    try {
      if (senal.aborted) throw cancelado();
      for await (const evento of intento()) {
        emitido = true;
        yield evento;
      }
      return;
    } catch (e) {
      if (senal.aborted) throw cancelado();
      if (!(e instanceof ErrorIa)) throw new ErrorIa('otro', 'Respuesta inesperada del proveedor.');
      if (emitido || n >= REINTENTOS || !(e instanceof ErrorTransporte && e.reintentable)) throw e;
      await dormir(Math.min(e.espera ?? 1000 * 2 ** n, ESPERA_MAXIMA), senal);
    }
  }
}
