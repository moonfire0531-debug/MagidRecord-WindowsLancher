/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const be = require('../dist/index.js');

const {
  BattleEngine,
  BattleModel,
  DamageCalculator,
  ArtSystem,
  BattlePluginRegistry,
  Mulberry32Prng,
  BuffObject,
  ConditionBadId,
  ConditionGoodId,
  ConditionKind,
  DiscType,
  ResultOption,
  SkillCode,
  StatusFlag,
  TicketType,
  ArtTrigger,
  translateBattleMissionDescription,
  invokeArtUnitByBestRateSingle,
  invokeGoodConditionBySumRate,
  getEffectParamTotalValue,
  invokeArtUnitByTriggerAll,
  getArtUnitConditionBestRank,
  scanArtUnitConditionSelected,
  scanArtUnitCondition,
} = be;

/**
 * Helper to build a minimal NativeBattleInput for deterministic unit tests.
 */
function makeMinimalBattle(overrides = {}) {
  return {
    battleType: 'QUEST',
    continuable: true,
    limitMp: 2000,
    consumeDoppelMp: 2000,
    scenario: {
      questType: 'MAIN',
      limitTurn: 0,
    },
    playerList: [
      {
        cardId: 10011,
        charId: 1001,
        name: 'Iroha',
        align: 'LIGHT',
        hp: 20000,
        attack: 6000,
        defence: 3000,
        maxMp: 2000,
        pos: 5,
        leader: true,
        discType1: 'MPUP',
        discType2: 'MPUP',
        discType3: 'RANGE_H',
        discType4: 'RANGE_V',
        discType5: 'CHARGE',
        connectId: 1001,
        magiaId: 2001,
        memoriaList: [],
      },
    ],
    waveList: [
      {
        enemyList: [
          {
            cardId: 90001,
            charId: 9001,
            enemyKey: 'enemy_1',
            name: 'Familiar',
            align: 'VOID',
            hp: 50000,
            attack: 2000,
            defence: 1500,
            pos: 5,
            action: 1,
            discType1: 'MPUP',
            discType2: 'RANGE_H',
            discType3: 'CHARGE',
            memoriaList: [],
          },
        ],
      },
    ],
    artList: [
      { artId: 101, code: 'BUFF', sub: 'ATTACK', target: 'CONNECT', effect: 300, turn: 1 },
      { artId: 201, code: 'ATTACK', sub: 'DAMAGE', target: 'ALL', effect: 3000 },
    ],
    connectList: [{ connectId: 1001, name: 'Connect', artList: [101] }],
    magiaList: [{ magiaId: 2001, name: 'Magia', artList: [201] }],
    doppelList: [],
    memoriaList: [],
    formationJsonObjectList: [],
    fieldArtList: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. Critical x dmgMod exact synthesis (net-down multiply vs net-up add)
// ---------------------------------------------------------------------------
test('Critical x dmgMod exact synthesis: net-down multiplies (2.0 * modMult), net-up adds (1.0 + modMult)', () => {
  // Base setup with guaranteed CRITICAL (rate=1000) and zero defense
  const makeEngine = (attackerDmgUp, targetDmgDown) => {
    const artList = [
      { artId: 1, code: 'CONDITION_GOOD', sub: 'CRITICAL', target: 'SELF', rate: 1000, turn: 0 },
    ];
    const pMem = [10];
    const eMem = [];
    const memoriaList = [
      { memoriaId: 10, type: 'ABILITY', name: 'Crit100', artList: [1] },
    ];
    if (attackerDmgUp > 0) {
      artList.push({
        artId: 2,
        code: 'CONDITION_GOOD',
        sub: 'DAMAGE_UP',
        target: 'SELF',
        effect: attackerDmgUp,
        rate: 1000,
      });
      memoriaList.push({ memoriaId: 11, type: 'ABILITY', name: 'DmgUp', artList: [2] });
      pMem.push(11);
    }
    if (targetDmgDown > 0) {
      artList.push({
        artId: 3,
        code: 'CONDITION_GOOD',
        sub: 'DAMAGE_DOWN',
        target: 'SELF',
        effect: targetDmgDown,
        rate: 1000,
      });
      memoriaList.push({ memoriaId: 12, type: 'ABILITY', name: 'DmgDown', artList: [3] });
      eMem.push(12);
    }

    const input = makeMinimalBattle({
      artList,
      memoriaList,
      playerList: [
        {
          cardId: 10011,
          charId: 1001,
          align: 'VOID',
          hp: 20000,
          attack: 10000,
          defence: 0,
          pos: 5,
          leader: true,
          discType1: 'MPUP',
          memoriaList: pMem,
        },
      ],
      waveList: [
        {
          enemyList: [
            {
              cardId: 90001,
              align: 'VOID',
              hp: 999999,
              attack: 100,
              defence: 0,
              pos: 5,
              memoriaList: eMem,
            },
          ],
        },
      ],
    });
    return new BattleEngine(input, { seed: 42 });
  };

  // Case A: Net damage-down (-40% -> modMult = 0.6) + Crit (2.0) => 2.0 * 0.6 = 1.2x base (~12,000)
  const engDown = makeEngine(0, 400);
  const outDown = engDown.damageCalc.executeDamage({
    attacker: engDown.model.playerCamp.units[0],
    target: engDown.model.enemyCamp.units[0],
    discType: DiscType.ACCELE,
    entryIndex: 0,
    art: null,
    isMagiaOrDoppel: false,
    isDoppel: false,
    isCounterOrPursue: false,
    magiaComboCount: 0,
    consumedChargeCount: 0,
  });
  assert.equal(outDown.isCritical, true);
  // 10000 * [0.95, 1.05] * 1.2 => [11400, 12600]
  assert.ok(
    outDown.damage >= 11400 && outDown.damage <= 12600,
    `Expected net-down crit damage in [11400, 12600], got ${outDown.damage}`
  );

  // Case B: Net damage-up (+50% -> modMult = 1.5) + Crit (2.0) => (2.0 - 1.0) + 1.5 = 2.5x base (~25,000), NOT 3.0x (~30,000)!
  const engUp = makeEngine(500, 0);
  const outUp = engUp.damageCalc.executeDamage({
    attacker: engUp.model.playerCamp.units[0],
    target: engUp.model.enemyCamp.units[0],
    discType: DiscType.ACCELE,
    entryIndex: 0,
    art: null,
    isMagiaOrDoppel: false,
    isDoppel: false,
    isCounterOrPursue: false,
    magiaComboCount: 0,
    consumedChargeCount: 0,
  });
  assert.equal(outUp.isCritical, true);
  // 10000 * [0.95, 1.05] * 2.5 => [23750, 26250] (would be ~30000 if wrongly multiplied)
  assert.ok(
    outUp.damage >= 23750 && outUp.damage <= 26250,
    `Expected net-up crit damage in [23750, 26250], got ${outUp.damage}`
  );
});

// ---------------------------------------------------------------------------
// 2. Bit 12 tier-2/3 bad status x1.2 weakness amplification & Bit 13 heal block
// ---------------------------------------------------------------------------
test('Bit 12 tier-2/3 bad status adds x1.2 weakness amp and Bit 13 tier-3 CURSE blocks healHp', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 50, code: 'CONDITION_BAD', sub: 'CURSE', target: 'ONE', effect: 100, turn: 2, rate: 1000 },
      ],
      playerList: [
        { cardId: 1, align: 'WATER', hp: 10000, attack: 5000, defence: 0, pos: 5, leader: true, discType1: 'MPUP' },
      ],
      waveList: [
        {
          enemyList: [
            { cardId: 2, align: 'FIRE', hp: 50000, attack: 100, defence: 0, pos: 5 },
          ],
        },
      ],
    }),
    { seed: 7 }
  );

  const player = eng.model.playerCamp.units[0];
  const enemy = eng.model.enemyCamp.units[0];

  // Before CURSE: WATER vs FIRE = 1.5x
  assert.equal(eng.damageCalc.computeAlignmentRate(player, enemy, false), 1.5);

  // Apply tier-3 CURSE
  const curseArt = eng.model.artBaseMap.get(50);
  eng.artSystem.applyArtActOpposeDirect(
    player,
    enemy,
    { id: 99, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'Curse', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: player.uniqueId, ownerSide: player.side, arts: [curseArt] },
    curseArt,
    false
  );

  assert.ok((enemy.statusFlags & StatusFlag.WEAK_ALIGN_120) !== 0, 'CURSE must set Bit 12 (WEAK_ALIGN_120)');
  assert.ok((enemy.statusFlags & StatusFlag.INVALID_HEAL_HP) !== 0, 'CURSE must set Bit 13 (INVALID_HEAL_HP)');

  // Alignment rate must now be 1.5 * 1.2 = 1.8x!
  assert.ok(Math.abs(eng.damageCalc.computeAlignmentRate(player, enemy, false) - 1.8) < 1e-6);

  // Heal HP on cursed enemy must be blocked (return 0)
  enemy.hp = 20000;
  assert.equal(enemy.healHp(5000, true), 0);
  assert.equal(enemy.hp, 20000);
});

