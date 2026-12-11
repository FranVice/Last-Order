'use client';

import { useEffect, useState } from 'react';
import type { DetourHud, MissionOffer, OnAir, RadioKind, RexHud, VegaMood } from '@/game/bridge';

/** 0.14 · Iconografía de Rex, la radio y las misiones (vectorial: nítida a cualquier tamaño). */
export function PawGlyph() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <ellipse cx="12" cy="16.2" rx="4.6" ry="4" fill="currentColor" />
      <ellipse cx="5.6" cy="10.6" rx="2.1" ry="2.6" transform="rotate(-18 5.6 10.6)" fill="currentColor" />
      <ellipse cx="9.4" cy="6.4" rx="2.1" ry="2.7" transform="rotate(-6 9.4 6.4)" fill="currentColor" />
      <ellipse cx="14.6" cy="6.4" rx="2.1" ry="2.7" transform="rotate(6 14.6 6.4)" fill="currentColor" />
      <ellipse cx="18.4" cy="10.6" rx="2.1" ry="2.6" transform="rotate(18 18.4 10.6)" fill="currentColor" />
    </svg>
  );
}

export function RadioGlyph({ kind }: { kind: RadioKind }) {
  switch (kind) {
    case 'alert':
      return (
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M12 3l10 18H2z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M12 9v6M12 17.5v.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'ammo':
      return (
        <svg viewBox="0 0 24 24" aria-hidden fill="currentColor">
          <path d="M5 9c0-3 1-5 2-6 1 1 2 3 2 6v11H5zM10 9c0-3 1-5 2-6 1 1 2 3 2 6v11h-4zM15 9c0-3 1-5 2-6 1 1 2 3 2 6v11h-4z" />
        </svg>
      );
    case 'zone':
      return (
        <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 21s-7-6.3-7-11a7 7 0 0 1 14 0c0 4.7-7 11-7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case 'sos':
    case 'mission':
      return (
        <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.5" />
          <path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" />
        </svg>
      );
    case 'lore':
      return (
        <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M6 3h9l4 4v14H6z" />
          <path d="M9 11h7M9 15h7" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 13v8M8 21h8" />
          <path d="M8.5 9.5a5 5 0 0 1 7 0M5.5 6.5a9 9 0 0 1 13 0" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" />
        </svg>
      );
  }
}

const MOOD_LABEL: Record<VegaMood, string> = { neutral: 'neutral', info: 'informa', alert: 'alerta', worried: 'preocupada', decided: 'decidida' };

function Portrait({ mood, talking }: { mood: VegaMood; talking: boolean }) {
  return (
    <span className={`vega-portrait${talking ? ' talking' : ''}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/assets/comun/vega/vega-${mood}.webp`} alt={`Comandante Vega (${MOOD_LABEL[mood]})`} width={96} height={96} decoding="async" />
      <i className="scan" aria-hidden />
    </span>
  );
}

/** Onda de transmisión animada (o quieta). */
function Wave({ live }: { live: boolean }) {
  return (
    <span className={`radio-wave${live ? ' live' : ''}`} aria-hidden>
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} style={{ animationDelay: `${(i * 97) % 420}ms` }} />
      ))}
    </span>
  );
}

/**
 * Ventana de radio de la Comandante Vega: discreta, arriba, debajo de la franja del HUD.
 * Subtítulos siempre (aunque el sonido esté quitado). No pausa nada ni recibe toques.
 */
export function RadioPanel({ msg }: { msg: OnAir | null }) {
  const [shown, setShown] = useState<OnAir | null>(msg);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    if (msg) {
      queueMicrotask(() => {
        setShown(msg);
        setLeaving(false);
      });
    } else {
      queueMicrotask(() => setLeaving(true));
      t = setTimeout(() => setShown(null), 260);
    }
    return () => clearTimeout(t);
  }, [msg]);
  if (!shown) return null;
  return (
    <div key={shown.id} className={`radio-panel kind-${shown.kind} prio-${shown.priority}${leaving ? ' leaving' : ''}`} role="status" aria-live={shown.priority >= 2 ? 'assertive' : 'polite'}>
      <Portrait mood={shown.mood} talking={!leaving} />
      <div className="radio-body">
        <div className="radio-head">
          <span className="radio-icon">
            <RadioGlyph kind={shown.kind} />
          </span>
          <b>Comandante Vega</b>
          <Wave live={!leaving} />
        </div>
        <p className="radio-text">{shown.text}</p>
      </div>
    </div>
  );
}

