/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Character-by-character FSM rich-text parser mirroring `StoryDataParseText`
 * (`0xc9a7a4..0xca281c`).
 *
 * Handles:
 * - `@` -> `\n` forced line breaks
 * - `userName` substring substitution (fallback `"？？？？？"` when empty)
 * - 12 parameterless color tags (`[textRed]`..`[textNagisa]`)
 * - 21 single-value inline commands (`[fontSize:]`, `[wait:]`, `[freeze:]`, audio/fx/name/textAdd)
 * - `[chara:<id>:<prop>_<val>...]`, `[name:<alias>:...]`, `[live2dName:<alias>:...]` (21 sub-props; id in 6000..7999 -> enemy)
 * - `[item:<path>:<prop>_<val>...]` (10 sub-props)
 * - Tolerant silent degradation on unknown/malformed historical script tags (zero crashes)
 */
import {
  DEFAULT_USER_NAME,
  INLINE_COLOR_MAP,
  INLINE_ENEMY_ID_MAX,
  INLINE_ENEMY_ID_MIN,
  LIVE2D_ID_THRESHOLD,
} from './constants';
import type {
  InlineCharaSubProp,
  InlineCommand,
  InlineItemSubProp,
  InlineValueTagName,
  ParsedTextResult,
  TextSegment,
} from './types';

export const INLINE_VALUE_TAGS: ReadonlySet<InlineValueTagName> = new Set<InlineValueTagName>([
  'fontSize',
  'wait',
  'freeze',
  'bgm',
  'bgmFadeOut',
  'se',
  'jingle',
  'surround',
  'voice',
  'voiceStop',
  'voiceFull',
  'voiceFullStop',
  'bgEffect',
  'bgChangeEffect',
  'turnEffect',
  'flashEffect',
  'movie',
  'nameLeft',
  'nameRight',
  'nameCenter',
  'textAdd',
]);

const NUMERIC_VALUE_TAGS = new Set<InlineValueTagName>(['fontSize', 'wait', 'freeze', 'bgmFadeOut']);

export const INLINE_CHARA_SUB_PROPS: ReadonlySet<InlineCharaSubProp> = new Set<InlineCharaSubProp>([
  'cheek',
  'dollLipSynch',
  'dollMouthOpen',
  'effect',
  'eyeClose',
  'face',
  'freeze',
  'lastFace',
  'lipSynch',
  'motion',
  'mouthOpen',
  'pos',
  'posX',
  'posY',
  'questPosY',
  'soulGem',
  'tear',
  'voice',
  'voiceFull',
  'voiceFullStop',
  'voiceStop',
]);

export const INLINE_ITEM_SUB_PROPS: ReadonlySet<InlineItemSubProp> = new Set<InlineItemSubProp>([
  'iPhoneXScale',
  'opacity',
  'posX',
  'posY',
  'questPosY',
  'rotation',
  'scale',
  'setVisible',
  'visible',
  'zOrder',
]);

/**
 * Replaces literal `userName` tokens with `userName` (or `"？？？？？"` if empty).
 */
export function replaceUserName(text: string, userName?: string): string {
  if (!text) return '';
  const resolved = userName && userName.length > 0 ? userName : DEFAULT_USER_NAME;
  if (!text.includes('userName')) return text;
  return text.split('userName').join(resolved);
}

/**
 * Parses speaker nameplate strings (`nameLeft`, `nameRight`, `nameCenter`, etc.).
 * Substitutes `userName` and converts `@` to `\n`.
 */
export function parseSpeakerName(rawName: string, userName?: string): string {
  if (!rawName) return '';
  return replaceUserName(rawName, userName).replace(/@/g, '\n');
}

export interface ParseStoryTextOptions {
  readonly userName?: string;
}

/**
 * Character-by-character FSM parser for story dialogue/narration text.
 * Never throws on malformed or misspelled historical script tags.
 */
