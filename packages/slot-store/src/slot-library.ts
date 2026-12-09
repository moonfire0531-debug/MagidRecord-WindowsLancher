/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Multi-slot local save library migrated from Android CNOfflineSlotLibrary.java (MagiaLocalSlots/v1).
 * Uses atomic JSON shard files under user-data/slots/<slotId>/<generation>/{preferences.json,state/,native/}.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { StoreBridge } from '@magia/offline-core';
import {
  defaultPreferences,
  isAllowedNamespace,
  isAllowedNativeFile,
  isBuiltinTemplate,
  SLOT_LIBRARY_SCHEMA,
  validateLabel,
  validatePreferences,
} from './protocol';
import { buildSlotArchiveZip, parseSlotArchiveZip } from './slot-archive';
import type {
  EnabledExpansionRef,
  SlotIndexFile,
  SlotMetadata,
  SlotPreferences,
  SlotSummary,
  SlotTemplate,
} from './types';

export interface SlotWriterLease {
  readonly slotId: string;
  readonly template: SlotTemplate;
  readonly generation: string;
  readonly stateDir: string;
  readonly nativeDir: string;
  readonly storeBridge: StoreBridge;
  release(): void;
}

export interface SlotLibraryOptions {
  /** Root directory, e.g. user-data/slots */
  slotsRootDir: string;
  /** Optional path to runtime-assets/supplements/data/bundled-progress.zip for progress preset seeding */
  bundledProgressZipPath?: string;
}

const DEFAULT_SLOT_SPECS: ReadonlyArray<{ id: string; template: SlotTemplate; label: string }> = [
  { id: 'full', template: 'full', label: '全图鉴畅玩档' },
  { id: 'progress', template: 'progress', label: '内置进度档' },
  { id: 'new', template: 'new', label: '初始新档' },
];

function writeFileAtomic(targetPath: string, data: string | Buffer): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmpPath, data);
  fs.renameSync(tmpPath, targetPath);
}

function newGenerationId(): string {
  return `g${crypto.randomBytes(8).toString('hex')}`;
}

function newSlotId(): string {
  return `s${crypto.randomBytes(6).toString('hex').slice(0, 11)}`;
}

function sanitizeSlotId(slotId: string): string {
  if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(slotId)) {
    throw new Error(`invalid_slot_id: ${slotId}`);
  }
  return slotId;
}

export class SlotLibrary {
  public readonly rootDir: string;
  private readonly indexPath: string;
  private readonly bundledProgressZipPath?: string;
  private activeWriterSlotId: string | null = null;

  constructor(options: SlotLibraryOptions) {
    this.rootDir = path.resolve(options.slotsRootDir);
    this.indexPath = path.join(this.rootDir, 'index.json');
    this.bundledProgressZipPath = options.bundledProgressZipPath
      ? path.resolve(options.bundledProgressZipPath)
      : undefined;
    fs.mkdirSync(this.rootDir, { recursive: true });
    this.ensureInitialized();
  }

  private slotDir(slotId: string): string {
    return path.join(this.rootDir, sanitizeSlotId(slotId));
  }

  private slotMetaPath(slotId: string): string {
    return path.join(this.slotDir(slotId), 'slot.json');
  }

  private genDir(slotId: string, generation: string): string {
    return path.join(this.slotDir(slotId), generation);
  }

  private assertCold(slotId?: string): void {
    if (this.activeWriterSlotId !== null && (slotId === undefined || this.activeWriterSlotId === slotId)) {
      throw new Error(`slot_writer_active: ${this.activeWriterSlotId}`);
    }
  }

  private readIndex(): SlotIndexFile {
    const raw = JSON.parse(fs.readFileSync(this.indexPath, 'utf8')) as SlotIndexFile;
    if (raw.schema !== SLOT_LIBRARY_SCHEMA || !Array.isArray(raw.order)) {
      throw new Error('slot_index_corrupt');
    }
    return raw;
  }

