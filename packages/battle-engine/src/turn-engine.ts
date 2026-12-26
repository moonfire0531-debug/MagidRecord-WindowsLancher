/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * BattleEngine (QbTurn / QbLogic coordinator):
 * Pure TypeScript, zero-DOM, zero-Node deterministic turn-based battle state machine.
 * Supports:
 * - Interactive step-by-step commands (M4.2 UI stage): castActiveSkill (with pushQueue/popQueue),
 *   selectDisc / connectDisc / selectMagia / selectDoppel / cancelDisc, commitPlayerActions
 * - Auto-battle execution: stepAutoTurn() / runAutoBattle()
 * - Retire & Paid Continue (applyPaidContinue restoring one-time passives)
 * - Interrupt save / restore (serializeSaveSnapshot / BattleEngine.fromSaveSnapshot)
 * - M5 Content Expansion Pack hooks (registerArtEffect / registerHooks)
 * - Strict settlement payload generation (getResultPayload)
 */
import { planEnemyTurn, planPvpTurn } from './ai';
import {
  ArtSystem,
  BattlePluginRegistry,
  getArtUnitConditionBestRank,
  getEffectParamTotalValue,
  invokeArtUnitByBestRateSingle,
  invokeGoodConditionBySumRate,
} from './art-system';
import {
  ACCELE_COMBO_PARTY_MP,
  ArtTarget,
  ArtUnitType,
  CampSide,
  ConditionGoodId,
  ConditionKind,
  DiscType,
  FailedType,
  FinishType,
  MAX_CHARGE_COUNT,
  MAX_MP,
  MemoriaType,
  MIN_MP,
  ResultOption,
  SkillCode,
  TicketCategory,
  TicketFlag,
  TicketType,
  getDiscChainPowerRate,
  isBlastDisc,
} from './constants';
import { DamageCalculator } from './damage-calc';
import { DiscPool } from './disc-pool';
import { BattleCamp, BattleModel, BattleUnit, clampInt } from './model';
import { Mulberry32Prng, type Prng } from './prng';
import { serializeBattleResult } from './result-serializer';
import { isFriendlyArtCode, TargetResolver } from './target-resolver';
import { TicketManager, type QueuedTicket, type TicketExecutionOutcome } from './ticket-manager';
import type {
  ActiveArtAct,
  ArtEffectHandler,
  BattleActionResult,
  BattleHitRecord,
  BattleLifecycleHooks,
  BattleResultPayload,
  BattleSaveSnapshot,
  BattleTicketRecord,
  DiscCard,
  GroupTurnLogEntry,
  NativeBattleInput,
  ParsedArtBase,
  ParsedArtUnit,
  PlayerActionCommand,
  SerializedArtAct,
  SerializedUnitState,
  TurnExecutionReport,
} from './types';

export interface BattleEngineOptions {
  seed?: number;
  userQuestBattleResultId?: string;
  survivalVictoryOnLimitTurn?: boolean;
  includeEnemyList?: boolean;
  autoStart?: boolean;
}

export interface AutoTurnOptions {
  useMagia?: boolean;
  useSkill?: boolean;
  useConnect?: boolean;
}

interface ComboSummary {
  sameColor: 'NONE' | 'ACCELE' | 'BLAST' | 'CHARGE';
  isPuella: boolean;
  puellaUnitUniqueId: number | null;
  chargeAdded: number;
}

export class BattleEngine {
  public readonly model: BattleModel;
  public readonly prng: Prng;
  public readonly plugins: BattlePluginRegistry;
  public readonly artSystem: ArtSystem;
  public readonly targetResolver: TargetResolver;
  public readonly damageCalc: DamageCalculator;
  public readonly ticketManager: TicketManager;
  public readonly playerDiscPool: DiscPool;
  public readonly enemyDiscPool: DiscPool;

  private userQuestBattleResultId: string;
  private survivalVictoryOnLimitTurn: boolean;
  private includeEnemyList: boolean;

  private activeSide: CampSide = CampSide.PLAYER;
  private battleFinished = false;
  private result: 'ONGOING' | 'SUCCESSFUL' | 'FAILED' = 'ONGOING';
  private finishType: FinishType = FinishType.UNKNOWN;
  private failedType: FailedType | null = null;
  private lastAttackCardId: number | null = null;
  private isFinishLeader = false;
  private lockedTargetPos: number | null = null;

  private selectedCommands: PlayerActionCommand[] = [];
  private drewNewHandFlag = false;
  private currentGroupTurnLog: GroupTurnLogEntry | null = null;
  private currentTurnCombo: ComboSummary = {
    sameColor: 'NONE',
    isPuella: false,
    puellaUnitUniqueId: null,
    chargeAdded: 0,
  };

  constructor(input: NativeBattleInput, options: BattleEngineOptions = {}) {
    this.prng = new Mulberry32Prng(options.seed ?? 0x4d414749);
    this.model = new BattleModel(input);
    this.plugins = new BattlePluginRegistry();
    this.playerDiscPool = new DiscPool();
    this.enemyDiscPool = new DiscPool();
    this.ticketManager = new TicketManager(this.model);
    this.targetResolver = new TargetResolver(this.model, this.prng);

    this.artSystem = new ArtSystem(this.model, this.prng, this.plugins, {
      onDrawRequested: (camp, caster, drawObject) => {
        if (camp.side === CampSide.PLAYER) {
          this.playerDiscPool.redrawByArt(camp, caster, drawObject, this.prng);
          this.drewNewHandFlag = true;
        } else {
          this.enemyDiscPool.redrawByArt(camp, caster, drawObject, this.prng);
        }
      },
    });
    this.damageCalc = new DamageCalculator(this.model, this.prng, this.artSystem);

    this.userQuestBattleResultId =
      options.userQuestBattleResultId ??
      input.webData?.userQuestBattleResultList?.[0]?.id ??
      '0';
    this.survivalVictoryOnLimitTurn =
      options.survivalVictoryOnLimitTurn ??
      (this.model.isGroupBattle() ||
        this.model.noDamagedEnemies ||
        this.model.questTypeString === 'NO_WIN_ACTION');
    this.includeEnemyList = options.includeEnemyList ?? false;

    if (options.autoStart !== false) {
      this.startBattle();
    }
  }

  // -------------------------------------------------------------------------
  // M5 Content Expansion Pack Plugin API
  // -------------------------------------------------------------------------
  public registerArtEffect(effectCode: string, handler: ArtEffectHandler): void {
    this.plugins.registerArtEffect(effectCode, handler);
  }

  public registerHooks(hooks: BattleLifecycleHooks): void {
    this.plugins.registerHooks(hooks);
  }

  // -------------------------------------------------------------------------
  // Battle & Wave Lifecycle
  // -------------------------------------------------------------------------
  public startBattle(): void {
    this.battleFinished = false;
    this.result = 'ONGOING';
    this.failedType = null;
    this.finishType = FinishType.UNKNOWN;

    this.plugins.emit('onBattleStart', {
      battleType: this.model.battleType,
      totalWaves: this.model.waves.length,
    });

    // Apply wave-0 INITIAL arts to player camp
    this.artSystem.applyInitialArtsForCamp(this.model.playerCamp);
    this.startWave(0);
  }

  /** QbCamp::invokeStartUpMemoria queues skills without charging manual skill costs. */
  private enqueueStartupSkills(camp: BattleCamp): void {
    for (const actor of camp.getLivingBodies()) {
      for (const artUnit of actor.memorias) {
        if (!artUnit.enabled || artUnit.memoriaType !== MemoriaType.STARTUP) continue;
        // INITIAL HP/MP was already applied to this unit before the wave started.
        if (artUnit.arts.every((art) => art.code === SkillCode.INITIAL)) continue;
        this.ticketManager.enqueue(this.ticketManager.createTicket({
          ticketType: TicketType.SKILL,
          category: TicketCategory.SKILL,
          flags: 0,
          actor,
          artUnit,
        }));
      }
    }
  }

  public startWave(waveIndex = 0): string[] {
    this.model.setupWave(waveIndex);
    this.artSystem.applyInitialArtsForCamp(this.model.enemyCamp);
    this.selectedCommands = [];
    this.ticketManager.clearQueue();
    this.ticketManager.clearBackupQueue();

    // Player effects carry over between waves. Only the newly spawned camp
    // runs its opening skills again. Restoring a save bypasses startWave.
    if (waveIndex === 0) this.enqueueStartupSkills(this.model.playerCamp);
    this.enqueueStartupSkills(this.model.enemyCamp);
    this.ticketManager.analyze((ticket) => this.executeTicket(ticket));

    // Update lock-on target to first living enemy
    const firstEnemy = this.targetResolver.resolvePrimaryTarget(this.model.enemyCamp, null);
    this.lockedTargetPos = firstEnemy ? firstEnemy.pos : null;

    const stories = this.checkBossHpRateGimmick();
    this.plugins.emit('onWaveStart', { waveIndex });

    // Deal initial player hand if wave has living enemies
    if (this.model.enemyCamp.isAllDead()) {
      this.handleWaveCleared();
    } else if (this.model.playerCamp.isAllDead()) {
      this.markGameOver();
    } else {
      this.playerDiscPool.dealTurnHand(this.model.playerCamp, this.prng);
    }

    return stories;
  }

  public checkBossHpRateGimmick(): string[] {
    return this.model.checkEnemyHpRateGimmick();
  }

  // -------------------------------------------------------------------------
  // State Queries (for M4.2 Tactical Stage & Tests)
  // -------------------------------------------------------------------------
  public getHand(): DiscCard[] {
    return this.playerDiscPool.getHand();
  }

  public getSelectedCommands(): PlayerActionCommand[] {
    return this.selectedCommands.map((c) => ({ ...c }));
  }

  public getLockedTargetPos(): number | null {
    // Show the same fallback target that the next attack will actually use.
    // Preserve explicit unlock and a living subcell of a multipart enemy.
    if (this.lockedTargetPos === null) return null;
    return this.targetResolver.resolvePrimaryTarget(this.model.enemyCamp, this.lockedTargetPos)?.pos ?? null;
  }

  public setLockedTarget(pos: number | null): void {
    if (pos === null) {
      this.lockedTargetPos = null;
      return;
    }
    const enemy = this.model.enemyCamp.getUnitByPos(pos);
    if (enemy && enemy.isAlive()) {
      this.lockedTargetPos = enemy.pos;
    }
  }

  public isFinished(): boolean {
    return this.battleFinished;
  }

