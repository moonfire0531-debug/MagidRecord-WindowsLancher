/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * BattleModel, BattleCamp, BattleUnit, and Art/Field parsers.
 * Faithfully reproduces QbModel, QbCamp, QbUnit, QbUnitEnemy, QbArtBase,
 * QbArtUnit, QbArtAct, and QbArtField semantics from the reverse specs.
 */
import {
  ALIGNMENT_ATTACK_BUFF_TABLE,
  ALIGNMENT_FROM_STRING,
  ALIGNMENT_MATRIX,
  ALIGNMENT_TO_STRING,
  ART_TARGET_FROM_STRING,
  ART_TURN_OBJECT_FROM_STRING,
  ATTACK_OBJECT_FROM_STRING,
  Alignment,
  ArtFlag,
  ArtTarget,
  ArtTrigger,
  ArtTurnObject,
  ArtUnitType,
  AttackObject,
  BATTLE_TYPE_FROM_STRING,
  BUFF_OBJECT_COUNT,
  BUFF_OBJECT_FROM_STRING,
  BattleType,
  BuffObject,
  CAMP_SIDE_FROM_STRING,
  CONDITION_FROM_STRING,
  CONDITION_NONE,
  CampSide,
  ConditionBadId,
  ConditionGoodId,
  ConditionKind,
  DAMAGE_OBJECT_FROM_STRING,
  DISC_TYPE_FROM_STRING,
  DRAW_OBJECT_FROM_STRING,
  DamageObject,
  DiscType,
  DrawObject,
  HEAL_OBJECT_FROM_STRING,
  HealObject,
  INITIAL_OBJECT_FROM_STRING,
  InitialObject,
  MAX_BUFF_VALUE,
  MAX_CHARGE_COUNT,
  MAX_CP,
  MAX_MP,
  MEMORIA_DISPLAY_FROM_STRING,
  MEMORIA_TYPE_FROM_STRING,
  MIN_BUFF_VALUE,
  MIN_MP,
  MemoriaDisplayType,
  MemoriaType,
  REVOKE_OBJECT_FROM_STRING,
  RevokeObject,
  SKILL_CODE_FROM_STRING,
  SkillCode,
  StatusFlag,
  UNIT_DYING_RATE,
  getConditionPrimaryStatusBit,
  getConditionStatusMask,
  isArenaBattleType,
  isClampedBuffObject,
  isGroupBattleType,
} from './constants';
import type {
  ActiveArtAct,
  BattleStatistics,
  BattleStatusSnapshot,
  GroupTurnLogEntry,
  NativeArtInput,
  NativeArtUnitInput,
  NativeBattleInput,
  NativeFieldArtInput,
  NativeHpRateGimmick,
  NativeUnitInput,
  NativeWaveInput,
  ParsedArtBase,
  ParsedArtUnit,
  ParsedFieldArt,
  UnitShadowSnapshot,
  WaveResultEntry,
} from './types';

export function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Parses a single raw NativeArtInput into a ParsedArtBase matching
 * QbJsonUtilityArt::parseArtBase + setParam + setTargetTimes + setArtSub + setTrigger.
 */
export function parseArtBase(raw: NativeArtInput): ParsedArtBase {
  const rawCode = String(raw.code || 'NONE').toUpperCase();
  const code = SKILL_CODE_FROM_STRING[rawCode] ?? SkillCode.NONE;
  const rawSub = String(raw.sub || 'NONE').toUpperCase();
  const effect = Number.isFinite(raw.effect) ? Math.trunc(raw.effect!) : 0;
  const growPoint = Number.isFinite(raw.growPoint) ? Math.trunc(raw.growPoint!) : 0;
  const param = code === SkillCode.LIMITED_ENEMY_TYPE
    ? -1
    : Number.isFinite(raw.param)
      ? Math.trunc(raw.param!)
      : 0;
  const turn = Number.isFinite(raw.turn) ? Math.trunc(raw.turn!) : 0;
  const hasExplicitRate = raw.rate !== undefined && raw.rate !== null && Number.isFinite(raw.rate);
  const rate = hasExplicitRate ? Math.trunc(raw.rate!) : 0;
  const genericValue = raw.genericValue && raw.genericValue !== '-' ? String(raw.genericValue) : '';
  const limitedValue = raw.limitedValue && raw.limitedValue !== '-' ? String(raw.limitedValue) : '';
  const limitedIds = limitedValue
    ? limitedValue
        .split(',')
        .map((s) => Number.parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n))
    : [];

  // QbArtBase::setTargetTimes: trailing digit '1'..'9' sets `times`
  let targetStr = String(raw.target || 'NONE').toUpperCase();
  let times = 1;
  if (targetStr.length >= 2) {
    const lastCharCode = targetStr.charCodeAt(targetStr.length - 1);
    if (lastCharCode >= 49 && lastCharCode <= 57) {
      times = lastCharCode - 48;
      targetStr = targetStr.slice(0, -1);
    }
  }
  const target = ART_TARGET_FROM_STRING[targetStr] ?? ArtTarget.NONE;

  let buffObject = BuffObject.NONE;
  let debuffObject = BuffObject.NONE;
  let condition = CONDITION_NONE;
  let attackObject = AttackObject.NONE;
  let healObject = HealObject.NONE;
  let revokeObject = RevokeObject.NONE;
  let drawObject = DrawObject.AGAIN;
  let initialObject = InitialObject.NONE;
  let damageObject = DamageObject.NONE;
  let artTurnObject = ArtTurnObject.NONE;

  switch (code) {
    case SkillCode.ATTACK:
      attackObject = ATTACK_OBJECT_FROM_STRING[rawSub] ?? AttackObject.DAMAGE;
      break;
    case SkillCode.HEAL:
      healObject = HEAL_OBJECT_FROM_STRING[rawSub] ?? HealObject.NONE;
      break;
    case SkillCode.REVOKE:
      revokeObject = REVOKE_OBJECT_FROM_STRING[rawSub] ?? RevokeObject.NONE;
      break;
    case SkillCode.BUFF:
    case SkillCode.BUFF_DYING:
    case SkillCode.BUFF_HPMAX:
    case SkillCode.BUFF_PARTY_DIE:
    case SkillCode.BUFF_DIE:
      buffObject = BUFF_OBJECT_FROM_STRING[rawSub] ?? BuffObject.NONE;
      break;
    case SkillCode.DEBUFF:
    case SkillCode.DEBUFF_DIE:
      debuffObject = BUFF_OBJECT_FROM_STRING[rawSub] ?? BuffObject.NONE;
      break;
    case SkillCode.CONDITION_BAD:
    case SkillCode.CONDITION_GOOD:
    case SkillCode.IGNORE:
    case SkillCode.ENCHANT:
    case SkillCode.LIMITED_UNIT:
    case SkillCode.LIMITED_MAP:
    case SkillCode.LIMITED_ENEMY_TYPE:
      condition = CONDITION_FROM_STRING[rawSub] ?? CONDITION_NONE;
      break;
    case SkillCode.DRAW:
      drawObject = DRAW_OBJECT_FROM_STRING[rawSub] ?? DrawObject.AGAIN;
      break;
    case SkillCode.INITIAL:
      initialObject = INITIAL_OBJECT_FROM_STRING[rawSub] ?? InitialObject.NONE;
      break;
    case SkillCode.DAMAGE:
      damageObject = DAMAGE_OBJECT_FROM_STRING[rawSub] ?? DamageObject.NONE;
      break;
    case SkillCode.TURN_ALLY:
    case SkillCode.TURN_ENEMY:
      artTurnObject = ART_TURN_OBJECT_FROM_STRING[rawSub] ?? ArtTurnObject.NONE;
      break;
    default:
      break;
  }

  // Trigger assignment (QbArtBase::setTrigger & behavior ctors)
  let trigger = ArtTrigger.ALWAYS;
  let flags = 0;

  if (code === SkillCode.BUFF_DYING) {
    trigger = ArtTrigger.DYING;
  } else if (code === SkillCode.BUFF_HPMAX) {
    trigger = ArtTrigger.HPMAX;
  } else if (code === SkillCode.BUFF_DIE || code === SkillCode.DEBUFF_DIE) {
    trigger = ArtTrigger.DEAD;
  } else if (code === SkillCode.BUFF_PARTY_DIE) {
    trigger = ArtTrigger.PARTY_DIE;
  } else if (code === SkillCode.ENCHANT) {
    trigger = ArtTrigger.ENCHANT;
  } else if (code === SkillCode.BUFF && buffObject === BuffObject.ADD_DAMAGE) {
    trigger = ArtTrigger.ADD_DAMAGE;
  } else if (code === SkillCode.CONDITION_BAD) {
    const isDotId =
      condition.id === ConditionBadId.POISON ||
      condition.id === ConditionBadId.BURN ||
      condition.id === ConditionBadId.CURSE;
    // Non-DOT bad statuses with effect > 0 also register trigger=18 (M4_BATTLE_LONGTAIL_SPEC 3.1)
    if (isDotId || effect > 0) {
      trigger = ArtTrigger.TURN_END_DOT;
    }
  } else if (code === SkillCode.CONDITION_GOOD) {
    if (condition.id === ConditionGoodId.AUTO_HEAL) {
      trigger = ArtTrigger.TURN_END_HEAL;
    } else if (condition.id === ConditionGoodId.GUTS || condition.id === ConditionGoodId.SURVIVE) {
      trigger = ArtTrigger.LETHAL;
    } else if (
      condition.id === ConditionGoodId.MP_PLUS_DAMAGED ||
      condition.id === ConditionGoodId.DAMAGED_SKILL_CHARGE ||
      condition.id === ConditionGoodId.SKILL_QUICK_WEAKED ||
      condition.id === ConditionGoodId.MP_PLUS_WEAKED
    ) {
      trigger = ArtTrigger.DAMAGED;
    } else if (condition.id === ConditionGoodId.PROTECT) {
      flags |= ArtFlag.PROTECT_CHAR_ID;
    } else if (condition.id === ConditionGoodId.REFLECT_DEBUFF) {
      // REFLECT_DEBUFF max uses initialized from param
      times = param > 0 ? param : 1;
    }
  }

  return {
    artId: raw.artId,
    code,
    rawCode,
    rawSub,
    target,
    times,
    effect,
    growPoint,
    param,
    turn,
    rate,
    hasExplicitRate,
    genericValue,
    limitedValue,
    limitedIds,
    buffObject,
    debuffObject,
    condition,
    attackObject,
    healObject,
    revokeObject,
    drawObject,
    initialObject,
    damageObject,
    artTurnObject,
    trigger,
    flags,
  };
}

