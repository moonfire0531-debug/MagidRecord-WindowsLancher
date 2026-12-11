/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Lightweight scene data parsers & state helpers for T3 Gacha (`231/232/233`),
 * Evolution (`241`), Memoria Compose (`251`), and Display overlays (`430–491`, `600–631`).
 */

export interface GachaResultItem {
  readonly type: 'CARD' | 'MEMORIA' | 'ITEM' | 'GIFT' | string;
  readonly rarity: string;
  readonly rarityRank: number;
  readonly cardId?: number;
  readonly charaId?: number;
  readonly pieceId?: number;
  readonly itemId?: string;
  readonly giftId?: number;
  readonly attributeId?: string;
  readonly isNew: boolean;
}

export interface ParsedGachaScene {
  readonly mode: 'gacha' | 'present';
  readonly live2dId?: number;
  readonly message: string;
  readonly items: readonly GachaResultItem[];
  readonly finishCallbackArg: 'GachaResult';
}

export function parseRarityRank(rarity: unknown): number {
  const m = /RANK_(\d+)/i.exec(String(rarity || ''));
  return m ? Number.parseInt(m[1], 10) : 1;
}

export function parseGachaScenePayload(
  code: 231 | 232,
  rawPayload: unknown
): ParsedGachaScene {
  const root = (rawPayload && typeof rawPayload === 'object' ? rawPayload : {}) as Record<string, unknown>;
  const unwrapped = (root.gacha && typeof root.gacha === 'object' ? root.gacha : root) as Record<string, unknown>;
  const anim = (
    unwrapped.gachaAnimation && typeof unwrapped.gachaAnimation === 'object'
      ? unwrapped.gachaAnimation
      : unwrapped
  ) as Record<string, unknown>;

  const rawList = Array.isArray(anim.gachaResultList) ? anim.gachaResultList : [];
  const items: GachaResultItem[] = rawList.map((entry) => {
    const r = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
    const rarity = String(r.rarity || 'RANK_1');
    return {
      type: String(r.type || 'CARD'),
      rarity,
      rarityRank: parseRarityRank(rarity),
      cardId: typeof r.cardId === 'number' ? r.cardId : undefined,
      charaId: typeof r.charaId === 'number' ? r.charaId : undefined,
      pieceId: typeof r.pieceId === 'number' ? r.pieceId : undefined,
      itemId: typeof r.itemId === 'string' ? r.itemId : undefined,
      giftId: typeof r.giftId === 'number' ? r.giftId : undefined,
      attributeId: typeof r.attributeId === 'string' ? r.attributeId : undefined,
      isNew: Boolean(r.isNew),
    };
  });

  return {
    mode: code === 232 ? 'present' : 'gacha',
    live2dId: typeof anim.live2dId === 'number' ? anim.live2dId : undefined,
    message: typeof anim.message === 'string' ? anim.message : '',
    items,
    finishCallbackArg: 'GachaResult',
  };
}

/**
 * Replicates `GachaStateBase::onSkipBase` (`0x9cee8c`) Stage-1 skip filter:
 * keeps only items where `isNew === true || rarityRank >= 3`.
 */
export function filterGachaStage1Skip(items: readonly GachaResultItem[]): GachaResultItem[] {
  return items.filter((item) => item.isNew || item.rarityRank >= 3);
}

export interface ParsedEvolutionScene {
  readonly currentCardId: number;
  readonly currentRarity: number;
  readonly resultCardId: number;
  readonly resultRarity: number;
  readonly resultName: string;
  readonly attr: string;
}

export function parseEvolutionScenePayload(rawPayload: unknown): ParsedEvolutionScene {
  const root = (rawPayload && typeof rawPayload === 'object' ? rawPayload : {}) as Record<string, unknown>;
  const inner = (root.evolution && typeof root.evolution === 'object' ? root.evolution : root) as Record<string, unknown>;
  const cur = (inner.current && typeof inner.current === 'object' ? inner.current : {}) as Record<string, unknown>;
  const res = (inner.result && typeof inner.result === 'object' ? inner.result : {}) as Record<string, unknown>;
  return {
    currentCardId: Number(cur.cardId || 0),
    currentRarity: Number(cur.rarity || 0),
    resultCardId: Number(res.cardId || 0),
    resultRarity: Number(res.rarity || 0),
    resultName: String(res.name || ''),
    attr: String(res.attr || cur.attr || 'LIGHT'),
  };
}

export interface ParsedMemoriaScene {
  readonly memoriaId: number;
  readonly successType: 1 | 2 | 3;
  readonly successSeNumber: 1104 | 1105 | 1106;
  readonly mode: 'strengthen' | 'limitBreak';
  readonly currentLevel: number;
  readonly resultLevel: number;
  readonly currentLb: number;
  readonly resultLb: number;
}

export function parseMemoriaScenePayload(rawPayload: unknown): ParsedMemoriaScene {
  const root = (rawPayload && typeof rawPayload === 'object' ? rawPayload : {}) as Record<string, unknown>;
  const inner = (root.memoria && typeof root.memoria === 'object' ? root.memoria : root) as Record<string, unknown>;
  const status = (inner.status && typeof inner.status === 'object' ? inner.status : {}) as Record<string, unknown>;
  const cur = (status.current && typeof status.current === 'object' ? status.current : {}) as Record<string, unknown>;
  const res = (status.result && typeof status.result === 'object' ? status.result : {}) as Record<string, unknown>;

  const rawSuccess = Number(inner.successType || 1);
  const successType: 1 | 2 | 3 = rawSuccess === 3 ? 3 : rawSuccess === 2 ? 2 : 1;
  const successSeNumber: 1104 | 1105 | 1106 = successType === 3 ? 1106 : successType === 2 ? 1105 : 1104;
  const curLimit = Number(cur.limitLevel || 0);
  const resLimit = Number(res.limitLevel || 0);

  return {
    memoriaId: Number(inner.memoriaId || 0),
    successType,
    successSeNumber,
    mode: curLimit === resLimit ? 'strengthen' : 'limitBreak',
    currentLevel: Number(cur.level || 1),
    resultLevel: Number(res.level || 1),
    currentLb: Number(cur.lbCount || 0),
    resultLb: Number(res.lbCount || 0),
  };
}

/**
 * Exact Y-axis inversion rule from T1/T3:
 * - `430`, `450`, `451`, `460`, `465`, `466`, `467` invert Y (`visH - y`)
 * - `432`, `470`, `630` do NOT invert Y
 */
export function resolveDisplayY(code: number, y: number, visHeight = 576): number {
  const invertedCodes = new Set([430, 450, 451, 460, 465, 466, 467]);
  return invertedCodes.has(code) ? visHeight - y : y;
}