// ---------------------------------------------------------------------------
// 3. 20-level ChargeRateTable (Quest vs Arena 0.9 & 5.5 cap) & NO_COST_CHARGE
// ---------------------------------------------------------------------------
test('ChargeRateTable 20 levels, Arena 0.9 scaling, 5.5 cap, and NO_COST_CHARGE sum-rate roll', () => {
  const makeTestEng = (battleType) =>
    new BattleEngine(
      makeMinimalBattle({
        battleType,
        artList: [
          { artId: 10, code: 'BUFF', sub: 'CHARGE', target: 'SELF', effect: 500, turn: 3 },
          { artId: 11, code: 'CONDITION_GOOD', sub: 'NO_COST_CHARGE', target: 'SELF', rate: 600 },
          { artId: 12, code: 'CONDITION_GOOD', sub: 'NO_COST_CHARGE', target: 'SELF', rate: 500 },
        ],
        memoriaList: [
          { memoriaId: 1, type: 'ABILITY', name: 'NCC1', artList: [11] },
          { memoriaId: 2, type: 'ABILITY', name: 'NCC2', artList: [12] },
        ],
        playerList: [
          {
            cardId: 1,
            align: 'VOID',
            hp: 10000,
            attack: 5000,
            defence: 0,
            pos: 5,
            leader: true,
            discType1: 'RANGE_H',
            memoriaList: [1, 2],
          },
        ],
      }),
      { seed: 100 }
    );

  const questEng = makeTestEng('QUEST');
  const p = questEng.model.playerCamp.units[0];
  assert.equal(questEng.damageCalc.computeChargeDamageMult(p, DiscType.BLAST_HORIZONTAL, 1), 1.4);
  assert.equal(questEng.damageCalc.computeChargeDamageMult(p, DiscType.BLAST_HORIZONTAL, 20), 5.0);
  assert.equal(questEng.damageCalc.computeChargeDamageMult(p, DiscType.ACCELE, 20), 3.0);

  // Add +50% BUFF_CHARGE -> 5.0 * 1.5 = 7.5, clamped to MAX_CHARGE_DAMAGE_RATE (5.5)!
  questEng.artSystem.applyArtActDirect(
    p,
    p,
    { id: 1, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'ChgUp', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: p.uniqueId, ownerSide: p.side, arts: [questEng.model.artBaseMap.get(10)] },
    questEng.model.artBaseMap.get(10),
    false
  );
  assert.equal(questEng.damageCalc.computeChargeDamageMult(p, DiscType.BLAST_HORIZONTAL, 20), 5.5);

  // Arena 0.9x multiplier
  const arenaEng = makeTestEng('ARENA');
  const pa = arenaEng.model.playerCamp.units[0];
  assert.ok(Math.abs(arenaEng.damageCalc.computeChargeDamageMult(pa, DiscType.BLAST_HORIZONTAL, 20) - 4.5) < 1e-6);

  // Primitive 2: NO_COST_CHARGE sums 600 + 500 = 1100 >= 1000 -> guaranteed keep!
  const nccMatch = invokeGoodConditionBySumRate(p, ConditionGoodId.NO_COST_CHARGE, questEng.prng);
  assert.ok(nccMatch !== null, 'NO_COST_CHARGE sum rate 1100 must trigger');
});

// ---------------------------------------------------------------------------
// 4. MP 10x fixed-point, MP_GAIN + MP_GAIN_OVER100 additive, MP_PLUS_BLAST unscaled
// ---------------------------------------------------------------------------
test('MP 10x fixed-point: MP_GAIN + MP_GAIN_OVER100 additive merge & MP_PLUS_BLAST per-cell unscaled', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'BUFF', sub: 'MP_GAIN', target: 'SELF', effect: 200 },
        { artId: 2, code: 'BUFF', sub: 'MP_GAIN_OVER100', target: 'SELF', effect: 300 },
        { artId: 3, code: 'CONDITION_GOOD', sub: 'MP_PLUS_BLAST', target: 'SELF', effect: 30 },
      ],
      memoriaList: [
        { memoriaId: 1, type: 'ABILITY', name: 'MpStuff', artList: [1, 2, 3] },
      ],
      playerList: [
        {
          cardId: 1,
          align: 'VOID',
          hp: 10000,
          attack: 5000,
          defence: 0,
          pos: 5,
          maxMp: 2000,
          mpStart: 1000, // Already at 100.0 MP (1000) so MP_GAIN_OVER100 applies
          rateGainMpAtk: 100,
          leader: true,
          discType1: 'RANGE_H',
          memoriaList: [1],
        },
      ],
    }),
    { seed: 1 }
  );

  const p = eng.model.playerCamp.units[0];
  // Additive: 1.0 + 0.2 + 0.3 = 1.5x (NOT 1.2 * 1.3 = 1.56x!)
  // adjustAddedMp(100, 1) => floor(100 * 1.5) = 150
  assert.equal(p.adjustAddedMp(100, 1), 150);

  // Blast hitting 3 cells of a multi-part Boss: base Blast MP = 0, MP_PLUS_BLAST = 3 * 30 = 90 DIRECT (NOT * 1.5 = 135!)
  const gained = eng.damageCalc.applyNormalAttackGainMp(p, DiscType.BLAST_HORIZONTAL, 0, false, 0, 3);
  assert.equal(gained, 90);
  assert.equal(p.mp, 1090);
});

// ---------------------------------------------------------------------------
// 5. BUFF_DYING uncapped vs clamped buff[1..12] [-950, +1000]
// ---------------------------------------------------------------------------
test('BUFF_DYING stores in uncapped dyingBuff while buff[1..12] clamps to [-950, +1000]', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'BUFF', sub: 'ATTACK', target: 'SELF', effect: 1500 },
        { artId: 2, code: 'BUFF_DYING', sub: 'ATTACK', target: 'SELF', effect: 1500 },
      ],
      memoriaList: [
        { memoriaId: 1, type: 'ABILITY', name: 'BigAtk', artList: [1, 2] },
      ],
      playerList: [
        {
          cardId: 1,
          align: 'VOID',
          hp: 10000,
          hpStart: 1000, // 10% HP -> dying (< 20%)
          attack: 1000,
          defence: 0,
          pos: 5,
          leader: true,
          discType1: 'MPUP',
          memoriaList: [1],
        },
      ],
    }),
    { seed: 1 }
  );

  const p = eng.model.playerCamp.units[0];
  assert.equal(p.buff[BuffObject.ATTACK], 1000, 'Standard ATTACK buff must clamp at +1000');
  assert.equal(p.dyingBuff[BuffObject.ATTACK], 1500, 'BUFF_DYING must NOT clamp at +1000');
  // Effective attack = 1000 * (1000 + 1000 + 1500) / 1000 = 3500
  assert.equal(p.getAttackPower(), 3500);
});

