/* SPDX-License-Identifier: GPL-3.0-only */
export { sha256Hex } from './hash';
export { getMimeType } from './mime';
export { createAssetResolver } from './resolver';
export { TransformCache, type CachedTransformEntry } from './transform-cache';
export { DEFAULT_PACK_PRIORITY, ZipVfs, type ZipVfsStats } from './zip-vfs';
export {
  mightTransformPath,
  runWebMiddlewarePipeline,
  type PipelineContext,
  type PipelineOutcome,
} from './patches/pipeline';
export {
  IN_GAME_DATA_GUARD_MARKER,
  applyInGameDataGuard,
  handlesInGameDataGuard,
} from './patches/in-game-data-guard';
export {
  mergeAnnouncementHistory,
  mergeEventBanners,
  type TextLocalizationMapping,
} from './patches/announcements';
export { getRemainingDisplayBootstrapScript } from './patches/remaining-display';
export type {
  AssetResolver,
  AssetResolverOptions,
  AssetResponse,
  TransformCacheStats,
} from './types';
