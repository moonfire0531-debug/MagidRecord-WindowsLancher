/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const zlib = require('node:zlib');

const { createAssetResolver } = require('../../web-middleware/dist/index.js');
const {
  ALL_FRAME_EVENT_COMMANDS,
  ArmatureInstance,
  BattleClock,
  FIELD_BASE_LEFT,
  FIELD_BASE_RIGHT,
  FIELD_UNIT_SCALE,
  FrameEventInterpreter,
  classifyVfxSemantic,
  evalCocosTween,
  getGridWorldPos,
  getAttackCameraTarget,
  getPriority,
  getVfxEntryForKeyframe,
  parseExportJsonArmature,
  parseFrameEventString,
  parseVfxj,
  resolveArmatureMovement,
  worldToCanvas,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');

function readMaybeGz(resolver, relPath) {
  const direct = resolver.readNativeResource(relPath);
  if (direct) return direct.body.toString('utf8');
  const gz = resolver.readNativeResource(`${relPath}.gz`);
  if (gz) return zlib.gunzipSync(gz.body).toString('utf8');
  return null;
}

test('Armature core parses real mini_100100_r.ExportJson, plists, hierarchy, dI=-1000, mirrorX, skinOverrides & anchors', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const jsonText = readMaybeGz(resolver, 'resource/image_native/mini/anime_v2/mini_100100_r.ExportJson');
  const plistText = readMaybeGz(resolver, 'resource/image_native/mini/anime_v2/mini_100100_r0.plist');
  assert.ok(jsonText, 'mini_100100_r.ExportJson must exist in runtime-assets');
  assert.ok(plistText, 'mini_100100_r0.plist must exist in runtime-assets');

  const arm = parseExportJsonArmature(jsonText, { 'mini_100100_r0.plist': plistText });
  assert.equal(arm.name, 'mini_100100_r');
  assert.ok(arm.bones.length >= 30, `expected >=30 bones, got ${arm.bones.length}`);
  assert.ok(arm.frames.size >= 20, `expected >=20 plist frames, got ${arm.frames.size}`);
  assert.ok(arm.movements.has('wait'));
  assert.ok(arm.movements.has('attack_in'));
  assert.ok(arm.movements.has('attack_out'));
  assert.ok(arm.movements.has('attackh_out'));
  assert.ok(arm.movements.has('attackv_out'));
  assert.ok(arm.movements.has('meta'));

  // Fallback chain: attackb_out (absent) -> attack_out
  assert.equal(resolveArmatureMovement(arm, 'attackb_out'), 'attack_out');
  assert.equal(resolveArmatureMovement(arm, 'nonexistent_clip'), 'wait');

  // Instantiate normal vs mirrored instances and verify hierarchical transforms + mirrorX
  const inst = new ArmatureInstance(arm, { x: 258, y: -60, scale: FIELD_UNIT_SCALE, movement: 'wait' });
  const pose0 = inst.evaluatePose();
  assert.ok(pose0.drawList.length >= 15, `expected visible bones in wait pose, got ${pose0.drawList.length}`);
  assert.equal(pose0.anchors.vfx_rear.found, true);
  assert.equal(pose0.anchors.vfx_front.found, true);

  // Verify world-space anchor query matches evaluatePose
  const frontPos = inst.getBoneWorldPosition('vfx_front');
  assert.equal(frontPos.found, true);
  assert.ok(Math.abs(frontPos.x - pose0.anchors.vfx_front.x) < 1e-6);
  assert.ok(Math.abs(frontPos.y - pose0.anchors.vfx_front.y) < 1e-6);

  // Verify mirrorX flips horizontal world offset and matrix a-component relative to origin
  const instL = new ArmatureInstance(arm, { x: 0, y: 0, scale: 1.0, mirrorX: false, movement: 'wait' });
  const instM = new ArmatureInstance(arm, { x: 0, y: 0, scale: 1.0, mirrorX: true, movement: 'wait' });
  const pL = instL.evaluatePose();
  const pM = instM.evaluatePose();
  const bodyL = pL.drawList.find((d) => d.boneName === 'body_a');
  const bodyM = pM.drawList.find((d) => d.boneName === 'body_a');
  assert.ok(bodyL && bodyM);
  assert.ok(Math.abs(bodyL.world.tx + bodyM.world.tx) < 1e-4, 'mirrorX must invert horizontal tx');
  assert.ok(Math.abs(bodyL.world.ty - bodyM.world.ty) < 1e-4, 'mirrorX must preserve vertical ty');
  assert.ok(bodyL.world.a * bodyM.world.a <= 0, 'mirrorX must negate horizontal basis component');

  // Verify `dI === -1000` hides `ef_hair` at frame 0 of `meta`, then reveals it at frame 70+
  inst.play('meta', { loop: false, reset: true });
  const metaStart = inst.evaluatePose();
  assert.equal(
    metaStart.drawList.some((d) => d.boneName === 'ef_hair'),
    false,
    'ef_hair must be hidden when dI === -1000 at frame 0 of meta'
  );
  inst.advance(75 / 60);
  const metaMid = inst.evaluatePose();
  assert.equal(
    metaMid.drawList.some((d) => d.boneName === 'ef_hair'),
    true,
    'ef_hair must appear once dI switches back to 0 at frame 70'
  );

  // Verify dynamic skinOverrides (M5.2 Magia cut-in / nameplate hook)
  inst.play('wait', { reset: true });
  inst.setSkinOverride('body_a', '100100r_parts14a.png');
  const poseSkin = inst.evaluatePose();
  const bodySkin = poseSkin.drawList.find((d) => d.boneName === 'body_a');
  assert.ok(bodySkin);
  assert.equal(bodySkin.isOverridden, true);
  assert.equal(bodySkin.resolvedName, '100100r_parts14a.png');

  // Verify non-duplicate frame event emission & single-shot onComplete on `attackh_out`
  const firedEvents = [];
  let completedCount = 0;
  inst.play('attackh_out', { loop: false, reset: true });
  for (let i = 0; i < 40; i++) {
    inst.advance(5 / 60, {
      onFrameEvent: (evt) => firedEvents.push(evt),
      onComplete: () => {
        completedCount += 1;
      },
    });
  }
  assert.equal(completedCount, 1, 'onComplete must fire exactly once for non-looping clip');
  assert.ok(firedEvents.includes('vfx_attackhOut'));
  assert.ok(firedEvents.some((e) => e.includes('attackH_0')));
  assert.ok(firedEvents.some((e) => e.includes('attackH_1')));
  assert.ok(firedEvents.some((e) => e.includes('attackH_2')));
  assert.equal(new Set(firedEvents).size, firedEvents.length, 'events must not duplicate within single cycle');
});

