/* SPDX-License-Identifier: GPL-3.0-only */

export type SlotTemplate = 'new' | 'progress' | 'full';

export interface HistoricalCalendarPreference {
  version: 1;
  mode: 'historical';
  anchor: number;
  selectedAt: number;
}

export interface SlotPreferences {
  calendar: HistoricalCalendarPreference | null;
  draft: string | null;
}

export interface EnabledExpansionRef {
  id: string;
  version: string;
  contentType: 'cosmetic' | 'gameplay';
}

export interface SlotMetadata {
  schema: 'MagiaLocalSlots/v1';
  id: string;
  label: string;
  template: SlotTemplate;
  generation: string;
  revision: number;
  backup?: string | null;
  createdAt: string;
  updatedAt: string;
  enabledExpansions: EnabledExpansionRef[];
}

export interface SlotIndexFile {
  schema: 'MagiaLocalSlots/v1';
  selected: string;
  order: string[];
}

export interface SlotSummary {
  id: string;
  label: string;
  template: SlotTemplate;
  generation: string;
  revision: number;
  selected: boolean;
  hasBackup: boolean;
  hasCommittedHead: boolean;
  preferences: SlotPreferences;
  enabledExpansions: EnabledExpansionRef[];
  createdAt: string;
  updatedAt: string;
}

export interface SlotArchiveEntryMeta {
  path: string;
  bytes: number;
  sha256: string;
}

export interface SlotArchiveManifest {
  schema: 'MagiaOfflineSlotArchive/v1';
  version: 1;
  template: SlotTemplate;
  label: string;
  entries: SlotArchiveEntryMeta[];
}

export interface ParsedSlotArchive {
  manifest: SlotArchiveManifest;
  preferences: SlotPreferences;
  state: Record<string, string>;
  native: Record<string, Buffer>;
  rawEntries: Record<string, Buffer>;
  revision: number;
}

export interface HistoryReminderState {
  lastRemindedCount: number;
  lastRemindedAt: number;
}
