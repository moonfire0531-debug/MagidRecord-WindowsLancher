/* SPDX-License-Identifier: GPL-3.0-only */

export type AudioTrackKind = 'bgm' | 'se' | 'voice' | 'jingle' | 'surround';

export interface AudioLoopInfo {
  readonly enabled: boolean;
  readonly startSample: number;
  readonly endSample: number;
  readonly startSeconds: number;
  readonly endSeconds: number;
}

export interface DecodedAudioResult {
  readonly ok: boolean;
  readonly track: AudioTrackKind;
  readonly key: string;
  readonly cacheRelPath: string;
  readonly filePath: string;
  readonly mime: string;
  readonly sampleRate: number;
  readonly channels: number;
  readonly numberOfSamples: number;
  readonly durationSeconds: number;
  readonly loop: AudioLoopInfo;
  readonly fromCache: boolean;
  readonly sourceLayer: string;
}

export interface DecodedMovieResult {
  readonly ok: boolean;
  readonly sourcePath: string;
  readonly cacheRelPath: string;
  readonly filePath: string;
  readonly mime: string;
  readonly hasCuePoint: boolean;
  readonly encrypted: boolean;
  readonly fromCache: boolean;
  readonly sourceLayer: string;
}

export interface MediaCacheStats {
  readonly cacheDir: string;
  readonly totalBytes: number;
  readonly maxBytes: number;
  readonly entryCount: number;
}

export interface SoundConfig {
  bgm: number;
  se: number;
  voice: number;
}
