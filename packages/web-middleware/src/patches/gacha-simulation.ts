/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineGachaSimulationTemplates.java.
 */
import { occursOnce, sha256Hex } from '../hash';

const MARKER = 'CN_OFFLINE_GACHA_SIMULATION_TEMPLATE_V1';

const KNOWN_HASHES: Record<string, string> = {
  'js/view/gacha/GachaBtnView.js': '9c62fb606cce058d85954508b3336893add10fb9bfe9d462ab3cbfd56e4e2ed0',
  'js/view/gacha/GachaTopView2.js': '6896141d7312821cb38475820f19081777f15ab81abd68e9be4b55f437e0cf12',
  'template/gacha/GachaResult.html': 'b51f670ef688d3a68d459724c3b4763612cb9d8bc19fff6fc9c99ebb05287500',
  'js/gacha/GachaResult.js': '3fea5b9daa18bcca0008e15e00b6ae43c3d5d7069c3972c6784bd6c164b2a2de',
  'template/gacha/GachaProbabilityPop.html': '1701a7a0cfdce95749401574c3cfc3cb598fbc4365258a8a19b502b112ac2678',
};

export function handlesGachaSimulationTemplates(relPath: string): boolean {
  return Object.prototype.hasOwnProperty.call(KNOWN_HASHES, relPath);
}

function himenaSteps(row: string): string {
  return (
    `(${row}&&${row}.id===967&&${row}.gachaGroupId===379&&${row}.offlineSimulation&&` +
    `${row}.offlineSimulation.contractPolicy==='jp-20220523-himena-967-v1'&&` +
    `${row}.offlineSimulation.originalCalendarKey==='historical-gacha-817')`
  );
}

function entryStatus(html: string): string {
  const k = 'this.hasItemNum=b.getTotalStone().totalMoney;a=this.model.toJSON();';
  const counter = 'this.gachaGroupCount=a.gachaGroup?a.gachaGroup.count:0;';
  if (!occursOnce(html, counter) || !occursOnce(html, k)) return html;
  return html
    .split(counter)
    .join(
      `this.gachaGroupCount=${himenaSteps('a')}||(a.id===481||a.id===482)&&a.offlinePaidSwimsuitSingle===true?null:(a.gachaGroup?a.gachaGroup.count:0);`
    )
    .split(k)
    .join(
      'this.hasItemNum=b.getTotalStone().totalMoney;a=this.model.toJSON();if(window.__MAGIA_OFFLINE_DOCUMENT__===true&&a.id===380){var ck=(a.gachaKindList||[]).filter(function(z){return z.gachaKindId===38021;})[0],cq=ck&&ck.offlineCost380;this.hasItemNum=cq&&typeof cq.free==="number"&&typeof cq.paid==="number"?cq.free+cq.paid:"待核对";}'
    );
}

