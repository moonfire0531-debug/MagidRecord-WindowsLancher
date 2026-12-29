/* SPDX-License-Identifier: GPL-3.0-only */
import { textureChunks } from './battle-loop-textures';
import { decodeEtc2Rgba } from './battle-etc2';

// Read the subset used by the 2D battle compositor. Do not ship native model
// data or higher mip levels over the renderer bridge.
interface ImageLevel {
  width: number;
  height: number;
  format: 'rgba' | 'mask';
  pixels: string;
}
interface EffectCue {
  name: string;
  start: number;
  life: number;
  interval: number;
  emitFrames: number;
  texture: number;
  secondary: number;
  colors: number[][];
  priority: number;
  mirror: boolean;
  scale: number[][];
  size: number;
  caption?: {
    offsetX: number;
    offsetY: number;
    lift: number[][];
    alpha: number[][];
  };
}
interface EffectBank {
  textures: Record<number, ImageLevel>;
  tracks: Record<number, EffectCue[]>;
}

const MIB = 1024 * 1024;

// A CMPS section is a PCPS header followed by one length-delimited LZ4 block.
function unpackEffects(input: Buffer): Buffer | null {
  if (input.length < 17 || input.toString('ascii', 0, 4) !== 'PCPS' ||
      input.readUInt32LE(4) !== 1 || input.readUInt32LE(12) !== input.length - 16) return null;
  const size = input.readUInt32LE(8);
  if (!size || size > 12 * MIB) return null;
  const out = Buffer.alloc(size);
  let i = 16, j = 0;
  while (i < input.length) {
    const token = input[i++];
    let literals = token >> 4;
    if (literals === 15) {
      do {
        if (i >= input.length) return null;
        literals += input[i++];
      } while (input[i - 1] === 255);
    }
    if (i + literals > input.length || j + literals > size) return null;
    out.set(input.subarray(i, i + literals), j);
    i += literals;
    j += literals;
    if (i === input.length) break;
    if (i + 2 > input.length) return null;
    const distance = input.readUInt16LE(i);
    i += 2;
    let match = (token & 15) + 4;
    if (match === 19) {
      do {
        if (i >= input.length) return null;
        match += input[i++];
      } while (input[i - 1] === 255);
    }
    if (!distance || distance > j || j + match > size) return null;
    // Overlapping matches repeat the prefix. Expand the available range
    // only after each copy so it always refers to initialized bytes.
    const start = j - distance;
    while (match > 0) {
      const n = Math.min(match, j - start);
      out.copyWithin(j, start, start + n);
      j += n;
      match -= n;
    }
  }
  return j === size ? out : null;
}

type Fields = Map<string, Buffer[]>;
function fields(data?: Buffer): Fields {
  const values: Fields = new Map();
  if (!data) return values;
  let count = 0;
  for (const { tag, bytes } of textureChunks(data)) {
    if (++count > 2048) break;
    const name = tag.replace(/\0+$/, '').split('').reverse().join('');
    const list = values.get(name);
    if (list) list.push(bytes);
    else values.set(name, [bytes]);
  }
  return values;
}

function child(parent: Fields, name: string): Fields {
  return fields(parent.get(name)?.[0]);
}

function int(parent: Fields, name: string, fallback = 0): number {
  const b = parent.get(name)?.[0];
  return b?.length === 4 ? b.readInt32LE() : fallback;
}

function textureSlot(particle: Fields, channel: string): number {
  const slot = child(particle, channel);
  const table = slot.get('Tbl')?.[0];
  return int(slot, 'bEbl') && table && table.length >= 2 ? table.readUInt16LE() : -1;
}

function curve(channel: Fields): number[][] {
  if (int(channel, 'PrVT', -1) === 0) {
    const value = child(channel, 'Cons').get('CoVl')?.[0];
    if (value?.length === 4 && Number.isFinite(value.readFloatLE())) return [[0, value.readFloatLE()]];
  }
  const bytes = child(channel, 'FCuV').get('Key')?.[0];
  const keys: number[][] = [];
  if (!bytes || bytes.length % 20) return keys;
  for (let i = 0; i < bytes.length && keys.length < 32; i += 20) {
    // Interpolation type, time, value and two tangent values.
    const frame = bytes.readFloatLE(i + 4), value = bytes.readFloatLE(i + 8);
    if (Number.isFinite(frame) && Number.isFinite(value)) keys.push([frame, value]);
  }
  return keys;
}

