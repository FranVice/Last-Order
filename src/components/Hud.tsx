import type { HudState } from '@/game/bridge';

interface Props {
  hud: HudState | null;
  hitKey: number;
  muted: boolean;
  onPause: () => void;
  onAdvance: () => void;
  waveBanner: { wave: number; key: number } | null;
  subtitle: { text: string; key: number } | null;
}

/**
 * Indicadores de partida. El contenedor deja pasar los toques al juego
 * (pointer-events: none); solo el botón de pausa los captura, así que nunca
 * provoca un disparo.
 */
export function Hud({ hud, hitKey, muted, onPause, onAdvance, waveBanner, subtitle }: Props) {
  const hp = hud?.hp ?? 100;
  const max = hud?.maxHp ?? 100;
  const ratio = Math.max(0, hp / max);
  return (
    <>
      <div className="hud-top" aria-live="polite">
        <div>
          <div className="hud-label">Oleada</div>
          <div className="hud-value">{hud?.wave || '—'}</div>
        </div>
        <div className="hud-right">
          <div className="hud-label">
            Puntos{hud && hud.multiplier > 1 ? ` ×${hud.multiplier.toLocaleString('es-ES')}` : ''}
            {muted ? ' · sin sonido' : ''}
          </div>
          <div className="hud-value">{(hud?.score ?? 0).toLocaleString('es-ES')}</div>
        </div>
      </div>

      {waveBanner ? (
        <div key={`wave-${waveBanner.key}`} className="wave-banner" aria-hidden>
          <small>{waveBanner.wave === 1 ? 'Se acercan' : 'Más movimiento en la niebla'}</small>
          <strong>Oleada {waveBanner.wave}</strong>
        </div>
      ) : null}

      {subtitle ? (
        <p key={`sub-${subtitle.key}`} className="subtitle" role="status">
          {subtitle.text}
        </p>
      ) : null}

      <div className="position-tag" aria-label={`Posición ${(hud?.position ?? 0) + 1} de 3: ${hud?.positionName ?? ''}`}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={i <= (hud?.position ?? 0) ? 'done' : ''} />
        ))}
        <em>{hud?.positionName}</em>
      </div>

      {hud?.canAdvance ? (
        <button type="button" className="advance-btn interactive" onClick={onAdvance}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M5 15l7-7 7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Avanzar
          <small>o desliza hacia arriba desde la barrera</small>
        </button>
      ) : null}

      {hud?.moving ? <div className="moving-tag">Avanzando…</div> : null}

      {hud?.threat ? (
        <div className="threat" role="alert">
          ¡Cúbrete!
        </div>
      ) : null}

      <div className={`cover-hint${hud?.covered ? ' on' : ''}${hud?.coverHint || hud?.threat ? ' show' : ''}`} aria-hidden>
        {hud?.covered ? (hud.reloading ? 'Recargando…' : 'A cubierto') : 'Mantén la barrera para cubrirte'}
      </div>

      <div className="hud-bottom">
        <div key={`hp-${hitKey}`} className={`health${hitKey ? ' hit' : ''}`} role="meter" aria-label="Salud" aria-valuemin={0} aria-valuemax={max} aria-valuenow={hp}>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path
              d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.5 1.2 4.3 2.5h2c.8-1.3 2.2-2.5 4.3-2.5 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z"
              fill={ratio <= 0.3 ? 'var(--blood)' : 'var(--amber)'}
            />
          </svg>
          <div className="health-track">
            <div className={`health-fill${ratio <= 0.3 ? ' low' : ''}`} style={{ transform: `scaleX(${ratio})` }} />
          </div>
        </div>
        <div className={`ammo${hud && hud.ammo === 0 ? ' empty' : ''}`} role="meter" aria-label="Munición" aria-valuemin={0} aria-valuemax={hud?.magazine ?? 8} aria-valuenow={hud?.ammo ?? 8}>
          {hud?.reloading ? <div key="reload" className="reload-bar" /> : null}
          <div className="pips">
            {Array.from({ length: hud?.magazine ?? 8 }, (_, i) => (
              <span key={i} className={i < (hud?.ammo ?? 8) ? 'full' : ''} />
            ))}
          </div>
        </div>
        <button type="button" className="icon-btn interactive" onClick={onPause} aria-label="Pausa">
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="5" y="4" width="5" height="16" rx="1" fill="currentColor" />
            <rect x="14" y="4" width="5" height="16" rx="1" fill="currentColor" />
          </svg>
        </button>
      </div>
    </>
  );
}
