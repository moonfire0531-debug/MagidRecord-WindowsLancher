/* SPDX-License-Identifier: GPL-3.0-only */
import {
  EVENT_MAP_COMMAND_CODES,
  EVENT_MAP_COMMAND_META_BY_CODE,
  EVENT_RAID_ENEMY_DEBOUNCE_MS,
  STORY_RAID_AUTO_RELOAD_MS,
  TRANSITION_LAYER_ID,
  type SceneLayerId,
} from './constants';
import {
  AnotherQuestController,
  EventBranchController,
  EventDungeonController,
  EventGetMajoMemoriaController,
  EventRaidController,
  PuellaHistoriaController,
  Scene0Controller,
  SingleRaidController,
  StoryPuellaRaidController,
} from './family-controllers';
import { SceneLayerStack } from './layer-stack';
import type {
  DispatchOutcome,
  EngineSideEffectEvent,
  EventMapEngineSnapshot,
  NativeCallbackEvent,
  PointerPhase,
} from './types';

export interface EventMapEngineOptions {
  /** Override EventRaid 0.5s enemy-tap batch debounce window (default 500ms). */
  enemyDebounceMs?: number;
  /** Override StoryRaid/PuellaRaid 60s auto-reload interval (default 60000ms). */
  storyRaidAutoReloadMs?: number;
  /** Optional listener invoked immediately whenever a callback is emitted. */
  onCallback?: (cb: NativeCallbackEvent) => void;
  /** Optional listener invoked on audio/SE side effects (e.g. Scene0 SE 3, MajoMemoria SE 31). */
  onSideEffect?: (ev: EngineSideEffectEvent) => void;
}

type AnyController =
  | SingleRaidController
  | EventDungeonController
  | EventBranchController
  | EventRaidController
  | StoryPuellaRaidController
  | PuellaHistoriaController
  | Scene0Controller
  | AnotherQuestController
  | EventGetMajoMemoriaController;

/**
 * Unified zero-DOM Event Map Engine managing all 40 activity map commands across
 * 9 independent SceneLayer slots (10, 12, 13, 14, 15, 16, 17, 36, 37) and 8 families.
 */
export class EventMapEngine {
  public readonly layers = new SceneLayerStack();
  private readonly controllers = new Map<SceneLayerId, AnyController>();
  private readonly enemyDebounceMs: number;
  private readonly storyRaidAutoReloadMs: number;
  private readonly onCallback?: (cb: NativeCallbackEvent) => void;
  private readonly onSideEffect?: (ev: EngineSideEffectEvent) => void;

  constructor(opts: EventMapEngineOptions = {}) {
    this.enemyDebounceMs = opts.enemyDebounceMs ?? EVENT_RAID_ENEMY_DEBOUNCE_MS;
    this.storyRaidAutoReloadMs = opts.storyRaidAutoReloadMs ?? STORY_RAID_AUTO_RELOAD_MS;
    this.onCallback = opts.onCallback;
    this.onSideEffect = opts.onSideEffect;
  }

  private emit(callbacks: NativeCallbackEvent[], sideEffects: EngineSideEffectEvent[]): void {
    if (this.onSideEffect) {
      for (const se of sideEffects) this.onSideEffect(se);
    }
    if (this.onCallback) {
      for (const cb of callbacks) this.onCallback(cb);
    }
  }

  private parsePayload(raw: unknown): unknown {
    if (typeof raw !== 'string') return raw;
    const trimmed = raw.trim();
    if (!trimmed) return {};
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }

  public dispatchCommand(code: number, rawPayload?: unknown): DispatchOutcome {
    const meta = EVENT_MAP_COMMAND_META_BY_CODE[code];
    if (!meta) {
      return { handled: false, callbacks: [], sideEffects: [] };
    }
    const payload = this.parsePayload(rawPayload);
    const callbacks: NativeCallbackEvent[] = [];
    const sideEffects: EngineSideEffectEvent[] = [];

    switch (code) {
      // --- AnotherQuest (Layer 10) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_ANOTHER_QUEST_PART1: {
        const ctrl = new AnotherQuestController(1, payload);
        this.controllers.set(10, ctrl);
        this.layers.push({ layerId: 10, family: 'companion_another_quest', state: ctrl.getState() });
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_ANOTHER_QUEST_PART2: {
        const ctrl = new AnotherQuestController(2, payload);
        this.controllers.set(10, ctrl);
        this.layers.push({ layerId: 10, family: 'companion_another_quest', state: ctrl.getState() });
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_PLAY_ANOTHER_QUEST_PART1: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(10) : null;
        if (ctrl instanceof AnotherQuestController) {
          ctrl.playPart1(payload);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_PLAY_ANOTHER_QUEST_PART2: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(10) : null;
        if (ctrl instanceof AnotherQuestController) {
          ctrl.playPart2(payload);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_ANOTHER_QUEST: {
        this.layers.pop(10);
        this.controllers.delete(10);
        break;
      }

      // --- SingleRaid (Layer 14) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_SINGLE_RAID: {
        const ctrl = new SingleRaidController(payload);
        this.controllers.set(14, ctrl);
        this.layers.push({ layerId: 14, family: 'single_raid', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_HIDE_EVENT_SINGLE_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(14) : null;
        if (slot && ctrl instanceof SingleRaidController) {
          this.layers.setVisible(14, false);
          this.layers.setEnabled(14, false);
          ctrl.setTapEnabled(false);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_SHOW_EVENT_SINGLE_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(14) : null;
        if (slot && ctrl instanceof SingleRaidController) {
          this.layers.setVisible(14, true);
          this.layers.setEnabled(14, true);
          ctrl.setTapEnabled(true);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_ENABLE_TAP_EVENT_SINGLE_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(14) : null;
        if (slot && ctrl instanceof SingleRaidController) {
          const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
          const enable = Boolean(rec.enable);
          this.layers.setEnabled(14, enable);
          ctrl.setTapEnabled(enable);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_VIEW_SCALE_EVENT_SINGLE_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(14) : null;
        if (slot && ctrl instanceof SingleRaidController) {
          const rec = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
          ctrl.setScale(rec.scale);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_EVENT_SINGLE_RAID: {
        this.layers.pop(14);
        this.controllers.delete(14);
        break;
      }

      // --- EventDungeon (Layer 15) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_DUNGEON: {
        const ctrl = new EventDungeonController(payload);
        this.controllers.set(15, ctrl);
        this.layers.push({ layerId: 15, family: 'dungeon', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_DECIDE_EVENT_DUNGEON: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(15) : null;
        if (slot && ctrl instanceof EventDungeonController) {
          const out = ctrl.decide(payload);
          callbacks.push(...out.callbacks);
          sideEffects.push(...out.sideEffects);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_FOCUS_EVENT_DUNGEON: {
        // Pure observer 394 (observer_only_no_funcmap): silent no-op if Layer 15 not mounted
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(15) : null;
        if (slot && ctrl instanceof EventDungeonController) {
          ctrl.focusCurrent();
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_RANDOM_ICON_EVENT_DUNGEON: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(15) : null;
        if (slot && ctrl instanceof EventDungeonController) {
          const out = ctrl.randomIcon(payload);
          callbacks.push(...out.callbacks);
          sideEffects.push(...out.sideEffects);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_EVENT_DUNGEON: {
        this.layers.pop(15);
        this.controllers.delete(15);
        break;
      }

      // --- EventBranch (Layer 13) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_BRANCH: {
        const ctrl = new EventBranchController(payload);
        this.controllers.set(13, ctrl);
        this.layers.push({ layerId: 13, family: 'branch', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_RESUME_EVENT_BRANCH: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(13) : null;
        if (slot && ctrl instanceof EventBranchController) {
          ctrl.resume();
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_EVENT_BRANCH: {
        this.layers.pop(13);
        this.controllers.delete(13);
        break;
      }

      // --- EventRaid / MultipleRaid (Layer 16) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_RAID: {
        const ctrl = new EventRaidController(payload, this.enemyDebounceMs);
        this.controllers.set(16, ctrl);
        this.layers.push({ layerId: 16, family: 'event_raid', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_SHOW_REWARD_EVENT_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(16) : null;
        if (slot && ctrl instanceof EventRaidController) {
          const out = ctrl.showReward(payload);
          callbacks.push(...out.callbacks);
          sideEffects.push(...out.sideEffects);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_APP_BOSS_EVENT_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(16) : null;
        if (slot && ctrl instanceof EventRaidController) {
          const out = ctrl.appBoss(payload);
          callbacks.push(...out.callbacks);
          sideEffects.push(...out.sideEffects);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_APP_ENEMY_EVENT_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(16) : null;
        if (slot && ctrl instanceof EventRaidController) {
          const out = ctrl.appEnemy(payload);
          callbacks.push(...out.callbacks);
          sideEffects.push(...out.sideEffects);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_CANCEL_SELECT_BOSS_EVENT_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(16) : null;
        if (slot && ctrl instanceof EventRaidController) {
          ctrl.cancelSelectBoss();
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_MESSAGE_EVENT_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(16) : null;
        if (slot && ctrl instanceof EventRaidController) {
          ctrl.pushMessage(payload);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_FOCUS_POINT_EVENT_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(16) : null;
        if (slot && ctrl instanceof EventRaidController) {
          ctrl.focusPoint(payload);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_EVENT_RAID: {
        this.layers.pop(16);
        this.controllers.delete(16);
        break;
      }

      // --- StoryRaid / PuellaRaid (Layer 12) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_STORY_RAID: {
        const ctrl = new StoryPuellaRaidController(0, payload, this.storyRaidAutoReloadMs);
        this.controllers.set(12, ctrl);
        this.layers.push({ layerId: 12, family: 'story_puella_raid', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_PUELLA_RAID: {
        const ctrl = new StoryPuellaRaidController(1, payload, this.storyRaidAutoReloadMs);
        this.controllers.set(12, ctrl);
        this.layers.push({ layerId: 12, family: 'story_puella_raid', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_RELOAD_EVENT_PUELLA_RAID: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(12) : null;
        if (slot && ctrl instanceof StoryPuellaRaidController) {
          ctrl.reload(payload);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_EVENT_STORY_RAID: {
        this.layers.pop(12);
        this.controllers.delete(12);
        break;
      }

      // --- PuellaHistoria (Layer 17) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_PUELLA_HISTORIA: {
        const ctrl = new PuellaHistoriaController(payload);
        this.controllers.set(17, ctrl);
        this.layers.push({ layerId: 17, family: 'puella_historia', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_PUELLA_HISTORIA: {
        this.layers.pop(17);
        this.controllers.delete(17);
        break;
      }

      // --- Scene0 ScenarioPage (Layer 36) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_SCENARIO_PAGE: {
        const ctrl = new Scene0Controller(payload);
        this.controllers.set(36, ctrl);
        this.layers.push({ layerId: 36, family: 'scene0', state: ctrl.getState() });
        callbacks.push(...ctrl.getReadyCallbacks());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_UPDATE_SCENARIO_PAGE: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(36) : null;
        if (slot && ctrl instanceof Scene0Controller) {
          ctrl.updateView(payload);
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_SCENARIO_LIST: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(36) : null;
        if (slot && ctrl instanceof Scene0Controller) {
          ctrl.openChart();
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_SCENARIO_LIST: {
        const slot = this.layers.resolveObserverTarget(code);
        const ctrl = slot ? this.controllers.get(36) : null;
        if (slot && ctrl instanceof Scene0Controller) {
          ctrl.closeChart();
        }
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_SCENARIO_PAGE: {
        this.layers.pop(36);
        this.controllers.delete(36);
        break;
      }

      // --- EventGetMajoMemoria (Layer 37 + transition 33) ---
      case EVENT_MAP_COMMAND_CODES.SCENE_PUSH_EVENT_WITCH_EXCHANGE_ANIME: {
        const ctrl = new EventGetMajoMemoriaController(payload);
        this.controllers.set(37, ctrl);
        this.layers.push({
          layerId: 37,
          family: 'companion_majo_memoria',
          state: ctrl.getState(),
          overlayAboveWebView: true,
          transitionLayerId: TRANSITION_LAYER_ID,
        });
        sideEffects.push(...ctrl.getInitSideEffects());
        break;
      }
      case EVENT_MAP_COMMAND_CODES.SCENE_POP_EVENT_WITCH_EXCHANGE_ANIME: {
        this.layers.pop(37);
        this.controllers.delete(37);
        break;
      }
    }

    this.emit(callbacks, sideEffects);
    return {
      handled: true,
      layerId: meta.layerId,
      family: meta.family,
      callbacks,
      sideEffects,
    };
  }

  public handlePointer(phase: PointerPhase, screenX: number, screenY: number): DispatchOutcome {
    const top = this.layers.getTopInteractiveLayer();
    if (!top) {
      return { handled: false, callbacks: [], sideEffects: [] };
    }
    const ctrl = this.controllers.get(top.layerId);
    if (!ctrl) {
      return { handled: false, callbacks: [], sideEffects: [] };
    }

    let out = { callbacks: [] as NativeCallbackEvent[], sideEffects: [] as EngineSideEffectEvent[] };
    if (
      ctrl instanceof SingleRaidController ||
      ctrl instanceof EventDungeonController ||
      ctrl instanceof EventBranchController ||
      ctrl instanceof EventRaidController ||
      ctrl instanceof StoryPuellaRaidController ||
      ctrl instanceof PuellaHistoriaController ||
      ctrl instanceof Scene0Controller
    ) {
      out = ctrl.handlePointer(phase, screenX, screenY);
    } else if (ctrl instanceof EventGetMajoMemoriaController) {
      out = ctrl.handlePointer(phase);
    }

    this.emit(out.callbacks, out.sideEffects);
    return {
      handled: true,
      layerId: top.layerId,
      family: top.family,
      callbacks: out.callbacks,
      sideEffects: out.sideEffects,
    };
  }

  public handleWheel(deltaY: number, _screenX = 512, _screenY = 288): DispatchOutcome {
    const top = this.layers.getTopInteractiveLayer();
    if (!top) {
      return { handled: false, callbacks: [], sideEffects: [] };
    }
    const ctrl = this.controllers.get(top.layerId);
    if (ctrl instanceof Scene0Controller) {
      const out = ctrl.handleWheel(deltaY);
      this.emit(out.callbacks, out.sideEffects);
      return {
        handled: true,
        layerId: 36,
        family: 'scene0',
        callbacks: out.callbacks,
        sideEffects: out.sideEffects,
      };
    }
    return { handled: false, layerId: top.layerId, family: top.family, callbacks: [], sideEffects: [] };
  }

  /**
   * Advances all time-driven behaviors (EventRaid 0.5s enemy debounce + 368 typewriter,
   * StoryRaid/PuellaRaid 60s auto-reload).
   */
  public tick(deltaMs: number): DispatchOutcome {
    const callbacks: NativeCallbackEvent[] = [];
    const sideEffects: EngineSideEffectEvent[] = [];

    const raid = this.controllers.get(16);
    if (raid instanceof EventRaidController && this.layers.has(16)) {
      const out = raid.tick(deltaMs);
      callbacks.push(...out.callbacks);
      sideEffects.push(...out.sideEffects);
    }

    const storyRaid = this.controllers.get(12);
    if (storyRaid instanceof StoryPuellaRaidController && this.layers.has(12)) {
      const out = storyRaid.tick(deltaMs);
      callbacks.push(...out.callbacks);
      sideEffects.push(...out.sideEffects);
    }

    this.emit(callbacks, sideEffects);
    return {
      handled: callbacks.length > 0 || sideEffects.length > 0,
      callbacks,
      sideEffects,
    };
  }

  public getController<T extends AnyController>(layerId: SceneLayerId): T | null {
    return (this.controllers.get(layerId) as T | undefined) ?? null;
  }

  public getSnapshot(): EventMapEngineSnapshot {
    const ordered = this.layers.getRenderOrder();
    const top = this.layers.getTopInteractiveLayer();
    return {
      activeLayers: ordered.map((slot) => {
        const ctrl = this.controllers.get(slot.layerId);
        const freshState = ctrl ? ctrl.getState() : slot.state;
        slot.state = freshState;
        return {
          layerId: slot.layerId,
          family: slot.family,
          visible: slot.visible,
          enabled: slot.enabled,
          zRank: slot.zRank,
          pushOrder: slot.pushOrder,
          overlayAboveWebView: slot.overlayAboveWebView,
          transitionLayerId: slot.transitionLayerId,
          state: freshState,
        };
      }),
      topInteractiveLayerId: top ? top.layerId : null,
      hasOverlayAboveWebView: this.layers.hasOverlayAboveWebView(),
    };
  }

  public clearAll(): void {
    this.layers.clear();
    this.controllers.clear();
  }
}
