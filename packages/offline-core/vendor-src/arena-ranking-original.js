/* SPDX-License-Identifier: GPL-3.0-only
 * Original ranking transactions. Frozen source opponents, score and rewards;
 * local pool rotation is not a reconstruction of worldwide matchmaking.
 * Each returned profile is committed by the caller's revision-checked store.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./arena-progress'),require('./arena-ranking-original-native'),require('./arena-ranking-original-rules'),require('./settlement'),require('./content-clock'),require('./native-display-aliases'));
 else root.MagiaOfflineOriginalArenaRanking=factory(root.MagiaOfflineArenaProgress,root.MagiaOfflineOriginalRankingNative,root.MagiaOfflineOriginalArenaRankingRules,root.MagiaOfflineSettlement,root.MagiaOfflineContentClock,root.MagiaNativeDisplayAliases);
}(this,function(progress,native,rules,settlement,clock,displayAliases){
 'use strict';
 var KIND='ORIGINAL_ARENA_RANKING';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function nat(x){if(typeof x!=='number'||!isFinite(x)||Math.floor(x)!==x||x<0||x>9007199254740991)throw Error('invalid_original_ranking_number');return x;}
 function config(c){var d=c.originalArenaRanking;if(!d||d.policy!=='original-jp-2024-arena-ranking-v1'||!d.sourceOpponents||d.sourceOpponents.policy!=='source-bound-original1220-opponents-v1'||d.event.eventId!==1220||d.eventArenaRanking.eventId!==1220)throw Error('original_ranking_catalog_not_ready');return d;}
 function enabled(c){return !!(c.originalArenaRanking&&c.originalArenaRanking.routesEnabled===true);}
 function byId(c,id){var d=config(c);if(id!==d.event.eventId)throw Error('unknown_original_ranking_event');return d;}
 function active(p,c,now){
  if(!enabled(c))return null;var d=config(c),o=c.activityOverrideScope||{},at=clock.time(p,now),selection=o.mirrorSelectionId;
  if(selection&&selection!=='auto'&&selection!=='ranking:'+d.event.eventId)return null;
  if(o.rankingEventId&&o.rankingEventId!==d.event.eventId)return null;
  return at>=clock.parse(d.event.startAt)&&at<=clock.parse(d.event.closeAt||d.event.endAt)?d.event:null;
 }
 function current(p,c,now){var e=active(p,c,now);if(!e)throw Error('original_ranking_not_in_period');return byId(c,e.eventId);}
 function read(p,e){
  var a=p.originalArenaRanking,uid=p.state.gameUser.userId;
  if(a&&(a.formatVersion!==1||a.userId!==uid||!a.periods))throw Error('foreign_original_ranking_state');
  var r=a&&a.periods[String(e.eventId)];if(r&&(r.userId!==uid||r.eventId!==e.eventId||!r.days||!Array.isArray(r.receipts)))throw Error('foreign_original_ranking_period');
  return r||{userId:uid,eventId:e.eventId,point:0,completed:0,days:{},receipts:[]};
 }
 function put(p,e,r){if(!p.originalArenaRanking)p.originalArenaRanking={formatVersion:1,userId:p.state.gameUser.userId,periods:{}};p.originalArenaRanking.periods[String(e.eventId)]=r;}
 function day(r,q){var d=r.days[q.key];if(!d)return {battles:0,reloads:0,recovered:0};nat(d.battles);nat(d.reloads);nat(d.recovered);return d;}
 function remaining(r,q){var d=day(r,q),b=q.battleLimit-d.battles,re=q.reloadLimit+3*d.recovered-d.reloads;nat(b);nat(re);return {battles:b,reloads:re};}
 function projectionQuota(m,at){var ph=rules.phase(m,at);if(ph==='counting')at=clock.parse(m.preliminaryRoundEndAt)-1;else if(ph==='isOver')at=clock.parse(m.finalRoundEndAt)-1;return rules.quota(m,at);}
 function projected(p,c,e,now,accepted){
  var d=byId(c,e.eventId),m=accepted?accepted.master:d.eventArenaRanking,at=accepted?accepted.contentStartedAt:clock.time(p,now),q=accepted?accepted.quota:projectionQuota(m,at),r=read(p,e),left=remaining(r,q),a=progress.project(p.state,c,now),g=clone(p.state.gameUser),ph=accepted?q.phase:rules.phase(m,at),master=clone(m);
  g.rankingArenaPoint=nat(r.point);g.remainBattleCountOfRanking=left.battles;g.remainReloadCountOfRanking=left.reloads;
  a.currentEventArenaRankingId=e.eventId;a.rankingArenaPoint=nat(r.point);a.currentRankingTotalBattleCount=nat(r.completed);
  // E is the observed initial class. Global qualification/final class awards
  // remain a separate source-recovery task, never imported from another year.
  a.currentRankingClassType=r.classType||'E';delete a.previousRankingClassType;
  master.tarm=ph;master.tarmEnd=clock.parse(ph==='prelim'?m.preliminaryRoundEndAt:ph==='counting'?m.finalRoundStartAt:m.finalRoundEndAt);
  return {resultCode:'success',currentTime:clock.format(at),eventList:[clone(e)],eventArenaRanking:master,gameUser:g,userArenaBattle:a};
 }
 function guard(p,c,now){if(!progress.canEnter(p.state,c,now))throw Error('arena_battle_locked');if(p.scene0Session)throw Error('battle_in_progress');}
 function template(d,id){var rows=d.sourceOpponents.opponents.filter(function(x){return x.id===id;});if(rows.length!==1)throw Error('unknown_original_ranking_opponent');return rows[0];}
 function matchBody(p,c,d,r,now,accepted){
  var b=projected(p,c,d.event,now,accepted),m=r.match;if(!m)throw Error('original_ranking_match_missing');
  var out={userId:p.state.gameUser.userId,arenaBattleType:'RANKING',userRatingPoint:native.rating(p.state,c,b.currentTime),matchedAt:clock.format(m.contentCreatedAt),expiredAt:clock.format(m.contentExpiresAt),enable:true,isNew:false,opponentUserIdList:[]};
  m.selections.forEach(function(id,i){var op=native.opponent(d.sourceOpponents.tables,template(d,id),b.currentTime);out['opponentUserId'+(i+1)]=op.userId;out['opponentUserArenaBattleInfo'+(i+1)]=op;out.opponentUserIdList.push(op.userId);});
  b.userArenaBattleMatch=out;return b;
 }
 function mutationKey(params){return params.timeStamp===undefined?null:settlement.requestKey(params)+'@'+String(params.timeStamp);}
 function matching(saved,c,params,now,renew){
  var p=clone(saved.profile),d=current(p,c,now),r=read(p,d.event);guard(p,c,now);
  if(p.battleSession)throw Error('battle_in_progress');
  var at=clock.time(p,now),q=rules.quota(d.eventArenaRanking,at),left=remaining(r,q),old=r.match,key=mutationKey(params),dd=clone(day(r,q));
  if(renew){
   Object.keys(params).forEach(function(k){if(['arenaBattleType','timeStamp'].indexOf(k)<0)throw Error('unsupported_original_ranking_reload_field');});
   if(params.arenaBattleType!=='RANKING')throw Error('unsupported_original_ranking_battle_type');
   if(key&&r.lastReload&&r.lastReload.key===key){if(r.lastReload.quotaKey!==q.key)throw Error('original_ranking_reload_retry_period_changed');return {profile:p,changed:false,body:clone(r.lastReload.body)};}
   if(left.reloads===0)throw Error('original_ranking_reload_limit');dd.reloads=nat(dd.reloads+1);r.days[q.key]=dd;
  }else if(old&&old.quotaKey===q.key&&now>=old.createdAt&&now<old.expiresAt&&at>=old.contentCreatedAt&&at<old.contentExpiresAt)return {profile:p,changed:false,body:matchBody(p,c,d,r,now)};
  var pool=d.sourceOpponents.opponents.filter(function(x){return x.phase===q.phase;}).slice().sort(function(a,b){return a.id<b.id?-1:1;});
  if(pool.length<3)throw Error('original_ranking_phase_pool_incomplete');
  var rotation=nat(r.nextRotation||0),picks=[];for(var i=0;i<3;i++)picks.push(pool[(rotation*3+i)%pool.length].id);r.nextRotation=nat(rotation+1);
  r.match={createdAt:now,expiresAt:now+900000,contentCreatedAt:at,contentExpiresAt:Math.min(at+900000,clock.parse(q.endAt)),quotaKey:q.key,rotation:rotation,selections:picks};
  put(p,d.event,r);var b=matchBody(p,c,d,r,now);if(renew&&key)r.lastReload={key:key,quotaKey:q.key,body:clone(b)};
  return {profile:p,changed:true,body:b};
 }
 function publicQuest(q,c){var out=clone(q);out.formationSheet=clone(c.tables.formationSheet[String(q.formationSheetId)]);return out;}
 function accepted(p,a){if(!a||a.kind!==KIND||a.userId!==p.state.gameUser.userId||a.record.userId!==p.state.gameUser.userId||a.arenaRecord.userId!==p.state.gameUser.userId)throw Error('foreign_original_ranking_session');return a;}
 function start(saved,c,params,id,now){
  var p=clone(saved.profile),key=settlement.requestKey(params),a=p.battleSession;
  if(a){if(a.kind!==KIND||a.request!==key)throw Error('another_battle_in_progress');accepted(p,a);return {profile:p,changed:false,body:clone(a.startResponse)};}
  Object.keys(params).forEach(function(k){if(['arenaBattleType','opponentUserId','arenaBattleOpponentTeamType','timeStamp'].indexOf(k)<0)throw Error('unsupported_original_ranking_start_field');});
  if(params.arenaBattleType!=='RANKING')throw Error('unsupported_original_ranking_battle_type');
  var d=current(p,c,now),at=clock.time(p,now),q=rules.quota(d.eventArenaRanking,at),r=read(p,d.event),m=r.match;guard(p,c,now);
  if(remaining(r,q).battles===0)throw Error('original_ranking_battle_limit');
  if(!m||m.quotaKey!==q.key||now<m.createdAt||now>=m.expiresAt||at<m.contentCreatedAt||at>=m.contentExpiresAt)throw Error('original_ranking_match_expired');
  var selected=m.selections.filter(function(t){return 'offline-'+t===params.opponentUserId;});if(selected.length!==1)throw Error('unknown_original_ranking_opponent');
  var t=template(d,selected[0]);if(t.phase!==q.phase||t.arenaBattleOpponentTeamType!==params.arenaBattleOpponentTeamType)throw Error('original_ranking_opponent_team_mismatch');
  var built=native.build(p.state,c,d.sourceOpponents.tables,t,id,clock.format(at));
  var b={resultCode:'success',userQuestBattleResultList:[publicQuest(built.record,c)],userArenaBattleResultList:[clone(built.arenaRecord)]};
  p.battleSession={formatVersion:1,kind:KIND,userId:p.state.gameUser.userId,id:id,request:key,phase:'CREATED',eventId:d.event.eventId,event:clone(d.event),master:clone(d.eventArenaRanking),quota:clone(q),contentStartedAt:at,wallStartedAt:now,templateId:t.id,record:built.record,native:built.native,arenaRecord:built.arenaRecord,startResponse:clone(b)};
  return {profile:p,changed:true,body:b};
 }
 function get(saved,c,params,now){
  var p=clone(saved.profile),a=p.battleSession;if(!a||a.id!==params.userQuestBattleResultId)throw Error('unknown_original_ranking_session');accepted(p,a);
  if(a.nativeResponse)return {profile:p,changed:false,body:clone(a.nativeResponse)};
  var d=byId(c,a.eventId),r=read(p,a.event),dd=clone(day(r,a.quota));if(remaining(r,a.quota).battles===0)throw Error('original_ranking_battle_limit');
  dd.battles=nat(dd.battles+1);r.days[a.quota.key]=dd;put(p,a.event,r);a.remainingAfterDebit=a.quota.battleLimit-dd.battles;
  p.state.gameUser.userQuestBattleResultId=a.id;a.record.questBattleStatus='LOTTERY';a.phase='LOTTERY';
  var b=clone(a.native),proj=projected(p,c,a.event,now,a);b.webData={resultCode:'success',gameUser:proj.gameUser,userArenaBattle:proj.userArenaBattle,userQuestBattleResultList:[publicQuest(a.record,c)],userArenaBattleResultList:[clone(a.arenaRecord)]};
  if(c.battle&&c.battle.nativeDisplayAliases)b=displayAliases.applyNativeDisplayAliases(b,displayAliases.buildIndex(c.battle.nativeDisplayAliases));
  a.nativeResponse=clone(b);return {profile:p,changed:true,body:b};
 }
 function master(c,d,kind,id){var v=c.tables[kind]&&c.tables[kind][String(id)]||d.sourceOpponents.tables[kind]&&d.sourceOpponents.tables[kind][String(id)];if(!v)throw Error('original_ranking_master_missing_'+kind+'_'+id);return clone(v);}
 function inventory(p,c,d,id,amount,now){
  var s=p.state,rows=s.userItemList.filter(function(x){return x.itemId===id;});if(rows.length>1||(rows.length&&rows[0].userId!==s.gameUser.userId))throw Error('foreign_original_ranking_inventory');
  var row=rows[0];if(!row){if(amount<0)throw Error('insufficient_'+id);row={userId:s.gameUser.userId,itemId:id,environmentId:'COMMON',quantity:0,total:0,createdAt:clock.format(now)};s.userItemList.push(row);}
  row.quantity=nat(nat(row.quantity)+amount);var out=clone(row);out.item=master(c,d,'item',id);return out;
 }
 function compactBody(body){
  var b=clone(body);delete b.userProfile;
  if(b.userArenaBattle)['currentFreeRankClass','previousFreeRankClass','nextFreeRankClass'].forEach(function(k){delete b.userArenaBattle[k];});
  b.userQuestBattleResultList.forEach(function(q){delete q.formationSheet;});
  b.userArenaBattleResultList.forEach(function(a){['arenaDeckFormationSheet','oppFormationSheet','arenaDeckCardList','oppCardList'].forEach(function(k){delete a[k];});});
  b.userItemList.forEach(function(x){delete x.item;});return b;
 }
 function unpack(row,c){
  var d=byId(c,row.eventId),b=clone(row.body);
  b.userQuestBattleResultList=b.userQuestBattleResultList.map(function(q){return publicQuest(q,c);});
  b.userArenaBattleResultList.forEach(function(a){a.arenaDeckFormationSheet=master(c,d,'formationSheet',a.arenaDeckFormationId);a.oppFormationSheet=clone(d.sourceOpponents.tables.formationSheet[String(a.oppDeckFormationId)]);a.arenaDeckCardList=a.arenaDeckCardIds.split(',').map(function(id){return master(c,d,'card',id);});a.oppCardList=a.oppCardIds.split(',').map(function(id){return clone(d.sourceOpponents.tables.card[id]);});});
  b.userItemList.forEach(function(x){x.item=master(c,d,'item',x.itemId);});
  b.userArenaBattle=progress.project({gameUser:b.gameUser,userArenaBattle:b.userArenaBattle},c,row.wallCompletedAt);
  b.userProfile=native.opponent(d.sourceOpponents.tables,template(d,row.templateId),b.currentTime);return b;
 }
 function receipt(p,id){
  var all=p.originalArenaRanking;if(!all)return null;var found=[];
  Object.keys(all.periods||{}).forEach(function(k){var r=read(p,{eventId:Number(k)});r.receipts.forEach(function(x){if(x.id===id)found.push(x);});});
  if(found.length>1)throw Error('duplicate_original_ranking_receipt');return found[0]||null;
 }
 function handles(p,id){return !!(p.battleSession&&p.battleSession.kind===KIND&&p.battleSession.id===id)||!!receipt(p,id);}
 function result(saved,c,params,now){
  var p=clone(saved.profile),key=settlement.requestKey(params),old=receipt(p,params.userQuestBattleResultId);
  if(old){if(old.requestKey!==key)throw Error('conflicting_original_ranking_result');return {profile:p,changed:false,body:unpack(old,c)};}
  var a=p.battleSession;if(!a||a.id!==params.userQuestBattleResultId)throw Error('unknown_original_ranking_session');accepted(p,a);
  if(!a.nativeResponse)throw Error('battle_not_started');
  var validated=settlement.validateResult(a,params),won=params.result==='SUCCESSFUL',d=byId(c,a.eventId),r=read(p,a.event),q=clone(a.record),ar=clone(a.arenaRecord);
  if(nat(params.totalTurn)<1)throw Error('invalid_original_ranking_turn_count');
  q.turns=params.totalTurn;['diskAcceleNum','diskBlastNum','diskChargeNum','connectNum','skillNum','magiaNum','doppelNum','deadNum','chargeMax'].forEach(function(k){q[k]=nat(params[k]===undefined?0:params[k]);});
  var scored=rules.score(a.master,a.quota.phase,a.remainingAfterDebit,won?'WIN':'LOSE',ar.arenaBattleOpponentTeamType,q,params.playerList);
  q.questBattleStatus=params.result;q.completedAt=clock.format(clock.time(p,now));q.nativeClearTime=params.clearTime;q.serverClearTime=Math.max(0,Math.floor((now-a.wallStartedAt)/1000));q.enemyNum=validated.enemyNum;
  ar.arenaBattleStatus=won?'WIN':'LOSE';ar.point=scored.point;ar.completedAt=q.completedAt;ar.numberOfConsecutiveWins=0;
  r.point=nat(nat(r.point)+scored.point);r.completed=nat(nat(r.completed)+1);put(p,a.event,r);
  delete p.state.gameUser.userQuestBattleResultId;
  var body=projected(p,c,a.event,now,a);body.questLoop=false;body.totalDamage=validated.totalDamage;body.playerList=clone(params.playerList);body.user=clone(p.state.user);
  body.userQuestBattleResultList=[publicQuest(q,c)];body.userArenaBattleResultList=[clone(ar)];body.userItemList=scored.rewards.map(function(x){return inventory(p,c,d,x.itemId,x.quantity,now);});
  // Result UI deliberately receives the accepted battle's presentation clock
  // and quota, not a later event clock. The account's contentClock is unchanged.
  body.userProfile=native.opponent(d.sourceOpponents.tables,template(d,a.templateId),body.currentTime);
  body.cnOriginalRankingReceipt={version:1,eventId:a.eventId,battleId:a.id,opponentUserId:ar.opponentUserId};
  p.state.userQuestBattleResultList=[clone(q)];p.state.userArenaBattleResultList=[clone(ar)];
  r.lastResultId=a.id;r.receipts.push({id:a.id,eventId:a.eventId,templateId:a.templateId,requestKey:key,wallCompletedAt:now,body:compactBody(body)});r.receipts=r.receipts.slice(-8);delete r.match;delete r.lastReload;
  p.originalArenaRanking.lastResultEventId=a.eventId;delete p.battleSession;
  return {profile:p,changed:true,body:body};
 }
 function resultPage(p,c,params){
  var all=p.originalArenaRanking;if(!all||!all.lastResultEventId)throw Error('original_ranking_result_missing');
  var d=byId(c,all.lastResultEventId),r=read(p,d.event),held=receipt(p,r.lastResultId);if(!held)throw Error('original_ranking_result_missing');
  var b=unpack(held,c);if(params&&params.strUserId&&params.strUserId!==b.userProfile.userId)throw Error('original_ranking_result_opponent_mismatch');return b;
 }
 function cureReload(saved,c,params,now){
  var p=clone(saved.profile),d=current(p,c,now);guard(p,c,now);if(p.battleSession)throw Error('battle_in_progress');
  Object.keys(params).forEach(function(k){if(['eventId','timeStamp'].indexOf(k)<0)throw Error('unsupported_original_ranking_cure_field');});
  if(params.eventId!==d.event.eventId)throw Error('unknown_original_ranking_event');
  var at=clock.time(p,now),q=rules.quota(d.eventArenaRanking,at),r=read(p,d.event),left=remaining(r,q),dd=clone(day(r,q)),key=mutationKey(params),prior=r.lastCure;
  if(prior&&prior.quotaKey===q.key&&prior.reloads===dd.reloads&&prior.recovered===dd.recovered&&prior.key===key)return {profile:p,changed:false,body:clone(prior.body)};
  var rows=p.state.userItemList.filter(function(x){return x.itemId==='CURE_BP';});if(rows.length>1||(rows.length&&rows[0].userId!==p.state.gameUser.userId))throw Error('foreign_original_ranking_inventory');
  rules.recoverReload(d.eventArenaRanking,at,left.reloads,rows.length?rows[0].quantity:0);
  var item=inventory(p,c,d,'CURE_BP',-1,now);dd.recovered=nat(dd.recovered+1);r.days[q.key]=dd;put(p,d.event,r);
  var body=projected(p,c,d.event,now);body.userItemList=[item];r.lastCure={quotaKey:q.key,reloads:dd.reloads,recovered:dd.recovered,key:key,body:clone(body)};
  return {profile:p,changed:true,body:body};
 }
 function opponentProfile(p,c,id,now){
  var d=config(c),r=read(p,d.event),allowed=[],a=p.battleSession;
  if(r.match)allowed=allowed.concat(r.match.selections);
  if(a&&a.kind===KIND){accepted(p,a);allowed.push(a.templateId);}
  r.receipts.forEach(function(x){allowed.push(x.templateId);});
  var found=allowed.filter(function(x){return 'offline-'+x===id;});if(!found.length)throw Error('unknown_original_ranking_opponent');
  return native.opponent(d.sourceOpponents.tables,template(d,found[0]),clock.format(clock.time(p,now)));
 }
 return {enabled:enabled,active:active,projected:projected,matching:matching,start:start,get:get,result:result,resultPage:resultPage,handlesResult:handles,cureReload:cureReload,opponentProfile:opponentProfile};
}));
