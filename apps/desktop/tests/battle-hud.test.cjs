/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const rendererDir = path.resolve(__dirname, '../dist/renderer');

function loadBattleHud() {
  const window = { MagiaBattleEngine: require('@magia/battle-engine'), MagiaArmatureCore: require('@magia/stage-live2d') };
  for (const script of ['battle-ui-textures.js', 'battle-stage.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(rendererDir, script), 'utf8'), { window });
  }
  return { tex: window.MagiaBattleUiTextures, stage: Object.create(window.DesktopBattleStage.prototype) };
}

test('unit details use battle artwork and keep timed effects distinct from rotating HUD icons', () => {
  const { tex, stage } = loadBattleHud();
  const u = { charId: 1502, cardId: 15025, miniCharId: 150200,
    raw: { _offlineDisplayCardId: 15024, diskId: 15025 } };
  assert.equal(stage._unitArtKey(u, 'portrait'), '15025:1502:150200:portrait');
  assert.equal(stage._unitArtKey(u, 'disc'), '15025:1502:150200:disc:15025');
  assert.equal(stage._unitArtKey(u, 'bust'), '15025:1502:150200:bust:15024');
  const rows = tex.statusDetails({
    barrierHp: 324,
    statusEffects: [
      { buffObject: 4, turnsLeft: null },
      { buffObject: 4, turnsLeft: 5 },
      { rawCode: 'IGNORE', condition: { name: 'CRITICAL' }, turnsLeft: 1 },
      { rawCode: 'IGNORE', condition: { name: 'UNKNOWN' }, turnsLeft: 2 },
      { condition: { name: 'BARRIER' }, turnsLeft: 0 },
    ],
  }, (k) => ({ '残ターン ∞': '剩余回合 ∞', '残ターン': '剩余回合', 'だけ無効化する': '点' })[k] || k);
  assert.deepEqual(Array.from(rows, (r) => [r.id, r.duration]), [
    [1006, '剩余回合 ∞'], [1006, '剩余回合 5'], [1062, '剩余回合 1'], [1090, '剩余回合 0'],
  ]);
  assert.match(rows.at(-1).description, /324点$/);
});

test('Connect swaps the acting pose only on a valid hover or a queued transfer', () => {
  const { stage } = loadBattleHud();
  const { CampSide } = require('@magia/battle-engine');
  const donor = { side: CampSide.PLAYER, pos: 5, canConnect: () => true };
  const receiver = { side: CampSide.PLAYER, pos: 3 };
  const queue = [];
  stage.engine = {
    getHand: () => [{ discId: 3, ownerPos: 5 }],
    getSelectedCommands: () => queue,
  };
  assert.equal(stage._queuedStance(donor), null, 'full CP alone must not start chanting');
  stage.discGesture = { owner: donor, hoveredPos: 3 };
  assert.equal(stage._queuedStance(donor), 'connect');
  assert.equal(stage._queuedStance(receiver), 'attack');
  stage.discGesture = null;
  assert.equal(stage._queuedStance(donor), null);
  queue.push({ kind: 'DISC', discId: 3, connectDonorPos: 5, connectReceiverPos: 3 });
  assert.equal(stage._queuedStance(donor), 'connect');
  assert.equal(stage._queuedStance(receiver), 'attack');
  queue.push({ kind: 'DOPPEL', casterPos: 3 });
  assert.equal(stage._queuedStance(receiver), 'doppel');
  stage.turnView = {};
  assert.equal(stage._queuedStance(donor), null);
  assert.equal(stage._queuedStance(receiver), null);
});

test('unit indicator rotates net passives, positive effects and ailments in independent slots', () => {
  const { tex, stage } = loadBattleHud();
  const snap = {
    buffs: { 1: 100, 2: 225, 5: 400, 10: -100, 12: 100 },
    dyingBuffs: { 1: 100 },
    statusEffects: [
      { rawCode: 'BUFF', buffObject: 5 },
      { rawCode: 'IGNORE', condition: { name: 'CRITICAL' } },
      { rawCode: 'CONDITION_GOOD', condition: { name: 'IMITATE_ATTRIBUTE' } },
      { rawCode: 'CONDITION_BAD', condition: { name: 'BURN' } },
      { rawCode: 'CONDITION_BAD', condition: { name: 'BURN' } },
    ],
  };
  assert.deepEqual(Array.from(tex.statusIconGroups(snap), (ids) => Array.from(ids)),
    [[1002, 1008, 1065, 1070, 1091], [1062, 1079], [1023]]);
  assert.equal(tex.resolveStatusIconId({ rawCode: 'IGNORE', condition: { name: 'BURN' } }), 0);
  assert.equal(tex.resolveStatusIconId({ rawCode: 'CONDITION_GOOD', condition: { name: 'CRITICAL' } }), 1032);
  stage.statusIconTime = 2.1;
  const html = stage._statusSlots(snap);
  assert.equal((html.match(/class="is-current"/g) || []).length, 3);
  for (const icon of [1008, 1079, 1023]) {
    assert.match(html, new RegExp('is-current" src="[^"]+icon_status_' + icon));
  }
});

test('purple overcharge fills the full track at either 150 or 200 MP', () => {
  const { stage } = loadBattleHud();
  for (const maxMp of [1500, 2000]) {
    const widths = (mp) => Array.from(stage._mpLayers({ mp, maxMp }).matchAll(/width:([\d.]+)%/g), (m) => Number(m[1]));
    assert.deepEqual(widths(500), [50]);
    assert.deepEqual(widths(1000), [100]);
    assert.deepEqual(widths((maxMp + 1000) / 2), [100, 50]);
    assert.deepEqual(widths(maxMp), [100, 100]);
  }
});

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

test('ground markers reuse their timeline, switch on hover and clear across waves', () => {
  const core = require('@magia/stage-live2d');
  const window = { MagiaArmatureCore: core };
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'armature-renderer.js'), 'utf8'), {
    window, document: { createElement: () => ({ getContext: () => null }) },
  });
  const renderer = new window.BattleArmatureRenderer({
    showGridPads: false, vfxPlayer: { clear() {}, update() {} },
  });
  const movements = ['enemy_marker_01', 'connect_marker_02', 'connect_marker_01',
    'connect_marker_03', 'player_marker_01', 'player_marker_03'];
  renderer.markerAsset = { armature: core.parseExportJsonArmature({
    armature_data: [{ name: 'marker', bone_data: [{ name: 'root', display_data: [] }] }],
    animation_data: [{ mov_data: movements.map(name => ({ name, dr: 60, sc: 1, mov_bone_data: [] })) }],
  }, {}) };
  const markers = renderer.groundMarkers;
  const clip = (key) => markers.get(key)?.instance;
  renderer.lockedTargetPos = 2;
  renderer.connectEligiblePosSet.add(3);
  renderer.update(.1);
  const candidate = clip('player:3');
  assert.equal(clip('enemy:2').movementName, 'enemy_marker_01');
  assert.equal(candidate.movementName, 'connect_marker_02');
  renderer.update(0);
  assert.equal(candidate.elapsedFrames, 6);
  renderer.update(.1);
  assert.equal(candidate.elapsedFrames, 12);
  renderer.connectHoverPos = 3;
  renderer.lockedTargetPos = 7;
  renderer.update(.1);
  assert.equal(clip('enemy:2'), undefined);
  assert.equal(clip('enemy:7').movementName, 'enemy_marker_01');
  assert.equal(clip('player:3'), candidate);
  assert.equal(candidate.movementName, 'connect_marker_01');
  assert.equal(candidate.elapsedFrames, 6);
  renderer.connectEligiblePosSet.clear();
  renderer.update(.1);
  assert.equal(candidate.movementName, 'connect_marker_03');
  renderer.update(.5);
  renderer.update(.5);
  assert.equal(markers.size, 1);
  renderer.connectPairPosSet.add(3).add(5);
  renderer.update(.1);
  assert.equal(clip('player:3').movementName, 'connect_marker_01');
  assert.equal(clip('player:5').movementName, 'connect_marker_01');
  renderer.connectPairPosSet.clear();
  renderer.attackMarkerPos = 5;
  renderer.update(.1);
  assert.equal(clip('player:5').movementName, 'player_marker_01');
  renderer.clearAvatars();
  renderer.update(.1);
  assert.equal(markers.size, 0);
});

