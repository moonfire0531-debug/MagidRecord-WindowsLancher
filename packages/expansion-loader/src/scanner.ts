/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type {
  DiscoveredExpansion,
  ExpansionGuardResult,
  MissingExpansionIssue,
  SlotExpansionRequirement,
} from './types';
import { validateExpansionManifest } from './validator';

/**
 * Lightweight Central Directory reader for extracting `expansion.json` from a `.zip` expansion pack.
 */
function readFileFromZip(zipPath: string, targetName: string): Buffer | null {
  const buf = fs.readFileSync(zipPath);
  const searchStart = Math.max(0, buf.length - 65557);
  let eocd = -1;
  for (let i = buf.length - 22; i >= searchStart; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  let pos = cdOffset;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > eocd || buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const lfhOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    if (name === targetName) {
      const lfhNameLen = buf.readUInt16LE(lfhOffset + 26);
      const lfhExtraLen = buf.readUInt16LE(lfhOffset + 28);
      const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
      const comp = buf.subarray(dataStart, dataStart + compSize);
      return method === 0 ? Buffer.from(comp) : zlib.inflateRawSync(comp);
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

export function scanExpansionsDir(expansionsDir: string): DiscoveredExpansion[] {
  const absDir = path.resolve(expansionsDir);
  if (!fs.existsSync(absDir)) return [];

  const results: DiscoveredExpansion[] = [];
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const ent of entries) {
    const full = path.join(absDir, ent.name);
    if (ent.isDirectory()) {
      const manifestPath = path.join(full, 'expansion.json');
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        const checked = validateExpansionManifest(raw);
        results.push({
          id: checked.manifest?.id || ent.name,
          sourcePath: full,
          sourceKind: 'directory',
          valid: checked.valid,
          errors: checked.errors,
          manifest: checked.manifest,
        });
      } catch (err) {
        results.push({
          id: ent.name,
          sourcePath: full,
          sourceKind: 'directory',
          valid: false,
          errors: [`failed to parse expansion.json: ${err instanceof Error ? err.message : String(err)}`],
        });
      }
    } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.zip')) {
      try {
        const data = readFileFromZip(full, 'expansion.json');
        if (!data) continue;
        const raw = JSON.parse(data.toString('utf8'));
        const checked = validateExpansionManifest(raw);
        results.push({
          id: checked.manifest?.id || ent.name.slice(0, -4),
          sourcePath: full,
          sourceKind: 'zip',
          valid: checked.valid,
          errors: checked.errors,
          manifest: checked.manifest,
        });
      } catch (err) {
        results.push({
          id: ent.name.slice(0, -4),
          sourcePath: full,
          sourceKind: 'zip',
          valid: false,
          errors: [`failed to inspect expansion zip: ${err instanceof Error ? err.message : String(err)}`],
        });
      }
    }
  }

  return results.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Evaluates whether a slot's declared enabledExpansions are satisfied before launch.
 * Missing or invalid `gameplay` expansions block launch; missing `cosmetic` expansions only warn.
 */
export function checkSlotExpansionGuard(
  requirements: readonly SlotExpansionRequirement[],
  discovered: readonly DiscoveredExpansion[]
): ExpansionGuardResult {
  const byId = new Map<string, DiscoveredExpansion>();
  for (const exp of discovered) {
    byId.set(exp.id, exp);
  }

  const blocking: MissingExpansionIssue[] = [];
  const warnings: MissingExpansionIssue[] = [];

  for (const req of requirements) {
    const found = byId.get(req.id);
    let issue: MissingExpansionIssue | null = null;
    if (!found) {
      issue = {
        id: req.id,
        requiredVersion: req.version,
        contentType: req.contentType,
        reason: 'not_installed',
      };
    } else if (!found.valid || !found.manifest) {
      issue = {
        id: req.id,
        requiredVersion: req.version,
        contentType: req.contentType,
        reason: 'invalid_manifest',
      };
    } else if (req.version && found.manifest.version !== req.version) {
      issue = {
        id: req.id,
        requiredVersion: req.version,
        contentType: req.contentType,
        reason: 'version_mismatch',
        installedVersion: found.manifest.version,
      };
    }
    if (issue) {
      if (req.contentType === 'gameplay') blocking.push(issue);
      else warnings.push(issue);
    }
  }

  return {
    allowed: blocking.length === 0,
    blocking,
    warnings,
  };
}
