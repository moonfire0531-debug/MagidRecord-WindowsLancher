/* SPDX-License-Identifier: GPL-3.0-only */
import path from 'node:path';

export {
  LauncherController,
  type DesktopLauncherSnapshot,
  type LaunchRequest,
  type LauncherControllerOptions,
  type LauncherDownloadAction,
  type LauncherHostCallbacks,
  type QuestSupportMode,
} from './controller';

export function getVendorOverlayDir(): string {
  return path.resolve(__dirname, '..', 'vendor-overlay');
}

export function getDesktopShellDir(): string {
  return path.resolve(__dirname, '..', 'desktop-shell');
}