test('native loading tips preserve the selected picture or translated two-line text', () => {
  const { stage } = loadBattleHud();
  const el = { style: {}, classList: { remove() {} } };
  stage.els = { tipsOverlay: el };
  stage._showTipsOverlay({ type: 1, image: 'tips_21001.png' });
  assert.match(el.innerHTML, /tips-bg\?id=21001"/);
  assert.match(el.innerHTML, /battle-tips-runner/);
  stage._showTipsOverlay({ type: 0, title: '提示', text: '<第一行>@第二行' });
  assert.doesNotMatch(el.innerHTML, /battle-tips-graphic/);
  assert.match(el.innerHTML, /&lt;第一行&gt;\n第二行/);
});

test('skill name leads the cast and a replaced session cannot emit the old voice or light', async () => {
  const { stage } = loadBattleHud();
  const events = [];
  const ticket = { artUnitName: 'test', actionResult: { actorUniqueId: 5 } };
  const avatar = { side: 'player', worldX: 30, worldY: 22, align: 2 };
  const unit = { side: require('@magia/battle-engine').CampSide.PLAYER };
  let resume;
  Object.assign(stage, {
    active: true, sessionSeq: 2, _t: text => text,
    _playHud(key, clip, options) { events.push([key, clip, options.name]); return 2517; },
    _sleep(ms) { events.push(ms); return new Promise(resolve => { resume = resolve; }); },
    _playSeSafe() { events.push('se'); },
    _findUnitByUniqueId() { return unit; },
    _playUnitVoiceType(actor) { assert.equal(actor, unit); events.push('voice'); },
    vfxPlayer: { playNamedVfx(...args) { events.push(args); } },
  });
  const first = stage._playSkillCue(ticket, avatar, true, 2);
  assert.deepEqual(events, [['skill', 'action', 'test'], 1000]);
  resume();
  assert.equal(await first, 700);
  assert.deepEqual(events.slice(2), ['se', 'voice', ['ef_battle1000', 30, -58, 'front', 2]]);
  const stale = stage._playSkillCue(ticket, avatar, true, 2);
  stage.sessionSeq++;
  events.length = 0;
  resume();
  assert.equal(await stale, 0);
  assert.deepEqual(events, []);
});

test('HUD particles respect the portrait layer, freeze on redraw and outlive their emitting bone', () => {
  const seen = [];
  class Emitter {
    constructor(config) { this.id = config.id; this.time = 0; }
    syncActive(value) { this.active = value; }
    step(x, y, dt) { this.time += dt; }
    draw() { seen.push([this.id, this.active, Math.round(this.time * 60)]); }
  }
  const window = { CocosParticleEmitter: Emitter };
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'battle-hud-effects.js'), 'utf8'), { window });
  const hud = Object.create(window.BattleHudEffects.prototype);
  hud.ctx = { save() {}, transform() {}, restore() {} };
  const fx = { key: 'cutin', elapsed: .1, asset: { particles: {
    back: { config: { id: 'back' }, img: {} }, front: { config: { id: 'front' }, img: {} },
  } } };
  const slots = ['front', 'back'].map((plist, i) => ({
    boneName: 'emit' + i, plist, world: {}, alpha: 1, z: i ? 2 : 6,
  }));
  hud._updateParticles(fx, slots, .1);
  hud._updateParticles(fx, slots, 0);
  hud._drawParticles(fx, -Infinity, 4);
  hud._drawParticles(fx, 4, Infinity);
  assert.deepEqual(seen, [['back', true, 6], ['front', true, 6]]);
  hud._updateParticles(fx, [], .1);
  hud._drawParticles(fx, 4, Infinity);
  assert.deepEqual(seen.at(-1), ['front', false, 12]);
});

