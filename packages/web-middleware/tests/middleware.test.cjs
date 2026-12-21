/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  applyAccomplishOriginal,
  applyRaid1129SelectionText,
  archiveUnlockLabels,
  createAssetResolver,
  IN_GAME_DATA_GUARD_MARKER,
  parseGalleryVoiceModes,
  runWebMiddlewarePipeline,
  sha256Hex,
  TransformCache,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');

test('web-middleware full v1.8.2 pipeline against real runtime-assets', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  assert.ok(resolver.zipStats.packCount >= 14, `expected >=14 mounted zip packs, got ${resolver.zipStats.packCount}`);

  // 1. index.html injects offline document flag + remaining display bootstrap + desktop bridge + runtime
  const indexRes = resolver.resolveMagica('index.html');
  assert.equal(indexRes.status, 200);
  const indexHtml = indexRes.body.toString('utf8');
  assert.ok(indexHtml.includes('window.__MAGIA_OFFLINE_DOCUMENT__=true;'));
  assert.ok(indexHtml.includes('__cnRemainingDisplay'));
  assert.ok(indexHtml.includes('/_desktop/game-bridge.js'));
  assert.ok(indexHtml.includes('/magica/_offline/runtime.js'));

  // 2. All 7 CNInGameDataGuard protected files succeed & receive guard marker
  const guardedPaths = [
    'js/view/config/ConfigTopView.js',
    'js/top/TopPage.js',
    'js/config/DeleteUserData.js',
    'js/_common/ajaxControl.js',
    'js/_common/nativeCommand.js',
    'template/config/ConfigTop.html',
    'template/top/TopPage.html',
  ];
  for (const p of guardedPaths) {
    const r = resolver.resolveMagica(p);
    assert.equal(r.status, 200, `guarded path ${p} should return 200, got ${r.status}: ${r.body.toString('utf8').slice(0, 200)}`);
    const txt = r.body.toString('utf8');
    assert.ok(
      txt.includes(IN_GAME_DATA_GUARD_MARKER),
      `guarded file ${p} should contain ${IN_GAME_DATA_GUARD_MARKER}`
    );
    if (p.includes('ConfigTop')) {
      assert.ok(txt.includes('CN_CONFIG_BULK_BUTTONS_V1'), `${p} should contain CN_CONFIG_BULK_BUTTONS_V1`);
    }
  }

  // 3. Synthetic unknown guarded file fails closed with 503
  const guardFail = runWebMiddlewarePipeline(
    'js/view/config/ConfigTopView.js',
    Buffer.from('/* unknown tampered file */', 'utf8'),
    { textLocalization: {}, loadCanonicalArrow: () => null }
  );
  assert.equal(guardFail.status, 503);
  assert.equal(guardFail.errorCode, 'CN_IN_GAME_DATA_GUARD_UNAVAILABLE');

  // 4. MyPage.js -> template-compat + ambient-clock
  const myPage = resolver.resolveMagica('js/user/MyPage.js');
  assert.equal(myPage.status, 200);
  const myPageTxt = myPage.body.toString('utf8');
  assert.ok(myPageTxt.includes('CN_OFFLINE_HOME_LIVE2D_FALLBACK_V1'));
  assert.ok(myPage.appliedPatches && myPage.appliedPatches.includes('template-compat:my-page'));

  // 5. PatrolTop.js -> ambient-clock
  const patrol = resolver.resolveMagica('js/patrol/PatrolTop.js');
  assert.equal(patrol.status, 200);

  // 6. backboneCommon.js & ajaxControl.js
  const bb = resolver.resolveMagica('js/_common/backboneCommon.js');
  assert.equal(bb.status, 200);
  assert.ok(bb.body.toString('utf8').includes('MagiaOfflinePlayerInput'));
  assert.ok(bb.body.toString('utf8').includes('offlineConsentWallTime'));

  const ajax = resolver.resolveMagica('js/_common/ajaxControl.js');
  assert.equal(ajax.status, 200);
  assert.ok(ajax.body.toString('utf8').includes('cnWarmProjectionV1'));

  // 7. BannerView.js & AnnounceView.js -> resilient banners + remaining display
  const bannerJs = resolver.resolveMagica('js/view/user/BannerView.js');
  assert.equal(bannerJs.status, 200);
  assert.ok(bannerJs.body.toString('utf8').includes('CN_OFFLINE_BANNER_TITLES_V2'));

  const announceJs = resolver.resolveMagica('js/view/system/AnnounceView.js');
  assert.equal(announceJs.status, 200);
  assert.ok(announceJs.body.toString('utf8').includes('CN_OFFLINE_BANNER_TITLES_V2'));

  // 8. 1.7.7-1.8.2 specific modules: MainQuestView, QuestListPartsView, EventDailyTowerTop.html
  const mq = resolver.resolveMagica('js/view/quest/MainQuestView.js');
  assert.equal(mq.status, 200);
  assert.ok(mq.body.toString('utf8').includes('bySection'));

  const ql = resolver.resolveMagica('js/view/quest/QuestListPartsView.js');
  assert.equal(ql.status, 200);
  assert.ok(ql.body.toString('utf8').includes('SCENE0_CHALLENGEBATTLE_NUM'));

  const dt = resolver.resolveMagica('template/event/dailytower/EventDailyTowerTop.html');
  assert.equal(dt.status, 200);
  assert.ok(dt.body.toString('utf8').includes('/^[1-9][0-9]*$/.test(String(shopId))'));

  // 9. Gacha + Help + SupportSelect + DeckFormation + GlobalMenuView
  const gachaCss = resolver.resolveMagica('css/gacha/GachaTop.css');
  assert.equal(gachaCss.status, 200);
  assert.ok(gachaCss.body.toString('utf8').includes('CN_OFFLINE_FULLFRAME_GACHA_CENTER_V2'));

  const helpHtml = resolver.resolveMagica('template/etc/Help.html');
  assert.equal(helpHtml.status, 200);
  assert.ok(helpHtml.body.toString('utf8').includes('offlineLicenseBtn'));

  const supportJs = resolver.resolveMagica('js/quest/SupportSelect.js');
  assert.equal(supportJs.status, 200);
  assert.ok(supportJs.body.toString('utf8').includes('CN_EXTERNAL_SOLO'));

  const globalMenu = resolver.resolveMagica('js/view/user/GlobalMenuView.js');
  assert.equal(globalMenu.status, 200);
  assert.ok(globalMenu.body.toString('utf8').includes('CN_WITCH_BADGE_HITBOX_V1'));

  // 10. Merged announcements & event banners JSON
  const annFull = JSON.parse(resolver.resolveMagica('json/announcements/announcements.json').body.toString('utf8'));
  const annTop50 = JSON.parse(resolver.resolveMagica('json/announcements/light_top50.json').body.toString('utf8'));
  const banners = JSON.parse(resolver.resolveMagica('json/event_banner/event_banner.json').body.toString('utf8'));
  assert.ok(Array.isArray(annFull) && annFull.length > 500, `expected >500 announcements, got ${annFull.length}`);
  assert.ok(Array.isArray(annTop50) && annTop50.length === 50, `expected 50 top announcements, got ${annTop50.length}`);
  assert.ok(Array.isArray(banners) && banners.length > 100, `expected >100 banners, got ${banners.length}`);

  // 11. TransformCache hit/miss tracking
  const statsBefore = resolver.getCacheStats();
  const secondMyPage = resolver.resolveMagica('js/user/MyPage.js');
  const statsAfter = resolver.getCacheStats();
  assert.equal(secondMyPage.status, 200);
  assert.equal(statsAfter.hits, statsBefore.hits + 1);
  assert.equal(statsAfter.misses, statsBefore.misses);

  // 12. Hot reloadZipVfs resets cache and remounts all 18 packs (including voice/movie)
  const reloaded = resolver.reloadZipVfs();
  assert.equal(reloaded.packCount, 18);
  assert.equal(resolver.getCacheStats().size, 0);

  // 13. Native resource queries & T1 6-prefix Base64 fallback rules
  assert.equal(resolver.hasNativeResource('resource/sound_native/bgm/bgm00_system01_hca.hca'), true);
  assert.equal(resolver.hasNativeResource('resource/movie/char/movie_1001_1.usm'), true);
  assert.equal(resolver.hasNativeResource('resource/image_native/live2d_v4/100100/model.model3.json'), true);
  assert.equal(resolver.hasNativeResource('resource/sound_native/se/magireco.acb'), true);
  assert.equal(resolver.hasNativeResource('resource/does_not_exist_12345.bin'), false);
  assert.equal(
    resolver.resolveBase64FallbackPath('resource/image_native/art/icon_skill_9999.png'),
    'resource/image_native/art/icon_skill_xxxx.png'
  );
  assert.ok(indexHtml.includes('/magica/css/test/isBrowser.css'));
});

