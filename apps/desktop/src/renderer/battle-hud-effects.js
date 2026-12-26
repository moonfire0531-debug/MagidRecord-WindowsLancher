/* SPDX-License-Identifier: GPL-3.0-only */
(function (root) {
  'use strict';

  // The localized files include the Chinese command labels. Some APKs
  // only ship the packaged variant, which uses the same movement names.
  const SCENES = {
    command: 'ef_battle00',
    combo: 'qb_ef_sp_combo',
    skill: 'ef_skill_01',
    battle: 'battle_start_clear',
    mp: 'ef_qb_mpup',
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
      this.digits = [];
      this.ready = null;
    }

    preload() {
      if (!this.ready) {
        this.ready = Promise.all([
          ...Object.entries(SCENES).map(async ([key, name]) => {
            const suffix = name + '/' + name + '.ExportJson';
            const localized = ['command', 'combo', 'skill'].includes(key) &&
              await this.renderer.loadSceneAsset('resource/image_native/scene/quest/' + suffix);
            const asset = localized || await this.renderer.loadSceneAsset('package/quest/' + suffix);
            if (asset?.imagesByAtlas.size) this.assets.set(key, asset);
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
      this.active.set(options.channel || key, { key, clip, instance, asset, options });
      return duration * 1000;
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
        fx.instance.advance(dt);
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
          ctx.font = 'bold 22px "Microsoft YaHei UI", sans-serif';
          ctx.fillText(options.name || '', title.world.tx, -title.world.ty, 470);
          ctx.font = 'bold 16px "Microsoft YaHei UI", sans-serif';
          ctx.fillText(options.description || '', title.world.tx, -title.world.ty + 40, 438);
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
