/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete Art System:
 * - All 7 multi-source aggregation primitives (M4_BATTLE_LONGTAIL_SPEC §2)
 * - 5-step hostile application pipeline with RESIST / IGNORE / REFLECT_DEBUFF
 * - All 126 QbArtBehavior* longtail mechanisms
 * - M5 expansion pack registerArtEffect & lifecycle hooks registry
 */
import {
  ArtFlag,
  ArtTarget,
  ArtTrigger,
  ArtTurnObject,
  ArtUnitType,
  BuffObject,
  BUFF_OBJECT_FROM_STRING,
  CampSide,
  ConditionBadId,
  ConditionDef,
  ConditionGoodId,
  ConditionKind,
  DrawObject,
  HealObject,
  InitialObject,
  MAX_DOT_RATE,
  MAX_POISON_DAMAGE,
  MemoriaType,
  ResultOption,
  RevokeObject,
  SkillCode,
  StatusFlag,
  getConditionPrimaryStatusBit,
  packCondition,
} from './constants';
import {
  BattleCamp,
  BattleModel,
  BattleUnit,
  cloneArtBase,
  getArtEffectName,
  isBuffDebuffArt,
} from './model';
import type { Prng } from './prng';
import type {
  ActiveArtAct,
  ArtEffectContext,
  ArtEffectHandler,
  BattleHitRecord,
  BattleLifecycleHooks,
  ParsedArtBase,
  ParsedArtUnit,
} from './types';

export interface ArtSourceMatch {
  source: 'ACT' | 'FORMATION' | 'PASSIVE';
  artUnit: ParsedArtUnit;
  artBase: ParsedArtBase;
  act?: ActiveArtAct;
  remainTurn: number; // Infinity for infinite/passive
}

/**
 * QbArtUtility::isCondition1000(rate, cond, targetResist)
 * CRITICAL: RESIST (BuffObject 8) ONLY applies to abnormal statuses (cond.kind === 1)!
 * Pure subtraction: hit iff (rate - resist) > randInt(0, 999).
 */
export function isCondition1000(
  rate: number,
  cond: ConditionDef,
  targetResist: number,
  prng: Prng
): boolean {
  const resist = cond.kind === ConditionKind.BAD ? targetResist : 0;
  const effectiveRate = rate - resist;
  if (effectiveRate <= 0) return false;
  if (effectiveRate >= 1000) return true;
  return effectiveRate > prng.nextIntExclusive(1000);
}

export function getActRemainTurn(act: ActiveArtAct): number {
  if (act.artBase.turn < 1) return Number.POSITIVE_INFINITY;
  return Math.max(0, act.artBase.turn - act.elapsedTurn);
}

/**
 * Collects matching arts from a unit in either ACT->FORMATION->PASSIVE or PASSIVE->FORMATION->ACT order.
 * Strictly enforces M4_BATTLE_LONGTAIL_SPEC §2:
 * When unit is immobile (statusFlags & 0x80), active ArtActs are SKIPPED,
 * while passive memorias and formations are STILL scanned!
 */
function collectMatchingArts(
  unit: BattleUnit,
  order: 'ACT_FIRST' | 'PASSIVE_FIRST',
  predicate: (art: ParsedArtBase, source: 'ACT' | 'FORMATION' | 'PASSIVE') => boolean
): ArtSourceMatch[] {
  const b = unit.getBody();
  const immobile = (b.statusFlags & StatusFlag.IMMOBILE) !== 0;
  const results: ArtSourceMatch[] = [];

  const scanActs = (): void => {
    if (immobile) return;
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      if (predicate(act.artBase, 'ACT')) {
        results.push({
          source: 'ACT',
          artUnit: act.artUnit,
          artBase: act.artBase,
          act,
          remainTurn: getActRemainTurn(act),
        });
      }
    }
  };

  const scanFormations = (): void => {
    for (const form of b.formationSkills) {
      if (!form.enabled) continue;
      for (const art of form.arts) {
        if (predicate(art, 'FORMATION')) {
          results.push({
            source: 'FORMATION',
            artUnit: form,
            artBase: art,
            remainTurn: Number.POSITIVE_INFINITY,
          });
        }
      }
    }
  };

  const scanPassives = (): void => {
    for (const mem of b.getPassiveMemorias()) {
      if (!mem.enabled) continue;
      for (const art of mem.arts) {
        if (predicate(art, 'PASSIVE')) {
          results.push({
            source: 'PASSIVE',
            artUnit: mem,
            artBase: art,
            remainTurn: Number.POSITIVE_INFINITY,
          });
        }
      }
    }
  };

  if (order === 'ACT_FIRST') {
    scanActs();
    scanFormations();
    scanPassives();
  } else {
    scanPassives();
    scanFormations();
    scanActs();
  }
  return results;
}

function getEffectiveRollRate(art: ParsedArtBase): number {
  if (!art.hasExplicitRate && art.rate === 0) return 1000;
  return art.rate;
}

// ===========================================================================
// THE 7 MULTI-SOURCE AGGREGATION PRIMITIVES (M4_BATTLE_LONGTAIL_SPEC §2)
// ===========================================================================

/**
 * Primitive 1: QbUnit::invokeArtUnitByBestRateSingle (0xaf0e88)
 * Scan order: ArtAct -> Formation -> Passive.
 * Picks the single match with highest `rate` (tie: later overwrites), rolls ONCE.
 * Used by: CRITICAL, AVOID, IGNORE + DAMAGE_DOWN.
 */
export function invokeArtUnitByBestRateSingle(
  unit: BattleUnit,
  code: SkillCode,
  condKind: ConditionKind,
  condId: number,
  prng: Prng
): ArtSourceMatch | null {
  const targetPacked = packCondition(condKind, condId);
  const matches = collectMatchingArts(
    unit,
    'ACT_FIRST',
    (art) => art.code === code && art.condition.packed === targetPacked
  );
  if (matches.length === 0) return null;

  let best: ArtSourceMatch = matches[0];
  let bestRate = getEffectiveRollRate(best.artBase);
  for (let i = 1; i < matches.length; i++) {
    const r = getEffectiveRollRate(matches[i].artBase);
    if (r >= bestRate) {
      best = matches[i];
      bestRate = r;
    }
  }
  return isCondition1000(bestRate, best.artBase.condition, 0, prng) ? best : null;
}

/**
 * Primitive 2: QbUnit::invokeGoodConditionBySumRate (0xaf13f0)
 * Scan order: ArtAct -> Formation -> Passive.
 * Sums `rate` across all matches and rolls ONCE.
 * Used by: NO_COST_CHARGE (0x200000022).
 */
export function invokeGoodConditionBySumRate(
  unit: BattleUnit,
  condId: ConditionGoodId,
  prng: Prng
): ArtSourceMatch | null {
  const targetPacked = packCondition(ConditionKind.GOOD, condId);
  const matches = collectMatchingArts(
    unit,
    'ACT_FIRST',
    (art) => art.code === SkillCode.CONDITION_GOOD && art.condition.packed === targetPacked
  );
  if (matches.length === 0) return null;
  let sumRate = 0;
  for (const m of matches) {
    sumRate += getEffectiveRollRate(m.artBase);
  }
  return isCondition1000(sumRate, matches[0].artBase.condition, 0, prng) ? matches[0] : null;
}