  private writeIndex(index: SlotIndexFile): void {
    writeFileAtomic(this.indexPath, JSON.stringify(index, null, 2));
  }

  private readSlotMeta(slotId: string): SlotMetadata {
    const p = this.slotMetaPath(slotId);
    if (!fs.existsSync(p)) throw new Error(`slot_not_found: ${slotId}`);
    const raw = JSON.parse(fs.readFileSync(p, 'utf8')) as SlotMetadata;
    if (raw.schema !== SLOT_LIBRARY_SCHEMA || !isBuiltinTemplate(raw.template)) {
      throw new Error(`slot_meta_corrupt: ${slotId}`);
    }
    if (!Array.isArray(raw.enabledExpansions)) {
      raw.enabledExpansions = [];
    }
    return raw;
  }

  private writeSlotMeta(meta: SlotMetadata): void {
    writeFileAtomic(this.slotMetaPath(meta.id), JSON.stringify(meta, null, 2));
  }

  private readGenPreferences(slotId: string, generation: string): SlotPreferences {
    const p = path.join(this.genDir(slotId, generation), 'preferences.json');
    if (!fs.existsSync(p)) return defaultPreferences();
    try {
      return validatePreferences(JSON.parse(fs.readFileSync(p, 'utf8')));
    } catch {
      return defaultPreferences();
    }
  }

  private writeGenPreferences(slotId: string, generation: string, prefs: SlotPreferences): void {
    const validated = validatePreferences(prefs);
    writeFileAtomic(path.join(this.genDir(slotId, generation), 'preferences.json'), JSON.stringify(validated));
  }

  private readGenState(slotId: string, generation: string, template: SlotTemplate): Record<string, string> {
    const stateDir = path.join(this.genDir(slotId, generation), 'state');
    const out: Record<string, string> = {};
    if (!fs.existsSync(stateDir)) return out;
    for (const file of fs.readdirSync(stateDir)) {
      if (!file.endsWith('.json')) continue;
      const ns = file.slice(0, -5);
      if (!isAllowedNamespace(template, ns)) continue;
      out[ns] = fs.readFileSync(path.join(stateDir, file), 'utf8');
    }
    return out;
  }

  private readGenNative(slotId: string, generation: string): Record<string, Buffer> {
    const nativeDir = path.join(this.genDir(slotId, generation), 'native');
    const out: Record<string, Buffer> = {};
    if (!fs.existsSync(nativeDir)) return out;
    for (const file of fs.readdirSync(nativeDir)) {
      if (!isAllowedNativeFile(file)) continue;
      const full = path.join(nativeDir, file);
      if (fs.statSync(full).isFile()) {
        out[file] = fs.readFileSync(full);
      }
    }
    return out;
  }

  private populateGeneration(
    slotId: string,
    generation: string,
    preferences: SlotPreferences,
    state: Record<string, string>,
    nativeFiles: Record<string, Buffer>
  ): void {
    const gDir = this.genDir(slotId, generation);
    const stateDir = path.join(gDir, 'state');
    const nativeDir = path.join(gDir, 'native');
    fs.mkdirSync(stateDir, { recursive: true });
    fs.mkdirSync(nativeDir, { recursive: true });
    this.writeGenPreferences(slotId, generation, preferences);
    for (const [ns, text] of Object.entries(state)) {
      writeFileAtomic(path.join(stateDir, `${ns}.json`), text);
    }
    for (const [name, buf] of Object.entries(nativeFiles)) {
      writeFileAtomic(path.join(nativeDir, name), buf);
    }
  }

  private seedProgressSlotIfBundled(slotId: string, generation: string): number {
    if (!this.bundledProgressZipPath || !fs.existsSync(this.bundledProgressZipPath)) return 0;
    try {
      const zipBytes = fs.readFileSync(this.bundledProgressZipPath);
      const parsed = parseSlotArchiveZip(zipBytes);
      if (parsed.manifest.template !== 'progress') return 0;
      this.populateGeneration(slotId, generation, parsed.preferences, parsed.state, parsed.native);
      return parsed.revision;
    } catch {
      return 0;
    }
  }

