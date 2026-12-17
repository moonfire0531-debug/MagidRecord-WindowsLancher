/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * QbAiEnemy & QbAiPvP (also used for Player Auto-Battle):
 * - EnemyAi: max 3 actions per turn, REACT_MEMORIA / HP aiCommand parsing,
 *   active skills, Magia/Doppel priority, per-unit action quota normal attacks.
 * - PvpAi: intelligent skill casting, Magia/Doppel priority, Connect legality
 *   & ordering, Puella/same-color Combo evaluation, Charge consumption, target scoring.
 */
import {
  CampSide,
  DiscType,
  HealObject,
  SkillCode,
  StatusFlag,
  isBlastDisc,
} from './constants';
import type { DiscPool } from './disc-pool';
import type { BattleCamp, BattleModel, BattleUnit } from './model';
import type { Prng } from './prng';
import type { DiscCard, ParsedArtUnit, PlayerActionCommand } from './types';

export interface AiActiveSkillPlan {
  caster: BattleUnit;
  skillIndex: number;
  skill: ParsedArtUnit;
  targetPos: number | null;
}

export interface EnemyTurnPlan {
  skills: AiActiveSkillPlan[];
  actions: Array<
    | { kind: 'MAGIA'; caster: BattleUnit; targetPos: number | null }
    | { kind: 'DOPPEL'; caster: BattleUnit; targetPos: number | null }
    | { kind: 'ATTACK'; caster: BattleUnit; discType: DiscType; targetPos: number | null }
  >;
}

export interface PvpTurnPlan {
  skills: AiActiveSkillPlan[];
  commands: PlayerActionCommand[];
}

const MAX_ENEMY_TURN_ACTIONS = 3;

/**
 * Evaluates whether an active memoria is worth casting right now (avoids wasting pure heals at full HP
 * or revive when no allies are dead).
 */
function shouldCastSkill(
  caster: BattleUnit,
  skill: ParsedArtUnit,
  allyCamp: BattleCamp,
  opponentCamp: BattleCamp
): boolean {
  if (!skill.enabled || skill.cooldown > 0) return false;
  if (skill.arts.length === 0) return false;
  const aliveAllies = allyCamp.getLivingBodies();
  const deadAllies = allyCamp.getBodyUnits().filter((u) => !u.isAlive());
  const aliveFoes = opponentCamp.getLivingBodies();
  if (aliveFoes.length === 0) return false;

  // Skip pure resurrect skill if nobody is dead
  if (skill.arts.every((a) => a.code === SkillCode.RESURRECT)) {
    return deadAllies.length > 0;
  }

  // Skip pure HP heal skill if everyone is above 85% HP
  if (skill.arts.every((a) => a.code === SkillCode.HEAL && a.healObject === HealObject.HP)) {
    return aliveAllies.some((u) => u.hp < u.maxHp * 0.85);
  }

  // Skip pure bad-status revoke if nobody has a bad status
  if (skill.arts.every((a) => a.code === SkillCode.REVOKE && a.revokeObject === 3)) {
    return aliveAllies.some((u) => u.isCurrentConditionBad());
  }

  // Skip pure DRAW skill on enemy side
  if (caster.side === CampSide.ENEMY && skill.arts.every((a) => a.code === SkillCode.DRAW)) {
    return false;
  }

  return true;
}

/**
 * Picks best opponent target based on alignment advantage and remaining HP (prefers killable/low HP).
 */
export function selectBestTargetPos(
  model: BattleModel,
  attacker: BattleUnit,
  opponentCamp: BattleCamp,
  prng: Prng
): number | null {
  const living = opponentCamp.getLivingBodies();
  if (living.length === 0) return null;

  let bestScore = -Infinity;
  let bestUnits: BattleUnit[] = [];

  for (const target of living) {
    const alignRate = model.getAlignmentRate(
      attacker.align,
      target.align,
      false,
      false,
      attacker.side === CampSide.PLAYER
    );
    const hpRatio = target.maxHp > 0 ? target.hp / target.maxHp : 1;
    // Prefer strong alignment, low HP ratio, and targets not locked at 1 HP
    let score = alignRate * 100 + (1 - hpRatio) * 35;
    if ((target.statusFlags & StatusFlag.LOCK_1HP_ENEMY) !== 0 && target.hp <= 1) {
      score -= 200;
    }
    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestUnits = [target];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestUnits.push(target);
    }
  }

  const chosen = bestUnits[prng.nextIntExclusive(bestUnits.length)];
  return chosen ? chosen.pos : living[0].pos;
}

