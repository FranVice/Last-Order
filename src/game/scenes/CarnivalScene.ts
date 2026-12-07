import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import type { Sfx } from '../audio/Sfx';
import { BONUS_COUNTER_Y, BONUS_WHEEL, FERIANTE, FERIANTE_POSE, HEAD_FRAMES, type FeriantePose } from '../data/bonus/bonusFrames';
import {
  BONUS_SHOTS,
  FERIANTE_LINES,
  GALLERY,
  HEAD_VALUES,
  WHEEL_LAYOUTS,
  createGallery,
  createSpin,
  galleryHit,
  headExposure,
  headRect,
  hitHead,
  recordShot,
  skipAttempt,
  stepGallery,
  stepSpin,
  targetLocal,
  wheelHit,
  type BonusAttempt,
  type BonusDef,
  type Gallery,
  type GalleryHead,
  type Spin,
  type WheelTarget,
} from '../systems/carnival';

const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;
/** Radio del disco giratorio (algo menor que el canto de la rueda del fondo, que lo sostiene). */
const DISC_R = 156;
/** Holgura táctil (px del lienzo) de los blancos de la ruleta. */
const WHEEL_SLOP = 7;
const FONT = 'Arial Black, Arial, sans-serif';
const PLATE: Record<number, { fill: number; ring: number; text: string }> = {
  5: { fill: 0x5d5a55, ring: 0x2a2724, text: '#efe7d6' },
  10: { fill: 0xd9c9a4, ring: 0x5a4630, text: '#2a1c12' },
  20: { fill: 0x2f4f7a, ring: 0x152338, text: '#f2ead8' },
  40: { fill: 0xd08a2c, ring: 0x5a3410, text: '#1e1206' },
  60: { fill: 0xb5221a, ring: 0xf2c14e, text: '#fff3d0' },
};

export interface CarnivalData {
  def: BonusDef;
  attempt: BonusAttempt;
  /** Tras cada disparo (para guardarlo al momento). */
  onShot: (at: BonusAttempt) => void;
  /** Intento cerrado (cinco disparos u omitido): la escena de juego cobra y sigue. */
  onDone: (at: BonusAttempt) => void;
  /** Semilla opcional (pruebas). */
  seed?: number;
}

interface PlateView {
  t: WheelTarget;
  plate: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

interface HeadView {
  h: GalleryHead;
  img: Phaser.GameObjects.Image;
  lamp: Phaser.GameObjects.Arc;
  shake: number;
}

/**
 * 0.13 · Bonus Track «Dead Man's Carnival». Escena encima de la de juego (que queda en
 * pausa de combate). El puesto: fondo vertical sin textos, el feriante tras el mostrador y,
 * según la transición, la ruleta (disco independiente que gira sobre la rueda estática del
 * fondo, con blancos discretos dibujados aquí) o la galería de cabezas (objetos
 * independientes sobre un mecanismo). Sin mirilla ni arma visible: solo impactos.
 */
export class CarnivalScene extends Phaser.Scene {
  private data$!: CarnivalData;
  private at!: BonusAttempt;
  private sfx!: Sfx;
  private rng: () => number = Math.random;
  private paused = false;
  private clock = 0;
  private armedAt = 0;
  private lastShotAt = -Infinity;
  private closing = false;
  // Ruleta
  private spin: Spin | null = null;
  private disc: Phaser.GameObjects.Image | null = null;
  private plates: PlateView[] = [];
  private center: PlateView | null = null;
  private holes: { img: Phaser.GameObjects.Image; lx: number; ly: number }[] = [];
  // Cabezas
  private gallery: Gallery | null = null;
  private heads: HeadView[] = [];
  // Feriante
  private ferA!: Phaser.GameObjects.Image;
  private ferB!: Phaser.GameObjects.Image;
  private pose: FeriantePose = 'rest';
  private poseUntil = 0;
  private nextIdleAt = 0;
  private bubble!: Phaser.GameObjects.Container;
  private bubbleText!: Phaser.GameObjects.Text;
  private bubbleUntil = 0;
  private mocked = 0;
  // Interfaz
  private shotPips: Phaser.GameObjects.Rectangle[] = [];
  private coinText!: Phaser.GameObjects.Text;
  private skipBtn!: Phaser.GameObjects.Container;
  private doneBtn!: Phaser.GameObjects.Container;
  private shade!: Phaser.GameObjects.Rectangle;

