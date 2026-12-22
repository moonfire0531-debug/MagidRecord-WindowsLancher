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
  // Slight upward camera framing so bottom row feet & HP bars clear the 176px bottom deck cleanly
  const DEFAULT_CAM_X = 0;
  const DEFAULT_CAM_Y = -22;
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

      // Shared asset cache across waves & duplicate enemies (`miniId|side` -> Promise<LoadedAsset|null>)
      this.assetCache = new Map();
      // Active avatars on the field keyed by avatarId (string)
      this.avatars = new Map();
      // Ephemeral sub-effects spawned by `playUnit` / `playField`
      this.subEffects = [];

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
        x: DEFAULT_CAM_X,
        y: DEFAULT_CAM_Y,
        scale: DEFAULT_CAM_SCALE,
        fromX: DEFAULT_CAM_X,
        fromY: DEFAULT_CAM_Y,
        fromScale: DEFAULT_CAM_SCALE,
        toX: DEFAULT_CAM_X,
        toY: DEFAULT_CAM_Y,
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

          if (imagesByAtlas.size === 0) return null;

          const armature = core.parseExportJsonArmature(json.exportJson, plistsMap);
          return {
            miniId: cleanId,
            side: cleanSide,
            mirrorX: Boolean(json.mirrorX),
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
      const baseScale = spec.isMultiPart
        ? core.FIELD_UNIT_SCALE * Math.min(1.22, 1.0 + (posList.length - 1) * 0.06)
        : core.FIELD_UNIT_SCALE;

      const instance = new core.ArmatureInstance(asset.armature, {
        x: homeWorldX,
        y: homeWorldY,
        scale: baseScale,
        mirrorX: asset.mirrorX,
        movement: spec.initialClip || 'wait',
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
      this.subEffects.length = 0;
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
      const scale = Math.max(0.65, Math.min(2.2, Number(targetScale) || 1.0));
      if (dur <= 0.001) {
        this.camera.x = targetX;
        this.camera.y = targetY;
        this.camera.scale = scale;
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
      this.moveCamera(DEFAULT_CAM_X, DEFAULT_CAM_Y, DEFAULT_CAM_SCALE, durationSec, easeOff);
    }

    triggerFade(r, g, b, direction, frames, maxOpacityPct) {
      const dur = Math.max(0.05, (Number(frames) || 15) / 60);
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
        this.fade.toAlpha = maxA * 0.72;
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

      // 2. Update LayerField Camera (`EaseOut 4.0`)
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
          if (this.fade.toAlpha > 0.01) {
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
      ctx.save();

      // Orthogonal LayerShake -> LayerField transform
      ctx.translate(STAGE_W / 2 + this.shake.x, STAGE_H / 2 + this.shake.y);
      ctx.scale(this.camera.scale, this.camera.scale);
      ctx.translate(-this.camera.x, this.camera.y);

      // 1. Subtle 3x3 parallelogram battlefield magic-circle ground pads
      this._drawParallelogramGridPads(ctx, core);

      // 2. World-space rear VFX
      this.vfxPlayer.renderWorldEffects(ctx, 'rear');

      // 3. Collect and Z-sort all visible avatars by exact `30000 + getPriority(x, y) + zBias`
      const renderQueue = [];
      for (const av of this.avatars.values()) {
        if (!av.visible || av.vanished) continue;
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

        // Ground shadow ellipse beneath avatar feet
        ctx.save();
        ctx.fillStyle = 'rgba(8, 4, 18, 0.42)';
        ctx.beginPath();
        ctx.ellipse(av.worldX, -av.worldY + 4, av.isMultiPart ? 62 : 34, av.isMultiPart ? 18 : 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const rear = pose.anchors.vfx_rear;
        const front = pose.anchors.vfx_front;
        this.vfxPlayer.renderLayer(ctx, av.id, 'rear', rear.x, -rear.y);
        this._drawPoseSprites(ctx, pose, av.asset.imagesByAtlas);
        this.vfxPlayer.renderLayer(ctx, av.id, 'front', front.x, -front.y);
      }

      // 5. World-space front VFX
      this.vfxPlayer.renderWorldEffects(ctx, 'front');

      ctx.restore();

      // 6. Full-screen fade overlay (white/black/color)
      if (this.fade.active && this.fade.alpha > 0.005) {
        ctx.save();
        ctx.fillStyle = `rgba(${this.fade.r},${this.fade.g},${this.fade.b},${this.fade.alpha.toFixed(3)})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        ctx.restore();
      }

      this.framesRendered += 1;
    }

    _drawParallelogramGridPads(ctx, core) {
      const sides = [
        { side: 'enemy', stroke: 'rgba(255, 118, 142, 0.24)', fill: 'rgba(62, 16, 36, 0.22)' },
        { side: 'player', stroke: 'rgba(116, 198, 255, 0.26)', fill: 'rgba(18, 34, 68, 0.22)' },
      ];
      for (const s of sides) {
        for (let pos = 1; pos <= 9; pos++) {
          const gp = core.getGridWorldPos(s.side, pos);
          const isLocked = s.side === 'enemy' && this.lockedTargetPos === pos;
          ctx.save();
          ctx.translate(gp.worldX, -gp.worldY);
          ctx.beginPath();
          ctx.ellipse(0, 4, 46, 17, 0, 0, Math.PI * 2);
          ctx.fillStyle = isLocked ? 'rgba(255, 72, 108, 0.34)' : s.fill;
          ctx.fill();
          ctx.strokeStyle = isLocked ? 'rgba(255, 92, 128, 0.92)' : s.stroke;
          ctx.lineWidth = isLocked ? 2.4 : 1.1;
          ctx.stroke();
          if (isLocked) {
            ctx.beginPath();
            ctx.ellipse(0, 4, 54, 21, 0, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(255, 186, 198, 0.72)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.restore();
        }
      }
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
        ctx.globalAlpha = Math.max(0, Math.min(1, item.alpha));
        ctx.globalCompositeOperation = item.additive ? 'lighter' : 'source-over';
        ctx.transform(w.a, -w.b, -w.c, w.d, w.tx, -w.ty);

        const ox = frame.offsetX || 0;
        const oy = -(frame.offsetY || 0);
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