/**
 * QbAiEnemy: Standard quest enemy AI (max 3 actions per turn, aiCommand support).
 */
export function planEnemyTurn(
  model: BattleModel,
  prng: Prng,
  turnNumber: number
): EnemyTurnPlan {
  const enemyCamp = model.enemyCamp;
  const playerCamp = model.playerCamp;
  const skills: AiActiveSkillPlan[] = [];
  const actions: EnemyTurnPlan['actions'] = [];

  const actionable = enemyCamp.getActionableBodies();
  if (actionable.length === 0 || playerCamp.isAllDead()) {
    return { skills, actions };
  }

  // Step 0: Process QbAiCommandAnalyzer (REACT_MEMORIA_<turn>_<memoriaId>)
  for (const enemy of actionable) {
    for (const react of enemy.aiReactRules) {
      if (!react.triggered && react.triggerTurn === turnNumber) {
        const activeMem = enemy.getActiveMemorias().find((m) => m.id === react.memoriaId);
        if (activeMem) {
          activeMem.cooldown = 0;
          activeMem.enabled = true;
          react.triggered = true;
        }
      }
    }
  }

  // Step 1: Active skills (if HP threshold met and not BAN_SKILL)
  for (const enemy of actionable) {
    if ((enemy.statusFlags & StatusFlag.BAN_SKILL) !== 0) continue;
    if (enemy.aiHpThreshold !== null && enemy.maxHp > 0) {
      const hpPct = (enemy.hp * 100) / enemy.maxHp;
      if (hpPct > enemy.aiHpThreshold) continue;
    }
    const actives = enemy.getActiveMemorias();
    for (let idx = 0; idx < actives.length; idx++) {
      const skill = actives[idx];
      if (!shouldCastSkill(enemy, skill, enemyCamp, playerCamp)) continue;
      // Only cast up to 1 active skill per enemy per turn unless forced by REACT_MEMORIA
      const targetPos = selectBestTargetPos(model, enemy, playerCamp, prng);
      skills.push({ caster: enemy, skillIndex: idx, skill, targetPos });
      break;
    }
  }

  // Step 2: Round 1 - Magia / Doppel (each counts as 1 action toward MAX_ENEMY_TURN_ACTIONS = 3)
  let remainingQuota = MAX_ENEMY_TURN_ACTIONS;
  const usedByUnit = new Map<number, number>();

  for (const enemy of actionable) {
    if (remainingQuota <= 0) break;
    if (enemy.canCastDoppel(model.consumeDoppelMp)) {
      actions.push({
        kind: 'DOPPEL',
        caster: enemy,
        targetPos: selectBestTargetPos(model, enemy, playerCamp, prng),
      });
      usedByUnit.set(enemy.uniqueId, (usedByUnit.get(enemy.uniqueId) ?? 0) + 1);
      remainingQuota -= 1;
    } else if (enemy.canCastMagia()) {
      actions.push({
        kind: 'MAGIA',
        caster: enemy,
        targetPos: selectBestTargetPos(model, enemy, playerCamp, prng),
      });
      usedByUnit.set(enemy.uniqueId, (usedByUnit.get(enemy.uniqueId) ?? 0) + 1);
      remainingQuota -= 1;
    }
  }

  // Step 3: Round 2 - Fill remaining quota with normal attacks according to per-unit actionQuota
  const unitOrder = actionable.slice();
  // Shuffle enemy turn order deterministically
  for (let i = unitOrder.length - 1; i > 0; i--) {
    const j = prng.nextIntExclusive(i + 1);
    const tmp = unitOrder[i];
    unitOrder[i] = unitOrder[j];
    unitOrder[j] = tmp;
  }

  let progressed = true;
  while (remainingQuota > 0 && progressed) {
    progressed = false;
    for (const enemy of unitOrder) {
      if (remainingQuota <= 0) break;
      const used = usedByUnit.get(enemy.uniqueId) ?? 0;
      if (used >= enemy.actionQuota) continue;
      const discPool = enemy.discs.length > 0 ? enemy.discs : [DiscType.ACCELE];
      const discType = discPool[prng.nextIntExclusive(discPool.length)];
      actions.push({
        kind: 'ATTACK',
        caster: enemy,
        discType,
        targetPos: selectBestTargetPos(model, enemy, playerCamp, prng),
      });
      usedByUnit.set(enemy.uniqueId, used + 1);
      remainingQuota -= 1;
      progressed = true;
    }
  }

  return { skills, actions };
}

