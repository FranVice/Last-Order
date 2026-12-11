import type { AmmoType, GunId, HudState } from '@/game/bridge';
import { CoinGlyph, ItemGlyph } from './ShopIcons';
import { DetourBadge, RexButton } from './Companions';

interface Props {
  hud: HudState | null;
  hitKey: number;
  muted: boolean;
  onPause: () => void;
  onMelee: () => void;
  onSwapMelee: () => void;
  onReload: () => void;
  /** Mantener pulsado = a cubierto; soltar = asomarse. */
  onCover: (down: boolean) => void;
  onSwitch: () => void;
  onExit: () => void;
  onSkip: () => void;
  onShop: () => void;
  onGrenade: () => void;
  onAmmo: () => void;
  /** 0.14 · orden a Rex (botón de huella). */
  onRex: () => void;
  shopOpen: boolean;
  waveBanner: { title: string; sub: string; key: number } | null;
  stageCard: { title: string; text: string; index: number; total: number; key: number } | null;
  unlock: { title: string; text: string; key: number } | null;
  subtitle: { text: string; key: number } | null;
  hurtSource: { text: string; key: number } | null;
}

const LABEL: Record<GunId, string> = { pistol: 'Pistola', shotgun: 'Escopeta', rifle: 'Fusil', mg: 'Ametralladora' };
const AMMO_SHORT: Record<AmmoType, string> = { normal: 'Normal', hollow: 'P. hueca', explosive: 'Explosiva', piercing: 'Perforante' };

