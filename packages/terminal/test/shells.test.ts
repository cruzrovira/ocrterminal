import { readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import { servidoresSsh } from '../src/nodo.ts';
import { probar, shells } from './comun.ts';

test.runIf(process.env.LOCALAPPDATA && readdirSync(path.join(process.env.LOCALAPPDATA, 'Microsoft/WindowsApps')).includes('pwsh.exe'))('detecta PowerShell 7 de Microsoft Store', () => expect(shells.map((s) => s.id)).toContain('pwsh'));
test('servidores de la configuración de SSH', () => expect(servidoresSsh('Host casa trabajo.es # nota\r\n  HostName 1.2.3.4\nhost="uno"\nHost * !x -oProxyCommand=calc\nMatch host y\nHost casa')).toEqual(['casa', 'trabajo.es', 'uno']));
test('hay al menos una shell', () => expect(shells.length).toBeGreaterThan(0));
probar('pwsh');
