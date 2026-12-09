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
  saveRoot: string;
  initialProfile?: ProfileKind;
  initialClockMode?: 'historical' | 'system';
  initialDate?: string;
}

export interface ActiveSession {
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
    this.saveRoot = path.resolve(options.saveRoot);
    this.startSession(
      options.initialProfile || 'full',
      options.initialClockMode || 'historical',
      options.initialDate || '2024-07-20'
    );
  }

  public onDispatch(hook: DispatchHook): () => void {
    this.hooks.add(hook);
    return () => this.hooks.delete(hook);
  }

  public startSession(
    profileId: ProfileKind,
    clockMode: 'historical' | 'system' = 'historical',
    dateStr = '2024-07-20'
  ): ActiveSession {
    if (!['full', 'progress', 'new'].includes(profileId)) {
      throw new Error(`Unsupported profileId: ${profileId}`);
    }
    const saveDir = path.join(this.saveRoot, profileId);
    const bridge = createFileStoreBridge(saveDir);
    const contentClock = buildContentClock(clockMode, dateStr);
    const t0 = Date.now();
    const service = MagiaOfflineService.start(bridge, this.catalog.data, {
      profileId,
      createNew: true,
      contentClock,
    });
    const describe = service.describe();
    const bootMs = Date.now() - t0;

    this.active = {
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

    for (const hook of this.hooks) {
      try {
        hook({ method: upperMethod, url: targetUrl, status: reply.status, durationMs });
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