/**
 * Checks whether 3 discs form a same-color Combo.
 */
function getDiscColorCategory(dt: DiscType): 'ACCELE' | 'BLAST' | 'CHARGE' | 'OTHER' {
  if (dt === DiscType.ACCELE) return 'ACCELE';
  if (dt === DiscType.CHARGE) return 'CHARGE';
  if (isBlastDisc(dt)) return 'BLAST';
  return 'OTHER';
}

/**
 * QbAiPvP: Used for Player Auto-Battle and Arena Enemy Mirror AI.
 */
export function planPvpTurn(
  model: BattleModel,
  side: CampSide,
  discPool: DiscPool,
  prng: Prng
): PvpTurnPlan {
  const allyCamp = model.getCamp(side);
  const opponentCamp = model.getOpponentCamp(side);
  const skills: AiActiveSkillPlan[] = [];
  const commands: PlayerActionCommand[] = [];

  const actionable = allyCamp.getActionableBodies();
  if (actionable.length === 0 || opponentCamp.isAllDead()) {
    return { skills, commands };
  }

  // Step 1: Plan useful active skills (skipping pointless heals/revives)
  for (const unit of actionable) {
    if ((unit.statusFlags & StatusFlag.BAN_SKILL) !== 0) continue;
    const actives = unit.getActiveMemorias();
    for (let idx = 0; idx < actives.length; idx++) {
      const skill = actives[idx];
      if (!shouldCastSkill(unit, skill, allyCamp, opponentCamp)) continue;
      const targetPos = selectBestTargetPos(model, unit, opponentCamp, prng);
      skills.push({ caster: unit, skillIndex: idx, skill, targetPos });
    }
  }

  // Step 2: Check Magia / Doppel availability
  const magiaCasters: Array<{ unit: BattleUnit; isDoppel: boolean }> = [];
  for (const unit of actionable) {
    if (unit.canCastDoppel(model.consumeDoppelMp)) {
      magiaCasters.push({ unit, isDoppel: true });
    } else if (unit.canCastMagia()) {
      magiaCasters.push({ unit, isDoppel: false });
    }
  }

  // Sort Doppel before Magia, then higher ATK
  magiaCasters.sort((a, b) => {
    if (a.isDoppel !== b.isDoppel) return a.isDoppel ? -1 : 1;
    return b.unit.getAttackPower() - a.unit.getAttackPower();
  });

  // Step 3: Fill up to 3 commands with Magia/Doppel first, then optimal Disc combination
  const maxMagia = Math.min(3, magiaCasters.length);
  for (let i = 0; i < maxMagia; i++) {
    const mc = magiaCasters[i];
    const targetPos = selectBestTargetPos(model, mc.unit, opponentCamp, prng);
    commands.push({
      kind: mc.isDoppel ? 'DOPPEL' : 'MAGIA',
      casterPos: mc.unit.pos,
      targetPos: targetPos ?? undefined,
    });
  }

  const remainingSlots = 3 - commands.length;
  if (remainingSlots <= 0) {
    return { skills, commands };
  }

  const hand = discPool.getHand();
  if (hand.length === 0) {
    return { skills, commands };
  }

  // Enumerate combinations of `remainingSlots` distinct discs from `hand`
  const pickCount = Math.min(remainingSlots, hand.length);
  const bestCombo = chooseBestDiscCombo(model, allyCamp, opponentCamp, hand, pickCount, prng);

  // Order chosen discs: if Charge > 0 and we have Charge + non-Charge, put Charge first, Blast last (order bonus 1.2x!)
  const ordered = orderDiscsStrategically(bestCombo, allyCamp.chargeCount);

  // Check Connect opportunity (donor has CP=3, receiver is a different unit in `ordered`)
  const connectDonors = actionable.filter((u) => u.canConnect());
  const usedDonors = new Set<number>();

  for (const disc of ordered) {
    const owner = allyCamp.getUnitById(disc.ownerUniqueId);
    const targetPos = owner ? selectBestTargetPos(model, owner, opponentCamp, prng) : null;
    let connectDonorPos: number | undefined;

    for (const donor of connectDonors) {
      if (usedDonors.has(donor.uniqueId)) continue;
      if (donor.uniqueId === disc.ownerUniqueId) continue;
      connectDonorPos = donor.pos;
      usedDonors.add(donor.uniqueId);
      break;
    }

    commands.push({
      kind: 'DISC',
      discId: disc.discId,
      targetPos: targetPos ?? undefined,
      connectDonorPos,
    });
  }

  return { skills, commands };
}

