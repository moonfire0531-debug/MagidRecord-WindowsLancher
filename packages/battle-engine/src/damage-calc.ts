/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * QbLogicAttack implementation:
 * - 1:1 5-step calcDamageByPower pipeline + FIXED_HP / RATE_DAMAGE proportional damage
 * - Exact critical x dmgMod synthesis (net-down multiply vs net-up add)
 * - 20-level ChargeRateTable x Arena 0.9 x BUFF_CHARGE (cap 5.5)
 * - Bit 12 (tier-2/3 bad status) x1.2 weakness amplification
 * - Barrier absorption with 0x8000 counter pass-through
 * - Attack / Defend MP formulas with MP_GAIN + MP_GAIN_OVER100 additive merge & MP_PLUS_BLAST
 * - Lethal check priority: existing SURVIVE lock -> new SURVIVE -> GUTS -> Death/Adversity
 */
import {
  ALIGNMENT_DAMAGE_DOWN_CONDITION,
  ALIGNMENT_WEAK_BUFF_TABLE,
  ARENA_CHARGE_DAMAGE_RATE,
  ARENA_DAMAGE_DISC_RATE,
  ARENA_DAMAGE_MAGIA_RATE,
  ATTACK_ALIGNMENT_ADD_RATE,
  ATTACK_MP_MODE_RATE_ARENA,
  ATTACK_MP_MODE_RATE_QUEST,
  ArtTrigger,
  AttackObject,
  BASE_MP_ACCELE,
  BASE_MP_BLAST,
  BASE_MP_CHARGE,
  BuffObject,
  CHARGE_RATE_TABLE,
  CRITICAL_RATE,
  CampSide,
  ConditionBadId,
  ConditionGoodId,
  ConditionKind,
  DAMAGED_BASE_MP_ARENA,
  DAMAGED_BASE_MP_QUEST,
  DiscType,
  FINAL_DAMAGE_CAP,
  FINAL_DAMAGE_FLOOR,
  FIRST_ACCELE_BONUS_MP,
  MAGIA_COMBO_BONUS,
  MAX_BONUS_FLAT_DAMAGE,
  MAX_CHARGE_DAMAGE_RATE,
  MAX_DAMAGE_MOD_TOTAL,
  MAX_WEAK_MOD_TOTAL,
  MIN_DAMAGE_MOD_TOTAL,
  MIN_WEAK_MOD_TOTAL,
  ORDER_BONUS_BLAST_DISC_TABLE,
  ORDER_BONUS_MP_TABLE,
  ResultOption,
  SkillCode,
  StatusFlag,
  UNIT_DAMAGE_DEFENCE_RATE,
  UNIT_DAMAGE_MIN,
  isBlastDisc,
} from './constants';
import {
  ArtSystem,
  getArtUnitConditionBestEffect,
  getEffectParamTotalValue,
  invokeArtUnitByBestRateSingle,
  invokeArtUnitByTriggerAll,
  scanArtUnitCondition,
  scanArtUnitConditionSelected,
} from './art-system';
import { BattleModel, BattleUnit, clampInt } from './model';
import type { Prng } from './prng';
import type { BattleHitRecord, BattleIndicateArtRecord, ParsedArtBase, ParsedArtUnit } from './types';

export interface DamageCalcInput {
  attacker: BattleUnit;
  target: BattleUnit; // Can be satellite part (uses part's defense, damages body HP)
  discType: DiscType;
  entryIndex: number; // 0, 1, 2
  art: ParsedArtBase | null; // null for normal disc attack; non-null for Skill/Magia/Doppel/Counter/Pursue
  isMagiaOrDoppel: boolean;
  isDoppel: boolean;
  isCounterOrPursue: boolean;
  magiaComboCount: number;
  consumedChargeCount: number; // >0 if Charge was consumed on this attack
  extraOptions?: number;
  onIndicate?: (rec: BattleIndicateArtRecord) => void;
}

export interface DamageCalcOutput {
  damage: number;
  alignmentRate: number;
  isCritical: boolean;
  isBarrierBlocked: boolean;
  isGuts: boolean;
  isSurvive: boolean;
  isFatal: boolean;
  options: number;
  hitRecord: BattleHitRecord;
  deadBuffResults: BattleHitRecord[];
  deadDebuffResults: BattleHitRecord[];
}

export class DamageCalculator {
  private readonly model: BattleModel;
  private readonly prng: Prng;
  private readonly artSystem: ArtSystem;

