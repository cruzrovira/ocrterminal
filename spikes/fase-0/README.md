# Fase 0: prueba técnica de bloques y transparencia

Prototipo desechable. Probado el 26-12-2026 en Windows 11 (10.0.26300), Snapdragon X Elite, pantalla a escala 2, Electron 45.8.2 ARM64 y PowerShell 7.7.1.

**Resultado: viable.** Electron, xterm.js y node-pty sirven como base.

## Cómo probarlo

```powershell
npm install
npm run preparar:arm64
npm start
```

`preparar:arm64` es necesario porque el Node instalado en este equipo es x64 y descargaría el Electron equivocado.

## Decisiones

| Tema | Decisión | Motivo |
|---|---|---|
| Ventana | `transparent: true` y desenfoque activable | Es la única opción que ofrece ambos efectos y se mantiene sin foco |
| Quitar el desenfoque | `setBackgroundMaterial('none')` **y** `setBackgroundColor('#00000000')` | Sin lo segundo, la ventana se queda opaca |
| Motor de consola | El ConPTY incluido en node-pty (`useConptyDll: true`) | El de Windows añadía espacios al final de algunas líneas (4 de 4 secuencias completas); el incluido, ninguna |
| Bloques | Marcas OSC 133 y capa propia sobre xterm.js | Conserva intactos los programas interactivos |

## Mediciones

Fracción del fondo que se ve con la opacidad al 40 % (0 = nada):

| Estado | Transparente | Acrílico solo | Transparente + acrílico |
|---|---|---|---|
| Normal, movida, redimensionada, maximizada | 0,52 | 0,49 | 0,49 |
| Sin foco | 0,52 | **0** | 0,49 |
| Desenfoca el fondo | No | Sí | Sí |
| Fotogramas por segundo con salida continua | 121 | 121 | 121 |

La ventana opaca de referencia también da 121: no se aprecia coste.

Pruebas: bloques 17/17, pantalla completa 10/10, transparencia 27/28. El fallo es el acrílico solo sin foco, la opción descartada.

## Límites encontrados

- Windows no permite graduar el desenfoque: solo activarlo o no. La opacidad sí es gradual.
- Sin desenfoque y con poca opacidad, el texto se lee mal sobre fondos con mucho contraste.
- Si la salida supera el historial (10 000 líneas), el bloque solo conserva el final y se marca como truncado.
- Un programa podría falsificar las marcas de bloque; en la fase 2 hay que añadirles un identificador secreto.

## Sin comprobar

- Ajuste a los bordes (Win+flechas y arrastre): requiere probarlo a mano. La ventana transparente no tiene el estilo de borde redimensionable de Windows (`WS_THICKFRAME`), así que podría fallar.
- `claude` se probó hasta su pantalla de confianza de carpeta, sin iniciar una conversación.
- Equipos x64, otras tarjetas gráficas, varios monitores y otras shells.