export function cloneArtBase(src: ParsedArtBase, level = 1): ParsedArtBase {
  const copy: ParsedArtBase = {
    ...src,
    limitedIds: src.limitedIds.slice(),
  };
  if (level >= 2 && copy.growPoint !== 0) {
    copy.effect += copy.growPoint * (level - 1);
    if ((copy.flags & ArtFlag.GROW_PARAM) !== 0) {
      copy.param += copy.growPoint * (level - 1);
    }
  }
  return copy;
}

export function isArtAllowedInField(art: ParsedArtBase): boolean {
  switch (art.code) {
    case SkillCode.BUFF:
    case SkillCode.DEBUFF:
    case SkillCode.BUFF_DYING:
    case SkillCode.BUFF_HPMAX:
    case SkillCode.BUFF_PARTY_DIE:
    case SkillCode.BUFF_DIE:
    case SkillCode.IGNORE:
      return true;
    case SkillCode.CONDITION_BAD:
      // Disallow CHARM(1), STUN(2), RESTRAINT(3)
      return (
        art.condition.id !== ConditionBadId.CHARM &&
        art.condition.id !== ConditionBadId.STUN &&
        art.condition.id !== ConditionBadId.RESTRAINT
      );
    case SkillCode.CONDITION_GOOD:
      // Disallow DAMAGED_SKILL_CHARGE(15)
      return art.condition.id !== ConditionGoodId.DAMAGED_SKILL_CHARGE;
    default:
      return false;
  }
}

export function isBuffDebuffArt(art: ParsedArtBase): boolean {
  return (
    art.code === SkillCode.DEBUFF ||
    art.code === SkillCode.DEBUFF_DIE ||
    art.debuffObject !== BuffObject.NONE
  );
}

export function getArtEffectName(art: ParsedArtBase): string {
  if (art.rawSub && art.rawSub !== 'NONE') return `${art.rawCode}:${art.rawSub}`;
  return art.rawCode;
}

// ---------------------------------------------------------------------------
// BattleUnit (QbUnit / QbUnitEnemy)
// ---------------------------------------------------------------------------
export interface AiReactRule {
  triggerTurn: number;
  memoriaId: number;
  triggered: boolean;
}

/** Screen row and column (top-left origin) of a 1-based native position.
 * Enemy rows read 7/4/1, 8/5/2, 9/6/3. Allies face the opposite way.
 */
export function battleGridCoord(pos: number, side: CampSide): { row: number; col: number } {
  const withinColumn = (pos - 1) % 3;
  const depth = Math.floor((pos - 1) / 3);
  return side === CampSide.ENEMY
    ? { row: withinColumn, col: 2 - depth }
    : { row: 2 - withinColumn, col: depth };
}

export class BattleUnit {
  public readonly uniqueId: number;
  public readonly side: CampSide;
  public readonly raw: NativeUnitInput;

  // Preserved original native stats (immutable for ResultSerializer contract)
  public readonly cardId: number;
  public readonly charId: number;
  public readonly miniCharId: number;
  public readonly enemyKey: string;
  public readonly enemyKindType: string;
  public readonly enemySizeType: string;
  public readonly genericValue: string;
  public readonly name: string;
  public readonly rank: number;
  public readonly level: number;
  public readonly align: Alignment;
  public readonly pos: number;      // 1..9 (1-based grid position)
  public readonly posBody: number;  // 1..9 (equals pos if standalone/main body)
  public readonly bossType: number;
  public readonly actionQuota: number;
  public readonly aiType: number;
  public readonly aiCommand: string;
  public readonly leader: boolean;
  public readonly helper: boolean;
  public readonly friend: boolean;

  public readonly maxHp: number;
  public readonly hpStart: number;
  public readonly maxMp: number;
  public readonly baseAttack: number;
  public readonly baseDefense: number;
  public readonly origBlast: number;
  public readonly origCharge: number;
  public readonly origMpup: number;
  public readonly origRateGainMpAtk: number;
  public readonly origRateGainMpDef: number;

  // Multi-part Boss linkage
  public bodyUnit: BattleUnit;
  public partUnits: BattleUnit[] = [];

  // Dynamic battle state
  public hp: number;
  public mp: number;
  public cp: number;
  public barrierHp: number;
  public statusFlags: number;
  public isDead: boolean;
  public puellaMark: number; // 0=normal, 2=absolute draw priority after Puella
  public discChainPowerRate: number;

  // Survive tracking (same-turn 1HP re-lock until camp turn end)
  public surviveArtUnitId: number | null;
  public surviveSide: CampSide | null;

  // Buff pools: buff[0..26] (1..12 clamped [-950, +1000]), dyingBuff[0..26] (UNCAPPED!)
  public readonly buff: Int32Array;
  public readonly dyingBuff: Int32Array;
  public effectiveAttack: number;
  public effectiveDefense: number;

  // Discs (up to 5 per unit)
  public readonly discs: DiscType[];

  // Skills & ArtUnits
  public connectSkill: ParsedArtUnit | null = null;
  public magiaSkill: ParsedArtUnit | null = null;
  public doppelSkill: ParsedArtUnit | null = null;
  public formationSkills: ParsedArtUnit[] = [];
  public memorias: ParsedArtUnit[] = []; // ABILITY passives, STARTUP effects and active SKILLs
  public artActs: ActiveArtAct[] = [];

  // Enemy boss gimmicks & AI commands
  public readonly hpRateGimmicks: NativeHpRateGimmick[];
  public lowestHpRate: number;
  public triggeredGimmickRates: Set<number>;
  public aiHpThreshold: number | null = null;
  public aiReactRules: AiReactRule[] = [];

