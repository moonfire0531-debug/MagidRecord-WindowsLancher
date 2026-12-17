/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * QbTicketManager implementation:
 * - Action ticket queue & pushQueue() / popQueue() backup stack for mid-selection active skill interrupts
 * - Compute-first, animate-later analyze() pipeline
 * - Automatic Connect pre-insertion before receiver's attack ticket
 * - Dynamic Counter & Pursue post-insertion without chaining
 */
import {
  DiscType,
  TicketCategory,
  TicketFlag,
  TicketType,
} from './constants';
import type { BattleModel, BattleUnit } from './model';
import type { BattleTicketRecord, ParsedArtUnit } from './types';

export interface QueuedTicket {
  ticketId: number;
  ticketType: TicketType;
  category: TicketCategory;
  flags: number;
  actor: BattleUnit;
  targetPos: number | null;
  discType: DiscType;
  discId: number;
  entryId: number;
  attackVoice: number;
  magiaComboCount: number;
  artUnit: ParsedArtUnit | null;
  connectDonor: BattleUnit | null;
  connectReceiver: BattleUnit | null;
  isFirstAccele: boolean;
}

export interface TicketExecutionOutcome {
  record: BattleTicketRecord;
  counterTicket?: QueuedTicket | null;
  pursueTicket?: QueuedTicket | null;
}

export type TicketExecutor = (ticket: QueuedTicket) => TicketExecutionOutcome | null;

export class TicketManager {
  private readonly model: BattleModel;
  private queue: QueuedTicket[] = [];
  private backupStack: QueuedTicket[][] = [];

  constructor(model: BattleModel) {
    this.model = model;
  }

  public createTicket(params: {
    ticketType: TicketType;
    category: TicketCategory;
    flags?: number;
    actor: BattleUnit;
    targetPos?: number | null;
    discType?: DiscType;
    discId?: number;
    artUnit?: ParsedArtUnit | null;
    connectDonor?: BattleUnit | null;
    connectReceiver?: BattleUnit | null;
  }): QueuedTicket {
    return {
      ticketId: this.model.nextTicketId++,
      ticketType: params.ticketType,
      category: params.category,
      flags: params.flags ?? 0,
      actor: params.actor.getBody(),
      targetPos: params.targetPos ?? null,
      discType: params.discType ?? DiscType.NONE,
      discId: params.discId ?? -1,
      entryId: -1,
      attackVoice: 0,
      magiaComboCount: 0,
      artUnit: params.artUnit ?? null,
      connectDonor: params.connectDonor ? params.connectDonor.getBody() : null,
      connectReceiver: params.connectReceiver ? params.connectReceiver.getBody() : null,
      isFirstAccele: false,
    };
  }

  public enqueue(ticket: QueuedTicket): void {
    this.queue.push(ticket);
  }

  public getQueue(): QueuedTicket[] {
    return this.queue.slice();
  }

  public getQueueLength(): number {
    return this.queue.length;
  }

  public getBackupDepth(): number {
    return this.backupStack.length;
  }

  public removeAt(index: number): QueuedTicket | null {
    if (index < 0 || index >= this.queue.length) return null;
    const [removed] = this.queue.splice(index, 1);
    return removed ?? null;
  }

  public clearQueue(): void {
    this.queue = [];
  }

  /**
   * QbTicketManager::pushQueue()
   * Suspends currently selected command tickets onto backup stack while an active skill runs.
   */
  public pushQueue(): void {
    this.backupStack.push(this.queue);
    this.queue = [];
  }

  /**
   * QbTicketManager::popQueue()
   * Restores previously suspended command tickets losslessly.
   */
  public popQueue(): void {
    const restored = this.backupStack.pop();
    this.queue = restored ?? [];
  }

  /**
   * Called when a DRAW redraw skill invalidates previously selected discs in the backup stack.
   */
  public clearBackupQueue(): void {
    this.backupStack = [];
  }