test('Charge survives selection resets, transitions to two digits and clears on release', () => {
  class Instance {
    constructor(_, options) { this.loop = options.loop; }
    advance() { this.finished = !this.loop; }
  }
  const window = { MagiaArmatureCore: { ArmatureInstance: Instance } };
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'battle-hud-effects.js'), 'utf8'), { window });
  const fx = Object.create(window.BattleHudEffects.prototype);
  const movements = { get: () => ({ durationFrames: 81, speedScale: 1 }) };
  Object.assign(fx, { assets: new Map([['charge', { armature: { movements } }]]),
    ctx: { clearRect() {} }, light: { clearRect() {} }, active: new Map(), _draw() {} });
  fx.setCharge(9);
  fx.clear();
  assert.equal(fx.active.get('charge').clip, 'ef_qb_cg_00_stay');
  fx.setCharge(10, true);
  assert.equal(fx.active.get('charge').clip, 'ef_qb_cg_10_in');
  fx.tick(2);
  assert.equal(fx.active.get('charge').clip, 'ef_qb_cg_10_stay');
  fx.setCharge(0, true);
  assert.equal(fx.active.get('charge').clip, 'ef_qb_cg_10_out');
  fx.tick(2);
  assert.equal(fx.active.size, 0);
});

test('same-colour chains and Puella combos choose one scene with the correct party slots', async () => {
  const { stage } = loadBattleHud();
  const { CampSide } = require('@magia/battle-engine');
  const actor = { align: 2 };
  const donor = { align: 4 };
  const clips = [];
  Object.assign(stage, {
    turnView: { state: { selectedCommands: [{ donor }, {}, {}], hand: [] } },
    engine: { model: { playerCamp: { getUnitById: () => actor } } },
    diagnostics: { comboBannerCount: 0 },
    _playSeSafe() {}, _sleep: async () => {},
    _commandArt: (cmd) => ({ unit: actor, meta: {}, donor: cmd.donor }),
    _cutinCard: (u) => ({ art: u }), _discPortrait: (u) => u, _hudImage: (url) => url,
    _playHud: (scene, clip, { slots }) => { clips.push(clip); return 1000; },
  });
  const slots = stage._comboSlots({ isPuella: true, puellaUnitUniqueId: 1 });
  assert.equal(slots.sp_chara_01, actor);
  assert.equal(slots.sp_cd_01_03, donor);
  assert.equal(slots.sp_cd_01_receiver, actor);
  for (const [isPuella, sameColor] of [[false, 'NONE'], [false, 'BLAST'], [true, 'NONE'], [true, 'ACCELE']]) {
    await stage._playComboCue({ isPuella, sameColor }, CampSide.PLAYER);
  }
  assert.deepEqual(clips, ['chain_range', 'chara_combo', 'sp_accele_combo']);
});

test('attack zoom is relative to the shot and keeps the current subject in frame', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'armature-renderer.js'), 'utf8'), { window });
  const renderer = Object.create(window.BattleArmatureRenderer.prototype);
  renderer.camera = { x: 0, y: 0, scale: 1 };
  const actor = { side: 'player', visible: true };
  const target = { side: 'enemy', visible: true };
  renderer.focusAttack(actor.side, 82, 70, new Set(), actor, 0);
  renderer.zoomAttack(120, 0, false);
  assert.deepEqual([renderer.camera.x, renderer.camera.y, renderer.camera.scale], [82, 70, 1.8]);
  assert.equal(renderer.isInShot(target), false);
  renderer.focusAttack(target.side, -120, 50, new Set([2]), actor, 0);
  assert.equal(renderer.isInShot(actor), true, 'melee attacker must remain visible');
  assert.equal(renderer.isInShot(target), true);
  actor.vanished = true;
  assert.equal(renderer.isInShot(actor), false);
});

test('skill controls and pause cannot dismiss a cinematic or skip the following action', () => {
  const { stage } = loadBattleHud();
  const tap = { button: 0, isPrimary: true, target: { closest: () => null } };
  stage.skillMovieState = { active: false };
  assert.equal(stage._canSkipSkillAt(tap), false);
  stage.activeSkillDirector = { allowTapSkip: true };
  assert.equal(stage._canSkipSkillAt(tap), true);
  assert.equal(stage._canSkipSkillAt({ ...tap, button: 2 }), false);
  assert.equal(stage._canSkipSkillAt({ ...tap, isPrimary: false }), false);
  assert.equal(stage._canSkipSkillAt({ ...tap, target: { closest: (css) => css.includes('button') } }), false);
  stage.presentationPaused = true;
  assert.equal(stage._canSkipSkillAt(tap), false);
  stage.activeSkillDirector = null;
  stage.presentationPaused = false;
  stage.skillMovieState.active = true;
  assert.equal(stage._canSkipSkillAt(tap), true);
});

