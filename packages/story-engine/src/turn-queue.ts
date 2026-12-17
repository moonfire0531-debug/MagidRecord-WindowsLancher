/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * 5-state Turn Queue state machine (`StoryTurnQueueBase` + `Adv`, `BranchAdv`,
 * `OneShot`, `General` subclasses) and exact Bridge exit callback builder.
 *
 * Mirrors `StoryTurnQueueBase` (`0xcb7278..0xcb907c`), `StoryTurnAdvQueue` (`0xcabb90..0xcabfe0`),
 * `StoryTurnBranchAdvQueue` (`0xcac6fc..0xcad674`), `StoryTurnOneShotQueue` (`0xcb556c`),
 * and `StorySceneLayer` General voice contract (`0xc71408`).
 */
import {
  CommandType,
  StoryDisplayType,
  StoryTurnQueueState,
} from './constants';
import { applyMetamorphoseRewrite, parseStoryJson } from './json-parser';
import type {
  AdvExitCallbackPayload,
  BranchAdvExitCallbackPayload,
  BranchStateMap,
  CompiledSelectItem,
  CompiledStoryGroup,
  ParsedStoryData,
  PresentedSelectOption,
  RawStoryDocument,
  SkipTransitionRule,
  StoryCommandExecContext,
  StoryExitResult,
  StoryLogEntry,
  StorySaveData,
  SpeakerSide,
  StoryTurn,
  StoryTurnCommand,
  StoryUnitHost,
} from './types';

export interface BuildStoryExitCallbackParams {
  readonly displayType: StoryDisplayType;
  readonly insidePrologue?: boolean;
  readonly isSkipped?: boolean;
  readonly isSaved?: boolean;
  readonly userNameChanged?: boolean;
  readonly userName?: string;
  readonly alternativeIdList?: readonly number[];
  readonly voiceName?: string;
}

export interface BuiltExitCallback {
  readonly suppressNativeCallback: boolean;
  readonly hasCallbackArg: boolean;
  readonly callbackArg: AdvExitCallbackPayload | BranchAdvExitCallbackPayload | string | undefined;
}

/**
 * Exact native exit callback payload contract (`LEGACY-M3-02` fix):
 * - `Adv` (`261/262/264`):
 *   - Inside Prologue: suppresses outer `nativeCallback` (step completion only).
 *   - Unchanged `userName` AND `!isSkipped` AND `!isSaved`: **0-argument `nativeCallback()`** (`hasCallbackArg: false, callbackArg: undefined`).
 *   - Otherwise: `{ ...(userNameChanged ? { userName } : {}), isSkipped, isSaved }`.
 * - `BranchAdv` (`263`): ALWAYS `{ alternativeIdList: number[] }`.
 * - `General` (`481`): `voiceName` string if provided, else 0-arg.
 * - `OneShot` (`482`): 0-arg.
 */
export function buildStoryExitCallback(params: BuildStoryExitCallbackParams): BuiltExitCallback {
  if (params.displayType === StoryDisplayType.BranchAdv) {
    return {
      suppressNativeCallback: false,
      hasCallbackArg: true,
      callbackArg: {
        alternativeIdList: [...(params.alternativeIdList ?? [])],
      },
    };
  }

  if (params.displayType === StoryDisplayType.Adv) {
    if (params.insidePrologue) {
      return {
        suppressNativeCallback: true,
        hasCallbackArg: false,
        callbackArg: undefined,
      };
    }
    const isSkipped = Boolean(params.isSkipped);
    const isSaved = Boolean(params.isSaved);
    const userNameChanged = Boolean(params.userNameChanged);

    if (!userNameChanged && !isSkipped && !isSaved) {
      return {
        suppressNativeCallback: false,
        hasCallbackArg: false,
        callbackArg: undefined,
      };
    }

    const payload: AdvExitCallbackPayload = {
      ...(userNameChanged ? { userName: params.userName ?? '' } : {}),
      isSkipped,
      isSaved,
    };
    return {
      suppressNativeCallback: false,
      hasCallbackArg: true,
      callbackArg: payload,
    };
  }

  if (params.displayType === StoryDisplayType.General && params.voiceName !== undefined) {
    return {
      suppressNativeCallback: false,
      hasCallbackArg: true,
      callbackArg: params.voiceName,
    };
  }

  return {
    suppressNativeCallback: false,
    hasCallbackArg: false,
    callbackArg: undefined,
  };
}

export interface StoryTurnQueueBaseOptions {
  readonly story: ParsedStoryData;
  readonly host?: StoryUnitHost;
  readonly initialUserName?: string;
  readonly isAuto?: boolean;
}

interface ActiveBlockingDelay {
  readonly kind: 'wait' | 'freeze' | 'autoTime';
  remaining: number;
}

interface ActiveAutoTurnTimer {
  remaining: number;
  readonly skippable: boolean;
}

