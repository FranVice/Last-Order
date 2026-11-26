import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import type { Emitter, GameEvents, HudState } from '../bridge';
import type { Sfx } from '../audio/Sfx';
import { Infected } from '../entities/Infected';
import { canFire, hurtPlayer, resolveShot, type PlayerState } from '../systems/combat';
import { planWave, type SpawnOrder } from '../systems/waves';
import { groundDistanceAt, project } from '../systems/perspective';

type Phase = 'idle' | 'break' | 'spawning' | 'over';

const BEST_KEY = 'lastorder.best';
const W = GAME_CONFIG.width;
const H = GAME_CONFIG.height;

const SUBTITLES: Record<number, string> = {
  1: 'RADIO — «…repito: cortad la carretera de servicio. Nadie sube a la estación.»',
  3: 'Las luces de la caseta siguen encendidas. Alguien estuvo aquí hace poco.',
  5: 'RADIO — «…la niebla no viene del valle. Sale de la instalación…»',
};

export interface PlayStats {
  phase: Phase;
  paused: boolean;
  wave: number;
  hp: number;
  score: number;
  kills: number;
  shots: number;
  hits: number;
  alive: number;
  pendingSpawns: number;
  /** Infectados creados en la oleada actual (para comprobar que el reinicio no duplica). */
  spawnedThisWave: number;
  elapsed: number;
  creates: number;
  updates: number;
  ageMs: number;
}

let createCount = 0;
let updates = 0;
let createdAt = 0;

export class PlayScene extends Phaser.Scene {
  private events$!: Emitter<GameEvents>;
  private sfx!: Sfx;
  private enemies: Infected[] = [];
  private queue: SpawnOrder[] = [];
  private phase: Phase = 'idle';
  private wave = 0;
  private waveSpeed = 1;
  private nextSpawnAt = 0;
  private breakUntil = 0;
  private spawnedThisWave = 0;
  private elapsed = 0;
  private lastShotAt = -Infinity;
  private player: PlayerState = { hp: GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
  private score = 0;
  private kills = 0;
  private shots = 0;
  private hits = 0;
  private headshots = 0;
  private nextGroanAt = 0;
  private paused = false;

  private fogFar!: Phaser.GameObjects.TileSprite;
  private fogNear!: Phaser.GameObjects.TileSprite;
  private hurtVignette!: Phaser.GameObjects.Image;
  private flash!: Phaser.GameObjects.Image;
  private blood!: Phaser.GameObjects.Particles.ParticleEmitter;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor() {
    super('Play');
  }

  init(data: { autostart?: boolean }): void {
    // Estado limpio en cada (re)inicio: nada se arrastra de la partida anterior.
    this.enemies = [];
    this.queue = [];
    this.phase = 'idle';
    this.wave = 0;
    this.waveSpeed = 1;
    this.nextSpawnAt = 0;
    this.breakUntil = 0;
    this.spawnedThisWave = 0;
    this.elapsed = 0;
    this.lastShotAt = -Infinity;
    this.player = { hp: GAME_CONFIG.player.maxHp, lastHurtAt: -Infinity };
    this.score = this.kills = this.shots = this.hits = this.headshots = 0;
    this.nextGroanAt = 0;
    this.paused = false;
    this.registry.set('autostart', !!data?.autostart);
  }

  create(): void {
    createCount += 1;
    updates = 0;
    createdAt = performance.now();
    this.events$ = this.registry.get('events');
    this.sfx = this.registry.get('sfx');

    // El reloj y las interpolaciones sobreviven al reinicio: se dejan siempre en marcha.
    this.time.paused = false;
    this.tweens.resumeAll();
    this.add.image(W / 2, H / 2, 'bg').setDepth(-100);

    // Niebla en dos capas: la lejana tapa a los infectados que aún están a más de ~28 m.
    this.fogFar = this.add.tileSprite(W / 2, GAME_CONFIG.view.horizonY - 30, W, 300, 'fog').setAlpha(0.75).setDepth(1000 - 28 * 10);
    this.fogNear = this.add.tileSprite(W / 2, GAME_CONFIG.view.horizonY + 90, W, 360, 'fog').setAlpha(0.32).setDepth(1000 - 9 * 10).setScale(1, 0.8);
    this.fogNear.tilePositionX = 300;

    // Llovizna fina.
    this.add
      .particles(0, -30, 'drop', {
        x: { min: -80, max: W + 80 },
        lifespan: 900,
        speedY: { min: 1500, max: 1900 },
        speedX: { min: -160, max: -110 },
        scaleY: { min: 0.6, max: 1.2 },
        alpha: { start: 0.18, end: 0.05 },
        tint: 0xbfd0dc,
        quantity: 2,
        frequency: 22,
        rotate: 5,
      })
      .setDepth(1500);

    this.blood = this.add
      .particles(0, 0, 'dot', {
        lifespan: { min: 280, max: 600 },
        speed: { min: 90, max: 420 },
        angle: { min: 200, max: 340 },
        gravityY: 1300,
        scale: { start: 0.55, end: 0.1 },
        alpha: { start: 1, end: 0 },
        tint: [0x6e0d0a, 0x8c1410, 0x4a0806],
        emitting: false,
      })
      .setDepth(1400);

    this.dust = this.add
      .particles(0, 0, 'dot', {
        lifespan: { min: 300, max: 650 },
        speed: { min: 30, max: 160 },
        angle: { min: 200, max: 340 },
        gravityY: 260,
        scale: { start: 0.45, end: 0.9 },
        alpha: { start: 0.45, end: 0 },
        tint: [0x8b8a83, 0x6d6a62],
        emitting: false,
      })
      .setDepth(1390);

    this.add.image(W / 2, H / 2, 'vignette-dark').setDisplaySize(W, H).setDepth(1600);
    this.hurtVignette = this.add.image(W / 2, H / 2, 'vignette-red').setDisplaySize(W, H).setDepth(1700).setAlpha(0);
    this.flash = this.add.image(W / 2, H + 40, 'flash').setDepth(1650).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD).setScale(2.4, 1.6);

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);

