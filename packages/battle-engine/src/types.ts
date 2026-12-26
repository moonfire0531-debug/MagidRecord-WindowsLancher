/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete TypeScript data models for @magia/battle-engine:
 * - Native JSON protocol input & result payload
 * - Parsed ArtBase / ArtUnit / ArtAct / FieldArt
 * - Authoritative "compute-first, animate-later" presentation bill (Bridge Spec)
 * - Interrupt save snapshot (start.json / send.json alignment)
 * - M5 Expansion Pack plugin hooks
 */
import type {
  Alignment,
  ArtTarget,
  ArtTrigger,
  ArtTurnObject,
  ArtUnitType,
  AttackObject,
  BattleType,
  BuffObject,
  CampSide,
  ConditionDef,
  DamageObject,
  DiscType,
  DrawObject,
  FailedType,
  FinishType,
  HealObject,
  InitialObject,
  MemoriaDisplayType,
  MemoriaType,
  RevokeObject,
  SkillCode,
  TicketCategory,
  TicketType,
} from './constants';

// ---------------------------------------------------------------------------
// 1. Native Battle Input (from /magica/api/quest/native/get or prologueBattle*.json)
// ---------------------------------------------------------------------------
export interface NativeMissionEntry {
  description?: string;
  clear?: boolean;
}

export interface NativeScenario {
  questType?: string;
  title?: string;
  titleExtend?: string;
  difficulty?: number;
  cost?: number;
  limitTurn?: number;
  bgm?: string;
  bgmBoss?: string;
  missionList?: NativeMissionEntry[];
  sheetType?: number;
  formationPositionList?: number[];
  auto?: boolean;
  chargeCountStart?: number;
}

export interface NativeHpRateGimmick {
  hpRate: number;
  storyId?: string;
  memoriaIdList?: number[];
}

export interface NativeUnitInput {
  cardId: number;
  charId?: number;
  miniCharId?: number;
  miniMagiaId?: number;
  miniDoppelId?: number;
  enemyKey?: string;
  enemyTypeId?: number;
  enemyKindType?: string;
  enemySizeType?: string;
  genericValue?: string;
  name?: string;
  rank?: number;
  level?: number;
  align?: string;
  hp: number;
  hpStart?: number;
  mpStart?: number;
  maxMp?: number;
  attack: number;
  defence: number;
  speed?: number;
  mpup?: number;
  blast?: number;
  charge?: number;
  rateGainMpAtk?: number;
  rateGainMpDef?: number;
  pos: number;
  posBody?: number;
  bossType?: number;
  magnification?: number;
  action?: number;
  ai?: number;
  aiCommand?: string;
  leader?: boolean;
  helper?: boolean;
  friend?: boolean;
  diskId?: number;
  cutinId?: number;
  voiceId?: number;
  initialType?: string;
  dropItemType?: string;
  formationId?: number;
  connectId?: number;
  magiaId?: number;
  doppelId?: number;
  memoriaMax?: number;
  memoriaLimit?: number;
  memoriaList?: number[];
  discType1?: string;
  discType2?: string;
  discType3?: string;
  discType4?: string;
  discType5?: string;
  discList?: Array<{ discType?: string }>;
  hpRateGimmickList?: NativeHpRateGimmick[];
  endMessageId?: number;
  endMessage?: string;
}

export interface NativeWaveInput {
  field?: number;
  fieldList?: number[];
  effect?: number;
  boss?: boolean;
  storyId?: string;
  sheetType?: number;
  formationPositionList?: number[];
  enemyList: NativeUnitInput[];
}

export interface NativeArtInput {
  artId: number;
  code: string;
  sub?: string;
  target?: string;
  effect?: number;
  growPoint?: number;
  param?: number;
  turn?: number;
  rate?: number;
  genericValue?: string;
  limitedValue?: string;
}

export interface NativeArtUnitInput {
  magiaId?: number;
  doppelId?: number;
  memoriaId?: number;
  connectId?: number;
  formationId?: number;
  name?: string;
  description?: string;
  icon?: number;
  level?: number;
  cost?: number;
  voice?: number;
  type?: string;
  displayType?: string;
  artList: number[];
}

