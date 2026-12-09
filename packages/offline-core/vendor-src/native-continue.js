/* SPDX-License-Identifier: GPL-3.0-only
 * Original native confirmation protocol. Every successful debit belongs to
 * one active battle, and its receipt is committed before the native response.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflineNativeContinue=factory();
}(this,function(){
 'use strict';
 var POLICY='indexed-free-stone-continue-v1',MAX=2147483647;
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  // This transaction never modifies ordinary lottery history. Keep that ledger
  // read-only while independently owning every other mutable profile branch.
  function historyReadCopy(profile){
    if(!Object.prototype.hasOwnProperty.call(profile,'ordinaryGacha')||!profile.ordinaryGacha||!Array.isArray(profile.ordinaryGacha.receipts))return clone(profile);
    var history=profile.ordinaryGacha,view={};Object.keys(profile).forEach(function(k){
      Object.defineProperty(view,k,{value:k==='ordinaryGacha'?null:profile[k],writable:true,enumerable:true,configurable:true});
    });
    var out=clone(view);out.ordinaryGacha=history;return out;
  }
 function check(v,e){if(!v)throw Error(e);}
 function integer(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<=MAX;}
 function wavesReady(waves){
  return Array.isArray(waves)&&waves.length>0&&waves.every(function(w){
   var seen={};return w&&Array.isArray(w.enemyList)&&w.enemyList.length>0&&w.enemyList.every(function(e){
    if(!e||!integer(e.pos)||e.pos<1||e.pos>9||seen[e.pos]||!integer(e.cardId)||e.cardId<1||!integer(e.hp)||!Array.isArray(e.memoriaList))return false;
    seen[e.pos]=true;return true;
   });
  });
 }
 function ordinaryDefinition(d,id,family){
  var n=d&&d.native,r=d&&d.rewardRules;
  if(!d||d.normalParty!==true||!n||n.battleType!=='QUEST'||!n.scenario||n.scenario.questType!==family||!wavesReady(n.waveList)||!r)return false;
  if(r.policy){
   if(['observed-first-clear-rewards-v2','observed-repeat-rewards-v1','master-first-observed-same-quest-v1'].indexOf(r.policy)<0||r.questBattleId!==id||r.battleType!=='QUEST'||!Array.isArray(r.outcomes)||!r.outcomes.length)return false;
   var rows={};return r.outcomes.every(function(o){
    if(!o||!integer(o.sourceRow)||o.sourceRow<1||rows[o.sourceRow]||!wavesReady(o.waveList)||!Array.isArray(o.rewardSlots))return false;
    rows[o.sourceRow]=true;return o.rewardSlots.length===o.waveList.reduce(function(total,w){return total+w.enemyList.length;},0);
   });
  }
  // These 200 legacy MAIN definitions already have a complete, supported
  // per-enemy reward table; absence of the newer observed policy is not a gap.
  return Array.isArray(r.enemyDrops)&&r.enemyDrops.length===n.waveList.reduce(function(total,w){return total+w.enemyList.length;},0)&&r.enemyDrops.every(function(pool){
   var total=0;return Array.isArray(pool)&&pool.length>0&&pool.every(function(choice){
    if(!choice||!integer(choice.weight))return false;total+=choice.weight;
    return !choice.reward||(typeof choice.reward==='string'&&/^BOX_(BRONZE|SILVER|GOLD)$/.test(choice.box));
   })&&integer(total)&&total>0;
  });
 }
 function ordinaryContract(c,id,r){
  var b=c.battle,q=c.tables&&c.tables.questBattle&&c.tables.questBattle[String(id)],d=b&&b.quests&&b.quests[String(id)],s=q&&c.tables.section&&c.tables.section[String(q.sectionId)];
  if(!b||b.settlementReady!==true||!b.economy||!q||q.questBattleId!==id||['NORMAL','HARD'].indexOf(q.questBattleType)<0||q.consumeType!=='NORMAL'||q.eventId!==undefined||!s||s.sectionId!==q.sectionId||['MAIN','SUB','CHARA','ENHANCEMENT_AROUSAL'].indexOf(s.questType)<0||!d||d.phasePolicy!==undefined)return null;
  if(!ordinaryDefinition(d,id,s.questType)||(d.repeat!==undefined&&!ordinaryDefinition(d.repeat,id,s.questType)))return null;
  return {policy:POLICY,cost:r.cost,itemId:r.itemId,ordinaryContract:true,questBattleId:id,sectionId:q.sectionId,questType:s.questType};
 }
 function specialMainReplayContract(c,id,r){
  var registry=c.mainSpecialReplay,b=c.battle,q=c.tables&&c.tables.questBattle&&c.tables.questBattle[String(id)],d=b&&b.quests&&b.quests[String(id)];
  if(!registry||registry.policy!=='source-family-special-main-replay-v1'||!q||!d)return null;
  var rows=registry.contracts.filter(function(x){return x.questBattleId===id;}),s=c.tables.section[String(q.sectionId)],p=d.repeat;
  if(rows.length!==1||q.consumeType!=='FREE_AT_NOT_CLEAR'||q.questBattleType!=='NORMAL'||q.eventId!==undefined||!s||s.questType!=='MAIN'||!b.settlementReady||!b.economy||!b.apRule||!p)return null;
  var row=rows[0],ap=Object.prototype.hasOwnProperty.call(q,'ap')?q.ap:s.ap;
  if(row.sectionId!==q.sectionId||row.originalSameQuestRepeatRecovered!==false||row.ap!==ap||!integer(ap)||ap<=0||d.native.battleType!=='NO_CONTINUE'||d.native.scenario.cost!==0||p.admissionPhase!==registry.phasePolicy||registry.phasePolicy!=='free-first-special-main-base-ap-repeat-v1'||p.native.scenario.cost!==ap||!ordinaryDefinition(p,id,'MAIN'))return null;
  // The source-family adapter grants no revive to the observed first phase.
  // Only its already-cleared QUEST phase uses the existing five-stone ledger.
  return {policy:POLICY,cost:r.cost,itemId:r.itemId,ordinaryContract:true,repeatOnly:true,questBattleId:id,sectionId:q.sectionId,questType:'MAIN'};
 }
 function activityContract(c,id,r){
  // Three installed activity registries use the ordinary QUEST settlement.
  // Their exact encounter definition must itself opt in. NO_CONTINUE,
  // ENDLESS, arena, group battles and unregistered quests remain excluded.
  var q=c.tables&&c.tables.questBattle&&c.tables.questBattle[String(id)],d=c.battle&&c.battle.quests&&c.battle.quests[String(id)];
  if(!q||!d||q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||d.normalParty!==true)return null;
  var n=d.native,t=n&&n.scenario&&n.scenario.questType,reg=null,eid=q.eventId;
  if(!n||n.battleType!=='QUEST'||n.continuable!==true||!d.rewardRules||d.rewardRules.questBattleId!==id||d.rewardRules.battleType!=='QUEST')return null;
  if(d.repeat&&(!d.repeat.native||d.repeat.native.battleType!=='QUEST'||d.repeat.native.continuable!==true||d.repeat.native.scenario.questType!==t))return null;
  if(t==='WITCH'){
   reg=c.eventWitchInstances&&c.eventWitchInstances[String(eid)];
   if(!reg&&c.eventWitch&&c.eventWitch.eventWitchMaster.eventId===eid)reg=c.eventWitch;
   if(!reg||reg.routesEnabled!==true||reg.eventWitchMaster.eventId!==eid||reg.questIds.indexOf(id)<0)return null;
  }else if(t==='DAILYTOWER'){
   reg=c.dailyTowerEvents&&c.dailyTowerEvents[String(eid)];
   if(!reg&&c.dailyTower&&c.dailyTower.event.eventId===eid)reg=c.dailyTower;
   if(!reg||reg.routesEnabled!==true||reg.event.eventId!==eid||!reg.quests||reg.quests[String(id)]!==true)return null;
  }else if(t==='PUELLA_RAID'){
   reg=c.walpurgis;
   if(!reg||reg.routesEnabled!==true||reg.battleReady!==true||reg.event.eventId!==eid||reg.questIds.indexOf(id)<0)return null;
  }else return null;
  return {policy:POLICY,cost:r.cost,itemId:r.itemId,activityContract:true,questBattleId:id,eventId:eid,questType:t};
 }
 function trainingContract(c,id,r){
  // Bounded consistency repair for the reviewed Emiri EX3 definition only.
  // Other training quests require their own evidence; a dialog is not proof.
  if(id!==5084053)return null;
  var registry=c.eventTraining,b=c.battle,q=c.tables&&c.tables.questBattle&&c.tables.questBattle[String(id)],
   d=b&&b.quests&&b.quests[String(id)],s=q&&c.tables.section&&c.tables.section[String(q.sectionId)],e=q&&registry&&registry.events&&registry.events[String(q.eventId)];
  if(!registry||registry.formatVersion!==1||registry.policy!=='source-quest-training-native-reconstruction-v1'||
    !b||b.settlementReady!==true||!b.economy||!b.apRule||!q||q.questBattleId!==id||q.eventId!==1084||q.sectionId!==508405||q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||
    !s||s.sectionId!==q.sectionId||s.eventId!==q.eventId||s.questType!=='EVENT_S'||s.parameter!=='TRAININGTYPE=CHALLENGE'||
    !e||e.routesEnabled!==true||!e.event||e.event.eventType!=='TRAINING'||e.event.eventId!==q.eventId||e.calendarKey!=='timeline-439'||
    !Array.isArray(e.questIds)||e.questIds.indexOf(id)<0||!Array.isArray(e.sectionIds)||e.sectionIds.indexOf(q.sectionId)<0||
    !d||d.phasePolicy!==undefined||!ordinaryDefinition(d,id,'EVENT_S')||d.native.continuable!==true||
    !d.repeat||!ordinaryDefinition(d.repeat,id,'EVENT_S')||d.repeat.native.continuable!==true)return null;
  // Training uses complete legacy enemyDrops, not an observed reward policy
  // carrying questBattleId. Reuse the ordinary frozen encounter/reward-plan
  // identity checks as well as activity owner/event/session checks.
  return {policy:POLICY,cost:r.cost,itemId:r.itemId,activityContract:true,ordinaryContract:true,trainingContract:true,
   questBattleId:id,eventId:q.eventId,sectionId:q.sectionId,questType:'EVENT_S'};
 }
 function contract(c,id){
  var r=c.battle&&c.battle.continueRules;
  if(!r)return null;
  check(r.policy===POLICY&&r.cost===5&&r.itemId==='PRESENTED_MONEY','invalid_continue_catalog');
  if(r.questBattleIds.indexOf(id)<0)return activityContract(c,id,r)||ordinaryContract(c,id,r)||specialMainReplayContract(c,id,r)||trainingContract(c,id,r);
  var e=r.engineEligibility&&r.engineEligibility[String(id)];
  check(e&&e.battleType==='QUEST'&&e.continuable===true,'invalid_continue_catalog');
  return r;
 }
 function canonical(x){
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(function(k){return JSON.stringify(k)+':'+canonical(x[k]);}).join(',')+'}';
  return JSON.stringify(x);
 }
 function activityIdentity(profile,c,a,r){
  if(!r.activityContract)return;
  var w=a.nativeResponse&&a.nativeResponse.webData,rows=w&&w.userQuestBattleResultList,owner=profile.state.gameUser.userId;
  check(a.phase==='LOTTERY'&&a.record&&a.record.id===a.id&&a.record.questBattleId===r.questBattleId&&a.record.userId===owner&&a.record.battleType==='QUEST'&&a.record.questBattleStatus==='LOTTERY'&&profile.state.gameUser.userQuestBattleResultId===a.id,'invalid_continue_activity_session');
  check(rows&&rows.length===1&&rows[0].id===a.id&&rows[0].questBattleId===r.questBattleId&&rows[0].userId===owner&&w.gameUser.userId===owner&&w.gameUser.userQuestBattleResultId===a.id,'invalid_continue_activity_response');
  check(canonical(a.quest)===canonical(c.tables.questBattle[String(r.questBattleId)])&&a.quest.eventId===r.eventId&&a.rewardPlan,'invalid_continue_activity_master');
  check(a.native.battleType==='QUEST'&&a.nativeResponse.battleType==='QUEST'&&a.native.scenario.questType===r.questType&&a.nativeResponse.scenario.questType===r.questType&&canonical(a.native.waveList)===canonical(a.nativeResponse.waveList),'invalid_continue_activity_native');
 }
 function waveIdentity(waves){
  var out=clone(waves);out.forEach(function(w){w.enemyList.forEach(function(e){delete e.enemyKey;delete e.dropItemType;});});return canonical(out);
 }
 // An already-paid 4000764 may still carry the exact former 8+2 presentation
 // table. Recognize that one full master without rewriting the frozen battle.
 function ordinaryMasterMatches(saved,current){
  var old=canonical(saved);if(old===canonical(current))return true;
  if(!saved||!current||saved.questBattleId!==4000764||current.questBattleId!==4000764||
     current.sectionId!==400076||current.sectionIndex!==4||current.ap!==40||
     current.firstClearRewardCodes!=='ITEM_COMPOSE_ITEM_ALL_PP_7'||current.dropItemId1!==400641)return false;
  var g=current.dropItem1,slots=['FIRE_PP_3','WATER_PP_3','TIMBER_PP_3','LIGHT_PP_3',
   'DARK_PP_3','LIFE_1','POWER_1','PROTECT_1'];
  if(!g||g.dropItemId!==400641||Object.keys(g).length!==9||!slots.every(function(s,i){
   return g['rewardCode'+(i+1)]==='ITEM_COMPOSE_ITEM_'+s;}))return false;
  var historical=clone(current);historical.dropItem1.rewardCode9='ITEM_COMPOSE_ITEM_DARK_P_2';
  historical.dropItem1.rewardCode10='ITEM_COMPOSE_ITEM_DARK_PP_2';
  return old===canonical(historical);
 }
 function ordinaryIdentity(profile,c,a,r){
  if(!r.ordinaryContract)return;
  var owner=profile.state.gameUser.userId,w=a.nativeResponse&&a.nativeResponse.webData,rows=w&&w.userQuestBattleResultList,n=a.native,v=a.nativeResponse,
   progress=(profile.state.userQuestBattleList||[]).filter(function(p){return p.questBattleId===r.questBattleId;}),
   section=(profile.state.userSectionList||[]).filter(function(p){return p.sectionId===r.sectionId;}),d=c.battle.quests[String(r.questBattleId)],req;
  check(a.phase==='LOTTERY'&&a.record&&a.record.id===a.id&&a.record.questBattleId===r.questBattleId&&a.record.userId===owner&&a.record.battleType==='QUEST'&&a.record.questBattleStatus==='LOTTERY'&&profile.state.gameUser.userQuestBattleResultId===a.id,'invalid_continue_ordinary_session');
  check(rows&&rows.length===1&&rows[0].id===a.id&&rows[0].questBattleId===r.questBattleId&&rows[0].userId===owner&&rows[0].battleType==='QUEST'&&rows[0].questBattleStatus==='LOTTERY'&&w.gameUser&&w.gameUser.userId===owner&&w.gameUser.userQuestBattleResultId===a.id,'invalid_continue_ordinary_response');
  check(ordinaryMasterMatches(a.quest,c.tables.questBattle[String(r.questBattleId)])&&canonical(rows[0].questBattle)===canonical(a.quest)&&progress.length===1&&progress[0].userId===owner&&section.length===1&&section[0].userId===owner,'invalid_continue_ordinary_master');
  try{req=JSON.parse(a.request);}catch(e){check(false,'invalid_continue_ordinary_request');}
  var started=a.startResponse&&a.startResponse.userQuestBattleResultList;
  check(req&&req.questBattleId===r.questBattleId&&req.deckType===a.record.deckType&&a.intent===JSON.stringify([r.questBattleId,req.deckType])&&started&&started.length===1&&started[0].id===a.id&&started[0].userId===owner&&started[0].questBattleId===r.questBattleId&&canonical(started[0].questBattle)===canonical(a.quest),'invalid_continue_ordinary_request');
  check(n&&v&&n.battleType==='QUEST'&&v.battleType==='QUEST'&&n.scenario&&v.scenario&&n.scenario.questType===r.questType&&v.scenario.questType===r.questType&&wavesReady(n.waveList)&&canonical(n.waveList)===canonical(v.waveList)&&Array.isArray(n.playerList)&&n.playerList.length>0&&canonical(n.playerList)===canonical(v.playerList),'invalid_continue_ordinary_native');
  check(n.waveList.every(function(w,wi){return w.enemyList.every(function(e,ei){return e.enemyKey===a.id+'-w'+wi+'-e'+ei;});}),'invalid_continue_ordinary_enemy_identity');
  var first=progress[0].cleared!==true,phase=!first&&d.repeat?d.repeat:d,rule=phase.rewardRules,plan=a.rewardPlan,expected;
  check(!r.repeatOnly||!first,'invalid_continue_repeat_phase');
  check(plan&&[1,2,3].indexOf(plan.formatVersion)>=0&&Array.isArray(plan.dropRewards)&&Array.isArray(plan.completedStories)&&plan.cards&&plan.rankTable,'invalid_continue_ordinary_reward_plan');
  if(rule.policy){
   var outcome=rule.outcomes.filter(function(o){return plan.dropPolicy&&o.sourceRow===plan.dropPolicy.sourceRow;});
   check(plan.dropPolicy&&plan.dropPolicy.id===rule.policy&&outcome.length===1&&plan.firstClear===first&&plan.formatVersion===(rule.policy==='master-first-observed-same-quest-v1'?3:2),'invalid_continue_ordinary_reward_phase');expected=outcome[0].waveList;
  }else{check(plan.formatVersion===1&&!plan.dropPolicy,'invalid_continue_ordinary_reward_phase');expected=phase.native.waveList;}
  // Compare the selected, already-frozen outcome, never re-roll from the base
  // definition. Dynamic enemy keys and boxes belong to this battle's plan.
  check(waveIdentity(n.waveList)===waveIdentity(expected),'invalid_continue_ordinary_encounter');
 }
 function contractIdentity(profile,c,a,r){activityIdentity(profile,c,a,r);ordinaryIdentity(profile,c,a,r);}
 function restoreActive(profile,c){
  var a=profile.battleSession;if(!a||a.phase!=='LOTTERY'||!a.quest||!a.native||!a.nativeResponse)return false;
  var r=contract(c,a.quest.questBattleId);if(!r||(!r.activityContract&&!r.ordinaryContract))return false;
  if(r.repeatOnly&&a.native.battleType!=='QUEST')return false;
  contractIdentity(profile,c,a,r);
  recoveryAttempt(a);
  if(a.native.continuable===true&&a.nativeResponse.continuable===true)return false;
  check(a.native.continuable===false&&a.nativeResponse.continuable===false,r.ordinaryContract?'invalid_continue_ordinary_flags':'invalid_continue_activity_flags');
  // Compatible migration for a genuine pre-fix pending encounter: preserve its
  // party, randomized enemies/drop plan, id and any already committed ledger.
  if(a.continueLedger)ledger(a);
  a.native.continuable=true;a.nativeResponse.continuable=true;
  a.continueContractMigration=r.ordinaryContract?{version:1,policy:'ordinary-quest-continue-v1',battleId:a.id,questBattleId:r.questBattleId,sectionId:r.sectionId,questType:r.questType}:{version:1,policy:'installed-activity-continue-v1',battleId:a.id,questBattleId:r.questBattleId,eventId:r.eventId,questType:r.questType};
  return true;
 }
 function restore(saved,c){var p=historyReadCopy(saved.profile),changed=restoreActive(p,c);return {profile:p,changed:changed};}
 function prepare(native,c,id){
  // In the original engine QUEST's revive gate is the mode enum, not this
  // bool. Pair supported ordinary definitions with the existing payment and
  // settlement contract instead of pretending false suppresses the dialog.
  native.continuable=!!contract(c,id)&&native.battleType==='QUEST';
  return native;
 }
 function rule(c,a){
  if(!a||a.phase!=='LOTTERY'||!a.quest||!a.native||!a.nativeResponse)return null;
  var r=contract(c,a.quest.questBattleId);
  if(!r||a.native.continuable!==true||a.nativeResponse.continuable!==true||
    a.native.battleType!=='QUEST'||a.nativeResponse.battleType!=='QUEST')return null;
  check(a.id===a.record.id&&a.record.questBattleId===a.quest.questBattleId&&a.nativeResponse.webData.userQuestBattleResultList[0].id===a.id,'invalid_continue_session');
  return r;
 }
 function ledger(a){
  var l=a.continueLedger;
  if(!l)return {policy:POLICY,battleId:a.id,paidCount:0,quotedCount:null};
  check(l.policy===POLICY&&l.battleId===a.id&&integer(l.paidCount)&&
    (l.quotedCount===null||l.quotedCount===l.paidCount),'invalid_continue_ledger');
  return l;
 }
 function balanceBody(p,c,hydrate,all){
  var rows=all?p.state.userItemList:p.state.userItemList.filter(function(r){return r.itemId==='PRESENTED_MONEY'&&(!r.environmentId||r.environmentId==='COMMON');});
  var items=hydrate('userItemList',rows,c);
  items.forEach(function(r){if((r.itemId==='PRESENTED_MONEY'||r.itemId==='MONEY')&&r.item.itemType===undefined)r.item.itemType='MONEY';});
  return {resultCode:'success',userItemList:items};
 }
 function query(saved,c,hydrate){
  var p=clone(saved.profile),changed=restoreActive(p,c),a=p.battleSession,r=rule(c,a);
  if(r)contractIdentity(p,c,a,r);
  if(r){
   recoveryAttempt(a);
   var l=ledger(a);
   // The original dialog queries once each time it opens, before command2.
   // Repeated queries before payment share one quote. This is protocol state,
   // not a revive, balance change, reward or captured account progress.
   if(l.quotedCount!==l.paidCount){l.quotedCount=l.paidCount;a.continueLedger=l;changed=true;}
  }
  return {profile:p,changed:changed,body:balanceBody(p,c,hydrate,true)};
 }
 function charge(saved,c,hydrate){
  var p=clone(saved.profile),a=p.battleSession,r=rule(c,a);
  check(r,'continue_quest_contract_missing');
  contractIdentity(p,c,a,r);
  recoveryAttempt(a);
  var l=ledger(a);
  if(l.quotedCount===null){
   check(l.paidCount>0,'continue_confirmation_required');
   // A duplicate command2 without a new dialog query replays the receipt.
   // Return current balances, never a stale balance that could undo a spend.
   return {profile:p,changed:false,body:balanceBody(p,c,hydrate,false)};
  }
  check(l.paidCount<MAX,'continue_count_overflow');
  var owner=p.state.gameUser.userId,rows=p.state.userItemList.filter(function(x){return x.itemId===r.itemId&&(!x.environmentId||x.environmentId==='COMMON');});
  check(rows.length===1&&rows[0].userId===owner&&integer(rows[0].quantity),'invalid_continue_balance');
  // The nine observed debits use common free stones. Do not infer a paid- or
  // mixed-platform spending priority from those records.
  check(rows[0].quantity>=r.cost,'continue_free_stones_insufficient');
  rows[0].quantity-=r.cost;l.paidCount++;l.quotedCount=null;a.continueLedger=l;
  return {profile:p,changed:true,body:balanceBody(p,c,hydrate,false)};
 }
 function count(active){return active.continueLedger?ledger(active).paidCount:0;}
 function recoveryAttempt(a){
  var paid=count(a),r=a.recoveryAttempt;
  if(!r)return {version:1,battleId:a.id,epoch:0,paidBase:0};
  check(r.version===1&&r.battleId===a.id&&integer(r.epoch)&&r.epoch>0&&
    integer(r.paidBase)&&r.paidBase<=paid,'invalid_recovery_attempt');
  return r;
 }
 function recoveryEpoch(a){return recoveryAttempt(a).epoch;}
 function attemptCount(a){return count(a)-recoveryAttempt(a).paidBase;}
 function restartAttempt(a,expected){
  var r=recoveryAttempt(a),paid=count(a);
  // Old pending saves have no epoch. An omitted legacy request means epoch0,
  // never the newest epoch: delayed legacy retries must not reset paidBase.
  if(expected===undefined)expected=0;
  check(integer(expected),'invalid_recovery_epoch');
  if(r.epoch>0&&expected===r.epoch-1){
   // A replay after a new payment must not launch a zero-count engine with
   // the prior attempt's baseline. A fresh check obtains the current epoch.
   check(paid===r.paidBase,'stale_recovery_epoch');
   return false;
  }
  check(expected===r.epoch,'stale_recovery_epoch');
  check(r.epoch<MAX,'recovery_epoch_overflow');
  a.recoveryAttempt={version:1,battleId:a.id,epoch:r.epoch+1,paidBase:paid};
  // A quote is not a payment. Discard only an old native dialog's quote;
  // retain every paid count and balance, and require a new dialog to debit.
  if(a.continueLedger)a.continueLedger.quotedCount=null;
  return true;
 }
 return {prepare:prepare,restore:restore,restoreOwnedSession:restoreActive,query:query,charge:charge,count:count,recoveryEpoch:recoveryEpoch,attemptCount:attemptCount,restartAttempt:restartAttempt};
}));
