import { ACCIONES, leerErrorIa, NIVELES, type CodigoErrorIa, type EstadoProveedor, type ProveedorId, type ServidorMcp } from '@ocr/contracts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../../estado/ajustes.ts';
import { controladores } from '../../estado/controlador.ts';
import { abrirPestana, pestanaActual, usarEspacio } from '../../estado/espacio.ts';
import { cargarProveedores, usarIa } from '../../estado/ia.ts';
import '../../estilos-ia.css';
import { Aviso } from './Aviso.tsx';

type Fallo = { codigo: CodigoErrorIa; mensaje: string } | null;

/** Ejecuta una operación mostrando que está en curso y, si falla, el error traducido. */
function useTarea() {
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<Fallo>(null);
  const correr = async (f: () => Promise<unknown>) => {
    setOcupado(true); setFallo(null);
    try { await f(); return true; }
    catch (x) { const e = leerErrorIa(x); setFallo({ codigo: e.codigo, mensaje: e.message }); return false; }
    finally { setOcupado(false); }
  };
  return { ocupado, fallo, setFallo, correr };
}

export function AjustesIa() {
  const { t } = useTranslation();
  const proveedores = usarIa((e) => e.proveedores), ir = usarIa((e) => e.irAAjustes);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { void cargarProveedores(); }, []);
  useEffect(() => {
    if (!ir) return;
    titulo.current!.focus(); titulo.current!.scrollIntoView();
    usarIa.setState({ irAAjustes: false });
  }, [ir]);
  return (
    <section className="ajustes-ia" aria-labelledby="ajustes-ia">
      <h2 id="ajustes-ia" ref={titulo} tabIndex={-1}>{t('ia.ajustes.titulo')}</h2>
      <h3>{t('ia.ajustes.proveedores')}</h3>
      {proveedores?.filter((p) => !p.id.startsWith('compatible:')).map((p) => (p.via === 'cuenta' ? <Cuenta key={p.id} p={p} /> : <Clave key={p.id} p={p} />))}
      <Claude />
      <Compatibles />
      <Permisos />
      <Prohibidos />
      <Mcp />
    </section>
  );
}

const Estado = ({ conectado }: { conectado: boolean }) => {
  const { t } = useTranslation();
  return <span className={conectado ? 'ia-conectado' : 'ia-tenue'}>{t(conectado ? 'ia.ajustes.conectado' : 'ia.ajustes.sinConectar')}</span>;
};

function CampoClave({ id, nombre }: { id: ProveedorId; nombre: string }) {
  const { t } = useTranslation();
  const [clave, setClave] = useState('');
  const { ocupado, fallo, correr } = useTarea();
  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (clave.trim() && (await correr(() => window.ocr.ia.guardarClave(id, clave)))) { setClave(''); await cargarProveedores(); }
  };
  return (
    <form onSubmit={(e) => void guardar(e)}>
      <input type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} aria-label={t('ia.ajustes.claveDe', { nombre })} placeholder={t('ia.ajustes.clave')} />
      <button disabled={ocupado || !clave.trim()}>{ocupado ? t('ia.ajustes.comprobando') : t('ia.ajustes.guardarClave')}</button>
      {fallo && <Aviso {...fallo} />}
    </form>
  );
}

function Clave({ p }: { p: EstadoProveedor }) {
  const { t } = useTranslation();
  const { fallo, correr } = useTarea();
  return (
    <fieldset>
      <legend>{p.nombre}</legend>
      <div className="ia-fila"><Estado conectado={p.conectado} />
        {p.conectado && <button type="button" onClick={() => void correr(() => window.ocr.ia.desconectar(p.id)).then(cargarProveedores)}>{t('ia.ajustes.quitar')}</button>}
      </div>
      <CampoClave id={p.id} nombre={p.nombre} />
      {fallo && <Aviso {...fallo} />}
    </fieldset>
  );
}