export interface NativeFieldArtInput {
  fieldArtId?: number;
  questBattleId?: number;
  wave?: number;
  side?: string;
  alignment?: string;
  name?: string;
  description?: string;
  icon?: number;
  artList?: number[];
  artId1?: number;
  artId2?: number;
  artId3?: number;
}

export interface NativeBattleInput {
  battleType?: string;
  isHalfSkill?: boolean;
  continuable?: boolean;
  returnLimit?: number;
  canTripleSpeed?: boolean;
  consumeDoppelMp?: number;
  limitMp?: number;
  userName?: string;
  noDamagedEnemies?: boolean;
  attackAlignmentRateTable?: number[];
  scenario?: NativeScenario;
  waveList: NativeWaveInput[];
  playerList: NativeUnitInput[];
  artList?: NativeArtInput[];
  magiaList?: NativeArtUnitInput[];
  doppelList?: NativeArtUnitInput[];
  memoriaList?: NativeArtUnitInput[];
  connectList?: NativeArtUnitInput[];
  formationJsonObjectList?: NativeArtUnitInput[];
  fieldArtList?: NativeFieldArtInput[];
  navi?: Record<string, unknown>;
  naviWaveList?: unknown[];
  webData?: {
    userQuestBattleResultList?: Array<{ id?: string; [k: string]: unknown }>;
    [k: string]: unknown;
  };
}

// ---------------------------------------------------------------------------
// 2. Parsed Art & Field Models
// ---------------------------------------------------------------------------
export interface ParsedArtBase {
  artId: number;
  code: SkillCode;
  rawCode: string;
  rawSub: string;
  target: ArtTarget;
  times: number; // e.g. RANDOM3 -> times=3, or reflect count
  effect: number;
  growPoint: number;
  param: number;
  turn: number;
  rate: number;
  hasExplicitRate: boolean;
  genericValue: string;
  limitedValue: string;
  limitedIds: number[];
  buffObject: BuffObject;
  debuffObject: BuffObject;
  condition: ConditionDef;
  attackObject: AttackObject;
  healObject: HealObject;
  revokeObject: RevokeObject;
  drawObject: DrawObject;
  initialObject: InitialObject;
  damageObject: DamageObject;
  artTurnObject: ArtTurnObject;
  trigger: ArtTrigger;
  flags: number;
}

export interface ParsedArtUnit {
  id: number;
  type: ArtUnitType;
  memoriaType: MemoriaType;
  memoriaDisplay: MemoriaDisplayType;
  name: string;
  description: string;
  icon: number;
  level: number;
  cost: number;        // max cooldown turns for active memoria
  cooldown: number;    // current remaining cooldown turns (0 = ready)
  voice: number;
  enabled: boolean;
  ownerUniqueId: number;
  ownerSide: CampSide;
  arts: ParsedArtBase[];
}

export interface ActiveArtAct {
  instanceId: number;
  key: number;            // casterCampBit (0 | 0x10000000) | (artType << 4) | (turn << 8)
  casterSide: CampSide;
  casterUniqueId: number;
  artUnit: ParsedArtUnit;
  artBase: ParsedArtBase;
  elapsedTurn: number;    // Can be negative via ArtTurnAlly/Enemy!
  useCount: number;       // For REFLECT_DEBUFF etc.
  isRemoved: boolean;
  isInvalid: boolean;
  isWaveOver: boolean;
  isViewIcon: boolean;
}

export interface ParsedFieldArt {
  fieldArtId: number;
  wave: number;       // 0 = all waves, 1..N = specific wave (1-based)
  side: CampSide;
  alignment: Alignment;
  name: string;
  description: string;
  icon: number;
  artUnit: ParsedArtUnit;
}

// ---------------------------------------------------------------------------
// 3. Disc & Player Selection Models
// ---------------------------------------------------------------------------
export interface DiscCard {
  discId: number;        // 0..4 slot index in current hand
  ownerUniqueId: number;
  ownerPos: number;
  ownerCardId: number;
  discType: DiscType;
  align: Alignment;
  connectDonorUniqueId?: number;
}

export type PlayerActionCommand =
  | {
      kind: 'DISC';
      discId: number;
      targetPos?: number;
      connectDonorPos?: number;
      connectReceiverPos?: number;
    }
  | {
      kind: 'MAGIA';
      casterPos: number;
      targetPos?: number;
    }
  | {
      kind: 'DOPPEL';
      casterPos: number;
      targetPos?: number;
    };

