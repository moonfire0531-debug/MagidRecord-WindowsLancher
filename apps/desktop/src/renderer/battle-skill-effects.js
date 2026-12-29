/* SPDX-License-Identifier: GPL-3.0-only */
(function (root) {
  'use strict';

  // Sprite approximation of the mobile effect timelines. Trigger, lifetime,
  // parent bone, textures and colour keys are authored in the effect bundle.
  // Project mesh-based emitters onto billboards in the same camera space.
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const TAU = 2 * Math.PI;

  function colorAt(keys, frame) {
    if (!keys?.length) return [1, 1, 1, 1];
    let a = keys[0];
    for (let i = 1; i < keys.length; i++) {
      const b = keys[i];
      if (frame < b[0]) {
        const t = clamp((frame - a[0]) / Math.max(1, b[0] - a[0]));
        return a.slice(1).map((v, c) => v + t * (b[c + 1] - v));
      }
      a = b;
    }
    return a.slice(1);
  }

  function classify(name, binding) {
    if (/^P_galaxy(_main)?$|_space(_b)?$|^space$/i.test(name)) return 'sky';
    if (/glow_rever|_river$/i.test(name)) return 'river';
    if (/end_base|galaxy_main/i.test(name)) return 'vortex';
    if (/smoke|smeke|dust|煙/i.test(name)) return 'smoke';
    if (/shock_aura|_thunder_sphere/i.test(name)) return 'shock';
    if (/meteo|fire_aura|_sippo/i.test(name)) return 'meteor';
    if (/explosion|impact_glow|burst|爆発|_in_flash/i.test(name)) return 'burst';
    if (/beem|beam|laser|光線/i.test(name)) return 'beam';
    if (/white_flash|^P_white$|flash_all/i.test(name)) return 'wash';
    if (/white|black|inBG|_bg$|^bg|mask|dummy/i.test(name)) return '';
    if (/rock|iwa|debris|end_par/i.test(name)) return 'debris';
    if (/star|kirakira|spark|hibana|particle|_par\b|_par_|キラ/i.test(name)) return 'spark';
    if (/sonic|speedline/i.test(name) && /rear/i.test(binding.parentBone)) return 'rush';
    if (/end_sonic|edge_sonic/i.test(name)) return 'shockwave';
    if (/sonic|ring|spin|wave|リング/i.test(name)) return 'ring';
    if (/flare|flear|_flr|aura|glow|flash|shine|light|hit|core|光/i.test(name)) return 'light';
    return '';
  }

  function fieldScale(camera, kind, scale) {
    // The anchor includes the miniature's 0.55 scale. Screen-size impacts
    // are already expressed in field units and need only the camera zoom.
    if (camera && ['burst', 'vortex', 'smoke', 'beam', 'debris', 'spark', 'river'].includes(kind)) return 1;
    return Math.max(.45, Math.min(2, scale));
  }

  function canvasTexture(level, rgb, kind, mirror) {
    const canvas = document.createElement('canvas');
    canvas.width = level.width;
    canvas.height = level.height;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(level.width, level.height);
    const bytes = atob(level.pixels);
    if (level.format === 'mask') {
      for (let i = 0, p = 0; i < bytes.length; i++, p += 4) {
        image.data[p] = rgb[0];
        image.data[p + 1] = rgb[1];
        image.data[p + 2] = rgb[2];
        image.data[p + 3] = bytes.charCodeAt(i);
      }
    } else {
      for (let i = 0; i < bytes.length; i++) image.data[i] = bytes.charCodeAt(i);
    }
    if (kind === 'river') {
      // The river uses additive stardust. Most texels have very low
      // luminance, meant to accumulate over repeated emissions.
      for (let i = 0; i < image.data.length; i += 4) {
        const a = image.data[i + 3] / 255;
        const light = Math.sqrt(a * image.data[i + 2] / 255);
        image.data[i] = light * 170;
        image.data[i + 1] = light * 295;
        image.data[i + 2] = light * 520;
        image.data[i + 3] = 255;
      }
    }
    // A thin strip of impact rays wraps around an expanding spherical
    // surface. Unroll it into a disc once, not once per displayed frame.
    if (kind === 'shockwave') {
      const w = level.width, h = level.height;
      const source = image.data.slice();
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dx = 2 * (x + .5) / w - 1, dy = 2 * (y + .5) / h - 1;
          const radius = Math.hypot(dx, dy);
          const i = (y * w + x) * 4;
          const u = Math.floor((Math.atan2(dy, dx) / TAU + .5) * 4 * w) % w;
          const v = Math.floor(clamp((radius - .68) * 3.125) * (h - 1));
          const from = 4 * (v * w + u);
          image.data[i] = source[from];
          image.data[i + 1] = source[from + 1];
          image.data[i + 2] = source[from + 2];
          image.data[i + 3] = source[from + 3] * clamp((1 - radius) * 28);
        }
      }
    }
    // Mesh edges carry the falloff in native materials. Feather the
    // billboard edges when using a solid mesh texture in Canvas.
    if (!mirror && ['river', 'smoke', 'burst', 'light', 'vortex', 'beam', 'meteor', 'rush', 'ring', 'shock'].includes(kind)) {
      for (let y = 0; y < level.height; y++) {
        const dy = (y + .5) * 2 / level.height - 1;
        for (let x = 0; x < level.width; x++) {
          const dx = (x + .5) * 2 / level.width - 1;
          const at = (y * level.width + x) * 4;
          const r2 = dx * dx + dy * dy;
          image.data[at + 3] *= kind === 'rush' ? .5 * Math.pow(clamp(1 - dy * dy), 4)
            : clamp((1 - r2) * (kind === 'burst' ? 1 : 3));
          if (level.format === 'rgba' && kind === 'smoke') {
            image.data[at + 1] *= .56;
            image.data[at + 2] *= .21;
          }
        }
      }
    }
    ctx.putImageData(image, 0, 0);
    if (!mirror) return canvas;
    // Mirrored U/V addressing turns a quarter of a flare into a full image.
    const full = document.createElement('canvas');
    full.width = canvas.width * 2;
    full.height = canvas.height * 2;
    const dst = full.getContext('2d');
    for (const x of [1, -1]) {
      for (const y of [1, -1]) {
        dst.setTransform(x, 0, 0, y, canvas.width, canvas.height);
        dst.drawImage(canvas, -canvas.width, -canvas.height);
      }
    }
    return full;
  }

  class BattleSkillEffects {
    static texture(level, rgb, kind = 'ui') {
      return level && canvasTexture(level, rgb || [255, 255, 255], kind, false);
    }

    // The shield materials store the radial profile as a four-pixel-wide
    // strip. Project it from the rim to the centre once per texture.
    static radialTexture(level) {
      if (!level || level.format !== 'rgba') return null;
      const { width, height } = level;
      const size = Math.max(width, height);
      const bytes = atob(level.pixels);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const r = Math.hypot(2 * x + 1 - size, 2 * y + 1 - size) / size;
          if (r > 1) continue;
          const sample = Math.round((1 - r) * (size - 1));
          const index = width > height ? (height >> 1) * width + sample : sample * width + (width >> 1);
          const dst = (y * size + x) * 4;
          for (let c = 0; c < 4; c++) image.data[dst + c] = bytes.charCodeAt(index * 4 + c);
        }
      }
      ctx.putImageData(image, 0, 0);
      return canvas;
    }

    static cueScale(cue, frame) {
      return cue?.scale?.length ? colorAt(cue.scale, frame - cue.start)[0] : 1;
    }

    static cueOpacity(cue, frame) {
      if (!cue || frame < cue.start || frame >= cue.start + cue.life) return 0;
      const age = frame - cue.start;
      if (cue.colors?.length) return clamp(colorAt(cue.colors, age)[3]);
      return clamp((cue.life - age) / 12);
    }

    static async loadCaption(id) {
      try {
        const response = await fetch('/_battle/api/art-caption?id=' + id, { cache: 'no-store' });
        if (!response.ok) return null;
        const { caption } = await response.json();
        if (!caption?.label) return null;
        const texture = (image) => canvasTexture(image, [255, 255, 255], 'ui', false);
        return {
          ...caption,
          label: texture(caption.label),
          arrow: caption.arrow && { ...caption.arrow, texture: texture(caption.arrow.texture) },
          flash: caption.flash && texture(caption.flash),
        };
      } catch {
        return null;
      }
    }

    static drawCaption(ctx, light, asset, position, zoom, elapsed) {
      const frame = elapsed * 60;
      const opacity = asset.alpha?.length ? clamp(colorAt(asset.alpha, frame)[0]) : clamp((40 - frame) / 13);
      const lift = asset.lift?.length ? colorAt(asset.lift, frame)[0] : 0;
      // The 512-pixel sheet spans four local units. One effect unit on
      // the standard board is 55 field pixels. Labels follow the camera.
      const unit = 55 * zoom;
      const scale = unit * 4 / 512;
      const x = position.x, y = position.y - (1.35 + lift) * unit;
      const stamp = (dst, image, cx, cy, size) => {
        const w = image.width * size, h = image.height * size;
        dst.drawImage(image, cx - w / 2, cy - h / 2, w, h);
      };
      if (asset.flash && frame < 20) {
        light.save();
        light.globalAlpha = .65 * Math.sin(Math.PI * frame / 20);
        stamp(light, asset.flash, x, y - .25 * unit, scale);
        light.restore();
      }
      ctx.save();
      ctx.globalAlpha = opacity;
      stamp(ctx, asset.label, x, y, scale);
      const arrow = asset.arrow;
      if (arrow) stamp(ctx, arrow.texture, x + unit * arrow.x, y - unit * arrow.y, 1.25 * zoom);
      ctx.restore();
    }

    constructor(banks) {
      this.banks = banks;
      this.cache = new Map();
    }

    dispatch(overlay, cmd, frame) {
      const key = cmd.vfxKeyframe;
      if (!key) return false;
      if (cmd.vfxAction === 'stop' || cmd.vfxAction === 'finish') {
        return overlay.events?.delete(key) || false;
      }
      const entry = overlay.asset.vfxj?.byKeyframe[key];
      if (!entry) return false;
      const events = [];
      for (const binding of entry.effects) {
        const bank = this.banks[binding.name];
        const cues = bank?.tracks[binding.trigger];
        if (!cues) continue;
        for (const cue of cues) {
          let kind = classify(cue.name, binding);
          if (!kind) continue;
          let level = bank.textures[cue.texture];
          if (!level || Math.min(level.width, level.height) <= 4) level = bank.textures[cue.secondary];
          if (kind !== 'wash' && (!level || Math.min(level.width, level.height) <= 4)) continue;
          if (kind === 'sky' && level.format !== 'rgba') kind = 'vortex';
          if (kind === 'sky' && Math.min(level.width, level.height) < 128) continue;
          const rear = kind === 'sky' || kind === 'rush' || kind === 'debris' && !overlay.useCamera ||
            kind === 'spark' && /bg/i.test(binding.parentBone);
          events.push({ key, level, cue, kind, binding, layer: rear ? 'rear' : 'front',
            // Spark effects advance at 30 Hz. Armature frames run at 60 Hz.
            start: (frame ?? overlay.instance.currentFrame) + cue.start * 2 });
        }
      }
      if (!events.length) return false;
      overlay.events ??= new Map();
      events.sort((a, b) => (a.cue.priority || 0) - (b.cue.priority || 0));
      overlay.events.set(key, events);
      return true;
    }

    _texture(level, kind, color, mirror) {
      let rgb = [255, 255, 255];
      if (level.format === 'mask') {
        const max = Math.max(...color.slice(0, 3));
        if (max > .05 && Math.min(...color.slice(0, 3)) < max * .9) {
          rgb = color.slice(0, 3).map((v) => Math.round(clamp(v / max) * 7) * 36);
        } else if (kind === 'meteor' || kind === 'burst') rgb = [255, 149, 67];
        else if (kind === 'beam' || kind === 'light') rgb = [129, 199, 255];
        else if (kind === 'rush') rgb = [152, 116, 255];
        else if (kind === 'debris') rgb = [45, 30, 33];
      }
      let entries = this.cache.get(level);
      if (!entries) {
        entries = new Map();
        this.cache.set(level, entries);
      }
      const key = kind + '/' + Boolean(mirror) + '/' + rgb.join(',');
      if (!entries.has(key)) {
        if (entries.size >= 6) entries.delete(entries.keys().next().value);
        entries.set(key, canvasTexture(level, rgb, kind, mirror));
      }
      return entries.get(key);
    }

    draw(ctx, overlay, pose, camera, layer) {
      if (!overlay.events?.size) return;
      // Multiple keys may address the same sky or light on adjacent bones.
      const used = new Set();
      for (const events of overlay.events.values()) {
        for (const event of events) {
          if (layer !== event.layer) continue;
          const { level, cue, kind, binding } = event;
          const age = (pose.currentFrame - event.start) * .5;
          if (age < 0) continue;
          const background = kind === 'sky' || kind === 'rush';
          const duration = cue.life + cue.emitFrames;
          if (age >= duration) continue;
          const bone = pose.boneWorldMats.get(binding.parentBone);
          if (!bone && !background) continue;
          const key = background || kind === 'wash' ? kind : kind + ':' + binding.parentBone +
            (kind === 'river' ? ':' + cue.texture : '');
          if (used.has(key)) continue;
          const local = cue.interval > 0 ? age - Math.min(cue.emitFrames, Math.floor(age / cue.interval) * cue.interval) : age;
          const color = colorAt(cue.colors, local);
          const alpha = clamp(color[3]) * clamp(age / 5) * (background ? 1 : clamp((duration - age) / 10));
          if (alpha <= .005) continue;
          used.add(key);
          const tex = kind === 'wash' ? null : this._texture(level, kind, color, cue.mirror);
          const t = clamp(age / duration);
          ctx.save();
          ctx.globalAlpha *= alpha;
          if (background || kind === 'wash') {
            if (camera) {
              ctx.translate(camera.x, -camera.y);
              ctx.scale(1 / camera.scale, 1 / camera.scale);
            }
            if (kind === 'wash') {
              ctx.fillStyle = '#fff';
              ctx.fillRect(-544, -310, 1088, 620);
            } else if (kind === 'sky') {
              // Preserve the square texture's aspect and pan over its center.
              const size = 1110 + 42 * Math.sin(age * .013);
              ctx.drawImage(tex, -size * .5 + 19 * Math.sin(age * .009), -size * .5 - 45 * Math.cos(age * .012), size, size);
            } else {
              ctx.fillStyle = '#060416';
              ctx.fillRect(-544, -310, 1088, 620);
              ctx.globalCompositeOperation = 'lighter';
              ctx.translate(450, -225);
              ctx.rotate(-.46);
              for (let i = 0; i < 10; i++) {
                ctx.save();
                ctx.rotate((i - 5) * .093);
                ctx.globalAlpha = alpha * (.32 + .17 * Math.sin(age * .34 + i * 2.4));
                ctx.drawImage(tex, -1360, -38, 1420, 76);
                ctx.restore();
              }
            }
          } else {
            ctx.translate(bone.tx, -bone.ty);
            const boneScale = Math.hypot(bone.a, bone.b);
            const scale = fieldScale(camera, kind, boneScale);
            ctx.scale(scale, scale);
            const size = cue.scale?.length ? colorAt(cue.scale, local)[0] * cue.size * 200 * boneScale / scale : 0;
            this._drawEmitter(ctx, kind, tex, age, t, bone, overlay.useCamera, size);
          }
          ctx.restore();
        }
      }
    }

    _drawEmitter(ctx, kind, tex, age, t, bone, field, diameter) {
      const alpha = ctx.globalAlpha;
      const stamp = (w, h, x = 0, y = 0) => ctx.drawImage(tex, x - w / 2, y - h / 2, w, h);
      if (kind !== 'smoke' && kind !== 'debris') ctx.globalCompositeOperation = 'lighter';
      if (kind === 'spark' || kind === 'debris' || kind === 'smoke') {
        // Use stable trajectories so the same pose is unchanged across a pause.
        const smoke = kind === 'smoke', stone = kind === 'debris';
        const n = smoke ? 14 : stone ? 18 : 44;
        const spread = field ? 870 : 648;
        for (let i = 0; i < n; i++) {
          const q = i * 2.39996;
          const phase = (i * .381966 + age * (stone ? .005 : .003)) % 1;
          const r = spread * Math.sqrt(phase);
          const x = Math.sin(q + age * .001) * r;
          const y = Math.cos(q) * r * (smoke ? .24 : .52) - (smoke ? 120 * t : 0) - (stone && field ? 1500 * t * (1 - t) : 0);
          const w = (smoke ? 650 : stone ? (field ? 114 : 58) : 51) * (.5 + phase);
          ctx.globalAlpha = alpha * Math.sin(Math.PI * phase) * (smoke ? .8 : .86);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(q + age * .015);
          const cells = stone ? 2 : 1;
          const sw = tex.width / cells, sh = tex.height / cells;
          ctx.drawImage(tex, (i % cells) * sw, (Math.floor(i / cells) % cells) * sh,
            sw, sh, -w / 2, -w / 2, w, w);
          ctx.restore();
        }
      } else if (kind === 'meteor') {
        ctx.rotate(Math.PI * .5 - Math.atan2(bone.b, bone.a));
        const size = 600 + 65 * Math.sin(age * .8);
        stamp(size, size * .72, 44);
        for (let i = -1; i <= 1; i++) {
          ctx.save();
          ctx.globalAlpha *= .76;
          ctx.rotate(.15 * i);
          stamp(1350, 260, 510, 80 * i);
          ctx.restore();
        }
      } else if (kind === 'shock') {
        ctx.rotate(-Math.atan2(bone.b, bone.a));
        stamp(550, 510);
      } else if (kind === 'beam') {
        ctx.rotate(-Math.atan2(bone.b, bone.a));
        ctx.globalAlpha *= .69;
        stamp(580, 1760, 0, -630);
      } else if (kind === 'burst') {
        const size = diameter > 0 ? Math.min(2100, diameter) : 480 + 940 * Math.sin(t * Math.PI);
        ctx.globalAlpha *= .85;
        stamp(size, size);
        stamp(size * .45, size * .45);
      } else if (kind === 'shockwave') {
        ctx.rotate(.07 * age);
        const size = Math.min(3000, diameter || 1200);
        stamp(size, size);
      } else if (kind === 'river') {
        // The two star textures cover the same curved band, one for
        // the wide glow, the other for the moving points of light.
        ctx.translate(0, -320);
        ctx.rotate(-.1);
        if (tex.width > tex.height) {
          for (let i = 0; i < 3; i++) stamp(2200, 900, 0, 14 * i);
        } else {
          ctx.globalAlpha *= .55;
          for (let i = 0; i < 58; i++) {
            const u = (i / 58 + age * .002) % 1;
            const x = (u - .5) * 2120;
            const y = Math.sin(u * TAU - 1.36) * 180 - 40;
            const w = 204 + 50 * Math.sin(age / 5 + i * 2.6);
            stamp(w, w * .65, x, y);
          }
        }
      } else if (kind === 'vortex') {
        const size = Math.min(3500, diameter || 1970 * Math.sin(t * Math.PI));
        ctx.translate(0, -160);
        ctx.rotate(-.13);
        ctx.scale(1, .79);
        ctx.rotate(age * .042);
        stamp(size, size);
        ctx.rotate(1.3);
        stamp(size * .75, size * .75);
      } else if (kind === 'ring') {
        ctx.rotate(age * .032);
        const size = 280 + 240 * t;
        stamp(size, size);
      } else {
        const size = 210 + 50 * Math.sin(age * .24);
        ctx.globalAlpha *= .7;
        stamp(size, size);
      }
    }
  }

  root.BattleSkillEffects = BattleSkillEffects;
})(window);
