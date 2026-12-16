/* SPDX-License-Identifier: GPL-3.0-only */
import type {
  CommandType,
  EasingType,
  ItemAnchor,
  StoryDisplayType,
  StoryTurnQueueState,
} from './constants';

export type InlineValueTagName =
  | 'fontSize'
  | 'wait'
  | 'freeze'
  | 'bgm'
  | 'bgmFadeOut'
  | 'se'
  | 'jingle'
  | 'surround'
  | 'voice'
  | 'voiceStop'
  | 'voiceFull'
  | 'voiceFullStop'
  | 'bgEffect'
  | 'bgChangeEffect'
  | 'turnEffect'
  | 'flashEffect'
  | 'movie'
  | 'nameLeft'
  | 'nameRight'
  | 'nameCenter'
  | 'textAdd';

export type InlineCharaSubProp =
  | 'cheek'
  | 'dollLipSynch'
  | 'dollMouthOpen'
  | 'effect'
  | 'eyeClose'
  | 'face'
  | 'freeze'
  | 'lastFace'
  | 'lipSynch'
  | 'motion'
  | 'mouthOpen'
  | 'pos'
  | 'posX'
  | 'posY'
  | 'questPosY'
  | 'soulGem'
  | 'tear'
  | 'voice'
  | 'voiceFull'
  | 'voiceFullStop'
  | 'voiceStop';

export type InlineItemSubProp =
  | 'iPhoneXScale'
  | 'opacity'
  | 'posX'
  | 'posY'
  | 'questPosY'
  | 'rotation'
  | 'scale'
  | 'setVisible'
  | 'visible'
  | 'zOrder';

export interface InlineColorCommand {
  readonly kind: 'color';
  readonly tag: string;
  readonly hex: string;
  /** Present when using scoped `[textRed:文本]` syntax; omitted for parameterless `[textRed]`. */
  readonly text?: string;
  readonly charIndex: number;
}

export interface InlineValueCommand {
  readonly kind: 'value';
  readonly tag: InlineValueTagName;
  readonly value: string;
  readonly numericValue?: number;
  readonly charIndex: number;
}

export interface InlineCharaCommand {
  readonly kind: 'chara';
  readonly selectorType: 'chara' | 'name' | 'live2dName';
  readonly target: string;
  readonly charaId?: number;
  /** True when `[chara:<id>:...]` has `id` in `6000..7999` (or `<= 99999`) */
  readonly isEnemy: boolean;
  readonly props: ReadonlyArray<{ readonly prop: InlineCharaSubProp; readonly value: string }>;
  readonly charIndex: number;
}

export interface InlineItemCommand {
  readonly kind: 'item';
  readonly path: string;
  readonly props: ReadonlyArray<{ readonly prop: InlineItemSubProp; readonly value: string }>;
  readonly charIndex: number;
}

export type InlineCommand =
  | InlineColorCommand
  | InlineValueCommand
  | InlineCharaCommand
  | InlineItemCommand;

export interface TextSegment {
  readonly text: string;
  readonly color?: string;
  readonly fontSize?: number;
  readonly startCharIndex: number;
  readonly endCharIndex: number;
}

export interface ParsedTextResult {
  readonly rawText: string;
  readonly plainText: string;
  readonly segments: readonly TextSegment[];
  readonly commands: readonly InlineCommand[];
  readonly lineCount: number;
  readonly ignoredTags: readonly string[];
}

// ============================================================================
// Action DSL AST & Evaluation
// ============================================================================

export interface ActionPoint {
  readonly x: number;
  readonly y: number;
}

export interface ActionEasingSpec {
  readonly easing?: EasingType;
  readonly easingParam?: number;
}

export interface SequenceActionNode {
  readonly verb: 'sequence';
  readonly actions: readonly ActionNode[];
}

export interface SpawnActionNode {
  readonly verb: 'spawn';
  readonly actions: readonly ActionNode[];
}

export interface MoveToActionNode extends ActionEasingSpec {
  readonly verb: 'moveTo';
  readonly duration: number;
  readonly posX: number;
  readonly posY: number;
}