const MAX_SYNC_COMMANDS_PER_STEP = 512;

export abstract class StoryTurnQueueBase {
  public abstract readonly displayType: StoryDisplayType;

  protected readonly story: ParsedStoryData;
  protected readonly host: StoryUnitHost;

  protected _state: StoryTurnQueueState = StoryTurnQueueState.NormalWait;
  protected _isExecutingCommand = false;
  protected _isAuto = false;
  protected _isPaused = false;
  protected _isFinished = false;
  protected _currentGroupName: string;
  protected _currentTurnIndex = 0;
  protected _currentCommandIndex = 0;
  protected _enableSkipAutoTurn = false;
  protected _initialUserName: string;
  protected _userName: string;
  protected _waitingSelectOptions: PresentedSelectOption[] | null = null;
  protected _waitingInputField: string | null = null;
  protected _activeBlockingDelay: ActiveBlockingDelay | null = null;
  protected _activeAutoTurnTimer: ActiveAutoTurnTimer | null = null;
  protected _turnStarted = false;
  protected readonly _logEntries: StoryLogEntry[] = [];
  protected readonly _slotSpeakerNames: Record<SpeakerSide, string> = {
    left: '',
    center: '',
    right: '',
    narration: '',
    fnarration: '',
  };

  constructor(options: StoryTurnQueueBaseOptions) {
    this.story = options.story;
    this.host = options.host ?? {};
    this._currentGroupName = options.story.firstGroupName;
    this._initialUserName = options.initialUserName ?? '';
    this._userName = this._initialUserName;
    this._isAuto = Boolean(options.isAuto);
  }

  public get state(): StoryTurnQueueState {
    return this._state;
  }

  public get isExecutingCommand(): boolean {
    return this._isExecutingCommand;
  }

  public get isAuto(): boolean {
    return this._isAuto;
  }

  public get isPaused(): boolean {
    return this._isPaused;
  }

  public get isFinished(): boolean {
    return this._isFinished;
  }

  public get currentGroupName(): string {
    return this._currentGroupName;
  }

  public get currentTurnIndex(): number {
    return this._currentTurnIndex;
  }

  public get currentCommandIndex(): number {
    return this._currentCommandIndex;
  }

  public get userName(): string {
    return this._userName;
  }

  public get userNameChanged(): boolean {
    return this._userName !== this._initialUserName;
  }

  public get isWaitingForSelect(): boolean {
    return this._waitingSelectOptions !== null;
  }

  public get isWaitingForInputText(): boolean {
    return this._waitingInputField !== null;
  }

  public get activeDelayKind(): 'wait' | 'freeze' | 'autoTime' | null {
    return this._activeBlockingDelay?.kind ?? null;
  }

  public get logEntries(): readonly StoryLogEntry[] {
    return this._logEntries;
  }

  public getSlotSpeakerName(side: SpeakerSide): string {
    return this._slotSpeakerNames[side] ?? '';
  }

  public setSlotSpeakerName(side: SpeakerSide, name: string): void {
    this._slotSpeakerNames[side] = name;
  }

  public get isQuestMode(): boolean {
    return false;
  }

  public getCurrentGroup(): CompiledStoryGroup | undefined {
    return this.story.groups[this._currentGroupName];
  }

  public getCurrentTurn(): StoryTurn | undefined {
    const group = this.getCurrentGroup();
    if (!group) return undefined;
    return group.turns[this._currentTurnIndex];
  }

  /** True when all commands in the current turn have been dispatched and finished. */
  public isTurnFinished(): boolean {
    const turn = this.getCurrentTurn();
    if (!turn) return true;
    return this._currentCommandIndex >= turn.commands.length && !this._isExecutingCommand;
  }

  /** Matches `StoryTurnQueueBase::canNextTurn` (`State 2` or `State 4`). */
  public canNextTurn(): boolean {
    return (
      this._state === StoryTurnQueueState.NextTurn ||
      this._state === StoryTurnQueueState.SkipAutoTurnAdvance
    );
  }

  public setPaused(paused: boolean): void {
    this._isPaused = paused;
  }

  /**
   * Toggles AUTO mode (`StoryTurnQueueBase::autoMode @ 0xcb8674`).
   * Turning AUTO off while inside an `autoTime` delay immediately cancels the delay.
   */
  public setAuto(enabled: boolean): void {
    if (this._isAuto === enabled) return;
    this._isAuto = enabled;
    this.host.onAutoModeChanged?.(enabled);
    if (!enabled && this._activeBlockingDelay?.kind === 'autoTime') {
      this._activeBlockingDelay = null;
      this.finishCommand();
    }
  }

