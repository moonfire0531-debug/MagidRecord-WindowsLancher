/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const srcDir = path.resolve(__dirname, '..', 'src', 'renderer');
const dstDir = path.resolve(__dirname, '..', 'dist', 'renderer');

fs.mkdirSync(dstDir, { recursive: true });
for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
  if (entry.isFile()) {
    fs.copyFileSync(path.join(srcDir, entry.name), path.join(dstDir, entry.name));
  }
}

/**
 * Zero-dependency CJS-to-browser IIFE wrapper for `@magia/story-engine`
 * (and `@magia/stage-live2d/dist/archive-caption.js`), exposing `window.MagiaStoryEngine`.
 * Ensures renderer code consumes the single authoritative M3.1 TS core without duplication.
 */
function buildStoryEngineBrowserBundle() {
  const stageDist = path.join(repoRoot, 'packages', 'stage-live2d', 'dist');
  const storyDist = path.join(repoRoot, 'packages', 'story-engine', 'dist');

  const modules = [
    {
      id: '@magia/stage-live2d/dist/archive-caption',
      file: path.join(stageDist, 'archive-caption.js'),
    },
    { id: './constants', file: path.join(storyDist, 'constants.js') },
    { id: './types', file: path.join(storyDist, 'types.js') },
    { id: './action-easing', file: path.join(storyDist, 'action-easing.js') },
    { id: './text-parser', file: path.join(storyDist, 'text-parser.js') },
    { id: './json-parser', file: path.join(storyDist, 'json-parser.js') },
    { id: './layout', file: path.join(storyDist, 'layout.js') },
    { id: './prologue', file: path.join(storyDist, 'prologue.js') },
    { id: './resource-resolver', file: path.join(storyDist, 'resource-resolver.js') },
    { id: './save-data', file: path.join(storyDist, 'save-data.js') },
    { id: './turn-queue', file: path.join(storyDist, 'turn-queue.js') },
    { id: './index', file: path.join(storyDist, 'index.js') },
  ];

  const parts = [];
  parts.push('/* SPDX-License-Identifier: GPL-3.0-only */');
  parts.push('/* Auto-generated browser IIFE bundle for @magia/story-engine (zero third-party bundler) */');
  parts.push('(function (root) {');
  parts.push('  "use strict";');
  parts.push('  var __factories = Object.create(null);');
  parts.push('  var __cache = Object.create(null);');
  parts.push('  function __require(id) {');
  parts.push('    if (Object.prototype.hasOwnProperty.call(__cache, id)) return __cache[id].exports;');
  parts.push('    var factory = __factories[id];');
  parts.push('    if (!factory) throw new Error("[MagiaStoryEngine] Unknown module: " + id);');
  parts.push('    var mod = { exports: {} };');
  parts.push('    __cache[id] = mod;');
  parts.push('    factory(mod, mod.exports, __require);');
  parts.push('    return mod.exports;');
  parts.push('  }');

  for (const mod of modules) {
    if (!fs.existsSync(mod.file)) {
      throw new Error(`Missing compiled module for story-engine bundle: ${mod.file}. Run pnpm build from repo root.`);
    }
    const raw = fs.readFileSync(mod.file, 'utf8').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
    parts.push(`  __factories[${JSON.stringify(mod.id)}] = function (module, exports, require) {`);
    parts.push(raw);
    parts.push('  };');
  }

  parts.push('  var api = __require("./index");');
  parts.push('  api.ArchiveCaption = __require("@magia/stage-live2d/dist/archive-caption");');
  parts.push('  root.MagiaStoryEngine = api;');
  parts.push('})(typeof window !== "undefined" ? window : globalThis);');

  fs.writeFileSync(path.join(dstDir, 'story-engine.bundle.js'), parts.join('\n'), 'utf8');
}

/**
 * Zero-dependency CJS-to-browser IIFE wrapper for `@magia/battle-engine`,
 * exposing `window.MagiaBattleEngine`, with build-time export verification.
 */