function costButton380(html: string): string {
  const steps: ReadonlyArray<readonly [string, string]> = [
    [
      'l.Model.extend({});return l.View.extend',
      'function cn380(v,a){if(window.__MAGIA_OFFLINE_DOCUMENT__!==true||!a||a.gachaKindId!==38021||!v.parentView||!v.parentView.nowGacha||v.parentView.nowGacha.id!==380)return null;var q=a.offlineCost380,it=a.userUseItem,o=b.storage.gameUser.get("userId");if(!q||!q.proof||!o||q.owner!==o||!it||!it.item)return false;if(q.ownedTickets>0)return it.subItemFlag===true&&it.item.itemCode==="GACHA_TICKET"&&it.userId===o&&it.quantity===q.ownedTickets?q.proof:false;var m=b.getTotalStone();return !it.subItemFlag&&it.item.itemCode==="MONEY"&&m.presentedMoney===q.free&&m.userMoney===q.paid&&it.moneyObj&&it.moneyObj.presentedMoney===q.free&&it.moneyObj.userMoney===q.paid&&it.quantity===q.free+q.paid?q.proof:false;}l.Model.extend({});return l.View.extend',
    ],
    [
      'render:function(){var a=this.model.toJSON();',
      'render:function(){var a=this.model.toJSON();if(cn380(this,a)===false){this.el.textContent="费用待核对";return this;}',
    ],
    [
      'a=this.model.toJSON();if(!(this.checkCapacity()',
      'a=this.model.toJSON();var cnProof=cn380(this,a);if(cnProof===false){new b.PopupClass({title:"核对抽卡费用",content:"本档抽卡费用未核实，请返回卡池核对。未扣券或魔法石。",closeBtnText:"关闭"},null);return;}if(!(this.checkCapacity()',
    ],
    [
      'this.gachaStart())}.bind(this),closeBtnText:"取消",exClass:"gachaPop"+h',
      'this.gachaStart(cnProof))}.bind(this),closeBtnText:"取消",exClass:"gachaPop"+h',
    ],
    [
      'gachaStart:function(a){var c=this.model.toJSON();if(!this.drawFlg)',
      'gachaStart:function(a){var c=this.model.toJSON(),cnHeld=cn380(this,c);if(cnHeld!==null&&(!cnHeld||a!==cnHeld)){new b.PopupClass({title:"费用已变更",content:"请返回卡池重新确认。未扣费。",closeBtnText:"关闭"},null);return;}if(!this.drawFlg)',
    ],
    [
      'gachaScheduleId:this.parentView.nowGacha.id};',
      'gachaScheduleId:this.parentView.nowGacha.id};if(cnHeld!==null)e._offlineCost380=a;',
    ],
  ];
  let out = html;
  for (const [from, to] of steps) {
    if (!occursOnce(out, from)) return html;
    out = out.split(from).join(to);
  }
  return `${out}/*${MARKER}*/`;
}

function noticePickups(): string {
  return (
    '<% ' +
    'var pickSim = offlineGachaSchedule.offlineSimulation || {}, pickId = model.id, noticeKeys = null; ' +
    "var juneKeys = {499:'historical-gacha-440',500:'historical-gacha-439',501:'historical-gacha-438'}; " +
    "var debutPick = pickId === 27 && pickSim.originalCalendarKey === 'historical-gacha-38' && " +
    "  pickSim.rosterScope === 'EXPLICIT_ANNOUNCEMENT_DISPLAY' && pickSim.guaranteePolicy === 'independent-samples-no-additional-guarantees'; " +
    'var addedPickCard = false, addedPickPiece = false; ' +
    'if (nowList && nowList.id === pickId && pickSim.localOnly === true && pickSim.officialProbabilitiesRecovered === false) { ' +
    "  if (juneKeys[pickId] && pickSim.sourceCalendarKey === juneKeys[pickId] && pickSim.rosterPolicy === 'dated-june-2020-notice-rosters-v1') " +
    '    noticeKeys = pickSim.featuredRewardKeys; ' +
    '  else if (debutPick && Array.isArray(pickSim.originalRewardKeys)) ' +
    "    noticeKeys = _.filter(pickSim.originalRewardKeys,function(k){return k === 'CARD:10184' || k === 'PIECE:1151';}); " +
    '} ' +
    'if (Array.isArray(noticeKeys) && noticeKeys.length && nowList.gachaDrawList) { ' +
    '  var viewOnlyList = _.extend({},nowList); ' +
    '  var addMissingPick = function(field,buckets,type,idKey,member) { ' +
    '    if (viewOnlyList[field] && viewOnlyList[field].length) return false; ' +
    '    var picked = [], seen = {}; ' +
    '    _.each(buckets,function(group){_.each(group,function(row){ ' +
    '      if (!row || !row.probability) return; ' +
    "      var key = type+':'+row[idKey]; " +
    '      if (seen[key] || noticeKeys.indexOf(key)<0 || !_.some(row.probability,function(p){return isFinite(Number(p)) && Number(p)>0;})) return; ' +
    "      var rec = {addClass:(row.genericValue || '').split(',').indexOf('LIMITED')>=0?' limited':''}; " +
    '      rec[member]=row; picked.push(rec); seen[key]=true; ' +
    '    });}); ' +
    '    if (!picked.length) return false; ' +
    '    viewOnlyList[field]=picked; return true; ' +
    '  }; ' +
    "  addedPickCard=addMissingPick('pickUpCard',nowList.gachaDrawList.card,'CARD','cardId','card'); " +
    "  addedPickPiece=addMissingPick('pickUpMemoria',nowList.gachaDrawList.piece,'PIECE','pieceId','memoria'); " +
    '  if (addedPickCard || addedPickPiece) nowList=viewOnlyList; ' +
    '} ' +
    '%> '
  );
}

