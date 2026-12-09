/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Exact TypeScript port of CNOfflineSlotArchive / CNOfflineSlotLibrary / magiasave protocol rules.
 */
import type { HistoricalCalendarPreference, SlotPreferences, SlotTemplate } from './types';

export const SLOT_ARCHIVE_SCHEMA = 'MagiaOfflineSlotArchive/v1' as const;
export const SLOT_ARCHIVE_VERSION = 1 as const;
export const SLOT_LIBRARY_SCHEMA = 'MagiaLocalSlots/v1' as const;

export const MAX_ARCHIVE = 160 * 1024 * 1024;
export const MAX_TOTAL = 128 * 1024 * 1024;
export const MAX_ENTRIES = 256;
export const MAX_MANIFEST = 128 * 1024;
export const MAX_PREFERENCES = 16384;
export const PART_BYTES = 512 * 1024;
export const MAX_PARTS = 32;
export const LEGACY_PARTS = 8;

export const BUILTIN_TEMPLATES: readonly SlotTemplate[] = ['new', 'progress', 'full'];

// Historical calendar window matching Android/magiasave:
// 2017/08/22 00:00:00 JST (2017-08-21T15:00:00Z) .. 2024/07/31 23:59:59 JST (2024-07-31T14:59:59Z)
export const HISTORICAL_MIN_ANCHOR_MS = Date.UTC(2017, 7, 21, 15, 0, 0);
export const HISTORICAL_MAX_ANCHOR_MS = Date.UTC(2024, 6, 31, 14, 59, 59);

const NATIVE_FILE_RE =
  /^(?:start\.json|send\.json|replay\.bin|record\.json|storyData\.json|data[0-9]{1,24}\.bin|entryQuest\.json)$/;
const DRAFT_RE = /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/;

export function isBuiltinTemplate(value: unknown): value is SlotTemplate {
  return value === 'new' || value === 'progress' || value === 'full';
}

export function isAllowedNativeFile(name: string): boolean {
  return NATIVE_FILE_RE.test(name || '');
}

export function isAllowedNamespace(template: SlotTemplate, ns: string): boolean {
  if (!isBuiltinTemplate(template)) return false;
  if (!ns || ns.length > 48) return false;
  if (ns === 'off3_selected') return true;
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`^off3_(?:bak_)?${escaped}_(?:head|[ab]_(?:[0-9]|[12][0-9]|3[01]))$`).test(ns)) {
    return true;
  }
  if (ns === `off3_diag_${template}`) return true;
  return new RegExp(`^off3_(?:replay|activity)_${escaped}(?:_[a-z0-9]{1,10})?$`).test(ns);
}

export function isArchiveLeaf(template: SlotTemplate, entryPath: string): boolean {
  if (!entryPath) return false;
  if (entryPath.startsWith('state/') && entryPath.endsWith('.json')) {
    return isAllowedNamespace(template, entryPath.slice(6, -5));
  }
  return entryPath.startsWith('native/') && isAllowedNativeFile(entryPath.slice(7));
}

export function isEnvelopePath(entryPath: string): boolean {
  if (entryPath === 'manifest.json' || entryPath === 'preferences.json') return true;
  return BUILTIN_TEMPLATES.some((t) => isArchiveLeaf(t, entryPath));
}

export function getEntryByteLimit(entryPath: string): number {
  if (entryPath === 'manifest.json') return MAX_MANIFEST;
  if (entryPath === 'preferences.json') return MAX_PREFERENCES;
  if (entryPath.startsWith('state/')) return PART_BYTES;
  if (entryPath === 'native/entryQuest.json') return 16384;
  if (entryPath.startsWith('native/')) return 32 * 1024 * 1024;
  throw new Error(`save_archive_path: ${entryPath}`);
}

export function validateLabel(label: unknown): string {
  if (typeof label !== 'string') throw new Error('save_archive_metadata: label');
  const trimmed = label.trim();
  if (!trimmed || label.length > 80 || label.includes('\0')) {
    throw new Error('save_archive_metadata: label');
  }
  return label;
}

export function validatePreferences(raw: unknown): SlotPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('save_archive_preferences');
  }
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj);
  for (const k of keys) {
    if (k !== 'calendar' && k !== 'draft') {
      throw new Error(`save_archive_preferences: unknown key ${k}`);
    }
  }

  let calendar: HistoricalCalendarPreference | null = null;
  if (obj.calendar !== null && obj.calendar !== undefined) {
    if (typeof obj.calendar !== 'object' || Array.isArray(obj.calendar)) {
      throw new Error('save_archive_preferences: calendar');
    }
    const c = obj.calendar as Record<string, unknown>;
    const cKeys = Object.keys(c).sort().join(',');
    if (cKeys !== 'anchor,mode,selectedAt,version') {
      throw new Error('save_archive_preferences: calendar keys');
    }
    if (c.version !== 1 || c.mode !== 'historical') {
      throw new Error('save_archive_preferences: calendar mode');
    }
    if (
      typeof c.anchor !== 'number' ||
      !Number.isInteger(c.anchor) ||
      c.anchor < HISTORICAL_MIN_ANCHOR_MS ||
      c.anchor > HISTORICAL_MAX_ANCHOR_MS
    ) {
      throw new Error('save_archive_preferences: calendar anchor');
    }
    if (typeof c.selectedAt !== 'number' || !Number.isInteger(c.selectedAt) || c.selectedAt < 0) {
      throw new Error('save_archive_preferences: calendar selectedAt');
    }
    calendar = {
      version: 1,
      mode: 'historical',
      anchor: c.anchor,
      selectedAt: c.selectedAt,
    };
  }

  let draft: string | null = null;
  if (obj.draft !== null && obj.draft !== undefined) {
    if (typeof obj.draft !== 'string' || !DRAFT_RE.test(obj.draft)) {
      throw new Error('save_archive_preferences: draft');
    }
    draft = obj.draft;
  }

  return { calendar, draft };
}

export function defaultPreferences(): SlotPreferences {
  return { calendar: null, draft: null };
}
