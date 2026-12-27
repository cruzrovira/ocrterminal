import { IDIOMAS, type Idioma, type Shell } from '@ocr/contracts';
import { NOMBRES_IDIOMA } from '@ocr/i18n';
import { useEffect, useState } from 'react';
import { PanelLateral } from './PanelLateral.tsx';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../estado/ajustes.ts';
import { usarEspacio } from '../estado/espacio.ts';
import { aCss, fuentesDelSistema, principal, type Fuentes } from '../estado/fuentes.ts';
import { TEMAS } from '../estado/temas.ts';
import { AjustesIa } from './ia/AjustesIa.tsx';

export function Ajustes() {
  const { t } = useTranslation();
  const a = usarAjustes();
  const [shells, setShells] = useState<Shell[]>([]);
  const [tamano, setTamano] = useState(String(a.tamanoFuente));
  const [fuentes, setFuentes] = useState<Fuentes>({ mono: [], otras: [] }), fuente = principal(a.fuente);
  const guardar = window.ocr.ajustes.guardar;
  const [cargando, setCargando] = useState(true);
  useEffect(() => { void window.ocr.terminal.shells().then(setShells); fuentesDelSistema().then(setFuentes, console.error).finally(() => setCargando(false)); }, []);
  return (
    <PanelLateral nombre="ajustes" className="panel" aria-label={t('ajustes.titulo')} onKeyDown={(e) => { if (e.key === 'Escape') usarEspacio.setState({ ajustesAbiertos: false }); }}>
      <h2>{t('ajustes.titulo')}</h2>
      <label>{t('ajustes.idioma')}
        <select autoFocus value={a.idioma} onChange={(e) => void guardar({ idioma: e.target.value as Idioma })}>
          {IDIOMAS.map((i) => <option key={i} value={i}>{NOMBRES_IDIOMA[i]}</option>)}
        </select>
      </label>
      <label>{t('ajustes.tema')}
        <select value={a.tema} onChange={(e) => void guardar({ tema: e.target.value })}>
          {TEMAS.map((x) => <option key={x.id} value={x.id}>{t(`tema.${x.clave}`)}</option>)}
        </select>
      </label>
      <label>{t('ajustes.fuente')}
        <select value={fuente} onChange={(e) => void guardar({ fuente: aCss(e.target.value) })}>
          {![...fuentes.mono, ...fuentes.otras].includes(fuente) && <option value={fuente}>{fuente}</option>}
          {/* Windows puede tardar varios segundos en enumerarlas. */}
          {cargando && <option disabled>{t('ajustes.fuentesCargando')}</option>}
          <optgroup label={t('ajustes.fuentesMono')}>{fuentes.mono.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>
          <optgroup label={t('ajustes.fuentesOtras')}>{fuentes.otras.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>
        </select>
      </label>
      <label>{t('ajustes.tamano')}
        <input
          type="number" min={8} max={32} value={tamano}
          onChange={(e) => { setTamano(e.target.value); const n = Number(e.target.value); if (Number.isInteger(n) && n >= 8 && n <= 32) void guardar({ tamanoFuente: n }); }}
          onBlur={() => setTamano(String(usarAjustes.getState().tamanoFuente))}
        />
      </label>
      <label>{t('ajustes.shell')}
        <select value={a.shell ?? ''} onChange={(e) => void guardar({ shell: e.target.value || null })}>
          <option value="">{t('ajustes.shellAuto')}</option>
          {shells.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
        </select>
      </label>
      <label>{t('ajustes.opacidad')}
        <input type="range" min={0} max={100} value={a.opacidad} onChange={(e) => void guardar({ opacidad: Number(e.target.value) })} />
      </label>
      <label>{t('ajustes.desenfoque')}
        <input type="checkbox" checked={a.desenfoque} onChange={(e) => void guardar({ desenfoque: e.target.checked })} />
      </label>
      <label>{t('ajustes.restaurar')}
        <input type="checkbox" checked={a.restaurarPestanas} onChange={(e) => void guardar({ restaurarPestanas: e.target.checked })} />
      </label>
      <label>{t('ajustes.avisar')}
        <input type="checkbox" checked={a.avisarComandos} onChange={(e) => void guardar({ avisarComandos: e.target.checked })} />
      </label>
      <label>{t('ajustes.versiones')}
        <input type="checkbox" checked={a.buscarVersiones} onChange={(e) => void guardar({ buscarVersiones: e.target.checked })} />
      </label>
      <AjustesIa />
    </PanelLateral>
  );
}
