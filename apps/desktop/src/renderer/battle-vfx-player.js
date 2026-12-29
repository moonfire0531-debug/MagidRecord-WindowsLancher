/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Decoupled `BattleVfxPlayer` interface & default `ProceduralBattleVfxPlayer` (M5.1):
 * - Consumes .vfxj frame events and the native effect textures and cue
 *   timelines supplied by the battle API.
 * - Renders attribute-tinted semantic dual-layer effects at exact `vfx_rear` (behind character)
 *   and `vfx_front` (in front of character) bone anchors, plus world-space named effects and
 *   persistent status loop auras (`ef_loop*`).
 * - Uses native .vfxt luminance masks and colour ramps for queued stances and outfit lights.
 */
(function (root) {
  'use strict';

  // Convert the uncompressed channels once per asset. The SparkGear colour
  // ramps are stored as 128 BGRA texels, with brightness as the lookup key.
  function decodeLoopTextures(source) {
    if (!source?.masks || !source.ramps?.length) return null;
    const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const ramps = source.ramps.map(bytes);
    const color = (ramp, index) => {
      const offset = index * 4;
      return [ramp[offset + 2], ramp[offset + 1], ramp[offset]];
    };
    const sprite = (width, height, ramp, strength) => {
      const data = source.masks[width + 'x' + height];
      if (!data) return null;
      const mask = bytes(data);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const pixels = ctx.createImageData(width, height);
      for (let i = 0; i < mask.length; i++) {
        const value = Math.min(255, Math.round(mask[i] * strength));
        pixels.data.set(color(ramp, value >> 1), i * 4);
        pixels.data[i * 4 + 3] = value;
      }
      ctx.putImageData(pixels, 0, 0);
      return canvas;
    };
    return {
      color: color(ramps[0], 2),
      flare: sprite(128, 32, ramps[0], 1.6),
      glint: sprite(64, 64, ramps[1], 1.5) || sprite(32, 32, ramps[0], 1.5),
      crystal: sprite(128, 128, ramps[1], 2.65),
    };
  }

  function glow(ctx, color, x, y, rx, ry, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(${color},${alpha})`);
    gradient.addColorStop(.42, `rgba(${color},${alpha * .48})`);
    gradient.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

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
      this.stances = {};
      this.common = new Map();
    }

    preloadStances() {
      if (!this.stancesReady) {
        this.stancesReady = fetch('/_battle/api/stance-textures')
          .then((r) => r.json()).then((data) => {
            for (const key of ['connect', 'magia', 'doppel']) this.stances[key] = decodeLoopTextures(data[key]);
            for (const [name, bank] of Object.entries(data.effects || {})) {
              if (!bank || !root.BattleSkillEffects) continue;
              const palette = name === 'ef_battle1004' ? [210, 117, 255] :
                name === 'ef_battle1001' ? [134, 222, 255] :
                name === 'ef_battle1000' ? [255, 181, 200] : [255, 197, 81];
              const images = {};
              for (const [id, level] of Object.entries(bank.textures)) {
                if (/^ef_hit001[789]$/.test(name) && Math.min(level.width, level.height) === 4) {
                  images[id] = root.BattleSkillEffects.radialTexture(level);
                  continue;
                }
                const line = (name === 'ef_battle1003' && id === '9') || (name === 'ef_battle1004' && id === '8');
                const glow = (name === 'ef_battle1003' && id === '8') || (name === 'ef_battle1004' && id === '0');
                images[id] = root.BattleSkillEffects.texture(level, palette, line ? 'shockwave' : glow ? 'light' : 'ui');
              }
              const cues = Object.values(bank.tracks).flat();
              const lastFrame = Math.max(1, ...cues.map(cue => cue.start + cue.life));
              this.common.set(name, {
                images, duration: lastFrame / 60,
                tracks: new Map(cues.map(cue => [cue.name, cue])),
              });
            }
          }).catch(() => { this.stancesReady = null; });
      }
      return this.stancesReady;
    }

    decodeIdleLight(source) {
      return decodeLoopTextures(source);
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

      // A looping outfit light is drawn with the current pose, not replayed
      // as a one-shot generic hit on each return to idle.
      if (avatar?.asset?.idleLight && /^hg01[FR]$/.test(kf)) return;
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
      const resource = cleanName === 'hit' ? 'ef_hit0000' : cleanName;
      const effect = this.common.get(resource);
      const duration = effect ? effect.duration :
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
        resource,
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

    renderStance(ctx, av, front) {
      const clip = av.instance.movementName;
      const stance = clip === 'stance_con' && this.stances[av.queuedStance];
      const idle = av.asset.idleLight;
      const event = front ? 'vfx_hg01F' : 'vfx_hg01R';
      if (!stance?.crystal && !(idle?.flare && av.asset.armature.boneEvents[clip]?.includes(event))) return;

      ctx.save();
      ctx.translate(av.worldX, -av.worldY);
      ctx.globalCompositeOperation = 'lighter';
      const phase = this._clockTime + av.uniqueId * .137;
      if (stance?.crystal) this._drawCharge(ctx, stance, phase, front, av.queuedStance);
      else this._drawIdleLight(ctx, idle, phase, front);
      ctx.restore();
    }

    _drawIdleLight(ctx, idle, phase, front) {
      const pulse = .86 + .14 * Math.cos(phase * 3.5);
      if (!front) {
        glow(ctx, idle.color, 0, -5, 56, 33, pulse * .73);
        glow(ctx, idle.color, 0, -25, 38, 58, .46);
        return;
      }
      glow(ctx, [255, 152, 191], 0, -1, 45, 18, pulse);
      ctx.drawImage(idle.flare, 0, 0, 32, 32, -48, -18, 96, 38);
      for (let i = 0; i < 6; i++) {
        const t = (phase * .72 + i / 6) % 1;
        const x = Math.sin(i * 4.1 + Math.floor(phase * .72 + i / 6) * 2.1) * 37;
        const y = 3 - t * (72 + (i % 3) * 21);
        ctx.globalAlpha = Math.sin(Math.PI * t) * .65;
        if (i % 2 === 0) ctx.drawImage(idle.flare, 0, 0, 32, 32, x - 10, y - 52, 20, 106);
        if (idle.glint) ctx.drawImage(idle.glint, 0, 0, 32, 32, x - 13, y - 13, 26, 26);
      }
    }

    _drawCharge(ctx, effect, phase, front, kind) {
      const dark = kind === 'doppel';
      const color = dark ? effect.color : kind === 'magia' ? [213, 74, 255] : effect.color;
      const pulse = .88 + .12 * Math.sin(phase * 4.6);
      if (!front) {
        ctx.globalCompositeOperation = 'source-over';
        glow(ctx, [23, 9, 70], 0, 2, 93, 51, .92);
        ctx.globalCompositeOperation = 'lighter';
        glow(ctx, color, 0, -10, 68, 37, pulse);
      } else {
        glow(ctx, color, 0, -65, 62, 101, .62 * pulse);
        glow(ctx, [206, 170, 255], 0, -85, 43, 57, .48);
        glow(ctx, color, 0, -4, 54, 22, pulse);
      }
      // Split the rotating shell at the actor's feet so the far side stays
      // behind the pose and the near side covers the boots.
      for (let i = 0; i < 6; i++) {
        const a = phase * 1.5 + i * Math.PI / 3;
        const depth = Math.sin(a);
        if ((depth >= 0) !== front) continue;
        const x = Math.cos(a);
        const h = (dark ? 88 : 101) * (.86 + .14 * Math.sin(i * 4.3 + phase * 2.1));
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = .97;
        ctx.transform(.42 + Math.abs(depth) * .13, 0, -x * .34, 1, x * 42, depth * 15);
        ctx.drawImage(effect.crystal, -64, -h, 128, h);
        if (!dark) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = .46;
          ctx.drawImage(effect.crystal, -64, -h, 128, h);
        }
        ctx.restore();
      }
      if (front && effect.glint) {
        for (let i = 0; i < 10; i++) {
          const t = (phase * .82 + i * .37) % 1;
          const x = Math.cos(i * 1.8 + phase * .8) * 39;
          ctx.globalAlpha = Math.sin(t * Math.PI);
          ctx.drawImage(effect.glint, x - 10, -t * 143 - 10, 20, 20);
        }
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
        const bank = this.common.get(ef.resource);
        if (bank) this._drawCommon(ctx, ef, bank);
        else this._drawEffect(ctx, ef.x, ef.y, ef);
      }
    }

    // Common quest_v2 effects use the world transform from the active
    // field camera. Keep the light and particle paths tied to battle time.
    _drawCommon(ctx, effect, { images, tracks }) {
      const t = Math.min(1, effect.age / effect.duration);
      const frame = effect.age * 60;
      const stamp = (image, x, y, w, h, a) => {
        if (!image || a <= 0) return;
        ctx.globalAlpha = Math.min(1, a);
        ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
      };
      ctx.save();
      ctx.translate(effect.x, effect.y);
      ctx.globalCompositeOperation = 'lighter';
      if (effect.resource === 'ef_hit0000') {
        // Cutout rays and a mirrored quarter flare share a single impact.
        const size = 58 + 80 * Math.sqrt(Math.min(1, frame / 17));
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          stamp(images[3], -size / 2, -size / 2, size, size, 1 - t);
          stamp(images[6], -size * .24, -size * .24, size * .8, size * .8, .75 * (1 - t));
        }
        ctx.restore();
        return;
      }

      if (/^ef_hit001[789]$/.test(effect.resource)) {
        // Barriers add a hexagonal surface. Both reflection directions use
        // the same radial material layout with their respective native banks.
        const hexa = tracks.get('hexa');
        const ring = tracks.get('Ring');
        const inner = tracks.get('IN_Ring');
        const glow = tracks.get('glo_ring_60f');
        const span = (ring?.size || 1.4) * 88;
        const size = span * Math.min(1, (frame + 1) / 5);
        const alpha = .55 * Math.min(1, (1 - t) * 2);
        stamp(images[glow?.texture], 0, 0, size * .78, size * 1.28, alpha);
        if (hexa) {
          const h = span * root.BattleSkillEffects.cueScale(hexa, frame);
          stamp(images[hexa.texture], 0, 0, h * .59, h, root.BattleSkillEffects.cueOpacity(hexa, frame));
        }
        stamp(images[ring?.texture], 0, 0, size * .65, size, alpha * .65);
        stamp(images[inner?.texture], 0, 0, size * .95, size * 1.6, alpha * .55);
        ctx.restore();
        return;
      }

      const up = effect.resource === 'ef_battle1003';
      const down = effect.resource === 'ef_battle1004';
      const boost = up || down;
      const recovery = effect.resource.startsWith('ef_art');
      const cast = effect.resource === 'ef_battle1000' || effect.resource === 'ef_battle1001';
      const fade = Math.min(1, frame / 7) * Math.pow(1 - t, .86);
      const glow = up ? images[8] : images[down ? 0 : 2];
      if (boost) {
        // The two glow tracks have different alpha curves. Their origin
        // is the formation square, below the character's reaction glyphs.
        const opacity = (name) => root.BattleSkillEffects.cueOpacity(tracks.get(name), frame);
        const foot = opacity('glo_ura');
        stamp(glow, 0, 39, 207, 80, foot * .83);
        stamp(glow, 0, 25, 156, 170, opacity('glo_omote') * .62);
        const line = opacity('line_model');
        stamp(images[up ? 9 : 8], 0, 40, 163, 56, line * .9);
        if (up) {
          const light = this.common.get('ef_battle1000')?.images[0];
          stamp(light, 0, 37, 174, 66, line * .7);
          stamp(light, 0, 5, 92, 170, line * .78);
        }
        const glyph = images[up ? 1 : 2];
        const glyphAlpha = opacity('majomoji');
        for (let i = 0; i < 11; i++) {
          const s = (i * .618 + t * 1.6) % 1;
          const angle = i * 2.4 + t;
          const y = down ? s * 102 - 62 : 40 - s * 102;
          const w = 12 + 8 * Math.cos(angle) ** 2;
          stamp(glyph, Math.sin(angle) * 44, y, w, w * 1.1, glyphAlpha * Math.sin(s * Math.PI));
        }
      } else if (recovery) {
        stamp(images[0], 0, -12, 180, 240, fade * .7);
      } else {
        const enemy = effect.resource === 'ef_battle1002';
        const beam = images[effect.resource === 'ef_battle1005' ? 4 : 2];
        if (cast) {
          // Project the two glo tracks onto the body and feet. Their peak
          // overlaps the first reaction, then the 90/100-frame sparks remain.
          const bloom = Math.max(0, Math.min(frame / 13, (60 - frame) / 11, 1));
          const flash = Math.max(0, 1 - Math.abs(frame - 47) / 18);
          stamp(images[0], 0, 29, 260, 106, bloom * .75 + flash * .25);
          stamp(images[0], 0, -25, 208, 302, bloom * .68);
          stamp(images[0], 0, 24, 293, 224, flash);
          if (images[3]) stamp(images[3], 0, 0, 200, 124, bloom);
        } else {
          stamp(images[enemy ? 5 : 0] || glow, 0, 3, 184, 264, fade * .86);
        }
        if (enemy) stamp(images[6], 0, -5, 158, 196, fade);
        else {
          ctx.save();
          if (beam?.width > beam?.height) ctx.rotate(-Math.PI / 2);
          for (let i = 0; i < 13; i++) {
            const p = (i * .618 + t) % 1;
            const width = 5 + 16 * (i % 4) / 3;
            const x = 54 * Math.sin(i * 2.4);
            if (beam?.width > beam?.height) stamp(beam, p * 54, x, 138, width * .75, fade * .66);
            else stamp(beam, x, -p * 70, width, 190, fade);
          }
          ctx.restore();
        }
      }
      const glint = images[up ? 0 : down ? 1 : recovery ? 1 : 0];
      for (let i = 0; i < 17; i++) {
        const p = (i * .383 + t) % 1;
        const w = (i % 3 ? 11 : 29) * Math.sin(Math.PI * p);
        stamp(glint, 63 * Math.cos(i * 2.4), 41 - p * 145, w, w, fade);
      }
      ctx.restore();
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
