/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * MagiaOfflineSlotArchive/v1 pack/parse/verify layer.
 * 100% interoperable with Android CNOfflineSlotArchive and Python magiasave.archive.SlotArchive.
 */
import crypto from 'node:crypto';
import {
  getEntryByteLimit,
  isAllowedNamespace,
  isAllowedNativeFile,
  isArchiveLeaf,
  isBuiltinTemplate,
  MAX_ENTRIES,
  MAX_MANIFEST,
  MAX_PARTS,
  MAX_TOTAL,
  SLOT_ARCHIVE_SCHEMA,
  SLOT_ARCHIVE_VERSION,
  validateLabel,
  validatePreferences,
} from './protocol';
import type {
  ParsedSlotArchive,
  SlotArchiveEntryMeta,
  SlotArchiveManifest,
  SlotPreferences,
  SlotTemplate,
} from './types';
import { buildNarrowZip, readNarrowZipEntries } from './zip-codec';

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export interface BuildSlotArchiveInput {
  template: SlotTemplate;
  label: string;
  preferences: SlotPreferences;
  state: Record<string, string>;
  native?: Record<string, Buffer>;
}

/**
 * Serializes a slot generation into a verified MagiaOfflineSlotArchive/v1 narrow-subset ZIP.
 */
export function buildSlotArchiveZip(input: BuildSlotArchiveInput): {
  zipBytes: Buffer;
  manifest: SlotArchiveManifest;
} {
  if (!isBuiltinTemplate(input.template)) {
    throw new Error(`save_archive_metadata: template=${String(input.template)}`);
  }
  const label = validateLabel(input.label);
  const prefs = validatePreferences(input.preferences);

  const blobs = new Map<string, Buffer>();
  const headNs = `off3_${input.template}_head`;
  if (!Object.prototype.hasOwnProperty.call(input.state, headNs)) {
    throw new Error(`save_slot_backup_empty: missing ${headNs}`);
  }

  for (const [ns, rawText] of Object.entries(input.state)) {
    if (!isAllowedNamespace(input.template, ns)) continue;
    // Validate JSON well-formedness
    JSON.parse(rawText);
    const buf = Buffer.from(rawText, 'utf8');
    const entryPath = `state/${ns}.json`;
    if (buf.length > getEntryByteLimit(entryPath)) {
      throw new Error(`save_archive_declared_size: ${entryPath}`);
    }
    blobs.set(entryPath, buf);
  }

  // Ensure off3_selected matches template
  blobs.set('state/off3_selected.json', Buffer.from(JSON.stringify({ id: input.template }), 'utf8'));

  if (input.native) {
    for (const [leafName, buf] of Object.entries(input.native)) {
      const cleanName = leafName.startsWith('native/') ? leafName.slice(7) : leafName;
      if (!isAllowedNativeFile(cleanName)) continue;
      const entryPath = `native/${cleanName}`;
      if (buf.length > getEntryByteLimit(entryPath)) {
        throw new Error(`save_archive_declared_size: ${entryPath}`);
      }
      blobs.set(entryPath, buf);
    }
  }

  blobs.set('preferences.json', Buffer.from(JSON.stringify(prefs), 'utf8'));

  const sortedPaths = [...blobs.keys()].sort();
  let total = 0;
  const rows: SlotArchiveEntryMeta[] = [];
  for (const p of sortedPaths) {
    const buf = blobs.get(p)!;
    total += buf.length;
    if (total > MAX_TOTAL) throw new Error('save_archive_total_size');
    rows.push({ path: p, bytes: buf.length, sha256: sha256Hex(buf) });
  }

  const manifest: SlotArchiveManifest = {
    schema: SLOT_ARCHIVE_SCHEMA,
    version: SLOT_ARCHIVE_VERSION,
    template: input.template,
    label,
    entries: rows,
  };
  const manifestBuf = Buffer.from(JSON.stringify(manifest), 'utf8');
  if (manifestBuf.length > MAX_MANIFEST || total + manifestBuf.length > MAX_TOTAL) {
    throw new Error('save_archive_manifest_size');
  }

  const orderedEntries: Array<[string, Buffer]> = [['manifest.json', manifestBuf]];
  for (const p of sortedPaths) {
    orderedEntries.push([p, blobs.get(p)!]);
  }
  if (orderedEntries.length > MAX_ENTRIES) {
    throw new Error('save_archive_entry_count');
  }

  const zipBytes = buildNarrowZip(orderedEntries);
  return { zipBytes, manifest };
}

/**
 * Strictly parses and verifies a MagiaOfflineSlotArchive/v1 ZIP (SHA-256, schema, head/parts, selected).
 */
