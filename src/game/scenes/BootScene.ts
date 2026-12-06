import * as Phaser from 'phaser';
import type { Emitter, GameEvents } from '../bridge';
import { FOREMAN_FRAMES } from '../data/foremanFrames';
import { ENEMY_FRAMES } from '../data/enemyFrames';
import { FOREST_FRAMES } from '../data/forestFrames';

const V08_POSES = Object.fromEntries(Object.entries(ENEMY_FRAMES).map(([k, v]) => [k, Object.keys(v.poses)]));

/** Carga los recursos y genera las texturas pequeñas por código. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    const events = this.registry.get('events') as Emitter<GameEvents>;
    this.load.on('progress', (v: number) => events.emit('loadProgress', v));
    this.load.setPath('/assets');
    // 0.8 · Fase 1: cuatro puntos (fondo, capa de oclusión y cobertura), interiores y enemigos por poses.
    for (const id of ['car', 'container', 'van', 'wall']) {
      this.load.image(`v08-${id}-bg`, `v08/scenes/${id}-bg.jpg`);
      this.load.image(`v08-${id}-occ`, `v08/scenes/${id}-occ.png`);
      this.load.image(`v08-${id}-cover`, `v08/scenes/${id}-cover.png`);
    }
    this.load.image('v08-container-clean', 'v08/scenes/container-clean.jpg');
    // 0.9.1 · Coberturas en primer plano: capó y barrera, con sus fondos despejados.
    this.load.image('v09-car-bg', 'v09/car-bg.jpg');
    this.load.image('v09-barrier-bg', 'v09/barrier-bg.jpg');
    this.load.image('v09-hood-cover', 'v09/hood-cover.png');
    this.load.image('v09-car-red-occ', 'v09/car-red-occ.png');
    this.load.image('v09-barrier-cover', 'v09/barrier-cover.png');
    this.load.image('v09-barrier-indoor-cover', 'v09/barrier-indoor-cover.png');
    // 0.11.1 · Fondos nuevos de la carretera: servicio, curva, explanada y muelle (mismo fondo ×1,5).
    for (const k of ['road-01', 'road-02', 'road-03', 'road-03-near']) this.load.image(`v111-${k}`, `v111/${k}.jpg`);
    this.load.image('v111-road-01-car-occ', 'v111/road-01-car-occ.png');
    this.load.image('infected-crow', 'infected-crow.png');
    this.load.image('v08-shop', 'v08/scenes/shop.jpg');
    this.load.image('v08-warehouse', 'v08/scenes/warehouse.jpg');
    for (const [kind, poses] of Object.entries(V08_POSES)) {
      for (const pose of poses) this.load.image(`v08-${kind}-${pose}`, `v08/enemies/${kind}-${pose}.png`);
    }
    // Ladrillo del lanzador (separado de su pose «lanzar»): es el objeto que vuela.
    this.load.image('rock', 'v08/enemies/brick.png');
    // 0.10 · El Encargado, su cajón, sus herramientas y los empleados del almacén.
    for (const [kind, f] of Object.entries(FOREMAN_FRAMES)) {
      for (const pose of Object.keys(f.poses)) this.load.image(`v10-${kind}-${pose}`, `v10/${kind}-${pose}.png`);
    }
    for (const k of ['foreman-crate', 'tool-wrench', 'tool-hammer', 'tool-socket']) this.load.image(`v10-${k}`, `v10/${k}.png`);
    // 0.11 · camino forestal: seis fondos, el talud de la cuneta y lobo, oso y cazador por poses.
    for (let i = 1; i <= 6; i++) {
      this.load.image(`v11-forest-0${i}`, `v11/forest-0${i}.jpg`);
      if (i > 1) this.load.image(`v11-forest-0${i}-cover`, `v11/forest-0${i}-cover.png`);
    }
    for (const [kind, f] of Object.entries(FOREST_FRAMES)) {
      for (const pose of Object.keys(f.poses)) this.load.image(`v11-${kind}-${pose}`, `v11/${kind}-${pose}.png`);
    }
    // Respaldo de la 0.7: figuras fijas (si faltara una pose) y el arma del fusil para recogerlo.
    this.load.image('fog', 'fog.png');
    this.load.image('infected-walker', 'infected-walker.png');
    this.load.image('infected-runner', 'infected-runner.png');
    this.load.image('infected-brute', 'infected-brute.png');
    this.load.image('pickup-rifle', 'pickup-rifle.png');
    for (const r of ['smg', 'damage', 'ammo']) this.load.image(`balloon-${r}`, `balloon-${r}.png`);
    this.load.image('cover', 'cover-barrier.png');
    // Ataque físico en primera persona: preparación, golpe y retirada.
    this.load.image('lunge-prep', 'lunge-prep.jpg');
    this.load.image('lunge-hit', 'lunge-hit.jpg');
    this.load.image('lunge-recover', 'lunge-recover.jpg');
    // Introducción: 4 fotogramas de la lámina del helicóptero.
    for (const k of ['approach', 'descent', 'radio', 'first']) this.load.image(`intro-${k}`, `intro/${k}.jpg`);
    // Las escenas de la 0.7 (salón, dormitorio, patio, jefe, saltadores, escupidores, cuervos)
    // y las armas en primera persona se conservan en /assets pero ya no se cargan.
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
    if (!this.textures.exists('rock')) g.generateTexture('rock', 48, 46);
    g.clear();
    g.fillStyle(0x71a52f).fillEllipse(24, 24, 46, 34);
    g.fillStyle(0xb7f158, 0.85).fillEllipse(20, 18, 23, 15);
    g.fillStyle(0xd5ff81, 0.65).fillCircle(29, 18, 5).fillCircle(12, 23, 4);
    g.generateTexture('acid', 48, 46);
    g.clear();
    // Trazo del disparo del cazador (perdigón incandescente, alargado).
    g.fillStyle(0xffe0a0, 0.35).fillEllipse(24, 6, 48, 12);
    g.fillStyle(0xfff4d8, 1).fillEllipse(24, 6, 30, 5);
    g.generateTexture('tracer', 48, 12);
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
