/* SPDX-License-Identifier: GPL-3.0-only */
(function (root) {
  'use strict';

  // The packaged command sheet has the same Blast caption as the Android HUD.
  // Older downloaded sheets incorrectly label the Blast opener as an MP bonus.
  const SCENES = {
    command: 'ef_battle00',
    combo: 'qb_ef_sp_combo',
    connect: 'ef_qb_connect',
    charge: 'ef_qb_charge',
    number: 'qb_number',
    cutin: 'ef_qb_cutin',
    special: 'ef_mini_m_cutin',
    skill: 'ef_skill_01',
    battle: 'battle_start_clear',
    mp: 'ef_qb_mpup',
    alignment: 'z_mark',
    arrow: 'connect_arrow',
  };

  class BattleHudEffects {
    constructor(canvas, renderer) {
      this.ctx = canvas.getContext('2d');
      // Additive sprites have opaque black texels. Compositing them into a
      // transparent layer with source-over produces black discs on the field.
      const light = canvas.cloneNode(false);
      light.removeAttribute('id');
      light.classList.add('battle-hud-light');
      canvas.before(light);
      this.light = light.getContext('2d');
      this.renderer = renderer;
      this.assets = new Map();
      this.artCaptions = new Map();
      this.active = new Map();
      this.discLoops = new Map();
      this.digits = [];
      this.chargeDigits = [];
      this.comboPortraits = new WeakMap();
      this.ready = null;
    }

    preload() {
      if (!this.ready) {
        this.ready = Promise.all([
          ...Object.entries(SCENES).map(async ([key, name]) => {
            const suffix = (key === 'alignment' ? name : name + '/' + name) + '.ExportJson';
            const packaged = 'package/quest/' + suffix;
            const localized = 'resource/image_native/scene/quest/' + suffix;
            const sources = key === 'command' ? [packaged, localized]
              : ['combo', 'skill'].includes(key) ? [localized, packaged] : [packaged];
            for (const path of sources) {
              const asset = await this.renderer.loadSceneAsset(path);
              if (!asset?.imagesByAtlas.size) continue;
              if (key === 'special') {
                await Promise.all(Object.values(asset.particles || {}).map(async (p) => {
                  const url = p.textureDataUrl || p.textureUrl;
                  if (url) p.img = await this.renderer._loadImageCached(url);
                }));
              }
              this.assets.set(key, asset);
              break;
            }
          }),
          ...Array.from({ length: 10 }, (_, digit) => {
            const img = new Image();
            img.src = root.MagiaBattleUiTextures.uiSpriteUrl('quest_number' + digit + '.png');
            this.digits[digit] = img;
            const count = new Image();
            count.src = root.MagiaBattleUiTextures.uiSpriteUrl('qb_charge_nm0' + digit + '.png');
            this.chargeDigits[digit] = count;
            return Promise.all([img.decode(), count.decode()]).catch(() => {});
          }),
        ]);
      }
      return this.ready;
    }

    // Disc effects are children of the button so they dim, hide and move with
    // the hand. Share the pose for identical discs and retain phase on redraw.
    attachDiscLoops(row) {
      for (const canvas of row.querySelectorAll('canvas[data-disc-loop]')) {
        const clip = canvas.dataset.discLoop;
        let group = this.discLoops.get(clip);
        if (!group) {
          const arrow = clip === 'action';
          const asset = this.assets.get(arrow ? 'arrow' : 'alignment');
          if (!asset?.armature.movements.has(clip)) continue;
          const instance = new root.MagiaArmatureCore.ArmatureInstance(asset.armature, {
            movement: clip, onlyTrackedBones: true, loop: true, scale: arrow ? 1 : .3,
          });
          group = { asset, instance, arrow, canvases: new Set() };
          this.discLoops.set(clip, group);
        }
        group.canvases.add(canvas);
      }
    }

    tickDiscLoops(dt) {
      for (const [clip, group] of this.discLoops) {
        let pose;
        for (const canvas of group.canvases) {
          if (!canvas.isConnected) {
            group.canvases.delete(canvas);
            continue;
          }
          if (!pose) {
            group.instance.advance(dt);
            pose = group.instance.evaluatePose();
          }
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.save();
          ctx.translate(canvas.width / 2, group.arrow ? 145 : canvas.height / 2);
          this.renderer.drawScenePose(ctx, pose, group.asset);
          ctx.restore();
        }
        if (!group.canvases.size) this.discLoops.delete(clip);
      }
    }

    play(key, clip, options = {}) {
      const asset = this.assets.get(key);
      const movement = asset?.armature.movements.get(clip);
      if (!movement) return 0;
      const instance = new root.MagiaArmatureCore.ArmatureInstance(asset.armature, {
        movement: clip,
        onlyTrackedBones: true,
        loop: Boolean(options.loop),
        scale: options.scale ?? 1,
      });
      instance.speedMultiplier = options.speed || 1;
      const duration = movement.durationFrames / (60 * movement.speedScale * instance.speedMultiplier);
      const delay = options.delay || 0;
      this.active.set(options.channel || key, { key, clip, instance, asset, options, delay, elapsed: 0 });
      return (duration + delay) * 1000;
    }

    loadCaption(id) {
      if (!id || !root.BattleSkillEffects) return null;
      if (!this.artCaptions.has(id)) {
        if (this.artCaptions.size >= 32) this.artCaptions.delete(this.artCaptions.keys().next().value);
        this.artCaptions.set(id, root.BattleSkillEffects.loadCaption(id));
      }
      return this.artCaptions.get(id);
    }

    playCaption(uid, asset) {
      if (!asset || !this.renderer.getAvatar(uid)) return false;
      this.active.set(Symbol(), { key: 'caption', elapsed: 0, options: { uid }, asset });
      return true;
    }

    playNumber(uid, value, prefix, kind, offsetY = 0) {
      const asset = this.assets.get('number');
      const avatar = this.renderer.getAvatar(uid);
      if (!asset || !avatar || !Number.isFinite(value)) return false;
      const digits = [...String(Math.max(0, Math.round(value)))].reverse()
        .map((d) => asset.armature.frames.get(`${prefix}0${d}.png`));
      if (digits.some((frame) => !frame)) return false;
      const top = avatar.lastPose?.anchors?.point_top;
      // QbAvatar positions numbers in field space at point_top + (0, 24).
      // Capture the point once so the number survives a lethal hit.
      const x = top?.x ?? avatar.worldX;
      const y = (top?.y ?? avatar.worldY + 252 * avatar.baseScale) + 24 - offsetY;
      const clip = kind === 'heal' ? 'heal' : kind === 'resist' ? 'damage_weak' : 'damage';
      let delay = 0;
      for (const fx of this.active.values()) {
        if (fx.key === 'number' && fx.options.uid === uid && fx.options.digits) {
          delay = Math.max(delay, (fx.options.delay || 0) + .2 - fx.elapsed);
        }
      }
      const options = { uid, x, y, delay, channel: Symbol(), digits };
      if (!this.play('number', clip, options)) return false;
      if (kind === 'weak' || kind === 'resist') {
        this.play('number', kind === 'weak' ? 'up' : 'down', { uid, x, y, delay, channel: Symbol() });
      }
      return true;
    }

    _numberSprites(items, digits) {
      // num0 is the units slot of a centered eight-digit sample. Measure
      // its spacing each frame since the heal animation stretches the row.
      const units = items.find((item) => item.boneName === 'num0');
      const tens = items.find((item) => item.boneName === 'num1');
      if (!units || !tens) return [];
      const step = units.world.tx - tens.world.tx;
      return digits.map((sprite, index) => {
        const item = items.find((it) => it.boneName === 'num' + index) || units;
        return { ...item, sprite, world: { ...item.world, tx: ((digits.length - 1) / 2 - index) * step } };
      });
    }

    stop(channel) {
      if (this.active.delete(channel)) this._paint(0);
    }

    setCharge(count, animate = false) {
      if (!this.assets.has('charge')) return false;
      const current = this.active.get('charge');
      const prev = current?.options.count || 0;
      if (prev === count) return true;
      if (!count && !animate) {
        this.stop('charge');
        return true;
      }
      return this._playCharge(count || prev, !count ? 'out' : animate && count > prev ? 'in' : 'stay');
    }

    _playCharge(value, phase) {
      const clip = 'ef_qb_cg_' + (value >= 10 ? '10_' : '00_') + phase;
      return !!this.play('charge', clip, {
        x: 997, y: 108, value, phase, count: phase === 'out' ? 0 : value, loop: phase === 'stay',
      });
    }

    clear(resetCharge = false) {
      // Cancelling a disc must not hide a Charge carried over from the last turn.
      const charge = !resetCharge && this.active.get('charge');
      this.active.clear();
      if (charge) {
        this.active.set('charge', charge);
        this._paint(0);
        return;
      }
      this.ctx.clearRect(0, 0, 1024, 576);
      this.light.clearRect(0, 0, 1024, 576);
    }

    tick(dt) {
      if (this.active.size) this._paint(dt);
    }

    _paint(dt) {
      this.ctx.clearRect(0, 0, 1024, 576);
      this.light.clearRect(0, 0, 1024, 576);
      for (const [channel, fx] of this.active) {
        // Delayed Connect follows the disc cue on the same clock. Cancelling
        // the selection clears both clips, including one still waiting to start.
        fx.elapsed += dt;
        if (fx.key === 'caption') {
          const avatar = this.renderer.getAvatar(fx.options.uid);
          if (!avatar || fx.elapsed >= 40 / 60) this.active.delete(channel);
          else root.BattleSkillEffects.drawCaption(this.ctx, this.light, fx.asset,
            this.renderer.worldToScreen(avatar.worldX, avatar.worldY), this.renderer.camera.scale, fx.elapsed);
          continue;
        }
        if (fx.options.pair) this._drawPair(fx.options.pair, fx.elapsed);
        const wait = Math.min(dt, fx.delay);
        fx.delay -= wait;
        if (fx.delay > 0) continue;
        fx.instance.advance(dt - wait);
        if (fx.instance.finished) {
          if (fx.key === 'charge' && fx.options.phase === 'in') {
            this._playCharge(fx.options.count, 'stay');
            const stay = this.active.get(channel);
            if (stay !== fx) this._draw(stay);
            else this.active.delete(channel);
          } else if (!fx.options.pair || fx.elapsed >= 2.2) this.active.delete(channel);
        } else this._draw(fx);
      }
    }


    _drawName(card, x, y, left) {
      const ctx = this.ctx;
      if (card.plate?.naturalWidth) ctx.drawImage(card.plate, x - 120, y - 24);
      ctx.fillStyle = 'white';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 20px "Microsoft YaHei UI", sans-serif';
      ctx.fillText(card.name, x + (left ? -10 : 10), y, 208);
    }

    // The Connect caption starts half a second after both cards enter.
    // Keep them on the battle clock while the caption finishes and fades.
    _drawPair(pair, elapsed) {
      const ctx = this.ctx;
      const enter = Math.min(1, elapsed / .1);
      const opacity = Math.min(enter, (2.2 - elapsed) / .2);
      if (opacity <= 0) return;
      ctx.save();
      ctx.globalAlpha = opacity;
      for (const [i, card] of pair.entries()) {
        const shift = (i ? 1 : -1) * (1 - enter) * 154;
        const x = (i ? 614 : -102) + shift;
        if (card.art?.naturalWidth) ctx.drawImage(card.art, x, 216, 512, 512);
        this._drawName(card, (i ? 903 : 120) + shift, 522, !i);
      }
      ctx.restore();
    }

    _comboPortrait(image) {
      // Soft cropped column in the Puella scene. Cache the mask while the
      // underlying party image lives, even if all three slots use it.
      if (!this.comboPortraits.has(image)) {
        const canvas = document.createElement('canvas');
        canvas.width = 164;
        canvas.height = 222;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, -58, -14, 280, 280);
        ctx.globalCompositeOperation = 'destination-in';
        for (const [x, y] of [[164, 0], [0, 222]]) {
          const fade = ctx.createLinearGradient(0, 0, x, y);
          fade.addColorStop(0, 'transparent');
          fade.addColorStop(.08, 'black');
          fade.addColorStop(.92, 'black');
          fade.addColorStop(1, 'transparent');
          ctx.fillStyle = fade;
          ctx.fillRect(0, 0, 164, 222);
        }
        this.comboPortraits.set(image, canvas);
      }
      return this.comboPortraits.get(image);
    }

    _drawChain(slots, elapsed) {
      const ctx = this.ctx;
      const enter = Math.max(0, Math.min(1, (elapsed - .2) / .1));
      const alpha = Math.min(enter, (1.2 - elapsed) / .1);
      if (!slots || alpha <= 0) return;
      for (let i = 0; i < 3; i++) {
        const prefix = 'sp_cd_0' + (i + 1) + '_';
        const draw = (name, x, y, w, h) => {
          const img = slots[prefix + name];
          if (img?.naturalWidth) ctx.drawImage(img, x, y, w || img.naturalWidth, h || img.naturalHeight);
        };
        ctx.save();
        ctx.translate(188 * i + 40 * (1 - enter), 0);
        ctx.globalAlpha = alpha;
        draw('04', -65, -55);
        draw('03', -65, -72, 130, 144);
        draw('01', -46, 7);
        const text = slots[prefix + '02'];
        if (text) draw('02', -text.naturalWidth / 2, text.naturalHeight > 50 ? 10 : 19);
        draw('support', -19, 55, 39, 12);
        draw('receiver', 9, -3, 59, 62);
        draw('receiverAtt', 5, 27, 20, 20);
        ctx.restore();
      }
    }

    _drawSlot(slot, image, puella) {
      if (!image?.naturalWidth) return;
      const ctx = this.ctx;
      const w = slot.world;
      ctx.save();
      ctx.globalAlpha = slot.alpha;
      ctx.transform(w.a, -w.b, -w.c, w.d, w.tx, -w.ty);
      if (puella) {
        ctx.drawImage(this._comboPortrait(image), -82, -100);
      } else {
        ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
      }
      ctx.restore();
    }

    // This cut-in has a card placeholder between two groups of Cocos
    // emitters. Keep emitted streaks alive after the bones stop spawning.
    _drawSpecial(pose, asset, options, elapsed) {
      const card = pose.drawList.find((item) => item.boneName === 'card_image');
      const emitters = options.emitters ??= new Map();
      const elapsedSec = Math.min(.3, Math.max(0, elapsed - (options.lastElapsed || 0)));
      options.lastElapsed = elapsed;
      for (const fx of emitters.values()) fx.active = false;
      for (const slot of pose.particleSlots) {
        const source = asset.particles?.[slot.plist];
        if (!source?.img || !root.CocosParticleEmitter) continue;
        const key = slot.boneName + '|' + slot.plist;
        if (!emitters.has(key)) {
          emitters.set(key, { emitter: new root.CocosParticleEmitter(source.config, source.img) });
        }
        Object.assign(emitters.get(key), { slot, active: true });
      }
      const groups = [[], []];
      for (const fx of emitters.values()) {
        const { emitter, active, slot } = fx;
        emitter.syncActive(active, elapsed * 1000);
        for (let dt = elapsedSec; dt > 0; dt -= 1 / 60) {
          emitter.step(0, 0, Math.min(dt, 1 / 60));
        }
        groups[slot.z > (card?.z ?? 3) ? 1 : 0].push(fx);
      }
      const drawGroup = (group) => {
        for (const { emitter, slot } of group) {
          const m = slot.world;
          this.ctx.save();
          this.ctx.transform(m.a, -m.b, -m.c, m.d, m.tx, -m.ty);
          emitter.draw(this.ctx, slot.alpha * .36);
          this.ctx.restore();
        }
      };
      drawGroup(groups[0]);
      if (card) this._drawSlot(card, options.card?.art, false);
      drawGroup(groups[1]);
    }

    _draw({ key, clip, instance, asset, options, elapsed }) {
      const ctx = this.ctx;
      const pose = instance.evaluatePose();
      let x = options.x ?? 512;
      let y = options.y ?? 288;
      if (options.flight) {
        // QbAutoPlayUnitInConnectUnit waits .2s before the .5s jump.
        const t = Math.max(0, Math.min(1, (elapsed - options.delay - .2) / .5));
        x += (options.flight.x - x) * t;
        y += (options.flight.y - y) * t - 320 * t * (1 - t);
      }
      const fieldScale = key === 'number'
        ? this.renderer.camera.scale * root.MagiaArmatureCore.FIELD_UNIT_SCALE : 1;
      if (key === 'number') {
        const point = this.renderer.worldToScreen(x, y);
        x = point.x;
        y = point.y;
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(fieldScale, fieldScale);
      if (key === 'special') {
        this._drawSpecial(pose, asset, options, elapsed);
        ctx.restore();
        return;
      }

      // Cocos Studio exports a sample character, sample discs and solid
      // placeholder rectangles. Live text and party art occupy these slots.
      const drawList = [];
      const lights = [];
      const items = options.digits ? this._numberSprites(pose.drawList, options.digits) : pose.drawList;
      for (const item of items) {
        const name = item.displayName;
        if (key === 'charge' && item.boneName.startsWith('qb_nm_0')) continue;
        if (clip.startsWith('chain_') && /^(ch_charo_|ui_cmd_disc)/.test(item.boneName)) continue;
        if (key === 'cutin') {
          if (item.boneName === 'chara_main') this._drawSlot(item, options.card.art, false);
          if (item.boneName === 'name_oya' && pose.currentFrame >= 64) {
            this._drawName(options.card, item.world.tx + 8, -item.world.ty - 14, false);
          }
          continue;
        }
        if (key === 'combo') {
          if (item.boneName.startsWith('sp_chara_') || item.boneName.startsWith('sp_cd_')) {
            this._drawSlot(item, options.slots?.[item.boneName], item.boneName.startsWith('sp_chara_'));
            continue;
          }
          if (item.boneName === 'ef_charge_01') continue;
        }
        if (name.includes('dummy') || name === 'ef_battle_b_img.png') continue;
        if (item.additive || (key === 'combo' && /^(ef_|qb_cg_)/.test(item.boneName)) ||
            (key === 'mp' && name.startsWith('qb_mp_ef'))) lights.push(item);
        else drawList.push(item);
      }
      if (lights.length) {
        this.light.save();
        this.light.translate(x, y);
        this.light.scale(fieldScale, fieldScale);
        this.renderer.drawScenePose(this.light, { drawList: lights }, asset);
        this.light.restore();
      }
      this.renderer.drawScenePose(ctx, { drawList }, asset);

      if (key === 'charge') {
        for (const slot of pose.drawList) {
          const tens = slot.boneName === 'qb_nm_02_00';
          if (tens || slot.boneName === 'qb_nm_01_00') {
            const digit = Math.floor(options.value / (tens ? 10 : 1)) % 10;
            this._drawSlot(slot, this.chargeDigits[digit], false);
          }
        }
      }
      if (clip.startsWith('chain_')) this._drawChain(options.slots, elapsed);
      if (clip === 'sp_charge_combo' || clip === 'chain_support') {
        const slot = pose.drawList.find((item) => /^(sp_charge_combo|chain_support)_nm00$/.test(item.boneName));
        if (slot) this._number(slot, options.charge, 20);
      }
      if (clip === 'turn_start' || clip === 'cut_wave') {
        for (const item of pose.drawList) {
          if (item.displayName !== 'ef_battle_b_img.png') continue;
          if (item.boneName === 'wave_item1') this._number(item, options.total ?? options.turn, options.turn ? 55 : 46);
          if (item.boneName === 'wave_item0' && options.wave) this._number(item, options.wave, 46);
        }
      } else if (key === 'skill') {
        const title = pose.drawList.find((item) => item.boneName === 'text_01');
        if (title) {
          ctx.globalAlpha = title.alpha;
          ctx.fillStyle = 'white';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowBlur = 5;
          ctx.shadowColor = '#5b233f';
          ctx.font = 'bold 27px "Microsoft YaHei UI", sans-serif';
          ctx.fillText(options.name || '', title.world.tx, -title.world.ty, 470);
        }
      } else if (clip.startsWith('command_charge')) {
        const plus = pose.drawList.find((item) => item.displayName === 'sp_cm_dummy.png');
        if (plus && options.charge) this._number(plus, options.charge, 17);
      }
      ctx.restore();
    }

    _number(slot, value, height) {
      if (value == null) return;
      const digits = String(value).split('').map((digit) => this.digits[digit]);
      if (digits.some((img) => !img?.naturalHeight)) return;
      const ctx = this.ctx;
      const w = slot.world;
      ctx.save();
      ctx.globalAlpha = slot.alpha;
      ctx.transform(w.a, -w.b, -w.c, w.d, w.tx, -w.ty);
      const step = height * .68;
      digits.forEach((img, idx) => {
        const width = height * img.naturalWidth / img.naturalHeight;
        ctx.drawImage(img, (idx - (digits.length - 1) / 2) * step - width / 2, -height / 2, width, height);
      });
      ctx.restore();
    }
  }

  root.BattleHudEffects = BattleHudEffects;
})(window);
