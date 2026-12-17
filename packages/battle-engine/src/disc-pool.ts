/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * QbDiscPool implementation:
 * - Selects up to 3 living actionable units by score (Puella mark -> score 0;
 *   leader/helper 40% weight boost; standard units +16384).
 * - Collects all 5 discs per chosen unit (cyclic fill to >= 5 if fewer),
 *   shuffles via deterministic PRNG, and deals 5 discs.
 * - Supports all 6 DrawObject redraws (AGAIN, ALIGNMENT, CHARACTER, ACCEL, BLAST, CHARGE).
 */
import {
  DISC_HAND_SIZE,
  DISC_LEADER_RATE,
  DISC_POOL_MAX_UNITS,
  DiscType,
  DrawObject,
  isBlastDisc,
} from './constants';
import type { BattleCamp, BattleUnit } from './model';
import type { Prng } from './prng';
import type { DiscCard } from './types';

interface CandidateDisc {
  owner: BattleUnit;
  discType: DiscType;
  sortKey: number;
}

export class DiscPool {
  private hand: DiscCard[] = [];

  public getHand(): DiscCard[] {
    return this.hand.slice();
  }

  public setHand(cards: DiscCard[]): void {
    this.hand = cards.map((c) => ({ ...c }));
  }

  /**
   * Standard turn deal (QbDiscPool::resetUnit + entryPoolAll + deal 5).
   */
  public dealTurnHand(camp: BattleCamp, prng: Prng): DiscCard[] {
    const actionable = camp.getActionableBodies();
    if (actionable.length === 0) {
      this.hand = [];
      return [];
    }

    // Score each actionable unit (ascending sort; top 3 enter pool)
    const scored = actionable.map((unit) => {
      let score: number;
      if (unit.puellaMark === 2) {
        score = 0;
      } else {
        score = prng.nextIntExclusive(8192) + 1;
        if ((unit.leader || unit.helper) && prng.nextIntExclusive(100) < DISC_LEADER_RATE) {
          score += 8192;
        } else if (unit.puellaMark === 0) {
          score += 16384;
        }
      }
      return { unit, score };
    });

    scored.sort((a, b) => a.score - b.score || a.unit.pos - b.unit.pos);
    const chosenUnits = scored.slice(0, DISC_POOL_MAX_UNITS).map((s) => s.unit);

    // Clear Puella mark after it has been honored
    for (const u of actionable) {
      u.puellaMark = 0;
    }

    const basePool: Array<{ owner: BattleUnit; discType: DiscType }> = [];
    for (const u of chosenUnits) {
      for (const dt of u.discs) {
        basePool.push({ owner: u, discType: dt });
      }
    }

    return this.shuffleAndTakeFive(basePool, prng);
  }

  /**
   * Redraw skill (QbCamp::resetDircPoolByArt, DrawObject 0..5).
   */
  public redrawByArt(
    camp: BattleCamp,
    caster: BattleUnit,
    drawObject: DrawObject,
    prng: Prng
  ): DiscCard[] {
    if (drawObject === DrawObject.AGAIN) {
      return this.dealTurnHand(camp, prng);
    }

    const actionable = camp.getActionableBodies();
    if (actionable.length === 0) {
      this.hand = [];
      return [];
    }

    const casterBody = caster.getBody();
    const matched: Array<{ owner: BattleUnit; discType: DiscType }> = [];

    for (const u of actionable) {
      if (drawObject === DrawObject.CHARACTER && u.uniqueId !== casterBody.uniqueId) {
        continue;
      }
      if (drawObject === DrawObject.ALIGNMENT && u.align !== casterBody.align) {
        continue;
      }
      for (const dt of u.discs) {
        if (drawObject === DrawObject.ACCEL && dt !== DiscType.ACCELE) continue;
        if (drawObject === DrawObject.BLAST && !isBlastDisc(dt)) continue;
        if (drawObject === DrawObject.CHARGE && dt !== DiscType.CHARGE) continue;
        matched.push({ owner: u, discType: dt });
      }
    }

    // Fallback to standard redraw if filter matches zero discs
    if (matched.length === 0) {
      return this.dealTurnHand(camp, prng);
    }

    return this.shuffleAndTakeFive(matched, prng);
  }

  private shuffleAndTakeFive(
    basePool: Array<{ owner: BattleUnit; discType: DiscType }>,
    prng: Prng
  ): DiscCard[] {
    if (basePool.length === 0) {
      this.hand = [];
      return [];
    }

    const candidates: CandidateDisc[] = [];
    let round = 0;
    while (candidates.length < DISC_HAND_SIZE) {
      for (const item of basePool) {
        candidates.push({
          owner: item.owner,
          discType: item.discType,
          sortKey: prng.nextIntExclusive(8192) + (round << 13),
        });
      }
      round += 1;
    }

    candidates.sort((a, b) => a.sortKey - b.sortKey);
    const dealt = candidates.slice(0, DISC_HAND_SIZE);

    this.hand = dealt.map((item, idx) => ({
      discId: idx,
      ownerUniqueId: item.owner.uniqueId,
      ownerPos: item.owner.pos,
      ownerCardId: item.owner.cardId,
      discType: item.discType,
      align: item.owner.align,
    }));

    return this.getHand();
  }
}
