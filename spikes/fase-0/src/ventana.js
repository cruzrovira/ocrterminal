const { BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const pty = require('node-pty');

// transparente: ventana con canal alfa. acrilico: material de Windows 11. mixta: ambos.
const MODOS = {
  transparente: { transparent: true, backgroundColor: '#00000000' },
  acrilico: { backgroundMaterial: 'acrylic', backgroundColor: '#00000000' },
  opaca: { backgroundColor: '#101218' }, // solo como referencia de rendimiento
  mixta: { transparent: true, backgroundMaterial: 'acrylic', backgroundColor: '#00000000' },
};

function crearVentana(modo = 'transparente', extra = {}) {
  const win = new BrowserWindow({
    width: 1000, height: 640, frame: false, title: 'ocrterminal · fase 0',
    ...MODOS[modo], ...extra,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  const wc = win.webContents;
  const ruta = path.join(__dirname, 'integracion.ps1').replaceAll("'", "''");
  let proceso;

  const alIniciar = (e, { cols, rows }) => {
    if (e.sender !== wc || proceso) return;
    const env = { ...process.env, TERM_PROGRAM: 'ocrterminal', COLORTERM: 'truecolor' };
    for (const k of Object.keys(env)) if (/^(CLAUDE|ELECTRON_)/i.test(k)) delete env[k];
    // Se carga como texto para no tener que cambiar la política de ejecución del usuario.
    proceso = pty.spawn('pwsh.exe', ['-NoLogo', '-NoExit', '-Command',
      `. ([scriptblock]::Create((Get-Content -Raw -LiteralPath '${ruta}')))`],
      { name: 'xterm-256color', cols, rows, cwd: process.env.USERPROFILE, env, useConptyDll: extra.conptyDll !== false });
    proceso.onData((d) => { if (!wc.isDestroyed()) wc.send('pty:datos', d); });
    proceso.onExit(() => { proceso = null; if (!win.isDestroyed()) win.close(); });
  };
  const alEscribir = (e, d) => { if (e.sender === wc) proceso?.write(d); };
  const alRedimensionar = (e, { cols, rows }) => { if (e.sender === wc) proceso?.resize(cols, rows); };
  const alControlar = (e, a) => {
    if (e.sender !== wc) return;
    if (a === 'cerrar') win.close();
    if (a === 'desenfocar') win.setBackgroundMaterial('acrylic');
    // Sin restablecer el color, la ventana se queda opaca al quitar el material.
    if (a === 'enfocar') { win.setBackgroundMaterial('none'); win.setBackgroundColor('#00000000'); }
    if (a === 'minimizar') win.minimize();
    if (a === 'maximizar') win.isMaximized() ? win.unmaximize() : win.maximize();
  };
  ipcMain.on('pty:iniciar', alIniciar); ipcMain.on('pty:escribir', alEscribir);
  ipcMain.on('pty:tam', alRedimensionar); ipcMain.on('ventana', alControlar);
  win.on('closed', () => {
    ipcMain.off('pty:iniciar', alIniciar); ipcMain.off('pty:escribir', alEscribir);
    ipcMain.off('pty:tam', alRedimensionar); ipcMain.off('ventana', alControlar);
    proceso?.kill();
  });
  win.loadFile(path.join(__dirname, 'index.html'), { query: { modo } });
  return win;
}
module.exports = { crearVentana, MODOS };
