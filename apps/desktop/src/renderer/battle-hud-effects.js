/* SPDX-License-Identifier: GPL-3.0-only */
(function (root) {
  'use strict';

  // The packaged command sheet has the same Blast caption as the Android HUD.
  // Older downloaded sheets incorrectly label the Blast opener as an MP bonus.
  const SCENES = {
    command: 'ef_battle00',
    combo: 'qb_ef_sp_combo',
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
      this.active = new Map();
      this.discLoops = new Map();
      this.digits = [];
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
              this.assets.set(key, asset);
              break;
            }
          }),
          ...Array.from({ length: 10 }, (_, digit) => {
            const img = new Image();
            img.src = root.MagiaBattleUiTextures.uiSpriteUrl('quest_number' + digit + '.png');
            this.digits[digit] = img;
            return img.decode().catch(() => {});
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
        loop: false,
        scale: options.scale ?? 1,
      });
      instance.speedMultiplier = options.speed || 1;
      const duration = movement.durationFrames / (60 * movement.speedScale * instance.speedMultiplier);
      const delay = options.delay || 0;
      this.active.set(options.channel || key, { key, clip, instance, asset, options, delay });
      return (duration + delay) * 1000;
    }

    clear() {
      this.active.clear();
      this.ctx.clearRect(0, 0, 1024, 576);
      this.light.clearRect(0, 0, 1024, 576);
    }

    tick(dt) {
      if (!this.active.size) return;
      this.ctx.clearRect(0, 0, 1024, 576);
      this.light.clearRect(0, 0, 1024, 576);
      for (const [channel, fx] of this.active) {
        // Delayed Connect follows the disc cue on the same clock. Cancelling
        // the selection clears both clips, including one still waiting to start.
        const wait = Math.min(dt, fx.delay);
        fx.delay -= wait;
        if (fx.delay > 0) continue;
        fx.instance.advance(dt - wait);
        if (fx.instance.finished) this.active.delete(channel);
        else this._draw(fx);
      }
    }

    _draw({ key, clip, instance, asset, options }) {
      const ctx = this.ctx;
      const pose = instance.evaluatePose();
      ctx.save();
      ctx.translate(options.x ?? 512, options.y ?? 288);

      // Cocos Studio exports a sample character, sample discs and solid
      // placeholder rectangles. Live text and party art occupy these slots.
      const drawList = [];
      const lights = [];
      for (const item of pose.drawList) {
        const name = item.displayName;
        if (name.includes('dummy') || name === 'ef_battle_b_img.png') continue;
        if (key === 'combo' && /^(sp_cd_|sp_chara_|sp_damageup|sp_rrow|ef_charge_01)/.test(item.boneName)) continue;
        if (item.additive || (key === 'combo' && /^(ef_|qb_cg_)/.test(item.boneName)) ||
            (key === 'mp' && name.startsWith('qb_mp_ef'))) lights.push(item);
        else drawList.push(item);
      }
      if (lights.length) {
        this.light.save();
        this.light.translate(options.x ?? 512, options.y ?? 288);
        this.renderer.drawScenePose(this.light, { drawList: lights }, asset);
        this.light.restore();
      }
      this.renderer.drawScenePose(ctx, { drawList }, asset);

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
