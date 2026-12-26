/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * QbLogicTarget implementation:
 * - 3x3 grid (1-based column-major native positions, projected by BattleUnit.getGridCoord)
 * - Multi-part Boss body deduplication (posBody -> bodyUnit)
 * - Lock-on validation -> PROVOKE (with IGNORE+PROVOKE)
 * - Normal attack Blast 5 shapes (single / H / V / Slash / BackSlash)
 * - All 18 ArtTarget shapes (ONE, SELF, CONNECT, TARGET, ALL, HORIZONTAL, VERTICAL,
 *   CROSS, X, RANDOM(N), FIRE/WATER/TIMBER/LIGHT/DARK/VOID, DYING, LIMITED)
 * - AVOID & isMissAttack independent multiplication (with IGNORE+AVOID rank compare)
 * - PROTECT 3-tier priority (CharId 100% -> Dying -> Normal) with 0x2000 counter exclusion
 */
import {
  Alignment,
  ArtFlag,
  ArtTarget,
  CampSide,
  ConditionGoodId,
  ConditionKind,
  DiscType,
  SkillCode,
  StatusFlag,
  getAlignmentFromArtTarget,
} from './constants';
import {
  getArtUnitConditionBestRank,
  invokeArtUnitByBestRateSingle,
  isCondition1000,
  isMissAttack,
  scanArtUnitCondition,
} from './art-system';
import type { BattleCamp, BattleModel, BattleUnit } from './model';
import type { Prng } from './prng';
import type { BattleIndicateArtRecord, ParsedArtBase } from './types';

export interface NormalAttackTargetResolution {
  primaryTarget: BattleUnit;
  provokeUnit: BattleUnit | null;
  protectUnit: BattleUnit | null;
  protectedUnit: BattleUnit | null;
  hitEntries: Array<{
    cellUnit: BattleUnit;  // Grid cell struck (can be satellite part for MP_PLUS_BLAST)
    bodyUnit: BattleUnit;  // Main body receiving damage
    isMiss: boolean;
    isEvade: boolean;
    isProtected: boolean;
    isProtector: boolean;
    ignoreAvoidRank: number;
  }>;
}

export function isFriendlyArtCode(code: SkillCode, art?: ParsedArtBase): boolean {
  switch (code) {
    case SkillCode.HEAL:
      return art?.healObject !== 3; // MP_DAMAGE is hostile
    case SkillCode.RESURRECT:
    case SkillCode.BUFF:
    case SkillCode.CONDITION_GOOD:
    case SkillCode.BUFF_DYING:
    case SkillCode.BUFF_HPMAX:
    case SkillCode.BUFF_PARTY_DIE:
    case SkillCode.BUFF_DIE:
    case SkillCode.IGNORE:
    case SkillCode.ENCHANT:
    case SkillCode.DRAW:
    case SkillCode.INITIAL:
    case SkillCode.DAMAGE: // DamageAlly targets allies
    case SkillCode.TURN_ALLY:
      return true;
    case SkillCode.REVOKE:
      // Revoke DEBUFF(2) or BAD(3) targets allies; Revoke BUFF(1) or GOOD(4) targets enemies
      return art?.revokeObject === 2 || art?.revokeObject === 3;
    default:
      return false;
  }
}

export class TargetResolver {
  private readonly model: BattleModel;
  private readonly prng: Prng;

  constructor(model: BattleModel, prng: Prng) {
    this.model = model;
    this.prng = prng;
  }

  /**
   * Validates lock-on target or selects a fallback living body unit from opponent camp.
   */
  public resolvePrimaryTarget(
    opponentCamp: BattleCamp,
    preferredPos: number | null | undefined
  ): BattleUnit | null {
    if (preferredPos !== null && preferredPos !== undefined) {
      const candidate = opponentCamp.getUnitByPos(preferredPos);
      if (candidate && candidate.isAlive()) {
        return candidate;
      }
    }
    // The initial reticle and Blast row/column follow the first occupied
    // cell. A multipart boss can have its body at 5 but a front cell at 1.
    let first: BattleUnit | null = null;
    for (const cell of opponentCamp.units) {
      if (cell.isAlive() && (!first || cell.pos < first.pos)) first = cell;
    }
    return first;
  }