export function parseSlotArchiveZip(zipBytes: Buffer): ParsedSlotArchive {
  const { entries } = readNarrowZipEntries(zipBytes);

  let manifestRaw: unknown;
  try {
    manifestRaw = JSON.parse(entries['manifest.json'].toString('utf8'));
  } catch (err) {
    throw new Error(`save_archive_json: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!manifestRaw || typeof manifestRaw !== 'object' || Array.isArray(manifestRaw)) {
    throw new Error('save_archive_fields');
  }
  const m = manifestRaw as Record<string, unknown>;
  const mKeys = Object.keys(m).sort().join(',');
  if (mKeys !== 'entries,label,schema,template,version') {
    throw new Error('save_archive_fields');
  }
  if (m.schema !== SLOT_ARCHIVE_SCHEMA || m.version !== SLOT_ARCHIVE_VERSION) {
    throw new Error('save_archive_schema');
  }
  if (!isBuiltinTemplate(m.template)) {
    throw new Error('save_archive_metadata');
  }
  const template: SlotTemplate = m.template;
  const label = validateLabel(m.label);
  if (!Array.isArray(m.entries)) {
    throw new Error('save_archive_manifest_entries');
  }

  const expected = new Map<string, SlotArchiveEntryMeta>();
  for (const row of m.entries) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error('save_archive_manifest_entries');
    }
    const r = row as Record<string, unknown>;
    if (Object.keys(r).sort().join(',') !== 'bytes,path,sha256') {
      throw new Error('save_archive_manifest_entries');
    }
    const entryPath = r.path;
    const entryBytes = r.bytes;
    const entrySha = r.sha256;
    if (
      typeof entryPath !== 'string' ||
      typeof entryBytes !== 'number' ||
      !Number.isInteger(entryBytes) ||
      typeof entrySha !== 'string'
    ) {
      throw new Error('save_archive_manifest_entries');
    }
    if (entryPath !== 'preferences.json' && !isArchiveLeaf(template, entryPath)) {
      throw new Error(`save_archive_namespace: ${entryPath}`);
    }
    if (expected.has(entryPath)) {
      throw new Error('save_archive_manifest_entries');
    }
    expected.set(entryPath, { path: entryPath, bytes: entryBytes, sha256: entrySha });
  }

  if (!expected.has('preferences.json')) {
    throw new Error('save_archive_preferences_missing');
  }
  if (expected.size !== Object.keys(entries).length - 1) {
    throw new Error('save_archive_manifest_entries');
  }

  for (const [entryPath, row] of expected.entries()) {
    const blob = entries[entryPath];
    if (!blob) throw new Error(`save_archive_manifest_entries: ${entryPath}`);
    if (blob.length !== row.bytes || sha256Hex(blob) !== row.sha256) {
      throw new Error(`save_archive_sha256: ${entryPath}`);
    }
  }

  let prefsRaw: unknown;
  try {
    prefsRaw = JSON.parse(entries['preferences.json'].toString('utf8'));
  } catch (err) {
    throw new Error(`save_archive_json: ${err instanceof Error ? err.message : String(err)}`);
  }
  const preferences = validatePreferences(prefsRaw);

  const state: Record<string, string> = {};
  const native: Record<string, Buffer> = {};
  for (const [entryPath, blob] of Object.entries(entries)) {
    if (entryPath.startsWith('state/')) {
      const ns = entryPath.slice(6, -5);
      const text = blob.toString('utf8');
      try {
        JSON.parse(text);
      } catch (err) {
        throw new Error(`save_archive_json: ${ns} (${err instanceof Error ? err.message : String(err)})`);
      }
      state[ns] = text;
    } else if (entryPath.startsWith('native/')) {
      native[entryPath.slice(7)] = blob;
    }
  }

  // Verify head & parts integrity
  const headNs = `off3_${template}_head`;
  if (!state[headNs]) {
    for (const bank of ['a', 'b']) {
      for (let i = 0; i < MAX_PARTS; i++) {
        if (state[`off3_${template}_${bank}_${i}`]) {
          throw new Error('profile_head_missing_parts_preserved');
        }
      }
    }
    throw new Error(`save_slot_backup_empty: ${headNs}`);
  }
  const head = JSON.parse(state[headNs]) as Record<string, unknown>;
  const revision = Number(head.revision);
  const bank = head.bank;
  const parts = Number(head.parts);
  if (
    !Number.isInteger(revision) ||
    revision < 1 ||
    (bank !== 'a' && bank !== 'b') ||
    !Number.isInteger(parts) ||
    parts < 1 ||
    parts > MAX_PARTS
  ) {
    throw new Error('invalid_profile_head');
  }
  for (let i = 0; i < parts; i++) {
    const partNs = `off3_${template}_${bank}_${i}`;
    if (!state[partNs]) throw new Error(`missing_profile_part: ${partNs}`);
    const partObj = JSON.parse(state[partNs]) as Record<string, unknown>;
    if (partObj.revision !== revision || partObj.part !== i || typeof partObj.data !== 'string') {
      throw new Error(`invalid_profile_part: ${partNs}`);
    }
  }

  if (state.off3_selected) {
    const sel = JSON.parse(state.off3_selected) as Record<string, unknown>;
    if (!sel || Object.keys(sel).join(',') !== 'id' || sel.id !== template) {
      throw new Error('save_archive_selected');
    }
  }

  const manifest: SlotArchiveManifest = {
    schema: SLOT_ARCHIVE_SCHEMA,
    version: SLOT_ARCHIVE_VERSION,
    template,
    label,
    entries: [...expected.values()],
  };

  return {
    manifest,
    preferences,
    state,
    native,
    rawEntries: entries,
    revision,
  };
}
