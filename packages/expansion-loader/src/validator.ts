/* SPDX-License-Identifier: GPL-3.0-only */
import type {
  ExpansionCapability,
  ExpansionContentType,
  ExpansionIdRange,
  ExpansionManifest,
  ExpansionValidationResult,
} from './types';

const ID_RE = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

const COSMETIC_CAPABILITIES = new Set<ExpansionCapability>(['assets', 'localization', 'audio']);
const ALL_CAPABILITIES = new Set<ExpansionCapability>([
  'assets',
  'localization',
  'audio',
  'story',
  'chara',
  'memoria',
  'quest',
  'gacha',
  'shop',
]);

/** Official Magia Record entity IDs reside below 900000; custom gameplay expansions must stay >= 900000. */
export const CUSTOM_ID_FLOOR = 900000;

export function validateExpansionManifest(raw: unknown): ExpansionValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['expansion.json must be a JSON object'] };
  }
  const obj = raw as Record<string, unknown>;

  if (obj.schema !== 'magia.expansion/v1') {
    errors.push(`schema must be "magia.expansion/v1", got ${String(obj.schema)}`);
  }
  if (typeof obj.id !== 'string' || !ID_RE.test(obj.id)) {
    errors.push(`invalid expansion id: ${String(obj.id)}`);
  }
  if (typeof obj.name !== 'string' || !obj.name.trim() || obj.name.length > 80) {
    errors.push('name must be a non-empty string (<= 80 chars)');
  }
  if (typeof obj.version !== 'string' || !SEMVER_RE.test(obj.version)) {
    errors.push(`version must be semver (x.y.z), got ${String(obj.version)}`);
  }
  if (typeof obj.minHostVersion !== 'string' || !SEMVER_RE.test(obj.minHostVersion)) {
    errors.push(`minHostVersion must be semver (x.y.z), got ${String(obj.minHostVersion)}`);
  }

  let contentType: ExpansionContentType = 'cosmetic';
  if (obj.contentType !== 'cosmetic' && obj.contentType !== 'gameplay') {
    errors.push(`contentType must be "cosmetic" or "gameplay", got ${String(obj.contentType)}`);
  } else {
    contentType = obj.contentType;
  }

  const capabilities: ExpansionCapability[] = [];
  if (!Array.isArray(obj.capabilities) || obj.capabilities.length === 0) {
    errors.push('capabilities must be a non-empty array');
  } else {
    for (const c of obj.capabilities) {
      if (typeof c !== 'string' || !ALL_CAPABILITIES.has(c as ExpansionCapability)) {
        errors.push(`unknown capability: ${String(c)}`);
        continue;
      }
      const cap = c as ExpansionCapability;
      if (contentType === 'cosmetic' && !COSMETIC_CAPABILITIES.has(cap)) {
        errors.push(`cosmetic expansion cannot declare gameplay capability "${cap}"`);
      }
      capabilities.push(cap);
    }
  }

  let idRanges: Record<string, ExpansionIdRange> | undefined;
  if (obj.idRanges !== undefined) {
    if (!obj.idRanges || typeof obj.idRanges !== 'object' || Array.isArray(obj.idRanges)) {
      errors.push('idRanges must be an object');
    } else {
      idRanges = {};
      for (const [domain, range] of Object.entries(obj.idRanges as Record<string, unknown>)) {
        if (!range || typeof range !== 'object' || Array.isArray(range)) {
          errors.push(`idRanges.${domain} must be { min, max }`);
          continue;
        }
        const r = range as Record<string, unknown>;
        const min = Number(r.min);
        const max = Number(r.max);
        if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
          errors.push(`idRanges.${domain} has invalid min/max`);
          continue;
        }
        if (min < CUSTOM_ID_FLOOR) {
          errors.push(`idRanges.${domain}.min (${min}) must be >= ${CUSTOM_ID_FLOOR} to avoid official ID collisions`);
        }
        idRanges[domain] = { min, max };
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const manifest: ExpansionManifest = {
    schema: 'magia.expansion/v1',
    id: obj.id as string,
    name: (obj.name as string).trim(),
    version: obj.version as string,
    minHostVersion: obj.minHostVersion as string,
    contentType,
    capabilities,
    dependencies:
      obj.dependencies && typeof obj.dependencies === 'object' && !Array.isArray(obj.dependencies)
        ? (obj.dependencies as Record<string, string>)
        : undefined,
    idRanges,
    provides:
      obj.provides && typeof obj.provides === 'object' && !Array.isArray(obj.provides)
        ? (obj.provides as Record<string, string>)
        : undefined,
    grants: Array.isArray(obj.grants) ? obj.grants.map(String) : undefined,
    description: typeof obj.description === 'string' ? obj.description : undefined,
  };

  return { valid: true, errors: [], manifest };
}
