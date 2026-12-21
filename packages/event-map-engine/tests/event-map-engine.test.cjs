/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const enginePkg = require('../dist/index.js');
const {
  EVENT_MAP_COMMAND_LIST,
  SCENE_LAYER_IDS,
  ANOTHER_QUEST_PART1_EXPORT_JSON,
  normalizeMapStatus,
  EventMapEngine,
  computeSingleRaidCanvasSize,
  projectSingleRaidPoint,
  computeDungeonCanvasSize,
  projectDungeonPoint,
  computeBranchCanvasSize,
  projectBranchGridPoint,
  projectStoryRaidOffset,
  projectPuellaHistoriaPoint,
  buildBranchOrthogonalEdges,
} = enginePkg;

test('registers all 40 commands across 9 independent SceneLayer slots', () => {
  assert.equal(EVENT_MAP_COMMAND_LIST.length, 40);
  const uniqueCodes = new Set(EVENT_MAP_COMMAND_LIST.map((c) => c.code));
  assert.equal(uniqueCodes.size, 40);
  assert.deepEqual([...SCENE_LAYER_IDS], [10, 12, 13, 14, 15, 16, 17, 36, 37]);
  assert.equal(
    ANOTHER_QUEST_PART1_EXPORT_JSON,
    'resource/image_native/scene/anotherQuest/1nd/web_0021.ExportJson'
  );
});

test('normalizeMapStatus converts legacy CN "已通关" to CLEAR and trims whitespace', () => {
  assert.equal(normalizeMapStatus('已通关'), 'CLEAR');
  assert.equal(normalizeMapStatus('  已通关  '), 'CLEAR');
  assert.equal(normalizeMapStatus(' CLEAR '), 'CLEAR');
  assert.equal(normalizeMapStatus('NEW'), 'NEW');
  assert.equal(normalizeMapStatus(null), '');
});

test('8-family Y-axis watershed coordinate projections match native contracts', () => {
  // SingleRaid (Y inverted in native -> direct Top-Left)
  const srSize = computeSingleRaidCanvasSize(2, 2);
  assert.equal(srSize.width, 2 * 2048 - 0.5);
  assert.equal(srSize.height, 2 * 2048 - 0.5);
  const srPt = projectSingleRaidPoint(420, 301);
  assert.deepEqual(srPt, { x: 420, y: 301, zOrder: Math.floor(301 / 2) + 20 });

  // EventDungeon (Y NOT inverted in native -> flipped in Top-Left)
  const dgSize = computeDungeonCanvasSize(2, 2, 1);
  assert.equal(dgSize.width, 2 * 1024 - 0.5);
  assert.equal(dgSize.height, 2 * 1024 - 0.5);
  const dgPt = projectDungeonPoint(512, 300, dgSize.height, 1);
  assert.equal(dgPt.x, 512);
  assert.equal(dgPt.y, dgSize.height - 300);

  // EventBranch (Y inverted grid)
  const brSize = computeBranchCanvasSize(5, 3, 1024, 576);
  assert.equal(brSize.width, 5 * 176 + 708);
  assert.equal(brSize.height, 3 * 136 + 303);
  const brPt = projectBranchGridPoint(2, 1);
  assert.deepEqual(brPt, { x: 244 + 2 * 176, y: 151 + 1 * 136 });

  // StoryRaid (Y NOT inverted -> center-relative)
  const storyPt = projectStoryRaidOffset(190, -100, 1024, 576);
  assert.deepEqual(storyPt, { x: 512 + 190, y: 288 + 100 });

  // PuellaHistoria (Y NOT inverted -> Top-Left with 1024 / 1280 scaling)
  const ph1024 = projectPuellaHistoriaPoint(320, 317, 1024, 576, 1024, 576);
  assert.deepEqual(ph1024, { x: 320, y: 576 - 317 });
  const ph1280 = projectPuellaHistoriaPoint(640, 288, 1280, 576, 1024, 576);
  assert.deepEqual(ph1280, { x: 512, y: 288 });
});