/**
 * Primitive 3: QbUnit::getEffectParamTotalValue (0xaefac4)
 * Scan order: Passive -> Formation -> ArtAct.
 * Rolls each matching item independently and sums `effect` of all hits.
 * Used by: DAMAGE_UP, 12 DAMAGE_DOWN_*, DAMAGE_UP_BAD, targeted dmg up/down, MP_PLUS_BLAST.
 */
export function getEffectParamTotalValue(
  unit: BattleUnit,
  code: SkillCode,
  condKind: ConditionKind,
  condId: number,
  prng: Prng,
  filterFn?: (art: ParsedArtBase) => boolean,
  onApplied?: (source: ParsedArtUnit) => void
): number {
  const targetPacked = packCondition(condKind, condId);
  const matches = collectMatchingArts(
    unit,
    'PASSIVE_FIRST',
    (art) =>
      art.code === code &&
      art.condition.packed === targetPacked &&
      (!filterFn || filterFn(art))
  );
  let total = 0;
  for (const m of matches) {
    const rate = getEffectiveRollRate(m.artBase);
    if (isCondition1000(rate, m.artBase.condition, 0, prng)) {
      total += m.artBase.effect;
      onApplied?.(m.artUnit);
    }
  }
  return total;
}

/**
 * Primitive 4: QbUnit::invokeArtUnitByTriggerAll (0xaee508)
 * Scan order: Passive -> Formation -> ArtAct.
 * Independently rolls each item matching trigger (with optional targetResist for ENCHANT)
 * and returns ALL that hit.
 * Note: For TURN_END_DOT (18) and TURN_END_HEAL (17), active ArtActs are scanned even if immobile!
 */
export function invokeArtUnitByTriggerAll(
  unit: BattleUnit,
  trigger: ArtTrigger,
  targetResist: number,
  prng: Prng,
  predicate?: (art: ParsedArtBase) => boolean
): ArtSourceMatch[] {
  const b = unit.getBody();
  const ignoreImmobile =
    trigger === ArtTrigger.TURN_END_DOT ||
    trigger === ArtTrigger.TURN_END_HEAL ||
    trigger === ArtTrigger.DEAD ||
    trigger === ArtTrigger.PARTY_DIE ||
    trigger === ArtTrigger.DAMAGED;

  const candidates: ArtSourceMatch[] = [];
  for (const mem of b.getPassiveMemorias()) {
    if (!mem.enabled) continue;
    for (const art of mem.arts) {
      if (art.trigger === trigger && (!predicate || predicate(art))) {
        candidates.push({
          source: 'PASSIVE',
          artUnit: mem,
          artBase: art,
          remainTurn: Number.POSITIVE_INFINITY,
        });
      }
    }
  }
  for (const form of b.formationSkills) {
    if (!form.enabled) continue;
    for (const art of form.arts) {
      if (art.trigger === trigger && (!predicate || predicate(art))) {
        candidates.push({
          source: 'FORMATION',
          artUnit: form,
          artBase: art,
          remainTurn: Number.POSITIVE_INFINITY,
        });
      }
    }
  }
  if (ignoreImmobile || (b.statusFlags & StatusFlag.IMMOBILE) === 0) {
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      if (act.artBase.trigger === trigger && (!predicate || predicate(act.artBase))) {
        candidates.push({
          source: 'ACT',
          artUnit: act.artUnit,
          artBase: act.artBase,
          act,
          remainTurn: getActRemainTurn(act),
        });
      }
    }
  }

  const hits: ArtSourceMatch[] = [];
  for (const m of candidates) {
    const rate = getEffectiveRollRate(m.artBase);
    if (isCondition1000(rate, m.artBase.condition, targetResist, prng)) {
      hits.push(m);
    }
  }
  return hits;
}

/**
 * Primitive 5a: QbUnit::getArtUnitConditionBestRank
 * Picks the triggered match with highest `param` (rank).
 */
export function getArtUnitConditionBestRank(
  unit: BattleUnit,
  code: SkillCode,
  condKind: ConditionKind,
  condId: number,
  roll: boolean,
  prng: Prng,
  filterFn?: (art: ParsedArtBase) => boolean
): ArtSourceMatch | null {
  const targetPacked = packCondition(condKind, condId);
  const matches = collectMatchingArts(
    unit,
    'ACT_FIRST',
    (art) =>
      art.code === code &&
      art.condition.packed === targetPacked &&
      (!filterFn || filterFn(art))
  );
  let best: ArtSourceMatch | null = null;
  for (const m of matches) {
    if (roll) {
      const rate = getEffectiveRollRate(m.artBase);
      if (!isCondition1000(rate, m.artBase.condition, 0, prng)) continue;
    }
    if (!best || m.artBase.param > best.artBase.param) {
      best = m;
    }
  }
  return best;
}

/**
 * Primitive 5b: QbUnit::getArtUnitConditionBestEffect
 * Picks the triggered match with highest `effect`.
 */
export function getArtUnitConditionBestEffect(
  unit: BattleUnit,
  code: SkillCode,
  condKind: ConditionKind,
  condId: number,
  roll: boolean,
  prng: Prng,
  allowImmobile = false
): ArtSourceMatch | null {
  const targetPacked = packCondition(condKind, condId);
  const b = unit.getBody();
  let matches: ArtSourceMatch[];
  if (allowImmobile) {
    matches = [];
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      if (act.artBase.code === code && act.artBase.condition.packed === targetPacked) {
        matches.push({
          source: 'ACT',
          artUnit: act.artUnit,
          artBase: act.artBase,
          act,
          remainTurn: getActRemainTurn(act),
        });
      }
    }
    for (const form of b.formationSkills) {
      if (!form.enabled) continue;
      for (const art of form.arts) {
        if (art.code === code && art.condition.packed === targetPacked) {
          matches.push({ source: 'FORMATION', artUnit: form, artBase: art, remainTurn: Infinity });
        }
      }
    }
    for (const mem of b.getPassiveMemorias()) {
      if (!mem.enabled) continue;
      for (const art of mem.arts) {
        if (art.code === code && art.condition.packed === targetPacked) {
          matches.push({ source: 'PASSIVE', artUnit: mem, artBase: art, remainTurn: Infinity });
        }
      }
    }
  } else {
    matches = collectMatchingArts(
      unit,
      'ACT_FIRST',
      (art) => art.code === code && art.condition.packed === targetPacked
    );
  }

  let best: ArtSourceMatch | null = null;
  for (const m of matches) {
    if (roll) {
      const rate = getEffectiveRollRate(m.artBase);
      if (!isCondition1000(rate, m.artBase.condition, 0, prng)) continue;
    }
    if (!best || m.artBase.effect > best.artBase.effect) {
      best = m;
    }
  }
  return best;
}

/**
 * Primitive 6: QbUnit::scanArtUnitConditionSelected (0xaecc58)
 * Priority:
 *   1) Active ArtAct with smallest remainTurn (tie: largest effect)
 *   2) Formation
 *   3) Passive with largest effect
 * Used by: SURVIVE, GUTS, IGNORE + CRITICAL.
 */
