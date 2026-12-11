'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Difficulty, GameController, HudState, IntroFrame, MissionOffer, OnAir, RunSummary, ShopResult, ShopState } from '@/game/bridge';
import { MissionOfferCard, RadioPanel } from './Companions';
import type { Settings } from './Menus';
import { ShopPanel } from './ShopPanel';
import { Hud } from './Hud';
import { IntroOverlay } from './IntroOverlay';
import { TitleScreen, PauseScreen, GameOverScreen } from './Menus';
import { loadSave } from '@/game/systems/save';

type Screen = 'loading' | 'title' | 'intro' | 'playing' | 'paused' | 'over';

const MUTE_KEY = 'lastorder.muted';
const BEST_KEY = 'lastorder.best';
const INTRO_KEY = 'lastorder.introSeen';
const DIFF_KEY = 'lastorder.difficulty';
const SETTINGS_KEY = 'lastorder.settings';
const DEFAULT_SETTINGS: Settings = { rexAuto: true, radioSound: true, textSize: 'normal', contrast: false };

function readSettings(): Settings {
  // En las pruebas automatizadas (?debug=1) Rex no sale solo salvo con &rex=1: los recorridos
  // anteriores a la 0.14 cuentan bajas exactas.
  const q = new URLSearchParams(window.location.search);
  const autoDefault = !q.has('debug') || q.has('rex');
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
    return {
      rexAuto: raw.rexAuto ?? autoDefault,
      radioSound: raw.radioSound ?? DEFAULT_SETTINGS.radioSound,
      textSize: raw.textSize === 'large' ? 'large' : 'normal',
      contrast: !!raw.contrast,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, rexAuto: autoDefault };
  }
}

/** Instancia única: evita lienzos duplicados con StrictMode o recarga en caliente. */
let active: GameController | null = null;