test('SingleRaid (381-386): MEMORIA mode, dayId callback, tap lock, safe rect, center-preserving 386 zoom', () => {
  const engine = new EventMapEngine();
  // MEMORIA mode skips PNG tiles and stacks 3 bone layers + mapEffectList
  const memOut = engine.dispatchCommand(381, {
    raidType: 'MEMORIA',
    mapWidth: 2,
    mapHeight: 2,
    mapEffectList: [{ id: 1, priority: 3 }],
    pointList: [
      {
        pointId: 10,
        iconType: 'BOSS',
        status: '已通关',
        dayId: '4',
        storyId: 12,
        miniCharIdList: [],
        questClearList: ['已通关', 'NO_CLEAR'],
        isTaskClear: true,
        x: 320,
        y: 260,
      },
      {
        pointId: 11,
        iconType: 'NORMAL',
        status: 'HIDE',
        dayId: '5',
        storyId: 13,
        x: 500,
        y: 260,
      },
    ],
  });
  assert.equal(memOut.callbacks.length, 1);
  assert.equal(memOut.callbacks[0].kind, 'zero_arg');

  const ctrl = engine.getController(14);
  const st = ctrl.getState();
  assert.equal(st.isMemoriaMode, true);
  assert.equal(st.tiles.length, 0);
  assert.equal(st.memoriaLayers.length, 3);
  assert.equal(st.memoriaLayers[1].zOrder, 8);
  assert.equal(st.points[0].status, 'CLEAR');
  assert.deepEqual(st.points[0].questClearList, ['CLEAR', 'NO_CLEAR']);

  // Safe rect blocks clicks at x < 50 or top < 50
  engine.handlePointer('begin', 30, 260);
  const blocked = engine.handlePointer('end', 30, 260);
  assert.equal(blocked.callbacks.length, 0);

  // Tap point 10 -> emits dayId (NOT sectionId) and omits empty miniCharIdList
  const screen10 = ctrl.viewport.worldToScreen(320, 260);
  engine.handlePointer('begin', screen10.x, screen10.y);
  const tap10 = engine.handlePointer('end', screen10.x, screen10.y);
  assert.equal(tap10.callbacks.length, 1);
  assert.equal(tap10.callbacks[0].kind, 'json');
  assert.equal(tap10.callbacks[0].payload.dayId, '4');
  assert.equal('sectionId' in tap10.callbacks[0].payload, false);
  assert.equal('miniCharIdList' in tap10.callbacks[0].payload, false);
  assert.equal(tap10.callbacks[0].payload.status, 'CLEAR');

  // Tap is locked until 385 {enable:true} or 383
  engine.handlePointer('begin', screen10.x, screen10.y);
  const lockedTap = engine.handlePointer('end', screen10.x, screen10.y);
  assert.equal(lockedTap.callbacks.length, 0);

  engine.dispatchCommand(385, { enable: true });
  engine.handlePointer('begin', screen10.x, screen10.y);
  const unlockedTap = engine.handlePointer('end', screen10.x, screen10.y);
  assert.equal(unlockedTap.callbacks.length, 1);

  // HIDE (status 6) point is never tappable
  engine.dispatchCommand(383);
  const screen11 = ctrl.viewport.worldToScreen(500, 260);
  engine.handlePointer('begin', screen11.x, screen11.y);
  const hideTap = engine.handlePointer('end', screen11.x, screen11.y);
  assert.equal(hideTap.callbacks.length, 0);

  // 386 zoom: ignores non-integer, applies center-preserving integer zoom
  engine.dispatchCommand(381, {
    raidType: 'HUGE',
    mapWidth: 2,
    mapHeight: 2,
    pointList: [{ pointId: 1, x: 1500, y: 1200, status: 'NEW', dayId: '1' }],
  });
  const ctrl2 = engine.getController(14);
  const centerBefore = ctrl2.viewport.screenToWorld(512, 288);
  engine.dispatchCommand(386, { scale: 75.5 });
  assert.equal(ctrl2.getState().viewport.scalePercent, 100);
  engine.dispatchCommand(386, { scale: 60 });
  assert.equal(ctrl2.getState().viewport.scalePercent, 60);
  const centerAfter = ctrl2.viewport.screenToWorld(512, 288);
  assert.ok(Math.abs(centerBefore.x - centerAfter.x) < 1e-3);
  assert.ok(Math.abs(centerBefore.y - centerAfter.y) < 1e-3);
});

