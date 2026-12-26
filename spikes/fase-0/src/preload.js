const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ocr', {
  iniciar: (t) => ipcRenderer.send('pty:iniciar', t),
  escribir: (d) => ipcRenderer.send('pty:escribir', d),
  tam: (t) => ipcRenderer.send('pty:tam', t),
  alRecibir: (f) => ipcRenderer.on('pty:datos', (_e, d) => f(d)),
  ventana: (a) => ipcRenderer.send('ventana', a),
});