export interface MoveByActionNode extends ActionEasingSpec {
  readonly verb: 'moveBy';
  readonly duration: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface ScaleToActionNode extends ActionEasingSpec {
  readonly verb: 'scaleTo';
  readonly duration: number;
  readonly scale: number;
}

export interface FadeToActionNode extends ActionEasingSpec {
  readonly verb: 'fadeTo';
  readonly duration: number;
  readonly opacity: number;
}

export interface SplineToActionNode extends ActionEasingSpec {
  readonly verb: 'splineTo';
  readonly duration: number;
  readonly points: readonly ActionPoint[];
  readonly tension: number;
}

export type ActionNode =
  | SequenceActionNode
  | SpawnActionNode
  | MoveToActionNode
  | MoveByActionNode
  | ScaleToActionNode
  | FadeToActionNode
  | SplineToActionNode;

export interface ActionTargetState {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly opacity: number;
}

// ============================================================================
// Raw JSON Schema Types
// ============================================================================

export interface RawSkipTransition {
  readonly from?: string;
  readonly to?: string;
  readonly canSkip?: boolean | number;
}

export interface RawSelectItem {
  readonly textSelect?: string;
  readonly group?: string;
  readonly alternativeId?: number;
}

export interface RawWitchAppear {
  readonly witchBg?: string;
  readonly witchName?: string;
  readonly effect?: string;
}

export interface RawArmatureItem {
  readonly filePath?: string;
  readonly armatureId?: string | number;
  readonly animation?: string | readonly string[];
  readonly zOrder?: string;
}

export interface RawItemEntry {
  readonly path?: string;
  readonly base64?: string;
  readonly visible?: string;
  readonly setVisible?: number | boolean;
  readonly posX?: number;
  readonly posY?: number;
  readonly questPosY?: number;
  readonly zOrder?: string;
  readonly scale?: number;
  readonly iPhoneXScale?: number;
  readonly opacity?: number;
  readonly rotation?: number;
  readonly anchor?: string;
  readonly action?: Record<string, unknown>;
}

export interface RawCharaEntry {
  readonly id?: number;
  readonly name?: string;
  readonly live2dName?: string;
  readonly cutInId?: number;
  readonly pos?: number;
  readonly posX?: number;
  readonly posY?: number;
  readonly questPosY?: number;
  readonly zOrder?: number | string;
  readonly scale?: number;
  readonly flippedX?: number | boolean;
  readonly motion?: number;
  readonly motionList?: readonly number[];
  readonly face?: string;
  readonly cheek?: number;
  readonly eyeClose?: number | boolean;
  readonly mouthOpen?: number | boolean;
  readonly dollMouthOpen?: number | boolean;
  readonly tear?: number | boolean;
  readonly soulGem?: number | boolean;
  readonly lipSynch?: number | boolean;
  readonly dollLipSynch?: number | boolean;
  readonly freeze?: number | boolean;
  readonly live2dParam?: Record<string, number>;
  readonly effect?: string;
  readonly slideIn?: string;
  readonly slideOut?: string;
  readonly action?: Record<string, unknown>;
  readonly voice?: string;
  readonly voiceStop?: string;
  readonly voiceFull?: string;
  readonly voiceFullAuto?: string;
  readonly voiceFullStop?: string;
  readonly textHome?: string;
  readonly textHomeStatus?: string;
}

export type RawStoryTurn = Record<string, unknown>;

export interface RawStoryDocument {
  readonly version?: number;
  readonly story?: Record<string, readonly RawStoryTurn[]> | readonly RawStoryTurn[];
  readonly skipTransitionList?: readonly RawSkipTransition[];
}

// ============================================================================
// Compiled Story IR
// ============================================================================

export type SpeakerSide = 'left' | 'center' | 'right' | 'narration' | 'fnarration';

export interface CompiledSelectItem {
  readonly textSelect: string;
  readonly parsedText: ParsedTextResult;
  readonly group: string;
  readonly alternativeId?: number;
}

export interface CompiledArmatureItem {
  readonly filePath: string;
  readonly armatureId: string;
  readonly animations: readonly string[];
  readonly zOrderRaw?: string;
  readonly layoutOrder: number;
}

export interface CompiledItemPayload {
  readonly path: string;
  readonly base64?: string;
  readonly visible?: string;
  readonly setVisible?: number;
  readonly posX?: number;
  readonly posY?: number;
  readonly questPosY?: number;
  readonly zOrderRaw?: string;
  readonly layoutOrder: number;
  readonly scale?: number;
  readonly iPhoneXScale?: number;
  readonly opacity?: number;
  readonly rotation?: number;
  readonly anchorRaw?: string;
  readonly anchor: ItemAnchor;
  readonly action?: ActionNode | null;
}

export interface CompiledCharaMeta {
  readonly id: number;
  readonly isEnemy: boolean;
  readonly name?: string;
  readonly live2dName?: string;
  readonly cutInId?: number;
}

export interface StoryTurnCommand {
  readonly unit: CommandType;
  readonly key: string;
  readonly priority: number;
  readonly isParallel: boolean;
  readonly value: unknown;
  /** True for commands synthesized by the parser (e.g. textClear, chara.reset, item.reset, messageEnd) */
  readonly synthetic?: boolean;
  /** True for commands injected after descending priority sort (messageEnd, narrationStart, autoTurnLast, autoTime) */
  readonly postSort?: boolean;
  /** Optional quest mode scoping: 'normal' skips in Quest(262), 'quest' runs ONLY in Quest(262) */
  readonly questScope?: 'normal' | 'quest';
  /** Character metadata when `unit === CommandType.Chara` */
  readonly chara?: CompiledCharaMeta;
}

export interface StoryLogEntry {
  readonly side: SpeakerSide;
  readonly speakerName: string;
  readonly text: string;
  readonly parsedText: ParsedTextResult;
  readonly voice?: string;
  readonly voiceFull?: string;
  readonly groupName: string;
  readonly turnIndex: number;
  readonly fromSkipBackfill?: boolean;
}

export interface StoryTurn {
  readonly index: number;
  readonly commands: readonly StoryTurnCommand[];
  readonly autoTurnNoDelay: boolean;
  /** Pre-extracted log snapshot for this turn (used by StoryLog and BranchAdv executeLogCommand) */
  readonly logSnapshot?: Omit<StoryLogEntry, 'groupName' | 'turnIndex' | 'fromSkipBackfill'>;
  readonly ignoredKeys: readonly string[];
}

export interface CompiledStoryGroup {
  readonly name: string;
  readonly turns: readonly StoryTurn[];
}

export interface SkipTransitionRule {
  readonly from: string;
  readonly to?: string;
  readonly canSkip: boolean;
}

export interface ParsedStoryStats {
  readonly groupCount: number;
  readonly turnCount: number;
  readonly commandCount: number;
  readonly ignoredTurnKeys: number;
  readonly ignoredInlineTags: number;
}

export interface ParsedStoryData {
  readonly version: number;
  readonly groups: Readonly<Record<string, CompiledStoryGroup>>;
  readonly firstGroupName: string;
  readonly skipTransitions: readonly SkipTransitionRule[];
  readonly stats: ParsedStoryStats;
}

export interface ParseStoryOptions {
  readonly userName?: string;
  readonly displayType?: StoryDisplayType;
  readonly storyId?: string;
}

// ============================================================================
// Turn Queue, Host Interface & Callbacks
// ============================================================================

export type CommandExecResult = 'sync' | 'async' | void;

export interface StoryCommandExecContext {
  readonly displayType: StoryDisplayType;
  readonly isQuest: boolean;
  readonly groupName: string;
  readonly turnIndex: number;
  readonly commandIndex: number;
  readonly state: StoryTurnQueueState;
  readonly isAuto: boolean;
  readonly userName: string;
}

export interface BranchAlternativeState {
  readonly visible: boolean;
  readonly selectedCount: number;
}

export type BranchStateMap = Readonly<Record<number, BranchAlternativeState>>;

export interface PresentedSelectOption extends CompiledSelectItem {
  readonly isSelected: boolean;
}

export interface AdvExitCallbackPayload {
  readonly userName?: string;
  readonly isSkipped: boolean;
  readonly isSaved: boolean;
}

export interface BranchAdvExitCallbackPayload {
  readonly alternativeIdList: number[];
}

export interface StoryExitResult {
  readonly displayType: StoryDisplayType;
  readonly suppressNativeCallback: boolean;
  readonly hasCallbackArg: boolean;
  readonly callbackArg: AdvExitCallbackPayload | BranchAdvExitCallbackPayload | string | undefined;
  readonly isSkipped: boolean;
  readonly isSaved: boolean;
  readonly userNameChanged: boolean;
  readonly userName?: string;
  readonly saveData?: StorySaveData;
}

export interface StoryUnitHost {
  /** Execute a story command. Return `'async'` to pause the queue until `queue.finishCommand()` is called. */
  onCommand?(cmd: StoryTurnCommand, ctx: StoryCommandExecContext): CommandExecResult;
  /** Called when player taps while commands are still running (fast-forward typewriter/animations). */
  onTouchEnded?(): void;
  /** Called when a dialogue/narration line (or skipped branch backfill) is logged. */
  onLogEntry?(entry: StoryLogEntry): void;
  /** Called when a `select` command waits for user branch selection. */
  onSelectPrompt?(options: readonly PresentedSelectOption[]): void;
  /** Called when `inputText: "userName"` needs player input (only when userName is empty). */
  onInputTextPrompt?(field: string): void;
  /** Called when AUTO mode toggles. */
  onAutoModeChanged?(enabled: boolean): void;
  /** Called when a turn begins. */
  onTurnStart?(groupName: string, turnIndex: number, turn: StoryTurn): void;
  /** Called when active group changes. */
  onGroupChange?(fromGroup: string, toGroup: string): void;
  /** Returns true while voice playback is active (AUTO mode waits until this returns false). */
  isVoicePlaying?(): boolean;
  /** Used by General (481) mode to check whether `<voice>_hca.hca` exists before waiting. */
  hasVoice?(voiceName: string): boolean;
  /** Called on normal/skip/save Adv exit ONLY when NOT inside Prologue. */
  onStopAudioOnExit?(): void;
  /** Called when the story queue finishes. */
  onExit?(result: StoryExitResult): void;
}

// ============================================================================
// Save Data, Prologue & Layout Types
// ============================================================================

export interface StorySaveData {
  readonly storyId: string;
  readonly userName: string;
  readonly canSkip: boolean;
  readonly canAuto: boolean;
  readonly canOpenLog: boolean;
  readonly canSave: boolean;
}

export type PrologueStepType = 'story' | 'quest';

export interface PrologueStep {
  readonly step: number;
  readonly type: PrologueStepType;
  readonly target: string;
  readonly notifySignal: string;
}

export type StoryLayoutProfile = 'cn' | 'jp';