test('9-layer coexistence: 382 hides Layer 14 while 1008/1009 runs Layer 12, then 396+383 restores Layer 14', () => {
  const engine = new EventMapEngine({ storyRaidAutoReloadMs: 5000 });
  engine.dispatchCommand(381, {
    raidType: 'HISTORIA',
    mapWidth: 1,
    mapHeight: 1,
    pointList: [{ pointId: 77, x: 400, y: 240, status: 'NEW', dayId: '9' }],
  });
  engine.dispatchCommand(382);
  assert.equal(engine.layers.get(14).visible, false);

  const push12 = engine.dispatchCommand(1008, {
    isWalpurgis: true,
    hp: 999999,
    damageList: [{ userName: 'Iroha', damage: 5000 }],
  });
  assert.equal(push12.callbacks[0].kind, 'zero_arg');
  assert.equal(engine.layers.has(14), true);
  assert.equal(engine.layers.has(12), true);
  assert.equal(engine.getSnapshot().topInteractiveLayerId, 12);

  // Reload 1009 updates hp
  engine.dispatchCommand(1009, { hp: 888888, stampList: [{ userName: 'Yachiyo', comment: 'Go', filename: 's1.png' }] });
  assert.equal(engine.getController(12).getState().hp, 888888);

  // Mode=1 hotspots: Walpurgis boss (+3, +30) & normal (+190, -100)
  const bossTap = engine.handlePointer('end', 512 + 3, 288 - 30);
  assert.deepEqual(bossTap.callbacks[0].payload, { type: 'boss' });
  const normalTap = engine.handlePointer('end', 512 + 190, 288 + 100);
  assert.deepEqual(normalTap.callbacks[0].payload, { type: 'normal' });

  // Periodic reload timer fires {"type":"reload"}
  const tickOut = engine.tick(5000);
  assert.deepEqual(tickOut.callbacks[0].payload, { type: 'reload' });

  // Pop Layer 12 and show Layer 14 -> Layer 14 state preserved intact
  engine.dispatchCommand(396);
  assert.equal(engine.layers.has(12), false);
  engine.dispatchCommand(383);
  assert.equal(engine.layers.get(14).visible, true);
  assert.equal(engine.getController(14).getState().points[0].pointId, 77);
});

test('EventBranch (371-373): 4-way orthogonal edges (64,44), screenX>=600 shift + 372 restore, questBattleId', () => {
  const edges = buildBranchOrthogonalEdges(
    [
      { pointId: 1, x: 244, y: 151 },
      { pointId: 2, x: 420, y: 151 },
      { pointId: 3, x: 420, y: 287 },
      { pointId: 4, x: 596, y: 287 },
    ],
    [
      { fromId: 1, toId: 2 },
      { fromId: 1, toId: 3 },
      { fromId: 2, toId: 4, startDir: 0, endDir: 0 }, // U-bend
    ]
  );
  assert.equal(edges[0].pattern, 'straight');
  assert.equal(edges[1].pattern, 'z_bend');
  assert.equal(edges[2].pattern, 'u_bend');
  assert.equal(edges[0].outlineLayer.zOrder, 2);
  assert.equal(edges[0].fillLayer.zOrder, 3);
  assert.equal(edges[0].capArrowLayer.zOrder, 4);
  assert.equal(edges[0].points[0].x, 244 + 64);

  const engine = new EventMapEngine();
  const pushOut = engine.dispatchCommand(371, {
    mainStoryId: 1,
    newPointIdList: [2],
    questList: [
      { questBattleId: 103201, pointId: 1, status: 'CLEAR', x: 0, y: 0, charId: 1001, titleId: 1, missionList: [true, true, false], connectList: [2] },
      { questBattleId: 103202, pointId: 2, status: 'NEW', x: 3, y: 1, charId: 1002, titleId: 2, missionList: [false, false, false], connectList: [] },
    ],
  });
  assert.equal(pushOut.callbacks[0].kind, 'zero_arg');

  const ctrl = engine.getController(13);
  // Node 2 is at x = 244 + 3*176 = 772 >= 600 -> triggers drawer shift!
  const beforeScrollX = ctrl.viewport.scrollX;
  const pt2Screen = ctrl.viewport.worldToScreen(772, 151 + 136);
  assert.ok(pt2Screen.x >= 600);
  engine.handlePointer('begin', pt2Screen.x, pt2Screen.y);
  const tapOut = engine.handlePointer('end', pt2Screen.x, pt2Screen.y);
  assert.equal(tapOut.callbacks.length, 1);
  assert.equal(tapOut.callbacks[0].payload.questBattleId, 103202);
  assert.equal('questId' in tapOut.callbacks[0].payload, false);
  assert.equal(ctrl.viewport.isShiftedForDrawer(), true);
  assert.ok(ctrl.viewport.scrollX < beforeScrollX);

  // 372 restores scroll and unlocks tap
  engine.dispatchCommand(372);
  assert.equal(ctrl.viewport.isShiftedForDrawer(), false);
  assert.equal(ctrl.viewport.scrollX, beforeScrollX);
});