test('evalCocosTween covers all 17+ Cocos2d-x twE easing curves and mov.sc rate scaling', () => {
  const curves = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 25, 26, 27, 28, 29, 30];
  for (const twE of curves) {
    assert.equal(evalCocosTween(0, twE), 0, `twE=${twE} at t=0`);
    assert.equal(evalCocosTween(1, twE), 1, `twE=${twE} at t=1`);
    const mid = evalCocosTween(0.5, twE);
    assert.ok(Number.isFinite(mid), `twE=${twE} at t=0.5 must be finite`);
  }
  assert.ok(evalCocosTween(0.5, 4) < 0.5, 'Quad_EaseIn must be < 0.5 at midpoint');
  assert.ok(evalCocosTween(0.5, 5) > 0.5, 'Quad_EaseOut must be > 0.5 at midpoint');
  assert.ok(evalCocosTween(0.25, 25) < 0, 'Back_EaseIn undershoots < 0');
  assert.ok(evalCocosTween(0.75, 26) > 1, 'Back_EaseOut overshoots > 1');

  // Synthetic armature with mov.sc = 0.5 (half-rate playback)
  const synth = parseExportJsonArmature({
    armature_data: [{ name: 'sc_test', bone_data: [{ name: 'root', parent: '', dI: 0, x: 0, y: 0, z: 0, cX: 1, cY: 1, kX: 0, kY: 0, display_data: [] }] }],
    animation_data: [{
      mov_data: [{
        name: 'half',
        dr: 60,
        lp: false,
        sc: 0.5,
        mov_bone_data: [{
          name: 'root',
          frame_data: [
            { fi: 0, x: 0, y: 0, twE: 4, tweenFrame: true },
            { fi: 30, x: 100, y: 0, twE: 0, tweenFrame: true, evt: 'se_6000' },
          ],
        }],
      }],
    }],
  });
  const inst = new ArmatureInstance(synth, { movement: 'half' });
  const ev1 = inst.advance(0.5); // 0.5s * 60 * 0.5 = 15 frames -> Quad_EaseIn at t=0.5 => x=25
  assert.equal(ev1.length, 0);
  assert.ok(Math.abs(inst.currentFrame - 15) < 1e-6);
  const p = inst.evaluatePose();
  assert.ok(Math.abs(p.boneWorldMats.get('root').tx - 25) < 1e-4);
  const ev2 = inst.advance(0.5); // reaches frame 30 -> emits se_6000
  assert.deepEqual(ev2, ['se_6000']);
});