  public getBattleState(): {
    waveIndex: number;
    totalWaves: number;
    totalTurn: number;
    activeSide: CampSide;
    battleFinished: boolean;
    result: 'ONGOING' | 'SUCCESSFUL' | 'FAILED';
    finishType: FinishType;
    failedType: FailedType | null;
    playerChargeCount: number;
    enemyChargeCount: number;
    continueNum: number;
    lockedTargetPos: number | null;
    hand: DiscCard[];
    selectedCommands: PlayerActionCommand[];
  } {
    return {
      waveIndex: this.model.currentWaveIndex,
      totalWaves: this.model.waves.length,
      totalTurn: this.model.totalTurn,
      activeSide: this.activeSide,
      battleFinished: this.battleFinished,
      result: this.result,
      finishType: this.finishType,
      failedType: this.failedType,
      playerChargeCount: this.model.playerCamp.chargeCount,
      enemyChargeCount: this.model.enemyCamp.chargeCount,
      continueNum: this.model.continueNum,
      lockedTargetPos: this.getLockedTargetPos(),
      hand: this.getHand(),
      selectedCommands: this.getSelectedCommands(),
    };
  }

  // -------------------------------------------------------------------------
  // Interactive Player Command Selection & Mid-Selection Skill Interrupt
  // -------------------------------------------------------------------------

  /** A ready skill can still have no valid ally to cleanse or revive. */
  public canCastActiveSkill(casterPos: number, skillIndex: number, targetPos?: number): boolean {
    return this.planActiveSkill(casterPos, skillIndex, targetPos) !== null;
  }

  private planActiveSkill(casterPos: number, skillIndex: number, targetPos?: number) {
    if (this.battleFinished) return null;
    const camp = this.model.playerCamp;
    const caster = camp.getUnitByPos(casterPos)?.getBody();
    if (!caster?.canCastActiveSkill(skillIndex)) return null;
    const skill = caster.getActiveMemorias()[skillIndex];
    if (!skill) return null;

    // Skills with other effects (e.g. cleanse + attack buff) remain usable.
    if (!skill.arts.length || !skill.arts.every((art) =>
      art.code === SkillCode.RESURRECT ||
      (art.code === SkillCode.REVOKE && isFriendlyArtCode(art.code, art))
    )) return { caster, skill, targetPos };

    // A locked enemy slot is unrelated to an ally slot. Keep UI queries deterministic,
    // without sampling the battle RNG or modifying either the lock or the ticket queue.
    const anchors = targetPos === undefined ? camp.getBodyUnits() : [camp.getUnitByPos(targetPos)];
    for (const anchor of anchors) {
      if (!anchor) continue;
      for (const art of skill.arts) {
        const revive = art.code === SkillCode.RESURRECT;
        if (revive ? anchor.isAlive() : !anchor.isAlive()) continue;
        const targets = art.target === ArtTarget.RANDOM
          ? [anchor]
          : this.targetResolver.resolveArtTargets(caster, art, anchor.pos, null, null);
        if (targets.some((u) => revive ? !u.isAlive() : u.artActs.some((act) => this.artSystem.canRevoke(act, art)))) {
          return { caster, skill, targetPos: anchor.pos };
        }
      }
    }
    return null;
  }

  /**
   * Casts an active memoria skill immediately using pushQueue()/popQueue() so any 0..2
   * already-selected discs remain preserved unless the skill executes a DRAW redraw.
   */
  public castActiveSkill(
    casterPos: number,
    skillIndex: number,
    targetPos?: number
  ): BattleTicketRecord[] {
    const plan = this.planActiveSkill(casterPos, skillIndex, targetPos);
    if (!plan) return [];
    const { caster, skill } = plan;

    // Suspend existing 0..2 selected command tickets on the backup stack!
    this.ticketManager.pushQueue();
    this.drewNewHandFlag = false;

    skill.cooldown = skill.cost > 0 ? skill.cost : 1;
    this.model.stats.skillNum += 1;
    if (this.currentGroupTurnLog) {
      this.currentGroupTurnLog.skillNum += 1;
    }

    const skillTicket = this.ticketManager.createTicket({
      ticketType: TicketType.SKILL,
      category: TicketCategory.SKILL,
      flags: 0,
      actor: caster,
      targetPos: plan.targetPos ?? this.getLockedTargetPos(),
      artUnit: skill,
    });
    this.ticketManager.enqueue(skillTicket);
    const records = this.ticketManager.analyze((t) => this.executeTicket(t));

    if (this.drewNewHandFlag) {
      // Hand changed -> discard stale selected discs & backup queue
      this.selectedCommands = [];
      this.ticketManager.clearBackupQueue();
    }
    // Restore suspended command queue losslessly (empty if DRAW cleared it)
    this.ticketManager.popQueue();

    this.checkBossHpRateGimmick();
    if (this.model.playerCamp.isAllDead()) {
      this.markGameOver();
    } else if (this.model.enemyCamp.isAllDead()) {
      this.handleWaveCleared();
    }

    return records;
  }

  public selectDisc(discId: number, targetPos?: number): boolean {
    return this.addDiscCommand(discId, undefined, targetPos);
  }

  public connectDisc(
    discId: number,
    donorPos: number,
    targetPos?: number,
    receiverPos?: number
  ): boolean {
    return this.addDiscCommand(discId, donorPos, targetPos, receiverPos);
  }

  /**
   * Official Magia Record Connect rule: drag the full-CP donor's own disc onto any living
   * actionable teammate (`receiverPos`). The receiver does NOT need an unselected disc in hand;
   * the donor's dragged disc type is executed by the receiver with the donor's Connect skill.
   */
  public connectDonorDisc(
    donorDiscId: number,
    receiverPos: number,
    targetPos?: number
  ): boolean {
    const hand = this.playerDiscPool.getHand();
    const disc = hand.find((d) => d.discId === donorDiscId);
    if (!disc) return false;
    const donor = this.model.playerCamp.getUnitById(disc.ownerUniqueId)?.getBody() ?? null;
    if (!donor || !donor.canConnect()) return false;
    return this.addDiscCommand(donorDiscId, donor.pos, targetPos, receiverPos);
  }

  private addDiscCommand(
    discId: number,
    donorPos?: number,
    targetPos?: number,
    receiverPos?: number
  ): boolean {
    if (this.battleFinished || this.selectedCommands.length >= 3) return false;
    const hand = this.playerDiscPool.getHand();
    const disc = hand.find((d) => d.discId === discId);
    if (!disc) return false;
    // Prevent selecting the same discId twice
    if (this.selectedCommands.some((c) => c.kind === 'DISC' && c.discId === discId)) {
      return false;
    }
    const discOwner = this.model.playerCamp.getUnitById(disc.ownerUniqueId)?.getBody() ?? null;
    if (!discOwner) return false;

    let actorUnit: BattleUnit = discOwner;
    let donorUnit: BattleUnit | null = null;
    let resolvedReceiverPos: number | undefined;

    if (donorPos !== undefined) {
      const candidate = this.model.playerCamp.getUnitByPos(donorPos)?.getBody() ?? null;
      if (!candidate || !candidate.canConnect()) {
        return false;
      }
      if (this.selectedCommands.some((c) => c.kind === 'DISC' && c.connectDonorPos === candidate.pos)) {
        return false;
      }
      if (receiverPos !== undefined) {
        const receiver = this.model.playerCamp.getUnitByPos(receiverPos)?.getBody() ?? null;
        if (!receiver || !receiver.isAlive() || !receiver.isEnabledArt() || receiver.uniqueId === candidate.uniqueId) {
          return false;
        }
        actorUnit = receiver;
        donorUnit = candidate;
        resolvedReceiverPos = receiver.pos;
      } else {
        if (candidate.uniqueId === discOwner.uniqueId || !discOwner.isEnabledArt()) {
          return false;
        }
        actorUnit = discOwner;
        donorUnit = candidate;
      }
    } else if (!discOwner.isEnabledArt()) {
      return false;
    }

    const cmd: PlayerActionCommand = {
      kind: 'DISC',
      discId,
      targetPos: targetPos ?? this.getLockedTargetPos() ?? undefined,
      connectDonorPos: donorUnit ? donorUnit.pos : undefined,
      connectReceiverPos: resolvedReceiverPos,
    };
    const slotIndex = this.selectedCommands.length;
    this.selectedCommands.push(cmd);

    const ticket = this.ticketManager.createTicket({
      ticketType: TicketType.ATTACK,
      category: TicketCategory.ATTACK,
      flags: TicketFlag.IS_COMMAND_ENTRY,
      actor: actorUnit,
      targetPos: cmd.targetPos ?? this.getLockedTargetPos(),
      discType: disc.discType,
      discId: disc.discId,
      connectDonor: donorUnit,
    });
    this.ticketManager.enqueue(ticket);
    this.plugins.emit('onDiskSelected', { disc, slotIndex });
    return true;
  }

  public selectMagia(casterPos: number, targetPos?: number): boolean {
    return this.addMagiaOrDoppelCommand(casterPos, false, targetPos);
  }

  public selectDoppel(casterPos: number, targetPos?: number): boolean {
    return this.addMagiaOrDoppelCommand(casterPos, true, targetPos);
  }

  private addMagiaOrDoppelCommand(
    casterPos: number,
    isDoppel: boolean,
    targetPos?: number
  ): boolean {
    if (this.battleFinished || this.selectedCommands.length >= 3) return false;
    const caster = this.model.playerCamp.getUnitByPos(casterPos)?.getBody();
    if (!caster) return false;
    if (isDoppel) {
      if (!caster.canCastDoppel(this.model.consumeDoppelMp)) return false;
    } else {
      if (!caster.canCastMagia()) return false;
    }
    // Same unit cannot cast Magia/Doppel twice in one turn
    if (
      this.selectedCommands.some(
        (c) => (c.kind === 'MAGIA' || c.kind === 'DOPPEL') && c.casterPos === caster.pos
      )
    ) {
      return false;
    }

    const cmd: PlayerActionCommand = {
      kind: isDoppel ? 'DOPPEL' : 'MAGIA',
      casterPos: caster.pos,
      targetPos: targetPos ?? this.getLockedTargetPos() ?? undefined,
    };
    this.selectedCommands.push(cmd);

    const ticket = this.ticketManager.createTicket({
      ticketType: isDoppel ? TicketType.DOPPEL : TicketType.MAGIA,
      category: isDoppel ? TicketCategory.DOPPEL : TicketCategory.MAGIA,
      flags: TicketFlag.IS_COMMAND_ENTRY,
      actor: caster,
      targetPos: cmd.targetPos ?? this.getLockedTargetPos(),
      artUnit: isDoppel ? caster.doppelSkill : caster.magiaSkill,
    });
    this.ticketManager.enqueue(ticket);
    return true;
  }