  /**
   * QbTicketManager::analyze()
   * Pre-computes entry IDs, voice streak, magia combo chain, and executes all queued tickets
   * with dynamic Connect pre-insertion and Counter/Pursue post-insertion.
   */
  public analyze(executor: TicketExecutor): BattleTicketRecord[] {
    // 1. Pre-pass on initial command entries
    let entryIdx = 0;
    let prevActorId = -1;
    let streakVoice = 6;
    let consecutiveMagia = 0;
    let firstAccele = false;

    for (const t of this.queue) {
      if ((t.flags & TicketFlag.IS_COMMAND_ENTRY) !== 0) {
        t.entryId = entryIdx;
        if (entryIdx === 0 && t.ticketType === TicketType.ATTACK && t.discType === DiscType.ACCELE) {
          firstAccele = true;
        }
        t.isFirstAccele = firstAccele;

        if (t.ticketType === TicketType.ATTACK) {
          if (prevActorId === -1) {
            streakVoice = 6;
          } else if (prevActorId === t.actor.uniqueId) {
            streakVoice = streakVoice < 8 ? 8 : streakVoice + 1;
          } else {
            streakVoice = 7;
          }
          t.attackVoice = streakVoice;
          prevActorId = t.actor.uniqueId;
          consecutiveMagia = 0;
        } else if (t.ticketType === TicketType.MAGIA || t.ticketType === TicketType.DOPPEL) {
          t.magiaComboCount = consecutiveMagia;
          consecutiveMagia += 1;
          prevActorId = t.actor.uniqueId;
        }
        entryIdx += 1;
      }
    }

    // 2. Execute sequentially with dynamic insertion support
    const records: BattleTicketRecord[] = [];
    let i = 0;
    while (i < this.queue.length) {
      if (this.model.playerCamp.isAllDead() || this.model.enemyCamp.isAllDead()) {
        break;
      }

      const ticket = this.queue[i];

      // Skip if actor died before their turn in queue
      if (!ticket.actor.isAlive()) {
        i += 1;
        continue;
      }

      // Skip if actor became immobile mid-queue (unless it's a turn-end ticket)
      if (
        ticket.ticketType !== TicketType.TURN_END_DAMAGE &&
        ticket.ticketType !== TicketType.TURN_END_HEAL &&
        !ticket.actor.isEnabledArt()
      ) {
        i += 1;
        continue;
      }

      // Auto pre-insert CONNECT immediately before the normal attack ticket
      if (
        ticket.ticketType === TicketType.ATTACK &&
        (ticket.flags & TicketFlag.IS_COMMAND_ENTRY) !== 0 &&
        (ticket.flags & TicketFlag.CONNECT_CHECKED) === 0
      ) {
        ticket.flags |= TicketFlag.CONNECT_CHECKED;
        if (
          ticket.connectDonor &&
          ticket.connectDonor.uniqueId !== ticket.actor.uniqueId &&
          ticket.connectDonor.canConnect()
        ) {
          ticket.connectDonor.cp = 0;
          const connectTicket = this.createTicket({
            ticketType: TicketType.CONNECT,
            category: TicketCategory.CONNECT,
            flags: 0,
            actor: ticket.connectDonor,
            targetPos: ticket.actor.pos,
            artUnit: ticket.connectDonor.connectSkill,
            connectDonor: ticket.connectDonor,
            connectReceiver: ticket.actor,
          });
          this.queue.splice(i, 0, connectTicket);
          continue;
        }
      }

      const outcome = executor(ticket);
      if (outcome) {
        ticket.flags |= TicketFlag.VALID_RESOLVED;
        outcome.record.flags = ticket.flags;
        records.push(outcome.record);

        // Post-insert Counter then Pursue immediately after a command attack
        const inserts: QueuedTicket[] = [];
        if (outcome.counterTicket) {
          outcome.counterTicket.flags &= ~TicketFlag.IS_COMMAND_ENTRY;
          inserts.push(outcome.counterTicket);
        }
        if (outcome.pursueTicket) {
          outcome.pursueTicket.flags &= ~TicketFlag.IS_COMMAND_ENTRY;
          inserts.push(outcome.pursueTicket);
        }
        if (inserts.length > 0) {
          this.queue.splice(i + 1, 0, ...inserts);
        }
      }

      i += 1;
    }

    this.queue = [];
    return records;
  }
}