function buildBattleEngineBrowserBundle() {
  const battleDist = path.join(repoRoot, 'packages', 'battle-engine', 'dist');

  const modules = [
    { id: './constants', file: path.join(battleDist, 'constants.js') },
    { id: './mission-i18n', file: path.join(battleDist, 'mission-i18n.js') },
    { id: './types', file: path.join(battleDist, 'types.js') },
    { id: './prng', file: path.join(battleDist, 'prng.js') },
    { id: './model', file: path.join(battleDist, 'model.js') },
    { id: './disc-pool', file: path.join(battleDist, 'disc-pool.js') },
    { id: './art-system', file: path.join(battleDist, 'art-system.js') },
    { id: './target-resolver', file: path.join(battleDist, 'target-resolver.js') },
    { id: './damage-calc', file: path.join(battleDist, 'damage-calc.js') },
    { id: './ticket-manager', file: path.join(battleDist, 'ticket-manager.js') },
    { id: './ai', file: path.join(battleDist, 'ai.js') },
    { id: './result-serializer', file: path.join(battleDist, 'result-serializer.js') },
    { id: './turn-engine', file: path.join(battleDist, 'turn-engine.js') },
    { id: './index', file: path.join(battleDist, 'index.js') },
  ];

  const parts = [];
  parts.push('/* SPDX-License-Identifier: GPL-3.0-only */');
  parts.push('/* Auto-generated browser IIFE bundle for @magia/battle-engine (zero third-party bundler) */');
  parts.push('(function (root) {');
  parts.push('  "use strict";');
  parts.push('  var __factories = Object.create(null);');
  parts.push('  var __cache = Object.create(null);');
  parts.push('  function __require(id) {');
  parts.push('    if (Object.prototype.hasOwnProperty.call(__cache, id)) return __cache[id].exports;');
  parts.push('    var factory = __factories[id];');
  parts.push('    if (!factory) throw new Error("[MagiaBattleEngine] Unknown module: " + id);');
  parts.push('    var mod = { exports: {} };');
  parts.push('    __cache[id] = mod;');
  parts.push('    factory(mod, mod.exports, __require);');
  parts.push('    return mod.exports;');
  parts.push('  }');

  for (const mod of modules) {
    if (!fs.existsSync(mod.file)) {
      throw new Error(`Missing compiled module for battle-engine bundle: ${mod.file}. Run pnpm build from repo root.`);
    }
    const raw = fs.readFileSync(mod.file, 'utf8').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
    parts.push(`  __factories[${JSON.stringify(mod.id)}] = function (module, exports, require) {`);
    parts.push(raw);
    parts.push('  };');
  }

  parts.push('  var api = __require("./index");');
  parts.push('  root.MagiaBattleEngine = api;');
  parts.push('})(typeof window !== "undefined" ? window : globalThis);');

  const bundleSource = parts.join('\n');

  // Build-time verification in isolated VM context
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(bundleSource, sandbox, { filename: 'battle-engine.bundle.js' });
  const api = sandbox.MagiaBattleEngine;
  const requiredExports = [
    'BattleEngine',
    'BattleModel',
    'BattleUnit',
    'translateBattleMissionDescription',
    'BATTLE_MISSION_FALLBACKS',
    'CampSide',
    'DiscType',
    'Alignment',
    'StatusFlag',
    'SkillCode',
    'BuffObject',
    'ConditionKind',
    'ConditionBadId',
    'ConditionGoodId',
    'TicketType',
    'TicketCategory',
    'FailedType',
    'FinishType',
    'BattleType',
    'MIN_MP',
    'MAX_MP',
    'MAX_CP',
    'MAX_CHARGE_COUNT',
    'serializeBattleResult',
  ];
  const missing = requiredExports.filter((k) => !api || api[k] === undefined);
  if (missing.length > 0) {
    throw new Error(`[buildBattleEngineBrowserBundle] Missing core exports: ${missing.join(', ')}`);
  }

  fs.writeFileSync(path.join(dstDir, 'battle-engine.bundle.js'), bundleSource, 'utf8');
}

/**
 * Zero-dependency CJS-to-browser IIFE wrapper for `@magia/event-map-engine`,
 * exposing `window.MagiaEventMapEngine`, with build-time VM export verification.
 */
