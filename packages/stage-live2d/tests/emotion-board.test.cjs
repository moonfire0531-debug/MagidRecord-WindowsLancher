/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const readCompactCatalog = require('../../offline-core/vendor-src/read-compact-catalog.js');
const {
  EMOTION_BOARD_SIZE,
  EMOTION_CELL_HIT_RADIUS,
  EMOTION_TAP_MAX_DRAG_PX,
  EmotionBoardEngine,
  computeCenteringCamera,
  computeScaleKeepingCenter,
  formatEmotionCorrectionSlots,
  formatSkillIconPath,
  resolveEmotionParentId,
  resolveEmotionPointType,
  truncateEmotionSkillDescription,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const CATALOG_PATH = path.join(REPO_ROOT, 'runtime-assets', 'apk-extracted', 'assets', 'magia', 'offline', 'catalog.json');

test('All 230 real character Emotion Board trees (23,248 cells) validate 100% against T2 spec', () => {
  const catalog = readCompactCatalog(CATALOG_PATH);
  const groups = catalog.mentalEnhancement && catalog.mentalEnhancement.groups;
  const cellTable = catalog.tables && catalog.tables.charaEnhancementCell;
  assert.ok(groups && cellTable, 'catalog must contain mentalEnhancement.groups and tables.charaEnhancementCell');

  const byChara = new Map();
  for (const [groupId, cellIds] of Object.entries(groups)) {
    const cells = cellIds.map((id) => cellTable[String(id)]).filter(Boolean);
    byChara.set(Number(groupId), cells);
  }

  assert.equal(byChara.size, 230, `expected 230 character trees, got ${byChara.size}`);
  let totalCells = 0;
  let skillCount = 0;
  let abilityCount = 0;
  let parentMismatch = 0;

  for (const [charaId, cells] of byChara.entries()) {
    totalCells += cells.length;
    const startCells = cells.filter((c) => c.enhancementType === 'START');
    assert.equal(startCells.length, 1, `chara ${charaId} must have 1 START cell`);
    assert.equal(startCells[0].pointX, 2048);
    assert.equal(startCells[0].pointY, 2048);

    const engine = new EmotionBoardEngine(1024, 576);
    engine.push({ pointList: cells, openedPointList: [{ charaEnhancementCellId: startCells[0].charaEnhancementCellId }] });
    assert.equal(engine.nodes.size, cells.length);

    for (const c of cells) {
      if (c.enhancementType !== 'START' && c.sourceCellId !== c.needOpenedCellId) {
        parentMismatch++;
      }
      const t = resolveEmotionPointType(c);
      if (t === 8) skillCount++;
      if (t === 9) abilityCount++;
    }

    // Verify at least one deep leaf produces a valid root-to-leaf LIFO unlock chain
    const deepest = cells[cells.length - 1];
    const order = engine.prepareUnlockStack({ aplayList: [{ charaEnhancementCellId: deepest.charaEnhancementCellId }] });
    assert.ok(order.length >= 1);
    assert.equal(order[order.length - 1], deepest.charaEnhancementCellId);
    // First item in LIFO unlock order must be UNLOCKABLE (direct child of START)
    assert.equal(engine.nodes.get(order[0]).status, 2);
  }

  assert.equal(totalCells, 23248);
  assert.equal(parentMismatch, 0);
  assert.equal(skillCount, 230);
  assert.equal(abilityCount, 2828);
});

test('EmotionBoardEngine scaling, hit-test, LIFO unlock cascade, Cut-in digits, truncation, and double-pop idempotency', () => {
  assert.equal(EMOTION_BOARD_SIZE, 4096);
  assert.equal(EMOTION_TAP_MAX_DRAG_PX, 12.0);
  assert.equal(EMOTION_CELL_HIT_RADIUS, 60.0);

  const pointList = [
    { charaEnhancementCellId: 1, enhancementType: 'START', pointX: 2048, pointY: 2048 },
    { charaEnhancementCellId: 2, needOpenedCellId: 1, enhancementType: 'HP', effectValue: 300, pointX: 2248, pointY: 2048 },
    { charaEnhancementCellId: 3, sourceCellId: 2, enhancementType: 'DISK_ACCELE', effectValue: 50, pointX: 2448, pointY: 2048 },
    {
      charaEnhancementCellId: 4,
      sourceCellId: 3,
      enhancementType: 'SKILL',
      pointX: 2648,
      pointY: 2048,
      emotionSkill: { name: '精神主动技', shortDescription: '超长技能说明文本测试截断算法是否正常添加省略号', groupId: 12, type: 'SKILL' },
    },
  ];

  // Test dual-end parent resolution (cell 2 only has needOpenedCellId, cell 3 only has sourceCellId)
  assert.equal(resolveEmotionParentId(pointList[1]), 1);
  assert.equal(resolveEmotionParentId(pointList[2]), 2);

  const engine = new EmotionBoardEngine(1024, 576);
  engine.push({ pointList, openedPointList: [{ charaEnhancementCellId: 1 }] });
  assert.equal(engine.nodes.get(1).status, 0); // START
  assert.equal(engine.nodes.get(2).status, 2); // UNLOCKABLE
  assert.equal(engine.nodes.get(3).status, 1); // LOCKED
  assert.equal(engine.nodes.get(4).status, 1); // LOCKED

  // Viewport center preservation across 100% -> 50% -> 75% -> 100%
  const cam100 = computeCenteringCamera(2248, 2048, 1.0, 1024, 576);
  const cam50 = computeScaleKeepingCenter(cam100.x, cam100.y, 1.0, 0.5, 1024, 576);
  const worldBeforeX = (cam100.x + 512) / 1.0;
  const worldAfterX = (cam50.x + 512) / 0.5;
  assert.ok(Math.abs(worldBeforeX - worldAfterX) < 1e-6);

  engine.setScalePercent(50);
  // Tap directly on cell 2 at 50% scale: screenX = 2248*0.5 - cam.x
  const tapX = 2248 * engine.scale - engine.camera.x;
  const tapY = 2048 * engine.scale - engine.camera.y;
  const tapHit = engine.handleTap(tapX + 25, tapY); // 25px at 50% = 50px in board space (<= 60px)
  assert.equal(tapHit.notifyCellId, 2);
  const tapMiss = engine.handleTap(tapX + 35, tapY); // 35px at 50% = 70px in board space (> 60px)
  assert.equal(tapMiss.notifyCellId, null);

  // Tap START node -> centers, does NOT notify
  const startTapX = 2048 * engine.scale - engine.camera.x;
  const startTapY = 2048 * engine.scale - engine.camera.y;
  const startHit = engine.handleTap(startTapX, startTapY);
  assert.equal(startHit.hit?.cellId, 1);
  assert.equal(startHit.notifyCellId, null);

  // Command 1003 with leaf cell 4 (and an ignored 2nd entry): builds LIFO [2, 3, 4]
  const queue = engine.prepareUnlockStack({
    aplayList: [{ charaEnhancementCellId: 4 }, { charaEnhancementCellId: 2 }],
  });
  assert.deepEqual(queue, [2, 3, 4]);

  const step1 = engine.applyNextUnlockStep();
  assert.equal(step1.unlocked.cellId, 2);
  assert.equal(step1.unlocked.status, 3);
  assert.deepEqual(step1.newlyUnlockableChildren.map((c) => c.cellId), [3]);

  const step2 = engine.applyNextUnlockStep();
  assert.equal(step2.unlocked.cellId, 3);
  assert.deepEqual(step2.newlyUnlockableChildren.map((c) => c.cellId), [4]);

  const step3 = engine.applyNextUnlockStep();
  assert.equal(step3.unlocked.cellId, 4);
  assert.equal(engine.applyNextUnlockStep(), null);

  // Cut-in 5-digit left-aligned formatting
  assert.deepEqual(formatEmotionCorrectionSlots(4, 300), {
    displayValue: 300,
    isPercent: false,
    slots: ['3', '0', '0', null, null],
  });
  assert.deepEqual(formatEmotionCorrectionSlots(5, 50), {
    displayValue: 5,
    isPercent: true,
    slots: ['5', '%', null, null, null],
  });
  assert.equal(formatSkillIconPath(12), 'resource/image_native/art/icon_skill_0012.png');

  // Skill description truncation with U+2026
  const truncated = truncateEmotionSkillDescription('一二三四五六七八九十', (s) => Array.from(s).length <= 6);
  assert.equal(truncated, '一二三四五…');

  // Double pop (1001) idempotency for charaReset flow
  engine.pop();
  engine.pop();
  assert.equal(engine.mounted, false);
});