  private ensureInitialized(): void {
    if (fs.existsSync(this.indexPath)) return;
    const now = new Date().toISOString();
    const order: string[] = [];
    for (const spec of DEFAULT_SLOT_SPECS) {
      const gen = newGenerationId();
      const gDir = this.genDir(spec.id, gen);
      fs.mkdirSync(path.join(gDir, 'state'), { recursive: true });
      fs.mkdirSync(path.join(gDir, 'native'), { recursive: true });
      this.writeGenPreferences(spec.id, gen, defaultPreferences());
      let revision = 0;
      if (spec.template === 'progress') {
        revision = this.seedProgressSlotIfBundled(spec.id, gen);
      }
      this.writeSlotMeta({
        schema: SLOT_LIBRARY_SCHEMA,
        id: spec.id,
        label: spec.label,
        template: spec.template,
        generation: gen,
        revision,
        backup: null,
        createdAt: now,
        updatedAt: now,
        enabledExpansions: [],
      });
      order.push(spec.id);
    }
    this.writeIndex({
      schema: SLOT_LIBRARY_SCHEMA,
      selected: 'full',
      order,
    });
  }

  private toSummary(meta: SlotMetadata, selectedId: string): SlotSummary {
    const headPath = path.join(this.genDir(meta.id, meta.generation), 'state', `off3_${meta.template}_head.json`);
    return {
      id: meta.id,
      label: meta.label,
      template: meta.template,
      generation: meta.generation,
      revision: meta.revision,
      selected: meta.id === selectedId,
      hasBackup: Boolean(meta.backup && fs.existsSync(this.genDir(meta.id, meta.backup))),
      hasCommittedHead: fs.existsSync(headPath),
      preferences: this.readGenPreferences(meta.id, meta.generation),
      enabledExpansions: [...meta.enabledExpansions],
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
    };
  }

  public getSelectedSlotId(): string {
    return this.readIndex().selected;
  }

  public getActiveWriterSlotId(): string | null {
    return this.activeWriterSlotId;
  }

  public listSlots(): SlotSummary[] {
    const index = this.readIndex();
    const out: SlotSummary[] = [];
    for (const id of index.order) {
      if (!fs.existsSync(this.slotMetaPath(id))) continue;
      out.push(this.toSummary(this.readSlotMeta(id), index.selected));
    }
    return out;
  }

  public getSlot(slotId: string): SlotSummary {
    const index = this.readIndex();
    return this.toSummary(this.readSlotMeta(slotId), index.selected);
  }

  public selectSlot(slotId: string): SlotSummary {
    this.assertCold();
    const meta = this.readSlotMeta(slotId);
    const index = this.readIndex();
    if (!index.order.includes(meta.id)) {
      index.order.push(meta.id);
    }
    index.selected = meta.id;
    this.writeIndex(index);
    return this.toSummary(meta, index.selected);
  }

  public createSlot(params: {
    template: SlotTemplate;
    label: string;
    select?: boolean;
  }): SlotSummary {
    if (!isBuiltinTemplate(params.template)) throw new Error(`invalid_template: ${String(params.template)}`);
    const label = validateLabel(params.label);
    const id = newSlotId();
    const gen = newGenerationId();
    const now = new Date().toISOString();
    fs.mkdirSync(path.join(this.genDir(id, gen), 'state'), { recursive: true });
    fs.mkdirSync(path.join(this.genDir(id, gen), 'native'), { recursive: true });
    this.writeGenPreferences(id, gen, defaultPreferences());
    let revision = 0;
    if (params.template === 'progress') {
      revision = this.seedProgressSlotIfBundled(id, gen);
    }
    const meta: SlotMetadata = {
      schema: SLOT_LIBRARY_SCHEMA,
      id,
      label,
      template: params.template,
      generation: gen,
      revision,
      backup: null,
      createdAt: now,
      updatedAt: now,
      enabledExpansions: [],
    };
    this.writeSlotMeta(meta);
    const index = this.readIndex();
    index.order.push(id);
    if (params.select) {
      this.assertCold();
      index.selected = id;
    }
    this.writeIndex(index);
    return this.toSummary(meta, index.selected);
  }