function unitName(bytes?: Buffer): string {
  if (!bytes) return '';
  const name = bytes.subarray(0, 96);
  const utf8 = name.toString('utf8');
  return (utf8.includes('\ufffd') ? new TextDecoder('shift_jis').decode(name) : utf8).replace(/\0+$/, '').trim();
}

function colorKeys(unit: Fields): number[][] {
  const bytes = child(child(unit, 'Col'), 'Rgba').get('Key')?.[0];
  const keys: number[][] = [];
  if (!bytes) return keys;
  for (let i = 0; i + 20 <= bytes.length && keys.length < 32; i += 20) {
    const key = [bytes.readInt32LE(i)];
    for (let j = 4; j <= 16; j += 4) key.push(bytes.readFloatLE(i + j));
    if (key.every(Number.isFinite)) keys.push(key);
  }
  return keys;
}

// SchT is indexed by the one-based trigger in the .vfxj sidecar. A timeline
// can reference particles directly or through a periodic child emitter.
function readTracks(binary: Buffer): Record<number, EffectCue[]> {
  const section = fields(binary).get('CMPS')?.[0];
  const data = section && unpackEffects(section);
  const tracks: Record<number, EffectCue[]> = {};
  if (!data) return tracks;
  const root = fields(data);
  const units = (root.get('Unit') || []).slice(0, 512).map(fields);
  const uiEmitter = units.find((unit) => unitName(unit.get('Name')?.[0]) === 'E_ui');
  const timelines = root.get('Tmln') || [];
  const schedules = root.get('SchT') || [];
  let budget = 2048;
  for (let i = 0; i < Math.min(32, schedules.length); i++) {
    const schedule = fields(schedules[i]);
    const timeline = fields(timelines[int(schedule, 'TlNo', -1)]);
    const cues: EffectCue[] = [];
    const collect = (index: number, frame: number, interval = 0, emitFrames = 0, depth = 0): void => {
      const u = units[index];
      if (!u || --budget < 0 || cues.length >= 96) return;
      const start = Math.max(0, frame);
      if (u.has('Ptcl')) {
        const particle = child(u, 'Ptcl');
        const sampler = child(particle, 'TCo1');
        const name = unitName(u.get('Name')?.[0]);
        const pos = name === 'ui' || name === 'ui_arrow' ? child(u, 'Pos') : null;
        const parent = uiEmitter && !colorKeys(u).length ? uiEmitter : u;
        cues.push({
          name,
          caption: pos ? {
            offsetX: curve(child(pos, 'X'))[0]?.[1] ?? 0,
            offsetY: curve(child(pos, 'Y'))[0]?.[1] ?? 0,
            lift: curve(child(child(parent, 'Pos'), 'Y')),
            alpha: colorKeys(parent).map(([frame, , , , a]) => [frame, a]),
          } : undefined,
          priority: int(particle, 'DPri'),
          mirror: int(sampler, 'TBUT') === 2 && int(sampler, 'TBVT') === 2,
          scale: curve(child(child(u, 'Scl'), 'X')),
          size: curve(child(child(particle, 'DwSz'), 'X'))[0]?.[1] ?? 1,
          start, interval, emitFrames,
          life: Math.max(1, Math.min(3600, int(u, 'Life', 60))),
          texture: textureSlot(particle, 'TCo1'),
          secondary: textureSlot(particle, 'TCo2'),
          colors: colorKeys(u),
        });
      } else if (depth < 3 && u.has('Emit')) {
        const emitter = child(u, 'Emit');
        const children = emitter.get('GeUI') || [];
        const events = emitter.get('GeTI') || [];
        if (!events.length) {
          for (const bytes of children.slice(0, 32)) {
            const target = fields(bytes);
            if (int(target, 'bEbl')) collect(int(target, 'TgUI', -1), start, Math.max(1, interval), emitFrames, depth + 1);
          }
        }
        for (const bytes of events.slice(0, 32)) {
          const sequence = fields(bytes);
          const target = fields(children[int(sequence, 'TgtI', -1)]);
          if (!int(sequence, 'Enbl') || !int(target, 'bEbl')) continue;
          const from = int(sequence, 'StFr');
          collect(int(target, 'TgUI', -1), start + from,
            Math.max(1, int(sequence, 'GnIv')), Math.max(0, int(sequence, 'EdFr') - from), depth + 1);
        }
      }
    };
    for (const bytes of (timeline.get('TmlI') || []).slice(0, 128)) {
      const item = fields(bytes);
      if (int(item, 'bEna') && int(item, 'Type') === 0) {
        collect(int(item, 'TgtI', -1), int(schedule, 'Dely') + int(item, 'StFr'));
      }
    }
    if (cues.length) tracks[i + 1] = cues;
  }
  return tracks;
}

