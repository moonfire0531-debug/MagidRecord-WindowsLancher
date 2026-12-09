/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflineDailyTower=factory();
}(this,function(){
 'use strict';
 function copy(x){if(x&&x.formatVersion===1&&x.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(x);return JSON.parse(JSON.stringify(x));}
 function check(x,e){if(!x)throw Error(e);}
 // The host serializes each dispatch. Reuse validated catalog definitions
 // only inside that synchronous request, including its derived catalog views.
 // No profile, date, availability result or cache survives the finally block.
 var catalogValidation=null;
 function withCatalogValidation(fn){var previous=catalogValidation;catalogValidation=[];
  try{return fn();}finally{catalogValidation=previous;}
 }
 function rememberDefinitions(c,all){if(catalogValidation)catalogValidation.push({catalog:c,all:all});return all;}
 function definitions(c){
  if(catalogValidation)for(var i=0;i<catalogValidation.length;i++)if(catalogValidation[i].catalog===c)return catalogValidation[i].all;
  var out={},quests={},sections={};
  function add(d,key,extension){
   if(!d||!d.routesEnabled)return;
   var e=d.event,id=e&&e.eventId;
   check(typeof id==='number'&&id>0&&id===Math.floor(id)&&e.eventType==='DAILYTOWER','daily_tower_event_identity');
   if(key!==undefined)check(String(id)===key,'daily_tower_registry_key');
   if(out[id]){check(out[id]===d||JSON.stringify(out[id])===JSON.stringify(d),'daily_tower_event_conflict');return;}
   // Registry entries are closed running definitions, not banner/event masters.
   // A header alone must never make an un-recovered event look playable.
   check(Array.isArray(d.sectionIds)&&d.sectionIds.length&&d.quests&&Object.keys(d.quests).length&&Array.isArray(d.schedule),'daily_tower_definition_incomplete');
   check(typeof e.startAt==='string'&&typeof e.endAt==='string'&&e.startAt<=e.endAt,'daily_tower_event_dates');
   d.sectionIds.forEach(function(sid){
    check(!sections[sid],'daily_tower_section_event_conflict');sections[sid]=id;
    if(extension){var s=c.tables.section[sid];check(s&&s.sectionId===sid&&s.eventId===id,'daily_tower_section_missing');}
   });
   Object.keys(d.quests).forEach(function(qid){
    check(!quests[qid],'daily_tower_quest_event_conflict');quests[qid]=id;
    if(extension){
     var q=c.tables.questBattle[qid],n=c.battle&&c.battle.quests[qid];
     check(q&&String(q.questBattleId)===qid&&q.eventId===id&&d.sectionIds.indexOf(q.sectionId)>=0,'daily_tower_quest_missing');
     check(n&&n.native&&Array.isArray(n.native.waveList)&&n.native.waveList.length,'daily_tower_native_missing');
    }
   });out[id]=d;
  }
  add(c.dailyTower,undefined,false);
  Object.keys(c.dailyTowerEvents||{}).forEach(function(key){add(c.dailyTowerEvents[key],key,true);});
  return rememberDefinitions(c,out);
 }
 function enabled(c){return Object.keys(definitions(c)).length>0;}
 function view(c,d,all){
  if(c.dailyTower===d&&!d.keyRule)return c;
  var result={};Object.keys(c).forEach(function(k){result[k]=c[k];});
  result.dailyTower=d;result.dailyTowerEvents=all;
  if(d.keyRule&&d.keyRule.contextualPieces){result.tables={};Object.keys(c.tables).forEach(function(k){result.tables[k]=c.tables[k];});result.tables.piece={};Object.keys(c.tables.piece).forEach(function(k){result.tables.piece[k]=c.tables.piece[k];});Object.keys(d.keyRule.contextualPieces).forEach(function(k){result.tables.piece[k]=d.keyRule.contextualPieces[k];});result.ordinaryGacha={};Object.keys(c.ordinaryGacha).forEach(function(k){result.ordinaryGacha[k]=c.ordinaryGacha[k];});result.ordinaryGacha.activeEventPieceIds=(c.ordinaryGacha.activeEventPieceIds||[]).slice();Object.keys(d.keyRule.contextualPieces).map(Number).forEach(function(id){if(result.ordinaryGacha.activeEventPieceIds.indexOf(id)<0)result.ordinaryGacha.activeEventPieceIds.push(id);});}
  rememberDefinitions(result,all);return result;
 }
 function inWindow(d,time){return time>=d.event.startAt&&time<=d.event.endAt;}
 function requestedId(params){
  if(!Object.prototype.hasOwnProperty.call(params,'eventId'))return null;
  var id=params.eventId;
  check((typeof id==='number'&&id>0&&id===Math.floor(id))||(typeof id==='string'&&/^[1-9][0-9]*$/.test(id)),'daily_tower_invalid_event_id');
  return String(id);
 }
 function scope(c,p,params,time,path){
  var all=definitions(c),ids=Object.keys(all),top=path==='/magica/api/page/EventDailyTowerTop',matches=[];
  params=params||{};
  if(!ids.length)return c;
  if(top){
   // Original banners contain no eventId. Their shared route is selected by
   // the historical clock; an explicit ID constrains, never replaces, time.
   var id=requestedId(params);
   if(id!==null){check(!c.activityOverrideScope||!c.activityOverrideScope.dailyTowerEventId||String(c.activityOverrideScope.dailyTowerEventId)===id,'daily_tower_forced_event_mismatch');check(all[id],'daily_tower_event_not_restored');check(inWindow(all[id],time),'daily_tower_not_open');matches=[id];}
   else if(c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId){matches=[String(c.activityOverrideScope.dailyTowerEventId)];}
   else matches=ids.filter(function(k){return inWindow(all[k],time);});
   check(matches.length>0,'daily_tower_not_open');
   check(matches.length===1,'daily_tower_event_ambiguous');
   return view(c,all[matches[0]],all);
  }
  var qid=params.questBattleId;
  // Native continuation/result remains bound to the original active battle,
  // even if the event closes between start and settlement.
  // Mirrors share the native endpoint but have no quest master. Do not bind
  // their pending battle to a Daily Tower quest or block its native response.
  if(/^\/magica\/api\/quest\/native\//.test(path)&&p.battleSession&&p.battleSession.kind!=='ARENA')qid=p.battleSession.quest.questBattleId;
  if(qid!==undefined)matches=ids.filter(function(k){return all[k].quests[String(qid)];});
  if(!matches.length&&/^\/magica\/api\/userQuestAdventure\//.test(path)&&params.adventureId!==undefined)
   matches=ids.filter(function(k){return all[k].event.startStoryId===params.adventureId;});
  check(matches.length<=1,'daily_tower_binding_ambiguous');
  if(!matches.length)matches=ids.filter(function(k){return inWindow(all[k],time);});
  // Unrelated pages outside an event keep the legacy context; projection
  // still marks every known event's sections unavailable.
  if(matches.length!==1)return c;
  return view(c,all[matches[0]],all);
 }
 function owned(s,key){var rows=s[key]||[];check(Array.isArray(rows)&&rows.every(function(x){return x.userId===s.gameUser.userId;}),'daily_tower_owner_mismatch');return rows;}
 function active(p,c,time){var e=c.dailyTower.event,forced=c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId;return (!forced||forced===e.eventId)&&p.state.user.tutorialId==='TU997'&&time>=e.startAt&&time<=e.endAt;}
 function previousSectionCleared(p,s,index){
  if(!s.openConditionSectionId)return true;
  var rows=index?(index.sections[typeof s.openConditionSectionId+':'+String(s.openConditionSectionId)]||[]):owned(p.state,'userSectionList').filter(function(r){return r.sectionId===s.openConditionSectionId;});
  check(rows.length<=1,'duplicate_daily_tower_prerequisite');return rows.length===1&&rows[0].cleared===true;
 }
 function sectionOpen(p,c,time,id,index){var s=c.tables.section[String(id)],forced=c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId===c.dailyTower.event.eventId;return active(p,c,time)&&c.dailyTower.sectionIds.indexOf(id)>=0&&s&&(forced||time>=s.openDate)&&previousSectionCleared(p,s,index);}
 function projectionIndex(s){
  var index={sections:Object.create(null),quests:Object.create(null)};
  [['userSectionList','sectionId','sections'],['userQuestBattleList','questBattleId','quests']].forEach(function(pair){
   owned(s,pair[0]).forEach(function(row){var key=typeof row[pair[1]]+':'+String(row[pair[1]]),map=index[pair[2]];(map[key]||(map[key]=[])).push(row);});
  });return index;
 }
 function projectOne(p,c,time,stamp,index){
  // project() already validated every event once, owns this request's profile,
  // and validated both progress arrays. No catalog/save cache survives a call.
  var s=p.state,d=c.dailyTower,sections=s.userSectionList||[],quests=s.userQuestBattleList||[];
  d.sectionIds.forEach(function(id){var rows=index.sections[typeof id+':'+String(id)]||[];check(rows.length<=1,'duplicate_daily_tower_section');var available=sectionOpen(p,c,time,id,index);
   if(rows.length)rows[0].canPlay=available;
   else if(available){var row={userId:s.gameUser.userId,sectionId:id,canPlay:true,cleared:false,createdAt:stamp};sections.push(row);index.sections[typeof id+':'+String(id)]=[row];}
  });
  Object.keys(d.quests).forEach(function(key){var id=Number(key),q=c.tables.questBattle[key],rows=index.quests['number:'+String(id)]||[];check(rows.length<=1,'duplicate_daily_tower_quest');
   if(!rows.length&&sectionOpen(p,c,time,q.sectionId,index)){var row={userId:s.gameUser.userId,questBattleId:id,cleared:false,rewardDone:false,clearCount:0,maxDamage:0,createdAt:stamp};
    for(var i=1;i<=3;i++)row['missionStatus'+i]=q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';quests.push(row);index.quests['number:'+String(id)]=[row];}
  });s.userSectionList=sections;s.userQuestBattleList=quests;
  // Original ENDLESS mode selects three independent presets (61..63), not
  // three consecutive battles. Empty presets must exist before the UI opens.
  if(active(p,c,time)&&d.sectionIds.some(function(id){return c.tables.section[id].parameter==='DAILYTOWERTYPE=ENDLESSCHALLENGE'&&sectionOpen(p,c,time,id,index);})){var decks=owned(s,'userDeckList');
   [61,62,63].forEach(function(id){var matches=decks.filter(function(x){return x.deckType===id;});check(matches.length<=1,'duplicate_daily_tower_deck');if(!matches.length)decks.push({userId:s.gameUser.userId,deckType:id,formationSheetId:111,name:'队伍'+(id-60)});});s.userDeckList=decks;
  }
  return p;
 }
 function project(p,c,time,stamp,ownedProjection){
  var all=definitions(c),ids=Object.keys(all);if(!ids.length)return p;
  if(ownedProjection!==true)p=copy(p);
  var index=projectionIndex(p.state);
  ids.forEach(function(id){p=projectOne(p,view(c,all[id],all),time,stamp,index);});return p;
 }
 function metadata(p,c,time){
  var all=definitions(c);return Object.keys(all).filter(function(id){return active(p,view(c,all[id],all),time);}).map(function(id){return copy(all[id].event);});
 }
 function top(p,c,time){
  check(enabled(c)&&active(p,c,time),'daily_tower_not_open');var d=c.dailyTower,s=p.state;
  return {cnSelectionTime:time,eventList:[copy(d.event)],schedule:copy(d.schedule),userSectionList:owned(s,'userSectionList').filter(function(x){return d.sectionIds.indexOf(x.sectionId)>=0&&sectionOpen(p,c,time,x.sectionId);}).map(copy),userQuestBattleList:owned(s,'userQuestBattleList').filter(function(x){return d.quests[String(x.questBattleId)]&&sectionOpen(p,c,time,c.tables.questBattle[x.questBattleId].sectionId);}).map(copy)};
 }
 function admit(p,c,params,time){
  if(!enabled(c)||!c.dailyTower.quests[String(params.questBattleId)])return;
  if(p.battleSession)return;
  check(sectionOpen(p,c,time,c.tables.questBattle[params.questBattleId].sectionId),'daily_tower_battle_not_open');
  var q=c.tables.questBattle[params.questBattleId];
  if(q.cnSeasideKeyCost||q.cnDailyTowerKeyCost){var balance=keyBalance(p,c.dailyTower);check(balance&&balance.quantity>=q.needItemNum,'daily_tower_insufficient_key');}
  if(q.questBattleType==='ENDLESS'){
   check(params.deckType>=61&&params.deckType<=63,'daily_tower_endless_deck_type');
   var decks=owned(p.state,'userDeckList').filter(function(x){return x.deckType===params.deckType;});check(decks.length===1,'daily_tower_endless_deck_missing');
   var cards=[];for(var i=1;i<=10;i++)if(decks[0]['userCardId'+i])cards.push(decks[0]['userCardId'+i]);
   check(cards.length>=3&&cards.length<=5,'daily_tower_endless_three_members_required');
   check(!params.helperUserId&&!params.helperUserCardId&&!params.npcHelpId,'daily_tower_endless_no_helper');
  }else check(params.deckType>=11&&params.deckType<=19,'daily_tower_deck_type');
 }
 function register(saved,c,params,skipped,stamp,time){
  if(!enabled(c)||params.adventureId!==c.dailyTower.event.startStoryId)return null;
  check(active(saved.profile,c,time),'daily_tower_story_not_open');
  check(Object.keys(params).every(function(k){return k==='adventureId'||k==='timeStamp';}),'daily_tower_story_params');
  check(!saved.profile.battleSession&&!saved.profile.scene0Session,'battle_or_story_in_progress');
  var rows=owned(saved.profile.state,'userQuestAdventureList'),held=rows.filter(function(x){return x.adventureId===params.adventureId;});check(held.length<=1,'duplicate_daily_tower_story');
  if(held.length&&held[0].skipped===skipped)return {changed:false,body:{resultCode:'success',userQuestAdventureList:[copy(held[0])]}};
  var p=copy(saved.profile),list=p.state.userQuestAdventureList||(p.state.userQuestAdventureList=[]),row=list.filter(function(x){return x.adventureId===params.adventureId;})[0];
  if(!row){row={userId:p.state.gameUser.userId,adventureId:params.adventureId,createdAt:stamp};list.push(row);}row.skipped=skipped;
  return {changed:true,profile:p,body:{resultCode:'success',userQuestAdventureList:[copy(row)]}};
 }
 function record(before,after,c,params,stamp){
  var a=before.battleSession;if(!enabled(c)||!a||!c.dailyTower.quests[String(a.quest.questBattleId)]||a.quest.recordType!=='TURN'||params.result!=='SUCCESSFUL')return;
  var id=String(a.quest.questBattleId),rows=after.dailyTowerBest||(after.dailyTowerBest={}),old=rows[id],uid=after.state.gameUser.userId;
  if(old){check(old.userId===uid,'daily_tower_best_owner');if(old.turn<=params.totalTurn)return;}
  rows[id]={userId:uid,questBattleId:a.quest.questBattleId,deckCardIds:a.native.playerList.filter(function(p){return !p.helper;}).map(function(p){return p.align+'_'+p.cardId;}).join(','),turn:params.totalTurn,maxDamage:Math.max.apply(Math,params.waveList.map(function(w){return w.mostDamage;})),createdAt:stamp};
 }
 function best(p,c,params){
  check(enabled(c)&&Array.isArray(params.questBattleIdList)&&params.questBattleIdList.length<=100,'daily_tower_best_request');
  check(Object.keys(params).every(function(k){return k==='questBattleIdList'||k==='timeStamp';}),'daily_tower_best_parameters');
  var seen={},out=[];params.questBattleIdList.forEach(function(id){
   check(typeof id==='number'&&!seen[id]&&c.dailyTower.quests[String(id)]&&c.tables.questBattle[id].recordType==='TURN','daily_tower_best_quest');seen[id]=true;
   var row=(p.dailyTowerBest||{})[String(id)];if(row){check(row.userId===p.state.gameUser.userId,'daily_tower_best_owner');out.push(copy(row));}
  });return {resultCode:'success',bestRecordList:out};
 }

 function keyNat(x){check(typeof x==='number'&&isFinite(x)&&x>=0&&Math.floor(x)===x&&x<=9007199254740991,'daily_tower_key_number');return x;}
 function keyEvent(c,id){var e=c.dailyTowerEvents&&c.dailyTowerEvents[id],policy=id===1216?'seaside1216-reference-dual-currency-v1':id===1040?'daily-tower1040-source-bound-ticket-v1':null;return policy&&e&&e.keyRule&&e.keyRule.policy===policy?e:null;}
 function earningKeyEvent(c,time){var rows=[1216,1040].map(function(id){return keyEvent(c,id);}).filter(function(e){return e&&inWindow(e,time)&&(!c.activityOverrideScope||!c.activityOverrideScope.dailyTowerEventId||c.activityOverrideScope.dailyTowerEventId===e.event.eventId);});check(rows.length<=1,'daily_tower_key_event_ambiguous');return rows[0]||null;}
 function keyBalance(p,e){var rows=(p.state.userItemList||[]).filter(function(r){return r.itemId===e.keyRule.itemId;});check(rows.length<=1,'daily_tower_key_duplicate');if(!rows.length)return null;var r=rows[0];check(r.userId===p.state.gameUser.userId&&(!r.environmentId||r.environmentId==='COMMON'),'daily_tower_key_owner');keyNat(r.quantity);return r;}
 function keyBody(tr,c,e,row){var value=copy(row);value.item=copy(c.tables.item[e.keyRule.itemId]);tr.body.webData.userItemList=(tr.body.webData.userItemList||[]).filter(function(x){return x.itemId!==row.itemId;}).concat([value]);}
 function economyTransaction(before,tr,c,path,time,random){
  var a=tr.profile.battleSession;if(!a)return;var e=a.dailyTowerKeyCost?keyEvent(c,a.dailyTowerKeyCost.eventId):(a.quest.cnSeasideKeyCost||a.quest.cnDailyTowerKeyCost)?keyEvent(c,a.quest.eventId):earningKeyEvent(c,time);if(!e)return;
  if(path==='/magica/api/quest/native/get'){
   if(before.battleSession&&before.battleSession.nativeResponse)return;
   var cost=a.dailyTowerKeyCost;if(!cost)return;
   check(cost.policy===e.keyRule.policy&&cost.eventId===e.event.eventId&&cost.itemId===e.keyRule.itemId&&cost.quantity===a.quest.needItemNum&&cost.debited===false&&a.usedAp===0,'daily_tower_frozen_cost');
   var b=keyBalance(tr.profile,e);check(b&&b.quantity>=keyNat(cost.quantity),'daily_tower_insufficient_key');b.quantity-=cost.quantity;cost.debited=true;keyBody(tr,c,e,b);a.nativeResponse=copy(tr.body);return;
  }
  if(path!=='/magica/api/quest/start')return;
  if(a.quest.cnSeasideKeyCost||a.quest.cnDailyTowerKeyCost){check(a.quest.eventId===e.event.eventId&&a.quest.useItemId===e.keyRule.itemId&&a.usedAp===0,'daily_tower_key_quest');var b=keyBalance(tr.profile,e);check(b&&b.quantity>=a.quest.needItemNum,'daily_tower_insufficient_key');a.dailyTowerKeyCost={policy:e.keyRule.policy,eventId:e.event.eventId,itemId:e.keyRule.itemId,quantity:keyNat(a.quest.needItemNum),debited:false};return;}
  var sec=c.tables.section[a.quest.sectionId];
  if(!inWindow(e,time)||c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId&&c.activityOverrideScope.dailyTowerEventId!==e.event.eventId||!sec||e.keyRule.earningQuestTypes.indexOf(sec.questType)<0||a.usedAp<=0)return;
  var ref=e.keyRule.byAP[String(a.usedAp)];check(ref&&ref.paidAP===a.usedAp&&Array.isArray(ref.weights)&&ref.weights.length===101,'daily_tower_earning_reference');
  var u=(random||Math.random)();check(typeof u==='number'&&isFinite(u)&&u>=0&&u<1,'daily_tower_key_random');var total=0;ref.weights.forEach(function(w){total+=keyNat(w);});check(total===1000,'daily_tower_key_weights');
  var point=u*total,base=0;ref.weights.some(function(w,i){point-=w;if(point<0){base=i;return true;}return false;});
  var bonus=0,sources=[];(a.native.playerList||[]).forEach(function(player){(player.memoriaList||[]).forEach(function(id){var b=e.keyRule.equipmentBonuses[id];if(!b)return;var piece=e.keyRule.contextualPieces[b.pieceId],sk=piece&&(piece.skillId===id?piece.pieceSkill:piece.pieceSkill2),art=sk&&sk.eventArt1;check(sk.id===id&&sk.eventId===e.event.eventId&&art.genericValue===e.keyRule.itemId&&art.effectValue===b.quantity*1000,'daily_tower_bonus_contract');bonus=keyNat(bonus+b.quantity);sources.push({skillId:id,pieceId:b.pieceId,quantity:b.quantity,helper:player.helper===true,pos:player.pos});});});
  check(a.rewardPlan&&Array.isArray(a.rewardPlan.dropRewards),'daily_tower_key_reward_plan');var quantity=keyNat(base+bonus),prefix='ITEM_'+e.keyRule.itemId+'_';check(!a.rewardPlan.dropRewards.some(function(x){return x.indexOf(prefix)===0;}),'daily_tower_key_duplicate_reward');
  if(quantity)a.rewardPlan.dropRewards.push(prefix+quantity);
  a.rewardPlan.dailyTowerKeyEarning={policy:e.keyRule.policy,eventId:e.event.eventId,itemId:e.keyRule.itemId,baseQuantity:base,bonusQuantity:bonus,quantity:quantity,paidAP:a.usedAp,referenceQuestId:ref.referenceQuestId,sources:sources};
 }
 function economyRecord(before,after,c,params,body){
  var a=before.battleSession,cost=a&&a.dailyTowerKeyCost,e=cost&&keyEvent(c,cost.eventId);if(!e||!cost)return;
  check(cost.policy===e.keyRule.policy&&cost.eventId===e.event.eventId&&cost.itemId===e.keyRule.itemId&&cost.quantity===a.quest.needItemNum&&cost.debited===true,'daily_tower_settled_key_cost');
  if(params.result!=='FAILED'||params.failedType!=='GAMEOVER')return;
  check(Array.isArray(params.playerList)&&params.playerList.length>0&&params.playerList.every(function(p){return p.hpRemain===0;}),'daily_tower_gameover_players');
  var b=keyBalance(after,e);check(b,'daily_tower_refund_balance');b.quantity=keyNat(b.quantity+cost.quantity);var value=copy(b);value.item=copy(c.tables.item[b.itemId]);body.userItemList=(body.userItemList||[]).filter(function(r){return r.itemId!==b.itemId;}).concat([value]);
 }
 return {withCatalogValidation:withCatalogValidation,economyTransaction:economyTransaction,economyRecord:economyRecord,enabled:enabled,scope:scope,project:project,metadata:metadata,top:top,admit:admit,register:register,record:record,best:best};
}));
