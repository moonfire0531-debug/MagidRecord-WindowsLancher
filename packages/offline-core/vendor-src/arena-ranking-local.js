/* SPDX-License-Identifier: GPL-3.0-only
 * Local period-isolated ranking simulations; original free-rank progression stays untouched.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./arena'),require('./settlement'),require('./content-clock'));
 else root.MagiaOfflineLocalArenaRanking=factory(root.MagiaOfflineArena,root.MagiaOfflineSettlement,root.MagiaOfflineContentClock);
}(this,function(arena,settlement,clock){
 'use strict';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function nat(x){if(typeof x!=='number'||!isFinite(x)||Math.floor(x)!==x||x<0||x>9007199254740991)throw Error('invalid_local_ranking_number');return x;}
 function enabled(c){return !!(c.localArenaRanking&&c.localArenaRanking.policy==='local-historical-arena-ranking-v1');}
 function config(c){if(!enabled(c))throw Error('local_ranking_not_ready');return c.localArenaRanking;}
 function byId(c,id){var rows=config(c).periods.filter(function(x){return x.eventId===id;});if(rows.length!==1)throw Error('unknown_local_ranking_period');return rows[0];}
 function active(p,c,now){var mirror=c.activityOverrideScope&&c.activityOverrideScope.mirrorSelectionId;if(mirror&&mirror!=='auto'&&mirror.indexOf('ranking:')!==0)return null;var at=clock.time(p,now),rows=config(c).periods.filter(function(x){return (!c.activityOverrideScope||!c.activityOverrideScope.rankingEventId||x.eventId===c.activityOverrideScope.rankingEventId)&&at>=clock.parse(x.startAt)&&at<=clock.parse(x.endAt);});if(rows.length>1)throw Error('local_ranking_period_overlap');return rows[0]||null;}
 function current(p,c,now){var e=active(p,c,now);if(!e)throw Error('local_ranking_not_in_period');return e;}
 function read(p,e){var all=p.localArenaRanking,uid=p.state.gameUser.userId;if(all&&(all.userId!==uid||all.formatVersion!==1))throw Error('foreign_local_ranking_state');var r=all&&all.periods[String(e.eventId)];if(r&&(r.userId!==uid||r.eventId!==e.eventId))throw Error('foreign_local_ranking_period');return r||{userId:uid,eventId:e.eventId,point:0,completed:0,days:{},receipts:[]};}
 function put(p,e,r){if(!p.localArenaRanking)p.localArenaRanking={formatVersion:1,userId:p.state.gameUser.userId,periods:{}};p.localArenaRanking.periods[String(e.eventId)]=r;}
 function dayKey(p,now){return clock.format(clock.time(p,now)).slice(0,10);}
 function day(p,r,now){return r.days[dayKey(p,now)]||{battles:0,reloads:0};}
 function guard(p,c,now){if(!arena.progress.canEnter(p.state,c,now))throw Error('arena_battle_locked');if(p.scene0Session)throw Error('battle_in_progress');}
 function projected(p,c,e,now){var r=read(p,e),d=day(p,r,now),rules=config(c).rules,g=clone(p.state.gameUser),a=arena.progress.project(p.state,c,now),end=clock.format(clock.parse(e.endAt)+1000);
  g.remainBattleCountOfRanking=Math.max(0,rules.dailyBattles-nat(d.battles));g.remainReloadCountOfRanking=Math.max(0,rules.dailyFreeReloads-nat(d.reloads));
  a.rankingArenaPoint=nat(r.point);a.currentRankingTotalBattleCount=nat(r.completed);
  // Local ranking uses ARENA_COIN, whose existing permanent mirror shop is 2.
  // Set only the response copy; retain explicit event shops and archived records.
  var event=clone(e);if(!event.shopId)event.shopId=2;
  return {currentTime:clock.format(clock.time(p,now)),eventList:[event],gameUser:g,userArenaBattle:a,cnOfflineRanking:true,cnOfflineRankingDisclosure:config(c).disclosure,eventArenaRanking:{eventId:e.eventId,cnOfflineRanking:true,winPoint:rules.winPoint,losePoint:rules.losePoint,winArenaItemCount:0,loseArenaItemCount:0,winRewardItemCount:0,loseRewardItemCount:0,rewardItemId:'ARENA_COIN',preliminaryRoundStartAt:e.startAt,preliminaryRoundEndAt:end,finalRoundStartAt:end,finalRoundEndAt:end,preliminaryRoundBattleCount:rules.dailyBattles,finalRoundBattleCount:rules.dailyBattles,tarm:'prelim',tarmEnd:clock.parse(end)}};
 }
 function scratch(p,r){var q=clone(p);if(r.match)q.arenaMatch=clone(r.match);else delete q.arenaMatch;return q;}
 function matching(saved,c,params,now,renew){var p=clone(saved.profile),e=current(p,c,now),r=read(p,e),d=clone(day(p,r,now));guard(p,c,now);if(p.battleSession)throw Error('battle_in_progress');
  if(renew){if(d.reloads>=config(c).rules.dailyFreeReloads)throw Error('local_ranking_reload_limit');d.reloads++;r.days[dayKey(p,now)]=d;}
  var q=scratch(p,r);if(renew&&q.arenaMatch)q.arenaMatch.expiresAt=0;
  var tx=arena.matching({profile:q,revision:saved.revision},c,now,false);r.match=clone(tx.profile.arenaMatch);put(p,e,r);
  var body=projected(p,c,e,now),match=clone(tx.body.userArenaBattleMatch);match.arenaBattleType='RANKING';match.eventId=e.eventId;match.matchedAt=body.currentTime;match.expiredAt=clock.format(clock.time(p,now)+Math.max(0,r.match.expiresAt-now));
  for(var i=1;i<=3;i++){var op=match['opponentUserArenaBattleInfo'+i];if(op){op.cnOfflineRanking=true;op.userName='对手 '+i;op.userArenaBattle.rankingArenaPoint=0;op.arenaBattleOpponentTeamType='A';}}
  body.userArenaBattleMatch=match;body.userStatusList=arena.progress.statuses(p.state,c,now);body.resultCode='success';return {profile:p,changed:true,body:body};
 }
 function start(saved,c,params,id,now){var p=clone(saved.profile),e=current(p,c,now),r=read(p,e),key=settlement.requestKey(params),active=p.battleSession;guard(p,c,now);
  if(active){if(active.kind!=='LOCAL_ARENA_RANKING'||active.request!==key||active.localRankingEventId!==e.eventId)throw Error('another_battle_in_progress');return {profile:p,changed:false,body:clone(active.startResponse)};}
  Object.keys(params).forEach(function(k){if(['arenaBattleType','opponentUserId','arenaBattleOpponentTeamType','timeStamp'].indexOf(k)<0)throw Error('unsupported_local_ranking_start_field');});
  if(params.arenaBattleType!=='RANKING'||params.arenaBattleOpponentTeamType!=='A')throw Error('unsupported_local_ranking_battle_type');
  if(day(p,r,now).battles>=config(c).rules.dailyBattles)throw Error('local_ranking_daily_limit');
  var q=scratch(p,r),input=clone(params);input.arenaBattleType='FREE_RANK';var tx=arena.start({profile:q,revision:saved.revision},c,input,id,now),a=clone(tx.profile.battleSession);
  a.kind='LOCAL_ARENA_RANKING';a.request=key;a.localRankingEventId=e.eventId;a.localRankingDay=dayKey(p,now);a.nativeScopeVersion=1;
  a.arenaRecord.arenaBattleType='RANKING';a.arenaRecord.cnOfflineRanking=true;a.startResponse.userArenaBattleResultList=[clone(a.arenaRecord)];
  a.startResponse.cnOfflineRanking=true;p.battleSession=a;return {profile:p,changed:true,body:clone(a.startResponse)};
 }
 function get(saved,c,params,now){var p=clone(saved.profile),a=p.battleSession;if(!a||a.kind!=='LOCAL_ARENA_RANKING'||a.id!==params.userQuestBattleResultId)throw Error('unknown_local_ranking_session');
  if(a.nativeResponse)return {profile:p,changed:false,body:clone(a.nativeResponse)};
  var e=byId(c,a.localRankingEventId),r=read(p,e),d=clone(r.days[a.localRankingDay]||{battles:0,reloads:0});if(d.battles>=config(c).rules.dailyBattles)throw Error('local_ranking_daily_limit');
  var q=clone(p);q.battleSession.kind='ARENA';var tx=arena.get({profile:q,revision:saved.revision},c,params,now),body=clone(tx.body);
  p.state.userStatusList=clone(tx.profile.state.userStatusList);p.state.gameUser.userQuestBattleResultId=a.id;d.battles++;r.days[a.localRankingDay]=d;put(p,e,r);
  a.phase='LOTTERY';a.record=clone(tx.profile.battleSession.record);body.webData.userArenaBattleResultList=[clone(a.arenaRecord)];var proj=projected(p,c,e,now);body.webData.gameUser=proj.gameUser;body.webData.userArenaBattle=proj.userArenaBattle;body.webData.cnOfflineRanking=true;a.nativeResponse=clone(body);
  return {profile:p,changed:true,body:body};
 }
 function pack(body){var b=clone(body),p=b.userProfile;p.userCharaList.forEach(function(r){r.chara=null;});p.userCardList.forEach(function(r){r.card=null;});p.leaderUserCard.card=null;p.userDeck.formationSheet=null;
  b.userQuestBattleResultList.forEach(function(r){r.formationSheet=null;});b.userArenaBattleResultList.forEach(function(r){r.arenaDeckFormationSheet=null;r.oppFormationSheet=null;r.arenaDeckCardList=r.arenaDeckCardList.map(function(x){return x.cardId;});r.oppCardList=r.oppCardList.map(function(x){return x.cardId;});});return b;}
 function unpack(body,c){var b=clone(body),p=b.userProfile;function master(table,id){var r=c.tables[table][String(id)];if(!r)throw Error('local_ranking_receipt_master_missing');return clone(r);}
  p.userCharaList.forEach(function(r){r.chara=master('chara',r.charaId);});p.userCardList.forEach(function(r){r.card=master('card',r.cardId);});p.leaderUserCard.card=master('card',p.leaderUserCard.cardId);p.userDeck.formationSheet=master('formationSheet',p.userDeck.formationSheetId);
  b.userQuestBattleResultList.forEach(function(r){r.formationSheet=master('formationSheet',r.formationSheetId);});b.userArenaBattleResultList.forEach(function(r){r.arenaDeckFormationSheet=master('formationSheet',r.arenaDeckFormationId);r.oppFormationSheet=master('formationSheet',r.oppDeckFormationId);r.arenaDeckCardList=r.arenaDeckCardList.map(function(id){return master('card',id);});r.oppCardList=r.oppCardList.map(function(id){return master('card',id);});});return b;}
 function receipt(p,id){var all=p.localArenaRanking;if(!all)return null;if(all.userId!==p.state.gameUser.userId)throw Error('foreign_local_ranking_state');var found=[];Object.keys(all.periods).forEach(function(k){var r=all.periods[k];if(r.userId!==all.userId)throw Error('foreign_local_ranking_period');r.receipts.forEach(function(x){if(x.id===id)found.push(x);});});if(found.length>1)throw Error('duplicate_local_ranking_receipt');return found[0]||null;}
 function handles(p,id){return !!(p.battleSession&&p.battleSession.kind==='LOCAL_ARENA_RANKING'&&p.battleSession.id===id)||!!receipt(p,id);}
 function result(saved,c,params,now){var p=clone(saved.profile),key=settlement.requestKey(params),prior=receipt(p,params.userQuestBattleResultId);if(prior){if(prior.requestKey!==key)throw Error('conflicting_local_ranking_result');return {profile:p,changed:false,body:unpack(prior.body,c)};}
  var a=p.battleSession;if(!a||a.kind!=='LOCAL_ARENA_RANKING'||a.id!==params.userQuestBattleResultId||a.phase!=='LOTTERY'||!a.nativeResponse)throw Error('unknown_local_ranking_session');
  var summary=settlement.validateResult(a,params),e=byId(c,a.localRankingEventId),r=read(p,e),won=params.result==='SUCCESSFUL',points=won?config(c).rules.winPoint:config(c).rules.losePoint;
  r.point=nat(nat(r.point)+points);r.completed=nat(nat(r.completed)+1);var q=clone(a.record),ar=clone(a.arenaRecord);q.questBattleStatus=params.result;q.turns=params.totalTurn;q.completedAt=clock.format(now);q.nativeClearTime=params.clearTime;q.enemyNum=summary.enemyNum;q.formationSheet=clone(c.tables.formationSheet[String(q.formationSheetId)]);
  ['connectNum','skillNum','magiaNum','doppelNum','chargeMax'].forEach(function(k){q[k]=params[k]===undefined?0:nat(params[k]);});ar.arenaBattleStatus=won?'WIN':'LOSE';ar.point=points;ar.completedAt=clock.format(now);ar.numberOfConsecutiveWins=0;
  delete p.state.gameUser.userQuestBattleResultId;put(p,e,r);var proj=projected(p,c,e,now),body={resultCode:'success',questLoop:false,totalDamage:summary.totalDamage,playerList:clone(params.playerList),gameUser:proj.gameUser,user:clone(p.state.user),userStatusList:arena.progress.statuses(p.state,c,now),userQuestBattleResultList:[q],userArenaBattleResultList:[ar],userArenaBattle:proj.userArenaBattle,eventList:[clone(e)],eventArenaRanking:proj.eventArenaRanking,currentTime:proj.currentTime,cnOfflineRanking:true,cnOfflineRankingDisclosure:config(c).disclosure};
  var sel=a.arenaSelection,tmp=scratch(p,{match:{createdAt:now,expiresAt:now+60000,rotation:0,selections:[sel]}});delete tmp.battleSession;var op=arena.matching({profile:tmp,revision:saved.revision},c,now,false).body.userArenaBattleMatch.opponentUserArenaBattleInfo1;op.cnOfflineRanking=true;op.userName='对手';body.userProfile=op;
  p.state.userQuestBattleResultList=[clone(q)];p.state.userArenaBattleResultList=[clone(ar)];r.lastResultId=a.id;r.receipts.push({id:a.id,eventId:e.eventId,requestKey:key,body:pack(body)});r.receipts=r.receipts.slice(-2);put(p,e,r);delete p.battleSession;
  return {profile:p,changed:true,body:body};
 }
 function resultPage(p,c,now){
  if(c.activityOverrideScope&&c.activityOverrideScope.mirrorSelectionId==='closed'){
   var last=(p.state.userQuestBattleResultList||[])[0],prior=last&&receipt(p,last.id);if(!prior)throw Error('local_ranking_result_missing');
   var retained=unpack(prior.body,c);retained.currentTime=clock.format(clock.time(p,now));return retained;
  }
  var e=current(p,c,now),r=read(p,e);var held=r.receipts.filter(function(x){return x.id===r.lastResultId;});if(held.length!==1)throw Error('local_ranking_result_missing');var body=unpack(held[0].body,c);body.currentTime=clock.format(clock.time(p,now));return body;
 }
 return {enabled:enabled,active:active,current:current,projected:projected,matching:matching,start:start,get:get,result:result,handlesResult:handles,resultPage:resultPage};
}));