  /**
   * QbCamp::getProvokeInMember (0xa379a4)
   * Scans all living units EXCEPT original target; if multiple trigger PROVOKE,
   * picks uniformly at random. IGNORE+PROVOKE bypasses without rank compare.
   */
  public checkProvoke(
    attacker: BattleUnit,
    opponentCamp: BattleCamp,
    originalTarget: BattleUnit
  ): BattleUnit | null {
    const ignoreProvoke = scanArtUnitCondition(
      attacker,
      SkillCode.IGNORE,
      ConditionKind.GOOD,
      ConditionGoodId.PROVOKE,
      true,
      this.prng
    );
    if (ignoreProvoke) return null;

    const origBodyId = originalTarget.getBody().uniqueId;
    const provokers: BattleUnit[] = [];
    for (const unit of opponentCamp.getLivingBodies()) {
      if (unit.uniqueId === origBodyId) continue;
      const hit = scanArtUnitCondition(
        unit,
        SkillCode.CONDITION_GOOD,
        ConditionKind.GOOD,
        ConditionGoodId.PROVOKE,
        true,
        this.prng
      );
      if (hit) provokers.push(unit);
    }
    if (provokers.length === 0) return null;
    return provokers[this.prng.nextIntExclusive(provokers.length)];
  }

  /**
   * Normal attack 3x3 cell expansion (returns struck grid cells, preserving multi-part cells
   * for Blast MP calculation while caller deduplicates bodies for HP damage).
   */
  public getNormalAttackCells(
    discType: DiscType,
    targetCell: BattleUnit,
    opponentCamp: BattleCamp
  ): BattleUnit[] {
    const { row: r0, col: c0 } = targetCell.getGridCoord();
    const livingCells = opponentCamp.units.filter((u) => u.isAlive());

    switch (discType) {
      case DiscType.BLAST_HORIZONTAL:
        return livingCells.filter((u) => u.getGridCoord().row === r0);
      case DiscType.BLAST_VERTICAL:
        return livingCells.filter((u) => u.getGridCoord().col === c0);
      case DiscType.BLAST_SLASH:
        return livingCells.filter((u) => {
          const { row, col } = u.getGridCoord();
          return row + col === r0 + c0;
        });
      case DiscType.BLAST_BACKSLASH:
        return livingCells.filter((u) => {
          const { row, col } = u.getGridCoord();
          return row - col === r0 - c0;
        });
      default:
        return [targetCell];
    }
  }