// ---------------------------------------------------------------------------
// 4. "Compute-first, Animate-later" Presentation Bridge Records
//    (aligned with M4_BATTLE_LOGIC_PRESENTATION_BRIDGE_SPEC.md)
// ---------------------------------------------------------------------------
export interface BattleDiscHitEffect {
  effectName: string;
  effectNameUpper?: string;
  se: number;
  priority: number;
}

export interface BattleIndicateArtRecord {
  indicateType: number;
  unitUniqueId: number;
  artUnitId: number;
  artUnitName: string;
  artUnitIcon: number;
}

export interface BattleStatusSnapshot {
  unitUniqueId: number;
  artId: number | null;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  cp: number;
  barrierHp: number;
  statusFlags: number;
  isDead: boolean;
  upDownIcons: string[];
  badIcons: string[];
  goodIcons: string[];
}

/** Per-instance effects at this point in a ticket, excluding passive stats. */
export interface UnitStatusEffect {
  instanceId: number;
  artId: number;
  rawCode: string;
  param: number;
  buffObject: BuffObject;
  debuffObject: BuffObject;
  condition: ConditionDef;
  effect: number;
  turnsLeft: number | null;
  useCount: number;
}

export interface UnitShadowSnapshot {
  uniqueId: number;
  side: CampSide;
  pos: number;
  posBody: number;
  cardId: number;
  charId: number;
  name: string;
  align: Alignment;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  cp: number;
  barrierHp: number;
  statusFlags: number;
  isDead: boolean;
  isBody: boolean;
  buffs: Record<number, number>;
  /** Low-HP bonuses, also included in buffs, use distinct indicator icons. */
  dyingBuffs?: Record<number, number>;
  statusEffects: UnitStatusEffect[];
  activeConditions: string[];
  activeSkills: Array<{
    memoriaId: number;
    name: string;
    cooldown: number;
    maxCooldown: number;
    ready: boolean;
    enabled: boolean;
  }>;
}

export interface BattleHitRecord {
  targetUniqueId: number;
  targetPos: number;
  artId: number | null;
  artCode: SkillCode | null;
  damage: number;            // Positive = damage dealt (or heal amount when isHeal)
  isHeal: boolean;
  healMp: number;
  effectValueMp: number;
  gaugeHp: number;           // Target body HP immediately after this hit
  gaugeMp: number;           // Target body MP immediately after this hit
  alignmentRate: number;
  isCritical: boolean;
  isMiss: boolean;
  isEvade: boolean;
  isProtected: boolean;
  isGuts: boolean;
  isSurvive: boolean;
  isBarrierBlocked: boolean;
  isResisted: boolean;
  isReflected: boolean;
  isBadStatus: boolean;
  isFatal: boolean;
  options: number;           // QbResult::Options bitmask
  artIdIgnored: number | null;
  discHitEffects: BattleDiscHitEffect[];
  statusAfter: BattleStatusSnapshot;
}

export interface BattleActionResult {
  actorUniqueId: number;
  actorPos: number;
  actorSide: CampSide;
  targetUniqueId: number | null;
  targetPos: number | null;
  connectDonorUniqueId: number | null;
  discType: DiscType;
  discId: number;
  entryId: number;
  attackVoice: number;
  magiaComboCount: number;
  chargeCountAfter: number;
  chargeReleased: number;
  chargeKept: boolean;
  actorMpBefore: number;
  actorMpAfter: number;
  provokeUnitUniqueId: number | null;
  protectUnitUniqueId: number | null;
  protectedUnitUniqueId: number | null;
  results: BattleHitRecord[];
  deadBuffResults: BattleHitRecord[];
  deadDebuffResults: BattleHitRecord[];
  indicateArts: BattleIndicateArtRecord[];
  statusSnapshots: BattleStatusSnapshot[];
}

export interface BattleTicketRecord {
  ticketId: number;
  ticketType: TicketType;
  category: TicketCategory;
  flags: number;
  artUnitId: number | null;
  artUnitName: string | null;
  actionResult: BattleActionResult;
  beforeSnapshots: UnitShadowSnapshot[];
  afterSnapshots: UnitShadowSnapshot[];
}