function Cuenta({ p }: { p: EstadoProveedor }) {
  const { t } = useTranslation();
  const { ocupado, fallo, correr } = useTarea();
  const hacer = (f: () => Promise<void>) => void correr(f).then(cargarProveedores);
  return (
    <fieldset>
      <legend>{p.nombre}</legend>
      <div className="ia-fila"><Estado conectado={p.conectado} />
        {p.conectado
          ? <button type="button" disabled={ocupado} onClick={() => hacer(() => window.ocr.ia.desconectar(p.id))}>{t('ia.ajustes.desconectar')}</button>
          : <button type="button" onClick={() => hacer(() => window.ocr.ia.conectarCuenta('chatgpt'))}>{t('ia.ajustes.continuarChatGPT')}</button>}
      </div>
      {ocupado && !p.conectado && <p role="status">{t('ia.ajustes.esperandoNavegador')}</p>}
      {fallo && <Aviso {...fallo} />}
    </fieldset>
  );
}

/** Abre una pestaña y deja «claude» escrito en su editor, sin ejecutarlo. */
function pestanaConClaude() {
  abrirPestana();
  const panel = pestanaActual().activo;
  usarEspacio.setState({ ajustesAbiertos: false });
  const quitar = usarEspacio.subscribe((e) => {
    if (!e.paneles[panel]?.enPrompt) return;
    quitar();
    const c = controladores.get(panel);
    c?.editor.poner('claude'); c?.enfocar();
  });
}

function Claude() {
  const { t } = useTranslation();
  return (
    <div>
      <p className="ia-tenue">{t('ia.ajustes.claude')}</p>
      <button type="button" onClick={pestanaConClaude}>{t('ia.ajustes.abrirClaude')}</button>
    </div>
  );
}

function Compatibles() {
  const { t } = useTranslation();
  const compatibles = usarAjustes((a) => a.compatibles);
  const vacio = { id: '', nombre: '', url: '', clave: '' };
  const [n, setN] = useState(vacio);
  const { ocupado, fallo, setFallo, correr } = useTarea();
  const campo = (k: keyof typeof vacio, tipo = 'text') => (
    <label>{t(`ia.ajustes.campo.${k}`)}
      <input type={tipo} autoComplete="off" required={k !== 'clave'} value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} />
    </label>
  );
  const anadir = async (e: FormEvent) => {
    e.preventDefault();
    const { clave, ...c } = n;
    const invalido = !/^[\w-]+$/.test(c.id) || compatibles.some((x) => x.id === c.id) ? 'id' : !/^https?:\/\/\S+$/i.test(c.url) || !URL.canParse(c.url) ? 'url' : null;
    if (invalido) return setFallo({ codigo: 'otro', mensaje: t(`ia.ajustes.invalido.${invalido}`) });
    const bien = await correr(async () => {
      await window.ocr.ajustes.guardar({ compatibles: [...compatibles, c] });
      if (clave.trim()) await window.ocr.ia.guardarClave(`compatible:${c.id}`, clave);
    });
    if (bien) setN(vacio);
    await cargarProveedores();
  };
  const quitar = (id: string) => void correr(async () => {
    await window.ocr.ia.desconectar(`compatible:${id}`);
    await window.ocr.ajustes.guardar({ compatibles: compatibles.filter((x) => x.id !== id) });
  });
  return (
    <>
      <h3>{t('ia.ajustes.compatibles')}</h3>
      {compatibles.map((c) => (
        <fieldset key={c.id}>
          <legend>{c.nombre}</legend>
          <p className="ia-tenue">{c.url}</p>
          <CampoClave id={`compatible:${c.id}`} nombre={c.nombre} />
          <button type="button" onClick={() => quitar(c.id)}>{t('ia.ajustes.quitarEndpoint', { nombre: c.nombre })}</button>
        </fieldset>
      ))}
      <details>
        <summary>{t('ia.ajustes.anadirEndpoint')}</summary>
        <form className="ia-alta" onSubmit={(e) => void anadir(e)}>
          {campo('id')}{campo('nombre')}{campo('url', 'url')}{campo('clave', 'password')}
          <button disabled={ocupado}>{t('ia.ajustes.anadir')}</button>
          {fallo && <Aviso {...fallo} />}
        </form>
      </details>
    </>
  );
}

