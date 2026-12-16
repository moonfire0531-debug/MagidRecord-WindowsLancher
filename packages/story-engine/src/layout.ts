/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Dual `'cn' | 'jp'` ADV typography/layout presets (default `'cn'`),
 * `StoryLog` CJK kinsoku line-wrapping (reusing `@magia/stage-live2d/dist/archive-caption`),
 * Narration cover-box geometry, and `1.7.8` HD wide `bg_adv_*` background scaling.
 *
 * Aligned pixel-for-pixel with `StoryNameLayout.h`, `StoryBodyLayout.h`,
 * `StoryLogLayoutRuntime.inc`, and `story_json_schema.json`.
 */
import { runtimeWrap, type WrapResult } from '@magia/stage-live2d/dist/archive-caption';
import { STORY_BASE_HEIGHT, STORY_BASE_WIDTH } from './constants';
import type { StoryLayoutProfile } from './types';

export type Vec2Tuple = readonly [number, number];

export interface StoryMessageLayoutConfig {
  readonly body: {
    readonly fontSize: number;
    readonly lineHeight: number;
    readonly maxLineWidth: number;
    readonly color: string;
    readonly dimensions: Vec2Tuple;
    readonly anchor: Vec2Tuple;
    readonly align: readonly ['LEFT' | 'CENTER' | 'RIGHT', 'TOP' | 'CENTER' | 'BOTTOM'];
    readonly posNormal: Vec2Tuple;
    readonly posShout: Vec2Tuple;
    readonly typewriterIntervalSec: number;
  };
  readonly name: {
    readonly fontSize: number;
    readonly lineHeight: number;
    readonly baselineY: number;
    readonly posLeft: Vec2Tuple;
    readonly posCenter: Vec2Tuple;
    readonly posRight: Vec2Tuple;
    readonly anchorLeftCenter: Vec2Tuple;
    readonly anchorRight: Vec2Tuple;
  };
}

export interface StorySubtitleLayoutConfig {
  readonly bgFrame: string;
  readonly font: string;
  readonly nameWrapper: string;
  readonly name: {
    readonly fontSize: number;
    readonly maxLineWidth: number;
    readonly pos: Vec2Tuple;
    readonly outlineColor: string;
    readonly outlineWidth: number;
  };
  readonly body: {
    readonly fontSize: number;
    readonly lineHeight: number;
    readonly maxLineWidth: number;
    readonly pos: Vec2Tuple;
    readonly color: string;
    readonly outlineColor: string;
    readonly outlineWidth: number;
  };
}

export interface StoryLogLayoutConfig {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly plainTextWrapWidth: number;
  readonly useArchiveCaptionWrap: boolean;
  readonly bodyPos: {
    readonly L: Vec2Tuple;
    readonly C: Vec2Tuple;
    readonly R: Vec2Tuple;
    readonly Etc: Vec2Tuple;
  };
  readonly namePos: {
    readonly L: Vec2Tuple;
    readonly C: Vec2Tuple;
    readonly R: Vec2Tuple;
    readonly Etc: Vec2Tuple;
  };
  readonly nameAnchor: {
    readonly L: Vec2Tuple;
    readonly C: Vec2Tuple;
    readonly R: Vec2Tuple;
    readonly Etc: Vec2Tuple;
  };
  readonly bubbleOffsetX: readonly [number, number, number, number];
  readonly bubbleOffsetY: readonly [number, number, number, number];
}

export interface StoryNarrationLayoutConfig {
  readonly centerDefaults: {
    readonly coverOpacity: number;
    readonly lineSpace: number;
    readonly lineMargin: number;
    readonly fontSize: number;
    readonly color: string;
    readonly outlineWeight: number;
    readonly hAlign: 'center';
  };
  readonly bottomPreset: {
    readonly coverOpacity: number;
    readonly lineSpace: number;
    readonly fontSize: number;
  };
  readonly staggerSec: number;
  readonly lineRevealDurationSec: number;
  readonly lineRevealMoveByY: number;
  readonly lineRevealEaseOutRate: number;
  readonly motionFadeSec: number;
  readonly bgCrossfadeSec: number;
  readonly progressiveCharIntervalSec: number;
}

