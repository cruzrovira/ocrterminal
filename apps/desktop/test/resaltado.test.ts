import { expect, test } from 'vitest';
import { analizar } from '../src/renderer/componentes/resaltado.ts';

const ver = (t: string, ps = true) => analizar(t, ps).map((x) => `${x.clase}:${t.slice(x.desde, x.hasta)}`);

test('programa, opciones, textos, rutas y números', () => {
  expect(ver('git commit -m "hola mundo"')).toEqual(['comando:git', 'opcion:-m', 'cadena:"hola mundo"']);
  expect(ver('cd ..\\src')).toEqual(['comando:cd', 'ruta:..\\src']);
  expect(ver('Get-ChildItem C:\\x -Depth 2 # nota')).toEqual(['comando:Get-ChildItem', 'ruta:C:\\x', 'opcion:-Depth', 'numero:2', 'comentario:# nota']);
});
test('tras una tubería o una asignación empieza otro comando', () => {
  expect(ver('ls | sort; pwd')).toEqual(['comando:ls', 'operador:|', 'comando:sort', 'operador:;', 'comando:pwd']);
  expect(ver('$x = Get-Date')).toEqual(['variable:$x', 'operador: =', 'comando:Get-Date']);
  expect(ver('NODE_ENV=test npm run a && ls', false)).toEqual(['variable:NODE_ENV=', 'comando:npm', 'operador:&&', 'comando:ls']);
  expect(ver('for f in *.txt; do cat $f; done', false)).toEqual(['clave:for', 'clave:in', 'operador:;', 'clave:do', 'comando:cat', 'variable:$f', 'operador:;', 'clave:done']);
});
test('variables dentro de comillas dobles, no de simples', () => {
  expect(ver('echo "a $env:PATH b"')).toEqual(['comando:echo', 'cadena:"a ', 'variable:$env:PATH', 'cadena: b"']);
  expect(ver("echo 'a $x'")).toEqual(['comando:echo', "cadena:'a $x'"]);
});
test('un comando a medias o extraño no falla ni se solapa', () => {
  for (const t of ['"', "'sin cerrar", '"$', '$', '${', '`', '\\', 'a\\', '))((', '|&;<>', '2>&1', 'ñ "é$x', '\n\n#', '"a""b"', 'X=', 'echo a#b', '"$x$y"', '{', '-', '=', '"\\"', '$x=', 'a`'])
    for (const ps of [true, false]) {
      let fin = 0;
      for (const x of analizar(t, ps)) { expect(x.desde, t).toBeGreaterThanOrEqual(fin); expect(x.hasta, t).toBeGreaterThan(x.desde); expect(x.hasta, t).toBeLessThanOrEqual(t.length); fin = x.hasta; }
    }
});
test('un comando enorme se analiza al instante', () => { const t = Date.now(); analizar('echo "$x" \\ `'.repeat(5000), true); analizar('"$a'.repeat(20000), false); expect(Date.now() - t).toBeLessThan(1000); });
