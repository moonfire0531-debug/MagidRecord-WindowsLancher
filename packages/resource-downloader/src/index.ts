/* SPDX-License-Identifier: GPL-3.0-only */
export {
  buildChunkDescriptors,
  DEFAULT_CHUNK_RETRIES,
  DEFAULT_CHUNK_SIZE,
  DEFAULT_CONCURRENCY,
  downloadPackChunked,
  ResourceDownloadManager,
  verifyZipStructureQuick,
  type ChunkedDownloadOptions,
  type ChunkedDownloadResult,
  type ResourceDownloadManagerOptions,
} from './chunked-downloader';
export {
  extractZipEntryStreaming,
  inspectLocalPackZip,
  listZipEntries,
  readSmallZipEntry,
  type SimpleZipEntry,
} from './envelope';
export { importLocalPackFile, type ImportPackOptions } from './importer';
export {
  computeFileSha256,
  KNOWN_PACK_NAMES,
  KNOWN_PACKS,
  readPackCommitMap,
  readResourceBinding,
  scanExternalPacks,
  verifyFileSha256,
  writePackCommit,
} from './inventory';
export {
  DEFAULT_COOLDOWN_BASE_MS,
  DEFAULT_COOLDOWN_MAX_MS,
  DEFAULT_MIRRORS,
  joinMirrorUrl,
  MIRROR_PROBE_BYTES,
  MirrorSelector,
  type ProbeOptions,
} from './mirrors';
export {
  canonicalizeManifestPayload,
  signManifestPayload,
  verifyManifestSignature,
  type SignatureAlgorithm,
  type SignatureVerifyResult,
} from './signature';
export type {
  ChunkDescriptor,
  ClientUpdateManifest,
  DownloaderStateSnapshot,
  DownloadTaskStatus,
  EnvelopeInspection,
  MirrorEndpoint,
  MirrorHealth,
  PackCategory,
  PackDescriptor,
  PackDownloadProgress,
  PackImportResult,
  PackInventoryItem,
  PackInventoryReport,
  PackTier,
  RemotePackManifestItem,
  ResourceBindingSummary,
  SignedResourceManifest,
} from './types';