  public cancelDisc(slotIndex?: number): boolean {
    if (this.selectedCommands.length === 0) return false;
    const idx = slotIndex === undefined ? this.selectedCommands.length - 1 : slotIndex;
    if (idx < 0 || idx >= this.selectedCommands.length) return false;
    this.selectedCommands.splice(idx, 1);
    this.ticketManager.removeAt(idx);
    return true;
  }

  public clearSelectedCommands(): void {
    this.selectedCommands = [];
    this.ticketManager.clearQueue();
  }

  // -------------------------------------------------------------------------
  // Turn Execution (Commit Player Turn -> Enemy Turn -> Wave / End Checks)
  // -------------------------------------------------------------------------
  public commitPlayerActions(): TurnExecutionReport[] {
    if (this.battleFinished) return [];

    const reports: TurnExecutionReport[] = [];
    const startWaveIndex = this.model.currentWaveIndex;
    this.model.totalTurn += 1;
    this.model.clearTime += 15;
    this.activeSide = CampSide.PLAYER;

    if (this.model.isGroupBattle()) {
      this.currentGroupTurnLog = {
        totalDamage: 0,
        skillNum: this.currentGroupTurnLog?.skillNum ?? 0,
        charaList: [],
      };
    }

    this.plugins.emit('onTurnStart', {
      waveIndex: startWaveIndex,
      turn: this.model.totalTurn,
      side: CampSide.PLAYER,
    });

    // 1. Resolve player combo & execute queued player command tickets
    const queued = this.ticketManager.getQueue();
    const combo = this.applyTurnCombo(this.model.playerCamp, queued);
    const playerTickets = this.ticketManager.analyze((t) => this.executeTicket(t));
    this.resetCampChainRates(this.model.playerCamp);
    this.selectedCommands = [];

    const playerStories = this.checkBossHpRateGimmick();

    // 2. Player Turn End (CD -1, Auto-Heal, DOT, Player-cast ArtAct countdown)
    const playerTurnEndTickets = this.runTurnEnd(CampSide.PLAYER);
    this.plugins.emit('onTurnEnd', {
      waveIndex: startWaveIndex,
      turn: this.model.totalTurn,
      side: CampSide.PLAYER,
    });

    let waveCleared = false;
    if (this.model.playerCamp.isAllDead()) {
      this.markGameOver();
    } else if (this.model.enemyCamp.isAllDead()) {
      waveCleared = true;
      this.handleWaveCleared();
    }

    reports.push({
      waveIndex: startWaveIndex,
      turn: this.model.totalTurn,
      side: CampSide.PLAYER,
      combo,
      tickets: playerTickets,
      turnEndTickets: playerTurnEndTickets,
      triggeredStories: playerStories,
      waveCleared,
      battleFinished: this.battleFinished,
      result: this.result,
      failedType: this.failedType,
    });

    // If battle finished or wave cleared on player turn, enemy does NOT act this turn
    if (this.battleFinished || waveCleared) {
      this.flushGroupTurnLog();
      return reports;
    }

    // 3. Execute Enemy Turn
    const enemyReport = this.executeEnemyTurn();
    reports.push(enemyReport);
    this.flushGroupTurnLog();

    return reports;
  }

  private executeEnemyTurn(): TurnExecutionReport {
    const waveIndex = this.model.currentWaveIndex;
    this.activeSide = CampSide.ENEMY;
    this.plugins.emit('onTurnStart', {
      waveIndex,
      turn: this.model.totalTurn,
      side: CampSide.ENEMY,
    });

    let combo: ComboSummary = {
      sameColor: 'NONE',
      isPuella: false,
      puellaUnitUniqueId: null,
      chargeAdded: 0,
    };
    const enemyTickets: BattleTicketRecord[] = [];

    if (this.model.isArena()) {
      // Mirrors Arena enemy uses PvP AI + DiscPool
      this.enemyDiscPool.dealTurnHand(this.model.enemyCamp, this.prng);
      const plan = planPvpTurn(this.model, CampSide.ENEMY, this.enemyDiscPool, this.prng);
      for (const sk of plan.skills) {
        if (!sk.caster.canCastActiveSkill(sk.skillIndex)) continue;
        sk.skill.cooldown = sk.skill.cost > 0 ? sk.skill.cost : 1;
        this.ticketManager.clearQueue();
        this.ticketManager.enqueue(
          this.ticketManager.createTicket({
            ticketType: TicketType.SKILL,
            category: TicketCategory.SKILL,
            actor: sk.caster,
            targetPos: sk.targetPos,
            artUnit: sk.skill,
          })
        );
        enemyTickets.push(...this.ticketManager.analyze((t) => this.executeTicket(t)));
        if (this.model.playerCamp.isAllDead() || this.model.enemyCamp.isAllDead()) break;
      }

      if (!this.model.playerCamp.isAllDead() && !this.model.enemyCamp.isAllDead()) {
        this.ticketManager.clearQueue();
        const hand = this.enemyDiscPool.getHand();
        for (const cmd of plan.commands) {
          if (cmd.kind === 'DISC') {
            const disc = hand.find((d) => d.discId === cmd.discId);
            if (!disc) continue;
            const owner = this.model.enemyCamp.getUnitById(disc.ownerUniqueId);
            if (!owner || !owner.isEnabledArt()) continue;
            const donor =
              cmd.connectDonorPos !== undefined
                ? this.model.enemyCamp.getUnitByPos(cmd.connectDonorPos)?.getBody() ?? null
                : null;
            this.ticketManager.enqueue(
              this.ticketManager.createTicket({
                ticketType: TicketType.ATTACK,
                category: TicketCategory.ATTACK,
                flags: TicketFlag.IS_COMMAND_ENTRY,
                actor: owner,
                targetPos: cmd.targetPos ?? null,
                discType: disc.discType,
                discId: disc.discId,
                connectDonor: donor,
              })
            );
          } else {
            const caster = this.model.enemyCamp.getUnitByPos(cmd.casterPos)?.getBody();
            if (!caster) continue;
            const isDoppel = cmd.kind === 'DOPPEL';
            this.ticketManager.enqueue(
              this.ticketManager.createTicket({
                ticketType: isDoppel ? TicketType.DOPPEL : TicketType.MAGIA,
                category: isDoppel ? TicketCategory.DOPPEL : TicketCategory.MAGIA,
                flags: TicketFlag.IS_COMMAND_ENTRY,
                actor: caster,
                targetPos: cmd.targetPos ?? null,
                artUnit: isDoppel ? caster.doppelSkill : caster.magiaSkill,
              })
            );
          }
        }
        combo = this.applyTurnCombo(this.model.enemyCamp, this.ticketManager.getQueue());
        enemyTickets.push(...this.ticketManager.analyze((t) => this.executeTicket(t)));
        this.resetCampChainRates(this.model.enemyCamp);
      }
    } else {
      // Standard Quest Enemy AI (max 3 actions, aiCommand support)
      const plan = planEnemyTurn(this.model, this.prng, this.model.totalTurn);
      for (const sk of plan.skills) {
        if (!sk.caster.canCastActiveSkill(sk.skillIndex)) continue;
        sk.skill.cooldown = sk.skill.cost > 0 ? sk.skill.cost : 1;
        this.ticketManager.clearQueue();
        this.ticketManager.enqueue(
          this.ticketManager.createTicket({
            ticketType: TicketType.SKILL,
            category: TicketCategory.SKILL,
            actor: sk.caster,
            targetPos: sk.targetPos,
            artUnit: sk.skill,
          })
        );
        enemyTickets.push(...this.ticketManager.analyze((t) => this.executeTicket(t)));
        if (this.model.playerCamp.isAllDead() || this.model.enemyCamp.isAllDead()) break;
      }

      if (!this.model.playerCamp.isAllDead() && !this.model.enemyCamp.isAllDead()) {
        this.ticketManager.clearQueue();
        for (const act of plan.actions) {
          if (act.kind === 'ATTACK') {
            this.ticketManager.enqueue(
              this.ticketManager.createTicket({
                ticketType: TicketType.ATTACK,
                category: TicketCategory.ATTACK,
                flags: TicketFlag.IS_COMMAND_ENTRY,
                actor: act.caster,
                targetPos: act.targetPos,
                discType: act.discType,
              })
            );
          } else {
            const isDoppel = act.kind === 'DOPPEL';
            this.ticketManager.enqueue(
              this.ticketManager.createTicket({
                ticketType: isDoppel ? TicketType.DOPPEL : TicketType.MAGIA,
                category: isDoppel ? TicketCategory.DOPPEL : TicketCategory.MAGIA,
                flags: TicketFlag.IS_COMMAND_ENTRY,
                actor: act.caster,
                targetPos: act.targetPos,
                artUnit: isDoppel ? act.caster.doppelSkill : act.caster.magiaSkill,
              })
            );
          }
        }
        this.currentTurnCombo = {
          sameColor: 'NONE',
          isPuella: false,
          puellaUnitUniqueId: null,
          chargeAdded: 0,
        };
        enemyTickets.push(...this.ticketManager.analyze((t) => this.executeTicket(t)));
      }
    }

    const stories = this.checkBossHpRateGimmick();
    const turnEndTickets = this.runTurnEnd(CampSide.ENEMY);
    this.plugins.emit('onTurnEnd', {
      waveIndex,
      turn: this.model.totalTurn,
      side: CampSide.ENEMY,
    });

    let waveCleared = false;
    if (this.model.playerCamp.isAllDead()) {
      this.markGameOver();
    } else if (this.model.enemyCamp.isAllDead()) {
      waveCleared = true;
      this.handleWaveCleared();
    } else if (this.model.limitTurn > 0 && this.model.totalTurn >= this.model.limitTurn) {
      this.battleFinished = true;
      if (this.survivalVictoryOnLimitTurn) {
        this.result = 'SUCCESSFUL';
        this.finishType = FinishType.UNKNOWN;
        this.failedType = null;
      } else {
        this.markGameOver();
      }
    } else {
      // Prepare next player turn
      this.activeSide = CampSide.PLAYER;
      this.playerDiscPool.dealTurnHand(this.model.playerCamp, this.prng);
    }

    return {
      waveIndex,
      turn: this.model.totalTurn,
      side: CampSide.ENEMY,
      combo,
      tickets: enemyTickets,
      turnEndTickets,
      triggeredStories: stories,
      waveCleared,
      battleFinished: this.battleFinished,
      result: this.result,
      failedType: this.failedType,
    };
  }