export interface TurnExecutionReport {
  waveIndex: number;
  turn: number;
  side: CampSide;
  combo: {
    sameColor: 'NONE' | 'ACCELE' | 'BLAST' | 'CHARGE';
    isPuella: boolean;
    puellaUnitUniqueId: number | null;
    chargeAdded: number;
  };
  tickets: BattleTicketRecord[];
  turnEndTickets: BattleTicketRecord[];
  triggeredStories: string[];
  waveCleared: boolean;
  battleFinished: boolean;
  result: 'ONGOING' | 'SUCCESSFUL' | 'FAILED';
  failedType: FailedType | null;
}

// ---------------------------------------------------------------------------
// 5. Settlement Result Payload (POST /magica/api/quest/native/result/send)
// ---------------------------------------------------------------------------
export interface WaveResultEntry {
  totalDamage: number;
  mostDamage: number;
}

export interface PlayerResultEntry {
  cardId: number;
  pos: number;
  hp: number;
  hpRemain: number;
  mpRemain: number;
  attack: number;
  defence: number;
  mpup: number;
  blast: number;
  charge: number;
  rateGainMpAtk: number;
  rateGainMpDef: number;
}

export interface EnemyResultEntry {
  enemyKey: string;
  hpRemain: number;
  mpRemain: number;
}

export interface GroupTurnLogEntry {
  totalDamage: number;
  skillNum: number;
  charaList: Array<{ charaId: number; discType: number }>;
}

export interface BattleResultPayload {
  userQuestBattleResultId: string;
  totalWave: number;
  totalTurn: number;
  continueNum: number;
  clearTime: number;
  result: 'SUCCESSFUL' | 'FAILED';
  finishType: string;
  failedType?: string;
  lastAttackCardId: number | null;
  isFinishLeader: boolean;
  killNum: number;
  rateHp: number;
  stackedChargeNum: number;
  questLoop: boolean;

  // 17 record counters
  deadNum: number;
  diskAcceleNum: number;
  diskBlastNum: number;
  diskChargeNum: number;
  comboAcceleNum: number;
  comboBlastNum: number;
  comboChargeNum: number;
  chainNum: number;
  chargeNum: number;
  chargeMax: number;
  skillNum: number;
  connectNum: number;
  magiaNum: number;
  doppelNum: number;
  abnormalNum: number;
  avoidNum: number;
  counterNum: number;

  // 9 damage category accumulators
  totalDamage: number;
  totalDamageByFire: number;
  totalDamageByWater: number;
  totalDamageByTimber: number;
  totalDamageByLight: number;
  totalDamageByDark: number;
  totalDamageByVoid: number;
  totalDamageBySkill: number;
  totalDamageFromPoison: number;

  // 14 bad status counters
  badCharmNum: number;
  badStunNum: number;
  badRestraintNum: number;
  badPoisonNum: number;
  badBurnNum: number;
  badCurseNum: number;
  badFogNum: number;
  badDarknessNum: number;
  badBlindnessNum: number;
  badBanSkillNum: number;
  badBanMagiaNum: number;
  badInvalidHealHpNum: number;
  badInvalidHealMpNum: number;
  badDamageupBadcondition: number;

  waveList: WaveResultEntry[];
  playerList: PlayerResultEntry[];
  enemyList?: EnemyResultEntry[];
  turnList?: GroupTurnLogEntry[];
}

// ---------------------------------------------------------------------------
// 6. Interrupt Save Snapshot (start.json / send.json recovery)
// ---------------------------------------------------------------------------
export interface SerializedArtAct {
  instanceId: number;
  key: number;
  casterSide: CampSide;
  casterUniqueId: number;
  artUnitId: number;
  artUnitType: ArtUnitType;
  artUnitLevel: number;
  artUnitEnabled: boolean;
  artBase: ParsedArtBase;
  elapsedTurn: number;
  useCount: number;
  isRemoved: boolean;
  isInvalid: boolean;
  isWaveOver: boolean;
  isViewIcon: boolean;
}