function Permisos() {
  const { t } = useTranslation();
  const permisos = usarAjustes((a) => a.permisos);
  return (
    <>
      <h3>{t('ia.ajustes.permisos')}</h3>
      {ACCIONES.map((a) => (
        <label key={a}>{t(`ia.ajustes.accion.${a}`)}
          <select value={permisos[a]} onChange={(e) => void window.ocr.ajustes.guardar({ permisos: { ...permisos, [a]: e.target.value } })}>
            {NIVELES.map((n) => <option key={n} value={n}>{t(`ia.ajustes.nivel.${n}`)}</option>)}
          </select>
        </label>
      ))}
    </>
  );
}

function Prohibidos() {
  const { t } = useTranslation();
  const guardados = usarAjustes((a) => a.comandosProhibidos).join('\n');
  const [texto, setTexto] = useState(guardados);
  useEffect(() => setTexto(guardados), [guardados]);
  const guardar = (t: string) => void window.ocr.ajustes.guardar({ comandosProhibidos: t.split('\n').map((l) => l.trim()).filter(Boolean) });
  // Cerrar los ajustes con el teclado no llega a quitar el foco: sin esto se perdería lo escrito.
  const ultimo = useRef(texto);
  ultimo.current = texto;
  useEffect(() => () => guardar(ultimo.current), []);
  return (
    <>
      <h3 id="ia-prohibidos">{t('ia.ajustes.prohibidos')}</h3>
      <p className="ia-tenue" id="ia-prohibidos-ayuda">{t('ia.ajustes.prohibidosAyuda')}</p>
      <textarea
        rows={5} spellCheck={false} aria-labelledby="ia-prohibidos" aria-describedby="ia-prohibidos-ayuda" value={texto} onChange={(e) => setTexto(e.target.value)}
        onBlur={() => guardar(texto)}
      />
    </>
  );
}

function Mcp() {
  const { t } = useTranslation();
  const servidores = usarAjustes((a) => a.mcp);
  return (
    <>
      <h3>{t('ia.mcp.titulo')}</h3>
      <p className="ia-fuera">⚠ {t('ia.mcp.aviso')}</p>
      {servidores.map((s) => <Servidor key={s.id} s={s} />)}
      <NuevoServidor />
    </>
  );
}

function Servidor({ s }: { s: ServidorMcp }) {
  const { t } = useTranslation();
  const [herramientas, setHerramientas] = useState<string[] | null>(null);
  const { ocupado, fallo, correr } = useTarea();
  return (
    <fieldset>
      <legend>{s.nombre}</legend>
      <p className="ia-tenue ia-destino">{s.tipo === 'http' ? s.url : [s.comando, ...s.args].join(' ')}</p>
      <label>{t('ia.mcp.activo')}
        <input type="checkbox" checked={s.activo} onChange={(e) => void correr(() => window.ocr.mcp.guardar({ ...s, activo: e.target.checked }, {}))} />
      </label>
      <div className="ia-fila">
        <button type="button" disabled={ocupado} onClick={() => { setHerramientas(null); void correr(async () => setHerramientas(await window.ocr.mcp.probar(s.id))); }}>{ocupado ? t('ia.mcp.probando') : t('ia.mcp.probar')}</button>
        <button type="button" onClick={() => void correr(() => window.ocr.mcp.borrar(s.id))}>{t('ia.ajustes.quitar')}</button>
      </div>
      {herramientas && <p role="status">{herramientas.length ? t('ia.mcp.herramientas', { lista: herramientas.join(', ') }) : t('ia.mcp.sinHerramientas')}</p>}
      {fallo && <Aviso {...fallo} />}
    </fieldset>
  );
}