export function GameShell() {
  const hostRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<GameController | null>(null);
  const [screen, setScreen] = useState<Screen>('loading');
  const [progress, setProgress] = useState(0);
  const [hud, setHud] = useState<HudState | null>(null);
  const [waveBanner, setWaveBanner] = useState<{ title: string; sub: string; key: number } | null>(null);
  const [stageCard, setStageCard] = useState<{ title: string; text: string; index: number; total: number; key: number } | null>(null);
  const [unlock, setUnlock] = useState<{ title: string; text: string; key: number } | null>(null);
  const [hurtSource, setHurtSource] = useState<{ text: string; key: number } | null>(null);
  const [saveInfo, setSaveInfo] = useState<{ checkpoint: string | null; rifle: boolean; difficulty: Difficulty | null }>({ checkpoint: null, rifle: false, difficulty: null });
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [shopOpen, setShopOpen] = useState(false);
  const [shopState, setShopState] = useState<ShopState | null>(null);
  const [shopResult, setShopResult] = useState<(ShopResult & { key: number }) | null>(null);
  const buyNonce = useRef(0);
  const sellNonce = useRef(0);
  const ammoNonce = useRef(0);
  const shopOpenRef = useRef(false);
  const [subtitle, setSubtitle] = useState<{ text: string; key: number } | null>(null);
  const [introFrame, setIntroFrame] = useState<IntroFrame | null>(null);
  const [hitKey, setHitKey] = useState(0);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [muted, setMuted] = useState(false);
  const [best, setBest] = useState(0);
  const [introSeen, setIntroSeen] = useState(false);
  const [radio, setRadio] = useState<OnAir | null>(null);
  const [offer, setOffer] = useState<MissionOffer | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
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
    const sv = loadSave();
    const st = readSettings();
    settingsRef.current = st;
    queueMicrotask(() => {
      setSettings(st);
      setMuted(m);
      setBest(b);
      setIntroSeen(seen);
      setSaveInfo({ checkpoint: sv.checkpoint?.label ?? null, rifle: sv.unlocks.rifle, difficulty: sv.checkpoint?.difficulty ?? null });
      try {
        if (localStorage.getItem(DIFF_KEY) === 'hard') setDifficulty('hard');
      } catch {
        /* sin almacenamiento */
      }
    });
  }, []);
  useEffect(() => {
    shopOpenRef.current = shopOpen;
  }, [shopOpen]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let subtitleTimer: ReturnType<typeof setTimeout> | undefined;
    let stageTimer: ReturnType<typeof setTimeout> | undefined;
    let unlockTimer: ReturnType<typeof setTimeout> | undefined;
    let hurtTimer: ReturnType<typeof setTimeout> | undefined;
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
      const st = readSettings();
      ctrl.setRexAuto(st.rexAuto);
      ctrl.setRadioSound(st.radioSound);
      const ev = ctrl.events;
      offs.push(
        ev.on('loadProgress', setProgress),
        ev.on('ready', () => setScreen((s) => (s === 'loading' ? 'title' : s))),
        ev.on('hud', setHud),
        ev.on('wave', ({ title, sub }) => setWaveBanner({ title, sub, key: Date.now() })),
        ev.on('stage', (st) => {
          clearTimeout(stageTimer);
          setStageCard({ ...st, key: Date.now() });
          stageTimer = setTimeout(() => setStageCard(null), 2600);
        }),
        ev.on('unlock', (u) => {
          clearTimeout(unlockTimer);
          setUnlock({ ...u, key: Date.now() });
          unlockTimer = setTimeout(() => setUnlock(null), 3400);
        }),
        ev.on('hurt', ({ damage, source }) => {
          setHitKey((k) => k + 1);
          clearTimeout(hurtTimer);
          setHurtSource({ text: `−${Math.round(damage)} · ${source}`, key: Date.now() });
          hurtTimer = setTimeout(() => setHurtSource(null), 1200);
        }),
        ev.on('intro', setIntroFrame),
        ev.on('radio', setRadio),
        ev.on('missionOffer', setOffer),
        ev.on('shop', setShopState),
        ev.on('shopResult', (r) => setShopResult({ ...r, key: Date.now() })),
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
          setBest(sum.best);
          const sv = loadSave();
          setSaveInfo({ checkpoint: sv.checkpoint?.label ?? null, rifle: sv.unlocks.rifle, difficulty: sv.checkpoint?.difficulty ?? null });
          setShopOpen(false);
          setScreen('over');
        }),
      );
    });

    return () => {
      cancelled = true;
      clearTimeout(subtitleTimer);
      clearTimeout(stageTimer);
      clearTimeout(unlockTimer);
      clearTimeout(hurtTimer);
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
    setStageCard(null);
    setUnlock(null);
    setHurtSource(null);
    setIntroFrame(null);
    setShopOpen(false);
    setShopResult(null);
    setRadio(null);
    setOffer(null);
  }, []);

  const refreshSave = useCallback(() => {
    const sv = loadSave();
    setSaveInfo({ checkpoint: sv.checkpoint?.label ?? null, rifle: sv.unlocks.rifle, difficulty: sv.checkpoint?.difficulty ?? null });
  }, []);

  /** Empezar desde el menú: la primera vez con introducción (saltable). */
  const start = useCallback(
    (withIntro: boolean) => {
      if (!ctrlRef.current) return;
      resetUi();
      setScreen(withIntro ? 'intro' : 'playing');
      ctrlRef.current.startMission({ intro: withIntro, difficulty });
    },
    [resetUi, difficulty],
  );

  const chooseDifficulty = useCallback((d: Difficulty) => {
    setDifficulty(d);
    try {
      localStorage.setItem(DIFF_KEY, d);
    } catch {
      /* sin almacenamiento */
    }
  }, []);

  /** Armamento: desplegable que pausa el juego mientras está abierto. */
  const toggleShop = useCallback((open?: boolean) => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    const next = open ?? !shopOpenRef.current;
    if (next === shopOpenRef.current) return;
    ctrl.setShopOpen(next);
    setShopResult(null);
    setShopOpen(next);
  }, []);

  const buy = useCallback((id: Parameters<GameController['buy']>[0]) => {
    buyNonce.current += 1;
    ctrlRef.current?.buy(id, buyNonce.current);
  }, []);

  /** Continuar desde el punto de control guardado. */
  const resume = useCallback(() => {
    if (!ctrlRef.current) return;
    resetUi();
    setScreen('playing');
    ctrlRef.current.startMission({ intro: false, continue: true });
  }, [resetUi]);

  const restart = useCallback((fromCheckpoint = false) => {
    if (!ctrlRef.current) return;
    resetUi();
    setScreen('playing');
    ctrlRef.current.restart(fromCheckpoint);
  }, [resetUi]);

  const toMenu = useCallback(() => {
    if (!ctrlRef.current) return;
    resetUi();
    setHud(null);
    ctrlRef.current.toMenu();
    refreshSave();
    setScreen('title');
  }, [resetUi, refreshSave]);

  const pause = useCallback((paused: boolean) => {
    if (!ctrlRef.current) return;
    if (paused && shopOpenRef.current) {
      // La pausa del sistema (cambio de app) con Armamento abierto: el panel ya pausa.
      return;
    }
    ctrlRef.current.setPaused(paused);
    setScreen(paused ? 'paused' : 'playing');
  }, []);

  const changeSettings = useCallback((next: Settings) => {
    settingsRef.current = next;
    setSettings(next);
    ctrlRef.current?.setRexAuto(next.rexAuto);
    ctrlRef.current?.setRadioSound(next.radioSound);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      /* sin almacenamiento */
    }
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
      if ((e.key === 'b' || e.key === 'B') && s === 'playing') {
        toggleShop();
        return;
      }
      if (shopOpenRef.current) {
        if (e.key === 'Escape') toggleShop(false);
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
        else if (s === 'over') restart(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKey);
    };
  }, [pause, restart, start, toggleMute, introSeen, toggleShop]);

  return (
    <main className="screen" onContextMenu={(e) => e.preventDefault()}>
      <div className="backdrop" aria-hidden style={hud?.backdrop ? { backgroundImage: `url("${hud.backdrop}")` } : undefined} />
      <div className="stage">
        <div ref={hostRef} className="canvas-host" aria-label="Last Order: área de juego" role="application" />
        <div className={`overlay${settings.textSize === 'large' ? ' text-large' : ''}${settings.contrast ? ' contrast' : ''}`}>
          {screen === 'playing' || screen === 'paused' ? (
            <Hud
              hud={hud}
              hitKey={hitKey}
              muted={muted}
              onPause={() => pause(true)}
              onMelee={() => ctrlRef.current?.melee()}
              onSwapMelee={() => ctrlRef.current?.swapMelee()}
              onCover={(down) => ctrlRef.current?.coverButton(down)}
              onReload={() => ctrlRef.current?.reload()}
              onSwitch={() => ctrlRef.current?.switchWeapon()}
              onExit={() => ctrlRef.current?.exitMission()}
              onSkip={() => ctrlRef.current?.skipCinematic()}
              onShop={() => toggleShop()}
              onGrenade={() => ctrlRef.current?.grenade()}
              onAmmo={() => ctrlRef.current?.selectAmmo()}
              onRex={() => ctrlRef.current?.rexCommand()}
              shopOpen={shopOpen}
              waveBanner={waveBanner}
              stageCard={stageCard}
              unlock={unlock}
              subtitle={subtitle}
              hurtSource={hurtSource}
            />
          ) : null}
          {screen === 'playing' || screen === 'paused' ? <RadioPanel msg={hud?.bonus ? null : radio} /> : null}
          {offer && screen === 'playing' ? (
            <MissionOfferCard
              offer={offer}
              onAnswer={(accept) => {
                setOffer(null);
                ctrlRef.current?.answerMission(accept);
              }}
            />
          ) : null}
          {shopOpen && screen === 'playing' ? (
            <ShopPanel
              state={shopState}
              result={shopResult}
              onClose={() => toggleShop(false)}
              onBuy={buy}
              onEquip={(mod, on) => ctrlRef.current?.equipMod(mod, on)}
              onBuyAmmo={(id, n) => {
                ammoNonce.current += 1;
                ctrlRef.current?.buyAmmo(id, n, ammoNonce.current);
              }}
              onSell={(kind, n) => {
                sellNonce.current += 1;
                ctrlRef.current?.sell(kind, n, sellNonce.current);
              }}
              onAmmo={(k) => ctrlRef.current?.selectAmmo(k)}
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
              checkpoint={saveInfo.checkpoint}
              rifle={saveInfo.rifle}
              difficulty={difficulty}
              checkpointDifficulty={saveInfo.difficulty}
              onDifficulty={chooseDifficulty}
              onContinue={resume}
              onStart={() => start(!introSeen)}
              onWatchIntro={() => start(true)}
              onToggleMute={toggleMute}
            />
          ) : null}
          {screen === 'paused' ? <PauseScreen muted={muted} settings={settings} onSettings={changeSettings} onAbandon={hud?.detour ? () => { pause(false); ctrlRef.current?.abandonMission(); } : undefined} onResume={() => pause(false)} onRestart={() => restart(!!saveInfo.checkpoint)} onMenu={toMenu} onToggleMute={toggleMute} checkpoint={saveInfo.checkpoint} /> : null}
          {screen === 'over' && summary ? <GameOverScreen summary={summary} onRetry={() => restart(true)} onRestart={() => restart(false)} onMenu={toMenu} /> : null}
        </div>
      </div>
    </main>
  );
}
