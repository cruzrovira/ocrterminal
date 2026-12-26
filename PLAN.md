# Plan de acción: ocrterminal

Terminal de escritorio con la experiencia de Warp, conectada a los agentes de IA que el usuario ya tiene contratados.

Estado (26-12-2026): fases 0 a 5 completadas en código, a falta de probarlas con cuentas reales; fase 6 con instaladores ARM64 y x64 y SSH y publicación en GitHub, sin actualizaciones automáticas ni firma. Mediciones de la fase 0 en [spikes/fase-0/README.md](spikes/fase-0/README.md).

## 1. Requisitos

| # | Requisito |
|---|---|
| R1 | Experiencia lo más parecida posible a la descrita en docs.warp.dev |
| R2 | Conectar Claude y ChatGPT/Codex, y poder añadir más proveedores |
| R3 | Elegir el modelo que se utiliza |
| R4 | Interfaz en español por defecto, con cambio a inglés desde los ajustes |
| R5 | Desarrollo con varios agentes: Opus 5.6 como orquestador y otros modelos según la tarea, optimizando los tokens |
| R6 | Pruebas automáticas que eviten que una versión nueva rompa lo anterior |
| R7 | Transparencia de la ventana: opacidad y desenfoque del fondo ajustables, sin perder legibilidad |
| R8 | Ejecución nativa en Windows ARM64 (equipo de referencia: Snapdragon X Elite), además de x64 |

Supuestos: Windows 11 primero; uso personal o de código abierto. Si el producto fuera comercial, cambia la sección 3.

## 2. Decisión principal: cómo construirla

Warp publicó su cliente como código abierto (AGPL v3, en Rust). Hay dos caminos:

| | A. Desde cero (recomendado) | B. Partir del código de Warp |
|---|---|---|
| Parecido inicial | Se construye por fases | Muy alto desde el primer día |
| Agente de IA | Propio | Hay que construirlo igual: el de Warp se ejecuta en su servidor y no es abierto |
| Español | Previsto desde la base | Habría que extraer los textos de un código ajeno muy grande |
| Licencia | La que elijas | Obliga a distribuir los cambios bajo AGPL v3 |
| Base técnica | TypeScript; Node y pnpm ya están instalados | Rust; no está instalado |

**Recomendación: A.** Lo que diferencia este proyecto (agentes, modelos, idioma) hay que construirlo en ambos casos. Si la prioridad absoluta fuera ser idéntica a Warp, convendría B.

Con A no se copia código, nombre, logotipo ni recursos gráficos de Warp: solo se toma como referencia su funcionamiento.

### Tecnología propuesta

- **Electron + React + TypeScript**
- **xterm.js + node-pty** (ConPTY en Windows) para la terminal
- **CodeMirror 6** para el editor de comandos
- **SQLite** para historial, bloques y conversaciones
- **i18next** para español e inglés
- **Vitest + Playwright** para pruebas

Coste asumido: Electron consume más memoria que la aplicación nativa de Warp.

### Transparencia

- Ajustes de **opacidad** (0-100 %) y **desenfoque** (sí/no; Windows no permite graduarlo), aplicados al momento y guardados entre sesiones.
- Solo se vuelve transparente el fondo; el texto permanece siempre opaco.
- Debe funcionar en toda la ventana: terminal, editor, pestañas y panel del agente, con temas claros y oscuros.
- Validado en la fase 0: ventana transparente con material acrílico activable. Funciona al mover, redimensionar, maximizar y perder el foco. Falta comprobar a mano el ajuste a los bordes.
- Si el sistema no admite el efecto o el usuario lo desactiva en Windows, se usa un fondo opaco.

## 3. Conexión con la IA

Todos los proveedores se conectan mediante una misma interfaz (`AgentProvider`), de modo que añadir uno no obliga a cambiar la aplicación.

| Vía | Cómo funciona | Situación |
|---|---|---|
| Claude con suscripción | El CLI oficial `claude`, sin modificar, dentro de una pestaña; el usuario inicia sesión en él | Contemplado por Anthropic |
| Claude con API key | Panel de agente propio | Vía indicada por Anthropic para aplicaciones de terceros |
| Claude con suscripción en el panel propio | Lanzar `claude -p` | **Sin aclarar**: consume el plan, pero las normas prohíben a terceros canalizar peticiones con credenciales del plan. No se incluye sin confirmación de Anthropic |
| ChatGPT con suscripción | «Sign in with ChatGPT» | Para aplicaciones locales o de código abierto; las de pago o alojadas deben solicitarlo |
| OpenAI con API key | Panel de agente propio | Disponible |
| Codex CLI | En una pestaña, como `claude` | Tiene instalador nativo para Windows |
| Otros | Endpoint compatible con OpenAI (OpenRouter, Ollama, etc.) | Fase 6 |