function buildEventMapEngineBrowserBundle() {
  const eventMapDist = path.join(repoRoot, 'packages', 'event-map-engine', 'dist');

  const modules = [
    { id: './constants', file: path.join(eventMapDist, 'constants.js') },
    { id: './types', file: path.join(eventMapDist, 'types.js') },
    { id: './layer-stack', file: path.join(eventMapDist, 'layer-stack.js') },
    { id: './coordinate-transform', file: path.join(eventMapDist, 'coordinate-transform.js') },
    { id: './viewport', file: path.join(eventMapDist, 'viewport.js') },
    { id: './edge-layout', file: path.join(eventMapDist, 'edge-layout.js') },
    { id: './hit-tester', file: path.join(eventMapDist, 'hit-tester.js') },
    { id: './family-controllers', file: path.join(eventMapDist, 'family-controllers.js') },
    { id: './engine', file: path.join(eventMapDist, 'engine.js') },
    { id: './index', file: path.join(eventMapDist, 'index.js') },
  ];

  const parts = [];
  parts.push('/* SPDX-License-Identifier: GPL-3.0-only */');
  parts.push('/* Auto-generated browser IIFE bundle for @magia/event-map-engine (zero third-party bundler) */');
  parts.push('(function (root) {');
  parts.push('  "use strict";');
  parts.push('  var __factories = Object.create(null);');
  parts.push('  var __cache = Object.create(null);');
  parts.push('  function __require(id) {');
  parts.push('    if (Object.prototype.hasOwnProperty.call(__cache, id)) return __cache[id].exports;');
  parts.push('    var factory = __factories[id];');
  parts.push('    if (!factory) throw new Error("[MagiaEventMapEngine] Unknown module: " + id);');
  parts.push('    var mod = { exports: {} };');
  parts.push('    __cache[id] = mod;');
  parts.push('    factory(mod, mod.exports, __require);');
  parts.push('    return mod.exports;');
  parts.push('  }');

  for (const mod of modules) {
    if (!fs.existsSync(mod.file)) {
      throw new Error(`Missing compiled module for event-map-engine bundle: ${mod.file}. Run pnpm build from repo root.`);
    }
    const raw = fs.readFileSync(mod.file, 'utf8').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
    parts.push(`  __factories[${JSON.stringify(mod.id)}] = function (module, exports, require) {`);
    parts.push(raw);
    parts.push('  };');
  }

  parts.push('  var api = __require("./index");');
  parts.push('  root.MagiaEventMapEngine = api;');
  parts.push('})(typeof window !== "undefined" ? window : globalThis);');

  const bundleSource = parts.join('\n');

  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(bundleSource, sandbox, { filename: 'event-map-engine.bundle.js' });
  const api = sandbox.MagiaEventMapEngine;
  const requiredExports = [
    'EventMapEngine',
    'SceneLayerStack',
    'MapViewportController',
    'EVENT_MAP_COMMAND_CODES',
    'EVENT_MAP_COMMAND_LIST',
    'SCENE_LAYER_IDS',
    'isEventMapCommandCode',
    'normalizeMapStatus',
    'projectSingleRaidPoint',
    'projectDungeonPoint',
    'projectBranchGridPoint',
    'buildBranchOrthogonalEdges',
    'buildStraightEdges',
    'ANOTHER_QUEST_PART1_EXPORT_JSON',
  ];
  const missing = requiredExports.filter((k) => !api || api[k] === undefined);
  if (missing.length > 0) {
    throw new Error(`[buildEventMapEngineBrowserBundle] Missing core exports: ${missing.join(', ')}`);
  }

  fs.writeFileSync(path.join(dstDir, 'event-map-engine.bundle.js'), bundleSource, 'utf8');
}

/**
 * Zero-dependency CJS-to-browser IIFE wrapper for CocoStudio Armature Core,
 * FrameEventInterpreter, VFXJ parser, and BattleClock from `@magia/stage-live2d`,
 * exposing `window.MagiaArmatureCore`, with build-time VM export verification.
 */
