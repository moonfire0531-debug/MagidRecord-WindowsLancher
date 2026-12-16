/* SPDX-License-Identifier: GPL-3.0-only */
export { sha256Hex } from './hash';
export { getMimeType } from './mime';
export { createAssetResolver } from './resolver';
export { TransformCache, type CachedTransformEntry } from './transform-cache';
export { DEFAULT_PACK_PRIORITY, ZipVfs, type ZipVfsStats } from './zip-vfs';
export {
  archiveUnlockLabels,
  mightTransformPath,
  runWebMiddlewarePipeline,
  type PipelineContext,
  type PipelineOutcome,
} from './patches/pipeline';
export { applyAccomplishOriginal } from './patches/accomplish-original';
export {
  applyActivitySimulationTemplates,
  handlesActivitySimulationTemplates,
} from './patches/activity-simulation';
export { applyAmbientClockHome, applyAmbientClockPatrol } from './patches/ambient-clock';
export { parseGalleryVoiceModes, resolveGalleryVoiceModes } from './patches/gallery-voices';
export {
  IN_GAME_DATA_GUARD_MARKER,
  applyInGameDataGuard,
  handlesInGameDataGuard,
} from './patches/in-game-data-guard';
export {
  applyResilientBannerScript,
  mergeAnnouncementHistory,
  mergeEventBanners,
  type TextLocalizationMapping,
} from './patches/announcements';
export {
  applyRaid1129HeldStart,
  applyRaid1129SelectionText,
  applyRaid1129SingleRaidTop,
} from './patches/raid-1129-opening';
export { getRemainingDisplayBootstrapScript } from './patches/remaining-display';
export { applySoloPartyView, handlesSoloPartyView } from './patches/solo-party-view';
export {
  arenaMissionResultScript,
  dailyTowerShopLink,
  groupBattle,
  lostRecordBranch,
  profileLifecycleAndWarmScript,
} from './patches/template-compat';
export type {
  AssetResolver,
  AssetResolverOptions,
  AssetResponse,
  NativeDirectoryEntry,
  TransformCacheStats,
} from './types';
