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

export interface NativeDirectoryEntry {
  readonly name: string;
  readonly isDir: boolean;
}

export interface AssetResolver {
  resolveMagica(relPath: string): AssetResponse;
  resolveLicenseHtml(): AssetResponse | null;
  /** Checks whether a native resource exists in any VFS layer (disk or 18-pack ZipVfs) */
  hasNativeResource(relPath: string): boolean;
  /** Reads raw bytes of a native resource from VFS without running web JS/HTML patches */
  readNativeResource(relPath: string): { body: Buffer; sourceLayer: string } | null;
  /** Lists immediate files and subdirectories under a native VFS directory across disk & ZipVfs */
  listNativeDirectory(dirRelPath: string): NativeDirectoryEntry[];
  /** Resolves a `60 DATA_GET_BASE64` relative path with T1 6-prefix missing placeholder fallback */
  resolveBase64FallbackPath(relPath: string): string;
  /** Returns `{cue: 1|2}` JSON string for `CNOfflineHost.galleryVoices(owner)` (v1.8.2 CNGalleryVoice) */
  getGalleryVoices(owner: number): string;
  getCatalogPath(): string;
  getCalendarPath(): string;
  readonly lookupRoots: readonly string[];
  readonly zipStats: ZipVfsStats;
  getCacheStats(): TransformCacheStats;
  reloadZipVfs(): ZipVfsStats;
  close(): void;
}
