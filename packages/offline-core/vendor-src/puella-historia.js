/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MagiaOfflinePuellaHistoria=factory();}(this,function(){
 'use strict';function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }function check(x,e){if(!x)throw Error(e);}
 function enabled(c){return !!c.puellaHistoria;}
 function project(profile,c,ownedProjection,time,findQuest){if(!enabled(c)||profile.state.user.tutorialId!=='TU997')return profile;var d=c.puellaHistoria,p=ownedProjection?profile:clone(profile),s=p.state,owner=s.gameUser.userId,stamp=s.gameUser.createdAt;check(d.policy==='indexed-puella-historia-v1','puella_policy');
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
  function one(list,key,id){var match=projectMatch(list,key,id);check(match.count<=1&&(!match.count||match.first.userId===owner),'puella_state_owner');return match.first;}
  function insert(list,key,id,extra){if(one(list,key,id))return;var row={userId:owner,cleared:false,createdAt:stamp};row[key]=id;Object.keys(extra||{}).forEach(function(k){row[k]=extra[k];});s[list].push(row);rememberProjectRow(list,key,row);}
  function open(sid){insert('userSectionList','sectionId',sid,{canPlay:true});d.questIds.forEach(function(id){var q=c.tables.questBattle[id];if(q.sectionId!==sid)return;var extra={clearCount:0,rewardDone:false,maxDamage:0};for(var i=1;i<=3;i++)extra['missionStatus'+i]=!q['mission'+i]||q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';insert('userQuestBattleList','questBattleId',id,extra);});}
  d.chapters.forEach(function(ch){if(ch.archiveAfter&&time&&time<=ch.archiveAfter)return;insert('userChapterList','chapterId',ch.chapterId);open(ch.firstSectionId);});
  // Only the matching original episode's NORMAL story progress is inherited.
  // The source window must have ended; force-activation is still a live event.
  (d.limitedCarry||[]).forEach(function(m){var chapter=d.chapters.filter(function(ch){return ch.eventId===m.eventId;})[0];if(!time||time<=m.endAt||(chapter.archiveAfter&&time<=chapter.archiveAfter)||(c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId===m.eventId))return;
   m.sections.forEach(function(pair){var from=one('userSectionList','sectionId',pair.from);if(!from)return;var links=m.quests.filter(function(q){return c.tables.questBattle[q.to].sectionId===pair.to;}),hasProgress=links.some(function(q){var row=one('userQuestBattleList','questBattleId',q.from);return row&&row.cleared===true;});if(!hasProgress&&!from.cleared)return;open(pair.to);var to=one('userSectionList','sectionId',pair.to);
    links.forEach(function(q){var old=one('userQuestBattleList','questBattleId',q.from),next=one('userQuestBattleList','questBattleId',q.to);if(!old||old.cleared!==true)return;next.cleared=true;next.clearCount=Math.max(next.clearCount||0,old.clearCount||1);next.rewardDone=!!(next.rewardDone||old.rewardDone);next.maxDamage=Math.max(next.maxDamage||0,old.maxDamage||0);for(var i=1;i<=3;i++)if(old['missionStatus'+i]==='CLEARED'||old['missionStatus'+i]==='CLEAR')next['missionStatus'+i]=old['missionStatus'+i];['firstClearedAt','lastClearedAt'].forEach(function(k){if(!next[k]&&old[k])next[k]=old[k];});});
    if(from.cleared===true){check(links.every(function(q){return one('userQuestBattleList','questBattleId',q.to).cleared===true;}),'puella_carry_incomplete_section');to.cleared=true;if(!to.clearedAt)to.clearedAt=from.clearedAt||stamp;}
   });
  });
  d.chapters.filter(function(ch){return ch.chapterId!==34;}).forEach(function(ch){ch.sectionIds.forEach(function(sid,i){if(i){var previous=one('userSectionList','sectionId',ch.sectionIds[i-1]);if(previous&&previous.cleared===true)open(sid);}});});
  // Count each era once. Live NORMAL completion unlocks modern story before
  // its later MAIN carry; the corresponding archived completion is the same era.
  var completed=d.chapters.filter(function(ch){if(ch.chapterId===34)return false;var row=one('userSectionList','sectionId',ch.lastSectionId);if(row&&row.cleared===true)return true;return (d.limitedCarry||[]).some(function(m){return m.eventId===ch.eventId&&m.sections.some(function(pair){if(pair.to!==ch.lastSectionId)return false;var limited=one('userSectionList','sectionId',pair.from);return limited&&limited.cleared===true;});});}).length;
  Object.keys(d.modernUnlockRules).forEach(function(id){var rule=d.modernUnlockRules[id],previous=one('userSectionList','sectionId',rule.previousSectionId);if(previous&&previous.cleared===true&&completed>=rule.minimumCompletedEras)open(Number(id));});
  return p;
 }
 function admit(profile,c,params,time){if(!enabled(c))return;var q=c.tables.questBattle[params.questBattleId];if(!q)return;var ch=c.puellaHistoria.chapters.filter(function(x){return x.sectionIds.indexOf(q.sectionId)>=0;})[0];if(ch&&ch.archiveAfter)check(time>ch.archiveAfter,'puella_archive_not_yet_open');}
 function refresh(transaction,c,hydrate,time,ownedProjection){if(!transaction||!transaction.changed||!enabled(c))return;var prior=transaction.profile.state;if(ownedProjection===true){prior=clone({userChapterList:prior.userChapterList,userSectionList:prior.userSectionList,userQuestBattleList:prior.userQuestBattleList});}transaction.profile=project(transaction.profile,c,ownedProjection===true,time);var next=transaction.profile.state;['userChapterList','userSectionList','userQuestBattleList'].forEach(function(key){var id={userChapterList:'chapterId',userSectionList:'sectionId',userQuestBattleList:'questBattleId'}[key];next[key].forEach(function(row){if(prior[key].some(function(old){return old[id]===row[id]&&JSON.stringify(old)===JSON.stringify(row);}))return;transaction.body[key]=(transaction.body[key]||[]).filter(function(old){return old[id]!==row[id];}).concat(hydrate(key,[row],c));});});}
 function register(saved,c,params,skipped,stamp){
  if(!enabled(c))return null;var match=null,d=c.puellaHistoria;
  Object.keys(d.modernContracts).forEach(function(id){var contract=d.modernContracts[id],section=c.tables.section[contract.sectionId];if(params.adventureId===contract.story||(section.secret&&params.adventureId===contract.story+'_'+section.secret))match={id:Number(id),contract:contract};});
  if(!match)return null;var p=clone(saved.profile),s=p.state,owner=s.gameUser.userId;
  function owned(list,key,id){var rows=(s[list]||[]).filter(function(x){return x[key]===id;});check(rows.length<=1&&(!rows.length||rows[0].userId===owner),'puella_story_owner');return rows[0];}
  var section=owned('userSectionList','sectionId',match.contract.sectionId),quest=owned('userQuestBattleList','questBattleId',match.id),visible=false,first=true;
  Object.keys(d.modernContracts).map(Number).sort(function(a,b){return a-b;}).forEach(function(id){var rule=d.modernContracts[id],section=owned('userSectionList','sectionId',rule.sectionId),row=owned('userQuestBattleList','questBattleId',id);if(!section||!row)return;if(row.cleared||first){if(id===match.id)visible=true;if(!row.cleared)first=false;}});
  // Original QuestStoryOnly plays/registers the exposed story before quest/start.
  // Watching does not mark its NONE quest or section cleared or grant rewards.
  check(s.user.tutorialId==='TU997'&&section&&section.canPlay===true&&quest&&visible,'puella_modern_story_locked');
  var list=s.userQuestAdventureList||[],row=owned('userQuestAdventureList','adventureId',match.contract.story);
  if(row&&row.skipped===skipped)return{profile:p,changed:false,body:{resultCode:'success',userQuestAdventureList:[clone(row)]}};
  if(!row){row={userId:owner,adventureId:match.contract.story,createdAt:stamp};list.push(row);}row.skipped=skipped;s.userQuestAdventureList=list;
  return{profile:p,changed:true,body:{resultCode:'success',userQuestAdventureList:[clone(row)]}};
 }

 return{enabled:enabled,project:project,refresh:refresh,register:register,admit:admit};
}));