export interface SerializedUnitState {
  uniqueId: number;
  pos: number;
  hp: number;
  mp: number;
  cp: number;
  barrierHp: number;
  statusFlags: number;
  isDead: boolean;
  surviveArtUnitId: number | null;
  surviveSide: CampSide | null;
  puellaMark: number;
  lowestHpRate: number;
  triggeredGimmickRates: number[];
  memoriaStates: Array<{
    memoriaId: number;
    cooldown: number;
    enabled: boolean;
  }>;
  artActs: SerializedArtAct[];
}

export interface BattleSaveSnapshot {
  schemaVersion: 1;
  userQuestBattleResultId: string;
  input: NativeBattleInput;
  prngState: number;
  nextInstanceId: number;
  nextTicketId: number;
  currentWaveIndex: number;
  totalTurn: number;
  activeSide: CampSide;
  continueNum: number;
  clearTime: number;
  questLoop: boolean;
  battleFinished: boolean;
  result: 'ONGOING' | 'SUCCESSFUL' | 'FAILED';
  finishType: FinishType;
  failedType: FailedType | null;
  lastAttackCardId: number | null;
  isFinishLeader: boolean;
  playerChargeCount: number;
  enemyChargeCount: number;
  lockedTargetPos: number | null;
  currentHand: DiscCard[];
  selectedCommands: PlayerActionCommand[];
  stats: BattleStatistics;
  waveResults: WaveResultEntry[];
  groupTurnLogs: GroupTurnLogEntry[];
  playerUnits: SerializedUnitState[];
  enemyUnits: SerializedUnitState[];
}

export interface BattleStatistics {
  killNum: number;
  deadNum: number;
  diskAcceleNum: number;
  diskBlastNum: number;
  diskChargeNum: number;
  comboAcceleNum: number;
  comboBlastNum: number;
  comboChargeNum: number;
  chainNum: number;
  chargeNum: number;
  chargeMax: number;
  skillNum: number;
  connectNum: number;
  magiaNum: number;
  doppelNum: number;
  abnormalNum: number;
  avoidNum: number;
  counterNum: number;
  totalDamage: number;
  totalDamageByFire: number;
  totalDamageByWater: number;
  totalDamageByTimber: number;
  totalDamageByLight: number;
  totalDamageByDark: number;
  totalDamageByVoid: number;
  totalDamageBySkill: number;
  totalDamageFromPoison: number;
  badStatusCounts: Record<number, number>;
}

// ---------------------------------------------------------------------------
// 7. M5 Content Expansion Pack Plugin Interfaces
// ---------------------------------------------------------------------------
export interface ArtEffectContext {
  casterUniqueId: number;
  casterSide: CampSide;
  targetUniqueIds: number[];
  artUnit: ParsedArtUnit;
  artBase: ParsedArtBase;
  addDamage: (targetUniqueId: number, amount: number) => void;
  addHealHp: (targetUniqueId: number, amount: number) => void;
  addHealMp: (targetUniqueId: number, amount: number) => void;
  addCustomBuff: (targetUniqueId: number, buffObj: BuffObject, value: number, turns: number) => void;
}

export type ArtEffectHandler = (ctx: ArtEffectContext) => void | boolean;

export interface DamageHookContext {
  attackerUniqueId: number;
  targetUniqueId: number;
  discType: DiscType;
  artBase: ParsedArtBase | null;
  damage: number;
  isCritical: boolean;
  alignmentRate: number;
}

export interface BattleLifecycleHooks {
  onBattleStart?: (info: { battleType: BattleType; totalWaves: number }) => void;
  onWaveStart?: (info: { waveIndex: number }) => void;
  onTurnStart?: (info: { waveIndex: number; turn: number; side: CampSide }) => void;
  onDiskSelected?: (info: { disc: DiscCard; slotIndex: number }) => void;
  onBeforeDamage?: (ctx: DamageHookContext) => void;
  onAfterDamage?: (ctx: DamageHookContext) => void;
  onConnect?: (info: { donorUniqueId: number; receiverUniqueId: number }) => void;
  onMagiaCast?: (info: { casterUniqueId: number; isDoppel: boolean; artUnitId: number }) => void;
  onUnitDeath?: (info: { unitUniqueId: number; side: CampSide; killerUniqueId: number | null }) => void;
  onTurnEnd?: (info: { waveIndex: number; turn: number; side: CampSide }) => void;
}
