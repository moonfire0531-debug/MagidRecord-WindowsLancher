/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  createAssetResolver,
  IN_GAME_DATA_GUARD_MARKER,
  runWebMiddlewarePipeline,
  TransformCache,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const RUNTIME_ASSETS = path.join(REPO_ROOT, 'runtime-assets');

test('web-middleware full 15-patch pipeline against real 1.7.7 runtime-assets', (t) => {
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

  // 8. 1.7.7 specific modules: MainQuestView, QuestListPartsView, EventDailyTowerTop.html
  const mq = resolver.resolveMagica('js/view/quest/MainQuestView.js');
  assert.equal(mq.status, 200);
  assert.ok(mq.body.toString('utf8').includes('bySection'));

  const ql = resolver.resolveMagica('js/view/quest/QuestListPartsView.js');
  assert.equal(ql.status, 200);
  assert.ok(ql.body.toString('utf8').includes('SCENE0_CHALLENGEBATTLE_NUM'));

  const dt = resolver.resolveMagica('template/event/dailytower/EventDailyTowerTop.html');
  assert.equal(dt.status, 200);
  assert.ok(dt.body.toString('utf8').includes('Number(eventId)!==1199'));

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
