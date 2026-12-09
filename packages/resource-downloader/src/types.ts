/* SPDX-License-Identifier: GPL-3.0-only */

export type PackCategory = 'js' | 'offline' | 'core' | 'base' | 'scenario' | 'voice' | 'movie';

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
