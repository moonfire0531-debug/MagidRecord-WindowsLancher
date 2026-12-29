/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createAssetResolver } = require('@magia/web-middleware');
const { ArmatureInstance, parseExportJsonArmature } = require('@magia/stage-live2d');
const { createBattleApiHandler } = require('../dist/main/battle-api.js');
const { decodeEtc2Rgba } = require('../dist/main/battle-etc2.js');
const { readSkillEffects } = require('../dist/main/battle-skill-effects.js');

const rendererDir = path.resolve(__dirname, '../dist/renderer');
const runtimeAssetsDir = path.resolve(__dirname, '../../../runtime-assets');

test('ETC2/EAC handles individual, differential, T, H and planar modes with clipped edge blocks', () => {
  // Synthetic test vectors. All modes use the same non-uniform EAC alpha selectors.
  for (const [mode, expected] of [
    ['c23d8e3c', 'dd449961dd44993e002637a0d1388d8bbb2277cad9ffff61'],
    ['7146a22f', '8453b6618453b63e623194a07847aa8b623194ca8453b661'],
    ['046a353f', '739573617395733e001500a00066aa8b001500ca73957361'],
    ['3a046a37', '4e1b00614e1b003eb41b3da0a06d298bb41b3dca4e1b0061'],
    ['3a4904af', '754886616f67893e69878ca05b3c9e8b555ba1ca4f7ba461'],
  ]) {
    const block = Buffer.from('997243f7ad8be409' + mode + 'c5206339', 'hex');
    assert.equal(decodeEtc2Rgba(block, 3, 2).toString('hex'), expected);
    assert.equal(decodeEtc2Rgba(block.subarray(0, 15), 3, 2), null);
    assert.equal(decodeEtc2Rgba(block, 5, 3), null);
    assert.equal(decodeEtc2Rgba(block, 0, 0), null);
    assert.equal(decodeEtc2Rgba(block, 2.5, 4), null);
  }
});

function fixture(t) {
  const resolver = createAssetResolver({ runtimeAssetsDir });
  t.after(() => resolver.close());
  const api = createBattleApiHandler({ rendererDir, resolver });
  function json(route, params) {
    const response = api.handle('/_battle/api/' + route, new URLSearchParams(params));
    assert.equal(response.status, 200);
    return JSON.parse(response.body);
  }
  return { resolver, json };
}

function armature(asset, movement) {
  const parsed = parseExportJsonArmature(asset.exportJson, Object.fromEntries(asset.atlases.map(a => [a.plist, a.frames])));
  return new ArmatureInstance(parsed, { movement, onlyTrackedBones: true, loop: false });
}

test('the skill API loads the referenced mobile effect schedules and base textures for both finishers', (t) => {
  const { json, resolver } = fixture(t);
  for (const [kind, trigger, name, width] of [['m', 4, 'P_galaxy_main', 512], ['d', 15, '02_space', 256]]) {
    const asset = json('skill-armature', { miniId: '150200', kind, side: 'r' });
    const key = kind + String(trigger).padStart(2, '0');
    const binding = asset.vfxj.byKeyframe[key].effects[0];
    assert.equal(binding.trigger, trigger);
    const bank = asset.effectBanks[binding.name];
    const sky = bank.tracks[trigger].find(c => c.name === name);
    const texture = bank.textures[sky.texture];
    assert.deepEqual([texture.format, texture.width, texture.height], ['rgba', width, width]);
    assert.equal(Buffer.byteLength(texture.pixels, 'base64'), width * width * 4);
    assert.ok(Object.values(bank.textures).some(tex => tex.format === 'mask'));
    if (kind === 'm') {
      const flare = bank.tracks[13].find(c => c.name === 'P_impact_glow');
      assert.equal(flare.mirror, true);
      assert.equal(flare.start, 23);
      assert.ok(flare.scale.length > 2);
      assert.deepEqual(flare.scale[0], [0, 0]);
    } else {
      const instance = armature(asset, 'Out01');
      instance.advance(310 / 60);
      const pose = instance.evaluatePose();
      const tip = pose.boneWorldMats.get('vfx_Nail1');
      assert.ok(Math.abs(tip.tx - 138) < 2 && Math.abs(tip.ty - 630) < 2);
      assert.ok(!pose.drawList.some(item => item.boneName === 'S_TailA5'));
    }
    // A truncated compressed section, a bad output size or a missing atlas
    // must leave the base animation usable.
    const dir = path.posix.dirname(asset.sourcePath);
    const binary = resolver.readNativeResource(dir + '/' + binding.name).body;
    const atlas = resolver.readNativeResource(dir + '/' + binding.name.replace('.vfxb', '.mobile.vfxt')).body;
    assert.equal(readSkillEffects(binary.subarray(0, 33), atlas), null);
    assert.equal(readSkillEffects(binary, atlas.subarray(0, 13)), null);
    const bad = Buffer.from(binary);
    const header = bad.indexOf('PCPS');
    assert.ok(header >= 0);
    bad.writeUInt32LE(0x7fffffff, header + 8);
    assert.equal(readSkillEffects(bad, atlas), null);
  }
});

