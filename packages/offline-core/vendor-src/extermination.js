/* SPDX-License-Identifier: GPL-3.0-only
 * Original five-team EXTERMINATION lifecycle; combat stays in the native engine.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./battle'),require('./settlement'),require('./content-clock'),require('./extermination-progress'),require('./native-continue'));
  else root.MagiaOfflineExtermination=factory(root.MagiaOfflineBattle,root.MagiaOfflineSettlement,root.MagiaOfflineContentClock,root.MagiaOfflineExterminationProgress,root.MagiaOfflineNativeContinue);
}(this,function(battle,settlement,clock,progress,nativeContinue){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function nat(x){if(typeof x!=='number'||!isFinite(x)||Math.floor(x)!==x||x<0||x>9007199254740991)throw Error('invalid_extermination_number');return x;}
  function one(rows,key,id){var found=(rows||[]).filter(function(r){return r[key]===id;});if(found.length!==1)throw Error('missing_or_duplicate_extermination_'+key);return found[0];}
  function enabled(c){return !!(c.extermination&&c.extermination.policy==='indexed-extermination-original-v1');}
  function event(p,c,now){
    if(!enabled(c))return null;
    var rows=c.extermination.events.filter(function(e){return e.regularEventType==='EXTERMINATION'&&(!c.activityOverrideScope||!c.activityOverrideScope.exterminationEventId||e.regularEventId===c.activityOverrideScope.exterminationEventId)&&clock.inPeriod(e,clock.time(p,now));});
    if(rows.length>1)throw Error('overlapping_extermination_events');return rows[0]||null;
  }
  function requiredEvent(p,c,now){var e=event(p,c,now);if(!e)throw Error('extermination_not_in_period');return e;}
  function state(p,e){
    var st=p.exterminationEvents&&p.exterminationEvents[String(e.regularEventId)];
    if(st&&st.header.userId!==p.state.gameUser.userId)throw Error('foreign_extermination_state');
    return st||{header:{userId:p.state.gameUser.userId,regularEventId:e.regularEventId,inChallenging:false}};
  }
  function keep(p,e,st){p.exterminationEvents=p.exterminationEvents||{};p.exterminationEvents[String(e.regularEventId)]=st;}
  function inactive(p){if(p.battleSession||p.scene0Session)throw Error('battle_or_story_in_progress');}
  function project(profile,c,now,ownedOverlay){
    var e=event(profile,c,now);if(!e)return profile;
    var p=ownedOverlay===true?profile:clone(profile),s=p.state,owner=s.gameUser.userId,stamp=clock.format(now),ds=e.regularEventExtermination.difficultyList;
    // A pending native result owns its original event's decks even if the
    // content date changes. Receipts and quest progress already use event IDs.
    var deckEvent=p.battleSession&&p.battleSession.exterminationEventId||e.regularEventId;
    var prior=p.exterminationDeckEventId||2038;
    p.exterminationDecks=p.exterminationDecks||{};
    if(prior!==deckEvent){
      p.exterminationDecks[String(prior)]=(s.userDeckList||[]).filter(function(d){return d.deckType>=71&&d.deckType<=75;}).map(clone);
      var target=p.exterminationDecks[String(deckEvent)]||[];
      target.forEach(function(d){if(d.userId!==owner||d.deckType<71||d.deckType>75)throw Error('foreign_extermination_deck_bank');});
      s.userDeckList=(s.userDeckList||[]).filter(function(d){return d.deckType<71||d.deckType>75;}).concat(clone(target));
    }
    p.exterminationDeckEventId=deckEvent;
    ['section','questBattle'].forEach(function(type){
      var list='user'+type[0].toUpperCase()+type.slice(1)+'List',key=type+'Id';s[list]=s[list]||[];
      var ids=Object.keys(c.extermination.tables[type]),seen=null;
      // Small saves keep the original matching strategy. Index only substantial progress lists.
      if(s[list].length>=512&&ids.length){
        seen=Object.create(null);
        ids.forEach(function(id){seen[Number(id)]=1;});
        s[list].forEach(function(x){
          var n=x[key];
          if(typeof n!=='number'||n!==n||seen[n]===undefined)return;
          seen[n]=seen[n]===1&&x.userId===owner?2:3;
        });
      }
      ids.forEach(function(id){
        if(seen){
          var n=Number(id);
          if(seen[n]===3)throw Error('foreign_or_duplicate_extermination_progress');
          if(seen[n]===2)return;
          // As in the sequential original, a previously inserted numeric alias is visible.
          if(n===n)seen[n]=2;
        }else{
          var rows=s[list].filter(function(x){return x[key]===Number(id);});
          if(rows.length>1||(rows.length&&rows[0].userId!==owner))throw Error('foreign_or_duplicate_extermination_progress');
          if(rows.length)return;
        }
        var row={userId:owner,createdAt:stamp,cleared:false};row[key]=Number(id);
        if(type==='section')row.canPlay=false;
        else{row.rewardDone=false;row.clearCount=0;row.maxDamage=0;for(var j=1;j<=3;j++)row['missionStatus'+j]='NONE';}
        s[list].push(row);
      });
    });
    ds.forEach(function(d,i){one(s.userSectionList,'sectionId',d.sectionId).canPlay=i===0||one(s.userSectionList,'sectionId',ds[i-1].sectionId).cleared===true;});
    s.userDeckList=s.userDeckList||[];
    for(var i=1;i<=5;i++){
      var rows=s.userDeckList.filter(function(d){return d.deckType===70+i;});
      if(rows.length>1||(rows.length&&rows[0].userId!==owner))throw Error('foreign_or_duplicate_extermination_deck');
      if(!rows.length)s.userDeckList.push({userId:owner,deckType:70+i,formationSheetId:111,createdAt:stamp});
    }
    return p;
  }
  function page(p,c,now){
    var e=requiredEvent(p,c,now),st=state(p,e),out={regularEventList:[clone(e)],userRegularEventExtermination:clone(st.header),rentalPieceSetList:rentals(p,c,now)};
    if(st.cycle)out.userRegularEventExterminationDifficulty=clone(st.cycle);
    return out;
  }
  function rentals(p,c,now){
    var e=event(p,c,now),ids={};if(!e)return [];
    Object.keys(c.extermination.tables.questBattle).forEach(function(k){var q=c.extermination.tables.questBattle[k];if(q.regularEventId===e.regularEventId&&q.rentalPieceSetId1)ids[q.rentalPieceSetId1]=true;});
    return Object.keys(ids).filter(function(id){return !!c.extermination.rentalPieceSets[id];}).map(function(id){return clone(c.extermination.rentalPieceSets[id]);});
  }
  function register(saved,c,params,skipped,now){
    if(!enabled(c)||!c.extermination.events.some(function(e){return e.startStoryId===params.adventureId;}))return null;
    inactive(saved.profile);var p=clone(saved.profile),e=requiredEvent(p,c,now),s=p.state;
    if(e.startStoryId!==params.adventureId||!progress.entryEligible(s.userCardList))throw Error('extermination_story_not_unlocked');
    Object.keys(params).forEach(function(k){if(['adventureId','timeStamp'].indexOf(k)<0)throw Error('invalid_extermination_story_parameter');});
    s.userQuestAdventureList=s.userQuestAdventureList||[];
    var rows=s.userQuestAdventureList.filter(function(r){return r.adventureId===params.adventureId;});
    if(rows.length>1||(rows.length&&rows[0].userId!==s.gameUser.userId))throw Error('foreign_or_duplicate_extermination_story');
    var row=rows[0]||{userId:s.gameUser.userId,adventureId:params.adventureId,createdAt:clock.format(now)};
    if(rows.length&&row.skipped===skipped)return {profile:p,body:{resultCode:'success',userQuestAdventureList:[clone(row)]},changed:false};
    if(!rows.length)s.userQuestAdventureList.push(row);row.skipped=skipped;
    return {profile:p,body:{resultCode:'success',userQuestAdventureList:[clone(row)]},changed:true};
  }
  function select(saved,c,params,now){
    Object.keys(params).forEach(function(k){if(['difficultyId','timeStamp'].indexOf(k)<0)throw Error('invalid_extermination_select_parameter');});
    inactive(saved.profile);var p=project(saved.profile,c,now),e=requiredEvent(p,c,now),st=clone(state(p,e)),s=p.state;
    if(!progress.entryEligible(s.userCardList))throw Error('extermination_five_rank4_cards_required');
    var d=progress.difficulty(e,s.userSectionList,clock.time(p,now),params.difficultyId);
    if(st.header.inChallenging){
      if(st.header.currentDifficultyId===d.difficultyId)return {profile:p,body:{resultCode:'success'},changed:false};
      throw Error('extermination_challenge_in_progress');
    }
    var all=e.regularEventExtermination.difficultyList.every(function(x){return one(s.userSectionList,'sectionId',x.sectionId).cleared===true;});
    if(!all&&one(s.userSectionList,'sectionId',d.sectionId).cleared)throw Error('extermination_difficulty_already_cleared');
    st.header.currentDifficultyId=d.difficultyId;st.header.inChallenging=true;
    st.cycle=progress.initial(e.regularEventId,d.difficultyId);st.cycle.userId=s.gameUser.userId;st.cycle.createdAt=clock.format(now);
    keep(p,e,st);return {profile:p,body:{resultCode:'success'},changed:true};
  }
  function unconquer(saved,c,params,now){
    Object.keys(params).forEach(function(k){if(['index','timeStamp'].indexOf(k)<0)throw Error('invalid_extermination_unconquer_parameter');});
    inactive(saved.profile);var p=clone(saved.profile),e=requiredEvent(p,c,now),st=clone(state(p,e));
    if(!st.header.inChallenging||!st.cycle)throw Error('extermination_no_active_challenge');
    // The original request has no operation token. Repeated release of the
    // already-open same outer slot is a no-op, never a reward/clear reset.
    if(params.index>=1&&params.index<=4&&nat(params.index)===params.index&&st.cycle['battle'+params.index+'Status']==='CANPLAY')return {profile:p,body:{resultCode:'success'},changed:false};
    st.cycle=progress.unconquer(st.cycle,params.index);keep(p,e,st);
    return {profile:p,body:{resultCode:'success'},changed:true};
  }
  function retire(saved,c,params,now){
    Object.keys(params).forEach(function(k){if(k!=='timeStamp')throw Error('invalid_extermination_retire_parameter');});
    inactive(saved.profile);var p=clone(saved.profile),e=requiredEvent(p,c,now),st=clone(state(p,e));
    var owner=p.state.gameUser.userId;
    if(!e.regularEventExtermination.difficultyList.every(function(d){var rows=(p.state.userSectionList||[]).filter(function(r){return r.sectionId===d.sectionId;});return rows.length===1&&rows[0].userId===owner&&rows[0].cleared===true;}))throw Error('extermination_retire_all_difficulties_required');
    // The original template shows this action only after all five difficulties
    // are cleared. Match that condition at the local route, not only in the UI.
    // The original confirmation discards this stage's conquest state and
    // returns to Top. Permanent quest clears/rewards and owned teams survive.
    // An already-ended challenge is a no-op, including a repeated request.
    if(!st.header.inChallenging)return {profile:p,body:{resultCode:'success'},changed:false};
    if(!st.cycle||st.cycle.userId!==p.state.gameUser.userId||st.cycle.regularEventId!==e.regularEventId||st.cycle.difficultyId!==st.header.currentDifficultyId)throw Error('extermination_cycle_changed');
    st.header.inChallenging=false;delete st.cycle;keep(p,e,st);
    return {profile:p,body:{resultCode:'success'},changed:true};
  }
  function members(deck){var out=[];for(var i=1;i<=10;i++)if(deck['userCardId'+i])out.push(deck['userCardId'+i]);return out;}
  function validateDecks(before,after,c,requests,now){
    if(!requests.some(function(r){return r.deckType>=71&&r.deckType<=75;}))return;
    var e=requiredEvent(before,c,now),st=state(before,e),owner=after.state.gameUser.userId;
    if(!st.header.inChallenging||!st.cycle)throw Error('extermination_no_active_challenge');
    // Original starts 60692/60766 reuse three owned memoria instances after
    // the first team conquered. Only characters are occupied across teams;
    // battle.makePlayers still validates every active team's equipment.
    var cards={};
    for(var i=1;i<=5;i++)if(st.cycle['battle'+i+'Status']==='CONQUERED'){
      var old=one(before.state.userDeckList,'deckType',70+i),next=one(after.state.userDeckList,'deckType',70+i);
      if(settlement.requestKey(old)!==settlement.requestKey(next))throw Error('extermination_conquered_deck_locked');
      members(old).forEach(function(id){var row=one(before.state.userCardList,'id',id);cards[c.tables.card[String(row.cardId)].charaNo]=true;});
    }
    requests.forEach(function(r){
      if(r.deckType<71||r.deckType>75)return;
      var d=one(after.state.userDeckList,'deckType',r.deckType);
      if(d.userId!==owner)throw Error('foreign_extermination_deck');
      if(st.cycle['battle'+(d.deckType-70)+'Status']==='CONQUERED')return;
      if(members(d).length>5)throw Error('extermination_party_too_large');
      members(d).forEach(function(id){var card=one(after.state.userCardList,'id',id);if(card.userId!==owner||card.enabled!==true||card.cardId%10<4||cards[c.tables.card[String(card.cardId)].charaNo])throw Error('extermination_member_not_available');});
    });
  }
  function handlesResult(p,id){return !!(p.battleSession&&p.battleSession.id===id&&p.battleSession.exterminationEventId)||(p.battleReceipts||[]).some(function(r){return r.id===id&&r.exterminationEventId;});}
  function start(saved,c,params,now,id){
    var p=project(saved.profile,c,now),key=settlement.requestKey(params),active=p.battleSession;
    if(p.scene0Session)throw Error('another_story_in_progress');
    if(active){
      if(!active.exterminationEventId||active.request!==key)throw Error('another_battle_in_progress');
      return {profile:p,body:clone(active.startResponse),changed:false};
    }
    var e=requiredEvent(p,c,now),st=clone(state(p,e)),s=p.state;
    if(!progress.entryEligible(s.userCardList))throw Error('extermination_five_rank4_cards_required');
    if(!st.header.inChallenging||!st.cycle)throw Error('extermination_no_active_challenge');
    var d=progress.difficulty(e,s.userSectionList,clock.time(p,now),st.header.currentDifficultyId),
      original=c.extermination.tables.questBattle[String(params.questBattleId)];
    if(!original||original.sectionId!==d.sectionId||params.deckType!==70+original.sectionIndex)throw Error('invalid_extermination_battle_request');
    progress.assertPlayable(st.cycle,original.sectionIndex);
    var deck=one(s.userDeckList,'deckType',params.deckType),q=clone(c.tables.questBattle[String(params.questBattleId)]);
    validateDecks(p,p,c,[{deckType:deck.deckType}],now);
    Object.keys(params).forEach(function(k){
      if(['questBattleId','deckType','timeStamp'].indexOf(k)>=0)return;
      // Archived original requests contain stale support hints, but all 187
      // native inputs have only owned non-helper players. Do not import them.
      if(['helperUserId','helperUserCardId','helpAttributeId'].indexOf(k)>=0&&typeof params[k]==='string')return;
      if(/^(userCardId|questPositionId|rentalPieceSetId)[1-5]$/.test(k)&&deck[k]===params[k])return;
      if(/^userPieceId0[1-5][1-4]$/.test(k)&&deck[k]===params[k])return;
      throw Error('unsupported_extermination_start_parameter_'+k);
    });
    var seen={};members(deck).forEach(function(id){var card=one(s.userCardList,'id',id),chara=c.tables.card[String(card.cardId)].charaNo;if(seen[chara])throw Error('duplicate_extermination_character');seen[chara]=true;});
    for(var i=1;i<=3;i++)q['mission'+i]='NONE';
    var previous=one(s.userQuestBattleList,'questBattleId',q.questBattleId),encounter=progress.encounter(c,q.questBattleId,previous.cleared!==true),native=encounter.native,
      record=battle.emptyRecord(s,q,deck,id,clock.format(now));record.battleType='EXTERMINATION_EVENT';
    nativeContinue.prepare(native,c,q.questBattleId);
    var generated=battle.makePlayers(s,c,deck,{normalParty:true,maxPlayers:5,formationSheetIds:Object.keys(c.tables.formationSheet).map(Number),exterminationQuestId:q.questBattleId},record);
    // Selected period only; attach historical extra effects to the actual
    // equipped native skill, not global piece masters or other event bodies.
    var bonuses=c.extermination.playerMemoriaBonuses&&c.extermination.playerMemoriaBonuses[String(e.regularEventId)];
    if(bonuses)generated.memoriaList.forEach(function(skill){
      var additions=bonuses[String(skill.memoriaId)];if(!additions)return;
      additions.forEach(function(a){
        var prior=generated.artList.filter(function(x){return x.artId===a.artId;});
        if(prior.length&&settlement.requestKey(prior[0])!==settlement.requestKey(a))throw Error('conflicting_extermination_period_art');
        if(!prior.length)generated.artList.push(clone(a));
        if(skill.artList.indexOf(a.artId)<0)skill.artList.push(a.artId);
      });
    });
    ['art','memoria','connect','magia','doppel','formationJsonObject'].forEach(function(type){
      var list=type+'List',idKey=type==='formationJsonObject'?'formationId':type+'Id';
      (encounter.dependencies[list]||[]).forEach(function(value){
        var old=generated[list].filter(function(x){return x[idKey]===value[idKey];});
        if(old.length){var a=clone(old[0]),b=clone(value);delete a.name;delete b.name;delete a.description;delete b.description;if(settlement.requestKey(a)!==settlement.requestKey(b))throw Error('conflicting_extermination_native_dependency');}
        else generated[list].push(clone(value));
      });native[list]=generated[list];
    });
    native.playerList=generated.playerList;native.scenario.sheetType=generated.sheetType;native.scenario.formationPositionList=generated.formationPositionList;native.userName=s.user.loginName;
    native.waveList.forEach(function(w,wi){w.enemyList.forEach(function(enemy,ei){enemy.enemyKey=id+'-w'+wi+'-e'+ei;});});
    var plan={formatVersion:1,exp:0,riche:0,yell:0,cards:{},dropRewards:[],rankTable:clone(c.battle.economy.rankTable),completedStories:[]};
    native.playerList.forEach(function(player){plan.cards[String(player.pos)]={exp:0,bondsBase:0,bondsTotal:0};});
    if(q.sectionIndex===5){
      var ds=e.regularEventExtermination.difficultyList,idx=ds.indexOf(ds.filter(function(x){return x.difficultyId===d.difficultyId;})[0]),next=ds[idx+1];
      plan.sectionRule={sectionId:q.sectionId,requiredQuestIds:Object.keys(c.extermination.tables.questBattle).map(Number).filter(function(id){return c.extermination.tables.questBattle[String(id)].sectionId===q.sectionId;}),clearRewardCode:c.tables.section[String(q.sectionId)].clearRewardCode,unlock:{chapterIds:[],sectionIds:next?[next.sectionId]:[],questBattleIds:[]}};
    }
    var publicRow=clone(record);publicRow.questBattle=clone(q);var body={resultCode:'success',userQuestBattleResultList:[publicRow]};
    p.battleSession={formatVersion:1,id:id,intent:JSON.stringify([q.questBattleId,deck.deckType]),request:key,phase:'CREATED',record:record,native:native,quest:q,usedAp:0,rewardPlan:plan,startResponse:clone(body),exterminationEventId:e.regularEventId,exterminationDifficultyId:d.difficultyId,exterminationIndex:q.sectionIndex};
    keep(p,e,st);return {profile:p,body:body,changed:true};
  }
  function completeRewards(p,c,e,body,now){
    var s=p.state,owner=s.gameUser.userId,stamp=clock.format(now);
    e.regularEventExtermination.completeRewardCodes.split(',').forEach(function(code){
      var item=/^ITEM_(.+)_(\d+)$/.exec(code),title=/^TITLE_(\d+)$/.exec(code);
      if(item){
        var master=c.tables.item[item[1]],rows=(s.userItemList||[]).filter(function(r){return r.itemId===item[1];});
        if(!master||rows.length>1||(rows.length&&rows[0].userId!==owner))throw Error('invalid_extermination_complete_item');
        var row=rows[0]||{userId:owner,itemId:item[1],environmentId:'COMMON',quantity:0,total:0,createdAt:stamp};
        row.quantity=nat(nat(row.quantity)+nat(Number(item[2])));if(!rows.length)s.userItemList.push(row);
        var delta=clone(row);delta.item=clone(master);body.userItemList=(body.userItemList||[]).filter(function(r){return r.itemId!==row.itemId;});body.userItemList.push(delta);
      }else if(title){
        var id=Number(title[1]),tm=c.tables.title&&c.tables.title[String(id)];if(!tm)throw Error('missing_extermination_complete_title');
        s.userTitleList=s.userTitleList||[];var ts=s.userTitleList.filter(function(r){return r.titleId===id;});
        if(ts.length>1||(ts.length&&ts[0].userId!==owner))throw Error('invalid_extermination_title_owner');
        if(!ts.length){var tr={userId:owner,titleId:id,createdAt:stamp};s.userTitleList.push(tr);var reply=clone(tr);reply.title=clone(tm);body.userTitleList=(body.userTitleList||[]).concat([reply]);}
      }else throw Error('unsupported_extermination_complete_reward');
    });
  }
  function result(saved,c,params,now){
    if((saved.profile.battleReceipts||[]).some(function(r){return r.id===params.userQuestBattleResultId;}))return settlement.apply(saved,c,params,now);
    var active=saved.profile.battleSession;if(!active||!active.exterminationEventId)throw Error('unknown_extermination_session');
    var e=one(c.extermination.events,'regularEventId',active.exterminationEventId),st=clone(state(saved.profile,e));
    if(!st.header.inChallenging||st.cycle.difficultyId!==active.exterminationDifficultyId)throw Error('extermination_cycle_changed');
    params.playerList.forEach(function(row){if(nat(row.mpRemain)>active.native.limitMp)throw Error('invalid_extermination_result_mp');});
    var ds=e.regularEventExtermination.difficultyList,allBefore=ds.every(function(d){return one(saved.profile.state.userSectionList,'sectionId',d.sectionId).cleared===true;});
    var tx=settlement.apply(saved,c,params,now);st.cycle=progress.outcome(st.cycle,active.exterminationIndex,params.result==='SUCCESSFUL');
    if(st.cycle.cleared)st.header.inChallenging=false;keep(tx.profile,e,st);
    if(!allBefore&&ds.every(function(d){return one(tx.profile.state.userSectionList,'sectionId',d.sectionId).cleared===true;}))completeRewards(tx.profile,c,e,tx.body,now);
    var receipt=tx.profile.battleReceipts[tx.profile.battleReceipts.length-1];receipt.exterminationEventId=e.regularEventId;receipt.response=settlement.cacheResponse(tx.body);
    return tx;
  }
  return {enabled:enabled,project:project,page:page,rentals:rentals,register:register,select:select,unconquer:unconquer,retire:retire,validateDecks:validateDecks,handlesResult:handlesResult,start:start,get:battle.get,result:result};
}));
