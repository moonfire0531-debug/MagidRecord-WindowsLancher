/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * End-to-end battle contract regression verifier for M4.1:
 * Loads real local MCATBIN1 catalog + @magia/offline-core (isolated tmp storage,
 * never touching user-data/slots/) and runs full:
 *   quest/start (or arena/start, groupBattle/battle/start)
 *     -> quest/native/get
 *     -> @magia/battle-engine deterministic auto-battle
 *     -> quest/native/result/send
 * asserting 100% compliance with offline-core/vendor-src/settlement.js, arena.js,
 * group-battle.js, and native-continue.js.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const {
  OfflineRuntimeManager,
  loadCompactCatalog,
  createFileStoreBridge,
} = require(path.join(ROOT, 'packages', 'offline-core', 'dist', 'index.js'));

const {
  BattleEngine,
  StatusFlag,
} = require(path.join(ROOT, 'packages', 'battle-engine', 'dist', 'index.js'));

const { ZipVfs } = require(path.join(ROOT, 'packages', 'web-middleware', 'dist', 'index.js'));

const CATALOG_PATH = path.join(
  ROOT,
  'runtime-assets',
  'apk-extracted',
  'assets',
  'magia',
  'offline',
  'catalog.json'
);
const EXTERNAL_PACKS_DIR = path.join(ROOT, 'runtime-assets', 'external-packs');

function assertOk(reply, label) {
  assert.ok(reply, `${label}: empty reply`);
  if (reply.status !== 200 || (reply.body && reply.body.resultCode === 'error')) {
    throw new Error(
      `${label} failed (status=${reply.status}): ${JSON.stringify(reply.body).slice(0, 600)}`
    );
  }
  return reply.body;
}

/**
 * Builds valid quest/start params: omits helper when solo=true and allowed,
 * otherwise picks an allowed NPC helper or local support helper from the catalog.
 */
function buildQuestStartParams(catalogData, questBattleId, { solo = true, deckType = 11 } = {}) {
  const params = { questBattleId, deckType };
  const def = catalogData.battle?.quests?.[String(questBattleId)];
  const master = catalogData.tables?.questBattle?.[String(questBattleId)];
  if (!def || !master) return params;

  const npcIds = def.npcHelpIds || (def.npcHelpId ? [def.npcHelpId] : []);
  const optionalNpc = def.optionalNpcSupport === true;
  const canSolo =
    solo &&
    !master.skipHelper &&
    (!npcIds.length || optionalNpc) &&
    ['NORMAL', 'HARD'].includes(master.questBattleType) &&
    ['QUEST', 'NO_CONTINUE'].includes(def.native?.battleType);

  if (canSolo || master.skipHelper) {
    return params;
  }

  if (npcIds.length > 0 && (!optionalNpc || !def.localSupportIds?.length)) {
    params.npcHelpId = npcIds[0];
    return params;
  }

  if (Array.isArray(def.localSupportIds) && def.localSupportIds.length > 0) {
    for (const helperUid of def.localSupportIds) {
      const helper = catalogData.battle?.localHelpers?.[helperUid];
      if (helper && helper.userId && helper.userCardId) {
        params.helperUserId = helper.userId;
        params.helperUserCardId = helper.userCardId;
        return params;
      }
    }
  }

  return params;
}

/**
 * Executes a full quest battle cycle against an isolated OfflineRuntimeManager session.
 */
