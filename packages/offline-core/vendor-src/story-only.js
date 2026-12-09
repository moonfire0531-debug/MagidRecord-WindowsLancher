/* SPDX-License-Identifier: GPL-3.0-only
 * Ordinary story-only transactions. Original QuestStoryOnly uses start/get/
 * result even though no native battle is launched. The witnessed NONE contract
 * is separate from Scene0 tickets and from QUEST encounter/settlement rules.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineStoryOnly=factory();
}(this,function(){
  'use strict';
  // Original archive start3200/get3202/result3203; repeat get252928/result252929.
  // This is the sole ordinary NONE quest in the current catalog. Unknown NONE
  // content is not silently granted a free battle or fabricated clear reward.
  var CONTRACTS={1034011:{sectionId:103401,story:'103401-1'}};
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function integer(x){return typeof x==='number'&&isFinite(x)&&Math.floor(x)===x&&Math.abs(x)<=9007199254740991;}
  function one(rows,key,id){var found=(rows||[]).filter(function(r){return r[key]===id;});if(found.length!==1)throw Error('story_only_missing_or_duplicate_'+key);return found[0];}
  function definition(c,id){
    var contract=(c.puellaHistoria&&c.puellaHistoria.modernContracts[id])||CONTRACTS[id],q=c.tables&&c.tables.questBattle&&c.tables.questBattle[id];
    if(ep6(Number(id))&&q)contract={sectionId:103306,story:'103306-'+(Number(id)-1033060)};
    if(!contract||!q)return null;
    var s=c.tables.section&&c.tables.section[q.sectionId];
    if(q.questBattleId!==Number(id)||q.sectionId!==contract.sectionId||q.startStory!==contract.story||
       q.questBattleType!=='NONE'||q.consumeType!=='NORMAL'||!s||s.questType!=='MAIN'||s.ap!==0||
       ['exp','cardExp','baseBondsPt','riche'].some(function(k){return q[k]!==0;})||
       ['needItemNum','ap','clearRewardCode','firstClearRewardCode'].some(function(k){return q[k]!==undefined&&q[k]!==0&&q[k]!=='';})||
       (ep6(Number(id))?(s.genericId!==33||s.genericIndex!==6||s.secret!=='k0jv8'||s.clearRewardCode!=='ITEM_PRESENTED_MONEY_5'||q.sectionIndex!==Number(id)-1033060||q.recordType!=='NONE'):s.clearRewardCode)||[1,2,3].some(function(i){return q['mission'+i]&&q['mission'+i]!=='NONE';}))throw Error('story_only_contract_changed');
    return q;
  }
  function progress(p,q){
    var owner=p.state.gameUser.userId,row=one(p.state.userQuestBattleList,'questBattleId',q.questBattleId),section=one(p.state.userSectionList,'sectionId',q.sectionId);
    if(row.userId!==owner||section.userId!==owner||section.canPlay!==true)throw Error('story_only_locked');
    if(row.clearCount!==undefined&&(!integer(row.clearCount)||row.clearCount<0))throw Error('story_only_invalid_clear_count');
    if(ep6(q.questBattleId)){
      if(owned(p.state.userSectionList,'sectionId',103305,owner).cleared!==true)throw Error('episode6_previous_section_not_cleared');
      for(var i=1033061;i<q.questBattleId;i++)if(owned(p.state.userQuestBattleList,'questBattleId',i,owner).cleared!==true)throw Error('episode6_previous_story_not_cleared');
    }
    return {row:row,section:section};
  }
  function ep6(id){return integer(id)&&id>=1033061&&id<=1033067;}
  function owned(rows,key,id,uid){var r=one(rows,key,id);if(r.userId!==uid)throw Error('episode6_foreign_progress');return r;}
  function episode6Access(profile,c,stamp){
    if(!c.tables.section[103306])return profile;
    var s=profile.state,uid=s.gameUser.userId,ss=s.userSectionList||[],newSection=ss.filter(function(r){return r.sectionId===103306;});
    if(newSection.length)return profile; // Never replace an old row, including a genuine completed section.
    var prior=ss.filter(function(r){return r.sectionId===103305;});
    if(prior.length!==1||prior[0].userId!==uid||prior[0].cleared!==true)return profile;
    var chapters=(s.userChapterList||[]).filter(function(r){return r.chapterId===33;});
    if(chapters.length!==1||chapters[0].userId!==uid)return profile;
    var old=s.userQuestBattleList||[],seen={},added=[],i;
    old.forEach(function(r){if(ep6(r.questBattleId)){if(seen[r.questBattleId]||r.userId!==uid)throw Error('episode6_invalid_existing_progress');seen[r.questBattleId]=true;}});
    for(i=1033061;i<=1033067;i++)if(!seen[i]){
      definition(c,i);added.push({userId:uid,questBattleId:i,cleared:false,clearCount:0,rewardDone:false,maxDamage:0,missionStatus1:'NONE',missionStatus2:'NONE',missionStatus3:'NONE',createdAt:stamp});}
    var p={},state={};Object.keys(profile).forEach(function(k){p[k]=profile[k];});Object.keys(s).forEach(function(k){state[k]=s[k];});p.state=state;
    state.userSectionList=ss.concat([{userId:uid,sectionId:103306,canPlay:true,cleared:false,createdAt:stamp}]);state.userQuestBattleList=old.concat(added);return p;
  }
  // The retail NONE page plays the suffixed script BEFORE quest/start. The retail
  // result records its separate, unsuffixed completion key. Never grant the quest
  // clear, AP, or the chapter reward from a playback registration.
  function registerEpisode6(saved,c,params,skipped,stamp){
    if(typeof params.adventureId!=='string')return null;
    var m=/^103306-([1-7])_k0jv8$/.exec(params.adventureId);
    if(!m)return null;
    var q=definition(c,1033060+Number(m[1]));
    if(!q||params.adventureId!==q.startStory+'_'+c.tables.section[q.sectionId].secret)return null;
    var p=episode6Access(saved.profile,c,stamp);
    progress(p,q);
    var list=p.state.userQuestAdventureList||[],key=params.adventureId;
    var rows=list.filter(function(r){return r.adventureId===key;});
    if(rows.length>1||(rows[0]&&rows[0].userId!==p.state.gameUser.userId))throw Error('story_only_invalid_adventure_owner');
    if(rows[0]&&rows[0].skipped===skipped)return {profile:p,changed:false,body:{resultCode:'success',userQuestAdventureList:[clone(rows[0])]}};
    var out=clone(p),items=out.state.userQuestAdventureList||(out.state.userQuestAdventureList=[]);
    var row=rows.length?items.filter(function(r){return r.adventureId===key;})[0]:null;
    if(!row){row={userId:out.state.gameUser.userId,adventureId:key,createdAt:stamp};items.push(row);}
    row.skipped=skipped;
    return {profile:out,changed:true,body:{resultCode:'success',userQuestAdventureList:[clone(row)]}};
  }
  function finishEpisode6(p,c,a,section,stamp,body,hydrate){
    var s=p.state,uid=s.gameUser.userId;
    if(section.cleared===true)return; // existing historical/preset receipt: do not issue the section reward again.
    var chapter=owned(s.userChapterList,'chapterId',33,uid),money=owned(s.userItemList,'itemId','PRESENTED_MONEY',uid);
    if(!integer(money.quantity)||money.quantity<0||!integer(money.quantity+5))throw Error('episode6_invalid_stone_balance');
    money.quantity+=5;a.record.clearReward='ITEM_PRESENTED_MONEY_5';
    section.cleared=true;section.clearedAt=stamp;if(!chapter.cleared){chapter.cleared=true;chapter.clearedAt=stamp;}
    if(!s.gameUser.lastClearedMainSectionId||s.gameUser.lastClearedMainSectionId<103306)s.gameUser.lastClearedMainSectionId=103306;
    if(!s.gameUser.lastClearedMainChapterId||s.gameUser.lastClearedMainChapterId<33)s.gameUser.lastClearedMainChapterId=33;
    body.gameUser=clone(s.gameUser);body.userQuestBattleResultList=[record(a.record,c)];body.userSectionList=hydrate('userSectionList',[section],c);
    body.userChapterList=hydrate('userChapterList',[chapter],c);body.userItemList=hydrate('userItemList',[money],c);
    // Actual title comes from the existing chapter-title save transaction. Mission 1033 is
    // claimable progress, not a second immediate currency or ticket grant.
    var rows=s.userTotalChallengeList||[],matched=rows.filter(function(r){return r.challengeId===1033;}),m=matched[0];
    if(matched.length>1||(m&&m.userId!==uid))throw Error('episode6_invalid_chapter_challenge');
    if(!m){m={userId:uid,challengeId:1033,clearedCount:0};rows.push(m);s.userTotalChallengeList=rows;}
    if(!m.receivedAt){if(!integer(m.clearedCount)||m.clearedCount<0)throw Error('episode6_invalid_chapter_challenge');m.clearedCount=Math.max(13,m.clearedCount);if(!m.clearedAt)m.clearedAt=stamp;body.userTotalChallengeList=hydrate('userTotalChallengeList',[m],c);}
  }
  function record(r,c){var out=clone(r);out.questBattle=clone(definition(c,r.questBattleId));return out;}
  function pack(body){var out=clone(body),data=out.webData||out;
    [['userQuestBattleResultList','questBattle'],['userQuestBattleList','questBattle'],['userSectionList','section']].forEach(function(pair){(data[pair[0]]||[]).forEach(function(r){delete r[pair[1]];});});return out;
  }
  function restore(body,c,hydrate){var out=clone(body),data=out.webData||out;
    if(data.userQuestBattleResultList)data.userQuestBattleResultList=data.userQuestBattleResultList.map(function(r){return record(r,c);});
    ['userQuestBattleList','userSectionList'].forEach(function(k){if(data[k])data[k]=hydrate(k,data[k],c);});return out;
  }
  function active(p){
    var a=p.battleSession;if(!a||a.kind!=='story-only')return null;
    if(!a.record||a.id!==a.record.id||a.record.userId!==p.state.gameUser.userId)throw Error('story_only_invalid_session_owner');
    return a;
  }
  function start(saved,c,params,stamp,id,now){
    var q=definition(c,params.questBattleId),a=active(saved.profile);
    if(!q){if(a)throw Error('another_story_in_progress');return null;}
    if(!integer(params.questBattleId)||params.deckType!==1||Object.keys(params).some(function(k){return ['questBattleId','deckType','timeStamp'].indexOf(k)<0;}))throw Error('story_only_invalid_start');
    var p=clone(ep6(q.questBattleId)?episode6Access(saved.profile,c,stamp):saved.profile);a=active(p);
    if(p.scene0Session||(p.battleSession&&!a))throw Error('battle_in_progress');
    if(a){if(a.record.questBattleId!==q.questBattleId)throw Error('another_story_in_progress');return {profile:p,changed:false,body:restore(a.startResponse,c)};}
    progress(p,q);
    var r={id:id,userId:p.state.gameUser.userId,questBattleId:q.questBattleId,level:p.state.gameUser.level,battleType:'NONE',questBattleStatus:'CREATED',follow:false,follower:false,exp:0,riche:0,helpBondsPt:0,createdAt:stamp};
    for(var i=1;i<=9;i++)r['bondsPt'+i]=0;
    for(i=1;i<=3;i++)r['clearedMission'+i]=false;
    ['diskAcceleNum','diskBlastNum','diskChargeNum','connectNum','skillNum','magiaNum','doppelNum','deadNum','continuedNum','enemyNum','turns','nativeClearTime','serverClearTime','chargeMax'].forEach(function(k){r[k]=0;});
    var body={resultCode:'success',userQuestBattleResultList:[record(r,c)]};
    // Use the shared active slot so every existing battle/reset/restore guard
    // remains effective. Never publish a gameUser native-resume pointer.
    p.battleSession={formatVersion:1,kind:'story-only',id:id,phase:'CREATED',record:r,quest:clone(q),startedAt:now,startResponse:pack(body)};
    return {profile:p,changed:true,body:body};
  }
  // Only skip an irrelevant handler for ordinary persisted data. Keep every
  // nonempty/malformed receipt and exotic JSON/accessor case on the old path.
  function inactiveProfile(p, checkReceipts) {
    if (!p || typeof p!=='object' || Array.isArray(p) || Object.getPrototypeOf(p)!==Object.prototype ||
        typeof MagiaNativeProfileJSON!=='function' || typeof MagiaNativeProfileJSON.dataOnly!=='function') return false;
    var own=Object.prototype.hasOwnProperty, descriptor=Object.getOwnPropertyDescriptor;
    var f=descriptor(p,'formatVersion'),s=descriptor(p,'state');
    if(!f || !f.enumerable || f.value!==1 || !s || !s.enumerable || !s.value) return false;
    var a=descriptor(p,'battleSession');
    if(a && (!a.enumerable || !own.call(a,'value')) || !a && 'battleSession' in p) return false;
    if(a && a.value){
      if(typeof a.value!=='object' || Array.isArray(a.value) || Object.getPrototypeOf(a.value)!==Object.prototype) return false;
      var k=descriptor(a.value,'kind');
      if(k && (!k.enumerable || !own.call(k,'value') || k.value==='story-only') || !k && 'kind' in a.value) return false;
    }
    if(checkReceipts){
      var r=descriptor(p,'storyOnlyReceipts');
      if(r && (!r.enumerable || !own.call(r,'value') ||
          r.value!==null && !(Array.isArray(r.value) && r.value.length===0)) || !r && 'storyOnlyReceipts' in p) return false;
    }
    // The existing native predicate rejects accessors/toJSON/cycles before the
    // shortcut. The original clone/error path remains authoritative otherwise.
    return MagiaNativeProfileJSON.dataOnly(p);
  }
  function get(saved,c,params,hydrate){
    var source=saved.profile;if(inactiveProfile(source,false))return null;
    var p=clone(source),a=active(p);if(!a)return null;
    if(params.userQuestBattleResultId!==a.id)throw Error('story_only_unknown_session');
    if(a.nativeResponse)return {profile:p,changed:false,body:restore(a.nativeResponse,c,hydrate)};
    var q=definition(c,a.record.questBattleId);progress(p,q);
    var acp=one(p.state.userStatusList,'statusId','ACP');if(acp.userId!==p.state.gameUser.userId)throw Error('story_only_invalid_status_owner');
    a.phase='LOTTERY';a.record.questBattleStatus='LOTTERY';a.record.usedAp=0;a.record.dropRewardCodes='';
    var body={battleType:'NONE',consumeDoppelMp:1500,limitMp:1500,noDamagedEnemies:false,
      playerList:[],waveList:[],artList:[],memoriaList:[],magiaList:[],connectList:[],doppelList:[],formationJsonObjectList:[],
      webData:{resultCode:'success',userStatusList:[clone(acp)],userQuestBattleResultList:[record(a.record,c)]}};
    a.nativeResponse=pack(body);return {profile:p,changed:true,body:body};
  }
  function result(saved,c,params,stamp,now,hydrate){
    var source=saved.profile;if(inactiveProfile(source,true))return null;
    var p=clone(source),receipts=p.storyOnlyReceipts||[],found=receipts.filter(function(r){return r.id===params.userQuestBattleResultId;});
    if(found.length>1)throw Error('story_only_duplicate_receipt');
    if(found.length){if(params.result!=='SUCCESSFUL')throw Error('story_only_result_changed');return {profile:p,changed:false,body:restore(found[0].response,c,hydrate)};}
    var a=active(p);if(!a)return null;
    if(params.userQuestBattleResultId!==a.id||a.phase!=='LOTTERY'||params.result!=='SUCCESSFUL')throw Error('story_only_invalid_result');
    var q=definition(c,a.record.questBattleId),prior=progress(p,q),row=prior.row,section=prior.section,first=row.cleared!==true;
    row.cleared=true;if(first)row.firstClearedAt=stamp;row.lastClearedAt=stamp;row.clearCount=(row.clearCount||0)+1;
    if(!integer(row.clearCount))throw Error('story_only_invalid_clear_count');
    if(first){row.maxDamage=0;row.rewardDone=false;for(var i=1;i<=3;i++)row['missionStatus'+i]='NONE';}
    a.record.questBattleStatus='SUCCESSFUL';a.record.serverClearTime=Math.max(0,Math.floor((now-a.startedAt)/1000));
    if(!integer(a.record.serverClearTime))throw Error('story_only_invalid_elapsed_time');
    var body={resultCode:'success',gameUser:clone(p.state.gameUser),userQuestBattleResultList:[record(a.record,c)],userQuestBattleList:hydrate('userQuestBattleList',[row],c)};
    if(first){
      if(ep6(q.questBattleId)){
        if(q.questBattleId===1033067)finishEpisode6(p,c,a,section,stamp,body,hydrate);
      }else{
        section.cleared=true;section.clearedAt=stamp;p.state.gameUser.lastClearedMainSectionId=q.sectionId;body.gameUser=clone(p.state.gameUser);
        body.userSectionList=hydrate('userSectionList',[section],c);
      }
      var adventures=p.state.userQuestAdventureList||[],matches=adventures.filter(function(r){return r.adventureId===q.startStory;});
      if(matches.length>1||(matches[0]&&matches[0].userId!==p.state.gameUser.userId))throw Error('story_only_invalid_adventure_owner');
      var adventure=matches[0];if(!adventure){adventure={userId:p.state.gameUser.userId,adventureId:q.startStory,skipped:false,createdAt:stamp};adventures.push(adventure);}
      p.state.userQuestAdventureList=adventures;body.userQuestAdventureList=[clone(adventure)];
    }
    receipts.push({id:a.id,response:pack(body)});p.storyOnlyReceipts=receipts;delete p.battleSession;
    return {profile:p,changed:true,body:body};
  }
  return {registerEpisode6:registerEpisode6,episode6Access:episode6Access,definition:definition,start:start,get:get,result:result,cacheResponse:pack};
}));
