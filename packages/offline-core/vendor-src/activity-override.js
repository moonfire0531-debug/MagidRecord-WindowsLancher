/* SPDX-License-Identifier: GPL-3.0-only
 * Per-profile activity admission. Availability is a request-owned catalog view;
 * the archival clock, original catalog, progress and receipt identity stay intact.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./activity-timeline'),require('./arena-progress'),require('./content-clock'),require('./shop-selector'));
 else root.MagiaOfflineActivityOverride=factory(root.MagiaOfflineActivityTimeline,root.MagiaOfflineArenaProgress,root.MagiaOfflineContentClock,root.MagiaOfflineShopSelector);
}(this,function(timeline,arenaProgress,clock,shopSelector){
 'use strict';
 var BEGIN='2000/01/01 00:00:00',END='2099/12/31 23:59:59';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function shallow(x){var y={};Object.keys(x).forEach(function(k){y[k]=x[k];});return y;}
 function pending(p){return !!(p.battleSession||p.scene0Session||Object.keys(p.eventBranchState||{}).some(function(k){return p.eventBranchState[k].pending;}));}
 function category(id){if(id==='auto')return null;if(/^(arena:free|ranking:[1-9][0-9]*|arena-mission:[1-9][0-9]*)$/.test(id))return 'mirror';if(/^(group:(default|[1-9][0-9]*)|museum:[1-9][0-9]*|museum-history:[a-z0-9-]+|extermination:[1-9][0-9]*)$/.test(id))return 'special';return 'ordinary';}
   // Historical close/off meant clearing the manual override, not disabling a mode.
  function canonicalSelection(id){return id==='closed'||id==='off'?'auto':id;}
  function selection(p){
  var x=p.activityOverride,out={version:2,mirrorSelectionId:'arena:free',specialSelectionId:'group:default',ordinarySelectionId:'auto',shopSelectionId:'auto'};
  if(!x)return out;
     if(x.version===1&&typeof x.selectionId==='string'){
    if(x.selectionId==='closed'||x.selectionId==='off'){out.mirrorSelectionId='auto';out.specialSelectionId='auto';return out;}
   // Legacy v1 stored only one axis. Retain its explicit choice, but keep
   // both permanent defaults for auto and for the previously unstored axis.
   // Explicit v2 selections (including auto) are never rewritten.
   var axis=category(x.selectionId);if(axis==='mirror'||axis==='special')out[axis+'SelectionId']=x.selectionId;
   if(axis==='ordinary'&&pending(p))out.retainedLegacySelectionId=x.selectionId;
   return out;
  }
  if(x.version!==2||typeof x.mirrorSelectionId!=='string'||typeof x.specialSelectionId!=='string')throw Error('invalid_activity_override');
  out.mirrorSelectionId=canonicalSelection(x.mirrorSelectionId);out.specialSelectionId=canonicalSelection(x.specialSelectionId);
  // Only the new explicit field can disable ordinary events. Old close/off
  // continues to mean clearing a manual override, never an opt-out.
  if(x.ordinarySelectionId!==undefined){if(['auto','none'].indexOf(x.ordinarySelectionId)<0)throw Error('invalid_ordinary_activity_selection');out.ordinarySelectionId=x.ordinarySelectionId;}
  if(x.shopSelectionId!==undefined){if(typeof x.shopSelectionId!=='string'||!(/^(auto|shop:[1-9][0-9]*)$/.test(x.shopSelectionId)))throw Error('invalid_shop_selection');out.shopSelectionId=x.shopSelectionId;}
  if(x.retainedLegacySelectionId&&pending(p))out.retainedLegacySelectionId=x.retainedLegacySelectionId;
  return out;
 }
 var optionCatalog=null,optionIndex=null;
 function compile(c){
  if(c===optionCatalog)return optionIndex;
  var compiled=buildIndex(c,true);
  optionCatalog=c;optionIndex=compiled;return compiled;
 }
 function buildIndex(c,withShops){
  var axes={ordinary:[],mirror:[],special:[],shop:[]},byId={ordinary:{},mirror:{},special:{},shop:{}},hearts=c.groupBattleEvents||{};
  if(!Object.keys(hearts).length&&c.groupBattle){hearts={};hearts[String(c.groupBattle.event.regularEventId)]=c.groupBattle;}
  function add(axis,id,label,page,event,extra){var row={id:id,label:label,page:page||null,event:event||null};Object.keys(extra||{}).forEach(function(k){row[k]=extra[k];});axes[axis].push(row);byId[axis][id]=row;}
  ['ordinary','mirror','special'].forEach(function(axis){add(axis,'auto',axis==='ordinary'?'普通活动：跟随档案时间':'跟随档案时间');});
  add('ordinary','none','不激活任何普通活动');
  if(c.arena)add('mirror','arena:free','镜层（常驻）','ArenaTop',null,{mirrorGate:true});
  (c.localArenaRanking&&c.localArenaRanking.periods||[]).forEach(function(e){add('mirror','ranking:'+e.eventId,e.name||('镜界排名 '+e.eventId),'ArenaTop',e,{mirrorGate:true});});
  if(c.arenaMission)add('mirror','arena-mission:'+c.arenaMission.event.eventId,c.arenaMission.event.name,'EventArenaMissionTop',c.arenaMission.event,{mirrorGate:true});
  // Explicit available normal-heart default, not the standalone special2039.
  if(hearts['2034'])add('special','group:default','心魔战（常驻）','RegularEventGroupBattleTop',hearts['2034'].event,{resolvedSelectionId:'group:2034',heart:hearts['2034']});
  Object.keys(hearts).sort().forEach(function(k){var h=hearts[k];add('special','group:'+k,h.displayName||(Number(k)===2039?'心魔战特别篇 幸福的魔女':'心魔战 '+k),'RegularEventGroupBattleTop',h.event,{heart:h});});
  (c.museum&&c.museum.events||[]).forEach(function(e){add('special','museum:'+e.regularEventId,'战斗记忆博物馆 '+e.regularEventId,'RegularEventAccomplishTop',e);});
  Object.keys(c.museum&&c.museum.historicalPeriods||{}).forEach(function(k){var s=c.museum.historicalPeriods[k],e=c.museum.events.filter(function(x){return x.regularEventId===s.uiRegularEventId;})[0];add('special','museum-history:'+k,s.name,'RegularEventAccomplishTop',e,{museumPeriodKey:k});});
  (c.extermination&&c.extermination.events||[]).forEach(function(e){add('special','extermination:'+e.regularEventId,'歼灭战 '+e.regularEventId,'RegularEventExterminationTop',e);});
  if(withShops)shopSelector.choices(c).forEach(function(r){axes.shop.push(r);byId.shop[r.id]=r;});
  return {axes:axes,byId:byId};
 }
 function allowed(p,row){
  if(row.mirrorGate&&!arenaProgress.unlocked(p.state))return false;
  if(row.heart){var h=row.heart,e=h.event;
   if(h.entryAccess==='local-indexed-heart-no-main-clear-v1'&&((e.regularEventId===2036&&h.policy==='same-enemy-2036-local-v1')||(e.regularEventId===2039&&h.policy==='indexed-group-battle-2039-local-v1')))return true;
  }
  return !row.event||timeline.entryCriteria(p,row.event);
 }
 function choices(p,c,now){var compiled=compile(c),out={ordinary:[],mirror:[],special:[],shop:[]};
  ['ordinary','mirror','special','shop'].forEach(function(axis){out[axis]=compiled.axes[axis].map(function(row){if(axis==='shop')return shallow(row);var r={id:row.id,label:row.label,disabled:!allowed(p,row)};if(row.page)r.page=row.page;
   // Selection is a stored preference; runtime admission still uses disabled/allowed.
    r.selectable=!r.disabled||r.id==='arena:free'||r.id==='group:default';
    if(r.disabled)r.reason=row.mirrorGate?'请先通关主线剧情第1部第2章':'请先通关主线剧情第2部序章';
   if(row.resolvedSelectionId)r.resolvedSelectionId=row.resolvedSelectionId;if(row.museumPeriodKey)r.museumPeriodKey=row.museumPeriodKey;
   if(row.event){if(row.event.regularEventId)r.regularEventId=row.event.regularEventId;else r.eventId=row.event.eventId;}return r;});});return out;
 }
 function describe(p,c,now){var ids=selection(p),rows=choices(p,c,now),out={version:2,pending:pending(p)};
  ['ordinary','mirror','special','shop'].forEach(function(axis){var id=ids[axis+'SelectionId'],row=rows[axis].filter(function(r){return r.id===id;})[0];if(!row)throw Error('unknown_activity_override');
   out[axis]={selectionId:id,resolvedSelectionId:row.resolvedSelectionId||id,options:rows[axis]};});return out;
 }
 function edit(config,options,input,isPending){
  if(!input||typeof input!=='object'||['ordinary','mirror','special','shop'].indexOf(input.axis)<0||typeof input.selectionId!=='string')throw Error('invalid_activity_override_selection');
     input=shallow(input);if(input.axis==='mirror'||input.axis==='special')input.selectionId=canonicalSelection(input.selectionId);
   var row=options[input.axis].options.filter(function(r){return r.id===input.selectionId;})[0];if(!row)throw Error('unknown_activity_override');
  if(config[input.axis+'SelectionId']===input.selectionId)return {config:config,changed:false};
  if(isPending)throw Error('activity_override_pending_battle');if(row.disabled&&!row.selectable)throw Error('activity_override_entry_condition_not_met');
  var next=shallow(config);next[input.axis+'SelectionId']=input.selectionId;delete next.retainedLegacySelectionId;return {config:next,changed:true};
 }
 function set(saved,c,input,now){var before=selection(saved.profile),d=describe(saved.profile,c,now),tx=edit(before,d,input,pending(saved.profile)),p=saved.profile;
  if(tx.changed){p=shallow(p);p.activityOverride=tx.config;}return {profile:p,changed:tx.changed,body:describe(p,c,now)};
 }
 function period(e){var out=clone(e);out.cnOfflineForced=true;out.cnOfflineOriginalPeriod={startAt:e.startAt,endAt:e.endAt,closeAt:e.closeAt};out.startAt=BEGIN;out.endAt=END;out.closeAt=END;return out;}
 function scopeOne(c,p,now,path,params,id){
  if(id==='auto'||id==='arena:free')return c;
  var family=id.split(':')[0],number=Number(id.split(':')[1]),out=shallow(c),event;
  out.activityOverrideScope=shallow(c.activityOverrideScope||{});out.activityOverrideScope.selectionId=id;
  if(family==='group'){
   var hearts=c.groupBattleEvents||{},h=hearts[String(number)]||c.groupBattle;if(!h||h.event.regularEventId!==number)throw Error('unknown_forced_group');
   h=shallow(h);h.event=period(h.event);
   var g=h.event.regularEventGroupBattle;g.preliminaryRoundStartAt=BEGIN;g.preliminaryRoundEndAt=END;g.finalRoundStartAt=END;g.finalRoundEndAt=END;g.finalRoundSummarizedAt=END;
   out.groupBattleEvents=shallow(hearts);out.groupBattleEvents[String(number)]=h;out.groupBattle=h;out.activityOverrideScope.groupEventId=number;event=h.event;
   // A manually selected permanent heart and its own shop share one window.
   // Keep original item identity and lifetime stock; no other period is opened.
   if(c.shops){out.shops=shallow(c.shops);out.shops.shopList=c.shops.shopList.map(function(shop){
    if(shop.shopId!==event.shopId||shop.itemId!==event.regularEventGroupBattle.medalItemId)return shop;
    var forcedShop=period(shop);forcedShop.shopItemList=shop.shopItemList.map(function(offer){return period(offer);});return forcedShop;
   });}

  }else if(family==='daily-tower'){
   var towers=c.dailyTowerEvents||{},d=towers[String(number)]||(c.dailyTower&&c.dailyTower.event.eventId===number?c.dailyTower:null);
   if(!d||!d.routesEnabled)throw Error('unknown_forced_daily_tower');
   d=shallow(d);event=period(d.event);d.event=event;out.dailyTowerEvents=shallow(towers);out.dailyTowerEvents[String(number)]=d;
   out.dailyTower=d;out.activityOverrideScope.dailyTowerEventId=number;
   // Only the event window is forced. Original section gates, quest IDs,
   // progress, rewards and archival clock remain unchanged.
  }else if(family==='branch'){
   var branches=c.eventBranchEvents||{},branch=branches[String(number)];if(!branch||!branch.routesEnabled)throw Error('unknown_forced_branch');
   branch=shallow(branch);event=period(branch.event);branch.event=event;out.eventBranchEvents=shallow(branches);out.eventBranchEvents[String(number)]=branch;out.activityOverrideScope.branchEventId=number;
   // Original part/shop/currency identity; only this profile's selected branch window.
   if(c.shops){var branchShops={};branch.parts.forEach(function(part){if(part.shopId)branchShops[String(part.shopId)]=part.itemId;});out.shops=shallow(c.shops);out.shops.shopList=c.shops.shopList.map(function(shop){if(!branchShops[String(shop.shopId)]||branchShops[String(shop.shopId)]!==shop.itemId)return shop;var forced=period(shop);forced.shopItemList=shop.shopItemList.map(function(offer){return period(offer);});return forced;});}
  }else if(family==='training'){
   var training=c.eventTraining&&c.eventTraining.events[String(number)];if(!training||!training.routesEnabled)throw Error('unknown_forced_training');
   training=shallow(training);event=period(training.event);training.event=event;out.eventTraining=shallow(c.eventTraining);out.eventTraining.events=shallow(c.eventTraining.events);out.eventTraining.events[String(number)]=training;out.activityOverrideScope.trainingEventId=number;
  }else if(family==='museum'||family==='extermination'){
   var config=shallow(c[family]),found=config.events.filter(function(e){return e.regularEventId===number;});if(found.length!==1)throw Error('unknown_forced_regular_event');
   event=period(found[0]);config.events=config.events.map(function(e){return e.regularEventId===number?event:e;});out[family]=config;out.activityOverrideScope[family+'EventId']=number;
   if(family==='extermination')event.regularEventExtermination.difficultyList.forEach(function(d){d.openDate=BEGIN;});
   if(family==='museum'&&config.missions){
    config.missions=clone(config.missions);config.missions.groups=config.missions.groups.map(function(g){return g.regularEventId===number?period(g):g;});
    out.tables=shallow(c.tables);out.tables.challenge=shallow(c.tables.challenge);
    Object.keys(config.missions.challenges).forEach(function(k){var m=config.missions.challenges[k];if(config.missions.groups.some(function(g){return g.id===m.groupId&&g.regularEventId===number;})){m=period(m);config.missions.challenges[k]=m;out.tables.challenge[k]=m;}});
   }
  }else if(family==='ranking'){
   out.localArenaRanking=shallow(c.localArenaRanking);var foundRank=c.localArenaRanking.periods.filter(function(e){return e.eventId===number;});if(foundRank.length!==1)throw Error('unknown_forced_ranking');event=period(foundRank[0]);out.localArenaRanking.periods=c.localArenaRanking.periods.map(function(e){return e.eventId===number?event:e;});out.activityOverrideScope.rankingEventId=number;
  }else if(family==='arena-mission'){
   out.arenaMission=shallow(c.arenaMission);event=period(c.arenaMission.event);out.arenaMission.event=event;out.arenaMission.stages=c.arenaMission.stages.map(function(x){x=clone(x);if(x.openDate)x.openDate=BEGIN;return x;});
  }
  if(event)out.activityOverrideScope.event=event;
  if(event&&c.activityTimeline){
   out.activityTimeline=shallow(c.activityTimeline);var key=event.regularEventId?'regularEventList':'eventList',idKey=event.regularEventId?'regularEventId':'eventId';
   out.activityTimeline[key]=(c.activityTimeline[key]||[]).filter(function(e){return e[idKey]!==number;}).concat([event]);
  }
  return out;
 }

 function ordinaryNone(c){return !!(c.activityOverrideScope&&c.activityOverrideScope.ordinarySelectionId==='none');}
 function retainedRequest(p,path,params){
  if(p.battleSession&&(/^\/magica\/api\/quest\/native\//.test(path||'')||path==='/magica/api/quest/start'&&p.battleSession.quest&&Number(params&&params.questBattleId)===p.battleSession.quest.questBattleId))return true;
  return Object.keys(p.eventBranchState||{}).some(function(k){var x=p.eventBranchState[k];return x.pending&&(path==='/magica/api/event/branch/alternative/end'||path==='/magica/api/page/EventBranchTop')||path==='/magica/api/event/branch/alternative/end'&&x.lastAlternative&&JSON.stringify(x.lastAlternative.choice)===JSON.stringify(params&&params.alternativeIdList);});
 }
 function closeOrdinaryWindows(c,p,path,params){
  if(!ordinaryNone(c)||retainedRequest(p,path,params))return c;
  var out=shallow(c),memo=[],masked=[];
  function header(e){var r=shallow(e);r.startAt='1900/01/01 00:00:00';r.endAt='1900/01/02 00:00:00';r.closeAt='1900/01/03 00:00:00';return r;}
  function definition(d,key){if(!d)return d;var i=memo.indexOf(d);if(i>=0)return masked[i];var r=shallow(d);r[key]=header(d[key]);memo.push(d);masked.push(r);return r;}
  function registry(value,key){var r={};Object.keys(value||{}).forEach(function(id){r[id]=definition(value[id],key);});return r;}
  if(c.dailyTower)out.dailyTower=definition(c.dailyTower,'event');
  if(c.dailyTowerEvents)out.dailyTowerEvents=registry(c.dailyTowerEvents,'event');
  if(c.eventBranchEvents)out.eventBranchEvents=registry(c.eventBranchEvents,'event');
  ['eventTower','eventTraining'].forEach(function(k){if(c[k]){out[k]=shallow(c[k]);out[k].events=registry(c[k].events,'event');}});
  if(c.eventWitch)out.eventWitch=definition(c.eventWitch,'eventWitchMaster');
  if(c.eventWitchInstances)out.eventWitchInstances=registry(c.eventWitchInstances,'eventWitchMaster');
  if(c.walpurgis)out.walpurgis=definition(c.walpurgis,'event');
  return out;
 }
 function scope(c,p,now,path,params){
  var ids=selection(p);
  // Only the launcher and persisted selection checks need a full list of shop
  // choices. For these two auto-shop routes keep the event and admission
  // checks, but never publish a partial index in the shared launcher cache.
  var claim=c!==optionCatalog && ids.shopSelectionId==='auto' &&
    (path==='/magica/api/patrol/end'||path==='/magica/api/userPiece/compose');
  var compiled=claim?buildIndex(c,false):compile(c),out=c,mirrorEvent=null,specialEvent=null;
  ['mirror','special'].forEach(function(axis){var id=ids[axis+'SelectionId'],row=compiled.byId[axis][id];if(!row)throw Error('unknown_activity_override');
   if(id==='auto'||id==='closed'||!allowed(p,row))return;
   out=scopeOne(out,p,now,path,params,row.resolvedSelectionId||id);
   var event=out.activityOverrideScope&&out.activityOverrideScope.event;
   if(axis==='mirror')mirrorEvent=event||null;else specialEvent=event||null;
  });
  // A v1 ordinary-event selection is retired for browsing/new entry. An
  // already-admitted pending encounter alone retains its native finish view.
  if(ids.retainedLegacySelectionId&&pending(p)&&/^\/magica\/api\/quest\/native\//.test(path||''))out=scopeOne(out,p,now,path,params,ids.retainedLegacySelectionId);
  out=out===c?shallow(c):out;out.activityOverrideScope=shallow(out.activityOverrideScope||{});
  out.activityOverrideScope.ordinarySelectionId=ids.ordinarySelectionId;out.activityOverrideScope.mirrorSelectionId=ids.mirrorSelectionId;out.activityOverrideScope.specialSelectionId=ids.specialSelectionId;
  out.activityOverrideScope.mirrorEvent=mirrorEvent;out.activityOverrideScope.specialEvent=specialEvent;
  out.activityOverrideScope.archivalTime=clock.time(p,now);out.activityOverrideScope.mirrorEventIds=compiled.axes.mirror.filter(function(r){return r.event;}).map(function(r){return r.event.eventId;});
  // Original1220 is a mirror event in auto metadata, not a new forced-mode
  // choice. Its manual phase/economy policy remains separately unresolved.
  if(c.originalArenaRanking&&c.originalArenaRanking.routesEnabled&&out.activityOverrideScope.mirrorEventIds.indexOf(c.originalArenaRanking.event.eventId)<0)out.activityOverrideScope.mirrorEventIds.push(c.originalArenaRanking.event.eventId);
  out.activityOverrideScope.shopSelectionId=ids.shopSelectionId;
  out=shopSelector.scope(out,c,ids.shopSelectionId);
  return closeOrdinaryWindows(out,p,path,params);
 }
 function filterMetadata(models,c){
  var s=c.activityOverrideScope;if(!s)return models;
  var special=s.specialSelectionId,mirror=s.mirrorSelectionId,e=s.specialEvent||s.event;
  models.regularEventList=(models.regularEventList||[]).filter(function(r){
   if(special==='closed')return false;
   if(special==='auto')return timeline.visible(r,s.archivalTime);
   return !!e&&!!e.regularEventId&&r.regularEventId===e.regularEventId;
  });
  // Never discard ordinary story activities or gachas when choosing a special
  // mode. Only the mirror family's own event metadata belongs to mirror axis.
  models.eventList=(models.eventList||[]).filter(function(r){
   if((s.mirrorEventIds||[]).indexOf(r.eventId)<0)return s.ordinarySelectionId!=='none';
   if(mirror==='auto')return timeline.visible(r,s.archivalTime);
   return !!s.mirrorEvent&&r.eventId===s.mirrorEvent.eventId;
  });
  if(mirror==='closed'&&models.gameUser){
   // UI-only closure: MyPage and SideMenu share gameUser.closeFunctions.
   // Never alter chapter progress or the durable gameplay profile.
   models.gameUser=clone(models.gameUser);var closed=(models.gameUser.closeFunctions||'').split(',').filter(Boolean);
   if(closed.indexOf('ARENA')<0)closed.push('ARENA');models.gameUser.closeFunctions=closed.join(',');
  }
  return models;
 }
 function admit(p,c,path,params){
  var s=c.activityOverrideScope;if(!s)return;params=params||{};
  if(ordinaryNone(c)&&!retainedRequest(p,path,params)){
   var ordinaryPage=/^\/magica\/api\/page\/Event(DailyTowerTop|TowerTop|BranchTop|Training(Top|CharaSelect)|Witch(TopPage|Exchange(Anime)?Page)|WalpurgisRaidTop|AprilFoolTop)$/.test(path),ordinaryAction=/^\/magica\/api\/event\/(branch|training|witch|walpurgisRaid)\//.test(path);
   var quest=c.tables.questBattle[params.questBattleId],section=c.tables.section[params.sectionId]||quest&&c.tables.section[quest.sectionId],eid=quest&&quest.eventId||section&&section.eventId;
   // MAIN/SUB/Scene0/Pillar archive routes are not ordinary event admission.
   var ordinaryQuest=eid&&(s.mirrorEventIds||[]).indexOf(eid)<0&&section&&['MAIN','SUB','CHARA','COSTUME'].indexOf(section.questType)<0;
   if(ordinaryPage||ordinaryAction||ordinaryQuest&&/^\/magica\/api\/(quest\/start|page\/(SupportSelect|QuestBattleSelect))$/.test(path))throw Error('activity_override_ordinary_none');
  }
  var mirror=/^\/magica\/api\/(page\/(Arena(Top|FreeRank|Simulate)|EventArenaRankingTop|EventArenaMission(Top|Stage))|arena\/(start|reload)|event\/arenaMission\/(start|reload))$/.test(path),
   special=/^\/magica\/api\/(page\/(RegularEventGroupBattleTop|RegularEventAccomplishTop|RegularEventExtermination(Top|BattleSelect|BattleConfirm|Formation))|regularEvent\/(groupBattle\/(join|difficulty|battle\/(start|simulate\/start))|extermination\/(selectDifficulty|unconquered|battle\/start)|accomplish\/cure))$/.test(path);
  if(/^\/magica\/api\/(quest\/start|page\/(SupportSelect|QuestBattleSelect))$/.test(path)){
   ['museum','extermination'].forEach(function(f){var t=c[f]&&c[f].tables;if(t&&(t.questBattle&&t.questBattle[String(params.questBattleId)]||t.section&&t.section[String(params.sectionId)]))special=true;});
  }
  // Existing starts still reach the original exact-request/pending guard.
  // Native get/result/recovery and history are deliberately not new admission.
  var a=p.battleSession,retry=a&&(path==='/magica/api/arena/start'&&(a.kind==='ARENA'||a.kind==='LOCAL_ARENA_RANKING'||a.kind==='ORIGINAL_ARENA_RANKING')||path==='/magica/api/event/arenaMission/start'&&a.kind==='ARENA_MISSION'||/^\/magica\/api\/regularEvent\/groupBattle\/battle\/(simulate\/)?start$/.test(path)&&a.kind==='GROUP_BATTLE_EVENT'||path==='/magica/api/regularEvent/extermination/battle/start'&&a.exterminationEventId||path==='/magica/api/quest/start'&&a.museumEventId);
  if(!retry&&((mirror&&s.mirrorSelectionId==='closed')||(special&&s.specialSelectionId==='closed')))throw Error('activity_override_'+(mirror?'mirror':'special')+'_closed');
 }
 function register(saved,c,params,skipped,now){
  if(!c.museum||!c.museum.events.some(function(e){return e.startStoryId===params.adventureId;}))return null;
  var event=c.museum.events.filter(function(e){return e.startStoryId===params.adventureId&&clock.inPeriod(e,clock.time(saved.profile,now));})[0];if(!event)throw Error('museum_not_in_period');
  if(pending(saved.profile))throw Error('battle_or_story_in_progress');
  if(Object.keys(params).some(function(k){return ['adventureId','timeStamp'].indexOf(k)<0;}))throw Error('invalid_museum_story_parameter');
  var p=clone(saved.profile),s=p.state,rows=s.userQuestAdventureList||(s.userQuestAdventureList=[]),found=rows.filter(function(r){return r.adventureId===params.adventureId;});
  if(found.length>1||(found.length&&found[0].userId!==s.gameUser.userId))throw Error('foreign_museum_story');
  var r=found[0],changed=false;if(!r){r={userId:s.gameUser.userId,adventureId:params.adventureId,skipped:skipped,createdAt:new Date(now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')};rows.push(r);changed=true;}
  else if(skipped&&!r.skipped){r.skipped=true;changed=true;}
  return {profile:p,changed:changed,body:{resultCode:'success',userQuestAdventureList:[clone(r)]}};
 }
 // Tiny config sidecar. Hot reads/writes bind the unchanged committed profile
 // head and never materialize or serialize the gameplay profile. Normal game
 // requests still use Profiles' original full integrity validation.
 // A cold picker preference belongs to the host-owned physical slot, not
 // merely its shared template. It contains no generated account or timestamps.
 function slotBinding(b,id){
  if(!b||b.template!==id||typeof b.slotId!=='string'||!(/^(new|progress|full|s[0-9a-f]{11})$/.test(b.slotId))||typeof b.generation!=='string'||!(/^(legacy|g[0-9a-f]{16})$/.test(b.generation))||(b.generation==='legacy'&&b.slotId!==id))throw Error('invalid_activity_slot_binding');return b;
 }
 function configEqual(a,b){var keys=Object.keys(b);return !!a&&Object.keys(a).length===keys.length&&keys.every(function(k){return a[k]===b[k];});}
 function draftRecord(r,id,binding){
  if(!r||Object.keys(r).sort().join('|')!=='config|generation|profileId|revision|slotId|version'||r.version!==1||r.profileId!==id||!Number.isSafeInteger(r.revision)||r.revision<1||r.revision>=9007199254740991)throw Error('invalid_activity_draft');
  slotBinding({slotId:r.slotId,generation:r.generation,template:r.profileId},id);
  if(binding&&(binding.slotId!==r.slotId||binding.generation!==r.generation||binding.template!==id))throw Error('activity_draft_owner_mismatch');
  if(!r.config||r.config.version!==2||!configEqual(r.config,selection({activityOverride:r.config})))throw Error('invalid_activity_draft_config');return r;
 }
 function rawDraft(bridge,id){
  var ns='off3_activity_'+id+'_draft',names=JSON.parse(bridge.list());
  if(!Array.isArray(names))throw Error('invalid_namespace_list');
  if(names.some(function(n){return n!==ns&&(n.indexOf('off3_activity_'+id)===0||n.indexOf('off3_replay_'+id)===0||n.indexOf('off3_bak_'+id+'_')===0);} ))throw Error('offline_profile_orphan_config');
  var text=bridge.get(ns);if(text===null||text===undefined||text===''){if(names.indexOf(ns)>=0)throw Error('unreadable_namespace');return null;}return String(text);
 }
 function initialRevision(p,id){
  if(!Object.prototype.hasOwnProperty.call(p,'activityOverrideInitial'))return 0;
  var r=draftRecord(p.activityOverrideInitial,id);
  if(!p.activityOverride||!configEqual(p.activityOverride,r.config))throw Error('invalid_activity_initial_config');return r.revision;
 }
 function prepareInitial(bridge,store,c,id,seed,binding){
  if(store.load(id)!==null)throw Error('stale_profile');
  var text=rawDraft(bridge,id);if(text===null)return seed;
  var r=draftRecord(JSON.parse(text),id,slotBinding(binding,id)),options=describe(seed,c),config=selection(seed);
  ['ordinary','mirror','special','shop'].forEach(function(axis){config=edit(config,options,{axis:axis,selectionId:r.config[axis+'SelectionId']},false).config;});
  if(!configEqual(config,r.config))throw Error('invalid_activity_draft_config');
  // The first ordinary profile commit includes this exact draft and its CAS
  // baseline. Retain the draft file; no delete/second publication crash window.
  seed.activityOverride=clone(r.config);seed.activityOverrideInitial=clone(r);return seed;
 }
 function createControl(bridge,store,c,id,now,requireSelected,initialProfile,binding){
  if(!/^[a-z][a-z0-9_-]{0,11}$/.test(id))throw Error('invalid_profile_id');
  var load=store.load,cache=null,projectedOriginal=null,metrics={profileLoads:0,configWrites:0,draftWrites:0};
  function raw(ns){var v=bridge.get(ns);if(v===null||v===undefined||v===''){if(JSON.parse(bridge.list()).indexOf(ns)>=0)throw Error('unreadable_namespace');return null;}return String(v);}
  function small(ns){var s=raw(ns);return s===null?null:JSON.parse(s);}
  function guard(){if(requireSelected){var selected=small('off3_selected');if(!selected||selected.id!==id)throw Error('offline_profile_selection_changed');}}
  function wall(){return now===undefined?Date.now():now;}
  // The picker already decoded the selected bank. Keep only a scalar; do not
  // ask the maintenance planner to clone a large history just to display a hint.
  function retainedDetails(profile){
   var ledger=profile.ordinaryGacha;
   if(!ledger)return 0;
   if(ledger.pending||Object.keys(profile).some(function(k){return /Session$/.test(k)&&profile[k];}))return -1;
   var rows=ledger.receipts,n=0;
   if(!Array.isArray(rows))return -1;
   for(var i=0;i<rows.length;i++){
    if(!rows[i]||typeof rows[i]!=='object')return -1;
    if(rows[i].historyDetailsCleared!==true)n++;
   }
   return n;
  }
  function snapshot(){
   guard();var head=raw('off3_'+id+'_head');if(cache&&cache.head===head)return cache;
   var saved=load(id);metrics.profileLoads++;
   if(!saved){
    var empty=typeof initialProfile==='function'?initialProfile():{state:{gameUser:{userId:'uncreated'},user:{tutorialId:'TU000'},userSectionList:[]}};
    cache={head:head,exists:false,ns:'off3_activity_'+id+'_draft',base:selection(empty),baseRevision:0,description:describe(empty,c,wall()),pending:false,revision:0};return cache;
   }
   var p=saved.profile,epoch=p.localStorageEpoch||'',uid=p.state.gameUser.userId;
   if(typeof uid!=='string'||!uid||typeof epoch!=='string'||!/^[-a-zA-Z0-9_]*$/.test(epoch))throw Error('invalid_activity_owner');
   cache={head:head,exists:true,details:retainedDetails(p),uid:uid,epoch:epoch,ns:'off3_activity_'+id+(epoch?'_'+epoch:''),
    base:selection(p),baseRevision:initialRevision(p,id),description:describe(p,c,wall()),pending:pending(p),revision:saved.revision};return cache;
  }
  function persistedConfig(r,isPending){
   var x=r.config;if(!x||typeof x!=='object'||Array.isArray(x)||x.version!==2||typeof x.mirrorSelectionId!=='string'||typeof x.specialSelectionId!=='string')throw Error('invalid_activity_config');
   var value=selection({activityOverride:x,battleSession:isPending?{}:null}),index=compile(c).byId;
   ['ordinary','mirror','special','shop'].forEach(function(axis){if(!index[axis][value[axis+'SelectionId']])throw Error('unknown_activity_override');});return value;
  }
  function readConfig(s){
   if(!s.exists){
    if(load(id)!==null)throw Error('stale_activity_config'); // Recheck orphan banks even with a cached null head.
    var draftText=rawDraft(bridge,id);if(draftText===null)return {value:s.base,revision:0,raw:null};
    var draft=draftRecord(JSON.parse(draftText),id,slotBinding(binding,id)),value=persistedConfig(draft,false);
    return {value:value,revision:draft.revision,raw:draftText};
   }var text=raw(s.ns),r=text===null?null:JSON.parse(text);
   if(!r)return {value:s.base,revision:s.baseRevision,raw:null};
   if(r.version!==2||r.profileId!==id||r.userId!==s.uid||r.epoch!==s.epoch||!Number.isInteger(r.revision)||r.revision<=s.baseRevision)throw Error('invalid_activity_config_owner');
   var value=persistedConfig(r,s.pending);
   ['ordinary','mirror','special','shop'].forEach(function(axis){if(!s.description[axis].options.some(function(x){return x.id===value[axis+'SelectionId'];}))throw Error('unknown_activity_override');});
   return {value:value,revision:r.revision,raw:text};
  }
  function body(s,r){var d=clone(s.description);d.revision=r.revision;d.profileExists=s.exists;d.unclearedGachaDetails=s.exists?s.details:0;d.pending=s.pending;d.resultCode='success';
   ['ordinary','mirror','special','shop'].forEach(function(axis){var id=r.value[axis+'SelectionId'],row=d[axis].options.filter(function(x){return x.id===id;})[0];d[axis].selectionId=id;d[axis].resolvedSelectionId=row.resolvedSelectionId||id;});return d;}
  function request(action,input){try{var s=snapshot(),r=readConfig(s);
   if(action==='set'){
    if(!input||!Number.isInteger(input.expectedRevision)||input.expectedRevision!==r.revision)throw Error('stale_activity_config');
    var tx=edit(r.value,s.description,input,s.pending);if(tx.changed){
     if(!s.exists){
      if(typeof initialProfile!=='function')throw Error('offline_profile_not_found');guard();var owner=slotBinding(binding,id);
      if(raw('off3_'+id+'_head')!==s.head||load(id)!==null||rawDraft(bridge,id)!==r.raw)throw Error('stale_activity_config');
      if(r.revision>=9007199254740990)throw Error('activity_config_revision_limit');
      var draft={version:1,profileId:id,slotId:owner.slotId,generation:owner.generation,revision:r.revision+1,config:tx.config},draftText=JSON.stringify(draft);
      if(draftText.length>4096)throw Error('activity_config_size_limit');
      if(bridge.set(s.ns,draftText)!==true)throw Error('persistence_failed');metrics.draftWrites++;
      if(raw(s.ns)!==draftText)throw Error('activity_config_readback_failed');
      r={value:tx.config,revision:draft.revision,raw:draftText};var prepared=body(s,r);prepared.draftSaved=true;return {status:200,body:prepared};
     }guard();
     if(raw('off3_'+id+'_head')!==s.head||raw(s.ns)!==r.raw)throw Error('stale_activity_config');
     var next={version:2,profileId:id,userId:s.uid,epoch:s.epoch,revision:r.revision+1,config:tx.config},text=JSON.stringify(next);
     if(text.length>4096)throw Error('activity_config_size_limit');
     if(bridge.set(s.ns,text)!==true)throw Error('persistence_failed');metrics.configWrites++;
     if(raw(s.ns)!==text)throw Error('activity_config_readback_failed');r={value:tx.config,revision:next.revision,raw:text};
    }
   }return {status:200,body:body(s,r)};
  }catch(e){cache=null;return {status:409,body:{resultCode:'error',errorCode:e.message}};}}
  function dispatch(method,url,input){var p=String(url).replace(/^https?:\/\/[^/]+/,'').split('?')[0],m=/^\/magica\/api\/offline\/activityOverride\/(get|set)$/.exec(p);if(!m)return null;
   var action=m[1];if((action==='set'&&String(method).toUpperCase()!=='POST')||(action==='get'&&!/^(GET|POST)$/i.test(method)))return {status:405,body:{resultCode:'error',errorCode:'invalid_activity_override_method'}};
   try{input=typeof input==='string'?JSON.parse(input):input||{};if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(function(k){return (action==='set'?['axis','selectionId','expectedRevision','timeStamp']:['timeStamp']).indexOf(k)<0;}))throw Error('invalid_activity_override_input');}
   catch(e){return {status:400,body:{resultCode:'error',errorCode:'invalid_activity_override_input'}};}return request(action,input);
  }
  function rememberOriginal(p){projectedOriginal={epoch:p.localStorageEpoch||'',present:Object.prototype.hasOwnProperty.call(p,'activityOverride'),value:p.activityOverride===undefined?undefined:clone(p.activityOverride)};}
  function persist(profile){
   if(!projectedOriginal||projectedOriginal.epoch!==(profile.localStorageEpoch||'')){var durable=load(id);if(!durable)throw Error('offline_profile_not_found');rememberOriginal(durable.profile);}
   var out=shallow(profile);if(projectedOriginal.present)out.activityOverride=projectedOriginal.value===undefined?undefined:clone(projectedOriginal.value);else delete out.activityOverride;
   return out;
  }
  function apply(saved){if(!saved)return saved;rememberOriginal(saved.profile);

   var p=saved.profile,epoch=p.localStorageEpoch||'',ns='off3_activity_'+id+(epoch?'_'+epoch:''),r=small(ns);
   var baseRevision=initialRevision(p,id);
   if(r){if(r.version!==2||r.profileId!==id||r.userId!==p.state.gameUser.userId||r.epoch!==epoch||!Number.isInteger(r.revision)||r.revision<=baseRevision)throw Error('invalid_activity_config_owner');p.activityOverride=persistedConfig(r,pending(p));}
   else p.activityOverride=selection(p);return saved;
  }
  return {request:request,dispatch:dispatch,apply:apply,persist:persist,metrics:metrics};
 }
 return {prepareInitial:prepareInitial,createControl:createControl,compile:compile,choices:choices,filterMetadata:filterMetadata,admit:admit,register:register,selection:selection,pending:pending,describe:describe,set:set,scope:scope};
}));