  public forkSlot(sourceSlotId: string, label: string): SlotSummary {
    this.assertCold(sourceSlotId);
    const src = this.readSlotMeta(sourceSlotId);
    const validLabel = validateLabel(label);
    const id = newSlotId();
    const gen = newGenerationId();
    const now = new Date().toISOString();

    const prefs = this.readGenPreferences(src.id, src.generation);
    const state = this.readGenState(src.id, src.generation, src.template);
    const nativeFiles = this.readGenNative(src.id, src.generation);
    this.populateGeneration(id, gen, prefs, state, nativeFiles);

    const meta: SlotMetadata = {
      schema: SLOT_LIBRARY_SCHEMA,
      id,
      label: validLabel,
      template: src.template,
      generation: gen,
      revision: src.revision,
      backup: null,
      createdAt: now,
      updatedAt: now,
      enabledExpansions: [...src.enabledExpansions],
    };
    this.writeSlotMeta(meta);
    const index = this.readIndex();
    index.order.push(id);
    this.writeIndex(index);
    return this.toSummary(meta, index.selected);
  }

  public renameSlot(slotId: string, label: string): SlotSummary {
    const validLabel = validateLabel(label);
    const meta = this.readSlotMeta(slotId);
    meta.label = validLabel;
    meta.updatedAt = new Date().toISOString();
    this.writeSlotMeta(meta);
    return this.toSummary(meta, this.readIndex().selected);
  }

  public setPreferences(slotId: string, preferences: SlotPreferences): SlotSummary {
    const validated = validatePreferences(preferences);
    const meta = this.readSlotMeta(slotId);
    this.writeGenPreferences(meta.id, meta.generation, validated);
    meta.updatedAt = new Date().toISOString();
    this.writeSlotMeta(meta);
    return this.toSummary(meta, this.readIndex().selected);
  }

  public setEnabledExpansions(slotId: string, expansions: EnabledExpansionRef[]): SlotSummary {
    this.assertCold(slotId);
    const meta = this.readSlotMeta(slotId);
    meta.enabledExpansions = expansions.map((e) => ({
      id: String(e.id),
      version: String(e.version),
      contentType: e.contentType === 'gameplay' ? 'gameplay' : 'cosmetic',
    }));
    meta.updatedAt = new Date().toISOString();
    this.writeSlotMeta(meta);
    return this.toSummary(meta, this.readIndex().selected);
  }

  public resetSlot(slotId: string): SlotSummary {
    this.assertCold(slotId);
    const meta = this.readSlotMeta(slotId);
    const oldGen = meta.generation;
    const newGen = newGenerationId();
    fs.mkdirSync(path.join(this.genDir(meta.id, newGen), 'state'), { recursive: true });
    fs.mkdirSync(path.join(this.genDir(meta.id, newGen), 'native'), { recursive: true });
    this.writeGenPreferences(meta.id, newGen, defaultPreferences());
    let revision = 0;
    if (meta.template === 'progress') {
      revision = this.seedProgressSlotIfBundled(meta.id, newGen);
    }
    meta.backup = oldGen;
    meta.generation = newGen;
    meta.revision = revision;
    meta.updatedAt = new Date().toISOString();
    this.writeSlotMeta(meta);
    return this.toSummary(meta, this.readIndex().selected);
  }