  /**
   * Auto-plays a single full turn using PvP AI for player skills & 3 commands.
   * Optional `autoOpts` aligns with official Android Auto Settings (`qb_auto_settings`):
   * `useMagia`, `useSkill`, `useConnect` (all default `true`).
   */
  public stepAutoTurn(autoOpts?: AutoTurnOptions): TurnExecutionReport[] {
    if (this.battleFinished) return [];
    const waveIndex = this.model.currentWaveIndex;
    const skills = this.prepareAutoTurn(autoOpts);
    if (this.battleFinished || this.model.currentWaveIndex !== waveIndex) {
      return [{
        waveIndex,
        turn: this.model.totalTurn,
        side: CampSide.PLAYER,
        combo: { sameColor: 'NONE', isPuella: false, puellaUnitUniqueId: null, chargeAdded: 0 },
        tickets: skills,
        triggeredStories: [],
        turnEndTickets: [],
        waveCleared: this.model.currentWaveIndex !== waveIndex || this.model.enemyCamp.isAllDead(),
        battleFinished: this.battleFinished,
        result: this.result,
        failedType: this.failedType,
      }];
    }
    const reports = this.commitPlayerActions();
    if (skills.length && reports[0]) reports[0].tickets.unshift(...skills);
    return reports;
  }

  /**
   * Resolve Auto skills and queue the chosen discs without advancing the turn.
   * Interactive clients play the returned tickets, read the post-DRAW hand,
   * then commit unless a skill already ended this wave.
   */
  public prepareAutoTurn(autoOpts?: AutoTurnOptions): BattleTicketRecord[] {
    if (this.battleFinished) return [];
    this.clearSelectedCommands();
    const waveIndex = this.model.currentWaveIndex;
    const skills: BattleTicketRecord[] = [];
    let redrawn = false;

    const useMagia = autoOpts?.useMagia !== false;
    const useSkill = autoOpts?.useSkill !== false;
    const useConnect = autoOpts?.useConnect !== false;

    // Ensure hand is dealt if actionable players exist
    if (this.playerDiscPool.getHand().length === 0 && this.model.playerCamp.getActionableBodies().length > 0) {
      this.playerDiscPool.dealTurnHand(this.model.playerCamp, this.prng);
    }

    if (this.model.isGroupBattle() && !this.currentGroupTurnLog) {
      this.currentGroupTurnLog = { totalDamage: 0, skillNum: 0, charaList: [] };
    }

    const plan = planPvpTurn(this.model, CampSide.PLAYER, this.playerDiscPool, this.prng);

    // 1. Cast planned active skills when enabled (if battle ends mid-skill, return immediately)
    if (useSkill) {
      for (const sk of plan.skills) {
        const friendly = sk.skill.arts.every((art) => isFriendlyArtCode(art.code, art));
        const records = this.castActiveSkill(sk.caster.pos, sk.skillIndex, friendly ? undefined : sk.targetPos ?? undefined);
        skills.push(...records);
        if (this.battleFinished || this.model.currentWaveIndex !== waveIndex) return skills;
        if (records.length && this.drewNewHandFlag) redrawn = true;
      }
    }

    // A later non-DRAW skill resets drewNewHandFlag for its own cast only.
    const finalCommands = redrawn
      ? planPvpTurn(this.model, CampSide.PLAYER, this.playerDiscPool, this.prng).commands
      : plan.commands;

    for (const cmd of finalCommands) {
      if (this.selectedCommands.length >= 3) break;
      if (cmd.kind === 'DISC') {
        if (useConnect && cmd.connectDonorPos !== undefined) {
          this.connectDisc(cmd.discId, cmd.connectDonorPos, cmd.targetPos);
        } else {
          this.selectDisc(cmd.discId, cmd.targetPos);
        }
      } else if (useMagia && cmd.kind === 'MAGIA') {
        this.selectMagia(cmd.casterPos, cmd.targetPos);
      } else if (useMagia && cmd.kind === 'DOPPEL') {
        this.selectDoppel(cmd.casterPos, cmd.targetPos);
      }
    }

    // Backfill remaining slots with regular hand discs if Magia/Doppel was suppressed
    if (this.selectedCommands.length < 3) {
      for (const d of this.playerDiscPool.getHand()) {
        if (this.selectedCommands.length >= 3) break;
        if (this.selectedCommands.some((c) => c.kind === 'DISC' && c.discId === d.discId)) continue;
        this.selectDisc(d.discId, this.getLockedTargetPos() ?? undefined);
      }
    }

    return skills;
  }

  /**
   * Runs auto-battle to completion (victory, gameover, or maxTurns safety cutoff).
   */
  public runAutoBattle(maxTurns = 200): BattleResultPayload {
    let safety = 0;
    while (!this.battleFinished && safety < maxTurns) {
      this.stepAutoTurn();
      safety += 1;
    }
    if (!this.battleFinished) {
      if (this.survivalVictoryOnLimitTurn && !this.model.playerCamp.isAllDead()) {
        this.battleFinished = true;
        this.result = 'SUCCESSFUL';
      } else {
        this.retire();
      }
    }
    return this.getResultPayload();
  }

  // -------------------------------------------------------------------------
  // Retire & Paid Continue
  // -------------------------------------------------------------------------
  public retire(): BattleResultPayload {
    this.battleFinished = true;
    this.result = 'FAILED';
    this.failedType = FailedType.RETIRE;
    this.finishType = FinishType.UNKNOWN;
    return this.getResultPayload();
  }

  /**
   * Applies a paid continue after /magica/api/money/process succeeds.
   * Restores all player units to full HP & restores one-time passives (Guts/Survive/Ignore)!
   */
  public applyPaidContinue(): void {
    this.model.continueNum += 1;
    this.battleFinished = false;
    this.result = 'ONGOING';
    this.failedType = null;
    this.activeSide = CampSide.PLAYER;

    for (const unit of this.model.playerCamp.getBodyUnits()) {
      unit.revive(unit.maxHp, true);
      this.model.applyAllMatchingFieldsToUnit(unit);
    }

    this.selectedCommands = [];
    this.ticketManager.clearQueue();
    this.ticketManager.clearBackupQueue();
    this.playerDiscPool.dealTurnHand(this.model.playerCamp, this.prng);
  }

  // -------------------------------------------------------------------------
  // Internal Combo, Ticket Execution & Turn-End Logic
  // -------------------------------------------------------------------------
  private applyTurnCombo(camp: BattleCamp, queued: QueuedTicket[]): ComboSummary {
    const cmdTickets = queued.filter((t) => (t.flags & TicketFlag.IS_COMMAND_ENTRY) !== 0);
    let sameColor: ComboSummary['sameColor'] = 'NONE';
    let isPuella = false;
    let puellaUnit: BattleUnit | null = null;
    let chargeAdded = 0;

    if (cmdTickets.length === 3 && cmdTickets.every((t) => t.ticketType === TicketType.ATTACK)) {
      const allAccele = cmdTickets.every((t) => t.discType === DiscType.ACCELE);
      const allBlast = cmdTickets.every((t) => isBlastDisc(t.discType));
      const allCharge = cmdTickets.every((t) => t.discType === DiscType.CHARGE);

      if (allAccele) {
        sameColor = 'ACCELE';
        if (camp.side === CampSide.PLAYER) this.model.stats.comboAcceleNum += 1;
        // Accele Combo grants +200 MP DIRECTLY (unscaled by MP_GAIN) to all living allies
        for (const u of camp.getLivingBodies()) {
          u.addMp(ACCELE_COMBO_PARTY_MP, this.model.limitMp);
        }
      } else if (allBlast) {
        sameColor = 'BLAST';
        if (camp.side === CampSide.PLAYER) this.model.stats.comboBlastNum += 1;
      } else if (allCharge) {
        sameColor = 'CHARGE';
        if (camp.side === CampSide.PLAYER) this.model.stats.comboChargeNum += 1;
        // Charge Combo: +2 + sum(trunc(C_COMBO_PLUS / 1000)) deduplicated by unit
        let extra = 0;
        const seenUnits = new Set<number>();
        for (const t of cmdTickets) {
          const u = t.actor.getBody();
          if (seenUnits.has(u.uniqueId)) continue;
          seenUnits.add(u.uniqueId);
          const raw = getEffectParamTotalValue(
            u,
            SkillCode.CONDITION_GOOD,
            ConditionKind.GOOD,
            ConditionGoodId.C_COMBO_PLUS,
            this.prng
          );
          extra += Math.trunc(raw / 1000);
        }
        chargeAdded = 2 + extra;
        camp.chargeCount = clampInt(camp.chargeCount + chargeAdded, 0, MAX_CHARGE_COUNT);
        if (camp.side === CampSide.PLAYER) {
          this.model.stats.chargeNum += chargeAdded;
          this.model.stats.chargeMax = Math.max(this.model.stats.chargeMax, camp.chargeCount);
        }
      }

      // Puella Combo (Connect-compatible per M4_BATTLE_ENGINE_REVERSE_SPEC §3.5):
      // Triggers if there exists at least one unit X present in {actor, connectDonor}
      // for all 3 command discs.
      const participantSets = cmdTickets.map((t) => {
        const s = new Set<number>([t.actor.uniqueId]);
        if (t.connectDonor) s.add(t.connectDonor.uniqueId);
        return s;
      });
      let puellaUid: number | null = null;
      for (const uid of participantSets[0]) {
        if (participantSets[1].has(uid) && participantSets[2].has(uid)) {
          puellaUid = uid;
          break;
        }
      }
      if (puellaUid !== null) {
        isPuella = true;
        puellaUnit = camp.getUnitById(puellaUid)?.getBody() ?? cmdTickets[0].actor.getBody();
        puellaUnit.puellaMark = 2;
        if (camp.side === CampSide.PLAYER) {
          this.model.stats.chainNum += 1;
        }
      }
    }

    const summary: ComboSummary = {
      sameColor,
      isPuella,
      puellaUnitUniqueId: puellaUnit ? puellaUnit.uniqueId : null,
      chargeAdded,
    };
    this.currentTurnCombo = summary;
    return summary;
  }