    const onBegin = () => this.begin();
    this.game.events.on('lo:begin', onBegin);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onPointerDown, this);
      this.game.events.off('lo:begin', onBegin);
      for (const e of this.enemies) e.destroy();
      this.enemies = [];
      this.sfx.stopAmbient();
    });

    this.emitHud();
    if (this.registry.get('autostart')) this.begin();
  }

  /**
   * Pausa propia (no la de Phaser): congela simulación, reloj e interpolaciones
   * pero mantiene la escena viva, de modo que reiniciar nunca la deja detenida.
   */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.time.paused = paused;
    if (paused) this.tweens.pauseAll();
    else this.tweens.resumeAll();
  }

  /** Arranca la partida (desde la pantalla de título o tras reiniciar). */
  private begin(): void {
    if (this.phase !== 'idle') return;
    this.sfx.startAmbient();
    this.startBreak(900);
  }

  private startBreak(ms: number): void {
    this.phase = 'break';
    this.breakUntil = this.elapsed + ms;
  }

  private startWave(): void {
    this.wave += 1;
    const plan = planWave(this.wave);
    this.queue = [...plan.spawns];
    this.waveSpeed = plan.speedMultiplier;
    this.spawnedThisWave = 0;
    this.nextSpawnAt = this.elapsed + (this.queue[0]?.delayMs ?? 0);
    this.phase = 'spawning';
    this.sfx.waveStart();
    this.events$.emit('wave', { wave: this.wave });
    const sub = SUBTITLES[this.wave];
    if (sub) this.events$.emit('subtitle', { text: sub, ms: 4200 });
    this.emitHud();
  }

  update(_time: number, deltaMs: number): void {
    updates += 1;
    // Se limita el paso para que una pestaña en segundo plano no provoque saltos.
    if (this.paused) return;
    const dt = Math.min(deltaMs, 50);
    this.fogFar.tilePositionX += dt * 0.012;
    this.fogNear.tilePositionX -= dt * 0.02;
    if (this.phase === 'idle' || this.phase === 'over') return;
    this.elapsed += dt;
    const now = this.elapsed;

    if (this.phase === 'break' && now >= this.breakUntil) this.startWave();

    if (this.phase === 'spawning') {
      while (this.queue.length && now >= this.nextSpawnAt && this.aliveCount() < GAME_CONFIG.waves.maxAlive) {
        const order = this.queue.shift()!;
        this.spawn(order);
        this.nextSpawnAt = now + (this.queue[0]?.delayMs ?? 0);
      }
      if (!this.queue.length && this.aliveCount() === 0) {
        this.startBreak(GAME_CONFIG.waves.breakMs);
      }
    }

    let damage = 0;
    for (const e of this.enemies) damage += e.update(dt, now);
    this.enemies = this.enemies.filter((e) => e.state !== 'dead');
    if (damage > 0) this.takeDamage(damage);

    if (now >= this.nextGroanAt && this.enemies.length) {
      const e = this.enemies[Math.floor(Math.random() * this.enemies.length)];
      if (e.alive) this.sfx.groan(e.distance / GAME_CONFIG.spawn.farDistance, this.panFor(e.sprite.x), e.kind === 'brute' ? 0.75 : e.kind === 'runner' ? 1.25 : 1);
      this.nextGroanAt = now + 1400 + Math.random() * 2200;
    }

    // Con poca vida, la viñeta roja late.
    if (this.player.hp > 0 && this.player.hp <= 30 && !this.tweens.isTweening(this.hurtVignette)) {
      this.hurtVignette.setAlpha(0.28 + 0.12 * Math.sin(now / 260));
    }
  }

  private spawn(order: SpawnOrder): void {
    this.enemies.push(new Infected(this, order.kind, order.lane, this.waveSpeed));
    this.spawnedThisWave += 1;
    this.emitHud();
  }

  private aliveCount(): number {
    let n = 0;
    for (const e of this.enemies) if (e.alive) n++;
    return n;
  }

  private panFor(x: number): number {
    return Phaser.Math.Clamp((x - W / 2) / (W / 2), -1, 1) * 0.7;
  }

  private onPointerDown(pointer: Phaser.Input.Pointer): void {
    if (this.paused || (this.phase !== 'spawning' && this.phase !== 'break')) return;
    const now = this.elapsed;
    if (!canFire(this.lastShotAt, now)) return;
    this.lastShotAt = now;
    this.shots += 1;
    const x = pointer.x;
    const y = pointer.y;
    const pan = this.panFor(x);
    this.sfx.shot(pan * 0.4);
    this.muzzle();

    const targets = this.enemies.filter((e) => e.alive).map((e) => e.target());
    const result = resolveShot(targets, x, y);
    if (!result) {
      this.missFx(x, y);
      this.sfx.miss(pan);
      this.reticle(x, y, false, false);
      this.emitHud();
      return;
    }
    const enemy = this.enemies.find((e) => e.id === result.targetId)!;
    this.hits += 1;
    if (result.headshot) this.headshots += 1;
    const died = enemy.hit(result.damage, now);
    this.sfx.hit(result.headshot, pan);
    this.bloodFx(x, y, result.headshot, enemy.sprite.displayHeight);
    this.reticle(x, y, true, result.headshot);
    if (died) {
      this.kills += 1;
      this.score += enemy.stats.score * (result.headshot ? 2 : 1);
      this.time.delayedCall(60, () => this.sfx.kill(pan));
    }
    this.emitHud();
  }

  private muzzle(): void {
    this.flash.setAlpha(0.55);
    this.tweens.killTweensOf(this.flash);
    this.tweens.add({ targets: this.flash, alpha: 0, duration: 110 });
    this.cameras.main.shake(70, 0.0025);
  }

  private bloodFx(x: number, y: number, head: boolean, targetH: number): void {
    const size = Phaser.Math.Clamp(targetH / 500, 0.5, 2.2);
    this.blood.setParticleScale(size * (head ? 0.75 : 0.55), size * 0.1);
    this.blood.explode(head ? 22 : 12, x, y);
  }

  private missFx(x: number, y: number): void {
    const d = groundDistanceAt(y);
    const size = d ? Phaser.Math.Clamp(project(d, 0).pxPerMeter / 190, 0.25, 2.5) : 0.4;
    this.dust.setParticleScale(0.4 * size, 0.9 * size);
    this.dust.explode(d ? 10 : 5, x, y);
  }

  /** Mira breve en el punto del disparo; en acierto, marcas en aspa (rojas si es a la cabeza). */
  private reticle(x: number, y: number, hit: boolean, head: boolean): void {
    const g = this.add.graphics().setDepth(1800);
    const color = head ? 0xff4a3d : hit ? 0xffffff : 0xc9c4b8;
    g.lineStyle(3, color, hit ? 1 : 0.6);
    if (hit) {
      const a = 9;
      const b = head ? 22 : 18;
      g.lineBetween(x - b, y - b, x - a, y - a);
      g.lineBetween(x + b, y - b, x + a, y - a);
      g.lineBetween(x - b, y + b, x - a, y + a);
      g.lineBetween(x + b, y + b, x + a, y + a);
    } else {
      g.strokeCircle(x, y, 13);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: hit ? 260 : 200, delay: 60, onComplete: () => g.destroy() });
  }

  private takeDamage(damage: number): void {
    const applied = hurtPlayer(this.player, damage, this.elapsed);
    if (!applied) return;
    this.sfx.hurt();
    this.cameras.main.shake(180, 0.012);
    this.tweens.killTweensOf(this.hurtVignette);
    this.hurtVignette.setAlpha(0.95);
    this.tweens.add({ targets: this.hurtVignette, alpha: this.player.hp <= 30 ? 0.3 : 0, duration: 650, ease: 'Quad.easeOut' });
    this.events$.emit('hurt', { damage: applied, hp: this.player.hp });
    this.emitHud();
    if (this.player.hp <= 0) this.gameOver();
  }

  private gameOver(): void {
    this.phase = 'over';
    this.queue = [];
    this.sfx.stopAmbient();
    this.sfx.gameOver();
    this.cameras.main.shake(400, 0.02);
    this.tweens.add({ targets: this.hurtVignette, alpha: 0.85, duration: 600 });
    let best = 0;
    try {
      best = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
    } catch {
      /* almacenamiento no disponible */
    }
    const newBest = this.score > best;
    if (newBest) {
      best = this.score;
      try {
        localStorage.setItem(BEST_KEY, String(best));
      } catch {
        /* sin almacenamiento: se ignora */
      }
    }
    this.events$.emit('subtitle', null);
    this.events$.emit('gameOver', {
      score: this.score,
      wave: this.wave,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      headshots: this.headshots,
      best,
      newBest,
    });
  }

  private emitHud(): void {
    const hud: HudState = {
      hp: this.player.hp,
      maxHp: GAME_CONFIG.player.maxHp,
      wave: this.wave,
      score: this.score,
      kills: this.kills,
      alive: this.aliveCount(),
    };
    this.events$?.emit('hud', hud);
  }

  /** Solo pruebas: aplica daño directo para llegar rápido al fin de partida. */
  debugDamage(amount: number): void {
    this.player.lastHurtAt = -Infinity;
    this.takeDamage(amount);
  }

  /** Estado para pruebas automatizadas. */
  stats(): PlayStats {
    return {
      phase: this.phase,
      paused: this.paused,
      wave: this.wave,
      hp: this.player.hp,
      score: this.score,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      alive: this.aliveCount(),
      pendingSpawns: this.queue.length,
      spawnedThisWave: this.spawnedThisWave,
      elapsed: this.elapsed,
      creates: createCount,
      updates,
      ageMs: Math.round(performance.now() - createdAt),
    };
  }

  /** Cajas de impacto actuales en coordenadas del lienzo (para pruebas). */
  targets() {
    return this.enemies.filter((e) => e.alive).map((e) => ({ ...e.target(), kind: e.kind }));
  }
}
