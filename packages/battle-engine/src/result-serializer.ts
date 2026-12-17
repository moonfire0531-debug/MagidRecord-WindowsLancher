/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * QbJsonUtilityModel::stringfyResult & settlement.js contract serializer:
 * Produces strict POST /magica/api/quest/native/result/send payloads that pass 100%
 * of offline-core/vendor-src/settlement.js, arena.js, group-battle.js, museum.js,
 * and extermination.js validations.
 */
import {
  BAD_STATUS_RESULT_KEYS,
  BattleType,
  FAILED_TYPE_TO_STRING,
  FINISH_TYPE_TO_STRING,
  FailedType,
  FinishType,
} from './constants';
import type { BattleModel } from './model';
import type {
  BattleResultPayload,
  EnemyResultEntry,
  PlayerResultEntry,
  WaveResultEntry,
} from './types';

export interface SerializeResultState {
  userQuestBattleResultId: string;
  result: 'SUCCESSFUL' | 'FAILED';
  finishType: FinishType;
  failedType: FailedType | null;
  lastAttackCardId: number | null;
  isFinishLeader: boolean;
  includeEnemyList?: boolean;
}

/**
 * Serializes current BattleModel state into a strict contract-compliant BattleResultPayload.
 */
export function serializeBattleResult(
  model: BattleModel,
  state: SerializeResultState
): BattleResultPayload {
  const maxWaves = Math.max(1, model.waves.length);
  const totalWave = Math.min(maxWaves, Math.max(1, model.currentWaveIndex + 1));

  // Enforce waveList.length === totalWave and mostDamage <= totalDamage
  const waveList: WaveResultEntry[] = [];
  for (let i = 0; i < totalWave; i++) {
    const raw = model.waveResults[i] ?? { totalDamage: 0, mostDamage: 0 };
    const totalDamage = Math.max(0, Math.min(1_000_000_000, Math.trunc(raw.totalDamage)));
    const mostDamage = Math.max(0, Math.min(totalDamage, Math.trunc(raw.mostDamage)));
    waveList.push({ totalDamage, mostDamage });
  }

  // Preserve exact native.playerList order & base stats; clamp hpRemain & mpRemain
  const playerList: PlayerResultEntry[] = model.playerCamp.units.map((u) => {
    const body = u.getBody();
    const origHp = Math.max(0, Math.trunc(u.raw.hp));
    const hpRemain = body.isAlive() ? Math.max(0, Math.min(origHp, Math.trunc(body.hp))) : 0;
    const mpRemain = Math.max(0, Math.min(model.limitMp, Math.trunc(body.mp)));
    return {
      cardId: u.cardId,
      pos: u.pos,
      hp: origHp,
      hpRemain,
      mpRemain,
      attack: Math.trunc(u.raw.attack),
      defence: Math.trunc(u.raw.defence),
      mpup: u.origMpup,
      blast: u.origBlast,
      charge: u.origCharge,
      rateGainMpAtk: u.origRateGainMpAtk,
      rateGainMpDef: u.origRateGainMpDef,
    };
  });

  // Guarantee deadNum >= finalDead + continueNum * playerList.length
  const finalDead = playerList.filter((p) => p.hpRemain <= 0).length;
  const minDeadNum = finalDead + model.continueNum * playerList.length;
  const deadNum = Math.max(model.stats.deadNum, minDeadNum);

  // QbCamp::getRateHp -> floor(sum(hpRemain) * 100 / sum(maxHp)), clamped 0..100
  const rateHp = model.playerCamp.getRateHp();

  // Group battle & general constraint: sum(totalDamageByFire..Skill) <= sum(wave.totalDamage)
  const waveDamageSum = waveList.reduce((acc, w) => acc + w.totalDamage, 0);
  let totalDamageByFire = Math.max(0, Math.trunc(model.stats.totalDamageByFire));
  let totalDamageByWater = Math.max(0, Math.trunc(model.stats.totalDamageByWater));
  let totalDamageByTimber = Math.max(0, Math.trunc(model.stats.totalDamageByTimber));
  let totalDamageByLight = Math.max(0, Math.trunc(model.stats.totalDamageByLight));
  let totalDamageByDark = Math.max(0, Math.trunc(model.stats.totalDamageByDark));
  let totalDamageByVoid = Math.max(0, Math.trunc(model.stats.totalDamageByVoid));
  let totalDamageBySkill = Math.max(0, Math.trunc(model.stats.totalDamageBySkill));
  const totalDamageFromPoison = Math.max(0, Math.trunc(model.stats.totalDamageFromPoison));

  const typedSum =
    totalDamageByFire +
    totalDamageByWater +
    totalDamageByTimber +
    totalDamageByLight +
    totalDamageByDark +
    totalDamageByVoid +
    totalDamageBySkill;
  if (typedSum > waveDamageSum && waveDamageSum < 1_000_000_000) {
    // Reconcile rounding or overflow conservatively against skill damage first
    let excess = typedSum - waveDamageSum;
    const trim = (val: number): number => {
      const cut = Math.min(val, excess);
      excess -= cut;
      return val - cut;
    };
    totalDamageBySkill = trim(totalDamageBySkill);
    totalDamageByFire = trim(totalDamageByFire);
    totalDamageByWater = trim(totalDamageByWater);
    totalDamageByTimber = trim(totalDamageByTimber);
    totalDamageByLight = trim(totalDamageByLight);
    totalDamageByDark = trim(totalDamageByDark);
    totalDamageByVoid = trim(totalDamageByVoid);
  }

  const totalDamage = Math.min(
    1_000_000_000,
    Math.max(waveDamageSum, Math.trunc(model.stats.totalDamage))
  );

  // Map 14 bad status counters
  const badCounters: Record<string, number> = {};
  for (const [condIdStr, key] of Object.entries(BAD_STATUS_RESULT_KEYS)) {
    const condId = Number(condIdStr);
    badCounters[key] = Math.max(0, Math.trunc(model.stats.badStatusCounts[condId] ?? 0));
  }

  const payload: BattleResultPayload = {
    userQuestBattleResultId: state.userQuestBattleResultId,
    totalWave,
    totalTurn: Math.max(0, Math.trunc(model.totalTurn)),
    continueNum: Math.max(0, Math.trunc(model.continueNum)),
    clearTime: Math.max(1, Math.trunc(model.clearTime)),
    result: state.result,
    finishType: FINISH_TYPE_TO_STRING[state.finishType] ?? 'UNKNOWN',
    lastAttackCardId: state.lastAttackCardId,
    isFinishLeader: Boolean(state.isFinishLeader),
    killNum: Math.max(0, Math.trunc(model.stats.killNum)),
    rateHp,
    stackedChargeNum: Math.max(0, Math.trunc(model.playerCamp.chargeCount)),
    questLoop: Boolean(model.questLoop),

    deadNum,
    diskAcceleNum: Math.max(0, Math.trunc(model.stats.diskAcceleNum)),
    diskBlastNum: Math.max(0, Math.trunc(model.stats.diskBlastNum)),
    diskChargeNum: Math.max(0, Math.trunc(model.stats.diskChargeNum)),
    comboAcceleNum: Math.max(0, Math.trunc(model.stats.comboAcceleNum)),
    comboBlastNum: Math.max(0, Math.trunc(model.stats.comboBlastNum)),
    comboChargeNum: Math.max(0, Math.trunc(model.stats.comboChargeNum)),
    chainNum: Math.max(0, Math.trunc(model.stats.chainNum)),
    chargeNum: Math.max(0, Math.trunc(model.stats.chargeNum)),
    chargeMax: Math.max(0, Math.trunc(model.stats.chargeMax)),
    skillNum: Math.max(0, Math.trunc(model.stats.skillNum)),
    connectNum: Math.max(0, Math.trunc(model.stats.connectNum)),
    magiaNum: Math.max(0, Math.trunc(model.stats.magiaNum)),
    doppelNum: Math.max(0, Math.trunc(model.stats.doppelNum)),
    abnormalNum: Math.max(0, Math.trunc(model.stats.abnormalNum)),
    avoidNum: Math.max(0, Math.trunc(model.stats.avoidNum)),
    counterNum: Math.max(0, Math.trunc(model.stats.counterNum)),

    totalDamage,
    totalDamageByFire,
    totalDamageByWater,
    totalDamageByTimber,
    totalDamageByLight,
    totalDamageByDark,
    totalDamageByVoid,
    totalDamageBySkill,
    totalDamageFromPoison,

    badCharmNum: badCounters.badCharmNum ?? 0,
    badStunNum: badCounters.badStunNum ?? 0,
    badRestraintNum: badCounters.badRestraintNum ?? 0,
    badPoisonNum: badCounters.badPoisonNum ?? 0,
    badBurnNum: badCounters.badBurnNum ?? 0,
    badCurseNum: badCounters.badCurseNum ?? 0,
    badFogNum: badCounters.badFogNum ?? 0,
    badDarknessNum: badCounters.badDarknessNum ?? 0,
    badBlindnessNum: badCounters.badBlindnessNum ?? 0,
    badBanSkillNum: badCounters.badBanSkillNum ?? 0,
    badBanMagiaNum: badCounters.badBanMagiaNum ?? 0,
    badInvalidHealHpNum: badCounters.badInvalidHealHpNum ?? 0,
    badInvalidHealMpNum: badCounters.badInvalidHealMpNum ?? 0,
    badDamageupBadcondition: badCounters.badDamageupBadcondition ?? 0,

    waveList,
    playerList,
  };

  if (state.result === 'FAILED' && state.failedType !== null) {
    payload.failedType = FAILED_TYPE_TO_STRING[state.failedType] ?? 'GAMEOVER';
  }

  // Include enemyList for carry-over / raid / museum / failed states when enemyKey exists
  const qt = model.questTypeString;
  const needsEnemyList =
    state.includeEnemyList ||
    model.battleType === BattleType.EXTERMINATION_EVENT ||
    qt.includes('RAID') ||
    qt.includes('ACCOMPLISH') ||
    qt.includes('MUSEUM') ||
    qt.includes('DUNGEON') ||
    qt.includes('EXTERMINATION') ||
    qt.includes('EVENT_WITCH') ||
    state.result === 'FAILED';

  if (needsEnemyList) {
    const enemyList = collectEnemyResultList(model);
    if (enemyList.length > 0) {
      payload.enemyList = enemyList;
    }
  }

  // Include turnList for GroupBattle
  if (model.isGroupBattle()) {
    const limit = model.limitTurn > 0 ? model.limitTurn : model.groupTurnLogs.length;
    payload.turnList = model.groupTurnLogs.slice(0, Math.min(payload.totalTurn, limit));
  }

  return payload;
}