  public restoreBackup(slotId: string): SlotSummary {
    this.assertCold(slotId);
    const meta = this.readSlotMeta(slotId);
    if (!meta.backup || !fs.existsSync(this.genDir(meta.id, meta.backup))) {
      throw new Error(`slot_backup_unavailable: ${slotId}`);
    }
    const prevCurrent = meta.generation;
    meta.generation = meta.backup;
    meta.backup = prevCurrent;
    // Refresh revision from restored head if present
    const headPath = path.join(this.genDir(meta.id, meta.generation), 'state', `off3_${meta.template}_head.json`);
    if (fs.existsSync(headPath)) {
      try {
        const head = JSON.parse(fs.readFileSync(headPath, 'utf8')) as { revision?: number };
        if (typeof head.revision === 'number') meta.revision = head.revision;
      } catch {
        // keep existing
      }
    } else {
      meta.revision = 0;
    }
    meta.updatedAt = new Date().toISOString();
    this.writeSlotMeta(meta);
    return this.toSummary(meta, this.readIndex().selected);
  }

  public deleteSlot(slotId: string): void {
    this.assertCold(slotId);
    const index = this.readIndex();
    if (index.order.length <= 1) {
      throw new Error('cannot_delete_last_slot');
    }
    if (!index.order.includes(slotId)) {
      throw new Error(`slot_not_found: ${slotId}`);
    }
    index.order = index.order.filter((id) => id !== slotId);
    if (index.selected === slotId) {
      index.selected = index.order[0];
    }
    this.writeIndex(index);
    fs.rmSync(this.slotDir(slotId), { recursive: true, force: true });
  }

  /**
   * Acquires an exclusive writer lease for a slot's active generation and returns a StoreBridge
   * compatible with @magia/offline-core's OfflineRuntimeManager.
   */
  public acquireWriter(slotId?: string): SlotWriterLease {
    this.assertCold();
    const targetId = slotId || this.getSelectedSlotId();
    const meta = this.readSlotMeta(targetId);
    this.activeWriterSlotId = meta.id;

    const gDir = this.genDir(meta.id, meta.generation);
    const stateDir = path.join(gDir, 'state');
    const nativeDir = path.join(gDir, 'native');
    fs.mkdirSync(stateDir, { recursive: true });
    fs.mkdirSync(nativeDir, { recursive: true });

    const headKey = `off3_${meta.template}_head`;
    let released = false;

    const keyToPath = (key: string): string => {
      const safe = key.replace(/[^A-Za-z0-9_.-]/g, '_');
      return path.join(stateDir, `${safe}.json`);
    };

    const storeBridge: StoreBridge = {
      get: (key: string): string | null => {
        const p = keyToPath(key);
        if (!fs.existsSync(p)) return null;
        return fs.readFileSync(p, 'utf8');
      },
      set: (key: string, value: string): boolean => {
        if (released) throw new Error('slot_writer_released');
        writeFileAtomic(keyToPath(key), value);
        if (key === headKey) {
          try {
            const parsed = JSON.parse(value) as { revision?: number };
            if (typeof parsed.revision === 'number') {
              const latest = this.readSlotMeta(meta.id);
              latest.revision = parsed.revision;
              latest.updatedAt = new Date().toISOString();
              this.writeSlotMeta(latest);
            }
          } catch {
            // ignore metadata sync error
          }
        }
        return true;
      },
      remove: (key: string): boolean => {
        if (released) throw new Error('slot_writer_released');
        const p = keyToPath(key);
        if (fs.existsSync(p)) fs.unlinkSync(p);
        return true;
      },
      list: (): string => {
        if (!fs.existsSync(stateDir)) return '[]';
        const keys = fs
          .readdirSync(stateDir)
          .filter((f) => f.endsWith('.json'))
          .map((f) => f.slice(0, -5))
          .sort();
        return JSON.stringify(keys);
      },
    };

    return {
      slotId: meta.id,
      template: meta.template,
      generation: meta.generation,
      stateDir,
      nativeDir,
      storeBridge,
      release: () => {
        if (!released) {
          released = true;
          if (this.activeWriterSlotId === meta.id) {
            this.activeWriterSlotId = null;
          }
        }
      },
    };
  }

