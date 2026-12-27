/** Conexión con las cuentas de ChatGPT y Claude. Se usa en los ajustes y en el panel del agente sin conectar. */
import { leerErrorIa, type CodigoErrorIa, type EstadoProveedor } from '@ocr/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { controladores } from '../../estado/controlador.ts';
import { abrirPestana, pestanaActual, usarEspacio } from '../../estado/espacio.ts';
import { cargarProveedores, usarIa } from '../../estado/ia.ts';
import '../../estilos-ia.css';
import { Aviso } from './Aviso.tsx';

type Fallo = { codigo: CodigoErrorIa; mensaje: string } | null;

/** Ejecuta una operación mostrando que está en curso y, si falla, el error traducido. */
export function useTarea() {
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

export const Estado = ({ conectado }: { conectado: boolean }) => {
  const { t } = useTranslation();
  return <span className={conectado ? 'ia-conectado' : 'ia-tenue'}>{t(conectado ? 'ia.ajustes.conectado' : 'ia.ajustes.sinConectar')}</span>;
};

export function Cuentas() {
  const proveedores = usarIa((e) => e.proveedores);
  return <div className="ia-cuentas">{proveedores?.filter((p) => p.via === 'cuenta').map((p) => <Cuenta key={p.id} p={p} />)}<ClaudeCode /></div>;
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
          : <button type="button" className="principal" onClick={() => hacer(() => window.ocr.ia.conectarCuenta('chatgpt'))}>{t('ia.ajustes.continuarChatGPT')}</button>}
      </div>
      {!p.conectado && <p className="ia-tenue">{t('ia.ajustes.googleChatGPT')}</p>}
      {ocupado && !p.conectado && <p role="status">{t('ia.ajustes.esperandoNavegador')}</p>}
      {fallo && <Aviso {...fallo} />}
    </fieldset>
  );
}

const enPowerShell = (tipo: string | null) => tipo === 'pwsh' || tipo === 'powershell';

/** Abre una pestaña y, cuando la shell está lista, ejecuta el comando o lo deja escrito para revisarlo. */
function enPestana(comando: (tipo: string | null) => string, ejecutar: boolean) {
  abrirPestana();
  const panel = pestanaActual().activo;
  usarEspacio.setState({ ajustesAbiertos: false });
  const quitar = usarEspacio.subscribe((e) => {
    const info = e.paneles[panel];
    if (!info?.enPrompt) return;
    quitar();
    const c = controladores.get(panel), texto = comando(info.tipo);
    if (ejecutar) c?.ejecutar(texto); else { c?.editor.poner(texto); c?.enfocar(); }
  });
}

/**
 * Anthropic no permite que otras aplicaciones ofrezcan su inicio de sesión ni usen las credenciales del plan:
 * se hace todo en su programa oficial, sin modificar, dentro de una pestaña.
 * https://code.claude.com/docs/en/legal-and-compliance
 */
function ClaudeCode() {
  const { t } = useTranslation();
  return (
    <fieldset>
      <legend>{t('ia.ajustes.nombreClaude')}</legend>
      <p className="ia-tenue">{t('ia.ajustes.claude')}</p>
      <div className="ia-fila ia-juntos">
        <button type="button" className="principal" onClick={() => enPestana(() => 'claude auth login', true)}>{t('ia.ajustes.entrarClaude')}</button>
        <button type="button" onClick={() => enPestana(() => 'claude', true)}>{t('ia.ajustes.abrirClaude')}</button>
        <button type="button" onClick={() => enPestana((s) => (enPowerShell(s) ? 'irm https://claude.ai/install.ps1 | iex' : 'curl -fsSL https://claude.ai/install.sh | bash'), false)}>{t('ia.ajustes.instalarClaude')}</button>
      </div>
    </fieldset>
  );
}