function collectEnemyResultList(model: BattleModel): EnemyResultEntry[] {
  const entries: EnemyResultEntry[] = [];
  for (let wIdx = 0; wIdx < model.waves.length; wIdx++) {
    const cachedUnits = model.currentWaveEnemyCache.get(wIdx);
    const waveDef = model.waves[wIdx];
    const rawEnemies = waveDef?.enemyList ?? [];

    for (let i = 0; i < rawEnemies.length; i++) {
      const raw = rawEnemies[i];
      if (!raw.enemyKey) continue;
      // Only main body entries have hp > 0 (or satellite cells have hp === 0)
      if (wIdx < model.currentWaveIndex) {
        // Prior cleared waves must have hpRemain = 0
        entries.push({
          enemyKey: raw.enemyKey,
          hpRemain: 0,
          mpRemain: 0,
        });
      } else if (wIdx === model.currentWaveIndex && cachedUnits && cachedUnits[i]) {
        const unit = cachedUnits[i];
        const body = unit.getBody();
        const isSatellite = !unit.isBody();
        const origHp = Math.max(0, Math.trunc(raw.hp));
        entries.push({
          enemyKey: raw.enemyKey,
          hpRemain: isSatellite ? 0 : body.isAlive() ? Math.max(0, Math.min(origHp, Math.trunc(body.hp))) : 0,
          mpRemain: isSatellite ? 0 : Math.max(0, Math.min(model.limitMp, Math.trunc(body.mp))),
        });
      } else {
        // Future unreached waves preserve initial hpStart / hp
        const initHp = raw.hpStart !== undefined ? raw.hpStart : raw.hp;
        const initMp = raw.mpStart !== undefined ? raw.mpStart : 0;
        entries.push({
          enemyKey: raw.enemyKey,
          hpRemain: Math.max(0, Math.min(raw.hp, Math.trunc(initHp))),
          mpRemain: Math.max(0, Math.min(model.limitMp, Math.trunc(initMp))),
        });
      }
    }
  }
  return entries;
}
