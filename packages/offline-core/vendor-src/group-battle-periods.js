/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'),require('./activity-timeline'));
 else root.MagiaOfflineGroupBattlePeriods=factory(root.MagiaOfflineContentClock,root.MagiaOfflineActivityTimeline);
}(this,function(clock,timeline){
 'use strict';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function accepts(r){
  if(!r||['same-enemy-indexed-group-period-v1','actual-model-group-period-v1'].indexOf(r.policy)<0)return false;
  var e=r.event,q=r.tables.questBattle[String(r.boss.questBattleId)],x=r.construction;
  if(!x||x.targetEvent!==e.regularEventId||(!r.variants&&x.targetQuest!==q.questBattleId)||q.regularEventId!==e.regularEventId||
    e.regularEventType!=='GROUPBATTLE'||q.consumeType!=='GROUPBATTLE'||!x.calendarKey||
    String(x.sourceBossId)!==e.viewParameterMap.BOSS_ID||r.native.waveList.length!==1||
    r.native.waveList[0].field!==Number(q.placeId)||!r.native.waveList[0].enemyList.some(function(a){return a.charId===x.sourceBossId&&a.hp>0;})||
    r.scenario.questType!=='GROUPBATTLE'||r.nativeFlags.continuable!==false||r.entryAccess!==undefined)
    throw Error('invalid_indexed_group_period');
  return true;
 }
 function register(saved,c,params,skipped,now){
  var r=c.groupBattle;if(!accepts(r)||params.adventureId!==r.event.startStoryId)return null;
  if(saved.profile.battleSession||saved.profile.scene0Session)throw Error('battle_or_story_in_progress');
  if(!timeline.entryCriteria(saved.profile,r.event)||!clock.inPeriod(r.event,clock.time(saved.profile,now)))throw Error('group_story_not_available');
  if(Object.keys(params).some(function(k){return k!=='adventureId'&&k!=='timeStamp';}))throw Error('invalid_group_story_parameter');
  var p=clone(saved.profile),s=p.state,rows=s.userQuestAdventureList||(s.userQuestAdventureList=[]),hits=rows.filter(function(x){return x.adventureId===params.adventureId;});
  if(hits.length>1||(hits.length&&hits[0].userId!==s.gameUser.userId))throw Error('foreign_group_story');
  var row=hits[0],changed=false;
  if(!row){row={userId:s.gameUser.userId,adventureId:params.adventureId,skipped:skipped,createdAt:new Date(now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')};rows.push(row);changed=true;}
  else if(skipped&&!row.skipped){row.skipped=true;changed=true;}
  return {profile:p,changed:changed,body:{resultCode:'success',userQuestAdventureList:[clone(row)]}};
 }
 function select(r,p){
  if(!accepts(r))return r;
  if(!r.variants&&r.construction.roundPolicy!=='original-whole-window-local-single-phase')return r;
  r=clone(r);
  if(r.construction.roundPolicy==='original-whole-window-local-single-phase'){
   var g=r.event.regularEventGroupBattle;
   if(!g.preliminaryRoundStartAt){g.preliminaryRoundStartAt=r.event.startAt;g.preliminaryRoundEndAt=r.event.endAt;g.finalRoundStartAt=r.event.endAt;g.finalRoundEndAt=r.event.endAt;g.finalRoundSummarizedAt=r.event.endAt;}
  }
  if(r.variants){
   var state=p.groupBattle&&p.groupBattle.eventId===r.event.regularEventId?p.groupBattle:(p.groupBattleStates||{})[r.event.regularEventId];
   var id=state&&state.member.difficultyId||1,v=r.variants[id];if(!v)throw Error('invalid_group_difficulty_state');
   if(r.stageLists){
    var stages=r.stageLists[id],active=p.battleSession,rows=p.state.userQuestBattleList||[];
    v=stages.filter(function(s){return active&&active.quest&&s.boss.questBattleId===active.quest.questBattleId;})[0]||stages.filter(function(s){return !rows.some(function(q){return q.questBattleId===s.boss.questBattleId&&q.userId===p.state.gameUser.userId&&q.cleared;});})[0]||stages[stages.length-1];
   }
   Object.keys(v).forEach(function(k){r[k]=clone(v[k]);});
  }
  return r;
 }
 function difficulty(saved,c,params,now){
  var r=c.groupBattle;if(!accepts(r)||!r.variants)throw Error('group_difficulty_not_available');
  if(saved.profile.battleSession||saved.profile.scene0Session)throw Error('battle_or_story_in_progress');
  if(!timeline.entryCriteria(saved.profile,r.event)||!clock.inPeriod(r.event,clock.time(saved.profile,now)))throw Error('group_difficulty_not_available');
  if(Object.keys(params).some(function(k){return k!=='difficultyId'&&k!=='timeStamp';})||typeof params.difficultyId!=='number'||!r.variants[params.difficultyId])throw Error('invalid_group_difficulty');
  var p=clone(saved.profile),g=p.groupBattle;if(!g||g.eventId!==r.event.regularEventId||g.userId!==p.state.gameUser.userId)throw Error('unknown_local_group');
  var changed=g.member.difficultyId!==params.difficultyId;g.member.difficultyId=params.difficultyId;
  return {profile:p,changed:changed,body:{resultCode:'success',userRegularEventGroupBattle:clone(g.member)}};
 }
 return {accepts:accepts,register:register,select:select,difficulty:difficulty};
}));
