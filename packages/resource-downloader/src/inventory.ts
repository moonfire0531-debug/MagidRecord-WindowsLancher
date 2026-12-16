/* SPDX-License-Identifier: GPL-3.0-only */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  PackDescriptor,
  PackInventoryItem,
  PackInventoryReport,
  ResourceBindingSummary,
} from './types';

export const KNOWN_PACKS: readonly PackDescriptor[] = [
  { fileName: 'cn_js_delta_v2.zip', category: 'js', required: true, description: 'JS 增量补丁包 (JSxx)' },
  { fileName: 'cn_js_update_v2.zip', category: 'js', required: true, description: 'JS 全量基础包 (full104/full105)' },
  { fileName: 'cn_offline_delta.zip', category: 'offline', required: true, description: '离线增量补丁包 (Packxx)' },
  { fileName: 'cn_offline_update.zip', category: 'offline', required: true, description: '离线基础数据包 (Pack17)' },
  { fileName: 'cn_magica_resource.zip', category: 'core', required: true, description: '核心前端与通用资源' },
  { fileName: 'cn_base_00_db.zip', category: 'base', required: false, description: '基础数据库包' },
  { fileName: 'cn_base_01_json.zip', category: 'base', required: false, description: '基础 JSON 数据包' },
  { fileName: 'cn_base_02.zip', category: 'base', required: true, description: '基础美术资源 02' },
  { fileName: 'cn_base_03.zip', category: 'base', required: true, description: '基础美术资源 03' },
  { fileName: 'cn_base_04.zip', category: 'base', required: true, description: '基础美术资源 04' },
  { fileName: 'cn_base_05.zip', category: 'base', required: true, description: '基础美术资源 05' },
  { fileName: 'cn_base_06.zip', category: 'base', required: true, description: '基础美术资源 06' },
  { fileName: 'cn_scenario_img.zip', category: 'scenario', required: false, description: '剧情立绘与背景包' },
  { fileName: 'cn_scenario_update.zip', category: 'scenario', required: false, description: '剧情增量更新包' },
  { fileName: 'cn_voice_01.zip', category: 'voice', required: false, description: '角色语音包 01' },
  { fileName: 'cn_voice_02_done.zip', category: 'voice', required: false, description: '角色语音包 02' },
  { fileName: 'movie.zip', category: 'movie', required: false, description: '过场影片包 01' },
  { fileName: 'movie2.zip', category: 'movie', required: false, description: '过场影片包 02 (Scene0 OP 等)' },
];

export const KNOWN_PACK_NAMES = new Set<string>(KNOWN_PACKS.map((p) => p.fileName));

export function readPackCommitMap(externalPacksDir: string): Record<string, string> {
  const metaPath = path.join(path.resolve(externalPacksDir), '.pack-commits.json');
  if (!fs.existsSync(metaPath)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function writePackCommit(externalPacksDir: string, packFileName: string, commit: string): void {
  const absDir = path.resolve(externalPacksDir);
  fs.mkdirSync(absDir, { recursive: true });
  const map = readPackCommitMap(absDir);
  map[packFileName] = commit;
  const metaPath = path.join(absDir, '.pack-commits.json');
  const tmp = `${metaPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(map, null, 2), 'utf8');
  fs.renameSync(tmp, metaPath);
}

export function readResourceBinding(bindingPath: string): ResourceBindingSummary | null {
  if (!bindingPath || !fs.existsSync(bindingPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(bindingPath, 'utf8')) as Record<string, unknown>;
    return {
      schema: String(raw.schema || ''),
      contentVersion: String(raw.contentVersion || ''),
      resourceSourceCommit: String(raw.resourceSourceCommit || ''),
      pack17Version: Number(raw.pack17Version || 0),
      pack18Version: Number(raw.pack18Version || 0),
      pack17ManifestSHA256: String(raw.pack17ManifestSHA256 || ''),
      pack18ManifestSHA256: String(raw.pack18ManifestSHA256 || ''),
    };
  } catch {
    return null;
  }
}

export function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function verifyFileSha256(filePath: string, expectedSha256: string): Promise<boolean> {
  const actual = await computeFileSha256(filePath);
  return actual.toLowerCase() === expectedSha256.trim().toLowerCase();
}

export function scanExternalPacks(
  externalPacksDir: string,
  options?: { bindingPath?: string }
): PackInventoryReport {
  const absDir = path.resolve(externalPacksDir);
  const binding = options?.bindingPath ? readResourceBinding(options.bindingPath) : null;
  const commits = readPackCommitMap(absDir);

  const items: PackInventoryItem[] = [];
  const missingRequired: string[] = [];
  let presentCount = 0;
  let totalBytes = 0;

  for (const desc of KNOWN_PACKS) {
    const full = path.join(absDir, desc.fileName);
    let present = false;
    let bytes = 0;
    let mtimeMs = 0;
    try {
      const st = fs.statSync(full);
      if (st.isFile() && st.size > 0) {
        present = true;
        bytes = st.size;
        mtimeMs = st.mtimeMs;
      }
    } catch {
      // absent
    }
    if (present) {
      presentCount += 1;
      totalBytes += bytes;
    } else if (desc.required) {
      missingRequired.push(desc.fileName);
    }
    items.push({
      fileName: desc.fileName,
      category: desc.category,
      required: desc.required,
      description: desc.description,
      present,
      bytes,
      mtimeMs,
      sourceCommit: commits[desc.fileName],
    });
  }

  let pairingWarning: string | null = null;
  const jsCommit = commits['cn_js_delta_v2.zip'];
  const packCommit = commits['cn_offline_delta.zip'];
  if (jsCommit && packCommit && jsCommit !== packCommit) {
    pairingWarning = `JS 增量包 (${jsCommit.slice(0, 8)}) 与离线增量包 (${packCommit.slice(0, 8)}) source_commit 不一致，建议导入同一版本的配对补丁包。`;
  } else if (binding?.resourceSourceCommit) {
    const expected = binding.resourceSourceCommit;
    if (jsCommit && jsCommit !== expected) {
      pairingWarning = `JS 增量包提交 (${jsCommit.slice(0, 8)}) 与当前资源绑定 (${expected.slice(0, 8)}) 不一致。`;
    } else if (packCommit && packCommit !== expected) {
      pairingWarning = `离线增量包提交 (${packCommit.slice(0, 8)}) 与当前资源绑定 (${expected.slice(0, 8)}) 不一致。`;
    }
  }

  return {
    externalPacksDir: absDir,
    binding,
    items,
    presentCount,
    totalCount: KNOWN_PACKS.length,
    missingRequired,
    totalBytes,
    pairingWarning,
  };
}