function probability(html: string): string {
  const old = '<p class="tenTimeText"><%= probText %></p>';
  const scroll = '<div class="scrollInnerWrap">';
  if (!occursOnce(html, old) || !occursOnce(html, scroll) || !html.includes('nowList.probMap.CARD_4[i]')) {
    return html;
  }
  const ticketNote =
    '<% var tid=model.id, tk=offlineGachaSchedule.gachaKindList || [], k=tk[0]; ' +
    "var guaranteedTicket=(tid===383 || tid===384) && nowList.id===tid && offlineGachaSchedule.gachaType==='SELECTABLE_PICKUP' " +
    "&& tk.length===1 && k && k.beanKind==='RARE' && k.type==='ONLY' && k.times===1 && k.needPointKind==='ITEM' " +
    "&& k.needQuantity===1 && k.itemId==='SELECTABLE_SPECIAL_GACHA_'+tid+'_TICKET'; " +
    "var museum=tid===976 && nowList.id===976 && offlineGachaSchedule.gachaGroupId===1600000976 && tk.length===1 && k && k.beanKind==='RARE10' && k.needPointKind==='PURCHASED_MONEY' && k.times===5 " +
    "&& _.pluck(offlineGachaSchedule.bonusCardList || [],'cardId').join(',')==='10404,10394'; " +
    `var himena=tid===967 && nowList.id===967 && ${himenaSteps('offlineGachaSchedule')}; ` +
    'var swim=(tid===481 || tid===482) && nowList.id===tid && offlineGachaSchedule.offlinePaidSwimsuitSingle===true ' +
    "&& tk.length===1 && k && k.beanKind==='RARE' && k.type==='ONLY' && k.times===1 && k.needPointKind==='PURCHASED_MONEY' && k.needQuantity===250; %>" +
    '<p class="tenTimeText"><% if(guaranteedTicket){ %>※本扭蛋限抽1次。使用1张本期专用扭蛋券，必得所选的★4魔法少女。<br>' +
    '※若已持有所选魔法少女，将转换为1个命运宝石。<% }else if(swim){ %>※本扭蛋限抽1次，消耗250个有偿魔法石。随机获得本期两位★4泳装魔法少女中的一位，各50%。<br>※若已持有抽中的魔法少女，将转换为1个命运宝石。<% }else if(himena){ %>※五步各十连，每人限一轮（共50抽）。第五步保证获得一名随机★4魔法少女，不限于蓝家姬奈。各卡概率为本地模拟，不是原服公布数值。<% }else if(museum){ %>※本期两位精选据当期公告。各卡所示概率为离线配置，不是原服公布数值。第五步保证一名★4魔法少女，不限于精选。<% }else{ %><%= probText %><% } %></p>';

  let fixed = html
    .split(old)
    .join(
      `<% if(addedPickCard || addedPickPiece){ %><p class="tenTimeText">※精选对象据当期公告；本页概率为离线配置，并非原服公布数值。<br><% if(debutPick){ %>※本期离线配置为逐次独立抽取，没有额外保底。<% }else{ %><%= probText %><% } %></p><% }else if(!offlineGachaSimulation){ %>${ticketNote}<% } %>`
    )
    .split('<h2>概率提升魔法少女</h2>')
    .join("<h2><%= addedPickCard ? '本期精选魔法少女' : '概率提升魔法少女' %></h2>")
    .split('<h2>概率提升记忆结晶</h2>')
    .join("<h2><%= addedPickPiece ? '本期精选记忆结晶' : '概率提升记忆结晶' %></h2>");

  const expressions = [
    'nowList.probMap.CARD_4[i]',
    'nowList.probMap.CARD_3[i]',
    'nowList.probMap.CARD_2[i]',
    'nowList.probMap.PIECE_4[i]',
    'nowList.probMap.PIECE_3[i]',
    'nowList.probMap.PIECE_2[i]',
    'pickUpCard.probability[i]',
    'pickUpMemoria.probability[n]',
    'list.probability[n]',
  ];
  for (const expr of expressions) {
    fixed = fixed.split(`<%= ${expr} %>`).join(`<%= offlineGachaPercent(${expr}) %>`);
  }
  return (
    '<% var offlineGachaSchedule = _.findWhere(model.gachaSchedule || [], {id:model.id}) || {}; var offlineGachaSimulation = offlineGachaSchedule.offlineSimulation && offlineGachaSchedule.offlineSimulation.batchPolicy === "offline-local-reconstructed-gacha-batch-v1"; function offlineGachaPercent(value) { if(!offlineGachaSimulation) return value; var text=String(value), number=Number(text.replace(/%$/, "")); if(!isFinite(number)) return value; return number.toFixed(5).replace(/(\\.\\d*?)0+$/, "$1").replace(/\\.$/, "")+(text.slice(-1)==="%"?"%":""); } /*CN_OFFLINE_GACHA_SIMULATION_TEMPLATE_V1*/ %>\n' +
    noticePickups() +
    fixed
  );
}

