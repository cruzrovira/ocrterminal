import { app, BrowserWindow, clipboard, ipcMain, Menu, net, Notification, safeStorage, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import path from 'node:path';
import { ErrorIa, errorATexto, esquemaServidorMcp, type Ajustes, type Bloque, type ComandoTerminado, type DatosWorkflow, type Envio, type NuevaSesion, type ProveedorId, type RespuestaPermiso, type ServidorMcp } from '@ocr/contracts';
import { crearTraductor } from '@ocr/i18n';
import { prepararIntegracion } from '@ocr/terminal/nodo';
import { AccesoMenu, CLSID_INSTALADA, CLSID_SUELTA, identificador, olvidarClsid } from './acceso.ts';
import { AlmacenAjustes } from './ajustes.ts';
import { textoAviso } from './avisos.ts';
import { Biblioteca } from './biblioteca.ts';
import { completar } from './completar.ts';
import { CuentaChatGPT } from './ia/chatgpt.ts';
import { AlmacenEspacio } from './espacio.ts';
import { Conversaciones } from './ia/conversaciones.ts';
import { Credenciales } from './ia/credenciales.ts';
import { ServiciosMcp } from './ia/mcp.ts';
import { ServicioIa } from './ia/servicio.ts';
import { abrirBase, Historial } from './historial.ts';
import { datosPortables } from './portable.ts';
import { Sesiones } from './sesiones.ts';
import { PAGINA_VERSIONES, Versiones } from './versiones.ts';

// Las pruebas y la versión portable usan una carpeta de datos propia.
const datosPropios = datosPortables(process.env), carpetaDatos = process.env.OCR_DATOS ?? datosPropios;
if (carpetaDatos) app.setPath('userData', carpetaDatos);
app.setAppUserModelId(identificador(app.isPackaged));
// Portable, desarrollo y pruebas: no deben dejar nada en el equipo.
const suelta = !!carpetaDatos || !app.isPackaged;
app.setToastActivatorCLSID(suelta ? CLSID_SUELTA : CLSID_INSTALADA);
// Dos procesos escribirían a la vez las credenciales y los ajustes. El bloqueo es por carpeta de datos.
if (!app.requestSingleInstanceLock()) app.exit(0);

const aplicarFondo = (w: BrowserWindow, desenfoque: boolean) => {
  w.setBackgroundMaterial(desenfoque ? 'acrylic' : 'none');
  // Sin restablecer el color, la ventana se queda opaca al quitar el material.
  if (!desenfoque) w.setBackgroundColor('#00000000');
};

void app.whenReady().then(() => {
  // El menú predeterminado recargaría la ventana con Ctrl+R y cerraría las sesiones.
  if (app.isPackaged) Menu.setApplicationMenu(null);
  const datos = app.getPath('userData'), integracion = path.join(datos, 'integracion');
  prepararIntegracion(integracion);
  const ajustes = new AlmacenAjustes(path.join(datos, 'ajustes.json'));
  const espacio = new AlmacenEspacio(path.join(datos, 'espacio.json'), () => ajustes.leer().restaurarPestanas);
  const base = abrirBase(path.join(datos, 'ocrterminal.db')), historial = new Historial(base);
  const sesiones = new Sesiones(integracion);

  const win = new BrowserWindow({
    width: 1100, height: 720, minWidth: 480, minHeight: 320, frame: false, transparent: true, backgroundColor: '#00000000', show: false, title: 'ocrterminal',
    webPreferences: { preload: path.join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  aplicarFondo(win, ajustes.leer().desenfoque);
  const traer = () => { if (win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
  app.on('second-instance', traer);
  win.once('ready-to-show', () => (process.env.OCR_DATOS ? win.showInactive() : win.show()));

  // Solo se atiende al marco principal de nuestra ventana.
  const propia = (e: IpcMainEvent | IpcMainInvokeEvent) => e.senderFrame === win.webContents.mainFrame;
  const responder = <A extends unknown[]>(canal: string, f: (...a: A) => unknown) => ipcMain.handle(canal, (e, ...a) => { if (!propia(e)) throw new Error('Origen no permitido'); return f(...(a as A)); });
  const escuchar = <A extends unknown[]>(canal: string, f: (...a: A) => void) => ipcMain.on(canal, (e, ...a) => { if (propia(e)) f(...(a as A)); });

  responder('ajustes:leer', () => ajustes.leer());
  const guardarAjustes = (c: Partial<Ajustes>) => {
    const antes = ajustes.leer(), nuevos = ajustes.guardar(c);
    if (antes.desenfoque !== nuevos.desenfoque) aplicarFondo(win, nuevos.desenfoque);
    if (antes.restaurarPestanas && !nuevos.restaurarPestanas) espacio.olvidar();
    win.webContents.send('ajustes:cambio', nuevos);
    return nuevos;
  };
  // Los servidores MCP ejecutan programas: solo se cambian por su propio canal.
  responder('ajustes:guardar', ({ mcp: _mcp, ...c }: Partial<Ajustes>) => guardarAjustes(c));
  responder('espacio:leer', () => espacio.leer());
  escuchar('espacio:guardar', (e: unknown) => espacio.guardar(e));

  // Se guarda la referencia: si se libera, Windows deja de avisar de la pulsación.
  const notificaciones = new Set<Notification>();
  const programas = path.join(app.getPath('appData'), 'Microsoft/Windows/Start Menu/Programs');
  const acceso = new AccesoMenu(path.join(programas, app.isPackaged ? 'ocrterminal.lnk' : 'Electron.lnk'), process.execPath, (r) => { try { return shell.readShortcutLink(r).target; } catch { return null; } });
  let avisado = false;
  app.on('will-quit', () => { if (suelta && avisado) { acceso.revertir(); olvidarClsid(CLSID_SUELTA); } });
  escuchar('avisos:comando', (c: ComandoTerminado) => {
    if (!ajustes.leer().avisarComandos || win.isFocused()) return;
    const texto = textoAviso(c, crearTraductor(ajustes.leer().idioma).t);
    if (!texto) return;
    // El parpadeo también sirve donde Windows no muestra notificaciones (versión portable o «No molestar»).
    win.flashFrame(true);
    const primera = suelta && !avisado; avisado = true;
    if (primera) acceso.recordar();
    const n = new Notification(texto), quitar = () => notificaciones.delete(n);
    notificaciones.add(n);
    n.on('click', () => { quitar(); traer(); if (!win.isDestroyed()) win.webContents.send('avisos:pulsado', c.panel); });
    n.on('close', quitar); n.on('failed', quitar);
    n.show();
    if (primera) acceso.vigilar();
  });
  win.on('focus', () => win.flashFrame(false));

  // Ni en desarrollo ni en las pruebas se consulta GitHub.
  const servidorVersiones = process.env.OCR_VERSIONES, consultar = !!servidorVersiones || (app.isPackaged && !process.env.OCR_DATOS);
  const versiones = new Versiones({ actual: app.getVersion(), archivo: path.join(datos, 'version.json'), url: servidorVersiones, pedir: (url, o) => net.fetch(url, o) });
  responder('version:nueva', () => (consultar && ajustes.leer().buscarVersiones ? versiones.nueva() : null));
  escuchar('version:abrir', () => void shell.openExternal(`${PAGINA_VERSIONES}/latest`));
  responder('terminal:shells', () => sesiones.shells());
  responder('terminal:crear', (o: NuevaSesion) => sesiones.crear(win.webContents, o, ajustes.leer().shell));
  escuchar('terminal:escribir', (id: string, d: string) => sesiones.escribir(id, d));
  escuchar('terminal:tam', (id: string, c: number, r: number) => sesiones.redimensionar(id, c, r));
  escuchar('terminal:confirmar', (id: string, n: number) => sesiones.confirmar(id, n));
  escuchar('terminal:cerrar', (id: string) => sesiones.cerrar(id));
  const credenciales = new Credenciales(path.join(datos, 'credenciales.json'), safeStorage);
  const chatgpt = new CuentaChatGPT({
    credenciales, abrir: (url) => shell.openExternal(url),
    paginaFinal: () => { const { idioma } = ajustes.leer(); return `<!doctype html><html lang="${idioma}"><meta charset="utf-8"><title>ocrterminal</title><p>${crearTraductor(idioma).t('ia.vuelve')}</p></html>`; },
  });
  const mcp = new ServiciosMcp({ servidores: () => ajustes.leer().mcp, credenciales });
  const ia = new ServicioIa({
    mcp, datos, credenciales, chatgpt, conversaciones: new Conversaciones(base), ajustes: () => ajustes.leer(), shell: (id) => sesiones.preferida(id ?? ajustes.leer().shell),
    emitir: (id, e) => { if (!win.isDestroyed()) win.webContents.send('ia:evento', id, e); },
  });
  const responderIa = <A extends unknown[]>(canal: string, f: (...a: A) => unknown) => responder(`ia:${canal}`, async (...a: A) => { try { return await f(...a); } catch (e) { throw e instanceof ErrorIa ? new Error(errorATexto(e)) : e; } });
  responderIa('proveedores', () => ia.proveedores());
  responderIa('clave', (id: ProveedorId, k: string) => ia.guardarClave(id, k));
  responderIa('cuenta', () => chatgpt.conectar());
  responderIa('desconectar', (id: ProveedorId) => ia.desconectar(id));
  responderIa('modelos', (id: ProveedorId) => ia.modelos(id));
  responderIa('enviar', (e: Envio) => ia.enviar(e));
  responderIa('conversaciones', () => ia.conversaciones());
  responderIa('abrir', (id: string) => ia.abrir(id));
  responderIa('borrar', (id: string) => ia.borrar(id));
  responderIa('skills', (cwd: string | null) => ia.skills(cwd));
  responderIa('mcp-guardar', async (s: ServidorMcp, secretos: Record<string, string>) => {
    const nuevo = esquemaServidorMcp.parse(s);
    await mcp.cambiar(nuevo, secretos);
    guardarAjustes({ mcp: [...ajustes.leer().mcp.filter((x) => x.id !== nuevo.id), nuevo] });
  });
  responderIa('mcp-borrar', async (id: string) => { await mcp.quitar(id); guardarAjustes({ mcp: ajustes.leer().mcp.filter((x) => x.id !== id) }); });
  responderIa('mcp-probar', (id: string) => mcp.probar(id));
  escuchar('ia:permiso', (id: string, s: string, r: RespuestaPermiso) => ia.responderPermiso(id, s, r));
  escuchar('ia:cancelar', (id: string) => ia.cancelar(id));
  const biblioteca = new Biblioteca(datos);
  responder('completar', (linea: string, cwd: string | null) => completar(linea, cwd));
  responder('workflows:listar', (cwd: string | null) => biblioteca.workflows(cwd));
  responder('workflows:guardar', (w: DatosWorkflow, id?: string) => biblioteca.guardarWorkflow(w, id));
  responder('workflows:borrar', (id: string) => biblioteca.borrarWorkflow(id));
  responder('notebooks:listar', () => biblioteca.notebooks());
  responder('notebooks:abrir', (id: string) => biblioteca.abrirNotebook(id));
  responder('notebooks:guardar', (c: string, id?: string) => biblioteca.guardarNotebook(c, id));
  responder('notebooks:borrar', (id: string) => biblioteca.borrarNotebook(id));
  responder('historial:guardar', (b: Bloque) => historial.guardar(b));
  responder('historial:buscar', (t: string, l?: number) => historial.buscar(t, l));
  responder('portapapeles:copiar', (t: string) => clipboard.writeText(t));
  responder('portapapeles:pegar', () => clipboard.readText());
  escuchar('ventana', (a: string) => {
    if (a === 'cerrar') win.close();
    else if (a === 'minimizar') win.minimize();
    else if (a === 'maximizar') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
  });

  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // Al recargar la interfaz, las sesiones anteriores quedarían huérfanas.
  win.webContents.on('did-start-loading', () => { sesiones.cerrarTodas(); ia.cancelarTodo(); });
  win.on('closed', () => { sesiones.cerrarTodas(); ia.cancelarTodo(); void mcp.cerrarTodo(); });

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(path.join(import.meta.dirname, '../renderer/index.html'));
});
app.on('window-all-closed', () => app.quit());
