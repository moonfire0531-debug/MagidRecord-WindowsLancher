/* SPDX-License-Identifier: GPL-3.0-only */
import type { ZipVfsStats } from './zip-vfs';

export interface AssetResponse {
  status: number;
  mime: string;
  body: Buffer;
  sourceLayer?: string;
  appliedPatches?: readonly string[];
}

export interface AssetResolverOptions {
  /** Root path of runtime-assets/ (contains apk-extracted/, supplements/, external-packs/) */
  runtimeAssetsDir: string;
  /** Optional user-data/overrides/ directory for VFS Layer 1 */
  overridesDir?: string;
  /** URL path for the desktop bridge script injected into index.html */
  bridgeScriptUrl?: string;
}

export interface TransformCacheStats {
  readonly size: number;
  readonly hits: number;
  readonly misses: number;
}

export interface AssetResolver {
  resolveMagica(relPath: string): AssetResponse;
  resolveLicenseHtml(): AssetResponse | null;
  getCatalogPath(): string;
  getCalendarPath(): string;
  readonly lookupRoots: readonly string[];
  readonly zipStats: ZipVfsStats;
  getCacheStats(): TransformCacheStats;
  reloadZipVfs(): ZipVfsStats;
  close(): void;
}
