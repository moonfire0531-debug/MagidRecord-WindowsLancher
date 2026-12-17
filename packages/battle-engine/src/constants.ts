/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete constants, enumerations, and lookup tables derived from
 * M4_BATTLE_ENGINE_REVERSE_SPEC.md, M4_BATTLE_LONGTAIL_SPEC.md,
 * M4_BATTLE_LOGIC_PRESENTATION_BRIDGE_SPEC.md, and reverse/output/*.json.
 */

// ---------------------------------------------------------------------------
// Core numeric fixed-point & engine constants (QbDef::*)
// ---------------------------------------------------------------------------
export const MIN_MP = 1000;
export const MAX_MP = 2000;
export const DEFAULT_MP = 0;
export const MAX_CP = 3;
export const MAX_CHARGE_COUNT = 20;
export const MAX_ACTIONS_PER_TURN = 3;
export const DISC_HAND_SIZE = 5;
export const DISC_POOL_MAX_UNITS = 3;
export const DISC_LEADER_RATE = 40; // 40% weight boost for leader/helper

export const UNIT_DYING_RATE = 0.2;
export const UNIT_DAMAGE_DEFENCE_RATE = 0.3333;
export const UNIT_DAMAGE_MIN = 500;
export const UNIT_DAMAGE_RANDOM_RATE = 0.05;
export const CRITICAL_RATE = 2.0;
export const MAGIA_COMBO_BONUS = 0.1;
export const ATTACK_ALIGNMENT_ADD_RATE = 1.2;
export const ARENA_DAMAGE_DISC_RATE = 0.7;
export const ARENA_DAMAGE_MAGIA_RATE = 0.5;
export const ARENA_CHARGE_DAMAGE_RATE = 0.9;
export const MAX_CHARGE_DAMAGE_RATE = 5.5;
export const MAX_BONUS_FLAT_DAMAGE = 500_000;
export const FINAL_DAMAGE_FLOOR = 250;
export const FINAL_DAMAGE_CAP = 9_999_999;
export const MAX_LIMIT_VALUE = 1_000_000_000;

export const MIN_BUFF_VALUE = -950;
export const MAX_BUFF_VALUE = 1000;
export const MIN_DAMAGE_MOD_TOTAL = 300;
export const MAX_DAMAGE_MOD_TOTAL = 3000;
export const MIN_WEAK_MOD_TOTAL = 300;
export const MAX_WEAK_MOD_TOTAL = 2000;

export const MAX_DOT_RATE = 300; // 30% max HP
export const MAX_POISON_DAMAGE = 10_000;

export const BASE_MP_ACCELE = 70;
export const BASE_MP_CHARGE = 20;
export const BASE_MP_BLAST = 0;
export const FIRST_ACCELE_BONUS_MP = 30;
export const ACCELE_COMBO_PARTY_MP = 200;
export const DAMAGED_BASE_MP_QUEST = 40;
export const DAMAGED_BASE_MP_ARENA = 60;
export const ATTACK_MP_MODE_RATE_QUEST = 1.0;
export const ATTACK_MP_MODE_RATE_ARENA = 1.5;

export const ORDER_BONUS_BLAST_DISC_TABLE: readonly [number, number, number] = [1.0, 1.1, 1.2];
export const ORDER_BONUS_MP_TABLE: readonly [number, number, number] = [1.0, 1.5, 2.0];

// ---------------------------------------------------------------------------
// 1. SkillCode (25 values: 0..24)
// ---------------------------------------------------------------------------
export enum SkillCode {
  NONE = 0,
  ATTACK = 1,
  HEAL = 2,
  RESURRECT = 3,
  BUFF = 4,
  DEBUFF = 5,
  CONDITION_BAD = 6,
  CONDITION_GOOD = 7,
  REVOKE = 8,
  BUFF_DYING = 9,
  BUFF_HPMAX = 10,
  BUFF_PARTY_DIE = 11,
  BUFF_DIE = 12,
  DEBUFF_DIE = 13,
  LIMITED_UNIT = 14,
  LIMITED_MAP = 15,
  IGNORE = 16,
  ENCHANT = 17,
  DRAW = 18,
  INITIAL = 19,
  OTHER = 20,
  LIMITED_ENEMY_TYPE = 21,
  DAMAGE = 22,
  TURN_ALLY = 23,
  TURN_ENEMY = 24,
}

export const SKILL_CODE_FROM_STRING: Readonly<Record<string, SkillCode>> = {
  NONE: SkillCode.NONE,
  ATTACK: SkillCode.ATTACK,
  HEAL: SkillCode.HEAL,
  RESURRECT: SkillCode.RESURRECT,
  BUFF: SkillCode.BUFF,
  DEBUFF: SkillCode.DEBUFF,
  CONDITION_BAD: SkillCode.CONDITION_BAD,
  CONDITION_GOOD: SkillCode.CONDITION_GOOD,
  REVOKE: SkillCode.REVOKE,
  BUFF_DYING: SkillCode.BUFF_DYING,
  BUFF_HPMAX: SkillCode.BUFF_HPMAX,
  BUFF_PARTY_DIE: SkillCode.BUFF_PARTY_DIE,
  BUFF_DIE: SkillCode.BUFF_DIE,
  DEBUFF_DIE: SkillCode.DEBUFF_DIE,
  LIMITED_UNIT: SkillCode.LIMITED_UNIT,
  LIMITED_MAP: SkillCode.LIMITED_MAP,
  IGNORE: SkillCode.IGNORE,
  ENCHANT: SkillCode.ENCHANT,
  DRAW: SkillCode.DRAW,
  INITIAL: SkillCode.INITIAL,
  OTHER: SkillCode.OTHER,
  LIMITED_ENEMY_TYPE: SkillCode.LIMITED_ENEMY_TYPE,
  DAMAGE: SkillCode.DAMAGE,
  TURN_ALLY: SkillCode.TURN_ALLY,
  TURN_ENEMY: SkillCode.TURN_ENEMY,
};

