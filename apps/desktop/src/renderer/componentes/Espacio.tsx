import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { geometria, hojas, type Divisor } from '../estado/disposicion.ts';
import { moverDivisor, usarEspacio, type Pestana } from '../estado/espacio.ts';
import { Panel } from './Panel.tsx';

/** Todas las pestañas siguen montadas: cambiar de una a otra no reinicia nada. */
export function Espacio() {
  const pestanas = usarEspacio((e) => e.pestanas), actual = usarEspacio((e) => e.actual);
  return (
    <div className="espacio">
      {pestanas.map((p) => <Vista key={p.id} pestana={p} visible={p.id === actual} />)}
    </div>
  );
}

function Vista({ pestana, visible }: { pestana: Pestana; visible: boolean }) {
  const caja = useRef<HTMLDivElement>(null);
  const { paneles, divisores } = geometria(pestana.arbol);
  // Los paneles se pintan en plano y en orden estable: dividir o cerrar no vuelve a montar los demás.
  const ids = hojas(pestana.arbol).sort((a, b) => a - b);
  return (
    <div ref={caja} className={`vista${visible ? '' : ' escondida'}`} inert={!visible} id={`vista-${pestana.id}`} role="tabpanel" aria-labelledby={`pestana-${pestana.id}`}>
      {ids.map((id) => <Panel key={id} id={id} caja={paneles.get(id)!} activo={visible && pestana.activo === id} varios={ids.length > 1} />)}
      {divisores.map((d) => <Separador key={d.id} {...d} alMover={(r) => moverDivisor(pestana.id, d.id, r)} area={() => caja.current!.getBoundingClientRect()} />)}
    </div>
  );
}

function Separador({ dir, razon, caja, alMover, area }: Divisor & { alMover: (razon: number) => void; area: () => DOMRect }) {
  const { t } = useTranslation();
  const fila = dir === 'fila';
  const estilo = fila
    ? { left: `${(caja.x + caja.ancho * razon) * 100}%`, top: `${caja.y * 100}%`, height: `${caja.alto * 100}%` }
    : { top: `${(caja.y + caja.alto * razon) * 100}%`, left: `${caja.x * 100}%`, width: `${caja.ancho * 100}%` };
  return (
    <div
      className={`divisor ${dir}`} style={estilo} tabIndex={0} role="separator" aria-label={t('panel.divisor')}
      aria-orientation={fila ? 'vertical' : 'horizontal'} aria-valuemin={15} aria-valuemax={85} aria-valuenow={Math.round(razon * 100)}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const a = area();
        alMover(fila ? ((e.clientX - a.left) / a.width - caja.x) / caja.ancho : ((e.clientY - a.top) / a.height - caja.y) / caja.alto);
      }}
      onKeyDown={(e) => {
        const paso = e.key === (fila ? 'ArrowLeft' : 'ArrowUp') ? -0.04 : e.key === (fila ? 'ArrowRight' : 'ArrowDown') ? 0.04 : 0;
        if (paso) { e.preventDefault(); alMover(razon + paso); }
      }}
    />
  );
}