  /**
   * Full normal attack target pipeline (QbLogicTarget::resolveAttackNormal):
   * Lock-on -> Provoke -> Blast cells -> Miss/Avoid (with IGNORE+AVOID) -> 3-tier Protect.
   */
  public resolveNormalAttack(
    attacker: BattleUnit,
    discType: DiscType,
    preferredTargetPos: number | null | undefined,
    isCounterOrPursue: boolean,
    onIndicate?: (rec: BattleIndicateArtRecord) => void
  ): NormalAttackTargetResolution | null {
    const opponentCamp = this.model.getOpponentCamp(attacker.side);
    let primary = this.resolvePrimaryTarget(opponentCamp, preferredTargetPos);
    if (!primary) return null;

    let provokeUnit: BattleUnit | null = null;
    if (!isCounterOrPursue) {
      provokeUnit = this.checkProvoke(attacker, opponentCamp, primary);
      if (provokeUnit) {
        primary = provokeUnit;
        if (onIndicate) {
          onIndicate({
            indicateType: 2,
            unitUniqueId: provokeUnit.uniqueId,
            artUnitId: 0,
            artUnitName: '挑衅',
            artUnitIcon: 0,
          });
        }
      }
    }

    const cells = isCounterOrPursue
      ? [primary.getBody()]
      : this.getNormalAttackCells(discType, primary, opponentCamp);

    // Roll IGNORE+AVOID ONCE per normal attack (shared across Blast targets)
    let ignoreAvoidRank = -1;
    if (!isCounterOrPursue) {
      const igAvoid = getArtUnitConditionBestRank(
        attacker,
        SkillCode.IGNORE,
        ConditionKind.GOOD,
        ConditionGoodId.AVOID,
        true,
        this.prng
      );
      if (igAvoid) {
        ignoreAvoidRank = igAvoid.artBase.param;
      }
    }

    // Resolve Miss / Avoid per unique body (synced across all parts of a multi-part Boss)
    const bodyOutcome = new Map<number, { isMiss: boolean; isEvade: boolean }>();
    for (const cell of cells) {
      const body = cell.getBody();
      if (bodyOutcome.has(body.uniqueId)) continue;

      if (isCounterOrPursue) {
        bodyOutcome.set(body.uniqueId, { isMiss: false, isEvade: false });
        continue;
      }

      // 1. Blinding miss or 1-HP story lock enemy at hp <= 1
      const lockedAtOne =
        (body.statusFlags & StatusFlag.LOCK_1HP_ENEMY) !== 0 && body.hp <= 1;
      if (lockedAtOne || isMissAttack(attacker, this.prng)) {
        bodyOutcome.set(body.uniqueId, { isMiss: true, isEvade: false });
        continue;
      }

      // 2. AVOID (SKIPPED if target has ANY bad condition!)
      let evaded = false;
      if (!body.isCurrentConditionBad()) {
        const avoidMatch = invokeArtUnitByBestRateSingle(
          body,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.AVOID,
          this.prng
        );
        if (avoidMatch && ignoreAvoidRank < avoidMatch.artBase.param) {
          evaded = true;
          if (onIndicate) {
            onIndicate({
              indicateType: 4,
              unitUniqueId: body.uniqueId,
              artUnitId: avoidMatch.artUnit.id,
              artUnitName: avoidMatch.artUnit.name || '回避',
              artUnitIcon: avoidMatch.artUnit.icon,
            });
          }
        }
      }
      bodyOutcome.set(body.uniqueId, { isMiss: false, isEvade: evaded });
    }

    const hitEntries: NormalAttackTargetResolution['hitEntries'] = cells.map((cell) => {
      const body = cell.getBody();
      const out = bodyOutcome.get(body.uniqueId)!;
      return {
        cellUnit: cell,
        bodyUnit: body,
        isMiss: out.isMiss,
        isEvade: out.isEvade,
        isProtected: false,
        isProtector: false,
        ignoreAvoidRank,
      };
    });

    // 3-tier PROTECT scan (QbCamp::scanProtectUnit, 0xa35ff8)
    let protectUnit: BattleUnit | null = null;
    let protectedUnit: BattleUnit | null = null;

    if (!isCounterOrPursue) {
      const actuallyHitBodies: BattleUnit[] = [];
      const seenHitIds = new Set<number>();
      for (const e of hitEntries) {
        if (!e.isMiss && !e.isEvade && !seenHitIds.has(e.bodyUnit.uniqueId)) {
          seenHitIds.add(e.bodyUnit.uniqueId);
          actuallyHitBodies.push(e.bodyUnit);
        }
      }

      if (actuallyHitBodies.length > 0) {
        const protectResult = this.scanProtectUnit(
          attacker,
          opponentCamp,
          actuallyHitBodies,
          seenHitIds
        );
        if (protectResult) {
          protectUnit = protectResult.protector;
          protectedUnit = protectResult.victim;
          if (onIndicate) {
            onIndicate({
              indicateType: 2,
              unitUniqueId: protectUnit.uniqueId,
              artUnitId: 0,
              artUnitName: '援护',
              artUnitIcon: 0,
            });
          }
          for (const e of hitEntries) {
            if (e.bodyUnit.uniqueId === protectedUnit.uniqueId) {
              e.isProtected = true;
            }
          }
          hitEntries.push({
            cellUnit: protectUnit,
            bodyUnit: protectUnit,
            isMiss: false,
            isEvade: false,
            isProtected: false,
            isProtector: true,
            ignoreAvoidRank,
          });
        }
      }
    }

    return {
      primaryTarget: primary,
      provokeUnit,
      protectUnit,
      protectedUnit,
      hitEntries,
    };
  }

