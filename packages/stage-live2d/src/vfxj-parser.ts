/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Zero-DOM pure TypeScript parser for plain-text `.vfxj` character SparkGear sidecar configs
 * (e.g. `mini_100100_r.vfxj` -> `spark_gear_data[]`).
 *
 * Produces normalized `VfxTriggerSpec` consumed by `BattleVfxPlayer` to draw semantic dual-layer
 * (`vfx_rear` behind character body / `vfx_front` in front of character body) effects without
 * reverse-engineering closed-source SPFXCore `.vfxb` binaries.
 */

export type VfxLayerRole = 'rear' | 'front';

export type VfxSemanticKind =
  | 'slash'
  | 'blast_h'
  | 'blast_v'
  | 'blast_diag'
  | 'cast'
  | 'appear'
  | 'dead'
  | 'hit'
  | 'provoke'
  | 'resurrect'
  | 'loop_aura'
  | 'generic';

export interface VfxEffectBinding {
  readonly trigger: number;
  readonly bone: string;
  readonly parentBone: string;
  readonly layer: VfxLayerRole;
  readonly name: string;
}

export interface VfxKeyframeEntry {
  readonly keyframe: string;
  readonly isNeedSd: boolean;
  readonly semantic: VfxSemanticKind;
  readonly effects: readonly VfxEffectBinding[];
}

export interface VfxTriggerSpec {
  readonly entries: readonly VfxKeyframeEntry[];
  readonly byKeyframe: Readonly<Record<string, VfxKeyframeEntry>>;
}

export function classifyVfxSemantic(keyframe: string, effectNames: readonly string[] = []): VfxSemanticKind {
  const joined = `${keyframe} ${effectNames.join(' ')}`.toLowerCase();
  if (/ef_loop|loop000/.test(joined)) return 'loop_aura';
  if (/ef_art2002|resurrect|reborn/.test(joined)) return 'resurrect';
  if (/ef_art1311|provoke/.test(joined)) return 'provoke';
  if (/ef_battle100[0-2]|activate|cast|meta|magia|doppel/.test(joined)) return 'cast';
  if (/dead/.test(joined)) return 'dead';
  if (/appear|app\b/.test(joined)) return 'appear';
  if (/attackh|efh|\bh0\d/.test(joined)) return 'blast_h';
  if (/attackv|efv|\bv0\d/.test(joined)) return 'blast_v';
  if (/attacksb|attackb|diag/.test(joined)) return 'blast_diag';
  if (/attack|slash|atks|atkh|atkv/.test(joined)) return 'slash';
  if (/hit|damage/.test(joined)) return 'hit';
  return 'generic';
}

function resolveVfxLayer(parentBone: string): VfxLayerRole {
  const lower = String(parentBone || '').toLowerCase();
  if (lower.includes('rear') || lower.includes('back')) {
    return 'rear';
  }
  return 'front';
}

/**
 * Parses a plain-text `.vfxj` JSON string or object into a normalized `VfxTriggerSpec`.
 */
export function parseVfxj(raw: string | Record<string, unknown> | null | undefined): VfxTriggerSpec {
  if (!raw) {
    return { entries: [], byKeyframe: {} };
  }
  let parsed: Record<string, unknown>;
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/^\uFEFF/, '').trim();
    if (!cleaned) return { entries: [], byKeyframe: {} };
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } else {
    parsed = raw;
  }

  const list = Array.isArray(parsed.spark_gear_data)
    ? (parsed.spark_gear_data as Record<string, unknown>[])
    : [];
  const entries: VfxKeyframeEntry[] = [];
  const byKeyframe: Record<string, VfxKeyframeEntry> = {};

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const keyframe = typeof item.keyframe === 'string' ? item.keyframe.trim() : '';
    if (!keyframe) continue;
    const isNeedSd = item.is_need_sd !== false;
    const rawEfList = Array.isArray(item.ef_list)
      ? (item.ef_list as Record<string, unknown>[])
      : [];
    const effects: VfxEffectBinding[] = [];
    for (const ef of rawEfList) {
      if (!ef || typeof ef !== 'object') continue;
      const name = typeof ef.name === 'string' ? ef.name.trim() : '';
      const parentBone =
        typeof ef.parent_bone === 'string' && ef.parent_bone.trim()
          ? ef.parent_bone.trim()
          : 'vfx_front';
      effects.push({
        trigger: typeof ef.trigger === 'number' && Number.isFinite(ef.trigger) ? Math.trunc(ef.trigger) : 1,
        bone: typeof ef.bone === 'string' ? ef.bone.trim() : '',
        parentBone,
        layer: resolveVfxLayer(parentBone),
        name,
      });
    }
    const entry: VfxKeyframeEntry = {
      keyframe,
      isNeedSd,
      semantic: classifyVfxSemantic(
        keyframe,
        effects.map((e) => e.name)
      ),
      effects,
    };
    entries.push(entry);
    byKeyframe[keyframe] = entry;
  }

  return { entries, byKeyframe };
}

export function getVfxEntryForKeyframe(
  spec: VfxTriggerSpec | null | undefined,
  keyframe: string
): VfxKeyframeEntry | null {
  if (!spec || !keyframe) return null;
  return spec.byKeyframe[keyframe] || null;
}