  constructor(model: BattleModel, prng: Prng, artSystem: ArtSystem) {
    this.model = model;
    this.prng = prng;
    this.artSystem = artSystem;
  }

  /**
   * Computes alignment multiplier including IMITATE_ATTRIBUTE and Bit 12 (x1.2 on weakness).
   */
  public computeAlignmentRate(
    attacker: BattleUnit,
    targetBody: BattleUnit,
    isStrongAlignment: boolean,
    rollEffects = true
  ): number {
    // Target previews must not advance the battle RNG.
    const imitate = scanArtUnitCondition(
      attacker,
      SkillCode.CONDITION_GOOD,
      ConditionKind.GOOD,
      ConditionGoodId.IMITATE_ATTRIBUTE,
      rollEffects,
      this.prng
    );
    let alignRate = this.model.getAlignmentRate(
      attacker.align,
      targetBody.align,
      isStrongAlignment,
      imitate !== null,
      attacker.side === CampSide.PLAYER
    );
    // Bit 12 (tier-2 & tier-3 bad status): x1.2 when attacker has elemental advantage
    if (alignRate > 1.0 && (targetBody.statusFlags & StatusFlag.WEAK_ALIGN_120) !== 0) {
      alignRate *= ATTACK_ALIGNMENT_ADD_RATE;
    }
    return alignRate;
  }

  /**
   * QbLogicAttack::calcDownDamage (accumulates 12 damage-down conditions)
   */
  public calcDownDamage(
    attacker: BattleUnit,
    targetBody: BattleUnit,
    discType: DiscType,
    isSkillOrMagia: boolean,
    consumedChargeCount: number
  ): number {
    let down = 0;
    // 1. Generic DAMAGE_DOWN
    down += getEffectParamTotalValue(
      targetBody,
      SkillCode.CONDITION_GOOD,
      ConditionKind.GOOD,
      ConditionGoodId.DAMAGE_DOWN,
      this.prng
    );

    // 2. Disc-type specific damage down
    if (isSkillOrMagia) {
      down += getEffectParamTotalValue(
        targetBody,
        SkillCode.CONDITION_GOOD,
        ConditionKind.GOOD,
        ConditionGoodId.DAMAGE_DOWN_NODISK,
        this.prng
      );
    } else {
      if (discType === DiscType.ACCELE) {
        down += getEffectParamTotalValue(
          targetBody,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.DAMAGE_DOWN_ACCEL,
          this.prng
        );
      } else if (isBlastDisc(discType)) {
        down += getEffectParamTotalValue(
          targetBody,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.DAMAGE_DOWN_BLAST,
          this.prng
        );
      } else if (discType === DiscType.CHARGE) {
        down += getEffectParamTotalValue(
          targetBody,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.DAMAGE_DOWN_CHARGE,
          this.prng
        );
      }
      if (consumedChargeCount > 0) {
        down += getEffectParamTotalValue(
          targetBody,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.DAMAGE_DOWN_CHARGE_DONE,
          this.prng
        );
      }
    }

    // 3. Attacker alignment specific damage down (6 alignments)
    const alignDownId = ALIGNMENT_DAMAGE_DOWN_CONDITION[attacker.align];
    if (alignDownId) {
      down += getEffectParamTotalValue(
        targetBody,
        SkillCode.CONDITION_GOOD,
        ConditionKind.GOOD,
        alignDownId,
        this.prng
      );
    }
    return down;
  }

  /**
   * Computes Charge damage multiplier (20-level table x Arena 0.9 x BUFF_CHARGE, capped at 5.5).
   */
  public computeChargeDamageMult(
    attacker: BattleUnit,
    discType: DiscType,
    chargeCount: number
  ): number {
    if (chargeCount <= 0 || discType === DiscType.CHARGE) return 1.0;
    const idx = clampInt(chargeCount, 1, 20);
    const entry = CHARGE_RATE_TABLE[idx];
    const baseRate = isBlastDisc(discType) ? entry.blastDamage : entry.acceleDamage;
    const arenaRate = this.model.isArena() ? ARENA_CHARGE_DAMAGE_RATE : 1.0;
    const buffRate = attacker.getBuffRate(BuffObject.CHARGE);
    return Math.min(baseRate * arenaRate * buffRate, MAX_CHARGE_DAMAGE_RATE);
  }

