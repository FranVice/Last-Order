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
  onStart: () => void;
  onToggleMute: () => void;
}) {
  const startRef = useAutoFocus<HTMLButtonElement>(!props.loading);
  return (
    <section className="menu title-screen" aria-label="Inicio">
      <div>
        <p className="kicker">Carretera de servicio · Km 14</p>
        <h1 className="logo">
          Last <span>Order</span>
        </h1>
      </div>
      <div className="menu-actions">
        <p className="hint">
          Toca a un infectado para disparar; a la cabeza hace más daño.
          <br />
          Mantén pulsada la barrera para cubrirte y recargar.
          <br />
          Entre oleadas, desliza hacia arriba para avanzar.
        </p>
        {props.loading ? (
          <div className="progress" role="progressbar" aria-label="Cargando" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(props.progress * 100)}>
            <div style={{ width: `${Math.round(props.progress * 100)}%` }} />
          </div>
        ) : null}
        <button ref={startRef} type="button" className="btn primary" onClick={props.onStart} disabled={props.loading}>
          {props.loading ? 'Cargando…' : 'Empezar'}
        </button>
        <div className="row">
          <span className="best-badge">{props.best > 0 ? `Mejor: ${props.best.toLocaleString('es-ES')}` : ' '}</span>
          <button type="button" className="icon-btn" onClick={props.onToggleMute} aria-label={props.muted ? 'Activar sonido' : 'Silenciar'} aria-pressed={props.muted}>
            <SoundIcon muted={props.muted} />
          </button>
        </div>
      </div>
    </section>
  );
}

export function PauseScreen(props: { muted: boolean; onResume: () => void; onRestart: () => void; onToggleMute: () => void }) {
  const ref = useAutoFocus<HTMLButtonElement>();
  return (
    <section className="menu dim" aria-label="Pausa">
      <div>
        <p className="kicker">Partida en pausa</p>
        <h2 className="logo" style={{ fontSize: '4em' }}>
          Pausa
        </h2>
      </div>
      <div className="menu-actions">
        <button ref={ref} type="button" className="btn primary" onClick={props.onResume}>
          Reanudar
        </button>
        <button type="button" className="btn" onClick={props.onRestart}>
          Reiniciar
        </button>
        <button type="button" className="btn" onClick={props.onToggleMute} aria-pressed={props.muted}>
          {props.muted ? 'Activar sonido' : 'Silenciar'}
        </button>
      </div>
    </section>
  );
}

export function GameOverScreen({ summary, onRestart }: { summary: RunSummary; onRestart: () => void }) {
  const ref = useAutoFocus<HTMLButtonElement>();
  const accuracy = summary.shots ? Math.round((summary.hits / summary.shots) * 100) : 0;
  return (
    <section className="menu over" aria-label="Fin de partida">
      <div>
        <p className="kicker">Fin de la partida</p>
        <h2 className="over-title">
          Has <span>caído</span>
        </h2>
        <dl className="stats">
          <div className="wide">
            <dt>Puntos {summary.newBest ? '· nuevo récord' : ''}</dt>
            <dd>{summary.score.toLocaleString('es-ES')}</dd>
          </div>
          <div>
            <dt>Oleada</dt>
            <dd>{summary.wave}</dd>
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
            <dt>Posición alcanzada</dt>
            <dd>{summary.reached} / 3</dd>
          </div>
          <div>
            <dt>Objetos esquivados o derribados</dt>
            <dd>{summary.blocked}</dd>
          </div>
        </dl>
      </div>
      <div className="menu-actions">
        <p className="hint">Mejor puntuación: {summary.best.toLocaleString('es-ES')}</p>
        <button ref={ref} type="button" className="btn primary" onClick={onRestart}>
          Reintentar
        </button>
      </div>
    </section>
  );
}
