/* SPDX-License-Identifier: GPL-3.0-only
 * Original scene0 story transactions, separate from native combat.
 * M206 admits all 18 indexed main sections (135 DAY entries); each transition
 * below is witnessed in a correlated quest/start -> get -> result archive chain.
 * Never import a captured account's tickets, completed stories or characters.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./scene0-pages'));
  else root.MagiaOfflineScene0Flow=factory(root.MagiaOfflineScene0Pages);
}(this,function(pages){
  'use strict';
  // Explicit observed section transitions, not section-ID arithmetic. Values
  // only create owned, uncleared progress; no archive account state is imported.
  // Comments are result-row references in the held response archive.
  var MAIN_TRANSITIONS={
    104201:[104202,104240,104250,104260], // 3019
    104202:[104203], // 98616
    104203:[104204], // 98665
    104204:[104205], // 52678
    104205:[104206], // 52781
    104206:[104207], // 52982
    104207:[104208], // 53024
    104208:[104209], // 53047
    104209:[104210], // 53188
    104210:[104211], // 53205
    104211:[104212], // 53237
    104212:[104213], // 53305
    104213:[104214], // 53413
    104214:[104215], // 53465
    104215:[104216], // 53522
    104216:[104217], // 53533
    104217:[104218], // 53554
    104218:[] // 53591 (final main section; no fabricated next section)
  };
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  // Store only mutable response fields. Masters are available from the bundled
  // catalog and otherwise repeat in every receipt and every active DAY response.
  // Keep all receipt IDs and result snapshots; do not raise the save-size limit
  // or drop retry protection. Old full responses remain readable during upgrade.
  var RESPONSE_MASTERS={userQuestBattleResultList:'questBattle',userQuestBattleList:'questBattle',userSectionList:'section',userChapterList:'chapter',userItemList:'item'};
  function packResponse(body){
    var out=clone(body),data=out.webData||out;
    Object.keys(RESPONSE_MASTERS).forEach(function(key){if(data[key])data[key].forEach(function(row){delete row[RESPONSE_MASTERS[key]];});});
    return out;
  }
  function restoreResponse(body,version,c,hydrate){
    var out=clone(body);if(version===undefined)return out;
    if(version!==2)throw Error('scene0_unknown_response_version');
    var data=out.webData||out;
    Object.keys(RESPONSE_MASTERS).forEach(function(key){if(!data[key])return;
      if(key==='userQuestBattleResultList')data[key]=data[key].map(function(row){return publicRecord(row,c);});
      else data[key]=hydrate(key,data[key],c);
    });return out;
  }
  function integer(x){return typeof x==='number'&&isFinite(x)&&Math.floor(x)===x&&Math.abs(x)<=9007199254740991;}
  function one(rows,key,id){var found=(rows||[]).filter(function(r){return r[key]===id;});if(found.length!==1)throw Error('scene0_missing_or_duplicate_'+key);return found[0];}
  function side(c,q){return pages.isSide(c.scene0Pages,q.sectionId);}
  function definition(c,id){var q=c.scene0Pages&&c.scene0Pages.tables.questBattle[id];return q&&(MAIN_TRANSITIONS[q.sectionId]||side(c,q))&&q.questBattleType==='NONE'?q:null;}
  function storyQuest(c,id){
    if(!c.scene0Pages)return null;
    var found=Object.keys(c.scene0Pages.tables.questBattle).map(function(k){return definition(c,k);}).filter(function(q){return q&&q.sceneZeroStoryIds.split(',').indexOf(id)>=0;});
    if(found.length>1)throw Error('scene0_duplicate_adventure_mapping');return found[0]||null;
  }
  function materialize(p,c){var projected=pages.project(p.state,c);Object.keys(projected).forEach(function(key){
    p.state[key]=projected[key].map(function(row){var out=clone(row);delete out.section;delete out.chapter;delete out.questBattle;return out;});
  });}
  function progress(p,q,c){
    var owner=p.state.gameUser.userId,rows=p.state.userQuestBattleList;
    var current=one(rows,'questBattleId',q.questBattleId),section=one(p.state.userSectionList,'sectionId',q.sectionId);
    if(current.userId!==owner||section.userId!==owner||section.canPlay!==true)throw Error('scene0_story_locked');
    if(side(c,q)){
      if(one(p.state.userSectionList,'sectionId',c.scene0Pages.initialSectionId).cleared!==true)throw Error('scene0_film1_required');
      return current;
    }
    var preceding=Object.keys(c.scene0Pages.tables.questBattle).map(function(k){return c.scene0Pages.tables.questBattle[k];}).filter(function(v){return v.sectionId===q.sectionId&&v.sectionIndex<q.sectionIndex;});
    preceding.forEach(function(v){var r=one(rows,'questBattleId',v.questBattleId);if(r.userId!==owner||r.cleared!==true)throw Error('scene0_previous_story_required');});
    return current;
  }
  function ticket(p,q,c){
    var expected=side(c,q)?'SCENEZERO_SIDE_TICKET':'SCENEZERO_PLAY_TICKET';
    if(q.consumeType!=='ITEM'||q.useItemId!==expected||!integer(q.needItemNum)||q.needItemNum<1)throw Error('scene0_unknown_cost');
    var r=one(p.state.userItemList,'itemId',q.useItemId);
    if(r.userId!==p.state.gameUser.userId||!integer(r.quantity)||r.quantity<q.needItemNum)throw Error('scene0_insufficient_ticket');return r;
  }
  function register(saved,c,params,skipped,stamp){
    var q=storyQuest(c,params.adventureId);if(!q)return null;
    var p=clone(saved.profile);materialize(p,c);var prior=progress(p,q,c);
    if(p.battleSession)throw Error('battle_in_progress');
    if(p.scene0Session&&p.scene0Session.record.questBattleId!==q.questBattleId)throw Error('another_story_in_progress');
    // QuestStoryOnly settles a side story before playing/registering it. An
    // uncleared side story registration must not stand in for that settlement.
    if(side(c,q)&&prior.cleared!==true)throw Error('scene0_side_settlement_required');
    if(!prior.cleared&&!(p.scene0Session&&p.scene0Session.phase==='LOTTERY'))ticket(p,q,c);
    var rows=p.state.userQuestAdventureList||[],found=rows.filter(function(r){return r.adventureId===params.adventureId;});
    if(found.length>1||(found[0]&&found[0].userId!==p.state.gameUser.userId))throw Error('scene0_invalid_adventure_owner');
    var r=found[0];if(r&&r.skipped===skipped)return {profile:p,changed:false,body:{resultCode:'success',userQuestAdventureList:[clone(r)]}};
    if(!r){r={userId:p.state.gameUser.userId,adventureId:params.adventureId,createdAt:stamp};rows.push(r);}
    r.skipped=skipped;p.state.userQuestAdventureList=rows;
    return {profile:p,changed:true,body:{resultCode:'success',userQuestAdventureList:[clone(r)]}};
  }
  function publicRecord(record,c){var r=clone(record);r.questBattle=clone(definition(c,r.questBattleId));return r;}
  function start(saved,c,params,stamp,id){
    var q=definition(c,params.questBattleId);if(!q)return null;
    if(!integer(params.questBattleId)||params.deckType!==1||Object.keys(params).some(function(k){return ['questBattleId','deckType','timeStamp'].indexOf(k)<0;}))throw Error('scene0_invalid_start');
    var p=clone(saved.profile),active=p.scene0Session;
    if(p.battleSession)throw Error('battle_in_progress');
    if(active){if(active.record.questBattleId!==q.questBattleId)throw Error('another_story_in_progress');return {profile:p,body:restoreResponse(active.startResponse,active.responseVersion,c),changed:false};}
    materialize(p,c);var replay=progress(p,q,c).cleared===true;if(!replay)ticket(p,q,c);
    if(!side(c,q))q.sceneZeroStoryIds.split(',').forEach(function(story){var r=one(p.state.userQuestAdventureList,'adventureId',story);if(r.userId!==p.state.gameUser.userId)throw Error('scene0_invalid_adventure_owner');});
    var r={id:id,userId:p.state.gameUser.userId,questBattleId:q.questBattleId,level:p.state.gameUser.level,battleType:'NONE',questBattleStatus:'CREATED',follow:false,follower:false,exp:0,riche:0,helpBondsPt:0,createdAt:stamp};
    for(var i=1;i<=9;i++)r['bondsPt'+i]=0;
    for(i=1;i<=3;i++)r['clearedMission'+i]=false;
    ['diskAcceleNum','diskBlastNum','diskChargeNum','connectNum','skillNum','magiaNum','doppelNum','deadNum','continuedNum','enemyNum','turns','nativeClearTime','serverClearTime','chargeMax'].forEach(function(k){r[k]=0;});
    var body={resultCode:'success',userQuestBattleResultList:[publicRecord(r,c)]};
    p.scene0Session={id:id,phase:'CREATED',replay:replay,record:r,responseVersion:2,startResponse:packResponse(body)};
    return {profile:p,body:body,changed:true};
  }
  // Only skip an irrelevant handler for ordinary persisted data. Keep every
  // nonempty/malformed receipt and exotic JSON/accessor case on the old path.
  function inactiveProfile(p, checkReceipts) {
    if (!p || typeof p!=='object' || Array.isArray(p) || Object.getPrototypeOf(p)!==Object.prototype ||
        typeof MagiaNativeProfileJSON!=='function' || typeof MagiaNativeProfileJSON.dataOnly!=='function') return false;
    var own=Object.prototype.hasOwnProperty, descriptor=Object.getOwnPropertyDescriptor;
    var f=descriptor(p,'formatVersion'),s=descriptor(p,'state');
    if(!f || !f.enumerable || f.value!==1 || !s || !s.enumerable || !s.value) return false;
    var a=descriptor(p,'scene0Session');
    if(a && (!a.enumerable || !own.call(a,'value')) || !a && 'scene0Session' in p) return false;
    if(a && a.value) return false;
    if(checkReceipts){
      var r=descriptor(p,'scene0Receipts');
      if(r && (!r.enumerable || !own.call(r,'value') ||
          r.value!==null && !(Array.isArray(r.value) && r.value.length===0)) || !r && 'scene0Receipts' in p) return false;
    }
    // The existing native predicate rejects accessors/toJSON/cycles before the
    // shortcut. The original clone/error path remains authoritative otherwise.
    return MagiaNativeProfileJSON.dataOnly(p);
  }
  function get(saved,c,params,hydrate){
    var source=saved.profile;if(inactiveProfile(source,false))return null;
    var p=clone(source),active=p.scene0Session;if(!active)return null;
    if(params.userQuestBattleResultId!==active.id)throw Error('scene0_unknown_session');
    if(active.nativeResponse)return {profile:p,body:restoreResponse(active.nativeResponse,active.responseVersion,c,hydrate),changed:false};
    var q=definition(c,active.record.questBattleId),prior=progress(p,q,c),items=[];
    // The original cleared DAY button uses the same start/get/result chain.
    // Replays acknowledge that chain without charging or replaying first-clear effects.
    if(active.replay===true){if(prior.cleared!==true)throw Error('scene0_replay_not_cleared');}
    else{var item=ticket(p,q,c);item.quantity-=q.needItemNum;items.push(item);}
    active.phase='LOTTERY';active.record.questBattleStatus='LOTTERY';active.record.dropRewardCodes='';
    var body={battleType:'NONE',consumeDoppelMp:1500,limitMp:1500,noDamagedEnemies:false,
      playerList:[],waveList:[],artList:[],memoriaList:[],magiaList:[],connectList:[],doppelList:[],formationJsonObjectList:[],
      webData:{resultCode:'success',userQuestBattleResultList:[publicRecord(active.record,c)],userItemList:hydrate('userItemList',items,c)}};
    // These are owned, initially uncleared records, not the TSV account's state.
    (side(c,q)?[]:[['userSectionList','section'],['userQuestBattleList','questBattle'],['userChapterList','chapter']]).forEach(function(spec){
      var k=spec[0],kind=spec[1];body.webData[k]=hydrate(k,p.state[k].filter(function(r){return !!c.scene0Pages.tables[kind][r[kind+'Id']];}),c);
    });
    active.startResponse=packResponse(active.startResponse);active.responseVersion=2;
    active.nativeResponse=packResponse(body);return {profile:p,body:body,changed:true};
  }
  function result(saved,c,params,stamp,hydrate,advance){
    var source=saved.profile;if(inactiveProfile(source,true))return null;
    var p=clone(source),receipts=p.scene0Receipts||[],found=receipts.filter(function(r){return r.id===params.userQuestBattleResultId;});
    if(found.length>1)throw Error('scene0_duplicate_receipt');
    if(found.length){
      if(params.result!=='SUCCESSFUL')throw Error('scene0_result_changed');
      var replayBody=restoreResponse(found[0].response,found[0].responseVersion,c,hydrate);
      // Mission claims can occur after this quest result receipt. Keep the old
      // battle/ticket receipt, but never send an already-claimed film mission
      // back to the frontend as an unclaimed historical snapshot.
      if(replayBody.userLimitedChallengeList&&c.scene0Missions){
        replayBody.userLimitedChallengeList=replayBody.userLimitedChallengeList.map(function(old){
          if(!Object.prototype.hasOwnProperty.call(c.scene0Missions.challenges,old.challengeId))return old;
          var current=one(p.state.userLimitedChallengeList,'challengeId',old.challengeId);
          if(current.userId!==p.state.gameUser.userId)throw Error('scene0_invalid_mission_receipt_owner');
          var row=clone(current);row.challenge=clone(c.tables.challenge[old.challengeId]);if(old.viewType!==undefined)row.viewType=old.viewType;row.update=true;return row;
        });
      }
      return {profile:p,body:replayBody,changed:false};
    }
    var a=p.scene0Session;if(!a)return null;
    if(params.userQuestBattleResultId!==a.id||a.phase!=='LOTTERY'||params.result!=='SUCCESSFUL')throw Error('scene0_invalid_result');
    var q=definition(c,a.record.questBattleId),row=progress(p,q,c),section=one(p.state.userSectionList,'sectionId',q.sectionId),previousIds={};
    p.state.userQuestBattleList.forEach(function(r){previousIds[r.questBattleId]=true;});
    if(a.replay===true&&row.cleared!==true)throw Error('scene0_replay_not_cleared');
    if(a.replay!==true){row.cleared=true;row.firstClearedAt=stamp;row.lastClearedAt=stamp;row.clearCount=(row.clearCount||0)+1;row.maxDamage=0;row.rewardDone=false;}
    var all=Object.keys(c.scene0Pages.tables.questBattle).filter(function(k){return c.scene0Pages.tables.questBattle[k].sectionId===q.sectionId;});
    var changedSections=[];
    if(a.replay!==true&&all.every(function(k){return one(p.state.userQuestBattleList,'questBattleId',Number(k)).cleared===true;})){
      section.cleared=true;section.clearedAt=stamp;changedSections.push(section);
      (MAIN_TRANSITIONS[q.sectionId]||[]).forEach(function(id){if(!p.state.userSectionList.some(function(r){return r.sectionId===id;})){
        var s={userId:p.state.gameUser.userId,sectionId:id,canPlay:true,cleared:false,createdAt:stamp};p.state.userSectionList.push(s);changedSections.push(s);
      }});materialize(p,c);
    }
    a.record.questBattleStatus='SUCCESSFUL';
    var body={resultCode:'success',gameUser:clone(p.state.gameUser),userQuestBattleResultList:[publicRecord(a.record,c)],
      userQuestBattleList:hydrate('userQuestBattleList',p.state.userQuestBattleList.filter(function(r){return r.questBattleId===q.questBattleId||!previousIds[r.questBattleId];}),c)};
    if(changedSections.length)body.userSectionList=hydrate('userSectionList',changedSections,c);
    // Qualify the original limited mission in the same result/receipt commit.
    if(typeof advance==='function')advance(p,q.questBattleId,body);
    receipts.forEach(function(r){if(r.responseVersion===undefined){r.response=packResponse(r.response);r.responseVersion=2;}});
    receipts.push({id:a.id,responseVersion:2,response:packResponse(body)});p.scene0Receipts=receipts;delete p.scene0Session;
    return {profile:p,body:body,changed:true};
  }
  // Recovery is explicit. Registration never discards another DAY, and a paid
  // LOTTERY keeps its original ID/ticket debit until the existing result path.
  function recovery(saved,c,params,action,stamp,hydrate){
    var p=saved.profile,a=p.scene0Session,owner=p.state.gameUser.userId,bid=params.userQuestBattleResultId;
    if(action==='cancel'&&typeof bid==='string'&&bid===p.canceledScene0PreparationId&&(!a||a.id!==bid))
      return {changed:false,profile:p,body:{resultCode:'success'}};
    if(!a){
      if(action==='restart'&&(p.scene0Receipts||[]).some(function(r){return r.id===bid;})){
        var settled=result(saved,c,{userQuestBattleResultId:bid,result:'SUCCESSFUL'},stamp,hydrate);
        settled.body.offlineScene0Recovery={userQuestBattleResultId:bid,settled:true};return settled;
      }
      return null;
    }
    function valid(ok){if(!ok)throw Error('offline_recovery_state_mismatch');}
    valid(!p.battleSession&&!p.state.gameUser.userQuestBattleResultId&&typeof a.id==='string'&&a.id.length>0&&
      a.record&&a.record.id===a.id&&a.record.userId===owner&&a.record.battleType==='NONE'&&
      (a.phase==='CREATED'||a.phase==='LOTTERY')&&a.record.questBattleStatus===a.phase&&typeof a.replay==='boolean'&&
      a.startResponse&&!(p.scene0Receipts||[]).some(function(r){return r.id===a.id;}));
    var q=definition(c,a.record.questBattleId);valid(q);
    var start=restoreResponse(a.startResponse,a.responseVersion,c,hydrate),starts=start.userQuestBattleResultList;
    valid(starts&&starts.length===1&&starts[0].id===a.id&&starts[0].userId===owner&&
      starts[0].questBattleId===q.questBattleId&&starts[0].battleType==='NONE'&&starts[0].questBattleStatus==='CREATED');
    var prior=progress(p,q,c);valid(!a.replay||prior.cleared===true);
    if(!side(c,q))q.sceneZeroStoryIds.split(',').forEach(function(id){valid(one(p.state.userQuestAdventureList,'adventureId',id).userId===owner);});
    if(a.phase==='CREATED')valid(!Object.prototype.hasOwnProperty.call(a,'nativeResponse'));
    else{
      valid(a.nativeResponse);var native=restoreResponse(a.nativeResponse,a.responseVersion,c,hydrate),rows=native.webData&&native.webData.userQuestBattleResultList;
      valid(native.battleType==='NONE'&&rows&&rows.length===1&&rows[0].id===a.id&&rows[0].userId===owner&&
        rows[0].questBattleId===q.questBattleId&&rows[0].questBattleStatus==='LOTTERY');
      var items=native.webData.userItemList;
      valid(Array.isArray(items)&&(a.replay?items.length===0:items.length===1&&items[0].itemId===q.useItemId&&items[0].userId===owner&&integer(items[0].quantity)&&items[0].quantity>=0));
    }
    if(action==='check')return {changed:false,profile:p,body:{resultCode:'success',pendingBattle:{
      userQuestBattleResultId:a.id,questBattleId:q.questBattleId,scene0StoryOnly:true,
      preparationOnly:a.phase==='CREATED',recoveryEpoch:0}}};
    valid(bid===a.id&&(params.recoveryEpoch===undefined||params.recoveryEpoch===0));
    if(action==='cancel'){
      valid(a.phase==='CREATED');p=clone(p);delete p.scene0Session;p.canceledScene0PreparationId=a.id;
      return {changed:true,profile:p,body:{resultCode:'success'}};
    }
    valid(action==='restart');
    // Resume through the original QuestStoryOnly screen. This preserves story
    // playback, side-story ordering and special chapter/present callbacks.
    return {changed:false,profile:p,body:{resultCode:'success',
      userQuestBattleResultList:[publicRecord(a.record,c)],
      userQuestBattleList:hydrate('userQuestBattleList',[prior],c),
      userSectionList:hydrate('userSectionList',[one(p.state.userSectionList,'sectionId',q.sectionId)],c),
      userChapterList:hydrate('userChapterList',[one(p.state.userChapterList,'chapterId',c.scene0Pages.tables.section[q.sectionId].genericId)],c),
      offlineScene0Recovery:{userQuestBattleResultId:a.id,questBattleId:q.questBattleId,settled:false}}};
  }
  return {definition:definition,storyQuest:storyQuest,register:register,start:start,get:get,result:result,recovery:recovery};
}));