function chooseBestDiscCombo(
  model: BattleModel,
  allyCamp: BattleCamp,
  opponentCamp: BattleCamp,
  hand: DiscCard[],
  pickCount: number,
  prng: Prng
): DiscCard[] {
  const livingFoes = opponentCamp.getLivingBodies();
  const chargeCount = allyCamp.chargeCount;

  const combinations: DiscCard[][] = [];
  const build = (start: number, current: DiscCard[]): void => {
    if (current.length === pickCount) {
      combinations.push(current.slice());
      return;
    }
    for (let i = start; i < hand.length; i++) {
      current.push(hand[i]);
      build(i + 1, current);
      current.pop();
    }
  };
  build(0, []);

  let bestScore = -Infinity;
  let bestList: DiscCard[][] = [];

  for (const combo of combinations) {
    let score = 0;

    // 1. Same-color 3-disc Combo bonus
    if (combo.length === 3) {
      const c0 = getDiscColorCategory(combo[0].discType);
      const c1 = getDiscColorCategory(combo[1].discType);
      const c2 = getDiscColorCategory(combo[2].discType);
      if (c0 === c1 && c1 === c2) {
        if (c0 === 'BLAST') score += livingFoes.length > 1 ? 85 : 55;
        else if (c0 === 'ACCELE') score += 75;
        else if (c0 === 'CHARGE') score += chargeCount < 5 ? 45 : 10;
      }

      // 2. Puella Combo bonus
      if (
        combo[0].ownerUniqueId === combo[1].ownerUniqueId &&
        combo[1].ownerUniqueId === combo[2].ownerUniqueId
      ) {
        score += 60;
      }
    }

    // 3. Individual disc value (ATK, alignment advantage, Blast multi-hit, Charge release)
    for (const d of combo) {
      const unit = allyCamp.getUnitById(d.ownerUniqueId);
      if (!unit) continue;
      let bestAlign = 1.0;
      for (const foe of livingFoes) {
        const r = model.getAlignmentRate(unit.align, foe.align, false, false, unit.side === CampSide.PLAYER);
        if (r > bestAlign) bestAlign = r;
      }
      score += bestAlign * 20 + Math.min(40, unit.getAttackPower() / 400);
      if (isBlastDisc(d.discType)) {
        score += livingFoes.length > 1 ? 18 : 8;
        if (chargeCount >= 3) score += 25;
      } else if (d.discType === DiscType.ACCELE) {
        score += 14;
        if (chargeCount >= 3) score += 15;
      } else if (d.discType === DiscType.CHARGE) {
        score += chargeCount < 5 ? 10 : 2;
      }
    }

    if (score > bestScore + 1e-6) {
      bestScore = score;
      bestList = [combo];
    } else if (Math.abs(score - bestScore) <= 1e-6) {
      bestList.push(combo);
    }
  }

  return bestList[prng.nextIntExclusive(bestList.length)] ?? hand.slice(0, pickCount);
}

function orderDiscsStrategically(discs: DiscCard[], currentCharge: number): DiscCard[] {
  const arr = discs.slice();
  const priority = (d: DiscCard): number => {
    if (d.discType === DiscType.CHARGE) return 0; // Build charge first
    if (d.discType === DiscType.ACCELE) return currentCharge > 0 ? 1 : 1; // First Accele grants +30 MP to all
    if (isBlastDisc(d.discType)) return 2; // Blast last for 1.2x order bonus & charge consumption
    return 1;
  };
  arr.sort((a, b) => priority(a) - priority(b));
  return arr;
}