  /**
   * Computes grown disc rate from spirit enhancement / card bonuses (mpup/blast/charge).
   * In native battle.js: origBlast / origCharge / origMpup are percentage points (e.g. 10 = +10% -> 1.10).
   */
  private getGrowedDiscRate(attacker: BattleUnit, discType: DiscType): number {
    let pct = 0;
    if (isBlastDisc(discType)) pct = attacker.origBlast;
    else if (discType === DiscType.ACCELE) pct = attacker.origMpup;
    else if (discType === DiscType.CHARGE) pct = attacker.origCharge;
    if (!Number.isFinite(pct) || pct <= 0) return 1.0;
    // Handle both 0-based additive (e.g. 5 -> 1.05) and 100-based (e.g. 105 -> 1.05)
    if (pct >= 100) return pct / 100.0;
    return 1.0 + pct / 100.0;
  }

  /**
   * Executes full 5-step damage calculation and applies damage + lethal checks to target body.
   */
  public executeDamage(input: DamageCalcInput): DamageCalcOutput {
    const {
      attacker,
      target,
      discType,
      entryIndex,
      art,
      isMagiaOrDoppel,
      isDoppel,
      isCounterOrPursue,
      magiaComboCount,
      consumedChargeCount,
    } = input;

    const attackerBody = attacker.getBody();
    const targetBody = target.getBody();
    const isNormalDisc = art === null && !isCounterOrPursue;
    let options = input.extraOptions ?? 0;

    // Special case: DUMMY attack (0 damage visual hit)
    if (art && art.code === SkillCode.ATTACK && art.attackObject === AttackObject.DUMMY) {
      options |= ResultOption.DUMMY_VISUAL_HIT;
      return this.finalizeDamage(
        attackerBody,
        targetBody,
        discType,
        art,
        0,
        1.0,
        false,
        false,
        options,
        false
      );
    }

    // Special case: Proportional Fixed Damage (FIXED_HP=5 / RATE_DAMAGE=8)
    // Does NOT get absorbed by BARRIER (M4_BATTLE_LONGTAIL_SPEC §5.1)
    if (
      art &&
      art.code === SkillCode.ATTACK &&
      (art.attackObject === AttackObject.FIXED_HP || art.attackObject === AttackObject.RATE_DAMAGE)
    ) {
      const refHp = art.attackObject === AttackObject.FIXED_HP ? targetBody.maxHp : targetBody.hp;
      const fixedDmg = Math.round((art.effect * refHp) / 1000.0);
      return this.finalizeDamage(
        attackerBody,
        targetBody,
        discType,
        art,
        fixedDmg,
        1.0,
        false,
        false,
        options,
        false
      );
    }

    const onIndicate = input.onIndicate;

    // ---- Step 1: Base ATK - 0.3333 * DEF & Skill Power ----
    const defIgnoreMatch = isNormalDisc
      ? scanArtUnitCondition(
          attackerBody,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.DEFENSE_IGNORED,
          true,
          this.prng
        )
      : null;
    const defenseIgnored = defIgnoreMatch !== null;
    if (defIgnoreMatch && onIndicate) {
      onIndicate({
        indicateType: 3,
        unitUniqueId: attackerBody.uniqueId,
        artUnitId: defIgnoreMatch.artUnit.id,
        artUnitName: defIgnoreMatch.artUnit.name || '无视防御',
        artUnitIcon: defIgnoreMatch.artUnit.icon,
      });
    }

    let base = attackerBody.getAttackPower();
    if (!defenseIgnored) {
      base -= UNIT_DAMAGE_DEFENCE_RATE * target.getDefensePower();
    }

    if (art !== null) {
      let powerParam = art.effect > 0 ? art.effect : 1000;
      // AttackObject.TYPE (6): race-specific bonus replaces power when genericValue matches enemyKindType
      if (
        art.code === SkillCode.ATTACK &&
        art.attackObject === AttackObject.TYPE &&
        art.genericValue &&
        targetBody.enemyKindType === art.genericValue &&
        art.param > 0
      ) {
        powerParam = art.param;
      }

      let powerRate = powerParam / 1000.0;

      if (isMagiaOrDoppel) {
        // LINKED_MAGIA / AttackObject.LINKED_DAMAGE: HP-dependent scaling
        let linkedBonus = 0;
        if (art.code === SkillCode.ATTACK && art.attackObject === AttackObject.LINKED_DAMAGE && art.param > 0) {
          const hpRatio = attackerBody.maxHp > 0 ? attackerBody.hp / Math.max(attackerBody.hp, attackerBody.maxHp) : 1.0;
          linkedBonus += ((1.0 - hpRatio) * art.param) / 1000.0;
        }
        const linkedPassive = getArtUnitConditionBestEffect(
          attackerBody,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.LINKED_MAGIA,
          true,
          this.prng
        );
        if (linkedPassive) {
          const hpRatio = attackerBody.maxHp > 0 ? attackerBody.hp / Math.max(attackerBody.hp, attackerBody.maxHp) : 1.0;
          linkedBonus += ((1.0 - hpRatio) * linkedPassive.artBase.effect) / 1000.0;
        }

        // AttackObject.DAMAGE_UP_BADS (7): badCount * param / 1000.0
        if (art.code === SkillCode.ATTACK && art.attackObject === AttackObject.DAMAGE_UP_BADS && art.param > 0) {
          linkedBonus += (targetBody.getBadConditionTypeCount() * art.param) / 1000.0;
        }

        powerRate += linkedBonus;
        base = base * powerRate * attackerBody.getBuffRate(BuffObject.MAGIA);
        if (magiaComboCount >= 1) {
          base *= 1.0 + MAGIA_COMBO_BONUS * magiaComboCount;
        }
      } else {
        // Counter / Pursue / Active skill attack
        base = base * powerRate;
      }
    }

    // Floor base damage at 500
    base = Math.max(base, UNIT_DAMAGE_MIN);

    // ---- Step 2: Random +-5% x Alignment x Normal Disc / Charge / Order / Crit ----
    const isStrongAlignment =
      art !== null && art.code === SkillCode.ATTACK && art.attackObject === AttackObject.ALIGNMENT;
    const alignRate = this.computeAlignmentRate(attackerBody, targetBody, isStrongAlignment);
    const randFactor = 1.05 - this.prng.nextFloat() * 0.1; // [0.95, 1.05]
    let dmg = base * randFactor * alignRate;

    let critMult = 0.0;
    let isCritical = false;

    if (isNormalDisc) {
      // 1) Disc chain power rate (Combo & Puella)
      dmg *= attackerBody.discChainPowerRate;
      // 2) Charge consumption multiplier
      if (consumedChargeCount > 0 && discType !== DiscType.CHARGE) {
        dmg *= this.computeChargeDamageMult(attackerBody, discType, consumedChargeCount);
      }
      // 3) Grown disc rate (Spirit Enhancement)
      const grownRate = this.getGrowedDiscRate(attackerBody, discType);
      if (grownRate > 1.0) dmg *= grownRate;
      // 4) Blast order bonus [1.0, 1.1, 1.2]
      if (isBlastDisc(discType)) {
        dmg *= ORDER_BONUS_BLAST_DISC_TABLE[Math.min(Math.max(0, entryIndex), 2)];
      }
      // 5) Critical hit (Primitive 1: best rate single roll; blocked by IGNORE+CRITICAL via Primitive 6)
      const critMatch = invokeArtUnitByBestRateSingle(
        attackerBody,
        SkillCode.CONDITION_GOOD,
        ConditionKind.GOOD,
        ConditionGoodId.CRITICAL,
        this.prng
      );
      if (critMatch) {
        const ignoreCrit = scanArtUnitConditionSelected(
          targetBody,
          SkillCode.IGNORE,
          ConditionKind.GOOD,
          ConditionGoodId.CRITICAL,
          this.prng
        );
        if (ignoreCrit) {
          this.artSystem.consumeIgnoreIfOneShot(ignoreCrit);
          targetBody.resetParameter();
          if (onIndicate) {
            onIndicate({
              indicateType: 4,
              unitUniqueId: targetBody.uniqueId,
              artUnitId: ignoreCrit.artUnit.id,
              artUnitName: ignoreCrit.artUnit.name || '暴击无效',
              artUnitIcon: ignoreCrit.artUnit.icon,
            });
          }
        } else {
          critMult = CRITICAL_RATE;
          isCritical = true;
          if (onIndicate) {
            onIndicate({
              indicateType: 3,
              unitUniqueId: attackerBody.uniqueId,
              artUnitId: critMatch.artUnit.id,
              artUnitName: critMatch.artUnit.name || '暴击',
              artUnitIcon: critMatch.artUnit.icon,
            });
          }
        }
      }
    }

    // ---- Step 3: Damage Modifiers & Exact Critical Synthesis ----
    let dmgMod =
      attackerBody.buff[BuffObject.DAMAGE] +
      getEffectParamTotalValue(
        attackerBody,
        SkillCode.CONDITION_GOOD,
        ConditionKind.GOOD,
        ConditionGoodId.DAMAGE_UP,
        this.prng
      ) +
      (isDoppel ? attackerBody.buff[BuffObject.DOPPEL] : 0) +
      (targetBody.isCurrentConditionBad()
        ? getEffectParamTotalValue(
            attackerBody,
            SkillCode.CONDITION_GOOD,
            ConditionKind.GOOD,
            ConditionGoodId.DAMAGE_UP_BAD,
            this.prng
          )
        : 0) +
      // Targeted race damage up (LIMITED_ENEMY_TYPE)
      getEffectParamTotalValue(
        attackerBody,
        SkillCode.LIMITED_ENEMY_TYPE,
        ConditionKind.GOOD,
        ConditionGoodId.DAMAGE_UP,
        this.prng,
        (a) => !a.genericValue || a.genericValue === targetBody.enemyKindType
      ) +
      (isNormalDisc && isBlastDisc(discType) ? attackerBody.buff[BuffObject.BLAST] : 0) +
      (isNormalDisc && discType === DiscType.CHARGE ? attackerBody.buff[BuffObject.CHARGING] : 0);

    // Check IGNORE + DAMAGE_DOWN (Primitive 1: best rate single roll)
    const ignoreDmgDownMatch = invokeArtUnitByBestRateSingle(
      attackerBody,
      SkillCode.IGNORE,
      ConditionKind.GOOD,
      ConditionGoodId.DAMAGE_DOWN,
      this.prng
    );
    const ignoreDamageDown = ignoreDmgDownMatch !== null;
    if (ignoreDmgDownMatch && onIndicate) {
      onIndicate({
        indicateType: 3,
        unitUniqueId: attackerBody.uniqueId,
        artUnitId: ignoreDmgDownMatch.artUnit.id,
        artUnitName: ignoreDmgDownMatch.artUnit.name || '无视减伤',
        artUnitIcon: ignoreDmgDownMatch.artUnit.icon,
      });
    }

    if (!ignoreDamageDown) {
      dmgMod -= this.calcDownDamage(
        attackerBody,
        targetBody,
        discType,
        art !== null,
        consumedChargeCount
      );
    }

    let modMult = 0.0;
    if (dmgMod !== 0) {
      modMult = clampInt(1000 + dmgMod, MIN_DAMAGE_MOD_TOTAL, MAX_DAMAGE_MOD_TOTAL) / 1000.0;
    }

    // EXACT Critical x DamageMod rule (0xa3c390 lines 1666-1678):
    if (critMult > 0.0) {
      if (modMult === 0.0) {
        dmg *= critMult;
      } else if (modMult <= 1.0) {
        dmg *= critMult * modMult; // Net damage-down: MULTIPLY (2.0 * modMult)
      } else {
        dmg *= (critMult - 1.0) + modMult; // Net damage-up: ADD (1.0 + modMult)
      }
    } else if (modMult > 0.0) {
      dmg *= modMult;
    }

    // ---- Step 4: Bad-num amp x Weak debuffs x Arena scaling + Flat bonus -> Floor/Cap -> Barrier ----
    // 1) Target DAMAGE_UP_BAD_NUM (0x100000010)
    if (targetBody.isCurrentConditionBad()) {
      const badNumMatch = getArtUnitConditionBestEffect(
        targetBody,
        SkillCode.CONDITION_BAD,
        ConditionKind.BAD,
        ConditionBadId.DAMAGE_UP_BAD_NUM,
        false,
        this.prng,
        true
      );
      if (badNumMatch) {
        const paramPerBad = badNumMatch.artBase.effect > 0 ? badNumMatch.artBase.effect : badNumMatch.artBase.param;
        dmg *= (1000 + targetBody.getBadConditionTypeCount() * paramPerBad) / 1000.0;
      }
    }

    // 2) Target Weak debuffs (WEAK_BLAST, WEAK_CHARGE_DONE, WEAK_<ALIGN>)
    let weakEffectMult = 1.0;
    if (isNormalDisc && isBlastDisc(discType) && targetBody.buff[BuffObject.WEAK_BLAST] !== 0) {
      weakEffectMult *=
        clampInt(1000 - targetBody.buff[BuffObject.WEAK_BLAST], MIN_WEAK_MOD_TOTAL, MAX_WEAK_MOD_TOTAL) / 1000.0;
    }
    if (consumedChargeCount > 0 && targetBody.buff[BuffObject.WEAK_CHARGE_DONE] !== 0) {
      weakEffectMult *=
        clampInt(1000 - targetBody.buff[BuffObject.WEAK_CHARGE_DONE], MIN_WEAK_MOD_TOTAL, MAX_WEAK_MOD_TOTAL) / 1000.0;
    }
    const alignWeakObj = ALIGNMENT_WEAK_BUFF_TABLE[attackerBody.align];
    let alignWeakMult = 1.0;
    if (alignWeakObj && targetBody.buff[alignWeakObj] !== 0) {
      alignWeakMult =
        clampInt(1000 - targetBody.buff[alignWeakObj], MIN_WEAK_MOD_TOTAL, MAX_WEAK_MOD_TOTAL) / 1000.0;
    }
    dmg *= weakEffectMult * alignWeakMult;

    // 3) Arena global damage scaling
    if (this.model.isArena()) {
      dmg *= isMagiaOrDoppel ? ARENA_DAMAGE_MAGIA_RATE : ARENA_DAMAGE_DISC_RATE;
    }

    // 4) Bonus flat damage (ADD_DAMAGE, cap 500,000)
    const addDmgHits = invokeArtUnitByTriggerAll(attackerBody, ArtTrigger.ADD_DAMAGE, 0, this.prng);
    let flatBonus = Math.max(0, attackerBody.buff[BuffObject.ADD_DAMAGE]);
    for (const h of addDmgHits) {
      if (h.artBase.buffObject !== BuffObject.ADD_DAMAGE) {
        flatBonus += Math.max(0, h.artBase.effect);
      }
    }
    dmg += Math.min(flatBonus, MAX_BONUS_FLAT_DAMAGE);

    // 5) Final floor (re-roll 250 * [0.95, 1.05]) & cap (9,999,999)
    if (dmg > FINAL_DAMAGE_CAP) {
      dmg = FINAL_DAMAGE_CAP;
    } else if (dmg < FINAL_DAMAGE_FLOOR) {
      dmg = FINAL_DAMAGE_FLOOR * (1.05 - this.prng.nextFloat() * 0.1);
    }

    let finalDamage = Math.round(dmg);

    // Emit M5 onBeforeDamage hook
    const beforeCtx = {
      attackerUniqueId: attackerBody.uniqueId,
      targetUniqueId: targetBody.uniqueId,
      discType,
      artBase: art,
      damage: finalDamage,
      isCritical,
      alignmentRate: alignRate,
    };
    this.artSystem.plugins.emit('onBeforeDamage', beforeCtx);
    finalDamage = Math.max(0, Math.round(beforeCtx.damage));

    // 6) Barrier absorption
    let isBarrierBlocked = false;
    if (targetBody.barrierHp > 0 && finalDamage > 0) {
      const barrierRes = targetBody.applyBarrierAbsorption(finalDamage);
      finalDamage = barrierRes.finalDamage;
      if (onIndicate) {
        onIndicate({
          indicateType: 4,
          unitUniqueId: targetBody.uniqueId,
          artUnitId: 0,
          artUnitName: '护盾',
          artUnitIcon: 0,
        });
      }
      if (barrierRes.fullyBlocked) {
        isBarrierBlocked = true;
        options |= ResultOption.BARRIER_BLOCKED_ZERO | ResultOption.NO_DAMAGE_ANIME;
      }
    }

    return this.finalizeDamage(
      attackerBody,
      targetBody,
      discType,
      art,
      finalDamage,
      alignRate,
      isCritical,
      isBarrierBlocked,
      options,
      art !== null && !isCounterOrPursue,
      onIndicate
    );
  }