const SERVIDOR = { id: '', nombre: '', tipo: 'comando' as ServidorMcp['tipo'], comando: '', args: '', url: '', secretos: [] as { nombre: string; valor: string }[] };

function NuevoServidor() {
  const { t } = useTranslation();
  const servidores = usarAjustes((a) => a.mcp);
  const [n, setN] = useState(SERVIDOR);
  const { ocupado, fallo, setFallo, correr } = useTarea();
  const campo = (k: 'id' | 'nombre' | 'comando' | 'url', tipo = 'text') => (
    <label>{t(`ia.mcp.campo.${k}`)}<input type={tipo} required autoComplete="off" value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} /></label>
  );
  const secreto = (i: number, cambios: Partial<{ nombre: string; valor: string }>) => setN({ ...n, secretos: n.secretos.map((s, j) => (j === i ? { ...s, ...cambios } : s)) });
  const anadir = async (e: FormEvent) => {
    e.preventDefault();
    const invalido = !/^[\w-]{1,32}$/.test(n.id) || servidores.some((s) => s.id === n.id) ? 'id' : n.tipo === 'http' && (!/^https?:\/\//i.test(n.url) || !URL.canParse(n.url)) ? 'url' : null;
    if (invalido) return setFallo({ codigo: 'otro', mensaje: t(`ia.ajustes.invalido.${invalido}`) });
    const usados = n.secretos.filter((s) => s.nombre.trim() && s.valor);
    const base = { id: n.id, nombre: n.nombre, activo: true, secretos: usados.map((s) => s.nombre.trim()) };
    const s: ServidorMcp = n.tipo === 'http' ? { ...base, tipo: 'http', url: n.url } : { ...base, tipo: 'comando', comando: n.comando, args: n.args.split('\n').filter((a) => a.trim()) };
    if (await correr(() => window.ocr.mcp.guardar(s, Object.fromEntries(usados.map((x) => [x.nombre.trim(), x.valor]))))) setN(SERVIDOR);
  };
  return (
    <details>
      <summary>{t('ia.mcp.anadir')}</summary>
      <form className="ia-alta" onSubmit={(e) => void anadir(e)}>
        {campo('id')}{campo('nombre')}
        <label>{t('ia.mcp.campo.tipo')}
          <select value={n.tipo} onChange={(e) => setN({ ...n, tipo: e.target.value as ServidorMcp['tipo'] })}>
            <option value="comando">{t('ia.mcp.programa')}</option><option value="http">{t('ia.mcp.campo.url')}</option>
          </select>
        </label>
        {n.tipo === 'http' ? campo('url', 'url') : <>
          {campo('comando')}
          <label>{t('ia.mcp.campo.args')}<textarea rows={3} spellCheck={false} value={n.args} onChange={(e) => setN({ ...n, args: e.target.value })} /></label>
        </>}
        {n.secretos.map((s, i) => (
          <div key={i} className="ia-fila">
            <input autoComplete="off" aria-label={t('ia.mcp.secretoNombre', { n: i + 1 })} placeholder={t('ia.mcp.campo.nombre')} value={s.nombre} onChange={(e) => secreto(i, { nombre: e.target.value })} />
            <input type="password" autoComplete="off" aria-label={t('ia.mcp.secretoValor', { n: i + 1 })} placeholder={t('ia.mcp.valor')} value={s.valor} onChange={(e) => secreto(i, { valor: e.target.value })} />
          </div>
        ))}
        <button type="button" onClick={() => setN({ ...n, secretos: [...n.secretos, { nombre: '', valor: '' }] })}>{t(n.tipo === 'http' ? 'ia.mcp.cabecera' : 'ia.mcp.variable')}</button>
        <button disabled={ocupado}>{t('ia.mcp.guardar')}</button>
        {fallo && <Aviso {...fallo} />}
      </form>
    </details>
  );
}
