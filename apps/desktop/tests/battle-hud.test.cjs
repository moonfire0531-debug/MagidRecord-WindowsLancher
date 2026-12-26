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

test('field layers retain native dimensions and sprites use their untrimmed pivots', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'armature-renderer.js'), 'utf8'), { window });
  const draw = [];
  const ctx = {
    save() {}, restore() {}, translate() {}, scale() {}, transform() {},
    drawImage(...args) { draw.push(args.slice(1)); },
  };
  const renderer = Object.create(window.BattleArmatureRenderer.prototype);
  const strip = (naturalHeight) => ({ naturalWidth: 2048, naturalHeight });
  Object.assign(renderer, {
    defaultCamX: 0, defaultCamY: 0, camera: { x: 0, y: 0, scale: 1 },
    bgScrollX: 0, shake: { x: 0, y: 0 },
    bgLayers: { far: strip(750), near: strip(368), ground: strip(540) },
  });
  renderer._drawParallaxBackground(ctx);
  // The canvas origin is at (512, 288), floor begins at y=178, fence ends at y=229.
  assert.deepEqual(draw.map(([x, y, , height]) => [x + 512, y + 288, height]), [
    [-512, -541, 750], [-512, -139, 368], [-512, 178, 540],
  ]);
  const sprite = { atlasKey: 'field', frame: {
    x: 4, y: 9, w: 60, h: 50, sourceW: 100, sourceH: 80, offsetX: 2, offsetY: 3,
  } };
  renderer._drawPoseSprites(ctx, { drawList: [{
    sprite, world: { a: 1, d: 1, b: 0, c: 0, tx: 0, ty: 0 }, alpha: 1, pivotX: .75, pivotY: 1,
  }] }, new Map([['field', {}]]));
  assert.deepEqual(draw.at(-1), [4, 9, 60, 50, -53, 12, 60, 50]);
});
