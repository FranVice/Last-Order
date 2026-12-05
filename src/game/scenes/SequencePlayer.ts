import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import type { Sfx } from '../audio/Sfx';
import { COLOSSUS_BEATS, type RunShot, type SequenceDef } from '../data/sequences';
import { ENEMY_FRAMES } from '../data/enemyFrames';
import type { StageDef } from '../mission';

const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;
/** Capa de las secuencias: por encima del campo y de la lluvia lejana, por debajo de la viñeta y la interfaz. */
const LAYER_DEPTH = 1495;
/** Pasos por segundo en la carrera. */
const STEP_HZ = 3.1;

export interface SequenceHost {
  scene: Phaser.Scene;
  sfx: Sfx;
  /** Punto (fondo y capa de oclusión) por clave de fondo, si lo hay. */
  stageByBg(bg: string): StageDef | undefined;
  /** Subtítulo breve (null = quitar). */
  subtitle(text: string | null, ms?: number): void;
  /** Muestra u oculta la lluvia de la escena (pantalla completa). */
  setRain(on: boolean): void;
  /** Cobertura en primer plano: 0 = escondida, 1 = en su sitio. */
  setCoverShown(v: number): void;
}

interface Layer {
  c: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Image;
  occ: Phaser.GameObjects.Image | null;
  zoom: number;
  pivot: { x: number; y: number };
}

/**
 * Reproduce una secuencia de data/sequences.ts: planos de carrera compuestos con
 * los fondos (avance de cámara hacia el destino, balanceo, pasos y respiración),
 * fundidos con desplazamiento entre planos y, en T02, la escena del Coloso.
 *
 * Mientras dura, la escena de juego está en fase 'moving' (sin apariciones ni
 * daño, la entrada no dispara). `skip()` termina al instante y llama igualmente a
 * `onDone` una sola vez: no se pierde ningún efecto (punto de control, escena).
 */