  private resetCampChainRates(camp: BattleCamp): void {
    for (const u of camp.getBodyUnits()) {
      u.discChainPowerRate = 1.0;
    }
  }

  private executeTicket(ticket: QueuedTicket): TicketExecutionOutcome | null {
    const beforeSnapshots = this.model.getAllShadowSnapshots();
    const actor = ticket.actor.getBody();
    const actorMpBefore = actor.mp;

    const actionResult: BattleActionResult = {
      actorUniqueId: actor.uniqueId,
      actorPos: actor.pos,
      actorSide: actor.side,
      targetUniqueId: null,
      targetPos: ticket.targetPos,
      connectDonorUniqueId: ticket.connectDonor ? ticket.connectDonor.uniqueId : null,
      discType: ticket.discType,
      discId: ticket.discId,
      entryId: ticket.entryId,
      attackVoice: ticket.attackVoice,
      magiaComboCount: ticket.magiaComboCount,
      chargeCountAfter: this.model.getCamp(actor.side).chargeCount,
      chargeReleased: 0,
      chargeKept: false,
      actorMpBefore,
      actorMpAfter: actor.mp,
      provokeUnitUniqueId: null,
      protectUnitUniqueId: null,
      protectedUnitUniqueId: null,
      results: [],
      deadBuffResults: [],
      deadDebuffResults: [],
      indicateArts: [],
      statusSnapshots: [],
    };

    let counterTicket: QueuedTicket | null = null;
    let pursueTicket: QueuedTicket | null = null;

    if (
      ticket.ticketType === TicketType.ATTACK ||
      ticket.ticketType === TicketType.ATTACK_COUNTER ||
      ticket.ticketType === TicketType.ATTACK_PURSUE
    ) {
      const outcome = this.executeAttackTicket(ticket, actionResult);
      counterTicket = outcome.counterTicket;
      pursueTicket = outcome.pursueTicket;
    } else if (ticket.ticketType === TicketType.CONNECT) {
      this.executeConnectTicket(ticket, actionResult);
    } else if (ticket.ticketType === TicketType.MAGIA || ticket.ticketType === TicketType.DOPPEL) {
      this.executeMagiaOrDoppelTicket(ticket, actionResult);
    } else if (ticket.ticketType === TicketType.SKILL) {
      this.executeSkillTicket(ticket, actionResult);
    }

    actionResult.actorMpAfter = actor.mp;
    actionResult.chargeCountAfter = this.model.getCamp(actor.side).chargeCount;
    const afterSnapshots = this.model.getAllShadowSnapshots();

    const record: BattleTicketRecord = {
      ticketId: ticket.ticketId,
      ticketType: ticket.ticketType,
      category: ticket.category,
      flags: ticket.flags,
      artUnitId: ticket.artUnit ? ticket.artUnit.id : null,
      artUnitName: ticket.artUnit ? ticket.artUnit.name : null,
      actionResult,
      beforeSnapshots,
      afterSnapshots,
    };

    return { record, counterTicket, pursueTicket };
  }

  private addIndicateArt(
    actionResult: BattleActionResult,
    rec: {
      indicateType: number;
      unitUniqueId: number;
      artUnitId: number;
      artUnitName: string;
      artUnitIcon: number;
    }
  ): void {
    if (!rec.artUnitName) return;
    const dup = actionResult.indicateArts.some(
      (x) =>
        x.indicateType === rec.indicateType &&
        x.unitUniqueId === rec.unitUniqueId &&
        x.artUnitId === rec.artUnitId &&
        x.artUnitName === rec.artUnitName
    );
    if (!dup) {
      actionResult.indicateArts.push(rec);
    }
  }