function resultScript(html: string): string {
  const anchor = 'a.playedGacha=c||null;';
  const onceMore = '!a||a.gachaKindId!==b.playedGachaKindId';
  const guardedOnceMore =
    '!a||c&&(c.id===481||c.id===482)&&c.offlinePaidSwimsuitSingle===true||c&&c.offlineUnavailable==="gacha_rules_unrecovered"&&[565,585,674,715,860,873,877,988,1132,1183,1338,1397,1497].indexOf(c.id)!==-1||a.gachaKindId!==b.playedGachaKindId';
  const next = 'if(c&&b.playedGachaPrm){';
  if (!occursOnce(html, anchor) || !occursOnce(html, onceMore) || !occursOnce(html, next)) return html;
  return html
    .split(anchor)
    .join(`${anchor}/*${MARKER}*/if(p.offlineSimulation)a.offlineSimulation=p.offlineSimulation;`)
    .split(onceMore)
    .join(guardedOnceMore)
    .split(next)
    .join(`if(c&&b.playedGachaPrm&&!${himenaSteps('c')}){`);
}

function resultTemplate(html: string): string {
  const anchor = 'if(model.userGachaGroup && !isStepup &&';
  if (!occursOnce(html, anchor)) return html;
  const prefix = `<% var offlineResultSimulation=model.offlineSimulation || (model.playedGacha && model.playedGacha.offlineSimulation); var offlineResultReconstructed=offlineResultSimulation && offlineResultSimulation.batchPolicy === "offline-local-reconstructed-gacha-batch-v1"; /*${MARKER}*/ %>\n`;
  return (
    prefix +
    html
      .split(anchor)
      .join(
        `if(!offlineResultReconstructed && !${himenaSteps('model.playedGacha')} && !(model.playedGacha && (model.playedGacha.id===481 || model.playedGacha.id===482) && model.playedGacha.offlinePaidSwimsuitSingle===true) && model.userGachaGroup && !isStepup &&`
      )
  );
}

export function applyGachaSimulationTemplates(relPath: string, html: string): string {
  if (!handlesGachaSimulationTemplates(relPath) || html.includes(MARKER)) return html;
  if (sha256Hex(Buffer.from(html, 'utf8')) !== KNOWN_HASHES[relPath]) return html;
  if (relPath === 'js/view/gacha/GachaBtnView.js') return costButton380(html);
  if (relPath === 'js/view/gacha/GachaTopView2.js') return entryStatus(html);
  if (relPath === 'template/gacha/GachaProbabilityPop.html') return probability(html);
  if (relPath === 'template/gacha/GachaResult.html') return resultTemplate(html);
  if (relPath === 'js/gacha/GachaResult.js') return resultScript(html);
  return html;
}