  /**
   * Step 5: Apply damage to HP, handle LOCK_1HP_ENEMY, SURVIVE > GUTS > Death + Adversity.
   */
  private finalizeDamage(
    attackerBody: BattleUnit,
    targetBody: BattleUnit,
    discType: DiscType,
    art: ParsedArtBase | null,
    rawDamage: number,
    alignRate: number,
    isCritical: boolean,
    isBarrierBlocked: boolean,
    initialOptions: number,
    isSkillDamage: boolean,
    onIndicate?: (rec: BattleIndicateArtRecord) => void
  ): DamageCalcOutput {
    let damage = Math.max(0, Math.trunc(rawDamage));
    let options = initialOptions;
    let isGuts = false;
    let isSurvive = false;
    let isFatal = false;
    let deadBuffResults: BattleHitRecord[] = [];
    let deadDebuffResults: BattleHitRecord[] = [];

    // LOCK_1HP_ENEMY (Bit 2 = 0x4): clamp lethal damage to hp - 1
    if ((targetBody.statusFlags & StatusFlag.LOCK_1HP_ENEMY) !== 0 && damage >= targetBody.hp) {
      damage = Math.max(0, targetBody.hp - 1);
    }

    const hpBefore = targetBody.hp;
    targetBody.hp = Math.max(0, targetBody.hp - damage);

    // Lethal check (QbLogicAttack::applyDamageCore)
    if (targetBody.hp <= 0 && !targetBody.isDead && hpBefore > 0) {
      // Priority 1: Already-active same-turn SURVIVE lock!
      if (targetBody.surviveArtUnitId !== null) {
        targetBody.hp = 1;
        damage = Math.max(0, hpBefore - 1);
        isSurvive = true;
        options |= ResultOption.GUTS_SURVIVE;
        if (onIndicate) {
          onIndicate({
            indicateType: 4,
            unitUniqueId: targetBody.uniqueId,
            artUnitId: targetBody.surviveArtUnitId,
            artUnitName: '存续',
            artUnitIcon: 0,
          });
        }
      } else {
        // Priority 2: Fresh SURVIVE (0x200000012) via Primitive 6
        const surviveMatch = scanArtUnitConditionSelected(
          targetBody,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.SURVIVE,
          this.prng
        );
        if (surviveMatch) {
          targetBody.hp = 1;
          damage = Math.max(0, hpBefore - 1);
          surviveMatch.artUnit.enabled = false;
          if (surviveMatch.act) {
            surviveMatch.act.isRemoved = true;
            surviveMatch.act.isInvalid = true;
          }
          targetBody.surviveArtUnitId = surviveMatch.artUnit.id;
          targetBody.surviveSide = attackerBody.side;
          this.artSystem.mountSurviveAutoHeal(targetBody, surviveMatch);
          isSurvive = true;
          options |= ResultOption.GUTS_SURVIVE;
          if (onIndicate) {
            onIndicate({
              indicateType: 4,
              unitUniqueId: targetBody.uniqueId,
              artUnitId: surviveMatch.artUnit.id,
              artUnitName: surviveMatch.artUnit.name || '存续',
              artUnitIcon: surviveMatch.artUnit.icon,
            });
          }
        } else {
          // Priority 3: GUTS (0x200000009) via Primitive 6
          const gutsMatch = scanArtUnitConditionSelected(
            targetBody,
            SkillCode.CONDITION_GOOD,
            ConditionKind.GOOD,
            ConditionGoodId.GUTS,
            this.prng
          );
          if (gutsMatch) {
            targetBody.hp = 1;
            damage = Math.max(0, hpBefore - 1);
            gutsMatch.artUnit.enabled = false;
            if (gutsMatch.act) {
              gutsMatch.act.isRemoved = true;
              gutsMatch.act.isInvalid = true;
            }
            isGuts = true;
            options |= ResultOption.GUTS_SURVIVE;
            if (onIndicate) {
              onIndicate({
                indicateType: 4,
                unitUniqueId: targetBody.uniqueId,
                artUnitId: gutsMatch.artUnit.id,
                artUnitName: gutsMatch.artUnit.name || '毅力',
                artUnitIcon: gutsMatch.artUnit.icon,
              });
            }
          } else {
            // Fatal!
            targetBody.hp = 0;
            targetBody.isDead = true;
            for (const part of targetBody.partUnits) part.isDead = true;
            isFatal = true;
          }
        }
      }
    }

    // Track damage statistics when enemy is damaged by player
    if (targetBody.side === CampSide.ENEMY && damage > 0) {
      this.model.recordWaveDamage(damage);
      this.model.recordTypedDamage(attackerBody.align, damage, isSkillDamage, false);
    }

    if (isFatal) {
      if (targetBody.side === CampSide.ENEMY) {
        this.model.stats.killNum += 1;
      } else {
        this.model.stats.deadNum += 1;
      }
      this.artSystem.plugins.emit('onUnitDeath', {
        unitUniqueId: targetBody.uniqueId,
        side: targetBody.side,
        killerUniqueId: attackerBody.uniqueId,
      });
      const deathRes = this.artSystem.triggerDeathAndAdversitySkills(targetBody);
      deadBuffResults = deathRes.deadBuffs;
      deadDebuffResults = deathRes.deadDebuffs;
    } else {
      targetBody.resetParameter();
    }

    if (damage === 0) {
      options |= ResultOption.NO_DAMAGE_ANIME;
    }

    this.artSystem.plugins.emit('onAfterDamage', {
      attackerUniqueId: attackerBody.uniqueId,
      targetUniqueId: targetBody.uniqueId,
      discType,
      artBase: art,
      damage,
      isCritical,
      alignmentRate: alignRate,
    });

    const hitRecord: BattleHitRecord = {
      targetUniqueId: targetBody.uniqueId,
      targetPos: targetBody.pos,
      artId: art ? art.artId : null,
      artCode: art ? art.code : null,
      damage,
      isHeal: false,
      healMp: 0,
      effectValueMp: 0,
      gaugeHp: targetBody.hp,
      gaugeMp: targetBody.mp,
      alignmentRate: alignRate,
      isCritical,
      isMiss: false,
      isEvade: false,
      isProtected: false,
      isGuts,
      isSurvive,
      isBarrierBlocked,
      isResisted: false,
      isReflected: false,
      isBadStatus: false,
      isFatal,
      options,
      artIdIgnored: null,
      discHitEffects: [],
      statusAfter: targetBody.getStatusSnapshot(art ? art.artId : null),
    };

    return {
      damage,
      alignmentRate: alignRate,
      isCritical,
      isBarrierBlocked,
      isGuts,
      isSurvive,
      isFatal,
      options,
      hitRecord,
      deadBuffResults,
      deadDebuffResults,
    };
  }