  private executeAttackTicket(
    ticket: QueuedTicket,
    actionResult: BattleActionResult
  ): { counterTicket: QueuedTicket | null; pursueTicket: QueuedTicket | null } {
    const pushIndicate = (rec: {
      indicateType: number;
      unitUniqueId: number;
      artUnitId: number;
      artUnitName: string;
      artUnitIcon: number;
    }) => this.addIndicateArt(actionResult, rec);

    const actor = ticket.actor.getBody();
    const camp = this.model.getCamp(actor.side);
    const isCounterOrPursue =
      ticket.ticketType === TicketType.ATTACK_COUNTER ||
      ticket.ticketType === TicketType.ATTACK_PURSUE;
    const isCommandAttack =
      ticket.ticketType === TicketType.ATTACK && (ticket.flags & TicketFlag.IS_COMMAND_ENTRY) !== 0;

    if (isCommandAttack) {
      actor.addCp(1);
      if (
        ticket.entryId === 0 &&
        (this.currentTurnCombo.isPuella || this.currentTurnCombo.sameColor !== 'NONE')
      ) {
        const comboLabel = this.currentTurnCombo.isPuella
          ? 'Puella Combo'
          : `${this.currentTurnCombo.sameColor} Combo`;
        pushIndicate({
          indicateType: 10,
          unitUniqueId: actor.uniqueId,
          artUnitId: 0,
          artUnitName: comboLabel,
          artUnitIcon: 0,
        });
      }
      // Surface up to 2 active offensive passive memorias on first command attack (read-only, zero RNG)
      let passiveShown = 0;
      for (const mem of actor.getPassiveMemorias()) {
        if (!mem.enabled || !mem.name) continue;
        const hasOffensive = mem.arts.some(
          (a) =>
            a.code === SkillCode.BUFF ||
            a.code === SkillCode.CONDITION_GOOD ||
            a.code === SkillCode.ENCHANT
        );
        if (hasOffensive) {
          pushIndicate({
            indicateType: 1,
            unitUniqueId: actor.uniqueId,
            artUnitId: mem.id,
            artUnitName: mem.name,
            artUnitIcon: mem.icon,
          });
          passiveShown += 1;
          if (passiveShown >= 2) break;
        }
      }
      if (actor.side === CampSide.PLAYER) {
        if (ticket.discType === DiscType.ACCELE) this.model.stats.diskAcceleNum += 1;
        else if (isBlastDisc(ticket.discType)) this.model.stats.diskBlastNum += 1;
        else if (ticket.discType === DiscType.CHARGE) this.model.stats.diskChargeNum += 1;

        if (this.currentGroupTurnLog) {
          this.currentGroupTurnLog.charaList.push({
            charaId: actor.charId,
            discType: ticket.discType,
          });
        }
      }
    }

    const resolved = this.targetResolver.resolveNormalAttack(
      actor,
      ticket.discType,
      ticket.targetPos,
      isCounterOrPursue,
      pushIndicate
    );
    if (!resolved) {
      return { counterTicket: null, pursueTicket: null };
    }

    actionResult.targetUniqueId = resolved.primaryTarget.getBody().uniqueId;
    actionResult.targetPos = resolved.primaryTarget.pos;
    actionResult.provokeUnitUniqueId = resolved.provokeUnit ? resolved.provokeUnit.uniqueId : null;
    actionResult.protectUnitUniqueId = resolved.protectUnit ? resolved.protectUnit.uniqueId : null;
    actionResult.protectedUnitUniqueId = resolved.protectedUnit ? resolved.protectedUnit.uniqueId : null;

    // Charge accumulation or consumption (only for normal command attacks)
    let consumedChargeCount = 0;
    if (isCommandAttack) {
      if (ticket.discType === DiscType.CHARGE) {
        camp.chargeCount = clampInt(camp.chargeCount + 1, 0, MAX_CHARGE_COUNT);
        if (camp.side === CampSide.PLAYER) {
          this.model.stats.chargeNum += 1;
          this.model.stats.chargeMax = Math.max(this.model.stats.chargeMax, camp.chargeCount);
        }
      } else if (camp.chargeCount > 0) {
        consumedChargeCount = camp.chargeCount;
        actionResult.chargeReleased = consumedChargeCount;
        // Primitive 2: NO_COST_CHARGE (sum rate roll)
        const kept = invokeGoodConditionBySumRate(
          actor,
          ConditionGoodId.NO_COST_CHARGE,
          this.prng
        );
        if (kept) {
          actionResult.chargeKept = true;
          pushIndicate({
            indicateType: 1,
            unitUniqueId: actor.uniqueId,
            artUnitId: 0,
            artUnitName: 'Charge不消耗',
            artUnitIcon: 0,
          });
        } else {
          camp.chargeCount = 0;
        }
      }
    }

    // Build synthetic attack art for Counter / Pursue power scaling
    const attackArt: ParsedArtBase | null =
      isCounterOrPursue && ticket.artUnit && ticket.artUnit.arts[0]
        ? ticket.artUnit.arts[0]
        : null;

    const damagedBodies = new Set<number>();
    const counterCandidates: BattleUnit[] = [];
    let effectiveHitCellCount = 0;

    for (const entry of resolved.hitEntries) {
      const body = entry.bodyUnit;

      if (entry.isMiss) {
        if (!damagedBodies.has(body.uniqueId)) {
          damagedBodies.add(body.uniqueId);
          actionResult.results.push(this.makeMissOrEvadeHit(body, true, false, false));
        }
        continue;
      }

      if (entry.isEvade) {
        if (!damagedBodies.has(body.uniqueId)) {
          damagedBodies.add(body.uniqueId);
          if (body.side === CampSide.PLAYER) {
            this.model.stats.avoidNum += 1;
          }
          actionResult.results.push(this.makeMissOrEvadeHit(body, false, true, false));
        }
        continue;
      }

      if (entry.isProtected) {
        if (!damagedBodies.has(body.uniqueId)) {
          damagedBodies.add(body.uniqueId);
          actionResult.results.push(this.makeMissOrEvadeHit(body, false, false, true));
        }
        continue;
      }

      // Count every struck cell (multi-part Boss counts each cell for MP_PLUS_BLAST!)
      effectiveHitCellCount += 1;

      // Apply HP damage ONCE per unique body
      if (damagedBodies.has(body.uniqueId)) {
        continue;
      }
      damagedBodies.add(body.uniqueId);

      const extraOptions = entry.isProtector ? ResultOption.PROTECT_INVOLVED : 0;
      if (isCommandAttack) {
        actor.discChainPowerRate = getDiscChainPowerRate(
          ticket.discType,
          this.currentTurnCombo.sameColor !== 'NONE',
          this.currentTurnCombo.isPuella,
          this.model.isArena()
        );
      } else {
        actor.discChainPowerRate = 1.0;
      }
      const calcOut = this.damageCalc.executeDamage({
        attacker: actor,
        target: entry.cellUnit,
        discType: ticket.discType,
        entryIndex: Math.max(0, ticket.entryId),
        art: attackArt,
        isMagiaOrDoppel: false,
        isDoppel: false,
        isCounterOrPursue,
        magiaComboCount: 0,
        consumedChargeCount,
        extraOptions,
        onIndicate: pushIndicate,
      });

      if (body.side === CampSide.ENEMY && calcOut.damage > 0 && this.currentGroupTurnLog) {
        this.currentGroupTurnLog.totalDamage += calcOut.damage;
      }

      if (actor.side === CampSide.PLAYER && body.side === CampSide.ENEMY) {
        const ft =
          ticket.ticketType === TicketType.ATTACK_COUNTER
            ? FinishType.COUNTER
            : ticket.ticketType === TicketType.ATTACK_PURSUE
              ? FinishType.PURSUE
              : ticket.discType === DiscType.ACCELE
                ? FinishType.ACCELE
                : ticket.discType === DiscType.CHARGE
                  ? FinishType.CHARGE
                  : FinishType.BLAST;
        this.recordPlayerAttackFinishMeta(actor, ft, calcOut.isFatal);
      }

      actionResult.results.push(calcOut.hitRecord);
      actionResult.deadBuffResults.push(...calcOut.deadBuffResults);
      actionResult.deadDebuffResults.push(...calcOut.deadDebuffResults);
      if (calcOut.deadBuffResults.length > 0) {
        pushIndicate({
          indicateType: 5,
          unitUniqueId: body.uniqueId,
          artUnitId: 0,
          artUnitName: '阵亡时技能',
          artUnitIcon: 0,
        });
      }
      if (calcOut.deadDebuffResults.length > 0) {
        pushIndicate({
          indicateType: 6,
          unitUniqueId: body.uniqueId,
          artUnitId: 0,
          artUnitName: '阵亡时减益',
          artUnitIcon: 0,
        });
      }

      // Defend MP gain + on-damaged passives
      if (body.isAlive()) {
        const defMp = this.damageCalc.applyDefendGainMp(
          body,
          calcOut.alignmentRate > 1.0,
          !isCounterOrPursue
        );
        if (defMp > 0) {
          calcOut.hitRecord.gaugeMp = body.mp;
          calcOut.hitRecord.statusAfter = body.getStatusSnapshot(null);
        }

        // ENCHANT on normal command attack hit
        if (isCommandAttack && (calcOut.damage > 0 || calcOut.isBarrierBlocked)) {
          const enchantHits = this.artSystem.applyEnchantOnNormalHit(actor, body);
          actionResult.results.push(...enchantHits);
        }

        // Counter eligibility: living & enabled, NOT protector (0x2000), and (damage > 0 || barrier 0x8000)
        if (
          isCommandAttack &&
          !entry.isProtector &&
          body.isEnabledArt() &&
          (calcOut.damage > 0 || (calcOut.options & ResultOption.BARRIER_BLOCKED_ZERO) !== 0)
        ) {
          counterCandidates.push(body);
        }
      }
    }

    // Attack MP gain (normal command attack only)
    if (isCommandAttack && actor.isAlive()) {
      this.damageCalc.applyNormalAttackGainMp(
        actor,
        ticket.discType,
        Math.max(0, ticket.entryId),
        ticket.isFirstAccele,
        consumedChargeCount,
        effectiveHitCellCount
      );
    }

    // Counter & Pursue checks (ONLY for normal command attacks, never chained)
    let counterTicket: QueuedTicket | null = null;
    let pursueTicket: QueuedTicket | null = null;

    if (isCommandAttack && !this.model.playerCamp.isAllDead() && !this.model.enemyCamp.isAllDead()) {
      // 1) Counter: best ATK * counterEffect among triggered eligible defenders
      if (actor.isAlive() && counterCandidates.length > 0) {
        let bestCounter: {
          unit: BattleUnit;
          artUnit: ParsedArtUnit;
          artBase: ParsedArtBase;
          score: number;
        } | null = null;

        for (const cand of counterCandidates) {
          if (!cand.isAlive() || !cand.isEnabledArt()) continue;
          const match = invokeArtUnitByBestRateSingle(
            cand,
            SkillCode.CONDITION_GOOD,
            ConditionKind.GOOD,
            ConditionGoodId.COUNTER,
            this.prng
          );
          if (match) {
            const eff = match.artBase.effect > 0 ? match.artBase.effect : 1000;
            const score = cand.getAttackPower() * eff;
            if (!bestCounter || score > bestCounter.score) {
              bestCounter = { unit: cand, artUnit: match.artUnit, artBase: match.artBase, score };
            }
          }
        }

        if (bestCounter) {
          // Check attacker IGNORE + COUNTER (rank compare)
          const igCounter = getArtUnitConditionBestRank(
            actor,
            SkillCode.IGNORE,
            ConditionKind.GOOD,
            ConditionGoodId.COUNTER,
            true,
            this.prng
          );
          if (igCounter && igCounter.artBase.param >= bestCounter.artBase.param) {
            ticket.flags |= TicketFlag.IS_IGNORED_COUNTER;
            pushIndicate({
              indicateType: 7,
              unitUniqueId: bestCounter.unit.uniqueId,
              artUnitId: bestCounter.artUnit.id,
              artUnitName: bestCounter.artUnit.name || '反击',
              artUnitIcon: bestCounter.artUnit.icon,
            });
            pushIndicate({
              indicateType: 8,
              unitUniqueId: actor.uniqueId,
              artUnitId: igCounter.artUnit.id,
              artUnitName: igCounter.artUnit.name || '反击无效',
              artUnitIcon: igCounter.artUnit.icon,
            });
          } else {
            if (bestCounter.unit.side === CampSide.PLAYER) {
              this.model.stats.counterNum += 1;
            }
            pushIndicate({
              indicateType: 7,
              unitUniqueId: bestCounter.unit.uniqueId,
              artUnitId: bestCounter.artUnit.id,
              artUnitName: bestCounter.artUnit.name || '反击',
              artUnitIcon: bestCounter.artUnit.icon,
            });
            const synthArtUnit: ParsedArtUnit = {
              ...bestCounter.artUnit,
              arts: [bestCounter.artBase],
            };
            counterTicket = this.ticketManager.createTicket({
              ticketType: TicketType.ATTACK_COUNTER,
              category: TicketCategory.COUNTER,
              flags: 0,
              actor: bestCounter.unit,
              targetPos: actor.pos,
              discType: DiscType.NONE,
              artUnit: synthArtUnit,
            });
          }
        }
      }

      // 2) Pursue: if primary target body is still alive, other living enabled allies roll PURSUE
      const primaryBody = resolved.primaryTarget.getBody();
      if (primaryBody.isAlive()) {
        let bestPursue: {
          unit: BattleUnit;
          artUnit: ParsedArtUnit;
          artBase: ParsedArtBase;
          score: number;
        } | null = null;

        for (const ally of camp.getActionableBodies()) {
          if (ally.uniqueId === actor.uniqueId) continue;
          const match = invokeArtUnitByBestRateSingle(
            ally,
            SkillCode.CONDITION_GOOD,
            ConditionKind.GOOD,
            ConditionGoodId.PURSUE,
            this.prng
          );
          if (match) {
            const eff = match.artBase.effect > 0 ? match.artBase.effect : 1000;
            const score = ally.getAttackPower() * eff;
            if (!bestPursue || score > bestPursue.score) {
              bestPursue = { unit: ally, artUnit: match.artUnit, artBase: match.artBase, score };
            }
          }
        }

        if (bestPursue) {
          pushIndicate({
            indicateType: 9,
            unitUniqueId: bestPursue.unit.uniqueId,
            artUnitId: bestPursue.artUnit.id,
            artUnitName: bestPursue.artUnit.name || '追击',
            artUnitIcon: bestPursue.artUnit.icon,
          });
          const synthArtUnit: ParsedArtUnit = {
            ...bestPursue.artUnit,
            arts: [bestPursue.artBase],
          };
          pursueTicket = this.ticketManager.createTicket({
            ticketType: TicketType.ATTACK_PURSUE,
            category: TicketCategory.PURSUE,
            flags: 0,
            actor: bestPursue.unit,
            targetPos: primaryBody.pos,
            discType: DiscType.NONE,
            artUnit: synthArtUnit,
          });
        }
      }
    }

    return { counterTicket, pursueTicket };
  }

  private executeConnectTicket(ticket: QueuedTicket, actionResult: BattleActionResult): void {
    const donor = ticket.actor.getBody();
    const receiver = ticket.connectReceiver?.getBody() ?? null;
    if (!ticket.artUnit || !receiver || !receiver.isAlive()) return;

    actionResult.targetUniqueId = receiver.uniqueId;
    actionResult.targetPos = receiver.pos;
    if (donor.side === CampSide.PLAYER) {
      this.model.stats.connectNum += 1;
    }
    this.plugins.emit('onConnect', {
      donorUniqueId: donor.uniqueId,
      receiverUniqueId: receiver.uniqueId,
    });

    let prevTargets: BattleUnit[] | null = null;
    for (const art of ticket.artUnit.arts) {
      const targets = this.targetResolver.resolveArtTargets(
        donor,
        art,
        receiver.pos,
        receiver,
        prevTargets
      );
      prevTargets = targets;
      const hits = this.artSystem.executeNonAttackArt(donor, targets, ticket.artUnit, art);
      actionResult.results.push(...hits);
    }
  }