export function scanArtUnitConditionSelected(
  unit: BattleUnit,
  code: SkillCode,
  condKind: ConditionKind,
  condId: number,
  prng: Prng
): ArtSourceMatch | null {
  const targetPacked = packCondition(condKind, condId);
  const matches = collectMatchingArts(
    unit,
    'ACT_FIRST',
    (art) => art.code === code && art.condition.packed === targetPacked
  );

  // Filter by rate roll
  const eligible = matches.filter((m) =>
    isCondition1000(getEffectiveRollRate(m.artBase), m.artBase.condition, 0, prng)
  );
  if (eligible.length === 0) return null;

  const acts = eligible.filter((m) => m.source === 'ACT');
  if (acts.length > 0) {
    acts.sort((a, b) => a.remainTurn - b.remainTurn || b.artBase.effect - a.artBase.effect);
    return acts[0];
  }
  const forms = eligible.filter((m) => m.source === 'FORMATION');
  if (forms.length > 0) {
    forms.sort((a, b) => b.artBase.effect - a.artBase.effect);
    return forms[0];
  }
  const passives = eligible.filter((m) => m.source === 'PASSIVE');
  passives.sort((a, b) => b.artBase.effect - a.artBase.effect);
  return passives[0];
}

/**
 * Primitive 7: QbUnit::scanArtUnitCondition (0xaec948)
 * Scan order: ArtAct -> Formation -> Passive.
 * Short-circuits on first hit.
 * Used by: DEFENSE_IGNORED, IMITATE_ATTRIBUTE, PROVOKE.
 */
export function scanArtUnitCondition(
  unit: BattleUnit,
  code: SkillCode,
  condKind: ConditionKind,
  condId: number,
  roll: boolean,
  prng: Prng
): ArtSourceMatch | null {
  const targetPacked = packCondition(condKind, condId);
  const matches = collectMatchingArts(
    unit,
    'ACT_FIRST',
    (art) => art.code === code && art.condition.packed === targetPacked
  );
  for (const m of matches) {
    if (!roll || isCondition1000(getEffectiveRollRate(m.artBase), m.artBase.condition, 0, prng)) {
      return m;
    }
  }
  return null;
}

/**
 * QbUnit::isMissAttack (0xaee0e0)
 * Independently rolls EVERY active FOG/DARKNESS/BLINDNESS (status bit 9) ArtAct
 * against `art.effect` (thousandths). If ANY hits, attack misses.
 */
export function isMissAttack(attacker: BattleUnit, prng: Prng): boolean {
  const b = attacker.getBody();
  if ((b.statusFlags & StatusFlag.MISS) === 0) return false;
  for (const act of b.artActs) {
    if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
    if (
      act.artBase.code === SkillCode.CONDITION_BAD &&
      getConditionPrimaryStatusBit(act.artBase.condition.kind, act.artBase.condition.id) === 9
    ) {
      const missRate = act.artBase.effect > 0 ? act.artBase.effect : 350;
      if (prng.nextIntExclusive(1000) < missRate) {
        return true;
      }
    }
  }
  return false;
}

// ===========================================================================
// M5 EXPANSION PACK REGISTRY & HOOKS
// ===========================================================================
export class BattlePluginRegistry {
  private readonly customEffects = new Map<string, ArtEffectHandler>();
  private readonly hooks: BattleLifecycleHooks[] = [];

  public registerArtEffect(effectCode: string, handler: ArtEffectHandler): void {
    this.customEffects.set(String(effectCode).toUpperCase(), handler);
  }

  public getArtEffect(effectCode: string): ArtEffectHandler | undefined {
    return this.customEffects.get(String(effectCode).toUpperCase());
  }

  public registerHooks(hookSet: BattleLifecycleHooks): () => void {
    this.hooks.push(hookSet);
    return () => {
      const idx = this.hooks.indexOf(hookSet);
      if (idx >= 0) this.hooks.splice(idx, 1);
    };
  }

  public emit<K extends keyof BattleLifecycleHooks>(
    event: K,
    payload: Parameters<NonNullable<BattleLifecycleHooks[K]>>[0]
  ): void {
    for (const h of this.hooks) {
      const fn = h[event] as ((p: typeof payload) => void) | undefined;
      if (typeof fn === 'function') {
        fn(payload);
      }
    }
  }
}

// ===========================================================================
// ART EXECUTION ENGINE (126 QbArtBehavior* Longtail Mechanics)
// ===========================================================================
export interface ArtExecutionCallbacks {
  onDrawRequested?: (camp: BattleCamp, caster: BattleUnit, drawObj: DrawObject) => void;
  onRecordBadStatus?: (condId: number) => void;
}

export class ArtSystem {
  public readonly model: BattleModel;
  public readonly prng: Prng;
  public readonly plugins: BattlePluginRegistry;
  public readonly callbacks: ArtExecutionCallbacks;

  constructor(
    model: BattleModel,
    prng: Prng,
    plugins: BattlePluginRegistry,
    callbacks: ArtExecutionCallbacks = {}
  ) {
    this.model = model;
    this.prng = prng;
    this.plugins = plugins;
    this.callbacks = callbacks;
  }

  /**
   * Appends a new ActiveArtAct onto target body (no overwrite/refresh: linked-list stacking).
   */
  public addArtActToUnit(
    target: BattleUnit,
    caster: BattleUnit,
    artUnit: ParsedArtUnit,
    artBase: ParsedArtBase
  ): ActiveArtAct {
    const b = target.getBody();
    const casterCampBit = caster.side === CampSide.ENEMY ? 0x10000000 : 0;
    const key = casterCampBit | (artUnit.type << 4) | (this.model.totalTurn << 8);
    // Each ArtAct owns an independent enabled wrapper so single-use consumption (Guts/Ignore/Reflect)
    // does not disable unrelated acts from the same template.
    const clonedUnit: ParsedArtUnit = {
      ...artUnit,
      enabled: true,
      arts: [artBase],
    };
    const act: ActiveArtAct = {
      instanceId: this.model.nextInstanceId++,
      key,
      casterSide: caster.side,
      casterUniqueId: caster.getBody().uniqueId,
      artUnit: clonedUnit,
      artBase: cloneArtBase(artBase, 1),
      elapsedTurn: 0,
      useCount: 0,
      isRemoved: false,
      isInvalid: false,
      isWaveOver: false,
      isViewIcon: true,
    };
    b.artActs.push(act);
    b.resetParameter();
    return act;
  }

  /**
   * Helper: creates a standard BattleHitRecord for non-damage art results.
   */
  private makeArtHitRecord(
    target: BattleUnit,
    art: ParsedArtBase,
    overrides: Partial<BattleHitRecord> = {}
  ): BattleHitRecord {
    const b = target.getBody();
    const damage = overrides.damage ?? 0;
    let options = overrides.options ?? 0;
    if (damage === 0 && !overrides.isHeal) {
      options |= ResultOption.NO_DAMAGE_ANIME;
    }
    return {
      targetUniqueId: b.uniqueId,
      targetPos: b.pos,
      artId: art.artId,
      artCode: art.code,
      damage,
      isHeal: overrides.isHeal ?? false,
      healMp: overrides.healMp ?? 0,
      effectValueMp: overrides.effectValueMp ?? 0,
      gaugeHp: b.hp,
      gaugeMp: b.mp,
      alignmentRate: 1.0,
      isCritical: false,
      isMiss: false,
      isEvade: false,
      isProtected: false,
      isGuts: false,
      isSurvive: false,
      isBarrierBlocked: false,
      isResisted: overrides.isResisted ?? false,
      isReflected: overrides.isReflected ?? false,
      isBadStatus: overrides.isBadStatus ?? false,
      isFatal: false,
      options,
      artIdIgnored: overrides.artIdIgnored ?? null,
      discHitEffects: overrides.discHitEffects ?? [],
      statusAfter: b.getStatusSnapshot(art.artId),
    };
  }