  /**
   * QbCamp::scanProtectUnit (strict 3-tier priority):
   * Eligible protectors: alive, isEnabledArt() (not immobile), NOT already in hit set.
   * Tier 1: CharId specific (flags & 0x20 && param === victim.charId), 100% no roll, max hp * alignRate.
   * Tier 2: Dying victim (lowest HP, tie: highest maxHp), candidates roll target===DYING(16).
   * Tier 3: Normal victim (lowest HP, tie: 50/50 random), candidates roll target===ONE(1).
   */
  private scanProtectUnit(
    attacker: BattleUnit,
    defenderCamp: BattleCamp,
    hitBodies: BattleUnit[],
    hitBodyIds: Set<number>
  ): { protector: BattleUnit; victim: BattleUnit } | null {
    const candidates = defenderCamp
      .getActionableBodies()
      .filter((u) => !hitBodyIds.has(u.uniqueId));
    if (candidates.length === 0) return null;

    const effectiveWeight = (protector: BattleUnit): number => {
      const rate = this.model.getAlignmentRate(
        protector.align,
        attacker.align,
        false,
        false,
        protector.side === CampSide.PLAYER
      );
      return protector.hp * rate;
    };

    const getProtectArts = (u: BattleUnit): ParsedArtBase[] => {
      const arts: ParsedArtBase[] = [];
      for (const act of u.artActs) {
        if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
        if (act.artBase.code === SkillCode.CONDITION_GOOD && act.artBase.condition.id === ConditionGoodId.PROTECT) {
          arts.push(act.artBase);
        }
      }
      for (const f of u.formationSkills) {
        if (!f.enabled) continue;
        for (const a of f.arts) {
          if (a.code === SkillCode.CONDITION_GOOD && a.condition.id === ConditionGoodId.PROTECT) {
            arts.push(a);
          }
        }
      }
      for (const m of u.getPassiveMemorias()) {
        if (!m.enabled) continue;
        for (const a of m.arts) {
          if (a.code === SkillCode.CONDITION_GOOD && a.condition.id === ConditionGoodId.PROTECT) {
            arts.push(a);
          }
        }
      }
      return arts;
    };

    // Tier 1: CharId-specific protect (100%, no rate roll!)
    let bestTier1: { protector: BattleUnit; victim: BattleUnit; score: number } | null = null;
    for (const protector of candidates) {
      const pArts = getProtectArts(protector);
      for (const a of pArts) {
        if ((a.flags & ArtFlag.PROTECT_CHAR_ID) !== 0 && a.param > 0) {
          const victim = hitBodies.find((v) => v.charId === a.param);
          if (victim) {
            const score = effectiveWeight(protector);
            if (!bestTier1 || score > bestTier1.score) {
              bestTier1 = { protector, victim, score };
            }
          }
        }
      }
    }
    if (bestTier1) {
      return { protector: bestTier1.protector, victim: bestTier1.victim };
    }

    // Tier 2: Dying victim protect
    const dyingVictims = hitBodies.filter((v) => v.isDying());
    if (dyingVictims.length > 0) {
      dyingVictims.sort((a, b) => a.hp - b.hp || b.maxHp - a.maxHp);
      const victim = dyingVictims[0];
      let bestTier2: { protector: BattleUnit; score: number } | null = null;
      for (const protector of candidates) {
        const pArts = getProtectArts(protector).filter((a) => a.target === ArtTarget.DYING);
        for (const a of pArts) {
          const rate = a.hasExplicitRate ? a.rate : 1000;
          if (isCondition1000(rate, a.condition, 0, this.prng)) {
            const score = effectiveWeight(protector);
            if (!bestTier2 || score > bestTier2.score) {
              bestTier2 = { protector, score };
            }
            break;
          }
        }
      }
      if (bestTier2) {
        return { protector: bestTier2.protector, victim };
      }
    }

    // Tier 3: Normal protect (lowest HP victim, tie 50/50 random)
    let chosenVictim = hitBodies[0];
    for (let i = 1; i < hitBodies.length; i++) {
      const v = hitBodies[i];
      if (v.hp < chosenVictim.hp || (v.hp === chosenVictim.hp && this.prng.nextIntExclusive(2) === 0)) {
        chosenVictim = v;
      }
    }
    let bestTier3: { protector: BattleUnit; score: number } | null = null;
    for (const protector of candidates) {
      const pArts = getProtectArts(protector).filter(
        (a) => a.target === ArtTarget.ONE || (a.target === ArtTarget.SELF && a.param === 0)
      );
      for (const a of pArts) {
        const rate = a.hasExplicitRate ? a.rate : 1000;
        if (isCondition1000(rate, a.condition, 0, this.prng)) {
          const score = effectiveWeight(protector);
          if (!bestTier3 || score > bestTier3.score) {
            bestTier3 = { protector, score };
          }
          break;
        }
      }
    }
    if (bestTier3) {
      return { protector: bestTier3.protector, victim: chosenVictim };
    }

    return null;
  }