// ---------------------------------------------------------------------------
// 6. All 7 aggregation primitives & immobile (statusFlags & 0x80) active-skip rule
// ---------------------------------------------------------------------------
test('Immobile (STUN) skips active ArtAct in aggregation primitives while keeping passive & formation', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'CONDITION_GOOD', sub: 'DAMAGE_UP', target: 'SELF', effect: 200, rate: 1000 },
        { artId: 2, code: 'CONDITION_GOOD', sub: 'DAMAGE_UP', target: 'SELF', effect: 300, rate: 1000, turn: 3 },
        { artId: 3, code: 'CONDITION_BAD', sub: 'STUN', target: 'ONE', turn: 2, rate: 1000 },
      ],
      memoriaList: [
        { memoriaId: 1, type: 'ABILITY', name: 'PassiveUp', artList: [1] },
      ],
      playerList: [
        {
          cardId: 1,
          align: 'VOID',
          hp: 10000,
          attack: 5000,
          defence: 0,
          pos: 5,
          leader: true,
          discType1: 'MPUP',
          memoriaList: [1],
        },
      ],
    }),
    { seed: 1 }
  );

  const p = eng.model.playerCamp.units[0];
  const e = eng.model.enemyCamp.units[0];
  const actArt = eng.model.artBaseMap.get(2);
  eng.artSystem.applyArtActDirect(
    p,
    p,
    { id: 9, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'ActiveUp', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: p.uniqueId, ownerSide: p.side, arts: [actArt] },
    actArt,
    false
  );

  // Before STUN: passive 200 + active 300 = 500
  assert.equal(
    getEffectParamTotalValue(p, SkillCode.CONDITION_GOOD, ConditionKind.GOOD, ConditionGoodId.DAMAGE_UP, eng.prng),
    500
  );

  // Inflict STUN (sets StatusFlag.IMMOBILE = 0x80)
  const stunArt = eng.model.artBaseMap.get(3);
  eng.artSystem.applyArtActOpposeDirect(
    e,
    p,
    { id: 8, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'Stun', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: e.uniqueId, ownerSide: e.side, arts: [stunArt] },
    stunArt,
    false
  );
  assert.ok((p.statusFlags & StatusFlag.IMMOBILE) !== 0);

  // While STUNNED: active ArtAct (+300) is skipped, passive memoria (+200) STILL applies!
  assert.equal(
    getEffectParamTotalValue(p, SkillCode.CONDITION_GOOD, ConditionKind.GOOD, ConditionGoodId.DAMAGE_UP, eng.prng),
    200
  );
  // Also verify primitives 1, 4, 5, 6, 7 execute cleanly
  assert.ok(invokeArtUnitByBestRateSingle(p, SkillCode.CONDITION_GOOD, ConditionKind.GOOD, ConditionGoodId.DAMAGE_UP, eng.prng));
  assert.ok(getArtUnitConditionBestRank(p, SkillCode.CONDITION_GOOD, ConditionKind.GOOD, ConditionGoodId.DAMAGE_UP, true, eng.prng));
  assert.ok(scanArtUnitConditionSelected(p, SkillCode.CONDITION_GOOD, ConditionKind.GOOD, ConditionGoodId.DAMAGE_UP, eng.prng));
  assert.ok(scanArtUnitCondition(p, SkillCode.CONDITION_GOOD, ConditionKind.GOOD, ConditionGoodId.DAMAGE_UP, true, eng.prng));
  assert.equal(invokeArtUnitByTriggerAll(p, ArtTrigger.DEAD, 0, eng.prng).length, 0);
});

// ---------------------------------------------------------------------------
// 7. RESIST only on kind=1 (not Debuff), rank compare IGNORE & REVOKE, one-shot consumption
// ---------------------------------------------------------------------------
test('RESIST applies ONLY to abnormal statuses (not Debuffs); rank-compared IGNORE & REVOKE work', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'BUFF', sub: 'RESIST', target: 'SELF', effect: 1000 }, // 100% status resist
        { artId: 2, code: 'CONDITION_BAD', sub: 'POISON', target: 'ONE', effect: 100, turn: 2, rate: 900, param: 1 },
        { artId: 3, code: 'DEBUFF', sub: 'ATTACK', target: 'ONE', effect: 300, turn: 2, rate: 1000, param: 1 },
        { artId: 4, code: 'IGNORE', sub: 'CONDITION_BAD', target: 'SELF', param: 1, turn: 3 },
        { artId: 5, code: 'CONDITION_BAD', sub: 'BURN', target: 'ONE', effect: 100, turn: 2, rate: 1000, param: 2 }, // rank 2 > 1
        { artId: 6, code: 'REVOKE', sub: 'BAD', target: 'SELF', param: 1 }, // rank 1 cannot cleanse rank 2 BURN
        { artId: 7, code: 'REVOKE', sub: 'BAD', target: 'SELF', param: 2 }, // rank 2 cleanses rank 2 BURN
      ],
      memoriaList: [{ memoriaId: 1, type: 'ABILITY', name: 'Resist100', artList: [1] }],
      playerList: [
        { cardId: 1, align: 'VOID', hp: 10000, attack: 5000, defence: 0, pos: 5, leader: true, discType1: 'MPUP', memoriaList: [1] },
      ],
    }),
    { seed: 9 }
  );

  const p = eng.model.playerCamp.units[0];
  const e = eng.model.enemyCamp.units[0];
  const dummyUnit = { id: 77, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'T', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: e.uniqueId, ownerSide: e.side, arts: [] };

  // POISON (rate 900 - resist 1000 = -100 <= 0) must be resisted!
  const poisonRes = eng.artSystem.applyArtActOpposeDirect(e, p, dummyUnit, eng.model.artBaseMap.get(2), true);
  assert.equal(poisonRes[0].isResisted, true);
  assert.equal(p.isCurrentConditionBad(), false);

  // DEBUFF (rate 1000, kind=0) MUST NOT subtract RESIST -> lands cleanly!
  const debuffRes = eng.artSystem.applyArtActOpposeDirect(e, p, dummyUnit, eng.model.artBaseMap.get(3), true);
  assert.equal(debuffRes[0].isResisted, false);
  assert.equal(p.buff[BuffObject.ATTACK], -300);

  // Remove passive resist for rank test, mount IGNORE+CONDITION_BAD rank=1
  p.memorias[0].enabled = false;
  p.resetParameter();
  eng.artSystem.applyArtActDirect(p, p, dummyUnit, eng.model.artBaseMap.get(4), false);

  // Rank 2 BURN pierces rank 1 IGNORE+CONDITION_BAD
  const burnRes = eng.artSystem.applyArtActOpposeDirect(e, p, dummyUnit, eng.model.artBaseMap.get(5), true);
  assert.equal(burnRes[0].isResisted, false);
  assert.equal(p.isCurrentConditionBad(), true);

  // Rank 1 REVOKE BAD fails to remove rank 2 BURN
  eng.artSystem.applyRevoke(p, eng.model.artBaseMap.get(6));
  assert.equal(p.isCurrentConditionBad(), true);

  // Rank 2 REVOKE BAD removes rank 2 BURN
  eng.artSystem.applyRevoke(p, eng.model.artBaseMap.get(7));
  assert.equal(p.isCurrentConditionBad(), false);
});

// ---------------------------------------------------------------------------
// 8. REFLECT_DEBUFF reflects ONLY attribute Debuffs, no ping-pong, respects times
// ---------------------------------------------------------------------------
test('REFLECT_DEBUFF reflects attribute Debuffs directly back to caster with no ping-pong', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'CONDITION_GOOD', sub: 'REFLECT_DEBUFF', target: 'SELF', turn: 3, param: 1 },
        { artId: 2, code: 'DEBUFF', sub: 'DEFENSE', target: 'ONE', effect: 400, turn: 2, rate: 1000 },
        { artId: 3, code: 'CONDITION_BAD', sub: 'POISON', target: 'ONE', effect: 100, turn: 2, rate: 1000 },
      ],
    }),
    { seed: 5 }
  );

  const p = eng.model.playerCamp.units[0];
  const e = eng.model.enemyCamp.units[0];
  const dummy = { id: 55, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'Ref', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: p.uniqueId, ownerSide: p.side, arts: [] };

  // Both sides have REFLECT_DEBUFF to verify NO ping-pong!
  eng.artSystem.applyArtActDirect(p, p, dummy, eng.model.artBaseMap.get(1), false);
  eng.artSystem.applyArtActDirect(e, e, dummy, eng.model.artBaseMap.get(1), false);

  // Enemy casts POISON (abnormal status) -> REFLECT_DEBUFF must NOT reflect it
  const poisonRes = eng.artSystem.applyArtActOpposeDirect(e, p, dummy, eng.model.artBaseMap.get(3), true);
  assert.equal(poisonRes.some((r) => r.isReflected), false);
  assert.equal(p.isCurrentConditionBad(), true);

  // Enemy casts DEFENSE DEBUFF -> Reflected back to enemy directly (bypassing enemy's own REFLECT_DEBUFF!)
  const debRes = eng.artSystem.applyArtActOpposeDirect(e, p, dummy, eng.model.artBaseMap.get(2), true);
  assert.equal(debRes.some((r) => r.isReflected), true);
  assert.equal(p.buff[BuffObject.DEFENSE], 0, 'Defender must not suffer reflected debuff');
  assert.equal(e.buff[BuffObject.DEFENSE], -400, 'Caster must receive reflected debuff directly without ping-pong');
});

