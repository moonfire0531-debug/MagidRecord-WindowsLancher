/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Desktop host controller for the upstream 1.8.2 launcher overlay (vendor-overlay/)
 * plus Windows desktop extensions (resource pack inventory/import, expansion guard,
 * save editor handoff, story-studio editor, and CNHistoryReminderPolicy).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkSlotExpansionGuard,
  scanExpansionsDir,
  type DiscoveredExpansion,
  type ExpansionGuardResult,
} from '@magia/expansion-loader';
import type { ContentClock, OfflineRuntimeManager } from '@magia/offline-core';
import {
  importLocalPackFile,
  ResourceDownloadManager,
  scanExternalPacks,
  type DownloaderStateSnapshot,
  type MirrorEndpoint,
  type PackImportResult,
  type PackInventoryReport,
  type SignedResourceManifest,
} from '@magia/resource-downloader';
import {
  evaluateHistoryReminder,
  HISTORICAL_MAX_ANCHOR_MS,
  HISTORICAL_MIN_ANCHOR_MS,
  type HistoryReminderAdvice,
  type SlotLibrary,
  type SlotSummary,
  type SlotTemplate,
} from '@magia/slot-store';

export type QuestSupportMode = 'friend' | 'own' | 'solo';

export interface LaunchRequest {
  readonly slotId: string;
  readonly template: SlotTemplate;
  readonly contentClock: ContentClock;
  readonly draftTime: string;
  readonly ownQuestSupport: boolean;
  readonly soloQuestSupport: boolean;
}

export interface LauncherHostCallbacks {
  onLaunchGame: (req: LaunchRequest) => Promise<void> | void;
  onBackToGame?: () => Promise<void> | void;
  onOpenSaveEditor?: (slotId: string) => Promise<void> | void;
  onOpenStoryStudio?: () => Promise<void> | void;
  onPickImportArchive?: () => Promise<string | null>;
  onPickExportArchive?: (suggestedName: string) => Promise<string | null>;
  onPickLocalPack?: () => Promise<string | null>;
  onPromptText?: (title: string, defaultValue: string) => Promise<string | null>;
  onConfirmAction?: (title: string, message: string) => Promise<boolean>;
  onPacksReloaded?: () => void;
  onStateChanged?: (snapshot: DesktopLauncherSnapshot) => void;
}

export interface LauncherControllerOptions {
  readonly slotLibrary: SlotLibrary;
  readonly runtimeManager: OfflineRuntimeManager;
  readonly calendarPath: string;
  readonly externalPacksDir: string;
  readonly downloadStagingDir?: string;
  readonly bindingPath?: string;
  readonly expansionsDir: string;
  readonly mirrors?: readonly MirrorEndpoint[];
  readonly manifestPublicKeyPem?: string;
  readonly callbacks: LauncherHostCallbacks;
  readonly canClose?: boolean;
}

export type LauncherDownloadAction =
  | { readonly action: 'probeMirrors'; readonly probePath?: string }
  | { readonly action: 'setMirror'; readonly mirrorId: string | null }
  | { readonly action: 'setSingleThread'; readonly enabled: boolean }
  | { readonly action: 'start'; readonly fileNames?: readonly string[] }
  | { readonly action: 'pause' }
  | { readonly action: 'resume' }
  | { readonly action: 'cancel' }
  | { readonly action: 'retryPack'; readonly fileName: string; readonly clearPart?: boolean }
  | {
      readonly action: 'setManifest';
      readonly manifest: SignedResourceManifest;
      readonly mirrors?: readonly MirrorEndpoint[];
      readonly skipVerify?: boolean;
    };

export interface DesktopLauncherSnapshot {
  readonly token: string;
  readonly overlayState: Record<string, unknown>;
  readonly packs: PackInventoryReport;
  readonly downloader: DownloaderStateSnapshot;
  readonly expansions: readonly DiscoveredExpansion[];
  readonly expansionGuard: ExpansionGuardResult;
  readonly historyReminder: HistoryReminderAdvice | null;
}

const DEFAULT_TIME = '2024/06/08 16:00:00';
const BUILTIN_IDS = new Set(['new', 'progress', 'full']);

function formatUtcStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function parseDraftToAnchorMs(draft: string): number {
  const m = String(draft || '').match(/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return Date.UTC(2024, 5, 8, 16, 0, 0);
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
  if (!Number.isFinite(ms)) return Date.UTC(2024, 5, 8, 16, 0, 0);
  return Math.max(HISTORICAL_MIN_ANCHOR_MS, Math.min(HISTORICAL_MAX_ANCHOR_MS, ms));
}

export class LauncherController {
  public readonly token: string;
  private readonly slotLibrary: SlotLibrary;
  private readonly runtimeManager: OfflineRuntimeManager;
  private readonly externalPacksDir: string;
  private readonly bindingPath?: string;
  private readonly expansionsDir: string;
  private readonly callbacks: LauncherHostCallbacks;
  private readonly calendarBrowser: Record<string, unknown>;
  public readonly downloadManager: ResourceDownloadManager;

  private sequence = 0;
  private canClose: boolean;
  private starting = false;
  private slotBusy = false;
  private message = '本地资源已就绪，选择档案与历史日期后即可进入。';
  private slotMessage = '';
  private uiScale = 100;
  private questSupportMode: QuestSupportMode = 'friend';
  private calendarRequestId = 0;
  private calendarMessage = '';

  private activityOverrideCache: Record<string, unknown> | null = null;
  private activityOverrideSlotId = '';
  private activityOverrideBusy = false;
  private activityOverrideCompletion = 0;
  private activityOverrideError = '';
  private activityOverrideErrorCode = '';

  private presetRequestCompletion = 0;
  private presetRequestTarget = '';
  private presetRequestAccepted = true;

  private reminderHistory = new Map<string, { lastCount: number; lastAt: number }>();

  constructor(options: LauncherControllerOptions) {
    this.token = crypto.randomBytes(8).toString('hex');
    this.slotLibrary = options.slotLibrary;
    this.runtimeManager = options.runtimeManager;
    this.externalPacksDir = path.resolve(options.externalPacksDir);
    this.bindingPath = options.bindingPath ? path.resolve(options.bindingPath) : undefined;
    this.expansionsDir = path.resolve(options.expansionsDir);
    this.callbacks = options.callbacks;
    this.canClose = options.canClose ?? true;

    let cal: Record<string, unknown> = {
      browserVersion: 1,
      defaultAt: DEFAULT_TIME,
      firstDay: '2017/08/22',
      lastDay: '2024/07/31',
      lastAt: '2024/07/31 14:59:59',
      library: [],
    };
    try {
      if (fs.existsSync(options.calendarPath)) {
        cal = JSON.parse(fs.readFileSync(options.calendarPath, 'utf8')) as Record<string, unknown>;
      }
    } catch {
      // fallback empty library
    }
    this.calendarBrowser = cal;

    const stagingDir = options.downloadStagingDir
      ? path.resolve(options.downloadStagingDir)
      : path.join(path.dirname(this.expansionsDir), 'download-staging');
    this.downloadManager = new ResourceDownloadManager({
      externalPacksDir: this.externalPacksDir,
      stagingDir,
      mirrors: options.mirrors,
      manifestPublicKeyPem: options.manifestPublicKeyPem,
      onStateChanged: () => {
        this.emitState();
      },
      onPackInstalled: (info) => {
        this.callbacks.onPacksReloaded?.();
        this.message = `在线资源包 ${info.fileName} 已校验并原子入库，VFS 已热重载。`;
        this.emitState();
      },
    });
  }

  public setCanClose(canClose: boolean): void {
    this.canClose = canClose;
    this.emitState();
  }

  public setMessage(msg: string, slotMsg?: string): void {
    this.message = msg;
    if (slotMsg !== undefined) this.slotMessage = slotMsg;
    this.emitState();
  }

  public getSelectedSlot(): SlotSummary {
    return this.slotLibrary.getSlot(this.slotLibrary.getSelectedSlotId());
  }

  private getDraftTimeForSlot(slot: SlotSummary): string {
    if (slot.preferences.draft) return slot.preferences.draft;
    if (slot.preferences.calendar) return formatUtcStamp(slot.preferences.calendar.anchor);
    return typeof this.calendarBrowser.defaultAt === 'string'
      ? this.calendarBrowser.defaultAt
      : DEFAULT_TIME;
  }

  private refreshActivityOverride(slotId: string): void {
    const slot = this.slotLibrary.getSlot(slotId);
    if (this.slotLibrary.getActiveWriterSlotId() !== null) {
      // Runtime holds active writer lease; release is caller's responsibility before entering launcher
      this.activityOverrideError = '请先退出游戏对局后再切换独立入口';
      this.activityOverrideErrorCode = 'slot_writer_active';
      this.activityOverrideCompletion += 1;
      return;
    }
    const lease = this.slotLibrary.acquireWriter(slot.id);
    try {
      const ctrl = this.runtimeManager.openActivityOverrideControl({
        profileId: slot.template,
        storeBridge: lease.storeBridge,
        slotId: slot.id,
        generation: slot.generation,
      });
      const res = ctrl.getActivityOverride();
      if (res && res.status === 200 && res.body) {
        this.activityOverrideCache = res.body;
        this.activityOverrideSlotId = slot.id;
        this.activityOverrideError = '';
        this.activityOverrideErrorCode = '';
      } else {
        this.activityOverrideCache = null;
        this.activityOverrideError = '入口资料读取失败';
        this.activityOverrideErrorCode = String((res?.body as Record<string, unknown>)?.errorCode || 'read_failed');
      }
    } catch (err) {
      this.activityOverrideCache = null;
      this.activityOverrideError = err instanceof Error ? err.message : String(err);
      this.activityOverrideErrorCode = 'activity_override_error';
    } finally {
      lease.release();
      this.activityOverrideBusy = false;
      this.activityOverrideCompletion += 1;
    }
  }

  private updateActivityOverride(
    slotId: string,
    axis: string,
    selectionId: string,
    expectedRevision: number
  ): void {
    const slot = this.slotLibrary.getSlot(slotId);
    const lease = this.slotLibrary.acquireWriter(slot.id);
    try {
      const ctrl = this.runtimeManager.openActivityOverrideControl({
        profileId: slot.template,
        storeBridge: lease.storeBridge,
        slotId: slot.id,
        generation: slot.generation,
      });
      const res = ctrl.setActivityOverride({ axis, selectionId, expectedRevision });
      if (res && res.status === 200 && res.body) {
        this.activityOverrideCache = res.body;
        this.activityOverrideSlotId = slot.id;
        this.activityOverrideError = '';
        this.activityOverrideErrorCode = '';
      } else {
        const body = (res?.body || {}) as Record<string, unknown>;
        this.activityOverrideError = String(body.errorTxt || body.errorCode || '入口保存失败');
        this.activityOverrideErrorCode = String(body.errorCode || 'set_failed');
        // Refresh latest state on conflict
        const fresh = ctrl.getActivityOverride();
        if (fresh?.status === 200 && fresh.body) {
          this.activityOverrideCache = fresh.body;
          this.activityOverrideSlotId = slot.id;
        }
      }
    } catch (err) {
      this.activityOverrideError = err instanceof Error ? err.message : String(err);
      this.activityOverrideErrorCode = 'activity_override_error';
    } finally {
      lease.release();
      this.activityOverrideBusy = false;
      this.activityOverrideCompletion += 1;
    }
  }

  private evaluateSelectedHistoryReminder(slot: SlotSummary): HistoryReminderAdvice | null {
    if (!slot.hasCommittedHead || this.slotLibrary.getActiveWriterSlotId() !== null) return null;
    const lease = this.slotLibrary.acquireWriter(slot.id);
    try {
      const info = this.runtimeManager.inspectAndPruneGachaHistory({
        profileId: slot.template,
        storeBridge: lease.storeBridge,
        commit: false,
      });
      if (!info.hasProfile) return null;
      const prev = this.reminderHistory.get(slot.id) || { lastCount: 0, lastAt: 0 };
      return evaluateHistoryReminder(info.totalReceipts, prev.lastCount, prev.lastAt);
    } catch {
      return null;
    } finally {
      lease.release();
    }
  }

  public getSnapshot(): DesktopLauncherSnapshot {
    this.sequence += 1;
    const slots = this.slotLibrary.listSlots();
    const selectedId = this.slotLibrary.getSelectedSlotId();
    const selected = slots.find((s) => s.id === selectedId) || slots[0];
    const draftTime = this.getDraftTimeForSlot(selected);

    const packs = scanExternalPacks(this.externalPacksDir, { bindingPath: this.bindingPath });
    const expansions = scanExpansionsDir(this.expansionsDir);
    const expansionGuard = checkSlotExpansionGuard(selected.enabledExpansions, expansions);
    const historyReminder = this.evaluateSelectedHistoryReminder(selected);

    const canEnter =
      !this.starting &&
      !this.slotBusy &&
      packs.missingRequired.length === 0 &&
      expansionGuard.allowed;

    const effectiveMessage = !expansionGuard.allowed
      ? `缺少必需玩法扩展包：${expansionGuard.blocking.map((b) => b.id).join(', ')}，已阻止启动以保护存档。`
      : packs.missingRequired.length > 0
        ? `缺少必需本地资源包：${packs.missingRequired.join(', ')}，请在右上角「资源包管理」中导入。`
        : historyReminder?.due && historyReminder.message
          ? historyReminder.message
          : this.message;

    const overlaySlots = slots.map((s) => ({
      id: s.id,
      label: s.label,
      template: s.template,
      builtin: BUILTIN_IDS.has(s.id),
      revision: s.revision,
      hasBackup: s.hasBackup,
      error: null,
      diagnostic: false,
      canRecover: s.hasBackup,
      recoveryMessage: '',
    }));

    const overlayState: Record<string, unknown> = {
      version: 1,
      token: this.token,
      sequence: this.sequence,
      title: '魔法纪录 · 桌面端本地游玩',
      message: effectiveMessage,
      selectedPreset: selected.id,
      canEnter,
      canClose: this.canClose,
      starting: this.starting,
      slotBusy: this.slotBusy,
      canManage: !this.starting && !this.slotBusy && this.slotLibrary.getActiveWriterSlotId() === null,
      slotMessage: this.slotMessage,
      uiScale: this.uiScale,
      ownQuestSupport: this.questSupportMode === 'own',
      soloQuestSupport: this.questSupportMode === 'solo',
      slots: overlaySlots,
      presetRequestCompletion: this.presetRequestCompletion,
      presetRequestTarget: this.presetRequestTarget,
      presetRequestAccepted: this.presetRequestAccepted,
      activityOverride:
        this.activityOverrideSlotId === selected.id ? this.activityOverrideCache : null,
      activityOverrideBusy: this.activityOverrideBusy,
      activityOverrideCompletion: this.activityOverrideCompletion,
      activityOverrideError: this.activityOverrideError,
      activityOverrideErrorCode: this.activityOverrideErrorCode,
      calendar: {
        input: draftTime,
        requestId: this.calendarRequestId,
        message: this.calendarMessage,
        browser: this.calendarBrowser,
      },
      palette: {
        panel: '#241b2e',
        text: '#f5eef8',
        accent: '#e26b9f',
        border: '#4f3a63',
      },
      text: {
        intro: '选择本地存档槽位与历史日期（2017/08/22 - 2024/07/31）',
        profiles: '存档管理',
        newTitle: '新号',
        newDescription: '从零开始体验',
        partialTitle: '100级进度',
        progressDescription: '内置进度档（可直接游玩活动与剧情）',
        fullTitle: '全解锁',
        fullDescription: '全图鉴角色与记忆畅玩',
        note: '',
        enter: '进入本地游玩',
        back: '返回游戏',
      },
    };

    return {
      token: this.token,
      overlayState,
      packs,
      downloader: this.downloadManager.getSnapshot(),
      expansions,
      expansionGuard,
      historyReminder,
    };
  }

  private emitState(): DesktopLauncherSnapshot {
    const snap = this.getSnapshot();
    this.callbacks.onStateChanged?.(snap);
    return snap;
  }

  public async handleOverlayCommand(rawJson: string): Promise<DesktopLauncherSnapshot> {
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      return this.getSnapshot();
    }
    if (payload.token && payload.token !== this.token) {
      return this.getSnapshot();
    }
    const command = String(payload.command || '');
    const preset = String(payload.preset || this.slotLibrary.getSelectedSlotId());
    const action = String(payload.action || '');

    switch (command) {
      case 'ready': {
        this.refreshActivityOverride(this.slotLibrary.getSelectedSlotId());
        return this.emitState();
      }
      case 'setUiScale': {
        const val = Number(payload.uiScale);
        if (Number.isInteger(val) && val >= 25 && val <= 150) {
          this.uiScale = val;
        }
        return this.emitState();
      }
      case 'setQuestSupport': {
        if (action === 'own' || action === 'solo' || action === 'friend') {
          this.questSupportMode = action;
          this.message =
            action === 'own'
              ? '已切换为「使用我的助战」。'
              : action === 'solo'
                ? '已切换为「不使用支援」（允许无支援关卡直入编队）。'
                : '已恢复默认支援选择。';
        }
        return this.emitState();
      }
      case 'selectPreset': {
        const reqId = Number(payload.presetRequestId || 0);
        this.presetRequestCompletion = reqId;
        this.presetRequestTarget = preset;
        try {
          this.slotLibrary.selectSlot(preset);
          this.presetRequestAccepted = true;
          this.activityOverrideCache = null;
          this.activityOverrideSlotId = '';
          this.slotMessage = '';
          this.refreshActivityOverride(preset);
        } catch (err) {
          this.presetRequestAccepted = false;
          this.slotMessage = err instanceof Error ? err.message : String(err);
        }
        return this.emitState();
      }
      case 'calendarPreview': {
        const timeStr = String(payload.time || DEFAULT_TIME);
        const reqId = Number(payload.requestId || 0);
        this.calendarRequestId = reqId;
        try {
          const slot = this.getSelectedSlot();
          const anchor = parseDraftToAnchorMs(timeStr);
          this.slotLibrary.setPreferences(slot.id, {
            calendar: {
              version: 1,
              mode: 'historical',
              anchor,
              selectedAt: Date.now(),
            },
            draft: timeStr,
          });
          this.calendarMessage = `已预览 ${timeStr.slice(0, 16)}`;
        } catch (err) {
          this.calendarMessage = err instanceof Error ? err.message : String(err);
        }
        return this.emitState();
      }
      case 'activityOverrideGet': {
        this.refreshActivityOverride(preset);
        return this.emitState();
      }
      case 'activityOverrideSet': {
        this.updateActivityOverride(
          preset,
          String(payload.axis || ''),
          String(payload.selectionId || ''),
          Number(payload.expectedRevision || 0)
        );
        return this.emitState();
      }
      case 'deleteProfiles': {
        const selections = Array.isArray(payload.selections)
          ? (payload.selections as Array<{ id?: string }>)
          : [];
        if (selections.length > 0) {
          const ok =
            payload.confirmed === true
              ? true
              : this.callbacks.onConfirmAction
                ? await this.callbacks.onConfirmAction(
                    '删除存档',
                    `确认永久删除选中的 ${selections.length} 个独立存档吗？此操作不可撤销。`
                  )
                : true;
          if (ok) {
            let deleted = 0;
            for (const row of selections) {
              if (row.id && !BUILTIN_IDS.has(row.id)) {
                try {
                  this.slotLibrary.deleteSlot(row.id);
                  deleted += 1;
                } catch {
                  // skip protected
                }
              }
            }
            this.slotMessage = `已删除 ${deleted} 个存档。`;
            this.refreshActivityOverride(this.slotLibrary.getSelectedSlotId());
          }
        }
        return this.emitState();
      }
      case 'manageProfile': {
        await this.handleManageProfile(
          preset,
          action,
          typeof payload.promptValue === 'string' ? payload.promptValue : undefined,
          payload.confirmed === true
        );
        return this.emitState();
      }
      case 'enter': {
        const slot = this.slotLibrary.getSlot(preset);
        const expansions = scanExpansionsDir(this.expansionsDir);
        const guard = checkSlotExpansionGuard(slot.enabledExpansions, expansions);
        if (!guard.allowed) {
          this.message = `缺少必需玩法扩展包：${guard.blocking.map((b) => b.id).join(', ')}`;
          return this.emitState();
        }
        const timeStr = String(payload.time || this.getDraftTimeForSlot(slot));
        const anchor = parseDraftToAnchorMs(timeStr);
        const contentClock: ContentClock = {
          version: 1,
          mode: 'historical',
          anchor,
          selectedAt: Date.now(),
        };
        this.slotLibrary.setPreferences(slot.id, {
          calendar: { version: 1, mode: 'historical', anchor, selectedAt: contentClock.selectedAt },
          draft: timeStr,
        });
        this.starting = true;
        this.emitState();
        try {
          await this.callbacks.onLaunchGame({
            slotId: slot.id,
            template: slot.template,
            contentClock,
            draftTime: timeStr,
            ownQuestSupport: this.questSupportMode === 'own',
            soloQuestSupport: this.questSupportMode === 'solo',
          });
        } catch (err) {
          this.message = `启动失败：${err instanceof Error ? err.message : String(err)}`;
        } finally {
          this.starting = false;
        }
        return this.emitState();
      }
      case 'back': {
        if (this.canClose && this.callbacks.onBackToGame) {
          await this.callbacks.onBackToGame();
        }
        return this.emitState();
      }
      case 'storyStudio': {
        if (this.callbacks.onOpenStoryStudio) {
          await this.callbacks.onOpenStoryStudio();
        }
        return this.getSnapshot();
      }
      default:
        return this.getSnapshot();
    }
  }

  private async handleManageProfile(
    slotId: string,
    action: string,
    promptValue?: string,
    preConfirmed = false
  ): Promise<void> {
    this.slotBusy = true;
    this.emitState();
    try {
      if (action === 'createNew' || action === 'createProgress' || action === 'createFull') {
        const template: SlotTemplate =
          action === 'createNew' ? 'new' : action === 'createProgress' ? 'progress' : 'full';
        const defaultName =
          template === 'new' ? '新号存档' : template === 'progress' ? '进度存档' : '全解锁存档';
        const name = promptValue
          ? promptValue
          : this.callbacks.onPromptText
            ? await this.callbacks.onPromptText('新建存档名称', defaultName)
            : defaultName;
        if (name && name.trim()) {
          const created = this.slotLibrary.createSlot({ template, label: name.trim(), select: true });
          this.slotMessage = `已新建并切换到「${created.label}」。`;
          this.refreshActivityOverride(created.id);
        }
      } else if (action === 'fork') {
        const src = this.slotLibrary.getSlot(slotId);
        const defaultName = `${src.label} 副本`;
        const name = promptValue
          ? promptValue
          : this.callbacks.onPromptText
            ? await this.callbacks.onPromptText('继承为新存档', defaultName)
            : defaultName;
        if (name && name.trim()) {
          const forked = this.slotLibrary.forkSlot(slotId, name.trim());
          this.slotLibrary.selectSlot(forked.id);
          this.slotMessage = `已继承为独立存档「${forked.label}」。`;
          this.refreshActivityOverride(forked.id);
        }
      } else if (action === 'rename') {
        const src = this.slotLibrary.getSlot(slotId);
        const name = promptValue
          ? promptValue
          : this.callbacks.onPromptText
            ? await this.callbacks.onPromptText('重命名存档', src.label)
            : null;
        if (name && name.trim()) {
          this.slotLibrary.renameSlot(slotId, name.trim());
          this.slotMessage = `已改名为「${name.trim()}」。`;
        }
      } else if (action === 'reset') {
        const ok = preConfirmed
          ? true
          : this.callbacks.onConfirmAction
            ? await this.callbacks.onConfirmAction(
                '清除此档进度',
                '确认清除当前槽位进度？清档前会自动保留一份可还原备份。'
              )
            : true;
        if (ok) {
          this.slotLibrary.resetSlot(slotId);
          this.slotMessage = '已清除进度（已保留清档前备份）。';
          this.refreshActivityOverride(slotId);
        }
      } else if (action === 'restore') {
        const restored = this.slotLibrary.restoreBackup(slotId);
        this.slotMessage = `已还原备份（当前版本 rev ${restored.revision}）。`;
        this.refreshActivityOverride(slotId);
      } else if (action === 'export') {
        const src = this.slotLibrary.getSlot(slotId);
        const suggested = `magia-save-${src.id}-${Date.now()}.zip`;
        const target = this.callbacks.onPickExportArchive
          ? await this.callbacks.onPickExportArchive(suggested)
          : null;
        if (target) {
          const out = this.slotLibrary.exportSlotToFile(slotId, target);
          this.slotMessage = `已导出安卓互通存档 (${(out.bytes / 1024).toFixed(1)} KiB)。`;
        }
      } else if (action === 'import') {
        const zipPath = this.callbacks.onPickImportArchive
          ? await this.callbacks.onPickImportArchive()
          : null;
        if (zipPath) {
          const imported = this.slotLibrary.importZipAsNewSlot(zipPath, { select: true });
          this.slotMessage = `已导入存档「${imported.label}」(rev ${imported.revision})。`;
          this.refreshActivityOverride(imported.id);
        }
      } else if (action === 'edit') {
        if (this.callbacks.onOpenSaveEditor) {
          await this.callbacks.onOpenSaveEditor(slotId);
          this.slotMessage = '存档编辑器窗口已打开（保存后自动回写新世代）。';
        }
      } else if (action === 'clearGachaHistory') {
        const slot = this.slotLibrary.getSlot(slotId);
        if (!slot.hasCommittedHead) {
          this.slotMessage = '当前档案尚未创建正式存档，无需清理。';
        } else {
          // Verify complete export hash first as required by gacha-history-maintenance.js
          const exported = this.slotLibrary.exportSlotToZipBuffer(slot.id);
          const archiveSha = crypto.createHash('sha256').update(exported.zipBytes).digest('hex');
          const lease = this.slotLibrary.acquireWriter(slot.id);
          try {
            const res = this.runtimeManager.inspectAndPruneGachaHistory({
              profileId: slot.template,
              storeBridge: lease.storeBridge,
              keepRecent: 200,
              commit: true,
              archiveSha256: archiveSha,
            });
            this.reminderHistory.set(slot.id, { lastCount: res.retainedDetails, lastAt: Date.now() });
            this.slotMessage = res.changed
              ? `已清理 ${res.clearableDetails} 条旧抽卡明细，保留最近 ${res.retainedDetails} 条。`
              : `当前共 ${res.totalReceipts} 条抽卡记录，无需清理。`;
          } finally {
            lease.release();
          }
        }
      }
    } catch (err) {
      this.slotMessage = `操作失败：${err instanceof Error ? err.message : String(err)}`;
    } finally {
      this.slotBusy = false;
    }
  }

  public async importLocalPack(filePath?: string): Promise<{
    imported: PackImportResult | null;
    snapshot: DesktopLauncherSnapshot;
  }> {
    const picked = filePath || (this.callbacks.onPickLocalPack ? await this.callbacks.onPickLocalPack() : null);
    if (!picked) {
      return { imported: null, snapshot: this.getSnapshot() };
    }
    const result = await importLocalPackFile(picked, this.externalPacksDir, {
      onImported: () => {
        this.callbacks.onPacksReloaded?.();
      },
    });
    this.message = `已导入资源包 ${result.importedFileName} (${(result.bytes / (1024 * 1024)).toFixed(1)} MiB) 并热重载 VFS。`;
    return { imported: result, snapshot: this.emitState() };
  }

  public async handleDownloadAction(
    req: LauncherDownloadAction
  ): Promise<DesktopLauncherSnapshot> {
    switch (req.action) {
      case 'probeMirrors':
        await this.downloadManager.probeMirrors(req.probePath);
        return this.emitState();
      case 'setMirror':
        this.downloadManager.setPreferredMirror(req.mirrorId || null);
        return this.emitState();
      case 'setSingleThread':
        this.downloadManager.setSingleThreadReliable(Boolean(req.enabled));
        return this.emitState();
      case 'start':
        this.downloadManager.startDownloads(req.fileNames);
        return this.emitState();
      case 'pause':
        this.downloadManager.pauseDownloads();
        return this.emitState();
      case 'resume':
        this.downloadManager.resumeDownloads();
        return this.emitState();
      case 'cancel':
        this.downloadManager.cancelDownloads();
        return this.emitState();
      case 'retryPack':
        this.downloadManager.retryPack(req.fileName, { clearPart: req.clearPart });
        return this.emitState();
      case 'setManifest':
        if (req.mirrors && req.mirrors.length > 0) {
          this.downloadManager.setMirrors(req.mirrors);
        }
        this.downloadManager.setManifest(req.manifest, { skipVerify: req.skipVerify });
        return this.emitState();
      default:
        return this.getSnapshot();
    }
  }
}