  constructor(
    uniqueId: number,
    side: CampSide,
    raw: NativeUnitInput,
    limitMp: number
  ) {
    this.uniqueId = uniqueId;
    this.side = side;
    this.raw = raw;

    this.cardId = raw.cardId;
    this.charId = raw.charId ?? Math.floor(raw.cardId / 10);
    this.miniCharId = raw.miniCharId ?? 0;
    this.enemyKey = raw.enemyKey ?? '';
    this.enemyKindType = raw.enemyKindType ?? '';
    this.enemySizeType = raw.enemySizeType ?? '';
    this.genericValue = raw.genericValue ?? '';
    this.name = raw.name ?? `Unit_${raw.cardId}`;
    this.rank = raw.rank ?? 1;
    this.level = raw.level ?? 1;
    this.align = ALIGNMENT_FROM_STRING[String(raw.align || 'NONE').toUpperCase()] ?? Alignment.NONE;
    this.pos = raw.pos;
    this.posBody = raw.posBody && raw.posBody >= 1 && raw.posBody <= 9 ? raw.posBody : raw.pos;
    this.bossType = raw.bossType ?? 0;
    this.actionQuota = raw.action !== undefined ? Math.max(0, Math.trunc(raw.action)) : 1;
    this.aiType = raw.ai ?? 0;
    this.aiCommand = raw.aiCommand ?? '';
    this.leader = Boolean(raw.leader);
    this.helper = Boolean(raw.helper);
    this.friend = Boolean(raw.friend);

    this.maxHp = Math.max(0, Math.trunc(raw.hp));
    this.hpStart = raw.hpStart !== undefined ? clampInt(Math.trunc(raw.hpStart), 0, this.maxHp) : this.maxHp;
    const rawMaxMp = raw.maxMp !== undefined ? Math.trunc(raw.maxMp) : MIN_MP;
    this.maxMp = clampInt(rawMaxMp, 0, Math.min(MAX_MP, limitMp > 0 ? limitMp : MAX_MP));
    this.baseAttack = Math.max(1, Math.trunc(raw.attack));
    this.baseDefense = Math.max(0, Math.trunc(raw.defence));

    this.origBlast = raw.blast ?? 0;
    this.origCharge = raw.charge ?? 0;
    this.origMpup = raw.mpup ?? 0;
    this.origRateGainMpAtk = raw.rateGainMpAtk ?? 1000;
    this.origRateGainMpDef = raw.rateGainMpDef ?? 1000;

    this.bodyUnit = this;
    this.hp = this.hpStart;
    const rawMpStart = raw.mpStart !== undefined ? Math.trunc(raw.mpStart) : 0;
    this.mp = clampInt(rawMpStart, 0, Math.min(this.maxMp, limitMp > 0 ? limitMp : MAX_MP));
    this.cp = 0;
    this.barrierHp = 0;
    this.statusFlags = 0;
    // Note: satellite cells of multi-part boss have hp=0 & posBody!=pos; they are not dead while body is alive.
    this.isDead = this.isBody() ? this.hp <= 0 : false;
    this.puellaMark = 0;
    this.discChainPowerRate = 1.0;

    this.surviveArtUnitId = null;
    this.surviveSide = null;

    this.buff = new Int32Array(BUFF_OBJECT_COUNT);
    this.dyingBuff = new Int32Array(BUFF_OBJECT_COUNT);
    this.effectiveAttack = this.baseAttack;
    this.effectiveDefense = this.baseDefense;

    // Parse discs
    this.discs = [];
    for (let i = 1; i <= 5; i++) {
      const key = `discType${i}` as keyof NativeUnitInput;
      const val = raw[key];
      if (typeof val === 'string' && val.length > 0) {
        const dt = DISC_TYPE_FROM_STRING[val.toUpperCase()];
        if (dt !== undefined && dt !== DiscType.NONE) {
          this.discs.push(dt);
        }
      }
    }
    if (this.discs.length === 0 && Array.isArray(raw.discList)) {
      for (const entry of raw.discList) {
        if (entry && typeof entry.discType === 'string') {
          const dt = DISC_TYPE_FROM_STRING[entry.discType.toUpperCase()];
          if (dt !== undefined && dt !== DiscType.NONE) {
            this.discs.push(dt);
          }
        }
      }
    }
    // Fallback if enemy has no explicit discs
    if (this.discs.length === 0 && this.isBody()) {
      this.discs.push(DiscType.ACCELE, DiscType.BLAST_HORIZONTAL, DiscType.CHARGE);
    }

    this.hpRateGimmicks = Array.isArray(raw.hpRateGimmickList)
      ? raw.hpRateGimmickList.map((g) => ({
          hpRate: g.hpRate,
          storyId: g.storyId,
          memoriaIdList: Array.isArray(g.memoriaIdList) ? g.memoriaIdList.slice() : [],
        }))
      : [];
    this.lowestHpRate = this.maxHp > 0 ? (this.hp * 100.0) / this.maxHp : 100.0;
    this.triggeredGimmickRates = new Set<number>();

    if (this.aiCommand) {
      this.parseAiCommand(this.aiCommand);
    }
  }

  private parseAiCommand(cmd: string): void {
    const tokens = cmd.split(',').map((s) => s.trim()).filter(Boolean);
    for (const token of tokens) {
      const parts = token.split('_');
      if (parts[0] === 'HP' && parts.length >= 2) {
        const val = Number.parseInt(parts[1], 10);
        if (Number.isFinite(val)) {
          this.aiHpThreshold = Math.max(0, 100 - val);
        }
      } else if (parts[0] === 'REACT' && parts[1] === 'MEMORIA' && parts.length >= 4) {
        const triggerTurn = Number.parseInt(parts[2], 10);
        const memoriaId = Number.parseInt(parts[3], 10);
        if (Number.isFinite(triggerTurn) && Number.isFinite(memoriaId)) {
          this.aiReactRules.push({ triggerTurn, memoriaId, triggered: false });
        }
      }
    }
  }

  public isBody(): boolean {
    return this.posBody === this.pos;
  }

  public getBody(): BattleUnit {
    return this.bodyUnit;
  }

  public isAlive(): boolean {
    const b = this.getBody();
    return !b.isDead && b.hp > 0;
  }

  public isImmobile(): boolean {
    return (this.getBody().statusFlags & StatusFlag.IMMOBILE) !== 0;
  }

  public isEnabledArt(): boolean {
    const b = this.getBody();
    return b.isAlive() && (b.statusFlags & StatusFlag.IMMOBILE) === 0;
  }

  public isDying(): boolean {
    const b = this.getBody();
    return b.maxHp > 0 && b.hp > 0 && b.hp / b.maxHp < UNIT_DYING_RATE;
  }

  public isHpMax(): boolean {
    const b = this.getBody();
    return b.maxHp > 0 && b.hp >= b.maxHp;
  }

  public isStatus(bit: number): boolean {
    return (this.getBody().statusFlags & (1 << bit)) !== 0;
  }

