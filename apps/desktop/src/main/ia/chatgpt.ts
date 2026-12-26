// «Sign in with ChatGPT» para aplicaciones locales de código abierto.
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual, verify, type JsonWebKey } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ErrorIa } from '@ocr/contracts';
import type { Credenciales } from './credenciales.ts';

const EMISOR = 'https://auth.openai.com', RECURSO = 'https://api.openai.com/v1', PERMISO = 'chatgpt.tokens.use.direct';
const CADUCADOS = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);

interface Cuenta { clienteId: string; sub: string; idToken: string; acceso: string; renovacion: string; caduca: number }
interface RespuestaToken { access_token: string; refresh_token: string; id_token?: string; expires_in: number; scope?: string }
export interface OpcionesChatGPT { credenciales: Credenciales; abrir: (url: string) => Promise<void>; paginaFinal: () => string; fetch?: typeof fetch; emisor?: string; esperaMs?: number }

const iguales = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export class CuentaChatGPT {
  private readonly f: typeof fetch;
  private readonly emisor: string;
  private renovando: Promise<string> | null = null;
  private intento: AbortController | null = null;
  constructor(private readonly o: OpcionesChatGPT) { this.f = o.fetch ?? fetch; this.emisor = o.emisor ?? EMISOR; }

  private get cuenta() { return this.o.credenciales.leer<Cuenta>('chatgpt'); }
  get conectada() { return this.cuenta !== null; }

  async conectar() {
    this.intento?.abort();
    const intento = (this.intento = new AbortController());
    const estado = randomBytes(24).toString('base64url'), nonce = randomBytes(24).toString('base64url'), verificador = randomBytes(48).toString('base64url');
    // Identificador estable de esta instalación y cliente ya emitido, si lo hay.
    const registro = this.o.credenciales.leer<{ anfitrion: string; clienteId?: string }>('chatgpt:registro') ?? { anfitrion: `urn:uuid:${randomUUID()}` };
    this.o.credenciales.guardar('chatgpt:registro', registro);

    const servidor = http.createServer();
    try {
      await new Promise<void>((ok, mal) => { servidor.once('error', mal); servidor.listen(0, '127.0.0.1', ok); });
      const redireccion = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/auth/callback`;
      const vuelta = this.esperarVuelta(servidor, estado, intento.signal);
      vuelta.catch(() => {}); // se atiende abajo; evita un aviso si abrir() falla antes
      const url = new URL(`${this.emisor}/api/accounts/authorize`);
      url.search = new URLSearchParams({
        client_id: registro.clienteId ?? 'dynamic_agent_client', ...(registro.clienteId ? {} : { agent_name_hint: 'ocrterminal' }),
        ext_agent_host_id: registro.anfitrion, response_type: 'code', redirect_uri: redireccion,
        scope: `openid profile email offline_access resource.invoke ${PERMISO}`, resource: RECURSO, state: estado, nonce,
        code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verificador).digest('base64url'),
      }).toString();
      await this.o.abrir(url.href);
      const p = await vuelta;
      const clienteId = p.get('client_id') ?? registro.clienteId, codigo = p.get('code');
      if (!clienteId || !codigo || (registro.clienteId && clienteId !== registro.clienteId)) throw new ErrorIa('autenticacion', 'Respuesta de inicio de sesión incompleta');
      const r = await this.pedirToken({ grant_type: 'authorization_code', client_id: clienteId, code: codigo, code_verifier: verificador, redirect_uri: redireccion, resource: RECURSO });
      const sub = await this.validar(r.id_token ?? '', clienteId, nonce);
      this.o.credenciales.guardar('chatgpt:registro', { ...registro, clienteId });
      // Un inicio de sesión válido no implica permiso para usar el plan.
      if (!(r.scope ?? '').split(' ').includes(PERMISO)) throw new ErrorIa('autenticacion', 'La cuenta no autorizó el uso del plan de ChatGPT');
      this.guardar({ clienteId, sub, idToken: r.id_token! }, r);
    } finally { servidor.close(); servidor.closeAllConnections(); if (this.intento === intento) this.intento = null; }
  }

  /** Token vigente; lo renueva si está a punto de caducar. Las renovaciones se comparten: el token de renovación rota. */
  async token(): Promise<string> {
    const c = this.cuenta;
    if (!c) throw new ErrorIa('autenticacion', 'La cuenta de ChatGPT no está conectada');
    if (c.caduca - Date.now() > 120_000) return c.acceso;
    return (this.renovando ??= this.renovar(c).finally(() => { this.renovando = null; }));
  }

  async desconectar() {
    this.intento?.abort();
    const c = this.cuenta;
    this.o.credenciales.borrar('chatgpt');
    if (!c) return;
    const { revocation_endpoint: url } = await this.descubrir();
    const r = await this.f(url, { method: 'POST', body: new URLSearchParams({ token: c.renovacion, token_type_hint: 'refresh_token', client_id: c.clienteId }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new ErrorIa('red', 'Cuenta quitada de este equipo, pero OpenAI no confirmó la revocación');
  }

  private async renovar(c: Cuenta) {
    // Mientras tanto se pudo desconectar o conectar otra cuenta: esa no se toca.
    const vigente = () => this.cuenta?.renovacion === c.renovacion;
    const r = await this.pedirToken({ grant_type: 'refresh_token', client_id: c.clienteId, refresh_token: c.renovacion, resource: RECURSO }, () => { if (vigente()) this.o.credenciales.borrar('chatgpt'); });
    if (vigente()) this.guardar({ clienteId: c.clienteId, sub: c.sub, idToken: r.id_token ?? c.idToken }, r);
    return r.access_token;
  }
  private guardar(c: Pick<Cuenta, 'clienteId' | 'sub' | 'idToken'>, r: RespuestaToken) {
    this.o.credenciales.guardar('chatgpt', { ...c, acceso: r.access_token, renovacion: r.refresh_token, caduca: Date.now() + r.expires_in * 1000 } satisfies Cuenta);
  }

  private async pedirToken(campos: Record<string, string>, alCaducar?: () => void): Promise<RespuestaToken> {
    let r: Response;
    try { r = await this.f(`${this.emisor}/api/accounts/oauth/token`, { method: 'POST', body: new URLSearchParams(campos), signal: AbortSignal.timeout(30000) }); }
    catch { throw new ErrorIa('red', 'No se pudo contactar con OpenAI'); }
    const cuerpo = (await r.json().catch(() => ({}))) as RespuestaToken & { error?: string | { code?: string } };
    if (r.ok && cuerpo.access_token && cuerpo.refresh_token) return cuerpo;
    const codigo = typeof cuerpo.error === 'string' ? cuerpo.error : cuerpo.error?.code;
    if (r.status >= 500 || r.status === 429) throw new ErrorIa('red', `OpenAI no está disponible (${r.status})`);
    if (codigo && CADUCADOS.has(codigo)) alCaducar?.();
    throw new ErrorIa('autenticacion', 'La sesión de ChatGPT ya no es válida; vuelve a conectar la cuenta');
  }

  private esperarVuelta(servidor: http.Server, estado: string, senal: AbortSignal) {
    return new Promise<URLSearchParams>((ok, mal) => {
      const reloj = setTimeout(() => mal(new ErrorIa('cancelado', 'Se agotó el tiempo para iniciar sesión')), this.o.esperaMs ?? 300_000);
      senal.addEventListener('abort', () => { clearTimeout(reloj); mal(new ErrorIa('cancelado', 'Inicio de sesión cancelado')); });
      servidor.on('request', (pet, res) => {
        const u = URL.parse(`http://127.0.0.1${pet.url ?? '/'}`);
        // Otra página podría llamar a este puerto: sin el estado correcto no se hace nada.
        if (!u || pet.method !== 'GET' || u.pathname !== '/auth/callback' || !iguales(u.searchParams.get('state') ?? '', estado)) { res.writeHead(404).end(); return; }
        clearTimeout(reloj);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'", connection: 'close' }).end(this.o.paginaFinal());
        if (u.searchParams.has('error')) mal(new ErrorIa(u.searchParams.get('error') === 'access_denied' ? 'cancelado' : 'autenticacion', 'No se autorizó el acceso')); else ok(u.searchParams);
      });
    });
  }

  private async descubrir() {
    const r = await this.f(`${this.emisor}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new ErrorIa('red', 'No se pudo consultar la configuración de OpenAI');
    return (await r.json()) as { jwks_uri: string; revocation_endpoint: string };
  }
  private async validar(jwt: string, cliente: string, nonce: string): Promise<string> {
    const malo = () => new ErrorIa('autenticacion', 'La identidad recibida no es válida');
    const [c, p, f] = jwt.split('.');
    if (!c || !p || !f) throw malo();
    const leer = (x: string) => JSON.parse(Buffer.from(x, 'base64url').toString()) as Record<string, unknown>;
    const cabecera = leer(c), datos = leer(p);
    const { jwks_uri } = await this.descubrir();
    const { keys } = (await (await this.f(jwks_uri, { signal: AbortSignal.timeout(15000) })).json()) as { keys: (JsonWebKey & { kid?: string })[] };
    const jwk = keys.find((k) => k.kid === cabecera.kid);
    if (!jwk || !['RS256', 'ES256'].includes(String(cabecera.alg))) throw malo();
    const firma = verify('sha256', Buffer.from(`${c}.${p}`), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(f, 'base64url'));
    const aud = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
    if (!firma || datos.iss !== this.emisor || !aud.includes(cliente) || Number(datos.exp) * 1000 < Date.now() || datos.nonce !== nonce || typeof datos.sub !== 'string') throw malo();
    return datos.sub;
  }
}
