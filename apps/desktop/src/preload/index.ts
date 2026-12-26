import { contextBridge, ipcRenderer } from 'electron';
import type { ApiOcr } from '@ocr/contracts';

const pedir = (canal: string) => (...a: unknown[]) => ipcRenderer.invoke(canal, ...a);
const enviar = (canal: string) => (...a: unknown[]) => ipcRenderer.send(canal, ...a);
const suscribir = (canal: string) => (f: (...a: never[]) => void) => {
  const g = (_e: unknown, ...a: unknown[]) => f(...(a as never[]));
  ipcRenderer.on(canal, g);
  return () => { ipcRenderer.off(canal, g); };
};
const api: ApiOcr = {
  ajustes: { leer: pedir('ajustes:leer'), guardar: pedir('ajustes:guardar'), alCambiar: suscribir('ajustes:cambio') },
  terminal: {
    shells: pedir('terminal:shells'), crear: pedir('terminal:crear'), escribir: enviar('terminal:escribir'), redimensionar: enviar('terminal:tam'),
    confirmar: enviar('terminal:confirmar'), cerrar: enviar('terminal:cerrar'), alRecibir: suscribir('terminal:datos'), alTerminar: suscribir('terminal:fin'),
  },
  historial: { guardar: pedir('historial:guardar'), buscar: pedir('historial:buscar') },
  ventana: enviar('ventana'), copiar: pedir('portapapeles:copiar'), pegar: pedir('portapapeles:pegar'),
};
contextBridge.exposeInMainWorld('ocr', api);