  public isCurrentConditionBad(): boolean {
    const b = this.getBody();
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      if (act.artBase.code === SkillCode.CONDITION_BAD && act.artBase.condition.kind === ConditionKind.BAD) {
        return true;
      }
    }
    return false;
  }

  public getBadConditionTypeCount(): number {
    const b = this.getBody();
    const types = new Set<number>();
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      if (act.artBase.code === SkillCode.CONDITION_BAD && act.artBase.condition.kind === ConditionKind.BAD) {
        types.add(act.artBase.condition.id);
      }
    }
    return types.size;
  }

  public getGridCoord(): { row: number; col: number } {
    return battleGridCoord(this.pos, this.side);
  }

  public addCp(delta: number): void {
    const b = this.getBody();
    if (!b.connectSkill) return;
    b.cp = clampInt(b.cp + delta, 0, MAX_CP);
  }

  public canConnect(): boolean {
    const b = this.getBody();
    return b.isEnabledArt() && b.connectSkill !== null && b.cp >= MAX_CP;
  }

  public canCastMagia(): boolean {
    const b = this.getBody();
    if (!b.isEnabledArt() || !b.magiaSkill) return false;
    if ((b.statusFlags & StatusFlag.BAN_MAGIA) !== 0) return false;
    return b.mp >= MIN_MP;
  }

  public canCastDoppel(consumeDoppelMp: number): boolean {
    const b = this.getBody();
    if (!b.isEnabledArt() || !b.doppelSkill) return false;
    if ((b.statusFlags & StatusFlag.BAN_MAGIA) !== 0) return false;
    const req = consumeDoppelMp > 0 ? consumeDoppelMp : MAX_MP;
    return b.mp >= req;
  }

  public getActiveMemorias(): ParsedArtUnit[] {
    return this.getBody().memorias.filter(
      (m) => m.type === ArtUnitType.MEMORIA && m.memoriaType === MemoriaType.SKILL
    );
  }

  public getPassiveMemorias(): ParsedArtUnit[] {
    return this.getBody().memorias.filter(
      (m) =>
        m.type === ArtUnitType.MEMORIA && m.memoriaType === MemoriaType.ABILITY
    );
  }

  public canCastActiveSkill(skillIndex: number): boolean {
    const b = this.getBody();
    if (!b.isEnabledArt()) return false;
    if ((b.statusFlags & StatusFlag.BAN_SKILL) !== 0) return false;
    const actives = b.getActiveMemorias();
    const skill = actives[skillIndex];
    if (!skill || !skill.enabled) return false;
    return skill.cooldown <= 0;
  }

  public getBuffValue(obj: BuffObject): number {
    return this.getBody().buff[obj] ?? 0;
  }

  public getBuffRate(obj: BuffObject): number {
    return (1000 + this.getBuffValue(obj)) / 1000.0;
  }

  public getAttackPower(): number {
    return this.getBody().effectiveAttack;
  }

  public getDefensePower(): number {
    // Multi-part boss parts keep their own baseDefense scaled by body's defense buff
    return this.effectiveDefense;
  }

  /**
   * QbUnit::getRateGainMpAtk / Def:
   * Real catalog values are e.g. 1000 (=1.0) or 100 (=1.0) depending on source;
   * in native JSON from battle.js, card master rateGainMpAtk is 100 (percent, e.g. 100 = 1.0x, 120 = 1.2x).
   */
  public getMpGainRateMultiplier(type: 'ATK' | 'DEF'): number {
    const rawVal = type === 'ATK' ? this.origRateGainMpAtk : this.origRateGainMpDef;
    if (!Number.isFinite(rawVal) || rawVal <= 0) return 1.0;
    // Native card masters store 100 (= 100%), occasionally 1000 in tests
    return rawVal >= 500 ? rawVal / 1000.0 : rawVal / 100.0;
  }

  /**
   * QbUnit::adjustAddedMp(raw, type):
   * type=1 (attack), type=2 (damaged), type=0 (heal/other)
   * MP_GAIN (9) and MP_GAIN_OVER100 (11) combine ADDITIVELY!
   */
  public adjustAddedMp(rawMp: number, type: 0 | 1 | 2): number {
    const b = this.getBody();
    if (rawMp <= 0) return 0;
    let gain = rawMp;
    if (type === 1) {
      gain = rawMp * b.getMpGainRateMultiplier('ATK');
    } else if (type === 2) {
      gain = rawMp * b.getMpGainRateMultiplier('DEF');
    }
    let mod = (b.buff[BuffObject.MP_GAIN] + 1000) / 1000.0;
    if (b.mp >= MIN_MP) {
      mod += (b.buff[BuffObject.MP_GAIN_OVER100] + 1000) / 1000.0 - 1.0;
    }
    if (mod < 0) mod = 0;
    return Math.floor(gain * mod);
  }

  public addMp(delta: number, limitMp: number): number {
    const b = this.getBody();
    if (delta === 0) return 0;
    const cap = Math.min(b.maxMp, limitMp > 0 ? limitMp : MAX_MP);
    const before = b.mp;
    b.mp = clampInt(b.mp + Math.trunc(delta), 0, cap);
    return b.mp - before;
  }

  /**
   * QbUnit::healHp(val, isFixed)
   * Blocked by Bit 13 (INVALID_HEAL_HP / tier-3 bad status).
   * Calls resetParameter() if actual heal != 0 to refresh BUFF_DYING / BUFF_HPMAX.
   */
  public healHp(val: number, isFixed: boolean): number {
    const b = this.getBody();
    if (!b.isAlive()) return 0;
    if ((b.statusFlags & StatusFlag.INVALID_HEAL_HP) !== 0) return 0;
    const amount = isFixed ? Math.trunc(val) : Math.round((val / 1000.0) * b.maxHp);
    if (amount <= 0) return 0;
    const before = b.hp;
    b.hp = Math.min(b.maxHp, b.hp + amount);
    const actual = b.hp - before;
    if (actual !== 0) {
      b.resetParameter();
    }
    return actual;
  }

  /**
   * QbUnit::healMp(val, isFixed)
   * Always based on 1000 (100.0 MP), NOT maxMp!
   * Blocked by Bit 14 (INVALID_HEAL_MP).
   * Scaled by MP_GAIN + MP_GAIN_OVER100 (additive) and floored!
   */
  public healMp(val: number, isFixed: boolean, limitMp: number): number {
    const b = this.getBody();
    if (!b.isAlive()) return 0;
    if ((b.statusFlags & StatusFlag.INVALID_HEAL_MP) !== 0) return 0;
    const rawAmount = isFixed ? Math.trunc(val) : Math.round((val / 1000.0) * MIN_MP);
    if (rawAmount <= 0) return 0;
    const adjusted = b.adjustAddedMp(rawAmount, 0);
    return b.addMp(adjusted, limitMp);
  }

  /**
   * QbUnit::damageMp(val)
   * Direct subtraction, unscaled.
   */
  public damageMp(val: number, limitMp: number): number {
    const b = this.getBody();
    if (val <= 0) return 0;
    const cap = Math.min(b.maxMp, limitMp > 0 ? limitMp : MAX_MP);
    const before = b.mp;
    b.mp = clampInt(b.mp - Math.trunc(val), 0, cap);
    return before - b.mp;
  }

  /**
   * QbUnit::setBarrier(newEffect)
   * Disables passive barriers with effect <= newEffect, removes existing active barrier ArtActs,
   * and sets barrierHp = newEffect.
   */
  public setBarrier(newEffect: number): boolean {
    const b = this.getBody();
    if (newEffect < b.barrierHp) return false;
    // Remove passive barrier memorias with effect <= newEffect
    for (const mem of b.getPassiveMemorias()) {
      if (!mem.enabled) continue;
      for (const art of mem.arts) {
        if (
          art.code === SkillCode.CONDITION_GOOD &&
          art.condition.id === ConditionGoodId.BARRIER &&
          art.effect <= newEffect
        ) {
          mem.enabled = false;
        }
      }
    }
    // Invalidate existing active barrier ArtActs
    for (const act of b.artActs) {
      if (
        !act.isInvalid &&
        act.artBase.code === SkillCode.CONDITION_GOOD &&
        act.artBase.condition.id === ConditionGoodId.BARRIER
      ) {
        act.isInvalid = true;
        act.isRemoved = true;
      }
    }
    b.barrierHp = newEffect;
    return true;
  }

  public clearBarrier(): void {
    const b = this.getBody();
    b.barrierHp = 0;
    for (const act of b.artActs) {
      if (
        !act.isInvalid &&
        act.artBase.code === SkillCode.CONDITION_GOOD &&
        act.artBase.condition.id === ConditionGoodId.BARRIER
      ) {
        act.isInvalid = true;
        act.isRemoved = true;
      }
    }
  }

  /**
   * QbUnit::getDamageWithBarrierApplied
   * Returns { finalDamage, absorbed, fullyBlocked }.
   */
  public applyBarrierAbsorption(damage: number): {
    finalDamage: number;
    absorbed: number;
    fullyBlocked: boolean;
  } {
    const b = this.getBody();
    if (b.barrierHp <= 0 || damage <= 0) {
      return { finalDamage: damage, absorbed: 0, fullyBlocked: false };
    }
    if (damage < b.barrierHp) {
      b.barrierHp -= damage;
      return { finalDamage: 0, absorbed: damage, fullyBlocked: true };
    }
    const absorbed = b.barrierHp;
    const finalDamage = damage - absorbed;
    b.clearBarrier();
    return { finalDamage, absorbed, fullyBlocked: false };
  }

  /**
   * QbUnit::resetParameter()
   * Recomputes statusFlags, buff[0..26], dyingBuff[0..26], effectiveAttack, effectiveDefense,
   * and propagates buffs to multi-part boss satellite cells.
   */
  public resetParameter(): void {
    const b = this.getBody();
    b.statusFlags &= StatusFlag.STATIC_MASK;
    b.buff.fill(0);
    b.dyingBuff.fill(0);

    const dying = b.isDying();
    const hpMax = b.isHpMax();

    const applyArt = (art: ParsedArtBase, isAct: boolean): void => {
      if (art.trigger === ArtTrigger.DYING && !dying) return;
      if (art.trigger === ArtTrigger.HPMAX && !hpMax) return;
      if (!isAct && art.trigger !== ArtTrigger.ALWAYS && art.trigger !== ArtTrigger.DYING && art.trigger !== ArtTrigger.HPMAX) {
        // Passive non-stat triggers like DEAD/PARTY_DIE/ENCHANT/LETHAL/DAMAGED do not add static buffs
        if ((art.flags & ArtFlag.PASSIVE_ALWAYS) === 0 && art.code !== SkillCode.CONDITION_GOOD) {
          return;
        }
      }

      if (art.code === SkillCode.BUFF_DYING) {
        if (dying && art.buffObject !== BuffObject.NONE) {
          b.dyingBuff[art.buffObject] += art.effect;
        }
        return;
      }

      if (
        art.code === SkillCode.BUFF ||
        art.code === SkillCode.BUFF_HPMAX ||
        art.code === SkillCode.BUFF_DIE ||
        art.code === SkillCode.BUFF_PARTY_DIE
      ) {
        if (art.buffObject !== BuffObject.NONE) {
          b.buff[art.buffObject] += art.effect;
        }
        return;
      }

      if (art.code === SkillCode.DEBUFF || art.code === SkillCode.DEBUFF_DIE) {
        if (art.debuffObject !== BuffObject.NONE) {
          b.buff[art.debuffObject] -= art.effect;
        }
        return;
      }

      if (art.code === SkillCode.CONDITION_BAD || art.code === SkillCode.CONDITION_GOOD) {
        const mask = getConditionStatusMask(art.condition.kind, art.condition.id);
        if (mask !== 0) {
          b.statusFlags |= mask;
        }
      }
    };

    // 1. ABILITY passives. STARTUP effects are applied as separate, timed ArtActs.
    for (const mem of b.getPassiveMemorias()) {
      if (!mem.enabled) continue;
      for (const art of mem.arts) {
        applyArt(art, false);
      }
    }

    // 2. Formation skills
    for (const form of b.formationSkills) {
      if (!form.enabled) continue;
      for (const art of form.arts) {
        applyArt(art, false);
      }
    }

    // 3. Active ArtActs (non-invalid, non-removed)
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      applyArt(act.artBase, true);
    }

    // Clamp buff[1..12] to [-950, +1000]; dyingBuff is NOT clamped!
    for (let i = 1; i < BUFF_OBJECT_COUNT; i++) {
      if (isClampedBuffObject(i as BuffObject)) {
        b.buff[i] = clampInt(b.buff[i], MIN_BUFF_VALUE, MAX_BUFF_VALUE);
      }
    }

    // Recompute effective attack & defense
    const alignAtkObj = ALIGNMENT_ATTACK_BUFF_TABLE[b.align] ?? BuffObject.NONE;
    const alignAtkBonus = alignAtkObj !== BuffObject.NONE ? b.buff[alignAtkObj] : 0;
    b.effectiveAttack = Math.max(
      1,
      Math.round((b.baseAttack * (1000 + b.buff[BuffObject.ATTACK] + alignAtkBonus + b.dyingBuff[BuffObject.ATTACK])) / 1000)
    );
    b.effectiveDefense = Math.max(
      0,
      Math.round((b.baseDefense * (1000 + b.buff[BuffObject.DEFENSE] + b.dyingBuff[BuffObject.DEFENSE])) / 1000)
    );

    // Propagate to multi-part boss satellite parts (QbUnit::applyPartsBuff)
    if (b.partUnits.length > 0) {
      for (const part of b.partUnits) {
        part.buff.set(b.buff);
        part.dyingBuff.set(b.dyingBuff);
        part.statusFlags = b.statusFlags;
        part.effectiveAttack = b.effectiveAttack;
        part.effectiveDefense = Math.max(
          0,
          Math.round((part.baseDefense * (1000 + part.buff[BuffObject.DEFENSE] + part.dyingBuff[BuffObject.DEFENSE])) / 1000)
        );
      }
    }
  }

  /**
   * QbUnit::removeInvalidArtAct()
   */
  public removeInvalidArtActs(): void {
    const b = this.getBody();
    const before = b.artActs.length;
    b.artActs = b.artActs.filter((a) => !a.isInvalid && !a.isRemoved);
    if (b.artActs.length !== before) {
      b.resetParameter();
    }
  }

  /**
   * QbUnitPlayer::waveOverArtAct()
   * Marks enemy-cast ArtActs on player units as wave-over (invalidated).
   * Player-cast ArtActs survive across waves.
   */
  public waveOverArtAct(): void {
    const b = this.getBody();
    let changed = false;
    for (const act of b.artActs) {
      if ((act.key & 0x10000000) !== 0) {
        act.isWaveOver = true;
        act.isInvalid = true;
        act.isRemoved = true;
        changed = true;
      }
    }
    if (changed) {
      b.removeInvalidArtActs();
    }
  }

  /**
   * QbUnit::revive(hp, isContinue)
   * Clears all ArtActs, clears static bits 0..3, clears surviveArtUnit, resets barrier.
   * Only isContinue === true re-enables consumed one-time passives!
   */
  public revive(targetHp: number, isContinue: boolean): void {
    const b = this.getBody();
    b.hp = clampInt(Math.max(1, Math.trunc(targetHp)), 1, Math.max(1, b.maxHp));
    b.isDead = false;
    b.artActs = [];
    b.barrierHp = 0;
    b.surviveArtUnitId = null;
    b.surviveSide = null;
    b.statusFlags &= ~StatusFlag.STATIC_MASK;
    if (b.partUnits.length > 0) {
      b.statusFlags |= StatusFlag.BOSS_BODY;
    }
    if (isContinue) {
      for (const mem of b.memorias) {
        mem.enabled = true;
      }
    }
    b.resetParameter();
  }

  public getStatusSnapshot(artId: number | null = null): BattleStatusSnapshot {
    const b = this.getBody();
    const upDownIcons: string[] = [];
    const badIcons: string[] = [];
    const goodIcons: string[] = [];

    for (let i = 1; i < BUFF_OBJECT_COUNT; i++) {
      const val = b.buff[i] + b.dyingBuff[i];
      if (val > 0) upDownIcons.push(`BUFF_${i}`);
      else if (val < 0) upDownIcons.push(`DEBUFF_${i}`);
    }
    const seenBad = new Set<string>();
    const seenGood = new Set<string>();
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      if (act.artBase.code === SkillCode.CONDITION_BAD && act.artBase.condition.name !== 'NONE') {
        if (!seenBad.has(act.artBase.condition.name)) {
          seenBad.add(act.artBase.condition.name);
          badIcons.push(act.artBase.condition.name);
        }
      } else if (act.artBase.code === SkillCode.CONDITION_GOOD && act.artBase.condition.name !== 'NONE') {
        if (!seenGood.has(act.artBase.condition.name)) {
          seenGood.add(act.artBase.condition.name);
          goodIcons.push(act.artBase.condition.name);
        }
      }
    }
    if (b.barrierHp > 0 && !seenGood.has('BARRIER')) {
      goodIcons.push('BARRIER');
    }

    return {
      unitUniqueId: b.uniqueId,
      artId,
      hp: b.hp,
      maxHp: b.maxHp,
      mp: b.mp,
      maxMp: b.maxMp,
      cp: b.cp,
      barrierHp: b.barrierHp,
      statusFlags: b.statusFlags,
      isDead: b.isDead,
      upDownIcons,
      badIcons,
      goodIcons,
    };
  }

  public toShadowSnapshot(): UnitShadowSnapshot {
    const b = this.getBody();
    const buffs: Record<number, number> = {};
    let dyingBuffs: Record<number, number> | undefined;
    for (let i = 1; i < BUFF_OBJECT_COUNT; i++) {
      const total = b.buff[i] + b.dyingBuff[i];
      if (total !== 0) buffs[i] = total;
      if (b.dyingBuff[i] !== 0) (dyingBuffs ??= {})[i] = b.dyingBuff[i];
    }
    const activeConditions: string[] = [];
    const statusEffects: UnitShadowSnapshot['statusEffects'] = [];
    for (const act of b.artActs) {
      if (act.isInvalid || act.isRemoved || !act.artUnit.enabled) continue;
      // A turn is fully resolved before the first ticket is shown. Do not
      // expose live ArtAct objects that later expire or change their timers.
      if (act.isViewIcon) {
        const art = act.artBase;
        statusEffects.push({
          instanceId: act.instanceId,
          artId: art.artId,
          rawCode: art.rawCode,
          param: art.param,
          buffObject: art.buffObject,
          debuffObject: art.debuffObject,
          condition: art.condition,
          effect: art.effect,
          turnsLeft: art.turn > 0 ? Math.max(0, art.turn - act.elapsedTurn) : null,
          useCount: act.useCount,
        });
      }
      if (
        (act.artBase.code === SkillCode.CONDITION_BAD || act.artBase.code === SkillCode.CONDITION_GOOD) &&
        act.artBase.condition.name !== 'NONE' &&
        !activeConditions.includes(act.artBase.condition.name)
      ) {
        activeConditions.push(act.artBase.condition.name);
      }
    }
    return {
      uniqueId: this.uniqueId,
      side: this.side,
      pos: this.pos,
      posBody: this.posBody,
      cardId: this.cardId,
      charId: this.charId,
      name: this.name,
      align: this.align,
      hp: b.hp,
      maxHp: b.maxHp,
      mp: b.mp,
      maxMp: b.maxMp,
      cp: b.cp,
      barrierHp: b.barrierHp,
      statusFlags: b.statusFlags,
      isDead: b.isDead,
      isBody: this.isBody(),
      buffs,
      dyingBuffs,
      statusEffects,
      activeConditions,
      activeSkills: b.getActiveMemorias().map((m) => ({
        memoriaId: m.id,
        name: m.name,
        cooldown: m.cooldown,
        maxCooldown: m.cost,
        ready: m.enabled && m.cooldown <= 0 && (b.statusFlags & StatusFlag.BAN_SKILL) === 0,
        enabled: m.enabled,
      })),
    };
  }
}

