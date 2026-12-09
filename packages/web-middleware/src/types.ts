/* SPDX-License-Identifier: GPL-3.0-only */

export interface AssetResponse {
  status: number;
  mime: string;
  body: Buffer;
  sourceLayer?: string;
}

export interface AssetResolverOptions {
  /** Root path of runtime-assets/ (contains apk-extracted/, supplements/, external-packs/) */
  runtimeAssetsDir: string;
  /** Optional user-data/overrides/ directory for VFS Layer 1 */
  overridesDir?: string;
  /** URL path for the desktop bridge script injected into index.html */
  bridgeScriptUrl?: string;
}

import type { ZipVfsStats } from './zip-vfs';

export interface AssetResolver {
  resolveMagica(relPath: string): AssetResponse;
  resolveLicenseHtml(): AssetResponse | null;
  getCatalogPath(): string;
  getCalendarPath(): string;
  readonly lookupRoots: readonly string[];
  readonly zipStats: ZipVfsStats;
  close(): void;
}
