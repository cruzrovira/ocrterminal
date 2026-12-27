import type { ITheme } from '@xterm/xterm';

/** Colores de la interfaz. `fondo` va en canales RGB porque se mezcla con la opacidad. */
interface Interfaz { fondo: string; texto: string; tenue: string; linea: string; acento: string; bien: string; mal: string; superficie: string }
export interface Tema { id: string; clave: string; oscuro: boolean; ui: Interfaz; terminal: ITheme }

/** Los 16 colores ANSI en orden: negro, rojo, verde, amarillo, azul, magenta, cian, blanco y sus versiones brillantes. */
const NOMBRES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'] as const;

function crear(clave: string, oscuro: boolean, ui: Interfaz, ansi: string, seleccion: string): Tema {
  const [r, g, b] = ui.fondo.split(' ').map(Number) as [number, number, number];
  const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const colores = Object.fromEntries(ansi.split(' ').map((c, i) => [NOMBRES[i], `#${c}`]));
  // El fondo de xterm es transparente; su color solo sirve para calcular el texto invertido.
  return { id: `ocr-${clave}`, clave, oscuro, ui, terminal: { ...colores, background: `${hex}00`, foreground: ui.texto, cursor: ui.acento, cursorAccent: hex, selectionBackground: seleccion } };
}

export const TEMAS: readonly Tema[] = [
  crear('oscuro', true, { fondo: '16 18 24', texto: '#e6e8ec', tenue: '#9aa3b2', linea: '#ffffff1f', acento: '#6fa8ff', bien: '#4cc38a', mal: '#ff6b6b', superficie: '#232732' },
    '3b4252 ff6b6b 4cc38a e5c07b 6fa8ff c792ea 56c8d8 d8dee9 737d91 ff8b8b 6fdca6 f5d595 93bfff dcb0ff 7fe0ee ffffff', '#6fa8ff55'),
  crear('grafito', true, { fondo: '30 30 31', texto: '#e4e2de', tenue: '#a5a29c', linea: '#ffffff1f', acento: '#e0a458', bien: '#8fbf7f', mal: '#f07c6c', superficie: '#2b2b2d' },
    '454545 f07c6c 8fbf7f e0b866 82a8d0 c097c0 7fbcb4 d6d3cd 807d78 ff9a8a a9d89a f2cf85 a3c4ea d9b3d9 9bd8cf ffffff', '#e0a45855'),
  crear('bosque', true, { fondo: '14 26 23', texto: '#dce8df', tenue: '#93aa9d', linea: '#ffffff1c', acento: '#5fd0a5', bien: '#8fd16a', mal: '#f2806f', superficie: '#1d332d' },
    '34483f f2806f 8fd16a d9c46c 6fb3c9 c39ad1 5fd0c0 cfdcd2 6f877a ff9d8d abe889 eedb88 92d0e4 dab5e8 86e8da f4fbf6', '#5fd0a555'),
  crear('ciruela', true, { fondo: '29 20 36', texto: '#ece3f2', tenue: '#ab9bb8', linea: '#ffffff1f', acento: '#d68cf0', bien: '#72d0a0', mal: '#ff7391', superficie: '#33253f' },
    '4a3b58 ff7391 72d0a0 eac46f 8fa6ff d68cf0 6ecbe0 ded2e6 85739a ff93ab 93e6bb f7d98f afc0ff e8adfc 92e1f2 ffffff', '#d68cf055'),
  crear('claro', false, { fondo: '248 249 251', texto: '#1c2029', tenue: '#566072', linea: '#00000024', acento: '#1f5fd1', bien: '#1c7c4c', mal: '#c22f2f', superficie: '#ffffff' },
    '1c2029 b3261e 1a6e43 7a5a00 1f55bd 8a2f9c 0b6a7a 5b6474 4a5263 c22f2f 1c7c4c 8a6500 2a66d6 9b3fb0 0e7688 2f3644', '#1f5fd140'),
  crear('papel', false, { fondo: '244 238 225', texto: '#2e2a22', tenue: '#66604f', linea: '#00000026', acento: '#96501b', bien: '#3f6b25', mal: '#a8342a', superficie: '#fbf7ec' },
    '2e2a22 a8342a 3f6b25 7d5700 2b5a8c 84426f 1f6a62 635d4f 514b3f b23c31 47762b 875f00 32679e 934c7c 25766d 3a352b', '#96501b40'),
];

export const temaDe = (id: string) => TEMAS.find((t) => t.id === id) ?? TEMAS[0]!;

/** Lleva el tema a las variables CSS; las terminales se actualizan por su cuenta. */
export function aplicarTema(t: Tema, raiz: HTMLElement) {
  for (const [k, v] of Object.entries(t.ui)) raiz.style.setProperty(`--${k}`, v);
  for (const n of NOMBRES) raiz.style.setProperty(`--ansi-${n}`, t.terminal[n]!);
  raiz.style.colorScheme = t.oscuro ? 'dark' : 'light';
}
