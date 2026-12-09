/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNRaid1129Opening.java.
 * Handles held-start interception for 1065/1101/1129 single-raid opening quests
 * and hash-verified EventSingleRaidTop.js period/map adaptations.
 */
import { occursOnce, sha256Hex } from '../hash';

export function applyRaid1129HeldStart(src: string): string {
  const anchor = 'f(document).ajaxComplete(function(a,b){';
  if (!occursOnce(src, anchor) || src.includes('raid1129_first_settlement_unavailable')) return src;
  const replacement =
    'f(document).ajaxComplete(function(a,b,settings){' +
    'if(settings&&settings.url==="/magica/api/quest/start"&&b.status===409&&b.responseJSON&&b.responseJSON.errorCode==="rebel1065_settlement_unverified"&&c.questBattleModel&&c.questBattleModel.eventId===1065&&c.questBattleModel.questBattle&&c.questBattleModel.questBattle.questBattleId===5065011&&b.responseJSON.offlineRebel1065Formation&&b.responseJSON.offlineRebel1065Formation.questBattleId===5065011&&b.responseJSON.offlineRebel1065Formation.chargedAP===0){d.setWebView(true);c.tapBlock(false);c.loading.hide();c.androidKeyStop=false;c.ready.hide();var ff=b.responseJSON.offlineRebel1065Formation,popup=new c.PopupClass({title:"首战编队已核对",popupId:"rebel1065FormationHold",content:"己方 "+Number(ff.ownedCards)+" 人、助战 1 人；敌方 "+Number(ff.waves)+" 波、"+Number(ff.enemyPositions)+" 个位置。原掉落和结算尚未恢复，本次未开战、未消耗 AP。",decideBtnText:"返回首区",canClose:false},null,function(){f("#rebel1065FormationHold .decideBtn").one(c.cgti,function(e){e.preventDefault();if(popup&&popup.remove)popup.remove();c.tapBlock(false);c.androidKeyStop=false;location.hash="#/EventSingleRaidTop/5065011";});});return;}' +
    'if(settings&&settings.url==="/magica/api/quest/start"&&b.status===409&&b.responseJSON&&b.responseJSON.errorCode==="rebel_first_formation_only"&&c.questBattleModel&&c.questBattleModel.questBattle&&c.questBattleModel.questBattle.questBattleId===5101011){d.setWebView(true);c.tapBlock(false);c.loading.hide();c.androidKeyStop=false;c.ready.hide();var popup=new c.PopupClass({title:"首战编队已核对",popupId:"rebelFirstHold",content:"首战为 3 回合，暗属性敌人 3 名。本期战利品尚未核实，未开战，也未消耗 AP。",decideBtnText:"返回活动地图",canClose:false},null,function(){f("#rebelFirstHold .decideBtn").one(c.cgti,function(e){e.preventDefault();if(popup&&popup.remove)popup.remove();c.tapBlock(false);c.androidKeyStop=false;location.hash="#/EventSingleRaidTop";});});return;}' +
    'if(settings&&settings.url==="/magica/api/quest/start"&&b.status===409&&b.responseJSON&&b.responseJSON.errorCode==="raid1129_first_settlement_unavailable"&&c.questBattleModel&&c.questBattleModel.questBattle&&c.questBattleModel.questBattle.questBattleId===5129011){d.setWebView(true);c.tapBlock(false);c.loading.hide();c.androidKeyStop=false;c.ready.hide();var popup=new c.PopupClass({title:"首关尚未开放出击",popupId:"raid1129Hold",content:"本期首关的掉落与区域结算记录尚未补齐，未开战，也未消耗AP。",decideBtnText:"返回活动地图",canClose:false},null,function(){f("#raid1129Hold .decideBtn").one(c.cgti,function(e){e.preventDefault();if(popup&&popup.remove)popup.remove();c.tapBlock(false);c.androidKeyStop=false;location.hash="#/EventSingleRaidTop";});});return;}';
  return src.split(anchor).join(replacement);
}

