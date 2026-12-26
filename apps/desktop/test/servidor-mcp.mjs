import { fromJsonSchema, McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
serveStdio(() => {
  const s = new McpServer({ name: 'prueba', version: '1' });
  s.registerTool('saludar', { description: 'Saluda', inputSchema: fromJsonSchema({ type: 'object', properties: { a: { type: 'string' } } }) }, async ({ a }) => ({ content: [{ type: 'text', text: `hola ${a} ${process.env.CLAVE ?? '-'} ${process.env.OCR_AJENA ?? '-'}` }] }));
  s.registerTool('fallar', { description: 'Falla' }, async () => ({ isError: true, content: [{ type: 'text', text: 'malo' }] }));
  return s;
});
