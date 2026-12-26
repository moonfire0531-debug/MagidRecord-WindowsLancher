/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rendererDir = path.resolve(__dirname, '../dist/renderer');

test('a slow background from a previous battle cannot replace the current field or carry a wave scroll', async () => {
  const pending = new Map();
  class TestImage {
    set src(url) { pending.set(url, () => this.onload()); }
  }
  const window = { MagiaArmatureCore: require('@magia/stage-live2d') };
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'armature-renderer.js'), 'utf8'), {
    window, Image: TestImage,
    document: { createElement: () => ({ getContext: () => null }) },
  });
  const renderer = new window.BattleArmatureRenderer({
    showGridPads: false,
    vfxPlayer: { clear() {}, update() {} },
  });
  const previous = renderer.setBackgroundLayers({ far: 'first' });
  renderer.lockedTargetPos = 1;
  renderer.triggerWaveScroll(440, .6);
  renderer.update(.2);
  assert.ok(renderer.bgScrollX > 0);
  renderer.resetBattlefield();
  const current = renderer.setBackgroundLayers({ near: 'second' });
  pending.get('second')();
  await current;
  const image = renderer.bgLayers.near;
  assert.ok(image);
  pending.get('first')();
  await previous;
  renderer.update(.5);
  assert.equal(renderer.bgLayers.far, null);
  assert.equal(renderer.bgLayers.near, image);
  assert.equal(renderer.lockedTargetPos, null);
  assert.equal(renderer.bgScrollX, 0);
});