function GunIcon({ gun }: { gun: GunId }) {
  if (gun === 'mg') return (
    <svg viewBox="0 0 72 24" aria-hidden>
      <path d="M2 8h12l2-3h34l2 3h18v4H52l-3 2h-4l-2 4h5v3H36l3-7H26l-6 7h-7l4-7H2z" fill="currentColor" />
    </svg>
  );
  if (gun === 'rifle') return (
    <svg viewBox="0 0 64 24" aria-hidden>
      <path d="M2 8h10l2-3h30l2 3h16v4H46l-3 2h-5l-3 9h-7l2-9H24l-6 6h-6l3-6H2z" fill="currentColor" />
    </svg>
  );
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

function MeleeIcon({ axe }: { axe: boolean }) {
  return axe ? (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M4 22l9-12 2 1.5L6 23z" fill="currentColor" />
      <path d="M12 9c1-4 4-7 9-7-1 2-1 5 0 8-3-1-6-1-9-1z" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d="M3 21l7-7 2 2-7 7zM11 13L20 3c1 3 0 7-3 10l-4 2z" fill="currentColor" />
    </svg>
  );
}

/** Balas del cargador como casquillos: la capacidad (5 → 9) se ve de un vistazo. */
function Pips({ mag, magazine, special = 0 }: { mag: number; magazine: number; special?: number }) {
  if (magazine > 12) {
    // Munición especial: las próximas balas del cargador, en rojo al principio de la barra.
    const hot = Math.min(special, mag);
    return (
      <span className="pips-bar" aria-hidden>
        <span style={{ transform: `scaleX(${Math.max(0, mag / magazine)})` }} />
        {hot > 0 ? <span className="hot" style={{ transform: `scaleX(${hot / magazine})` }} /> : null}
      </span>
    );
  }
  return (
    <span className="pips" aria-hidden>
      {Array.from({ length: magazine }, (_, i) => (
        <i key={i} className={i < mag ? 'full' : ''} />
      ))}
    </span>
  );
}

/**
 * Indicadores y controles de partida. El contenedor deja pasar los toques al
 * juego (pointer-events: none); solo los botones los capturan, así que pulsar
 * el HUD nunca dispara. Controles en la franja inferior, al alcance del pulgar:
 * arma, cobertura y recarga a la izquierda; cuerpo a cuerpo a la derecha.
 * Un único aviso principal cada vez (abajo, lejos de donde se apunta). Sin mirilla:
 * se dispara tocando directamente al objetivo.
 * Durante una secuencia cinematográfica solo queda el botón «Saltar».
 */
export function Hud(p: Props) {
  const { hud, hitKey, muted } = p;
  const hp = hud?.hp ?? 100;
  const max = hud?.maxHp ?? 100;
  const ratio = Math.max(0, hp / max);
  const gun: GunId = hud?.weapon ?? 'pistol';
  const ammo = hud?.ammo[gun] ?? { mag: 0, reserve: 0, magazine: 5 };
  const other: GunId = hud?.nextWeapon ?? gun;
  const otherAmmo = other !== gun ? hud?.ammo[other] : null;
  const reloading = hud?.reloading;
  // Munición especial del fusil (kits de Armamento): cuántas balas especiales quedan.
  const specialOwned = hud ? Object.values(hud.special).reduce((n, v) => n + v, 0) : 0;
  const specialNow = hud && hud.ammoType !== 'normal' ? hud.special[hud.ammoType as Exclude<AmmoType, 'normal'>] : 0;
  const firstSpecial: AmmoType = hud ? ((Object.entries(hud.special).find(([, n]) => n > 0)?.[0] as AmmoType | undefined) ?? 'normal') : 'normal';
  const meleeState = hud?.meleeThreat ? ' danger' : hud?.meleeInRange ? ' in-range' : '';
  const prompt = hud?.prompt ?? null;
  const showThreat = !!hud?.threat && prompt !== 'cover' && prompt !== 'move';
  const boss = hud?.boss;
  const lanes = hud?.lanes ?? 1;

  // 0.13 · puesto de feria: el puesto dibuja su propia interfaz; aquí solo queda la pausa.
  if (hud?.bonus) {
    return (
      <div className="hud-top bonus-only">
        <button type="button" className="icon-btn small interactive" onClick={p.onPause} aria-label="Pausa">
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="5" y="4" width="5" height="16" rx="1" fill="currentColor" />
            <rect x="14" y="4" width="5" height="16" rx="1" fill="currentColor" />
          </svg>
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="hud-top">
        <div className="hud-stage">
          <div className="hud-label">{hud?.stageTitle ?? '—'}</div>
          <div className="hud-value small">
            {hud ? `${hud.stageIndex + 1}/${hud.stageCount}` : '—'}
            {hud && hud.globalWaves > 1 && !hud.finale ? <span className="hud-of"> · oleada {hud.globalWave}/{hud.globalWaves}</span> : null}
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
          <div className="hud-label">Puntos{muted ? ' · sin sonido' : ''}</div>
          <div className="hud-value">{(hud?.score ?? 0).toLocaleString('es-ES')}</div>
        </div>
        <button
          type="button"
          className={`shop-toggle interactive${p.shopOpen ? ' open' : ''}`}
          onClick={p.onShop}
          disabled={!hud?.shopReady && !p.shopOpen}
          aria-expanded={p.shopOpen}
          aria-label={`Armamento: ${hud?.coins ?? 0} monedas. Abre el menú y pausa el juego.`}
        >
          <span className="shop-coins">
            <CoinGlyph />
            <b>{hud?.coins ?? 0}</b>
            {hud?.coinGain ? (
              <em key={`cg-${hud.coinGain.id}`} className="coin-gain" aria-hidden>
                +{hud.coinGain.amount}
              </em>
            ) : null}
          </span>
          <span className="shop-word">Armamento ▾</span>
        </button>
        <button type="button" className="icon-btn small interactive" onClick={p.onPause} aria-label="Pausa">
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="5" y="4" width="5" height="16" rx="1" fill="currentColor" />
            <rect x="14" y="4" width="5" height="16" rx="1" fill="currentColor" />
          </svg>
        </button>
      </div>

      {boss ? (
        <div className={`boss-bar${boss.enraged ? ' enraged' : ''}`} role="meter" aria-label={`${boss.name}: vida`} aria-valuemin={0} aria-valuemax={boss.max} aria-valuenow={boss.hp}>
          <div className="boss-name">
            <span>{boss.name}</span>
            {boss.state === 'stunned' ? <i className="boss-state">Aturdido · ¡dispara!</i> : boss.state === 'retreat' ? <i className="boss-state calm">Retrocede · recarga</i> : null}
            <em>{boss.hp} / {boss.max}</em>
          </div>
          <div className="boss-track">
            <div key={`bh-${boss.hp}`} className="boss-fill" style={{ transform: `scaleX(${Math.max(0, boss.hp / boss.max)})` }} />
          </div>
        </div>
      ) : null}

      <div className="position-tag" hidden={!!hud?.cinematic} aria-label={`Cobertura: ${hud?.coverName ?? ''}`}>
        {lanes > 1 ? Array.from({ length: lanes }, (_, i) => <span key={i} className={i === hud?.lane ? 'done' : ''} />) : null}
        <em>{hud?.coverName}</em>
      </div>

      {p.stageCard ? (
        <div key={`stage-${p.stageCard.key}`} className="stage-card" aria-live="polite">
          <small>
            {p.stageCard.index + 1} / {p.stageCard.total}
          </small>
          <strong>{p.stageCard.title}</strong>
          <p>{p.stageCard.text}</p>
        </div>
      ) : null}

      {p.waveBanner && !p.stageCard ? (
        <div key={`wave-${p.waveBanner.key}`} className="wave-banner" aria-hidden>
          <small>{p.waveBanner.sub}</small>
          <strong>{p.waveBanner.title}</strong>
        </div>
      ) : null}

      {p.unlock ? (
        <div key={`unlock-${p.unlock.key}`} className="unlock-banner" role="status">
          <strong>{p.unlock.title}</strong>
          <span>{p.unlock.text}</span>
        </div>
      ) : null}

      {hud?.exitReady ? (
        <button type="button" className="exit-btn interactive" onClick={p.onExit}>
          {hud.finale ? 'Entrar en el almacén' : 'Salir de la misión'}
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : null}

      {showThreat ? (
        <div className={`threat${hud?.threat === 'move' ? ' move' : ''}`} role="alert">
          {hud?.threat === 'move' ? '¡Muévete!' : '¡Cúbrete!'}
        </div>
      ) : null}

      {hud?.detour ? <DetourBadge detour={hud.detour} /> : null}

      {p.hurtSource ? (
        <div key={`hs-${p.hurtSource.key}`} className="hurt-source" aria-live="assertive">
          {p.hurtSource.text}
        </div>
      ) : null}

      {p.subtitle ? (
        <p key={`sub-${p.subtitle.key}`} className="subtitle" role="status">
          {p.subtitle.text}
        </p>
      ) : null}

      {hud?.cinematic ? (
        <button type="button" className="cine-skip interactive" onClick={p.onSkip} aria-label="Saltar la secuencia">
          Saltar
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M5 5l7 7-7 7M13 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      ) : null}

      <div className="prompt-slot" hidden={!!hud?.cinematic}>
        {hud?.grenadeArmed ? (
          <div className="prompt grenade" role="status">
            Toca el suelo donde quieras lanzar la granada
          </div>
        ) : prompt === 'cover' ? (
          <div className="prompt cover" role="alert">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 11V5a2 2 0 1 1 4 0v5h1V7a2 2 0 1 1 4 0v8c0 4-3 7-7 7s-6-2-7-5l-2-5c-.4-1 .9-2 1.8-1.2L9 13z" fill="currentColor" />
            </svg>
            Mantén pulsado para cubrirte
          </div>
        ) : prompt === 'move' ? (
          <div className="prompt move" role="alert">
            <span aria-hidden>⟵</span> Desliza a otra posición <span aria-hidden>⟶</span>
          </div>
        ) : prompt === 'pickup' ? (
          <div className="prompt pickup" role="status">
            Toca el fusil para recogerlo
          </div>
        ) : prompt === 'reload' ? (
          <button type="button" className="prompt reload interactive" onClick={p.onReload}>
            <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
              <path d="M20 12a8 8 0 1 1-2.3-5.6" />
              <path d="M20 4v5h-5" />
            </svg>
            {ammo.mag === 0 ? 'Vacío · ' : ''}Pulsa para recargar
          </button>
        ) : hud?.covered ? (
          <div className="prompt quiet">{reloading ? 'Recargando a cubierto…' : 'A cubierto · suelta para asomarte'}</div>
        ) : null}
      </div>

      <div className="controls" hidden={!!hud?.cinematic}>
        <div className="controls-left">
          <button type="button" className="weapon-btn interactive" onClick={p.onSwitch} aria-label={`Arma: ${LABEL[gun]}, ${ammo.mag} de ${ammo.magazine} en el cargador, ${ammo.reserve} de reserva.${otherAmmo ? ` Cambiar a ${LABEL[other]}` : ''}`}>
            <span className="weapon-head">
              <span className="weapon-icon">
                <GunIcon gun={gun} />
              </span>
              <span className="weapon-name">
                {LABEL[gun]}
                {gun === 'pistol' && hud?.explosive ? <b className="mod hot">Explosiva</b> : null}
                {gun === 'pistol' && hud?.capacity ? <b className="mod">+Cargador</b> : null}
                {gun === 'rifle' && specialNow > 0 ? <b className="mod hot">{AMMO_SHORT[hud!.ammoType]}</b> : null}
              </span>
            </span>
            <span className={`weapon-ammo${ammo.mag === 0 ? ' empty' : ''}`}>
              <b>{ammo.mag}</b>
              <i>/{ammo.magazine}</i>
              <em>{ammo.reserve} reserva</em>
            </span>
            <Pips mag={ammo.mag} magazine={ammo.magazine} special={gun === 'rifle' ? specialNow : 0} />
            {otherAmmo ? (
              <span className="weapon-other" aria-hidden>
                ⇄ {LABEL[other]} {otherAmmo.mag}/{otherAmmo.reserve}
              </span>
            ) : null}
            {reloading ? <span key={`r-${reloading.id}`} className="reload-bar" style={{ animationDuration: `${reloading.ms}ms` }} /> : null}
          </button>
          {gun !== 'rifle' && hud && specialOwned > 0 ? (
            <span className="ammo-chip stowed" role="status">
              {AMMO_SHORT[hud.ammoType !== 'normal' ? hud.ammoType : firstSpecial]} <b>{hud.ammoType !== 'normal' ? hud.special[hud.ammoType as Exclude<AmmoType, 'normal'>] : hud.special[firstSpecial as Exclude<AmmoType, 'normal'>]}</b> · en el fusil
            </span>
          ) : null}
          {gun === 'rifle' && hud && specialOwned > 0 ? (
            <button type="button" className={`ammo-chip interactive${hud.ammoType !== 'normal' ? ' on' : ''}`} onClick={p.onAmmo} aria-label={`Munición del fusil: ${AMMO_SHORT[hud.ammoType]}. Cambiar.`}>
              {AMMO_SHORT[hud.ammoType]}
              {hud.ammoType !== 'normal' ? <b>{hud.special[hud.ammoType as Exclude<AmmoType, 'normal'>]}</b> : null}
              <span aria-hidden>⇄</span>
            </button>
          ) : null}
          <div className="cover-actions">
            <button
              type="button"
              className="icon-btn reload-btn cover-action cover-hold interactive"
              aria-pressed={!!hud?.covered}
              aria-label="Cubrirse (mantener pulsado)"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                p.onCover(true);
              }}
              onPointerUp={() => p.onCover(false)}
              onPointerCancel={() => p.onCover(false)}
              onLostPointerCapture={() => p.onCover(false)}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
                  e.preventDefault();
                  p.onCover(true);
                }
              }}
              onKeyUp={(e) => {
                if (e.key === 'Enter' || e.key === ' ') p.onCover(false);
              }}
              onBlur={() => p.onCover(false)}
              onContextMenu={(e) => e.preventDefault()}
            >
              {hud?.covered ? 'A cubierto' : 'Cubrirse'}
            </button>
            <button
              type="button"
              className={`icon-btn reload-btn cover-action interactive${reloading ? ' busy' : ''}${hud?.lowAmmo ? ' urge' : ''}`}
              onClick={p.onReload}
              disabled={!hud?.canReload}
              aria-label={reloading ? 'Recargando' : 'Recargar'}
            >
              <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M20 12a8 8 0 1 1-2.3-5.6" />
                <path d="M20 4v5h-5" />
              </svg>
              {reloading ? 'Recargando' : 'Recargar'}
            </button>
          </div>
        </div>
        <div className="controls-right">
          {hud?.rex ? <RexButton rex={hud.rex} onCommand={p.onRex} /> : null}
          {hud && (hud.grenades > 0 || hud.grenadeArmed) ? (
            <button
              type="button"
              className={`grenade-btn interactive${hud.grenadeArmed ? ' armed' : ''}`}
              onClick={p.onGrenade}
              aria-pressed={hud.grenadeArmed}
              aria-label={hud.grenadeArmed ? 'Cancelar la granada' : `Granada (${hud.grenades}): toca después el suelo donde lanzarla`}
            >
              <ItemGlyph icon="grenade" />
              <span>{hud.grenadeArmed ? 'Cancelar' : `Granada ×${hud.grenades}`}</span>
            </button>
          ) : null}
          {hud?.hasAxe ? (
            <button type="button" className="swap-btn interactive" onClick={p.onSwapMelee} aria-label={`Cambiar a ${hud.melee === 'axe' ? 'cuchillo' : 'hacha'}`}>
              ⇄ {hud.melee === 'axe' ? 'Cuchillo' : 'Hacha'}
            </button>
          ) : null}
          <button
            type="button"
            className={`knife-btn interactive${meleeState}${hud && !hud.meleeReady ? ' cooling' : ''}`}
            onClick={p.onMelee}
            aria-label={`${hud?.melee === 'axe' ? 'Hacha' : 'Cuchillo'}${hud?.meleeInRange ? ': infectado a tu alcance' : ''}`}
          >
            <MeleeIcon axe={hud?.melee === 'axe'} />
            <span>{hud?.melee === 'axe' ? 'Hacha' : 'Cuchillo'}</span>
          </button>
        </div>
      </div>
    </>
  );
}