test('EventDungeon (391-394, 398): non-inverted Y, neighbor gate, pure observer 394, empty 398 immediate callback', () => {
  const engine = new EventMapEngine();
  // Pure observer 394 when Layer 15 unmounted must be a silent no-op
  const noop394 = engine.dispatchCommand(394);
  assert.equal(noop394.handled, true);
  assert.equal(noop394.callbacks.length, 0);

  const pushOut = engine.dispatchCommand(391, {
    mapId: 1001,
    mapWidth: 2,
    mapHeight: 2,
    pointList: [
      { pointId: 1, icon: { type: 'BATTLE', value: 0, name: '', num: 0 }, x: 500, y: 400, miniId: 1001, connectPointIdList: [2] },
      { pointId: 2, icon: { type: 'RANDOM', value: 0, name: '', num: 0 }, x: 700, y: 600, miniId: 0, connectPointIdList: [3] },
      { pointId: 3, icon: { type: 'BOSS_BATTLE', value: 0, name: '', num: 0 }, x: 900, y: 800, miniId: 0, connectPointIdList: [] },
    ],
  });
  assert.equal(pushOut.callbacks[0].kind, 'zero_arg');

  const ctrl = engine.getController(15);
  const p2 = ctrl.getState().points.find((p) => p.pointId === 2);
  const p3 = ctrl.getState().points.find((p) => p.pointId === 3);
  assert.equal(p2.selectable, true);
  assert.equal(p3.selectable, false);

  // Non-adjacent point 3 cannot be tapped
  const s3 = ctrl.viewport.worldToScreen(p3.x, p3.y);
  engine.handlePointer('begin', s3.x, s3.y);
  assert.equal(engine.handlePointer('end', s3.x, s3.y).callbacks.length, 0);

  // Pan away then 394 resets focus to current point with (0, +190)
  const focusedY = ctrl.viewport.scrollY;
  ctrl.viewport.panBy(0, 120);
  assert.notEqual(ctrl.viewport.scrollY, focusedY);
  engine.dispatchCommand(394);
  assert.equal(ctrl.viewport.scrollY, focusedY);

  // Tap selectable point 2 -> {"pointId": 2}
  const s2 = ctrl.viewport.worldToScreen(p2.x, p2.y);
  engine.handlePointer('begin', s2.x, s2.y);
  const tap2 = engine.handlePointer('end', s2.x, s2.y);
  assert.deepEqual(tap2.callbacks[0].payload, { pointId: 2 });

  // 398 with empty icon.type emits 0-arg immediately without moving
  const empty398 = engine.dispatchCommand(398, { icon: { type: '' } });
  assert.equal(empty398.callbacks[0].kind, 'zero_arg');
  assert.equal(ctrl.getState().currentPointId, 1);

  // 398 with valid icon reveals & moves to point 2
  const valid398 = engine.dispatchCommand(398, { icon: { type: 'BOX', value: 10, name: 'AP Potion', num: 1 } });
  assert.equal(valid398.callbacks[0].kind, 'zero_arg');
  assert.equal(ctrl.getState().currentPointId, 2);

  // 393 decide emits 0-arg callback
  const decOut = engine.dispatchCommand(393, { pointId: 3 });
  assert.equal(decOut.callbacks[0].kind, 'zero_arg');
  assert.equal(ctrl.getState().currentPointId, 3);
});

