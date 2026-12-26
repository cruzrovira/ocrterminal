import type { DatosWorkflow, Workflow } from '@ocr/contracts';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { INFO_INICIAL, pestanaActual, usarEspacio } from '../../estado/espacio.ts';
import { abrirWorkflows, insertarEnTerminal, usarProductividad, type VistaWorkflow } from '../../estado/productividad.ts';
import { Confirmar } from './Confirmar.tsx';
import { puntuar } from './difuso.ts';
import { parametrosDe, rellenar } from './parametros.ts';

export function Workflows() {
  const vista = usarProductividad((e) => e.workflow);
  if (vista.tipo === 'usar') return <Usar key={`${vista.w.origen}-${vista.w.id}`} w={vista.w} />;
  if (vista.tipo === 'editar') return <Editar key={vista.id ?? vista.datos.comando} {...vista} />;
  return <Lista />;
}

const nuevo: VistaWorkflow = { tipo: 'editar', datos: { nombre: '', descripcion: '', comando: '', etiquetas: [], argumentos: [] } };

function Lista() {
  const { t } = useTranslation();
  const cwd = usarEspacio((e) => e.paneles[pestanaActual(e).activo]?.cwd ?? INFO_INICIAL.cwd);
  const [todos, setTodos] = useState<Workflow[] | null>(null);
  const [filtro, setFiltro] = useState('');
  const [borrando, setBorrando] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vigente = true;
    void window.ocr.workflows.listar(cwd).then((l) => { if (vigente) setTodos(l); });
    return () => { vigente = false; };
  }, [cwd, vuelta]);
  const lista = (todos ?? []).filter((w) => puntuar(filtro, `${w.nombre} ${w.descripcion} ${w.etiquetas.join(' ')}`) !== null);

  return (
    <>
      <div className="fila">
        <input autoFocus type="search" aria-label={t('workflow.filtrar')} placeholder={t('workflow.filtrar')} value={filtro} onChange={(e) => setFiltro(e.target.value)} />
        <button onClick={() => abrirWorkflows(nuevo)}>{t('workflow.nuevo')}</button>
      </div>
      <ul className="elementos">
        {lista.map((w) => {
          const { id, origen, ...datos } = w, clave = `${origen}-${id}`;
          return (
            <li key={clave}>
              <button className="principal" onClick={() => abrirWorkflows({ tipo: 'usar', w })}>
                <strong>{w.nombre}</strong>
                <span className={`origen ${origen}`}>{t(`workflow.${origen}`)}</span>
                {w.descripcion && <small>{w.descripcion}</small>}
              </button>
              {origen === 'personal' && (borrando === id
                ? <Confirmar pregunta={t('workflow.preguntaBorrar', { nombre: w.nombre })} no={() => setBorrando(null)} si={() => void window.ocr.workflows.borrar(id).then(() => { setBorrando(null); setVuelta((v) => v + 1); })} />
                : (
                  <span className="acciones">
                    <button aria-label={t('workflow.editarDe', { nombre: w.nombre })} onClick={() => abrirWorkflows({ tipo: 'editar', id, datos })}>{t('workflow.editar')}</button>
                    <button aria-label={t('workflow.borrarDe', { nombre: w.nombre })} onClick={() => setBorrando(id)}>{t('workflow.borrar')}</button>
                  </span>
                ))}
            </li>
          );
        })}
      </ul>
      {todos && !lista.length && <p className="vacio">{t(todos.length ? 'workflow.sinCoincidencias' : 'workflow.vacio')}</p>}
    </>
  );
}

