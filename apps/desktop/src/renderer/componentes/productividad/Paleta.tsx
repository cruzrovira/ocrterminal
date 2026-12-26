import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ACCIONES } from '../../estado/acciones.ts';
import { elegirPestana, infoActiva, tituloDe, usarEspacio } from '../../estado/espacio.ts';
import { abrirNota, abrirWorkflows, insertarEnTerminal, usarProductividad, volverALaTerminal } from '../../estado/productividad.ts';
import { puntuar } from './difuso.ts';

type Tipo = 'accion' | 'pestana' | 'workflow' | 'notebook' | 'historial';
interface Entrada { clave: string; tipo: Tipo; texto: string; extra?: string; elegir(): void }

const PREFIJOS: [string, Tipo][] = [['w:', 'workflow'], ['n:', 'notebook'], ['h:', 'historial'], ['>', 'accion']];
const MAXIMO = 60;
const atajoLegible = (a: string) => a.replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('ArrowLeft', '←').replace('ArrowRight', '→');

export function Paleta() {
  const { t } = useTranslation();
  // Se evalúan antes de que el foco pase a la paleta: varias acciones dependen de dónde estaba.
  const [previo] = useState(() => document.activeElement as HTMLElement | null);
  const [acciones] = useState(() => ACCIONES.filter((a) => a.id !== 'paleta' && a.disponible?.() !== false));
  const [remotas, setRemotas] = useState<Partial<Record<Tipo, Entrada[]>>>({});
  const [texto, setTexto] = useState('');
  const [elegida, setElegida] = useState(0);

  useEffect(() => {
    const unir = (tipo: Tipo, lista: Entrada[]) => setRemotas((r) => ({ ...r, [tipo]: lista }));
    void window.ocr.workflows.listar(infoActiva().cwd).then((l) => unir('workflow', l.map((w) => ({
      clave: `w-${w.origen}-${w.id}`, tipo: 'workflow', texto: w.nombre, extra: w.origen === 'proyecto' ? t('workflow.proyecto') : undefined,
      elegir: () => abrirWorkflows({ tipo: 'usar', w }),
    }))));
    void window.ocr.notebooks.listar().then((l) => unir('notebook', l.map((n) => ({ clave: `n-${n.id}`, tipo: 'notebook', texto: n.titulo || t('notebook.sinTitulo'), elegir: () => void abrirNota(n.id) }))));
    void window.ocr.historial.buscar('', 500).then((l) => unir('historial', l.map((h) => ({ clave: `h-${h.id}`, tipo: 'historial', texto: h.comando, elegir: () => insertarEnTerminal(h.comando) }))));
  }, [t]);

  const lista = useMemo(() => {
    const { pestanas, paneles } = usarEspacio.getState();
    const todas: Entrada[] = [
      ...acciones.map((a): Entrada => ({ clave: `a-${a.id}`, tipo: 'accion', texto: t(a.titulo), extra: a.atajo && atajoLegible(a.atajo), elegir: a.ejecutar })),
      ...pestanas.map((p): Entrada => ({ clave: `p-${p.id}`, tipo: 'pestana', texto: tituloDe(paneles[p.activo]) || t('pestana.sinTitulo'), elegir: () => elegirPestana(p.id) })),
      ...(remotas.workflow ?? []), ...(remotas.notebook ?? []), ...(remotas.historial ?? []),
    ];
    const prefijo = PREFIJOS.find(([p]) => texto.toLowerCase().startsWith(p));
    const consulta = texto.slice(prefijo?.[0].length ?? 0).trim();
    const candidatas = prefijo ? todas.filter((e) => e.tipo === prefijo[1]) : todas;
    if (!consulta) return candidatas.slice(0, MAXIMO);
    return candidatas.flatMap((e) => { const n = puntuar(consulta, e.texto); return n === null ? [] : [{ e, n }]; })
      .sort((a, b) => b.n - a.n).slice(0, MAXIMO).map((x) => x.e);
  }, [texto, remotas, acciones, t]);

  const indice = Math.min(elegida, Math.max(0, lista.length - 1));
  useEffect(() => { document.getElementById(`paleta-${indice}`)?.scrollIntoView({ block: 'nearest' }); }, [indice, lista]);

  const cerrar = () => {
    usarProductividad.setState({ paleta: false });
    previo?.focus();
    if (!previo || previo === document.body || document.activeElement !== previo) volverALaTerminal();
  };
  const elegir = (e: Entrada | undefined) => { if (e) { cerrar(); e.elegir(); } };
  const teclas: Record<string, () => void> = {
    ArrowUp: () => setElegida((indice - 1 + lista.length) % (lista.length || 1)),
    ArrowDown: () => setElegida((indice + 1) % (lista.length || 1)),
    Enter: () => elegir(lista[indice]),
    Escape: cerrar,
    // Es un diálogo de un solo control: el foco no sale de él.
    Tab: () => {},
  };

  return (
    <div className="velo" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); cerrar(); } }}>
      <div className="flotante paleta" role="dialog" aria-modal="true" aria-label={t('paleta.titulo')}>
        <input
          autoFocus role="combobox" aria-expanded aria-controls="paleta-lista" aria-autocomplete="list" aria-activedescendant={lista.length ? `paleta-${indice}` : undefined}
          aria-label={t('paleta.titulo')} placeholder={t('paleta.buscar')} value={texto} spellCheck={false}
          onChange={(e) => { setTexto(e.target.value); setElegida(0); }}
          onKeyDown={(e) => { const f = teclas[e.key]; if (f) { e.preventDefault(); e.stopPropagation(); f(); } }}
        />
        <ul role="listbox" id="paleta-lista" aria-label={t('paleta.resultados')}>
          {lista.map((e, i) => (
            <li key={e.clave} id={`paleta-${i}`} role="option" aria-selected={i === indice} onMouseDown={(ev) => { ev.preventDefault(); elegir(e); }}>
              <span className="tipo">{t(`paleta.tipo.${e.tipo}`)}</span>
              <span className={`nombre${e.tipo === 'historial' ? ' codigo' : ''}`}>{e.texto}</span>
              {e.extra && <kbd>{e.extra}</kbd>}
            </li>
          ))}
        </ul>
        {!lista.length && <p role="status">{t('paleta.vacio')}</p>}
        <p className="ayuda">{t('paleta.ayuda')}</p>
      </div>
    </div>
  );
}
