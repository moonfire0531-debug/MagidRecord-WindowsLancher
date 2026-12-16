#!/usr/bin/env node
/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * One-way importer from the frozen upstream Android baseline (MAGIA_android_1.8.2)
 * into MAGIA-Windows:
 *   - Open-source business code -> packages/* (Git-tracked, zero-intrusion mirror)
 *   - Closed-source game/APK runtime assets -> runtime-assets/ (strictly .gitignored)
 *
 * Usage:
 *   node tools/import-android-assets.mjs [--source <dir>] [--apk-dir <dir>] [--force] [--code-only | --assets-only]
 *   node tools/import-android-assets.mjs --verify
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_SOURCE = process.env.MAGIA_ANDROID_SOURCE || 'E:\\Users\\moonfire\\OtherProjects\\MAGIA_android_1.8.2';
const MANIFEST_PATH = path.join(REPO_ROOT, 'runtime-assets', 'import-manifest.json');

function parseArgs(argv) {
  const opts = {
    source: DEFAULT_SOURCE,
    apkDir: null,
    force: false,
    verify: false,
    codeOnly: false,
    assetsOnly: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--source' && argv[i + 1]) opts.source = path.resolve(argv[++i]);
    else if (a === '--apk-dir' && argv[i + 1]) opts.apkDir = path.resolve(argv[++i]);
    else if (a === '--force') opts.force = true;
    else if (a === '--verify') opts.verify = true;
    else if (a === '--code-only') opts.codeOnly = true;
    else if (a === '--assets-only') opts.assetsOnly = true;
    else if (a === '--help' || a === '-h') {
      console.log(
        'Usage: node tools/import-android-assets.mjs [--source <dir>] [--apk-dir <dir>] [--force] [--verify] [--code-only | --assets-only]'
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  try {
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function detectApkDir(sourceDir, explicitApkDir) {
  if (explicitApkDir) return explicitApkDir;
  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  const candidates = entries
    .filter((e) => e.isDirectory() && e.name.startsWith('magireco-legacy-client-'))
    .map((e) => e.name)
    .sort()
    .reverse();
  if (candidates.length === 0) {
    throw new Error(`No unpacked magireco-legacy-client-* directory found under ${sourceDir}`);
  }
  return path.join(sourceDir, candidates[0]);
}

function copyFileIncremental(src, dst, opts, stats) {
  const srcStat = fs.statSync(src);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  let needCopy = opts.force;
  if (!needCopy) {
    try {
      const dstStat = fs.statSync(dst);
      if (dstStat.size !== srcStat.size || Math.abs(dstStat.mtimeMs - srcStat.mtimeMs) > 2000) {
        needCopy = true;
      }
    } catch {
      needCopy = true;
    }
  }
  if (needCopy) {
    fs.copyFileSync(src, dst);
    try {
      fs.utimesSync(dst, srcStat.atime, srcStat.mtime);
    } catch {
      // Non-fatal on some filesystems
    }
    stats.copied += 1;
  } else {
    stats.skipped += 1;
  }
  stats.files += 1;
  stats.bytes += srcStat.size;
}

function copyDirRecursive(srcDir, dstDir, opts, stats, filterFn = null) {
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Missing source directory: ${srcDir}`);
  }
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (filterFn && !filterFn(entry, srcPath)) continue;
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath, opts, stats, filterFn);
    } else if (entry.isFile()) {
      copyFileIncremental(srcPath, dstPath, opts, stats);
    }
  }
}

function copyIfExistsFile(src, dst, opts, stats) {
  if (!fs.existsSync(src)) return false;
  copyFileIncremental(src, dst, opts, stats);
  return true;
}

function importOpenSourceCode(sourceDir, opts) {
  const stats = { files: 0, copied: 0, skipped: 0, bytes: 0 };
  const offlineDir = path.join(sourceDir, 'offline');

  // 1. Root license notices
  for (const name of ['LICENSE', 'LICENSE.additional-terms', 'THIRD-PARTY-NOTICES.md']) {
    copyIfExistsFile(path.join(sourceDir, name), path.join(REPO_ROOT, name), opts, stats);
  }

  // 2. offline/src (84 modules) + read-compact-catalog.js + modules.json + LICENSE.scope.md
  const vendorSrcDst = path.join(REPO_ROOT, 'packages', 'offline-core', 'vendor-src');
  copyDirRecursive(path.join(offlineDir, 'src'), vendorSrcDst, opts, stats);
  copyFileIncremental(
    path.join(offlineDir, 'tools', 'read-compact-catalog.js'),
    path.join(vendorSrcDst, 'read-compact-catalog.js'),
    opts,
    stats
  );
  copyFileIncremental(
    path.join(offlineDir, 'modules.json'),
    path.join(vendorSrcDst, 'modules.json'),
    opts,
    stats
  );
  copyIfExistsFile(
    path.join(offlineDir, 'LICENSE.scope.md'),
    path.join(vendorSrcDst, 'LICENSE.scope.md'),
    opts,
    stats
  );

  // 3. Portable runtime unit tests from offline/tests/ (excluding catalog-builder tools/* tests and Android Java patch tests)
  const testsSrc = path.join(offlineDir, 'tests');
  const testsDst = path.join(REPO_ROOT, 'packages', 'offline-core', 'tests', 'upstream');
  const regPath = path.join(testsSrc, 'integration-suites.json');
  const registry = JSON.parse(fs.readFileSync(regPath, 'utf8'));
  const externalSuites = new Set((registry.suites || []).map((s) => s.file));
  const excludedRuntimeTests = new Set([
    'test-runner-contract.test.js', // Upstream repo layout contract
    'player-reports-169.test.js', // Asserts Android Java CNOfflineTemplateCompat.java source directly
  ]);
  const excludedFixtures = new Set([
    'win-voice-roster.json', // 5.7 MB external-catalog integration fixture
    'win-voice-reference.json',
    'scene0-film-missions',
    'integration-suites-m353.json',
    'mixed-shops-fixture.js',
  ]);

  fs.mkdirSync(testsDst, { recursive: true });
  for (const entry of fs.readdirSync(testsSrc, { withFileTypes: true })) {
    const srcPath = path.join(testsSrc, entry.name);
    const dstPath = path.join(testsDst, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'fixtures') {
        copyDirRecursive(srcPath, dstPath, opts, stats, (e) => !excludedFixtures.has(e.name));
      }
      continue;
    }
    if (!entry.isFile()) continue;
    if (externalSuites.has(entry.name) || excludedRuntimeTests.has(entry.name)) continue;
    if (entry.name.endsWith('.integration.js') || entry.name.endsWith('.integration.cjs')) continue;
    if (entry.name.endsWith('.cpp') || entry.name.endsWith('.py')) continue;
    if (entry.name.endsWith('.test.js')) {
      const content = fs.readFileSync(srcPath, 'utf8');
      if (/(?:\.\.\/tools\/|offline\/tools\/)/.test(content)) continue;
      copyFileIncremental(srcPath, dstPath, opts, stats);
    } else if (
      entry.name === 'fixtures.js' ||
      entry.name === 'fixture-activity-defaults.json' ||
      entry.name === 'rank-settlement-fixture.js'
    ) {
      copyFileIncremental(srcPath, dstPath, opts, stats);
    }
  }

  // 4. offline/overlay -> packages/launcher-ui/vendor-overlay
  copyDirRecursive(
    path.join(offlineDir, 'overlay'),
    path.join(REPO_ROOT, 'packages', 'launcher-ui', 'vendor-overlay'),
    opts,
    stats
  );

  // 5. offline/save-editor-src/magiasave -> packages/save-editor/magiasave
  copyDirRecursive(
    path.join(offlineDir, 'save-editor-src', 'magiasave'),
    path.join(REPO_ROOT, 'packages', 'save-editor', 'magiasave'),
    opts,
    stats,
    (entry) => entry.name !== '__pycache__' && !entry.name.endsWith('.pyc')
  );
  copyIfExistsFile(
    path.join(offlineDir, 'save-editor-src', 'README.md'),
    path.join(REPO_ROOT, 'packages', 'save-editor', 'UPSTREAM_README.md'),
    opts,
    stats
  );
  // Save editor web UI (open-source HTML/JS/CSS)
  const saveEditorWebCandidates = [
    path.join(offlineDir, 'save-editor-src', 'web'),
    path.join(path.dirname(sourceDir), 'MagiaSaveEditor', 'web'),
  ];
  for (const webSrc of saveEditorWebCandidates) {
    if (fs.existsSync(webSrc)) {
      copyDirRecursive(webSrc, path.join(REPO_ROOT, 'packages', 'save-editor', 'web'), opts, stats);
      break;
    }
  }

  return stats;
}

function importRuntimeAssets(sourceDir, apkDir, opts) {
  const stats = { files: 0, copied: 0, skipped: 0, bytes: 0 };
  const offlineDir = path.join(sourceDir, 'offline');
  const apkExtractedDst = path.join(REPO_ROOT, 'runtime-assets', 'apk-extracted');
  const supplementsDst = path.join(REPO_ROOT, 'runtime-assets', 'supplements');

  // 1. APK assets/magia/offline/
  copyDirRecursive(
    path.join(apkDir, 'assets', 'magia', 'offline'),
    path.join(apkExtractedDst, 'assets', 'magia', 'offline'),
    opts,
    stats
  );

  // 1b. Clean up legacy APK files removed upstream in 1.8.2 so higher-priority
  // layers do not shadow newer frontend-supplement/ overrides.
  const removedUpstreamApkRelPaths = [
    path.join('assets', 'magia', 'offline', 'frontend', 'js', 'event', 'branch', 'LostRecordMap.js'),
  ];
  for (const relPath of removedUpstreamApkRelPaths) {
    const srcCandidate = path.join(apkDir, relPath);
    const dstCandidate = path.join(apkExtractedDst, relPath);
    if (!fs.existsSync(srcCandidate) && fs.existsSync(dstCandidate)) {
      fs.unlinkSync(dstCandidate);
      console.log(`[import-android-assets] Removed stale APK file: ${relPath}`);
    }
  }

  // 2. APK assets/magia/shared-localization/, diary-banners/, offline-overlay/, story-studio/
  for (const sub of ['shared-localization', 'diary-banners', 'offline-overlay', 'story-studio']) {
    const srcSub = path.join(apkDir, 'assets', 'magia', sub);
    if (fs.existsSync(srcSub)) {
      copyDirRecursive(srcSub, path.join(apkExtractedDst, 'assets', 'magia', sub), opts, stats);
    }
  }

  // 3. APK assets/magia/* root files (bgm, background, metadata)
  for (const entry of fs.readdirSync(path.join(apkDir, 'assets', 'magia'), { withFileTypes: true })) {
    if (entry.isFile()) {
      copyFileIncremental(
        path.join(apkDir, 'assets', 'magia', entry.name),
        path.join(apkExtractedDst, 'assets', 'magia', entry.name),
        opts,
        stats
      );
    }
  }

  // 4. APK assets/fonts, assets/package, assets/resource
  for (const sub of ['fonts', 'package', 'resource']) {
    const srcSub = path.join(apkDir, 'assets', sub);
    if (fs.existsSync(srcSub)) {
      copyDirRecursive(srcSub, path.join(apkExtractedDst, 'assets', sub), opts, stats);
    }
  }

  // 5. Native library for M2-M4 reverse engineering reference
  copyIfExistsFile(
    path.join(apkDir, 'lib', 'arm64-v8a', 'libmadomagi_native.so'),
    path.join(apkExtractedDst, 'lib', 'arm64-v8a', 'libmadomagi_native.so'),
    opts,
    stats
  );

  // 5b. APK launcher icon (mipmap-xxxhdpi, strictly inside .gitignored runtime-assets/)
  for (const iconFile of ['ic_launcher.png', 'ic_launcher_background.png']) {
    copyIfExistsFile(
      path.join(apkDir, 'res', 'mipmap-xxxhdpi', iconFile),
      path.join(apkExtractedDst, 'res', 'mipmap-xxxhdpi', iconFile),
      opts,
      stats
    );
  }

  // 6. Upstream supplements (closed-source/derived game data & icons -> runtime-assets/supplements/)
  const supplementDirs = [
    ['frontend-supplement', path.join(offlineDir, 'frontend-supplement')],
    ['patrol-frontend', path.join(offlineDir, 'patrol-frontend')],
    ['frontend-patches', path.join(offlineDir, 'frontend-patches')],
    ['memoria-archive-original', path.join(offlineDir, 'memoria-archive-original')],
    ['data', path.join(offlineDir, 'data')],
    ['localization', path.join(offlineDir, 'localization')],
    ['recovered-resources', path.join(offlineDir, 'recovered-resources')],
    ['native-resource-supplement', path.join(sourceDir, 'native-resource-supplement')],
  ];
  for (const [name, srcPath] of supplementDirs) {
    if (fs.existsSync(srcPath)) {
      copyDirRecursive(srcPath, path.join(supplementsDst, name), opts, stats);
    }
  }

  // Save editor icon assets (3,600+ PNG fallback icons)
  const saveEditorAssetsSrc = fs.existsSync(path.join(apkDir, 'assets', 'magia', 'save-editor', 'assets'))
    ? path.join(apkDir, 'assets', 'magia', 'save-editor', 'assets')
    : path.join(offlineDir, 'save-editor', 'assets');
  if (fs.existsSync(saveEditorAssetsSrc)) {
    copyDirRecursive(saveEditorAssetsSrc, path.join(supplementsDst, 'save-editor-assets'), opts, stats);
  }

  // Save editor game master JSON data (closed-source derived game tables -> strictly .gitignored)
  const saveEditorDataCandidates = [
    path.join(apkDir, 'assets', 'magia', 'save-editor', 'data'),
    path.join(offlineDir, 'save-editor', 'data'),
    path.join(path.dirname(sourceDir), 'MagiaSaveEditor', 'data'),
  ];
  for (const dataSrc of saveEditorDataCandidates) {
    if (fs.existsSync(dataSrc)) {
      copyDirRecursive(dataSrc, path.join(supplementsDst, 'save-editor-data'), opts, stats);
      break;
    }
  }

  return stats;
}

function buildKeyHashes(sourceDir, apkDir) {
  const keyPairs = [
    {
      rel: 'runtime-assets/apk-extracted/assets/magia/offline/catalog.json',
      src: path.join(apkDir, 'assets', 'magia', 'offline', 'catalog.json'),
    },
    {
      rel: 'runtime-assets/apk-extracted/assets/magia/offline/calendar.json',
      src: path.join(apkDir, 'assets', 'magia', 'offline', 'calendar.json'),
    },
    {
      rel: 'runtime-assets/apk-extracted/assets/magia/offline/runtime.js',
      src: path.join(apkDir, 'assets', 'magia', 'offline', 'runtime.js'),
    },
    {
      rel: 'runtime-assets/apk-extracted/assets/magia/offline/start.js',
      src: path.join(apkDir, 'assets', 'magia', 'offline', 'start.js'),
    },
    {
      rel: 'runtime-assets/apk-extracted/assets/magia/offline/bundled-progress.zip',
      src: path.join(apkDir, 'assets', 'magia', 'offline', 'bundled-progress.zip'),
    },
    {
      rel: 'runtime-assets/apk-extracted/assets/fonts/mbm_20160902.ttf',
      src: path.join(apkDir, 'assets', 'fonts', 'mbm_20160902.ttf'),
    },
    {
      rel: 'runtime-assets/apk-extracted/lib/arm64-v8a/libmadomagi_native.so',
      src: path.join(apkDir, 'lib', 'arm64-v8a', 'libmadomagi_native.so'),
    },
    {
      rel: 'runtime-assets/supplements/data/announcements-history.bundle.json',
      src: path.join(sourceDir, 'offline', 'data', 'announcements-history.bundle.json'),
    },
    {
      rel: 'runtime-assets/supplements/data/event-banner-history.json',
      src: path.join(sourceDir, 'offline', 'data', 'event-banner-history.json'),
    },
    {
      rel: 'runtime-assets/supplements/data/text-localization.json',
      src: path.join(sourceDir, 'offline', 'data', 'text-localization.json'),
    },
    {
      rel: 'packages/offline-core/vendor-src/offline-service.js',
      src: path.join(sourceDir, 'offline', 'src', 'offline-service.js'),
    },
    {
      rel: 'packages/offline-core/vendor-src/group-battle-missions.js',
      src: path.join(sourceDir, 'offline', 'src', 'group-battle-missions.js'),
    },
    {
      rel: 'packages/offline-core/vendor-src/read-compact-catalog.js',
      src: path.join(sourceDir, 'offline', 'tools', 'read-compact-catalog.js'),
    },
    {
      rel: 'runtime-assets/apk-extracted/assets/magia/story-studio/story-editor/studio.js',
      src: path.join(apkDir, 'assets', 'magia', 'story-studio', 'story-editor', 'studio.js'),
    },
  ];

  const verified = [];
  for (const item of keyPairs) {
    const dst = path.join(REPO_ROOT, item.rel);
    if (!fs.existsSync(dst)) {
      throw new Error(`Expected imported file missing: ${item.rel}`);
    }
    const dstHash = sha256File(dst);
    const srcHash = sha256File(item.src);
    if (dstHash !== srcHash) {
      throw new Error(`SHA-256 mismatch for ${item.rel}: src=${srcHash} dst=${dstHash}`);
    }
    const size = fs.statSync(dst).size;
    verified.push({ path: item.rel, size, sha256: dstHash });
  }
  return verified;
}

function verifyManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Manifest not found at ${MANIFEST_PATH}. Run 'pnpm import-assets' first.`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  let ok = 0;
  for (const item of manifest.verifiedFiles || []) {
    const full = path.join(REPO_ROOT, item.path);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing file: ${item.path}`);
    }
    const stat = fs.statSync(full);
    if (stat.size !== item.size) {
      throw new Error(`Size mismatch for ${item.path}: expected ${item.size}, got ${stat.size}`);
    }
    const actualHash = sha256File(full);
    if (actualHash !== item.sha256) {
      throw new Error(`SHA-256 mismatch for ${item.path}: expected ${item.sha256}, got ${actualHash}`);
    }
    ok += 1;
  }

  const extDir = path.join(REPO_ROOT, 'runtime-assets', 'external-packs');
  const packCount = fs.existsSync(extDir)
    ? fs.readdirSync(extDir).filter((f) => f.endsWith('.zip')).length
    : 0;

  console.log(
    `[import-android-assets] VERIFY OK: ${ok}/${manifest.verifiedFiles.length} key files SHA-256 verified, ${packCount} external pack ZIPs present.`
  );
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.verify) {
    verifyManifest();
    return;
  }

  if (!fs.existsSync(opts.source)) {
    throw new Error(`Upstream Android source directory not found: ${opts.source}`);
  }
  const apkDir = detectApkDir(opts.source, opts.apkDir);
  const t0 = Date.now();
  console.log(`[import-android-assets] Source: ${opts.source}`);
  console.log(`[import-android-assets] APK dir: ${apkDir}`);

  let codeStats = null;
  let assetStats = null;

  if (!opts.assetsOnly) {
    codeStats = importOpenSourceCode(opts.source, opts);
    console.log(
      `[import-android-assets] Open-source vendor code: ${codeStats.files} files (${codeStats.copied} copied, ${codeStats.skipped} unchanged, ${(codeStats.bytes / 1024 / 1024).toFixed(2)} MiB)`
    );
  }

  if (!opts.codeOnly) {
    assetStats = importRuntimeAssets(opts.source, apkDir, opts);
    console.log(
      `[import-android-assets] Runtime game assets:     ${assetStats.files} files (${assetStats.copied} copied, ${assetStats.skipped} unchanged, ${(assetStats.bytes / 1024 / 1024).toFixed(2)} MiB)`
    );
  }

  if (!opts.codeOnly && !opts.assetsOnly) {
    const verifiedFiles = buildKeyHashes(opts.source, apkDir);
    const offlineBuildPath = path.join(apkDir, 'assets', 'magia', 'offline-build.json');
    let upstreamBuild = null;
    if (fs.existsSync(offlineBuildPath)) {
      try {
        upstreamBuild = JSON.parse(fs.readFileSync(offlineBuildPath, 'utf8'));
      } catch {
        upstreamBuild = null;
      }
    }
    const manifest = {
      formatVersion: 1,
      importedAt: new Date().toISOString(),
      sourceDir: opts.source,
      apkDirName: path.basename(apkDir),
      upstreamBuild,
      codeStats,
      assetStats,
      verifiedFiles,
    };
    fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log(
      `[import-android-assets] SHA-256 parity verified for ${verifiedFiles.length} key files -> ${path.relative(REPO_ROOT, MANIFEST_PATH)}`
    );
  }

  console.log(`[import-android-assets] Done in ${((Date.now() - t0) / 1000).toFixed(2)}s.`);
}

try {
  main();
} catch (err) {
  console.error('[import-android-assets] ERROR:', err && err.stack ? err.stack : err);
  process.exit(1);
}