  /**
   * Friendly ArtAct application (BUFF, CONDITION_GOOD, IGNORE, ENCHANT, etc.)
   */
  public applyArtActDirect(
    caster: BattleUnit,
    target: BattleUnit,
    artUnit: ParsedArtUnit,
    art: ParsedArtBase,
    roll: boolean
  ): BattleHitRecord[] {
    const b = target.getBody();
    if (!b.isAlive()) return [];

    // Custom M5 plugin hook check
    const customHandler =
      this.plugins.getArtEffect(getArtEffectName(art)) ?? this.plugins.getArtEffect(art.rawCode);
    if (customHandler) {
      const handled = this.invokeCustomEffect(customHandler, caster, [b], artUnit, art);
      if (handled) {
        return [this.makeArtHitRecord(b, art)];
      }
    }

    // Special case: BARRIER (0x200000023) - larger overwrites smaller, smaller fails
    if (art.code === SkillCode.CONDITION_GOOD && art.condition.id === ConditionGoodId.BARRIER) {
      if (art.effect < b.barrierHp) {
        return [this.makeArtHitRecord(b, art, { isResisted: true, options: ResultOption.RESISTED_IGNORED })];
      }
      b.setBarrier(art.effect);
      this.addArtActToUnit(b, caster, artUnit, art);
      return [this.makeArtHitRecord(b, art)];
    }

    if (roll && art.hasExplicitRate) {
      if (!isCondition1000(art.rate, art.condition, 0, this.prng)) {
        return [];
      }
    }

    this.addArtActToUnit(b, caster, artUnit, art);
    return [this.makeArtHitRecord(b, art)];
  }

  /**
   * QbArtBehaviorUtility::applyArtActOpposeDirect (0xa1ef88)
   * Strict 5-step hostile application pipeline:
   * 1. Force bypass (flags & 0x1000000)
   * 2. Hit roll with RESIST (pure subtraction, ONLY for cond.kind === 1)
   * 3. Abnormal immunity (specific then general CONDITION_BAD; rank compare; consume DEBUFF/CONDITION_BAD/CRITICAL)
   * 4. Debuff immunity (IGNORE + DEBUFF, genericValue BuffObject filter; consume)
   * 5. REFLECT_DEBUFF (ONLY for isBuffDebuff(), direct apply to caster bypassing secondary resist/ignore/reflect)
   */
  public applyArtActOpposeDirect(
    caster: BattleUnit,
    target: BattleUnit,
    artUnit: ParsedArtUnit,
    art: ParsedArtBase,
    roll: boolean
  ): BattleHitRecord[] {
    const b = target.getBody();
    if (!b.isAlive()) return [];

    // Step 1: Force bypass (Field / unremovable)
    if ((art.flags & ArtFlag.FIELD_UNREMOVABLE) !== 0) {
      this.addArtActToUnit(b, caster, artUnit, art);
      const isBad = art.code === SkillCode.CONDITION_BAD;
      if (isBad) this.recordBadApplied(art.condition.id);
      return [this.makeArtHitRecord(b, art, { isBadStatus: isBad })];
    }

    // Step 2: Hit roll (miss does NOT consume immunity or reflect!)
    const shouldRoll = roll && (art.hasExplicitRate || art.code === SkillCode.CONDITION_BAD);
    if (shouldRoll) {
      const rate = getEffectiveRollRate(art);
      if (!isCondition1000(rate, art.condition, b.buff[BuffObject.RESIST], this.prng)) {
        return [
          this.makeArtHitRecord(b, art, {
            isResisted: true,
            options: ResultOption.RESISTED_IGNORED | ResultOption.NO_DAMAGE_ANIME,
          }),
        ];
      }
    }

    // Step 3: Abnormal immunity (cond.kind === 1)
    if (art.condition.kind === ConditionKind.BAD) {
      let ignoreMatch = getArtUnitConditionBestRank(
        b,
        SkillCode.IGNORE,
        ConditionKind.BAD,
        art.condition.id,
        true,
        this.prng
      );
      if (!ignoreMatch) {
        ignoreMatch = getArtUnitConditionBestRank(
          b,
          SkillCode.IGNORE,
          ConditionKind.BAD,
          ConditionBadId.CONDITION_BAD,
          true,
          this.prng
        );
      }
      if (ignoreMatch && ignoreMatch.artBase.param >= art.param) {
        this.consumeIgnoreIfOneShot(ignoreMatch);
        b.resetParameter();
        return [
          this.makeArtHitRecord(b, art, {
            isResisted: true,
            artIdIgnored: ignoreMatch.artBase.artId,
            options: ResultOption.RESISTED_IGNORED | ResultOption.NO_DAMAGE_ANIME,
          }),
        ];
      }
    }

    // Step 4: Debuff immunity (art.isBuffDebuff())
    const isDebuff = isBuffDebuffArt(art);
    if (isDebuff) {
      const ignoreDebuff = getArtUnitConditionBestRank(
        b,
        SkillCode.IGNORE,
        ConditionKind.BAD,
        ConditionBadId.DEBUFF,
        true,
        this.prng,
        (ignoreArt) => {
          if (!ignoreArt.genericValue || ignoreArt.genericValue === 'NONE') return true;
          const filterObj = BUFF_OBJECT_FROM_STRING[ignoreArt.genericValue.toUpperCase()] ?? BuffObject.NONE;
          return filterObj === BuffObject.NONE || filterObj === art.debuffObject;
        }
      );
      if (ignoreDebuff && ignoreDebuff.artBase.param >= art.param) {
        this.consumeIgnoreIfOneShot(ignoreDebuff);
        b.resetParameter();
        return [
          this.makeArtHitRecord(b, art, {
            isResisted: true,
            artIdIgnored: ignoreDebuff.artBase.artId,
            options: ResultOption.RESISTED_IGNORED | ResultOption.NO_DAMAGE_ANIME,
          }),
        ];
      }

      // Step 5: REFLECT_DEBUFF (ONLY for attribute Debuffs, NOT abnormal statuses!)
      const reflectMatch = getArtUnitConditionBestRank(
        b,
        SkillCode.CONDITION_GOOD,
        ConditionKind.GOOD,
        ConditionGoodId.REFLECT_DEBUFF,
        true,
        this.prng
      );
      if (reflectMatch) {
        this.incrementArtActUseCount(reflectMatch);
        b.resetParameter();
        const records: BattleHitRecord[] = [
          this.makeArtHitRecord(b, art, {
            isResisted: true,
            artIdIgnored: reflectMatch.artBase.artId,
            options: ResultOption.RESISTED_IGNORED | ResultOption.NO_DAMAGE_ANIME,
          }),
        ];
        const casterBody = caster.getBody();
        if (casterBody.isAlive()) {
          // Directly apply to caster, bypassing secondary resist/ignore/reflect (no ping-pong!)
          this.addArtActToUnit(casterBody, b, artUnit, art);
          records.push(
            this.makeArtHitRecord(casterBody, art, {
              isReflected: true,
              options: ResultOption.REFLECTED_RESULT | ResultOption.NO_DAMAGE_ANIME,
            })
          );
        }
        return records;
      }
    }

    // Apply effect to target
    this.addArtActToUnit(b, caster, artUnit, art);
    const isBad = art.code === SkillCode.CONDITION_BAD;
    if (isBad) {
      this.recordBadApplied(art.condition.id);
    }
    return [this.makeArtHitRecord(b, art, { isBadStatus: isBad })];
  }

