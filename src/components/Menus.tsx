import { useEffect, useRef } from 'react';
import type { RunSummary } from '@/game/bridge';

function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" stroke="none" />
      {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12" />}
    </svg>
  );
}

/** Enfoca el botón principal al aparecer (teclado y lectores de pantalla). */
function useAutoFocus<T extends HTMLElement>(enabled = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (enabled) ref.current?.focus({ preventScroll: true });
  }, [enabled]);
  return ref;
}

export function TitleScreen(props: {
  loading: boolean;
  progress: number;
  best: number;
  muted: boolean;
  introSeen: boolean;
  onStart: () => void;
  onWatchIntro: () => void;
  onToggleMute: () => void;
}) {
  const startRef = useAutoFocus<HTMLButtonElement>(!props.loading);
  return (
    <section className="menu title-screen" aria-label="Inicio">
      <div>
        <p className="kicker">Misión 1 · Carretera de servicio</p>
        <h1 className="logo">
          Last <span>Order</span>
        </h1>
      </div>
      <div className="menu-actions">
        <p className="hint">
          Toca para disparar. Arma y recarga abajo a la izquierda; cuchillo abajo a la derecha.
          <br />
          Mantén la barrera para cubrirte.
        </p>
        {props.loading ? (
          <div className="progress" role="progressbar" aria-label="Cargando" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(props.progress * 100)}>
            <div style={{ width: `${Math.round(props.progress * 100)}%` }} />
          </div>
        ) : null}
        <button ref={startRef} type="button" className="btn primary" onClick={props.onStart} disabled={props.loading}>
          {props.loading ? 'Cargando…' : props.introSeen ? 'Empezar misión' : 'Empezar'}
        </button>
        <div className="row">
          <button type="button" className="small-link" onClick={props.onWatchIntro} disabled={props.loading}>
            ▶ Ver introducción
          </button>
          <span className="best-badge">{props.best > 0 ? `Mejor: ${props.best.toLocaleString('es-ES')}` : ''}</span>
          <button type="button" className="icon-btn" onClick={props.onToggleMute} aria-label={props.muted ? 'Activar sonido' : 'Silenciar'} aria-pressed={props.muted}>
            <SoundIcon muted={props.muted} />
          </button>
        </div>
      </div>
    </section>
  );
}

export function PauseScreen(props: { muted: boolean; onResume: () => void; onRestart: () => void; onMenu: () => void; onToggleMute: () => void }) {
  const ref = useAutoFocus<HTMLButtonElement>();
  return (
    <section className="menu dim" aria-label="Pausa">
      <div>
        <p className="kicker">Partida en pausa</p>
        <h2 className="logo" style={{ fontSize: '4em' }}>
          Pausa
        </h2>
        <p className="hint" style={{ textAlign: 'left', marginTop: '1.4em' }}>
          Escritorio: clic = disparar · Q = arma · R = recargar · F = cuchillo · Espacio = cubrirse · W = avanzar
        </p>
      </div>
      <div className="menu-actions">
        <button ref={ref} type="button" className="btn primary" onClick={props.onResume}>
          Reanudar
        </button>
        <button type="button" className="btn" onClick={props.onRestart}>
          Reiniciar misión
        </button>
        <div className="row">
          <button type="button" className="small-link" onClick={props.onMenu}>
            Menú principal
          </button>
          <button type="button" className="small-link" onClick={props.onToggleMute} aria-pressed={props.muted}>
            {props.muted ? 'Activar sonido' : 'Silenciar'}
          </button>
        </div>
      </div>
    </section>
  );
}

export function GameOverScreen({ summary, onRestart, onMenu, onEnterPatio }: { summary: RunSummary; onRestart: () => void; onMenu: () => void; onEnterPatio: () => void }) {
  const ref = useAutoFocus<HTMLButtonElement>();
  const accuracy = summary.shots ? Math.round((summary.hits / summary.shots) * 100) : 0;
  const won = summary.outcome === 'complete';
  const canEnterPatio = won && summary.missionId === 'm1';
  return (
    <section className={`menu over${won ? ' won' : ''}`} aria-label={won ? 'Misión completada' : 'Fin de partida'}>
      <div>
        <p className="kicker">{won ? summary.missionTitle : 'Fin de la partida'}</p>
        <h2 className="over-title">
          {won ? (
            <>
              Misión <span className="ok">completada</span>
            </>
          ) : (
            <>
              Has <span>caído</span>
            </>
          )}
        </h2>
        {won ? <p className="hint" style={{ textAlign: 'left', marginTop: '0.8em' }}>{summary.completeText}</p> : null}
        <dl className="stats">
          <div className="wide">
            <dt>Puntos {summary.newBest ? '· nuevo récord' : ''}</dt>
            <dd>{summary.score.toLocaleString('es-ES')}</dd>
          </div>
          <div>
            <dt>Oleada</dt>
            <dd>
              {summary.wave} / {summary.totalWaves}
            </dd>
          </div>
          <div>
            <dt>Abatidos</dt>
            <dd>{summary.kills}</dd>
          </div>
          <div>
            <dt>Precisión</dt>
            <dd>{accuracy}%</dd>
          </div>
          <div>
            <dt>A la cabeza</dt>
            <dd>{summary.headshots}</dd>
          </div>
          <div>
            <dt>Con cuchillo</dt>
            <dd>{summary.knifeKills}</dd>
          </div>
          {summary.missionId === 'm1' ? <div>
            <dt>Posición</dt>
            <dd>{summary.reached} / 3</dd>
          </div> : null}
        </dl>
      </div>
      <div className="menu-actions">
        <p className="hint">Mejor puntuación: {summary.best.toLocaleString('es-ES')}</p>
        {canEnterPatio ? <button ref={ref} type="button" className="btn primary" onClick={onEnterPatio}>
          Entrar al patio
        </button> : null}
        <button ref={canEnterPatio ? undefined : ref} type="button" className={canEnterPatio ? 'small-link' : 'btn primary'} onClick={onRestart}>
          {won ? 'Repetir misión' : 'Reintentar'}
        </button>
        <button type="button" className="small-link" onClick={onMenu}>
          Menú principal
        </button>
      </div>
    </section>
  );
}