  /**
   * Resolves all 18 ArtTarget types for Skills / Magia / Doppel / Connect.
   * For RESURRECT, selects dead bodies instead of living bodies.
   * Deduplicates multi-part Boss cells to unique body units (except RANDOM multi-hit
   * which intentionally returns repeated references for multi-hit attacks).
   */
  public resolveArtTargets(
    caster: BattleUnit,
    art: ParsedArtBase,
    lockedTargetPos: number | null | undefined,
    connectReceiver: BattleUnit | null,
    previousTargets: BattleUnit[] | null
  ): BattleUnit[] {
    const friendly = isFriendlyArtCode(art.code, art);
    const isResurrect = art.code === SkillCode.RESURRECT;
    const targetCamp = friendly
      ? this.model.getCamp(caster.side)
      : this.model.getOpponentCamp(caster.side);

    // QbTicket::resolveArts continuous lock reuse rule:
    // Reuse previous targets unless this art needs a full re-scan (ALL/H/V/CROSS/X) or switches camp/SELF/CONNECT.
    if (
      previousTargets &&
      previousTargets.length > 0 &&
      !this.needsAllUnitsAtContinuousInvoke(art.target) &&
      art.target !== ArtTarget.SELF &&
      art.target !== ArtTarget.CONNECT &&
      art.target !== ArtTarget.RANDOM &&
      !isResurrect
    ) {
      const sameCamp = previousTargets[0].side === targetCamp.side;
      if (sameCamp) {
        const alivePrev = previousTargets.filter((u) => u.isAlive());
        if (alivePrev.length > 0) return alivePrev;
      }
    }

    const poolBodies = isResurrect
      ? targetCamp.getBodyUnits().filter((u) => !u.isAlive())
      : targetCamp.getLivingBodies();

    if (art.target === ArtTarget.SELF) {
      return caster.isAlive() ? [caster.getBody()] : [];
    }
    if (art.target === ArtTarget.CONNECT) {
      if (connectReceiver && connectReceiver.isAlive()) {
        return [connectReceiver.getBody()];
      }
      return caster.isAlive() ? [caster.getBody()] : [];
    }

    if (poolBodies.length === 0) return [];

    const dedupeBodies = (cells: BattleUnit[]): BattleUnit[] => {
      const seen = new Set<number>();
      const out: BattleUnit[] = [];
      for (const c of cells) {
        const b = c.getBody();
        if (!seen.has(b.uniqueId) && (isResurrect ? !b.isAlive() : b.isAlive())) {
          seen.add(b.uniqueId);
          out.push(b);
        }
      }
      return out;
    };

    const getAnchorCell = (): BattleUnit => {
      if (lockedTargetPos !== null && lockedTargetPos !== undefined) {
        const u = targetCamp.getUnitByPos(lockedTargetPos);
        if (u && (isResurrect ? !u.isAlive() : u.isAlive())) return u;
      }
      return poolBodies[0];
    };

    switch (art.target) {
      case ArtTarget.ONE:
      case ArtTarget.TARGET:
      case ArtTarget.NONE: {
        if (friendly && !isResurrect) {
          // Friendly single target: locked ally if valid, else lowest HP ratio ally (or self)
          if (lockedTargetPos !== null && lockedTargetPos !== undefined) {
            const u = targetCamp.getUnitByPos(lockedTargetPos);
            if (u && u.isAlive()) return [u.getBody()];
          }
          const sorted = poolBodies.slice().sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp));
          return [sorted[0]];
        }
        return [getAnchorCell().getBody()];
      }