  /**
   * Exports a cold slot into a pure Android-interoperable MagiaOfflineSlotArchive/v1 ZIP.
   */
  public exportSlotToZipBuffer(slotId: string): {
    zipBytes: Buffer;
    template: SlotTemplate;
    label: string;
  } {
    this.assertCold(slotId);
    const meta = this.readSlotMeta(slotId);
    const gameplayExps = meta.enabledExpansions.filter((e) => e.contentType === 'gameplay');
    if (gameplayExps.length > 0) {
      throw new Error(
        `slot_contains_gameplay_expansions: ${gameplayExps.map((e) => e.id).join(', ')}`
      );
    }
    const prefs = this.readGenPreferences(meta.id, meta.generation);
    const state = this.readGenState(meta.id, meta.generation, meta.template);
    const nativeFiles = this.readGenNative(meta.id, meta.generation);
    const { zipBytes } = buildSlotArchiveZip({
      template: meta.template,
      label: meta.label,
      preferences: prefs,
      state,
      native: nativeFiles,
    });
    return { zipBytes, template: meta.template, label: meta.label };
  }

  public exportSlotToFile(slotId: string, outPath: string): { bytes: number; path: string } {
    const { zipBytes } = this.exportSlotToZipBuffer(slotId);
    const abs = path.resolve(outPath);
    writeFileAtomic(abs, zipBytes);
    return { bytes: zipBytes.length, path: abs };
  }

  /**
   * Imports a MagiaOfflineSlotArchive/v1 ZIP (from Android or MagiaSaveEditor) as a brand new slot.
   */
  public importZipAsNewSlot(
    zipInput: Buffer | string,
    options?: { label?: string; select?: boolean }
  ): SlotSummary {
    const zipBytes = typeof zipInput === 'string' ? fs.readFileSync(zipInput) : zipInput;
    const parsed = parseSlotArchiveZip(zipBytes);
    const label = options?.label ? validateLabel(options.label) : parsed.manifest.label;
    const id = newSlotId();
    const gen = newGenerationId();
    const now = new Date().toISOString();

    this.populateGeneration(id, gen, parsed.preferences, parsed.state, parsed.native);

    const meta: SlotMetadata = {
      schema: SLOT_LIBRARY_SCHEMA,
      id,
      label,
      template: parsed.manifest.template,
      generation: gen,
      revision: parsed.revision,
      backup: null,
      createdAt: now,
      updatedAt: now,
      enabledExpansions: [],
    };
    this.writeSlotMeta(meta);
    const index = this.readIndex();
    index.order.push(id);
    if (options?.select) {
      this.assertCold();
      index.selected = id;
    }
    this.writeIndex(index);
    return this.toSummary(meta, index.selected);
  }

  /**
   * Atomically replaces an existing cold slot's contents from a verified MagiaOfflineSlotArchive/v1 ZIP
   * (e.g. saved by MagiaSaveEditor), retaining the previous generation as meta.backup for 1-click rollback.
   */
  public replaceSlotFromZip(slotId: string, zipInput: Buffer | string): SlotSummary {
    this.assertCold(slotId);
    const meta = this.readSlotMeta(slotId);
    const zipBytes = typeof zipInput === 'string' ? fs.readFileSync(zipInput) : zipInput;
    const parsed = parseSlotArchiveZip(zipBytes);
    if (parsed.manifest.template !== meta.template) {
      throw new Error(
        `slot_template_mismatch: expected=${meta.template}, archive=${parsed.manifest.template}`
      );
    }

    const newGen = newGenerationId();
    this.populateGeneration(meta.id, newGen, parsed.preferences, parsed.state, parsed.native);

    const oldBackup = meta.backup;
    meta.backup = meta.generation;
    meta.generation = newGen;
    meta.revision = parsed.revision;
    meta.label = parsed.manifest.label;
    meta.updatedAt = new Date().toISOString();
    this.writeSlotMeta(meta);

    // Clean up obsolete older-than-backup generation directory
    if (oldBackup && oldBackup !== meta.backup && oldBackup !== meta.generation) {
      fs.rmSync(this.genDir(meta.id, oldBackup), { recursive: true, force: true });
    }
    return this.toSummary(meta, this.readIndex().selected);
  }
}