test('the packaged cut-in contains the portrait between the original front and rear particle slots', (t) => {
  const { json } = fixture(t);
  const asset = json('scene-armature', { path: 'package/quest/ef_mini_m_cutin/ef_mini_m_cutin.ExportJson' });
  const instance = armature(asset, 'ef_m_cutin_blue');
  instance.advance(33 / 60);
  const pose = instance.evaluatePose();
  const card = pose.drawList.find(item => item.boneName === 'card_image');
  assert.ok(card);
  assert.ok(pose.particleSlots.some(slot => slot.z < card.z));
  assert.ok(pose.particleSlots.some(slot => slot.z > card.z));
  const band = pose.particleSlots.find(slot => slot.boneName === 'ef_cutin04');
  assert.deepEqual([band.world.a, band.world.d], [2, .5]);
  assert.ok(asset.particles[band.plist].config.maxParticles > 0);
});

test('effect keys live on their own overlay, run at 30 Hz, and honor stop and finish', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'battle-skill-effects.js'), 'utf8'), { window });
  const effects = new window.BattleSkillEffects({
    bank: {
      textures: { 0: { format: 'rgba', width: 128, height: 128 } },
      tracks: { 1: [{ name: '02_space', start: 3, life: 10, texture: 0, emitFrames: 0, interval: 0 }] },
    },
  });
  effects._texture = () => ({});
  const asset = { vfxj: { byKeyframe: { d01: { effects: [{ name: 'bank', trigger: 1, parentBone: 'background' }] } } } };
  const a = { asset }, b = { asset };
  const cmd = { vfxKeyframe: 'd01' };
  assert.equal(effects.dispatch(a, { vfxKeyframe: 'other' }, 0), false);
  assert.ok(effects.dispatch(a, cmd, 10));
  assert.ok(effects.dispatch(b, cmd, 30));
  let draws = 0;
  const ctx = { globalAlpha: 1, save() {}, restore() {}, drawImage() { draws++; } };
  const render = (overlay, currentFrame, layer = 'rear') =>
    effects.draw(ctx, overlay, { currentFrame, boneWorldMats: new Map() }, null, layer);
  render(a, 15);
  render(b, 26);
  render(a, 26, 'front');
  assert.equal(draws, 0);
  render(a, 26);
  render(a, 36);
  assert.equal(draws, 1);
  assert.ok(effects.dispatch(a, { ...cmd, vfxAction: 'stop' }));
  render(a, 26);
  assert.equal(draws, 1);
  render(b, 46);
  assert.equal(draws, 2);
  assert.ok(effects.dispatch(b, { ...cmd, vfxAction: 'finish' }));
  assert.equal(b.events.size, 0);
});

test('a common effect uses its own start time, lifetime and opacity keys', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'battle-skill-effects.js'), 'utf8'), { window });
  const opacity = window.BattleSkillEffects.cueOpacity;
  const cue = { start: 4, life: 40, colors: [[0, 1, 1, 1, 0], [6, 1, 1, 1, 1], [24, 1, 1, 1, 1], [40, 1, 1, 1, 0]] };
  assert.equal(opacity(null, 4), 0);
  assert.equal(opacity(cue, 3), 0);
  assert.equal(opacity(cue, 7), .5);
  assert.equal(opacity(cue, 23), 1);
  assert.equal(opacity(cue, 36), .5);
  assert.equal(opacity(cue, 44), 0);
});

test('status captions keep the localized art, arrow offsets and the emitter fade', (t) => {
  const { json } = fixture(t);
  const read = (id) => json('art-caption', { id: String(id) }).caption;
  const miss = read('miss');
  assert.equal(miss.label.width, 512);
  assert.deepEqual(miss.alpha.at(-1), [40, 0]);
  for (const id of [1301, 1302, 1303, 1304, 1310, 1323, 1325, 1337, 1341, 1345, 1346]) {
    assert.equal(read(id).label.format, 'rgba');
  }
  const atk = read(1100);
  assert.deepEqual([atk.label.width, atk.label.height, atk.arrow.texture.width], [512, 128, 32]);
  assert.ok(Math.abs(atk.arrow.x - 1.2) < .001);
  assert.ok(Math.abs(atk.arrow.y - .2) < .001);
  assert.deepEqual(atk.alpha.at(-1), [40, 0]);
  assert.ok(atk.lift.at(-1)[1] > .5);
  assert.equal(read(1104).arrow.y, 0);
  assert.equal(read(1200).label.height, 512);
  assert.equal(read(1341).arrow, null);
  assert.equal(read(1199), null);
});