test('EventRaid (363-369, 397): 4 string acks, 0.5s enemy debounce + boss lock, 368 typewriter, 369 focus', () => {
  const engine = new EventMapEngine({ enemyDebounceMs: 500 });
  const push = engine.dispatchCommand(363, {
    mapWidth: 1,
    mapHeight: 1,
    enemyList: [
      { id: 'e1', enemyId: 101, x: 900, y: 1000 },
      { id: 'e2', enemyId: 102, x: 1120, y: 1000 },
    ],
    bossList: [{ id: 'b1', bossId: 901, x: 1020, y: 800 }],
  });
  assert.equal(push.callbacks[0].kind, 'string');
  assert.equal(push.callbacks[0].payload, 'SCENE_PUSH_EVENT_RAID');

  const ctrl = engine.getController(16);
  const se1 = ctrl.viewport.worldToScreen(900, 1000);
  const se2 = ctrl.viewport.worldToScreen(1120, 1000);
  const sb1 = ctrl.viewport.worldToScreen(1020, 800);

  // Rapidly tap 2 enemies within 0.5s -> queued, no immediate callback, boss locked!
  engine.handlePointer('begin', se1.x, se1.y);
  assert.equal(engine.handlePointer('end', se1.x, se1.y).callbacks.length, 0);
  assert.equal(ctrl.canTouchBoss(), false);

  // Boss click during debounce must be blocked
  engine.handlePointer('begin', sb1.x, sb1.y);
  assert.equal(engine.handlePointer('end', sb1.x, sb1.y).callbacks.length, 0);

  engine.handlePointer('begin', se2.x, se2.y);
  assert.equal(engine.handlePointer('end', se2.x, se2.y).callbacks.length, 0);

  // After 500ms tick -> single aggregated callback
  const flush = engine.tick(500);
  assert.deepEqual(flush.callbacks[0].payload, { touchedEnemyIdList: ['e1', 'e2'] });
  assert.equal(ctrl.canTouchBoss(), true);

  // Now boss tap succeeds and focuses (-104, -90)
  const sb1Now = ctrl.viewport.worldToScreen(1020, 800);
  engine.handlePointer('begin', sb1Now.x, sb1Now.y);
  const bossTap = engine.handlePointer('end', sb1Now.x, sb1Now.y);
  assert.deepEqual(bossTap.callbacks[0].payload, { touchedBossId: 'b1' });
  const focusedBossScreen = ctrl.viewport.worldToScreen(1020, 800);
  assert.equal(Math.round(focusedBossScreen.x), 512 - 104);
  assert.equal(Math.round(focusedBossScreen.y), 288 + 90);

  // Remaining 3 string acks + 367/368/369
  assert.equal(engine.dispatchCommand(365, { rewardList: [{ id: 'e1' }] }).callbacks[0].payload, 'SCENE_SHOW_REWARD_EVENT_RAID');
  assert.equal(engine.dispatchCommand(366, { bossList: [{ id: 'b2', bossId: 902, x: 1200, y: 900 }] }).callbacks[0].payload, 'SCENE_APP_BOSS_EVENT_RAID');
  assert.equal(engine.dispatchCommand(397, { enemyList: [{ id: 'e3', enemyId: 103, x: 850, y: 950 }] }).callbacks[0].payload, 'SCENE_APP_ENEMY_EVENT_RAID');
  engine.dispatchCommand(367);
  assert.equal(ctrl.getState().selectedBossId, null);
  engine.dispatchCommand(368, { message: '魔女出现＠全员集结' });
  assert.equal(ctrl.getState().messageBanner.message, '魔女出现\n全员集结');
  engine.dispatchCommand(369, { id: 'b1' });
  const focused369 = ctrl.viewport.worldToScreen(1020, 800);
  assert.equal(Math.round(focused369.x), 512 - 104);
});