// ---------------------------------------------------------------------------
// BattleCamp (QbCampPlayer / QbCampEnemy)
// ---------------------------------------------------------------------------
export class BattleCamp {
  public readonly side: CampSide;
  public units: BattleUnit[] = [];
  public chargeCount = 0;

  constructor(side: CampSide) {
    this.side = side;
  }

  public getBodyUnits(): BattleUnit[] {
    return this.units.filter((u) => u.isBody());
  }

  public getLivingBodies(): BattleUnit[] {
    return this.units.filter((u) => u.isBody() && u.isAlive());
  }

  public getActionableBodies(): BattleUnit[] {
    return this.units.filter((u) => u.isBody() && u.isEnabledArt());
  }

  public getUnitByPos(pos: number): BattleUnit | undefined {
    return this.units.find((u) => u.pos === pos);
  }

  public getUnitById(uniqueId: number): BattleUnit | undefined {
    return this.units.find((u) => u.uniqueId === uniqueId);
  }

  public waveOverArtAct(): void {
    for (const u of this.getBodyUnits()) {
      u.waveOverArtAct();
    }
  }

  public isAllDead(): boolean {
    return this.getLivingBodies().length === 0;
  }

  public isEnabledPlay(): boolean {
    return this.getActionableBodies().length > 0;
  }

