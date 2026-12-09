/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import type { LoadedCatalog } from './types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const readCompactCatalog: (file: string | Buffer) => Record<string, unknown> = require(
  path.resolve(__dirname, '..', 'vendor-src', 'read-compact-catalog.js')
);

/**
 * Decodes an MCATBIN1 compact catalog file into an immutable in-memory DAG.
 */
export function loadCompactCatalog(catalogPath: string): LoadedCatalog {
  const resolved = path.resolve(catalogPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Compact catalog not found at: ${resolved}`);
  }
  const t0 = Date.now();
  const data = readCompactCatalog(resolved);
  const decodeMs = Date.now() - t0;
  return {
    path: resolved,
    decodeMs,
    data,
  };
}

export { readCompactCatalog };