test('FrameEventInterpreter splits and dispatches all 59-command DSL real compound strings', () => {
  assert.equal(ALL_FRAME_EVENT_COMMANDS.length, 59);

  // 1. Compound attackH + shake + playUnit + se
  const cmds1 = parseFrameEventString('shake_F40_15,playUnit_arm50_h0_efhU,attackH_0,se_6001');
  assert.equal(cmds1.length, 4);
  assert.equal(cmds1[0].cmd, 'shake');
  assert.equal(cmds1[0].frames, 40);
  assert.equal(cmds1[0].amplitude, 15);
  assert.equal(cmds1[1].cmd, 'playUnit');
  assert.equal(cmds1[1].zAnchor, 'arm');
  assert.equal(cmds1[1].zOrder, 30050);
  assert.equal(cmds1[1].spatialMode, 'h');
  assert.equal(cmds1[1].spatialIndex, 0);
  assert.equal(cmds1[1].clip, 'efhU');
  assert.equal(cmds1[2].cmd, 'attackH');
  assert.equal(cmds1[2].attackMode, 'H');
  assert.equal(cmds1[2].index, 0);
  assert.equal(cmds1[3].cmd, 'se');
  assert.equal(cmds1[3].seId, 6001);

  // 2. whiteOut with layer, frames, placement/opacity
  const cmds2 = parseFrameEventString('whiteOut_L55_F30_bot100');
  assert.equal(cmds2.length, 1);
  assert.equal(cmds2[0].cmd, 'whiteOut');
  assert.equal(cmds2[0].fadeLayer, 55);
  assert.equal(cmds2[0].frames, 30);
  assert.equal(cmds2[0].fadePlacement, 'bot');
  assert.equal(cmds2[0].fadeOpacity, 100);

  // 3. zoomUnit + snaked jingle name
  const cmds3 = parseFrameEventString('zoomUnit_F60_250_front,jingle_100101_doppel');
  assert.equal(cmds3[0].cmd, 'zoomUnit');
  assert.equal(cmds3[0].frames, 60);
  assert.equal(cmds3[0].scalePct, 250);
  assert.equal(cmds3[0].targetExpr, 'front');
  assert.equal(cmds3[1].cmd, 'jingle');
  assert.equal(cmds3[1].name, '100101_doppel');

  // 4. vfx play / stop / finish + attack_efOnDaOff
  const cmds4 = parseFrameEventString('vfx_attacks,vfx_f01a_stop,vfx_f01a_finish2,attack_efOnDaOff');
  assert.equal(cmds4[0].vfxKeyframe, 'attacks');
  assert.equal(cmds4[0].vfxAction, 'play');
  assert.equal(cmds4[1].vfxKeyframe, 'f01a');
  assert.equal(cmds4[1].vfxAction, 'stop');
  assert.equal(cmds4[2].vfxKeyframe, 'f01a');
  assert.equal(cmds4[2].vfxAction, 'finish');
  assert.equal(cmds4[2].vfxTriggerId, 2);
  assert.equal(cmds4[3].cmd, 'attack');
  assert.equal(cmds4[3].efOn, true);
  assert.equal(cmds4[3].daOn, false);

  // 5. Interpreter dispatch routing across all core categories
  const log = [];
  const interp = new FrameEventInterpreter({
    onBgm: (c) => log.push(`bgm:${c.name}`),
    onSe: (c) => log.push(`se:${c.seId}`),
    onVoice: (c) => log.push(`voice:${c.voiceId}`),
    onJingle: (c) => log.push(`jingle:${c.name}`),
    onShake: (c) => log.push(`${c.cmd}:${c.frames}:${c.amplitude}`),
    onFade: (c) => log.push(`${c.cmd}:${c.frames}`),
    onSlow: (c) => log.push(`slow:${c.frames}:${c.percent}`),
    onSlowCancel: () => log.push('slowCancel'),
    onZoom: (c) => log.push(`${c.cmd}:${c.scalePct || 0}`),
    onCameraShift: (c) => log.push(`${c.cmd}:${c.direction}:${c.multiplier}`),
    onMoveTarget: (c) => log.push(`moveTarget:${c.jump}`),
    onJumpHome: () => log.push('jumpHome'),
    onVanish: () => log.push('vanish'),
    onSilhouette: (c) => log.push(`silhouette:${c.off}`),
    onFreeze: (c) => log.push(`freeze:${c.off}`),
    onChangeBg: (c) => log.push(`changeBg:${c.bgSlot}`),
    onAttack: (c) => log.push(`atk:${c.attackMode}:${c.index ?? ''}`),
    onVfx: (c) => log.push(`vfx:${c.vfxKeyframe}:${c.vfxAction}`),
    onPlayUnit: (c) => log.push(`playUnit:${c.clip}`),
    onPlayField: (c) => log.push(`playField:${c.clip}`),
  });

  interp.dispatch(
    'bgm_bgm01_battle,se_6000,voice_42,jingle_100101_doppel,shakeOut_F20_12,colorIn_F15_255_128_0,' +
      'slow_F30_50,slowCancel,zoomTarget_F20_160,pan_F15_1_2,tilt_F15_0_3,moveTarget_1,jumpHome,' +
      'vanish,silhouette_a_off_F10,freeze_b_off,changeBg_1,attackV_2,attackW_1,vfx_attacksOut,' +
      'playUnit_arm50_h0_efhU,playField_ava50_v1_efvU'
  );
  assert.equal(interp.processedCount, 22);
  assert.ok(log.includes('bgm:bgm01_battle'));
  assert.ok(log.includes('slow:30:50'));
  assert.ok(log.includes('slowCancel'));
  assert.ok(log.includes('atk:V:2'));
  assert.ok(log.includes('atk:W:1'));
  assert.ok(log.includes('playField:efvU'));
  assert.ok(log.includes('changeBg:1'));
});

