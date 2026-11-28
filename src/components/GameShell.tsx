'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameController, HudState, IntroFrame, RunSummary } from '@/game/bridge';
import { Hud } from './Hud';
import { IntroOverlay } from './IntroOverlay';
import { TitleScreen, PauseScreen, GameOverScreen } from './Menus';

type Screen = 'loading' | 'title' | 'intro' | 'playing' | 'paused' | 'over';

const MUTE_KEY = 'lastorder.muted';
const BEST_KEY = 'lastorder.best';
const INTRO_KEY = 'lastorder.introSeen';

/** Instancia única: evita lienzos duplicados con StrictMode o recarga en caliente. */
let active: GameController | null = null;

export function GameShell() {
  const hostRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<GameController | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [progress, setProgress] = useState(0);
  const [hud, setHud] = useState<HudState | null>(null);
  const [waveBanner, setWaveBanner] = useState<{ wave: number; total: number; key: number } | null>(null);
  const [subtitle, setSubtitle] = useState<{ text: string; key: number } | null>(null);
  const [introFrame, setIntroFrame] = useState<IntroFrame | null>(null);
  const [hitKey, setHitKey] = useState(0);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [muted, setMuted] = useState(false);
  const [best, setBest] = useState(0);
  const [introSeen, setIntroSeen] = useState(false);
  const screenRef = useRef<Screen>('loading');
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  // Preferencias guardadas (solo en cliente).
  useEffect(() => {
    let m = false;
    let b = 0;
    let seen = false;
    try {
      m = localStorage.getItem(MUTE_KEY) === '1';
      b = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
      seen = localStorage.getItem(INTRO_KEY) === '1';
    } catch {
      /* sin almacenamiento */
    }
    queueMicrotask(() => {
      setMuted(m);
      setBest(b);
      setIntroSeen(seen);
    });
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let subtitleTimer: ReturnType<typeof setTimeout> | undefined;
    const offs: (() => void)[] = [];

    void import('@/game/createGame').then(({ createGame }) => {
      if (cancelled) return;
      active?.destroy();
      const ctrl = createGame(host);
      active = ctrl;
      ctrlRef.current = ctrl;
      try {
        ctrl.setMuted(localStorage.getItem(MUTE_KEY) === '1');
      } catch {
        /* sin almacenamiento */
      }
      const ev = ctrl.events;
      offs.push(
        ev.on('loadProgress', setProgress),
        ev.on('ready', () => setScreen((s) => (s === 'loading' ? 'title' : s))),
        ev.on('hud', setHud),
        ev.on('wave', ({ wave, total }) => setWaveBanner({ wave, total, key: Date.now() })),
        ev.on('hurt', () => setHitKey((k) => k + 1)),
        ev.on('intro', setIntroFrame),
        ev.on('introEnd', () => {
          // Completada o saltada: se entra en la misión (una sola vez, la carga Play).
          setIntroFrame(null);
          setScreen((s) => (s === 'intro' ? 'playing' : s));
          try {
            localStorage.setItem(INTRO_KEY, '1');
          } catch {
            /* sin almacenamiento */
          }
          setIntroSeen(true);
        }),
        ev.on('subtitle', (s) => {
          clearTimeout(subtitleTimer);
          if (!s) return setSubtitle(null);
          setSubtitle({ text: s.text, key: Date.now() });
          subtitleTimer = setTimeout(() => setSubtitle(null), s.ms);
        }),
        ev.on('gameOver', (sum) => {
          setSummary(sum);
          if (sum.missionId === 'm1') setBest(sum.best);
          setScreen('over');
        }),
      );
    });

    return () => {
      cancelled = true;
      clearTimeout(subtitleTimer);
      offs.forEach((off) => off());
      if (ctrlRef.current) {
        ctrlRef.current.destroy();
        if (active === ctrlRef.current) active = null;
        ctrlRef.current = null;
      }
    };
  }, []);

  const resetUi = useCallback(() => {
    setSummary(null);
    setSubtitle(null);
    setWaveBanner(null);
    setIntroFrame(null);
  }, []);

  /** Empezar desde el menú: la primera vez con introducción (saltable). */
  const start = useCallback(
    (withIntro: boolean) => {
      if (!ctrlRef.current) return;
      resetUi();
      setScreen(withIntro ? 'intro' : 'playing');
      ctrlRef.current.startMission({ intro: withIntro });
    },
    [resetUi],
  );

  const restart = useCallback(() => {
    if (!ctrlRef.current) return;
    resetUi();
    setScreen('playing');
    ctrlRef.current.restart();
  }, [resetUi]);

  const enterPatio = useCallback(() => {
    if (!ctrlRef.current) return;
    resetUi();
    setScreen('playing');
    ctrlRef.current.enterPatio();
  }, [resetUi]);

  const toMenu = useCallback(() => {
    if (!ctrlRef.current) return;
    resetUi();
    setHud(null);
    ctrlRef.current.toMenu();
    setScreen('title');
  }, [resetUi]);

  const pause = useCallback((paused: boolean) => {
    if (!ctrlRef.current) return;
    ctrlRef.current.setPaused(paused);
    setScreen(paused ? 'paused' : 'playing');
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      ctrlRef.current?.setMuted(next);
      try {
        localStorage.setItem(MUTE_KEY, next ? '1' : '0');
      } catch {
        /* sin almacenamiento */
      }
      return next;
    });
  }, []);

  // Pausa automática al cambiar de app o de pestaña; teclado en escritorio.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && screenRef.current === 'playing') pause(true);
    };
    const onKey = (e: KeyboardEvent) => {
      const s = screenRef.current;
      if (s === 'intro') {
        if (e.key === 'Escape') ctrlRef.current?.skipIntro();
        return;
      }
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (s === 'playing') pause(true);
        else if (s === 'paused') pause(false);
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      } else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
        // Los botones enfocados ya responden a Enter/Espacio por sí mismos.
        if (document.activeElement instanceof HTMLButtonElement) return;
        if (s === 'title') start(!introSeen);
        else if (s === 'over') restart();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKey);
    };
  }, [pause, restart, start, toggleMute, introSeen]);

  return (
    <main className="screen" onContextMenu={(e) => e.preventDefault()}>
      <div className="backdrop" aria-hidden />
      <div className="stage">
        <div ref={hostRef} className="canvas-host" aria-label="Last Order: área de juego" role="application" />
        <div className="overlay">
          {screen === 'playing' || screen === 'paused' ? (
            <Hud
              hud={hud}
              hitKey={hitKey}
              muted={muted}
              onPause={() => pause(true)}
              onAdvance={() => ctrlRef.current?.advance()}
              onKnife={() => ctrlRef.current?.knife()}
              onToggleCover={() => ctrlRef.current?.toggleCover()}
              onReload={() => ctrlRef.current?.reload()}
              onSwitch={() => ctrlRef.current?.switchWeapon()}
              waveBanner={waveBanner}
              subtitle={subtitle}
            />
          ) : null}
          {screen === 'intro' ? <IntroOverlay frame={introFrame} onSkip={() => ctrlRef.current?.skipIntro()} /> : null}
          {screen === 'loading' || screen === 'title' ? (
            <TitleScreen
              loading={screen === 'loading'}
              progress={progress}
              best={best}
              muted={muted}
              introSeen={introSeen}
              onStart={() => start(!introSeen)}
              onWatchIntro={() => start(true)}
              onToggleMute={toggleMute}
            />
          ) : null}
          {screen === 'paused' ? <PauseScreen muted={muted} onResume={() => pause(false)} onRestart={restart} onMenu={toMenu} onToggleMute={toggleMute} /> : null}
          {screen === 'over' && summary ? <GameOverScreen summary={summary} onRestart={restart} onMenu={toMenu} onEnterPatio={enterPatio} /> : null}
        </div>
      </div>
    </main>
  );
}