// ---------------------------------------------------------------------------
// 2. BuffObject (27 values: 0..26)
// ---------------------------------------------------------------------------
export enum BuffObject {
  NONE = 0,
  ATTACK = 1,
  DEFENSE = 2,
  DAMAGE = 3,
  ACCEL = 4,
  BLAST = 5,
  CHARGE = 6,
  MAGIA = 7,
  RESIST = 8,
  MP_GAIN = 9,
  CHARGING = 10,
  MP_GAIN_OVER100 = 11,
  DOPPEL = 12,
  WEAK_BLAST = 13,
  WEAK_CHARGE_DONE = 14,
  WEAK_WATER = 15,
  WEAK_FIRE = 16,
  WEAK_TIMBER = 17,
  WEAK_LIGHT = 18,
  WEAK_DARK = 19,
  WEAK_VOID = 20,
  ATTACK_FIRE = 21,
  ATTACK_DARK = 22,
  ATTACK_LIGHT = 23,
  ATTACK_WATER = 24,
  ATTACK_TIMBER = 25,
  ADD_DAMAGE = 26,
}

export const BUFF_OBJECT_COUNT = 27;

export const BUFF_OBJECT_FROM_STRING: Readonly<Record<string, BuffObject>> = {
  NONE: BuffObject.NONE,
  ATTACK: BuffObject.ATTACK,
  DEFENSE: BuffObject.DEFENSE,
  DAMAGE: BuffObject.DAMAGE,
  ACCEL: BuffObject.ACCEL,
  BLAST: BuffObject.BLAST,
  CHARGE: BuffObject.CHARGE,
  MAGIA: BuffObject.MAGIA,
  RESIST: BuffObject.RESIST,
  MP_GAIN: BuffObject.MP_GAIN,
  CHARGING: BuffObject.CHARGING,
  MP_GAIN_OVER100: BuffObject.MP_GAIN_OVER100,
  DOPPEL: BuffObject.DOPPEL,
  WEAK_BLAST: BuffObject.WEAK_BLAST,
  WEAK_CHARGE_DONE: BuffObject.WEAK_CHARGE_DONE,
  WEAK_WATER: BuffObject.WEAK_WATER,
  WEAK_FIRE: BuffObject.WEAK_FIRE,
  WEAK_TIMBER: BuffObject.WEAK_TIMBER,
  WEAK_LIGHT: BuffObject.WEAK_LIGHT,
  WEAK_DARK: BuffObject.WEAK_DARK,
  WEAK_VOID: BuffObject.WEAK_VOID,
  ATTACK_FIRE: BuffObject.ATTACK_FIRE,
  ATTACK_DARK: BuffObject.ATTACK_DARK,
  ATTACK_LIGHT: BuffObject.ATTACK_LIGHT,
  ATTACK_WATER: BuffObject.ATTACK_WATER,
  ATTACK_TIMBER: BuffObject.ATTACK_TIMBER,
  ADD_DAMAGE: BuffObject.ADD_DAMAGE,
};

// BuffObject 1..12 are clamped to [-950, +1000] in QbUnit::resetParameter
export function isClampedBuffObject(obj: BuffObject): boolean {
  return obj >= BuffObject.ATTACK && obj <= BuffObject.DOPPEL;
}

// ---------------------------------------------------------------------------
// 3. Condition (52 conditions: kind=1 bad 1..16, kind=2 good 1..36)
// ---------------------------------------------------------------------------
export enum ConditionKind {
  NONE = 0,
  BAD = 1,
  GOOD = 2,
}

export enum ConditionBadId {
  CHARM = 1,
  STUN = 2,
  RESTRAINT = 3,
  POISON = 4,
  BURN = 5,
  CURSE = 6,
  FOG = 7,
  DARKNESS = 8,
  BLINDNESS = 9,
  BAN_SKILL = 10,
  BAN_MAGIA = 11,
  INVALID_HEAL_HP = 12,
  INVALID_HEAL_MP = 13,
  DEBUFF = 14,
  CONDITION_BAD = 15,
  DAMAGE_UP_BAD_NUM = 16,
}

export enum ConditionGoodId {
  DAMAGE_UP = 1,
  DAMAGE_DOWN = 2,
  CRITICAL = 3,
  LINKED_MAGIA = 4,
  DEFENSE_IGNORED = 5,
  AVOID = 6,
  COUNTER = 7,
  PURSUE = 8,
  GUTS = 9,
  PROVOKE = 10,
  AUTO_HEAL = 11,
  SKILL_QUICK = 12,
  SKILL_QUICK_WEAKED = 13,
  MP_PLUS_WEAKED = 14,
  DAMAGED_SKILL_CHARGE = 15,
  PROTECT = 16,
  DAMAGE_UP_BAD = 17,
  SURVIVE = 18,
  DAMAGE_DOWN_ACCEL = 19,
  DAMAGE_DOWN_BLAST = 20,
  DAMAGE_DOWN_CHARGE = 21,
  DAMAGE_DOWN_CHARGE_DONE = 22,
  DAMAGE_DOWN_NODISK = 23,
  DAMAGE_DOWN_FIRE = 24,
  DAMAGE_DOWN_WATER = 25,
  DAMAGE_DOWN_TIMBER = 26,
  DAMAGE_DOWN_LIGHT = 27,
  DAMAGE_DOWN_DARK = 28,
  DAMAGE_DOWN_VOID = 29,
  C_COMBO_PLUS = 30,
  MP_PLUS_BLAST = 31,
  MP_PLUS_DAMAGED = 32,
  IMITATE_ATTRIBUTE = 33,
  NO_COST_CHARGE = 34,
  BARRIER = 35,
  REFLECT_DEBUFF = 36,
}

export interface ConditionDef {
  readonly kind: ConditionKind;
  readonly id: number;
  readonly name: string;
  readonly packed: number; // kind * 0x10000 + id (safe 32-bit key)
}

export function packCondition(kind: ConditionKind, id: number): number {
  return (kind << 16) | (id & 0xffff);
}

export const CONDITION_NONE: ConditionDef = {
  kind: ConditionKind.NONE,
  id: 0,
  name: 'NONE',
  packed: 0,
};