test('FrameEventInterpreter parses M5.2 real Magia/Doppel frame events (100100_m/d, 130200_m, 112000_d)', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const collectEvents = (relPath) => {
    const raw = readMaybeGz(resolver, relPath);
    assert.ok(raw, `${relPath} must exist`);
    const parsed = parseExportJsonArmature(JSON.parse(raw), {});
    const events = [];
    for (const mov of parsed.movements.values()) {
      for (const e of mov.events) {
        if (e.evt) events.push(e.evt);
      }
    }
    return events;
  };

  const ev1001m = collectEvents('resource/image_native/mini/anime_v2/mini_100100_m_r.ExportJson');
  const ev1302m = collectEvents('resource/image_native/mini/anime_v2/mini_130200_m_r.ExportJson');
  const ev1120d = collectEvents('resource/image_native/mini/anime_v2/mini_112000_d_r.ExportJson');

  const seen = {
    playMovie: 0,
    stopMovie: 0,
    cutIns: [],
    nameAnime: 0,
    voiceOverrides: [],
    jingles: [],
    surrounds: [],
    attacks: [],
  };
  const interp = new FrameEventInterpreter({
    onPlayMovie: () => {
      seen.playMovie += 1;
    },
    onStopMovie: () => {
      seen.stopMovie += 1;
    },
    onCutIn: (c) => {
      seen.cutIns.push(c.cutInType || c.name);
    },
    onNameAnime: () => {
      seen.nameAnime += 1;
    },
    onVoice: (c) => {
      if (c.voiceCharId) seen.voiceOverrides.push({ id: c.voiceId, charId: c.voiceCharId });
    },
    onJingle: (c) => {
      seen.jingles.push(c.name);
    },
    onSurround: (c) => {
      seen.surrounds.push(c.name);
    },
    onAttack: (c) => {
      seen.attacks.push({ cmd: c.cmd, efOn: c.efOn, daOn: c.daOn });
    },
  });

  for (const raw of [...ev1001m, ...ev1302m, ...ev1120d]) {
    interp.dispatch(raw);
  }

  assert.ok(seen.playMovie >= 2, `Expected >=2 playMovie events, got ${seen.playMovie}`);
  assert.ok(seen.stopMovie >= 2, `Expected >=2 stopMovie events, got ${seen.stopMovie}`);
  assert.ok(seen.cutIns.includes('red'), `Expected cutIn_red in ${JSON.stringify(seen.cutIns)}`);
  assert.ok(seen.cutIns.includes('blue'), `Expected cutIn_blue in ${JSON.stringify(seen.cutIns)}`);
  assert.ok(seen.nameAnime >= 2, `Expected >=2 nameAnime events, got ${seen.nameAnime}`);
  assert.ok(
    seen.voiceOverrides.some((v) => v.id === 63 && v.charId === 1302),
    `Expected voice_63_1302 override in ${JSON.stringify(seen.voiceOverrides)}`
  );
  assert.ok(seen.jingles.includes('100101_magia'));
  assert.ok(seen.surrounds.some((s) => s.includes('1120D')));
  assert.ok(seen.attacks.some((a) => a.efOn === true && a.daOn === false));
});

