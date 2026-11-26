import * as Phaser from 'phaser';
import { GAME_CONFIG } from './config';
import { Emitter, type GameController, type GameEvents } from './bridge';
import { Sfx } from './audio/Sfx';
import { BootScene } from './scenes/BootScene';
import { PlayScene } from './scenes/PlayScene';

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
    scene: [BootScene, PlayScene],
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

  const play = () => game.scene.getScene('Play') as PlayScene | null;
  let destroyed = false;

  const controller: GameController = {
    events,
    start() {
      sfx.unlock();
      game.events.emit('lo:begin');
    },
    restart() {
      sfx.unlock();
      const scene = play();
      if (!scene) return;
      sfx.resume();
      scene.scene.restart({ autostart: true });
    },
    setPaused(paused) {
      play()?.setPaused(paused);
      if (paused) sfx.suspend();
      else sfx.resume();
    },
    advance() {
      play()?.requestAdvance();
    },
    setMuted(muted) {
      sfx.setMuted(muted);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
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
      spawn: (kind: 'walker' | 'runner' | 'brute' | 'thrower', distance: number, lane = 0) => play()?.debugSpawn(kind, distance, lane),
      projectiles: () => play()?.projectilesInfo() ?? [],
      clearWave: () => play()?.debugClearWave(),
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