- **Selector de modelo:** la lista se consulta a cada proveedor; no se escribe fija en el código. Se puede elegir por conversación y fijar uno por defecto.
- **Claves:** cifradas con el almacén del sistema operativo, solo en el proceso principal, nunca en registros ni en la interfaz.
- **Permisos del agente:** preguntar siempre, permitir siempre o nunca, por tipo de acción. La lista de comandos prohibidos prevalece.
- **Datos enviados:** solo los bloques y archivos que el usuario adjunte o autorice.

## 4. Fases

Cada fase termina con una versión utilizable y todas las pruebas en verde.

| Fase | Contenido | Se considera terminada cuando |
|---|---|---|
| **0. Prueba técnica** | Bloques sobre PowerShell 7 con integración de shell (OSC 133) y ventana transparente | Se separan bien comando, salida y código de salida; funcionan `vim` y `claude` a pantalla completa; el escritorio se ve detrás de la ventana, también al moverla, redimensionarla y maximizarla |
| **1. Base** | Proyecto, contratos entre módulos, español/inglés, pruebas, integración continua | La app abre una terminal y cambia de idioma sin reiniciar |
| **2. Terminal** | Bloques, editor multilínea, pestañas, paneles divididos, historial, búsqueda, temas, ajustes de opacidad y desenfoque; PowerShell, Git Bash y WSL2 | Sirve como terminal diaria |
| **3. Agentes** | API keys, ChatGPT, `claude` y `codex` en pestañas, selector de modelo, permisos | Se completa una tarea con cada proveedor y se cambia de modelo |
| **4. Productividad** | Autocompletado, sugerencias, paleta de comandos, workflows YAML, notebooks | Funciones utilizables solo con teclado |
| **5. Agente avanzado** | Revisión de diffs, planes, MCP, reglas `AGENTS.md`/`CLAUDE.md`, skills | El agente modifica un proyecto con revisión previa |
| **6. Publicación** | Instalador para ARM64 y x64, actualizaciones, otros proveedores, SSH | Se instala y actualiza conservando los datos en ambas arquitecturas |

**Fuera del alcance inicial:** agentes en la nube, colaboración en equipo y sincronización tipo Warp Drive (necesitan servidor propio), macOS y Linux.

## 5. Equipo de agentes

La sesión principal, con **Opus 5.6**, es el orquestador: planifica, reparte tareas, integra y es la única que modifica los contratos compartidos. Los demás agentes se definirán en `.claude/agents/`, cada uno con su modelo fijado.

| Agente | Modelo | Responsabilidad | Carpetas propias |
|---|---|---|---|
| **orquestador** | Opus 5.6 | Arquitectura, contratos, reparto, integración, problemas difíciles | `packages/contracts/`, `apps/desktop/src/main/`, dependencias y configuración |
| **terminal** | Sonnet 5.6 | Procesos, shells, detección de bloques | `packages/terminal/` |
| **interfaz** | Sonnet 5.6 | Ventanas, editor, temas, accesibilidad | `apps/desktop/src/renderer/` |
| **ia** | Sonnet 5.6 | Proveedores, modelos, permisos, herramientas | `packages/agents/` |
| **pruebas** | Sonnet 5.6 | Integración, extremo a extremo, regresión | `tests/` |
| **auxiliar** | Haiku 5.5 | Traducciones, búsquedas, ejecutar pruebas y resumir fallos | `packages/i18n/` |
| **revisor** | Opus 5.6 | Errores y seguridad, solo sobre los cambios; solo lectura | Ninguna |

Criterio: Opus donde un error sale caro (decisiones y revisión), Sonnet para escribir el código y Haiku para lo mecánico.

**Reglas de trabajo**