export const CONDITION_LIST: readonly ConditionDef[] = [
  CONDITION_NONE,
  // Bad conditions (kind=1, id=1..16)
  { kind: ConditionKind.BAD, id: ConditionBadId.CHARM, name: 'CHARM', packed: packCondition(ConditionKind.BAD, 1) },
  { kind: ConditionKind.BAD, id: ConditionBadId.STUN, name: 'STUN', packed: packCondition(ConditionKind.BAD, 2) },
  { kind: ConditionKind.BAD, id: ConditionBadId.RESTRAINT, name: 'RESTRAINT', packed: packCondition(ConditionKind.BAD, 3) },
  { kind: ConditionKind.BAD, id: ConditionBadId.POISON, name: 'POISON', packed: packCondition(ConditionKind.BAD, 4) },
  { kind: ConditionKind.BAD, id: ConditionBadId.BURN, name: 'BURN', packed: packCondition(ConditionKind.BAD, 5) },
  { kind: ConditionKind.BAD, id: ConditionBadId.CURSE, name: 'CURSE', packed: packCondition(ConditionKind.BAD, 6) },
  { kind: ConditionKind.BAD, id: ConditionBadId.FOG, name: 'FOG', packed: packCondition(ConditionKind.BAD, 7) },
  { kind: ConditionKind.BAD, id: ConditionBadId.DARKNESS, name: 'DARKNESS', packed: packCondition(ConditionKind.BAD, 8) },
  { kind: ConditionKind.BAD, id: ConditionBadId.BLINDNESS, name: 'BLINDNESS', packed: packCondition(ConditionKind.BAD, 9) },
  { kind: ConditionKind.BAD, id: ConditionBadId.BAN_SKILL, name: 'BAN_SKILL', packed: packCondition(ConditionKind.BAD, 10) },
  { kind: ConditionKind.BAD, id: ConditionBadId.BAN_MAGIA, name: 'BAN_MAGIA', packed: packCondition(ConditionKind.BAD, 11) },
  { kind: ConditionKind.BAD, id: ConditionBadId.INVALID_HEAL_HP, name: 'INVALID_HEAL_HP', packed: packCondition(ConditionKind.BAD, 12) },
  { kind: ConditionKind.BAD, id: ConditionBadId.INVALID_HEAL_MP, name: 'INVALID_HEAL_MP', packed: packCondition(ConditionKind.BAD, 13) },
  { kind: ConditionKind.BAD, id: ConditionBadId.DEBUFF, name: 'DEBUFF', packed: packCondition(ConditionKind.BAD, 14) },
  { kind: ConditionKind.BAD, id: ConditionBadId.CONDITION_BAD, name: 'CONDITION_BAD', packed: packCondition(ConditionKind.BAD, 15) },
  { kind: ConditionKind.BAD, id: ConditionBadId.DAMAGE_UP_BAD_NUM, name: 'DAMAGE_UP_BAD_NUM', packed: packCondition(ConditionKind.BAD, 16) },
  // Good conditions (kind=2, id=1..36)
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_UP, name: 'DAMAGE_UP', packed: packCondition(ConditionKind.GOOD, 1) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN, name: 'DAMAGE_DOWN', packed: packCondition(ConditionKind.GOOD, 2) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.CRITICAL, name: 'CRITICAL', packed: packCondition(ConditionKind.GOOD, 3) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.LINKED_MAGIA, name: 'LINKED_MAGIA', packed: packCondition(ConditionKind.GOOD, 4) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DEFENSE_IGNORED, name: 'DEFENSE_IGNORED', packed: packCondition(ConditionKind.GOOD, 5) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.AVOID, name: 'AVOID', packed: packCondition(ConditionKind.GOOD, 6) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.COUNTER, name: 'COUNTER', packed: packCondition(ConditionKind.GOOD, 7) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.PURSUE, name: 'PURSUE', packed: packCondition(ConditionKind.GOOD, 8) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.GUTS, name: 'GUTS', packed: packCondition(ConditionKind.GOOD, 9) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.PROVOKE, name: 'PROVOKE', packed: packCondition(ConditionKind.GOOD, 10) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.AUTO_HEAL, name: 'AUTO_HEAL', packed: packCondition(ConditionKind.GOOD, 11) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.SKILL_QUICK, name: 'SKILL_QUICK', packed: packCondition(ConditionKind.GOOD, 12) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.SKILL_QUICK_WEAKED, name: 'SKILL_QUICK_WEAKED', packed: packCondition(ConditionKind.GOOD, 13) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.MP_PLUS_WEAKED, name: 'MP_PLUS_WEAKED', packed: packCondition(ConditionKind.GOOD, 14) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGED_SKILL_CHARGE, name: 'DAMAGED_SKILL_CHARGE', packed: packCondition(ConditionKind.GOOD, 15) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.PROTECT, name: 'PROTECT', packed: packCondition(ConditionKind.GOOD, 16) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_UP_BAD, name: 'DAMAGE_UP_BAD', packed: packCondition(ConditionKind.GOOD, 17) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.SURVIVE, name: 'SURVIVE', packed: packCondition(ConditionKind.GOOD, 18) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_ACCEL, name: 'DAMAGE_DOWN_ACCEL', packed: packCondition(ConditionKind.GOOD, 19) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_BLAST, name: 'DAMAGE_DOWN_BLAST', packed: packCondition(ConditionKind.GOOD, 20) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_CHARGE, name: 'DAMAGE_DOWN_CHARGE', packed: packCondition(ConditionKind.GOOD, 21) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_CHARGE_DONE, name: 'DAMAGE_DOWN_CHARGE_DONE', packed: packCondition(ConditionKind.GOOD, 22) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_NODISK, name: 'DAMAGE_DOWN_NODISK', packed: packCondition(ConditionKind.GOOD, 23) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_FIRE, name: 'DAMAGE_DOWN_FIRE', packed: packCondition(ConditionKind.GOOD, 24) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_WATER, name: 'DAMAGE_DOWN_WATER', packed: packCondition(ConditionKind.GOOD, 25) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_TIMBER, name: 'DAMAGE_DOWN_TIMBER', packed: packCondition(ConditionKind.GOOD, 26) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_LIGHT, name: 'DAMAGE_DOWN_LIGHT', packed: packCondition(ConditionKind.GOOD, 27) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_DARK, name: 'DAMAGE_DOWN_DARK', packed: packCondition(ConditionKind.GOOD, 28) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.DAMAGE_DOWN_VOID, name: 'DAMAGE_DOWN_VOID', packed: packCondition(ConditionKind.GOOD, 29) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.C_COMBO_PLUS, name: 'C_COMBO_PLUS', packed: packCondition(ConditionKind.GOOD, 30) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.MP_PLUS_BLAST, name: 'MP_PLUS_BLAST', packed: packCondition(ConditionKind.GOOD, 31) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.MP_PLUS_DAMAGED, name: 'MP_PLUS_DAMAGED', packed: packCondition(ConditionKind.GOOD, 32) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.IMITATE_ATTRIBUTE, name: 'IMITATE_ATTRIBUTE', packed: packCondition(ConditionKind.GOOD, 33) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.NO_COST_CHARGE, name: 'NO_COST_CHARGE', packed: packCondition(ConditionKind.GOOD, 34) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.BARRIER, name: 'BARRIER', packed: packCondition(ConditionKind.GOOD, 35) },
  { kind: ConditionKind.GOOD, id: ConditionGoodId.REFLECT_DEBUFF, name: 'REFLECT_DEBUFF', packed: packCondition(ConditionKind.GOOD, 36) },
];