// ---------------------------------------------------------------------------
// 9. BARRIER larger-overwrites-smaller, 0x8000 allows COUNTER, PROTECT 0x2000 blocks COUNTER
// ---------------------------------------------------------------------------
test('BARRIER larger-overwrites-smaller and full block (0x8000) still triggers COUNTER', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'CONDITION_GOOD', sub: 'BARRIER', target: 'SELF', effect: 50000, turn: 3 },
        { artId: 2, code: 'CONDITION_GOOD', sub: 'BARRIER', target: 'SELF', effect: 10000, turn: 3 },
        { artId: 3, code: 'CONDITION_GOOD', sub: 'COUNTER', target: 'SELF', effect: 1000, rate: 1000, turn: 3 },
      ],
      memoriaList: [
        { memoriaId: 1, type: 'ABILITY', name: 'BarrierBig', artList: [1] },
        { memoriaId: 2, type: 'ABILITY', name: 'Counter100', artList: [3] },
      ],
      playerList: [
        { cardId: 1, align: 'VOID', hp: 20000, attack: 3000, defence: 0, pos: 5, leader: true, discType1: 'MPUP', discType2: 'MPUP', discType3: 'MPUP' },
      ],
      waveList: [
        {
          enemyList: [
            { cardId: 2, align: 'VOID', hp: 50000, attack: 2000, defence: 0, pos: 5, memoriaList: [1, 2] },
          ],
        },
      ],
    }),
    { seed: 11 }
  );

  const p = eng.model.playerCamp.units[0];
  const e = eng.model.enemyCamp.units[0];

  // Initial passive barrier = 50000; trying to overwrite with smaller 10000 must fail
  assert.equal(e.barrierHp, 50000);
  const smallBarrierRes = eng.artSystem.applyArtActDirect(
    e,
    e,
    { id: 2, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'SmallB', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: e.uniqueId, ownerSide: e.side, arts: [eng.model.artBaseMap.get(2)] },
    eng.model.artBaseMap.get(2),
    false
  );
  assert.equal(smallBarrierRes[0].isResisted, true);
  assert.equal(e.barrierHp, 50000);

  // Player attacks -> fully absorbed by barrier (0x8000) -> enemy COUNTER MUST trigger!
  const hand = eng.getHand();
  eng.selectDisc(hand[0].discId, 5);
  const reports = eng.commitPlayerActions();
  const playerTurnTickets = reports[0].tickets;
  assert.equal(playerTurnTickets[0].ticketType, TicketType.ATTACK);
  assert.ok((playerTurnTickets[0].actionResult.results[0].options & ResultOption.BARRIER_BLOCKED_ZERO) !== 0);
  assert.ok(
    playerTurnTickets.some((t) => t.ticketType === TicketType.ATTACK_COUNTER),
    'Barrier full block (0x8000) must still allow COUNTER to trigger'
  );
  assert.ok(p.hp < 20000, 'Player must take damage from enemy counter');
});

// ---------------------------------------------------------------------------
// 10. SURVIVE priority over GUTS, same-turn 1HP re-lock, turn-end AUTO_HEAL
// ---------------------------------------------------------------------------
test('SURVIVE triggers before GUTS, re-locks lethal hits same turn, and heals at turn end', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'CONDITION_GOOD', sub: 'SURVIVE', target: 'SELF', effect: 300, rate: 1000 },
        { artId: 2, code: 'CONDITION_GOOD', sub: 'GUTS', target: 'SELF', rate: 1000 },
      ],
      memoriaList: [
        { memoriaId: 1, type: 'ABILITY', name: 'Survive30', artList: [1] },
        { memoriaId: 2, type: 'ABILITY', name: 'Guts', artList: [2] },
      ],
      playerList: [
        { cardId: 1, align: 'VOID', hp: 10000, hpStart: 500, attack: 1000, defence: 0, pos: 5, leader: true, discType1: 'MPUP', memoriaList: [1, 2] },
      ],
      waveList: [
        { enemyList: [{ cardId: 2, align: 'VOID', hp: 50000, attack: 9000, defence: 0, pos: 5 }] },
      ],
    }),
    { seed: 3 }
  );

  const p = eng.model.playerCamp.units[0];
  const e = eng.model.enemyCamp.units[0];

  // First lethal hit: SURVIVE fires (NOT GUTS!)
  const hit1 = eng.damageCalc.executeDamage({
    attacker: e,
    target: p,
    discType: DiscType.ACCELE,
    entryIndex: 0,
    art: null,
    isMagiaOrDoppel: false,
    isDoppel: false,
    isCounterOrPursue: false,
    magiaComboCount: 0,
    consumedChargeCount: 0,
  });
  assert.equal(hit1.isSurvive, true);
  assert.equal(hit1.isGuts, false);
  assert.equal(p.hp, 1);
  assert.equal(p.memorias[0].enabled, false, 'SURVIVE passive consumed');
  assert.equal(p.memorias[1].enabled, true, 'GUTS passive untouched because SURVIVE had priority');

  // Second lethal hit in same turn: re-locked at 1 HP by surviveArtUnitId without consuming GUTS!
  const hit2 = eng.damageCalc.executeDamage({
    attacker: e,
    target: p,
    discType: DiscType.ACCELE,
    entryIndex: 1,
    art: null,
    isMagiaOrDoppel: false,
    isDoppel: false,
    isCounterOrPursue: false,
    magiaComboCount: 0,
    consumedChargeCount: 0,
  });
  assert.equal(hit2.isSurvive, true);
  assert.equal(p.hp, 1);
  assert.equal(p.memorias[1].enabled, true, 'GUTS still preserved during same-turn SURVIVE lock');

  // Turn end for player triggers the one-point SURVIVE AUTO_HEAL (+30% maxHp = +3000)
  eng.artSystem.executeTurnEnd(p.side, () => ({ deadBuffs: [], deadDebuffs: [] }));
  assert.equal(p.hp, 3001, 'SURVIVE AUTO_HEAL must restore 30% maxHp at turn end');
});

// ---------------------------------------------------------------------------
// 11. Skill RESURRECT vs Paid Continue applyPaidContinue() passive restoration
// ---------------------------------------------------------------------------
test('Skill RESURRECT does NOT restore consumed one-time passives, while applyPaidContinue() DOES', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'CONDITION_GOOD', sub: 'GUTS', target: 'SELF', rate: 1000 },
        { artId: 2, code: 'RESURRECT', target: 'ONE', effect: 500 },
      ],
      memoriaList: [{ memoriaId: 1, type: 'ABILITY', name: 'Guts', artList: [1] }],
      playerList: [
        { cardId: 1, align: 'VOID', hp: 10000, attack: 1000, defence: 0, pos: 5, leader: true, discType1: 'MPUP', memoriaList: [1] },
      ],
    }),
    { seed: 1 }
  );

  const p = eng.model.playerCamp.units[0];
  // Simulate GUTS consumed and unit dead
  p.memorias[0].enabled = false;
  p.hp = 0;
  p.isDead = true;

  // Skill RESURRECT: revives at 50% HP, one-time passive stays disabled!
  eng.artSystem.applyResurrect(p, eng.model.artBaseMap.get(2));
  assert.equal(p.isAlive(), true);
  assert.equal(p.hp, 5000);
  assert.equal(p.memorias[0].enabled, false, 'Skill RESURRECT must NOT restore consumed one-time passives');

  // Kill again and call applyPaidContinue()
  p.hp = 0;
  p.isDead = true;
  eng.applyPaidContinue();
  assert.equal(p.isAlive(), true);
  assert.equal(p.hp, 10000);
  assert.equal(p.memorias[0].enabled, true, 'Paid continue MUST restore consumed one-time passives');
  assert.equal(eng.model.continueNum, 1);
});

// ---------------------------------------------------------------------------
// 12. Multi-part Boss posBody aggregation & killNum === 1
// ---------------------------------------------------------------------------
test('Blast follows the visible rows and columns of 1020041 on either side', () => {
  const input = makeMinimalBattle();
  const wave = input.waveList[0];
  wave.enemyList = [2, 3, 4, 5, 6, 8].map((pos) => ({
    ...wave.enemyList[0], enemyKey: 'enemy-' + pos, pos,
  }));
  const eng = new BattleEngine(input, { seed: 41 });
  const camp = eng.model.enemyCamp;
  const cells = (type, pos) => eng.targetResolver.getNormalAttackCells(type, camp.getUnitByPos(pos), camp)
    .map((u) => u.pos).sort((a, b) => a - b);
  assert.equal(eng.getLockedTargetPos(), 2);
  assert.deepEqual(cells(DiscType.BLAST_HORIZONTAL, 2), [2, 5, 8]);
  assert.deepEqual(cells(DiscType.BLAST_VERTICAL, 2), [2, 3]);
  assert.deepEqual(cells(DiscType.BLAST_VERTICAL, 4), [4, 5, 6]);
  assert.deepEqual(cells(DiscType.BLAST_SLASH, 5), [5]);
  assert.deepEqual(cells(DiscType.BLAST_BACKSLASH, 5), [3, 5]);
  assert.deepEqual(be.battleGridCoord(3, be.CampSide.PLAYER), { row: 0, col: 0 });
  assert.deepEqual(be.battleGridCoord(3, be.CampSide.ENEMY), { row: 2, col: 2 });
});