export class SequencePlayer {
  private layers: Layer[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private tweens: Phaser.Tweens.Tween[] = [];
  private actors: Phaser.GameObjects.GameObject[] = [];
  private shards: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private whiteout: Phaser.GameObjects.Rectangle | null = null;
  private onDone: (() => void) | null = null;
  private startedAt = 0;
  private bobT = 0;
  private bobAmp = 0;
  private nextStepAt = 0;
  private current: SequenceDef | null = null;
  private shotIndex = -1;
  /** Para pruebas: fases recorridas. */
  readonly log: string[] = [];

  constructor(private readonly host: SequenceHost) {}

  get active(): boolean {
    return this.current !== null;
  }

  get id(): string | null {
    return this.current?.id ?? null;
  }

  get shot(): number {
    return this.shotIndex;
  }

  /** Milisegundos desde que empezó la secuencia en curso. */
  get age(): number {
    return this.current ? this.host.scene.time.now - this.startedAt : 0;
  }

  play(def: SequenceDef, onDone: () => void): void {
    if (this.current) return;
    const scene = this.host.scene;
    this.current = def;
    this.onDone = onDone;
    this.startedAt = scene.time.now;
    this.shotIndex = -1;
    this.log.length = 0;
    this.log.push(`start:${def.id}`);
    this.host.subtitle(null);
    this.shards = scene.add
      .particles(0, 0, 'dot', {
        lifespan: { min: 500, max: 1100 },
        speed: { min: 240, max: 900 },
        angle: { min: 200, max: 340 },
        gravityY: 1400,
        scale: { start: 0.9, end: 0.2 },
        alpha: { start: 0.95, end: 0 },
        tint: [0xe8f4ff, 0xbcd6ea, 0xffffff],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(LAYER_DEPTH + 20)
      .setScrollFactor(0);
    this.whiteout = scene.add.rectangle(W / 2, H / 2, W, H, 0xffffff, 0).setDepth(LAYER_DEPTH + 25).setScrollFactor(0);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick, this);
    if (def.colossus) this.colossus(() => this.runShots(def, 0));
    else this.runShots(def, 0);
  }

  /** Salta lo que quede: limpia y aplica el final (una sola vez). */
  skip(): void {
    if (!this.current) return;
    this.log.push('skip');
    this.finish();
  }

  // ---------- Planos ----------

  private runShots(def: SequenceDef, i: number): void {
    if (this.current !== def) return;
    if (i >= def.shots.length) {
      this.finish();
      return;
    }
    this.shotIndex = i;
    this.log.push(`shot:${i}`);
    const shot = def.shots[i];
    const continuing = i === 0 && !!def.colossus && this.layers.length > 0;
    const layer = continuing ? this.layers[this.layers.length - 1] : this.newLayer(shot, i === 0);
    if (continuing && layer.bg.texture.key !== shot.bg) {
      // La escena del Coloso deja el contenedor movido: el plano sigue sobre el fondo sin él.
      layer.bg.setTexture(shot.bg);
    }
    this.cue(shot);
    if (shot.caption) this.host.subtitle(shot.caption, Math.min(2600, shot.ms + 900));
    this.host.setRain(shot.rain ?? false);
    this.bobAmp = shot.bob;
    const last = i === def.shots.length - 1;
    // Al llegar al punto siguiente: la cámara baja y la cobertura sube (descenso tras cobertura).
    if (last && def.to) this.at(shot.ms - 420, () => this.host.setCoverShown(1), 0);
    this.tweenLayer(layer, shot, () => this.runShots(def, i + 1));
  }

  private newLayer(shot: RunShot, first: boolean): Layer {
    const scene = this.host.scene;
    const c = scene.add.container(0, 0).setDepth(LAYER_DEPTH + this.layers.length * 0.01).setScrollFactor(0);
    const bg = scene.add.image(0, 0, shot.bg).setOrigin(0, 0).setDisplaySize(W, H);
    if (shot.tint) bg.setTint(shot.tint);
    c.add(bg);
    const stage = this.host.stageByBg(shot.bg);
    let occ: Phaser.GameObjects.Image | null = null;
    if (stage?.occluder && scene.textures.exists(stage.occluder.key)) {
      occ = scene.add.image(stage.occluder.x, stage.occluder.y, stage.occluder.key).setOrigin(0, 0);
      c.add(occ);
    }
    const layer: Layer = { c, bg, occ, zoom: shot.zoom[0], pivot: { ...shot.toward } };
    this.applyTransform(layer);
    if (!first) {
      // Fundido con desplazamiento: el plano nuevo entra ya en movimiento sobre el anterior.
      c.setAlpha(0);
      this.track(scene.tweens.add({ targets: c, alpha: 1, duration: 280, ease: 'Sine.Out', onComplete: () => this.dropOld(layer) }));
    }
    this.layers.push(layer);
    return layer;
  }

  /** Quita las capas anteriores a `keep` (ya tapadas). */
  private dropOld(keep: Layer): void {
    for (const l of this.layers) if (l !== keep) l.c.destroy();
    this.layers = this.layers.filter((l) => l === keep);
  }

  /** Avance de cámara del plano: del zoom actual al final, hacia su punto. */
  private tweenLayer(layer: Layer, shot: RunShot, done: () => void): void {
    const scene = this.host.scene;
    const from = { zoom: layer.zoom, px: layer.pivot.x, py: layer.pivot.y };
    const prog = { k: 0 };
    this.track(
      scene.tweens.add({
        targets: prog,
        k: 1,
        duration: shot.ms,
        ease: shot.bob >= 0.9 ? 'Sine.In' : 'Sine.InOut',
        onUpdate: () => {
          layer.zoom = Phaser.Math.Linear(from.zoom, shot.zoom[1], prog.k);
          layer.pivot.x = Phaser.Math.Linear(from.px, shot.toward.x, Math.min(1, prog.k * 2));
          layer.pivot.y = Phaser.Math.Linear(from.py, shot.toward.y, Math.min(1, prog.k * 2));
          this.applyTransform(layer);
        },
        onComplete: done,
      }),
    );
  }

  /** Escala alrededor del punto: ese punto del fondo queda quieto en la pantalla (más el balanceo). */
  private applyTransform(layer: Layer): void {
    const z = layer.zoom;
    const t = this.bobT;
    const a = this.bobAmp;
    const bx = Math.sin(t * Math.PI * STEP_HZ) * 9 * a;
    const by = Math.abs(Math.sin(t * Math.PI * STEP_HZ)) * -16 * a + 8 * a;
    layer.c.setScale(z).setPosition(layer.pivot.x * (1 - z) + bx, layer.pivot.y * (1 - z) + by);
    layer.c.setAngle(Math.sin(t * Math.PI * STEP_HZ * 0.5) * 0.7 * a);
  }

  private cue(shot: RunShot): void {
    const sfx = this.host.sfx;
    const scene = this.host.scene;
    if (shot.cue === 'breath') {
      sfx.breath();
      this.at(900, () => sfx.breath(), 0);
    } else if (shot.cue === 'door') sfx.door();
    else if (shot.cue === 'roar') sfx.bossRoar();
    else if (shot.cue === 'glass') {
      // El cristal revienta al atravesarlo: destello, esquirlas y sacudida.
      sfx.glass();
      scene.cameras.main.shake(260, 0.012);
      this.whiteout?.setFillStyle(0xffffff, 0.55);
      if (this.whiteout) this.track(scene.tweens.add({ targets: this.whiteout, fillAlpha: 0, duration: 380, ease: 'Quad.Out' }));
      this.shards?.explode(70, W / 2, H * 0.45);
      this.at(120, () => this.shards?.explode(40, W * 0.3, H * 0.55), 0);
      this.at(200, () => this.shards?.explode(40, W * 0.7, H * 0.5), 0);
    }
  }

  // ---------- Escena del Coloso (T02) ----------

  private colossus(next: () => void): void {
    const scene = this.host.scene;
    const sfx = this.host.sfx;
    this.log.push('colossus');
    const shot: RunShot = { bg: 'v08-container-bg', toward: { x: 552, y: 628 }, zoom: [1.14, 1.14], ms: COLOSSUS_BEATS.end, bob: 0, rain: true };
    const stage = this.host.stageByBg('v08-container-bg');
    if (stage?.view) shot.toward = { x: stage.view.vanishX ?? 552, y: stage.view.horizonY ?? 628 };
    shot.zoom = [stage?.bgScale ?? 1.14, stage?.bgScale ?? 1.14];
    const layer = this.newLayer(shot, true);
    this.bobAmp = 0;
    this.host.setCoverShown(0.35);
    // Fondo sin contenedor por debajo de la capa del contenedor (se descubre al moverlo).
    const clean = scene.add.image(0, 0, 'v08-container-clean').setOrigin(0, 0).setDisplaySize(W, H).setAlpha(0);
    layer.c.addAt(clean, 1);
    // El Coloso sale de la niebla junto al extremo del contenedor (nunca entra en combate: no se le puede abatir).
    const fr = ENEMY_FRAMES.brute;
    // Coordenadas del fondo: el extremo lejano del contenedor acaba en x≈490 y pisa el suelo en y≈875 (~8 m).
    const brute = scene.add.image(610, 760, 'v08-brute-stepL').setOrigin(fr.poses.stepL.foot, 1).setAlpha(0);
    const s0 = 285 / ((1 - fr.poses.idle.head[1]) * fr.h);
    brute.setScale(s0 * 0.56).setTint(0x9aa2ac);
    layer.c.addAt(brute, 2);
    if (layer.occ) layer.c.bringToTop(layer.occ);
    this.actors.push(brute);
    const walk = { k: 0 };
    let lastPose = '';
    this.track(
      scene.tweens.add({
        targets: walk,
        k: 1,
        duration: COLOSSUS_BEATS.grab - 150,
        ease: 'Sine.Out',
        onUpdate: () => {
          const pose = Math.floor(walk.k * 6) % 2 === 0 ? 'stepL' : 'stepR';
          if (pose !== lastPose) {
            brute.setTexture(`v08-brute-${pose}`).setOrigin(fr.poses[pose as 'stepL'].foot, 1);
            lastPose = pose;
            sfx.step();
          }
          brute.setAlpha(Math.min(1, walk.k * 1.6)).setScale(s0 * Phaser.Math.Linear(0.56, 1, walk.k)).setPosition(Phaser.Math.Linear(610, 568, walk.k), Phaser.Math.Linear(760, 868, walk.k));
        },
      }),
    );
    this.at(300, () => {
      sfx.bossRoar();
      scene.cameras.main.shake(500, 0.004);
      this.host.subtitle('¡¿Qué es eso?!', 1600);
    }, 0);
    this.at(COLOSSUS_BEATS.grab, () => {
      // Agarra el lateral: pose de golpe con el brazo en el canto del contenedor.
      brute.setTexture('v08-brute-attack').setOrigin(fr.poses.attack.foot, 1);
      sfx.bossStomp();
      scene.cameras.main.shake(200, 0.006);
    }, 0);
    this.at(COLOSSUS_BEATS.shove, () => {
      // Inclina y desplaza el contenedor; la cámara retrocede con el golpe.
      sfx.metalScrape();
      scene.cameras.main.shake(900, 0.014);
      this.track(scene.tweens.add({ targets: clean, alpha: 1, duration: 260 }));
      if (layer.occ) {
        const o = layer.occ;
        // Pivote en la esquina cercana inferior: el extremo lejano bascula hacia fuera.
        const px = 0;
        const py = o.height;
        o.setOrigin(px / o.width, py / o.height).setPosition(o.x + px, o.y + py);
        this.track(scene.tweens.add({ targets: o, angle: -5, x: o.x - 70, y: o.y + 22, duration: 1100, ease: 'Cubic.Out' }));
      }
      this.track(scene.tweens.add({ targets: brute, x: 500, y: 880, duration: 1100, ease: 'Cubic.Out' }));
      this.host.subtitle('¡Lo está moviendo! ¡Corre!', 1800);
    }, 0);
    this.at(COLOSSUS_BEATS.shove + 700, () => brute.setTexture('v08-brute-idle').setOrigin(fr.poses.idle.foot, 1), 0);
    this.at(COLOSSUS_BEATS.end, () => {
      this.host.setCoverShown(0);
      next();
    }, 0);
  }

  // ---------- Infraestructura ----------

  private tick(_t: number, dt: number): void {
    if (!this.current) return;
    this.bobT += dt / 1000;
    const top = this.layers[this.layers.length - 1];
    if (top) this.applyTransform(top);
    // Pasos al ritmo del balanceo (cada medio ciclo).
    if (this.bobAmp >= 0.4 && this.host.scene.time.now >= this.nextStepAt) {
      this.host.sfx.step();
      this.nextStepAt = this.host.scene.time.now + 1000 / STEP_HZ;
    }
  }

  private at(ms: number, fn: () => void, _tag: number): void {
    const def = this.current;
    this.timers.push(this.host.scene.time.delayedCall(Math.max(0, ms), () => {
      if (this.current === def) fn();
    }));
  }

  private track(t: Phaser.Tweens.Tween): void {
    this.tweens.push(t);
  }

  private finish(): void {
    const done = this.onDone;
    const scene = this.host.scene;
    this.log.push('end');
    this.current = null;
    this.onDone = null;
    this.shotIndex = -1;
    scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick, this);
    for (const t of this.timers) t.remove(false);
    for (const t of this.tweens) t.stop();
    this.timers = [];
    this.tweens = [];
    // Las capas se retiran con un fundido corto (el encuadre de juego ya está debajo).
    const layers = this.layers;
    this.layers = [];
    for (const l of layers) scene.tweens.add({ targets: l.c, alpha: 0, duration: 220, onComplete: () => l.c.destroy() });
    for (const a of this.actors) a.destroy();
    this.actors = [];
    this.shards?.destroy();
    this.shards = null;
    this.whiteout?.destroy();
    this.whiteout = null;
    this.bobAmp = 0;
    done?.();
  }

  destroy(): void {
    if (this.current) {
      this.onDone = null;
      this.finish();
    }
    for (const l of this.layers) l.c.destroy();
    this.layers = [];
  }
}