  /**
   * Starts a blocking delay (`wait`, `freeze`, or `autoTime`) directly on the queue.
   * Useful both for Turn Delay commands and inline `[wait:]`/`[freeze:]` tags.
   */
  public enqueueDelay(kind: 'wait' | 'freeze' | 'autoTime', seconds: number): void {
    const dur = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
    if (kind === 'autoTime' && !this._isAuto) {
      return;
    }
    if (dur <= 0) {
      return;
    }
    this._isExecutingCommand = true;
    this._activeBlockingDelay = { kind, remaining: dur };
  }

  /**
   * Signals completion of the currently executing asynchronous command
   * (`StoryTurnQueueBase::finishCommand @ 0xcb905c`).
   */
  public finishCommand(): void {
    this._isExecutingCommand = false;
  }

  /**
   * Handles player tap (`StoryTurnQueueBase::touchEnd @ 0xcb7e14`):
   * - While a `wait` or `autoTime` delay is active: cancels delay (skippable!).
   * - While a `freeze` delay is active: **ignored** (NOT skippable!).
   * - While `!isTurnFinished()`: keeps Queue `state` unchanged and broadcasts `host.onTouchEnded()`.
   * - When `isTurnFinished() === true`:
   *   - `State 1 (NormalWait)` -> `State 2 (NextTurn)`
   *   - `State 3 (SkippableAutoTurnWait)` -> `State 4 (SkipAutoTurnAdvance)`
   *   - `State 0 (AutoTurnWait)` -> ignored (non-skippable timed turn)
   */
  public touchEnd(): void {
    if (this._isFinished || this._isPaused || this.isWaitingForSelect || this.isWaitingForInputText) {
      return;
    }

    if (this._activeBlockingDelay) {
      if (this._activeBlockingDelay.kind === 'freeze') {
        // Native rule: freeze is strictly NOT skippable by tap!
        return;
      }
      // wait & autoTime ARE skippable by tap
      this._activeBlockingDelay = null;
      this._isExecutingCommand = false;
      this.host.onTouchEnded?.();
      return;
    }

    if (!this.isTurnFinished()) {
      this.host.onTouchEnded?.();
      return;
    }

    if (this._state === StoryTurnQueueState.NormalWait) {
      this._state = StoryTurnQueueState.NextTurn;
    } else if (this._state === StoryTurnQueueState.SkippableAutoTurnWait) {
      this._activeAutoTurnTimer = null;
      this._state = StoryTurnQueueState.SkipAutoTurnAdvance;
    }
  }

  /**
   * Advances timers, dispatches queued commands, and transitions turns (`update(dt)`).
   */
  public step(dt: number): void {
    if (this._isFinished || this._isPaused) return;
    const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;

    // 1. Tick autoTurnFirst / autoTurnLast countdown
    if (this._activeAutoTurnTimer && delta > 0) {
      this._activeAutoTurnTimer.remaining -= delta;
      if (this._activeAutoTurnTimer.remaining <= 0) {
        this._activeAutoTurnTimer = null;
        this.onAutoTurnSignal(false);
      }
    }

    // 2. Tick blocking delay (wait / freeze / autoTime)
    if (this._activeBlockingDelay) {
      if (this._activeBlockingDelay.kind === 'autoTime' && !this._isAuto) {
        this._activeBlockingDelay = null;
        this._isExecutingCommand = false;
      } else if (delta > 0) {
        this._activeBlockingDelay.remaining -= delta;
        if (this._activeBlockingDelay.remaining <= 0) {
          this._activeBlockingDelay = null;
          this._isExecutingCommand = false;
        }
      }
    }

    // 3. Advance turn if State 2 (NextTurn) or State 4 (SkipAutoTurnAdvance)
    if (this.canNextTurn()) {
      this.gotoNextTurn();
      if (this._isFinished) return;
    }

    // 4. Pump commands for current turn
    const turn = this.getCurrentTurn();
    if (!turn) {
      this.gotoNextScene();
      return;
    }

    if (!this._turnStarted) {
      this._turnStarted = true;
      this._enableSkipAutoTurn = false;
      this.host.onTurnStart?.(this._currentGroupName, this._currentTurnIndex, turn);
    }

    let dispatched = 0;
    while (
      !this._isFinished &&
      !this._isPaused &&
      !this._isExecutingCommand &&
      this._currentCommandIndex < turn.commands.length &&
      dispatched < MAX_SYNC_COMMANDS_PER_STEP
    ) {
      const cmdIndex = this._currentCommandIndex;
      const cmd = turn.commands[cmdIndex];
      this._currentCommandIndex += 1;
      dispatched += 1;

      if (this.shouldSkipCommand(cmd)) {
        continue;
      }

      const switchedGroup = this.executeSingleCommand(cmd, cmdIndex);
      if (switchedGroup) {
        return;
      }
    }

    // 5. AUTO mode progression: !paused && State === 1 && turn finished && !isVoicePlaying()
    if (
      !this._isFinished &&
      !this._isPaused &&
      this.isTurnFinished() &&
      this._state === StoryTurnQueueState.NormalWait &&
      this._isAuto &&
      !(this.host.isVoicePlaying?.() ?? false)
    ) {
      this.gotoNextTurn();
    }
  }