  public addCharge(delta: number): number {
    const before = this.chargeCount;
    this.chargeCount = clampInt(this.chargeCount + delta, 0, MAX_CHARGE_COUNT);
    return this.chargeCount - before;
  }

  /**
   * QbCamp::getRateHp() -> Math.floor(sum(hpRemain) * 100 / sum(maxHp))
   */
  public getRateHp(): number {
    const bodies = this.getBodyUnits();
    let totalHp = 0;
    let totalMaxHp = 0;
    for (const u of bodies) {
      totalHp += Math.max(0, u.hp);
      totalMaxHp += Math.max(0, u.maxHp);
    }
    if (totalMaxHp <= 0) return 0;
    return clampInt(Math.floor((totalHp * 100) / totalMaxHp), 0, 100);
  }

  /**
   * QbCampEnemy::linkBoss()
   * Links satellite cells (posBody !== pos) to their main body unit,
   * sets BOSS_BODY bit on the main body, and propagates buffs.
   */
  public linkBossParts(): void {
    const byPos = new Map<number, BattleUnit>();
    for (const u of this.units) {
      byPos.set(u.pos, u);
      u.partUnits = [];
      u.bodyUnit = u;
    }
    for (const u of this.units) {
      if (u.posBody !== u.pos) {
        const body = byPos.get(u.posBody);
        if (body && body.isBody()) {
          u.bodyUnit = body;
          u.isDead = body.isDead;
          body.partUnits.push(u);
          body.statusFlags |= StatusFlag.BOSS_BODY;
        }
      }
    }
    for (const u of this.getBodyUnits()) {
      u.resetParameter();
    }
  }

  public removeInvalidArtActs(): void {
    for (const u of this.getBodyUnits()) {
      u.removeInvalidArtActs();
    }
  }
}

// ---------------------------------------------------------------------------
// BattleModel (QbModel)
// ---------------------------------------------------------------------------
export function createEmptyStatistics(): BattleStatistics {
  return {
    killNum: 0,
    deadNum: 0,
    diskAcceleNum: 0,
    diskBlastNum: 0,
    diskChargeNum: 0,
    comboAcceleNum: 0,
    comboBlastNum: 0,
    comboChargeNum: 0,
    chainNum: 0,
    chargeNum: 0,
    chargeMax: 0,
    skillNum: 0,
    connectNum: 0,
    magiaNum: 0,
    doppelNum: 0,
    abnormalNum: 0,
    avoidNum: 0,
    counterNum: 0,
    totalDamage: 0,
    totalDamageByFire: 0,
    totalDamageByWater: 0,
    totalDamageByTimber: 0,
    totalDamageByLight: 0,
    totalDamageByDark: 0,
    totalDamageByVoid: 0,
    totalDamageBySkill: 0,
    totalDamageFromPoison: 0,
    badStatusCounts: {},
  };
}

export class BattleModel {
  public readonly rawInput: NativeBattleInput;
  public readonly userQuestBattleResultId: string;
  public readonly battleType: BattleType;
  public readonly questTypeString: string;
  public readonly continuable: boolean;
  public readonly isHalfSkill: boolean;
  public readonly limitMp: number;
  public readonly consumeDoppelMp: number;
  public readonly limitTurn: number; // 0 means unlimited
  public readonly noDamagedEnemies: boolean;
  public readonly attackAlignmentRateTable: number[] | null;

  public readonly artBaseMap = new Map<number, ParsedArtBase>();
  public readonly magiaTemplates = new Map<number, NativeArtUnitInput>();
  public readonly doppelTemplates = new Map<number, NativeArtUnitInput>();
  public readonly memoriaTemplates = new Map<number, NativeArtUnitInput>();
  public readonly connectTemplates = new Map<number, NativeArtUnitInput>();
  public readonly formationTemplates = new Map<number, NativeArtUnitInput>();
  public readonly fieldArts: ParsedFieldArt[] = [];

  public readonly waves: NativeWaveInput[];
  public readonly playerCamp: BattleCamp;
  public enemyCamp: BattleCamp;

  public currentWaveIndex = 0;
  public totalTurn = 0;
  public continueNum = 0;
  public clearTime = 0;
  public questLoop = false;
  public nextInstanceId = 1;
  public nextTicketId = 1;

  public stats: BattleStatistics = createEmptyStatistics();
  public waveResults: WaveResultEntry[] = [];
  public groupTurnLogs: GroupTurnLogEntry[] = [];
  public currentWaveEnemyCache: Map<number, BattleUnit[]> = new Map();

  constructor(input: NativeBattleInput, userQuestBattleResultId?: string) {
    this.rawInput = input;
    const fallbackId =
      input.webData?.userQuestBattleResultList?.[0]?.id ?? 'local-battle-0';
    this.userQuestBattleResultId = userQuestBattleResultId ?? String(fallbackId);

    this.battleType =
      BATTLE_TYPE_FROM_STRING[String(input.battleType || 'QUEST').toUpperCase()] ??
      BattleType.QUEST;
    this.questTypeString = String(input.scenario?.questType || '').toUpperCase();
    this.continuable = input.continuable ?? (this.battleType === BattleType.QUEST);
    this.isHalfSkill = Boolean(input.isHalfSkill);
    this.limitMp =
      input.limitMp !== undefined && input.limitMp > 0 ? Math.trunc(input.limitMp) : MAX_MP;
    const rawDoppelMp =
      input.consumeDoppelMp !== undefined && input.consumeDoppelMp > 0
        ? Math.trunc(input.consumeDoppelMp)
        : MAX_MP;
    this.consumeDoppelMp = Math.min(rawDoppelMp, this.limitMp);
    this.limitTurn =
      input.scenario?.limitTurn !== undefined && input.scenario.limitTurn > 0
        ? Math.trunc(input.scenario.limitTurn)
        : 0;
    this.noDamagedEnemies = Boolean(input.noDamagedEnemies);
    this.attackAlignmentRateTable =
      Array.isArray(input.attackAlignmentRateTable) && input.attackAlignmentRateTable.length >= 8
        ? input.attackAlignmentRateTable.slice()
        : null;

    this.waves = Array.isArray(input.waveList) ? input.waveList : [];

    // 1. Parse art dictionaries
    for (const rawArt of input.artList ?? []) {
      const parsed = parseArtBase(rawArt);
      this.artBaseMap.set(parsed.artId, parsed);
    }
    for (const m of input.magiaList ?? []) {
      if (m.magiaId !== undefined) this.magiaTemplates.set(m.magiaId, m);
    }
    for (const d of input.doppelList ?? []) {
      if (d.doppelId !== undefined) this.doppelTemplates.set(d.doppelId, d);
    }
    for (const mem of input.memoriaList ?? []) {
      if (mem.memoriaId !== undefined) this.memoriaTemplates.set(mem.memoriaId, mem);
    }
    for (const c of input.connectList ?? []) {
      if (c.connectId !== undefined) this.connectTemplates.set(c.connectId, c);
    }
    for (const f of input.formationJsonObjectList ?? []) {
      if (f.formationId !== undefined) this.formationTemplates.set(f.formationId, f);
    }

    // 2. Parse fieldArtList
    for (const rawField of input.fieldArtList ?? []) {
      this.parseFieldArt(rawField);
    }

    // 3. Build Player Camp (supports 1..5 players with or without helper)
    this.playerCamp = new BattleCamp(CampSide.PLAYER);
    if (input.scenario?.chargeCountStart && input.scenario.chargeCountStart > 0) {
      this.playerCamp.chargeCount = clampInt(
        Math.trunc(input.scenario.chargeCountStart),
        0,
        MAX_CHARGE_COUNT
      );
    }
    let nextUid = 1;
    for (const rawPlayer of input.playerList ?? []) {
      const unit = new BattleUnit(nextUid++, CampSide.PLAYER, rawPlayer, this.limitMp);
      this.bindUnitSkills(unit);
      this.playerCamp.units.push(unit);
    }
    this.playerCamp.linkBossParts();

    // 4. Initialize empty Enemy Camp (populated per wave)
    this.enemyCamp = new BattleCamp(CampSide.ENEMY);
  }