/** Oferta de misión: Vega espera respuesta. El combate está parado (momento seguro). */
export function MissionOfferCard({ offer, onAnswer }: { offer: MissionOffer; onAnswer: (accept: boolean) => void }) {
  return (
    <div className="mission-offer interactive" role="dialog" aria-modal="false" aria-labelledby={`mo-${offer.key}`}>
      <div className="mission-thumb">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={offer.thumb} alt="" width={400} height={188} decoding="async" />
        <span className="mission-tag">Misión opcional</span>
      </div>
      <div className="mission-radio">
        <Portrait mood={offer.mood} talking />
        <div className="radio-body">
          <div className="radio-head">
            <span className="radio-icon">
              <RadioGlyph kind="sos" />
            </span>
            <b id={`mo-${offer.key}`}>{offer.title}</b>
            <Wave live />
          </div>
          <p className="radio-text">{offer.text}</p>
        </div>
      </div>
      <div className="mission-actions">
        <button type="button" className="btn accept" onClick={() => onAnswer(true)} autoFocus>
          ✓ {offer.accept}
        </button>
        <button type="button" className="btn ghost decline" onClick={() => onAnswer(false)}>
          ✕ Continuar ruta
        </button>
      </div>
      {offer.ms > 0 ? <span key={offer.key} className="mission-timer" style={{ animationDuration: `${offer.ms}ms` }} aria-hidden /> : null}
    </div>
  );
}

/** Botón de huella: orden a Rex. Anillo de recuperación y marca de ataque automático. */
export function RexButton({ rex, onCommand }: { rex: RexHud; onCommand: () => void }) {
  const k = rex.cooldownTotal > 0 ? 1 - rex.cooldownLeft / rex.cooldownTotal : 1;
  const out = rex.state !== 'idle' && rex.state !== 'recovery';
  const cls = out ? ' active' : rex.ready ? (rex.hasTarget ? ' ready' : ' idle') : ' cooling';
  const secs = Math.ceil(rex.cooldownLeft / 1000);
  const label = out ? 'Rex está atacando' : rex.ready ? (rex.hasTarget ? 'Rex: atacar (H)' : 'Rex: sin objetivo al alcance') : `Rex se recupera: ${secs} segundos`;
  return (
    <button type="button" className={`rex-btn interactive${cls}`} onClick={onCommand} aria-label={label} title={label}>
      <svg className="rex-ring" viewBox="0 0 40 40" aria-hidden>
        <circle cx="20" cy="20" r="17" className="track" />
        <circle cx="20" cy="20" r="17" className="fill" style={{ strokeDashoffset: `${(1 - (out ? 1 : k)) * 106.8}` }} />
      </svg>
      <span className="rex-paw">
        <PawGlyph />
      </span>
      {!rex.ready && !out && secs > 0 ? <b className="rex-secs">{secs}</b> : null}
      {rex.auto ? (
        <span className="rex-auto" title="Ataque automático activado" aria-hidden>
          A
        </span>
      ) : null}
    </button>
  );
}

/** Objetivo del desvío en curso (arriba, junto al título). */
export function DetourBadge({ detour }: { detour: DetourHud }) {
  return (
    <div className="detour-badge" role="status">
      <span className="radio-icon">
        <RadioGlyph kind="mission" />
      </span>
      <span>
        <b>{detour.title}</b> · {detour.step}/{detour.steps}
        {detour.objective ? <em> · {detour.objective}</em> : null}
      </span>
    </div>
  );
}