function runQuestCycle(
  mgr,
  catalogData,
  questBattleId,
  {
    label,
    seed = 20261217,
    solo = true,
    deckType = 11,
    customRunner = null,
  }
) {
  const startParams = buildQuestStartParams(catalogData, questBattleId, { solo, deckType });
  const startBody = assertOk(
    mgr.dispatchSync('POST', '/magica/api/quest/start', startParams),
    `${label}: quest/start`
  );
  const battleResultId = startBody.userQuestBattleResultList?.[0]?.id;
  assert.ok(battleResultId, `${label}: missing userQuestBattleResultId`);

  const nativeBody = assertOk(
    mgr.dispatchSync('POST', '/magica/api/quest/native/get', {
      userQuestBattleResultId: battleResultId,
    }),
    `${label}: quest/native/get`
  );
  assert.ok(Array.isArray(nativeBody.waveList) && nativeBody.waveList.length > 0, `${label}: empty waveList`);
  assert.ok(Array.isArray(nativeBody.playerList) && nativeBody.playerList.length > 0, `${label}: empty playerList`);

  const engine = new BattleEngine(nativeBody, {
    seed,
    userQuestBattleResultId: battleResultId,
  });

  const payload = customRunner ? customRunner(engine, nativeBody, battleResultId) : engine.runAutoBattle(200);

  const settleBody = assertOk(
    mgr.dispatchSync('POST', '/magica/api/quest/native/result/send', payload),
    `${label}: quest/native/result/send`
  );
  assert.equal(settleBody.resultCode, 'success', `${label}: settlement resultCode must be success`);

  return { startBody, nativeBody, engine, payload, settleBody };
}

