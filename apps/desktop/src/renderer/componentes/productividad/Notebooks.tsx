import type { ResumenNotebook } from '@ocr/contracts';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { abrirNota, borrarNota, cerrarNota, crearNota, escribirNota, guardarNota, insertarEnTerminal, usarProductividad, type Nota } from '../../estado/productividad.ts';
import { Confirmar } from './Confirmar.tsx';
import { VistaMarkdown } from './VistaMarkdown.tsx';

export function Notebooks() {
  const nota = usarProductividad((e) => e.nota);
  return nota ? <Abierto key={nota.id} nota={nota} /> : <Lista />;
}

function Lista() {
  const { t } = useTranslation();
  const version = usarProductividad((e) => e.version);
  const [lista, setLista] = useState<ResumenNotebook[] | null>(null);
  const [borrando, setBorrando] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    void window.ocr.notebooks.listar().then((l) => { if (vigente) setLista(l); });
    return () => { vigente = false; };
  }, [version]);
  return (
    <>
      <div className="fila"><button autoFocus onClick={() => crearNota(t('notebook.tituloNuevo'))}>{t('notebook.nuevo')}</button></div>
      <ul className="elementos">
        {lista?.map((n) => {
          const titulo = n.titulo || t('notebook.sinTitulo');
          return (
            <li key={n.id}>
              <button className="principal" onClick={() => void abrirNota(n.id)}><strong>{titulo}</strong></button>
              {borrando === n.id
                ? <Confirmar pregunta={t('workflow.preguntaBorrar', { nombre: titulo })} no={() => setBorrando(null)} si={() => void borrarNota(n.id).then(() => setBorrando(null))} />
                : <span className="acciones"><button aria-label={t('notebook.borrarDe', { nombre: titulo })} onClick={() => setBorrando(n.id)}>{t('workflow.borrar')}</button></span>}
            </li>
          );
        })}
      </ul>
      {lista && !lista.length && <p className="vacio">{t('notebook.vacio')}</p>}
    </>
  );
}

function Abierto({ nota }: { nota: Nota }) {
  const { t } = useTranslation();
  const error = usarProductividad((e) => e.errorNota);
  const modo = (editando: boolean) => { guardarNota(); usarProductividad.setState({ nota: { ...nota, editando } }); };
  return (
    <>
      <div className="fila">
        <button onClick={cerrarNota}>{t('notebook.lista')}</button>
        <span className="modos">
          <button autoFocus={!nota.editando} aria-pressed={!nota.editando} onClick={() => modo(false)}>{t('notebook.ver')}</button>
          <button aria-pressed={nota.editando} onClick={() => modo(true)}>{t('notebook.editar')}</button>
        </span>
      </div>
      {error && <p role="alert" className="error">{t('notebook.errorGuardar')}</p>}
      {nota.editando
        ? <textarea autoFocus className="codigo cuaderno" aria-label={t('notebook.texto')} value={nota.contenido} onChange={(e) => escribirNota(e.target.value)} />
        : (
          <VistaMarkdown
            texto={nota.contenido}
            accionCodigo={(codigo) => <button onClick={() => insertarEnTerminal(codigo)}>{t('notebook.insertar')}</button>}
          />
        )}
    </>
  );
}
