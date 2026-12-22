/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Decoupled `BattleVfxPlayer` interface & default `ProceduralBattleVfxPlayer` (M5.1):
 * - Consumes parsed `.vfxj` specs (`spark_gear_data[]`) and frame event names without
 *   reverse-engineering closed-source SPFXCore `.vfxb` binaries.
 * - Renders attribute-tinted semantic dual-layer effects at exact `vfx_rear` (behind character)
 *   and `vfx_front` (in front of character) bone anchors, plus world-space named effects and
 *   persistent status loop auras (`ef_loop*`).
 * - Leaves a clean drop-in seam for any future 2D `.vfxb`/`.vfxt` backend swap.
 */
(function (root) {
  'use strict';

  const ATTR_PALETTE = {
    0: { main: '#d8e0ef', glow: '#98a6c4', core: '#ffffff' }, // VOID
    1: { main: '#ff5c38', glow: '#ff944d', core: '#fff2cc' }, // FIRE
    2: { main: '#38a6ff', glow: '#78d8ff', core: '#e6f9ff' }, // WATER
    3: { main: '#36d66b', glow: '#82f59f', core: '#eaffef' }, // TIMBER
    4: { main: '#ffd24c', glow: '#ffea8a', core: '#ffffff' }, // LIGHT
    5: { main: '#b25cff', glow: '#e09eff', core: '#f9e6ff' }, // DARK
  };

  function getAttrColors(attr) {
    if (typeof attr === 'number' && ATTR_PALETTE[attr]) {
      return ATTR_PALETTE[attr];
    }
    if (typeof attr === 'string') {
      const upper = attr.toUpperCase();
      if (upper === 'FIRE') return ATTR_PALETTE[1];
      if (upper === 'WATER') return ATTR_PALETTE[2];
      if (upper === 'TIMBER') return ATTR_PALETTE[3];
      if (upper === 'LIGHT') return ATTR_PALETTE[4];
      if (upper === 'DARK') return ATTR_PALETTE[5];
    }
    return ATTR_PALETTE[0];
  }

  function classifySemantic(keyframe, vfxjEntry) {
    if (vfxjEntry && vfxjEntry.semantic) return vfxjEntry.semantic;
    const core = root.MagiaArmatureCore;
    if (core && typeof core.classifyVfxSemantic === 'function') {
      return core.classifyVfxSemantic(String(keyframe || ''), []);
    }
    return 'generic';
  }

  function makeSparks(count, speedMin, speedMax, radiusMin, radiusMax) {
    const sparks = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.45;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      sparks.push({
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: radiusMin + Math.random() * (radiusMax - radiusMin),
        phase: Math.random() * Math.PI * 2,
      });
    }
    return sparks;
  }

  /**
   * Base contract for pluggable Battle VFX backends.
   */
  class BattleVfxPlayer {
    playKeyframe(_avatar, _keyframe, _attr) {}
    playNamedVfx(_name, _x, _y, _layer, _attr) {}
    stopVfx(_avatar, _keyframe) {}
    setStatusAura(_avatar, _statusList) {}
    update(_dt) {}
    renderLayer(_ctx, _avatarId, _layer) {}
    renderWorldEffects(_ctx, _layer) {}
    clear() {}
  }

  /**
   * Default semantic Canvas 2D procedural VFX player driven by plain-text `.vfxj` specs.
   */
  class ProceduralBattleVfxPlayer extends BattleVfxPlayer {
    constructor() {
      super();
      this.avatarEffects = new Map(); // avatarId -> Array<VfxInstance>
      this.worldEffects = []; // Array<VfxInstance>
      this.statusAuras = new Map(); // avatarId -> { palette, kinds: string[], phase: number }
      this.triggeredCount = 0;
      this._seq = 1;
      this._clockTime = 0;
    }

    _avatarKey(avatar) {
      if (avatar === null || avatar === undefined) return '';
      if (typeof avatar === 'object') {
        if (avatar.id !== undefined) return String(avatar.id);
        if (avatar.uniqueId !== undefined) return String(avatar.uniqueId);
      }
      return String(avatar);
    }

    _pushAvatarEffect(avatarId, effect) {
      let list = this.avatarEffects.get(avatarId);
      if (!list) {
        list = [];
        this.avatarEffects.set(avatarId, list);
      }
      if (list.length >= 24) list.shift();
      list.push(effect);
    }

    playKeyframe(avatar, keyframe, attr) {
      const avatarId = this._avatarKey(avatar);
      const kf = String(keyframe || '').trim();
      if (!avatarId || !kf) return;

      const vfxjSpec = avatar && typeof avatar === 'object' ? avatar.vfxj : null;
      const core = root.MagiaArmatureCore;
      const entry =
        vfxjSpec && core && typeof core.getVfxEntryForKeyframe === 'function'
          ? core.getVfxEntryForKeyframe(vfxjSpec, kf)
          : null;

      const semantic = classifySemantic(kf, entry);
      const palette = getAttrColors(attr !== undefined ? attr : avatar && avatar.align);
      const side = avatar && avatar.side === 'enemy' ? 'enemy' : 'player';
      const layers = new Set();

      if (entry && Array.isArray(entry.effects) && entry.effects.length > 0) {
        for (const ef of entry.effects) {
          layers.add(ef.layer === 'rear' ? 'rear' : 'front');
        }
      } else {
        layers.add('rear');
        layers.add('front');
      }

      const duration =
        semantic === 'cast' || semantic === 'dead' || semantic === 'appear'
          ? 0.72
          : semantic === 'blast_h' || semantic === 'blast_v' || semantic === 'blast_diag'
            ? 0.52
            : 0.44;

      for (const layer of layers) {
        this._pushAvatarEffect(avatarId, {
          id: this._seq++,
          keyframe: kf,
          semantic,
          layer,
          palette,
          side,
          age: 0,
          duration,
          stopping: false,
          sparks: makeSparks(layer === 'front' ? 10 : 6, 48, 135, 2.2, 4.6),
        });
      }
      this.triggeredCount += 1;
    }

    playNamedVfx(name, x, y, layer, attr) {
      const cleanName = String(name || '').trim();
      if (!cleanName) return;
      const semantic = classifySemantic(cleanName, null);
      const palette = getAttrColors(attr);
      const resolvedLayer = layer === 'rear' ? 'rear' : 'front';
      const duration =
        semantic === 'resurrect' || semantic === 'cast'
          ? 0.75
          : semantic === 'blast_h' || semantic === 'blast_v'
            ? 0.5
            : 0.45;

      if (this.worldEffects.length >= 48) {
        this.worldEffects.shift();
      }
      this.worldEffects.push({
        id: this._seq++,
        keyframe: cleanName,
        semantic,
        layer: resolvedLayer,
        palette,
        x: Number(x) || 0,
        y: Number(y) || 0,
        side: 'player',
        age: 0,
        duration,
        stopping: false,
        sparks: makeSparks(12, 55, 160, 2.2, 5.0),
      });
      this.triggeredCount += 1;
    }

    stopVfx(avatar, keyframe) {
      const avatarId = this._avatarKey(avatar);
      const list = this.avatarEffects.get(avatarId);
      if (!list) return;
      const kf = keyframe ? String(keyframe).trim() : '';
      for (const ef of list) {
        if (!kf || ef.keyframe === kf) {
          ef.stopping = true;
          ef.duration = Math.min(ef.duration, ef.age + 0.14);
        }
      }
    }

    setStatusAura(avatar, statusList) {
      const avatarId = this._avatarKey(avatar);
      if (!avatarId) return;
      const list = Array.isArray(statusList) ? statusList.filter(Boolean) : [];
      if (list.length === 0) {
        this.statusAuras.delete(avatarId);
        return;
      }
      const existing = this.statusAuras.get(avatarId);
      const normalized = list.map((s) => String(s).toUpperCase());
      let palette = { main: '#72d8ff', glow: '#b8f0ff', core: '#ffffff' };
      if (normalized.some((s) => s === 'STUN' || s === 'CHARM' || s === 'RESTRAINT')) {
        palette = { main: '#d56bff', glow: '#f2b8ff', core: '#ffffff' };
      } else if (normalized.some((s) => s === 'POISON' || s === 'CURSE' || s === 'BURN')) {
        palette = { main: '#ff5d8f', glow: '#ffa8c4', core: '#fff0f5' };
      } else if (normalized.some((s) => s === 'PROVOKE')) {
        palette = { main: '#ff4848', glow: '#ff9e78', core: '#fff2cc' };
      } else if (normalized.some((s) => s === 'BARRIER')) {
        palette = { main: '#4ce6ff', glow: '#aef7ff', core: '#ffffff' };
      }
      this.statusAuras.set(avatarId, {
        palette,
        kinds: normalized,
        phase: existing ? existing.phase : Math.random() * Math.PI * 2,
      });
    }

    update(dt) {
      if (!Number.isFinite(dt) || dt <= 0) return;
      this._clockTime += dt;

      for (const [avatarId, list] of this.avatarEffects.entries()) {
        for (let i = list.length - 1; i >= 0; i--) {
          list[i].age += dt;
          if (list[i].age >= list[i].duration) {
            list.splice(i, 1);
          }
        }
        if (list.length === 0) {
          this.avatarEffects.delete(avatarId);
        }
      }

      for (let i = this.worldEffects.length - 1; i >= 0; i--) {
        this.worldEffects[i].age += dt;
        if (this.worldEffects[i].age >= this.worldEffects[i].duration) {
          this.worldEffects.splice(i, 1);
        }
      }

      for (const aura of this.statusAuras.values()) {
        aura.phase += dt * 2.4;
      }
    }

    renderLayer(ctx, avatarId, layer, anchorX, anchorY) {
      const key = String(avatarId);
      const ax = typeof anchorX === 'number' ? anchorX : 0;
      const ay = typeof anchorY === 'number' ? anchorY : 0;

      // 1. Persistent status loop aura (`ef_loop*` dual-layer rear/front orbit)
      const aura = this.statusAuras.get(key);
      if (aura) {
        this._drawStatusAura(ctx, ax, ay, layer, aura);
      }

      // 2. Active keyframe-triggered effects bound to this avatar & layer
      const list = this.avatarEffects.get(key);
      if (!list || list.length === 0) return;
      for (const ef of list) {
        if (ef.layer !== layer) continue;
        this._drawEffect(ctx, ax, ay, ef);
      }
    }

    renderWorldEffects(ctx, layer) {
      if (this.worldEffects.length === 0) return;
      for (const ef of this.worldEffects) {
        if (layer && ef.layer !== layer) continue;
        this._drawEffect(ctx, ef.x, ef.y, ef);
      }
    }

    _drawStatusAura(ctx, cx, cy, layer, aura) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalCompositeOperation = 'lighter';
      const p = aura.phase;
      const rx = 44;
      const ry = 16;

      // Rear draws back half of ellipse (PI..2*PI); front draws front half (0..PI)
      ctx.beginPath();
      if (layer === 'rear') {
        ctx.ellipse(0, 12, rx, ry, 0, Math.PI, Math.PI * 2);
      } else {
        ctx.ellipse(0, 12, rx, ry, 0, 0, Math.PI);
      }
      ctx.strokeStyle = aura.palette.main;
      ctx.lineWidth = layer === 'front' ? 2.6 : 2.0;
      ctx.globalAlpha = layer === 'front' ? 0.65 : 0.42;
      ctx.stroke();

      // Orbiting status motes split by sin(angle) sign for true depth interleaving
      for (let i = 0; i < 4; i++) {
        const ang = p + (i * Math.PI) / 2;
        const sinA = Math.sin(ang);
        const isFront = sinA >= 0;
        if ((layer === 'front') !== isFront) continue;
        const mx = Math.cos(ang) * (rx + 2);
        const my = 12 + sinA * ry - 14 - Math.sin(p * 1.7 + i) * 8;
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = aura.palette.core;
        ctx.beginPath();
        ctx.arc(mx, my, isFront ? 3.2 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawEffect(ctx, cx, cy, ef) {
      const t = Math.max(0, Math.min(1, ef.age / Math.max(0.05, ef.duration)));
      const fade = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      const alpha = Math.max(0, Math.min(1, fade));
      if (alpha <= 0.01) return;

      const pal = ef.palette;
      const dir = ef.side === 'enemy' ? 1 : -1;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalCompositeOperation = 'lighter';

      switch (ef.semantic) {
        case 'blast_h': {
          const sweepW = 70 + 260 * t;
          const beamH = (1 - t * 0.55) * (ef.layer === 'front' ? 28 : 40);
          const grad = ctx.createLinearGradient(-sweepW * 0.5, 0, sweepW * 0.5, 0);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.5, ef.layer === 'front' ? pal.core : pal.main);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = alpha * (ef.layer === 'front' ? 0.9 : 0.6);
          ctx.fillStyle = grad;
          ctx.fillRect(-sweepW * 0.5, -beamH * 0.5, sweepW, beamH);
          // Shockwave ring
          ctx.strokeStyle = pal.glow;
          ctx.lineWidth = 3 * (1 - t * 0.6);
          ctx.beginPath();
          ctx.ellipse(dir * (sweepW * 0.25), 0, 14 + 28 * t, 28 + 34 * t, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'blast_v': {
          const beamH = 90 + 220 * t;
          const beamW = (1 - t * 0.5) * (ef.layer === 'front' ? 30 : 46);
          const grad = ctx.createLinearGradient(0, -beamH * 0.5, 0, beamH * 0.5);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.5, ef.layer === 'front' ? pal.core : pal.main);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = alpha * (ef.layer === 'front' ? 0.9 : 0.58);
          ctx.fillStyle = grad;
          ctx.fillRect(-beamW * 0.5, -beamH * 0.5, beamW, beamH);
          ctx.strokeStyle = pal.glow;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(0, 18, 22 + 46 * t, 10 + 18 * t, 0, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'blast_diag': {
          ctx.rotate(dir * 0.65);
          const len = 80 + 200 * t;
          ctx.globalAlpha = alpha * 0.85;
          ctx.strokeStyle = ef.layer === 'front' ? pal.core : pal.main;
          ctx.lineWidth = (1 - t * 0.5) * 14;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-len * 0.5, 0);
          ctx.lineTo(len * 0.5, 0);
          ctx.stroke();
          break;
        }
        case 'cast': {
          const radius = 34 + 30 * Math.sin(t * Math.PI * 0.75);
          ctx.globalAlpha = alpha * (ef.layer === 'rear' ? 0.8 : 0.65);
          ctx.strokeStyle = pal.main;
          ctx.lineWidth = ef.layer === 'rear' ? 3 : 2;
          ctx.save();
          ctx.scale(1, ef.layer === 'rear' ? 0.42 : 0.85);
          ctx.rotate(t * Math.PI * (ef.layer === 'rear' ? 1.5 : -1.2));
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, Math.PI * 2);
          ctx.stroke();
          // Hexagram inscribed in magic circle
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            const px = Math.cos(a) * radius * 0.85;
            const py = Math.sin(a) * radius * 0.85;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
          break;
        }
        case 'appear':
        case 'resurrect': {
          const h = 110 + 70 * t;
          const w = (1 - t * 0.6) * 44;
          const grad = ctx.createLinearGradient(0, 30, 0, 30 - h);
          grad.addColorStop(0, pal.main);
          grad.addColorStop(0.6, pal.glow);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = alpha * (ef.layer === 'rear' ? 0.65 : 0.85);
          ctx.fillStyle = grad;
          ctx.fillRect(-w * 0.5, 30 - h, w, h);
          this._drawSparks(ctx, ef.sparks, t, alpha, pal, -45);
          break;
        }
        case 'dead': {
          ctx.globalAlpha = alpha * 0.8;
          ctx.strokeStyle = pal.glow;
          ctx.lineWidth = 2.5 * (1 - t);
          ctx.beginPath();
          ctx.arc(0, 0, 16 + 72 * t, 0, Math.PI * 2);
          ctx.stroke();
          this._drawSparks(ctx, ef.sparks, t, alpha, pal, -25);
          break;
        }
        case 'provoke': {
          const r = 24 + 28 * t;
          ctx.globalAlpha = alpha * 0.9;
          ctx.strokeStyle = '#ff4b5c';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-r - 10, 0);
          ctx.lineTo(r + 10, 0);
          ctx.moveTo(0, -r - 10);
          ctx.lineTo(0, r + 10);
          ctx.stroke();
          break;
        }
        case 'hit': {
          const r = 10 + 44 * t;
          const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, r);
          grad.addColorStop(0, pal.core);
          grad.addColorStop(0.5, pal.main);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = alpha * 0.92;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();
          this._drawSparks(ctx, ef.sparks, t, alpha, pal, 0);
          break;
        }
        case 'slash':
        default: {
          // Glowing crescent slash arc + sparks
          const r = 34 + 42 * t;
          const startA = dir < 0 ? -Math.PI * 0.85 : -Math.PI * 0.15;
          const endA = dir < 0 ? Math.PI * 0.35 : Math.PI * 1.05;
          ctx.globalAlpha = alpha * (ef.layer === 'front' ? 0.92 : 0.55);
          ctx.strokeStyle = ef.layer === 'front' ? pal.core : pal.main;
          ctx.lineWidth = (1 - t * 0.65) * (ef.layer === 'front' ? 9 : 14);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(dir * 12, 0, r, startA, endA);
          ctx.stroke();
          this._drawSparks(ctx, ef.sparks, t, alpha * 0.85, pal, 0);
          break;
        }
      }

      ctx.restore();
    }

    _drawSparks(ctx, sparks, t, alpha, pal, liftY) {
      ctx.fillStyle = pal.core;
      for (const sp of sparks) {
        const sx = sp.vx * t * 0.72;
        const sy = sp.vy * t * 0.72 + liftY * t;
        const r = Math.max(0.6, sp.r * (1 - t * 0.7));
        ctx.globalAlpha = alpha * 0.9;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    clear() {
      this.avatarEffects.clear();
      this.worldEffects.length = 0;
      this.statusAuras.clear();
    }
  }

  root.BattleVfxPlayer = BattleVfxPlayer;
  root.ProceduralBattleVfxPlayer = ProceduralBattleVfxPlayer;
})(window);