export function parseStoryText(
  rawInput: string,
  options: ParseStoryTextOptions = {}
): ParsedTextResult {
  const rawText = typeof rawInput === 'string' ? rawInput : '';
  const substituted = replaceUserName(rawText, options.userName);

  const commands: InlineCommand[] = [];
  const segments: TextSegment[] = [];
  const ignoredTags: string[] = [];

  let plainText = '';
  let currentChunk = '';
  let chunkStartCharIndex = 0;
  let activeColor: string | undefined;
  let activeFontSize: number | undefined;
  let lineCount = 1;

  const flushChunk = (): void => {
    if (currentChunk.length === 0) return;
    const startCharIndex = chunkStartCharIndex;
    const endCharIndex = startCharIndex + currentChunk.length;
    segments.push({
      text: currentChunk,
      ...(activeColor !== undefined ? { color: activeColor } : {}),
      ...(activeFontSize !== undefined ? { fontSize: activeFontSize } : {}),
      startCharIndex,
      endCharIndex,
    });
    plainText += currentChunk;
    currentChunk = '';
    chunkStartCharIndex = endCharIndex;
  };

  const appendChar = (ch: string): void => {
    if (ch === '\n') lineCount += 1;
    currentChunk += ch;
  };

  let i = 0;
  const len = substituted.length;

  while (i < len) {
    const ch = substituted[i];

    if (ch === '@') {
      appendChar('\n');
      i += 1;
      continue;
    }

    if (ch === '[') {
      const closeIdx = substituted.indexOf(']', i + 1);
      if (closeIdx < 0) {
        // Unclosed '[': degrade gracefully as literal text without throwing
        appendChar(ch);
        i += 1;
        continue;
      }

      const inner = substituted.slice(i + 1, closeIdx);
      const charIndex = chunkStartCharIndex + currentChunk.length;

      // 1. Parameterless 12-color tag: [textRed]..[textNagisa]
      const colorHex = INLINE_COLOR_MAP[inner];
      if (colorHex !== undefined) {
        flushChunk();
        activeColor = colorHex;
        commands.push({
          kind: 'color',
          tag: inner,
          hex: colorHex,
          charIndex,
        });
        i = closeIdx + 1;
        continue;
      }

      const firstColon = inner.indexOf(':');
      if (firstColon <= 0) {
        // Unknown/malformed bracket tag without ':' (e.g. [chara101101], [freeze_1.5], [UserName], [绪])
        ignoredTags.push(inner);
        i = closeIdx + 1;
        continue;
      }

      const tagHead = inner.slice(0, firstColon);
      const tagRest = inner.slice(firstColon + 1);

      // 1b. Scoped color span: [textRed:文本], [textYellow:心魔], [textBlue:传闻], etc.
      const scopedColorHex = INLINE_COLOR_MAP[tagHead];
      if (scopedColorHex !== undefined) {
        flushChunk();
        const prevColor = activeColor;
        activeColor = scopedColorHex;
        const coloredText = tagRest.replace(/@/g, '\n');
        commands.push({
          kind: 'color',
          tag: tagHead,
          hex: scopedColorHex,
          text: coloredText,
          charIndex,
        });
        for (let k = 0; k < coloredText.length; k++) {
          appendChar(coloredText[k]);
        }
        flushChunk();
        activeColor = prevColor;
        i = closeIdx + 1;
        continue;
      }

      // 2. Character inline control: [chara:<id>:<prop>_<val>...], [name:...], [live2dName:...]
      if (tagHead === 'chara' || tagHead === 'name' || tagHead === 'live2dName') {
        const parts = tagRest.split(':');
        const target = parts[0] ?? '';
        const props: Array<{ readonly prop: InlineCharaSubProp; readonly value: string }> = [];

        for (let p = 1; p < parts.length; p++) {
          const token = parts[p];
          if (!token) continue;
          const us = token.indexOf('_');
          if (us <= 0) continue;
          const propName = token.slice(0, us) as InlineCharaSubProp;
          const propVal = token.slice(us + 1);
          if (INLINE_CHARA_SUB_PROPS.has(propName)) {
            props.push({ prop: propName, value: propVal });
          }
        }

        let charaId: number | undefined;
        let isEnemy = false;
        if (tagHead === 'chara') {
          const parsedId = Number.parseInt(target, 10);
          if (Number.isFinite(parsedId)) {
            charaId = parsedId;
            // Native inline rule: (unsigned)(id - 6000) <= 0x7CF -> enemy; also id <= 99999 in StoryCharaUnit
            isEnemy =
              (parsedId >= INLINE_ENEMY_ID_MIN && parsedId <= INLINE_ENEMY_ID_MAX) ||
              parsedId <= LIVE2D_ID_THRESHOLD;
          }
        }

        if (target.length > 0 && props.length > 0) {
          commands.push({
            kind: 'chara',
            selectorType: tagHead,
            target,
            ...(charaId !== undefined ? { charaId } : {}),
            isEnemy,
            props,
            charIndex,
          });
        } else {
          ignoredTags.push(inner);
        }
        i = closeIdx + 1;
        continue;
      }

      // 3. Item inline control: [item:<path>:<prop>_<val>...]
      if (tagHead === 'item') {
        const parts = tagRest.split(':');
        const itemPath = parts[0] ?? '';
        const props: Array<{ readonly prop: InlineItemSubProp; readonly value: string }> = [];

        for (let p = 1; p < parts.length; p++) {
          const token = parts[p];
          if (!token) continue;
          const us = token.indexOf('_');
          if (us <= 0) continue;
          const propName = token.slice(0, us) as InlineItemSubProp;
          const propVal = token.slice(us + 1);
          if (INLINE_ITEM_SUB_PROPS.has(propName)) {
            props.push({ prop: propName, value: propVal });
          }
        }

        if (itemPath.length > 0 && props.length > 0) {
          commands.push({
            kind: 'item',
            path: itemPath,
            props,
            charIndex,
          });
        } else {
          ignoredTags.push(inner);
        }
        i = closeIdx + 1;
        continue;
      }

      // 4. Single-value inline commands (21 tags)
      if (INLINE_VALUE_TAGS.has(tagHead as InlineValueTagName)) {
        const tag = tagHead as InlineValueTagName;
        let numericValue: number | undefined;
        if (NUMERIC_VALUE_TAGS.has(tag)) {
          const n = Number.parseFloat(tagRest);
          if (Number.isFinite(n)) {
            numericValue = n;
          }
        }
        if (tag === 'fontSize' && numericValue !== undefined) {
          flushChunk();
          activeFontSize = numericValue;
        }
        if (tag === 'textAdd') {
          // textAdd appends text inline
          const added = tagRest.replace(/@/g, '\n');
          for (let k = 0; k < added.length; k++) {
            appendChar(added[k]);
          }
        }
        commands.push({
          kind: 'value',
          tag,
          value: tagRest,
          ...(numericValue !== undefined ? { numericValue } : {}),
          charIndex,
        });
        i = closeIdx + 1;
        continue;
      }

      // 5. Unknown/typo tag (e.g. [flashEfferc:...], [bgEffetc:...], [flasEffect:...]) -> silently ignore
      ignoredTags.push(inner);
      i = closeIdx + 1;
      continue;
    }

    appendChar(ch);
    i += 1;
  }

  flushChunk();

  return {
    rawText,
    plainText,
    segments,
    commands,
    lineCount,
    ignoredTags,
  };
}