  /**
   * Resolves a pending `select` branch choice by index or target group name.
   */
  public selectBranch(choiceIndexOrGroup: number | string): boolean {
    if (!this._waitingSelectOptions) return false;
    const options = this._waitingSelectOptions;
    let chosen: PresentedSelectOption | undefined;
    if (typeof choiceIndexOrGroup === 'number') {
      chosen = options[choiceIndexOrGroup];
    } else {
      chosen = options.find((opt) => opt.group === choiceIndexOrGroup);
    }
    if (!chosen) return false;

    this._waitingSelectOptions = null;
    this._isExecutingCommand = false;
    this.onBranchSelected(chosen);
    this.jumpToGroup(chosen.group);
    return true;
  }

  /**
   * Resolves a pending `inputText` user-name dialog.
   */
  public submitInputText(value: string): boolean {
    if (!this._waitingInputField) return false;
    const field = this._waitingInputField;
    this._waitingInputField = null;
    if (field === 'userName') {
      this._userName = value;
    }
    this._isExecutingCommand = false;
    return true;
  }

  protected shouldSkipCommand(cmd: StoryTurnCommand): boolean {
    if (cmd.questScope === 'quest' && !this.isQuestMode) return true;
    if (cmd.questScope === 'normal' && this.isQuestMode) return true;
    return false;
  }

  protected onAutoTurnSignal(active: boolean): void {
    if (active) {
      this._state = this._enableSkipAutoTurn
        ? StoryTurnQueueState.SkippableAutoTurnWait
        : StoryTurnQueueState.AutoTurnWait;
    } else {
      // Auto-turn countdown expired -> ready to advance
      this._activeBlockingDelay = null;
      this._isExecutingCommand = false;
      this._state = StoryTurnQueueState.NextTurn;
    }
  }

  protected prepareSelectOptions(items: readonly CompiledSelectItem[]): PresentedSelectOption[] {
    return items.map((item) => ({ ...item, isSelected: false }));
  }

  protected onBranchSelected(_chosen: PresentedSelectOption): void {
    // Subclasses (BranchAdv) override to record alternativeId
  }

  protected recordLogEntry(entry: StoryLogEntry): void {
    this._logEntries.push(entry);
    this.host.onLogEntry?.(entry);
  }

  /**
   * Executes one compiled command. Returns `true` if the command immediately switched groups.
   */
  private executeSingleCommand(cmd: StoryTurnCommand, cmdIndex: number): boolean {
    const ctx: StoryCommandExecContext = {
      displayType: this.displayType,
      isQuest: this.isQuestMode,
      groupName: this._currentGroupName,
      turnIndex: this._currentTurnIndex,
      commandIndex: cmdIndex,
      state: this._state,
      isAuto: this._isAuto,
      userName: this._userName,
    };

    // Built-in Delay commands managed deterministically by the queue
    if (cmd.unit === CommandType.Delay) {
      if (cmd.key === 'enableSkipAutoTurn') {
        this._enableSkipAutoTurn = Boolean(cmd.value);
        this.host.onCommand?.(cmd, ctx);
        return false;
      }
      if (cmd.key === 'autoTurnFirst' || cmd.key === 'autoTurnLast') {
        const sec = typeof cmd.value === 'number' && Number.isFinite(cmd.value) ? Math.max(0, cmd.value) : 0;
        this.host.onCommand?.(cmd, ctx);
        this.onAutoTurnSignal(true);
        if (sec <= 0) {
          this.onAutoTurnSignal(false);
        } else {
          this._activeAutoTurnTimer = {
            remaining: sec,
            skippable: this._enableSkipAutoTurn,
          };
        }
        return false;
      }
      if (cmd.key === 'autoTime') {
        if (this._isAuto) {
          const sec = typeof cmd.value === 'number' ? cmd.value : 1.3;
          this.host.onCommand?.(cmd, ctx);
          this.enqueueDelay('autoTime', sec);
        }
        return false;
      }
      if (cmd.key === 'wait' || cmd.key === 'freeze') {
        const sec = typeof cmd.value === 'number' ? cmd.value : 0;
        this.host.onCommand?.(cmd, ctx);
        this.enqueueDelay(cmd.key, sec);
        return false;
      }
    }

    // Built-in Log name persistence (`StoryLogUnit::setCharaName` @ 0xce32b8):
    // Each speaker side maintains its own persistent name across turns until explicitly changed or cleared (`""`).
    if (cmd.unit === CommandType.Log && cmd.key.startsWith('name')) {
      const payload = cmd.value as { side?: SpeakerSide; name?: string } | null;
      if (payload && payload.side) {
        this._slotSpeakerNames[payload.side] = typeof payload.name === 'string' ? payload.name : '';
      }
      this.host.onCommand?.(cmd, ctx);
      return false;
    }

    // Built-in Log command
    if (cmd.unit === CommandType.Log && (cmd.key === 'log.text' || cmd.key === 'log.narration')) {
      const turn = this.getCurrentTurn();
      if (turn?.logSnapshot) {
        const persistedName = this._slotSpeakerNames[turn.logSnapshot.side] ?? '';
        this.recordLogEntry({
          ...turn.logSnapshot,
          speakerName: persistedName,
          groupName: this._currentGroupName,
          turnIndex: this._currentTurnIndex,
        });
      }
      this.host.onCommand?.(cmd, ctx);
      return false;
    }

    // Built-in InputText command (`inputText: "userName"` only blocks when userName is empty!)
    if (cmd.unit === CommandType.InputText && cmd.key === 'inputText') {
      const field = String(cmd.value ?? '');
      this.host.onCommand?.(cmd, ctx);
      if (field === 'userName' && this._userName.length === 0) {
        this._waitingInputField = field;
        this._isExecutingCommand = true;
        this.host.onInputTextPrompt?.(field);
      }
      return false;
    }

    // Built-in GroupSelect commands (`select` and `changeGroup`)
    if (cmd.unit === CommandType.GroupSelect) {
      if (cmd.key === 'changeGroup') {
        const targetGroup = String(cmd.value ?? '');
        this.host.onCommand?.(cmd, ctx);
        if (targetGroup) {
          this.jumpToGroup(targetGroup);
          return true;
        }
        return false;
      }
      if (cmd.key === 'select') {
        const rawItems = Array.isArray(cmd.value) ? (cmd.value as CompiledSelectItem[]) : [];
        const presented = this.prepareSelectOptions(rawItems);
        this.host.onCommand?.(cmd, ctx);
        if (presented.length > 0) {
          this._waitingSelectOptions = presented;
          this._isExecutingCommand = true;
          this.host.onSelectPrompt?.(presented);
        }
        return false;
      }
    }

    // Delegate to host unit controller
    const result = this.host.onCommand?.(cmd, ctx);
    if (result === 'async') {
      this._isExecutingCommand = true;
    }
    return false;
  }

