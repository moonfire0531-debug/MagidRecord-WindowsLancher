/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNGalleryVoice.java (v1.7.8+).
 * Inspects resource/scenario/json/general/<owner*100>.json for a character's
 * default model and returns a JSON map of `{ cue: 1 | 2 }`:
 *   - absent: direct recording
 *   - 1: native group exists, keep list caption
 *   - 2: native group exists with non-empty textHome caption
 */

export function parseGalleryVoiceModes(owner: number, scenarioJsonText: string): string {
  if (!Number.isInteger(owner) || owner < 1000 || owner > 9999) return '{}';
  const model = owner * 100;
  const prefix = `vo_char_${owner}_00_`;
  try {
    const parsed = JSON.parse(scenarioJsonText) as { story?: Record<string, unknown> };
    const story = parsed && typeof parsed.story === 'object' && parsed.story !== null ? parsed.story : null;
    if (!story) return '{}';
    const modes: Record<string, 1 | 2> = {};
    for (const group of Object.keys(story)) {
      if (!group.startsWith('group_')) continue;
      const turns = story[group];
      if (!Array.isArray(turns)) continue;
      for (const turn of turns) {
        if (!turn || typeof turn !== 'object') continue;
        const cast = (turn as { chara?: unknown }).chara;
        if (!Array.isArray(cast)) continue;
        for (const actor of cast) {
          if (!actor || typeof actor !== 'object') continue;
          const a = actor as { id?: unknown; voice?: unknown; textHome?: unknown };
          if (Number(a.id) !== model) continue;
          const cue = typeof a.voice === 'string' ? a.voice : '';
          if (!cue.startsWith(prefix)) continue;
          const hasCaption = typeof a.textHome === 'string' && a.textHome.trim().length > 0;
          modes[cue] = hasCaption ? 2 : 1;
        }
      }
    }
    return JSON.stringify(modes);
  } catch {
    return '{}';
  }
}

export function resolveGalleryVoiceModes(
  owner: number,
  readNativeResource: (relPath: string) => { body: Buffer } | null
): string {
  const num = Number(owner);
  if (!Number.isInteger(num) || num < 1000 || num > 9999) return '{}';
  const model = num * 100;
  const hit = readNativeResource(`resource/scenario/json/general/${model}.json`);
  if (!hit) return '{}';
  return parseGalleryVoiceModes(num, hit.body.toString('utf8'));
}