export interface StoryGroupSelectLayoutConfig {
  readonly buttonSize: Vec2Tuple;
  readonly verticalStride: number;
  readonly labelFontSize: number;
  readonly labelLineHeight: number;
  readonly labelMaxLineWidth: number;
  readonly labelColor: string;
  readonly labelOffsetY: number;
  readonly appearDurationSec: number;
}

export interface StoryLayoutConfig {
  readonly profile: StoryLayoutProfile;
  readonly message: StoryMessageLayoutConfig;
  readonly subtitle: StorySubtitleLayoutConfig;
  readonly log: StoryLogLayoutConfig;
  readonly narration: StoryNarrationLayoutConfig;
  readonly groupSelect: StoryGroupSelectLayoutConfig;
}

const SHARED_SUBTITLE_LAYOUT: StorySubtitleLayoutConfig = {
  bgFrame: 'bg_adv_text.png',
  font: 'fonts/mbm_20160902.ttf',
  nameWrapper: 'ー<name>ー',
  name: {
    fontSize: 23,
    maxLineWidth: 692,
    pos: [-180, -10],
    outlineColor: '#000000FF',
    outlineWidth: 2,
  },
  body: {
    fontSize: 23,
    lineHeight: 34,
    maxLineWidth: 692,
    pos: [-180, -23],
    color: '#FFFFFF',
    outlineColor: '#000000FF',
    outlineWidth: 2,
  },
};

const SHARED_NARRATION_LAYOUT: StoryNarrationLayoutConfig = {
  centerDefaults: {
    coverOpacity: 178.5,
    lineSpace: 32,
    lineMargin: 14,
    fontSize: 32,
    color: '#FFFFFF',
    outlineWeight: -1,
    hAlign: 'center',
  },
  bottomPreset: {
    coverOpacity: 100,
    lineSpace: 13,
    fontSize: 27,
  },
  staggerSec: 0.9,
  lineRevealDurationSec: 0.7,
  lineRevealMoveByY: 30,
  lineRevealEaseOutRate: 3.0,
  motionFadeSec: 0.5,
  bgCrossfadeSec: 0.4,
  progressiveCharIntervalSec: 0.02,
};

const SHARED_GROUP_SELECT_LAYOUT: StoryGroupSelectLayoutConfig = {
  buttonSize: [666, 136],
  verticalStride: 166,
  labelFontSize: 27,
  labelLineHeight: 38,
  labelMaxLineWidth: 440,
  labelColor: '#5A5A5A',
  labelOffsetY: -5,
  appearDurationSec: 0.15,
};

export const STORY_LAYOUT_JP: StoryLayoutConfig = {
  profile: 'jp',
  message: {
    body: {
      fontSize: 27,
      lineHeight: 38,
      maxLineWidth: 410,
      color: '#5A5A5A',
      dimensions: [0, 0],
      anchor: [0, 1.0],
      align: ['LEFT', 'TOP'],
      posNormal: [-222, 20],
      posShout: [-207, 30],
      typewriterIntervalSec: 0.02,
    },
    name: {
      fontSize: 16,
      lineHeight: 25,
      baselineY: 57,
      posLeft: [-215, 57],
      posCenter: [-55, 57],
      posRight: [215, 57],
      anchorLeftCenter: [0, 0.5],
      anchorRight: [1, 0.5],
    },
  },
  subtitle: SHARED_SUBTITLE_LAYOUT,
  log: {
    fontSize: 26,
    lineHeight: 40,
    plainTextWrapWidth: 410,
    useArchiveCaptionWrap: false,
    bodyPos: {
      L: [310, -38],
      C: [290, -40],
      R: [272, -38],
      Etc: [270, -10],
    },
    namePos: {
      L: [70, 132],
      C: [280, 135],
      R: [500, 132],
      Etc: [300, 150],
    },
    nameAnchor: {
      L: [0, 1],
      C: [0.5, 1],
      R: [1, 1],
      Etc: [0.5, 1],
    },
    bubbleOffsetX: [-130, 0, 130, 0],
    bubbleOffsetY: [-18, 0, -18, 0],
  },
  narration: SHARED_NARRATION_LAYOUT,
  groupSelect: SHARED_GROUP_SELECT_LAYOUT,
};

