/* SPDX-License-Identifier: GPL-3.0-only
 * One profile-local shop admission axis. A menu entry is not proof that the
 * historical lineup is complete. No wallet, rewards or stock are synthesized.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflineShopSelector=factory();
}(this,function(){
 'use strict';
 function whole(n){return typeof n==='number'&&isFinite(n)&&n>=0&&Math.floor(n)===n&&n<=9007199254740991;}
 function positive(n){return whole(n)&&n>0;}
 function label(s){return String(s||'').replace(/＠/g,' ').replace(/\s+/g,' ').trim();}
 // Only localized captions in the existing selection list. Keys bind the
 // recorded shop number and its original text, never the wallet currency.
 var menuTitles={
  1:["マギアストーン","魔法石"],
  2:["ミラーズコイン","镜币"],
  3:["サポートPt","协助Pt"],
  72:["デイリーコイン","每日硬币"],
  4:["マギアチップ","魔法晶片"],
  252:["デスティニー＠ボトル","命运＠之瓶"],
  360:["みたまの勲章","御魂勋章"],
  639:["イノセント＠ジェムの欠片","纯真＠宝石碎片"],
  797:["キモチメダル　＠幸福の魔女","心魔奖章　＠幸福的魔女"],
  794:["かごめの＠百怪波瀾","笼目的＠百怪波澜"],
  796:["ミラーズ＠ランキング","镜界＠排名"],
  193:["キモチメダル　＠アクアマリン","心魔奖章　＠海蓝宝石"],
  788:["波打ち際の＠リボン","海边的＠缎带"],
  795:["水着衣装＠交換チケット","泳装服装＠兑换券"],
  176:["キモチメダル サファイアの唇","心魔奖章 蓝宝石之唇"],
  222:["キモチメダル 従順なルビーのへそ","心魔奖章 顺从的红宝石之脐"],
  720040:["デスティニー＠ボトル（百江渚实现了愿望）","命运＠之瓶（百江渚实现了愿望）"],
  793:["調整屋コイン＠黄緑","调整专家币＠黄绿"],
  1910000507:["調整屋コイン 紫","调整专家币 紫"],
  1910000638:["調整屋コイン 桃","调整专家币 粉"],
  1910000696:["調整屋コイン 茶","调整专家币 茶"],
  1910000705:["調整屋コイン 黄緑","调整专家币 黄绿"],
  1910000786:["調整屋コイン 黄緑","调整专家币 黄绿"],
  1910000830:["調整屋コイン 茶","调整专家币 茶"],
  1910000880:["調整屋コイン 黄緑","调整专家币 黄绿"],
  1910000940:["調整屋コイン 茶","调整专家币 茶"],
  1910001041:["調整屋コイン 茶","调整专家币 茶"],
  1910001053:["調整屋コイン 桃","调整专家币 粉"],
  1910001156:["調整屋コイン 茶","调整专家币 茶"],
  1910001300:["調整屋コイン 茶","调整专家币 茶"],
  1910001357:["調整屋コイン 茶","调整专家币 茶"],
  1910001436:["調整屋コイン 茶","调整专家币 茶"],
  1910001583:["調整屋コイン 紺","调整专家币 深蓝"],
  1910001614:["調整屋コイン 茶","调整专家币 茶"],
  1910001804:["調整屋コイン 水","调整专家币 浅蓝"],
  1910001836:["調整屋コイン 茶","调整专家币 茶"],
  1700001531:["選べる★4メモリア交換チケット 青","自选★4记忆结晶兑换券 蓝"],
  1700001530:["調整屋コイン 青","调整专家币 蓝"],
  1700001264:["調整屋コイン オレンジ","调整专家币 橙"],
  742:["過去メモリア","往期记忆结晶"],
  66:["デスティニー クリスタル","命运 水晶"],
  189:["みたまの特訓 はぐむ編","御魂的特训 育梦篇"],
  190:["調整屋コイン 橙","调整专家币 橙"],
  192:["ひな祭り 交換チケット","女儿节 兑换券"],
  194:["調整屋コイン 黒","调整专家币 黑"],
  247:["マギアストーン （有償）","魔法石 （付费）"],
  367:["育成応援 ショップ","育成支援 商店"],
  789:["調整屋コイン 黄","调整专家币 黄"],
  790:["水着魔法少女 2018-2019","泳装魔法少女 2018-2019"],
  791:["水着魔法少女 2020-2021","泳装魔法少女 2020-2021"],
  792:["水着魔法少女 2022","泳装魔法少女 2022"]
 };
 function menuTitle(shop){
  var pair=menuTitles[shop.shopId];
  return label(pair&&pair[0]===shop.name?pair[1]:shop.name);
 }
 function shallow(x){var r={};Object.keys(x).forEach(function(k){r[k]=x[k];});return r;}
 function master(c,type,id){return !!(c.tables&&c.tables[type]&&c.tables[type][String(id)]);}
 function offerProblem(c,shop,o){
  if(!positive(o.id)||o.shopId!==shop.shopId)return '商品归属数据缺失';
  if(['once','month','day'].indexOf(o._offlinePeriod)<0)return '商品限购周期缺失';
  if(!positive(o.needNumber)||['ITEM','MONEY','PURCHASED_MONEY'].indexOf(o.consumeType)<0)return '商品价格或兑换规则缺失';
  if(o.consumeType!=='ITEM'&&o.needItemId!=='MONEY')return '兑换货币绑定缺失';
  if(o.needItemId!=='RICHE'&&!master(c,'item',o.needItemId))return '兑换货币数据缺失';
  if(o.limitedNumber!==undefined&&!whole(o.limitedNumber))return '商品限购数量缺失';
  if(o.startAt&&(!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(o.startAt)||!isFinite(Date.parse(o.startAt.replace(/\//g,'-').replace(' ','T')+'Z'))))return '商品开放日期缺失';
  if(o.endAt&&o.startAt&&o.endAt<=o.startAt)return '商品开放日期冲突';
  if(!Array.isArray(o._offlineRewards)||!o._offlineRewards.length)return '兑换奖励数据缺失';
  var types={ITEM:'item',GIFT:'gift',CARD:'card',PIECE:'piece',MAXPIECE:'piece',GEM:'chara',LIVE2D:'live2d',FORMATION_SHEET:'formationSheet'},problem=null;
  o._offlineRewards.forEach(function(r){
   if(!positive(r.quantity))problem='兑换奖励数量缺失';
   else if(r.type!=='RICHE'&&(!types[r.type]||!master(c,types[r.type],r.id)))problem='兑换奖励资料缺失';
  });
  (o.openConditionIdList||[]).forEach(function(id){if(!shop.shopItemList.some(function(x){return x.id===id&&positive(x.limitedNumber);}))problem='前置兑换商品缺失';});
  return problem;
 }
 function inspect(c,shop){
  var offers=Array.isArray(shop.shopItemList)?shop.shopItemList:[],issues=[],ids={};
  if(!positive(shop.shopId)||!label(shop.name))issues.push('商店名称或身份缺失');
  offers.forEach(function(o){var issue=offerProblem(c,shop,o);if(ids[o.id])issue='商品身份重复';ids[o.id]=true;if(issue&&issues.indexOf(issue)<0)issues.push(issue);});
  if(!offers.length)issues.push('缺少可用兑换商品');
  return {usable:issues.length===0,issues:issues};
 }
 // Never infer the wallet from a translated caption: join both original IDs.
 function medalEvent(c,shop){
  var m=/^EVENT_GROUPBATTLE_(\d+)_COIN$/.exec(shop.itemId),h=m&&c.groupBattleEvents&&c.groupBattleEvents[m[1]],e=h&&h.event;
  return e&&e.regularEventType==='GROUPBATTLE'&&e.regularEventId===Number(m[1])&&e.shopId===shop.shopId&&
   e.regularEventGroupBattle.medalItemId===shop.itemId?e:null;
 }
 function choices(c){
  var annotations={},seen={},out=[{id:'auto',label:'商店：跟随档案时间',disabled:false,selectable:true,status:'FOLLOW_DATE',implementedOfferCount:null,completionPercent:null,completionLabel:'按档案日期显示商店；选择指定商店只额外开放该店，不改变活动或日期。'}];
  (c.shopSelectorCoverage&&c.shopSelectorCoverage.shops||[]).forEach(function(r){annotations[String(r.shopId)]=r;});
  (c.shops&&c.shops.shopList||[]).forEach(function(shop){
   var a=annotations[String(shop.shopId)]||{},tested=inspect(c,shop),offers=shop.shopItemList||[],local=offers.some(function(o){return !!o._offlineLocalValueProvenance;}),missing=(a.observedMissingOfferIds||[]).filter(function(id){return !offers.some(function(o){return o.id===id;});}),text;
   seen[String(shop.shopId)]=true;
   if(!tested.usable)text='暂不可用 · '+tested.issues.join('；');
   else if(local)text='部分恢复 · 本地经济值 · 已实现 '+offers.length+' 项';
   else if(missing.length)text='部分恢复 · 已实现 '+offers.length+' 项；已知另缺 '+missing.length+' 项';
   else text='已实现 '+offers.length+' 项；完整度待核实';
   var heart=medalEvent(c,shop);
   out.push({id:'shop:'+shop.shopId,label:(heart?heart.regularEventId+'期心魔奖章 · ':'')+menuTitle(shop),disabled:!tested.usable,selectable:tested.usable,status:!tested.usable?'MISSING_DATA':local||missing.length?'PARTIAL':'IMPLEMENTED_TOTAL_UNKNOWN',implementedOfferCount:offers.length,completionPercent:null,completionLabel:text,reason:!tested.usable?tested.issues.join('；'):'兑换仍需满足持有货币、限购及前置条件；原始全量与货币获取途径尚未全部核实。'});
  });
  Object.keys(annotations).forEach(function(id){
   if(seen[id])return;var a=annotations[id];
   out.push({id:'shop:'+id,label:menuTitle(a),disabled:true,selectable:false,status:'NOT_INTEGRATED',implementedOfferCount:0,completionPercent:null,completionLabel:'未接入 · '+(a.missingReason||'缺少已接入的兑换目录'),reason:a.missingReason||'缺少已接入的兑换目录'});
  });return out;
 }
 function scope(view,original,id){
  if(id==='auto')return view;
  var match=/^shop:([1-9][0-9]*)$/.exec(id),number=match?Number(match[1]):0,found=(original.shops&&original.shops.shopList||[]).filter(function(s){return s.shopId===number;});
  if(!positive(number))throw Error('invalid_shop_selection');
  // A catalog update can withdraw a previously selected shop. Keep that
  // preference visible in the launcher, but do not break MyPage/all other APIs
  // just because the extra shop is absent. New disabled selections are rejected
  // by the control API; this branch only withdraws runtime admission.
  if(found.length!==1||!inspect(original,found[0]).usable){
   var unavailable=shallow(view);unavailable.activityOverrideScope=shallow(view.activityOverrideScope||{});
   delete unavailable.activityOverrideScope.shopId;unavailable.activityOverrideScope.shopSelectionUnavailable=true;return unavailable;
  }
  var out=shallow(view);out.activityOverrideScope=shallow(view.activityOverrideScope||{});out.activityOverrideScope.shopId=number;
  // Other activity axes may project their own shop dates. The explicit shop
  // uses its original offer periods for stable quota tokens, not that projection.
  out.shops=shallow(view.shops);out.shops.shopList=view.shops.shopList.map(function(s){return s.shopId===number?found[0]:s;});return out;
 }
 function window(c,o,time){
  if(!c.activityOverrideScope||c.activityOverrideScope.shopId!==o.shopId)return null;
  // Fixed per-offer first day even if the profile clock moves inside/outside
  // the original period. Selecting a shop never invents a fresh daily quota.
  return {available:true,time:o.startAt||'2000/01/01 00:00:00',forced:true};
 }
 return {choices:choices,scope:scope,window:window,inspect:inspect,medalEvent:medalEvent};
}));
