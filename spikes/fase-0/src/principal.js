const { app } = require('electron');
const { crearVentana, MODOS } = require('./ventana');
const modo = process.argv.find((a) => a.startsWith('--modo='))?.slice(7);
app.whenReady().then(() => crearVentana(MODOS[modo] ? modo : 'transparente'));
app.on('window-all-closed', () => app.quit());