test('VFXJ parser parses real mini_100100_r.vfxj dual-layer rear/front bindings & semantics', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  const vfxjText = readMaybeGz(resolver, 'resource/image_native/mini/anime_v2/mini_100100_r.vfxj');
  assert.ok(vfxjText, 'mini_100100_r.vfxj must exist');
  const spec = parseVfxj(vfxjText);
  assert.ok(spec.entries.length >= 5);

  const attacks = getVfxEntryForKeyframe(spec, 'attacks');
  assert.ok(attacks);
  assert.equal(attacks.isNeedSd, true);
  assert.equal(attacks.semantic, 'slash');
  assert.equal(attacks.effects.some((e) => e.layer === 'rear' && e.parentBone === 'vfx_rear'), true);
  assert.equal(attacks.effects.some((e) => e.layer === 'front' && e.parentBone === 'vfx_front'), true);

  const dead = getVfxEntryForKeyframe(spec, 'dead');
  assert.ok(dead);
  assert.equal(dead.semantic, 'dead');
  assert.equal(classifyVfxSemantic('ef_art1311'), 'provoke');
  assert.equal(classifyVfxSemantic('ef_art2002'), 'resurrect');
  assert.equal(classifyVfxSemantic('ef_battle1000'), 'cast');
  assert.equal(classifyVfxSemantic('ef_loop0001'), 'loop_aura');
});

