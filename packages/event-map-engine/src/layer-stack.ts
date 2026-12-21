/* SPDX-License-Identifier: GPL-3.0-only */
import {
  EVENT_MAP_COMMAND_META_BY_CODE,
  SCENE_LAYER_IDS,
  type EventMapFamily,
  type SceneLayerId,
} from './constants';
import type { LayerSlotEntry } from './types';

/**
 * Base Z-rank per native SceneLayerId so concurrent layers have deterministic render stacking.
 * Notably Layer 12 (StoryRaid / PuellaRaid) renders above Layer 14 (SingleRaid), and Layer 37
 * (EventGetMajoMemoria) renders in an overlay above #gameFrame.
 */
const LAYER_BASE_ZRANK: Readonly<Record<SceneLayerId, number>> = {
  10: 10, // AnotherQuest background
  14: 20, // SingleRaid overworld
  13: 25, // EventBranch
  15: 25, // EventDungeon
  16: 25, // EventRaid
  17: 30, // PuellaHistoria hub
  36: 35, // Scene0 ScenarioPage
  12: 40, // StoryRaid / PuellaRaid (pushed concurrently while Layer 14 is hidden by 382)
  37: 90, // EventGetMajoMemoria (above #gameFrame)
};

export interface PushLayerOptions<TState> {
  layerId: SceneLayerId;
  family: EventMapFamily;
  state: TState;
  visible?: boolean;
  enabled?: boolean;
  overlayAboveWebView?: boolean;
  transitionLayerId?: number;
}

/**
 * Manages the 9 mutually independent SceneLayer slots (10, 12, 13, 14, 15, 16, 17, 36, 37).
 * Pushing a layer to one slot NEVER overwrites or destroys a layer mounted in another slot.
 */
export class SceneLayerStack {
  private readonly slots = new Map<SceneLayerId, LayerSlotEntry>();
  private nextPushOrder = 1;

  public push<TState>(opts: PushLayerOptions<TState>): LayerSlotEntry<TState> {
    const entry: LayerSlotEntry<TState> = {
      layerId: opts.layerId,
      family: opts.family,
      visible: opts.visible ?? true,
      enabled: opts.enabled ?? true,
      zRank: LAYER_BASE_ZRANK[opts.layerId],
      pushOrder: this.nextPushOrder++,
      overlayAboveWebView: Boolean(opts.overlayAboveWebView),
      transitionLayerId: opts.transitionLayerId,
      state: opts.state,
    };
    this.slots.set(opts.layerId, entry);
    return entry;
  }

  public pop(layerId: SceneLayerId): LayerSlotEntry | null {
    const existing = this.slots.get(layerId) ?? null;
    if (existing) {
      this.slots.delete(layerId);
    }
    return existing;
  }

  public get<TState = unknown>(layerId: SceneLayerId): LayerSlotEntry<TState> | null {
    return (this.slots.get(layerId) as LayerSlotEntry<TState> | undefined) ?? null;
  }

  public has(layerId: SceneLayerId): boolean {
    return this.slots.has(layerId);
  }

  public setVisible(layerId: SceneLayerId, visible: boolean): boolean {
    const entry = this.slots.get(layerId);
    if (!entry) return false;
    entry.visible = visible;
    return true;
  }

  public setEnabled(layerId: SceneLayerId, enabled: boolean): boolean {
    const entry = this.slots.get(layerId);
    if (!entry) return false;
    entry.enabled = enabled;
    return true;
  }

  /**
   * Resolves an observer command (including pure observer 394) to its target mounted slot.
   * Returns null (silent no-op) if the target SceneLayer is not currently mounted.
   */
  public resolveObserverTarget(code: number): LayerSlotEntry | null {
    const meta = EVENT_MAP_COMMAND_META_BY_CODE[code];
    if (!meta) return null;
    return this.slots.get(meta.layerId) ?? null;
  }

  /**
   * Returns all mounted slots sorted in bottom-to-top render order (zRank asc, pushOrder asc).
   */
  public getRenderOrder(): LayerSlotEntry[] {
    return Array.from(this.slots.values()).sort((a, b) => {
      if (a.zRank !== b.zRank) return a.zRank - b.zRank;
      return a.pushOrder - b.pushOrder;
    });
  }

  /**
   * Returns the topmost visible slot that accepts pointer interaction.
   * Non-interactive decorative Layer 10 (AnotherQuest) is skipped when interactive layers exist.
   */
  public getTopInteractiveLayer(): LayerSlotEntry | null {
    const ordered = this.getRenderOrder();
    for (let i = ordered.length - 1; i >= 0; i -= 1) {
      const slot = ordered[i];
      if (!slot.visible) continue;
      if (slot.layerId === 10) continue; // AnotherQuest is purely decorative backdrop
      return slot;
    }
    return null;
  }

  public getActiveLayerIds(): SceneLayerId[] {
    return SCENE_LAYER_IDS.filter((id) => this.slots.has(id));
  }

  public hasOverlayAboveWebView(): boolean {
    for (const slot of this.slots.values()) {
      if (slot.visible && slot.overlayAboveWebView) return true;
    }
    return false;
  }

  public clear(): void {
    this.slots.clear();
  }
}