export const CONDITION_FROM_STRING: Readonly<Record<string, ConditionDef>> = Object.fromEntries(
  CONDITION_LIST.map((c) => [c.name, c])
);

export const CONDITION_BY_PACKED: Readonly<Record<number, ConditionDef>> = Object.fromEntries(
  CONDITION_LIST.map((c) => [c.packed, c])
);

// ---------------------------------------------------------------------------
// 4. StatusFlags 32-bit mask & 3-tier bad status implicit options
//    (.rodata 0x16A5040 & 0x16A5750)
// ---------------------------------------------------------------------------
export const StatusFlag = {
  STATIC_MASK: 0x000f,
  BOSS_BODY: 1 << 1,          // 0x0002: multi-part boss body
  LOCK_1HP_ENEMY: 1 << 2,     // 0x0004: unkillable story enemy locked at 1 HP
  AUTO_HEAL: 1 << 5,          // 0x0020
  IMMOBILE: 1 << 7,           // 0x0080: CHARM / STUN / RESTRAINT
  DOT: 1 << 8,                // 0x0100: POISON / BURN / CURSE
  MISS: 1 << 9,               // 0x0200: FOG / DARKNESS / BLINDNESS
  BAN_SKILL: 1 << 10,         // 0x0400
  BAN_MAGIA: 1 << 11,         // 0x0800
  WEAK_ALIGN_120: 1 << 12,    // 0x1000: 2nd & 3rd tier bad status -> x1.2 on weakness
  INVALID_HEAL_HP: 1 << 13,   // 0x2000: INVALID_HEAL_HP + all 3rd tier bad status
  INVALID_HEAL_MP: 1 << 14,   // 0x4000: INVALID_HEAL_MP
} as const;

// Primary status bit index for Condition(kind=1, id=1..13)
const BAD_PRIMARY_BIT: Readonly<Record<number, number>> = {
  [ConditionBadId.CHARM]: 7,
  [ConditionBadId.STUN]: 7,
  [ConditionBadId.RESTRAINT]: 7,
  [ConditionBadId.POISON]: 8,
  [ConditionBadId.BURN]: 8,
  [ConditionBadId.CURSE]: 8,
  [ConditionBadId.FOG]: 9,
  [ConditionBadId.DARKNESS]: 9,
  [ConditionBadId.BLINDNESS]: 9,
  [ConditionBadId.BAN_SKILL]: 10,
  [ConditionBadId.BAN_MAGIA]: 11,
  [ConditionBadId.INVALID_HEAL_HP]: 13,
  [ConditionBadId.INVALID_HEAL_MP]: 14,
};

// Implicit status options bitmask (0x16A5750) for tier-2 and tier-3 bad statuses
const BAD_STATUS_OPTIONS: Readonly<Record<number, number>> = {
  // Tier 2: STUN(2), BURN(5), DARKNESS(8) -> Bit 12 (0x1000)
  [ConditionBadId.STUN]: StatusFlag.WEAK_ALIGN_120,
  [ConditionBadId.BURN]: StatusFlag.WEAK_ALIGN_120,
  [ConditionBadId.DARKNESS]: StatusFlag.WEAK_ALIGN_120,
  // Tier 3: RESTRAINT(3), CURSE(6), BLINDNESS(9) -> Bit 12 | Bit 13 (0x3000)
  [ConditionBadId.RESTRAINT]: StatusFlag.WEAK_ALIGN_120 | StatusFlag.INVALID_HEAL_HP,
  [ConditionBadId.CURSE]: StatusFlag.WEAK_ALIGN_120 | StatusFlag.INVALID_HEAL_HP,
  [ConditionBadId.BLINDNESS]: StatusFlag.WEAK_ALIGN_120 | StatusFlag.INVALID_HEAL_HP,
};

export function getConditionPrimaryStatusBit(kind: ConditionKind, id: number): number {
  if (kind === ConditionKind.BAD) {
    return BAD_PRIMARY_BIT[id] ?? 0;
  }
  if (kind === ConditionKind.GOOD && id === ConditionGoodId.AUTO_HEAL) {
    return 5;
  }
  return 0;
}

export function getConditionStatusOptionsMask(kind: ConditionKind, id: number): number {
  if (kind === ConditionKind.BAD) {
    return BAD_STATUS_OPTIONS[id] ?? 0;
  }
  return 0;
}

export function getConditionStatusMask(kind: ConditionKind, id: number): number {
  const bit = getConditionPrimaryStatusBit(kind, id);
  if (bit === 0) return 0;
  return (1 << bit) | getConditionStatusOptionsMask(kind, id);
}

// ---------------------------------------------------------------------------
// 5. Sub-object enums (Attack, Heal, Revoke, Target, Draw, Initial, Damage, ArtTurn)
// ---------------------------------------------------------------------------
export enum AttackObject {
  NONE = 0,
  DUMMY = 1,
  DAMAGE = 2,
  ALIGNMENT = 3,
  LINKED_DAMAGE = 4,
  FIXED_HP = 5,
  TYPE = 6,
  DAMAGE_UP_BADS = 7,
  RATE_DAMAGE = 8,
}

export const ATTACK_OBJECT_FROM_STRING: Readonly<Record<string, AttackObject>> = {
  NONE: AttackObject.DAMAGE, // Empty/NONE sub on ATTACK defaults to standard DAMAGE
  DUMMY: AttackObject.DUMMY,
  DAMAGE: AttackObject.DAMAGE,
  ALIGNMENT: AttackObject.ALIGNMENT,
  LINKED_DAMAGE: AttackObject.LINKED_DAMAGE,
  FIXED_HP: AttackObject.FIXED_HP,
  TYPE: AttackObject.TYPE,
  DAMAGE_UP_BADS: AttackObject.DAMAGE_UP_BADS,
  RATE_DAMAGE: AttackObject.RATE_DAMAGE,
};