function baseLevel(tag: string, bytes: Buffer): ImageLevel | null {
  if (tag === 'CTE\0' && bytes.length >= 68 &&
      bytes.toString('hex', 0, 12) === 'ab4b5458203131bb0d0a1a0a' &&
      bytes.readUInt32LE(12) === 0x04030201 && bytes.readUInt32LE(28) === 0x9278) {
    const width = bytes.readUInt32LE(36), height = bytes.readUInt32LE(40);
    const first = 64 + bytes.readUInt32LE(60);
    if (width > 1024 || height > 1024 || first + 4 > bytes.length) return null;
    const end = first + 4 + bytes.readUInt32LE(first);
    if (end > bytes.length) return null;
    const rgba = decodeEtc2Rgba(bytes.subarray(first + 4, end), width, height);
    return rgba ? { width, height, format: 'rgba', pixels: rgba.toString('base64') } : null;
  }
  if (tag !== 'ABGR' || bytes.length < 128 || bytes.toString('ascii', 0, 4) !== 'DDS ' ||
      bytes.readUInt32LE(4) !== 124 || bytes.readUInt32LE(76) !== 32) return null;
  const width = bytes.readUInt32LE(16), height = bytes.readUInt32LE(12);
  if (!width || !height || width > 1024 || height > 1024) return null;
  const size = width * height;
  const flags = bytes.readUInt32LE(80), bits = bytes.readUInt32LE(88);
  if (flags === 0x20000 && bits === 8 && bytes.readUInt32LE(92) === 255 && bytes.length >= 128 + size) {
    return { width, height, format: 'mask', pixels: bytes.toString('base64', 128, 128 + size) };
  }
  if (flags === 65 && bits === 32 && bytes.readUInt32LE(92) === 0xff0000 &&
      bytes.readUInt32LE(100) === 255 && bytes.length >= 128 + size * 4) {
    const rgba = Buffer.from(bytes.subarray(128, 128 + size * 4));
    for (let i = 0; i < rgba.length; i += 4) {
      const b = rgba[i];
      rgba[i] = rgba[i + 2];
      rgba[i + 2] = b;
    }
    return { width, height, format: 'rgba', pixels: rgba.toString('base64') };
  }
  return null;
}

export function readSkillEffects(binary?: Buffer, atlas?: Buffer): EffectBank | null {
  if (!binary || !atlas || binary.length > 4 * MIB || atlas.length > 12 * MIB ||
      atlas.length < 12 || atlas.toString('ascii', 0, 4) !== 'CxeT' || atlas.readUInt32LE(4) !== 4) return null;
  const tracks = readTracks(binary);
  const slots = new Set<number>();
  for (const cues of Object.values(tracks)) {
    for (const cue of cues) {
      if (cue.texture >= 0) slots.add(cue.texture);
      if (cue.secondary >= 0) slots.add(cue.secondary);
    }
  }
  if (!slots.size) return null;
  const textures: Record<number, ImageLevel> = {};
  let slot = -1, used = 0;
  for (const record of textureChunks(atlas, 12)) {
    if (record.tag !== 'xeT\0' || !slots.has(++slot)) continue;
    if (used >= 4 * MIB) break;
    for (const { tag, bytes } of textureChunks(record.bytes)) {
      const image = baseLevel(tag, bytes);
      if (!image) continue;
      if (used + image.pixels.length <= 4 * MIB) {
        textures[slot] = image;
        used += image.pixels.length;
      }
      break;
    }
  }
  return used ? { tracks, textures } : null;
}

/** quest_v2/ef_art* uses a localized UI texture and a separate moving arrow. */
export function readArtCaption(binary?: Buffer, atlas?: Buffer) {
  const bank = readSkillEffects(binary, atlas);
  const track = bank?.tracks[2];
  const ui = track?.find((cue) => cue.name === 'ui');
  if (!bank || !ui?.caption) return null;
  const label = bank.textures[ui.texture];
  if (label?.format !== 'rgba') return null;
  const arrow = track?.find((cue) => cue.name === 'ui_arrow');
  const flash = track?.find((cue) => cue.name === 'flash');
  return {
    label,
    alpha: ui.caption.alpha,
    lift: ui.caption.lift,
    arrow: arrow && bank.textures[arrow.texture] ? {
      texture: bank.textures[arrow.texture],
      x: arrow.caption?.offsetX ?? 0,
      y: arrow.caption?.offsetY ?? 0,
    } : null,
    flash: flash ? bank.textures[flash.texture] : undefined,
  };
}