const BELL1015_PERIOD_PAIRS =
  "function bell1015WitnessPair(k,v,n,t){if(rebelFitPair(v,n,t))return true;if(typeof n!=='string'||typeof t!=='string')return false;var raw=t.replace(/<br\\s*\\/?>|[@＠]|\\r\\n?/gi,'\\n');if(k==='3-BOSS'||k==='8-BOSS'||k==='6-BOSS'||k==='10-BOSS'||k==='4-3'||k==='11-3'||k==='10-2')return n==='メリッサ・ド・ヴィニョル'&&raw===v.ja;return k==='9-3'&&(n==='環 いろは'||n==='環　いろは'||n==='環いろは')&&raw==='こんなときのキュゥべえ…\\nじゃなくて、キューブは\\nやっぱり頼りになるよね';}\n  function bell1015Native(mdl){";

function bell1015Mission(page: string, area: string, next: string, value: string): string {
  const table = page.indexOf('var bell1015Defs={');
  if (table < 0) return page;
  const tableEnd = page.indexOf(',bell1015Edges=', table);
  const row = page.indexOf(`"${area}":{"c":`, table);
  const end = row < 0 ? -1 : page.indexOf(`},"${next}":{"c":`, row);
  if (row < 0 || end < row || end >= tableEnd) return page;
  const missing = '"m":null,"xy":';
  const slot = page.indexOf(missing, row);
  if (slot < row || slot >= end) return page;
  return page.slice(0, slot) + `"m":${value},"xy":` + page.slice(slot + missing.length);
}

function bell1015RecordedMissions(page: string): string {
  let out = bell1015Mission(page, '2-3', '2-BOSS', '["TOTAL_DAMAGE",240000]');
  out = bell1015Mission(out, '8-BOSS', '9-1', '["BOSS_MISSION_HP",550000]');
  return bell1015Mission(out, '11-BOSS', '12-1', '["BOSS_MISSION_HP",600000]');
}

function cross1072BookTitle(page: string): string {
  return page
    .split(
      '"[1072,507265,0,9,2,\\"１８：１０\\",\\"詩音千里\\",\\"「おだんごくんのぼうけん」…あった！これだ！\\"]":["诗音千里","《丸子历险记》……<br>找到了！就是这本！"]'
    )
    .join(
      '"[1072,507265,0,9,2,\\"１８：１０\\",\\"詩音千里\\",\\"「おだんごくんのぼうけん」…あった！これだ！\\"]":["诗音千里","《团子君的大冒险》……<br>找到了！就是这本！"]'
    )
    .split(
      '"507265":{"primary":{"jn":"詩音　千里","ja":"「おだんごくんのぼうけん」…\\nあった！これだ！","cnName":"诗音千里","cn":"《丸子历险记》……\\n找到了！就是这本！"'
    )
    .join(
      '"507265":{"primary":{"jn":"詩音　千里","ja":"「おだんごくんのぼうけん」…\\nあった！これだ！","cnName":"诗音千里","cn":"《团子君的大冒险》……\\n找到了！就是这本！"'
    );
}

const JS91_HASH = '104db793883fdef776a08e45c447a07aff52509cff1e91ed6764e78c03079c03';

export function applyRaid1129SingleRaidTop(input: Buffer): Buffer {
  const digest = sha256Hex(input);
  if (digest === JS91_HASH) {
    let page = input.toString('utf8');
    page = page
      .split('function bell1015Native(mdl){')
      .join(BELL1015_PERIOD_PAIRS)
      .split('bothEmpty&&!rebelFitPair(r.line,n,t))')
      .join('bothEmpty&&!bell1015WitnessPair(key,r.line,n,t))')
      .split('r=bell1015Defs[k],p=saved[k]||{},l=r.line,paired=!p.line||rebelFitPair(l,p.line[0],p.line[1])')
      .join('r=bell1015Defs[k],p=saved[k]||{},l=r.line,paired=!p.line||bell1015WitnessPair(k,l,p.line[0],p.line[1])')
      .split('var opts=levelDetails[p.sectionId];opts.forEach(function(opt){')
      .join(
        'var opts=levelDetails[p.sectionId];opts.forEach(function(opt){if(legend&&!review&&c&&Array.isArray(p.recordedChallengeRanks)&&p.recordedChallengeRanks.indexOf(opt[0])<0)return;'
      );
    return Buffer.from(bell1015RecordedMissions(cross1072BookTitle(page)), 'utf8');
  }
  // 1.7.7 ships the finalized JS97/Pack65 EventSingleRaidTop.js; older cumulative hashes pass through unless matched.
  return input;
}
