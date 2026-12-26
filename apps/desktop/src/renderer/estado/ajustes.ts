import { leerAjustes, type Ajustes } from '@ocr/contracts';
import { create } from 'zustand';
/** Copia de solo lectura. Para cambiar un ajuste: window.ocr.ajustes.guardar(...) */
export const usarAjustes = create<Ajustes>(() => leerAjustes({}));
