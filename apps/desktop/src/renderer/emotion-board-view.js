/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Desktop Spirit Enhancement (Emotion Board) Interactive Canvas View (M2.4).
 * Strictly implements reverse-engineered T2 specification (`1000–1004` + `5/6/7/8` touch):
 * - 4096x4096 board with 2x2 `web_emotion_map_00.png` tiles & `web_emotion_anime0.plist`/`png` sprite atlas
 * - Dual-end parent resolution (`sourceCellId ?? needOpenedCellId`), `emotionSkill.type` SKILL(8)/ABILITY(9)
 * - In-place edge rendering, `point_on_circle` `scaleY=0.7` pulsing halo, Z-Order layering
 * - Viewport-center-preserving zoom (`1002`), 200ms eased centering (`tapCell`/`1004`/`1003`)
 * - `< 12px` tap vs drag threshold, `r = 60px` board-space circular hit test
 * - LIFO ancestor unlock state machine (`1003`) with Cut-in banners & child ripple glow
 * - Idempotent `1001` teardown (safe under `charaReset`'s double-pop + 500ms reload)
 */
(function (root) {
  'use strict';

  const BOARD_SIZE = 4096;
  const VIEW_W = 1024;
  const VIEW_H = 576;
  const TAP_MAX_DRAG_PX = 12.0;
  const CELL_HIT_RADIUS = 60.0;
  const CENTERING_MS = 200;

  const ICON_PREFIX = {
    1: null,
    2: 'web_emotion_atkup',
    3: 'web_emotion_defup',
    4: 'web_emotion_hpup',
    5: 'web_emotion_acceleup',
    6: 'web_emotion_chargeup',
    7: 'web_emotion_blastup',
    8: 'web_emotion_skill',
    9: 'web_emotion_ability',
  };

  const TYPE_LABELS = {
    1: 'START',
    2: 'ATK',
    3: 'DEF',
    4: 'HP',
    5: 'ACCELE',
    6: 'CHARGE',
    7: 'BLAST',
    8: 'SKILL',
    9: 'ABILITY',
  };

  const TYPE_COLORS = {
    1: '#f6d27a',
    2: '#f27878',
    3: '#6fb8f2',
    4: '#6ee09c',
    5: '#6ad5f5',
    6: '#f6b35e',
    7: '#e876d5',
    8: '#ffd966',
    9: '#c49cff',
  };

  function clamp(v, lo, hi) {
    if (hi < lo) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function resolvePointType(raw) {
    const map = {
      START: 1,
      ATTACK: 2,
      DEFENSE: 3,
      HP: 4,
      DISK_ACCELE: 5,
      DISK_CHARGE: 6,
      DISK_BLAST: 7,
      SKILL: 8,
      ABILITY: 9,
    };
    let t = map[raw.enhancementType] || 1;
    if (raw.emotionSkill?.type === 'SKILL') t = 8;
    else if (raw.emotionSkill?.type === 'ABILITY') t = 9;
    return t;
  }

  function resolveParentId(raw) {
    if (typeof raw.sourceCellId === 'number' && raw.sourceCellId > 0) return raw.sourceCellId;
    if (typeof raw.needOpenedCellId === 'number' && raw.needOpenedCellId > 0) return raw.needOpenedCellId;
    return 0;
  }

  class DesktopEmotionBoardView {
    constructor(options) {
      this.layerEl = options.layerEl;
      this.canvas = options.canvas;
      this.cutinEl = options.cutinEl;
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.mediaRuntime = options.mediaRuntime;

      this.mounted = false;
      this.scale = 1.0;
      this.camX = 0;
      this.camY = 0;
      this.camAnim = null; // { fromX, fromY, toX, toY, startMs, durMs }

      this.nodes = new Map();
      this.openedIds = new Set();
      this.startNode = null;
      this.selectedCellId = null;
      this.callbacks = null;

      // Touch drag state (driven by commands 5/6/7/8)
      this.touchActive = false;
      this.touchBeganX = 0;
      this.touchBeganY = 0;
      this.touchLastX = 0;
      this.touchLastY = 0;

      // Unlock animation state machine (1003)
      this.unlockQueue = [];
      this.animState = 0; // 0=IDLE, 1=CUTIN, 2=BURST
      this.activeUnlockNode = null;
      this.activeBursts = []; // { x, y, color, startMs, durMs }
      this.unlockTimer = null;
      this.unlockCallback = null;

      // Assets (loaded once on first 1000)
      this.assetsLoaded = false;
      this.assetsPromise = null;
      this.bgTileImg = null;
      this.atlasImg = null;
      this.atlasFrames = null;
      this.rafId = null;

      this.diagnostics = {
        mounted: false,
        nodeCount: 0,
        scale: 1.0,
        lastSelectedCellId: null,
        unlockCount: 0,
      };
    }

    _ensureAssets() {
      if (this.assetsPromise) return this.assetsPromise;
      this.assetsPromise = (async () => {
        const loadImg = (url) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = url;
          });

        const [tile, atlasImg, plistRes] = await Promise.all([
          loadImg('/magica/resource/image_native/scene/emotion/web_emotion_map_00.png'),
          loadImg('/magica/resource/image_native/scene/emotion/web_emotion_anime0.png'),
          fetch('/_stage/api/plist?path=resource/image_native/scene/emotion/web_emotion_anime0.plist')
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        this.bgTileImg = tile;
        this.atlasImg = atlasImg;
        this.atlasFrames = plistRes && plistRes.ok ? plistRes.frames : null;
        this.assetsLoaded = true;
      })();
      return this.assetsPromise;
    }

    async handleCommand(code, payload, callbacks) {
      if (callbacks) this.callbacks = callbacks;

      if (code === 1000) {
        await this.push(payload || {}, callbacks);
        return;
      }
      if (code === 1001) {
        this.pop();
        return;
      }
      if (code === 1002) {
        const pct = Number(payload?.scale || 50);
        this.setScalePercent(pct);
        return;
      }
      if (code === 1003) {
        this.aplayEmotion(payload || {}, callbacks);
        return;
      }
      if (code === 1004) {
        this.centerOnStart(false);
      }
    }

    async push(payload, callbacks) {
      this.pop();
      this.mounted = true;
      this.callbacks = callbacks || this.callbacks;
      this.scale = 1.0;

      const pointList = Array.isArray(payload.pointList) ? payload.pointList : [];
      const openedList = Array.isArray(payload.openedPointList) ? payload.openedPointList : [];

      for (const row of openedList) {
        const id = Number(row?.charaEnhancementCellId || 0);
        if (id > 0) this.openedIds.add(id);
      }

      for (const raw of pointList) {
        const cellId = Number(raw?.charaEnhancementCellId || 0);
        if (cellId <= 0) continue;
        const type = resolvePointType(raw);
        const node = {
          cellId,
          parentId: resolveParentId(raw),
          type,
          effectValue: Number(raw.effectValue || 0),
          pointX: Number(raw.pointX || 0),
          pointY: Number(raw.pointY || 0),
          skillName: String(raw.emotionSkill?.name || ''),
          skillInfo: String(raw.emotionSkill?.shortDescription || ''),
          skillIconGroupId: Number(raw.emotionSkill?.groupId || 0),
          status: 0,
        };
        this.nodes.set(cellId, node);
        if (type === 1) this.startNode = node;
      }

      this._recomputeStatuses();
      await this._ensureAssets();
      if (!this.mounted) return;

      this.centerOnStart(true);
      if (this.layerEl) this.layerEl.classList.remove('hidden');

      this.diagnostics.mounted = true;
      this.diagnostics.nodeCount = this.nodes.size;
      this.diagnostics.scale = this.scale;

      this._startLoop();
      // Emit 0-arg nativeCallback() once initial layout is ready (triggers frontend scaleEmotionBoard(50))
      if (callbacks) callbacks.emitNoArg('nativeCallback', 0);
    }

    pop() {
      this.mounted = false;
      this.diagnostics.mounted = false;
      this.diagnostics.nodeCount = 0;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.unlockTimer !== null) {
        clearTimeout(this.unlockTimer);
        this.unlockTimer = null;
      }
      this.nodes.clear();
      this.openedIds.clear();
      this.startNode = null;
      this.selectedCellId = null;
      this.touchActive = false;
      this.camAnim = null;
      this.unlockQueue = [];
      this.animState = 0;
      this.activeUnlockNode = null;
      this.activeBursts = [];
      this.unlockCallback = null;
      if (this.cutinEl) {
        this.cutinEl.innerHTML = '';
        this.cutinEl.classList.add('hidden');
      }
      if (this.layerEl) this.layerEl.classList.add('hidden');
    }

    _recomputeStatuses() {
      for (const node of this.nodes.values()) {
        if (node.type === 1) {
          node.status = 0;
        } else if (this.openedIds.has(node.cellId)) {
          node.status = 3;
        } else {
          const parent = this.nodes.get(node.parentId);
          node.status = parent && (parent.type === 1 || this.openedIds.has(node.parentId)) ? 2 : 1;
        }
      }
    }

    _computeCentering(px, py) {
      const maxX = Math.max(0, BOARD_SIZE * this.scale - VIEW_W);
      const maxY = Math.max(0, BOARD_SIZE * this.scale - VIEW_H);
      return {
        x: clamp(px * this.scale - VIEW_W * 0.5, 0, maxX),
        y: clamp(py * this.scale - VIEW_H * 0.5, 0, maxY),
      };
    }

    _centerOnPoint(px, py, immediate) {
      const target = this._computeCentering(px, py);
      if (immediate) {
        this.camAnim = null;
        this.camX = target.x;
        this.camY = target.y;
      } else {
        this.camAnim = {
          fromX: this.camX,
          fromY: this.camY,
          toX: target.x,
          toY: target.y,
          startMs: performance.now(),
          durMs: CENTERING_MS,
        };
      }
    }

    centerOnStart(immediate) {
      const cx = this.startNode ? this.startNode.pointX : 2048;
      const cy = this.startNode ? this.startNode.pointY : 2048;
      this._centerOnPoint(cx, cy, immediate);
    }

    setScalePercent(scaleInt) {
      if (!this.mounted) return;
      this.camAnim = null;
      const pct = clamp(Number(scaleInt) || 50, 25, 150);
      const oldScale = this.scale;
      const newScale = pct * 0.01;
      const worldCenterX = (this.camX + VIEW_W * 0.5) / oldScale;
      const worldCenterY = (this.camY + VIEW_H * 0.5) / oldScale;
      const maxX = Math.max(0, BOARD_SIZE * newScale - VIEW_W);
      const maxY = Math.max(0, BOARD_SIZE * newScale - VIEW_H);
      this.camX = clamp(worldCenterX * newScale - VIEW_W * 0.5, 0, maxX);
      this.camY = clamp(worldCenterY * newScale - VIEW_H * 0.5, 0, maxY);
      this.scale = newScale;
      this.diagnostics.scale = newScale;
    }

    handleTouches(code, touches) {
      if (!this.mounted || this.animState !== 0) return;
      const pt = Array.isArray(touches) && touches.length > 0 ? touches[0] : null;

      if (code === 8) {
        this.touchActive = false;
        return;
      }
      if (code === 5 && pt) {
        this.camAnim = null;
        this.touchActive = true;
        this.touchBeganX = Number(pt.clientX || 0);
        this.touchBeganY = Number(pt.clientY || 0);
        this.touchLastX = this.touchBeganX;
        this.touchLastY = this.touchBeganY;
        return;
      }
      if (code === 6 && pt && this.touchActive) {
        const x = Number(pt.clientX || 0);
        const y = Number(pt.clientY || 0);
        const dx = x - this.touchLastX;
        const dy = y - this.touchLastY;
        this.touchLastX = x;
        this.touchLastY = y;
        const maxX = Math.max(0, BOARD_SIZE * this.scale - VIEW_W);
        const maxY = Math.max(0, BOARD_SIZE * this.scale - VIEW_H);
        this.camX = clamp(this.camX - dx, 0, maxX);
        this.camY = clamp(this.camY - dy, 0, maxY);
        return;
      }
      if (code === 7 && this.touchActive) {
        this.touchActive = false;
        const endX = pt ? Number(pt.clientX || 0) : this.touchLastX;
        const endY = pt ? Number(pt.clientY || 0) : this.touchLastY;
        const dist = Math.hypot(endX - this.touchBeganX, endY - this.touchBeganY);
        if (dist < TAP_MAX_DRAG_PX) {
          this._tapCell(endX, endY);
        }
      }
    }

    _tapCell(tapX, tapY) {
      const boardX = (tapX + this.camX) / this.scale;
      const boardY = (tapY + this.camY) / this.scale;
      const r2 = CELL_HIT_RADIUS * CELL_HIT_RADIUS;
      let hit = null;
      for (const node of this.nodes.values()) {
        const dx = boardX - node.pointX;
        const dy = boardY - node.pointY;
        if (dx * dx + dy * dy <= r2) {
          hit = node;
        }
      }

      if (!hit) {
        this.selectedCellId = null;
        return;
      }
      this._centerOnPoint(hit.pointX, hit.pointY, false);
      if (hit.type === 1) {
        this.selectedCellId = null;
        return;
      }
      this.selectedCellId = hit.cellId;
      this.diagnostics.lastSelectedCellId = hit.cellId;
      if (this.mediaRuntime) void this.mediaRuntime.playSe(1002);
      if (this.callbacks) {
        this.callbacks.emitWithArg('nativeCallback', { alternativeIdList: [hit.cellId] }, 0);
      }
    }

    // ================= 1003 LIFO Path Unlock Animation =================
    aplayEmotion(payload, callbacks) {
      if (!this.mounted) {
        if (callbacks) callbacks.emitNoArg('nativeCallback', 0);
        return;
      }
      const list = Array.isArray(payload?.aplayList) ? payload.aplayList : [];
      let targetId = 0;
      for (const row of list) {
        const id = Number(row?.charaEnhancementCellId || 0);
        if (id > 0 && this.nodes.has(id)) {
          targetId = id;
          break;
        }
      }
      if (!targetId) {
        if (callbacks) callbacks.emitNoArg('nativeCallback', 0);
        return;
      }

      // Build LIFO stack walking up parentId while status is 1 or 2
      const stack = [];
      const seen = new Set();
      let curId = targetId;
      while (curId && !seen.has(curId)) {
        seen.add(curId);
        stack.push(curId);
        const node = this.nodes.get(curId);
        const parent = node ? this.nodes.get(node.parentId) : null;
        if (parent && (parent.status === 1 || parent.status === 2)) {
          curId = parent.cellId;
        } else {
          break;
        }
      }
      this.unlockQueue = stack.reverse();
      this.unlockCallback = callbacks || this.callbacks;
      this._stepUnlockQueue();
    }

    _stepUnlockQueue() {
      if (!this.mounted) return;
      const nextId = this.unlockQueue.shift();
      if (!nextId) {
        this.animState = 0;
        this.activeUnlockNode = null;
        if (this.cutinEl) this.cutinEl.classList.add('hidden');
        const cb = this.unlockCallback;
        this.unlockCallback = null;
        if (cb) cb.emitNoArg('nativeCallback', 0);
        return;
      }

      const node = this.nodes.get(nextId);
      if (!node) {
        this._stepUnlockQueue();
        return;
      }

      this.animState = 1; // CUTIN
      this.activeUnlockNode = node;
      this.selectedCellId = null;
      this._centerOnPoint(node.pointX, node.pointY, false);
      this._showCutin(node);

      // Show Cut-in briefly, then transition to State 2 (Node Burst + Child Ripple)
      const cutinMs = this.unlockQueue.length > 3 ? 280 : 480;
      this.unlockTimer = setTimeout(() => {
        if (!this.mounted) return;
        if (this.cutinEl) this.cutinEl.classList.add('hidden');
        this.animState = 2; // CELL BURST
        this.openedIds.add(node.cellId);
        node.status = 3;
        this.diagnostics.unlockCount += 1;

        const now = performance.now();
        this.activeBursts.push({ x: node.pointX, y: node.pointY, color: '#ffe484', startMs: now, durMs: 360 });
        for (const child of this.nodes.values()) {
          if (child.parentId === node.cellId && child.status === 1) {
            child.status = 2;
            this.activeBursts.push({ x: child.pointX, y: child.pointY, color: '#8ef5ff', startMs: now, durMs: 360 });
          }
        }
        if (this.mediaRuntime) void this.mediaRuntime.playSe(1104);

        const burstMs = this.unlockQueue.length > 3 ? 220 : 340;
        this.unlockTimer = setTimeout(() => {
          this._stepUnlockQueue();
        }, burstMs);
      }, cutinMs);
    }

    _showCutin(node) {
      if (!this.cutinEl) return;
      if (node.type === 8 || node.type === 9) {
        const iconUrl = `/magica/resource/image_native/art/icon_skill_${String(node.skillIconGroupId).padStart(4, '0')}.png`;
        const desc = node.skillInfo.length > 44 ? node.skillInfo.slice(0, 42) + '…' : node.skillInfo;
        this.cutinEl.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:6px;">
            <img src="${iconUrl}" onerror="this.style.display='none'" style="width:36px;height:36px;" alt="" />
            <strong style="font-size:20px;color:#ffe694;">${node.skillName || TYPE_LABELS[node.type]}</strong>
          </div>
          <div style="font-size:14px;color:#efe5fa;line-height:1.4;">${desc}</div>
        `;
      } else {
        const isPercent = node.type === 5 || node.type === 6 || node.type === 7;
        const val = isPercent ? `${Math.trunc(node.effectValue * 0.1)}%` : `+${node.effectValue}`;
        this.cutinEl.innerHTML = `
          <div style="font-size:15px;color:#d6b9f5;letter-spacing:1px;">精神强化解放</div>
          <div style="font-size:24px;font-weight:700;color:#ffe694;margin-top:4px;">${TYPE_LABELS[node.type]} ${val}</div>
        `;
      }
      this.cutinEl.classList.remove('hidden');
    }

    // ================= Canvas Render Loop =================
    _startLoop() {
      if (this.rafId !== null) return;
      const draw = (now) => {
        if (!this.mounted) {
          this.rafId = null;
          return;
        }
        if (this.camAnim) {
          const t = clamp((now - this.camAnim.startMs) / this.camAnim.durMs, 0, 1);
          const ease = 1 - Math.pow(1 - t, 3);
          this.camX = this.camAnim.fromX + (this.camAnim.toX - this.camAnim.fromX) * ease;
          this.camY = this.camAnim.fromY + (this.camAnim.toY - this.camAnim.fromY) * ease;
          if (t >= 1) this.camAnim = null;
        }
        this._renderFrame(now);
        this.rafId = requestAnimationFrame(draw);
      };
      this.rafId = requestAnimationFrame(draw);
    }

    _drawAtlasFrame(ctx, frameName, cx, cy, drawW, drawH) {
      if (!this.atlasImg || !this.atlasFrames || !this.atlasFrames[frameName]) return false;
      const f = this.atlasFrames[frameName];
      ctx.drawImage(this.atlasImg, f.x, f.y, f.w, f.h, cx - drawW * 0.5, cy - drawH * 0.5, drawW, drawH);
      return true;
    }

    _renderFrame(now) {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.clearRect(0, 0, VIEW_W, VIEW_H);

      ctx.save();
      ctx.translate(-this.camX, -this.camY);
      ctx.scale(this.scale, this.scale);

      // Z=1: 2x2 background tiles (`web_emotion_map_00.png`, 2048x2048 each)
      if (this.bgTileImg) {
        ctx.drawImage(this.bgTileImg, 0, 0, 2048, 2048);
        ctx.drawImage(this.bgTileImg, 2048, 0, 2048, 2048);
        ctx.drawImage(this.bgTileImg, 0, 2048, 2048, 2048);
        ctx.drawImage(this.bgTileImg, 2048, 2048, 2048, 2048);
      } else {
        ctx.fillStyle = '#191128';
        ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);
      }

      // Z=3: Connecting edges (in-place per child->parent, zero sprite leak)
      for (const node of this.nodes.values()) {
        if (node.type === 1 || !node.parentId) continue;
        const parent = this.nodes.get(node.parentId);
        if (!parent) continue;
        const dx = node.pointX - parent.pointX;
        const dy = node.pointY - parent.pointY;
        const len = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const midX = (node.pointX + parent.pointX) * 0.5;
        const midY = (node.pointY + parent.pointY) * 0.5;

        const lineName =
          node.status === 3
            ? 'web_emotion_line_out.png'
            : node.status === 2
              ? 'web_emotion_line_on.png'
              : 'web_emotion_line_gray.png';

        ctx.save();
        ctx.translate(midX, midY);
        ctx.rotate(angle);
        if (!this._drawAtlasFrame(ctx, lineName, 0, 0, len, 18)) {
          ctx.strokeStyle = node.status === 3 ? '#f7d179' : node.status === 2 ? '#6ee8ff' : '#584e68';
          ctx.lineWidth = node.status === 3 ? 10 : 8;
          ctx.beginPath();
          ctx.moveTo(-len * 0.5, 0);
          ctx.lineTo(len * 0.5, 0);
          ctx.stroke();
        }
        ctx.restore();
      }

      const pulse = 0.5 + 0.5 * Math.sin(now / 320);

      // Z=4 & Z=5: Nodes (point_on_circle scaleY=0.7 halo + hex base + icon)
      for (const node of this.nodes.values()) {
        const x = node.pointX;
        const y = node.pointY;

        // Z=4: UNLOCKABLE elliptical pulsing halo (`setScale(1.0, 0.7)` per T2 §2.3)
        if (node.status === 2) {
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(1.0, 0.7);
          ctx.strokeStyle = `rgba(122, 236, 255, ${(0.45 + 0.45 * pulse).toFixed(2)})`;
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.arc(0, 0, 56 + pulse * 10, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Z=5: Base hexagon / start core
        const baseColor =
          node.type === 1
            ? '#ffe082'
            : node.status === 3
              ? '#f4c76a'
              : node.status === 2
                ? '#7be9ff'
                : '#4f4660';
        const fillColor =
          node.type === 1
            ? '#472c6b'
            : node.status === 3
              ? '#3f2857'
              : node.status === 2
                ? '#203b54'
                : '#221c2e';

        drawHexagon(ctx, x, y, node.type === 1 ? 52 : 44, fillColor, baseColor, node.status === 3 ? 5 : 4);

        const prefix = ICON_PREFIX[node.type];
        const suffix = node.status === 1 ? '_gray.png' : '_on.png';
        const drewSprite = prefix ? this._drawAtlasFrame(ctx, `${prefix}${suffix}`, x, y, 56, 56) : false;
        if (!drewSprite) {
          ctx.fillStyle = node.status === 1 ? '#8c809e' : TYPE_COLORS[node.type] || '#fff';
          ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(TYPE_LABELS[node.type] || '?', x, y);
        }
      }

      // Z=6: Selected cursor (`cursor_point`)
      if (this.selectedCellId !== null) {
        const sel = this.nodes.get(this.selectedCellId);
        if (sel) {
          ctx.save();
          ctx.translate(sel.pointX, sel.pointY);
          ctx.rotate((now / 1200) % (Math.PI * 2));
          ctx.strokeStyle = '#ffeb8f';
          ctx.lineWidth = 5;
          ctx.setLineDash([16, 10]);
          ctx.beginPath();
          ctx.arc(0, 0, 58, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Z=7: Unlock bursts
      this.activeBursts = this.activeBursts.filter((b) => now - b.startMs < b.durMs);
      for (const b of this.activeBursts) {
        const p = (now - b.startMs) / b.durMs;
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 10 * (1 - p);
        ctx.beginPath();
        ctx.arc(b.x, b.y, 30 + p * 75, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }

    getDiagnostics() {
      return {
        ...this.diagnostics,
        camX: Math.round(this.camX),
        camY: Math.round(this.camY),
        selectedCellId: this.selectedCellId,
      };
    }
  }

  function drawHexagon(ctx, cx, cy, r, fill, stroke, lineWidth) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (Math.PI / 3) * i - Math.PI / 6;
      const px = cx + r * Math.cos(ang);
      const py = cy + r * Math.sin(ang);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  root.DesktopEmotionBoardView = DesktopEmotionBoardView;
})(window);