test('field cut uses the emitting skill atlas, formation center and authored camera track', () => {
  const { stage } = loadBattleHud();
  const core = require('@magia/stage-live2d');
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'armature-renderer.js'), 'utf8'), { window });
  const renderer = stage.armatureRenderer = Object.create(window.BattleArmatureRenderer.prototype);
  renderer.camera = { x: 0, y: 0, scale: 1 };
  const avatar = { side: 'player', id: 'caster' };
  const asset = { armature: { movements: new Set(['Out01']) } };
  const overlays = [];
  renderer.playSkillOverlay = (...args) => overlays.push(args);
  stage._handleSpatialPlayEvent({ spatialMode: 'f', spatialIndex: 4, clip: 'Out01' }, { avatar, overlay: { asset } }, true);
  assert.equal(overlays.length, 1);
  const [src, clip, opts] = overlays[0];
  assert.equal(src, asset);
  assert.equal(clip, 'Out01');
  const point = core.getGridWorldPos('enemy', 5);
  assert.deepEqual([opts.x, opts.y, opts.scale, opts.useCamera], [point.worldX, point.worldY, core.FIELD_UNIT_SCALE, true]);
  const owner = { ...opts, instance: { evaluatePose: () => ({ boneWorldMats: new Map([['camera', { tx: -120, ty: 325 }]]) }) } };
  // The two 150200 field sequences share a 1.5x opening shot.
  for (const [keys, expected] of [
    [[50, 200, 50, 100, 70], [.75, 1.5, .75, .75, .525]],
    [[90, 100, 80], [1.35, 1.35, 1.08]],
  ]) {
    renderer.moveCamera(0, 0, 1.5, 0);
    keys.forEach((scalePct, index) => {
      assert.equal(renderer.setSkillCamera(owner, { scalePct, durationSec: index === 1 ? .4 : 0 }), true);
      assert.ok(Math.abs(renderer.camera.toScale - expected[index]) < .001);
    });
    assert.deepEqual([renderer.camera.x, renderer.camera.y], [-120, 325]);
  }
  assert.equal(renderer.setSkillCamera(owner, { targetExpr: 'missing' }), false);
  assert.equal(renderer.setSkillCamera({ ...owner, useCamera: false }, {}), false);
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

test('avoidance is visible on virtual contact only once, with no normal hit or damage pose', async () => {
  const { stage } = loadBattleHud();
  const { SkillCode } = require('@magia/battle-engine');
  const hits = [
    { targetUniqueId: 8, isMiss: true },
    { targetUniqueId: 7, isEvade: true },
    { targetUniqueId: 6, isProtected: true },
    { targetUniqueId: 5, isBarrierBlocked: true },
    { targetUniqueId: 4, isResisted: true, artId: 66, artCode: SkillCode.DEBUFF },
    { targetUniqueId: 1, isReflected: true, artId: 66 },
    { targetUniqueId: 2, isResisted: true, artIdIgnored: 12, artCode: SkillCode.CONDITION_BAD },
  ];
  const ticket = { actionResult: { results: hits, protectUnitUniqueId: 5 } };
  const labels = [], effects = [], sounds = [];
  Object.assign(stage, {
    stageMode: 'sd', hitUids: new Set(), shadowByUid: new Map(),
    hudEffects: { loadCaption: async id => id, playCaption: (uid, id) => labels.push([uid, id]) },
    vfxPlayer: { playNamedVfx: name => effects.push(name) },
    armatureRenderer: { getAvatar: () => ({ worldX: 0, worldY: 0, side: 'enemy' }),
      playClip: () => assert.fail('no flinch on a blocked hit') },
    _playSeSafe: sound => sounds.push(sound),
    _spawnSpriteNumberPopup: () => assert.fail('no damage number on a blocked hit'),
  });
  const pb = { hits, ticket, hitCues: await stage._prepareHitCues([ticket]),
    emittedHitIndices: new Set(), appliedDamageByHitIdx: new Map() };
  for (const command of [{ daOn: false }, { daOn: false }, {}, {}]) {
    hits.forEach((_, i) => stage._presentHitSegment(pb, i, command));
    assert.deepEqual(labels, [[8, 'miss'], [7, 1304], [5, 1323], [5, 1345], [4, 1346], [2, 1341]]);
    assert.equal(pb.emittedHitIndices.size, command.daOn === false ? 0 : hits.length);
  }
  assert.deepEqual(effects, ['ef_hit0017', 'ef_hit0019']);
  assert.deepEqual(sounds, ['3221', '3215', '3220']);
  assert.equal(stage.hitUids.size, 0);
});

test('simultaneous hit captions stagger per recipient and never render before their own start', () => {
  const draws = [];
  const window = { BattleSkillEffects: { drawCaption: (_c, _l, asset) => draws.push(asset) } };
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'battle-hud-effects.js'), 'utf8'), { window });
  const fx = Object.create(window.BattleHudEffects.prototype);
  Object.assign(fx, { renderer: { getAvatar: () => ({}), camera: { scale: 1 }, worldToScreen: () => ({}) },
    active: new Map(), ctx: { clearRect() {} }, light: { clearRect() {} } });
  fx.playCaption(2, 'protect');
  fx.playCaption(2, 'barrier');
  fx.playCaption(3, 'miss');
  fx.tick(.25);
  assert.deepEqual(draws, ['protect', 'miss']);
  draws.length = 0;
  fx.tick(.45);
  assert.deepEqual(draws, ['barrier']);
  fx.tick(.55);
  assert.equal(fx.active.size, 0);
});

