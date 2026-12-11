/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Lightweight zero-dependency Cocos2d `.plist` (Apple XML property list) SpriteFrame parser.
 * Supports format 2 (`frame`, `offset`, `rotated`, `sourceColorRect`, `sourceSize`) and
 * format 3 (`textureRect`, `spriteOffset`, `textureRotated`, `spriteSourceSize`).
 * Used by both animated `.ExportJson` backgrounds (M2.3) and Emotion Board `web_emotion_anime0.plist` (M2.4).
 */

export interface SpriteFrameRect {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly rotated: boolean;
  readonly sourceW: number;
  readonly sourceH: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface ParsedPlistAtlas {
  readonly textureFileName: string;
  readonly frames: ReadonlyMap<string, SpriteFrameRect>;
}

function parseCocosNumbers(str: string): number[] {
  const nums: number[] = [];
  const re = /-?\d+(?:\.\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(str)) !== null) {
    nums.push(Number(m[0]));
  }
  return nums;
}

function extractTagContent(xml: string, startPos: number): { tag: string; value: string; nextPos: number } | null {
  const lt = xml.indexOf('<', startPos);
  if (lt < 0) return null;
  const gt = xml.indexOf('>', lt);
  if (gt < 0) return null;
  const open = xml.slice(lt + 1, gt).trim();
  if (open.endsWith('/')) {
    const tag = open.slice(0, -1).trim();
    return { tag, value: '', nextPos: gt + 1 };
  }
  const tag = open.split(/\s+/)[0];
  const closeToken = `</${tag}>`;
  if (tag === 'dict' || tag === 'array') {
    // Find balanced closing tag
    let depth = 1;
    let cursor = gt + 1;
    const openRe = new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'g');
    const closeRe = new RegExp(`</${tag}>`, 'g');
    while (depth > 0) {
      openRe.lastIndex = cursor;
      closeRe.lastIndex = cursor;
      const nextOpen = openRe.exec(xml);
      const nextClose = closeRe.exec(xml);
      if (!nextClose) return null;
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth++;
        cursor = nextOpen.index + nextOpen[0].length;
      } else {
        depth--;
        cursor = nextClose.index + nextClose[0].length;
        if (depth === 0) {
          return { tag, value: xml.slice(gt + 1, nextClose.index), nextPos: cursor };
        }
      }
    }
  }
  const closeIdx = xml.indexOf(closeToken, gt + 1);
  if (closeIdx < 0) return null;
  return { tag, value: xml.slice(gt + 1, closeIdx), nextPos: closeIdx + closeToken.length };
}

function parseDictXml(dictBody: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let pos = 0;
  while (pos < dictBody.length) {
    const keyNode = extractTagContent(dictBody, pos);
    if (!keyNode) break;
    pos = keyNode.nextPos;
    if (keyNode.tag !== 'key') continue;
    const valNode = extractTagContent(dictBody, pos);
    if (!valNode) break;
    pos = valNode.nextPos;

    if (valNode.tag === 'dict') {
      out[keyNode.value] = parseDictXml(valNode.value);
    } else if (valNode.tag === 'true') {
      out[keyNode.value] = true;
    } else if (valNode.tag === 'false') {
      out[keyNode.value] = false;
    } else if (valNode.tag === 'integer' || valNode.tag === 'real') {
      out[keyNode.value] = Number(valNode.value);
    } else {
      out[keyNode.value] = valNode.value;
    }
  }
  return out;
}

export function parseCocosPlist(xmlText: string): ParsedPlistAtlas {
  const cleaned = xmlText.replace(/^\uFEFF/, '');
  const rootStart = cleaned.indexOf('<dict>');
  const rootEnd = cleaned.lastIndexOf('</dict>');
  if (rootStart < 0 || rootEnd < 0) {
    return { textureFileName: '', frames: new Map() };
  }

  const root = parseDictXml(cleaned.slice(rootStart + 6, rootEnd));
  const metadata = (root.metadata as Record<string, unknown>) || {};
  const textureFileName = String(metadata.realTextureFileName || metadata.textureFileName || '');
  const rawFrames = (root.frames as Record<string, Record<string, unknown>>) || {};
  const frames = new Map<string, SpriteFrameRect>();

  for (const [name, entry] of Object.entries(rawFrames)) {
    if (!entry || typeof entry !== 'object') continue;
    // Format 0 (CocoStudio ExportJson plist): numeric x/y/width/height/originalWidth/originalHeight/offsetX/offsetY
    if (typeof entry.width === 'number' && typeof entry.height === 'number') {
      const w = Number(entry.width);
      const h = Number(entry.height);
      frames.set(name, {
        name,
        x: Number(entry.x || 0),
        y: Number(entry.y || 0),
        w,
        h,
        rotated: Boolean(entry.rotated ?? false),
        sourceW: Number(entry.originalWidth ?? w),
        sourceH: Number(entry.originalHeight ?? h),
        offsetX: Number(entry.offsetX || 0),
        offsetY: Number(entry.offsetY || 0),
      });
      continue;
    }

    // Format 2 / Format 3 (TexturePacker plist)
    const rectStr = String(entry.frame || entry.textureRect || '');
    const nums = parseCocosNumbers(rectStr);
    if (nums.length < 4) continue;
    const rotated = Boolean(entry.rotated ?? entry.textureRotated ?? false);
    const srcNums = parseCocosNumbers(String(entry.sourceSize || entry.spriteSourceSize || ''));
    const offNums = parseCocosNumbers(String(entry.offset || entry.spriteOffset || ''));

    frames.set(name, {
      name,
      x: nums[0],
      y: nums[1],
      w: nums[2],
      h: nums[3],
      rotated,
      sourceW: srcNums[0] ?? nums[2],
      sourceH: srcNums[1] ?? nums[3],
      offsetX: offNums[0] ?? 0,
      offsetY: offNums[1] ?? 0,
    });
  }

  return { textureFileName, frames };
}