export enum HealObject {
  NONE = 0,
  HP = 1,
  MP = 2,
  MP_DAMAGE = 3,
}

export const HEAL_OBJECT_FROM_STRING: Readonly<Record<string, HealObject>> = {
  NONE: HealObject.NONE,
  HP: HealObject.HP,
  MP: HealObject.MP,
  MP_DAMAGE: HealObject.MP_DAMAGE,
};

export enum RevokeObject {
  NONE = 0,
  BUFF = 1,
  DEBUFF = 2,
  BAD = 3,
  GOOD = 4,
}

export const REVOKE_OBJECT_FROM_STRING: Readonly<Record<string, RevokeObject>> = {
  NONE: RevokeObject.NONE,
  BUFF: RevokeObject.BUFF,
  DEBUFF: RevokeObject.DEBUFF,
  BAD: RevokeObject.BAD,
  GOOD: RevokeObject.GOOD,
};

export enum ArtTarget {
  NONE = 0,
  ONE = 1,
  SELF = 2,
  CONNECT = 3,
  TARGET = 4,
  ALL = 5,
  HORIZONTAL = 6,
  VERTICAL = 7,
  CROSS = 8,
  X = 9,
  RANDOM = 10,
  FIRE = 11,
  WATER = 12,
  TIMBER = 13,
  LIGHT = 14,
  DARK = 15,
  DYING = 16,
  LIMITED = 17,
  VOID = 18,
}

export const ART_TARGET_FROM_STRING: Readonly<Record<string, ArtTarget>> = {
  NONE: ArtTarget.NONE,
  ONE: ArtTarget.ONE,
  SELF: ArtTarget.SELF,
  CONNECT: ArtTarget.CONNECT,
  TARGET: ArtTarget.TARGET,
  ALL: ArtTarget.ALL,
  HORIZONTAL: ArtTarget.HORIZONTAL,
  VERTICAL: ArtTarget.VERTICAL,
  CROSS: ArtTarget.CROSS,
  X: ArtTarget.X,
  RANDOM: ArtTarget.RANDOM,
  FIRE: ArtTarget.FIRE,
  WATER: ArtTarget.WATER,
  TIMBER: ArtTarget.TIMBER,
  LIGHT: ArtTarget.LIGHT,
  DARK: ArtTarget.DARK,
  DYING: ArtTarget.DYING,
  LIMITED: ArtTarget.LIMITED,
  VOID: ArtTarget.VOID,
};

export enum DrawObject {
  AGAIN = 0,
  ALIGNMENT = 1,
  CHARACTER = 2,
  ACCEL = 3,
  BLAST = 4,
  CHARGE = 5,
}

export const DRAW_OBJECT_FROM_STRING: Readonly<Record<string, DrawObject>> = {
  AGAIN: DrawObject.AGAIN,
  ALIGNMENT: DrawObject.ALIGNMENT,
  CHARACTER: DrawObject.CHARACTER,
  ACCEL: DrawObject.ACCEL,
  BLAST: DrawObject.BLAST,
  CHARGE: DrawObject.CHARGE,
};

export enum InitialObject {
  NONE = 0,
  HP = 1,
  MP = 2,
}

export const INITIAL_OBJECT_FROM_STRING: Readonly<Record<string, InitialObject>> = {
  NONE: InitialObject.NONE,
  HP: InitialObject.HP,
  MP: InitialObject.MP,
};

export enum DamageObject {
  NONE = 0,
  ALLY = 1,
}

export const DAMAGE_OBJECT_FROM_STRING: Readonly<Record<string, DamageObject>> = {
  NONE: DamageObject.NONE,
  ALLY: DamageObject.ALLY,
};

export enum ArtTurnObject {
  NONE = 0,
  BUFF = 1,
  DEBUFF = 2,
  CONDITION_GOOD = 3,
}

export const ART_TURN_OBJECT_FROM_STRING: Readonly<Record<string, ArtTurnObject>> = {
  NONE: ArtTurnObject.NONE,
  BUFF: ArtTurnObject.BUFF,
  DEBUFF: ArtTurnObject.DEBUFF,
  CONDITION_GOOD: ArtTurnObject.CONDITION_GOOD,
};

// ---------------------------------------------------------------------------
// 6. Alignment (0..6) & Affinity Matrix (.rodata 0x16A8318)
// ---------------------------------------------------------------------------
export enum Alignment {
  NONE = 0,
  FIRE = 1,
  WATER = 2,
  TIMBER = 3,
  LIGHT = 4,
  DARK = 5,
  VOID = 6,
}

export const ALIGNMENT_FROM_STRING: Readonly<Record<string, Alignment>> = {
  NONE: Alignment.NONE,
  ALL: Alignment.NONE,
  FIRE: Alignment.FIRE,
  WATER: Alignment.WATER,
  TIMBER: Alignment.TIMBER,
  LIGHT: Alignment.LIGHT,
  DARK: Alignment.DARK,
  VOID: Alignment.VOID,
};

export const ALIGNMENT_TO_STRING: Readonly<Record<Alignment, string>> = {
  [Alignment.NONE]: 'NONE',
  [Alignment.FIRE]: 'FIRE',
  [Alignment.WATER]: 'WATER',
  [Alignment.TIMBER]: 'TIMBER',
  [Alignment.LIGHT]: 'LIGHT',
  [Alignment.DARK]: 'DARK',
  [Alignment.VOID]: 'VOID',
};

// Target -> { weakToAttacker, resistsAttacker }
export const ALIGNMENT_MATRIX: Readonly<
  Record<Alignment, { weakTo: Alignment; resists: Alignment }>
> = {
  [Alignment.NONE]: { weakTo: Alignment.NONE, resists: Alignment.NONE },
  [Alignment.FIRE]: { weakTo: Alignment.WATER, resists: Alignment.TIMBER },
  [Alignment.WATER]: { weakTo: Alignment.TIMBER, resists: Alignment.FIRE },
  [Alignment.TIMBER]: { weakTo: Alignment.FIRE, resists: Alignment.WATER },
  [Alignment.LIGHT]: { weakTo: Alignment.DARK, resists: Alignment.NONE },
  [Alignment.DARK]: { weakTo: Alignment.LIGHT, resists: Alignment.NONE },
  [Alignment.VOID]: { weakTo: Alignment.NONE, resists: Alignment.NONE },
};

