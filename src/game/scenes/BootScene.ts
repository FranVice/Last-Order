import * as Phaser from 'phaser';
import type { Emitter, GameEvents } from '../bridge';

/** Carga los recursos y genera las texturas pequeñas por código. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    const events = this.registry.get('events') as Emitter<GameEvents>;
    this.load.on('progress', (v: number) => events.emit('loadProgress', v));
    this.load.setPath('/assets');
    this.load.image('bg', 'bg-mountain-road.jpg');
    this.load.image('fog', 'fog.png');
    this.load.image('infected-walker', 'infected-walker.png');
    this.load.image('infected-runner', 'infected-runner.png');
    this.load.image('infected-brute', 'infected-brute.png');
  }

  create(): void {
    this.makeTextures();
    this.scene.start('Play');
  }

  private makeTextures(): void {
    const g = this.make.graphics({}, false);
    // Partícula redonda suave.
    g.fillStyle(0xffffff, 1).fillCircle(8, 8, 8);
    g.generateTexture('dot', 16, 16);
    g.clear();
    // Gota de lluvia.
    g.fillStyle(0xffffff, 1).fillRect(0, 0, 2, 26);
    g.generateTexture('drop', 2, 26);
    g.destroy();

    // Viñeta roja de daño y destello del cañón con degradado radial (canvas).
    const radial = (key: string, w: number, h: number, stops: [number, string][], inner = 0.3) => {
      const tex = this.textures.createCanvas(key, w, h);
      if (!tex) return;
      const ctx = tex.getContext();
      const grd = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * inner, w / 2, h / 2, Math.max(w, h) * 0.62);
      for (const [o, c] of stops) grd.addColorStop(o, c);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, w, h);
      tex.refresh();
    };
    radial('vignette-red', 360, 640, [[0, 'rgba(120,0,0,0)'], [0.55, 'rgba(140,8,8,0.35)'], [1, 'rgba(90,0,0,0.95)']], 0.25);
    radial('vignette-dark', 360, 640, [[0, 'rgba(0,0,0,0)'], [0.7, 'rgba(0,0,0,0.25)'], [1, 'rgba(0,0,0,0.75)']], 0.3);
    radial('flash', 256, 256, [[0, 'rgba(255,214,150,0.95)'], [0.25, 'rgba(255,170,80,0.45)'], [1, 'rgba(255,140,40,0)']], 0);
  }
}