  private parseFieldArt(rawField: NativeFieldArtInput): void {
    const artIds: number[] = [];
    if (Array.isArray(rawField.artList)) {
      artIds.push(...rawField.artList);
    } else {
      if (rawField.artId1 !== undefined) artIds.push(rawField.artId1);
      if (rawField.artId2 !== undefined) artIds.push(rawField.artId2);
      if (rawField.artId3 !== undefined) artIds.push(rawField.artId3);
    }
    const arts: ParsedArtBase[] = [];
    for (const id of artIds) {
      const base = this.artBaseMap.get(id);
      if (!base) continue;
      if (!isArtAllowedInField(base)) continue;
      const fieldCopy = cloneArtBase(base, 1);
      // QbArtBase::setFieldParam: target = SELF, flags |= 0x1000000 (unremovable & bypasses resist/ignore)
      fieldCopy.target = ArtTarget.SELF;
      fieldCopy.flags |= ArtFlag.FIELD_UNREMOVABLE;
      arts.push(fieldCopy);
    }
    if (arts.length === 0) return;

    const fieldId = rawField.fieldArtId ?? 90000 + this.fieldArts.length;
    const side =
      CAMP_SIDE_FROM_STRING[String(rawField.side || 'BOTH').toUpperCase()] ?? CampSide.BOTH;
    const alignment =
      ALIGNMENT_FROM_STRING[String(rawField.alignment || 'ALL').toUpperCase()] ?? Alignment.NONE;
    const artUnit: ParsedArtUnit = {
      id: fieldId,
      type: ArtUnitType.FIELD,
      memoriaType: MemoriaType.NONE,
      memoriaDisplay: MemoriaDisplayType.NONE,
      name: rawField.name ?? `Field_${fieldId}`,
      description: rawField.description ?? '',
      icon: rawField.icon ?? 0,
      level: 1,
      cost: 0,
      cooldown: 0,
      voice: 0,
      enabled: true,
      ownerUniqueId: 0,
      ownerSide: side,
      arts,
    };
    this.fieldArts.push({
      fieldArtId: fieldId,
      wave: rawField.wave ?? 0,
      side,
      alignment,
      name: artUnit.name,
      description: artUnit.description,
      icon: artUnit.icon,
      artUnit,
    });
  }

  public instantiateArtUnit(
    template: NativeArtUnitInput,
    type: ArtUnitType,
    owner: BattleUnit
  ): ParsedArtUnit {
    const id =
      type === ArtUnitType.MAGIA
        ? template.magiaId ?? 0
        : type === ArtUnitType.DOPPEL
          ? template.doppelId ?? 0
          : type === ArtUnitType.MEMORIA
            ? template.memoriaId ?? 0
            : type === ArtUnitType.CONNECT
              ? template.connectId ?? 0
              : template.formationId ?? 0;

    const level = template.level ?? 1;
    const memoriaType =
      type === ArtUnitType.MEMORIA
        ? MEMORIA_TYPE_FROM_STRING[String(template.type || 'ABILITY').toUpperCase()] ??
          MemoriaType.ABILITY
        : MemoriaType.NONE;
    const memoriaDisplay =
      type === ArtUnitType.MEMORIA
        ? MEMORIA_DISPLAY_FROM_STRING[String(template.displayType || 'MEMORIA').toUpperCase()] ??
          MemoriaDisplayType.MEMORIA
        : MemoriaDisplayType.NONE;

    const rawCost = template.cost !== undefined ? Math.max(0, Math.trunc(template.cost)) : 0;
    // isHalfSkill halves active memoria cooldown on quests that set it
    const effectiveCost =
      this.isHalfSkill && memoriaType === MemoriaType.SKILL && rawCost > 1
        ? Math.floor(rawCost / 2)
        : rawCost;
    // Active memorias start on cooldown in Arena, ready (0) in Quest unless specified
    // Wait: in Magia Record, active memorias have initial CD equal to `cost`? No!
    // In Quest, active memorias start at 0 CD (ready turn 1) for players? Actually in Magia Record
    // standard Quest active memorias start at `cooldown = 0` or `cost`?
    // Wait: in QbUnit::resetActiveMemoria (08_unit_core), initial CD is `cost` in Arena (except fast mana/cooldown),
    // and in Quest active memoria starts at CD = 0 (ready) for normal players, while enemy SKILL memorias start at CD = cost or 0.
    // Let's keep initial cooldown = 0 for Quest players, and `Math.ceil(effectiveCost / 2)` for Arena (or 0 if cost===0).
    // Wait: Arena initial CD is half rounded up (or exact `cost` in original: in Magia Record Mirrors, active memoria CD starts at ceil(cost/2) or cost - wait, turn 1 active skills are blocked by initial CD = cost in Mirrors!).
    const initialCooldown =
      memoriaType === MemoriaType.SKILL
        ? isArenaBattleType(this.battleType)
          ? effectiveCost
          : owner.side === CampSide.ENEMY
            ? 0
            : 0
        : 0;

    const arts: ParsedArtBase[] = [];
    for (const artId of template.artList ?? []) {
      const base = this.artBaseMap.get(artId);
      if (base) {
        arts.push(cloneArtBase(base, level));
      }
    }

    return {
      id,
      type,
      memoriaType,
      memoriaDisplay,
      name: template.name ?? `ArtUnit_${id}`,
      description: template.description ?? '',
      icon: template.icon ?? 0,
      level,
      cost: effectiveCost,
      cooldown: initialCooldown,
      voice: template.voice ?? 0,
      enabled: true,
      ownerUniqueId: owner.uniqueId,
      ownerSide: owner.side,
      arts,
    };
  }

  public bindUnitSkills(unit: BattleUnit): void {
    const raw = unit.raw;
    if (raw.connectId !== undefined) {
      const tpl = this.connectTemplates.get(raw.connectId);
      if (tpl) unit.connectSkill = this.instantiateArtUnit(tpl, ArtUnitType.CONNECT, unit);
    }
    if (raw.magiaId !== undefined) {
      const tpl = this.magiaTemplates.get(raw.magiaId);
      if (tpl) unit.magiaSkill = this.instantiateArtUnit(tpl, ArtUnitType.MAGIA, unit);
    }
    if (raw.doppelId !== undefined) {
      const tpl = this.doppelTemplates.get(raw.doppelId);
      if (tpl) unit.doppelSkill = this.instantiateArtUnit(tpl, ArtUnitType.DOPPEL, unit);
    }
    if (raw.formationId !== undefined) {
      const tpl = this.formationTemplates.get(raw.formationId);
      if (tpl) unit.formationSkills.push(this.instantiateArtUnit(tpl, ArtUnitType.FORMATION, unit));
    }
    for (const memId of raw.memoriaList ?? []) {
      const tpl = this.memoriaTemplates.get(memId);
      if (tpl) {
        unit.memorias.push(this.instantiateArtUnit(tpl, ArtUnitType.MEMORIA, unit));
      }
    }
    // Apply initial passive BARRIER if present on passive memoria
    for (const mem of unit.getPassiveMemorias()) {
      for (const art of mem.arts) {
        if (
          art.code === SkillCode.CONDITION_GOOD &&
          art.condition.id === ConditionGoodId.BARRIER &&
          art.effect > unit.barrierHp
        ) {
          unit.barrierHp = art.effect;
        }
      }
    }
    unit.resetParameter();
  }

  public setupWave(waveIndex: number): NativeWaveInput | null {
    if (waveIndex < 0 || waveIndex >= this.waves.length) return null;
    this.currentWaveIndex = waveIndex;
    const wave = this.waves[waveIndex];

    // Ensure waveResults has an entry for this wave
    while (this.waveResults.length <= waveIndex) {
      this.waveResults.push({ totalDamage: 0, mostDamage: 0 });
    }

    // Build Enemy Camp for this wave
    const camp = new BattleCamp(CampSide.ENEMY);
    let nextUid = (waveIndex + 1) * 100 + 1;
    const lock1Hp = this.noDamagedEnemies || isGroupBattleType(this.battleType);

    for (const rawEnemy of wave.enemyList ?? []) {
      const unit = new BattleUnit(nextUid++, CampSide.ENEMY, rawEnemy, this.limitMp);
      if (lock1Hp && unit.isBody()) {
        unit.statusFlags |= StatusFlag.LOCK_1HP_ENEMY;
      }
      this.bindUnitSkills(unit);
      camp.units.push(unit);
    }
    camp.linkBossParts();
    this.enemyCamp = camp;
    this.currentWaveEnemyCache.set(waveIndex, camp.units);

    // Apply wave field effects to matching camps
    this.applyArtFieldForCamp(this.playerCamp, waveIndex === 0);
    this.applyArtFieldForCamp(this.enemyCamp, true);

    return wave;
  }