  private executeMagiaOrDoppelTicket(ticket: QueuedTicket, actionResult: BattleActionResult): void {
    const caster = ticket.actor.getBody();
    const isDoppel = ticket.ticketType === TicketType.DOPPEL;
    const artUnit = ticket.artUnit;
    if (!artUnit) return;

    // Deduct MP
    const mpCost = isDoppel
      ? this.model.consumeDoppelMp > 0
        ? this.model.consumeDoppelMp
        : MAX_MP
      : MIN_MP;
    caster.mp = Math.max(0, caster.mp - mpCost);

    if (caster.side === CampSide.PLAYER) {
      if (isDoppel) this.model.stats.doppelNum += 1;
      else this.model.stats.magiaNum += 1;
    }

    this.plugins.emit('onMagiaCast', {
      casterUniqueId: caster.uniqueId,
      isDoppel,
      artUnitId: artUnit.id,
    });

    let prevTargets: BattleUnit[] | null = null;
    for (const art of artUnit.arts) {
      const targets = this.targetResolver.resolveArtTargets(
        caster,
        art,
        ticket.targetPos,
        null,
        prevTargets
      );
      prevTargets = targets;
      if (targets.length === 0) continue;

      if (art.code === SkillCode.ATTACK) {
        for (const t of targets) {
          if (!t.isAlive()) continue;
          const calcOut = this.damageCalc.executeDamage({
            attacker: caster,
            target: t,
            discType: DiscType.NONE,
            entryIndex: Math.max(0, ticket.entryId),
            art,
            isMagiaOrDoppel: true,
            isDoppel,
            isCounterOrPursue: false,
            magiaComboCount: ticket.magiaComboCount,
            consumedChargeCount: 0,
            onIndicate: (rec) => this.addIndicateArt(actionResult, rec),
          });
          if (t.side === CampSide.ENEMY && calcOut.damage > 0 && this.currentGroupTurnLog) {
            this.currentGroupTurnLog.totalDamage += calcOut.damage;
          }
          if (caster.side === CampSide.PLAYER && t.side === CampSide.ENEMY) {
            this.recordPlayerAttackFinishMeta(
              caster,
              isDoppel ? FinishType.DOPPEL : FinishType.MAGIA,
              calcOut.isFatal
            );
          }
          actionResult.results.push(calcOut.hitRecord);
          actionResult.deadBuffResults.push(...calcOut.deadBuffResults);
          actionResult.deadDebuffResults.push(...calcOut.deadDebuffResults);
          if (t.isAlive()) {
            const defMp = this.damageCalc.applyDefendGainMp(t, calcOut.alignmentRate > 1.0, true);
            if (defMp > 0) {
              calcOut.hitRecord.gaugeMp = t.mp;
              calcOut.hitRecord.statusAfter = t.getStatusSnapshot(art.artId);
            }
          }
        }
      } else {
        const hits = this.artSystem.executeNonAttackArt(caster, targets, artUnit, art);
        for (const h of hits) {
          if (h.isResisted) {
            this.addIndicateArt(actionResult, {
              indicateType: 0,
              unitUniqueId: h.targetUniqueId,
              artUnitId: artUnit.id,
              artUnitName: '异常抵抗',
              artUnitIcon: artUnit.icon,
            });
          } else if (h.isReflected) {
            this.addIndicateArt(actionResult, {
              indicateType: 11,
              unitUniqueId: h.targetUniqueId,
              artUnitId: artUnit.id,
              artUnitName: '异常反射',
              artUnitIcon: artUnit.icon,
            });
          }
        }
        actionResult.results.push(...hits);
      }
    }
  }

  private executeSkillTicket(ticket: QueuedTicket, actionResult: BattleActionResult): void {
    const caster = ticket.actor.getBody();
    const artUnit = ticket.artUnit;
    if (!artUnit) return;

    let prevTargets: BattleUnit[] | null = null;
    for (const art of artUnit.arts) {
      const targets = this.targetResolver.resolveArtTargets(
        caster,
        art,
        ticket.targetPos,
        null,
        prevTargets
      );
      prevTargets = targets;
      if (targets.length === 0) continue;

      if (art.code === SkillCode.ATTACK) {
        for (const t of targets) {
          if (!t.isAlive()) continue;
          const calcOut = this.damageCalc.executeDamage({
            attacker: caster,
            target: t,
            discType: DiscType.NONE,
            entryIndex: 0,
            art,
            isMagiaOrDoppel: false,
            isDoppel: false,
            isCounterOrPursue: false,
            magiaComboCount: 0,
            consumedChargeCount: 0,
          });
          if (t.side === CampSide.ENEMY && calcOut.damage > 0 && this.currentGroupTurnLog) {
            this.currentGroupTurnLog.totalDamage += calcOut.damage;
          }
          if (caster.side === CampSide.PLAYER && t.side === CampSide.ENEMY) {
            this.recordPlayerAttackFinishMeta(caster, FinishType.UNKNOWN, calcOut.isFatal);
          }
          actionResult.results.push(calcOut.hitRecord);
          actionResult.deadBuffResults.push(...calcOut.deadBuffResults);
          actionResult.deadDebuffResults.push(...calcOut.deadDebuffResults);
          if (t.isAlive()) {
            this.damageCalc.applyDefendGainMp(t, calcOut.alignmentRate > 1.0, true);
          }
        }
      } else {
        const hits = this.artSystem.executeNonAttackArt(caster, targets, artUnit, art);
        for (const h of hits) {
          if (h.isResisted) {
            this.addIndicateArt(actionResult, {
              indicateType: 0,
              unitUniqueId: h.targetUniqueId,
              artUnitId: artUnit.id,
              artUnitName: '异常抵抗',
              artUnitIcon: artUnit.icon,
            });
          } else if (h.isReflected) {
            this.addIndicateArt(actionResult, {
              indicateType: 11,
              unitUniqueId: h.targetUniqueId,
              artUnitId: artUnit.id,
              artUnitName: '异常反射',
              artUnitIcon: artUnit.icon,
            });
          }
        }
        actionResult.results.push(...hits);
      }
    }
  }

  private runTurnEnd(endingSide: CampSide): BattleTicketRecord[] {
    const beforeSnapshots = this.model.getAllShadowSnapshots();
    const deadBuffsAll: BattleHitRecord[] = [];
    const deadDebuffsAll: BattleHitRecord[] = [];

    const { healResults, dotResults } = this.artSystem.executeTurnEnd(endingSide, (deadUnit) => {
      if (deadUnit.side === CampSide.ENEMY) {
        this.model.stats.killNum += 1;
      } else {
        this.model.stats.deadNum += 1;
      }
      this.plugins.emit('onUnitDeath', {
        unitUniqueId: deadUnit.uniqueId,
        side: deadUnit.side,
        killerUniqueId: null,
      });
      const res = this.artSystem.triggerDeathAndAdversitySkills(deadUnit);
      deadBuffsAll.push(...res.deadBuffs);
      deadDebuffsAll.push(...res.deadDebuffs);
      return res;
    });

    const afterSnapshots = this.model.getAllShadowSnapshots();
    const out: BattleTicketRecord[] = [];

    if (healResults.length > 0) {
      out.push(
        this.makeTurnEndTicketRecord(
          TicketType.TURN_END_HEAL,
          TicketCategory.TURN_END,
          endingSide,
          healResults,
          [],
          [],
          beforeSnapshots,
          afterSnapshots
        )
      );
    }
    if (dotResults.length > 0) {
      if (this.currentGroupTurnLog && endingSide === CampSide.ENEMY) {
        for (const r of dotResults) {
          this.currentGroupTurnLog.totalDamage += r.damage;
        }
      }
      out.push(
        this.makeTurnEndTicketRecord(
          TicketType.TURN_END_DAMAGE,
          TicketCategory.TURN_END,
          endingSide,
          dotResults,
          deadBuffsAll,
          deadDebuffsAll,
          beforeSnapshots,
          afterSnapshots
        )
      );
    }

    return out;
  }

  private makeTurnEndTicketRecord(
    ticketType: TicketType,
    category: TicketCategory,
    side: CampSide,
    results: BattleHitRecord[],
    deadBuffResults: BattleHitRecord[],
    deadDebuffResults: BattleHitRecord[],
    beforeSnapshots: ReturnType<BattleModel['getAllShadowSnapshots']>,
    afterSnapshots: ReturnType<BattleModel['getAllShadowSnapshots']>
  ): BattleTicketRecord {
    const first = results[0];
    return {
      ticketId: this.model.nextTicketId++,
      ticketType,
      category,
      flags: TicketFlag.VALID_RESOLVED,
      artUnitId: null,
      artUnitName: null,
      actionResult: {
        actorUniqueId: first ? first.targetUniqueId : 0,
        actorPos: first ? first.targetPos : 0,
        actorSide: side,
        targetUniqueId: first ? first.targetUniqueId : null,
        targetPos: first ? first.targetPos : null,
        connectDonorUniqueId: null,
        discType: DiscType.NONE,
        discId: -1,
        entryId: -1,
        attackVoice: 0,
        magiaComboCount: 0,
        chargeCountAfter: this.model.getCamp(side).chargeCount,
        chargeReleased: 0,
        chargeKept: false,
        actorMpBefore: 0,
        actorMpAfter: 0,
        provokeUnitUniqueId: null,
        protectUnitUniqueId: null,
        protectedUnitUniqueId: null,
        results,
        deadBuffResults,
        deadDebuffResults,
        indicateArts: [],
        statusSnapshots: [],
      },
      beforeSnapshots,
      afterSnapshots,
    };
  }

  private makeMissOrEvadeHit(
    body: BattleUnit,
    isMiss: boolean,
    isEvade: boolean,
    isProtected: boolean
  ): BattleHitRecord {
    let options: number = ResultOption.NO_DAMAGE_ANIME;
    if (isMiss) options = ResultOption.MISS;
    else if (isEvade) options = ResultOption.EVADE;
    else if (isProtected) options = ResultOption.PROTECTED;
    return {
      targetUniqueId: body.uniqueId,
      targetPos: body.pos,
      artId: null,
      artCode: null,
      damage: 0,
      isHeal: false,
      healMp: 0,
      effectValueMp: 0,
      gaugeHp: body.hp,
      gaugeMp: body.mp,
      alignmentRate: 1.0,
      isCritical: false,
      isMiss,
      isEvade,
      isProtected,
      isGuts: false,
      isSurvive: false,
      isBarrierBlocked: false,
      isResisted: false,
      isReflected: false,
      isBadStatus: false,
      isFatal: false,
      options,
      artIdIgnored: null,
      discHitEffects: [],
      statusAfter: body.getStatusSnapshot(null),
    };
  }

  private recordPlayerAttackFinishMeta(
    actor: BattleUnit,
    finishType: FinishType,
    isFatal: boolean
  ): void {
    this.lastAttackCardId = actor.cardId;
    this.isFinishLeader = actor.leader;
    if (isFatal || this.model.enemyCamp.isAllDead()) {
      this.finishType = finishType;
    }
  }

  private handleWaveCleared(): void {
    const nextWave = this.model.currentWaveIndex + 1;
    if (nextWave >= this.model.waves.length) {
      this.battleFinished = true;
      this.result = 'SUCCESSFUL';
      this.failedType = null;
      if (this.finishType === FinishType.UNKNOWN) {
        this.finishType = FinishType.ACCELE;
      }
      return;
    }

    // Cross-wave cleanup: remove enemy-applied ArtActs on players, keep player-applied ArtActs
    this.model.playerCamp.waveOverArtAct();
    this.activeSide = CampSide.PLAYER;
    this.startWave(nextWave);
  }

