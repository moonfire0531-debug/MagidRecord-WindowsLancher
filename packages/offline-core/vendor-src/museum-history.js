/* SPDX-License-Identifier: GPL-3.0-only
 * Canonical-key Museum history. 2037 is an existing UI/native skin, not a
 * claim that the missing historical regularEvent master had that identity.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'),require('./activity-timeline'),require('./settlement'));
 else root.MagiaOfflineMuseumHistory=factory(root.MagiaOfflineContentClock,root.MagiaOfflineActivityTimeline,root.MagiaOfflineSettlement);
}(this,function(clock,timeline,settlement){
 'use strict';
 var OWN=Object.prototype.hasOwnProperty;
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function shallow(x){var y={};Object.keys(x||{}).forEach(function(k){y[k]=x[k];});return y;}
 function check(v,e){if(!v)throw Error(e);}
 function whole(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0;}
 function specs(c){return c.museum&&c.museum.historicalPeriods||{};}
 function owner(p){return p.state.gameUser.userId;}
 function rows(p,key,ids,idKey){return (p.state[key]||[]).filter(function(r){return ids.indexOf(r[idKey])>=0;});}
 function validateRows(rs,ids,key,p){
  check(Array.isArray(rs)&&rs.length===ids.length,'invalid_museum_history_progress_count');var seen={};
  rs.forEach(function(r){check(r&&r.userId===owner(p)&&ids.indexOf(r[key])>=0&&!seen[r[key]],'invalid_museum_history_progress_identity');seen[r[key]]=true;
   check(typeof r.cleared==='boolean','invalid_museum_history_clear');
   if(key==='questBattleId'){check(typeof r.rewardDone==='boolean'&&whole(r.clearCount)&&whole(r.maxDamage),'invalid_museum_history_progress');
    for(var i=1;i<=3;i++)check(['NONE','CLEARED','FAILED'].indexOf(r['missionStatus'+i])>=0,'invalid_museum_history_mission');}
   else check(typeof r.canPlay==='boolean','invalid_museum_history_section');
  });
 }
 function validate(p,c){
  var h=p.museumHistory;if(!h)return;
  check(h.version===1&&h.userId===owner(p)&&h.periods&&typeof h.periods==='object'&&!Array.isArray(h.periods),'invalid_museum_history');
  if(h.legacy2037EnemyCarry){var l=h.legacy2037EnemyCarry,src=c.museum.historyOriginal||c.museum;check(l.version===1&&l.userId===owner(p)&&l.regularEventId===2037&&!l.museumPeriodKey&&src.encounters[l.questBattleId]&&Array.isArray(l.rows),'invalid_museum_history_legacy');}
  Object.keys(h.periods).forEach(function(key){var x=h.periods[key],s=specs(c)[key];
   check(s&&x&&x.version===1&&x.key===key&&x.userId===owner(p),'invalid_museum_history_period');
   validateRows(x.questProgress,s.questIds,'questBattleId',p);validateRows(x.sectionProgress,s.sectionIds,'sectionId',p);
   check(whole(x.reachingAccomplish)&&x.reachingAccomplish<=s.maxFloor,'invalid_museum_history_reaching');
   var carry=x.carry;check(carry&&carry.userId===owner(p)&&carry.regularEventId===s.uiRegularEventId&&carry.museumPeriodKey===key&&Array.isArray(carry.chara),'invalid_museum_history_carry');
   var seen={};carry.chara.forEach(function(r){check(r.userId===owner(p)&&r.regularEventId===s.uiRegularEventId&&whole(r.charaId)&&!seen[r.charaId]&&whole(r.damage)&&whole(r.mp)&&typeof r.isRetired==='boolean','invalid_museum_history_chara');seen[r.charaId]=true;});
   Object.keys(carry.enemyCarry||{}).forEach(function(id){var e=carry.enemyCarry[id];check(s.questIds.indexOf(Number(id))>=0&&e.museumPeriodKey===key,'invalid_museum_history_enemy_period');});
  });
 }
 function chosen(p,c,now,path,params){
  var list=specs(c),active=p.battleSession;
  if(active&&active.museumEventId)return active.museumPeriodKey?list[active.museumPeriodKey]||invalid():null;
  if(path==='/magica/api/quest/native/result/send'||path==='/magica/api/quest/native/get'){
   var prior=(p.battleReceipts||[]).filter(function(r){return r.id===(params||{}).userQuestBattleResultId;});
   if(prior.length&&prior[0].museumEventId)return prior[0].museumPeriodKey?list[prior[0].museumPeriodKey]||invalid():null;
  }
  var selection=p.activityOverride&&(p.activityOverride.version===2?p.activityOverride.specialSelectionId:p.activityOverride.selectionId)||'auto';
  if(selection.indexOf('museum-history:')===0){var spec=list[selection.slice(15)];check(spec,'unknown_museum_history');return spec;}
  if(selection!=='auto')return null;
  var found=Object.keys(list).map(function(k){return list[k];}).filter(function(s){return clock.inPeriod(s,clock.time(p,now));});
  check(found.length<2,'overlapping_museum_history');return found[0]||null;
 }
 function invalid(){throw Error('unknown_museum_history_pending');}
 function admitted(p,c,s){var e=(c.museum.events||[]).filter(function(e){return e.regularEventId===s.uiRegularEventId;})[0];check(e,'missing_museum_history_skin');return timeline.entryCriteria(p,e);}
 function scope(c,p,now,path,params){
  if(!Object.keys(specs(c)).length)return c;validate(p,c);
  var s=chosen(p,c,now,path,params);if(!s&&!p.museumHistory)return c;
  if(s&&!admitted(p,c,s)){if(/RegularEventAccomplishTop|accomplish\/cure/.test(path||'')||path==='/magica/api/quest/start'&&c.museum.tables.questBattle[String((params||{}).questBattleId)])throw Error('museum_history_entry_condition_not_met');return c;}
  var out=shallow(c),m=shallow(c.museum);out.museum=m;
  if(s){
   m.historyOriginal=c.museum;if(path==='/magica/api/quest/native/get'||path==='/magica/api/quest/native/resume/check')m.frozenGetProjection=true;
   var base=m.events.filter(function(e){return e.regularEventId===s.uiRegularEventId;})[0],e=clone(base);e.name=s.name;e.shortName=s.name;e.museumPeriodKey=s.key;e.cnOfflineMuseumStageCount=s.maxFloor;
   e.startAt=s.startAt;e.endAt=s.endAt;e.closeAt=s.closeAt;
   var forced=(p.activityOverride&&(p.activityOverride.version===2?p.activityOverride.specialSelectionId:p.activityOverride.selectionId))==='museum-history:'+s.key;
   if(forced||p.battleSession&&p.battleSession.museumPeriodKey===s.key||/^\/magica\/api\/quest\/native\//.test(path||'')){e.cnOfflineOriginalPeriod={startAt:e.startAt,endAt:e.endAt,closeAt:e.closeAt};e.startAt='2000/01/01 00:00:00';e.endAt=e.closeAt='2099/12/31 23:59:59';if(forced)e.cnOfflineForced=true;}
   m.events=[e];m.historicalPeriod=s;m.tables=shallow(m.tables);m.tables.questBattle={};m.tables.section={};m.previews={};m.encounters={};
   s.sectionIds.forEach(function(id){m.tables.section[id]=c.museum.tables.section[id];});
   s.questIds.forEach(function(id){m.tables.questBattle[id]=c.museum.tables.questBattle[id];m.previews[id]=c.museum.previews[id];m.encounters[id]=c.museum.encounters[id];});
   // The 2024 limited missions have no 2023 source binding. Do not shift them.
   m.missions={policy:'indexed-museum-missions-v1',groups:[],challenges:{}};
   if(c.activityTimeline){out.activityTimeline=shallow(c.activityTimeline);out.activityTimeline.regularEventList=(c.activityTimeline.regularEventList||[]).filter(function(x){return x.regularEventId!==s.uiRegularEventId;}).concat([e]);}
   if(forced){out.activityOverrideScope=shallow(c.activityOverrideScope||{});out.activityOverrideScope.selectionId='museum-history:'+s.key;out.activityOverrideScope.event=e;out.activityOverrideScope.specialEvent=e;out.activityOverrideScope.museumPeriodKey=s.key;}
  }
  // Same original quest IDs have one first-clear entitlement across era views.
  // Preserve each period's progression rather than setting another era cleared.
  var claims={};function remember(rs){rs.forEach(function(r){if(!r.cleared&&!r.rewardDone)return;var x=claims[r.questBattleId]||(claims[r.questBattleId]={});if(r.cleared)x.first=true;if(r.rewardDone)x.mission=true;});}
  remember(p.state.userQuestBattleList||[]);if(p.museumHistory)Object.keys(p.museumHistory.periods).forEach(function(k){remember(p.museumHistory.periods[k].questProgress);});m.claimedQuestRewards=claims;return out;
 }
 function seed(p,c){var s=c.museum.historicalPeriod,h=p.museumHistory;if(h&&h.periods[s.key])return clone(h.periods[s.key]);
  var x={version:1,key:s.key,userId:owner(p),questProgress:[],sectionProgress:[],reachingAccomplish:0,
   migration:'owned-same-quest-clears-only-v1',carry:{userId:owner(p),regularEventId:s.uiRegularEventId,museumPeriodKey:s.key,deckType:81,chara:[]}};
  ['section','questBattle'].forEach(function(type){var ids=type==='section'?s.sectionIds:s.questIds,key=type+'Id',target=type==='section'?x.sectionProgress:x.questProgress,list='user'+type[0].toUpperCase()+type.slice(1)+'List';
   ids.forEach(function(id){var found=(p.state[list]||[]).filter(function(r){return r[key]===id;});check(found.length<=1&&(!found.length||found[0].userId===owner(p)),'invalid_museum_history_seed_owner');
    var r=found.length?clone(found[0]):{userId:owner(p),createdAt:p.state.gameUser.createdAt,cleared:false};r[key]=id;
    if(type==='section'){if(r.canPlay===undefined)r.canPlay=true;}else{if(r.rewardDone===undefined)r.rewardDone=false;if(r.clearCount===undefined)r.clearCount=0;if(r.maxDamage===undefined)r.maxDamage=0;for(var i=1;i<=3;i++)if(r['missionStatus'+i]===undefined)r['missionStatus'+i]='NONE';if(r.cleared)x.reachingAccomplish=Math.max(x.reachingAccomplish,Number(c.museum.tables.questBattle[id].parameterMap.FLOOR));}
    target.push(r);
   });
  });return x;
 }
 function retainedGet(p,c){var a=p.battleSession,s=c.museum&&c.museum.historicalPeriod;
  return !!(s&&a&&a.museumPeriodKey===s.key&&a.museumEventId===s.uiRegularEventId&&a.phase==='LOTTERY'&&a.nativeResponse&&a.nativeResponse.battleType==='NO_CONTINUE'&&a.native&&a.native.battleType==='NO_CONTINUE'&&p.museumHistory&&p.museumHistory.periods[s.key]);
 }
 function work(p,c,read){validate(p,c);var x=seed(p,c),s=c.museum.historicalPeriod,w=read?shallow(p):clone(p);
  // A frozen-native read owns only the overlay. Both row sets from seed are fresh.
  if(read){w.state=shallow(p.state);w.state.gameUser=shallow(p.state.gameUser);w.state.userDeckList=(p.state.userDeckList||[]).slice();w.museumEvents=shallow(p.museumEvents);}
  w.museumEvents=w.museumEvents||{};w.museumEvents[s.uiRegularEventId]=clone(x.carry);
  ['section','questBattle'].forEach(function(t){var key='user'+t[0].toUpperCase()+t.slice(1)+'List',ids=t==='section'?s.sectionIds:s.questIds,rs=t==='section'?x.sectionProgress:x.questProgress;
   w.state[key]=(w.state[key]||[]).filter(function(r){return ids.indexOf(r[t+'Id'])<0;}).concat(read?rs:clone(rs));
  });w.state.gameUser.reachingAccomplish=x.reachingAccomplish;return w;
 }
 function restore(p,original,key){if(OWN.call(original,key))p[key]=clone(original[key]);else delete p[key];}
 function commit(tx,original,c){if(!tx.changed)return {profile:original,body:tx.body,changed:false};var p=tx.profile,s=c.museum.historicalPeriod,carry=p.museumEvents[s.uiRegularEventId];carry.museumPeriodKey=s.key;
  Object.keys(carry.enemyCarry||{}).forEach(function(k){carry.enemyCarry[k].museumPeriodKey=s.key;});
  p.museumHistory=p.museumHistory||{version:1,userId:owner(p),periods:{}};
  p.museumHistory.periods[s.key]={version:1,key:s.key,userId:owner(p),migration:'owned-same-quest-clears-only-v1',
   questProgress:clone(rows(p,'userQuestBattleList',s.questIds,'questBattleId')),sectionProgress:clone(rows(p,'userSectionList',s.sectionIds,'sectionId')),reachingAccomplish:p.state.gameUser.reachingAccomplish,carry:clone(carry)};
  restore(p.state,original.state,'userQuestBattleList');restore(p.state,original.state,'userSectionList');restore(p.state.gameUser,original.state.gameUser,'reachingAccomplish');restore(p,original,'museumEvents');
  if(p.battleSession&&p.battleSession.museumEventId)p.battleSession.museumPeriodKey=s.key;
  var receipt=(p.battleReceipts||[]).filter(function(r){return r.id===(original.battleSession||{}).id;})[0];
  if(receipt){receipt.museumPeriodKey=s.key;receipt.response=settlement.cacheResponse(tx.body);}
  validate(p,c);return tx;
 }
 function wrap(core){var out=shallow(core);delete out.captureLegacy;out.scope=scope;
  out.handlesQuest=function(c,qid){return core.handlesQuest(c,qid)||!!(c.museum&&c.museum.historicalPeriod&&c.museum.historyOriginal.tables.questBattle[String(qid)]);};
  out.project=function(p,c,now,ownedOverlay){if(!c.museum||!c.museum.historicalPeriod)return core.project(p,c,now,ownedOverlay===true);var read=c.museum.frozenGetProjection===true&&retainedGet(p,c);
   var w=core.project(work(p,c,read),c,now,read),r=read?shallow(p):clone(p);if(read)r.state=shallow(p.state);r.state.userDeckList=w.state.userDeckList;return r;};
  out.page=function(p,c,now){if(!c.museum||!c.museum.historicalPeriod)return core.page(p,c,now);var w=core.project(work(p,c),c,now),b=core.page(w,c,now),s=c.museum.historicalPeriod;
   b.userSectionList=rows(w,'userSectionList',s.sectionIds,'sectionId');b.userQuestBattleList=rows(w,'userQuestBattleList',s.questIds,'questBattleId');b.gameUser=clone(w.state.gameUser);return b;};
  ['start','get','result','cure'].forEach(function(method){out[method]=function(saved,c,params,now,id){
   if(!c.museum||!c.museum.historicalPeriod)return core[method](saved,c,params,now,id);
   var original=saved.profile;if(method==='result'&&(original.battleReceipts||[]).some(function(r){return r.id===params.userQuestBattleResultId;}))return core.result(saved,c,params,now);
   if(method==='start')check(c.museum.historicalPeriod.questIds.indexOf(params.questBattleId)>=0,'museum_history_floor_cap');
   var ss=shallow(saved);
   if(method==='get'&&retainedGet(original,c)){
    ss.profile=work(original,c,true);
    var replay=core.get(ss,c,params,now);if(!replay.changed)return {profile:original,body:replay.body,changed:false};
    // A future migration that changes the session must follow the original complete transaction.
   }
   ss.profile=work(original,c);
   // Preserve an old unpersisted2037 enemy receipt before historical receipts
   // can evict it. This narrow sidecar never rewrites the existing2037 state.
   var legacy=null;if(!original.museumHistory){var priorCatalog=shallow(c);priorCatalog.museum=c.museum.historyOriginal;legacy=core.captureLegacy(original,priorCatalog);}
   var tx=commit(core[method](ss,c,params,now,id),original,c);if(tx.changed&&legacy)tx.profile.museumHistory.legacy2037EnemyCarry=legacy;return tx;
  };});return out;
 }
 return {wrap:wrap,scope:scope};
}));
