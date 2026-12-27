// Si un script de comprobación falla en GitHub, el motivo queda a la vista en el resumen, sin abrir los registros.
import path from 'node:path';
process.on('uncaughtException', (e) => {
  console.error(e);
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=${path.basename(process.argv[1])}::${String(e?.stack ?? e).slice(0, 3000).replace(/\x1b\[[\d;]*m/g, '').replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`);
  process.exit(1);
});
