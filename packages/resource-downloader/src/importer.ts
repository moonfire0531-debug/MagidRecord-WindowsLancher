/* SPDX-License-Identifier: GPL-3.0-only */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { extractZipEntryStreaming, inspectLocalPackZip, listZipEntries } from './envelope';
import { computeFileSha256, readPackCommitMap, writePackCommit } from './inventory';
import type { PackImportResult } from './types';

export interface ImportPackOptions {
  /** If set, enforces JSxx/Packxx source_commit lock against this commit hash */
  expectedSourceCommit?: string;
  /** Optional callback invoked right after atomic replacement (e.g., resolver.reloadZipVfs()) */
  onImported?: (result: PackImportResult) => void;
}

/**
 * Imports a local pack ZIP or 3-piece official import envelope into `externalPacksDir` atomically.
 * Enforces inner SHA-256 verification and JSxx <-> Packxx `source_commit` pairing lock.
 */
export async function importLocalPackFile(
  sourceFilePath: string,
  externalPacksDir: string,
  options?: ImportPackOptions
): Promise<PackImportResult> {
  const absSource = path.resolve(sourceFilePath);
  const absDestDir = path.resolve(externalPacksDir);
  if (!fs.existsSync(absSource)) {
    throw new Error(`pack_source_missing: ${absSource}`);
  }
  fs.mkdirSync(absDestDir, { recursive: true });

  const inspection = inspectLocalPackZip(absSource);
  if (inspection.kind === 'unknown' || !inspection.targetPackName) {
    throw new Error(`unrecognized_pack_archive: ${path.basename(absSource)}`);
  }

  // Enforce JSxx <-> Packxx source_commit pairing lock
  if (inspection.sourceCommit) {
    if (options?.expectedSourceCommit && inspection.sourceCommit !== options.expectedSourceCommit) {
      throw new Error(
        `source_commit_mismatch: archive=${inspection.sourceCommit}, expected=${options.expectedSourceCommit}`
      );
    }
    const existingCommits = readPackCommitMap(absDestDir);
    const peerPack =
      inspection.targetPackName === 'cn_js_delta_v2.zip'
        ? 'cn_offline_delta.zip'
        : inspection.targetPackName === 'cn_offline_delta.zip'
          ? 'cn_js_delta_v2.zip'
          : null;
    if (peerPack && existingCommits[peerPack] && existingCommits[peerPack] !== inspection.sourceCommit) {
      // Allow only when caller explicitly supplies expectedSourceCommit matching the new archive
      if (options?.expectedSourceCommit !== inspection.sourceCommit) {
        throw new Error(
          `pack_pairing_lock_conflict: ${inspection.targetPackName} (${inspection.sourceCommit}) != ${peerPack} (${existingCommits[peerPack]})`
        );
      }
    }
  }

  const destPath = path.join(absDestDir, inspection.targetPackName);
  const tmpPath = `${destPath}.import.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;

  let bytes = 0;
  let sha256 = '';

  try {
    if (inspection.kind === 'js-envelope' || inspection.kind === 'pack-envelope') {
      const entries = listZipEntries(absSource);
      const payloadEntry = entries.find((e) => e.name === inspection.innerPayloadEntry);
      if (!payloadEntry) {
        throw new Error(`envelope_payload_missing: ${inspection.innerPayloadEntry}`);
      }
      const extracted = await extractZipEntryStreaming(absSource, payloadEntry, tmpPath);
      bytes = extracted.bytes;
      sha256 = extracted.sha256;
      if (inspection.expectedSha256 && sha256 !== inspection.expectedSha256) {
        throw new Error(
          `envelope_payload_sha256_mismatch: expected=${inspection.expectedSha256}, actual=${sha256}`
        );
      }
    } else {
      await fs.promises.copyFile(absSource, tmpPath);
      bytes = fs.statSync(tmpPath).size;
      sha256 = await computeFileSha256(tmpPath);
    }

    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }

  if (inspection.sourceCommit) {
    writePackCommit(absDestDir, inspection.targetPackName, inspection.sourceCommit);
  }

  const result: PackImportResult = {
    ok: true,
    kind: inspection.kind,
    importedFileName: inspection.targetPackName,
    destPath,
    bytes,
    sha256,
    sourceCommit: inspection.sourceCommit,
  };

  if (options?.onImported) {
    options.onImported(result);
  }
  return result;
}