function Usar({ w }: { w: Workflow }) {
  const { t } = useTranslation();
  const parametros = parametrosDe(w);
  const [valores, setValores] = useState(() => Object.fromEntries(parametros.map((p) => [p.nombre, p.predeterminado])));
  const final = rellenar(w.comando, valores);
  const insertar = (e: FormEvent) => {
    e.preventDefault();
    usarProductividad.setState({ lado: null });
    insertarEnTerminal(final);
  };
  return (
    <form onSubmit={insertar}>
      <h3>{w.nombre} <span className={`origen ${w.origen}`}>{t(`workflow.${w.origen}`)}</span></h3>
      {w.descripcion && <p>{w.descripcion}</p>}
      {w.origen === 'proyecto' && <p className="nota">{t('workflow.avisoProyecto')}</p>}
      {parametros.map((p, i) => (
        <label key={p.nombre}>
          <span>{p.nombre}{p.descripcion && <small> · {p.descripcion}</small>}</span>
          <input autoFocus={i === 0} value={valores[p.nombre] ?? ''} spellCheck={false} onChange={(e) => setValores({ ...valores, [p.nombre]: e.target.value })} />
        </label>
      ))}
      <pre aria-label={t('workflow.vistaPrevia')} role="region" tabIndex={0}>{final}</pre>
      <div className="fila">
        <button type="submit" autoFocus={!parametros.length} className="primario">{t('workflow.insertar')}</button>
        <button type="button" onClick={() => abrirWorkflows()}>{t('workflow.volver')}</button>
      </div>
    </form>
  );
}

function Editar({ id, datos }: { id?: string; datos: DatosWorkflow }) {
  const { t } = useTranslation();
  const [w, setW] = useState(datos);
  const [etiquetas, setEtiquetas] = useState(datos.etiquetas.join(', '));
  const [error, setError] = useState(false);
  const parametros = parametrosDe(w);
  const guardar = (e: FormEvent) => {
    e.preventDefault();
    if (!w.nombre.trim() || !w.comando.trim()) return setError(true);
    void window.ocr.workflows.guardar({ ...w, argumentos: parametros, etiquetas: etiquetas.split(',').map((x) => x.trim()).filter(Boolean) }, id)
      .then(() => abrirWorkflows(), () => setError(true));
  };
  const argumento = (nombre: string, cambios: object) => setW({ ...w, argumentos: parametros.map((p) => p.nombre === nombre ? { ...p, ...cambios } : p) });
  return (
    <form onSubmit={guardar} aria-label={t(id ? 'workflow.editarTitulo' : 'workflow.nuevo')}>
      <h3>{t(id ? 'workflow.editarTitulo' : 'workflow.nuevo')}</h3>
      <label><span>{t('workflow.nombre')}</span><input autoFocus maxLength={120} value={w.nombre} onChange={(e) => setW({ ...w, nombre: e.target.value })} /></label>
      <label><span>{t('workflow.descripcion')}</span><input value={w.descripcion} onChange={(e) => setW({ ...w, descripcion: e.target.value })} /></label>
      <label><span>{t('workflow.comando')}</span><textarea aria-label={t('workflow.comando')} className="codigo" rows={4} spellCheck={false} value={w.comando} onChange={(e) => setW({ ...w, comando: e.target.value })} /></label>
      <p className="nota">{t('workflow.ayudaParametros', { ejemplo: '{{nombre}}' })}</p>
      {parametros.map((p) => (
        <fieldset key={p.nombre}>
          <legend>{p.nombre}</legend>
          <label><span>{t('workflow.predeterminado')}</span><input aria-label={t('workflow.predeterminadoDe', { nombre: p.nombre })} value={p.predeterminado} onChange={(e) => argumento(p.nombre, { predeterminado: e.target.value })} /></label>
          <label><span>{t('workflow.descripcion')}</span><input aria-label={t('workflow.descripcionDe', { nombre: p.nombre })} value={p.descripcion} onChange={(e) => argumento(p.nombre, { descripcion: e.target.value })} /></label>
        </fieldset>
      ))}
      <label><span>{t('workflow.etiquetas')}</span><input value={etiquetas} onChange={(e) => setEtiquetas(e.target.value)} /></label>
      {error && <p role="alert" className="error">{t('workflow.errorGuardar')}</p>}
      <div className="fila">
        <button type="submit" className="primario">{t('workflow.guardar')}</button>
        <button type="button" onClick={() => abrirWorkflows()}>{t('workflow.cancelar')}</button>
      </div>
    </form>
  );
}