  protected jumpToGroup(targetGroupName: string): void {
    const prev = this._currentGroupName;
    this._currentGroupName = targetGroupName;
    this._currentTurnIndex = 0;
    this._currentCommandIndex = 0;
    this._isExecutingCommand = false;
    this._activeBlockingDelay = null;
    this._activeAutoTurnTimer = null;
    this._turnStarted = false;
    this._state = StoryTurnQueueState.NormalWait;
    this.host.onGroupChange?.(prev, targetGroupName);

    const nextGroup = this.getCurrentGroup();
    if (!nextGroup || nextGroup.turns.length === 0) {
      this.gotoNextScene();
    }
  }

  protected gotoNextTurn(): void {
    this._activeBlockingDelay = null;
    this._activeAutoTurnTimer = null;
    this._isExecutingCommand = false;
    this._turnStarted = false;
    this._state = StoryTurnQueueState.NormalWait;

    const group = this.getCurrentGroup();
    if (!group || this._currentTurnIndex + 1 >= group.turns.length) {
      this.gotoNextScene();
      return;
    }

    this._currentTurnIndex += 1;
    this._currentCommandIndex = 0;
  }

  protected abstract gotoNextScene(): void;
}

// ============================================================================
// 1. Adv Queue (`261` / `262` / `264`)
// ============================================================================

export interface StoryTurnAdvQueueOptions extends StoryTurnQueueBaseOptions {
  readonly storyId?: string;
  readonly isQuest?: boolean;
  readonly insidePrologue?: boolean;
  readonly canSkip?: boolean;
  readonly canAuto?: boolean;
  readonly canOpenLog?: boolean;
  readonly canSave?: boolean;
}

export class StoryTurnAdvQueue extends StoryTurnQueueBase {
  public readonly displayType = StoryDisplayType.Adv;
  private readonly storyId: string;
  private readonly _isQuest: boolean;
  private readonly insidePrologue: boolean;
  private readonly canSkipFlag: boolean;
  private readonly canAutoFlag: boolean;
  private readonly canOpenLogFlag: boolean;
  private readonly canSaveFlag: boolean;
  private _isSkipped = false;
  private _isSaved = false;

  constructor(options: StoryTurnAdvQueueOptions) {
    super(options);
    this.storyId = options.storyId ?? '';
    this._isQuest = Boolean(options.isQuest);
    this.insidePrologue = Boolean(options.insidePrologue);
    this.canSkipFlag = options.canSkip ?? true;
    this.canAutoFlag = options.canAuto ?? true;
    this.canOpenLogFlag = options.canOpenLog ?? true;
    this.canSaveFlag = options.canSave ?? false;
  }