test('Multi-part Boss aggregates damage to body and counts killNum === 1 (not satellite cells)', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      playerList: [
        { cardId: 1, align: 'VOID', hp: 20000, attack: 50000, defence: 0, pos: 5, leader: true, discType1: 'RANGE_H', discType2: 'RANGE_H', discType3: 'RANGE_H' },
      ],
      waveList: [
        {
          enemyList: [
            { cardId: 9001, enemyKey: 'boss_part1', align: 'VOID', hp: 0, hpStart: 0, attack: 0, defence: 1000, pos: 1, posBody: 5 },
            { cardId: 9001, enemyKey: 'boss_part2', align: 'VOID', hp: 0, hpStart: 0, attack: 0, defence: 1000, pos: 2, posBody: 5 },
            { cardId: 9001, enemyKey: 'boss_part3', align: 'VOID', hp: 0, hpStart: 0, attack: 0, defence: 1000, pos: 4, posBody: 5 },
            { cardId: 9001, enemyKey: 'boss_body', align: 'VOID', hp: 15000, hpStart: 15000, attack: 1000, defence: 1000, pos: 5, posBody: 5, bossType: 4 },
          ],
        },
      ],
    }),
    { seed: 2 }
  );

  const bossBody = eng.model.enemyCamp.getUnitByPos(5);
  assert.ok((bossBody.statusFlags & StatusFlag.BOSS_BODY) !== 0);
  assert.equal(bossBody.partUnits.length, 3);
  assert.equal(eng.getLockedTargetPos(), 1, 'first exposed boss cell gets the initial reticle');
  eng.setLockedTarget(4);
  assert.equal(eng.getLockedTargetPos(), 4);
  eng.selectDisc(eng.getHand()[0].discId);
  assert.equal(eng.getSelectedCommands()[0].targetPos, 4);
  eng.setLockedTarget(2);
  assert.equal(eng.getSelectedCommands()[0].targetPos, 4, 'retargeting only affects later discs');

  const res = eng.runAutoBattle(10);
  assert.equal(res.result, 'SUCCESSFUL');
  assert.equal(res.killNum, 1, 'Multi-part Boss with 3 satellite cells must count exactly killNum === 1');
});

test('disc affinity follows enemy alignment and forced advantage without consuming a combat roll', () => {
  const data = makeMinimalBattle();
  data.playerList[0].align = 'WATER';
  const foe = data.waveList[0].enemyList[0];
  foe.align = 'FIRE';
  data.waveList[0].enemyList.push({ ...foe, pos: 2, align: 'TIMBER' }, { ...foe, pos: 3, align: 'DARK' });
  data.artList.push({ artId: 311, code: 'CONDITION_GOOD', sub: 'IMITATE_ATTRIBUTE',
    target: 'SELF', rate: 500, turn: 1 });
  const eng = new BattleEngine(data, { seed: 130 });
  const unit = eng.model.playerCamp.units[0];
  const preview = (pos) => eng.damageCalc.computeAlignmentRate(
    unit, eng.model.enemyCamp.getUnitByPos(pos), false, false);
  assert.equal(preview(5), 1.5);
  assert.equal(preview(2), 0.5);
  assert.equal(preview(3), 1);
  eng.artSystem.addArtActToUnit(unit, unit, unit.connectSkill, eng.model.artBaseMap.get(311));
  const before = eng.prng.getState();
  assert.equal(preview(2), 1.5);
  assert.equal(preview(3), 1.5);
  assert.equal(eng.prng.getState(), before);
  eng.artSystem.executeTurnEnd(unit.side, () => assert.fail('no DOT expected'));
  assert.equal(preview(2), 0.5);
});

test('STARTUP reaches allies once, counts down and survives save/load without replaying', () => {
  const data = makeMinimalBattle();
  data.playerList.push({ ...data.playerList[0], pos: 3, leader: false, memoriaList: [711, 712] });
  data.artList.push(
    { artId: 711, code: 'BUFF', sub: 'BLAST', target: 'ALL', effect: 150 },
    { artId: 712, code: 'BUFF', sub: 'ATTACK', target: 'SELF', effect: 200, turn: 1 },
    { artId: 713, code: 'BUFF', sub: 'DEFENSE', target: 'SELF', effect: 100, turn: 5 },
    { artId: 714, code: 'INITIAL', sub: 'MP', target: 'SELF', effect: 250 }
  );
  data.memoriaList = [
    { memoriaId: 711, type: 'STARTUP', displayType: 'EXTRA', artList: [711] },
    { memoriaId: 712, type: 'STARTUP', artList: [712, 714] },
    { memoriaId: 713, type: 'STARTUP', artList: [713] },
  ];
  data.waveList[0].enemyList[0].memoriaList = [713];
  data.waveList.push(structuredClone(data.waveList[0]));
  const opening = new BattleEngine(data, { seed: 314 });
  const ally = opening.model.playerCamp.getUnitByPos(5);
  const helper = opening.model.playerCamp.getUnitByPos(3);
  assert.equal(ally.buff[BuffObject.BLAST], 150);
  assert.equal(helper.buff[BuffObject.BLAST], 150, 'no duplicate passive on the wearer');
  assert.equal(helper.mp, 500);
  assert.equal(helper.getAttackPower(), 7200);
  assert.equal(ally.getAttackPower(), 6000);
  assert.deepEqual(helper.toShadowSnapshot().statusEffects.map((s) => s.turnsLeft), [null, 1]);
  assert.equal(opening.model.enemyCamp.units[0].buff[BuffObject.DEFENSE], 100);
  assert.equal(opening.model.stats.skillNum, 0);

  const restored = BattleEngine.fromSaveSnapshot(JSON.parse(JSON.stringify(opening.serializeSaveSnapshot())));
  const loaded = restored.model.playerCamp.getUnitByPos(3);
  assert.deepEqual(loaded.toShadowSnapshot(), helper.toShadowSnapshot());
  restored.artSystem.executeTurnEnd(loaded.side, () => assert.fail('no DOT expected'));
  assert.equal(loaded.getAttackPower(), 6000, 'one-turn opening buff expired');
  restored.startWave(1);
  assert.equal(loaded.buff[BuffObject.BLAST], 150);
  assert.equal(loaded.getAttackPower(), 6000);
  assert.equal(loaded.mp, 500);
  assert.equal(loaded.artActs.length, 1);
  assert.equal(restored.model.enemyCamp.units[0].buff[BuffObject.DEFENSE], 100, 'fresh enemies trigger STARTUP');
  assert.equal(restored.model.stats.skillNum, 0);
});

test('A ready cleanse needs a removable ailment and never takes its target from the enemy lock', () => {
  const data = makeMinimalBattle();
  data.playerList.push({ ...data.playerList[0], leader: false, pos: 7 });
  data.playerList[0].memoriaList = [20, 21, 22, 23];
  data.artList.push(
    { artId: 20, code: 'REVOKE', sub: 'BAD', target: 'ONE', param: 1 },
    { artId: 21, code: 'REVOKE', sub: 'BAD', target: 'SELF', param: 1 },
    { artId: 22, code: 'BUFF', sub: 'ATTACK', target: 'SELF', effect: 100, turn: 1 },
    { artId: 23, code: 'REVOKE', sub: 'BAD', target: 'ALL', param: 0 },
    { artId: 24, code: 'CONDITION_BAD', sub: 'BURN', target: 'ONE', rate: 1000, param: 1, turn: 2 }
  );
  data.memoriaList = [[20], [21], [21, 22], [23]].map((artList, i) =>
    ({ memoriaId: 20 + i, type: 'SKILL', cost: 5, artList }));
  const eng = new BattleEngine(data, { seed: 77 });
  const [caster, ally] = eng.model.playerCamp.getBodyUnits();
  const skill = caster.getActiveMemorias()[0];
  eng.selectDisc(eng.getHand()[0].discId);
  const before = eng.getSelectedCommands();
  assert.equal(caster.canCastActiveSkill(0), true, 'skill slot still ready');
  assert.equal(eng.canCastActiveSkill(5, 0), false);
  assert.equal(eng.canCastActiveSkill(5, 2), true, 'a secondary buff is useful independently');
  assert.deepEqual(eng.castActiveSkill(5, 0), []);
  assert.equal(skill.cooldown, 0);
  assert.equal(eng.model.stats.skillNum, 0);
  assert.deepEqual(eng.getSelectedCommands(), before);

  const enemy = eng.model.enemyCamp.units[0];
  eng.artSystem.applyArtActOpposeDirect(enemy, ally, skill, eng.model.artBaseMap.get(24), true);
  assert.ok(ally.isCurrentConditionBad());
  assert.equal(eng.canCastActiveSkill(5, 0), true);
  assert.equal(eng.canCastActiveSkill(5, 1), false, 'SELF cannot reach the ally');
  assert.equal(eng.canCastActiveSkill(5, 3), false, 'rank too low');
  assert.deepEqual(eng.castActiveSkill(5, 0, 5), [], 'explicit healthy target is rejected');
  assert.equal(eng.getLockedTargetPos(), 5);
  assert.equal(eng.castActiveSkill(5, 0).length, 1);
  assert.equal(ally.isCurrentConditionBad(), false);
  assert.equal(eng.getLockedTargetPos(), 5);
  assert.deepEqual(eng.getSelectedCommands(), before);
  assert.equal(eng.model.stats.skillNum, 1);
  assert.equal(skill.cooldown, 5);

  data.playerList[0].memoriaList = [20];
  const auto = new BattleEngine(data, { seed: 77 });
  const friend = auto.model.playerCamp.getUnitByPos(7);
  auto.artSystem.applyArtActOpposeDirect(auto.model.enemyCamp.units[0], friend,
    auto.model.playerCamp.getUnitByPos(5).getActiveMemorias()[0], auto.model.artBaseMap.get(24), true);
  assert.equal(auto.prepareAutoTurn().length, 1);
  assert.equal(friend.isCurrentConditionBad(), false);
});

