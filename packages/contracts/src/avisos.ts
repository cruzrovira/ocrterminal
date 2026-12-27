export interface ComandoTerminado { panel: number; comando: string; codigo: number; ms: number }

/** A partir de aquí es razonable que el usuario se haya ido a otra ventana. */
export const duracionLarga = (ms: number) => ms >= 10_000;