  /**
   * QbArtBehaviorIgnore::invoke (0xa1c9e8)
   * Single-use consumption ONLY for DEBUFF (0x10000000E), CONDITION_BAD (0x10000000F), CRITICAL (0x200000003).
   * Specific status immunities (e.g. IGNORE+POISON) last for their turn duration.
   */
  public consumeIgnoreIfOneShot(match: ArtSourceMatch): void {
    const cond = match.artBase.condition;
    const isOneShot =
      (cond.kind === ConditionKind.BAD &&
        (cond.id === ConditionBadId.DEBUFF || cond.id === ConditionBadId.CONDITION_BAD)) ||
      (cond.kind === ConditionKind.GOOD && cond.id === ConditionGoodId.CRITICAL);
    if (!isOneShot) return;
    match.artUnit.enabled = false;
    if (match.act) {
      match.act.isRemoved = true;
      match.act.isInvalid = true;
    }
  }

  private incrementArtActUseCount(match: ArtSourceMatch): void {
    if (match.act) {
      match.act.useCount += 1;
      const limit = match.artBase.times > 0 ? match.artBase.times : 1;
      if (match.act.useCount >= limit) {
        match.act.artUnit.enabled = false;
        match.act.isRemoved = true;
        match.act.isInvalid = true;
      }
    } else {
      match.artUnit.enabled = false;
    }
  }

  /**
   * Normal attack ENCHANT (trigger=7)
   * Independent roll per enchant with target RESIST; checks specific & general IGNORE (rank);
   * NEVER triggers REFLECT_DEBUFF.
   */
  public applyEnchantOnNormalHit(
    attacker: BattleUnit,
    target: BattleUnit,
    onApplied?: (source: ParsedArtUnit) => void
  ): BattleHitRecord[] {
    const targetBody = target.getBody();
    if (!targetBody.isAlive()) return [];
    const hits = invokeArtUnitByTriggerAll(
      attacker,
      ArtTrigger.ENCHANT,
      targetBody.buff[BuffObject.RESIST],
      this.prng
    );
    const records: BattleHitRecord[] = [];
    for (const h of hits) {
      const enchantArt = h.artBase;
      if (enchantArt.condition.kind !== ConditionKind.BAD) continue;
      onApplied?.(h.artUnit);

      // Check specific & general abnormal immunity
      let ignoreMatch = getArtUnitConditionBestRank(
        targetBody,
        SkillCode.IGNORE,
        ConditionKind.BAD,
        enchantArt.condition.id,
        true,
        this.prng
      );
      if (!ignoreMatch) {
        ignoreMatch = getArtUnitConditionBestRank(
          targetBody,
          SkillCode.IGNORE,
          ConditionKind.BAD,
          ConditionBadId.CONDITION_BAD,
          true,
          this.prng
        );
      }
      if (ignoreMatch && ignoreMatch.artBase.param >= enchantArt.param) {
        this.consumeIgnoreIfOneShot(ignoreMatch);
        targetBody.resetParameter();
        records.push(
          this.makeArtHitRecord(targetBody, enchantArt, {
            isResisted: true,
            artIdIgnored: ignoreMatch.artBase.artId,
            options: ResultOption.RESISTED_IGNORED | ResultOption.NO_DAMAGE_ANIME,
          })
        );
        continue;
      }

      // Create substitute CONDITION_BAD ArtBase (trigger=0) and mount on target
      const subArt = cloneArtBase(enchantArt, 1);
      subArt.code = SkillCode.CONDITION_BAD;
      subArt.rawCode = 'CONDITION_BAD';
      subArt.trigger =
        subArt.condition.id === ConditionBadId.POISON ||
        subArt.condition.id === ConditionBadId.BURN ||
        subArt.condition.id === ConditionBadId.CURSE ||
        subArt.effect > 0
          ? ArtTrigger.TURN_END_DOT
          : ArtTrigger.ALWAYS;

      this.addArtActToUnit(targetBody, attacker, h.artUnit, subArt);
      this.recordBadApplied(subArt.condition.id);
      records.push(this.makeArtHitRecord(targetBody, subArt, { isBadStatus: true }));
    }
    return records;
  }

  /**
   * Revoke 4 types (QbUnit::detachArtActBuff & revokeConditionArts):
   * Never removes passive/formation or field/unremovable (flags & 0x1000000).
   * BAD/GOOD compare revokeArt.param (rank) >= targetArt.param (rank).
   */
  public canRevoke(act: ActiveArtAct, art: ParsedArtBase): boolean {
    const tArt = act.artBase;
    if (act.isInvalid || act.isRemoved || (tArt.flags & ArtFlag.FIELD_UNREMOVABLE) !== 0) return false;
    switch (art.revokeObject) {
      case RevokeObject.BUFF:
        return tArt.buffObject >= BuffObject.ATTACK;
      case RevokeObject.DEBUFF:
        return tArt.debuffObject >= BuffObject.ATTACK;
      case RevokeObject.BAD:
        return tArt.code === SkillCode.CONDITION_BAD &&
          tArt.condition.kind === ConditionKind.BAD && art.param >= tArt.param;
      case RevokeObject.GOOD:
        return tArt.code === SkillCode.CONDITION_GOOD &&
          tArt.condition.kind === ConditionKind.GOOD && art.param >= tArt.param;
      default:
        return false;
    }
  }

  public applyRevoke(target: BattleUnit, art: ParsedArtBase): BattleHitRecord[] {
    const b = target.getBody();
    if (!b.isAlive()) return [];
    let removedAny = false;
    for (const act of b.artActs) {
      const tArt = act.artBase;
      if (this.canRevoke(act, art)) {
        act.isInvalid = true;
        act.isRemoved = true;
        if (tArt.code === SkillCode.CONDITION_GOOD && tArt.condition.id === ConditionGoodId.BARRIER) {
          b.barrierHp = 0;
        }
        removedAny = true;
      }
    }
    if (removedAny) {
      b.removeInvalidArtActs();
    }
    return [this.makeArtHitRecord(b, art)];
  }

  /**
   * ArtTurnAlly / ArtTurnEnemy (M4_BATTLE_LONGTAIL_SPEC §4.3):
   * - Always skips infinite turns (turn < 1).
   * - Allows negative elapsedTurn!
   * - Immediately expires & removes if elapsedTurn >= turn.
   */
  public applyArtTurn(target: BattleUnit, art: ParsedArtBase): BattleHitRecord[] {
    const b = target.getBody();
    if (!b.isAlive()) return [];
    const isAlly = art.code === SkillCode.TURN_ALLY;
    let expiredAny = false;

    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      if (act.artBase.turn < 1) continue; // skip infinite

      const code = act.artBase.code;
      let matchesType = false;
      let isBuffOrGood = false;

      if (art.artTurnObject === ArtTurnObject.BUFF) {
        matchesType =
          code === SkillCode.BUFF ||
          code === SkillCode.BUFF_DYING ||
          code === SkillCode.BUFF_HPMAX ||
          code === SkillCode.BUFF_PARTY_DIE ||
          code === SkillCode.BUFF_DIE;
        isBuffOrGood = true;
      } else if (art.artTurnObject === ArtTurnObject.DEBUFF) {
        matchesType = code === SkillCode.DEBUFF || code === SkillCode.DEBUFF_DIE;
        isBuffOrGood = false;
      } else if (art.artTurnObject === ArtTurnObject.CONDITION_GOOD) {
        matchesType = code === SkillCode.CONDITION_GOOD;
        isBuffOrGood = true;
      }

      if (!matchesType) continue;

      // TURN_ALLY: BUFF/GOOD extend (elapsedTurn -= effect); DEBUFF shorten (elapsedTurn += effect)
      // TURN_ENEMY: BUFF/GOOD shorten (elapsedTurn += effect); DEBUFF extend (elapsedTurn -= effect)
      const extend = isAlly ? isBuffOrGood : !isBuffOrGood;
      if (extend) {
        act.elapsedTurn -= art.effect; // May become negative!
      } else {
        act.elapsedTurn += art.effect;
        if (act.elapsedTurn >= act.artBase.turn) {
          act.isRemoved = true;
          act.isInvalid = true;
          expiredAny = true;
        }
      }
    }