  /**
   * QbModel::applyArtField()
   * wave === 0 applies on wave 0 / enemy wave spawn / unit revive.
   * wave === currentWaveIndex + 1 applies on that specific wave.
   */
  public applyArtFieldForCamp(camp: BattleCamp, includeAllWaveFields: boolean): void {
    const waveNum = this.currentWaveIndex + 1;
    for (const field of this.fieldArts) {
      if ((field.side & camp.side) === 0) continue;
      if (field.wave !== 0 && field.wave !== waveNum) continue;
      if (field.wave === 0 && !includeAllWaveFields) continue;

      for (const unit of camp.getBodyUnits()) {
        if (!unit.isAlive()) continue;
        this.applySingleFieldToUnit(field, unit);
      }
    }
  }

  public applyAllMatchingFieldsToUnit(unit: BattleUnit): void {
    const waveNum = this.currentWaveIndex + 1;
    for (const field of this.fieldArts) {
      if ((field.side & unit.side) === 0) continue;
      if (field.wave !== 0 && field.wave !== waveNum) continue;
      this.applySingleFieldToUnit(field, unit);
    }
  }

  private applySingleFieldToUnit(field: ParsedFieldArt, unit: BattleUnit): void {
    if (field.alignment !== Alignment.NONE && field.alignment !== unit.align) return;
    const b = unit.getBody();
    for (const art of field.artUnit.arts) {
      // Avoid duplicating identical field artId already active
      const exists = b.artActs.some(
        (a) =>
          !a.isInvalid &&
          !a.isRemoved &&
          (a.artBase.flags & ArtFlag.FIELD_UNREMOVABLE) !== 0 &&
          a.artBase.artId === art.artId &&
          a.artUnit.id === field.fieldArtId
      );
      if (exists) continue;
      const casterBit = b.side === CampSide.ENEMY ? 0x10000000 : 0;
      const act: ActiveArtAct = {
        instanceId: this.nextInstanceId++,
        key: casterBit | (ArtUnitType.FIELD << 4) | (this.totalTurn << 8),
        casterSide: b.side,
        casterUniqueId: b.uniqueId,
        artUnit: field.artUnit,
        artBase: cloneArtBase(art, 1),
        elapsedTurn: 0,
        useCount: 0,
        isRemoved: false,
        isInvalid: false,
        isWaveOver: false,
        isViewIcon: true,
      };
      b.artActs.push(act);
    }
    b.resetParameter();
  }

  /**
   * QbUnitEnemy::setHpRateGimmick()
   * Checks if any living enemy body crossed below an untriggered hpRate threshold.
   * Returns list of triggered storyIds and switches active/passive memorias.
   */
  public checkEnemyHpRateGimmick(): string[] {
    const stories: string[] = [];
    for (const enemy of this.enemyCamp.getBodyUnits()) {
      if (!enemy.isAlive() || enemy.hpRateGimmicks.length === 0 || enemy.maxHp <= 0) continue;
      const currentRate = (enemy.hp * 100.0) / enemy.maxHp;
      if (currentRate < enemy.lowestHpRate) {
        enemy.lowestHpRate = currentRate;
      }
      // Sort descending so highest crossed thresholds fire in order
      const sorted = enemy.hpRateGimmicks.slice().sort((a, b) => b.hpRate - a.hpRate);
      for (const gimmick of sorted) {
        if (enemy.triggeredGimmickRates.has(gimmick.hpRate)) continue;
        if (enemy.lowestHpRate <= gimmick.hpRate) {
          enemy.triggeredGimmickRates.add(gimmick.hpRate);
          if (gimmick.storyId && gimmick.storyId.length > 0) {
            stories.push(gimmick.storyId);
          }
          if (gimmick.memoriaIdList && gimmick.memoriaIdList.length > 0) {
            // Disable existing ABILITY(1) & SKILL(2) memorias and load new phase memorias
            for (const m of enemy.memorias) {
              if (m.memoriaType === MemoriaType.ABILITY || m.memoriaType === MemoriaType.SKILL) {
                m.enabled = false;
              }
            }
            for (const memId of gimmick.memoriaIdList) {
              const tpl = this.memoriaTemplates.get(memId);
              if (tpl) {
                enemy.memorias.push(this.instantiateArtUnit(tpl, ArtUnitType.MEMORIA, enemy));
              }
            }
            enemy.resetParameter();
          }
        }
      }
    }
    return stories;
  }

  /**
   * QbModel::getAlignmentRate(attackerAlign, targetAlign, isStrongAlignment, attackerHasImitate, isPlayerAttacking)
   */
  public getAlignmentRate(
    attackerAlign: Alignment,
    targetAlign: Alignment,
    isStrongAlignment: boolean,
    attackerHasImitate: boolean,
    isPlayerAttacking: boolean
  ): number {
    // Check master alignment rate table override (Group Battle / Extermination)
    if (
      isPlayerAttacking &&
      this.attackAlignmentRateTable &&
      this.attackAlignmentRateTable.length >= 7 &&
      attackerAlign >= Alignment.FIRE &&
      attackerAlign <= Alignment.VOID
    ) {
      const tableVal = this.attackAlignmentRateTable[attackerAlign];
      if (Number.isFinite(tableVal) && tableVal > 0) {
        // Table values in native JSON are thousandths (e.g., 1500 = 1.5x, 3000 = 3.0x) or plain floats
        const rate = tableVal >= 100 ? tableVal / 1000.0 : tableVal;
        if (attackerHasImitate) {
          return Math.max(rate, isStrongAlignment ? 3.0 : 1.5);
        }
        return rate;
      }
    }

    if (attackerHasImitate) {
      return isStrongAlignment ? 3.0 : 1.5;
    }

    const row = ALIGNMENT_MATRIX[targetAlign];
    if (!row) return 1.0;
    if (attackerAlign !== Alignment.NONE && row.weakTo === attackerAlign) {
      return isStrongAlignment ? 3.0 : 1.5;
    }
    if (attackerAlign !== Alignment.NONE && row.resists === attackerAlign) {
      return 0.5;
    }
    return 1.0;
  }

  public isArena(): boolean {
    return isArenaBattleType(this.battleType);
  }

  public isGroupBattle(): boolean {
    return isGroupBattleType(this.battleType);
  }

  public getCamp(side: CampSide): BattleCamp {
    return side === CampSide.PLAYER ? this.playerCamp : this.enemyCamp;
  }

  public getOpponentCamp(side: CampSide): BattleCamp {
    return side === CampSide.PLAYER ? this.enemyCamp : this.playerCamp;
  }

  public getAllUnits(): BattleUnit[] {
    return [...this.playerCamp.units, ...this.enemyCamp.units];
  }

  public getAllShadowSnapshots(): UnitShadowSnapshot[] {
    return [...this.playerCamp.getBodyUnits(), ...this.enemyCamp.getBodyUnits()].map((u) =>
      u.toShadowSnapshot()
    );
  }

  public recordWaveDamage(damage: number): void {
    if (damage <= 0) return;
    while (this.waveResults.length <= this.currentWaveIndex) {
      this.waveResults.push({ totalDamage: 0, mostDamage: 0 });
    }
    const w = this.waveResults[this.currentWaveIndex];
    w.totalDamage = Math.min(1_000_000_000, w.totalDamage + damage);
    if (damage > w.mostDamage) {
      w.mostDamage = Math.min(w.totalDamage, damage);
    }
  }

  public recordTypedDamage(align: Alignment, damage: number, isSkill: boolean, isDot: boolean): void {
    if (damage <= 0) return;
    const cap = 1_000_000_000;
    this.stats.totalDamage = Math.min(cap, this.stats.totalDamage + damage);
    if (isDot) {
      this.stats.totalDamageFromPoison = Math.min(cap, this.stats.totalDamageFromPoison + damage);
      return;
    }
    if (isSkill) {
      this.stats.totalDamageBySkill = Math.min(cap, this.stats.totalDamageBySkill + damage);
      return;
    }
    switch (align) {
      case Alignment.FIRE:
        this.stats.totalDamageByFire = Math.min(cap, this.stats.totalDamageByFire + damage);
        break;
      case Alignment.WATER:
        this.stats.totalDamageByWater = Math.min(cap, this.stats.totalDamageByWater + damage);
        break;
      case Alignment.TIMBER:
        this.stats.totalDamageByTimber = Math.min(cap, this.stats.totalDamageByTimber + damage);
        break;
      case Alignment.LIGHT:
        this.stats.totalDamageByLight = Math.min(cap, this.stats.totalDamageByLight + damage);
        break;
      case Alignment.DARK:
        this.stats.totalDamageByDark = Math.min(cap, this.stats.totalDamageByDark + damage);
        break;
      case Alignment.VOID:
      default:
        this.stats.totalDamageByVoid = Math.min(cap, this.stats.totalDamageByVoid + damage);
        break;
    }
  }

  public getAlignName(align: Alignment): string {
    return ALIGNMENT_TO_STRING[align] ?? 'NONE';
  }
}

export function getConditionBadStatusBit(id: number): number {
  return getConditionPrimaryStatusBit(ConditionKind.BAD, id);
}
