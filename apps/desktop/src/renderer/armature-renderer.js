/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * 1024x576 Canvas 2D multi-instance 60 FPS CocoStudio Armature Renderer (M5.1):
 * - Consumes `window.MagiaArmatureCore` (`ArmatureInstance`, `parseExportJsonArmature`,
 *   `getPriority`, `getGridWorldPos`, `FIELD_UNIT_SCALE`, `easeOutPower`).
 * - Batches 1-10+ SD characters & witches on a single canvas with exact `getPriority(x, y)` Z-sort.
 * - Interleaves `BattleVfxPlayer` dual-layer effects precisely at `vfx_rear` (behind) and
 *   `vfx_front` (in front) of every avatar skeleton.
 * - Orthogonal `layerShake` (shake) -> `layerField` (camera pan/zoom EaseOut 4.0) matrix stack
 *   plus full-screen white/black/color fades and ephemeral `playUnit`/`playField` sub-armatures.
 */
(function (root) {
  'use strict';

  const STAGE_W = 1024;
  const STAGE_H = 576;
  // Balanced framing for floating transparent bottom deck so all 3 rows sit cleanly inside the labyrinth
  const DEFAULT_CAM_X = 0;
  const DEFAULT_CAM_Y = 0;
  const DEFAULT_CAM_SCALE = 1.0;

  function loadImage(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  class BattleArmatureRenderer {
    constructor(options) {
      this.canvas = options.canvas;
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.vfxPlayer = options.vfxPlayer || new root.ProceduralBattleVfxPlayer();
      this.onFrameEvent = options.onFrameEvent || (() => {});
      this.showGridPads = options.showGridPads !== false;
      this.formationAlpha = 1;
      this.defaultCamX = Number.isFinite(options.defaultCamX) ? options.defaultCamX : DEFAULT_CAM_X;
      this.defaultCamY = Number.isFinite(options.defaultCamY) ? options.defaultCamY : DEFAULT_CAM_Y;

      // Shared asset caches across waves & duplicate enemies
      this.assetCache = new Map();
      this.skillAssetCache = new Map();
      this.sceneAssetCache = new Map();
      this.imageCache = new Map();
      // 3-layer parallax labyrinth background (`_f` far sky, `_n` near props, `_g` ground floor)
      this.bgLayers = { far: null, near: null, ground: null };
      this.backgroundVersion = 0;
      this.fieldEffects = null;
      this.bgScrollX = 0;
      this.bgScrollTween = null;
      this.effectFrame = 0;
      // Official `magicsqbase.png` formation floor decal & `unit_marker0.plist` (red/blue/green reticles)
      this.magicSqImg = null;
      this.magicSqCells = new Map();
      this.markerImgs = {
        blueRing: null,
        blueGlow: null,
        redRing: null,
        redGlow: null,
        greenRing: null,
        greenGlow: null,
      };
      this._magicSqRequested = false;
      // Interactive ground marker sets driven by BattleStage
      this.connectEligiblePosSet = new Set();
      this.connectHoverPos = null;
      this.connectDonorPos = null;
      this.attackView = null;
      this.selectedActorPosSet = new Set();
      // Active avatars on the field keyed by avatarId (string)
      this.avatars = new Map();
      // Ephemeral sub-effects spawned by `playUnit` / `playField`
      this.subEffects = [];
      // Full-stage skill overlay armatures (Magia/Doppel action_in/action_out/name_r/name_l)
      this.skillOverlays = [];
      // Optional Connect parabolic glowing orb tween
      this.connectOrb = null;

      // Orthogonal LayerShake state (`CommonFrameEvent::shakeNode`, 0.03s step)
      this.shake = {
        active: false,
        elapsed: 0,
        duration: 0,
        startAmp: 0,
        endAmp: 0,
        x: 0,
        y: 0,
      };

      // Orthogonal LayerField Camera state (`EaseOut(t, 4.0)`)
      this.camera = {
        x: this.defaultCamX,
        y: this.defaultCamY,
        scale: DEFAULT_CAM_SCALE,
        fromX: this.defaultCamX,
        fromY: this.defaultCamY,
        fromScale: DEFAULT_CAM_SCALE,
        toX: this.defaultCamX,
        toY: this.defaultCamY,
        toScale: DEFAULT_CAM_SCALE,
        elapsed: 0,
        duration: 0,
        easeOff: false,
      };

      // Screen fade overlay (`whiteIn|Out`, `blackIn|Out`, `colorIn|Out`)
      this.fade = {
        active: false,
        r: 255,
        g: 255,
        b: 255,
        fromAlpha: 0,
        toAlpha: 0,
        alpha: 0,
        elapsed: 0,
        duration: 0,
      };

      // Offscreen scratch canvas for silhouette / RGB color tinting (only used when r/g/b < 250)
      this._tintCanvas = document.createElement('canvas');
      this._tintCanvas.width = 256;
      this._tintCanvas.height = 256;
      this._tintCtx = this._tintCanvas.getContext('2d');

      this.lockedTargetPos = null;
      this.frozenField = false;
      this.framesRendered = 0;
      this._ensureMagicSqLoaded();
    }

    _loadImageCached(url) {
      if (!url) return Promise.resolve(null);
      if (this.imageCache.has(url)) return this.imageCache.get(url);
      const p = loadImage(url);
      this.imageCache.set(url, p);
      return p;
    }

    _ensureMagicSqLoaded() {
      if (this._magicSqRequested || !this.showGridPads) return;
      this._magicSqRequested = true;
      void this._loadImageCached('/_battle/api/ui-sprite?frame=magicsqbase.png').then((img) => {
        if (img) this.magicSqImg = img;
      });
      for (let pos = 1; pos <= 9; pos++) {
        void this._loadImageCached(`/_battle/api/ui-sprite?frame=magicsqunit${pos}.png`).then((img) => {
          if (img) this.magicSqCells.set(pos, img);
        });
      }
      const markerMap = [
        ['blueRing', 'ef_battle_mark00.png'],
        ['blueGlow', 'ef_battle_mark02.png'],
        ['redRing', 'ef_battle_mark01.png'],
        ['redGlow', 'ef_battle_mark03.png'],
        ['greenRing', 'ef_battle_mark04.png'],
        ['greenGlow', 'ef_battle_mark05.png'],
      ];
      for (const [prop, frame] of markerMap) {
        void this._loadImageCached(`/_battle/api/ui-sprite?frame=${frame}`).then((img) => {
          if (img) this.markerImgs[prop] = img;
        });
      }
    }

    /**
     * Loads 3-layer parallax labyrinth background (`_f` far sky, `_n` near midground, `_g` ground floor).
     */
    async setBackgroundLayers(layers) {
      const version = ++this.backgroundVersion;
      const l = layers || {};
      const [far, near, ground, effects] = await Promise.all([
        this._loadImageCached(l.far || null),
        this._loadImageCached(l.near || null),
        this._loadImageCached(l.ground || null),
        this._loadFieldEffects(l.effect),
      ]);
      if (version !== this.backgroundVersion) return;
      this.bgLayers = { far, near, ground };
      this.fieldEffects = effects;
    }

    async _loadFieldEffects(path) {
      if (!path) return null;
      if (this.fieldEffects?.asset.path === path) return this.fieldEffects;
      const asset = await this.loadSceneAsset(path);
      // Field armatures can contain several MB of keyframes. Keep just the
      // current one alive across waves, not every field visited this session.
      this.sceneAssetCache.delete(path);
      if (!asset) return null;
      const clips = new Map();
      for (const movement of asset.armature.movementNames) {
        const match = /^(all|fix)_([fng])(?:_([bf]))?$/.exec(movement);
        if (!match && movement !== 'all_top') continue;
        const layer = match ? match[2] + (match[3] || 'f') : 'top';
        const instance = new root.MagiaArmatureCore.ArmatureInstance(asset.armature, {
          movement, loop: true, onlyTrackedBones: true,
        });
        clips.set(movement, { instance, layer, tiled: match?.[1] === 'fix' });
      }
      return { asset, clips };
    }

    resetBattlefield() {
      // A wave scroll is local to one battle. Reject pending image loads
      // from a previous scene even when a new scene uses the same field.
      this.backgroundVersion += 1;
      this.bgLayers = { far: null, near: null, ground: null };
      this.fieldEffects = null;
      this.bgScrollX = 0;
      this.bgScrollTween = null;
      this.effectFrame = 0;
      this.lockedTargetPos = null;
      this.connectEligiblePosSet.clear();
      this.connectHoverPos = null;
      this.connectDonorPos = null;
      this.attackView = null;
      this.selectedActorPosSet.clear();
      this.clearAvatars();
    }

    /**
     * Smoothly scrolls the 3-layer labyrinth background horizontally during Wave transitions.
     */
    triggerWaveScroll(distancePx, durationSec) {
      const dist = Number(distancePx) || 420;
      const dur = Math.max(0.18, Number(durationSec) || 0.48);
      this.bgScrollTween = {
        from: this.bgScrollX,
        to: this.bgScrollX + dist,
        elapsed: 0,
        duration: dur,
      };
    }

    /**
     * Loads and parses a character/enemy mini armature from `/_battle/api/mini-armature`,
     * preloading all `.plist` texture sheets. Caches results in memory.
     */
    async loadMiniAsset(miniId, side) {
      const cleanId = String(miniId || '').replace(/\D/g, '');
      const cleanSide = side === 'l' || side === 'enemy' ? 'l' : 'r';
      if (!cleanId) return null;

      const cacheKey = `${cleanId}|${cleanSide}`;
      if (this.assetCache.has(cacheKey)) {
        return this.assetCache.get(cacheKey);
      }

      const promise = (async () => {
        try {
          const url = `/_battle/api/mini-armature?miniId=${encodeURIComponent(cleanId)}&side=${cleanSide}`;
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) return null;
          const json = await res.json();
          if (!json || !json.ok || !json.exportJson) return null;

          const core = root.MagiaArmatureCore;
          if (!core || typeof core.parseExportJsonArmature !== 'function') return null;

          const plistsMap = {};
          const imagesByAtlas = new Map();
          const atlases = Array.isArray(json.atlases) ? json.atlases : [];
          await Promise.all(
            atlases.map(async (atlas, idx) => {
              const atlasKey = atlas.plist || `atlas_${idx}`;
              plistsMap[atlasKey] = atlas.frames || {};
              if (atlas.textureUrl) {
                const img = await loadImage(atlas.textureUrl);
                if (img) imagesByAtlas.set(atlasKey, img);
              }
            })
          );

          if (atlases.length > 0 && imagesByAtlas.size === 0) return null;

          const armature = core.parseExportJsonArmature(json.exportJson, plistsMap);
          return {
            miniId: cleanId,
            side: cleanSide,
            mirrorX: Boolean(json.mirrorX),
            idleLight: this.vfxPlayer.decodeIdleLight?.(json.idleLight),
            armature,
            imagesByAtlas,
            vfxj: json.vfxj || null,
            resolvedStem: json.resolvedStem || '',
          };
        } catch {
          return null;
        }
      })();

      this.assetCache.set(cacheKey, promise);
      return promise;
    }

    /**
     * Loads a Magia / Doppel skill armature (`mini_<id>_{m,d}_{r,l}` or `mini_skip_{m,d}_{r,l}`)
     * from `/_battle/api/skill-armature`. Supports event-only armatures with 0 texture sheets (`mini_skip_*`).
     */
    async loadSkillAsset(miniId, kind, side, skip) {
      const cleanKind = String(kind || 'm').toLowerCase() === 'd' ? 'd' : 'm';
      const cleanSide = side === 'l' || side === 'enemy' ? 'l' : 'r';
      const isSkip = Boolean(skip);
      const cleanId = isSkip ? 'skip' : String(miniId || '').replace(/\D/g, '');
      if (!isSkip && !cleanId) return null;

      const cacheKey = `${cleanId}|${cleanKind}|${cleanSide}|${isSkip ? 1 : 0}`;
      if (this.skillAssetCache.has(cacheKey)) {
        return this.skillAssetCache.get(cacheKey);
      }

      const promise = (async () => {
        try {
          const url = `/_battle/api/skill-armature?miniId=${encodeURIComponent(cleanId)}&kind=${cleanKind}&side=${cleanSide}&skip=${isSkip ? 1 : 0}`;
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) return null;
          const json = await res.json();
          if (!json || !json.ok || !json.exportJson) return null;

          const core = root.MagiaArmatureCore;
          if (!core || typeof core.parseExportJsonArmature !== 'function') return null;

          const plistsMap = {};
          const imagesByAtlas = new Map();
          const atlases = Array.isArray(json.atlases) ? json.atlases : [];
          await Promise.all(
            atlases.map(async (atlas, idx) => {
              const atlasKey = atlas.plist || `atlas_${idx}`;
              plistsMap[atlasKey] = atlas.frames || {};
              if (atlas.textureUrl) {
                const img = await loadImage(atlas.textureUrl);
                if (img) imagesByAtlas.set(atlasKey, img);
              }
            })
          );

          if (atlases.length > 0 && imagesByAtlas.size === 0) return null;

          const armature = core.parseExportJsonArmature(json.exportJson, plistsMap);
          return {
            miniId: cleanId,
            kind: cleanKind,
            side: cleanSide,
            skip: isSkip,
            mirrorX: Boolean(json.mirrorX),
            armature,
            imagesByAtlas,
            vfxj: json.vfxj || null,
            effects: root.BattleSkillEffects && json.effectBanks
              ? new root.BattleSkillEffects(json.effectBanks) : null,
            particles: json.particles || {},
            resolvedStem: json.resolvedStem || '',
            sourcePath: json.sourcePath || '',
          };
        } catch {
          return null;
        }
      })();

      // Decoded texture levels belong to the current party. Bound memory
      // when cycling through many different quests or guest supports.
      if (this.skillAssetCache.size >= 6) this.skillAssetCache.delete(this.skillAssetCache.keys().next().value);
      this.skillAssetCache.set(cacheKey, promise);
      return promise;
    }

    /**
     * Loads a whitelisted scene/common armature (e.g. `package/evolution/web_ef_reality_up.ExportJson`,
     * `package/memoria/web_ef_memoria.ExportJson`, `resource/image_native/scene/gacha_v2/Gacha.ExportJson.gz`,
     * or `package/quest/...`) via `/_battle/api/scene-armature`.
     */
    async loadSceneAsset(relPath) {
      const cleanPath = String(relPath || '').trim();
      if (!cleanPath) return null;
      if (this.sceneAssetCache.has(cleanPath)) {
        return this.sceneAssetCache.get(cleanPath);
      }

      const promise = (async () => {
        try {
          const url = `/_battle/api/scene-armature?path=${encodeURIComponent(cleanPath)}`;
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) return null;
          const json = await res.json();
          if (!json || !json.ok || !json.exportJson) return null;

          const core = root.MagiaArmatureCore;
          if (!core || typeof core.parseExportJsonArmature !== 'function') return null;

          const plistsMap = {};
          const imagesByAtlas = new Map();
          const atlases = Array.isArray(json.atlases) ? json.atlases : [];
          await Promise.all(
            atlases.map(async (atlas, idx) => {
              const atlasKey = atlas.plist || `atlas_${idx}`;
              plistsMap[atlasKey] = atlas.frames || {};
              if (atlas.textureUrl) {
                const img = await loadImage(atlas.textureUrl);
                if (img) imagesByAtlas.set(atlasKey, img);
              }
            })
          );

          const armature = core.parseExportJsonArmature(json.exportJson, plistsMap);
          return {
            path: cleanPath,
            armature,
            imagesByAtlas,
            particles: json.particles || {},
            resolvedStem: json.resolvedStem || '',
            sourcePath: json.sourcePath || '',
          };
        } catch {
          return null;
        }
      })();

      this.sceneAssetCache.set(cleanPath, promise);
      return promise;
    }

    /**
     * Spawns a full-stage skill overlay armature (e.g. Magia/Doppel `action_in` / `action_out` / `name_r`).
     */
    playSkillOverlay(asset, clipName, opts) {
      if (!asset || !asset.armature) return null;
      const core = root.MagiaArmatureCore;
      const o = opts || {};
      const inst = new core.ArmatureInstance(asset.armature, {
        x: Number(o.x) || 0,
        y: Number(o.y) || 0,
        scale: Number(o.scale) || 1.0,
        mirrorX: o.mirrorX !== undefined ? Boolean(o.mirrorX) : Boolean(asset.mirrorX),
        movement: clipName,
        loop: Boolean(o.loop),
        skinOverrides: o.skinOverrides || null,
        onlyTrackedBones: true,
      });
      const overlay = {
        id: `skill_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
        asset,
        instance: inst,
        sourceAvatar: o.sourceAvatar || null,
        zOrder: Number(o.zOrder) || 100,
        useCamera: Boolean(o.useCamera),
        onFrameEvent: typeof o.onFrameEvent === 'function' ? o.onFrameEvent : null,
        onComplete: typeof o.onComplete === 'function' ? o.onComplete : null,
        finished: false,
        stop: () => {
          overlay.finished = true;
        },
      };
      this.skillOverlays.push(overlay);
      this.skillOverlays.sort((a, b) => a.zOrder - b.zOrder);
      return overlay;
    }

    clearSkillOverlays() {
      this.skillOverlays.length = 0;
      this.skillIntro = null;
      this.skillCamera = null;
    }

    beginSkillIntro(asset) {
      this.clearSkillOverlays();
      // Some cuts hide the painted background while native particle layers
      // take over. Keep its own artwork beneath the foreground in those gaps.
      let backdrop = null;
      for (const [name, sprite] of asset.armature.frames) {
        const frame = sprite.frame;
        if (/(?:^|_)bg(?:0?1)?\.png$/i.test(name) && frame.w >= 240 && frame.h >= 128) {
          backdrop = sprite;
          break;
        }
      }
      this.skillIntro = { asset, backdrop };
    }

    setSkillCamera(owner, cmd) {
      if (!owner?.useCamera) return false;
      const bone = cmd.targetExpr || 'camera';
      const pose = owner.instance.evaluatePose();
      const target = pose.boneWorldMats.get(bone);
      if (!target) return false;
      this.skillCamera = { owner, bone };
      // zoomSelf is relative to the previous shot. A new key may interrupt
      // the previous tween, so compose its authored target, not a transient
      // interpolated value dependent on the display frame rate.
      const scale = (this.camera.toScale ?? this.camera.scale) * (cmd.scalePct ?? 100) / 100;
      this.moveCamera(target.tx, target.ty, scale, cmd.durationSec, cmd.easeOff);
      return true;
    }

    _drawSkillBackdrop(ctx) {
      const { asset, backdrop } = this.skillIntro;
      ctx.save();
      ctx.fillStyle = asset.kind === 'd' ? '#fefefe' : '#070513';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      if (backdrop) {
        const f = backdrop.frame;
        const fit = Math.max(STAGE_W / f.w, STAGE_H / f.h);
        this._drawPoseSprites(ctx, { drawList: [{
          sprite: backdrop, alpha: 1,
          world: { a: fit, b: 0, c: 0, d: fit, tx: STAGE_W / 2, ty: -STAGE_H / 2 },
        }] }, asset.imagesByAtlas);
      }
      ctx.restore();
    }

    /**
     * Launches a parabolic glowing Connect energy orb from donor `(fromX, fromY)` to recipient `(toX, toY)`.
     */
    triggerConnectOrb(fromX, fromY, toX, toY, colorHex, durationSec) {
      this.connectOrb = {
        fromX,
        fromY,
        toX,
        toY,
        color: colorHex || '#ffd666',
        elapsed: 0,
        duration: Math.max(0.2, Number(durationSec) || 0.55),
        trail: [],
      };
    }

    /**
     * Registers or updates an SD avatar instance on the 3x3 parallelogram battlefield.
     */
    mountAvatar(avatarId, asset, spec) {
      const core = root.MagiaArmatureCore;
      const key = String(avatarId);
      const side = spec.side === 'enemy' ? 'enemy' : 'player';
      const posList = Array.isArray(spec.posList) && spec.posList.length > 0 ? spec.posList : [spec.pos || 5];

      // Center position across all occupied grid cells (handles multi-part Boss `posBody` cleanly)
      let sumX = 0;
      let sumY = 0;
      for (const p of posList) {
        const gp = core.getGridWorldPos(side, p);
        sumX += gp.worldX;
        sumY += gp.worldY;
      }
      const homeWorldX = sumX / posList.length;
      const homeWorldY = sumY / posList.length;
      // Boss rigs already encode their size. Extra occupied cells affect
      // the anchor and damage targets, never the scale of the skeleton.
      const baseScale = core.FIELD_UNIT_SCALE;

      const instance = new core.ArmatureInstance(asset.armature, {
        x: homeWorldX,
        y: homeWorldY,
        scale: baseScale,
        mirrorX: asset.mirrorX,
        movement: spec.initialClip || 'wait',
        // One atlas contains multiple outfits, projectiles and doppel parts.
        // Unkeyed bones in this movement must not draw their setup sprites.
        onlyTrackedBones: true,
      });

      const entry = {
        id: key,
        uniqueId: Number(spec.uniqueId) || 0,
        side,
        align: Number(spec.align) || 0,
        pos: Number(spec.pos) || 5,
        posList,
        isMultiPart: Boolean(spec.isMultiPart),
        name: spec.name || '',
        cp: Number(spec.cp) || 0,
        asset,
        vfxj: asset.vfxj || null,
        instance,
        homeWorldX,
        homeWorldY,
        worldX: homeWorldX,
        worldY: homeWorldY,
        baseScale,
        zBias: 0,
        visible: true,
        vanished: false,
        silhouette: false,
        dimmed: false,
        dead: Boolean(spec.isDead),
        moveTween: null,
        onClipComplete: null,
        lastPose: null,
      };
      entry.lastPose = instance.evaluatePose();
      this.avatars.set(key, entry);
      return entry;
    }

    getAvatar(avatarId) {
      return this.avatars.get(String(avatarId)) || null;
    }

    removeAvatar(avatarId) {
      this.avatars.delete(String(avatarId));
    }

    clearAvatars() {
      this.avatars.clear();
      this.formationAlpha = 1;
      this.subEffects.length = 0;
      this.clearSkillOverlays();
      this.attackView = null;
      this.connectOrb = null;
      this.vfxPlayer.clear();
      this.resetCamera(0);
      this.shake.active = false;
      this.shake.x = 0;
      this.shake.y = 0;
      this.fade.active = false;
      this.fade.alpha = 0;
      this.frozenField = false;
    }

    /**
     * Plays a movement clip on an avatar (with automatic fallback chain & optional completion callback).
     */
    playClip(avatarId, clipName, opts) {
      const av = this.avatars.get(String(avatarId));
      if (!av) return null;
      const o = opts || {};
      av.onClipComplete = typeof o.onComplete === 'function' ? o.onComplete : null;
      const resolved = av.instance.play(clipName, {
        loop: o.loop,
        reset: o.reset !== false,
        fallbackChain: o.fallbackChain,
      });
      return resolved;
    }

    /**
     * Spawns an ephemeral sub-armature clip (e.g. `playUnit_arm50_h0_efhU`, `playField_ava50_v1_efvU`)
     * using the source avatar's loaded `.ExportJson` & texture sheets.
     */
    spawnSubClip(sourceAvatarId, clipName, worldX, worldY, opts) {
      const av = this.avatars.get(String(sourceAvatarId));
      if (!av || !av.asset || !clipName) return false;
      if (!av.asset.armature.movements.has(clipName)) return false;
      const core = root.MagiaArmatureCore;
      const o = opts || {};
      const inst = new core.ArmatureInstance(av.asset.armature, {
        x: worldX,
        y: worldY,
        scale: o.scale || av.baseScale,
        mirrorX: o.mirrorX !== undefined ? o.mirrorX : av.asset.mirrorX,
        movement: clipName,
        onlyTrackedBones: true,
        loop: false,
      });
      this.subEffects.push({
        id: `sub_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
        sourceAvatar: av,
        asset: av.asset,
        instance: inst,
        zOrder: o.zOrder || 30050,
        finished: false,
      });
      return true;
    }

    /**
     * Smoothly moves or leaps an avatar to `(targetX, targetY)` in world coordinates.
     */
    moveAvatarTo(avatarId, targetX, targetY, durationSec, jumpHeight) {
      const av = this.avatars.get(String(avatarId));
      if (!av) return;
      const dur = Math.max(0.05, Number(durationSec) || 0.25);
      av.moveTween = {
        fromX: av.worldX,
        fromY: av.worldY,
        toX: targetX,
        toY: targetY,
        elapsed: 0,
        duration: dur,
        jumpHeight: Number(jumpHeight) || 0,
      };
    }

    returnAvatarHome(avatarId, jump) {
      const av = this.avatars.get(String(avatarId));
      if (!av) return;
      if (Math.hypot(av.worldX - av.homeWorldX, av.worldY - av.homeWorldY) < 2) {
        av.worldX = av.homeWorldX;
        av.worldY = av.homeWorldY;
        av.moveTween = null;
        return;
      }
      this.moveAvatarTo(avatarId, av.homeWorldX, av.homeWorldY, 0.28, jump ? 140 : 0);
    }

    // ---- Orthogonal LayerShake & LayerField Camera Controls ----

    triggerShake(mode, frames, amplitude) {
      const dur = Math.max(0.05, (Number(frames) || 10) / 60);
      const amp = Math.max(1, Number(amplitude) || 18);
      this.shake.active = true;
      this.shake.elapsed = 0;
      this.shake.duration = dur;
      if (mode === 'shakeIn') {
        this.shake.startAmp = 0;
        this.shake.endAmp = amp;
      } else if (mode === 'shakeOut') {
        this.shake.startAmp = amp;
        this.shake.endAmp = 0;
      } else {
        this.shake.startAmp = amp;
        this.shake.endAmp = amp;
      }
    }

    moveCamera(targetX, targetY, targetScale, durationSec, easeOff) {
      const dur = Math.max(0, Number(durationSec) || 0);
      const scale = Math.max(this.skillCamera ? .25 : .65, Math.min(2.2, Number(targetScale) || 1.0));
      if (dur <= 0.001) {
        this.camera.x = this.camera.toX = targetX;
        this.camera.y = this.camera.toY = targetY;
        this.camera.scale = this.camera.toScale = scale;
        this.camera.duration = 0;
        return;
      }
      this.camera.fromX = this.camera.x;
      this.camera.fromY = this.camera.y;
      this.camera.fromScale = this.camera.scale;
      this.camera.toX = targetX;
      this.camera.toY = targetY;
      this.camera.toScale = scale;
      this.camera.elapsed = 0;
      this.camera.duration = dur;
      this.camera.easeOff = Boolean(easeOff);
    }

    // Attack keyframes express zoom as a percentage of the current shot.
    // Keep the attacking girl or the victims in frame when that changes.
    focusAttack(side, x, y, subjects, actor, duration) {
      this.attackView = { side, x, y, subjects, actor };
      this.moveCamera(x, y, 1.5, duration, false);
    }

    zoomAttack(scalePct, duration, easeOff) {
      const view = this.attackView;
      if (!view) return;
      this.moveCamera(view.x, view.y, 1.5 * scalePct / 100, duration, easeOff);
    }

    isInShot(av) {
      const view = this.attackView;
      return av.visible && !av.vanished && (!view || av === view.actor || (!view.solo && av.side === view.side));
    }

    focusEnemyFormation() {
      const enemies = Array.from(this.avatars.values()).filter((av) => av.side === 'enemy' && !av.dead);
      if (!enemies.length) return;
      const x = enemies.reduce((sum, av) => sum + av.worldX, 0) / enemies.length;
      const y = enemies.reduce((sum, av) => sum + av.worldY, 0) / enemies.length;
      this.moveCamera(x, y + 60, 1.46, 0);
    }

    shiftCamera(dx, dy, durationSec) {
      this.moveCamera(
        this.camera.toX + dx,
        this.camera.toY + dy,
        this.camera.toScale,
        durationSec,
        false
      );
    }

    resetCamera(durationSec, easeOff) {
      this.moveCamera(this.defaultCamX, this.defaultCamY, DEFAULT_CAM_SCALE, durationSec, easeOff);
    }

    triggerFade(r, g, b, direction, frames, maxOpacityPct, hold = false) {
      const dur = Math.max(1 / 60, (frames ?? 15) / 60);
      this.fade.hold = hold;
      const maxA = Math.max(0, Math.min(1, (Number(maxOpacityPct) || 85) / 100));
      this.fade.active = true;
      this.fade.r = r;
      this.fade.g = g;
      this.fade.b = b;
      this.fade.elapsed = 0;
      this.fade.duration = dur;
      if (direction === 'in') {
        this.fade.fromAlpha = maxA;
        this.fade.toAlpha = 0;
      } else {
        // Flash out and decay back automatically so gameplay is never stuck opaque
        this.fade.fromAlpha = 0;
        this.fade.toAlpha = hold ? maxA : maxA * 0.72;
      }
      this.fade.alpha = this.fade.fromAlpha;
    }

    /**
     * Converts world (Y-up) coordinate to current screen canvas (1024x576 top-left) position
     * accounting for active `layerField` camera and `layerShake`.
     */
    worldToScreen(worldX, worldY) {
      const sx = STAGE_W / 2 + (worldX - this.camera.x) * this.camera.scale + this.shake.x;
      const sy = STAGE_H / 2 - (worldY - this.camera.y) * this.camera.scale + this.shake.y;
      return { x: sx, y: sy };
    }

    // Project both the body and its HUD with the active camera. Many minis
    // omit point_bar entirely. Their point_top fallback is 252×0.55px above
    // the feet, whereas the missing point_bar fallback is below the feet.
    getHudPlacement(av) {
      const feet = this.worldToScreen(av.worldX, av.worldY);
      const anchors = av.lastPose?.anchors;
      const anchor = anchors?.point_bar?.found ? anchors.point_bar : anchors?.point_top;
      const height = anchor ? anchor.y - av.worldY : 252 * av.baseScale;
      const offset = (height >= 90 ? height : 252 * av.baseScale) * this.camera.scale;
      return { x: feet.x, y: feet.y, barOffset: offset, scale: this.camera.scale };
    }

    getAvatarScreenPoint(avatarId, anchorName) {
      const av = this.avatars.get(String(avatarId));
      if (!av) return null;
      const pose = av.lastPose || av.instance.evaluatePose();
      const anch = pose && pose.anchors && pose.anchors[anchorName];
      if (anch) {
        return this.worldToScreen(anch.x, anch.y);
      }
      return this.worldToScreen(av.worldX, av.worldY + 60);
    }

    /**
     * Advances all armatures, tweens, camera, shake, fades, and VFX by `dtSec` (from BattleClock).
     */
    update(dtSec) {
      if (!Number.isFinite(dtSec) || dtSec <= 0) return;
      const core = root.MagiaArmatureCore;

      this.effectFrame += dtSec * 60;
      if (this.fieldEffects) {
        for (const clip of this.fieldEffects.clips.values()) clip.instance.advance(dtSec);
      }
      if (this.formationAlpha > 0 && this.formationAlpha < 1) {
        this.formationAlpha = Math.min(1, this.formationAlpha + dtSec / .55);
      }

      // 1. Update LayerShake (0.03s discrete corner cycle matching CommonFrameEvent::shakeNode)
      if (this.shake.active) {
        this.shake.elapsed += dtSec;
        if (this.shake.elapsed >= this.shake.duration) {
          this.shake.active = false;
          this.shake.x = 0;
          this.shake.y = 0;
        } else {
          const p = this.shake.elapsed / this.shake.duration;
          const amp = this.shake.startAmp + (this.shake.endAmp - this.shake.startAmp) * p;
          const stepIdx = Math.floor(this.shake.elapsed / 0.03) % 4;
          if (stepIdx === 0) {
            this.shake.x = -amp;
            this.shake.y = -amp;
          } else if (stepIdx === 1) {
            this.shake.x = amp;
            this.shake.y = amp;
          } else if (stepIdx === 2) {
            this.shake.x = amp;
            this.shake.y = -amp;
          } else {
            this.shake.x = -amp;
            this.shake.y = amp;
          }
        }
      }

      // 2. Update LayerField Camera (`EaseOut 4.0`) & Wave BG Parallax Scroll
      if (this.bgScrollTween) {
        const st = this.bgScrollTween;
        st.elapsed += dtSec;
        const rawP = Math.min(1, st.elapsed / st.duration);
        const p = 1 - Math.pow(1 - rawP, 3);
        this.bgScrollX = st.from + (st.to - st.from) * p;
        if (rawP >= 1) {
          this.bgScrollX = st.to;
          this.bgScrollTween = null;
        }
      }
      if (this.camera.duration > 0) {
        this.camera.elapsed += dtSec;
        const rawT = Math.min(1, this.camera.elapsed / this.camera.duration);
        const t = this.camera.easeOff ? rawT : core.easeOutPower(rawT, 4.0);
        this.camera.x = this.camera.fromX + (this.camera.toX - this.camera.fromX) * t;
        this.camera.y = this.camera.fromY + (this.camera.toY - this.camera.fromY) * t;
        this.camera.scale = this.camera.fromScale + (this.camera.toScale - this.camera.fromScale) * t;
        if (rawT >= 1) {
          this.camera.duration = 0;
        }
      }

      // 3. Update Screen Fade
      if (this.fade.active) {
        this.fade.elapsed += dtSec;
        const t = Math.min(1, this.fade.elapsed / Math.max(0.01, this.fade.duration));
        this.fade.alpha = this.fade.fromAlpha + (this.fade.toAlpha - this.fade.fromAlpha) * t;
        if (t >= 1) {
          if (this.fade.toAlpha > 0.01 && this.fade.hold) {
            this.fade.active = false;
          } else if (this.fade.toAlpha > 0.01) {
            // Auto fade back to clear so whiteOut/blackOut pulses cleanly
            this.fade.fromAlpha = this.fade.alpha;
            this.fade.toAlpha = 0;
            this.fade.elapsed = 0;
            this.fade.duration = Math.max(0.18, this.fade.duration * 0.65);
          } else {
            this.fade.active = false;
            this.fade.alpha = 0;
          }
        }
      }

      // 4. Advance all avatars & emit frame events
      for (const av of this.avatars.values()) {
        if (av.moveTween) {
          const mt = av.moveTween;
          mt.elapsed += dtSec;
          const p = Math.min(1, mt.elapsed / mt.duration);
          const jumpArc = mt.jumpHeight > 0 ? 4 * mt.jumpHeight * p * (1 - p) : 0;
          av.worldX = mt.fromX + (mt.toX - mt.fromX) * p;
          av.worldY = mt.fromY + (mt.toY - mt.fromY) * p + jumpArc;
          if (p >= 1) {
            av.worldX = mt.toX;
            av.worldY = mt.toY;
            av.moveTween = null;
          }
        }
        av.instance.x = av.worldX;
        av.instance.y = av.worldY;
        av.instance.opacity = av.vanished ? 0 : av.dead && av.instance.movementName !== 'dead' ? 0 : av.dimmed ? 0.55 : 1;
        av.instance.tintColor = av.silhouette ? { r: 18, g: 12, b: 26 } : null;

        if (!this.frozenField) {
          av.instance.advance(dtSec, {
            onFrameEvent: (evt, boneName, frameIndex) => {
              this.onFrameEvent(evt, av, boneName, frameIndex);
            },
            onComplete: (movName) => {
              const cb = av.onClipComplete;
              av.onClipComplete = null;
              if (cb) cb(movName, av);
            },
          });
        }
      }

      // 5. Advance ephemeral sub-effects (`playUnit` / `playField`)
      for (let i = this.subEffects.length - 1; i >= 0; i--) {
        const sub = this.subEffects[i];
        sub.instance.advance(dtSec, {
          onFrameEvent: (evt, boneName, frameIndex) => {
            this.onFrameEvent(evt, sub.sourceAvatar, boneName, frameIndex);
          },
          onComplete: () => {
            sub.finished = true;
          },
        });
        if (sub.finished || sub.instance.finished) {
          this.subEffects.splice(i, 1);
        }
      }

      // 5b. Advance full-stage skill overlay armatures
      // A playField event can insert and sort another overlay while we
      // advance. Iterate the original list exactly once per simulation tick.
      for (const ov of this.skillOverlays.slice()) {
        if (ov.finished) continue;
        ov.instance.advance(dtSec, {
          onFrameEvent: (evt, boneName, frameIndex) => {
            if (ov.onFrameEvent) {
              ov.onFrameEvent(evt, ov.sourceAvatar, boneName, frameIndex, ov);
            } else {
              this.onFrameEvent(evt, ov.sourceAvatar, boneName, frameIndex, ov);
            }
          },
          onComplete: (movName) => {
            ov.finished = true;
            const cb = ov.onComplete;
            ov.onComplete = null;
            if (cb) cb(movName, ov);
          },
        });
        if (ov.instance.finished) ov.finished = true;
      }
      if (this.skillOverlays.length) this.skillOverlays = this.skillOverlays.filter((ov) => !ov.finished);
      const follow = this.skillCamera;
      if (follow?.owner.finished) this.skillCamera = null;
      else if (follow) {
        const point = follow.owner.instance.evaluatePose().boneWorldMats.get(follow.bone);
        if (point) {
          this.camera.toX = point.tx;
          this.camera.toY = point.ty;
          if (!this.camera.duration) {
            this.camera.x = point.tx;
            this.camera.y = point.ty;
          }
        }
      }

      // 5c. Advance Connect parabolic orb
      if (this.connectOrb) {
        const orb = this.connectOrb;
        orb.elapsed += dtSec;
        const p = Math.min(1, orb.elapsed / orb.duration);
        const arc = 4 * 125 * p * (1 - p);
        const cx = orb.fromX + (orb.toX - orb.fromX) * p;
        const cy = orb.fromY + (orb.toY - orb.fromY) * p + arc;
        orb.trail.push({ x: cx, y: cy, life: 1 });
        if (orb.trail.length > 14) orb.trail.shift();
        for (const tp of orb.trail) tp.life = Math.max(0, tp.life - dtSec * 3.5);
        if (p >= 1) {
          this.connectOrb = null;
        }
      }

      // 6. Advance procedural VFX particles
      this.vfxPlayer.update(dtSec);
    }

    /**
     * Renders the entire 1024x576 battlefield (ground pads, Z-sorted avatars with rear/front VFX,
     * sub-effects, and screen fade) in a single batched pass.
     */
    render() {
      const ctx = this.ctx;
      const core = root.MagiaArmatureCore;
      if (!ctx || !core) return;

      ctx.clearRect(0, 0, STAGE_W, STAGE_H);

      if (this.skillIntro) {
        this._drawSkillBackdrop(ctx);
        this._drawScreenOverlays(ctx);
        this.framesRendered += 1;
        return;
      }

      // 0. 3-Layer Parallax Labyrinth Background (`_f` sky + `_n` midground + `_g` perspective ground)
      this._drawParallaxBackground(ctx);
      if (this.formationAlpha <= 0) {
        this.framesRendered += 1;
        return;
      }

      ctx.save();
      ctx.globalAlpha = this.formationAlpha;

      // Orthogonal LayerShake -> LayerField transform
      ctx.translate(STAGE_W / 2 + this.shake.x, STAGE_H / 2 + this.shake.y);
      ctx.scale(this.camera.scale, this.camera.scale);
      ctx.translate(-this.camera.x, this.camera.y);

      // 1. Subtle 3x3 parallelogram battlefield magic-circle ground pads
      if (this.showGridPads && this.formationAlpha >= 1) {
        this._drawParallelogramGridPads(ctx, core);
      }

      // 2. World-space rear VFX
      this.vfxPlayer.renderWorldEffects(ctx, 'rear');

      // 3. Collect and Z-sort all visible avatars by exact `30000 + getPriority(x, y) + zBias`
      const renderQueue = [];
      for (const av of this.avatars.values()) {
        if (!this.isInShot(av)) continue;
        if (av.dead && av.instance.movementName !== 'dead') continue;
        const z = 30000 + core.getPriority(av.worldX, av.worldY, STAGE_H) + av.zBias;
        renderQueue.push({ kind: 'avatar', z, av });
      }
      for (const sub of this.subEffects) {
        renderQueue.push({ kind: 'sub', z: sub.zOrder, sub });
      }
      renderQueue.sort((a, b) => a.z - b.z);

      // 4. Draw each avatar with `vfx_rear` -> skeleton sprites -> `vfx_front` interleaving
      for (const item of renderQueue) {
        if (item.kind === 'sub') {
          const pose = item.sub.instance.evaluatePose();
          this._drawPoseSprites(ctx, pose, item.sub.asset.imagesByAtlas);
          continue;
        }
        const av = item.av;
        const pose = av.instance.evaluatePose();
        av.lastPose = pose;

        // Soft ground contact shadow beneath avatar feet (matches Android clean labyrinth look)
        ctx.save();
        ctx.fillStyle = 'rgba(8, 4, 18, 0.42)';
        ctx.beginPath();
        ctx.ellipse(av.worldX, -av.worldY + 4, av.isMultiPart ? 62 : 34, av.isMultiPart ? 18 : 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const rear = pose.anchors.vfx_rear;
        const front = pose.anchors.vfx_front;
        this.vfxPlayer.renderStance?.(ctx, av, false);
        this.vfxPlayer.renderLayer(ctx, av.id, 'rear', rear.x, -rear.y);
        if (this.attackView && av !== this.attackView.actor && !this.attackView.subjects.has(av.uniqueId)) {
          this._drawTintedPose(ctx, pose, av, false);
        } else if (this.connectHoverPos != null && av.side === 'player' && av.pos !== this.connectDonorPos) {
          this._drawTintedPose(ctx, pose, av, av.pos === this.connectHoverPos);
        } else {
          this._drawPoseSprites(ctx, pose, av.asset.imagesByAtlas);
        }
        this.vfxPlayer.renderStance?.(ctx, av, true);
        this.vfxPlayer.renderLayer(ctx, av.id, 'front', front.x, -front.y);
      }

      // 5. World-space front VFX
      this.vfxPlayer.renderWorldEffects(ctx, 'front');

      // 5a. Connect parabolic glowing orb in battlefield space
      if (this.connectOrb) {
        const orb = this.connectOrb;
        const p = Math.min(1, orb.elapsed / orb.duration);
        const arc = 4 * 125 * p * (1 - p);
        const cx = orb.fromX + (orb.toX - orb.fromX) * p;
        const cy = orb.fromY + (orb.toY - orb.fromY) * p + arc;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < orb.trail.length; i++) {
          const tp = orb.trail[i];
          const r = 6 + (i / Math.max(1, orb.trail.length)) * 18;
          ctx.fillStyle = orb.color;
          ctx.globalAlpha = Math.max(0, tp.life * 0.45);
          ctx.beginPath();
          ctx.arc(tp.x, -tp.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        const grad = ctx.createRadialGradient(cx, -cy, 3, cx, -cy, 34);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, orb.color);
        grad.addColorStop(1, 'rgba(255,214,102,0)');
        ctx.globalAlpha = 0.96;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, -cy, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      this._drawFieldEffects(ctx, 'top', 0, 0, STAGE_W, 0);

      // 5b. Camera-space skill overlays (e.g. target-side action_out)
      for (const ov of this.skillOverlays) {
        if (!ov.useCamera) continue;
        this._drawSkillPose(ctx, ov);
      }

      ctx.restore();

      this._drawScreenOverlays(ctx);
      this.framesRendered += 1;
    }

    _drawSkillPose(ctx, overlay) {
      const pose = overlay.instance.evaluatePose();
      const camera = overlay.useCamera ? this.camera : null;
      const images = overlay.asset.imagesByAtlas;
      const effects = overlay.asset.effects;
      // Some skills start with a solid matte behind their rear emitters.
      // Preserve the later _BLACKWHITE flash in its own foreground slot.
      const matte = overlay.events?.size ?
        pose.drawList.findIndex((item) => /^(?:_BG|BG_Black)$/i.test(item.boneName)) : -1;
      if (matte >= 0) this._drawPoseSprites(ctx, { drawList: pose.drawList.slice(0, matte + 1) }, images);
      effects?.draw(ctx, overlay, pose, camera, 'rear');
      this._drawPoseSprites(ctx, matte < 0 ? pose : { drawList: pose.drawList.slice(matte + 1) }, images);
      overlay.asset.effects?.draw(ctx, overlay, pose, camera, 'front');
    }

    _drawScreenOverlays(ctx) {
      // 5c. Full-stage screen-centered skill overlays (Magia/Doppel action_in & name_r/name_l)
      if (this.skillOverlays.some((ov) => !ov.useCamera)) {
        ctx.save();
        ctx.translate(STAGE_W / 2 + this.shake.x, STAGE_H / 2 + this.shake.y);
        for (const ov of this.skillOverlays) {
          if (ov.useCamera) continue;
          this._drawSkillPose(ctx, ov);
        }
        ctx.restore();
      }

      // 6. Full-screen fade overlay (white/black/color)
      if (this.fade.alpha > 0.005) {
        ctx.save();
        ctx.fillStyle = `rgba(${this.fade.r},${this.fade.g},${this.fade.b},${this.fade.alpha.toFixed(3)})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        ctx.restore();
      }

    }

    _drawFieldEffects(ctx, layer, x, y, width, halfView) {
      if (!this.fieldEffects) return;
      const { asset, clips } = this.fieldEffects;
      for (const clip of clips.values()) {
        if (clip.layer !== layer) continue;
        const pose = clip.instance.evaluatePose();
        // "fix" scenery is repeated with its parent tile. "all" timelines
        // animate their own copies of sprites across the entire field.
        const first = clip.tiled ? Math.ceil((-halfView - x) / width - .5) : 0;
        const last = clip.tiled ? Math.floor((halfView - x) / width + .5) : 0;
        for (let tile = first; tile <= last; tile++) {
          ctx.save();
          ctx.translate(x + tile * width, y);
          this._drawPoseSprites(ctx, pose, asset.imagesByAtlas);
          ctx.restore();
        }
      }
    }

    _drawParallaxBackground(ctx) {
      const { far, near, ground } = this.bgLayers;
      if (!far && !near && !ground) return;
      // The 2048-wide strips are already in field units. At 1x a 1024x576
      // viewport sees their middle half, with the floor beginning at y=178.
      const scale = Math.max(.55, this.camera.scale);
      const halfView = STAGE_W / (2 * scale);
      const camX = this.camera.x - this.defaultCamX + this.bgScrollX;
      const camY = this.camera.y - this.defaultCamY;
      const floorY = Math.max(camY - 110, STAGE_H / (2 * scale) - (ground?.naturalHeight || STAGE_H));
      ctx.save();
      ctx.translate(STAGE_W / 2 + this.shake.x, STAGE_H / 2 + this.shake.y);
      ctx.scale(scale, scale);

      const draw = (img, layer, y, rate) => {
        if (!img?.naturalWidth || !img.naturalHeight) return;
        const width = img.naturalWidth;
        const centerX = -camX * rate;
        const first = Math.floor((-halfView - centerX) / width + .5);
        const last = Math.ceil((halfView - centerX) / width - .5);
        this._drawFieldEffects(ctx, layer + 'b', centerX, floorY, width, halfView);
        for (let tile = first; tile <= last; tile++) {
          const x = centerX + (tile - .5) * width;
          ctx.drawImage(img, x, y, width + .5, img.naturalHeight);
        }
        if (layer !== 'n') this._drawFieldEffects(ctx, layer + 'f', centerX,
          layer === 'f' ? floorY + 31 : floorY, width, halfView);
      };

      // A standalone backdrop has no separate floor. Anchor it to the
      // viewport, not to the top half of a three-layer field.
      if (far && !near && !ground) {
        const fit = Math.max(STAGE_W / far.naturalWidth, STAGE_H / far.naturalHeight);
        const w = far.naturalWidth * fit;
        const h = far.naturalHeight * fit;
        ctx.drawImage(far, -w / 2, -h / 2, w, h);
      } else {
        if (far) draw(far, 'f', floorY + 31 - far.naturalHeight, .5);
        if (near) draw(near, 'n', floorY + 51 - near.naturalHeight, 1);
        if (ground) draw(ground, 'g', floorY, 1);
        // Near foreground sprites extend over the top edge of the floor.
        if (near) this._drawFieldEffects(ctx, 'nf', -camX, floorY + 51, near.naturalWidth, halfView);
      }
      ctx.restore();
    }

    _drawGroundMarker(ctx, worldX, worldY, ringImg, glowImg, radius, pulseAmp, rotSpeed, fallbackColor) {
      const pulse = 1.0 + Math.sin(this.effectFrame * 0.12) * pulseAmp;
      const angle = this.effectFrame * rotSpeed;
      ctx.save();
      ctx.translate(worldX, -worldY);
      ctx.scale(1, 0.42);
      if (glowImg && glowImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.72 + Math.sin(this.effectFrame * 0.14) * 0.18;
        const gSize = radius * 1.95 * pulse;
        ctx.drawImage(glowImg, -gSize / 2, -gSize / 2, gSize, gSize);
        ctx.restore();
      }
      if (ringImg && ringImg.naturalWidth > 0) {
        ctx.save();
        ctx.rotate(angle);
        ctx.globalAlpha = 0.96;
        const rSize = radius * 2.15 * pulse;
        ctx.drawImage(ringImg, -rSize / 2, -rSize / 2, rSize, rSize);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, radius * pulse, 0, Math.PI * 2);
        ctx.strokeStyle = fallbackColor;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawParallelogramGridPads(ctx, core) {
      // Official `magicsqbase.png` 3x3 formation circle beneath enemy (mirrored) & player camps
      if (this.magicSqImg && this.magicSqImg.naturalWidth > 0) {
        const camps = [
          { side: 'enemy', center: core.getGridWorldPos('enemy', 5), mirrorX: -1 },
          { side: 'player', center: core.getGridWorldPos('player', 5), mirrorX: 1 },
        ];
        for (const c of camps) {
          if (this.attackView && c.side !== this.attackView.side) continue;
          ctx.save();
          ctx.translate(c.center.worldX, -c.center.worldY);
          ctx.scale(c.mirrorX, 1);
          // The nine stars in the native 536×250 frame already have exactly
          // the grid's 136×55 spacing and 40px row skew.
          ctx.drawImage(this.magicSqImg, -268, -125);
          ctx.restore();
          for (const av of this.avatars.values()) {
            if (av.side !== c.side || av.dead || av.vanished || !av.visible) continue;
            for (const pos of av.posList) {
              const img = this.magicSqCells.get(pos);
              if (!img) continue;
              const gp = core.getGridWorldPos(c.side, pos);
              ctx.save();
              ctx.translate(gp.worldX, -gp.worldY);
              ctx.scale(c.mirrorX, 1);
              ctx.globalAlpha = 0.9;
              ctx.drawImage(img, -80, -28);
              ctx.restore();
            }
          }
        }
      }

      // Enemy locked target: official rotating pink-red reticle (`ef_battle_mark01` + `03`)
      if (this.lockedTargetPos !== null && this.lockedTargetPos >= 1 && this.lockedTargetPos <= 9) {
        const gp = core.getGridWorldPos('enemy', this.lockedTargetPos);
        this._drawGroundMarker(
          ctx,
          gp.worldX,
          gp.worldY,
          this.markerImgs.redRing,
          this.markerImgs.redGlow,
          74,
          0.05,
          0.025,
          'rgba(255, 88, 138, 0.95)'
        );
      }

      // Connect drag eligible living allies: official bright green magic circles (`ef_battle_mark04` + `05`)
      if (this.connectEligiblePosSet && this.connectEligiblePosSet.size > 0) {
        for (const pos of this.connectEligiblePosSet) {
          const gp = core.getGridWorldPos('player', pos);
          const isHover = this.connectHoverPos === pos;
          this._drawGroundMarker(
            ctx,
            gp.worldX,
            gp.worldY,
            this.markerImgs.greenRing,
            this.markerImgs.greenGlow,
            isHover ? 84 : 72,
            isHover ? 0.08 : 0.04,
            isHover ? 0.045 : 0.022,
            'rgba(96, 255, 136, 0.95)'
          );
        }
      } else if (this.selectedActorPosSet && this.selectedActorPosSet.size > 0) {
        // Acting / selected allies: official blue rotating magic circle (`ef_battle_mark00` + `02`)
        for (const pos of this.selectedActorPosSet) {
          const gp = core.getGridWorldPos('player', pos);
          this._drawGroundMarker(
            ctx,
            gp.worldX,
            gp.worldY,
            this.markerImgs.blueRing,
            this.markerImgs.blueGlow,
            56,
            0.035,
            -0.02,
            'rgba(104, 186, 255, 0.92)'
          );
        }
      }

      // Fallback faint grid pads only if `magicsqbase.png` failed to load
      if (!this.magicSqImg) {
        const sides = [
          { side: 'enemy', stroke: 'rgba(255, 140, 168, 0.32)', fill: 'rgba(62, 16, 36, 0.14)' },
          { side: 'player', stroke: 'rgba(136, 212, 255, 0.34)', fill: 'rgba(18, 34, 68, 0.14)' },
        ];
        for (const s of sides) {
          for (let pos = 1; pos <= 9; pos++) {
            const gp = core.getGridWorldPos(s.side, pos);
            ctx.save();
            ctx.translate(gp.worldX, -gp.worldY);
            ctx.beginPath();
            ctx.ellipse(0, 4, 46, 16, 0, 0, Math.PI * 2);
            ctx.fillStyle = s.fill;
            ctx.fill();
            ctx.strokeStyle = s.stroke;
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    drawScenePose(ctx, pose, asset) {
      this._drawPoseSprites(ctx, pose, asset.imagesByAtlas);
    }

    drawFocusedAvatar(canvas, id) {
      const av = this.getAvatar(id);
      if (!av?.lastPose || av.vanished || !av.visible) return;
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.translate(STAGE_W / 2 + this.shake.x, STAGE_H / 2 + this.shake.y);
      ctx.scale(this.camera.scale, this.camera.scale);
      ctx.translate(-this.camera.x, this.camera.y);
      this._drawPoseSprites(ctx, av.lastPose, av.asset.imagesByAtlas);
      ctx.restore();
    }

    _drawTintedPose(ctx, pose, av, highlight) {
      // Tint the assembled figure as one silhouette. Changing limb opacity
      // separately exposes joints and the scenery through the character.
      if (!this._connectLayer) {
        const canvas = document.createElement('canvas');
        canvas.width = STAGE_W;
        canvas.height = STAGE_H;
        this._connectLayer = canvas.getContext('2d');
      }
      const layer = this._connectLayer;
      layer.clearRect(0, 0, STAGE_W, STAGE_H);
      layer.save();
      layer.setTransform(ctx.getTransform());
      this._drawPoseSprites(layer, pose, av.asset.imagesByAtlas);
      layer.restore();
      layer.save();
      layer.globalCompositeOperation = 'source-atop';
      layer.fillStyle = highlight ? 'rgba(217,193,255,0.4)' : 'rgba(0,0,0,0.55)';
      layer.fillRect(0, 0, STAGE_W, STAGE_H);
      layer.restore();
      ctx.save();
      ctx.resetTransform();
      if (highlight) {
        ctx.shadowBlur = 18;
        ctx.shadowColor = '#8b93ff';
      }
      ctx.drawImage(layer.canvas, 0, 0);
      ctx.restore();
    }

    _drawPoseSprites(ctx, pose, imagesByAtlas) {
      for (const item of pose.drawList) {
        if (!item.sprite) continue;
        const img = imagesByAtlas.get(item.sprite.atlasKey);
        if (!img) continue;
        const frame = item.sprite.frame;
        const w = item.world;
        const needsTint =
          item.color && (item.color.r < 250 || item.color.g < 250 || item.color.b < 250);

        ctx.save();
        ctx.globalAlpha *= Math.max(0, Math.min(1, item.alpha));
        ctx.globalCompositeOperation = item.additive ? 'lighter' : 'source-over';
        ctx.transform(w.a, -w.b, -w.c, w.d, w.tx, -w.ty);

        // TexturePacker offsets refer to the untrimmed centre. CocosStudio
        // pivots are on the original canvas, measured up from its lower edge.
        const ox = (frame.offsetX || 0) + (.5 - (item.pivotX ?? .5)) * (frame.sourceW || frame.w);
        const oy = -(frame.offsetY || 0) + ((item.pivotY ?? .5) - .5) * (frame.sourceH || frame.h);
        const srcW = frame.rotated ? frame.h : frame.w;
        const srcH = frame.rotated ? frame.w : frame.h;

        if (needsTint && this._tintCtx && srcW > 0 && srcH > 0) {
          if (this._tintCanvas.width < srcW) this._tintCanvas.width = Math.max(256, srcW);
          if (this._tintCanvas.height < srcH) this._tintCanvas.height = Math.max(256, srcH);
          const tctx = this._tintCtx;
          tctx.clearRect(0, 0, srcW, srcH);
          tctx.globalCompositeOperation = 'source-over';
          tctx.drawImage(img, frame.x, frame.y, srcW, srcH, 0, 0, srcW, srcH);
          tctx.globalCompositeOperation = 'source-atop';
          tctx.fillStyle = `rgb(${item.color.r},${item.color.g},${item.color.b})`;
          tctx.fillRect(0, 0, srcW, srcH);
          tctx.globalCompositeOperation = 'source-over';

          if (frame.rotated) {
            ctx.translate(ox, oy);
            ctx.rotate(-Math.PI / 2);
            ctx.drawImage(this._tintCanvas, 0, 0, srcW, srcH, -srcW / 2, -srcH / 2, srcW, srcH);
          } else {
            ctx.drawImage(this._tintCanvas, 0, 0, srcW, srcH, ox - srcW / 2, oy - srcH / 2, srcW, srcH);
          }
        } else if (frame.rotated) {
          ctx.translate(ox, oy);
          ctx.rotate(-Math.PI / 2);
          ctx.drawImage(img, frame.x, frame.y, frame.h, frame.w, -frame.h / 2, -frame.w / 2, frame.h, frame.w);
        } else {
          ctx.drawImage(img, frame.x, frame.y, frame.w, frame.h, ox - frame.w / 2, oy - frame.h / 2, frame.w, frame.h);
        }
        ctx.restore();
      }
    }
  }

  root.BattleArmatureRenderer = BattleArmatureRenderer;
})(window);