// ArtAlignmentBuffTable_16A5020: Alignment -> ATTACK_<ALIGN> BuffObject
export const ALIGNMENT_ATTACK_BUFF_TABLE: Readonly<Record<Alignment, BuffObject>> = {
  [Alignment.NONE]: BuffObject.NONE,
  [Alignment.FIRE]: BuffObject.ATTACK_FIRE,
  [Alignment.WATER]: BuffObject.ATTACK_WATER,
  [Alignment.TIMBER]: BuffObject.ATTACK_TIMBER,
  [Alignment.LIGHT]: BuffObject.ATTACK_LIGHT,
  [Alignment.DARK]: BuffObject.ATTACK_DARK,
  [Alignment.VOID]: BuffObject.NONE,
};

// AlignmentWeakBuffTable_1C3AAC8: Alignment -> WEAK_<ALIGN> BuffObject
export const ALIGNMENT_WEAK_BUFF_TABLE: Readonly<Record<Alignment, BuffObject>> = {
  [Alignment.NONE]: BuffObject.NONE,
  [Alignment.FIRE]: BuffObject.WEAK_FIRE,
  [Alignment.WATER]: BuffObject.WEAK_WATER,
  [Alignment.TIMBER]: BuffObject.WEAK_TIMBER,
  [Alignment.LIGHT]: BuffObject.WEAK_LIGHT,
  [Alignment.DARK]: BuffObject.WEAK_DARK,
  [Alignment.VOID]: BuffObject.WEAK_VOID,
};

// Alignment -> DAMAGE_DOWN_<ALIGN> ConditionGoodId
export const ALIGNMENT_DAMAGE_DOWN_CONDITION: Readonly<Record<Alignment, ConditionGoodId | 0>> = {
  [Alignment.NONE]: 0,
  [Alignment.FIRE]: ConditionGoodId.DAMAGE_DOWN_FIRE,
  [Alignment.WATER]: ConditionGoodId.DAMAGE_DOWN_WATER,
  [Alignment.TIMBER]: ConditionGoodId.DAMAGE_DOWN_TIMBER,
  [Alignment.LIGHT]: ConditionGoodId.DAMAGE_DOWN_LIGHT,
  [Alignment.DARK]: ConditionGoodId.DAMAGE_DOWN_DARK,
  [Alignment.VOID]: ConditionGoodId.DAMAGE_DOWN_VOID,
};

export function getAlignmentFromArtTarget(target: ArtTarget): Alignment {
  switch (target) {
    case ArtTarget.FIRE:
      return Alignment.FIRE;
    case ArtTarget.WATER:
      return Alignment.WATER;
    case ArtTarget.TIMBER:
      return Alignment.TIMBER;
    case ArtTarget.LIGHT:
      return Alignment.LIGHT;
    case ArtTarget.DARK:
      return Alignment.DARK;
    case ArtTarget.VOID:
      return Alignment.VOID;
    default:
      return Alignment.NONE;
  }
}

// ---------------------------------------------------------------------------
// 7. DiscType, ChargeRateTable (1..20), DiscChainPowerRate (8-state table)
// ---------------------------------------------------------------------------
export enum DiscType {
  NONE = 0,
  BLAST_HORIZONTAL = 2, // RANGE_H
  BLAST_VERTICAL = 3,   // RANGE_V
  BLAST_SLASH = 4,      // RANGE_S (diagonal /)
  BLAST_BACKSLASH = 5,  // RANGE_B (diagonal \)
  ACCELE = 6,           // MPUP
  CHARGE = 7,           // CHARGE
  MAGIA = 9,
  DOPPEL = 10,
}

export const DISC_TYPE_FROM_STRING: Readonly<Record<string, DiscType>> = {
  NONE: DiscType.NONE,
  RANGE_H: DiscType.BLAST_HORIZONTAL,
  RANGE_V: DiscType.BLAST_VERTICAL,
  RANGE_S: DiscType.BLAST_SLASH,
  RANGE_B: DiscType.BLAST_BACKSLASH,
  BLAST_H: DiscType.BLAST_HORIZONTAL,
  BLAST_V: DiscType.BLAST_VERTICAL,
  MPUP: DiscType.ACCELE,
  ACCELE: DiscType.ACCELE,
  ACCEL: DiscType.ACCELE,
  CHARGE: DiscType.CHARGE,
  MAGIA: DiscType.MAGIA,
  DOPPEL: DiscType.DOPPEL,
};

export function isBlastDisc(discType: DiscType): boolean {
  return (
    discType === DiscType.BLAST_HORIZONTAL ||
    discType === DiscType.BLAST_VERTICAL ||
    discType === DiscType.BLAST_SLASH ||
    discType === DiscType.BLAST_BACKSLASH
  );
}

export function isCommandDisc(discType: DiscType): boolean {
  return isBlastDisc(discType) || discType === DiscType.ACCELE || discType === DiscType.CHARGE;
}

export function getDiscColorGroup(discType: DiscType): 'BLAST' | 'ACCELE' | 'CHARGE' | 'OTHER' {
  if (isBlastDisc(discType)) return 'BLAST';
  if (discType === DiscType.ACCELE) return 'ACCELE';
  if (discType === DiscType.CHARGE) return 'CHARGE';
  return 'OTHER';
}

export interface ChargeRateEntry {
  readonly blastDamage: number;
  readonly acceleDamage: number;
  readonly acceleMp: number;
}

