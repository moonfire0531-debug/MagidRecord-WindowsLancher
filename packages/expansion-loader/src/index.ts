/* SPDX-License-Identifier: GPL-3.0-only */
export { checkSlotExpansionGuard, scanExpansionsDir } from './scanner';
export { CUSTOM_ID_FLOOR, validateExpansionManifest } from './validator';
export type {
  DiscoveredExpansion,
  ExpansionCapability,
  ExpansionContentType,
  ExpansionGuardResult,
  ExpansionIdRange,
  ExpansionManifest,
  ExpansionValidationResult,
  MissingExpansionIssue,
  SlotExpansionRequirement,
} from './types';