  constructor() {
    super('Carnival');
  }

  init(data: CarnivalData): void {
    this.data$ = data;
    this.at = data.attempt;
    this.sfx = this.registry.get('sfx') as Sfx;
    let s = (data.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
    this.rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
    this.paused = false;
    this.clock = 0;
    this.armedAt = 900;
    this.lastShotAt = -Infinity;
    this.closing = false;
    this.spin = null;
    this.disc = null;
    this.plates = [];
    this.center = null;
    this.holes = [];
    this.gallery = null;
    this.heads = [];
    this.pose = 'rest';
    this.mocked = 0;
    this.shotPips = [];
  }

  create(): void {
    this.makeTextures();
    this.add.image(W / 2, H / 2, 'bonus-fondo').setDisplaySize(W, H).setDepth(0);
    // Un poco de niebla fría abajo y luz ámbar del puesto.
    this.add.rectangle(W / 2, H, W, 260, 0x0b1420, 0.35).setOrigin(0.5, 1).setDepth(1);
    if (this.data$.def.mode === 'wheel') this.buildWheel();
    else this.buildGallery();
    this.buildFeriante();
    this.buildUi();
    this.shade = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 1).setDepth(5000);
    this.tweens.add({ targets: this.shade, alpha: 0, duration: 650, ease: 'Quad.easeOut' });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this));
    this.sfx.balloonAppear();
    // Presentación: invita con la mano y dice la frase (o retoma un intento a medias).
    this.setPose('invite', 1600);
    this.say(this.at.shots > 0 ? `Te quedan ${BONUS_SHOTS - this.at.shots} disparos, forastero.` : FERIANTE_LINES.welcome, 2600);
    this.time.delayedCall(1700, () => this.setPose('point', 900));
    this.refreshUi();
  }

  // ---------- Construcción ----------

  /** Texturas pequeñas por código: platos de los blancos y bombillas. */
  private makeTextures(): void {
    for (const v of [5, 10, 20, 40, 60]) {
      const key = `bonus-plate-${v}`;
      if (this.textures.exists(key)) continue;
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      const c = PLATE[v];
      g.fillStyle(0x000000, 0.45).fillCircle(66, 70, 62);
      g.fillStyle(c.ring, 1).fillCircle(64, 64, 62);
      g.fillStyle(c.fill, 1).fillCircle(64, 64, 52);
      g.lineStyle(4, c.ring, 0.9).strokeCircle(64, 64, 34);
      g.fillStyle(0xffffff, 0.16).fillEllipse(52, 44, 50, 26);
      g.generateTexture(key, 132, 136);
      g.destroy();
    }
  }

  private buildWheel(): void {
    const def = this.data$.def;
    this.spin = createSpin(def.level, this.rng);
    this.disc = this.add.image(BONUS_WHEEL.x, BONUS_WHEEL.y, 'bonus-disco').setDisplaySize(DISC_R * 2, DISC_R * 2).setDepth(10);
    for (const t of WHEEL_LAYOUTS[def.level]) {
      const d = t.size * DISC_R * 2;
      const plate = this.add.image(0, 0, `bonus-plate-${t.value}`).setDisplaySize(d * 1.04, d * 1.07).setDepth(t.r === 0 ? 13 : 12);
      const label = this.add
        .text(0, 0, String(t.value), { fontFamily: FONT, fontSize: `${Math.max(15, Math.round(d * 0.5))}px`, color: PLATE[t.value].text })
        .setOrigin(0.5)
        .setDepth(14);
      const view = { t, plate, label };
      if (t.r === 0) this.center = view;
      this.plates.push(view);
      if (this.at.hits.includes(t.id)) this.dimPlate(view, false);
    }
    this.layoutWheel();
  }

  private buildGallery(): void {
    const def = this.data$.def;
    // Telón oscuro sobre el fondo del puesto (la rueda no se usa en esta modalidad).
    const g = this.add.graphics().setDepth(5);
    const top = 330;
    const bottom = BONUS_COUNTER_Y;
    for (let x = 18; x < W - 18; x += 24) {
      const k = 0.5 + 0.5 * Math.sin(x / 31);
      g.fillStyle(Phaser.Display.Color.GetColor(70 + k * 30, 14 + k * 8, 16 + k * 8), 1).fillRect(x, top, 24, bottom - top);
    }
    g.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0.65, 0.65, 0, 0).fillRect(18, top, W - 36, 120);
    // Mecanismo: raíl oxidado y postes de cada carril.
    g.fillStyle(0x3a2a20, 1).fillRect(30, bottom - 22, W - 60, 14);
    g.fillStyle(0x6b4a2e, 1).fillRect(30, bottom - 22, W - 60, 4);
    for (const x of GALLERY.lanes) g.fillStyle(0x2a1d16, 1).fillRect(x - 6, bottom - 60, 12, 50);
    this.gallery = createGallery(def.level, this.at.hits, this.rng);
    for (const h of this.gallery.heads) {
      const img = this.add.image(h.x, bottom, `bonus-cabeza-${h.id}`).setOrigin(0.5, 1).setDepth(20).setVisible(false);
      img.setScale(GALLERY.displayH / HEAD_FRAMES[h.id].h);
      const lamp = this.add.circle(h.x, 352, 11, 0x5a3a12, 1).setStrokeStyle(3, 0x1a120a).setDepth(8);
      this.heads.push({ h, img, lamp, shake: 0 });
    }
    // Frente del mostrador por delante de las cabezas (las esconde al bajar).
    this.add
      .image(W / 2, H / 2, 'bonus-fondo')
      .setDisplaySize(W, H)
      .setCrop(0, (BONUS_COUNTER_Y / H) * this.textures.get('bonus-fondo').getSourceImage().height, 99999, 99999)
      .setDepth(40);
    // Bombillas de aviso, una por carril.
    for (const x of GALLERY.lanes) this.add.circle(x, 352, 15, 0x000000, 0).setStrokeStyle(2, 0x2a1d16).setDepth(9);
  }

  private buildFeriante(): void {
    // En la galería se aparta a la izquierda y queda detrás de las cabezas: nunca tapa un blanco.
    const heads = this.data$.def.mode === 'heads';
    const x = heads ? 92 : 128;
    const y = BONUS_COUNTER_Y + 10;
    const s = (heads ? 310 : 340) / FERIANTE.h;
    const depth = heads ? 18 : 45;
    this.ferA = this.add.image(x, y, 'bonus-feriante-1').setOrigin(0.5, 1).setScale(s).setDepth(depth);
    this.ferB = this.add.image(x, y, 'bonus-feriante-1').setOrigin(0.5, 1).setScale(s).setDepth(depth + 0.5).setAlpha(0);
    // Respira (no es una secuencia de fotogramas: las poses son claves y se funden).
    this.tweens.add({ targets: [this.ferA, this.ferB], scaleY: s * 1.012, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const bg = this.add.graphics();
    bg.fillStyle(0xf1e6cc, 0.95).fillRoundedRect(0, 0, 380, 92, 16);
    bg.lineStyle(3, 0x3b2414, 1).strokeRoundedRect(0, 0, 380, 92, 16);
    bg.fillStyle(0xf1e6cc, 0.95).fillTriangle(54, 90, 86, 90, 60, 118);
    this.bubbleText = this.add.text(190, 46, '', { fontFamily: 'Georgia, serif', fontStyle: 'italic bold', fontSize: '25px', color: '#2a160c', align: 'center', wordWrap: { width: 350 } }).setOrigin(0.5);
    this.bubble = this.add.container(26, 300, [bg, this.bubbleText]).setDepth(60).setAlpha(0);
  }

  private buildUi(): void {
    const def = this.data$.def;
    const panel = this.add.graphics().setDepth(70);
    panel.fillStyle(0x0b0806, 0.72).fillRoundedRect(16, 96, W - 32, 150, 12);
    panel.lineStyle(2, 0xe8a33d, 0.5).strokeRoundedRect(16, 96, W - 32, 150, 12);
    this.add.text(W / 2, 122, "DEAD MAN'S CARNIVAL", { fontFamily: FONT, fontSize: '30px', color: '#f2c14e', stroke: '#2a0c06', strokeThickness: 6 }).setOrigin(0.5).setDepth(71);
    this.add.text(W / 2, 158, def.title, { fontFamily: FONT, fontSize: '20px', color: '#efe7d6' }).setOrigin(0.5).setDepth(71);
    const rules =
      def.mode === 'wheel'
        ? 'Centro 5 · cerca 10 · medio 20 · fuera 40 · extremo 60'
        : `Diana de la frente ${HEAD_VALUES.forehead} · cabeza ${HEAD_VALUES.head} · gorra o sombrero ${HEAD_VALUES.accessory}`;
    this.add.text(W / 2, 188, rules, { fontFamily: 'Arial, sans-serif', fontSize: '18px', color: '#c9bea6' }).setOrigin(0.5).setDepth(71);
    for (let i = 0; i < BONUS_SHOTS; i++) {
      this.shotPips.push(this.add.rectangle(48 + i * 30, 222, 12, 30, 0xd8a640).setStrokeStyle(2, 0x3a2410).setDepth(71));
    }
    this.coinText = this.add.text(W - 40, 222, '', { fontFamily: FONT, fontSize: '26px', color: '#f2c14e', stroke: '#140a04', strokeThickness: 5 }).setOrigin(1, 0.5).setDepth(71);
    this.add.text(W / 2, 222, 'Munición de feria · gratis', { fontFamily: 'Arial, sans-serif', fontSize: '15px', color: '#8f8676' }).setOrigin(0.5).setDepth(71);
    this.skipBtn = this.button(W / 2, H - 120, 'Omitir', () => this.skip(), 0x3a2a20);
    this.doneBtn = this.button(W / 2, H - 120, 'Seguir el camino', () => this.close(), 0x7a2a18).setVisible(false);
  }

  private button(x: number, y: number, label: string, fn: () => void, color: number): Phaser.GameObjects.Container {
    const w = 300;
    const h = 74;
    const g = this.add.graphics();
    g.fillStyle(color, 0.94).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    g.lineStyle(3, 0xe8a33d, 0.75).strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
    const t = this.add.text(0, 0, label, { fontFamily: FONT, fontSize: '28px', color: '#f4ead6' }).setOrigin(0.5);
    const c = this.add.container(x, y, [g, t]).setDepth(80).setSize(w, h);
    c.setInteractive({ useHandCursor: true }).on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      ev?.stopPropagation?.();
      if (this.paused) return;
      fn();
    });
    c.setData('button', true);
    return c;
  }

  // ---------- Bucle ----------

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.time.paused = paused;
    if (paused) this.tweens.pauseAll();
    else this.tweens.resumeAll();
  }

  update(_t: number, delta: number): void {
    if (this.paused) return;
    const dt = Math.min(delta, 50);
    this.clock += dt;
    if (this.spin) {
      stepSpin(this.spin, dt, this.data$.def.level, this.at.shots, this.rng);
      this.layoutWheel();
    }
    if (this.gallery) {
      stepGallery(this.gallery, dt, this.rng);
      this.layoutGallery(dt);
    }
    this.updateFeriante();
    if (this.bubbleUntil && this.clock >= this.bubbleUntil) {
      this.bubbleUntil = 0;
      this.tweens.add({ targets: this.bubble, alpha: 0, duration: 260 });
    }
  }

  private layoutWheel(): void {
    const s = this.spin!;
    this.disc?.setRotation(s.angle);
    const c = Math.cos(s.angle);
    const n = Math.sin(s.angle);
    for (const v of this.plates) {
      const p = targetLocal(v.t);
      const x = BONUS_WHEEL.x + (p.x * c - p.y * n) * DISC_R;
      const y = BONUS_WHEEL.y + (p.x * n + p.y * c) * DISC_R;
      v.plate.setPosition(x, y).setRotation(s.angle);
      // Los valores siempre derechos (se leen mientras gira).
      v.label.setPosition(x, y);
    }
    for (const h of this.holes) {
      h.img.setPosition(BONUS_WHEEL.x + (h.lx * c - h.ly * n) * DISC_R, BONUS_WHEEL.y + (h.lx * n + h.ly * c) * DISC_R).setRotation(s.angle);
    }
  }

  private layoutGallery(dt: number): void {
    const now = this.clock;
    for (const v of this.heads) {
      const h = v.h;
      const e = headExposure(h);
      const r = headRect(h, BONUS_COUNTER_Y);
      v.shake = Math.max(0, v.shake - dt / 380);
      const wob = h.phase === 'hit' ? Math.sin(now / 22) * 10 * v.shake : 0;
      v.img
        .setVisible(e > 0.01)
        .setPosition(h.x + wob, r.y + r.h)
        .setAngle(h.phase === 'hit' ? Math.sin(now / 30) * 9 * v.shake : 0)
        .setDepth(20 + h.appearances * 0.01);
      if (h.phase === 'hit') v.img.setTint(0xff9a8a);
      else v.img.clearTint();
      // Aviso: la bombilla de su carril parpadea (rojo y más rápido si va a durar poco).
      const lane = GALLERY.lanes.indexOf(GALLERY.lanes[h.fromLane]);
      v.lamp.setPosition(GALLERY.lanes[lane], 352);
      if (h.phase === 'warn') {
        const on = Math.floor(now / (h.short ? 70 : 120)) % 2 === 0;
        v.lamp.setFillStyle(h.short ? 0xff3b2a : 0xffc04a, on ? 1 : 0.25);
      } else if (h.phase === 'up' || h.phase === 'rise') v.lamp.setFillStyle(h.short ? 0xff3b2a : 0xffc04a, 0.55);
      else v.lamp.setFillStyle(0x5a3a12, 0);
    }
  }

  // ---------- Feriante ----------

  private setPose(p: FeriantePose, holdMs = 0): void {
    if (p !== this.pose) {
      this.ferB.setTexture(this.ferA.texture.key).setAlpha(1);
      this.ferA.setTexture(`bonus-feriante-${FERIANTE_POSE[p]}`);
      this.tweens.killTweensOf(this.ferB);
      this.tweens.add({ targets: this.ferB, alpha: 0, duration: 180, ease: 'Sine.Out' });
      this.pose = p;
    }
    this.poseUntil = this.clock + holdMs;
  }

  private updateFeriante(): void {
    if (this.clock < this.poseUntil) return;
    if (this.pose !== 'rest' && this.pose !== 'restAlt' && this.pose !== 'look') {
      this.setPose('rest', 0);
      this.nextIdleAt = this.clock + 1800 + this.rng() * 1500;
      return;
    }
    if (this.clock >= this.nextIdleAt) {
      const options: FeriantePose[] = ['rest', 'restAlt', 'look', 'rest'];
      this.setPose(options[Math.floor(this.rng() * options.length)], 0);
      this.nextIdleAt = this.clock + 2200 + this.rng() * 2200;
    }
  }

  private say(text: string, ms = 2200): void {
    this.bubbleText.setText(text);
    this.tweens.killTweensOf(this.bubble);
    this.bubble.setAlpha(0).setScale(0.92);
    this.tweens.add({ targets: this.bubble, alpha: 1, scale: 1, duration: 200, ease: 'Back.Out' });
    this.bubbleUntil = this.clock + ms;
  }

  // ---------- Disparo ----------

  private onDown(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    if (this.paused || this.closing || this.at.done) return;
    if (over?.some((o) => o.getData?.('button'))) return;
    if (this.clock < this.armedAt || this.clock - this.lastShotAt < 260) return;
    this.lastShotAt = this.clock;
    this.shoot(pointer.x, pointer.y);
  }

  /** Disparo en (x, y) del lienzo: impacto, premio, reacción del feriante y guardado. */
  shoot(x: number, y: number): void {
    if (this.at.done || this.closing) return;
    const pan = Phaser.Math.Clamp((x - W / 2) / (W / 2), -1, 1) * 0.6;
    this.sfx.shot(pan);
    let id: string | null = null;
    let value = 0;
    let onDisc = false;
    if (this.spin) {
      const disc = { x: BONUS_WHEEL.x, y: BONUS_WHEEL.y, r: DISC_R, angle: this.spin.angle };
      const t = wheelHit(WHEEL_LAYOUTS[this.data$.def.level], this.at.hits, disc, x, y, WHEEL_SLOP);
      onDisc = Math.hypot(x - disc.x, y - disc.y) <= DISC_R;
      if (t) {
        id = t.id;
        value = t.value;
      }
    } else if (this.gallery) {
      const r = galleryHit(this.gallery, BONUS_COUNTER_Y, x, y);
      if (r) {
        id = r.head.id;
        value = HEAD_VALUES[r.zone];
        hitHead(r.head);
        const v = this.heads.find((hv) => hv.h === r.head);
        if (v) v.shake = 1;
        this.floatText(x, y - 40, r.zone === 'forehead' ? '¡DIANA!' : r.zone === 'accessory' ? '¡Al sombrero!' : '¡Cabeza!', r.zone === 'forehead' ? '#ffd27a' : '#efe7d6', r.zone === 'forehead' ? 36 : 26);
      }
    }
    const res = recordShot(this.at, id ? { id, value } : null);
    if (!res.ok) return;
    this.impact(x, y, onDisc);
    if (res.value > 0) {
      this.sfx.hit(res.value >= 40, pan);
      this.time.delayedCall(90, () => this.sfx.pickup());
      this.floatText(x, y - 8, `+${res.value}`, res.value >= 40 ? '#f2c14e' : '#efe7d6', res.value >= 40 ? 44 : 34);
      const pv = this.plates.find((p) => p.t.id === id);
      if (pv) this.dimPlate(pv, true);
      if (res.value >= 40) {
        this.setPose('celebrate', 1300);
        if (res.value >= 60) this.say('¡Buen ojo, forastero!', 1600);
      } else this.setPose('point', 900);
    } else {
      this.sfx.miss(pan);
      this.floatText(x, y - 8, 'Fallo', '#9a9184', 28);
      this.setPose('mock', 1400);
      if (this.mocked === 0 || this.rng() < 0.4) this.say(FERIANTE_LINES.miss, 2200);
      this.mocked += 1;
    }
    this.data$.onShot(this.at);
    this.refreshUi();
    if (this.at.done) this.time.delayedCall(1100, () => this.finishAttempt());
  }

  private impact(x: number, y: number, onDisc: boolean): void {
    const key = `bonus-agujero-${1 + Math.floor(this.rng() * 4)}`;
    const hole = this.add.image(x, y, key).setDisplaySize(30, 30).setDepth(onDisc ? 15 : 3);
    if (onDisc && this.spin) {
      // El agujero queda en el disco y gira con él (coordenadas locales del instante del impacto).
      const a = -this.spin.angle;
      const dx = (x - BONUS_WHEEL.x) / DISC_R;
      const dy = (y - BONUS_WHEEL.y) / DISC_R;
      this.holes.push({ img: hole, lx: dx * Math.cos(a) - dy * Math.sin(a), ly: dx * Math.sin(a) + dy * Math.cos(a) });
    } else if (this.gallery) {
      hole.setVisible(false).destroy();
    }
    const spark = this.add.image(x, y, 'bonus-chispa').setBlendMode(Phaser.BlendModes.ADD).setScale(0.5).setDepth(90);
    this.tweens.add({ targets: spark, alpha: 0, scale: 0.9, duration: 260, onComplete: () => spark.destroy() });
  }

  private dimPlate(v: PlateView, animate: boolean): void {
    v.plate.setTint(0x55504a).setAlpha(0.55);
    v.label.setAlpha(0.35);
    if (animate) {
      this.tweens.add({ targets: v.plate, scaleX: v.plate.scaleX * 1.25, scaleY: v.plate.scaleY * 1.25, yoyo: true, duration: 120 });
    }
  }

  private floatText(x: number, y: number, text: string, color: string, size: number): void {
    const t = this.add.text(Phaser.Math.Clamp(x, 80, W - 80), y, text, { fontFamily: FONT, fontSize: `${size}px`, color, stroke: '#0b0806', strokeThickness: 7 }).setOrigin(0.5).setDepth(95);
    this.tweens.add({ targets: t, y: y - 70, alpha: 0, duration: 1000, delay: 250, ease: 'Quad.easeIn', onComplete: () => t.destroy() });
  }

  private refreshUi(): void {
    this.shotPips.forEach((p, i) => p.setFillStyle(i < BONUS_SHOTS - this.at.shots ? 0xd8a640 : 0x2a2420));
    this.coinText.setText(`+${this.at.coins} monedas`);
  }

  // ---------- Cierre ----------

  private skip(): void {
    if (this.at.done || this.closing) return;
    skipAttempt(this.at);
    this.data$.onShot(this.at);
    this.finishAttempt();
  }

  private finishAttempt(): void {
    if (this.closing) return;
    this.skipBtn.setVisible(false);
    this.setPose('open', 2600);
    this.say(FERIANTE_LINES.farewell, 3200);
    const total = this.at.coins;
    const t = this.add
      .text(W / 2, H - 230, this.at.skipped && this.at.shots === 0 ? 'Sin premio: omitido' : `Premio: ${total} monedas`, { fontFamily: FONT, fontSize: '40px', color: '#f2c14e', stroke: '#140a04', strokeThickness: 8 })
      .setOrigin(0.5)
      .setDepth(85)
      .setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, duration: 300 });
    this.doneBtn.setVisible(true);
  }

  /** Sale del puesto (una sola vez): fundido y la escena de juego cobra el premio. */
  close(): void {
    if (this.closing || !this.at.done) return;
    this.closing = true;
    this.doneBtn.setVisible(false);
    this.tweens.add({
      targets: this.shade,
      alpha: 1,
      duration: 500,
      onComplete: () => this.data$.onDone(this.at),
    });
  }

  /** Solo pruebas: estado y geometría actuales. */
  debugState() {
    return {
      mode: this.data$.def.mode,
      level: this.data$.def.level,
      slot: this.data$.def.slot,
      attempt: { ...this.at, hits: [...this.at.hits] },
      armed: this.clock >= this.armedAt,
      wheel: this.spin
        ? {
            x: BONUS_WHEEL.x,
            y: BONUS_WHEEL.y,
            r: DISC_R,
            angle: this.spin.angle,
            omega: this.spin.omega,
            targets: WHEEL_LAYOUTS[this.data$.def.level].map((t) => {
              const p = targetLocal(t);
              const c = Math.cos(this.spin!.angle);
              const s = Math.sin(this.spin!.angle);
              return { id: t.id, value: t.value, x: BONUS_WHEEL.x + (p.x * c - p.y * s) * DISC_R, y: BONUS_WHEEL.y + (p.x * s + p.y * c) * DISC_R, size: t.size * DISC_R, active: !this.at.hits.includes(t.id) };
            }),
          }
        : null,
      heads: this.gallery
        ? this.gallery.heads.map((h) => {
            const r = headRect(h, BONUS_COUNTER_Y);
            const f = HEAD_FRAMES[h.id];
            return {
              id: h.id,
              phase: h.phase,
              exposure: headExposure(h),
              hit: h.hit,
              short: h.short,
              x: h.x,
              rect: r,
              forehead: { x: r.x + f.forehead.x * r.w, y: r.y + f.forehead.y * r.h },
              accessory: f.accessory ? { x: r.x + (f.accessory.x + f.accessory.w / 2) * r.w, y: r.y + (f.accessory.y + f.accessory.h / 2) * r.h } : null,
              cheek: { x: r.x + (f.head.x + f.head.rx * 0.6) * r.w, y: r.y + (f.head.y + f.head.ry * 0.35) * r.h },
            };
          })
        : null,
      pose: this.pose,
      paused: this.paused,
      closing: this.closing,
    };
  }

  /** Solo pruebas: congela el giro (velocidad 0) para comprobar las cajas de impacto. */
  debugFreeze(freeze: boolean): void {
    if (this.spin) {
      if (freeze) {
        this.spin.omega = 0;
        this.spin.target = 0;
        this.spin.segLeft = 1e9;
      } else this.spin.segLeft = 0;
    }
  }
}