1. Las fases 0 y 1 las realiza el orquestador en secuencia: fijan la base común.
2. Desde la fase 2, terminal, interfaz e ia pueden trabajar a la vez contra los contratos, cada uno en su propia rama (worktree).
3. Dos agentes nunca modifican los mismos archivos.
4. Cada agente entrega su código **con** sus pruebas unitarias.
5. Orden de integración: agente → pruebas → revisor → orquestador.

**Reglas de ahorro de tokens**

1. Cada encargo es breve y cerrado: objetivo, archivos concretos y criterio de aceptación. El agente no explora todo el proyecto.
2. Los agentes devuelven un resumen corto (qué cambió, pruebas, dudas), no código ni registros completos.
3. Las tareas pequeñas las hace el orquestador directamente: abrir un agente tiene un coste fijo de contexto.
4. Primero las comprobaciones que no gastan tokens (tipos, estilo, pruebas); solo se revisa con IA lo que ya las pasa.
5. Escalado: si un agente falla dos veces en lo mismo, se detiene y lo resuelve el orquestador.
6. El revisor actúa una vez por integración, no en cada cambio.
7. `CLAUDE.md` corto y una sesión nueva por fase, para no arrastrar contexto antiguo.
8. En paralelo solo tareas realmente independientes: ahorra tiempo, no tokens.
9. Al cerrar cada fase se revisa el consumo y se ajusta el modelo de cada agente si conviene.

## 6. Pruebas

| Nivel | Qué comprueba | Cuándo |
|---|---|---|
| Unitarias | Análisis de bloques, permisos, proveedores | Cada cambio |
| Contrato | Todo proveedor cumple `AgentProvider`, con respuestas simuladas | Cada cambio |
| Idiomas | Español e inglés tienen las mismas claves; no hay textos fijos en el código | Cada cambio |
| Integración | Shells reales: salida, errores, Ctrl+C, tildes y eñes, redimensionado | Cada cambio |
| Extremo a extremo | Recorridos completos con Playwright, en ambos idiomas | Cada integración |
| Visual | Comparación de capturas de pantalla | Cada integración |
| Transparencia | Automática: el ajuste se aplica y se conserva, y el texto mantiene contraste suficiente. Manual: efecto real sobre el escritorio | Cada integración / cada versión |
| Arquitectura | Los binarios son nativos en ARM64 y x64, y las pruebas pasan en ambas | Cada versión |
| Migración | Datos de versiones anteriores se abren en la nueva | Cada versión |
| Rendimiento | Arranque y salidas muy largas frente a la versión anterior | Cada versión |
| Proveedores reales | Conexión mínima con cuentas reales | Manual, antes de publicar |

**Contra regresiones**

- Nada se integra en `main` con pruebas fallidas.
- Todo error corregido añade una prueba que lo reproduce.
- Versiones semánticas, con registro de cambios.
- Las pruebas automáticas no usan claves reales ni gastan saldo.

## 7. Riesgos

| Riesgo | Respuesta |
|---|---|
| Los bloques fallan con ciertas shells o programas interactivos | Se valida en la fase 0, antes de invertir en el resto |
| Cambian las normas de uso de las suscripciones | Proveedores intercambiables y API key como alternativa; revisar antes de cada versión |
| El agente ejecuta algo destructivo | Confirmación por defecto, comandos prohibidos y registro de acciones |
| La transparencia falla al redimensionar o reduce el rendimiento | Comparar las dos vías en la fase 0; fondo opaco como alternativa |
| El alcance de Warp es enorme | Fases utilizables por sí mismas y exclusiones explícitas |

## 8. Primeros pasos tras la aprobación

1. Iniciar Git y crear `CLAUDE.md` con las reglas del proyecto.
2. Realizar la prueba técnica de la fase 0 y mostrarte el resultado.
3. Montar la base, los contratos y las pruebas.
4. Crear los seis agentes que acompañan al orquestador y repartir la fase 2.

## Fuentes

- Warp: [documentación](https://docs.warp.dev/), [API keys propias](https://docs.warp.dev/agents/inference/bring-your-own-api-key/), [suscripción de ChatGPT](https://docs.warp.dev/agents/inference/chatgpt-subscription/), [código](https://github.com/warpdotdev/warp)
- Anthropic: [normas de uso](https://code.claude.com/docs/en/legal-and-compliance), [Agent SDK con el plan](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-plan)
- OpenAI: [uso del plan ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source), [modelos](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference), [Codex app-server](https://learn.chatgpt.com/docs/app-server)
