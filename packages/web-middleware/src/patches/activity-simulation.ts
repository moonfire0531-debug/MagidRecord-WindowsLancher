/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineActivitySimulationTemplates.java.
 * Exact byte-offset hash-verified activity & CollectionDetailView transforms.
 */
import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../hash';

export interface ByteEditRule {
  readonly start: number;
  readonly end: number;
  readonly replacement: string;
}

export interface ActivityTemplateRule {
  readonly path: string;
  readonly before: string;
  readonly after: string;
  readonly edits: readonly ByteEditRule[];
}

export interface ActivityTemplateResult {
  readonly bytes: Buffer;
  readonly status: 'NOT_TARGET' | 'ALREADY_COMPATIBLE' | 'APPLIED' | 'UNKNOWN_SOURCE';
}

let cachedRules: readonly ActivityTemplateRule[] | null = null;
let handledPaths: Set<string> | null = null;

function loadRules(): readonly ActivityTemplateRule[] {
  if (cachedRules) return cachedRules;
  const candidates = [
    path.join(__dirname, 'activity-simulation-rules.json'),
    path.resolve(__dirname, '..', '..', 'src', 'patches', 'activity-simulation-rules.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      cachedRules = JSON.parse(fs.readFileSync(p, 'utf8')) as ActivityTemplateRule[];
      handledPaths = new Set(cachedRules.map((r) => r.path));
      return cachedRules;
    }
  }
  cachedRules = [];
  handledPaths = new Set();
  return cachedRules;
}

export function handlesActivitySimulationTemplates(relPath: string): boolean {
  loadRules();
  return handledPaths!.has(relPath);
}

export function applyActivitySimulationTemplates(relPath: string, input: Buffer): ActivityTemplateResult {
  const rules = loadRules();
  if (!handledPaths!.has(relPath)) return { bytes: input, status: 'NOT_TARGET' };
  const hash = sha256Hex(input);
  const rule = rules.find((r) => r.path === relPath && (r.before === hash || r.after === hash));
  if (!rule) return { bytes: input, status: 'UNKNOWN_SOURCE' };
  if (rule.after === hash) return { bytes: input, status: 'ALREADY_COMPATIBLE' };

  const chunks: Buffer[] = [];
  let prev = 0;
  for (const e of rule.edits) {
    if (e.start < prev || e.end < e.start || e.end > input.length) {
      throw new Error(`activity_template_edit_range: ${relPath}`);
    }
    chunks.push(input.subarray(prev, e.start));
    chunks.push(Buffer.from(e.replacement, 'utf8'));
    prev = e.end;
  }
  chunks.push(input.subarray(prev));
  const result = Buffer.concat(chunks);
  if (sha256Hex(result) !== rule.after) {
    throw new Error(`activity_template_output_hash: ${relPath}`);
  }
  return { bytes: result, status: 'APPLIED' };
}
