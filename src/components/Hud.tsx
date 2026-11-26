import type { GunId, HudState } from '@/game/bridge';

interface Props {
  hud: HudState | null;
  hitKey: number;
  muted: boolean;
  onPause: () => void;
  onAdvance: () => void;
  onKnife: () => void;
  onReload: () => void;
  onSwitch: () => void;
  waveBanner: { wave: number; total: number; key: number } | null;
  subtitle: { text: string; key: number } | null;
}

const LABEL: Record<GunId, string> = { pistol: 'Pistola', shotgun: 'Escopeta' };

function GunIcon({ gun }: { gun: GunId }) {
  return gun === 'pistol' ? (
    <svg viewBox="0 0 48 24" aria-hidden>
      <path d="M4 5h34l3 3v4H24l-2 3h-6l-2 7H6l3-9H4z" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 64 24" aria-hidden>
      <path d="M2 9h40l4-3h16v6H46l-6 3H22l-6 8H6l5-8H2z" fill="currentColor" />
    </svg>
  );
}

/**
 * Indicadores y controles de partida. El contenedor deja pasar los toques al
 * juego (pointer-events: none); solo los botones los capturan, así que pulsar
 * el HUD nunca dispara. Controles en la franja inferior, al alcance del pulgar:
 * arma y recarga a la izquierda, cuchillo a la derecha.
 */
export function Hud({ hud, hitKey, muted, onPause, onAdvance, onKnife, onReload, onSwitch, waveBanner, subtitle }: Props) {
  const hp = hud?.hp ?? 100;
  const max = hud?.maxHp ?? 100;
  const ratio = Math.max(0, hp / max);
  const gun: GunId = hud?.weapon ?? 'pistol';
  const ammo = hud?.ammo[gun] ?? { mag: 0, reserve: 0, magazine: 8 };
  const other: GunId = gun === 'pistol' ? 'shotgun' : 'pistol';
  const otherAmmo = hud?.ammo[other];
  const reloading = hud?.reloading;
  const knifeState = hud?.meleeThreat && hud.knifeInRange ? ' danger' : hud?.knifeInRange ? ' in-range' : '';

  return (
    <>
      <div className="hud-top">
        <div>
          <div className="hud-label">Oleada</div>
          <div className="hud-value">
            {hud?.wave || '—'}
            <span className="hud-of">/{hud?.totalWaves ?? 6}</span>
          </div>
        </div>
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
        <div className="hud-right">
          <div className="hud-label">
            Puntos{hud && hud.multiplier > 1 ? ` ×${hud.multiplier.toLocaleString('es-ES')}` : ''}
            {muted ? ' · sin sonido' : ''}
          </div>
          <div className="hud-value">{(hud?.score ?? 0).toLocaleString('es-ES')}</div>
        </div>
        <button type="button" className="icon-btn small interactive" onClick={onPause} aria-label="Pausa">
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="5" y="4" width="5" height="16" rx="1" fill="currentColor" />
            <rect x="14" y="4" width="5" height="16" rx="1" fill="currentColor" />
          </svg>
        </button>
      </div>

      <div className="position-tag" aria-label={`Posición ${(hud?.position ?? 0) + 1} de 3: ${hud?.positionName ?? ''}`}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={i <= (hud?.position ?? 0) ? 'done' : ''} />
        ))}
        <em>{hud?.positionName}</em>
      </div>

      {waveBanner ? (
        <div key={`wave-${waveBanner.key}`} className="wave-banner" aria-hidden>
          <small>{waveBanner.wave === 1 ? 'Junto a la caseta' : waveBanner.wave === waveBanner.total ? 'Última oleada' : 'Más movimiento en la niebla'}</small>
          <strong>Oleada {waveBanner.wave}</strong>
        </div>
      ) : null}

      {subtitle ? (
        <p key={`sub-${subtitle.key}`} className="subtitle" role="status">
          {subtitle.text}
        </p>
      ) : null}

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
        {hud?.covered ? (reloading ? 'Recargando…' : 'A cubierto') : 'Mantén la barrera para cubrirte'}
      </div>

      <div className="controls">
        <div className="controls-left">
          <button type="button" className="weapon-btn interactive" onClick={onSwitch} aria-label={`Arma: ${LABEL[gun]}. Cambiar a ${LABEL[other]}`}>
            <span className="weapon-icon">
              <GunIcon gun={gun} />
            </span>
            <span className="weapon-name">{LABEL[gun]}</span>
            <span className={`weapon-ammo${ammo.mag === 0 ? ' empty' : ''}`}>
              <b>{ammo.mag}</b>/{ammo.reserve}
            </span>
            {otherAmmo ? (
              <span className="weapon-other" aria-hidden>
                ⇄ {LABEL[other]} {otherAmmo.mag}/{otherAmmo.reserve}
              </span>
            ) : null}
            {reloading ? <span key={`r-${reloading.gun}-${reloading.ms}`} className="reload-bar" style={{ animationDuration: `${reloading.ms}ms` }} /> : null}
          </button>
          <button
            type="button"
            className={`icon-btn reload-btn interactive${reloading ? ' busy' : ''}`}
            onClick={onReload}
            disabled={!hud?.canReload}
            aria-label={reloading ? 'Recargando' : 'Recargar'}
          >
            <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M20 12a8 8 0 1 1-2.3-5.6" />
              <path d="M20 4v5h-5" />
            </svg>
          </button>
        </div>
        <button
          type="button"
          className={`knife-btn interactive${knifeState}${hud && !hud.knifeReady ? ' cooling' : ''}`}
          onClick={onKnife}
          aria-label={hud?.knifeInRange ? 'Cuchillo: infectado a tu alcance' : 'Cuchillo'}
        >
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M3 21l7-7 2 2-7 7zM11 13L20 3c1 3 0 7-3 10l-4 2z" fill="currentColor" />
          </svg>
          <span>Cuchillo</span>
        </button>
      </div>
    </>
  );
}
