/* SPDX-License-Identifier: GPL-3.0-only */
export {
  evaluateHistoryReminder,
  isReminderDue,
  reminderLevel,
  type HistoryReminderAdvice,
} from './history-reminder';
export {
  BUILTIN_TEMPLATES,
  defaultPreferences,
  getEntryByteLimit,
  HISTORICAL_MAX_ANCHOR_MS,
  HISTORICAL_MIN_ANCHOR_MS,
  isAllowedNamespace,
  isAllowedNativeFile,
  isArchiveLeaf,
  isBuiltinTemplate,
  isEnvelopePath,
  MAX_ARCHIVE,
  MAX_ENTRIES,
  MAX_MANIFEST,
  MAX_PARTS,
  MAX_PREFERENCES,
  MAX_TOTAL,
  PART_BYTES,
  SLOT_ARCHIVE_SCHEMA,
  SLOT_ARCHIVE_VERSION,
  SLOT_LIBRARY_SCHEMA,
  validateLabel,
  validatePreferences,
} from './protocol';
export {
  buildSlotArchiveZip,
  parseSlotArchiveZip,
  type BuildSlotArchiveInput,
} from './slot-archive';
export {
  SlotLibrary,
  type SlotLibraryOptions,
  type SlotWriterLease,
} from './slot-library';
export {
  buildNarrowZip,
  crc32,
  inspectNarrowZip,
  readNarrowZipEntries,
  type ZipRecord,
} from './zip-codec';
export type {
  EnabledExpansionRef,
  HistoricalCalendarPreference,
  HistoryReminderState,
  ParsedSlotArchive,
  SlotArchiveEntryMeta,
  SlotArchiveManifest,
  SlotIndexFile,
  SlotMetadata,
  SlotPreferences,
  SlotSummary,
  SlotTemplate,
} from './types';