async function main() {
  const t0 = Date.now();
  assert.ok(fs.existsSync(CATALOG_PATH), `Catalog not found at ${CATALOG_PATH}`);

  console.log(`[verify-battle] Loading compact catalog: ${CATALOG_PATH}`);
  const loadedCatalog = loadCompactCatalog(CATALOG_PATH);
  console.log(
    `[verify-battle] Catalog decoded in ${loadedCatalog.decodeMs}ms ` +
      `(quests=${Object.keys(loadedCatalog.data.battle?.quests || {}).length}, ` +
      `arts=${Object.keys(loadedCatalog.data.battle?.arts || {}).length})`
  );

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-verify-battle-'));
  const results = [];
  let sessionSeq = 0;

  // Bootstrap one isolated 'full' profile snapshot once and clone per case for fast isolated runs
  const baseSeedDir = path.join(tmpRoot, 'seed-full');
  fs.mkdirSync(baseSeedDir, { recursive: true });
  {
    const seedMgr = new OfflineRuntimeManager({ catalog: loadedCatalog, deferStart: true });
    seedMgr.startSessionWithBridge({
      profileId: 'full',
      storeBridge: createFileStoreBridge(baseSeedDir),
      saveDir: baseSeedDir,
      clockMode: 'historical',
      dateStr: '2024-07-20',
      soloQuestSupport: true,
    });
    seedMgr.stopSession();
  }

  const withIsolatedSession = (
    { profileId = 'full', dateStr = '2024-07-20', soloQuestSupport = true, activityOverride = undefined },
    fn
  ) => {
    const saveDir = path.join(tmpRoot, `slot-${++sessionSeq}`);
    if (profileId === 'full') {
      fs.cpSync(baseSeedDir, saveDir, { recursive: true });
    } else {
      fs.mkdirSync(saveDir, { recursive: true });
    }
    const bridge = createFileStoreBridge(saveDir);
    const mgr = new OfflineRuntimeManager({
      catalog: loadedCatalog,
      deferStart: true,
    });
    mgr.startSessionWithBridge({
      profileId,
      storeBridge: bridge,
      saveDir,
      clockMode: 'historical',
      dateStr,
      soloQuestSupport,
      activityOverride,
    });
    try {
      return fn(mgr);
    } finally {
      mgr.stopSession();
    }
  };

  const filterArg = process.argv.find((a) => a.startsWith('--filter='));
  const caseFilter = filterArg ? filterArg.slice('--filter='.length).toLowerCase() : '';

  const runCase = (name, fn) => {
    if (caseFilter && !name.toLowerCase().includes(caseFilter)) return;
    const c0 = Date.now();
    const detail = fn();
    const ms = Date.now() - c0;
    results.push({ name, ms, detail });
    console.log(`  ✔ ${name} (${ms}ms) ${detail ? `— ${detail}` : ''}`);
  };

  try {
    // -----------------------------------------------------------------------
    // 1. Main Story Quest (multi-wave + 3-star missions + first-clear rewards)
    // -----------------------------------------------------------------------
    runCase('1. Main Story (1011011, multi-wave + 3-star + first-clear)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const { payload, settleBody } = runQuestCycle(mgr, loadedCatalog.data, 1011011, {
          label: 'MainStory-1011011',
          seed: 1011011,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        assert.ok(payload.totalWave >= 2, `Expected multi-wave quest, got ${payload.totalWave}`);
        assert.equal(payload.waveList.length, payload.totalWave);
        const qb = (settleBody.userQuestBattleList || []).find((r) => r.questBattleId === 1011011);
        assert.ok(qb && qb.cleared === true, 'Quest must be marked cleared after first-clear');
        const stars = [qb.missionStatus1, qb.missionStatus2, qb.missionStatus3].filter(
          (s) => s === 'CLEARED'
        ).length;
        return `waves=${payload.totalWave}, turns=${payload.totalTurn}, kills=${payload.killNum}, stars=${stars}/3`;
      })
    );

    // -----------------------------------------------------------------------
    // 2. Sub / Chara / Enhancement Quests with 1-5 player NO-HELPER party
    // -----------------------------------------------------------------------
    runCase('2a. Sub Quest (2052011, no-helper 1-5 party)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const { nativeBody, payload } = runQuestCycle(mgr, loadedCatalog.data, 2052011, {
          label: 'SubQuest-2052011',
          seed: 2052011,
          solo: true,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        assert.ok(nativeBody.playerList.every((p) => !p.helper), 'Expected no-helper party');
        assert.ok(nativeBody.playerList.length >= 1 && nativeBody.playerList.length <= 5);
        return `players=${nativeBody.playerList.length} (no-helper), turns=${payload.totalTurn}, kills=${payload.killNum}`;
      })
    );

    runCase('2b. Chara Quest (3100111, no-helper 1-5 party)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const { nativeBody, payload } = runQuestCycle(mgr, loadedCatalog.data, 3100111, {
          label: 'CharaQuest-3100111',
          seed: 3100111,
          solo: true,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        assert.ok(nativeBody.playerList.every((p) => !p.helper), 'Expected no-helper party');
        return `players=${nativeBody.playerList.length} (no-helper), turns=${payload.totalTurn}, kills=${payload.killNum}`;
      })
    );

    runCase('2c. Enhancement Quest (4000711, no-helper 5-player party)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const mp = assertOk(
          mgr.dispatchSync('GET', '/magica/api/page/MyPage?value=userDeckList,userCardList'),
          'MyPage(5-player deck)'
        );
        const deck11 = (mp.userDeckList || []).find((d) => d.deckType === 11);
        const sheet = loadedCatalog.data.tables.formationSheet[String(deck11.formationSheetId)];
        const validPositions = [];
        for (let pos = 1; pos <= 9; pos++) {
          if (sheet && sheet[`placeSkillId${pos}`] !== undefined) validPositions.push(pos);
        }
        const seenChara = new Set();
        const cards = [];
        for (const c of mp.userCardList || []) {
          if (c.enabled !== true) continue;
          const cardMaster = loadedCatalog.data.tables.card[String(c.cardId)];
          const charaNo = cardMaster?.charaNo ?? c.cardId;
          if (seenChara.has(charaNo)) continue;
          seenChara.add(charaNo);
          cards.push(c);
          if (cards.length === 5) break;
        }
        assert.ok(deck11 && cards.length === 5 && validPositions.length >= 5, 'Expected 5 distinct charas & 5 formation positions');
        assertOk(
          mgr.dispatchSync('POST', '/magica/api/userDeck/save', {
            deckType: 11,
            formationSheetId: deck11.formationSheetId,
            name: 'Solo5Party',
            questPositionIds: validPositions.slice(0, 5),
            userCardIds: cards.map((c) => c.id),
            questEpisodeUserCardId: cards[0].id,
            userPieceIdLists: [[], [], [], [], []],
          }),
          'userDeck/save(11, 5-player)'
        );
        const { nativeBody, payload } = runQuestCycle(mgr, loadedCatalog.data, 4000711, {
          label: 'Enhancement-4000711',
          seed: 4000711,
          solo: true,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        assert.equal(nativeBody.playerList.length, 5, 'Expected 5-player no-helper party');
        assert.ok(nativeBody.playerList.every((p) => !p.helper), 'Expected no-helper party');
        return `players=${nativeBody.playerList.length} (no-helper), turns=${payload.totalTurn}, kills=${payload.killNum}`;
      })
    );

    // -----------------------------------------------------------------------
    // 3. Multi-Part 2x2 / 3x3 Boss Quest (1011033)
    // -----------------------------------------------------------------------
    runCase('3. Multi-Part Boss (1011033, posBody aggregation & exact killNum)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        let bossPartsVerified = false;
        let expectedBodyCount = 0;

        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 1011033, {
          label: 'MultiPartBoss-1011033',
          seed: 1011033,
          customRunner: (engine, nativeBody) => {
            for (const w of nativeBody.waveList) {
              for (const e of w.enemyList) {
                const isBody = !e.posBody || e.posBody === e.pos;
                if (isBody && e.hp > 0) expectedBodyCount += 1;
                if (e.posBody && e.posBody !== e.pos) bossPartsVerified = true;
              }
            }
            assert.equal(bossPartsVerified, true, 'Quest 1011033 must contain multi-part boss satellite cells');
            const res = engine.runAutoBattle(200);
            // Verify final wave boss body has BOSS_BODY bit set
            const bossBodies = engine.model.enemyCamp
              .getBodyUnits()
              .filter((u) => (u.statusFlags & StatusFlag.BOSS_BODY) !== 0);
            assert.ok(bossBodies.length >= 1, 'Boss body must have StatusFlag.BOSS_BODY set');
            return res;
          },
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        assert.equal(
          payload.killNum,
          expectedBodyCount,
          `killNum (${payload.killNum}) must match body count (${expectedBodyCount}), never satellite cells`
        );
        return `waves=${payload.totalWave}, bodyKills=${payload.killNum} (satellite cells excluded)`;
      })
    );

    // -----------------------------------------------------------------------
    // 4. Mirrors Arena (ARENA matching -> arena/start -> native/get -> result/send)
    // -----------------------------------------------------------------------
    runCase('4. Mirrors Arena (FREE_RANK matching -> arena/start -> PvP battle -> settlement)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const arenaPage = assertOk(
          mgr.dispatchSync('GET', '/magica/api/page/ArenaFreeRank'),
          'ArenaFreeRank'
        );
        const match = arenaPage.userArenaBattleMatch;
        assert.ok(match && match.opponentUserId1, 'Missing Arena match opponent');

        const startBody = assertOk(
          mgr.dispatchSync('POST', '/magica/api/arena/start', {
            arenaBattleType: 'FREE_RANK',
            opponentUserId: match.opponentUserId1,
            arenaBattleOpponentTeamType: 'A',
          }),
          'arena/start'
        );
        const battleResultId = startBody.userQuestBattleResultList?.[0]?.id;
        assert.ok(battleResultId, 'Missing Arena battleResultId');

        const nativeBody = assertOk(
          mgr.dispatchSync('POST', '/magica/api/quest/native/get', {
            userQuestBattleResultId: battleResultId,
          }),
          'Arena quest/native/get'
        );
        assert.equal(nativeBody.battleType, 'ARENA');

        const engine = new BattleEngine(nativeBody, {
          seed: 4444,
          userQuestBattleResultId: battleResultId,
        });
        assert.equal(engine.model.isArena(), true);
        const payload = engine.runAutoBattle(100);

        const settleBody = assertOk(
          mgr.dispatchSync('POST', '/magica/api/quest/native/result/send', payload),
          'Arena result/send'
        );
        assert.equal(settleBody.resultCode, 'success');
        return `result=${payload.result}, turns=${payload.totalTurn}, dmg=${payload.totalDamage}`;
      })
    );

    // -----------------------------------------------------------------------
    // 5. Real Historical Event Modes (5 modes: DailyTower, EventWitch, EventBranch, EventTower, GroupBattle)
    // -----------------------------------------------------------------------
    runCase('5a. Historical Event — DailyTower (Event 1218, 2024-06-15, quest 5218101)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-06-15', soloQuestSupport: true }, (mgr) => {
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 5218101, {
          label: 'DailyTower-5218101',
          seed: 5218101,
          solo: false,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        return `waves=${payload.totalWave}, turns=${payload.totalTurn}, kills=${payload.killNum}`;
      })
    );

    runCase('5b. Historical Event — EventWitch (Event 1219, 2024-07-02, quest 5219101)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-02', soloQuestSupport: true }, (mgr) => {
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 5219101, {
          label: 'EventWitch-5219101',
          seed: 5219101,
          solo: false,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        return `waves=${payload.totalWave}, turns=${payload.totalTurn}, kills=${payload.killNum}`;
      })
    );

    runCase('5c. Historical Event — EventBranch (Event 1032, 2018-08-10, quest 5032011)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2018-08-10', soloQuestSupport: true }, (mgr) => {
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 5032011, {
          label: 'EventBranch-5032011',
          seed: 5032011,
          solo: false,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        return `waves=${payload.totalWave}, turns=${payload.totalTurn}, kills=${payload.killNum}`;
      })
    );

    runCase('5d. Historical Event — Walpurgis / PuellaRaid (Event 1217, 2024-06-08, quest 5217101)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-06-08', soloQuestSupport: true }, (mgr) => {
        const myPage = assertOk(
          mgr.dispatchSync('GET', '/magica/api/page/MyPage?value=userDeckList'),
          'MyPage(Walpurgis decks)'
        );
        const deck11 = (myPage.userDeckList || []).find((d) => d.deckType === 11);
        assert.ok(deck11 && deck11.userCardId1, 'Missing deck 11 card for Walpurgis deck 111');
        assertOk(
          mgr.dispatchSync('POST', '/magica/api/userDeck/save', {
            deckType: 111,
            formationSheetId: deck11.formationSheetId,
            name: 'Walpurgis1',
            questPositionIds: [deck11.questPositionId1 || 1],
            userCardIds: [deck11.userCardId1],
            questEpisodeUserCardId: deck11.questEpisodeUserCardId || deck11.userCardId1,
            userPieceIdLists: [[]],
          }),
          'userDeck/save(111)'
        );
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 5217101, {
          label: 'Walpurgis-5217101',
          seed: 5217101,
          solo: false,
          deckType: 111,
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        return `waves=${payload.totalWave}, turns=${payload.totalTurn}, kills=${payload.killNum}`;
      })
    );

    runCase('5e. Historical Event — GroupBattle / Kimochi (2024-07-18, survival limitTurn + turnList)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-18', soloQuestSupport: true }, (mgr) => {
        const gbPage = assertOk(
          mgr.dispatchSync('GET', '/magica/api/page/RegularEventGroupBattleTop'),
          'RegularEventGroupBattleTop'
        );
        const gbUser = gbPage.userRegularEventGroupBattle;
        const groupId = gbUser?.groupId;
        const regEventId = gbUser?.regularEventId;
        const bossQuestId =
          loadedCatalog.data.groupBattleEvents?.[String(regEventId)]?.boss?.questBattleId ??
          loadedCatalog.data.groupBattle?.boss?.questBattleId;
        assert.ok(bossQuestId, `Missing groupBattle boss questBattleId for event ${regEventId}`);

        const startBody = assertOk(
          mgr.dispatchSync('POST', '/magica/api/regularEvent/groupBattle/battle/simulate/start', {
            questBattleId: bossQuestId,
            deckType: 51,
            ...(groupId !== undefined ? { groupId } : {}),
          }),
          'groupBattle/battle/simulate/start'
        );
        const battleResultId = startBody.userQuestBattleResultList?.[0]?.id;
        assert.ok(battleResultId, 'Missing groupBattle battleResultId');

        const nativeBody = assertOk(
          mgr.dispatchSync('POST', '/magica/api/quest/native/get', {
            userQuestBattleResultId: battleResultId,
          }),
          'GroupBattle quest/native/get'
        );
        assert.equal(nativeBody.battleType, 'SIMULATE_GROUP_BATTLE_EVENT');

        const engine = new BattleEngine(nativeBody, {
          seed: 2039,
          userQuestBattleResultId: battleResultId,
        });
        const payload = engine.runAutoBattle(30);
        assert.equal(payload.result, 'SUCCESSFUL');
        assert.ok(Array.isArray(payload.turnList) && payload.turnList.length > 0, 'GroupBattle must emit turnList');

        const settleBody = assertOk(
          mgr.dispatchSync('POST', '/magica/api/quest/native/result/send', payload),
          'GroupBattle result/send'
        );
        assert.equal(settleBody.resultCode, 'success');
        return `event=${regEventId}, turns=${payload.totalTurn}/${nativeBody.scenario?.limitTurn}, turnList=${payload.turnList.length}, dmg=${payload.totalDamage}`;
      })
    );

    // -----------------------------------------------------------------------
    // 6. Failure & Special Flows: RETIRE, GAMEOVER, Paid Continue, Interrupt Snapshot
    // -----------------------------------------------------------------------
    runCase('6a. Failure Flow — RETIRE settlement', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 1011011, {
          label: 'Retire-1011011',
          seed: 601,
          customRunner: (engine) => {
            engine.stepAutoTurn();
            return engine.retire();
          },
        });
        assert.equal(payload.result, 'FAILED');
        assert.equal(payload.failedType, 'RETIRE');
        return `result=${payload.result}, failedType=${payload.failedType}, turns=${payload.totalTurn}`;
      })
    );

    runCase('6b. Failure Flow — GAMEOVER settlement', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 1011011, {
          label: 'GameOver-1011011',
          seed: 602,
          customRunner: (engine) => {
            // Simulate lethal wipe of player party (1 HP players + huge enemy ATK)
            for (const p of engine.model.playerCamp.getBodyUnits()) {
              p.hp = 1;
            }
            for (const e of engine.model.enemyCamp.getBodyUnits()) {
              e.baseAttack = 99999;
              e.resetParameter();
            }
            // Select no-kill/single weak hit or commit empty commands so enemy wipes party naturally
            let safety = 0;
            while (!engine.isFinished() && safety < 10) {
              engine.clearSelectedCommands();
              engine.commitPlayerActions();
              safety += 1;
            }
            return engine.getResultPayload();
          },
        });
        assert.equal(payload.result, 'FAILED');
        assert.equal(payload.failedType, 'GAMEOVER');
        assert.ok(payload.deadNum >= payload.playerList.length);
        return `result=${payload.result}, failedType=${payload.failedType}, deadNum=${payload.deadNum}`;
      })
    );

    runCase('6c. Special Flow — Paid Continue (2052011: /magica/api/money/process -> applyPaidContinue -> continueNum: 1)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 2052011, {
          label: 'PaidContinue-2052011',
          seed: 603,
          customRunner: (engine) => {
            // 1. Force a genuine GAMEOVER wipe on wave 0
            const savedAttacks = engine.model.enemyCamp.getBodyUnits().map((e) => e.baseAttack);
            for (const p of engine.model.playerCamp.getBodyUnits()) {
              p.hp = 1;
            }
            for (const e of engine.model.enemyCamp.getBodyUnits()) {
              e.baseAttack = 99999;
              e.resetParameter();
            }
            let guard = 0;
            while (!engine.isFinished() && guard < 10) {
              engine.clearSelectedCommands();
              engine.commitPlayerActions();
              guard += 1;
            }
            assert.equal(engine.getBattleState().failedType, 1 /* GAMEOVER */);

            // Restore normal enemy attacks before continuing
            engine.model.enemyCamp.getBodyUnits().forEach((e, idx) => {
              e.baseAttack = savedAttacks[idx] ?? e.baseAttack;
              e.resetParameter();
            });

            // 2. Quote & charge paid continue via real /magica/api/money/process form protocol
            const quoteBody = assertOk(
              mgr.dispatchSync('POST', '/magica/api/money/process', 'COMMAND_TYPE=1'),
              'money/process quote'
            );
            assert.equal(quoteBody.resultCode, 'success');

            const chargeBody = assertOk(
              mgr.dispatchSync('POST', '/magica/api/money/process', 'COMMAND_TYPE=2&ITEM_TYPE=3&ITEM_NUMBER=1'),
              'money/process charge'
            );
            assert.equal(chargeBody.resultCode, 'success');

            // 3. Apply continue in BattleEngine and finish to victory!
            engine.applyPaidContinue();
            return engine.runAutoBattle(200);
          },
        });
        assert.equal(payload.result, 'SUCCESSFUL');
        assert.equal(payload.continueNum, 1);
        assert.ok(payload.deadNum >= payload.playerList.length);
        return `result=${payload.result}, continueNum=${payload.continueNum}, deadNum=${payload.deadNum}, turns=${payload.totalTurn}`;
      })
    );

    runCase('6d. Special Flow — Mid-Battle Interrupt Snapshot (start.json roundtrip -> byte-identical settlement)', () =>
      withIsolatedSession({ profileId: 'full', dateStr: '2024-07-20', soloQuestSupport: true }, (mgr) => {
        let referencePayload = null;
        const { payload } = runQuestCycle(mgr, loadedCatalog.data, 1011011, {
          label: 'InterruptSnapshot-1011011',
          seed: 604,
          customRunner: (engine, nativeBody, battleResultId) => {
            // Compute uninterrupted reference payload with identical seed
            const refEng = new BattleEngine(nativeBody, {
              seed: 604,
              userQuestBattleResultId: battleResultId,
            });
            referencePayload = refEng.runAutoBattle(200);

            // Run 1 turn, serialize snapshot (simulating start.json persistence), rebuild, finish
            engine.stepAutoTurn();
            assert.equal(engine.isFinished(), false, 'Multi-wave quest should still be active after 1 turn');
            const serialized = JSON.stringify(engine.serializeSaveSnapshot());
            const restored = BattleEngine.fromSaveSnapshot(JSON.parse(serialized));
            return restored.runAutoBattle(200);
          },
        });
        assert.deepEqual(
          payload,
          referencePayload,
          'Restored snapshot battle must match uninterrupted run byte-for-byte'
        );
        assert.equal(payload.result, 'SUCCESSFUL');
        return `byte-identical parity verified, waves=${payload.totalWave}, turns=${payload.totalTurn}`;
      })
    );

    // -----------------------------------------------------------------------
    // 7. 3 Real Prologue Battles (prologueBattle1..3.json via ZipVfs)
    // -----------------------------------------------------------------------
    runCase('7. Real Prologue Battles (prologueBattle1..3.json deterministic execution)', () => {
      assert.ok(fs.existsSync(EXTERNAL_PACKS_DIR), `External packs dir missing: ${EXTERNAL_PACKS_DIR}`);
      const vfs = new ZipVfs(EXTERNAL_PACKS_DIR);
      const summaries = [];

      for (const n of [1, 2, 3]) {
        const rel = `resource/image_native/scene/quest/prologueBattle${n}.json`;
        const entry = vfs.read(rel);
        assert.ok(entry && entry.data, `Failed to read ${rel} from external-packs`);
        const rawJson = JSON.parse(entry.data.toString('utf8'));

        const engA = new BattleEngine(rawJson, { seed: 700 + n, userQuestBattleResultId: `prologue-${n}` });
        const resA = engA.runAutoBattle(100);

        const engB = new BattleEngine(rawJson, { seed: 700 + n, userQuestBattleResultId: `prologue-${n}` });
        const resB = engB.runAutoBattle(100);

        assert.deepEqual(resA, resB, `prologueBattle${n}.json must be 100% deterministic`);
        assert.ok(resA.totalTurn >= 1, `prologueBattle${n}.json must execute at least 1 turn`);
        summaries.push(`p${n}:${resA.result}(${resA.totalTurn}t)`);
      }

      return summaries.join(', ');
    });

    const elapsed = Date.now() - t0;
    console.log(`\n[verify-battle] ALL ${results.length} CONTRACT SCENARIOS PASSED in ${elapsed}ms!`);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[verify-battle] FAILED:', err);
  process.exit(1);
});
