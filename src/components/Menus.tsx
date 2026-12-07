import { useEffect, useRef } from 'react';
import type { Difficulty, RunSummary } from '@/game/bridge';
import { DIFFICULTIES, DIFFICULTY_INFO } from '@/game/systems/economy';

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
  checkpoint: string | null;
  rifle: boolean;
  difficulty: Difficulty;
  /** Dificultad de la partida guardada (al continuar manda la suya). */
  checkpointDifficulty: Difficulty | null;
  onDifficulty: (d: Difficulty) => void;
  onContinue: () => void;
  onStart: () => void;
  onWatchIntro: () => void;
  onToggleMute: () => void;
}) {
  const startRef = useAutoFocus<HTMLButtonElement>(!props.loading);
  const canContinue = !!props.checkpoint && !props.loading;
  return (
    <section className="menu title-screen" aria-label="Inicio">
      <div>
        <p className="kicker">Misión 1 · De la carretera al pueblo</p>
        <h1 className="logo">
          Last <span>Order</span>
        </h1>
        <p className="version-tag">v0.13.0 · Fases 1 y 2 · Bonus Track</p>
      </div>
      <div className="menu-actions">
        <p className="hint">
          Toca para disparar · mantén pulsado para cubrirte · desliza a un lado para cambiar de cobertura.
          <br />
          Arma y recarga abajo a la izquierda; cuchillo y granada a la derecha. Monedas y Armamento arriba a la derecha.
        </p>
        {props.rifle ? <p className="unlock-tag">Arsenal: fusil de asalto desbloqueado</p> : null}
        {props.loading ? (
          <div className="progress" role="progressbar" aria-label="Cargando" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(props.progress * 100)}>
            <div style={{ width: `${Math.round(props.progress * 100)}%` }} />
          </div>
        ) : null}
        {canContinue ? (
          <button ref={startRef} type="button" className="btn primary" onClick={props.onContinue}>
            Continuar
            <small className="btn-sub">
              {props.checkpoint}
              {props.checkpointDifficulty === 'hard' ? ' · Difícil' : ''}
            </small>
          </button>
        ) : null}
        <div className="difficulty" role="radiogroup" aria-label="Dificultad de la partida nueva">
          {DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={props.difficulty === d}
              className={`diff-opt${props.difficulty === d ? ' on' : ''}`}
              onClick={() => props.onDifficulty(d)}
              disabled={props.loading}
            >
              <strong>{DIFFICULTY_INFO[d].label}</strong>
              <small>{DIFFICULTY_INFO[d].text}</small>
            </button>
          ))}
        </div>
        <button ref={canContinue ? undefined : startRef} type="button" className={canContinue ? 'btn' : 'btn primary'} onClick={props.onStart} disabled={props.loading}>
          {props.loading ? 'Cargando…' : canContinue ? 'Nueva partida' : props.introSeen ? 'Empezar misión' : 'Empezar'}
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

export function PauseScreen(props: { muted: boolean; checkpoint: string | null; onResume: () => void; onRestart: () => void; onMenu: () => void; onToggleMute: () => void }) {
  const ref = useAutoFocus<HTMLButtonElement>();
  return (
    <section className="menu dim" aria-label="Pausa">
      <div>
        <p className="kicker">Partida en pausa</p>
        <h2 className="logo" style={{ fontSize: '4em' }}>
          Pausa
        </h2>
        <p className="hint" style={{ textAlign: 'left', marginTop: '1.4em' }}>
          Móvil: toque = disparar · mantener = cubrirse · deslizar ← → = cambiar de cobertura.
          <br />
          Escritorio: clic = disparar · botón derecho / Espacio = cubrirse · A / D = cobertura · Q = arma · R = recargar · F = cuerpo a cuerpo · X = cuchillo/hacha · G = granada · C = munición del fusil · B = Armamento
        </p>
      </div>
      <div className="menu-actions">
        <button ref={ref} type="button" className="btn primary" onClick={props.onResume}>
          Reanudar
        </button>
        <button type="button" className="btn" onClick={props.onRestart}>
          {props.checkpoint ? 'Volver al punto de control' : 'Reiniciar misión'}
          {props.checkpoint ? <small className="btn-sub">{props.checkpoint}</small> : null}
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

export function GameOverScreen({ summary, onRetry, onRestart, onMenu }: { summary: RunSummary; onRetry: () => void; onRestart: () => void; onMenu: () => void }) {
  const ref = useAutoFocus<HTMLButtonElement>();
  const accuracy = summary.shots ? Math.round((summary.hits / summary.shots) * 100) : 0;
  const won = summary.outcome === 'complete';
  const retry = !won && !!summary.checkpoint;
  return (
    <section className={`menu over${won ? ' won' : ''}`} aria-label={won ? 'Misión completada' : 'Fin de partida'}>
      <div>
        <p className="kicker">{won ? summary.missionTitle : `Has caído en: ${summary.stageTitle}`}</p>
        <h2 className="over-title">
          {won ? (
            <>
              Fase <span className="ok">superada</span>
            </>
          ) : (
            <>
              Has <span>caído</span>
            </>
          )}
        </h2>
        {won ? <p className="hint" style={{ textAlign: 'left', marginTop: '0.8em' }}>{summary.completeText}</p> : null}
        {won && summary.rifleUnlocked ? <p className="unlock-tag">Fusil de asalto desbloqueado · guardado en tu arsenal</p> : null}
        <dl className="stats">
          <div className="wide">
            <dt>Puntos {summary.newBest ? '· nuevo récord' : ''}</dt>
            <dd>{summary.score.toLocaleString('es-ES')}</dd>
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
            <dt>Cuerpo a cuerpo</dt>
            <dd>{summary.meleeKills}</dd>
          </div>
          <div>
            <dt>Bloqueados</dt>
            <dd>{summary.blocked}</dd>
          </div>
          <div>
            <dt>Esquivados</dt>
            <dd>{summary.dodged}</dd>
          </div>
        </dl>
      </div>
      <div className="menu-actions">
        <p className="hint">Mejor puntuación: {summary.best.toLocaleString('es-ES')}</p>
        {retry ? (
          <button ref={ref} type="button" className="btn primary" onClick={onRetry}>
            Reintentar
            <small className="btn-sub">desde: {summary.checkpoint}</small>
          </button>
        ) : null}
        <button ref={retry ? undefined : ref} type="button" className={retry ? 'small-link' : 'btn primary'} onClick={onRestart}>
          {won ? 'Jugar de nuevo' : 'Empezar desde el principio'}
        </button>
        <button type="button" className="small-link" onClick={onMenu}>
          Menú principal
        </button>
      </div>
    </section>
  );
}
