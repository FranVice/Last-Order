import * as Phaser from 'phaser';
import type { Emitter, GameEvents } from '../bridge';
import { FOREMAN_FRAMES } from '../data/fase1/foremanFrames';
import { ENEMY_FRAMES } from '../data/comun/enemyFrames';
import { FOREST_FRAMES } from '../data/fase2/forestFrames';
import { SKIN_FRAMES } from '../data/misiones/skinFrames';
import { BAT_TEXTURE, skinKey, type SkinId } from '../data/misiones/skins';
import { REX_FRAME } from '../entities/RexView';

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
    // 0.14 · URL real de cada imagen (Phaser la carga como blob y revoca el enlace): la interfaz
    // muestra el fondo en curso en los márgenes de PC y tablet.
    const urls: Record<string, string> = {};
    this.registry.set('assetUrls', urls);
    this.load.on('load', (file: { key: string; type: string; url: unknown }) => {
      if (file.type === 'image' && typeof file.url === 'string') urls[file.key] = file.url.startsWith('/') ? file.url : `/assets/${file.url}`;
    });
    // Recursos por fase (las claves conservan el prefijo de la versión que los introdujo):
    //   comun/  enemigos A/B/C/D, coberturas compartidas, introducción, golpe y respaldos;
    //   fase1/  carretera (fondos y coche) y almacén (interior, El Encargado y empleados);
    //   fase2/  camino forestal (fondos, taludes, lobo, cazador y oso).

    // ---------- Bonus Track (0.13): Dead Man's Carnival ----------
    this.load.image('bonus-fondo', 'bonus/fondo.jpg');
    this.load.image('bonus-disco', 'bonus/disco.png');
    this.load.image('bonus-chispa', 'bonus/chispa.png');
    for (let i = 1; i <= 4; i++) this.load.image(`bonus-agujero-${i}`, `bonus/agujero-${i}.png`);
    for (let i = 1; i <= 8; i++) this.load.image(`bonus-feriante-${i}`, `bonus/feriante-${i}.png`);
    for (const id of ['policia', 'oficinista', 'banquero', 'sanitario', 'payaso']) this.load.image(`bonus-cabeza-${id}`, `bonus/cabeza-${id}.png`);

    // ---------- Común ----------
    for (const [kind, poses] of Object.entries(V08_POSES)) {
      for (const pose of poses) this.load.image(`v08-${kind}-${pose}`, `comun/enemigos/${kind}-${pose}.png`);
    }
    // Ladrillo del lanzador (separado de su pose «lanzar»): es el objeto que vuela.
    this.load.image('rock', 'comun/enemigos/brick.png');
    this.load.image('v09-hood-cover', 'comun/coberturas/hood-cover.png');
    this.load.image('v09-barrier-cover', 'comun/coberturas/barrier-cover.png');
    // 0.13 · estados de la barrera de hormigón que rompe el Coloso.
    this.load.image('v09-barrier-cover-cracked', 'comun/coberturas/barrier-cover-cracked.png');
    this.load.image('v09-barrier-cover-broken', 'comun/coberturas/barrier-cover-broken.png');
    this.load.image('infected-crow', 'comun/infected-crow.png');
    // Figuras fijas de respaldo (si faltara una pose), niebla, barrera genérica y recompensas.
    this.load.image('fog', 'comun/fog.png');
    this.load.image('infected-walker', 'comun/infected-walker.png');
    this.load.image('infected-runner', 'comun/infected-runner.png');
    this.load.image('infected-brute', 'comun/infected-brute.png');
    this.load.image('pickup-rifle', 'comun/pickup-rifle.png');
    for (const r of ['smg', 'damage', 'ammo']) this.load.image(`balloon-${r}`, `comun/balloon-${r}.png`);
    this.load.image('cover', 'comun/cover-barrier.png');
    // Ataque físico en primera persona: preparación, golpe y retirada.
    for (const k of ['prep', 'hit', 'recover']) this.load.image(`lunge-${k}`, `comun/lunge-${k}.jpg`);
    // Introducción: 4 fotogramas de la lámina del helicóptero.
    for (const k of ['approach', 'descent', 'radio', 'first']) this.load.image(`intro-${k}`, `comun/intro/${k}.jpg`);

    // ---------- Fase 1 · carretera y almacén ----------
    for (const k of ['road-01', 'road-02', 'road-03', 'road-03-near']) this.load.image(`v111-${k}`, `fase1/carretera/${k}.jpg`);
    this.load.image('v111-road-01-car-occ', 'fase1/carretera/road-01-car-occ.png');
    this.load.image('v08-warehouse', 'fase1/almacen/warehouse.jpg');
    this.load.image('v09-barrier-indoor-cover', 'fase1/almacen/barrier-indoor-cover.png');
    this.load.image('v09-barrier-indoor-cover-cracked', 'fase1/almacen/barrier-indoor-cover-cracked.png');
    this.load.image('v09-barrier-indoor-cover-broken', 'fase1/almacen/barrier-indoor-cover-broken.png');
    for (const [kind, f] of Object.entries(FOREMAN_FRAMES)) {
      for (const pose of Object.keys(f.poses)) this.load.image(`v10-${kind}-${pose}`, `fase1/almacen/${kind}-${pose}.png`);
    }
    for (const k of ['foreman-crate', 'tool-wrench', 'tool-hammer', 'tool-socket']) this.load.image(`v10-${k}`, `fase1/almacen/${k}.png`);

    // ---------- 0.14 · Rex y misiones narrativas ----------
    this.load.spritesheet('rex', 'comun/rex/rex-sheet.webp', { frameWidth: REX_FRAME.width, frameHeight: REX_FRAME.height });
    for (const k of ['rescue', 'medicine', 'intel', 'signal']) this.load.svg(`obj-${k}`, `misiones/obj-${k}.svg`, { width: 160, height: 160 });
    // 0.15 · «Señal de emergencia»: fondos generados (720×1280) y sanitarios recortados.
    for (const k of ['llegada', 'puertas', 'interior']) this.load.image(`amb-${k}`, `misiones/ambulancia/bg-${k}.jpg`);
    this.load.image('ally-medico-quieto', 'misiones/ambulancia/paramedico-quieto.png');
    this.load.image('ally-medico-camina', 'misiones/ambulancia/paramedico-camina.png');
    this.load.image('ally-medica-quieta', 'misiones/ambulancia/paramedica-quieta.png');
    // 0.16 · misiones opcionales con arte propio: fondos, infectados por misión, coberturas,
    // objetos y supervivientes (tools/v16_prepare_misiones.py).
    this.load.image('amb-amanecer', 'misiones/ambulancia/bg-amanecer.jpg');
    for (const k of ['entrada', 'interior']) this.load.image(`m16-bunker-${k}`, `misiones/bunker/bg-${k}.jpg`);
    for (const k of ['entrada', 'salon', 'cocina', 'salida']) this.load.image(`m16-casa-${k}`, `misiones/casa/bg-${k}.jpg`);
    for (const k of ['exterior', 'interior']) this.load.image(`m16-farmacia-${k}`, `misiones/farmacia/bg-${k}.jpg`);
    for (const k of ['bunker/cov-sacos', 'bunker/cov-caja', 'casa/cov-sofa', 'casa/cov-mesa', 'casa/cov-terraplen-entrada', 'casa/cov-terraplen-salida', 'farmacia/cov-mostrador', 'farmacia/cov-estanteria', 'ambulancia/cov-camilla', 'ambulancia/cov-barrera']) {
      this.load.image(`m16-${k.split('/')[1]}`, `misiones/${k}.png`);
    }
    for (const k of ['diario', 'terminal', 'antibioticos', 'vendas', 'frasco']) this.load.image(`m16-${k}`, `misiones/objetos/${k}.png`);
    for (const k of ['madre-quieta', 'madre-camina', 'hijo-quieto', 'hijo-camina']) this.load.image(`ally-${k}`, `misiones/casa/${k}.png`);
    this.load.image(BAT_TEXTURE, 'misiones/enemigos/bk_murcielago.png');
    for (const [skin, f] of Object.entries(SKIN_FRAMES)) {
      for (const pose of Object.keys(f.poses)) this.load.image(skinKey(skin as SkinId, pose), `misiones/enemigos/${skin}-${pose}.png`);
    }

    // ---------- Fase 2 · camino forestal ----------
    for (let i = 1; i <= 6; i++) {
      this.load.image(`v11-forest-0${i}`, `fase2/bosque/forest-0${i}.jpg`);
      if (i > 1) this.load.image(`v11-forest-0${i}-cover`, `fase2/bosque/forest-0${i}-cover.png`);
    }
    for (const [kind, f] of Object.entries(FOREST_FRAMES)) {
      for (const pose of Object.keys(f.poses)) this.load.image(`v11-${kind}-${pose}`, `fase2/bosque/${kind}-${pose}.png`);
    }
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
