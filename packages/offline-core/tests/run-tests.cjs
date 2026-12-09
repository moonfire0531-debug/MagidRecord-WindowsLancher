/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PKG_ROOT = path.resolve(__dirname, '..');
const UPSTREAM_DIR = path.join(__dirname, 'upstream');
const SHIM_PATH = path.join(__dirname, 'upstream-shim.cjs');
const WRAPPER_TEST = path.join(__dirname, 'offline-core.test.cjs');

// Upstream portable runtime tests (excluding upstream catalog-builder offline/tools/* producer tests)
const RUNTIME_SUITES = fs
  .readdirSync(UPSTREAM_DIR)
  .filter((name) => name.endsWith('.test.js'))
  .filter((name) => {
    const content = fs.readFileSync(path.join(UPSTREAM_DIR, name), 'utf8');
    return !/(?:\.\.\/tools\/|offline\/tools\/)/.test(content);
  })
  .sort();

let passed = 0;
let failed = 0;

function runSuite(label, filePath, useShim) {
  const args = useShim ? ['--require', SHIM_PATH, filePath] : [filePath];
  const res = cp.spawnSync(process.execPath, args, {
    cwd: PKG_ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      MAGIA_TEST_SOURCE_ROOT: PKG_ROOT,
      MAGIA_TEST_PRODUCTION_ROOT: PKG_ROOT,
      MAGIA_SOURCE_ROOT: PKG_ROOT,
      GACHA_SOURCE_ROOT: PKG_ROOT,
    },
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    failed += 1;
    console.error(`FAIL ${label}`);
    if (res.stdout) process.stderr.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
  } else {
    passed += 1;
    console.log(`PASS ${label}`);
  }
}

console.log(`[offline-core] Running ${RUNTIME_SUITES.length} upstream portable runtime suites...`);
for (const name of RUNTIME_SUITES) {
  runSuite(`upstream/${name}`, path.join(UPSTREAM_DIR, name), true);
}

if (fs.existsSync(WRAPPER_TEST)) {
  console.log('[offline-core] Running Windows TS wrapper integration tests...');
  runSuite('offline-core.test.cjs', WRAPPER_TEST, false);
}

console.log(`[offline-core] Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
