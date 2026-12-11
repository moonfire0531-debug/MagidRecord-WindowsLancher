/* SPDX-License-Identifier: GPL-3.0-only */

export type PackCategory = 'js' | 'offline' | 'core' | 'base' | 'scenario' | 'voice' | 'movie';
export type PackTier = 'basic' | 'media';

export interface PackDescriptor {
  readonly fileName: string;
  readonly category: PackCategory;
  readonly required: boolean;
  readonly description: string;
}

export interface PackInventoryItem {
  readonly fileName: string;
  readonly category: PackCategory;
  readonly required: boolean;
  readonly description: string;
  readonly present: boolean;
  readonly bytes: number;
  readonly mtimeMs: number;
  readonly sourceCommit?: string;
  readonly sha256?: string;
}

export interface ResourceBindingSummary {
  readonly schema: string;
  readonly contentVersion: string;
  readonly resourceSourceCommit: string;
  readonly pack17Version: number;
  readonly pack18Version: number;
  readonly pack17ManifestSHA256: string;
  readonly pack18ManifestSHA256: string;
}

export interface PackInventoryReport {
  readonly externalPacksDir: string;
  readonly binding: ResourceBindingSummary | null;
  readonly items: readonly PackInventoryItem[];
  readonly presentCount: number;
  readonly totalCount: number;
  readonly missingRequired: readonly string[];
  readonly totalBytes: number;
  readonly pairingWarning: string | null;
}

export interface EnvelopeInspection {
  readonly kind: 'js-envelope' | 'pack-envelope' | 'direct-pack' | 'unknown';
  readonly targetPackName: string | null;
  readonly innerPayloadEntry?: string;
  readonly expectedSha256?: string;
  readonly sourceCommit?: string;
  readonly manifest?: Record<string, unknown>;
}

export interface PackImportResult {
  readonly ok: boolean;
  readonly kind: EnvelopeInspection['kind'];
  readonly importedFileName: string;
  readonly destPath: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly sourceCommit?: string;
}

export interface MirrorEndpoint {
  readonly id: string;
  readonly label: string;
  readonly baseUrl: string;
  /** Optional relative path used for 256 KiB speed racing probe */
  readonly probePath?: string;
}

export interface MirrorHealth {
  readonly id: string;
  readonly label: string;
  readonly baseUrl: string;
  readonly healthy: boolean;
  readonly latencyMs: number | null;
  readonly speedBytesPerSec: number | null;
  readonly cooldownUntilMs: number;
  readonly consecutiveFailures: number;
  readonly lastError?: string;
}

export interface ChunkDescriptor {
  readonly index: number;
  readonly offset: number;
  readonly size: number;
  readonly md5?: string;
  readonly sha256?: string;
}

export interface RemotePackManifestItem {
  readonly fileName: string;
  /** Relative URL path appended to the active mirror baseUrl (or absolute http/https URL) */
  readonly urlPath: string;
  readonly size: number;
  readonly sha256: string;
  readonly chunkSize?: number;
  readonly chunks?: readonly ChunkDescriptor[];
  readonly sourceCommit?: string;
  readonly tier?: PackTier;
}

export interface ClientUpdateManifest {
  readonly schema: string;
  readonly version: string;
  readonly publishedAt: string;
  readonly changelog: string;
  readonly downloadUrl: string;
  readonly sha256: string;
  readonly size: number;
  readonly signatureAlgorithm?: 'RSA-SHA256' | 'Ed25519';
  readonly signature?: string;
}

export interface SignedResourceManifest {
  readonly schema: string;
  readonly version: string;
  readonly publishedAt: string;
  readonly sourceCommit?: string;
  readonly probePath?: string;
  readonly packs: readonly RemotePackManifestItem[];
  readonly signatureAlgorithm?: 'RSA-SHA256' | 'Ed25519';
  readonly signature?: string;
}

export type DownloadTaskStatus =
  | 'idle'
  | 'queued'
  | 'probing'
  | 'downloading'
  | 'verifying'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface PackDownloadProgress {
  readonly fileName: string;
  readonly status: DownloadTaskStatus;
  readonly downloadedBytes: number;
  readonly totalBytes: number;
  readonly speedBytesPerSec: number;
  readonly completedChunks: number;
  readonly totalChunks: number;
  readonly mirrorId: string | null;
  readonly error?: string;
  readonly updatedAtMs: number;
}

export interface DownloaderStateSnapshot {
  readonly running: boolean;
  readonly paused: boolean;
  readonly singleThreadReliable: boolean;
  readonly activeMirrorId: string | null;
  readonly preferredMirrorId: string | null;
  readonly mirrors: readonly MirrorHealth[];
  readonly tasks: readonly PackDownloadProgress[];
  readonly manifestVersion: string | null;
  readonly manifestConfigured: boolean;
  readonly diskFreeBytes: number | null;
  readonly lastError?: string;
}
