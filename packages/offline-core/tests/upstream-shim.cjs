/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

/**
 * Zero-intrusion path shim for running unmodified upstream offline/tests/*.test.js
 * against packages/offline-core/vendor-src/ and runtime-assets/supplements/.
 */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const PKG_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(PKG_ROOT, '..', '..');
const VENDOR_SRC = path.join(PKG_ROOT, 'vendor-src');
const UPSTREAM_TESTS = path.join(PKG_ROOT, 'tests', 'upstream');
const SUPPLEMENTS_DATA = path.join(REPO_ROOT, 'runtime-assets', 'supplements', 'data');
const SUPPLEMENTS_RECOVERED = path.join(REPO_ROOT, 'runtime-assets', 'supplements', 'recovered-resources');
const SUPPLEMENTS_PATROL = path.join(REPO_ROOT, 'runtime-assets', 'supplements', 'patrol-frontend');
const SUPPLEMENTS_PATCHES = path.join(REPO_ROOT, 'runtime-assets', 'supplements', 'frontend-patches');

function remapPath(raw) {
  if (typeof raw !== 'string') return raw;
  const normalized = raw.replace(/\\/g, '/');

  // Match virtualized upstream root references:
  // 1) <anything>/offline/src/<rest>
  // 2) packages/offline-core/tests/src/<rest> (from ../src/<rest> inside tests/upstream)
  let m;
  if ((m = normalized.match(/(?:^|\/)offline\/src\/(.+)$/))) {
    return path.join(VENDOR_SRC, m[1]);
  }
  if ((m = normalized.match(/packages\/offline-core\/tests\/src\/(.+)$/))) {
    return path.join(VENDOR_SRC, m[1]);
  }
  if ((m = normalized.match(/(?:^|\/)offline\/tests\/(.+)$/))) {
    return path.join(UPSTREAM_TESTS, m[1]);
  }
  if ((m = normalized.match(/(?:^|\/)offline\/data\/(.+)$/))) {
    return path.join(SUPPLEMENTS_DATA, m[1]);
  }
  if ((m = normalized.match(/packages\/offline-core\/tests\/data\/(.+)$/))) {
    return path.join(SUPPLEMENTS_DATA, m[1]);
  }
  if ((m = normalized.match(/(?:^|\/)offline\/recovered-resources\/(.+)$/))) {
    return path.join(SUPPLEMENTS_RECOVERED, m[1]);
  }
  if ((m = normalized.match(/packages\/offline-core\/tests\/recovered-resources\/(.+)$/))) {
    return path.join(SUPPLEMENTS_RECOVERED, m[1]);
  }
  if ((m = normalized.match(/(?:^|\/)offline\/patrol-frontend\/(.+)$/))) {
    return path.join(SUPPLEMENTS_PATROL, m[1]);
  }
  if ((m = normalized.match(/(?:^|\/)offline\/frontend-patches\/(.+)$/))) {
    return path.join(SUPPLEMENTS_PATCHES, m[1]);
  }
  if (normalized.endsWith('/offline/tools/read-compact-catalog') || normalized.endsWith('/offline/tools/read-compact-catalog.js')) {
    return path.join(VENDOR_SRC, 'read-compact-catalog.js');
  }
  if (normalized.endsWith('packages/offline-core/tests/tools/read-compact-catalog') || normalized.endsWith('packages/offline-core/tests/tools/read-compact-catalog.js')) {
    return path.join(VENDOR_SRC, 'read-compact-catalog.js');
  }

  return raw;
}

const origResolveFilename = Module._resolveFilename;
Module._resolveFilename = function patchedResolveFilename(request, parent, isMain, options) {
  let req = request;
  if (typeof req === 'string') {
    const parentFile = parent && parent.filename ? parent.filename.replace(/\\/g, '/') : '';
    if (parentFile.includes('packages/offline-core/tests/upstream/')) {
      if (req.startsWith('../src/')) {
        req = path.join(VENDOR_SRC, req.slice('../src/'.length));
      } else if (req.startsWith('../data/')) {
        req = path.join(SUPPLEMENTS_DATA, req.slice('../data/'.length));
      } else if (req === '../tools/read-compact-catalog' || req === '../tools/read-compact-catalog.js') {
        req = path.join(VENDOR_SRC, 'read-compact-catalog.js');
      } else {
        req = remapPath(req);
      }
    } else {
      req = remapPath(req);
    }
  }
  return origResolveFilename.call(this, req, parent, isMain, options);
};

for (const fnName of ['readFileSync', 'existsSync', 'statSync']) {
  const orig = fs[fnName];
  fs[fnName] = function patchedFs(p, ...rest) {
    return orig.call(this, typeof p === 'string' ? remapPath(p) : p, ...rest);
  };
}
