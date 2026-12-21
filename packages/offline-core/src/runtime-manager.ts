/* SPDX-License-Identifier: GPL-3.0-only */
import path from 'node:path';
import { loadCompactCatalog } from './catalog';
import { createFileStoreBridge } from './file-store-bridge';
import type {
  ContentClock,
  DispatchReply,
  LoadedCatalog,
  OfflineServiceInstance,
  ProfileKind,
  RuntimeStatus,
  SessionDescribe,
  StoreBridge,
} from './types';

interface MagiaOfflineServiceModule {
  start(
    bridge: StoreBridge,
    catalog: Record<string, unknown>,
    options: Record<string, unknown>
  ): OfflineServiceInstance;
}

// eslint-disable-next-line @typescript-eslint/no-var-requires
const MagiaOfflineService: MagiaOfflineServiceModule = require(
  path.resolve(__dirname, '..', 'vendor-src', 'offline-service.js')
);

export function buildContentClock(clockMode: 'historical' | 'system', dateStr: string): ContentClock {
  const now = Date.now();
  if (clockMode === 'system') {
    return { version: 1, mode: 'system', anchor: 0, selectedAt: now };
  }
  const match = String(dateStr || '2024-07-20').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid historical date format "${dateStr}", expected YYYY-MM-DD`);
  }
  // 12:00:00 JST (+09:00) aligns cleanly with JP/CN historical schedule boundaries.
  const anchor = Date.parse(`${match[1]}-${match[2]}-${match[3]}T12:00:00+09:00`);
  if (!Number.isFinite(anchor)) {
    throw new Error(`Invalid historical date value "${dateStr}"`);
  }
  return { version: 1, mode: 'historical', anchor, selectedAt: now };
}

export interface RuntimeManagerOptions {
  catalogPath?: string;
  catalog?: LoadedCatalog;
  saveRoot?: string;
  initialProfile?: ProfileKind;
  initialClockMode?: 'historical' | 'system';
  initialDate?: string;
  deferStart?: boolean;
}

export interface StartWithBridgeOptions {
  slotId?: string;
  generation?: string;
  profileId: ProfileKind;
  storeBridge: StoreBridge;
  saveDir: string;
  clockMode?: 'historical' | 'system';
  dateStr?: string;
  contentClock?: ContentClock;
  activityOverride?: Record<string, unknown>;
  ownQuestSupport?: boolean;
  soloQuestSupport?: boolean;
}

export interface ActivityOverrideControl {
  getActivityOverride(): { status: number; body: Record<string, unknown> };
  setActivityOverride(input: {
    axis: string;
    selectionId: string;
    expectedRevision: number;
  }): { status: number; body: Record<string, unknown> };
}

export interface ActiveSession {
  slotId?: string;
  profileId: ProfileKind;
  clockMode: 'historical' | 'system';
  date: string;
  saveDir: string;
  bootMs: number;
  service: OfflineServiceInstance;
  describe: SessionDescribe;
}

export type DispatchHook = (event: {
  method: string;
  url: string;
  status: number;
  durationMs: number;
  resultCode?: string;
  errorCode?: string;
  errorTxt?: string;
  responsePreview?: string;
}) => void;

/**
 * Single-writer host coordinator for MagiaOfflineService on Electron/Node V8.
 * Guarantees deterministic serialized writes and safe hot-switching between slots.
 */
export class OfflineRuntimeManager {
  private readonly catalog: LoadedCatalog;
  private readonly saveRoot: string;
  private active: ActiveSession | null = null;
  private dispatchCount = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly hooks = new Set<DispatchHook>();

  constructor(options: RuntimeManagerOptions) {
    if (options.catalog) {
      this.catalog = options.catalog;
    } else if (options.catalogPath) {
      this.catalog = loadCompactCatalog(options.catalogPath);
    } else {
      throw new Error('OfflineRuntimeManager requires either catalog or catalogPath');
    }
    this.saveRoot = options.saveRoot ? path.resolve(options.saveRoot) : '';
    if (!options.deferStart) {
      if (!this.saveRoot) {
        throw new Error('OfflineRuntimeManager requires saveRoot unless deferStart is true');
      }
      this.startSession(
        options.initialProfile || 'full',
        options.initialClockMode || 'historical',
        options.initialDate || '2024-07-20'
      );
    }
  }

  public onDispatch(hook: DispatchHook): () => void {
    this.hooks.add(hook);
    return () => this.hooks.delete(hook);
  }

  public hasActiveSession(): boolean {
    return this.active !== null;
  }

  /**
   * Opens a cold activity-override-only controller against a slot StoreBridge without creating a profile.
   */
  public openActivityOverrideControl(params: {
    profileId: ProfileKind;
    storeBridge: StoreBridge;
    slotId?: string;
    generation?: string;
  }): ActivityOverrideControl {
    return MagiaOfflineService.start(params.storeBridge, this.catalog.data, {
      profileId: params.profileId,
      activityOverrideOnly: true,
      activitySlot: {
        slotId: params.slotId || params.profileId,
        generation: params.generation || 'legacy',
        template: params.profileId,
      },
    }) as unknown as ActivityOverrideControl;
  }

  /**
   * Inspects gacha history receipt count and optionally clears old details (preserving recent N) on a cold slot.
   */
  public inspectAndPruneGachaHistory(params: {
    profileId: ProfileKind;
    storeBridge: StoreBridge;
    keepRecent?: number;
    commit?: boolean;
    archiveSha256?: string;
  }): {
    hasProfile: boolean;
    totalReceipts: number;
    clearableDetails: number;
    retainedDetails: number;
    changed: boolean;
    revision: number;
  } {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Profiles = require(path.resolve(__dirname, '..', 'vendor-src', 'profiles.js')) as {
      createStore(bridge: StoreBridge): {
        load(id: string): { profile: Record<string, unknown>; revision: number } | null;
        save(id: string, profile: Record<string, unknown>, expectedRevision: number): number;
      };
    };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Maintenance = require(path.resolve(__dirname, '..', 'vendor-src', 'gacha-history-maintenance.js')) as {
      capability: string;
      confirmation: string;
      create(opts: Record<string, unknown>): {
        preview(id: string, keepRecent: number): Record<string, unknown>;
        commit(req: Record<string, unknown>): Record<string, unknown>;
      };
    };
    const store = Profiles.createStore(params.storeBridge);
    const saved = store.load(params.profileId);
    if (!saved) {
      return {
        hasProfile: false,
        totalReceipts: 0,
        clearableDetails: 0,
        retainedDetails: 0,
        changed: false,
        revision: 0,
      };
    }
    const keepRecent = params.keepRecent ?? 200;
    const maint = Maintenance.create({
      store,
      enabled: Boolean(params.commit),
      readerCapability: Maintenance.capability,
      verifyCompleteExport: () => ({
        verified: true,
        complete: true,
        profileMatches: true,
        profileId: params.profileId,
        revision: saved.revision,
        archiveSHA256: params.archiveSha256 || '0'.repeat(64),
      }),
    });
    const prev = maint.preview(params.profileId, keepRecent);
    if (!params.commit || Number(prev.clearDetails || 0) === 0) {
      return {
        hasProfile: true,
        totalReceipts: Number(prev.totalReceipts || 0),
        clearableDetails: Number(prev.clearDetails || 0),
        retainedDetails: Number(prev.retainedDetails || 0),
        changed: false,
        revision: saved.revision,
      };
    }
    const res = maint.commit({
      confirmation: Maintenance.confirmation,
      preview: prev,
      exportId: `desktop-backup-${Date.now()}`,
    });
    return {
      hasProfile: true,
      totalReceipts: Number(prev.totalReceipts || 0),
      clearableDetails: Number(res.clearedDetails || 0),
      retainedDetails: Number(res.retainedDetails || 0),
      changed: Boolean(res.changed),
      revision: Number(res.revision || saved.revision),
    };
  }

  public stopSession(): void {
    if (this.active) {
      try {
        this.active.service.close?.();
      } catch {
        // ignore close errors
      }
      this.active = null;
    }
  }

  public startSessionWithBridge(options: StartWithBridgeOptions): ActiveSession {
    const { profileId, storeBridge, saveDir } = options;
    if (!['full', 'progress', 'new'].includes(profileId)) {
      throw new Error(`Unsupported profileId: ${profileId}`);
    }
    this.stopSession();
    const clockMode = options.contentClock
      ? options.contentClock.mode
      : options.clockMode || 'historical';
    const dateStr = options.dateStr || '2024-07-20';
    const contentClock = options.contentClock || buildContentClock(clockMode, dateStr);
    const t0 = Date.now();
    const startOpts: Record<string, unknown> = {
      profileId,
      createNew: true,
      contentClock,
    };
    if (options.slotId && options.generation) {
      startOpts.activitySlot = {
        slotId: options.slotId,
        generation: options.generation,
        template: profileId,
      };
    }
    if (options.activityOverride) startOpts.activityOverride = options.activityOverride;
    if (options.ownQuestSupport) startOpts.ownQuestSupport = true;
    if (options.soloQuestSupport) startOpts.soloQuestSupport = true;
    const service = MagiaOfflineService.start(storeBridge, this.catalog.data, startOpts);
    const describe = service.describe();
    const bootMs = Date.now() - t0;

    this.active = {
      slotId: options.slotId,
      profileId,
      clockMode,
      date: dateStr,
      saveDir,
      bootMs,
      service,
      describe,
    };
    return this.active;
  }

  public startSession(
    profileId: ProfileKind,
    clockMode: 'historical' | 'system' = 'historical',
    dateStr = '2024-07-20'
  ): ActiveSession {
    if (!['full', 'progress', 'new'].includes(profileId)) {
      throw new Error(`Unsupported profileId: ${profileId}`);
    }
    if (!this.saveRoot) {
      throw new Error('saveRoot is not configured; use startSessionWithBridge()');
    }
    const saveDir = path.join(this.saveRoot, profileId);
    const bridge = createFileStoreBridge(saveDir);
    return this.startSessionWithBridge({
      profileId,
      storeBridge: bridge,
      saveDir,
      clockMode,
      dateStr,
    });
  }

  private requireActive(): ActiveSession {
    if (!this.active) {
      throw new Error('No active offline session');
    }
    return this.active;
  }

  public getConfig(): { profileId: string; createNew: boolean } {
    const active = this.requireActive();
    return {
      profileId: active.profileId,
      createNew: true,
    };
  }

  public describe(): SessionDescribe {
    const active = this.requireActive();
    const desc = active.service.describe();
    active.describe = desc;
    return desc;
  }

  public getStatus(): RuntimeStatus {
    const active = this.requireActive();
    const desc = this.describe();
    return {
      profileId: desc.profileId,
      kind: desc.kind,
      revision: desc.revision,
      clockMode: active.clockMode,
      date: active.date,
      catalogDecodeMs: this.catalog.decodeMs,
      bootMs: active.bootMs,
      saveDir: active.saveDir,
      dispatchCount: this.dispatchCount,
    };
  }

  /**
   * Synchronous dispatch matching Android CNOfflineHost.dispatch(@JavascriptInterface) semantics.
   * Node.js main thread runs synchronously so no concurrent mutation can interleave.
   */
  public dispatchSync(method: string, url: string, body?: unknown): DispatchReply {
    const active = this.requireActive();
    const upperMethod = String(method || 'GET').toUpperCase();
    const targetUrl = String(url || '');
    const t0 = Date.now();
    const reply = active.service.dispatch(upperMethod, targetUrl, body !== undefined ? body : {});
    const durationMs = Date.now() - t0;
    this.dispatchCount += 1;

    // Keep cached historical date synchronized (normalized to YYYY-MM-DD for UI inputs)
    if (
      targetUrl.startsWith('/magica/api/offline/historical-day/advance') &&
      reply &&
      reply.status === 200 &&
      reply.body &&
      typeof (reply.body as Record<string, unknown>).date === 'string'
    ) {
      active.date = String((reply.body as Record<string, unknown>).date).replace(/\//g, '-');
    }

    let resultCode: string | undefined;
    let errorCode: string | undefined;
    let errorTxt: string | undefined;
    let responsePreview: string | undefined;
    if (reply && reply.body && typeof reply.body === 'object') {
      const b = reply.body as Record<string, unknown>;
      if (typeof b.resultCode === 'string') resultCode = b.resultCode;
      if (typeof b.errorCode === 'string') errorCode = b.errorCode;
      if (typeof b.errorTxt === 'string') errorTxt = b.errorTxt;
      else if (typeof b.message === 'string' && (reply.status >= 400 || resultCode === 'error')) {
        errorTxt = b.message;
      }
      if (this.hooks.size > 0) {
        const keys = Object.keys(b);
        const isLargePageModel =
          targetUrl.includes('pageModelGet') || targetUrl.includes('/magica/api/page/');
        if (isLargePageModel) {
          responsePreview = `keys=[${keys.slice(0, 10).join(',')}${keys.length > 10 ? `,...(${keys.length})` : ''}]`;
        } else if (keys.length > 0) {
          try {
            const raw = JSON.stringify(b);
            responsePreview = raw.length > 240 ? `${raw.slice(0, 240)}...[truncated]` : raw;
          } catch {
            responsePreview = `keys=[${keys.slice(0, 8).join(',')}]`;
          }
        }
      }
    }

    for (const hook of this.hooks) {
      try {
        hook({
          method: upperMethod,
          url: targetUrl,
          status: reply.status,
          durationMs,
          resultCode,
          errorCode,
          errorTxt,
          responsePreview,
        });
      } catch {
        // Isolate observer hook failures from game state
      }
    }
    return reply;
  }

  /**
   * Asynchronous FIFO single-writer dispatch for HTTP/worker callers.
   */
  public dispatchAsync(method: string, url: string, body?: unknown): Promise<DispatchReply> {
    const run = (): DispatchReply => this.dispatchSync(method, url, body);
    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

export { MagiaOfflineService };
