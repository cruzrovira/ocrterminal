# ocrterminal

Terminal para Windows 11 que agrupa cada comando y su resultado en bloques y se conecta a los agentes de IA que ya tienes contratados. En español, con cambio a inglés.

## Instalar

### 1. Descarga el instalador

| Tu equipo | Descarga |
|---|---|
| La mayoría de los PC (Intel o AMD) | [**Descargar para x64**](https://github.com/cruzrovira/ocrterminal/releases/latest/download/ocrterminal-instalador-x64.exe) |
| PC con procesador Snapdragon (ARM) | [**Descargar para ARM64**](https://github.com/cruzrovira/ocrterminal/releases/latest/download/ocrterminal-instalador-arm64.exe) |

¿No sabes cuál es el tuyo? Abre **Configuración → Sistema → Información** y mira **Tipo de sistema**. Si pone «procesador basado en ARM», descarga ARM64; si no, x64.

### 2. Ábrelo

Los instaladores aún no están firmados, así que Windows puede mostrar «Windows protegió su PC». Si lo has descargado de esta página, pulsa **Más información** y después **Ejecutar de todas formas**. No lo hagas con copias obtenidas en otros sitios.

Sigue los pasos del instalador. No necesita permisos de administrador.

### 3. Conecta tu IA (opcional)

La terminal funciona sin IA. Para usar el agente, abre **Ajustes** (⚙) y elige:

- **ChatGPT:** «Continuar con ChatGPT» para usar tu cuenta, o una clave de API de OpenAI.
- **Claude con suscripción:** ejecuta el programa oficial `claude` en una pestaña.
- **Claude en el panel del agente:** una clave de API de Anthropic. Se paga aparte de la suscripción.
- **Otros:** cualquier servicio compatible con la API de OpenAI (Ollama, OpenRouter…).

### Actualizar o desinstalar

- **Actualizar:** descarga la versión nueva e instálala encima. Se conservan tus ajustes e historial. No hay actualizaciones automáticas.
- **Desinstalar:** desde **Configuración → Aplicaciones**. Tus datos quedan en `%APPDATA%\ocrterminal`; borra esa carpeta si no los quieres.

## Atajos

| Atajo | Acción |
|---|---|
| Ctrl+Shift+P | Buscar cualquier acción, workflow, notebook o comando anterior |
| Ctrl+Shift+A | Abrir el agente de IA |
| Ctrl+Shift+T | Nueva pestaña |
| Ctrl+Shift+D / Ctrl+Shift+E | Dividir a la derecha / abajo |
| Ctrl+R | Buscar en el historial |
| Mayús+Intro | Añadir una línea sin ejecutar |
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

Los instaladores para x64 y ARM64 quedan en la carpeta `dist`. Se pueden crear ambos desde cualquiera de los dos tipos de equipo.

### Desarrollo

| Orden | Qué hace |
|---|---|
| `pnpm dev` | Abre la aplicación en modo desarrollo |
| `pnpm verificar` | Tipos, compilación, pruebas unitarias y de extremo a extremo |
| `node scripts/probar-paquete.mjs dist/win-unpacked/ocrterminal.exe` | Comprueba la aplicación x64 ya empaquetada (para ARM64, `dist/win-arm64-unpacked`) |

### Publicar una versión

1. Cambia `version` en `apps/desktop/package.json` y describe los cambios en `NOTAS.md`.
2. Sube los cambios y después una etiqueta con esa versión: `git tag v0.2.0` y `git push origin v0.2.0`.

GitHub crea los instaladores, los prueba en x64 y ARM64 y, si todo funciona, los publica en [Releases](https://github.com/cruzrovira/ocrterminal/releases).

## Licencia

[MIT](LICENSE). Puedes usar, modificar y distribuir el código si conservas el aviso de copyright. Las dependencias mantienen sus propias licencias.