/** CN Hook aligned layout preset (default for MAGIA-Windows desktop). */
export const STORY_LAYOUT_CN: StoryLayoutConfig = {
  profile: 'cn',
  message: {
    body: {
      fontSize: 26,
      lineHeight: 38,
      maxLineWidth: 450,
      color: '#5A5A5A',
      dimensions: [0, 114],
      anchor: [0, 0.9],
      align: ['LEFT', 'CENTER'],
      posNormal: [-222, 20],
      posShout: [-207, 30],
      typewriterIntervalSec: 0.02,
    },
    name: {
      fontSize: 20,
      lineHeight: 25,
      baselineY: 63,
      posLeft: [-215, 63],
      posCenter: [-55, 63],
      posRight: [215, 63],
      anchorLeftCenter: [0, 0.5],
      anchorRight: [1, 0.5],
    },
  },
  subtitle: SHARED_SUBTITLE_LAYOUT,
  log: {
    fontSize: 26,
    lineHeight: 30,
    plainTextWrapWidth: 410,
    useArchiveCaptionWrap: true,
    bodyPos: {
      // L/R Y+18 restored per StoryLogLayoutRuntime.inc
      L: [310, -20],
      C: [290, -40],
      R: [272, -20],
      Etc: [270, -10],
    },
    namePos: {
      // L/R Y 132 -> 150 (+18) restored
      L: [70, 150],
      C: [280, 135],
      R: [500, 150],
      Etc: [300, 150],
    },
    nameAnchor: {
      L: [0, 1],
      C: [0.5, 1],
      R: [1, 1],
      Etc: [0.5, 1],
    },
    bubbleOffsetX: [-130, 0, 130, 0],
    bubbleOffsetY: [0, 0, 0, 0],
  },
  narration: SHARED_NARRATION_LAYOUT,
  groupSelect: SHARED_GROUP_SELECT_LAYOUT,
};

export const DEFAULT_STORY_LAYOUT_PROFILE: StoryLayoutProfile = 'cn';

export function getStoryLayoutConfig(
  profile: StoryLayoutProfile = DEFAULT_STORY_LAYOUT_PROFILE
): StoryLayoutConfig {
  return profile === 'jp' ? STORY_LAYOUT_JP : STORY_LAYOUT_CN;
}

/**
 * Computes Narration translucent cover box height per `StoryNarrationUnit`:
 * `2 * margin + fontSize * lineCount + lineSpace * max(0, lineCount - 1)`.
 */
export function computeNarrationCoverHeight(
  lineCount: number,
  options?: {
    readonly anchor?: 'center' | 'bottom';
    readonly fontSize?: number;
    readonly lineSpace?: number;
    readonly lineMargin?: number;
  }
): number {
  const n = Math.max(1, Math.trunc(lineCount || 1));
  const isBottom = options?.anchor === 'bottom';
  const fontSize =
    options?.fontSize ??
    (isBottom
      ? SHARED_NARRATION_LAYOUT.bottomPreset.fontSize
      : SHARED_NARRATION_LAYOUT.centerDefaults.fontSize);
  const lineSpace =
    options?.lineSpace ??
    (isBottom
      ? SHARED_NARRATION_LAYOUT.bottomPreset.lineSpace
      : SHARED_NARRATION_LAYOUT.centerDefaults.lineSpace);
  const lineMargin = options?.lineMargin ?? SHARED_NARRATION_LAYOUT.centerDefaults.lineMargin;
  return 2 * lineMargin + fontSize * n + lineSpace * Math.max(0, n - 1);
}