// Index 0 = unused (1.0), index 1..20 = Charge 1..20
export const CHARGE_RATE_TABLE: readonly ChargeRateEntry[] = [
  { blastDamage: 1.0, acceleDamage: 1.0, acceleMp: 1.0 },
  { blastDamage: 1.4, acceleDamage: 1.1, acceleMp: 1.3 }, // 1
  { blastDamage: 1.7, acceleDamage: 1.2, acceleMp: 1.6 }, // 2
  { blastDamage: 2.0, acceleDamage: 1.3, acceleMp: 1.9 }, // 3
  { blastDamage: 2.3, acceleDamage: 1.4, acceleMp: 2.2 }, // 4
  { blastDamage: 2.5, acceleDamage: 1.5, acceleMp: 2.5 }, // 5
  { blastDamage: 2.7, acceleDamage: 1.6, acceleMp: 2.7 }, // 6
  { blastDamage: 2.9, acceleDamage: 1.7, acceleMp: 2.9 }, // 7
  { blastDamage: 3.1, acceleDamage: 1.8, acceleMp: 3.1 }, // 8
  { blastDamage: 3.3, acceleDamage: 1.9, acceleMp: 3.3 }, // 9
  { blastDamage: 3.5, acceleDamage: 2.0, acceleMp: 3.5 }, // 10
  { blastDamage: 3.7, acceleDamage: 2.1, acceleMp: 3.9 }, // 11
  { blastDamage: 3.9, acceleDamage: 2.2, acceleMp: 4.3 }, // 12
  { blastDamage: 4.1, acceleDamage: 2.3, acceleMp: 4.7 }, // 13
  { blastDamage: 4.3, acceleDamage: 2.4, acceleMp: 5.1 }, // 14
  { blastDamage: 4.5, acceleDamage: 2.5, acceleMp: 5.5 }, // 15
  { blastDamage: 4.6, acceleDamage: 2.6, acceleMp: 6.0 }, // 16
  { blastDamage: 4.7, acceleDamage: 2.7, acceleMp: 6.5 }, // 17
  { blastDamage: 4.8, acceleDamage: 2.8, acceleMp: 7.0 }, // 18
  { blastDamage: 4.9, acceleDamage: 2.9, acceleMp: 7.5 }, // 19
  { blastDamage: 5.0, acceleDamage: 3.0, acceleMp: 8.0 }, // 20
];

// Index = (isSameColor ? 1 : 0) | (isPuella ? 2 : 0) | (isArena ? 4 : 0)
export const DISC_CHAIN_POWER_RATE_BLAST: readonly number[] = [
  0.6, 0.9, 0.9, 1.2, // Quest: normal, same, puella, same+puella
  0.7, 1.0, 1.0, 1.3, // Arena: normal, same, puella, same+puella
];

export const DISC_CHAIN_POWER_RATE_ACCELE: readonly number[] = [
  1.0, 1.0, 1.2, 1.2,
  1.0, 1.0, 1.2, 1.2,
];

export const DISC_CHAIN_POWER_RATE_CHARGE: readonly number[] = [
  1.0, 1.0, 1.2, 1.2,
  1.0, 1.0, 1.2, 1.2,
];

export function getDiscChainPowerRate(
  discType: DiscType,
  isSameColor: boolean,
  isPuella: boolean,
  isArena: boolean
): number {
  const idx = (isSameColor ? 1 : 0) | (isPuella ? 2 : 0) | (isArena ? 4 : 0);
  if (isBlastDisc(discType)) return DISC_CHAIN_POWER_RATE_BLAST[idx];
  if (discType === DiscType.ACCELE) return DISC_CHAIN_POWER_RATE_ACCELE[idx];
  if (discType === DiscType.CHARGE) return DISC_CHAIN_POWER_RATE_CHARGE[idx];
  return 1.0;
}

// ---------------------------------------------------------------------------
// 8. BattleType (11 types), FinishType, FailedType
// ---------------------------------------------------------------------------
export enum BattleType {
  QUEST = 0,
  ARENA = 1,
  PROLOGUE = 2,
  TUTORIAL = 3,
  NO_CONTINUE = 4,
  ARENA_EVENT = 5,
  GROUP_BATTLE_EVENT = 6,
  SIMULATE_GROUP_BATTLE_EVENT = 7,
  EXTERMINATION_EVENT = 8,
  NO_WIN_ACTION = 9,
  ARENA_RANK_MATCH = 10,
}

export const BATTLE_TYPE_FROM_STRING: Readonly<Record<string, BattleType>> = {
  QUEST: BattleType.QUEST,
  ARENA: BattleType.ARENA,
  PROLOGUE: BattleType.PROLOGUE,
  TUTORIAL: BattleType.TUTORIAL,
  NO_CONTINUE: BattleType.NO_CONTINUE,
  ARENA_EVENT: BattleType.ARENA_EVENT,
  GROUP_BATTLE_EVENT: BattleType.GROUP_BATTLE_EVENT,
  SIMULATE_GROUP_BATTLE_EVENT: BattleType.SIMULATE_GROUP_BATTLE_EVENT,
  EXTERMINATION_EVENT: BattleType.EXTERMINATION_EVENT,
  NO_WIN_ACTION: BattleType.NO_WIN_ACTION,
  ARENA_RANK_MATCH: BattleType.ARENA_RANK_MATCH,
};

export const BATTLE_TYPE_TO_STRING: Readonly<Record<BattleType, string>> = {
  [BattleType.QUEST]: 'QUEST',
  [BattleType.ARENA]: 'ARENA',
  [BattleType.PROLOGUE]: 'PROLOGUE',
  [BattleType.TUTORIAL]: 'TUTORIAL',
  [BattleType.NO_CONTINUE]: 'NO_CONTINUE',
  [BattleType.ARENA_EVENT]: 'ARENA_EVENT',
  [BattleType.GROUP_BATTLE_EVENT]: 'GROUP_BATTLE_EVENT',
  [BattleType.SIMULATE_GROUP_BATTLE_EVENT]: 'SIMULATE_GROUP_BATTLE_EVENT',
  [BattleType.EXTERMINATION_EVENT]: 'EXTERMINATION_EVENT',
  [BattleType.NO_WIN_ACTION]: 'NO_WIN_ACTION',
  [BattleType.ARENA_RANK_MATCH]: 'ARENA_RANK_MATCH',
};

export function isArenaBattleType(t: BattleType): boolean {
  return (
    t === BattleType.ARENA ||
    t === BattleType.ARENA_EVENT ||
    t === BattleType.ARENA_RANK_MATCH
  );
}

export function isGroupBattleType(t: BattleType): boolean {
  return (
    t === BattleType.GROUP_BATTLE_EVENT ||
    t === BattleType.SIMULATE_GROUP_BATTLE_EVENT
  );
}

export enum FinishType {
  UNKNOWN = 0,
  ACCELE = 1,
  BLAST = 2,
  CHARGE = 3,
  MAGIA = 4,
  DOPPEL = 5,
  COUNTER = 6,
  PURSUE = 7,
  GAMEOVER = 9,
}

export const FINISH_TYPE_TO_STRING: Readonly<Record<FinishType, string>> = {
  [FinishType.UNKNOWN]: 'UNKNOWN',
  [FinishType.ACCELE]: 'ACCELE',
  [FinishType.BLAST]: 'BLAST',
  [FinishType.CHARGE]: 'CHARGE',
  [FinishType.MAGIA]: 'MAGIA',
  [FinishType.DOPPEL]: 'DOPPEL',
  [FinishType.COUNTER]: 'COUNTER',
  [FinishType.PURSUE]: 'PURSUE',
  [FinishType.GAMEOVER]: 'GAMEOVER',
};

