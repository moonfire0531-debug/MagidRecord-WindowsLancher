/* SPDX-License-Identifier: GPL-3.0-only */

export type ExpansionContentType = 'cosmetic' | 'gameplay';

export type ExpansionCapability =
  | 'assets'
  | 'localization'
  | 'audio'
  | 'story'
  | 'chara'
  | 'memoria'
  | 'quest'
  | 'gacha'
  | 'shop';

export interface ExpansionIdRange {
  readonly min: number;
  readonly max: number;
}

export interface ExpansionManifest {
  readonly schema: 'magia.expansion/v1';
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly minHostVersion: string;
  readonly contentType: ExpansionContentType;
  readonly capabilities: readonly ExpansionCapability[];
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly idRanges?: Readonly<Record<string, ExpansionIdRange>>;
  readonly provides?: Readonly<Record<string, string>>;
  readonly grants?: readonly string[];
  readonly description?: string;
}

export interface ExpansionValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly manifest?: ExpansionManifest;
}

export interface DiscoveredExpansion {
  readonly id: string;
  readonly sourcePath: string;
  readonly sourceKind: 'directory' | 'zip';
  readonly valid: boolean;
  readonly errors: readonly string[];
  readonly manifest?: ExpansionManifest;
}

export interface SlotExpansionRequirement {
  readonly id: string;
  readonly version: string;
  readonly contentType: ExpansionContentType;
}

export interface MissingExpansionIssue {
  readonly id: string;
  readonly requiredVersion: string;
  readonly contentType: ExpansionContentType;
  readonly reason: 'not_installed' | 'invalid_manifest' | 'version_mismatch';
  readonly installedVersion?: string;
}

export interface ExpansionGuardResult {
  readonly allowed: boolean;
  readonly blocking: readonly MissingExpansionIssue[];
  readonly warnings: readonly MissingExpansionIssue[];
}
