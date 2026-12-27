/** Panel del agente contra un endpoint compatible con OpenAI simulado en esta máquina. */
import type { Page } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { abrir, carpeta, expect, test as base } from './app.ts';

const trozo = (d: object, fin: string | null = null) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: d, finish_reason: fin }] })}\n\n`;
const texto = (t: string) => trozo({ content: t }) + trozo({}, 'stop') + 'data: [DONE]\n\n';
const uso = (nombre: string, a: object) => trozo({ tool_calls: [{ index: 0, id: `c${Math.random()}`, function: { name: nombre, arguments: JSON.stringify(a) } }] }) + trozo({}, 'tool_calls') + 'data: [DONE]\n\n';

type Turno = string | ((res: http.ServerResponse) => void);
interface Recibido { model: string; messages: { role: string; content: string }[]; tools?: { function: { name: string } }[] }
interface Simulado { url: string; turnos: Turno[]; recibido: Recibido[] }

const test = base.extend<{ simulado: Simulado; idioma: string }>({
  idioma: ['es', { option: true }],
  simulado: async ({}, usar) => {
    const s: Simulado = { url: '', turnos: [], recibido: [] };
    const servidor = http.createServer((q, r) => {
      let c = '';
      q.on('data', (d) => (c += d));
      q.on('end', () => {
        if (q.url!.endsWith('/models')) return r.end(JSON.stringify({ data: Array.from({ length: 12 }, (_, i) => ({ id: `modelo-${i + 1}` })) }));
        s.recibido.push(JSON.parse(c));
        const turno = s.turnos.shift() ?? texto('fin');
        if (turno === '401') return r.writeHead(401, { 'content-type': 'application/json' }).end('{"error":{"message":"no"}}');
        r.writeHead(200, { 'content-type': 'text/event-stream' });
        if (typeof turno === 'string') r.end(turno); else turno(r);
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    s.url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
    await usar(s);
    servidor.closeAllConnections(); servidor.close();
  },
  ajustes: async ({ simulado, idioma }, usar) => usar({ idioma, compatibles: [{ id: 'sim', nombre: 'Simulado', url: simulado.url }], proveedor: 'compatible:sim' }),
});

const agente = (p: Page) => p.getByRole('complementary', { name: /^(Agente|Agent)$/ });
const compositor = (p: Page) => agente(p).getByRole('textbox', { name: 'Mensaje para el agente' });
const editor = (p: Page) => p.getByRole('textbox', { name: 'Comando' });
const permiso = (p: Page) => agente(p).getByRole('region', { name: 'Permiso solicitado' });
const boton = (p: Page, name: string) => agente(p).getByRole('button', { name, exact: true });
const nuevaCarpeta = () => mkdtempSync(path.join(os.tmpdir(), 'ocr-raiz-'));

/** Espera la shell, la lleva a la carpeta y abre el panel. */
async function preparar(p: Page, carpeta = nuevaCarpeta()) {
  await expect(editor(p)).toBeVisible({ timeout: 20000 });
  await editor(p).click();
  await p.keyboard.type(`cd '${carpeta}'`); await p.keyboard.press('Enter');
  await expect(p.getByRole('article', { name: `cd '${carpeta}': Correcto` })).toBeVisible({ timeout: 20000 });
  await p.keyboard.press('Control+Shift+A');
  await expect(compositor(p)).toBeFocused();
  await expect(agente(p).getByRole('combobox', { name: 'Modelo' })).toHaveValue('modelo-1');
  return carpeta;
}
async function pedir(p: Page, mensaje: string) {
  await compositor(p).fill(mensaje); await compositor(p).press('Enter');
}

test('muestra la respuesta según llega, permite elegir modelo y detener', async ({ pagina, simulado }) => {
  let seguir!: () => void;
  const espera = new Promise<void>((ok) => (seguir = ok));
  simulado.turnos.push(
    (r) => { r.write(trozo({ content: 'Primera parte' })); void espera.then(() => r.end(texto(' y segunda'))); },
    (r) => { r.write(trozo({ content: 'Sin terminar' })); },
  );
  await preparar(pagina);
  await agente(pagina).getByRole('searchbox', { name: 'Filtrar modelos' }).fill('modelo-12');
  await agente(pagina).getByRole('combobox', { name: 'Modelo' }).selectOption('modelo-12');
  await compositor(pagina).fill('Hola'); await compositor(pagina).press('Shift+Enter'); await compositor(pagina).pressSequentially('qué tal'); await compositor(pagina).press('Enter');
  await expect(agente(pagina).getByRole('article', { name: 'Agente' })).toHaveText('Primera parte');
  await expect(agente(pagina).getByRole('status')).toHaveText('El agente está respondiendo');
  await expect(compositor(pagina)).toHaveValue('');
  seguir();
  await expect(agente(pagina).getByRole('article', { name: 'Agente' })).toHaveText('Primera parte y segunda');
  await expect(agente(pagina).getByRole('status')).toContainText('Respuesta terminada');
  expect(simulado.recibido[0]!.model).toBe('modelo-12');
  expect(simulado.recibido[0]!.messages.at(-1)!.content).toBe('Hola\nqué tal');

  await pedir(pagina, 'Otra');
  await expect(agente(pagina).getByRole('log')).toContainText('Sin terminar');
  await compositor(pagina).press('Escape');
  await expect(agente(pagina).getByRole('log')).toContainText('Detenido.');
  await expect(boton(pagina, 'Enviar')).toBeVisible();
  await compositor(pagina).press('Escape');
  await expect(agente(pagina)).toBeHidden();
  await expect(editor(pagina)).toBeFocused();
});

test('pide permiso para un comando: denegado no se ejecuta y permitido sí', async ({ pagina, simulado }) => {
  const orden = 'echo real > marca.txt';
  simulado.turnos.push(uso('ejecutar_comando', { comando: orden }), texto('Vale, no lo hago'), uso('ejecutar_comando', { comando: orden }), texto('Hecho'));
  const carpeta = await preparar(pagina), marca = path.join(carpeta, 'marca.txt');
  await pedir(pagina, 'Crea la marca');
  await expect(permiso(pagina).getByLabel('Comando')).toHaveText(orden);
  // El foco sigue donde estaba: un Intro no aprueba nada.
  await expect(compositor(pagina)).toBeFocused();
  await compositor(pagina).press('Enter');
  await expect(permiso(pagina)).toBeVisible();
  await permiso(pagina).getByRole('button', { name: 'Denegar' }).click();
  await expect(agente(pagina).getByRole('log')).toContainText('Vale, no lo hago');
  await expect(agente(pagina).locator('.ia-herramienta')).toContainText('Denegado');
  expect(existsSync(marca)).toBe(false);

  await pedir(pagina, 'Ahora sí');
  await permiso(pagina).getByRole('button', { name: 'Permitir', exact: true }).click();
  await expect(agente(pagina).getByRole('log')).toContainText('Hecho');
  expect(existsSync(marca)).toBe(true);
});

test('un permiso reabre el panel sin quitar el foco a la terminal', async ({ pagina, simulado }) => {
  let pedirComando!: () => void;
  simulado.turnos.push((r) => { pedirComando = () => r.end(uso('ejecutar_comando', { comando: 'echo x' })); }, texto('Nada'));
  await preparar(pagina);
  await pedir(pagina, 'Hazlo');
  await expect.poll(() => simulado.recibido.length).toBe(1);
  await boton(pagina, 'Cerrar panel del agente').click();
  await expect(editor(pagina)).toBeFocused();
  pedirComando();
  await expect(permiso(pagina)).toBeVisible();
  await expect(editor(pagina)).toBeFocused();
  await permiso(pagina).getByRole('button', { name: 'Denegar' }).click();
  await expect(agente(pagina).getByRole('log')).toContainText('Nada');
});

test('al pedir permiso, el último mensaje sigue a la vista', async ({ pagina, simulado }) => {
  simulado.turnos.push(texto('línea\n\n'.repeat(40)), uso('ejecutar_comando', { comando: 'echo x' }));
  await preparar(pagina); await pedir(pagina, 'Primero'); await expect(boton(pagina, 'Enviar')).toBeVisible(); await expect(agente(pagina).getByRole('log')).toContainText('línea');
  await pedir(pagina, 'Segundo'); await expect(permiso(pagina)).toBeVisible();
  await expect(agente(pagina).getByRole('article').filter({ hasText: 'Segundo' })).toBeInViewport({ ratio: 1 });
});

test('muestra el diff con signos y números y avisa fuera de la carpeta', async ({ pagina, simulado }) => {
  const carpeta = nuevaCarpeta(), dentro = path.join(carpeta, 'proyecto');
  mkdirSync(dentro); writeFileSync(path.join(dentro, 'a.txt'), 'uno\ndos\ntres\n');
  simulado.turnos.push(uso('escribir_archivo', { ruta: 'a.txt', contenido: 'uno\nDOS\ntres\n' }), texto('Cambiado'), uso('escribir_archivo', { ruta: '../fuera.txt', contenido: 'x\n' }), texto('No'));
  await preparar(pagina, dentro);
  await pedir(pagina, 'Cambia a.txt');
  const diff = permiso(pagina).getByRole('region', { name: 'Cambios propuestos' });
  await expect(diff.locator('.menos')).toHaveText('2-dos');
  await expect(diff.locator('.mas')).toHaveText('2+DOS');
  await expect(permiso(pagina)).not.toContainText('fuera de la carpeta');
  await permiso(pagina).getByRole('button', { name: 'Permitir en esta conversación' }).click();
  await expect(agente(pagina).getByRole('log')).toContainText('Cambiado');
  expect(readFileSync(path.join(dentro, 'a.txt'), 'utf8')).toBe('uno\nDOS\ntres\n');
  await pedir(pagina, 'Escribe fuera');
  await expect(permiso(pagina)).toContainText('La ruta está fuera de la carpeta de trabajo.');
  await permiso(pagina).getByRole('button', { name: 'Denegar' }).click();
  await expect(agente(pagina).getByRole('log')).toContainText('No');
  expect(existsSync(path.join(carpeta, 'fuera.txt'))).toBe(false);
});

test('adjunta un bloque, guarda la conversación y la restaura', async ({ pagina, simulado }) => {
  simulado.turnos.push(uso('listar_carpeta', {}), texto('Visto'));
  await preparar(pagina);
  await editor(pagina).click();
  await pagina.keyboard.type('echo salida-adjunta'); await pagina.keyboard.press('Enter');
  const bloque = pagina.getByRole('article', { name: 'echo salida-adjunta: Correcto' });
  // La terminal recibe el ratón: las acciones aparecen al pasar por encima del bloque.
  const señalar = async () => { const c = (await bloque.boundingBox())!; await pagina.mouse.move(c.x + 40, c.y + 8); };
  await señalar();
  await bloque.getByRole('button', { name: 'Preguntar a la IA' }).click();
  await expect(agente(pagina).getByRole('list', { name: 'Contexto adjunto' })).toContainText('echo salida-adjunta');
  await boton(pagina, 'Quitar echo salida-adjunta').click();
  await expect(agente(pagina).getByRole('list', { name: 'Contexto adjunto' })).toHaveCount(0);
  await señalar();
  await bloque.getByRole('button', { name: 'Preguntar a la IA' }).click();
  await pedir(pagina, '¿Qué ha salido?');
  await expect(agente(pagina).getByRole('log')).toContainText('Visto');
  const enviado = simulado.recibido[0]!.messages.at(-1)!.content;
  expect(enviado).toContain('<adjunto tipo="bloque" titulo="echo salida-adjunta">');
  expect(enviado).toMatch(/Código de salida: 0\n\nSalida:\nsalida-adjunta/);

  await boton(pagina, 'Nueva').click();
  await expect(agente(pagina).getByRole('article')).toHaveCount(0);
  await boton(pagina, 'Conversaciones').click();
  await agente(pagina).getByRole('button', { name: /^¿Qué ha salido\?/ }).click();
  const mio = agente(pagina).getByRole('article', { name: 'Tú' });
  await expect(mio.locator('p')).toHaveText('¿Qué ha salido?');
  await expect(mio.locator('summary')).toHaveText('echo salida-adjunta');
  await expect(mio.locator('pre')).toBeHidden();
  await expect(agente(pagina).locator('.ia-herramienta')).toContainText('listar_carpeta');
  await expect(agente(pagina).locator('.ia-herramienta')).toContainText('Correcto');
  await expect(agente(pagina).getByRole('article', { name: 'Agente' })).toHaveText('Visto');
  // La conversación restaurada continúa con su historial.
  await pedir(pagina, 'Sigue');
  await expect(agente(pagina).getByRole('log')).toContainText('fin');
  expect(simulado.recibido.at(-1)!.messages.length).toBeGreaterThan(4);
  await boton(pagina, 'Conversaciones').click();
  await boton(pagina, 'Borrar ¿Qué ha salido?').click();
  await boton(pagina, 'Confirmar borrado de ¿Qué ha salido?').click();
  await expect(agente(pagina).getByRole('list', { name: 'Conversaciones' })).toContainText('No hay conversaciones guardadas');
});

test('el modo plan solo lee y después se puede ejecutar', async ({ pagina, simulado }) => {
  simulado.turnos.push(texto('## Plan\n1. Hacerlo'), texto('Ejecutado'));
  await preparar(pagina);
  await boton(pagina, 'Plan').click();
  await expect(boton(pagina, 'Plan')).toHaveAttribute('aria-pressed', 'true');
  await pedir(pagina, 'Planifica');
  await boton(pagina, 'Ejecutar este plan').click();
  await expect(agente(pagina).getByRole('log')).toContainText('Ejecutado');
  await expect(boton(pagina, 'Ejecutar este plan')).toHaveCount(0);
  await expect(boton(pagina, 'Normal')).toHaveAttribute('aria-pressed', 'true');
  const [plan, normal] = simulado.recibido;
  const nombres = (r: Recibido) => r.tools!.map((t) => t.function.name);
  expect(plan!.messages[0]!.content).toContain('MODO PLAN');
  expect(nombres(plan!)).not.toContain('ejecutar_comando');
  expect(nombres(normal!)).toContain('ejecutar_comando');
  expect(normal!.messages.at(-1)!.content).toBe('Ejecuta el plan anterior.');
});

test('el Markdown no interpreta HTML ni enlaces peligrosos', async ({ pagina, simulado }) => {
  simulado.turnos.push(texto([
    '# Título', '', '<img src=x onerror="window.roto=1"><script>window.roto=2</script>', '',
    '[pincha](javascript:window.roto=3) y [seguro](https://example.invalid/a) con **negrita**, *cursiva* y `código`.', '',
    '![foto](https://example.invalid/f.png)', '', '- uno', '- dos', '  1. anidado', '', '| a | b |', '|---|:-:|', '| 1 | 2 |', '',
    '```powershell', 'Set-Content marca.txt x', '```',
  ].join('\n')));
  const carpeta = await preparar(pagina);
  await pedir(pagina, 'Markdown');
  const r = agente(pagina).getByRole('article', { name: 'Agente' });
  await expect(r.getByRole('heading', { name: 'Título' })).toBeVisible();
  await expect(r).toContainText('<img src=x onerror="window.roto=1"><script>window.roto=2</script>');
  await expect(r).toContainText('[pincha](javascript:window.roto=3)');
  await expect(r.locator('img, script')).toHaveCount(0);
  await expect(r.getByRole('link')).toHaveText(['seguro', 'Imagen: foto']);
  await expect(r.locator('strong')).toHaveText('negrita');
  await expect(r.locator('em')).toHaveText('cursiva');
  await expect(r.locator('li ol li')).toHaveText('anidado');
  await expect(r.getByRole('cell')).toHaveText(['1', '2']);
  expect(await pagina.evaluate(() => (window as { roto?: number }).roto)).toBeUndefined();
  await r.getByRole('button', { name: 'Insertar en la terminal' }).click();
  await expect(editor(pagina)).toHaveText('Set-Content marca.txt x');
  await expect(editor(pagina)).toBeFocused();
  await pagina.waitForTimeout(500);
  expect(existsSync(path.join(carpeta, 'marca.txt'))).toBe(false);
});

test('traduce el error de credenciales y sugiere skills', async ({ pagina, simulado }) => {
  const carpeta = nuevaCarpeta(), skill = path.join(carpeta, '.agents', 'skills', 'saludar');
  mkdirSync(skill, { recursive: true });
  writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: saludar\ndescription: Saluda con ganas\n---\nDi hola.\n');
  simulado.turnos.push('401');
  await preparar(pagina, carpeta);
  await compositor(pagina).pressSequentially('/salu');
  await expect(agente(pagina).getByRole('option', { name: /saludar/ })).toBeVisible();
  await compositor(pagina).press('Enter');
  await expect(compositor(pagina)).toHaveValue('/saludar ');
  await pedir(pagina, '/saludar a Ana');
  const aviso = agente(pagina).getByRole('alert');
  await expect(aviso).toContainText('No se pudo iniciar sesión con el proveedor.');
  await expect(aviso).toContainText('HTTP 401');
  expect(simulado.recibido[0]!.messages.at(-1)!.content).toContain('Di hola.');
  await boton(pagina, 'Nueva').click();
  await boton(pagina, 'Conversaciones').click();
  await agente(pagina).getByRole('button', { name: /^\/saludar/ }).click();
  await expect(agente(pagina).getByRole('article', { name: 'Tú' }).locator('p')).toHaveText('/saludar a Ana');
});

test('los ajustes de IA guardan permisos, endpoints y servidores MCP', async ({ pagina, datos, simulado }) => {
  const leer = () => JSON.parse(readFileSync(path.join(datos, 'ajustes.json'), 'utf8'));
  await expect(editor(pagina)).toBeVisible({ timeout: 20000 });
  await pagina.keyboard.press('Control+,');
  const ajustes = pagina.getByRole('region', { name: 'IA', exact: true });
  await expect(ajustes.getByRole('button', { name: 'Continuar con ChatGPT' })).toBeVisible();
  await ajustes.getByLabel('Ejecutar comandos').selectOption('nunca');
  await expect.poll(() => leer().permisos.ejecutar).toBe('nunca');
  await ajustes.getByText('Añadir endpoint').click();
  const alta = ajustes.locator('details', { hasText: 'Añadir endpoint' });
  await alta.getByLabel('Identificador').fill('otro'); await alta.getByLabel('Nombre').fill('Otro');
  await alta.getByLabel('URL').fill(simulado.url); await alta.getByLabel('Clave (opcional)').fill('clave-de-prueba');
  await alta.getByRole('button', { name: 'Añadir', exact: true }).click();
  await expect(ajustes.getByRole('group', { name: 'Otro' })).toBeVisible();
  await expect(alta.getByLabel('Clave (opcional)')).toHaveValue('');
  expect(readFileSync(path.join(datos, 'ajustes.json'), 'utf8')).not.toContain('clave-de-prueba');
  await ajustes.getByRole('button', { name: 'Quitar Otro' }).click();
  await expect(ajustes.getByRole('group', { name: 'Otro' })).toHaveCount(0);

  await ajustes.getByText('Añadir servidor MCP').click();
  const mcp = ajustes.locator('details', { hasText: 'Añadir servidor MCP' });
  await mcp.getByLabel('Identificador').fill('local'); await mcp.getByLabel('Nombre').fill('Local');
  await mcp.getByLabel('Tipo').selectOption('http'); await mcp.getByLabel('URL', { exact: true }).last().fill(`${simulado.url}/nada`);
  await mcp.getByRole('button', { name: 'Guardar servidor' }).click();
  const servidor = ajustes.getByRole('group', { name: 'Local' });
  await servidor.getByLabel('Activo').click();
  await expect.poll(() => leer().mcp[0].activo).toBe(false);
  await servidor.getByRole('button', { name: 'Quitar' }).click();
  await expect(servidor).toHaveCount(0);

  // Lo escrito se guarda aunque los ajustes se cierren sin salir del campo.
  await ajustes.getByRole('textbox', { name: 'Comandos prohibidos' }).fill('nunca-esto');
  await pagina.keyboard.press('Control+,');
  await expect.poll(() => leer().comandosProhibidos).toEqual(['nunca-esto']);
});

test('sin conectar, el panel lleva a las cuentas y Claude Code se abre en una pestaña', async () => {
  test.slow(); // abre tres terminales
  // Un «claude» de mentira, el primero de la ruta: la prueba nunca abre el inicio de sesión real.
  const falso = carpeta(); writeFileSync(path.join(falso, 'claude.cmd'), '@echo CLAUDE-FALSO %*\r\n');
  const ruta = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH')!;
  const { app, pagina } = await abrir(carpeta({ shell: 'powershell' }), { [ruta]: `${falso};${process.env[ruta]}` });
  try {
    const visible = pagina.locator('.vista:not(.escondida)'), comando = visible.getByRole('textbox', { name: 'Comando' });
    await expect(comando).toBeVisible({ timeout: 20000 }); await comando.click();
    await pagina.keyboard.type('claude comprobar'); await pagina.keyboard.press('Enter');
    await expect(visible.locator('.xterm-rows')).toContainText('CLAUDE-FALSO comprobar', { timeout: 20000 });

    await pagina.keyboard.press('Control+Shift+A');
    const panel = pagina.getByRole('complementary', { name: 'Agente' });
    await expect(panel.getByRole('button', { name: 'Continuar con ChatGPT' })).toBeVisible();
    await expect(panel.getByText(/Continuar con Google/)).toHaveCount(2);
    await panel.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(pagina.getByRole('tab')).toHaveCount(2);
    await expect(visible.locator('.xterm-rows')).toContainText('CLAUDE-FALSO auth login', { timeout: 20000 });
    // Instalar solo deja escrito el comando: lo revisa y ejecuta el usuario.
    await panel.getByRole('button', { name: 'Instalar' }).click();
    await expect(pagina.getByRole('tab')).toHaveCount(3);
    await expect(comando).toHaveText('irm https://claude.ai/install.ps1 | iex', { timeout: 20000 });
  } finally { await app.close(); }
});

test.describe('en inglés', () => {
  test.use({ idioma: 'en' });
  test('el panel se muestra traducido', async ({ pagina, simulado }) => {
    simulado.turnos.push('401');
    await expect(pagina.getByRole('textbox', { name: 'Command' })).toBeVisible({ timeout: 20000 });
    await pagina.getByRole('button', { name: 'Agent panel', exact: true }).click();
    const mensaje = agente(pagina).getByRole('textbox', { name: 'Message to the agent' });
    await expect(boton(pagina, 'New')).toBeVisible();
    await expect(boton(pagina, 'Conversations')).toBeVisible();
    await expect(agente(pagina).getByRole('combobox', { name: 'Model' })).toHaveValue('modelo-1');
    await mensaje.fill('Hi'); await mensaje.press('Enter');
    await expect(agente(pagina).getByRole('alert')).toContainText('Could not sign in to the provider.');
  });
});

test.describe('sin proveedor', () => {
  test.use({ ajustes: {} });
  test('ofrece abrir los ajustes de IA', async ({ pagina }) => {
    await expect(editor(pagina)).toBeVisible({ timeout: 20000 });
    await pagina.keyboard.press('Control+Shift+A');
    await expect(agente(pagina)).toContainText('No hay ningún proveedor de IA conectado.');
    await boton(pagina, 'Abrir ajustes de IA').click();
    await expect(pagina.getByRole('heading', { name: 'IA', exact: true })).toBeFocused();
  });
});