  public override get isQuestMode(): boolean {
    return this._isQuest;
  }

  public get isSkipped(): boolean {
    return this._isSkipped;
  }

  public get isSaved(): boolean {
    return this._isSaved;
  }

  /** Conventional Adv skip (`StoryTurnAdvQueue::skip @ 0xcabf1c`). */
  public skip(): void {
    if (this._isFinished) return;
    this._isSkipped = true;
    this.gotoNextScene();
  }

  /** Episode-level bookmark save & exit (`StorySaveData`). */
  public saveAndExit(): StorySaveData | null {
    if (this._isFinished) return null;
    this._isSaved = true;
    const saveData: StorySaveData = {
      storyId: this.storyId,
      userName: this._userName,
      canSkip: this.canSkipFlag,
      canAuto: this.canAutoFlag,
      canOpenLog: this.canOpenLogFlag,
      canSave: this.canSaveFlag,
    };
    this.finishAdv(saveData);
    return saveData;
  }

  protected override gotoNextScene(): void {
    this.finishAdv(undefined);
  }

  private finishAdv(saveData?: StorySaveData): void {
    if (this._isFinished) return;
    this._isFinished = true;

    // Prologue survival protection (`StoryTurnAdvQueue::gotoNextScene @ 0xcabf30`):
    // do NOT stop BGM and do NOT emit outer nativeCallback when inside Prologue!
    if (!this.insidePrologue) {
      this.host.onStopAudioOnExit?.();
    }

    const cb = buildStoryExitCallback({
      displayType: StoryDisplayType.Adv,
      insidePrologue: this.insidePrologue,
      isSkipped: this._isSkipped,
      isSaved: this._isSaved,
      userNameChanged: this.userNameChanged,
      userName: this._userName,
    });

    const result: StoryExitResult = {
      displayType: StoryDisplayType.Adv,
      suppressNativeCallback: cb.suppressNativeCallback,
      hasCallbackArg: cb.hasCallbackArg,
      callbackArg: cb.callbackArg,
      isSkipped: this._isSkipped,
      isSaved: this._isSaved,
      userNameChanged: this.userNameChanged,
      ...(this.userNameChanged ? { userName: this._userName } : {}),
      ...(saveData ? { saveData } : {}),
    };
    this.host.onExit?.(result);
  }
}

// ============================================================================
// 2. BranchAdv Queue (`263`)
// ============================================================================

export interface StoryTurnBranchAdvQueueOptions extends StoryTurnQueueBaseOptions {
  readonly branchStates?: BranchStateMap;
}

export type BranchSkipRequestResult =
  | { readonly allowed: false; readonly reason: 'waiting_select' | 'rule_blocked' | 'finished' }
  | { readonly allowed: true; readonly mode: 'exit' }
  | { readonly allowed: true; readonly mode: 'transition'; readonly targetGroup: string };

export class StoryTurnBranchAdvQueue extends StoryTurnQueueBase {
  public readonly displayType = StoryDisplayType.BranchAdv;
  private readonly branchStates: BranchStateMap;
  private readonly _selectedAlternativeIds: number[] = [];
  private _pendingSkipTarget: string | null = null;

  constructor(options: StoryTurnBranchAdvQueueOptions) {
    super(options);
    this.branchStates = options.branchStates ?? {};
  }

  public get selectedAlternativeIds(): readonly number[] {
    return this._selectedAlternativeIds;
  }

  public get pendingSkipTarget(): string | null {
    return this._pendingSkipTarget;
  }

  public canVisibleBranch(alternativeId: number | undefined): boolean {
    if (alternativeId === undefined) return true;
    const entry = this.branchStates[alternativeId];
    return entry ? entry.visible : true;
  }

  public isSelectedBranch(alternativeId: number | undefined): boolean {
    if (alternativeId === undefined) return false;
    const entry = this.branchStates[alternativeId];
    return entry ? entry.selectedCount > 0 : false;
  }

  protected override prepareSelectOptions(
    items: readonly CompiledSelectItem[]
  ): PresentedSelectOption[] {
    return items
      .filter((item) => this.canVisibleBranch(item.alternativeId))
      .map((item) => ({
        ...item,
        isSelected: this.isSelectedBranch(item.alternativeId),
      }));
  }

  protected override onBranchSelected(chosen: PresentedSelectOption): void {
    if (chosen.alternativeId !== undefined) {
      this._selectedAlternativeIds.push(chosen.alternativeId);
    }
  }

  private findSkipTransition(groupName: string): SkipTransitionRule | undefined {
    return this.story.skipTransitions.find((r) => r.from === groupName);
  }