test('Revive stays unavailable until a teammate falls, without consuming a charge', () => {
  const data = makeMinimalBattle();
  data.playerList.push({ ...data.playerList[0], leader: false, pos: 7 });
  data.playerList[0].memoriaList = [31];
  data.artList.push({ artId: 31, code: 'RESURRECT', target: 'ONE', effect: 500 });
  data.memoriaList = [{ memoriaId: 31, type: 'SKILL', cost: 10, artList: [31] }];
  const eng = new BattleEngine(data, { seed: 22 });
  assert.deepEqual(eng.castActiveSkill(5, 0), []);
  const ally = eng.model.playerCamp.getUnitByPos(7);
  ally.hp = 0;
  assert.equal(eng.canCastActiveSkill(5, 0), true);
  assert.equal(eng.canCastActiveSkill(5, 0, 5), false);
  assert.equal(eng.castActiveSkill(5, 0).length, 1);
  assert.equal(ally.hp, ally.maxHp / 2);
  assert.equal(eng.model.stats.skillNum, 1);
});

test('Lock-on follows the next living target but preserves explicit unlock', () => {
  const data = makeMinimalBattle();
  const first = data.waveList[0].enemyList[0];
  data.waveList[0].enemyList.push({ ...first, pos: 8, enemyKey: 'second' });
  const eng = new BattleEngine(data, { seed: 2 });
  assert.equal(eng.getLockedTargetPos(), 5);
  eng.model.enemyCamp.getUnitByPos(5).hp = 0;
  assert.equal(eng.getLockedTargetPos(), 8);
  assert.equal(eng.getBattleState().lockedTargetPos, 8);
  eng.selectDisc(eng.getHand()[0].discId);
  assert.equal(eng.getSelectedCommands()[0].targetPos, 8);
  eng.setLockedTarget(null);
  assert.equal(eng.getLockedTargetPos(), null);
});

test('Auto exposes skills before the committed command queue, including a redraw followed by another skill', () => {
  const input = makeMinimalBattle();
  input.artList.push(
    { artId: 51, code: 'DRAW', sub: 'ACCEL', target: 'SELF' },
    { artId: 52, code: 'BUFF', sub: 'ATTACK', target: 'SELF', effect: 200, turn: 2 }
  );
  input.memoriaList = [
    { memoriaId: 51, type: 'SKILL', cost: 4, artList: [51] },
    { memoriaId: 52, type: 'SKILL', cost: 5, artList: [52] },
  ];
  input.playerList[0].memoriaList = [51, 52];
  const manual = new BattleEngine(input, { seed: 10 });
  const skills = manual.prepareAutoTurn();
  assert.deepEqual(skills.map((t) => t.artUnitId), [51, 52]);
  assert.ok(skills.every((t) => t.ticketType === TicketType.SKILL));
  assert.equal(manual.model.totalTurn, 0);
  const selection = manual.getSelectedCommands();
  assert.equal(selection.length, 3);
  assert.ok(selection.every((c) => manual.getHand().some((d) => d.discId === c.discId)));
  const player = manual.commitPlayerActions()[0];

  const auto = new BattleEngine(input, { seed: 10 });
  const reports = auto.stepAutoTurn();
  assert.deepEqual(reports[0].tickets, [...skills, ...player.tickets]);
  assert.deepEqual(auto.getBattleState(), manual.getBattleState());

  const noSkills = new BattleEngine(input, { seed: 10 });
  assert.deepEqual(noSkills.prepareAutoTurn({ useSkill: false }), []);
  assert.equal(noSkills.getSelectedCommands().length, 3);
  assert.equal(noSkills.model.stats.skillNum, 0);
});

test('A lethal Auto skill stops at the wave boundary and cannot apply the old plan to a fresh enemy', () => {
  const input = makeMinimalBattle();
  input.waveList.push(structuredClone(input.waveList[0]));
  input.waveList[0].enemyList[0].hp = 1;
  input.memoriaList = [{ memoriaId: 71, type: 'SKILL', cost: 3, artList: [201] }];
  input.playerList[0].memoriaList = [71];
  const auto = new BattleEngine(input, { seed: 72 });
  const reports = auto.stepAutoTurn();
  assert.equal(reports.length, 1);
  assert.equal(reports[0].waveIndex, 0);
  assert.equal(reports[0].waveCleared, true);
  assert.deepEqual(reports[0].tickets.map((t) => t.ticketType), [TicketType.SKILL]);
  assert.equal(auto.model.currentWaveIndex, 1);
  assert.equal(auto.model.enemyCamp.getBodyUnits()[0].hp, 50000);
  assert.equal(auto.model.totalTurn, 0);
  assert.deepEqual(auto.getSelectedCommands(), []);
});

// ---------------------------------------------------------------------------
// 13. Mid-selection active skill interrupt (pushQueue / popQueue) & DRAW redraw
// ---------------------------------------------------------------------------
test('Mid-selection active skill uses pushQueue/popQueue to preserve selected discs, while DRAW clears stale queue', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'BUFF', sub: 'ATTACK', target: 'SELF', effect: 500, turn: 2 },
        { artId: 2, code: 'DRAW', sub: 'ACCEL', target: 'SELF' },
      ],
      memoriaList: [
        { memoriaId: 1, type: 'SKILL', name: 'AtkUp', cost: 4, artList: [1] },
        { memoriaId: 2, type: 'SKILL', name: 'DrawAccel', cost: 5, artList: [2] },
      ],
      playerList: [
        {
          cardId: 1,
          align: 'VOID',
          hp: 20000,
          attack: 5000,
          defence: 0,
          pos: 5,
          leader: true,
          discType1: 'MPUP',
          discType2: 'MPUP',
          discType3: 'RANGE_H',
          discType4: 'RANGE_V',
          discType5: 'CHARGE',
          memoriaList: [1, 2],
        },
      ],
    }),
    { seed: 77 }
  );

  const handBefore = eng.getHand();
  assert.equal(handBefore.length, 5);

  // Select 2 discs first
  assert.equal(eng.selectDisc(handBefore[0].discId), true);
  assert.equal(eng.selectDisc(handBefore[1].discId), true);
  assert.equal(eng.getSelectedCommands().length, 2);
  assert.equal(eng.ticketManager.getQueueLength(), 2);

  // Cast non-DRAW active skill mid-selection -> selected 2 discs MUST remain preserved!
  const skillRecords = eng.castActiveSkill(5, 0);
  assert.equal(skillRecords.length, 1);
  const caster = eng.model.playerCamp.units[0];
  const beforeCast = skillRecords[0].beforeSnapshots.find((s) => s.uniqueId === caster.uniqueId);
  const afterCast = skillRecords[0].afterSnapshots.find((s) => s.uniqueId === caster.uniqueId);
  assert.deepEqual(beforeCast.statusEffects, []);
  assert.equal(afterCast.statusEffects[0].buffObject, BuffObject.ATTACK);
  assert.equal(afterCast.statusEffects[0].turnsLeft, 2);
  assert.equal(caster.buff[BuffObject.ATTACK], 500);
  assert.equal(eng.getSelectedCommands().length, 2, 'Selected discs must be preserved via pushQueue/popQueue');
  assert.equal(eng.ticketManager.getQueueLength(), 2, 'Ticket queue must be restored losslessly');

  // Now cast DRAW:ACCEL active skill -> hand becomes all ACCELE and stale selection is cleared!
  eng.castActiveSkill(5, 1);
  assert.equal(eng.getSelectedCommands().length, 0, 'DRAW must clear stale selected discs');
  assert.equal(eng.ticketManager.getQueueLength(), 0);
  const redrawnHand = eng.getHand();
  assert.equal(redrawnHand.length, 5);
  assert.ok(redrawnHand.every((d) => d.discType === DiscType.ACCELE), 'DRAW:ACCEL must deal 5 ACCELE discs');
  caster.artActs[0].elapsedTurn++;
  assert.equal(caster.toShadowSnapshot().statusEffects[0].turnsLeft, 1);
  assert.equal(afterCast.statusEffects[0].turnsLeft, 2, 'later timers cannot change an earlier HUD frame');
});

