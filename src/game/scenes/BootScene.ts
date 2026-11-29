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
    this.load.image('bg', 'bg-mission.jpg');
    this.load.image('bg-patio', 'bg-patio.jpg');
    // Casa rural: salón y dormitorio, coberturas de cada escena.
    this.load.image('bg-salon', 'bg-salon.jpg');
    this.load.image('bg-bedroom', 'bg-bedroom.jpg');
    this.load.image('cover-sofa', 'cover-sofa.png');
    this.load.image('cover-nightstand', 'cover-nightstand.png');
    this.load.image('cover-wall', 'cover-wall.png');
    // Escupidor, jefe y armas en primera persona.
    this.load.image('infected-spitter', 'infected-spitter.png');
    this.load.image('boss-linebacker', 'boss-linebacker.png');
    for (const k of ['pistol', 'shotgun', 'rifle', 'knife', 'axe']) this.load.image(`fp-${k}`, `fp-${k}.png`);
    this.load.image('pickup-rifle', 'pickup-rifle.png');
    this.load.image('fog', 'fog.png');
    this.load.image('infected-walker', 'infected-walker.png');
    this.load.image('infected-runner', 'infected-runner.png');
    this.load.image('infected-brute', 'infected-brute.png');
    // Infectado mayor, saltador y cuervo (recortados de la lámina) y globos de suministro.
    this.load.image('infected-elder', 'infected-elder.png');
    this.load.image('infected-hopper', 'infected-hopper.png');
    this.load.image('infected-crow', 'infected-crow.png');
    for (const r of ['smg', 'damage', 'ammo']) this.load.image(`balloon-${r}`, `balloon-${r}.png`);
    this.load.image('cover', 'cover-barrier.png');
    // Ataque físico en primera persona: preparación, golpe y retirada.
    this.load.image('lunge-prep', 'lunge-prep.jpg');
    this.load.image('lunge-hit', 'lunge-hit.jpg');
    this.load.image('lunge-recover', 'lunge-recover.jpg');
    // Introducción: 4 fotogramas de la lámina del helicóptero.
    for (const k of ['approach', 'descent', 'radio', 'first']) this.load.image(`intro-${k}`, `intro/${k}.jpg`);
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
    g.clear();
    // Piedra irregular con luz desde arriba (objeto lanzado).
    const pts = [
      [10, 34], [4, 22], [9, 9], [22, 3], [37, 6], [45, 18], [43, 32], [31, 41], [18, 42],
    ].map(([x, y]) => new Phaser.Math.Vector2(x, y));
    g.fillStyle(0x3a3631, 1).fillPoints(pts, true);
    g.fillStyle(0x6b655c, 1).fillPoints(pts.slice(1, 6).concat([new Phaser.Math.Vector2(30, 22), new Phaser.Math.Vector2(16, 24)]), true);
    g.fillStyle(0x8f887c, 1).fillCircle(20, 12, 4).fillCircle(30, 10, 3);
    g.lineStyle(2, 0x1c1a17, 1).strokePoints(pts, true);
    g.generateTexture('rock', 48, 46);
    g.clear();
    g.fillStyle(0x71a52f).fillEllipse(24, 24, 46, 34);
    g.fillStyle(0xb7f158, 0.85).fillEllipse(20, 18, 23, 15);
    g.fillStyle(0xd5ff81, 0.65).fillCircle(29, 18, 5).fillCircle(12, 23, 4);
    g.generateTexture('acid', 48, 46);
    g.clear();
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