  /**
   * Branch skip state check (`StoryTurnBranchAdvQueue::skip @ 0xcad55c`):
   * - Blocks skip when currently waiting on a `select` prompt.
   * - If no `skipTransitionList` rule matches current group -> exits immediately.
   * - If matching rule has `canSkip === false` -> blocks skip.
   * - If matching rule has `canSkip === true` and `to` -> queues transition pending confirmation.
   */
  public requestSkip(): BranchSkipRequestResult {
    if (this._isFinished) {
      return { allowed: false, reason: 'finished' };
    }
    if (this.isWaitingForSelect) {
      return { allowed: false, reason: 'waiting_select' };
    }

    const rule = this.findSkipTransition(this._currentGroupName);
    if (!rule) {
      this.gotoNextScene();
      return { allowed: true, mode: 'exit' };
    }

    if (!rule.canSkip || !rule.to) {
      return { allowed: false, reason: 'rule_blocked' };
    }

    this._pendingSkipTarget = rule.to;
    return { allowed: true, mode: 'transition', targetGroup: rule.to };
  }

  /**
   * Confirms a pending branch skip transition:
   * backfills skipped group dialogue into StoryLog via `executeLogCommand()`,
   * then jumps to the target group.
   */
  public confirmBranchSkip(): boolean {
    if (!this._pendingSkipTarget || this._isFinished) return false;
    const target = this._pendingSkipTarget;
    this._pendingSkipTarget = null;
    this.executeLogCommand();
    this.jumpToGroup(target);
    return true;
  }

  public cancelBranchSkip(): void {
    this._pendingSkipTarget = null;
  }

  /**
   * Mirrors `StoryTurnBranchAdvQueue::executeLogCommand` (`0xcad674`):
   * backfills unvisited turns in the current group into StoryLog when skipping across branches.
   */
  public executeLogCommand(): number {
    const group = this.getCurrentGroup();
    if (!group) return 0;

    let added = 0;
    const alreadyLoggedKeys = new Set(
      this._logEntries.map((e) => `${e.groupName}:${e.turnIndex}`)
    );

    for (let i = this._currentTurnIndex; i < group.turns.length; i++) {
      const turn = group.turns[i];
      for (const cmd of turn.commands) {
        if (cmd.unit === CommandType.Log && cmd.key.startsWith('name')) {
          const payload = cmd.value as { side?: SpeakerSide; name?: string } | null;
          if (payload && payload.side) {
            this._slotSpeakerNames[payload.side] = typeof payload.name === 'string' ? payload.name : '';
          }
        }
      }
      if (!turn.logSnapshot) continue;
      const key = `${group.name}:${i}`;
      if (alreadyLoggedKeys.has(key)) continue;
      alreadyLoggedKeys.add(key);
      const persistedName = this._slotSpeakerNames[turn.logSnapshot.side] ?? '';
      this.recordLogEntry({
        ...turn.logSnapshot,
        speakerName: persistedName,
        groupName: group.name,
        turnIndex: i,
        fromSkipBackfill: true,
      });
      added += 1;
    }
    return added;
  }

  protected override gotoNextScene(): void {
    if (this._isFinished) return;
    this._isFinished = true;
    this.host.onStopAudioOnExit?.();

    const cb = buildStoryExitCallback({
      displayType: StoryDisplayType.BranchAdv,
      alternativeIdList: this._selectedAlternativeIds,
    });

    this.host.onExit?.({
      displayType: StoryDisplayType.BranchAdv,
      suppressNativeCallback: false,
      hasCallbackArg: cb.hasCallbackArg,
      callbackArg: cb.callbackArg,
      isSkipped: false,
      isSaved: false,
      userNameChanged: false,
    });
  }
}

// ============================================================================
// 3. OneShot Queue (`482`)
// ============================================================================

export interface StoryTurnOneShotQueueOptions extends StoryTurnQueueBaseOptions {
  readonly storyId?: string;
}

export class StoryTurnOneShotQueue extends StoryTurnQueueBase {
  public readonly displayType = StoryDisplayType.OneShot;
  public readonly storyId: string;

  constructor(options: StoryTurnOneShotQueueOptions) {
    super(options);
    this.storyId = options.storyId ?? '';
  }

  /**
   * Convenience factory that parses a raw OneShot JSON document with automatic
   * `metamorphose` rewrite when `storyId === "metamorphose"`.
   */
  public static fromRaw(
    raw: string | RawStoryDocument,
    storyId: string,
    options?: Omit<StoryTurnOneShotQueueOptions, 'story' | 'storyId'>
  ): StoryTurnOneShotQueue {
    const doc = typeof raw === 'string' ? (JSON.parse(raw) as RawStoryDocument) : raw;
    const prepared = storyId === 'metamorphose' ? applyMetamorphoseRewrite(doc) : doc;
    const parsed = parseStoryJson(prepared, {
      displayType: StoryDisplayType.OneShot,
      storyId,
      userName: options?.initialUserName,
    });
    return new StoryTurnOneShotQueue({
      ...options,
      story: parsed,
      storyId,
    });
  }

