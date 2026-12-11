import * as Phaser from 'phaser';
import { GAME_CONFIG } from '../config';
import type { Rex, RexStateName } from '../systems/rex';

/**
 * 0.14 · Rex en pantalla. Espera abajo a la izquierda (fijo en pantalla, por encima de la
 * cobertura y por debajo de los avisos), sale corriendo hacia su objetivo, salta, muerde y
 * vuelve. La lógica (estados, tiempos, mordida) vive en systems/rex; esto solo dibuja.
 *
 * Hoja de 42 fotogramas (7 estados × 6), public/assets/comun/rex/rex-sheet.webp, provisional:
 * recortada de la lámina conceptual. Mira a la derecha; «return» mira a la izquierda.
 */
const W = GAME_CONFIG.width;
const RX = GAME_CONFIG.rex;
/** Celda de la hoja (ver rex-sheet.json). */
export const REX_FRAME = { width: 215, height: 203, cols: 6 } as const;
const ROW: Record<RexStateName, number> = { idle: 0, alert: 1, run: 2, jump: 3, attack: 4, return: 5, recovery: 6 };
/** Fotogramas por segundo de cada estado (los bucles más rápidos al correr). */
const FPS: Record<RexStateName, number> = { idle: 3, alert: 14, run: 16, jump: 18, attack: 14, return: 13, recovery: 2.5 };
const LOOP: Record<RexStateName, boolean> = { idle: true, alert: false, run: true, jump: false, attack: false, return: true, recovery: false };
const DEPTH = 1556;

/** Punto de pantalla al que va Rex (pies del objetivo) y su altura en pantalla. */
export interface RexAim {
  x: number;
  y: number;
  /** Altura del objetivo en pantalla (px): Rex se escala en proporción. */
  h: number;
}

export class RexView {
  readonly sprite: Phaser.GameObjects.Sprite;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly ring: Phaser.GameObjects.Graphics;
  private last: RexAim | null = null;
  private from = { x: 0, y: 0, s: 1 };
  private shownState: RexStateName | null = null;
  private stateAt = 0;
  private hidden = false;

  constructor(private scene: Phaser.Scene) {
    this.shadow = scene.add.ellipse(0, 0, 120, 22, 0x000000, 0.35).setScrollFactor(0).setDepth(DEPTH - 1);
    this.sprite = scene.add.sprite(0, 0, 'rex', 0).setOrigin(0.5, 0.985).setScrollFactor(0).setDepth(DEPTH);
    this.ring = scene.add.graphics().setScrollFactor(0).setDepth(DEPTH + 1);
    this.place(this.rest(), 'idle', 0);
  }

  /** Sitio de reposo: abajo a la izquierda, por encima de los controles. */
  rest(): { x: number; y: number; s: number } {
    const s = (W * RX.restWidth) / 172;
    return { x: 92, y: 1086, s };
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.sprite.setVisible(!hidden);
    this.shadow.setVisible(!hidden);
    if (hidden) this.ring.clear();
  }

  private frameOf(state: RexStateName, now: number): number {
    const t = Math.max(0, now - this.stateAt) / 1000;
    let i = Math.floor(t * FPS[state]);
    i = LOOP[state] ? i % REX_FRAME.cols : Math.min(i, REX_FRAME.cols - 1);
    return ROW[state] * REX_FRAME.cols + i;
  }

  private place(p: { x: number; y: number; s: number }, state: RexStateName, now: number, flip = false): void {
    this.sprite.setPosition(p.x, p.y).setScale(p.s).setFrame(this.frameOf(state, now)).setFlipX(flip);
    this.shadow.setPosition(p.x, p.y - 2).setSize(150 * p.s, 22 * p.s);
  }

  /**
   * Dibuja a Rex en el estado actual. `aim` es dónde está ahora el objetivo (o null si ya no
   * está: se usa la última posición conocida, así nunca persigue a un muerto ni salta).
   */
  update(rex: Rex, now: number, aim: RexAim | null, readyK: number): void {
    if (this.hidden) return;
    if (rex.state !== this.shownState) {
      // Al salir, parte de donde está; al volver, desde el sitio de la mordida.
      this.from = { x: this.sprite.x, y: this.sprite.y, s: this.sprite.scaleX };
      this.shownState = rex.state;
      this.stateAt = now;
    }
    if (aim) this.last = aim;
    const rest = this.rest();
    const tgt = this.last ? { x: this.last.x - Math.sign(this.last.x - rest.x || 1) * this.last.h * 0.18, y: this.last.y, s: Math.max(0.28, Math.min(1.1, (this.last.h * 0.5) / 140)) } : rest;
    const k = Math.min(1, (now - rex.since) / Math.max(1, this.durationOf(rex.state)));
    const ease = (v: number) => v * v * (3 - 2 * v);
    const lerp = (a: { x: number; y: number; s: number }, b: { x: number; y: number; s: number }, v: number) => ({ x: a.x + (b.x - a.x) * v, y: a.y + (b.y - a.y) * v, s: a.s + (b.s - a.s) * v });
    const flipOut = tgt.x < rest.x;
    switch (rex.state) {
      case 'idle':
      case 'recovery':
      case 'alert':
        this.place(rest, rex.state, now);
        break;
      case 'run': {
        // Hasta el 80 % del camino (el salto cubre el resto).
        const p = lerp(this.from, lerp(rest, tgt, 0.8), ease(k));
        this.place(p, 'run', now, flipOut);
        break;
      }
      case 'jump': {
        const p = lerp(this.from, tgt, k);
        p.y -= Math.sin(k * Math.PI) * 90 * p.s;
        this.place(p, 'jump', now, flipOut);
        break;
      }
      case 'attack':
        this.place({ ...tgt, x: tgt.x + Math.sin(now / 45) * 4 }, 'attack', now, flipOut);
        break;
      case 'return': {
        const p = lerp(this.from, rest, ease(k));
        this.place(p, 'return', now, flipOut);
        break;
      }
    }
    this.drawRing(rex, readyK);
  }

  /** Anillo discreto bajo Rex mientras se recupera (lo mismo que el botón de huella). */
  private drawRing(rex: Rex, readyK: number): void {
    this.ring.clear();
    if (rex.state !== 'idle' || readyK >= 1) return;
    const { x, y } = this.sprite;
    this.ring.lineStyle(4, 0x000000, 0.35).strokeEllipse(x, y - 2, 120, 20);
    this.ring.lineStyle(3, 0xe8a33d, 0.8);
    this.ring.beginPath();
    const steps = 32;
    for (let i = 0; i <= steps * readyK; i++) {
      const a = -Math.PI / 2 + (i / steps) * Math.PI * 2;
      const px = x + Math.cos(a) * 60;
      const py = y - 2 + Math.sin(a) * 10;
      if (i === 0) this.ring.moveTo(px, py);
      else this.ring.lineTo(px, py);
    }
    this.ring.strokePath();
  }

  private durationOf(state: RexStateName): number {
    switch (state) {
      case 'alert':
        return RX.alertMs;
      case 'run':
        return RX.runMs;
      case 'jump':
        return RX.jumpMs;
      case 'attack':
        return RX.attackMs;
      case 'return':
        return RX.returnMs;
      case 'recovery':
        return RX.restMs;
      default:
        return 1;
    }
  }

  /** Vuelve al sitio sin animación (cambio de escena, reinicio). */
  snapHome(): void {
    this.last = null;
    this.shownState = null;
    this.place(this.rest(), 'idle', 0);
  }

  destroy(): void {
    this.sprite.destroy();
    this.shadow.destroy();
    this.ring.destroy();
  }
}