test('damage segments spend the ticket once and lethal hits retire the target on the real impact', () => {
  const { stage } = loadBattleHud();
  const fatal = { uniqueId: 9, isBody: true, hp: 0, isDead: true };
  const pb = stage.activeTicketPlayback = {
    ticket: { afterSnapshots: [fatal] },
    hits: [{ targetUniqueId: 9, damage: 127, gaugeHp: 0, isCritical: true }],
    emittedHitIndices: new Set(), appliedDamageByHitIdx: new Map(),
  };
  const amounts = [], defeated = [];
  stage.hitUids = new Set();
  stage.shadowByUid = new Map([[9, { hp: 100, isDead: false }]]);
  stage._renderBattlefield = stage._renderBossHpBar = () => {};
  stage._presentDefeat = (id) => defeated.push(id);
  stage._spawnSpriteNumberPopup = (id, amount) => amounts.push(amount);
  stage._handleAttackFrameEvent({ daOn: false });
  assert.equal(stage.shadowByUid.get(9).hp, 100);
  assert.deepEqual(amounts, []);
  assert.equal(stage.hitUids.size, 0);
  stage._handleAttackFrameEvent({ hitRatePct: 5 });
  assert.equal(stage.shadowByUid.get(9).hp, 94);
  stage._handleAttackFrameEvent({ hitRatePct: 50 });
  assert.equal(stage.shadowByUid.get(9).hp, 30);
  assert.deepEqual(defeated, []);
  stage._handleAttackFrameEvent({});
  stage._handleAttackFrameEvent({});
  stage._presentHitSegment(pb, 0, {});
  assert.deepEqual(amounts, [6, 64, 57]);
  assert.deepEqual(defeated, [9]);
  assert.equal(stage.shadowByUid.get(9), fatal);
});

test('ticket flush spends only remaining damage and preserves a surviving unit', () => {
  const { stage } = loadBattleHud();
  const pb = {
    ticket: { afterSnapshots: [{ uniqueId: 3, isBody: true, hp: 1, isDead: false }] },
    hits: [{ targetUniqueId: 3, damage: 200, gaugeHp: 0, isGuts: true }],
    emittedHitIndices: new Set(), appliedDamageByHitIdx: new Map(),
  };
  stage.hitUids = new Set();
  stage.shadowByUid = new Map([[3, { hp: 100, isDead: false }]]);
  stage._presentDefeat = () => assert.fail('survivor must remain visible');
  const amounts = [], tags = [];
  stage._spawnSpriteNumberPopup = (id, amount) => amounts.push(amount);
  stage._spawnUnitPopup = (id, tag) => tags.push(tag);
  stage._presentHitSegment(pb, 0, { hitRatePct: 40 });
  assert.deepEqual(tags, []);
  stage._presentHitSegment(pb, 0, {});
  assert.deepEqual(amounts, [80, 120]);
  assert.deepEqual(tags, ['GUTS!']);
  assert.equal(stage.shadowByUid.get(3).isDead, false);
});

