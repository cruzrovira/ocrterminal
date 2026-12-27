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
  espacio: { leer: pedir('espacio:leer'), guardar: enviar('espacio:guardar') },
  avisos: { comandoTerminado: enviar('avisos:comando'), alPulsar: suscribir('avisos:pulsado') },
  version: { nueva: pedir('version:nueva'), abrir: enviar('version:abrir') },
  terminal: {
    shells: pedir('terminal:shells'), crear: pedir('terminal:crear'), escribir: enviar('terminal:escribir'), redimensionar: enviar('terminal:tam'),
    confirmar: enviar('terminal:confirmar'), cerrar: enviar('terminal:cerrar'), alRecibir: suscribir('terminal:datos'), alTerminar: suscribir('terminal:fin'),
  },
  historial: { guardar: pedir('historial:guardar'), buscar: pedir('historial:buscar') },
  ia: {
    proveedores: pedir('ia:proveedores'), guardarClave: pedir('ia:clave'), conectarCuenta: pedir('ia:cuenta'), desconectar: pedir('ia:desconectar'),
    modelos: pedir('ia:modelos'), enviar: pedir('ia:enviar'), responderPermiso: enviar('ia:permiso'), cancelar: enviar('ia:cancelar'),
    alEvento: suscribir('ia:evento'), conversaciones: pedir('ia:conversaciones'), abrir: pedir('ia:abrir'), borrar: pedir('ia:borrar'), skills: pedir('ia:skills'),
  },
  mcp: { guardar: pedir('ia:mcp-guardar'), borrar: pedir('ia:mcp-borrar'), probar: pedir('ia:mcp-probar') },
  completar: pedir('completar'),
  workflows: { listar: pedir('workflows:listar'), guardar: pedir('workflows:guardar'), borrar: pedir('workflows:borrar') },
  notebooks: { listar: pedir('notebooks:listar'), abrir: pedir('notebooks:abrir'), guardar: pedir('notebooks:guardar'), borrar: pedir('notebooks:borrar') },
  ventana: enviar('ventana'), copiar: pedir('portapapeles:copiar'), pegar: pedir('portapapeles:pegar'),
};
contextBridge.exposeInMainWorld('ocr', api);