test('v1.8.2 migrated patches: accomplish, galleryVoices, solo-party, ambient-clock, banners, raid-1129, activity-sim, story-collection', (t) => {
  const resolver = createAssetResolver({ runtimeAssetsDir: RUNTIME_ASSETS });
  t.after(() => resolver.close());

  // 1. Selected branch badge reports 1.8.2
  const branch = JSON.parse(resolver.resolveMagica('resource/image_web/debug/selectedBranch.json').body.toString('utf8'));
  assert.equal(branch.webBranch, 'MAGIA-Windows 1.8.2');

  // 2. CNAccomplishOriginal (EventAccomplishTop.js) matches exact upstream output SHA-256
  const acc = resolver.resolveMagica('js/event/accomplish/EventAccomplishTop.js');
  assert.equal(acc.status, 200);
  assert.ok(acc.appliedPatches && acc.appliedPatches.includes('accomplish-original'));
  assert.equal(
    sha256Hex(acc.body),
    '46dc2fb1a60bd385c4d9674a7e18042d5a358fc74d26b07bbcdd8b25ae08a4c9'
  );
  // Unknown bytes preserved verbatim
  const unknownBuf = Buffer.from('/* custom accomplish */', 'utf8');
  assert.equal(applyAccomplishOriginal(unknownBuf), unknownBuf);

  // 3. CNOfflineFiles.archiveUnlockLabels (StoryCollection.js) matches exact upstream output SHA-256
  const sc = resolver.resolveMagica('js/collection/StoryCollection.js');
  assert.equal(sc.status, 200);
  assert.ok(sc.appliedPatches && sc.appliedPatches.includes('story-collection:archive-unlock-labels'));
  assert.equal(
    sha256Hex(sc.body),
    '906f1d3026bbc2aca5cb70809ab264b21521efdffac589bfcfe632678ed0ddfb'
  );
  assert.equal(archiveUnlockLabels(unknownBuf), unknownBuf);

  // 4. CNGalleryVoice (galleryVoices sync bridge)
  const synthetic = JSON.parse(
    parseGalleryVoiceModes(
      1001,
      JSON.stringify({
        story: {
          group_1: [
            { chara: [{ id: 100100, voice: 'vo_char_1001_00_01', textHome: 'Hello' }] },
            { chara: [{ id: 100100, voice: 'vo_char_1001_00_02', textHome: '   ' }] },
            { chara: [{ id: 100101, voice: 'vo_char_1001_00_03', textHome: 'Wrong model' }] },
          ],
        },
      })
    )
  );
  assert.equal(synthetic.vo_char_1001_00_01, 2);
  assert.equal(synthetic.vo_char_1001_00_02, 1);
  assert.equal(synthetic.vo_char_1001_00_03, undefined);

  const real1001 = JSON.parse(resolver.getGalleryVoices(1001));
  assert.ok(Object.keys(real1001).length >= 20, `expected >=20 gallery voices for 1001, got ${Object.keys(real1001).length}`);
  assert.ok(Object.values(real1001).every((v) => v === 1 || v === 2));
  assert.equal(resolver.getGalleryVoices(999), '{}');
  assert.equal(resolver.getGalleryVoices(NaN), '{}');

  // 5. CNOfflineSoloPartyView 5-man support position sync (questPositionId*)
  const soloView = resolver.resolveMagica('js/formation/DeckFormationUtil.js');
  assert.equal(soloView.status, 200);
  assert.ok(soloView.appliedPatches && soloView.appliedPatches.includes('solo-party-view'));
  assert.ok(soloView.body.toString('utf8').includes("next['questPositionId'+dest]=next.questPositionHelper"));

  // 6. CNOfflineAmbientClock PatrolTop precisePatrolTimer + null remove guard
  const patrol = resolver.resolveMagica('js/patrol/PatrolTop.js');
  assert.equal(patrol.status, 200);
  assert.ok(patrol.appliedPatches && patrol.appliedPatches.includes('ambient-clock:patrol'));
  const patrolTxt = patrol.body.toString('utf8');
  assert.ok(patrolTxt.includes('offlinePatrolDeadlines'));
  assert.ok(patrolTxt.includes('f&&f.PatrolDeckView&&'));
  assert.ok(patrolTxt.includes('cnAmbientPatrol'));

  // 7. CNOfflineEventBanners (inactiveSide, sideTitles, SELECTION_WINDOW, displayOnlyLinks)
  const bannerTxt = resolver.resolveMagica('js/view/user/BannerView.js').body.toString('utf8');
  assert.ok(bannerTxt.includes('inactiveSide'));
  assert.ok(bannerTxt.includes('sideTitles'));
  assert.ok(bannerTxt.includes('CampaignSummerMissionTop'));
  assert.ok(bannerTxt.includes('r.bannerId===328'));
  const announceTxt = resolver.resolveMagica('js/view/system/AnnounceView.js').body.toString('utf8');
  assert.ok(announceTxt.includes('r.bannerId===376'));

  // 8. CNRaid1129Opening (EventSingleRaidSelect.html & EventSingleRaidTop.js)
  const raidSel = resolver.resolveMagica('template/event/singleraid/EventSingleRaidSelect.html');
  assert.equal(raidSel.status, 200);
  assert.ok(raidSel.appliedPatches && raidSel.appliedPatches.includes('raid-1129:selection-text'));
  assert.ok(raidSel.body.toString('utf8').includes('"区域"'));
  assert.equal(applyRaid1129SelectionText(unknownBuf), unknownBuf);

  const raidTop = resolver.resolveMagica('js/event/singleraid/EventSingleRaidTop.js');
  assert.equal(raidTop.status, 200);
  assert.ok(raidTop.appliedPatches && raidTop.appliedPatches.includes('raid-1129:single-raid-top'));
  const raidTopTxt = raidTop.body.toString('utf8');
  assert.ok(raidTopTxt.includes('bell1015WitnessPair'));
  assert.ok(raidTopTxt.includes('recordedChallengeRanks'));

  // 9. CNOfflineTemplateCompat 1.8.2 updates
  const branchJs = resolver.resolveMagica('js/event/branch/EventBranchTop.js');
  assert.equal(branchJs.status, 200);
  assert.ok(branchJs.body.toString('utf8').includes('h.eventId===1058&&LR.accepts(h)'));

  const gmJs = resolver.resolveMagica('js/view/user/GlobalMenuView.js').body.toString('utf8');
  assert.ok(gmJs.includes('CN_ORDINARY_ACCOMPLISH_BADGE'));

  const gbJs = resolver.resolveMagica('js/regularEvent/groupBattle/RegularEventGroupBattleTop.js').body.toString('utf8');
  assert.ok(gbJs.includes('return a&&a.challenge&&a.challenge.groupId==b&&!a.receivedAt'));

  const ajaxJs = resolver.resolveMagica('js/_common/ajaxControl.js').body.toString('utf8');
  assert.ok(ajaxJs.includes('cnUnconfirmedResult'));

  const arenaRes = resolver.resolveMagica('js/event/arenaMission/EventArenaMissionResult.js').body.toString('utf8');
  assert.ok(arenaRes.includes('cnOfflineMissionResult'));

  // 10. CNOfflineActivitySimulationTemplates (CollectionDetailView 32 charas / 655 battle voices)
  const colDetail = resolver.resolveMagica('js/view/collection/CollectionDetailView.js');
  assert.equal(colDetail.status, 200);
  assert.ok(colDetail.appliedPatches && colDetail.appliedPatches.includes('activity-simulation'));
  const colDetailTxt = colDetail.body.toString('utf8');
  assert.ok(colDetailTxt.includes('cnHourglassCaptions'));
  assert.ok(colDetailTxt.includes('galleryVoices'));

  // 11. 1109 -> 1008 Kazumi coin art fallback + listNativeDirectory for story-studio
  const coin1109 = resolver.resolveMagica('resource/image_web/item/event/event_singleraid_1109_exchange_1.png');
  assert.equal(coin1109.status, 200);
  const live2dDirs = resolver.listNativeDirectory('resource/image_native/live2d_v4');
  assert.ok(live2dDirs.some((d) => d.isDir && d.name === '100100'));

  // 12. DEFECT-01: puellaHistoria/lastBattle/Model.js & EventWitch/Model.js have zero cross-bridge "已通关"
  const phModel = resolver.resolveMagica('js/quest/puellaHistoria/lastBattle/Model.js');
  assert.equal(phModel.status, 200);
  assert.ok(
    phModel.appliedPatches && phModel.appliedPatches.includes('template-compat:puella-historia-last-battle-model')
  );
  const phModelTxt = phModel.body.toString('utf8');
  assert.equal(phModelTxt.includes('"已通关"'), false);
  assert.ok(phModelTxt.includes('var b="NEW";a.cleared&&(b="CLEAR");return b'));
  assert.ok(phModelTxt.includes('a["missionStatus"+d]&&"CLEARED"==a["missionStatus"+d]&&(b[c]="CLEAR")'));

  const witchModel = resolver.resolveMagica('js/event/EventWitch/Model.js');
  assert.equal(witchModel.status, 200);
  assert.ok(witchModel.appliedPatches && witchModel.appliedPatches.includes('template-compat:witch-map'));
  const witchModelTxt = witchModel.body.toString('utf8');
  assert.equal(witchModelTxt.includes('"已通关"'), false);
  assert.ok(witchModelTxt.includes('c["missionStatus"+k]&&"CLEARED"==c["missionStatus"+k]&&(b[a]="CLEAR")'));
});

test('TransformCache deduplicates by (path, sha256) and evicts oldest beyond maxEntries', () => {
  const cache = new TransformCache(2);
  let calls = 0;
  const compute = (buf) => () => {
    calls += 1;
    return { output: Buffer.concat([buf, Buffer.from('!')]), patched: true, appliedPatches: ['p'] };
  };
  const a1 = cache.getOrCompute('a.js', Buffer.from('1'), compute(Buffer.from('1')));
  const a2 = cache.getOrCompute('a.js', Buffer.from('1'), compute(Buffer.from('1')));
  assert.equal(calls, 1);
  assert.equal(a1.output.toString(), '1!');
  assert.equal(a2.output.toString(), '1!');
  assert.equal(cache.hits, 1);
  assert.equal(cache.misses, 1);

  cache.getOrCompute('b.js', Buffer.from('2'), compute(Buffer.from('2')));
  cache.getOrCompute('c.js', Buffer.from('3'), compute(Buffer.from('3')));
  assert.equal(cache.size, 2);
});
