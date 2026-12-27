// Instala, ejecuta, reinstala encima y desinstala, comprobando que los datos del usuario se conservan.
// Modifica el Windows en el que se ejecuta: está pensado para las máquinas desechables de GitHub.
// Uso: node scripts/probar-instalador.mjs <instalador.exe>
import './motivo.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

if (!process.env.CI) throw new Error('Solo se ejecuta en integración continua: instalaría y desinstalaría ocrterminal en este equipo.');
const instalador = path.resolve(process.argv[2]);
const destino = path.join(process.env.LOCALAPPDATA, 'Programs', 'ocrterminal'), exe = path.join(destino, 'ocrterminal.exe');
const datos = path.join(process.env.APPDATA, 'ocrterminal'), ajustes = path.join(datos, 'ajustes.json');
const esperar = async (f, que) => { for (let i = 0; !f(); i++) { if (i > 120) throw new Error(`Tiempo agotado: ${que}`); await new Promise((r) => setTimeout(r, 500)); } };
const probar = () => execFileSync(process.execPath, ['scripts/probar-paquete.mjs', exe], { stdio: 'inherit' });
const instalar = () => { execFileSync(instalador, ['/S', '/currentuser'], { timeout: 180_000 }); if (!existsSync(exe)) throw new Error(`No se instaló en ${destino}`); };

instalar(); console.log('Instalado'); probar();
mkdirSync(datos, { recursive: true }); writeFileSync(ajustes, '{"idioma":"en"}');
instalar(); console.log('Actualizado encima'); probar();
// La entrada que dejan los avisos de Windows (CLSID_INSTALADA en apps/desktop/src/main/acceso.ts).
const clave = 'HKCU\\Software\\Classes\\CLSID\\{7D3E0C52-9A41-4B7E-8E0B-2F6C51A9D3B4}';
execFileSync('reg.exe', ['add', `${clave}\\LocalServer32`, '/ve', '/d', exe, '/f'], { stdio: 'ignore' });
const desinstalador = readdirSync(destino).find((f) => /^Uninstall.*\.exe$/i.test(f));
execFileSync(path.join(destino, desinstalador), ['/S', '/currentuser'], { timeout: 180_000 });
await esperar(() => !existsSync(exe), 'desinstalar');
await esperar(() => { try { execFileSync('reg.exe', ['query', clave], { stdio: 'ignore' }); return false; } catch { return true; } }, 'quitar la entrada del registro');
if (readFileSync(ajustes, 'utf8') !== '{"idioma":"en"}') throw new Error('Se perdieron los datos del usuario');
console.log('Desinstalado, con los datos conservados');