export enum FailedType {
  UNKNOWN = 0,
  GAMEOVER = 1,
  RETIRE = 2,
}

export const FAILED_TYPE_TO_STRING: Readonly<Record<FailedType, string>> = {
  [FailedType.UNKNOWN]: 'UNKNOWN',
  [FailedType.GAMEOVER]: 'GAMEOVER',
  [FailedType.RETIRE]: 'RETIRE',
};

// ---------------------------------------------------------------------------
// 9. ArtUnit / Trigger / Flag / Ticket / Result bridge constants
// ---------------------------------------------------------------------------
export enum ArtUnitType {
  NONE = 0,
  MAGIA = 1,
  DOPPEL = 2,
  MEMORIA = 3,
  CONNECT = 4,
  FORMATION = 5,
  FIELD = 6,
}

export enum MemoriaType {
  NONE = 0,
  ABILITY = 1,  // Passive
  SKILL = 2,    // Active (has CD)
  STARTUP = 3,  // Battle start / wave start
}

export const MEMORIA_TYPE_FROM_STRING: Readonly<Record<string, MemoriaType>> = {
  NONE: MemoriaType.NONE,
  ABILITY: MemoriaType.ABILITY,
  SKILL: MemoriaType.SKILL,
  STARTUP: MemoriaType.STARTUP,
};

export enum MemoriaDisplayType {
  NONE = 0,
  MEMORIA = 1,
  EXTRA = 2,
  EMOTION = 3,
}

export const MEMORIA_DISPLAY_FROM_STRING: Readonly<Record<string, MemoriaDisplayType>> = {
  NONE: MemoriaDisplayType.NONE,
  MEMORIA: MemoriaDisplayType.MEMORIA,
  EXTRA: MemoriaDisplayType.EXTRA,
  EMOTION: MemoriaDisplayType.EMOTION,
};

export enum ArtTrigger {
  ALWAYS = 0,
  DYING = 2,
  HPMAX = 3,
  DEAD = 4,
  PARTY_DIE = 5,
  ENCHANT = 7,
  ADD_DAMAGE = 10,
  DAMAGED = 12,
  LETHAL = 13,
  TURN_END_HEAL = 17,
  TURN_END_DOT = 18,
}

export const ArtFlag = {
  PROTECT_CHAR_ID: 0x20,
  GROW_PARAM: 0x40,
  PASSIVE_ALWAYS: 0x2000,
  FIELD_UNREMOVABLE: 0x1000000,
} as const;

export enum TicketType {
  ATTACK = 1,
  ATTACK_COUNTER = 2,
  ATTACK_PURSUE = 3,
  CONNECT = 4,
  MAGIA = 5,
  DOPPEL = 6,
  SKILL = 7,
  TURN_END_DAMAGE = 8,
  TURN_END_HEAL = 9,
}

export enum TicketCategory {
  ATTACK = 1,
  MAGIA = 2,
  CONNECT = 3,
  DOPPEL = 4,
  COUNTER = 5,
  PURSUE = 6,
  TURN_END = 7,
  SKILL = 8,
}

export const TicketFlag = {
  VALID_RESOLVED: 1 << 0,     // 0x01
  IS_COMMAND_ENTRY: 1 << 1,   // 0x02
  IS_EXECUTED: 1 << 2,        // 0x04
  CONNECT_CHECKED: 1 << 3,    // 0x08
  CHARGE_INCREMENTED: 1 << 4, // 0x10
  IS_DOPPEL: 1 << 5,          // 0x20
  IS_IGNORED_COUNTER: 1 << 6, // 0x40
} as const;

export const ResultOption = {
  ZERO_HIT_NEGATED: 0x0100,
  NO_NUMBER_NO_HITFX: 0x0200,
  RESISTED_IGNORED: 0x0400,
  NO_DAMAGE_ANIME: 0x0800,
  GUTS_SURVIVE: 0x1000,
  PROTECT_INVOLVED: 0x2000,
  DUMMY_VISUAL_HIT: 0x4000,
  BARRIER_BLOCKED_ZERO: 0x8000,
  SUPPRESS_UPPER_FX_SE: 0x10000,
  REFLECTED_RESULT: 0x20000,
  // Composite presets from QbLogicAttack
  EVADE: 0x0900,      // 0x0800 | 0x0100
  MISS: 0x0b00,       // 0x0800 | 0x0200 | 0x0100
  PROTECTED: 0x2b00,  // 0x2000 | 0x0800 | 0x0200 | 0x0100
} as const;

export enum CampSide {
  PLAYER = 1,
  ENEMY = 2,
  BOTH = 3,
}

export const CAMP_SIDE_FROM_STRING: Readonly<Record<string, CampSide>> = {
  PLAYER: CampSide.PLAYER,
  ENEMY: CampSide.ENEMY,
  BOTH: CampSide.BOTH,
  ALL: CampSide.BOTH,
};

// Bad status counter keys matching QbJsonKey::RESULT_BAD_* (14 counters)
export const BAD_STATUS_RESULT_KEYS: Readonly<Record<number, string>> = {
  [ConditionBadId.CHARM]: 'badCharmNum',
  [ConditionBadId.STUN]: 'badStunNum',
  [ConditionBadId.RESTRAINT]: 'badRestraintNum',
  [ConditionBadId.POISON]: 'badPoisonNum',
  [ConditionBadId.BURN]: 'badBurnNum',
  [ConditionBadId.CURSE]: 'badCurseNum',
  [ConditionBadId.FOG]: 'badFogNum',
  [ConditionBadId.DARKNESS]: 'badDarknessNum',
  [ConditionBadId.BLINDNESS]: 'badBlindnessNum',
  [ConditionBadId.BAN_SKILL]: 'badBanSkillNum',
  [ConditionBadId.BAN_MAGIA]: 'badBanMagiaNum',
  [ConditionBadId.INVALID_HEAL_HP]: 'badInvalidHealHpNum',
  [ConditionBadId.INVALID_HEAL_MP]: 'badInvalidHealMpNum',
  [ConditionBadId.DAMAGE_UP_BAD_NUM]: 'badDamageupBadcondition',
};
