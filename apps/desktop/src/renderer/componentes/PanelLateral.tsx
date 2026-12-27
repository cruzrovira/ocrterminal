import type { NombrePanel } from '@ocr/contracts';
import { useRef, useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { usarAjustes } from '../estado/ajustes.ts';

const INICIAL: Record<NombrePanel, number> = { ajustes: 330, agente: 440, lado: 440 };
/** Ni el panel ni la terminal bajan de aquí al arrastrar. */
const MINIMO = 240, MINIMO_TERMINAL = 200;

/** Panel a la derecha cuyo ancho se cambia con el ratón o con las flechas, y se recuerda. Doble clic: ancho inicial. */
export function PanelLateral({ nombre, ...resto }: { nombre: NombrePanel } & ComponentProps<'aside'>) {
  const { t } = useTranslation();
  const caja = useRef<HTMLElement>(null), anchos = usarAjustes((a) => a.anchos);
  const [arrastre, setArrastre] = useState<number | null>(null);
  const ancho = arrastre ?? anchos[nombre] ?? INICIAL[nombre];
  const limitar = (n: number) => {
    const maximo = caja.current!.offsetWidth + document.querySelector<HTMLElement>('.espacio')!.offsetWidth - MINIMO_TERMINAL;
    return Math.round(Math.max(MINIMO, Math.min(maximo, n)));
  };
  const guardar = (n: number) => window.ocr.ajustes.guardar({ anchos: { ...usarAjustes.getState().anchos, [nombre]: n } });
  // Se guarda al soltar, no en cada movimiento.
  const soltar = () => { if (arrastre !== null) void guardar(arrastre).finally(() => setArrastre(null)); };
  return (
    <>
      <div
        className="tirador" role="separator" tabIndex={0} aria-label={t('panel.ancho')} title={t('panel.anchoAyuda')}
        aria-orientation="vertical" aria-valuemin={MINIMO} aria-valuemax={4000} aria-valuenow={ancho}
        onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setArrastre(limitar(caja.current!.getBoundingClientRect().right - e.clientX)); }}
        onLostPointerCapture={soltar}
        onDoubleClick={() => void guardar(INICIAL[nombre])}
        onKeyDown={(e) => {
          const paso = e.key === 'ArrowLeft' ? 24 : e.key === 'ArrowRight' ? -24 : 0;
          if (paso) { e.preventDefault(); void guardar(limitar(caja.current!.offsetWidth + paso)); }
        }}
      />
      <aside ref={caja} style={{ flex: `0 1 ${ancho}px`, minWidth: MINIMO }} {...resto} />
    </>
  );
}
