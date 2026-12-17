/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Deterministic, serializable PRNG (Mulberry32) for 100% reproducible
 * battle simulation, replay, and interrupt save/restore.
 */

export interface Prng {
  nextUint32(): number;
  nextFloat(): number;
  nextInt(min: number, max: number): number;
  nextIntExclusive(max: number): number;
  getState(): number;
  setState(state: number): void;
  clone(): Prng;
}

export class Mulberry32Prng implements Prng {
  private state: number;

  constructor(seed = 0x12345678) {
    const normalized = seed >>> 0;
    this.state = normalized === 0 ? 0x9e3779b9 : normalized;
  }

  public nextUint32(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }

  /** Returns a float uniformly distributed in [0, 1). */
  public nextFloat(): number {
    return this.nextUint32() / 4294967296;
  }

  /** Returns an integer uniformly distributed in [min, max] (inclusive). */
  public nextInt(min: number, max: number): number {
    if (max <= min) return min;
    const span = max - min + 1;
    return min + (this.nextUint32() % span);
  }

  /** Returns an integer uniformly distributed in [0, max - 1]. */
  public nextIntExclusive(max: number): number {
    if (max <= 1) return 0;
    return this.nextUint32() % max;
  }

  public getState(): number {
    return this.state >>> 0;
  }

  public setState(state: number): void {
    const normalized = state >>> 0;
    this.state = normalized === 0 ? 0x9e3779b9 : normalized;
  }

  public clone(): Mulberry32Prng {
    const copy = new Mulberry32Prng(1);
    copy.setState(this.state);
    return copy;
  }
}
