# ocrterminal

Terminal de escritorio para Windows (ARM64 y x64) con agentes de IA. Plan y estado: `PLAN.md`.

- Código, comentarios y textos en español. Todo texto visible va en `packages/i18n/src/{es,en}.json`, en ambos idiomas.
- `packages/contracts` y `apps/desktop/src/main` los modifica solo el orquestador.
- Cada cambio lleva sus pruebas; cada error corregido, una prueba que lo reproduce.
- Antes de integrar: `pnpm verificar` (tipos, unitarias, compilación y extremo a extremo).
- Primera vez: `pnpm install && pnpm preparar`. `preparar` elige el Electron de la arquitectura real.
- Instaladores: siempre con `pnpm empaquetar`, que deja en `dist` solo los nuevos. No dejar otras copias ni carpetas de prueba.
- La interfaz no accede a Node: todo pasa por `window.ocr` (contrato `ApiOcr`).
- Las claves de API nunca llegan a la interfaz, a registros ni a pruebas.
- No copiar código, nombre ni recursos de Warp: solo sirve de referencia funcional.
