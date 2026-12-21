/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Unified Desktop HTML5 Event Map View (M4.3).
 * Consumes window.MagiaEventMapEngine (40 commands / 9 independent SceneLayers / 8 families).
 * - Renders Layers 10/12/13/14/15/16/17/36 into #stageEventMapLayer (z:7 inside #nativeStage)
 * - Renders Layer 37 (1025/1026 EventGetMajoMemoria) into #eventMapTopOverlay (z:26 above #gameFrame)
 * - Resolves assets via /_stage/api/event-map/resolve-assets before loading <img> (0 console 404s)
 */
(function (root) {
  'use strict';

  const STAGE_W = 1024;
  const STAGE_H = 576;

  const STATUS_COLORS = {
    NEW: { fill: '#2c4678', border: '#7cd4ff', text: '#eef8ff' },
    IN_BATTLE: { fill: '#6b2938', border: '#ff8a9e', text: '#fff0f3' },
    FINAL_BATTLE: { fill: '#7a1f4a', border: '#ff66c4', text: '#fff0fa' },
    PLAY: { fill: '#573678', border: '#d8a6ff', text: '#faf0ff' },
    AGAIN: { fill: '#2e5768', border: '#7ee6ff', text: '#ebfbff' },
    CLEAR: { fill: '#285746', border: '#78e8b0', text: '#eafff5' },
    COMPLETE: { fill: '#6b5324', border: '#ffd86b', text: '#fff9e6' },
    DISABLE: { fill: '#353240', border: '#7c788a', text: '#b8b4c4' },
    DISABLE_CLEAR: { fill: '#354542', border: '#7ea69c', text: '#c2dbd4' },
    BROKEN: { fill: '#47252b', border: '#b85c6c', text: '#e8b5be' },
    READY: { fill: '#34415e', border: '#9eb6e8', text: '#e6eeff' },
    HIDE: { fill: 'rgba(30,26,40,0.2)', border: 'rgba(120,115,140,0.2)', text: '#6e6a7c' },
  };

  function statusStyle(status) {
    return STATUS_COLORS[String(status || 'NEW').toUpperCase()] || STATUS_COLORS.NEW;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  class DesktopEventMapView {
    constructor(options) {
      this.layerEl = options.layerEl;
      this.canvas = options.canvas;
      this.topOverlayEl = options.topOverlayEl;
      this.stageBridge = options.stageBridge || null;
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

      this.callbacksByLayer = new Map();
      this.lastCallbacks = null;
      this.assetUrlCache = new Map(); // relPath -> url | null
      this.imageCache = new Map(); // url -> HTMLImageElement | 'loading' | null
      this.pendingResolveSet = new Set();
      this.tickTimer = null;
      this.lastTickAt = 0;

      const api = root.MagiaEventMapEngine;
      if (!api || typeof api.EventMapEngine !== 'function') {
        throw new Error('[DesktopEventMapView] window.MagiaEventMapEngine is not loaded');
      }
      this.api = api;
      this.engine = new api.EventMapEngine({
        onCallback: (cb) => this._dispatchCallback(cb),
        onSideEffect: (ev) => this._handleSideEffect(ev),
      });

      if (this.topOverlayEl) {
        this.topOverlayEl.addEventListener('click', (e) => {
          if (!this.hasOverlayAboveWebView()) return;
          e.preventDefault();
          e.stopPropagation();
          this.engine.handlePointer('end', STAGE_W / 2, STAGE_H / 2);
          this.render();
        });
      }
    }

    _dispatchCallback(cb) {
      const target = this.callbacksByLayer.get(cb.layerId) || this.lastCallbacks;
      if (!target) return;
      if (cb.kind === 'zero_arg') {
        if (typeof target.emitNoArg === 'function') {
          target.emitNoArg('nativeCallback', 0);
        }
      } else if (cb.kind === 'string' || cb.kind === 'json') {
        if (typeof target.emitWithArg === 'function') {
          target.emitWithArg('nativeCallback', cb.payload, 0);
        }
      }
    }

    _handleSideEffect(ev) {
      if (ev && ev.type === 'se' && this.stageBridge && typeof this.stageBridge.playSe === 'function') {
        this.stageBridge.playSe(ev.seId);
      }
    }

    _ensureTickTimer() {
      const needsTick = this.engine.layers.has(16) || this.engine.layers.has(12);
      if (needsTick && !this.tickTimer) {
        this.lastTickAt = Date.now();
        this.tickTimer = root.setInterval(() => {
          const now = Date.now();
          const dt = Math.max(0, Math.min(500, now - this.lastTickAt));
          this.lastTickAt = now;
          const out = this.engine.tick(dt);
          if (out.handled || this.engine.layers.has(16)) {
            this.render();
          }
        }, 50);
      } else if (!needsTick && this.tickTimer) {
        root.clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
    }

    _requestAssets(paths) {
      const toProbe = [];
      for (const p of paths) {
        if (!p || typeof p !== 'string') continue;
        if (this.assetUrlCache.has(p) || this.pendingResolveSet.has(p)) continue;
        this.pendingResolveSet.add(p);
        toProbe.push(p);
      }
      if (toProbe.length === 0) return;

      const url = `/_stage/api/event-map/resolve-assets?paths=${encodeURIComponent(toProbe.join(','))}`;
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          const map = json && json.assets ? json.assets : {};
          for (const p of toProbe) {
            this.pendingResolveSet.delete(p);
            const resolvedUrl = typeof map[p] === 'string' ? map[p] : null;
            this.assetUrlCache.set(p, resolvedUrl);
            if (resolvedUrl) {
              this._loadImage(resolvedUrl);
            }
          }
          this.render();
        })
        .catch(() => {
          for (const p of toProbe) {
            this.pendingResolveSet.delete(p);
            this.assetUrlCache.set(p, null);
          }
        });
    }

    _loadImage(url) {
      if (!url || this.imageCache.has(url)) return;
      this.imageCache.set(url, 'loading');
      const img = new Image();
      img.onload = () => {
        this.imageCache.set(url, img);
        this.render();
      };
      img.onerror = () => {
        this.imageCache.set(url, null);
      };
      img.src = url;
    }

    _getLoadedImage(relPath) {
      if (!relPath) return null;
      const url = this.assetUrlCache.get(relPath);
      if (!url) return null;
      const entry = this.imageCache.get(url);
      if (entry && entry !== 'loading') return entry;
      return null;
    }

    _collectAssetsForSnapshot(snapshot) {
      const needed = [];
      for (const layer of snapshot.activeLayers) {
        if (!layer.visible) continue;
        const st = layer.state;
        if (!st) continue;
        if (layer.layerId === 14 && Array.isArray(st.tiles)) {
          for (const t of st.tiles) if (t.path) needed.push(t.path);
        } else if (layer.layerId === 15 && Array.isArray(st.tiles)) {
          for (const t of st.tiles) if (t.path) needed.push(t.path);
        } else if (layer.layerId === 16 && Array.isArray(st.tiles)) {
          for (const t of st.tiles) if (t.path) needed.push(t.path);
        } else if (layer.layerId === 12 && st.fieldFilename) {
          needed.push(`resource/image_native/bg/web/${st.fieldFilename}`);
        } else if (layer.layerId === 10 && st.part === 2) {
          if (st.logoPath) needed.push(st.logoPath);
          if (st.textPath) needed.push(st.textPath);
        } else if (layer.layerId === 37) {
          if (st.cardImagePath) needed.push(st.cardImagePath);
          if (st.majoImagePath) needed.push(st.majoImagePath);
        }
      }
      if (needed.length > 0) this._requestAssets(needed);
    }

    hasActiveInteractiveLayer() {
      return this.engine.layers.getTopInteractiveLayer() !== null;
    }

    hasOverlayAboveWebView() {
      return this.engine.layers.hasOverlayAboveWebView();
    }

    isLayerActive(layerId) {
      const slot = this.engine.layers.get(layerId);
      return Boolean(slot && slot.visible);
    }

    getSnapshot() {
      return this.engine.getSnapshot();
    }

    getDiagnostics() {
      return this.engine.getSnapshot();
    }

    tick(deltaMs) {
      const out = this.engine.tick(deltaMs);
      this.render();
      return out;
    }

    clearAll() {
      this.engine.clearAll();
      this.callbacksByLayer.clear();
      this.lastCallbacks = null;
      this._ensureTickTimer();
      this.render();
    }

    handleCommand(code, payloadRaw, payloadObj, callbacks) {
      const meta = this.api.EVENT_MAP_COMMAND_META_BY_CODE[code];
      if (!meta) return { handled: false, callbacks: [], sideEffects: [] };
      if (callbacks) {
        this.callbacksByLayer.set(meta.layerId, callbacks);
        this.lastCallbacks = callbacks;
      }
      // Prefer already-parsed object/array unless raw string is needed (e.g. 341 JSON array)
      const payload =
        payloadObj !== undefined && payloadObj !== null
          ? payloadObj
          : typeof payloadRaw === 'string' && payloadRaw.trim()
            ? payloadRaw
            : undefined;
      const out = this.engine.dispatchCommand(code, payload);
      if (meta.kind === 'pop') {
        this.callbacksByLayer.delete(meta.layerId);
      }
      this._ensureTickTimer();
      this.render();
      return out;
    }

    handleTouches(code, touches) {
      if (!this.hasActiveInteractiveLayer()) return false;
      const list = Array.isArray(touches) ? touches : [];
      const pt = list[0] || { clientX: 0, clientY: 0 };
      const x = Number(pt.clientX ?? pt.x ?? 0);
      const y = Number(pt.clientY ?? pt.y ?? 0);
      let phase = null;
      if (code === 5) phase = 'begin';
      else if (code === 6) phase = 'move';
      else if (code === 7) phase = 'end';
      else if (code === 8) phase = 'cancel';
      if (!phase) return false;
      const out = this.engine.handlePointer(phase, x, y);
      this.render();
      return out.handled;
    }

    handleWheel(deltaY, screenX, screenY) {
      if (!this.hasActiveInteractiveLayer()) return false;
      const out = this.engine.handleWheel(deltaY, screenX, screenY);
      if (out.handled) this.render();
      return out.handled;
    }

    render() {
      const snap = this.engine.getSnapshot();
      this._collectAssetsForSnapshot(snap);

      const bottomLayers = snap.activeLayers.filter((l) => l.visible && !l.overlayAboveWebView);
      const overlayLayer = snap.activeLayers.find((l) => l.visible && l.overlayAboveWebView) || null;

      // 1. Render #stageEventMapLayer (z:7 inside #nativeStage)
      if (this.layerEl) {
        this.layerEl.classList.toggle('hidden', bottomLayers.length === 0);
        this.layerEl.dataset.activeLayers = bottomLayers.map((l) => String(l.layerId)).join(',');
      }
      if (this.ctx && bottomLayers.length > 0) {
        const ctx = this.ctx;
        ctx.clearRect(0, 0, STAGE_W, STAGE_H);
        for (const layer of bottomLayers) {
          ctx.save();
          switch (layer.layerId) {
            case 10:
              this._drawAnotherQuest(ctx, layer.state);
              break;
            case 14:
              this._drawSingleRaid(ctx, layer.state);
              break;
            case 15:
              this._drawEventDungeon(ctx, layer.state);
              break;
            case 13:
              this._drawEventBranch(ctx, layer.state);
              break;
            case 16:
              this._drawEventRaid(ctx, layer.state);
              break;
            case 12:
              this._drawStoryPuellaRaid(ctx, layer.state);
              break;
            case 17:
              this._drawPuellaHistoria(ctx, layer.state);
              break;
            case 36:
              this._drawScene0(ctx, layer.state);
              break;
          }
          ctx.restore();
        }
      }

      // 2. Render Layer 37 (#eventMapTopOverlay z:26 above #gameFrame)
      if (this.topOverlayEl) {
        if (!overlayLayer) {
          this.topOverlayEl.classList.add('hidden');
          this.topOverlayEl.innerHTML = '';
          delete this.topOverlayEl.dataset.memoriaId;
        } else {
          this._renderMajoMemoriaOverlay(overlayLayer.state);
        }
      }
    }

    _drawMapTilesOrGrid(ctx, st, bgGradA, bgGradB) {
      const vp = st.viewport;
      const g = ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
      g.addColorStop(0, bgGradA);
      g.addColorStop(1, bgGradB);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      ctx.save();
      ctx.translate(vp.scrollX, vp.scrollY);
      ctx.scale(vp.scale, vp.scale);

      let drewTile = false;
      if (Array.isArray(st.tiles)) {
        for (const tile of st.tiles) {
          const img = this._getLoadedImage(tile.path);
          if (img) {
            ctx.drawImage(img, tile.x, tile.y, st.tileSize, st.tileSize);
            drewTile = true;
          }
        }
      }
      if (!drewTile) {
        ctx.strokeStyle = 'rgba(233, 197, 122, 0.08)';
        ctx.lineWidth = 1;
        const step = 96;
        for (let x = 0; x <= vp.contentWidth; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, vp.contentHeight);
          ctx.stroke();
        }
        for (let y = 0; y <= vp.contentHeight; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(vp.contentWidth, y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawAnotherQuest(ctx, st) {
      const g = ctx.createRadialGradient(512, 288, 40, 512, 288, 560);
      g.addColorStop(0, st.part === 2 ? '#34204b' : '#1f294d');
      g.addColorStop(1, '#100c1c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      if (st.part === 1) {
        const ring = st.chapterRing || [];
        const cx = 512;
        const cy = 288;
        const r = 170;
        ctx.strokeStyle = 'rgba(225, 196, 128, 0.35)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ring.forEach((chapId, idx) => {
          const angle = -Math.PI / 2 + (idx * Math.PI * 2) / Math.max(1, ring.length);
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          const focused = chapId === st.focusId;
          ctx.fillStyle = focused ? '#ffd670' : '#4a5d8a';
          ctx.beginPath();
          ctx.arc(x, y, focused ? 24 : 16, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(chapId), x, y + 4);
        });
      } else {
        const logoImg = this._getLoadedImage(st.logoPath);
        const textImg = this._getLoadedImage(st.textPath);
        if (logoImg) {
          ctx.drawImage(logoImg, 512 - logoImg.width / 2, 120);
        }
        if (textImg) {
          ctx.drawImage(textImg, 512 - textImg.width / 2, 300);
        }
        if (!logoImg && !textImg) {
          ctx.fillStyle = 'rgba(246, 224, 178, 0.85)';
          ctx.font = '600 22px "Microsoft YaHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`外传 第二部 · Logo ${st.logoId} / Text ${st.textId}`, 512, 288);
        }
      }
    }

    _drawSingleRaid(ctx, st) {
      this._drawMapTilesOrGrid(ctx, st, '#1a142d', '#2b1838');
      const vp = st.viewport;

      ctx.save();
      ctx.translate(vp.scrollX, vp.scrollY);
      ctx.scale(vp.scale, vp.scale);

      // MEMORIA 3-layer decorative backdrop
      if (st.isMemoriaMode) {
        const rg = ctx.createRadialGradient(512, 288, 30, 512, 288, 460);
        rg.addColorStop(0, 'rgba(176, 118, 255, 0.25)');
        rg.addColorStop(1, 'rgba(24, 14, 38, 0.1)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, vp.contentWidth, vp.contentHeight);
      }

      // Straight edges
      ctx.strokeStyle = 'rgba(240, 206, 134, 0.72)';
      ctx.lineWidth = 4;
      for (const edge of st.edges || []) {
        ctx.beginPath();
        ctx.moveTo(edge.x1, edge.y1);
        ctx.lineTo(edge.x2, edge.y2);
        ctx.stroke();
      }

      // Points sorted by Z-order
      const sorted = [...(st.points || [])].sort((a, b) => a.zOrder - b.zOrder);
      for (const pt of sorted) {
        if (pt.status === 'HIDE') continue;
        const style = statusStyle(pt.status);
        ctx.fillStyle = style.fill;
        ctx.strokeStyle = style.border;
        ctx.lineWidth = pt.iconType === 'BOSS' || pt.iconType === 'LAST' ? 3.5 : 2.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.iconType === 'BOSS' || pt.iconType === 'LAST' ? 36 : 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = style.text;
        ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`#${pt.pointId}`, pt.x, pt.y - 2);
        ctx.font = '10px sans-serif';
        ctx.fillText(pt.iconType || pt.status, pt.x, pt.y + 13);

        // Task stars
        if (Array.isArray(pt.questClearList) && pt.questClearList.length > 0) {
          pt.questClearList.forEach((qc, i) => {
            const sx = pt.x + (i - (pt.questClearList.length - 1) / 2) * 10;
            ctx.fillStyle = qc === 'CLEAR' || qc === 'COMPLETE' ? '#ffd966' : 'rgba(255,255,255,0.28)';
            ctx.beginPath();
            ctx.arc(sx, pt.y + 38, 3.5, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }
      ctx.restore();

      // Subtle HUD pill
      this._drawMapBadge(ctx, `SingleRaid · ${st.raidType} · ${vp.scalePercent}%`);
    }

    _drawEventDungeon(ctx, st) {
      this._drawMapTilesOrGrid(ctx, st, '#121d2b', '#1b2d3b');
      const vp = st.viewport;

      ctx.save();
      ctx.translate(vp.scrollX, vp.scrollY);
      ctx.scale(vp.scale, vp.scale);

      ctx.strokeStyle = 'rgba(130, 212, 245, 0.55)';
      ctx.lineWidth = 4;
      for (const edge of st.edges || []) {
        ctx.beginPath();
        ctx.moveTo(edge.x1, edge.y1);
        ctx.lineTo(edge.x2, edge.y2);
        ctx.stroke();
      }

      for (const pt of st.points || []) {
        const isCur = pt.isCurrent;
        const isSel = pt.selectable;
        if (isSel) {
          ctx.strokeStyle = 'rgba(125, 255, 198, 0.88)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 38, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = isCur ? '#8a5220' : pt.isCleared ? '#245243' : '#253954';
        ctx.strokeStyle = isCur ? '#ffe082' : isSel ? '#7dffca' : '#85a6cc';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f4f8ff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pt.icon?.type || 'NODE', pt.x, pt.y - 2);
        ctx.font = '10px sans-serif';
        ctx.fillText(isCur ? 'NOW' : `#${pt.pointId}`, pt.x, pt.y + 13);
      }
      ctx.restore();

      this._drawMapBadge(ctx, `EventDungeon · Map ${st.mapId} · 点 #${st.currentPointId ?? '-'}`);
    }

    _drawEventBranch(ctx, st) {
      this._drawMapTilesOrGrid(ctx, st, '#1a1728', '#251c36');
      const vp = st.viewport;

      ctx.save();
      ctx.translate(vp.scrollX, vp.scrollY);
      ctx.scale(vp.scale, vp.scale);

      // 3-layer 4-way orthogonal Manhattan edges (Z=2 outline +8, Z=3 fill +4, Z=4 caps & arrows)
      const strokePolyline = (pts) => {
        if (!pts || pts.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
      };

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Z=2 outer outline (+8px)
      ctx.strokeStyle = '#1b1029';
      ctx.lineWidth = 10;
      for (const edge of st.edges || []) strokePolyline(edge.outlineLayer.points);

      // Z=3 inner fill (+4px)
      ctx.strokeStyle = '#f0c674';
      ctx.lineWidth = 5;
      for (const edge of st.edges || []) strokePolyline(edge.fillLayer.points);

      // Z=4 caps & arrowheads
      ctx.fillStyle = '#ffe599';
      for (const edge of st.edges || []) {
        const cap = edge.capArrowLayer;
        ctx.beginPath();
        ctx.arc(cap.startCap.x, cap.startCap.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(cap.endCap.x, cap.endCap.y);
        ctx.rotate((cap.arrowAngleDeg * Math.PI) / 180);
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(-8, -6);
        ctx.lineTo(-8, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Branch node cards (128x88 matching (64,44) port half-extents)
      for (const pt of st.points || []) {
        if (pt.status === 'HIDE') continue;
        const style = statusStyle(pt.status);
        const w = 128;
        const h = 88;
        const left = pt.x - w / 2;
        const top = pt.y - h / 2;
        roundRectPath(ctx, left, top, w, h, 10);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.lineWidth = st.selectedPointId === pt.pointId ? 3.5 : 2;
        ctx.strokeStyle = st.selectedPointId === pt.pointId ? '#ffffff' : style.border;
        ctx.stroke();

        ctx.fillStyle = style.text;
        ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`Q ${pt.questBattleId}`, pt.x, pt.y - 12);
        ctx.font = '11px sans-serif';
        ctx.fillText(pt.status, pt.x, pt.y + 8);

        if (Array.isArray(pt.missionList) && pt.missionList.length > 0) {
          pt.missionList.forEach((ok, idx) => {
            const sx = pt.x + (idx - (pt.missionList.length - 1) / 2) * 14;
            ctx.fillStyle = ok ? '#ffd85e' : 'rgba(255,255,255,0.22)';
            ctx.beginPath();
            ctx.arc(sx, pt.y + 26, 4, 0, Math.PI * 2);
            ctx.fill();
          });
        }
      }
      ctx.restore();

      this._drawMapBadge(ctx, `EventBranch · Story ${st.mainStoryId}`);
    }

    _drawEventRaid(ctx, st) {
      this._drawMapTilesOrGrid(ctx, st, '#1f1126', '#33152a');
      const vp = st.viewport;

      ctx.save();
      ctx.translate(vp.scrollX, vp.scrollY);
      ctx.scale(vp.scale, vp.scale);

      const pendingSet = new Set(st.pendingEnemyIds || []);
      for (const e of st.enemies || []) {
        const pending = pendingSet.has(e.id);
        ctx.fillStyle = pending ? 'rgba(255, 198, 92, 0.35)' : 'rgba(130, 180, 255, 0.2)';
        ctx.strokeStyle = pending ? '#ffd26b' : '#7ec4ff';
        ctx.lineWidth = pending ? 3.5 : 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(e.name || `Enemy ${e.id}`, e.x, e.y + 4);
      }

      for (const b of st.bosses || []) {
        ctx.fillStyle = b.selected ? 'rgba(255, 92, 138, 0.48)' : 'rgba(196, 46, 88, 0.32)';
        ctx.strokeStyle = b.selected ? '#ffe082' : '#ff6b98';
        ctx.lineWidth = b.selected ? 4 : 3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 58, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff4f8';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.name || `BOSS ${b.id}`, b.x, b.y + 4);
      }
      ctx.restore();

      // 368 typewriter banner (#5B5B5B, 26px, 38px line height, maxWidth 421)
      if (st.messageBanner && st.messageBanner.active) {
        const msg = st.messageBanner.message.slice(0, st.messageBanner.visibleChars);
        const lines = msg.split('\n');
        const boxW = 460;
        const boxH = Math.max(72, lines.length * 38 + 28);
        const bx = (STAGE_W - boxW) / 2;
        const by = 44;
        roundRectPath(ctx, bx, by, boxW, boxH, 12);
        ctx.fillStyle = 'rgba(252, 247, 238, 0.94)';
        ctx.fill();
        ctx.strokeStyle = '#d4b378';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#5B5B5B';
        ctx.font = '600 26px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        lines.forEach((line, idx) => {
          ctx.fillText(line, STAGE_W / 2, by + 40 + idx * 38, 421);
        });
      }

      this._drawMapBadge(ctx, `EventRaid · 杂兵 ${st.enemies.length} / BOSS ${st.bosses.length}`);
    }

    _drawStoryPuellaRaid(ctx, st) {
      const bgImg = st.fieldFilename
        ? this._getLoadedImage(`resource/image_native/bg/web/${st.fieldFilename}`)
        : null;
      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, STAGE_W, STAGE_H);
      } else {
        const g = ctx.createRadialGradient(512, 260, 40, 512, 288, 560);
        g.addColorStop(0, st.isWalpurgis ? '#4d1838' : '#2d1c4d');
        g.addColorStop(1, '#110a1c');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }

      // Boss center marker
      ctx.fillStyle = 'rgba(255, 110, 160, 0.18)';
      ctx.strokeStyle = 'rgba(255, 175, 205, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(st.bossX, st.bossY, 92, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mode=1 hotspots
      for (const h of st.hotspots || []) {
        roundRectPath(ctx, h.rect.x, h.rect.y, h.rect.width, h.rect.height, 14);
        ctx.fillStyle = h.type === 'boss' ? 'rgba(180, 32, 84, 0.42)' : 'rgba(62, 92, 176, 0.42)';
        ctx.fill();
        ctx.strokeStyle = h.type === 'boss' ? '#ff85b3' : '#8ac5ff';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(h.type === 'boss' ? 'BOSS 决战' : '随从讨伐', h.x, h.y + 5);
      }

      this._drawMapBadge(
        ctx,
        `${st.mode === 1 ? (st.isWalpurgis ? 'WalpurgisRaid' : 'PuellaRaid') : 'StoryRaid'} · HP ${st.hp}`
      );
    }

    _drawPuellaHistoria(ctx, st) {
      const g = ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
      g.addColorStop(0, '#18142e');
      g.addColorStop(1, '#2b1b3d');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      // Vessel Soul
      const vs = st.vesselSoul;
      roundRectPath(ctx, vs.rect.x, vs.rect.y, vs.rect.width, vs.rect.height, 18);
      ctx.fillStyle = 'rgba(128, 76, 186, 0.42)';
      ctx.fill();
      ctx.strokeStyle = '#e5bfff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#f8ecff';
      ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('灵魂容器', vs.x, vs.y - 4);
      ctx.font = '11px sans-serif';
      ctx.fillText(`Opened: ${vs.opened}`, vs.x, vs.y + 16);

      // 6 Mirrors
      for (const item of st.items || []) {
        roundRectPath(ctx, item.rect.x, item.rect.y, item.rect.width, item.rect.height, 14);
        ctx.fillStyle = item.state >= 2 ? 'rgba(66, 134, 158, 0.42)' : 'rgba(54, 48, 74, 0.55)';
        ctx.fill();
        ctx.strokeStyle = item.isClear ? '#ffe082' : '#9eb8e8';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`Mirror ${item.id}`, item.x, item.y - 6);
        ctx.font = '10px sans-serif';
        ctx.fillText(item.stateName, item.x, item.y + 14);
      }

      this._drawMapBadge(ctx, `PuellaHistoria · ${st.items.length} Mirrors`);
    }

    _drawScene0(ctx, st) {
      const g = ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
      g.addColorStop(0, '#101522');
      g.addColorStop(1, '#1e1930');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      const film =
        (st.films || []).find(
          (f) => f.id === st.displayFilmId && f.version === st.displayFilmVersion
        ) || (st.films || [])[0];

      // Monitor
      const mon = st.monitorCenter;
      roundRectPath(ctx, mon.x - 160, mon.y - 96, 320, 192, 14);
      ctx.fillStyle = 'rgba(26, 36, 62, 0.85)';
      ctx.fill();
      ctx.strokeStyle = '#8cc8ff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#eef6ff';
      ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Scene0 · Film ${st.displayFilmId} (v${st.displayFilmVersion})`, mon.x, mon.y - 18);
      ctx.font = '15px sans-serif';
      ctx.fillStyle = '#ffd984';
      ctx.fillText(`DAY ${st.focusedDayId ?? '-'} · SEC ${st.focusedSectionId}`, mon.x, mon.y + 16);

      // Horizontal filmstrip
      if (film && Array.isArray(film.dayList)) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(40, st.stripY - 46);
        ctx.lineTo(780, st.stripY - 46);
        ctx.moveTo(40, st.stripY + 46);
        ctx.lineTo(780, st.stripY + 46);
        ctx.stroke();

        film.dayList.forEach((day, idx) => {
          const cx = st.focusAnchorX + idx * st.frameStride - st.stripOffsetX;
          if (cx < -80 || cx > STAGE_W + 80) return;
          const focused = idx === st.focusedDayIndex;
          const style = statusStyle(day.status);
          roundRectPath(ctx, cx - 48, st.stripY - 36, 96, 72, 8);
          ctx.fillStyle = style.fill;
          ctx.fill();
          ctx.strokeStyle = focused ? '#ffe082' : style.border;
          ctx.lineWidth = focused ? 3.5 : 1.5;
          ctx.stroke();
          ctx.fillStyle = style.text;
          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`Day ${day.id}`, cx, st.stripY - 4);
          ctx.font = '10px sans-serif';
          ctx.fillText(day.status, cx, st.stripY + 16);
        });
      }

      // Arrows
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('◀', st.leftArrowCenter.x, st.leftArrowCenter.y + 9);
      ctx.fillText('▶', st.rightArrowCenter.x, st.rightArrowCenter.y + 9);

      // Centered Overview Chart overlay (1023/1024)
      if (st.chartOpen && film) {
        ctx.fillStyle = 'rgba(8, 10, 18, 0.74)';
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
        roundRectPath(ctx, 112, 68, 800, 440, 16);
        ctx.fillStyle = 'rgba(26, 30, 48, 0.96)';
        ctx.fill();
        ctx.strokeStyle = '#d4b378';
        ctx.lineWidth = 2;
        ctx.stroke();

        const ctrl = this.engine.getController(36);
        const positions = ctrl ? ctrl.getChartIconPositions() : [];
        for (const item of positions) {
          const style = statusStyle(item.day.status);
          const selected = st.selectedChartDayId === item.day.id;
          ctx.fillStyle = style.fill;
          ctx.strokeStyle = selected ? '#ffe082' : style.border;
          ctx.lineWidth = selected ? 3 : 1.5;
          ctx.beginPath();
          ctx.arc(item.x, item.y, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`D${item.day.id}`, item.x, item.y + 4);
        }

        if (st.selectedChartDayId != null) {
          const sel = positions.find((p) => p.day.id === st.selectedChartDayId);
          if (sel && sel.day.tooltipLines.length > 0) {
            const bx = Math.min(620, Math.max(140, sel.x - 128));
            const by = Math.max(84, sel.y + 34);
            const bh = sel.day.tooltipLines.length * 21 + 20;
            roundRectPath(ctx, bx, by, 256, bh, 8);
            ctx.fillStyle = 'rgba(18, 22, 34, 0.96)';
            ctx.fill();
            ctx.strokeStyle = '#ffd984';
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.fillStyle = '#f5f0e6';
            ctx.font = '15px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'left';
            sel.day.tooltipLines.forEach((line, i) => {
              ctx.fillText(line, bx + 12, by + 22 + i * 21, 232);
            });
          }
        }
      }

      this._drawMapBadge(ctx, `Scene0 · Film ${st.displayFilmId} · Day ${st.focusedDayId ?? '-'}`);
    }

    _drawMapBadge(ctx, text) {
      ctx.save();
      roundRectPath(ctx, 14, 540, 290, 26, 6);
      ctx.fillStyle = 'rgba(16, 12, 26, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(233, 197, 122, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#f0dec0';
      ctx.font = '12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(text, 24, 557);
      ctx.restore();
    }

    _renderMajoMemoriaOverlay(st) {
      const cardUrl = this.assetUrlCache.get(st.cardImagePath) || null;
      const majoUrl = this.assetUrlCache.get(st.majoImagePath) || null;
      const imgUrl = cardUrl || majoUrl;
      this.topOverlayEl.classList.remove('hidden');
      this.topOverlayEl.dataset.memoriaId = String(st.memoriaId);
      const imgHtml = imgUrl
        ? `<img class="majo-memoria-art" src="${escapeHtml(imgUrl)}" alt="Memoria ${st.memoriaId}" />`
        : `<div class="majo-memoria-fallback"><span>魔女记忆结晶</span><strong>#${st.memoriaId}</strong></div>`;
      this.topOverlayEl.innerHTML =
        '<div class="majo-memoria-stage">' +
        '<div class="majo-memoria-badge">MEMORIA ACQUIRED</div>' +
        imgHtml +
        '<div class="majo-memoria-touch">TOUCH SCREEN</div>' +
        '</div>';
    }
  }

  root.DesktopEventMapView = DesktopEventMapView;
})(window);
