# ocrterminal

Terminal de escritorio para Windows 11 (ARM64 y x64) que agrupa cada comando y su salida en bloques y se conecta a los agentes de IA que ya tienes contratados. En español, con cambio a inglés.

## Desarrollo

Requiere Node 24 o posterior y pnpm 11.

| Orden | Qué hace |
|---|---|
| `pnpm install`, después `pnpm preparar` | Instala las dependencias y el Electron de tu arquitectura |
| `pnpm dev` | Abre la aplicación en modo desarrollo |
| `pnpm verificar` | Tipos, compilación, pruebas unitarias y de extremo a extremo |
| `pnpm empaquetar` | Crea en `dist/` los instaladores ARM64 y x64 |
| `node scripts/probar-paquete.mjs dist/win-arm64-unpacked/ocrterminal.exe` | Comprueba un paquete ya creado (para x64, `dist/win-unpacked`) |

## Conexión con la IA

- **ChatGPT:** con tu cuenta, desde Ajustes, o con una clave de API de OpenAI.
- **Claude:** con una clave de API de Anthropic en el panel. Para usar tu suscripción, ejecuta el programa oficial `claude` en una pestaña.
- **Otros:** cualquier servicio compatible con la API de OpenAI (Ollama, OpenRouter…).

Las claves se guardan cifradas con el almacén de Windows. El agente pide permiso antes de editar archivos o ejecutar comandos, salvo que lo cambies en Ajustes. La lista de comandos prohibidos evita descuidos, pero no es una barrera de seguridad.

## SSH

Los servidores con nombre en `~/.ssh/config` aparecen como una shell más. Los bloques funcionan si el servidor tiene bash 4.4 o posterior; si no, se abre una terminal normal. En esos paneles el agente solo propone comandos: no actúa sobre el servidor.

## Limitaciones actuales

- Los instaladores no están firmados: Windows mostrará un aviso al abrirlos.
- No hay actualizaciones automáticas; instala la versión nueva encima.
- No se leen los `Include` de `~/.ssh/config`.