  /**
   * QbUnit::getAttackGainMp (M4_BATTLE_ENGINE_REVERSE_SPEC §3.6)
   */
  public applyNormalAttackGainMp(
    attacker: BattleUnit,
    discType: DiscType,
    entryIndex: number,
    isFirstAccele: boolean,
    consumedChargeCount: number,
    effectiveHitCellCount: number,
    onBlastMp?: (source: ParsedArtUnit) => void
  ): number {
    const b = attacker.getBody();
    if (!b.isAlive()) return 0;

    const baseMp =
      discType === DiscType.ACCELE
        ? BASE_MP_ACCELE
        : discType === DiscType.CHARGE
          ? BASE_MP_CHARGE
          : BASE_MP_BLAST;
    const modeRate = this.model.isArena()
      ? ATTACK_MP_MODE_RATE_ARENA
      : ATTACK_MP_MODE_RATE_QUEST;
    const orderBonus = ORDER_BONUS_MP_TABLE[Math.min(Math.max(0, entryIndex), 2)];
    let raw = Math.round(baseMp * modeRate * orderBonus + (isFirstAccele ? FIRST_ACCELE_BONUS_MP : 0));

    if (discType === DiscType.ACCELE) {
      raw = Math.round((raw * (1000 + b.buff[BuffObject.ACCEL])) / 1000.0);
      if (consumedChargeCount > 0) {
        const entry = CHARGE_RATE_TABLE[clampInt(consumedChargeCount, 1, 20)];
        raw = Math.floor(raw * entry.acceleMp);
      }
    }

    let gained = 0;
    if (raw > 0) {
      const adjusted = b.adjustAddedMp(raw, 1);
      gained += b.addMp(adjusted, this.model.limitMp);
    }

    // MP_PLUS_BLAST (0x20000001F): per effective hit CELL (multi-part Boss counts each cell!),
    // added DIRECTLY without adjustAddedMp scaling! (M4_BATTLE_LONGTAIL_SPEC §7.1)
    if (isBlastDisc(discType) && effectiveHitCellCount > 0) {
      let blastMpTotal = 0;
      for (let i = 0; i < effectiveHitCellCount; i++) {
        blastMpTotal += getEffectParamTotalValue(
          b,
          SkillCode.CONDITION_GOOD,
          ConditionKind.GOOD,
          ConditionGoodId.MP_PLUS_BLAST,
          this.prng,
          undefined,
          onBlastMp
        );
      }
      if (blastMpTotal > 0) {
        gained += b.addMp(blastMpTotal, this.model.limitMp);
      }
    }

    return gained;
  }

  /**
   * Defend MP gain + applyArtDamaged (trigger=12).
   * Note: Counter/Pursue skip base defend MP, but STILL invoke applyDamagedArts!
   */
  public applyDefendGainMp(
    target: BattleUnit,
    isWeakHit: boolean,
    includeBaseDefendMp: boolean
  ): number {
    const b = target.getBody();
    if (!b.isAlive()) return 0;
    let gained = 0;
    if (includeBaseDefendMp) {
      const baseDefMp = this.model.isArena() ? DAMAGED_BASE_MP_ARENA : DAMAGED_BASE_MP_QUEST;
      const adjusted = b.adjustAddedMp(baseDefMp, 2);
      gained += b.addMp(adjusted, this.model.limitMp);
    }
    gained += this.artSystem.applyDamagedArts(b, isWeakHit);
    return gained;
  }
}
