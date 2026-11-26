import type { IntroFrame } from '@/game/bridge';

/**
 * Capa de interfaz de la introducción: subtítulos, progreso y «Saltar».
 * Deja pasar los toques al juego (avanzan fotograma) salvo en el botón.
 */
export function IntroOverlay({ frame, onSkip }: { frame: IntroFrame | null; onSkip: () => void }) {
  return (
    <section className="intro-ui" aria-label="Introducción">
      <button type="button" className="skip-btn interactive" onClick={onSkip}>
        Saltar intro
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M5 5l8 7-8 7zM13 5l8 7-8 7z" fill="currentColor" />
        </svg>
      </button>
      {frame ? (
        <>
          <p key={frame.index} className="intro-caption" role="status">
            {frame.speaker ? <span className="speaker">{frame.speaker}</span> : null}
            {frame.caption}
          </p>
          <div className="intro-progress" aria-hidden>
            {Array.from({ length: frame.total }, (_, i) => (
              <span key={i} className={i <= frame.index ? 'done' : ''} />
            ))}
            <em>Toca para continuar</em>
          </div>
        </>
      ) : null}
    </section>
  );
}
