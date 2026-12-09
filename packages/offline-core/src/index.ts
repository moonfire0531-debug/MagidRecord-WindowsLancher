/* SPDX-License-Identifier: GPL-3.0-only */
export { loadCompactCatalog, readCompactCatalog } from './catalog';
export { createFileStoreBridge, type FileStoreBridge } from './file-store-bridge';
export {
  buildContentClock,
  MagiaOfflineService,
  OfflineRuntimeManager,
  type ActiveSession,
  type DispatchHook,
  type RuntimeManagerOptions,
} from './runtime-manager';
export type {
  ActivityOverrideConfig,
  ContentClock,
  DispatchReply,
  LoadedCatalog,
  OfflineServiceInstance,
  ProfileKind,
  RuntimeStatus,
  SessionDescribe,
  StoreBridge,
} from './types';
