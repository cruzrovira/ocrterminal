export type TipoShell = 'pwsh' | 'powershell' | 'bash' | 'wsl' | 'ssh';
export interface Shell { id: string; nombre: string; tipo: TipoShell; ruta: string; distro?: string; /** Nombre del servidor en ~/.ssh/config. */ servidor?: string }

export interface Bloque {
  id: string;
  comando: string;
  salida: string;
  /** null mientras el comando se ejecuta. */
  codigo: number | null;
  cwd: string | null;
  /** Fecha de inicio en milisegundos. */
  inicio: number;
  ms: number;
  /** La salida superó el historial y solo se conserva el final. */
  truncado: boolean;
  /** La shell pidió no guardarlo en el historial. */
  sinHistorial: boolean;
}

export interface NuevaSesion { shellId?: string | null; cols: number; rows: number; cwd?: string }
/** `secreto` autentica las marcas de la shell: un programa no puede falsificar bloques. */
export interface Sesion { id: string; shell: Shell; secreto: string }
export interface EntradaHistorial { id: number; comando: string; cwd: string | null; codigo: number | null; inicio: number; ms: number }