test('PuellaHistoria (1006-1007), Scene0 (1020-1024), and Companion (341-345, 1025-1026)', () => {
  const engine = new EventMapEngine();

  // PuellaHistoria 1006
  const phOut = engine.dispatchCommand(1006, {
    vesselSoul: { x: 150, y: 375, scale: 0.76, opened: 3, effect: 0 },
    itemList: [
      { id: 1, x: 320, y: 317, scale: 0.76, state: 6, isClear: true, openUp: 1 },
      { id: 2, x: 444, y: 317, scale: 0.76, state: 1, isClear: false, openUp: 0 },
    ],
  });
  assert.deepEqual(phOut.callbacks[0].payload, { type: 'clear' });
  const phCtrl = engine.getController(17);
  const m2 = phCtrl.getState().items[1];
  const m2Tap = engine.handlePointer('end', m2.x, m2.y);
  assert.deepEqual(m2Tap.callbacks[0].payload, { type: 'selectItem', id: 2 });
  const vs = phCtrl.getState().vesselSoul;
  const vsTap = engine.handlePointer('end', vs.x, vs.y);
  assert.deepEqual(vsTap.callbacks[0].payload, { type: 'selectVesselSoul' });
  engine.dispatchCommand(1007);
  assert.equal(engine.layers.has(17), false);

  // Scene0 1020-1024 (tolerates nextWaitDay, default focus = last day, 1022 {} wakes up, chart popList)
  engine.dispatchCommand(1020, {
    displayFilmId: 12,
    displayFilmVersion: 1,
    filmList: [
      {
        id: 12,
        version: 1,
        status: 'NEW',
        nextWaitDay: 99,
        dayList: [
          { id: 1, section: 0, status: 'CLEAR', checkMessage: 'Line1@Line2' },
          { id: 2, section: 1, status: 'NEW', checkMessage: 'Day2@Info' },
          { id: 3, section: 1, status: 'NEW', checkMessage: 'Day3' },
        ],
      },
    ],
  });
  const s0Ctrl = engine.getController(36);
  // Default focus when focusDay omitted -> last day (id 3)
  assert.equal(s0Ctrl.getState().focusedDayId, 3);
  assert.deepEqual(s0Ctrl.getActiveFilm().dayList[0].tooltipLines, ['Line1', 'Line2']);

  // Wheel step back 1 day -> day 2 + SE 3
  const wheelBack = engine.handleWheel(-120);
  assert.equal(s0Ctrl.getState().focusedDayId, 2);
  assert.equal(wheelBack.sideEffects[0].seId, 3);

  // Tap monitor -> notifies film info & locks tap
  const mon = s0Ctrl.getState().monitorCenter;
  engine.handlePointer('begin', mon.x, mon.y);
  const monTap = engine.handlePointer('end', mon.x, mon.y);
  assert.deepEqual(monTap.callbacks[0].payload, {
    filmId: 12,
    filmVersion: 1,
    sectionId: 1,
    dayId: 2,
  });
  assert.equal(s0Ctrl.getState().tapLocked, true);

  // 1022 with empty {} MUST wakeup() and unlock clicks
  engine.dispatchCommand(1022, {});
  assert.equal(s0Ctrl.getState().tapLocked, false);

  // 1023 opens chart, tap outside emits {"status":"popList"}
  engine.dispatchCommand(1023);
  assert.equal(s0Ctrl.getState().chartOpen, true);
  engine.handlePointer('begin', 20, 20);
  const popChart = engine.handlePointer('end', 20, 20);
  assert.deepEqual(popChart.callbacks[0].payload, { status: 'popList' });
  assert.equal(s0Ctrl.getState().chartOpen, false);

  // 1021 pops Scene0
  engine.dispatchCommand(1021);
  assert.equal(engine.layers.has(36), false);

  // Companion AnotherQuest 341-345 (official 1nd typo)
  engine.dispatchCommand(341, [2001, 2002, 2004, 2005, 2006]);
  assert.equal(
    engine.getController(10).getState().assetPath,
    'resource/image_native/scene/anotherQuest/1nd/web_0021.ExportJson'
  );
  engine.dispatchCommand(343, { focusId: 2004, isRightRotation: true });
  assert.equal(engine.getController(10).getState().focusId, 2004);
  engine.dispatchCommand(344, { logoId: 2, textId: 3 });
  assert.match(engine.getController(10).getState().logoPath, /another_quest_2nd_logo_02\.png$/);
  engine.dispatchCommand(342);
  assert.equal(engine.layers.has(10), false);

  // Companion EventGetMajoMemoria 1025-1026 (numeric string memoriaId + overlayAboveWebView + 0-arg tap)
  const memPush = engine.dispatchCommand(1025, { memoriaId: '2042' });
  assert.equal(memPush.sideEffects[0].seId, 31);
  assert.equal(engine.getSnapshot().hasOverlayAboveWebView, true);
  assert.equal(engine.getController(37).getState().memoriaId, 2042);
  const memTap = engine.handlePointer('end', 512, 288);
  assert.equal(memTap.callbacks[0].kind, 'zero_arg');
  engine.dispatchCommand(1026);
  assert.equal(engine.layers.has(37), false);
});