// ---------------------------------------------------------------------------
// 14. ArtTurnAlly/Enemy (negative elapsedTurn, skip infinite) & DOT 30%/10,000 cap
// ---------------------------------------------------------------------------
test('ArtTurnAlly allows negative elapsedTurn, skips infinite, and DOT caps at 30% maxHp / 10,000', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'BUFF', sub: 'ATTACK', target: 'SELF', effect: 300, turn: 2 },
        { artId: 2, code: 'BUFF', sub: 'DEFENSE', target: 'SELF', effect: 300, turn: 0 }, // infinite
        { artId: 3, code: 'TURN_ALLY', sub: 'BUFF', target: 'SELF', effect: 2 },
        { artId: 4, code: 'TURN_ENEMY', sub: 'BUFF', target: 'ONE', effect: 4 },
        { artId: 5, code: 'CONDITION_BAD', sub: 'POISON', target: 'ONE', effect: 400, turn: 2, rate: 1000 }, // 40% > 30% cap
      ],
      waveList: [
        { enemyList: [{ cardId: 2, align: 'VOID', hp: 100000, attack: 100, defence: 0, pos: 5 }] },
      ],
    }),
    { seed: 1 }
  );

  const p = eng.model.playerCamp.units[0];
  const e = eng.model.enemyCamp.units[0];
  const dummy = { id: 1, type: 3, memoriaType: 2, memoriaDisplay: 1, name: 'T', description: '', icon: 0, level: 1, cost: 1, cooldown: 0, voice: 0, enabled: true, ownerUniqueId: p.uniqueId, ownerSide: p.side, arts: [] };

  const finiteAct = eng.artSystem.addArtActToUnit(p, p, dummy, eng.model.artBaseMap.get(1));
  const infAct = eng.artSystem.addArtActToUnit(p, p, dummy, eng.model.artBaseMap.get(2));

  // TURN_ALLY extends finite buff by 2 -> elapsedTurn becomes -2; infinite buff untouched (0)
  eng.artSystem.applyArtTurn(p, eng.model.artBaseMap.get(3));
  assert.equal(finiteAct.elapsedTurn, -2);
  assert.equal(infAct.elapsedTurn, 0);

  // TURN_ENEMY shortens finite buff by 4 -> elapsedTurn becomes +2 >= turn(2) -> expires immediately!
  eng.artSystem.applyArtTurn(p, eng.model.artBaseMap.get(4));
  assert.equal(p.buff[BuffObject.ATTACK], 0, 'Shortened finite buff must expire immediately');
  assert.equal(p.buff[BuffObject.DEFENSE], 300, 'Infinite buff must not be affected by ArtTurn');

  // DOT cap test on 100,000 HP enemy with 40% POISON -> 30% = 30,000 capped to MAX_POISON_DAMAGE = 10,000!
  eng.artSystem.applyArtActOpposeDirect(p, e, dummy, eng.model.artBaseMap.get(5), false);
  const endRes = eng.artSystem.executeTurnEnd(e.side, () => ({ deadBuffs: [], deadDebuffs: [] }));
  assert.equal(endRes.dotResults.length, 1);
  assert.equal(endRes.dotResults[0].damage, 10000, 'Single DOT hit must cap at 10,000');
});

// ---------------------------------------------------------------------------
// 15. Fixed-seed 100% deterministic reproducibility & Interrupt save/restore parity
// ---------------------------------------------------------------------------
test('Fixed-seed determinism and mid-battle serializeSaveSnapshot/fromSaveSnapshot produce byte-identical results', () => {
  const scenario = makeMinimalBattle({
    playerList: [
      { cardId: 10011, charId: 1001, align: 'LIGHT', hp: 22000, attack: 5500, defence: 3000, pos: 2, leader: true, discType1: 'MPUP', discType2: 'RANGE_H', discType3: 'CHARGE', discType4: 'MPUP', discType5: 'RANGE_V', connectId: 1001, magiaId: 2001 },
      { cardId: 10021, charId: 1002, align: 'WATER', hp: 20000, attack: 6200, defence: 2800, pos: 5, discType1: 'RANGE_H', discType2: 'RANGE_V', discType3: 'CHARGE', discType4: 'MPUP', discType5: 'RANGE_H', connectId: 1001, magiaId: 2001 },
    ],
    waveList: [
      {
        enemyList: [
          { cardId: 9001, enemyKey: 'w1_e1', align: 'DARK', hp: 28000, attack: 2500, defence: 1500, pos: 4, action: 1 },
          { cardId: 9002, enemyKey: 'w1_e2', align: 'FIRE', hp: 26000, attack: 2400, defence: 1400, pos: 6, action: 1 },
        ],
      },
      {
        enemyList: [
          { cardId: 9003, enemyKey: 'w2_boss', align: 'VOID', hp: 45000, attack: 3200, defence: 1800, pos: 5, action: 2 },
        ],
      },
    ],
  });

  // Run 1: Uninterrupted with seed 20261217
  const eng1 = new BattleEngine(scenario, { seed: 20261217, userQuestBattleResultId: 'det-001' });
  const res1 = eng1.runAutoBattle(50);

  // Run 2: Uninterrupted with same seed
  const eng2 = new BattleEngine(scenario, { seed: 20261217, userQuestBattleResultId: 'det-001' });
  const res2 = eng2.runAutoBattle(50);
  assert.deepEqual(res1, res2, 'Same input + same seed must produce byte-identical results');

  // Run 3: Run 2 turns -> serializeSaveSnapshot -> JSON roundtrip -> fromSaveSnapshot -> finish
  const eng3 = new BattleEngine(scenario, { seed: 20261217, userQuestBattleResultId: 'det-001' });
  eng3.stepAutoTurn();
  eng3.stepAutoTurn();
  assert.equal(eng3.isFinished(), false, 'Battle should still be ongoing after 2 turns');
  const snapshotJson = JSON.stringify(eng3.serializeSaveSnapshot());
  const restored = BattleEngine.fromSaveSnapshot(JSON.parse(snapshotJson));
  const res3 = restored.runAutoBattle(50);

  assert.deepEqual(res3, res1, 'Restored snapshot battle must produce byte-identical final settlement');
});

// ---------------------------------------------------------------------------
// 16. M5 Content Expansion Pack hooks (registerArtEffect & lifecycle hooks)
// ---------------------------------------------------------------------------
test('M5 plugin registerArtEffect and lifecycle hooks fire accurately', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 777, code: 'CUSTOM_BOOM', target: 'ONE', effect: 4321 },
      ],
      memoriaList: [
        { memoriaId: 77, type: 'SKILL', name: 'CustomModSkill', cost: 3, artList: [777] },
      ],
      playerList: [
        { cardId: 1, align: 'VOID', hp: 20000, attack: 5000, defence: 0, pos: 5, leader: true, discType1: 'MPUP', memoriaList: [77] },
      ],
    }),
    { seed: 99, autoStart: false }
  );

  const events = [];
  let customFired = false;

  eng.registerArtEffect('CUSTOM_BOOM', (ctx) => {
    customFired = true;
    for (const uid of ctx.targetUniqueIds) {
      ctx.addDamage(uid, ctx.artBase.effect);
    }
    return true;
  });

  eng.registerHooks({
    onBattleStart: () => events.push('battleStart'),
    onWaveStart: () => events.push('waveStart'),
    onTurnStart: (info) => events.push(`turnStart:${info.side}`),
    onDiskSelected: () => events.push('diskSelected'),
    onBeforeDamage: (ctx) => {
      events.push('beforeDamage');
      ctx.damage += 100;
    },
    onAfterDamage: () => events.push('afterDamage'),
    onTurnEnd: (info) => events.push(`turnEnd:${info.side}`),
  });

  eng.startBattle();
  assert.ok(events.includes('battleStart'));
  assert.ok(events.includes('waveStart'));

  const enemy = eng.model.enemyCamp.units[0];
  const hpBefore = enemy.hp;
  eng.castActiveSkill(5, 0, 5);
  assert.equal(customFired, true, 'Custom registerArtEffect handler must execute');
  assert.equal(enemy.hp, hpBefore - 4321);

  eng.selectDisc(eng.getHand()[0].discId, 5);
  eng.commitPlayerActions();
  assert.ok(events.includes('diskSelected'));
  assert.ok(events.includes('beforeDamage'));
  assert.ok(events.includes('afterDamage'));
  assert.ok(events.includes('turnStart:1'));
  assert.ok(events.includes('turnEnd:1'));
});