test('continue previews only a valid free-stone debit, even if the paid balance covers it', () => {
  const { stage } = loadBattleHud();
  const quote = (free, status = 200) => stage._continueQuote({ status, body: {
    resultCode: 'success', userItemList: [
      { itemId: 'PRESENTED_MONEY', environmentId: 'OTHER', quantity: 50 },
      { itemId: 'MONEY', quantity: 8 },
      { itemId: 'PRESENTED_MONEY', environmentId: 'COMMON', quantity: free },
    ],
  } });
  const enough = quote(5);
  assert.equal(enough.canAfford, true);
  const html = stage._continueBalances(enough);
  assert.match(html, /st-total"><span>13<.*?class="changed">8</);
  assert.match(html, /st-free"><span>5<.*?class="changed">0</);
  assert.equal(quote(4).canAfford, false);
  assert.doesNotMatch(stage._continueBalances(quote(4)), /changed|arrow_pink/);
  assert.equal(quote(25, 500).canAfford, false);
  assert.equal(quote(NaN).canAfford, false);
  assert.equal(stage._continueQuote(null).canAfford, false);
});

test('the loss overlay stops before a restored party becomes playable, including fully faded avatars', async () => {
  const { stage } = loadBattleHud();
  const { BattleClock } = require('@magia/stage-live2d');
  const events = [];
  const avatar = { dead: true, vanished: true };
  const classList = { add() {}, remove() {} };
  Object.assign(stage, {
    active: true, isSettling: true, speedLevel: 3,
    battleClock: new BattleClock(), els: { selectedQueue: { classList } }, rootEl: { classList },
    engine: { model: { playerCamp: { getLivingBodies: () => [{ uniqueId: 1 }] } } },
    armatureRenderer: { getAvatar: (id) => id === 1 && avatar },
    hudEffects: { stop(key) { events.push('stop ' + key); } },
    _playHud(key, clip) { events.push(clip); return 1200; },
    _playSeSafe() {}, _sleep: async () => {}, _syncShadowsFromLiveModel() {},
    _restoreAvatarIdle(uid) {
      assert.equal(uid, 1);
      assert.equal(avatar.dead || avatar.vanished, false);
      events.push('idle');
    },
    _persistStartSave() { events.push('persist'); },
    _renderAll() {}, _playTurnCue() { events.push('turn'); },
  });
  stage.battleClock.setRapidScale(3);
  await stage._playGameOver(false);
  assert.equal(stage.battleClock.rapidScale, 1);
  assert.ok(!stage._canChooseAction());
  stage._restoreContinuedParty();
  assert.equal(stage.battleClock.rapidScale, 3);
  assert.ok(stage._canChooseAction());
  assert.deepEqual(events, ['game_over', 'stop defeat', 'idle', 'persist', 'turn']);
  await stage._playGameOver(true);
  assert.deepEqual(events.slice(-2), ['stop charge', 'arena_lose']);
});

test('victory shows the finisher and pairs the translated line with its assigned voice at normal speed', async () => {
  const { stage } = loadBattleHud();
  const finisher = { uniqueId: 8, charId: 1502, raw: { endMessageId: 45, endMessage: 'line' } };
  const leader = { uniqueId: 1, leader: true, raw: {} };
  const events = [];
  const avatar = { id: 8, asset: { armature: { movements: new Map([['reaction', {}]]) } } };
  const classList = { add() {} };
  Object.assign(stage, {
    engine: { model: { playerCamp: { getLivingBodies: () => [leader, finisher] } } },
    rootEl: { classList }, els: { selectedQueue: { classList } },
    battleClock: { setRapidScale(x) { events.push(['rapid', x]); } },
    armatureRenderer: {
      moveCamera() {}, getAvatar(uid) { return uid === 8 ? avatar : null; },
      playClip(id, clip) { events.push([clip, id]); },
    },
    _cutinCard: (u) => ({ name: u.charId }),
    _playHud(key, clip, { stay, card }) {
      events.push(card ? [clip, card.name, card.message] : [clip, stay]);
      return 3183;
    },
    _playSeSafe(key) { events.push(['se', key]); },
    mediaRuntime: { playVoice(key) { events.push(['voice', key]); } },
    lastVoiceNumByUid: new Map(), stageMode: 'sd', _lastAttackPlayerUid: 8,
    _sleep: async (ms) => { events.push(['sleep', ms]); },
    isSettling: true, speedLevel: 3, preferredSpeed: 3, sessionSeq: 5,
    i18nExact: { line: '一@二' },
  });
  await stage._playBattleClear(5, false);
  assert.deepEqual(events, [
    ['rapid', 1], ['reaction', 8], ['sleep', 1000], ['battle_clear_in', 'battle_clear_stay'],
    ['se', '2016'], ['action', 1502, '一\n二'], ['sleep', 2800],
    ['voice', 'vo_char_1502_00_45'], ['sleep', 1860],
  ]);
  stage.toggleAuto();
  stage.cycleSpeed();
  assert.equal(stage.speedLevel, 3);
  assert.equal(stage.preferredSpeed, 3);
  assert.ok(!stage.autoEnabled);

  events.length = 0;
  stage._sleep = async (ms) => { if (ms === 2800) stage.sessionSeq++; };
  await stage._playBattleClear(5, true);
  assert.ok(events.some(([clip]) => clip === 'battle_a_win_in'));
  assert.ok(events.every(([key]) => key !== 'voice'), 'stale settlement must not interrupt the next battle');
});

test('treasure comes only from assigned enemy drops and retains the highest rarity', () => {
  const { stage } = loadBattleHud();
  const enemy = { side: require('@magia/battle-engine').CampSide.ENEMY, raw: {} };
  stage._findUnitByUniqueId = () => enemy;
  stage.engine = { model: { isArena: () => false } };
  const drops = [];
  const sounds = [];
  stage.stageMode = 'sd';
  stage.hudEffects = { playTreasure(uid, rarity) { drops.push([uid, rarity]); return true; } };
  stage._playSeSafe = (key) => sounds.push(key);
  stage.chestDropCount = stage.chestRarity = 0;
  stage._getUnitCenterLogical = () => null;
  stage._renderTreasure = () => {};
  stage._presentDefeat(9);
  assert.equal(stage.chestDropCount, 0);
  enemy.partUnits = [{ raw: { dropItemType: 'BOX_SILVER' } }];
  stage._presentDefeat(10);
  assert.equal(stage.chestDropCount, 1);
  assert.equal(stage.chestRarity, 1);
  enemy.raw.dropItemType = 'BOX_BRONZE';
  enemy.partUnits = [];
  stage._presentDefeat(11);
  assert.equal(stage.chestDropCount, 2);
  assert.equal(stage.chestRarity, 1);
  stage.engine.model.isArena = () => true;
  stage._presentDefeat(12);
  assert.equal(stage.chestDropCount, 2);
  assert.deepEqual(drops, [[10, 1], [11, 0]]);
  assert.deepEqual(sounds, ['2014', '2014']);
});

test('simultaneous drops follow the field but retain their own defeat coordinates', () => {
  const window = { MagiaArmatureCore: { ArmatureInstance: class {} } };
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'battle-hud-effects.js'), 'utf8'), { window });
  const fx = Object.create(window.BattleHudEffects.prototype);
  const av = { worldX: -152, worldY: 167 };
  const movements = { get: () => ({ durationFrames: 91, speedScale: 1 }) };
  Object.assign(fx, { renderer: { getAvatar: () => av }, active: new Map(),
    assets: new Map([['treasure', { armature: { movements } }]]) });
  assert.ok(fx.playTreasure(5, 2));
  av.worldX = -435;
  assert.ok(fx.playTreasure(6, 0));
  assert.deepEqual([...fx.active.values()].map(({ clip, options: o }) => [clip, o.x, o.y]),
    [['treasure_02', -152, 166], ['treasure_00', -435, 166]]);
});

test('native skill panels keep each side separate and deduplicate procs by their source', () => {
  const { stage } = loadBattleHud();
  const { CampSide } = require('@magia/battle-engine');
  stage.stageMode = 'sd';
  stage.i18nExact = { 'Blast Up': 'Blast 增强' };
  const support = { side: CampSide.PLAYER, formationSkills: [], artActs: [],
    memorias: [{ id: 1, name: 'Blast Up', description: 'Blast MP +5' }] };
  stage._findUnitByUniqueId = (id) => id === 7 ? support : { ...support, side: CampSide.ENEMY };
  const panels = stage._indicateCards([
    { indicateType: 10, unitUniqueId: 7, artUnitName: 'Puella Combo' },
    { indicateType: 3, unitUniqueId: 7, artUnitId: 1, artUnitName: 'Blast Up' },
    { indicateType: 4, unitUniqueId: 7, artUnitId: 1, artUnitName: 'Blast Up' },
    { indicateType: 4, unitUniqueId: 8, artUnitId: 2, artUnitName: 'Barrier' },
  ]);
  assert.equal(panels.right.length, 1);
  assert.equal(panels.right[0].name, 'Blast 增强');
  assert.equal(panels.right[0].description, 'Blast MP +5');
  assert.equal(panels.left[0].name, 'Barrier');
});