    if (expiredAny) {
      b.removeInvalidArtActs();
    }
    return [this.makeArtHitRecord(b, art)];
  }

  /**
   * Heal HP / Heal MP / MP Damage
   */
  public applyHeal(target: BattleUnit, art: ParsedArtBase): BattleHitRecord[] {
    const b = target.getBody();
    if (!b.isAlive()) return [];
    if (art.healObject === HealObject.HP) {
      const isFixed = art.param === 1;
      const healed = b.healHp(art.effect, isFixed);
      return [
        this.makeArtHitRecord(b, art, {
          damage: healed,
          isHeal: true,
          options: healed === 0 ? ResultOption.NO_DAMAGE_ANIME : 0,
        }),
      ];
    }
    if (art.healObject === HealObject.MP) {
      const isFixed = art.param === 1 || art.effect < 100; // effect in native JSON: e.g. 250 = 25.0 MP (10x)
      // Note: in catalog `HEAL:MP`, effect is thousandths of 1000 (= 10x MP directly! e.g. 250 = 250/1000 * 1000 = 250).
      // So healMp(art.effect, false) and healMp(art.effect, true) yield the exact same rawAmount!
      const gained = b.healMp(art.effect, isFixed, this.model.limitMp);
      return [
        this.makeArtHitRecord(b, art, {
          healMp: gained,
          effectValueMp: gained,
          isHeal: true,
        }),
      ];
    }
    if (art.healObject === HealObject.MP_DAMAGE) {
      const lost = b.damageMp(art.effect, this.model.limitMp);
      return [
        this.makeArtHitRecord(b, art, {
          effectValueMp: -lost,
        }),
      ];
    }
    return [];
  }

  /**
   * RESURRECT (skill revive: isContinue = false, does NOT restore one-time passives!)
   */
  public applyResurrect(target: BattleUnit, art: ParsedArtBase): BattleHitRecord[] {
    const b = target.getBody();
    if (b.isAlive()) return [];
    const reviveHp = Math.max(1, Math.round((b.maxHp * art.effect) / 1000.0));
    b.revive(reviveHp, false);
    this.model.applyAllMatchingFieldsToUnit(b);
    return [
      this.makeArtHitRecord(b, art, {
        damage: reviveHp,
        isHeal: true,
      }),
    ];
  }

  /**
   * DamageAlly (0xa1adb8): current HP ratio, strictly NON-LETHAL (leaves at least 1 HP).
   */
  public applyDamageAlly(target: BattleUnit, art: ParsedArtBase): BattleHitRecord[] {
    const b = target.getBody();
    if (!b.isAlive()) return [];
    let dmg = Math.round((art.effect * b.hp) / 1000.0);
    if (dmg >= b.hp) {
      dmg = Math.max(0, b.hp - 1);
    }
    b.hp -= dmg;
    b.resetParameter();
    return [this.makeArtHitRecord(b, art, { damage: dmg })];
  }

  /**
   * INITIAL (opening HP/MP setup, 0xa1cd2c):
   * HP: hp = trunc(maxHp * effect / 1000)
   * MP: addMp(trunc(maxMp * effect / 1000)) -- scaled by maxMp!
   */
  public applyInitialArtsForCamp(camp: BattleCamp): void {
    for (const unit of camp.getBodyUnits()) {
      if (!unit.isAlive()) continue;
      for (const mem of unit.memorias) {
        if (!mem.enabled || (mem.memoriaType !== MemoriaType.ABILITY && mem.memoriaType !== MemoriaType.STARTUP)) continue;
        for (const art of mem.arts) {
          if (art.code !== SkillCode.INITIAL) continue;
          if (art.hasExplicitRate && !isCondition1000(art.rate, art.condition, 0, this.prng)) {
            continue;
          }
          if (art.initialObject === InitialObject.HP) {
            const nextHp = Math.max(1, Math.trunc((unit.maxHp * art.effect) / 1000));
            unit.hp = Math.min(unit.maxHp, nextHp);
          } else if (art.initialObject === InitialObject.MP) {
            const addVal = Math.trunc((unit.maxMp * art.effect) / 1000);
            unit.addMp(addVal, this.model.limitMp);
          }
        }
      }
      unit.resetParameter();
    }
  }

  /**
   * SkillQuick (0x20000000C): decrement active memoria cooldowns by delta (min 0).
   */
  public applySkillQuick(unit: BattleUnit, delta = 1): boolean {
    const b = unit.getBody();
    let anyReachedZero = false;
    for (const mem of b.getActiveMemorias()) {
      if (!mem.enabled) continue;
      if (mem.cooldown > 0) {
        mem.cooldown = Math.max(0, mem.cooldown - delta);
        if (mem.cooldown === 0) anyReachedZero = true;
      }
    }
    return anyReachedZero;
  }

  /**
   * Apply on-damaged passives/acts (trigger=12):
   * - MP_PLUS_DAMAGED (0x200000020): adjustAddedMp(effect, 2) -> addMp
   * - DAMAGED_SKILL_CHARGE (0x20000000F): chargeOutSkill(100) + disable (one-shot!)
   * - MP_PLUS_WEAKED (0x20000000E): if weakHit, adjustAddedMp(effect, 2) -> addMp
   * - SKILL_QUICK_WEAKED (0x20000000D): if weakHit, chargeOutSkill(1)
   */
  public applyDamagedArts(target: BattleUnit, isWeakHit: boolean): number {
    const b = target.getBody();
    if (!b.isAlive()) return 0;
    const hits = invokeArtUnitByTriggerAll(b, ArtTrigger.DAMAGED, 0, this.prng);
    let extraMp = 0;
    for (const h of hits) {
      const condId = h.artBase.condition.id;
      if (condId === ConditionGoodId.MP_PLUS_DAMAGED) {
        const gain = b.adjustAddedMp(h.artBase.effect, 2);
        extraMp += b.addMp(gain, this.model.limitMp);
      } else if (condId === ConditionGoodId.DAMAGED_SKILL_CHARGE) {
        this.applySkillQuick(b, 100);
        h.artUnit.enabled = false;
        if (h.act) {
          h.act.isRemoved = true;
          h.act.isInvalid = true;
        }
      } else if (isWeakHit && condId === ConditionGoodId.MP_PLUS_WEAKED) {
        const gain = b.adjustAddedMp(h.artBase.effect, 2);
        extraMp += b.addMp(gain, this.model.limitMp);
      } else if (isWeakHit && condId === ConditionGoodId.SKILL_QUICK_WEAKED) {
        this.applySkillQuick(b, 1);
      }
    }
    return extraMp;
  }

  /**
   * Death skills (trigger=4: BUFF_DIE, DEBUFF_DIE) & Adversity (trigger=5: BUFF_PARTY_DIE)
   */
  public triggerDeathAndAdversitySkills(
    deadUnit: BattleUnit
  ): { deadBuffs: BattleHitRecord[]; deadDebuffs: BattleHitRecord[] } {
    const deadBuffs: BattleHitRecord[] = [];
    const deadDebuffs: BattleHitRecord[] = [];
    const allyCamp = this.model.getCamp(deadUnit.side);
    const enemyCamp = this.model.getOpponentCamp(deadUnit.side);

    // 1. Dead unit's own trigger=4 skills (BUFF_DIE -> allies, DEBUFF_DIE -> enemies)
    const deathHits = invokeArtUnitByTriggerAll(deadUnit, ArtTrigger.DEAD, 0, this.prng);
    for (const h of deathHits) {
      if (h.artBase.code === SkillCode.BUFF_DIE) {
        for (const ally of allyCamp.getLivingBodies()) {
          const recs = this.applyArtActDirect(deadUnit, ally, h.artUnit, h.artBase, false);
          for (const r of recs) {
            r.options |= ResultOption.NO_NUMBER_NO_HITFX;
            deadBuffs.push(r);
          }
        }
      } else if (h.artBase.code === SkillCode.DEBUFF_DIE) {
        for (const foe of enemyCamp.getLivingBodies()) {
          const recs = this.applyArtActOpposeDirect(deadUnit, foe, h.artUnit, h.artBase, false);
          for (const r of recs) {
            r.options |= ResultOption.NO_NUMBER_NO_HITFX;
            deadDebuffs.push(r);
          }
        }
      }
    }

    // 2. Surviving allies' trigger=5 skills (BUFF_PARTY_DIE)
    for (const ally of allyCamp.getLivingBodies()) {
      const advHits = invokeArtUnitByTriggerAll(ally, ArtTrigger.PARTY_DIE, 0, this.prng);
      for (const h of advHits) {
        const recs = this.applyArtActDirect(ally, ally, h.artUnit, h.artBase, false);
        for (const r of recs) {
          r.options |= ResultOption.NO_NUMBER_NO_HITFX;
          deadBuffs.push(r);
        }
      }
    }

    return { deadBuffs, deadDebuffs };
  }

  /**
   * Creates a one-point AUTO_HEAL ArtAct for SURVIVE (0x200000012).
   * Fires at turn end via trigger=17, scaled by maxHp (subject to Bit 13 INVALID_HEAL_HP).
   */
  public mountSurviveAutoHeal(unit: BattleUnit, sourceMatch: ArtSourceMatch): void {
    const b = unit.getBody();
    const healArt: ParsedArtBase = {
      ...cloneArtBase(sourceMatch.artBase, 1),
      code: SkillCode.CONDITION_GOOD,
      rawCode: 'CONDITION_GOOD',
      rawSub: 'AUTO_HEAL',
      target: ArtTarget.SELF,
      turn: 1,
      rate: 1000,
      hasExplicitRate: true,
      param: 0, // HP auto-heal
      condition: {
        kind: ConditionKind.GOOD,
        id: ConditionGoodId.AUTO_HEAL,
        name: 'AUTO_HEAL',
        packed: packCondition(ConditionKind.GOOD, ConditionGoodId.AUTO_HEAL),
      },
      trigger: ArtTrigger.TURN_END_HEAL,
    };
    this.addArtActToUnit(b, b, sourceMatch.artUnit, healArt);
  }

  /**
   * Executes an active/non-attack ParsedArtBase against resolved targets.
   */
  public executeNonAttackArt(
    caster: BattleUnit,
    targets: BattleUnit[],
    artUnit: ParsedArtUnit,
    art: ParsedArtBase
  ): BattleHitRecord[] {
    const records: BattleHitRecord[] = [];
    const customHandler =
      this.plugins.getArtEffect(getArtEffectName(art)) ?? this.plugins.getArtEffect(art.rawCode);
    if (customHandler) {
      const handled = this.invokeCustomEffect(customHandler, caster, targets, artUnit, art);
      if (handled) {
        for (const t of targets) {
          records.push(this.makeArtHitRecord(t, art));
        }
        return records;
      }
    }

    switch (art.code) {
      case SkillCode.HEAL:
        for (const t of targets) {
          records.push(...this.applyHeal(t, art));
        }
        break;
      case SkillCode.RESURRECT:
        for (const t of targets) {
          records.push(...this.applyResurrect(t, art));
        }
        break;
      case SkillCode.DAMAGE:
        for (const t of targets) {
          records.push(...this.applyDamageAlly(t, art));
        }
        break;
      case SkillCode.REVOKE:
        for (const t of targets) {
          records.push(...this.applyRevoke(t, art));
        }
        break;
      case SkillCode.TURN_ALLY:
      case SkillCode.TURN_ENEMY:
        for (const t of targets) {
          records.push(...this.applyArtTurn(t, art));
        }
        break;
      case SkillCode.DRAW:
        if (this.callbacks.onDrawRequested) {
          this.callbacks.onDrawRequested(this.model.getCamp(caster.side), caster, art.drawObject);
        }
        records.push(this.makeArtHitRecord(caster, art));
        break;
      case SkillCode.DEBUFF:
      case SkillCode.CONDITION_BAD:
        for (const t of targets) {
          records.push(...this.applyArtActOpposeDirect(caster, t, artUnit, art, true));
        }
        break;
      case SkillCode.BUFF:
      case SkillCode.CONDITION_GOOD:
      case SkillCode.IGNORE:
      case SkillCode.ENCHANT:
      case SkillCode.BUFF_DYING:
      case SkillCode.BUFF_HPMAX:
      case SkillCode.BUFF_PARTY_DIE:
      case SkillCode.BUFF_DIE:
      case SkillCode.DEBUFF_DIE:
      case SkillCode.LIMITED_UNIT:
      case SkillCode.LIMITED_MAP:
      case SkillCode.LIMITED_ENEMY_TYPE:
        for (const t of targets) {
          if (
            art.code === SkillCode.CONDITION_GOOD &&
            art.condition.id === ConditionGoodId.SKILL_QUICK &&
            art.turn <= 0
          ) {
            this.applySkillQuick(t, Math.max(1, art.effect || 1));
            records.push(this.makeArtHitRecord(t, art));
          } else {
            records.push(...this.applyArtActDirect(caster, t, artUnit, art, art.hasExplicitRate));
          }
        }
        break;
      default:
        break;
    }
    return records;
  }

  /**
   * QbUnit::updateTurnEvent (M4_BATTLE_ENGINE_REVERSE_SPEC §4.3)
   * Executed at the end of `endingSide`'s turn:
   * 1. Active memoria CD -1 + SKILL_QUICK extra -1
   * 2. HP Auto-Heal & MP Auto-Heal (trigger=17)
   * 3. DOT Damage (trigger=18, total rate cap 300 = 30% maxHp, single cap 10,000, lethal)
   * 4. Countdown ArtActs owned by `endingSide` across BOTH camps + clear surviveArtUnit on owner's turn end
   */
  public executeTurnEnd(
    endingSide: CampSide,
    onUnitKilledByDot: (deadUnit: BattleUnit) => {
      deadBuffs: BattleHitRecord[];
      deadDebuffs: BattleHitRecord[];
    }
  ): { healResults: BattleHitRecord[]; dotResults: BattleHitRecord[] } {
    const camp = this.model.getCamp(endingSide);
    const otherCamp = this.model.getOpponentCamp(endingSide);
    const healResults: BattleHitRecord[] = [];
    const dotResults: BattleHitRecord[] = [];

    // Step 1..3 for each living unit of the ending camp
    for (const unit of camp.getLivingBodies()) {
      // 1. Active memoria cooldown -1
      this.applySkillQuick(unit, 1);
      // Check SKILL_QUICK (0x20000000C) extra CD reduction
      const sqMatch = scanArtUnitCondition(
        unit,
        SkillCode.CONDITION_GOOD,
        ConditionKind.GOOD,
        ConditionGoodId.SKILL_QUICK,
        true,
        this.prng
      );
      if (sqMatch) {
        this.applySkillQuick(unit, 1);
      }

      // 2. AUTO_HEAL (trigger=17)
      const autoHeals = invokeArtUnitByTriggerAll(unit, ArtTrigger.TURN_END_HEAL, 0, this.prng);
      let hpHealRate = 0;
      let mpHealRate = 0;
      let sampleHpArt: ParsedArtBase | null = null;
      let sampleMpArt: ParsedArtBase | null = null;

      for (const h of autoHeals) {
        // param === 1 or sub MP indicates MP auto-heal; default param === 0 is HP auto-heal
        if (h.artBase.param === 1 || h.artBase.genericValue === 'MP') {
          mpHealRate += h.artBase.effect;
          sampleMpArt = h.artBase;
        } else {
          hpHealRate += h.artBase.effect;
          sampleHpArt = h.artBase;
        }
      }
      if (hpHealRate > 0 && sampleHpArt) {
        const healed = unit.healHp(hpHealRate, false);
        healResults.push(
          this.makeArtHitRecord(unit, sampleHpArt, {
            damage: healed,
            isHeal: true,
          })
        );
      }
      if (mpHealRate > 0 && sampleMpArt) {
        const gained = unit.healMp(mpHealRate, false, this.model.limitMp);
        healResults.push(
          this.makeArtHitRecord(unit, sampleMpArt, {
            healMp: gained,
            effectValueMp: gained,
            isHeal: true,
          })
        );
      }

      // 3. DOT (trigger=18: POISON / BURN / CURSE / non-DOT bad status with effect > 0)
      const dots = invokeArtUnitByTriggerAll(unit, ArtTrigger.TURN_END_DOT, 0, this.prng);
      if (dots.length > 0) {
        let totalDotRate = 0;
        for (const d of dots) {
          totalDotRate += Math.max(0, d.artBase.effect);
        }
        totalDotRate = Math.min(totalDotRate, MAX_DOT_RATE);
        if (totalDotRate > 0) {
          let dotDamage = Math.round((totalDotRate / 1000.0) * unit.maxHp);
          dotDamage = Math.min(dotDamage, MAX_POISON_DAMAGE);
          // LOCK_1HP_ENEMY clips lethal damage to hp - 1
          if ((unit.statusFlags & StatusFlag.LOCK_1HP_ENEMY) !== 0 && dotDamage >= unit.hp) {
            dotDamage = Math.max(0, unit.hp - 1);
          }
          // DOT does NOT get absorbed by BARRIER (M4_BATTLE_LONGTAIL_SPEC §5.1)
          unit.hp = Math.max(0, unit.hp - dotDamage);
          if (unit.side === CampSide.ENEMY) {
            this.model.recordWaveDamage(dotDamage);
            this.model.recordTypedDamage(unit.align, dotDamage, false, true);
          }
          let isFatal = false;
          if (unit.hp <= 0) {
            unit.isDead = true;
            for (const part of unit.partUnits) part.isDead = true;
            isFatal = true;
            onUnitKilledByDot(unit);
          } else {
            unit.resetParameter();
          }
          dotResults.push(
            this.makeArtHitRecord(unit, dots[0].artBase, {
              damage: dotDamage,
              isFatal,
              options: 0,
            })
          );
        }
      }
    }

    // Step 4: Countdown ArtActs owned by `endingSide` on BOTH camps (QbArtAct::checkRemove)
    const campMask = endingSide === CampSide.ENEMY ? 0x10000000 : 0;
    for (const targetCamp of [camp, otherCamp]) {
      for (const unit of targetCamp.getBodyUnits()) {
        // Clear same-turn SURVIVE lock on the ending camp's turn end
        if (unit.surviveArtUnitId !== null && unit.surviveSide === endingSide) {
          unit.surviveArtUnitId = null;
          unit.surviveSide = null;
        }
        let anyRemoved = false;
        for (const act of unit.artActs) {
          if (act.isInvalid || act.isRemoved) continue;
          if (!act.artUnit.enabled) {
            act.isRemoved = true;
            anyRemoved = true;
            continue;
          }
          if ((act.key & 0x10000000) !== campMask) continue;
          if (act.artBase.turn < 1) continue; // infinite duration
          act.elapsedTurn += 1;
          if (act.elapsedTurn >= act.artBase.turn) {
            act.isRemoved = true;
            if (
              act.artBase.code === SkillCode.CONDITION_GOOD &&
              act.artBase.condition.id === ConditionGoodId.BARRIER
            ) {
              unit.barrierHp = 0;
            }
            anyRemoved = true;
          }
        }
        if (anyRemoved) {
          unit.removeInvalidArtActs();
        }
      }
    }

    return { healResults, dotResults };
  }

  private invokeCustomEffect(
    handler: ArtEffectHandler,
    caster: BattleUnit,
    targets: BattleUnit[],
    artUnit: ParsedArtUnit,
    artBase: ParsedArtBase
  ): boolean {
    const targetMap = new Map<number, BattleUnit>();
    for (const u of this.model.getAllUnits()) {
      targetMap.set(u.uniqueId, u.getBody());
    }
    const ctx: ArtEffectContext = {
      casterUniqueId: caster.getBody().uniqueId,
      casterSide: caster.side,
      targetUniqueIds: targets.map((t) => t.getBody().uniqueId),
      artUnit,
      artBase,
      addDamage: (uid, amount) => {
        const u = targetMap.get(uid);
        if (!u || !u.isAlive() || amount <= 0) return;
        const dmg = Math.trunc(amount);
        u.hp = Math.max(0, u.hp - dmg);
        if (u.hp <= 0) {
          u.isDead = true;
          for (const part of u.partUnits) part.isDead = true;
        } else {
          u.resetParameter();
        }
      },
      addHealHp: (uid, amount) => {
        const u = targetMap.get(uid);
        if (u) u.healHp(amount, true);
      },
      addHealMp: (uid, amount) => {
        const u = targetMap.get(uid);
        if (u) u.healMp(amount, true, this.model.limitMp);
      },
      addCustomBuff: (uid, buffObj, value, turns) => {
        const u = targetMap.get(uid);
        if (!u || !u.isAlive()) return;
        const synthArt: ParsedArtBase = {
          ...cloneArtBase(artBase, 1),
          code: value >= 0 ? SkillCode.BUFF : SkillCode.DEBUFF,
          buffObject: value >= 0 ? buffObj : BuffObject.NONE,
          debuffObject: value < 0 ? buffObj : BuffObject.NONE,
          effect: Math.abs(Math.trunc(value)),
          turn: Math.trunc(turns),
        };
        this.addArtActToUnit(u, caster, artUnit, synthArt);
      },
    };
    const res = handler(ctx);
    return res !== false;
  }

  private recordBadApplied(condId: number): void {
    this.model.stats.abnormalNum += 1;
    this.model.stats.badStatusCounts[condId] =
      (this.model.stats.badStatusCounts[condId] ?? 0) + 1;
    if (this.callbacks.onRecordBadStatus) {
      this.callbacks.onRecordBadStatus(condId);
    }
  }
}