test('PROTECT (0x2000) redirects hit to protector and blocks protector from triggering COUNTER', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 1, code: 'CONDITION_GOOD', sub: 'PROTECT', target: 'ONE', rate: 1000 },
        { artId: 2, code: 'CONDITION_GOOD', sub: 'COUNTER', target: 'SELF', effect: 1000, rate: 1000 },
      ],
      memoriaList: [
        { memoriaId: 1, type: 'ABILITY', name: 'ProtectAndCounter', artList: [1, 2] },
      ],
      playerList: [
        { cardId: 1, align: 'VOID', hp: 20000, attack: 3000, defence: 0, pos: 5, leader: true, discType1: 'MPUP', discType2: 'MPUP', discType3: 'MPUP' },
      ],
      waveList: [
        {
          enemyList: [
            { cardId: 2, align: 'VOID', hp: 30000, attack: 2000, defence: 0, pos: 4 },
            { cardId: 3, align: 'VOID', hp: 30000, attack: 2000, defence: 0, pos: 6, memoriaList: [1] },
          ],
        },
      ],
    }),
    { seed: 21 }
  );

  const victim = eng.model.enemyCamp.getUnitByPos(4);
  const protector = eng.model.enemyCamp.getUnitByPos(6);
  eng.selectDisc(eng.getHand()[0].discId, 4);
  const reports = eng.commitPlayerActions();
  const atkTicket = reports[0].tickets[0];
  assert.equal(atkTicket.actionResult.protectUnitUniqueId, protector.uniqueId);
  assert.equal(atkTicket.actionResult.protectedUnitUniqueId, victim.uniqueId);
  assert.equal(victim.hp, 30000, 'Protected victim takes zero damage');
  assert.ok(protector.hp < 30000, 'Protector absorbs the hit');
  assert.equal(
    reports[0].tickets.some((t) => t.ticketType === TicketType.ATTACK_COUNTER),
    false,
    'Protector hit (0x2000) must NEVER trigger COUNTER'
  );
});

// ---------------------------------------------------------------------------
// 17. Battle mission Japanese -> Chinese fallback table (1.8.1 MagiaLegacy)
// ---------------------------------------------------------------------------
test('translateBattleMissionDescription translates known JP missions and preserves unknown text', () => {
  assert.equal(translateBattleMissionDescription('一人も倒れずにクリア'), '无人退场下通关');
  assert.equal(translateBattleMissionDescription('コンティニュー無しでクリア'), '不使用续关下通关');
  assert.equal(translateBattleMissionDescription('10ターン以内クリア'), '10回合内通关');
  assert.equal(translateBattleMissionDescription('マギアを1回発動'), '发动1次Magia');
  assert.equal(translateBattleMissionDescription('合計残HPが50％以上でクリア'), '总计剩余HP在50 ％以上通关');
  assert.equal(translateBattleMissionDescription('環 いろはを含めてクリア'), '包含环彩羽通关');
  assert.equal(translateBattleMissionDescription('自定义未收录任务'), '自定义未收录任务');
});

// ---------------------------------------------------------------------------
// 18. Official Donor-Disc Connect (`connectDonorDisc`), Puella intersection & IndicateArts
// ---------------------------------------------------------------------------
test('connectDonorDisc transfers donor disc to receiver without requiring receiver hand disc & triggers Puella intersection', () => {
  const eng = new BattleEngine(
    makeMinimalBattle({
      artList: [
        { artId: 101, code: 'BUFF', sub: 'ATTACK', target: 'CONNECT', effect: 500, turn: 1 },
        { artId: 102, code: 'CONDITION_GOOD', sub: 'CRITICAL', target: 'SELF', rate: 1000, turn: 2 },
      ],
      connectList: [
        { connectId: 501, name: 'TestConnect', artList: [101] },
      ],
      memoriaList: [
        { memoriaId: 601, type: 'ABILITY', name: 'GuaranteedCrit', artList: [102] },
      ],
      playerList: [
        {
          cardId: 10015,
          charId: 1001,
          align: 'LIGHT',
          hp: 20000,
          attack: 4000,
          defence: 1000,
          pos: 5,
          leader: true,
          connectId: 501,
          discType1: 'MPUP',
          discType2: 'MPUP',
          discType3: 'MPUP',
          discType4: 'MPUP',
          discType5: 'MPUP',
        },
        {
          cardId: 10025,
          charId: 1002,
          align: 'WATER',
          hp: 20000,
          attack: 4500,
          defence: 1000,
          pos: 2,
          memoriaList: [601],
          discType1: 'CHARGE',
          discType2: 'CHARGE',
          discType3: 'CHARGE',
          discType4: 'CHARGE',
          discType5: 'CHARGE',
        },
      ],
      waveList: [
        {
          enemyList: [
            { cardId: 9001, align: 'VOID', hp: 80000, attack: 1000, defence: 0, pos: 5 },
          ],
        },
      ],
    }),
    { seed: 777 }
  );

  const donor = eng.model.playerCamp.getUnitByPos(5);
  const receiver = eng.model.playerCamp.getUnitByPos(2);
  donor.cp = 3;

  // Force hand to have 3 donor discs (receiver has ZERO discs in hand!)
  const hand = eng.getHand();
  for (let i = 0; i < 3; i++) {
    hand[i].ownerUniqueId = donor.uniqueId;
    hand[i].ownerPos = donor.pos;
    hand[i].discType = 6; // ACCELE
  }

  // Select 2 donor normal discs + 1 donor disc dragged onto receiver -> Puella Combo via {actor, connectDonor} intersection!
  assert.equal(eng.selectDisc(hand[0].discId, 5), true);
  assert.equal(eng.selectDisc(hand[1].discId, 5), true);
  assert.equal(eng.connectDonorDisc(hand[2].discId, receiver.pos, 5), true);

  const reports = eng.commitPlayerActions();
  const playerRep = reports[0];
  assert.equal(playerRep.combo.isPuella, true, '2 donor discs + 1 donor->receiver Connect disc must trigger Puella Combo');
  assert.equal(playerRep.combo.sameColor, 'ACCELE');

  // Verify CONNECT ticket preceded receiver's ATTACK ticket & donor CP reset to 0
  const connectIdx = playerRep.tickets.findIndex((t) => t.ticketType === TicketType.CONNECT);
  assert.ok(connectIdx >= 0, 'CONNECT ticket must be emitted');
  const receiverAtk = playerRep.tickets[connectIdx + 1];
  assert.equal(receiverAtk.actionResult.actorUniqueId, receiver.uniqueId, 'Receiver must execute donor dragged disc');
  assert.equal(donor.cp, 0, 'Donor CP resets to 0 after Connect');

  // Verify QbUiCutin indicateArts were populated (Combo=10, Passive/Crit=1/3)
  const allIndicates = playerRep.tickets.flatMap((t) => t.actionResult.indicateArts || []);
  assert.ok(allIndicates.some((x) => x.indicateType === 10), 'IndicateType 10 (Combo) must be recorded');
  assert.ok(allIndicates.some((x) => x.indicateType === 3), 'IndicateType 3 (Crit) must be recorded on receiver');
});

test('attack notifications reflect rolled enchants and Blast MP, once per source and ticket', () => {
  const input = makeMinimalBattle({
    artList: [
      { artId: 1, code: 'BUFF', sub: 'ATTACK', target: 'SELF', effect: 50 },
      { artId: 2, code: 'CONDITION_GOOD', sub: 'MP_PLUS_BLAST', target: 'SELF', effect: 30 },
      { artId: 3, code: 'ENCHANT', sub: 'CHARM', target: 'SELF', turn: 1, rate: 1000 },
    ],
    memoriaList: [
      { memoriaId: 11, type: 'ABILITY', name: 'Always equipped', artList: [1] },
      { memoriaId: 12, type: 'ABILITY', name: 'Blast MP', artList: [2] },
      { memoriaId: 13, type: 'ABILITY', name: 'Charm', artList: [3] },
    ],
  });
  input.playerList[0].memoriaList = [11, 12, 13];
  const template = input.waveList[0].enemyList[0];
  input.waveList[0].enemyList = [2, 5, 8].map(pos => ({
    ...template, pos, enemyKey: 'e' + pos, hp: 1000000, hpStart: 1000000,
  }));
  const engine = new BattleEngine(input, { seed: 110 });
  const hand = engine.getHand();
  for (const type of [DiscType.BLAST_HORIZONTAL, DiscType.ACCELE, DiscType.CHARGE]) {
    assert.ok(engine.selectDisc(hand.find(d => d.discType === type).discId));
  }
  const attacks = engine.commitPlayerActions()[0].tickets.filter(t => t.ticketType === be.TicketType.ATTACK);
  const ids = t => t.actionResult.indicateArts.filter(r => r.artUnitId).map(r => r.artUnitId);
  assert.deepEqual(ids(attacks[0]), [13, 12]);
  assert.ok(attacks[0].actionResult.indicateArts.filter(r => r.artUnitId).every(r => r.indicateType === 3));
  assert.deepEqual(ids(attacks[1]), [13]);
  assert.deepEqual(ids(attacks[2]), [13]);
});