function buildArmatureCoreBrowserBundle() {
  const stageDist = path.join(repoRoot, 'packages', 'stage-live2d', 'dist');

  const modules = [
    { id: './plist-parser', file: path.join(stageDist, 'plist-parser.js') },
    { id: './armature-core', file: path.join(stageDist, 'armature-core.js') },
    { id: './frame-event-interpreter', file: path.join(stageDist, 'frame-event-interpreter.js') },
    { id: './vfxj-parser', file: path.join(stageDist, 'vfxj-parser.js') },
    { id: './battle-presentation-math', file: path.join(stageDist, 'battle-presentation-math.js') },
  ];

  const parts = [];
  parts.push('/* SPDX-License-Identifier: GPL-3.0-only */');
  parts.push('/* Auto-generated browser IIFE bundle for @magia/stage-live2d Armature Core (zero third-party bundler) */');
  parts.push('(function (root) {');
  parts.push('  "use strict";');
  parts.push('  var __factories = Object.create(null);');
  parts.push('  var __cache = Object.create(null);');
  parts.push('  function __require(id) {');
  parts.push('    if (Object.prototype.hasOwnProperty.call(__cache, id)) return __cache[id].exports;');
  parts.push('    var factory = __factories[id];');
  parts.push('    if (!factory) throw new Error("[MagiaArmatureCore] Unknown module: " + id);');
  parts.push('    var mod = { exports: {} };');
  parts.push('    __cache[id] = mod;');
  parts.push('    factory(mod, mod.exports, __require);');
  parts.push('    return mod.exports;');
  parts.push('  }');

  for (const mod of modules) {
    if (!fs.existsSync(mod.file)) {
      throw new Error(`Missing compiled module for armature-core bundle: ${mod.file}. Run pnpm build from repo root.`);
    }
    const raw = fs.readFileSync(mod.file, 'utf8').replace(/^\/\/# sourceMappingURL=.*$/gm, '');
    parts.push(`  __factories[${JSON.stringify(mod.id)}] = function (module, exports, require) {`);
    parts.push(raw);
    parts.push('  };');
  }

  parts.push('  var api = Object.assign(');
  parts.push('    {},');
  parts.push('    __require("./plist-parser"),');
  parts.push('    __require("./armature-core"),');
  parts.push('    __require("./frame-event-interpreter"),');
  parts.push('    __require("./vfxj-parser"),');
  parts.push('    __require("./battle-presentation-math")');
  parts.push('  );');
  parts.push('  root.MagiaArmatureCore = api;');
  parts.push('})(typeof window !== "undefined" ? window : globalThis);');

  const bundleSource = parts.join('\n');

  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(bundleSource, sandbox, { filename: 'armature-core.bundle.js' });
  const api = sandbox.MagiaArmatureCore;
  const requiredExports = [
    'parseCocosPlist',
    'evalCocosTween',
    'parseExportJsonArmature',
    'resolveArmatureMovement',
    'ArmatureInstance',
    'parseFrameEventString',
    'FrameEventInterpreter',
    'ALL_FRAME_EVENT_COMMANDS',
    'parseVfxj',
    'getVfxEntryForKeyframe',
    'classifyVfxSemantic',
    'BattleClock',
    'FIELD_BASE_LEFT',
    'FIELD_BASE_RIGHT',
    'FIELD_UNIT_SCALE',
    'getGridWorldPos',
    'getPriority',
    'worldToCanvas',
    'canvasToWorld',
    'posToGridXY',
    'easeOutPower',
    'GRID_RANGE_BIAS_TABLE_1',
    'GRID_RANGE_BIAS_TABLE_2',
  ];
  const missing = requiredExports.filter((k) => !api || api[k] === undefined);
  if (missing.length > 0) {
    throw new Error(`[buildArmatureCoreBrowserBundle] Missing core exports: ${missing.join(', ')}`);
  }

  fs.writeFileSync(path.join(dstDir, 'armature-core.bundle.js'), bundleSource, 'utf8');
}

buildStoryEngineBrowserBundle();
buildBattleEngineBrowserBundle();
buildEventMapEngineBrowserBundle();
buildArmatureCoreBrowserBundle();