test('the quest speed limit clamps playback without losing the saved three-speed preference', () => {
  const { stage } = loadBattleHud();
  const { BattleClock } = require('@magia/stage-live2d');
  const rawInput = { canTripleSpeed: false };
  const video = {};
  Object.assign(stage, { preferredSpeed: 3, diagnostics: {}, engine: { model: { rawInput } },
    skillMovieState: { active: true }, battleClock: new BattleClock(),
    els: { skillMovieVideo: video, speedLabel: {} } });
  stage.setSpeed(stage.preferredSpeed);
  assert.equal(stage.battleClock.rapidScale, 2);
  assert.equal(video.playbackRate, 2);
  assert.equal(stage.els.speedLabel.textContent, '×2.0');
  assert.equal(stage.preferredSpeed, 3);
  rawInput.canTripleSpeed = true;
  stage.setSpeed(stage.preferredSpeed);
  assert.equal(video.playbackRate, 3);
  rawInput.canTripleSpeed = false;
  stage.setSpeed(2);
  stage.cycleSpeed();
  assert.equal(stage.preferredSpeed, 1);
  assert.equal(stage.battleClock.rapidScale, 1);
  delete rawInput.canTripleSpeed;
  stage.cycleSpeed();
  stage.cycleSpeed();
  assert.equal(stage.battleClock.rapidScale, 3);
});

test('timed hit effects stay on the battle clock through pause and rapid mode changes', () => {
  const { stage } = loadBattleHud();
  const anim = { pause() { this.paused = true; } };
  let removed = false;
  Object.assign(stage, { active: true, engine: {}, speedLevel: 1, _lastTickMs: 0, presentationTimers: new Set() });
  stage._playTimedEffect({ getAnimations: () => [anim], remove() { removed = true; } }, 400);
  assert.equal(anim.paused, true);
  stage._tickStage2A(100);
  stage.presentationPaused = true;
  stage._tickStage2A(1200);
  assert.equal(anim.currentTime, 100);
  stage.presentationPaused = false;
  stage.speedLevel = 2;
  stage._tickStage2A(1300);
  assert.equal(anim.currentTime, 300);
  assert.equal(removed, false);
  stage._tickStage2A(1350);
  assert.equal(removed, true);
  assert.equal(stage.presentationTimers.size, 0);
});

test('field numbers are centered on the head, follow the native slots and stagger repeated strikes', () => {
  const window = { MagiaArmatureCore: { ArmatureInstance: class {} } };
  vm.runInNewContext(fs.readFileSync(path.join(rendererDir, 'battle-hud-effects.js'), 'utf8'), { window });
  const fx = Object.create(window.BattleHudEffects.prototype);
  const frames = new Map(Array.from({ length: 10 }, (_, i) => ['da_nm0' + i + '.png', i + 1]));
  const movements = { get: () => ({ durationFrames: 52, speedScale: 1 }) };
  const avatar = { lastPose: { anchors: { point_top: { x: 100, y: 240 } } } };
  Object.assign(fx, { assets: new Map([['number', { armature: { movements, frames } }]]),
    renderer: { getAvatar: () => avatar }, active: new Map() });
  assert.equal(fx.playNumber(7, 50091, 'da_nm', 'weak'), true);
  assert.equal(fx.playNumber(7, 60, 'da_nm', 'dmg'), true);
  assert.equal(fx.playNumber(8, 70, 'da_nm', 'dmg'), true);
  assert.equal(fx.playNumber(8, 9, 'missing', 'dmg'), false);
  const [hit, arrow, follow, other] = [...fx.active.values()];
  assert.deepEqual([hit.options.x, hit.options.y, arrow.clip, follow.delay, other.delay], [100, 264, 'up', .2, 0]);
  const slots = [0, 1].map(index => ({ boneName: 'num' + index, world: { tx: 105 - 30 * index } }));
  const drawList = fx._numberSprites(slots, hit.options.digits);
  assert.deepEqual(Array.from(drawList, s => s.world.tx), [60, 30, 0, -30, -60]);
  assert.deepEqual(Array.from(drawList, s => s.sprite), [2, 10, 1, 1, 6]);
  assert.equal(slots[0].world.tx, 105);
});

test('queue bonuses follow each disc independently of the first Accele banner', () => {
  const { stage } = loadBattleHud();
  const { DiscType: DT } = require('@magia/battle-engine');
  const queue = { classList: { add() {}, remove() {} }, querySelectorAll: () => [] };
  stage.els = { selectedQueue: queue };
  stage.stageMode = 'sd';
  stage._discLayers = () => '';
  const render = (...types) => {
    stage.engine = {
      model: { playerCamp: { getUnitById: () => ({}), getUnitByPos: () => ({}) } },
      getHand: () => types.map((discType, discId) => ({ discType, discId })),
      getSelectedCommands: () => types.map((type, discId) => ({ kind: type === DT.DOPPEL ? 'DOPPEL' : 'DISC', discId })),
    };
    stage._renderSelectedQueue();
    return [...queue.innerHTML.matchAll(/class="battle-sq-bonus-tag"[^>]+alt="([^"]+)"/g)].map(m => m[1]);
  };
  assert.deepEqual(render(DT.BLAST_HORIZONTAL, DT.CHARGE, DT.ACCELE), ['Magia提升']);
  assert.doesNotMatch(queue.innerHTML, /plate_first_mp_bonus/);
  assert.deepEqual(render(DT.DOPPEL, DT.ACCELE, DT.BLAST_VERTICAL), ['Magia提升', '伤害提升']);
  assert.deepEqual(render(DT.ACCELE, DT.CHARGE), []);
  assert.match(queue.innerHTML, /plate_first_mp_bonus/);
  assert.deepEqual(render(DT.BLAST_HORIZONTAL, DT.BLAST_SLASH, DT.BLAST_BACKSLASH), ['伤害提升', '伤害提升']);
});