      case ArtTarget.ALL:
        return poolBodies.slice();

      case ArtTarget.HORIZONTAL: {
        const anchor = getAnchorCell();
        const r0 = anchor.getGridCoord().row;
        const cells = targetCamp.units.filter(
          (u) => (isResurrect ? !u.isAlive() : u.isAlive()) && u.getGridCoord().row === r0
        );
        return dedupeBodies(cells);
      }

      case ArtTarget.VERTICAL: {
        const anchor = getAnchorCell();
        const c0 = anchor.getGridCoord().col;
        const cells = targetCamp.units.filter(
          (u) => (isResurrect ? !u.isAlive() : u.isAlive()) && u.getGridCoord().col === c0
        );
        return dedupeBodies(cells);
      }

      case ArtTarget.CROSS: {
        const anchor = getAnchorCell();
        const { row: r0, col: c0 } = anchor.getGridCoord();
        const cells = targetCamp.units.filter((u) => {
          if (isResurrect ? u.isAlive() : !u.isAlive()) return false;
          const { row, col } = u.getGridCoord();
          return row === r0 || col === c0;
        });
        return dedupeBodies(cells);
      }

      case ArtTarget.X: {
        const anchor = getAnchorCell();
        const { row: r0, col: c0 } = anchor.getGridCoord();
        const cells = targetCamp.units.filter((u) => {
          if (isResurrect ? u.isAlive() : !u.isAlive()) return false;
          const { row, col } = u.getGridCoord();
          return (
            (row === r0 && col === c0) ||
            (row !== r0 && col !== c0 && (Math.abs(row - r0) + Math.abs(col - c0)) % 2 === 0)
          );
        });
        return dedupeBodies(cells);
      }

      case ArtTarget.RANDOM: {
        const hits = Math.max(1, art.times);
        const picked: BattleUnit[] = [];
        for (let i = 0; i < hits; i++) {
          picked.push(poolBodies[this.prng.nextIntExclusive(poolBodies.length)]);
        }
        return picked;
      }

      case ArtTarget.FIRE:
      case ArtTarget.WATER:
      case ArtTarget.TIMBER:
      case ArtTarget.LIGHT:
      case ArtTarget.DARK:
      case ArtTarget.VOID: {
        const align = getAlignmentFromArtTarget(art.target);
        return poolBodies.filter((u) => u.align === align);
      }

      case ArtTarget.DYING: {
        const dying = poolBodies.filter((u) => u.isDying());
        if (dying.length > 0) return dying;
        const sorted = poolBodies.slice().sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp));
        return [sorted[0]];
      }

      case ArtTarget.LIMITED: {
        if (art.limitedIds.length > 0) {
          return poolBodies.filter((u) => art.limitedIds.includes(u.charId));
        }
        return poolBodies.slice();
      }

      default:
        return [poolBodies[0]];
    }
  }

  public needsAllUnitsAtContinuousInvoke(target: ArtTarget): boolean {
    return (
      target === ArtTarget.ALL ||
      target === ArtTarget.HORIZONTAL ||
      target === ArtTarget.VERTICAL ||
      target === ArtTarget.CROSS ||
      target === ArtTarget.X
    );
  }
}
