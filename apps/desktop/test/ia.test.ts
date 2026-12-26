import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { detectarShells } from '@ocr/terminal/nodo';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CuentaChatGPT } from '../src/main/ia/chatgpt.ts';
import { ejecutarComando } from '../src/main/ia/comandos.ts';
import { Credenciales, type Cifrador } from '../src/main/ia/credenciales.ts';

const cifrador: Cifrador = { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from(t).map((b) => b ^ 90) as Buffer, decryptString: (b) => Buffer.from(b.map((x) => x ^ 90)).toString() };
const archivo = () => path.join(mkdtempSync(path.join(os.tmpdir(), 'ocr-ia-')), 'c.json');
const cerrar: (() => void)[] = [];
afterEach(() => cerrar.splice(0).forEach((f) => f()));

/** Servidor de identidad simulado, con el mismo protocolo que el de OpenAI. */
async function openai({ scope = 'openid chatgpt.tokens.use.direct', nonceMalo = false, dura = 3600 } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const v = { nonce: '', renovaciones: 0, revocado: '', renovar: 200, pedidos: [] as URLSearchParams[] };
  const s = http.createServer((q, r) => {
    let c = ''; q.on('data', (d) => (c += d)); q.on('end', () => {
      const u = new URL(q.url!, 'http://x'), b = new URLSearchParams(c), json = (x: unknown, k = 200) => r.writeHead(k, { 'content-type': 'application/json' }).end(JSON.stringify(x));
      if (u.pathname.endsWith('openid-configuration')) return json({ jwks_uri: `${base}/jwks`, revocation_endpoint: `${base}/revocar` });
      if (u.pathname === '/jwks') return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
      if (u.pathname === '/revocar') { v.revocado = b.get('token')!; return r.end(); }
      v.pedidos.push(b);
      if (b.get('grant_type') === 'refresh_token') { v.renovaciones++; if (v.renovar !== 200) return json({ error: 'refresh_token_reused' }, v.renovar); return json({ access_token: `a${v.renovaciones}`, refresh_token: `r${v.renovaciones}`, expires_in: 3600 }); }
      const p = [{ alg: 'RS256', kid: 'k1' }, { iss: base, aud: 'oaiapp_1', exp: Date.now() / 1000 + 600, nonce: nonceMalo ? 'otro' : v.nonce, sub: 'u1' }].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
      json({ access_token: 'a0', refresh_token: 'r0', id_token: `${p}.${sign('sha256', Buffer.from(p), privateKey).toString('base64url')}`, expires_in: dura, scope });
    });
  });
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); cerrar.push(() => s.close());
  const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`, f = archivo(), credenciales = new Credenciales(f, cifrador);
  const crear = (respuesta: (u: URL) => Record<string, string> = (u) => ({ code: 'c', state: u.searchParams.get('state')!, client_id: 'oaiapp_1' })) => new CuentaChatGPT({
    credenciales, emisor: base, paginaFinal: () => 'ok', esperaMs: 1500,
    abrir: async (url) => { const u = new URL(url); v.nonce = u.searchParams.get('nonce')!; void fetch(`${u.searchParams.get('redirect_uri')}?${new URLSearchParams(respuesta(u))}`).catch(() => {}); },
  });
  return { v, crear, credenciales, f };
}

describe('cuenta de ChatGPT', () => {
  test('inicia sesión con PKCE y guarda los tokens cifrados', async () => {
    const { v, crear, f } = await openai(), c = crear(); await c.conectar();
    expect(await c.token()).toBe('a0'); expect(v.pedidos[0]!.get('code_verifier')!.length).toBeGreaterThan(42); expect(readFileSync(f, 'utf8')).not.toContain('a0"');
  });
  test('renueva una sola vez aunque haya varias peticiones', async () => {
    const { v, crear } = await openai({ dura: 1 }), c = crear(); await c.conectar();
    expect(await Promise.all([c.token(), c.token(), c.token()])).toEqual(['a1', 'a1', 'a1']); expect(v.renovaciones).toBe(1);
  });
  test('una renovación rechazada desconecta; un fallo temporal no', async () => {
    const { v, crear } = await openai({ dura: 1 }), c = crear(); await c.conectar();
    v.renovar = 503; await expect(c.token()).rejects.toMatchObject({ codigo: 'red' }); expect(c.conectada).toBe(true);
    v.renovar = 400; await expect(c.token()).rejects.toMatchObject({ codigo: 'autenticacion' }); expect(c.conectada).toBe(false);
  });
  test('rechaza estado ajeno, nonce incorrecto y falta de permiso', async () => {
    const a = (await openai()).crear(() => ({ code: 'c', state: 'x', client_id: 'oaiapp_1' })); await expect(a.conectar()).rejects.toMatchObject({ codigo: 'cancelado' });
    const b = (await openai({ nonceMalo: true })).crear(); await expect(b.conectar()).rejects.toMatchObject({ codigo: 'autenticacion' });
    const c = (await openai({ scope: 'openid' })).crear(); await expect(c.conectar()).rejects.toMatchObject({ codigo: 'autenticacion' }); expect(c.conectada).toBe(false);
  });
  test('una petición malformada durante el inicio de sesión no interrumpe nada', async () => {
    const { crear } = await openai(); let llamadas = 0;
    const c = crear((u) => ({ code: 'c', state: u.searchParams.get('state')!, client_id: 'oaiapp_1' })), o = (c as unknown as { o: { abrir: (u: string) => Promise<void> } }).o, abrir = o.abrir;
    o.abrir = async (url) => {
      const u = new URL(url), r = new URL(u.searchParams.get('redirect_uri')!);
      for (const ruta of [`/auth/callback?state=${encodeURIComponent('ñ'.repeat(32))}`, '//', '/otra']) { const x = await new Promise<number>((ok) => http.get({ host: r.hostname, port: r.port, path: ruta }, (q) => { q.resume(); ok(q.statusCode!); })); expect(x).toBe(404); llamadas++; }
      return abrir(url);
    };
    await c.conectar(); expect(llamadas).toBe(3); expect(c.conectada).toBe(true);
  });
  test('una renovación antigua no pisa la cuenta conectada después', async () => {
    const { crear, credenciales } = await openai({ dura: 1 }), c = crear(); await c.conectar();
    const p = c.token(); const nueva = { ...credenciales.leer<object>('chatgpt')!, renovacion: 'otra', acceso: 'de-otra' }; credenciales.guardar('chatgpt', nueva);
    await p; expect(credenciales.leer('chatgpt')).toMatchObject({ acceso: 'de-otra' });
  });
  test('desconectar revoca en OpenAI', async () => { const { v, crear } = await openai(), c = crear(); await c.conectar(); await c.desconectar(); expect(v.revocado).toBe('r0'); expect(c.conectada).toBe(false); });
});
test('sin cifrado disponible no se guarda nada', () => {
  const f = archivo(); expect(() => new Credenciales(f, { ...cifrador, isEncryptionAvailable: () => false }).guardar('x', 'secreto')).toThrow(); expect(new Credenciales(f, cifrador).leer('x')).toBeNull();
});
describe.each((await detectarShells()).filter((s) => s.tipo !== 'wsl' && s.tipo !== 'ssh'))('comandos del agente en $nombre', (shell) => {
  const bash = shell.tipo === 'bash', senal = () => new AbortController().signal, cwd = mkdtempSync(path.join(os.tmpdir(), 'ocr-cmd-'));
  test('salida con tildes y código', async () => {
    expect(await ejecutarComando(shell, cwd, 'echo "acción ñ"', senal())).toEqual({ salida: 'acción ñ', codigo: 0 });
    expect((await ejecutarComando(shell, cwd, bash ? 'exit 4' : 'cmd /c exit 4', senal())).codigo).toBe(4);
    expect((await ejecutarComando(shell, cwd, bash ? 'pwd -W' : '(Get-Location).Path', senal())).salida.toLowerCase().replaceAll('/', '\\')).toContain(path.basename(cwd).toLowerCase());
  });
  if (!bash) test('un proceso en segundo plano no deja colgado al agente', async () => {
    const t = Date.now(); await ejecutarComando(shell, cwd, 'Start-Process -NoNewWindow ping -ArgumentList "-n","6","127.0.0.1"; echo fin', senal()); expect(Date.now() - t).toBeLessThan(5000);
  });
  if (!bash) test('comillas, barras y varias líneas llegan intactas', async () => expect((await ejecutarComando(shell, cwd, '$a = "x \\"\nWrite-Output "$a|""y"""\n\'c:\\d\\\'', senal())).salida.split(/\r?\n/)).toEqual(['x \\|"y"', 'c:\\d\\']));
  if (!bash) test('los errores llegan como texto legible', async () => { const r = await ejecutarComando(shell, cwd, 'Write-Error "malo"', senal()); expect(r.salida).toContain('malo'); expect(r.salida).not.toContain('CLIXML'); expect(r.codigo).toBe(1); });
  test('cancelar termina también los procesos hijos', async () => {
    const c = new AbortController(), t = Date.now(); setTimeout(() => c.abort(new Error('alto')), 800);
    await expect(ejecutarComando(shell, cwd, 'ping -n 30 127.0.0.1', c.signal)).rejects.toThrow('alto'); expect(Date.now() - t).toBeLessThan(8000);
  });
});
vi.setConfig({ testTimeout: 20000 });