test('BattleClock and M4_BATTLE_PRESENTATION_SPEC §2.3 parallelogram grid & getPriority formulas', () => {
  assert.deepEqual(FIELD_BASE_LEFT, { x: -258, y: -60 });
  assert.deepEqual(FIELD_BASE_RIGHT, { x: 258, y: -60 });

  // Center cell pos=5 -> gx=1, gy=1 -> dx=0, dy=0
  const p5 = getGridWorldPos('player', 5);
  assert.equal(p5.worldX, 258);
  assert.equal(p5.worldY, -60);
  assert.deepEqual(worldToCanvas(p5.worldX, p5.worldY), { x: 770, y: 348 });

  const e5 = getGridWorldPos('enemy', 5);
  assert.equal(e5.worldX, -258);
  assert.equal(e5.worldY, -60);

  // Android 1020041 has support at 3, with enemy 2 in the front middle.
  const feet = (side, pos) => {
    const { canvasX, canvasY } = getGridWorldPos(side, pos);
    return [canvasX, canvasY];
  };
  assert.deepEqual(Array.from({ length: 9 }, (_, i) => feet('player', i + 1)), [
    [674, 403], [634, 348], [594, 293],
    [810, 403], [770, 348], [730, 293],
    [946, 403], [906, 348], [866, 293],
  ]);
  assert.deepEqual(Array.from({ length: 9 }, (_, i) => feet('enemy', i + 1)), [
    [430, 293], [390, 348], [350, 403],
    [294, 293], [254, 348], [214, 403],
    [158, 293], [118, 348], [78, 403],
  ]);
  const bottom = getGridWorldPos('player', 1);
  const top = getGridWorldPos('player', 3);
  assert.ok(getPriority(bottom.worldX, bottom.worldY) > getPriority(top.worldX, top.worldY));

  // BattleClock rapid scale + slow override stack + automatic expiry
  const clock = new BattleClock();
  assert.equal(clock.getTimeScale(), 1);
  clock.setRapidScale(3);
  assert.equal(clock.getTimeScale(), 3);
  assert.ok(Math.abs(clock.step(0.05) - 0.15) < 1e-6);

  clock.pushSlow(6, 50); // 0.1s at 0.5x scale
  assert.equal(clock.hasSlowOverride, true);
  assert.equal(clock.getTimeScale(), 0.5);
  assert.ok(Math.abs(clock.step(0.1) - 0.05) < 1e-6); // remaining 0.05s
  assert.equal(clock.hasSlowOverride, true);
  clock.step(0.1); // consumes remaining 0.05s -> pops slow override
  assert.equal(clock.hasSlowOverride, false);
  assert.equal(clock.getTimeScale(), 3);

  clock.pushSlow(30, 25);
  clock.cancelSlow();
  assert.equal(clock.getTimeScale(), 3);
});

test('attack cameras keep the entire Blast line visible independently of the selected cell', () => {
  const project = (side, pos, pattern) => getAttackCameraTarget(side, pos, pattern);
  for (const pos of [2, 5, 8]) {
    assert.deepEqual(project('enemy', pos, 'h'), { x: -158, y: 20 });
    assert.deepEqual(project('player', pos, 'h'), { x: 258, y: 20 });
  }
  for (const pos of [1, 2, 3]) {
    assert.deepEqual(project('enemy', pos, 'v'), { x: -22, y: 20 });
  }
  for (const pos of [1, 5, 9]) {
    assert.deepEqual(project('enemy', pos, 's'), project('enemy', 5, 'unit'));
    assert.deepEqual(project('player', pos, 'b'), project('player', 5, 'unit'));
  }
  assert.deepEqual(project('enemy', 3, 's'), project('enemy', 3, 'unit'));
  assert.deepEqual(project('enemy', 7, 's'), project('enemy', 7, 'unit'));
  assert.deepEqual(project('enemy', 2, 'unit'), { x: -22, y: 20 });
});

test('a tracked particle inherits unkeyed parent transforms without displaying other skins', () => {
  const armature = parseExportJsonArmature({
    armature_data: [{ name: 'skill', bone_data: [
      { name: 'streak', parent: 'tip', x: 4, y: 6, z: 9, display_data: [{ displayType: 2, plist: 'streak.plist' }] },
      { name: 'tip', parent: 'root', x: -2, y: 8, cX: 2, cY: .5, display_data: [{ name: 'unkeyed.png' }] },
      { name: 'point_bar', parent: '', display_data: [{ name: 'unrelated.png' }] },
      { name: 'root', parent: '', dI: -1000, y: 2 },
    ] }],
    animation_data: [{ mov_data: [{ name: 'attack', dr: 60, lp: false, mov_bone_data: [
      { name: 'streak', frame_data: [{ fi: 0, dI: 0 }, { fi: 10, dI: -1000 }] },
      { name: 'root', frame_data: [{ fi: 0, x: 7 }] },
    ] }] }],
  });
  const inst = new ArmatureInstance(armature, { movement: 'attack', x: 100, y: 200, onlyTrackedBones: true });
  const pose = inst.evaluatePose();
  assert.equal(pose.drawList.length, 0);
  assert.equal(pose.anchors.point_bar.found, false);
  assert.equal(pose.particleSlots.length, 1);
  const { plist, world, z } = pose.particleSlots[0];
  assert.deepEqual([plist, world.tx, world.ty, world.a, world.d, z], ['streak.plist', 113, 213, 2, .5, 9]);
  inst.advance(11 / 60);
  assert.equal(inst.evaluatePose().particleSlots.length, 0);
});
