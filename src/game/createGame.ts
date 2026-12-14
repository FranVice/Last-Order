import type { SequenceId } from './data/sequences';
import * as Phaser from 'phaser';
import { GAME_CONFIG, type InfectedKind } from './config';
import { Emitter, type GameController, type GameEvents } from './bridge';
import { Sfx } from './audio/Sfx';
import { BootScene } from './scenes/BootScene';
import { PlayScene } from './scenes/PlayScene';
import { IntroScene } from './scenes/IntroScene';
import { CarnivalScene } from './scenes/CarnivalScene';
import { loadSave } from './systems/save';
import type { StageId } from './mission';

/**
 * Crea la instancia de Phaser dentro de `parent` y devuelve el controlador que
 * usa la interfaz web. `destroy()` libera el lienzo, el contexto WebGL, el
 * audio y todos los oyentes.
 */
export function createGame(parent: HTMLElement): GameController {
  const events = new Emitter<GameEvents>();
  const sfx = new Sfx();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: GAME_CONFIG.width,
    height: GAME_CONFIG.height,
    backgroundColor: '#0b0d10',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: { activePointers: 2 },
    // El audio va por Web Audio propio (Sfx): se desactiva el de Phaser.
    audio: { noAudio: true },
    render: { antialias: true, powerPreference: 'high-performance' },
    fps: { target: 60, smoothStep: true },
    banner: false,
    // La intro va después de Play: se dibuja encima y Play espera debajo con el mismo encuadre.
    // El puesto de feria (Bonus Track) se dibuja encima de Play, que queda en pausa de combate.
    scene: [BootScene, PlayScene, CarnivalScene, IntroScene],
    callbacks: {
      preBoot: (g) => {
        g.registry.set('events', events);
        g.registry.set('sfx', sfx);
      },
      postBoot: () => {
        // Aviso de listo cuando la escena de juego ha arrancado por primera vez.
        game.scene.getScene('Play')?.events.once(Phaser.Scenes.Events.CREATE, () => events.emit('ready'));
      },
    },
  });

  // 0.14 · el contenedor puede cambiar de tamaño sin que cambie la ventana (barra del navegador
  // móvil, rotación, panel lateral): se recalcula el escalado y, con él, la entrada.
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    let raf = 0;
    ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => game.scale?.refresh());
    });
    ro.observe(parent);
  }

  const play = () => game.scene.getScene('Play') as PlayScene | null;
  const intro = () => game.scene.getScene('Intro') as IntroScene | null;
  const introRunning = () => game.scene.isActive('Intro');
  let destroyed = false;
  /** La misión arrancará cuando la intro termine o se salte (una sola vez). */
  let beginAfterIntro = false;
  events.on('introEnd', () => {
    if (!beginAfterIntro) return;
    beginAfterIntro = false;
    game.events.emit('lo:begin');
  });
  const stopIntro = () => {
    beginAfterIntro = false;
    if (introRunning()) game.scene.stop('Intro');
    sfx.stopIntro();
  };

  const controller: GameController = {
    events,
    startMission({ intro: withIntro, continue: resume, difficulty }) {
      sfx.unlock();
      sfx.resume();
      if (introRunning()) return;
      // La dificultad elegida vale para la partida nueva (la del punto de control manda al continuar).
      if (difficulty) game.registry.set('difficulty', difficulty);
      const cp = resume ? loadSave().checkpoint : null;
      if (cp) {
        play()?.scene.restart({ autostart: true, checkpoint: cp });
        return;
      }
      if (withIntro) {
        beginAfterIntro = true;
        game.scene.start('Intro');
      } else game.events.emit('lo:begin');
    },
    skipIntro() {
      if (introRunning()) intro()?.finish();
    },
    restart(fromCheckpoint = false) {
      sfx.unlock();
      stopIntro();
      const scene = play();
      if (!scene) return;
      sfx.resume();
      const cp = fromCheckpoint ? loadSave().checkpoint : null;
      scene.scene.restart({ autostart: true, checkpoint: cp });
    },
    toMenu() {
      stopIntro();
      sfx.resume();
      play()?.scene.restart({ autostart: false });
    },
    melee() {
      play()?.melee();
    },
    swapMelee() {
      play()?.swapMelee();
    },
    reload() {
      play()?.reload();
    },
    coverButton(down: boolean) {
      play()?.coverButton(down);
    },
    switchWeapon() {
      play()?.switchWeapon();
    },
    shiftLane(dir) {
      play()?.shiftLane(dir);
    },
    skipCinematic() {
      play()?.skipCinematic();
    },
    exitMission() {
      play()?.exitMission();
    },
    setPaused(paused) {
      play()?.setPaused(paused);
      if (paused) sfx.suspend();
      else sfx.resume();
    },
    setMuted(muted) {
      sfx.setMuted(muted);
    },
    setShopOpen(open) {
      const scene = play();
      if (!scene) return;
      if (!scene.setShopOpen(open) && open) return;
      scene.setPaused(open);
      if (open) sfx.suspend();
      else sfx.resume();
    },
    buy(id, nonce) {
      play()?.buy(id, nonce);
    },
    equipMod(mod, on) {
      play()?.equipMod(mod, on);
    },
    buyAmmo(id, n, nonce) {
      play()?.buyAmmo(id, n, nonce);
    },
    sell(kind, n, nonce) {
      play()?.sell(kind, n, nonce);
    },
    selectAmmo(kind) {
      play()?.selectAmmo(kind);
    },
    grenade() {
      play()?.grenade();
    },
    rexCommand() {
      play()?.rexCommand();
    },
    setRexAuto(on) {
      game.registry.set('rexAuto', on);
      play()?.setRexAuto(on);
    },
    setRadioSound(on) {
      sfx.radioSound = on;
    },
    abandonMission() {
      play()?.abandonMission();
    },
    answerMission(accept) {
      play()?.answerMission(accept);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      ro?.disconnect();
      ro = null;
      events.clear();
      sfx.dispose();
      game.destroy(true);
      if (typeof window !== 'undefined') delete (window as DebugWindow).__lastOrder;
    },
  };

  // Gancho de depuración solo con ?debug=1: lo usan las pruebas automatizadas.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug')) {
    (window as DebugWindow).__lastOrder = {
      stats: () => play()?.stats() ?? null,
      targets: () => play()?.targets() ?? [],
      listeners: () => events.listenerCount(),
      damage: (n: number) => play()?.debugDamage(n),
      spawn: (kind: InfectedKind, distance: number, lane = 0, elite = false) => play()?.debugSpawn(kind, distance, lane, elite),
      projectiles: () => play()?.projectilesInfo() ?? [],
      clearWave: () => play()?.debugClearWave(),
      holdWaves: (hold = true) => play()?.debugHoldWaves(hold),
      ammo: (mag: number, reserve: number) => play()?.debugAmmo(mag, reserve),
      stage: (id: StageId, wave = 0) => play()?.debugStage(id, wave),
      sequence: (id: SequenceId) => play()?.debugSequence(id),
      skip: () => play()?.skipCinematic(),
      hp: (n: number) => play()?.debugHp(n),
      bossHp: (n: number) => play()?.debugBossHp(n),
      coins: (n: number) => play()?.debugCoins(n),
      bonus: (slot: string) => play()?.debugBonus(slot as never),
      bonusSeed: (seed: number) => game.registry.set('bonusSeed', seed),
      carnival: () => (game.scene.isActive('Carnival') ? (game.scene.getScene('Carnival') as CarnivalScene).debugState() : null),
      carnivalShoot: (x: number, y: number) => (game.scene.getScene('Carnival') as CarnivalScene | null)?.shoot(x, y),
      carnivalFreeze: (freeze = true) => (game.scene.getScene('Carnival') as CarnivalScene | null)?.debugFreeze(freeze),
      carnivalClose: () => (game.scene.getScene('Carnival') as CarnivalScene | null)?.close(),
      save: () => loadSave(),
      cover: (down: boolean) => play()?.coverButton(down),
      killOthers: () => play()?.debugKillOthers(),
      rex: () => play()?.debugRex() ?? null,
      rexReady: () => play()?.debugRexReady(),
      radio: () => play()?.debugRadio() ?? null,
      offer: (id: string) => play()?.debugOffer(id as never),
      detour: () => play()?.debugDetour() ?? null,
      objectives: () => play()?.debugObjectives() ?? [],
      collectObjectives: () => play()?.debugCollectObjectives(),
      allies: () => play()?.debugAllies() ?? [],
      enemies: () => play()?.debugEnemies() ?? [],
      escort: (o: { arrive?: boolean; hp?: number; near?: number }) => play()?.debugEscort(o),
      spawnNow: () => play()?.debugSpawnNow(),
      intro: () => ({ running: introRunning(), frame: intro()?.frameIndex ?? -1, audio: sfx.introActive }),
      gameEventListeners: () => game.events.listenerCount('lo:begin'),
      instances: () => document.querySelectorAll('canvas').length,
      /** Convierte coordenadas del lienzo en coordenadas de la página. */
      toPage: (x: number, y: number) => {
        const r = game.canvas.getBoundingClientRect();
        return { x: r.left + (x / GAME_CONFIG.width) * r.width, y: r.top + (y / GAME_CONFIG.height) * r.height };
      },
    };
  }

  return controller;
}

type DebugWindow = Window & { __lastOrder?: Record<string, unknown> };