  protected override gotoNextScene(): void {
    if (this._isFinished) return;
    this._isFinished = true;
    const cb = buildStoryExitCallback({ displayType: StoryDisplayType.OneShot });
    this.host.onExit?.({
      displayType: StoryDisplayType.OneShot,
      suppressNativeCallback: false,
      hasCallbackArg: cb.hasCallbackArg,
      callbackArg: cb.callbackArg,
      isSkipped: false,
      isSaved: false,
      userNameChanged: false,
    });
  }
}

// ============================================================================
// 4. General Queue (`481`)
// ============================================================================

export interface StoryTurnGeneralQueueOptions extends StoryTurnQueueBaseOptions {
  /** Voice cue triggered by `481` (`DISPLAY_PLAY_GENERAL_STORY`). */
  readonly voiceName?: string;
}

export class StoryTurnGeneralQueue extends StoryTurnQueueBase {
  public readonly displayType = StoryDisplayType.General;
  public readonly voiceName?: string;
  private voiceChecked = false;
  private voiceExists = false;
  private sawVoicePlaying = false;
  private voiceCallbackEmitted = false;

  constructor(options: StoryTurnGeneralQueueOptions) {
    super(options);
    this.voiceName = options.voiceName;
  }

  public override step(dt: number): void {
    // Native `481` voice callback contract (`StorySceneLayer` L20480-20545 & L21903-21948):
    // - Check if voice `.hca` exists; if NOT, emit `nativeCallback(voice)` IMMEDIATELY.
    // - If exists, wait for `isVoicePlaying()` transition `true -> false` then emit `nativeCallback(voice)`.
    if (this.voiceName && !this.voiceChecked) {
      this.voiceChecked = true;
      this.voiceExists = this.host.hasVoice ? this.host.hasVoice(this.voiceName) : false;
      if (!this.voiceExists) {
        this.emitGeneralVoiceDone();
      }
    }

    if (this.voiceName && this.voiceExists && !this.voiceCallbackEmitted) {
      const playing = this.host.isVoicePlaying?.() ?? false;
      if (playing) {
        this.sawVoicePlaying = true;
      } else if (this.sawVoicePlaying) {
        this.emitGeneralVoiceDone();
      }
    }

    super.step(dt);
  }

  /** Explicitly notifies that the General `481` voice has finished playing. */
  public notifyVoiceEnded(): void {
    if (this.voiceName && !this.voiceCallbackEmitted) {
      this.emitGeneralVoiceDone();
    }
  }

  private emitGeneralVoiceDone(): void {
    if (this.voiceCallbackEmitted) return;
    this.voiceCallbackEmitted = true;
    const cb = buildStoryExitCallback({
      displayType: StoryDisplayType.General,
      voiceName: this.voiceName,
    });
    this.host.onExit?.({
      displayType: StoryDisplayType.General,
      suppressNativeCallback: false,
      hasCallbackArg: cb.hasCallbackArg,
      callbackArg: cb.callbackArg,
      isSkipped: false,
      isSaved: false,
      userNameChanged: false,
    });
  }

  protected override gotoNextScene(): void {
    if (this._isFinished) return;
    this._isFinished = true;
    if (!this.voiceName) {
      const cb = buildStoryExitCallback({ displayType: StoryDisplayType.General });
      this.host.onExit?.({
        displayType: StoryDisplayType.General,
        suppressNativeCallback: false,
        hasCallbackArg: cb.hasCallbackArg,
        callbackArg: cb.callbackArg,
        isSkipped: false,
        isSaved: false,
        userNameChanged: false,
      });
    } else if (!this.voiceExists && !this.voiceCallbackEmitted) {
      this.emitGeneralVoiceDone();
    }
  }
}

// ============================================================================
// Factory (`StoryTurnManager::createTurnQueue @ 0xc71408`)
// ============================================================================

export type CreateStoryTurnQueueOptions =
  | ({ readonly displayType: StoryDisplayType.Adv } & StoryTurnAdvQueueOptions)
  | ({ readonly displayType: StoryDisplayType.BranchAdv } & StoryTurnBranchAdvQueueOptions)
  | ({ readonly displayType: StoryDisplayType.OneShot } & StoryTurnOneShotQueueOptions)
  | ({ readonly displayType: StoryDisplayType.General } & StoryTurnGeneralQueueOptions);

export function createStoryTurnQueue(options: CreateStoryTurnQueueOptions): StoryTurnQueueBase {
  switch (options.displayType) {
    case StoryDisplayType.Adv:
      return new StoryTurnAdvQueue(options);
    case StoryDisplayType.BranchAdv:
      return new StoryTurnBranchAdvQueue(options);
    case StoryDisplayType.OneShot:
      return new StoryTurnOneShotQueue(options);
    case StoryDisplayType.General:
      return new StoryTurnGeneralQueue(options);
  }
}