  private markGameOver(): void {
    this.battleFinished = true;
    this.result = 'FAILED';
    this.failedType = FailedType.GAMEOVER;
    this.finishType = FinishType.GAMEOVER;
  }

  private flushGroupTurnLog(): void {
    if (!this.model.isGroupBattle() || !this.currentGroupTurnLog) return;
    this.model.groupTurnLogs.push(this.currentGroupTurnLog);
    this.currentGroupTurnLog = null;
  }

  // -------------------------------------------------------------------------
  // Settlement Payload
  // -------------------------------------------------------------------------
  public getResultPayload(): BattleResultPayload {
    const finalResult: 'SUCCESSFUL' | 'FAILED' =
      this.result === 'SUCCESSFUL' ? 'SUCCESSFUL' : 'FAILED';
    const finalFailedType =
      finalResult === 'FAILED' ? this.failedType ?? FailedType.RETIRE : null;
    return serializeBattleResult(this.model, {
      userQuestBattleResultId: this.userQuestBattleResultId,
      result: finalResult,
      finishType: finalResult === 'SUCCESSFUL' ? this.finishType : FinishType.UNKNOWN,
      failedType: finalFailedType,
      lastAttackCardId: this.lastAttackCardId,
      isFinishLeader: this.isFinishLeader,
      includeEnemyList: this.includeEnemyList,
    });
  }

  // -------------------------------------------------------------------------
  // Interrupt Save Snapshot & Exact Restoration (start.json / send.json)
  // -------------------------------------------------------------------------
  public serializeSaveSnapshot(): BattleSaveSnapshot {
    const serializeUnit = (u: BattleUnit): SerializedUnitState => ({
      uniqueId: u.uniqueId,
      pos: u.pos,
      hp: u.hp,
      mp: u.mp,
      cp: u.cp,
      barrierHp: u.barrierHp,
      statusFlags: u.statusFlags,
      isDead: u.isDead,
      surviveArtUnitId: u.surviveArtUnitId,
      surviveSide: u.surviveSide,
      puellaMark: u.puellaMark,
      lowestHpRate: u.lowestHpRate,
      triggeredGimmickRates: Array.from(u.triggeredGimmickRates),
      memoriaStates: u.memorias.map((m) => ({
        memoriaId: m.id,
        cooldown: m.cooldown,
        enabled: m.enabled,
      })),
      artActs: u.artActs.map(
        (a): SerializedArtAct => ({
          instanceId: a.instanceId,
          key: a.key,
          casterSide: a.casterSide,
          casterUniqueId: a.casterUniqueId,
          artUnitId: a.artUnit.id,
          artUnitType: a.artUnit.type,
          artUnitLevel: a.artUnit.level,
          artUnitEnabled: a.artUnit.enabled,
          artBase: { ...a.artBase, condition: { ...a.artBase.condition }, limitedIds: [...a.artBase.limitedIds] },
          elapsedTurn: a.elapsedTurn,
          useCount: a.useCount,
          isRemoved: a.isRemoved,
          isInvalid: a.isInvalid,
          isWaveOver: a.isWaveOver,
          isViewIcon: a.isViewIcon,
        })
      ),
    });

    return {
      schemaVersion: 1,
      userQuestBattleResultId: this.userQuestBattleResultId,
      input: JSON.parse(JSON.stringify(this.model.rawInput)) as NativeBattleInput,
      prngState: this.prng.getState(),
      nextInstanceId: this.model.nextInstanceId,
      nextTicketId: this.model.nextTicketId,
      currentWaveIndex: this.model.currentWaveIndex,
      totalTurn: this.model.totalTurn,
      activeSide: this.activeSide,
      continueNum: this.model.continueNum,
      clearTime: this.model.clearTime,
      questLoop: this.model.questLoop,
      battleFinished: this.battleFinished,
      result: this.result,
      finishType: this.finishType,
      failedType: this.failedType,
      lastAttackCardId: this.lastAttackCardId,
      isFinishLeader: this.isFinishLeader,
      playerChargeCount: this.model.playerCamp.chargeCount,
      enemyChargeCount: this.model.enemyCamp.chargeCount,
      lockedTargetPos: this.getLockedTargetPos(),
      currentHand: this.playerDiscPool.getHand(),
      selectedCommands: this.getSelectedCommands(),
      stats: {
        ...this.model.stats,
        badStatusCounts: { ...this.model.stats.badStatusCounts },
      },
      waveResults: this.model.waveResults.map((w) => ({ ...w })),
      groupTurnLogs: this.model.groupTurnLogs.map((g) => ({
        totalDamage: g.totalDamage,
        skillNum: g.skillNum,
        charaList: g.charaList.map((c) => ({ ...c })),
      })),
      playerUnits: this.model.playerCamp.units.map(serializeUnit),
      enemyUnits: this.model.enemyCamp.units.map(serializeUnit),
    };
  }

  public static fromSaveSnapshot(
    snapshot: BattleSaveSnapshot,
    options: Omit<BattleEngineOptions, 'autoStart'> = {}
  ): BattleEngine {
    const engine = new BattleEngine(snapshot.input, {
      ...options,
      userQuestBattleResultId: options.userQuestBattleResultId ?? snapshot.userQuestBattleResultId,
      autoStart: false,
    });

    // Setup wave structure without consuming PRNG
    engine.model.setupWave(snapshot.currentWaveIndex);

    // Restore PRNG & ID counters
    engine.prng.setState(snapshot.prngState);
    engine.model.nextInstanceId = snapshot.nextInstanceId;
    engine.model.nextTicketId = snapshot.nextTicketId;
    engine.model.totalTurn = snapshot.totalTurn;
    engine.model.continueNum = snapshot.continueNum;
    engine.model.clearTime = snapshot.clearTime;
    engine.model.questLoop = snapshot.questLoop;
    engine.model.playerCamp.chargeCount = snapshot.playerChargeCount;
    engine.model.enemyCamp.chargeCount = snapshot.enemyChargeCount;
    engine.model.stats = {
      ...snapshot.stats,
      badStatusCounts: { ...snapshot.stats.badStatusCounts },
    };
    engine.model.waveResults = snapshot.waveResults.map((w) => ({ ...w }));
    engine.model.groupTurnLogs = snapshot.groupTurnLogs.map((g) => ({
      totalDamage: g.totalDamage,
      skillNum: g.skillNum,
      charaList: g.charaList.map((c) => ({ ...c })),
    }));

    engine.activeSide = snapshot.activeSide;
    engine.battleFinished = snapshot.battleFinished;
    engine.result = snapshot.result;
    engine.finishType = snapshot.finishType;
    engine.failedType = snapshot.failedType;
    engine.lastAttackCardId = snapshot.lastAttackCardId;
    engine.isFinishLeader = snapshot.isFinishLeader;
    engine.lockedTargetPos = snapshot.lockedTargetPos;

    const restoreCampUnits = (camp: BattleCamp, savedList: SerializedUnitState[]): void => {
      const byUid = new Map(savedList.map((s) => [s.uniqueId, s]));
      for (const unit of camp.units) {
        const saved = byUid.get(unit.uniqueId);
        if (!saved) continue;
        unit.hp = saved.hp;
        unit.mp = saved.mp;
        unit.cp = saved.cp;
        unit.barrierHp = saved.barrierHp;
        unit.statusFlags = saved.statusFlags;
        unit.isDead = saved.isDead;
        unit.surviveArtUnitId = saved.surviveArtUnitId;
        unit.surviveSide = saved.surviveSide;
        unit.puellaMark = saved.puellaMark;
        unit.lowestHpRate = saved.lowestHpRate;
        unit.triggeredGimmickRates = new Set(saved.triggeredGimmickRates);

        // Restore memoria cooldown/enabled states
        for (let i = 0; i < unit.memorias.length && i < saved.memoriaStates.length; i++) {
          unit.memorias[i].cooldown = saved.memoriaStates[i].cooldown;
          unit.memorias[i].enabled = saved.memoriaStates[i].enabled;
        }

        // Restore active ArtActs
        unit.artActs = saved.artActs.map(
          (sa): ActiveArtAct => ({
            instanceId: sa.instanceId,
            key: sa.key,
            casterSide: sa.casterSide,
            casterUniqueId: sa.casterUniqueId,
            artUnit: {
              id: sa.artUnitId,
              type: sa.artUnitType as ArtUnitType,
              memoriaType: 0,
              memoriaDisplay: 0,
              name: `ArtUnit_${sa.artUnitId}`,
              description: '',
              icon: 0,
              level: sa.artUnitLevel,
              cost: 0,
              cooldown: 0,
              voice: 0,
              enabled: sa.artUnitEnabled,
              ownerUniqueId: sa.casterUniqueId,
              ownerSide: sa.casterSide,
              arts: [sa.artBase],
            },
            artBase: {
              ...sa.artBase,
              condition: { ...sa.artBase.condition },
              limitedIds: [...sa.artBase.limitedIds],
            },
            elapsedTurn: sa.elapsedTurn,
            useCount: sa.useCount,
            isRemoved: sa.isRemoved,
            isInvalid: sa.isInvalid,
            isWaveOver: sa.isWaveOver,
            isViewIcon: sa.isViewIcon,
          })
        );
        unit.resetParameter();
      }
    };

    restoreCampUnits(engine.model.playerCamp, snapshot.playerUnits);
    restoreCampUnits(engine.model.enemyCamp, snapshot.enemyUnits);

    // Restore hand & selected commands
    engine.playerDiscPool.setHand(snapshot.currentHand);
    engine.selectedCommands = [];
    engine.ticketManager.clearQueue();
    for (const cmd of snapshot.selectedCommands) {
      if (cmd.kind === 'DISC') {
        if (cmd.connectDonorPos !== undefined) {
          engine.connectDisc(cmd.discId, cmd.connectDonorPos, cmd.targetPos);
        } else {
          engine.selectDisc(cmd.discId, cmd.targetPos);
        }
      } else if (cmd.kind === 'MAGIA') {
        engine.selectMagia(cmd.casterPos, cmd.targetPos);
      } else if (cmd.kind === 'DOPPEL') {
        engine.selectDoppel(cmd.casterPos, cmd.targetPos);
      }
    }

    return engine;
  }
}
