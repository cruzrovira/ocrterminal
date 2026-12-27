# ocrterminal

Terminal para Windows 11 que agrupa cada comando y su resultado en bloques y se conecta a los agentes de IA que ya tienes contratados. En español, con cambio a inglés.

## Instalar

### 1. Elige tu descarga

| Tu equipo | Instalador (recomendado) | Portable, sin instalar |
|---|---|---|
| La mayoría de los PC (Intel o AMD) | [**Instalador x64**](https://github.com/cruzrovira/ocrterminal/releases/latest/download/ocrterminal-instalador-x64.exe) | [Portable x64](https://github.com/cruzrovira/ocrterminal/releases/latest/download/ocrterminal-portable-x64.exe) |
| PC con procesador Snapdragon (ARM) | [**Instalador ARM64**](https://github.com/cruzrovira/ocrterminal/releases/latest/download/ocrterminal-instalador-arm64.exe) | [Portable ARM64](https://github.com/cruzrovira/ocrterminal/releases/latest/download/ocrterminal-portable-arm64.exe) |

¿No sabes cuál es el tuyo? Abre **Configuración → Sistema → Información** y mira **Tipo de sistema**. Si pone «procesador basado en ARM», descarga ARM64; si no, x64.

### 2. Ábrelo

Los programas aún no están firmados, así que Windows puede mostrar «Windows protegió su PC». Si lo has descargado de esta página, pulsa **Más información** y después **Ejecutar de todas formas**. No lo hagas con copias obtenidas en otros sitios.

Sigue los pasos del instalador. No necesita permisos de administrador.

**Si elegiste la portable**, no hay nada que instalar: al abrir el archivo se abre la aplicación. Ten en cuenta que:

- Guarda los ajustes y el historial en `ocrterminal-datos`, una carpeta junto al `.exe`. Para llevártela a otro sitio, copia las dos cosas.
- Tarda más en abrirse, porque se descomprime cada vez.
- Las cuentas y claves de IA están cifradas para tu usuario de Windows: en otro equipo tendrás que volver a conectarlas.

### 3. Conecta tu IA (opcional)

La terminal funciona sin IA. Para usar el agente, abre **Ajustes** (⚙) y elige:

- **ChatGPT:** «Continuar con ChatGPT» abre la página de OpenAI, donde puedes entrar con tu cuenta de Google. También sirve una clave de API de OpenAI.
- **Claude con suscripción:** en «Claude Code», pulsa «Iniciar sesión». Se abre una pestaña con el programa oficial `claude` y la página de Anthropic, donde también puedes entrar con Google. Si no lo tienes, pulsa antes «Instalar».
- **Claude en el panel del agente:** una clave de API de Anthropic. Se paga aparte de la suscripción.
- **Otros:** cualquier servicio compatible con la API de OpenAI (Ollama, OpenRouter…).

### Actualizar o desinstalar

- **Actualizar:** descarga la versión nueva e instálala encima (o sustituye el `.exe` de la portable). Se conservan tus ajustes e historial. El programa avisa cuando hay una versión nueva, pero no la instala: una vez al día, como mucho, pregunta a GitHub cuál es la última, sin enviar datos tuyos. Puedes desactivarlo en Ajustes.
- **Desinstalar:** desde **Configuración → Aplicaciones**. Tus datos quedan en `%APPDATA%\ocrterminal`; borra esa carpeta si no los quieres.

## Uso diario

- **Pestañas:** al abrir, recuperas las pestañas, divisiones y carpetas de la última vez. Los programas que estaban en marcha no se reinician; las pestañas de un servidor SSH vuelven a conectarse.
- **Comandos largos:** si un comando tarda 10 segundos o más y estás en otra ventana, Windows te avisa de si terminó bien o con error. Pulsa el aviso para ir a su pestaña.

Las dos cosas se pueden desactivar en Ajustes.

## Atajos

| Atajo | Acción |
|---|---|
| Ctrl+Mayús+P | Buscar cualquier acción, workflow, notebook o comando anterior |
| Ctrl+Mayús+A | Abrir el agente de IA |
| Ctrl+Mayús+T | Nueva pestaña |
| Ctrl+Mayús+D / Ctrl+Mayús+E | Dividir a la derecha / abajo |
| Ctrl+R | Buscar en el historial |
| Mayús+Intro | Añadir una línea sin ejecutar |
| Ctrl+L | Vaciar la pantalla; lo anterior sigue ahí si subes |
| Ctrl+Mayús+K | Borrar todo el contenido de la terminal |
| Ctrl+U / Ctrl+K / Ctrl+W | Borrar hasta el principio, hasta el final o la palabra anterior |
| Ctrl++ / Ctrl+- / Ctrl+0 | Aumentar, reducir o restablecer el tamaño de letra |
| Ctrl+, | Ajustes |

## Seguridad

- El agente pide permiso antes de editar archivos o ejecutar comandos, salvo que lo cambies en Ajustes.
- Las claves se guardan cifradas con el almacén de Windows.
- La lista de comandos prohibidos evita descuidos, pero no es una barrera de seguridad: revisa lo que apruebas.

## SSH

Los servidores con nombre en `~/.ssh/config` aparecen como una shell más (no se leen los `Include`). Los bloques necesitan bash 4.4 o posterior en el servidor; si no, se abre una terminal normal. En esos paneles el agente solo propone comandos.

## Compilar los instaladores

Solo hace falta si quieres modificar el programa. Necesitas Windows 11, [Git](https://git-scm.com/download/win), [Node.js 24](https://nodejs.org) o posterior y [pnpm 11](https://pnpm.io/es/installation).

```powershell
git clone https://github.com/cruzrovira/ocrterminal.git
cd ocrterminal
pnpm install
pnpm preparar
pnpm empaquetar
```

Los instaladores y las versiones portables para x64 y ARM64 quedan en la carpeta `dist`. Al terminar se borran los de versiones anteriores y las carpetas intermedias; `dist/ocrterminal-datos`, con los datos de la portable, no se toca. Se pueden crear ambos desde cualquiera de los dos tipos de equipo.

### Desarrollo

| Orden | Qué hace |
|---|---|
| `pnpm dev` | Abre la aplicación en modo desarrollo |
| `pnpm verificar` | Tipos, compilación, pruebas unitarias y de extremo a extremo |
| `node scripts/probar-paquete.mjs dist/win-unpacked/ocrterminal.exe` | Comprueba la aplicación x64 ya empaquetada (para ARM64, `dist/win-arm64-unpacked`). Requiere `pnpm empaquetar --conservar` |
| `node scripts/probar-portable.mjs dist/ocrterminal-portable-x64.exe` | Comprueba la versión portable |

### Publicar una versión

1. Cambia `version` en `apps/desktop/package.json` y describe los cambios en `NOTAS.md`.
2. Sube los cambios y después una etiqueta con esa versión: `git tag v0.2.0` y `git push origin v0.2.0`.

GitHub crea los instaladores, los prueba en x64 y ARM64 y, si todo funciona, los publica en [Releases](https://github.com/cruzrovira/ocrterminal/releases).

## Licencia

[MIT](LICENSE). Puedes usar, modificar y distribuir el código si conservas el aviso de copyright. Las dependencias mantienen sus propias licencias.