/**
 * Wraps `StoryLogUnit` text using `@magia/stage-live2d`'s `runtimeWrap` (CJK kinsoku).
 * Mirrors `StoryLogLayoutRuntime.inc`: in `'cn'` profile, plain text without `[]<>` markup
 * is wrapped at `410px`; falls back cleanly to original text on any wrap error.
 */
export function wrapStoryLogText(
  text: string,
  measure: (substr: string) => number,
  profile: StoryLayoutProfile = DEFAULT_STORY_LAYOUT_PROFILE,
  budget = 64
): { readonly text: string; readonly wrapped: boolean; readonly result?: WrapResult } {
  if (!text) return { text: '', wrapped: false };
  const cfg = getStoryLayoutConfig(profile);
  if (!cfg.log.useArchiveCaptionWrap) {
    return { text, wrapped: false };
  }
  // StoryLogLayoutRuntime.inc skips runtime_wrap when raw markup chars []<> are present
  if (text.includes('[') || text.includes(']') || text.includes('<') || text.includes('>')) {
    return { text, wrapped: false };
  }
  const result = runtimeWrap(text, cfg.log.plainTextWrapWidth, measure, budget);
  if (result.ok) {
    return { text: result.text, wrapped: true, result };
  }
  return { text, wrapped: false, result };
}

/**
 * Wraps `StoryMessageUnit` dialogue body text with CJK kinsoku at `maxLineWidth`
 * (`450px` in `'cn'`, `410px` in `'jp'`).
 */
export function wrapStoryBodyText(
  text: string,
  measure: (substr: string) => number,
  profile: StoryLayoutProfile = DEFAULT_STORY_LAYOUT_PROFILE,
  budget = 64
): { readonly text: string; readonly wrapped: boolean; readonly result?: WrapResult } {
  if (!text) return { text: '', wrapped: false };
  const cfg = getStoryLayoutConfig(profile);
  if (text.includes('<') || text.includes('>')) {
    return { text, wrapped: false };
  }
  const result = runtimeWrap(text, cfg.message.body.maxLineWidth, measure, budget);
  if (result.ok) {
    return { text: result.text, wrapped: true, result };
  }
  return { text, wrapped: false, result };
}

export interface HdStoryBgScaleResult {
  readonly isHd: boolean;
  readonly scale: number;
  readonly containerWidth: number;
  readonly containerHeight: number;
}

/**
 * Implements `1.7.8` `MagiaLegacy.cpp` `story_background` HD wide background scaling:
 * when a story background (`bg_adv_*` or any story BG) has `naturalWidth > 1024`,
 * scales texture by `1024 / naturalWidth` while preserving the standard `1024x768`
 * container pan coordinates (e.g. for `camera_pan`).
 */
export function computeHdStoryBgScale(
  naturalWidth: number,
  bgName?: string
): HdStoryBgScaleResult {
  if (!Number.isFinite(naturalWidth) || naturalWidth <= STORY_BASE_WIDTH) {
    return {
      isHd: false,
      scale: 1.0,
      containerWidth: STORY_BASE_WIDTH,
      containerHeight: STORY_BASE_HEIGHT,
    };
  }
  // If bgName is explicitly provided, apply to bg_adv_* (or any wide story BG when omitted)
  const isAdvBg = !bgName || bgName.includes('bg_adv_');
  if (!isAdvBg) {
    return {
      isHd: false,
      scale: 1.0,
      containerWidth: STORY_BASE_WIDTH,
      containerHeight: STORY_BASE_HEIGHT,
    };
  }
  return {
    isHd: true,
    scale: STORY_BASE_WIDTH / naturalWidth,
    containerWidth: STORY_BASE_WIDTH,
    containerHeight: STORY_BASE_HEIGHT,
  };
}
