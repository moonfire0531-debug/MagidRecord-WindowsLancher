/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * 7-step hardcoded Prologue orchestrator mirroring `PrologueSceneLayer`
 * (`0xb7a9c4` & `0xb7bf38`, `SCENE_PUSH_PROLOGUE = 331`).
 *
 * Guarantees that after completing (or skipping) the sequence, the terminal
 * `"prologue"` signal is ALWAYS emitted so `TopPage.js` unbinds `#commandDiv`
 * and enters the game (`LEGACY-M3-01` closure).
 */
import type { PrologueStep } from './types';

export const PROLOGUE_FINAL_SIGNAL = 'prologue';
export const PROLOGUE_DOWNLOAD_WAIT_SIGNAL = 'OP999';

export const PROLOGUE_STEPS: readonly PrologueStep[] = [
  {
    step: 1,
    type: 'story',
    target: '000001-1',
    notifySignal: 'OP020',
  },
  {
    step: 2,
    type: 'quest',
    target: 'resource/image_native/scene/quest/prologueBattle1.json',
    notifySignal: 'OP030',
  },
  {
    step: 3,
    type: 'story',
    target: '000002-1',
    notifySignal: 'OP040',
  },
  {
    step: 4,
    type: 'quest',
    target: 'resource/image_native/scene/quest/prologueBattle2.json',
    notifySignal: 'OP050',
  },
  {
    step: 5,
    type: 'story',
    target: '000003-1',
    notifySignal: 'OP060',
  },
  {
    step: 6,
    type: 'quest',
    target: 'resource/image_native/scene/quest/prologueBattle3.json',
    notifySignal: 'OP070',
  },
  {
    step: 7,
    type: 'story',
    target: '000003-5',
    notifySignal: 'OP080',
  },
];

/**
 * Resolves the starting step index (0..7) for a given `beginningId` matching
 * `PrologueSceneLayer::init` (`32_story_parse_model_turn.cpp` L18174-18216):
 * `TopPage.js` maps `"OP010"` -> `"OP020"` and calls `startPrologue("OP020")` on fresh accounts;
 * native pops tasks until `task.notifySignal === beginningId`, so:
 * - Empty / `'OP000'` / `'OP010'` / `'OP020'` -> `0` (Step 1: `000001-1`)
 * - `'OP030'` -> `1` (Step 2: `prologueBattle1`)
 * - ...
 * - `'OP080'` -> `6` (Step 7: `000003-5`)
 * - `'OP999'` -> `7` (all 7 steps done, ready to finish with `'prologue'`)
 */
export function resolvePrologueStartIndex(beginningId?: string): number {
  const clean = typeof beginningId === 'string' ? beginningId.trim().toUpperCase() : '';
  if (!clean || clean === 'OP000' || clean === 'OP010') return 0;
  if (clean === 'OP999') return PROLOGUE_STEPS.length;
  const idx = PROLOGUE_STEPS.findIndex((s) => s.notifySignal === clean);
  if (idx >= 0) {
    return idx;
  }
  return 0;
}

export interface PrologueStateMachineOptions {
  readonly beginningId?: string;
  readonly commonDownloadPending?: boolean;
  readonly onSignal?: (signal: string) => void;
}

export class PrologueStateMachine {
  private readonly onSignal?: (signal: string) => void;
  private currentIndex: number;
  private waitingCommonDownload = false;
  private commonDownloadPending: boolean;
  private _isComplete = false;
  private readonly _emittedSignals: string[] = [];

  constructor(options: PrologueStateMachineOptions = {}) {
    this.onSignal = options.onSignal;
    this.commonDownloadPending = Boolean(options.commonDownloadPending);
    this.currentIndex = resolvePrologueStartIndex(options.beginningId);
  }

  public get stepIndex(): number {
    return this.currentIndex;
  }

  public get isWaitingCommonDownload(): boolean {
    return this.waitingCommonDownload;
  }

  public get isComplete(): boolean {
    return this._isComplete;
  }

  public get emittedSignals(): readonly string[] {
    return this._emittedSignals;
  }

  /** Returns the current pending step, or `null` if all 7 steps are done. */
  public getCurrentStep(): PrologueStep | null {
    if (this._isComplete || this.currentIndex >= PROLOGUE_STEPS.length) {
      return null;
    }
    return PROLOGUE_STEPS[this.currentIndex];
  }

  /**
   * Starts or finalizes when `beginningId` already placed us past step 7 (`OP080` / `OP999`).
   * Returns any signals emitted during this transition.
   */
  public advanceIfPastSteps(): readonly string[] {
    if (this._isComplete || this.waitingCommonDownload) return [];
    if (this.currentIndex >= PROLOGUE_STEPS.length) {
      return this.finalizeAfterSteps();
    }
    return [];
  }

  /**
   * Marks the current step complete, emits its progress signal (`OP020`..`OP080`),
   * and after step 7 emits `'OP999'` (if download pending) or terminal `'prologue'`.
   */
  public completeCurrentStep(): readonly string[] {
    if (this._isComplete) return [];
    const emitted: string[] = [];

    if (this.currentIndex < PROLOGUE_STEPS.length) {
      const step = PROLOGUE_STEPS[this.currentIndex];
      this.currentIndex += 1;
      this.emit(step.notifySignal, emitted);
    }

    if (this.currentIndex >= PROLOGUE_STEPS.length && !this.waitingCommonDownload) {
      for (const sig of this.finalizeAfterSteps()) {
        emitted.push(sig);
      }
    }

    return emitted;
  }

  /** Marks background common download finished and emits terminal `'prologue'`. */
  public completeCommonDownload(): readonly string[] {
    this.commonDownloadPending = false;
    if (this._isComplete) return [];
    if (!this.waitingCommonDownload) return [];
    this.waitingCommonDownload = false;
    this._isComplete = true;
    const emitted: string[] = [];
    this.emit(PROLOGUE_FINAL_SIGNAL, emitted);
    return emitted;
  }

  /**
   * Fast-forwards remaining steps (e.g. skip-all stub) and guarantees terminal `'prologue'`.
   */
  public skipAll(): readonly string[] {
    if (this._isComplete) return [];
    const emitted: string[] = [];
    this.currentIndex = PROLOGUE_STEPS.length;
    this.commonDownloadPending = false;
    this.waitingCommonDownload = false;
    this._isComplete = true;
    this.emit(PROLOGUE_FINAL_SIGNAL, emitted);
    return emitted;
  }

  private finalizeAfterSteps(): readonly string[] {
    const emitted: string[] = [];
    if (this.commonDownloadPending) {
      this.waitingCommonDownload = true;
      this.emit(PROLOGUE_DOWNLOAD_WAIT_SIGNAL, emitted);
      return emitted;
    }
    this._isComplete = true;
    this.emit(PROLOGUE_FINAL_SIGNAL, emitted);
    return emitted;
  }

  private emit(signal: string, batch: string[]): void {
    this._emittedSignals.push(signal);
    batch.push(signal);
    this.onSignal?.(signal);
  }
}
