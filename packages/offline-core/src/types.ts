/* SPDX-License-Identifier: GPL-3.0-only */

export type ProfileKind = 'full' | 'progress' | 'new' | string;

export interface StoreBridge {
  get(key: string): string | null;
  set(key: string, value: string): boolean;
  remove?(key: string): boolean;
  list(): string;
}

export interface ContentClock {
  version: 1;
  mode: 'historical' | 'system';
  anchor: number;
  selectedAt: number;
}

export interface ActivityOverrideConfig {
  [key: string]: unknown;
}

export interface StartSessionOptions {
  profileId: ProfileKind;
  createNew?: boolean;
  contentClock?: ContentClock;
  activityOverride?: ActivityOverrideConfig;
  now?: () => number;
}

export interface SessionDescribe {
  profileId: string;
  kind: string;
  revision: number;
  [key: string]: unknown;
}

export interface DispatchReply<T = unknown> {
  status: number;
  body: T;
  headers?: Record<string, string>;
}

export interface OfflineServiceInstance {
  describe(): SessionDescribe;
  dispatch(method: string, url: string, body?: unknown): DispatchReply;
  close?(): void;
}

export interface LoadedCatalog {
  readonly path: string;
  readonly decodeMs: number;
  readonly data: Record<string, unknown>;
}

export interface RuntimeStatus {
  profileId: string;
  kind: string;
  revision: number;
  clockMode: 'historical' | 'system';
  date: string;
  catalogDecodeMs: number;
  bootMs: number;
  saveDir: string;
  dispatchCount: number;
}
