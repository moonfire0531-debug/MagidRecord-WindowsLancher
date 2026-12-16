/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MagiaOfflineEventBranch=factory();}(this,function(){
 'use strict';
 function copy(x){if(x&&x.formatVersion===1&&x.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(x);return JSON.parse(JSON.stringify(x));}function check(x,e){if(!x)throw Error(e);}
 function defs(c){return c.eventBranchEvents||{};}
 function sectionEvent(c,id){var s=c.tables.section[id];return s&&s.eventId;}
 function enabled(c){return Object.keys(defs(c)).length>0;}
 function owned(p,list,key,id){var s=p.state,a=(s[list]||[]).filter(function(x){return x[key]===id;});check(a.length<=1&&(!a.length||a[0].userId===s.gameUser.userId),'branch_state_owner');return a[0];}
 function progress(p,id,create){var all=p.eventBranchState||(create?(p.eventBranchState={}):{}),r=all[id];if(!r&&create)r=all[id]={userId:p.state.gameUser.userId,eventId:Number(id),alternatives:{}};if(r)check(r.userId===p.state.gameUser.userId&&r.eventId===Number(id)&&r.alternatives&&typeof r.alternatives==='object','branch_owner');return r;}
 function open(p,c,d,t){return p.state.user.tutorialId==='TU997'&&(!c.activityOverrideScope||!c.activityOverrideScope.branchEventId||c.activityOverrideScope.branchEventId===d.event.eventId)&&t>=d.event.startAt&&t<=d.event.endAt;}
 // JP 1032 first edition: all 41 second-part sections share this release.
 // Match the edition and part, not quest numbers (the rerun uses its own clock).
 function partStart(id,no){return id===1032&&no===2?'2018/08/13 15:10:00':null;}
 function partOpen(d,no,t){var start=partStart(d.event.eventId,no);return !start||t>=start;}
 function eventFor(c,qid){var ids=Object.keys(defs(c)).filter(function(id){return !!defs(c)[id].points[qid];});check(ids.length<=1,'branch_quest_identity');return ids.length?defs(c)[ids[0]]:null;}
 function selected(p,c,params,t){var all=defs(c),id=params&&params.eventId,forced=c.activityOverrideScope&&c.activityOverrideScope.branchEventId;
  if(id!==undefined)check(typeof id==='number'&&id>0&&id===Math.floor(id),'branch_invalid_event_id');
  if(id!==undefined&&forced)check(id===forced,'branch_forced_event_mismatch');
  var ids=id!==undefined?[String(id)]:forced?[String(forced)]:Object.keys(all).filter(function(k){return open(p,c,all[k],t);});
  if(id===undefined&&!forced&&!ids.length)ids=Object.keys(all).filter(function(k){var r=progress(p,k,false);return r&&r.pending;});
  var history=ids.length===1&&all[ids[0]]?progress(p,ids[0],false):null;
  // A battle admitted before the window ended keeps its original pending story.
  // This read/acknowledgement exception never admits another battle.
  check(ids.length===1&&all[ids[0]]&&(open(p,c,all[ids[0]],t)||history&&(history.pending||history.lastAlternative)),'branch_not_open');return all[ids[0]];
 }
 function cleared(p,qid){var q=owned(p,'userQuestBattleList','questBattleId',qid);return !!q&&q.cleared===true;}
 function conditions(p,d,r){var state=progress(p,d.event.eventId,false),a=state?state.alternatives:{};return r.requires.map(function(x){
  if(x.quest)return cleared(p,x.quest);
  if(x.itemId){
   // Entry keys are held-count predicates, not branch-choice replay fragments.
   // Reading quantity must not debit inventory or count a different event's key.
   check(typeof x.quantity==='number'&&isFinite(x.quantity)&&x.quantity>0&&x.quantity===Math.floor(x.quantity),'branch_item_requirement');
   var item=owned(p,'userItemList','itemId',x.itemId);
   return !!item&&typeof item.quantity==='number'&&isFinite(item.quantity)&&item.quantity>=x.quantity;
  }
  return Number(a[x.alternative]||0)>0;
 });}
 function available(p,d,r){var a=conditions(p,d,r);return !a.length||(r.operand==='OR'?a.some(Boolean):a.every(Boolean));}
 function replayConditions(p,r){if(!r.replay)return [];var rule=r.replay,item=owned(p,'userItemList','itemId',rule.itemId),state=progress(p,r.point.eventId,false),alts=state?state.alternatives:{},rows=[{description:'收集'+rule.quantity+'个角色碎片',cleared:!!item&&item.quantity>=rule.quantity,operand:false}];if(rule.onceAlternatives)rows.push({description:'已经完成过一次分支选择',cleared:rule.onceAlternatives.some(function(a){return Number(alts[a]||0)>0;}),operand:false});if(rule.anyClearedQuestIds)rows.push({description:'通关已选择分支的后续关卡（任意一条）',cleared:rule.anyClearedQuestIds.some(function(q){return cleared(p,q);}),operand:false});return rows;}
 function replay(p,r){return replayConditions(p,r).every(function(x){return x.cleared;});}
 function status(p,d,r){var q=r.point.questBattleId,s=progress(p,d.event.eventId,false);if(!available(p,d,r))return 'HIDE';if(!cleared(p,q))return 'NEW';if(r.point.branch)return s&&s.pending&&s.pending.questBattleId===q?'CLEAR':replay(p,r)?'AGAIN':'DISABLE';return 'CLEAR';}
 function project(p,c,t,stamp,ownedProjection,findQuest){if(!enabled(c))return p;if(!ownedProjection)p=copy(p);
  var s=p.state;
  // Per-project only: retain strict typed IDs and defer owner/duplicate checks
  // until the original lookup. Non-string/number IDs keep exact filter semantics.
  var projectIndexes=Object.create(null);
  function projectKey(id){return typeof id==='string'?'s:'+id:typeof id==='number'&&id===id?'n:'+String(id):null;}
  function rememberProjectRow(list,key,row){var index=projectIndexes[list],token=projectKey(row[key]);if(!index||token===null)return;var hit=index[token];if(hit)hit.count++;else index[token]={first:row,count:1};}
  function projectMatch(list,key,id){
   var token=projectKey(id),rows=s[list]||[];
   if((list!=='userSectionList'&&list!=='userQuestBattleList')||token===null||!Array.isArray(rows)){
    var found=(s[list]||[]).filter(function(x){return x[key]===id;});return {first:found[0],count:found.length};
   }
   if(findQuest&&list==='userQuestBattleList'){
    var matches=findQuest(rows,id);return {first:matches[0],count:matches.length};
   }
   var index=projectIndexes[list];
   if(!index){index=projectIndexes[list]=Object.create(null);rows.forEach(function(row){rememberProjectRow(list,key,row);});}
   return index[token]||{first:undefined,count:0};
  }
  function projectOwned(list,key,id){var match=projectMatch(list,key,id);check(match.count<=1&&(!match.count||match.first.userId===s.gameUser.userId),'branch_state_owner');return match.first;}
  Object.keys(defs(c)).forEach(function(id){var d=defs(c)[id];Object.keys(d.points).forEach(function(key){var r=d.points[key],qid=Number(key),q=c.tables.questBattle[key],ok=open(p,c,d,t)&&partOpen(d,r.point.eventPartNo,t)&&available(p,d,r),section=projectOwned('userSectionList','sectionId',q.sectionId),battle=projectOwned('userQuestBattleList','questBattleId',qid);
   if(section)section.canPlay=ok;else if(ok){section={userId:p.state.gameUser.userId,sectionId:q.sectionId,canPlay:true,cleared:false,createdAt:stamp};p.state.userSectionList.push(section);rememberProjectRow('userSectionList','sectionId',section);}
   if(ok&&!battle){battle={userId:p.state.gameUser.userId,questBattleId:qid,cleared:false,rewardDone:false,clearCount:0,maxDamage:0,createdAt:stamp};for(var i=1;i<=3;i++)battle['missionStatus'+i]=q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';p.state.userQuestBattleList.push(battle);rememberProjectRow('userQuestBattleList','questBattleId',battle);}
  });});return p;
 }
 function top(p,c,params,t){var d=selected(p,c,params,t),s=progress(p,d.event.eventId,false),rows=[],closedSections=Object.create(null),charts=d.parts.filter(function(part){return partOpen(d,part.eventPartNo,t);}).map(function(){return [];}),uid=p.state.gameUser.userId;
  Object.keys(d.points).forEach(function(key){var r=d.points[key];if(!partOpen(d,r.point.eventPartNo,t)){closedSections[c.tables.questBattle[key].sectionId]=true;return;}var point=copy(r.point),st=status(p,d,r),q=owned(p,'userQuestBattleList','questBattleId',Number(key)),row={userId:uid,eventId:d.event.eventId,pointId:point.pointId,point:point,status:st,isNew:st==='NEW',createdAt:p.state.gameUser.createdAt};
   if(r.endStoryJson){row.endStoryJson=copy(r.endStoryJson);(row.endStoryJson.branchData||[]).forEach(function(a){a.count=s&&s.alternatives[a.alternativeId]||0;});}
   if(r.startStoryJson)row.startStoryJson=copy(r.startStoryJson);
   if(st==='DISABLE')row.conditionDetailList=replayConditions(p,r);
   if(st==='HIDE'&&d.localEntryBinding){var met=conditions(p,d,r);row.conditionDetailList=r.requires.map(function(x,i){var q=x.quest&&c.tables.questBattle[x.quest],sec=q&&c.tables.section[q.sectionId],item=x.itemId&&c.tables.item[x.itemId];return {description:x.quest?'通关 '+(sec&&sec.title||x.quest):'持有 '+(item&&item.name||x.itemId)+' ×'+x.quantity,cleared:met[i],operand:false};});}
   rows.push(row);if(st!=='HIDE')charts[point.eventPartNo-1].push({pointId:point.pointId,questBattleId:point.questBattleId,status:st,x:point.pointX,y:point.pointY,charId:point.charaId,titleId:q&&q.cleared?point.clearIconId:point.iconId,eventPartNo:point.eventPartNo,missionList:[1,2,3].map(function(i){return !!q&&q['missionStatus'+i]==='CLEARED';}),connectList:[1,2,3].map(function(i){return point['connectPointId'+i];}).filter(Boolean)});
  });
  var out={eventList:[copy(d.event)],eventBranchPartList:copy(d.parts),chartList:charts,openedPointIdList:[],userEventBranchPointList:rows,userEventBranch:{userId:uid,eventId:d.event.eventId,createdAt:p.state.gameUser.createdAt},userSectionList:p.state.userSectionList.filter(function(r){return sectionEvent(c,r.sectionId)===d.event.eventId&&!closedSections[r.sectionId];}),userQuestBattleList:p.state.userQuestBattleList.filter(function(r){var point=d.points[r.questBattleId];return !!point&&partOpen(d,point.point.eventPartNo,t);})};
  if(s&&s.pending){var r=d.points[s.pending.questBattleId];check(r&&r.point.pointId===s.pending.pointId,'branch_pending_identity');out.endStoryJson=copy(r.endStoryJson);(out.endStoryJson.branchData||[]).forEach(function(a){a.count=s.alternatives[a.alternativeId]||0;});}
  return out;
 }
 function metadata(p,c,t){return Object.keys(defs(c)).filter(function(id){return open(p,c,defs(c)[id],t);}).map(function(id){return copy(defs(c)[id].event);});}
 function admit(p,c,params,t){var d=eventFor(c,params.questBattleId);if(!d)return;if(p.battleSession)return;check(open(p,c,d,t),'branch_not_open');var r=d.points[params.questBattleId],s=progress(p,d.event.eventId,false);check(!s||!s.pending,'branch_story_pending');check(partOpen(d,r.point.eventPartNo,t)&&available(p,d,r),'branch_point_locked');check(!cleared(p,params.questBattleId)||replay(p,r),'branch_replay_fragments');check(params.deckType>=11&&params.deckType<=19,'branch_deck_type');}
 function register(saved,c,params,skipped,stamp,t){var ids=Object.keys(defs(c)).filter(function(id){return defs(c)[id].event.startStoryId===params.adventureId;});if(!ids.length)return null;check(ids.length===1,'branch_story_identity');var d=defs(c)[ids[0]];check(open(saved.profile,c,d,t),'branch_not_open');check(!saved.profile.battleSession&&!saved.profile.scene0Session,'battle_or_story_in_progress');check(Object.keys(params).every(function(k){return k==='adventureId'||k==='timeStamp';}),'branch_story_parameters');var old=owned(saved.profile,'userQuestAdventureList','adventureId',params.adventureId);if(old&&old.skipped===skipped)return{changed:false,body:{resultCode:'success',userQuestAdventureList:[copy(old)]}};var p=copy(saved.profile),row=owned(p,'userQuestAdventureList','adventureId',params.adventureId);if(!row){row={userId:p.state.gameUser.userId,adventureId:params.adventureId,createdAt:stamp};p.state.userQuestAdventureList.push(row);}row.skipped=skipped;return{profile:p,changed:true,body:{resultCode:'success',userQuestAdventureList:[copy(row)]}};}
 function record(before,transaction,c,params,stamp,t,hydrate){var a=before.battleSession,d=a&&eventFor(c,a.quest.questBattleId);if(!d||params.result!=='SUCCESSFUL')return;var qid=a.quest.questBattleId,r=d.points[qid],p=transaction.profile,s=progress(p,d.event.eventId,true);if(r.endStoryJson&&(!d.localEntryBinding||r.point.branch||!owned(p,'userQuestAdventureList','adventureId',r.endStoryJson.storyId))){check(!s.pending,'branch_story_pending');s.pending={questBattleId:qid,pointId:r.point.pointId,resultId:a.id};}refresh(transaction,c,stamp,t,hydrate);}
 function refresh(tr,c,stamp,t,hydrate){project(tr.profile,c,t,stamp,true);['userSectionList','userQuestBattleList'].forEach(function(k){tr.body[k]=(tr.body[k]||[]).filter(function(x){return k==='userSectionList'?!Object.keys(defs(c)).some(function(id){return sectionEvent(c,x.sectionId)===Number(id);}):!eventFor(c,x.questBattleId);}).concat(hydrate(k,tr.profile.state[k].filter(function(x){return k==='userSectionList'?Object.keys(defs(c)).some(function(id){return sectionEvent(c,x.sectionId)===Number(id);}):!!eventFor(c,x.questBattleId);}),c));});}
 function alternative(saved,c,params,stamp,t){var requested=params.eventId;if(requested!==undefined)check(typeof requested==='number'&&requested===Math.floor(requested)&&defs(c)[requested]&&defs(c)[requested].localEntryBinding,'branch_alternative_event');check(Object.keys(params).every(function(k){return k==='alternativeIdList'||k==='timeStamp'||k==='eventId';})&&Array.isArray(params.alternativeIdList)&&params.alternativeIdList.length<=1,'branch_alternative_parameters');var ids=Object.keys(defs(c)).filter(function(id){var s=progress(saved.profile,id,false);return s&&s.pending&&(requested===undefined||Number(id)===requested);});
  if(!ids.length){var oldIds=Object.keys(defs(c)).filter(function(id){var s=progress(saved.profile,id,false);return s&&s.lastAlternative&&(requested===undefined||Number(id)===requested)&&JSON.stringify(s.lastAlternative.choice)===JSON.stringify(params.alternativeIdList);});check(oldIds.length===1,'branch_no_pending_story');return {changed:false,eventId:Number(oldIds[0])};}
  check(ids.length===1,'branch_pending_ambiguous');var id=ids[0],d=defs(c)[id],old=progress(saved.profile,id,false),r=d.points[old.pending.questBattleId],allowed=(r.endStoryJson.branchData||[]).map(function(x){return x.alternativeId;});check(!saved.profile.battleSession&&!saved.profile.scene0Session,'battle_or_story_in_progress');
  check(allowed.length?params.alternativeIdList.length===1&&typeof params.alternativeIdList[0]==='number'&&allowed.indexOf(params.alternativeIdList[0])>=0:params.alternativeIdList.length===0,'branch_wrong_alternative');
  var p=copy(saved.profile),s=progress(p,id,true);params.alternativeIdList.forEach(function(a){s.alternatives[a]=Number(s.alternatives[a]||0)+1;});var story=r.endStoryJson.storyId,row=owned(p,'userQuestAdventureList','adventureId',story);if(!row)p.state.userQuestAdventureList.push({userId:p.state.gameUser.userId,adventureId:story,skipped:false,createdAt:stamp});s.lastAlternative={resultId:s.pending.resultId,choice:copy(params.alternativeIdList)};delete s.pending;project(p,c,t,stamp,true);return{profile:p,changed:true,eventId:Number(id)};
 }
 return{partStart:partStart,enabled:enabled,project:project,metadata:metadata,top:top,admit:admit,register:register,record:record,alternative:alternative};
}));