test('a cancelled skill video cannot restart or stop the following movie, and speed changes reach the video', async () => {
  const { stage } = loadBattleHud();
  const classList = { add() {}, remove() {}, toggle() {} };
  const pending = [];
  const video = {
    classList, load() {}, pause() {}, removeAttribute() {},
    play: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  };
  Object.assign(stage, {
    els: { skillMovieVideo: video, skillMovieOverlay: { classList } },
    diagnostics: { skillMoviePlayedCount: 0, skillMovieSkipCount: 0 },
    presentationTimers: new Set(), skillMovieState: { active: false },
    speedLevel: 1, _captureSkillMovieFreezeFrame() {},
  });
  const first = stage.playSkillMovie({ ok: true, parts: [{ url: 'frame-1' }, { url: 'stale' }] });
  const second = stage.playSkillMovie({ ok: true, parts: [{ url: 'frame-2' }] });
  pending[0].reject(new Error('interrupted by a new clip'));
  await first;
  assert.equal(pending.length, 2);
  assert.equal(video.src, 'frame-2');
  assert.equal(stage.skillMovieState.active, true);
  assert.equal(video.muted, false);
  stage.setSpeed(3);
  assert.equal(video.playbackRate, 3);
  pending[1].resolve();
  stage.skipActiveSkillPresentation();
  await second;
  assert.equal(stage.skillMovieState.active, false);
  assert.equal(stage.diagnostics.skillMovieSkipCount, 1);
  assert.equal(stage.presentationTimers.size, 0);
});

test('buff captions are grouped by recipient and end before the next action', async () => {
  const { tex, stage } = loadBattleHud();
  const { TicketType, CampSide } = require('@magia/battle-engine');
  assert.equal(tex.artCaptionId({ rawCode: 'IGNORE', condition: { name: 'AVOID' } }), 1305);
  assert.equal(tex.artCaptionId({ rawCode: 'CONDITION_GOOD', condition: { name: 'AVOID' } }), 1304);
  assert.equal(tex.artCaptionId({ condition: { name: 'AUTO_HEAL' }, param: 1 }), 1326);
  assert.equal(tex.artCaptionId({ condition: { name: 'AUTO_HEAL' }, param: 0 }), 1309);
  assert.equal(tex.artCaptionId({ debuffObject: 1 }), 1200);
  assert.equal(tex.artCaptionId({ buffObject: 8 }), 1104);
  const events = [];
  Object.assign(stage, {
    stageMode: 'sd', sessionSeq: 1, active: true,
    hudEffects: {
      loadCaption: async id => id,
      playCaption(uid, caption) { events.push([uid, caption]); return true; },
    },
    armatureRenderer: {
      camera: { x: -258, scale: 1.5 },
      focusAttack(side, x, y, scale) { events.push([side, x, y]); },
      getAvatar() { return null; },
    },
    _sleep: async ms => { events.push(Math.round(ms)); },
  });
  const buff = (id) => ({ instanceId: id, buffObject: id, condition: { name: 'NONE' } });
  const beforeSnapshots = [1, 2].map(uniqueId => ({
    uniqueId, side: CampSide.PLAYER, isBody: true, isDead: false, activeConditions: [], statusEffects: [buff(3)],
  }));
  const ticket = {
    ticketType: TicketType.MAGIA, actionResult: { actorSide: CampSide.PLAYER }, beforeSnapshots,
    afterSnapshots: beforeSnapshots.map(s => ({ ...s, statusEffects: [buff(3), buff(1), buff(2), buff(8)] })),
  };
  const rows = stage._prepareArtCaptions(ticket);
  await stage._emitBuffDiffPopups(ticket, rows, 1);
  assert.deepEqual(events, [
    ['player', 258, 20], 200, [1, 1100], [2, 1100], 667, [1, 1101], [2, 1101], 667, [1, 1104], [2, 1104], 667,
  ]);
  events.length = 0;
  stage._sleep = async () => { stage.sessionSeq++; };
  await stage._emitBuffDiffPopups(ticket, rows, 1);
  assert.deepEqual(events, [['player', 258, 20]]);
});

test('a non-damaging status result never plays an attack effect or damage pose on a teammate', () => {
  const { stage } = loadBattleHud();
  const { ResultOption } = require('@magia/battle-engine');
  const calls = [];
  Object.assign(stage, {
    armatureRenderer: { getAvatar: () => ({ id: '2' }), playClip: () => calls.push('pose') },
    vfxPlayer: { playNamedVfx: () => calls.push('hit') },
    hitUids: new Set(), shadowByUid: new Map(),
  });
  const pb = {
    hits: [{ targetUniqueId: 2, damage: 0, options: ResultOption.NO_DAMAGE_ANIME }],
    emittedHitIndices: new Set(), appliedDamageByHitIdx: new Map(),
  };
  stage._presentHitSegment(pb, 0, { daOn: false });
  assert.equal(pb.emittedHitIndices.size, 0);
  stage._presentHitSegment(pb, 0, {});
  assert.ok(pb.emittedHitIndices.has(0));
  assert.equal(stage.hitUids.size, 0);
  assert.deepEqual(calls, []);
});
