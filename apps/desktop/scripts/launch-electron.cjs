/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const cp = require('node:child_process');
const path = require('node:path');
const electronPath = require('electron');

const env = { ...process.env };
// Unset ELECTRON_RUN_AS_NODE when launched from VS Code / Electron-based IDEs
delete env.ELECTRON_RUN_AS_NODE;

const args = ['.', ...process.argv.slice(2)];
const child = cp.spawn(electronPath, args, {
  cwd: path.resolve(__dirname, '..'),
  env,
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code ?? 0);
});
