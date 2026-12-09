/* SPDX-License-Identifier: GPL-3.0-only
 * Original REG_ACC protocol. Owned state and native results, not preset clears.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./battle'),require('./settlement'),require('./content-clock'),require('./museum-missions'),require('./museum-history'));
  else root.MagiaOfflineMuseum=factory(root.MagiaOfflineBattle,root.MagiaOfflineSettlement,root.MagiaOfflineContentClock,root.MagiaOfflineMuseumMissions,root.MagiaOfflineMuseumHistory);
}(this,function(battle,settlement,clock,missions,history){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function nat(n){if(typeof n!=='number'||!isFinite(n)||Math.floor(n)!==n||n<0||n>9007199254740991)throw Error('invalid_museum_number');return n;}
  function one(rows,key,id){var a=(rows||[]).filter(function(x){return x[key]===id;});if(a.length!==1)throw Error('missing_or_duplicate_museum_'+key);return a[0];}
  function enabled(c){return !!(c.museum&&c.museum.policy==='indexed-regular-accomplish-v1');}
  function event(p,c,now){
    if(!enabled(c))return null;
    var rows=c.museum.events.filter(function(e){return e.regularEventType==='ACCOMPLISH'&&clock.inPeriod(e,clock.time(p,now));});
    if(rows.length>1)throw Error('overlapping_museum_events');return rows[0]||null;
  }
  function ids(c){return Object.keys(c.museum.tables.questBattle).map(Number).sort(function(a,b){return Number(c.museum.tables.questBattle[a].parameterMap.FLOOR)-Number(c.museum.tables.questBattle[b].parameterMap.FLOOR);});}
  function project(profile,c,now,ownedOverlay){
    if(!enabled(c))return profile;
    var e=event(profile,c,now);if(!e)return profile;
    var p=ownedOverlay?profile:clone(profile),s=p.state,owner=s.gameUser.userId,stamp=s.gameUser.createdAt||clock.format(now);
    ['section','questBattle'].forEach(function(type){
      var list='user'+type[0].toUpperCase()+type.slice(1)+'List',key=type+'Id';s[list]=s[list]||[];
      // Local to this projection and list. Preserve strict numeric matching,
      // duplicates and master/owned order; never cache across requests/profiles.
      var index=null;
      Object.keys(c.museum.tables[type]).forEach(function(id){
        // Keep the original filter error contract for malformed non-array lists.
        if(!Array.isArray(s[list]))s[list].filter(function(r){return r[key]===Number(id);});
        if(index===null){
          index=Object.create(null);
          s[list].forEach(function(r){
            var value=r[key];if(typeof value!=='number'||value!==value)return;
            var lookup='$'+value,found=index[lookup];
            if(found)found.count++;else index[lookup]={first:r,count:1};
          });
        }
        var numeric=Number(id),lookup='$'+numeric,found=numeric===numeric?index[lookup]:null;
        if(found&&(found.count>1||found.first.userId!==owner))throw Error('invalid_museum_owned_progress');
        if(found)return;
        var row={userId:owner,createdAt:stamp,cleared:false};row[key]=Number(id);
        if(type==='section')row.canPlay=true;
        else{row.rewardDone=false;row.clearCount=0;row.maxDamage=0;for(var i=1;i<=3;i++)row['missionStatus'+i]='NONE';}
        s[list].push(row);
        if(numeric===numeric)index[lookup]={first:row,count:1};
      });
    });
    var decks=(s.userDeckList||[]).filter(function(d){return d.deckType===81;});
    if(decks.length>1)throw Error('duplicate_museum_deck');
    if(!decks.length){
      var normal=(s.userDeckList||[]).filter(function(d){return d.deckType===11;})[0];
      if(normal)s.userDeckList.push({userId:owner,deckType:81,formationSheetId:normal.formationSheetId,createdAt:stamp});
    }
    return p;
  }
  function state(p,e){
    var saved=p.museumEvents&&p.museumEvents[String(e.regularEventId)];
    if(saved&&saved.userId!==p.state.gameUser.userId)throw Error('foreign_museum_state');
    return saved||{userId:p.state.gameUser.userId,regularEventId:e.regularEventId,deckType:81,chara:[]};
  }
  // Enemy keys are session-local. Carry HP by frozen wave/position/identity,
  // never by callback order or by subtracting reported total damage (heals exist).
  function enemyLayout(native,id){
    var out=[],seen={};
    native.waveList.forEach(function(w,wi){w.enemyList.forEach(function(x,ei){
      var key=wi+':'+x.pos+':'+x.cardId+':'+x.miniCharId;
      if(seen[key])throw Error('duplicate_museum_enemy_identity');seen[key]=true;
      out.push({key:key,wave:wi,pos:x.pos,cardId:x.cardId,miniCharId:x.miniCharId,hp:nat(x.hp),
        hpRemain:nat(x.hpStart),enemyKey:id+'-w'+wi+'-e'+ei});
      if(x.hpStart>x.hp)throw Error('invalid_museum_enemy_start_hp');
    });});return out;
  }
  function resultEnemies(active,params){
    var rows=enemyLayout(active.native,active.id),seen={},visited=nat(params.totalWave);
    if(visited>active.native.waveList.length||!Array.isArray(params.enemyList))throw Error('invalid_museum_result_enemies');
    params.enemyList.forEach(function(x){
      if(!x||typeof x.enemyKey!=='string'||seen[x.enemyKey])throw Error('duplicate_or_invalid_museum_result_enemy');seen[x.enemyKey]=true;
      var found=rows.filter(function(r){return r.enemyKey===x.enemyKey;});
      if(found.length!==1||found[0].wave>=visited)throw Error('unknown_museum_result_enemy');
      var r=found[0];if(nat(x.hpRemain)>r.hp||nat(x.mpRemain)>active.native.limitMp)throw Error('invalid_museum_enemy_remaining');
      if((r.wave<visited-1||params.result==='SUCCESSFUL')&&x.hpRemain!==0)throw Error('living_completed_museum_enemy');
      r.hpRemain=x.hpRemain;
    });
    rows.forEach(function(r){
      if(r.wave<visited-1||params.result==='SUCCESSFUL')r.hpRemain=0;
      // Completed waves may be omitted by native; the current wave's living
      // bodies must be present. Unvisited waves retain their frozen start HP.
      else if(r.wave===visited-1&&r.hp>0&&!seen[r.enemyKey])throw Error('missing_museum_result_enemy');
      delete r.enemyKey;
    });return rows;
  }
  function checkedCarry(value,p,e,qid,native){
    if(!value||value.version!==1||value.userId!==p.state.gameUser.userId||value.regularEventId!==e.regularEventId||value.questBattleId!==qid||(value.museumPeriodKey||null)!==(e.museumPeriodKey||null)||!Array.isArray(value.rows))throw Error('foreign_or_invalid_museum_enemy_carry');
    var expected=enemyLayout(native,''),seen={};if(expected.length!==value.rows.length)throw Error('museum_enemy_layout_changed');
    value.rows.forEach(function(r){var match=expected.filter(function(x){return x.key===r.key;});
      if(seen[r.key]||match.length!==1)throw Error('museum_enemy_layout_changed');seen[r.key]=true;
      ['wave','pos','cardId','miniCharId','hp'].forEach(function(k){if(r[k]!==match[0][k])throw Error('museum_enemy_layout_changed');});
      if(nat(r.hpRemain)>r.hp)throw Error('invalid_museum_enemy_carry_hp');
    });return clone(value);
  }
  function carryFor(p,c,e,qid){
    var saved=state(p,e),encounter=c.museum.encounters[String(qid)],progress=one(p.state.userQuestBattleList,'questBattleId',qid);
    if(progress.cleared)return null;
    if(saved.enemyCarry&&saved.enemyCarry[String(qid)])return checkedCarry(saved.enemyCarry[String(qid)],p,e,qid,encounter.native);
    var retained=p.museumHistory&&p.museumHistory.legacy2037EnemyCarry;if(!e.museumPeriodKey&&retained&&retained.questBattleId===qid)return checkedCarry(retained,p,e,qid,encounter.native);
    // R5 old-save repair: only the unique latest owned FAILED receipt for the
    // current unfinished floor. A GET can project it; the next start persists
    // it atomically, without a separate migration commit or changing allies.
    var receipts=p.battleReceipts||[],latest=receipts[receipts.length-1],record=(p.state.userQuestBattleResultList||[])[0];
    if(!latest||!record||latest.id!==record.id||record.questBattleId!==qid||record.userId!==p.state.gameUser.userId||record.questBattleStatus!=='FAILED'||latest.museumEventId!==e.regularEventId||(latest.museumPeriodKey||null)!==(e.museumPeriodKey||null))return null;
    if(receipts.filter(function(r){return r.id===latest.id;}).length!==1)throw Error('ambiguous_museum_legacy_receipt');
    var responseRows=latest.response&&latest.response.userQuestBattleResultList,rr=responseRows&&responseRows[0],params=JSON.parse(latest.requestKey);
    if(!rr||rr.id!==record.id||rr.questBattleId!==qid||rr.userId!==record.userId||rr.questBattleStatus!=='FAILED'||params.userQuestBattleResultId!==record.id||params.result!=='FAILED')throw Error('invalid_museum_legacy_receipt');
    return {version:1,userId:record.userId,regularEventId:e.regularEventId,questBattleId:qid,sourceReceiptId:latest.id,
      migration:'latest-uncompleted-failed-receipt-v1',rows:resultEnemies({id:latest.id,native:encounter.native},params)};
  }
  function captureLegacy(p,c){var e=(c.museum.events||[]).filter(function(e){return e.regularEventId===2037;})[0];if(!e)return null;var qid=ids(c).filter(function(id){var r=(p.state.userQuestBattleList||[]).filter(function(x){return x.questBattleId===id;})[0];return !r||r.cleared!==true;})[0];if(!qid||!(p.state.userQuestBattleList||[]).some(function(r){return r.questBattleId===qid;}))return null;var value=carryFor(p,c,e,qid);return value&&value.migration?value:null;}
  function applyEnemyCarry(native,value){
    if(!value)return;
    enemyLayout(native,'').forEach(function(r){var saved=one(value.rows,'key',r.key),enemy=one(native.waveList[r.wave].enemyList,'pos',r.pos);enemy.hpStart=saved.hpRemain;});
  }
  function page(p,c,now){
    var e=event(p,c,now);if(!e)throw Error('museum_not_in_period');
    var saved=state(p,e),header=clone(saved),previews=clone(c.museum.previews);delete header.chara;delete header.enemyCarry;
    ids(c).forEach(function(qid){var carried=carryFor(p,c,e,qid);if(!carried)return;
      carried.rows.forEach(function(row){var wave=previews[String(qid)][row.wave],enemy=one(wave.enemyList,'pos',row.pos);
        if(enemy.hp!==row.hp||enemy.miniCharId!==row.miniCharId)throw Error('museum_preview_identity_changed');enemy.hpStart=row.hpRemain;
      });
    });
    return {regularEventList:[clone(e)],userRegularEventAccomplish:header,
      userRegularEventAccomplishCharaList:clone(saved.chara),questBattlePreviewJsonMap:previews};
  }
  function handlesQuest(c,qid){return enabled(c)&&Object.prototype.hasOwnProperty.call(c.museum.tables.questBattle,String(qid));}
  function handlesResult(p,id){return !!(p.battleSession&&p.battleSession.id===id&&p.battleSession.museumEventId)||
    (p.battleReceipts||[]).some(function(r){return r.id===id&&r.museumEventId;});}
  function start(saved,c,params,now,id){
    var p=project(saved.profile,c,now),active=p.battleSession,key=settlement.requestKey(params);
    if(p.scene0Session)throw Error('another_story_in_progress');
    if(active){
      if(!active.museumEventId||active.intent!==JSON.stringify([params.questBattleId,params.deckType]))throw Error('another_battle_in_progress');
      if(active.request!==key)throw Error('battle_start_request_changed');
      return {profile:p,body:clone(active.startResponse),changed:false};
    }
    var e=event(p,c,now);if(!e)throw Error('museum_not_in_period');
    if(params.deckType!==81||typeof params.questBattleId!=='number')throw Error('invalid_museum_request');
    var s=p.state,owner=s.gameUser.userId,q=clone(c.tables.questBattle[String(params.questBattleId)]);
    var eligible=ids(c).filter(function(qid){return one(s.userQuestBattleList,'questBattleId',qid).cleared!==true;});
    if(eligible[0]!==q.questBattleId)throw Error('museum_floor_locked_or_cleared');
    var encounter=c.museum.encounters[String(q.questBattleId)];if(!encounter)throw Error('museum_native_data_not_available');
    if(q.consumeType!=='NONE'||c.tables.section[String(q.sectionId)].questType!=='REG_ACC')throw Error('invalid_museum_master');
    if(one(s.userSectionList,'sectionId',q.sectionId).canPlay!==true)throw Error('museum_section_locked');
    var deck=one(s.userDeckList,'deckType',81),carry=state(p,e),seen={},members=0;
    if(deck.userId!==owner)throw Error('foreign_museum_deck');
    for(var i=1;i<=10;i++)if(deck['userCardId'+i]){
      var card=one(s.userCardList,'id',deck['userCardId'+i]),chara=c.tables.card[String(card.cardId)].charaNo;
      if(card.userId!==owner||card.level<40||seen[chara])throw Error('museum_member_not_eligible');seen[chara]=true;members++;
      var old=carry.chara.filter(function(r){return r.charaId===chara;});
      if(old.length>1||(old[0]&&old[0].userId!==owner))throw Error('invalid_museum_chara');
      if(old[0]&&old[0].isRetired)throw Error('museum_member_retired');
    }
    if(!members)throw Error('museum_level40_member_required');
    Object.keys(params).forEach(function(k){
      if(['questBattleId','deckType','timeStamp'].indexOf(k)>=0)return;
      if(/^(userCardId|questPositionId)[1-9]$/.test(k)&&params[k]===deck[k])return;
      if(/^userPieceId0[1-9][1-4]$/.test(k)&&Object.prototype.hasOwnProperty.call(deck,k)&&params[k]===deck[k])return;
      throw Error('unsupported_museum_start_parameter_'+k);
    });
    // NONE missions are protocol defaults, not fabricated achievement grants.
    for(i=1;i<=3;i++)if(q['mission'+i]===undefined)q['mission'+i]='NONE';
    var stamp=clock.format(now),record=battle.emptyRecord(s,q,deck,id,stamp),native=clone(encounter.native);
    var enemyCarry=carryFor(p,c,e,q.questBattleId);applyEnemyCarry(native,enemyCarry);
    if(enemyCarry){carry.enemyCarry=carry.enemyCarry||{};carry.enemyCarry[String(q.questBattleId)]=enemyCarry;}
    var generated=battle.makePlayers(s,c,deck,{normalParty:true,maxPlayers:5,formationSheetIds:Object.keys(c.tables.formationSheet).map(Number)},record);
    var dependencies=encounter.dependencies;
    ['art','memoria','connect','magia','doppel','formationJsonObject'].forEach(function(type){
      var list=type+'List',idKey=type==='formationJsonObject'?'formationId':type+'Id';
      (dependencies[list]||[]).forEach(function(value){
        var prev=generated[list].filter(function(x){return x[idKey]===value[idKey];});
        // Labels may already be Chinese; compare executable fields and retain
        // the generated localized definition rather than overwriting its text.
        if(prev.length){
          var a=clone(prev[0]),b=clone(value);delete a.name;delete b.name;delete a.description;delete b.description;
          if(settlement.requestKey(a)!==settlement.requestKey(b))throw Error('conflicting_museum_dependency');
        }
        if(!prev.length)generated[list].push(clone(value));
      });
      native[list]=generated[list];
    });
    native.playerList=generated.playerList;
    native.playerList.forEach(function(player){
      var prior=carry.chara.filter(function(r){return r.charaId===player.charId;})[0];
      player.hpStart=player.hp-(prior?nat(prior.damage):0);player.mpStart=prior?nat(prior.mp):0;
      if(player.hpStart<=0||player.mpStart>native.limitMp)throw Error('museum_member_not_eligible');
    });
    native.scenario.sheetType=generated.sheetType;native.scenario.formationPositionList=generated.formationPositionList;
    native.userName=s.user.loginName;
    native.waveList.forEach(function(w,wi){w.enemyList.forEach(function(enemy,ei){enemy.enemyKey=id+'-w'+wi+'-e'+ei;});});
    var plan={formatVersion:1,exp:0,riche:0,yell:0,cards:{},dropRewards:[],rankTable:clone(c.battle.economy.rankTable),completedStories:q.startStory?[q.startStory]:[]};
    native.playerList.forEach(function(player){plan.cards[String(player.pos)]={exp:0,bondsBase:0,bondsTotal:0};});
    var publicRow=clone(record);publicRow.questBattle=clone(q);
    var body={resultCode:'success',userQuestBattleResultList:[publicRow]};
    // Preserve original UI reward fields; suppress only the frozen entitlement.
    var claimed=c.museum.claimedQuestRewards&&c.museum.claimedQuestRewards[q.questBattleId];if(claimed){if(claimed.first)q.firstClearRewardCodes='';if(claimed.mission)delete q.missionRewardCode;}
    p.battleSession={formatVersion:1,id:id,intent:JSON.stringify([q.questBattleId,81]),request:key,phase:'CREATED',
      record:record,native:native,quest:q,usedAp:0,rewardPlan:plan,startResponse:clone(body),museumEventId:e.regularEventId,museumMissionContentTime:clock.format(clock.time(p,now))};
    p.museumEvents=p.museumEvents||{};p.museumEvents[String(e.regularEventId)]=clone(carry);
    if(!p.museumEvents[String(e.regularEventId)].createdAt)p.museumEvents[String(e.regularEventId)].createdAt=stamp;
    return {profile:p,body:body,changed:true};
  }
  function get(saved,c,params,now){return battle.get(saved,c,params,now);}
  // The original RecoverView submits {} to accomplishCure, offers HP recovery
  // once per event, and consumes header.cureAt plus the returned chara rows.
  // No cure response was captured; MP preservation follows its HP-only contract.
  function cure(saved,c,params,now){
    Object.keys(params).forEach(function(k){if(k!=='timeStamp')throw Error('unsupported_museum_cure_parameter');});
    var e=event(saved.profile,c,now);if(!e)throw Error('museum_not_in_period');
    if(saved.profile.battleSession||saved.profile.scene0Session)throw Error('battle_in_progress');
    var p=project(saved.profile,c,now),carry=clone(state(p,e));
    function response(){var header=clone(carry);delete header.chara;return {resultCode:'success',userRegularEventAccomplish:header,userRegularEventAccomplishCharaList:clone(carry.chara)};}
    if(carry.cureAt)return {profile:p,body:response(),changed:false};
    if(e.parameterMap&&String(e.parameterMap.CURE_COUNT)==='0')throw Error('museum_cure_disabled');
    if(ids(c).every(function(id){return one(p.state.userQuestBattleList,'questBattleId',id).cleared===true;}))throw Error('museum_all_floors_cleared');
    if(!carry.chara.some(function(r){return r.isRetired||nat(r.damage)>0;}))throw Error('museum_no_recovery_needed');
    carry.chara.forEach(function(r){
      if(r.userId!==p.state.gameUser.userId||r.regularEventId!==e.regularEventId)throw Error('foreign_museum_chara');
      nat(r.mp);r.damage=0;r.isRetired=false;
    });
    carry.cureAt=clock.format(now);p.museumEvents=p.museumEvents||{};p.museumEvents[String(e.regularEventId)]=carry;
    return {profile:p,body:response(),changed:true};
  }
  function result(saved,c,params,now){
    var prior=(saved.profile.battleReceipts||[]).filter(function(r){return r.id===params.userQuestBattleResultId;});
    if(prior.length)return settlement.apply(saved,c,params,now);
    var active=saved.profile.battleSession;if(!active||!active.museumEventId)throw Error('unknown_museum_session');
    // Successful original callbacks may omit enemyList. Failure needs explicit
    // per-enemy remaining HP; never manufacture carry from aggregate damage.
    var enemies=params.result==='FAILED'||params.enemyList!==undefined?resultEnemies(active,params):null;
    params.playerList.forEach(function(row){if(nat(row.mpRemain)>active.native.limitMp)throw Error('invalid_museum_result_mp');});
    var tx=settlement.apply(saved,c,params,now),p=tx.profile,s=p.state,carry=p.museumEvents[String(active.museumEventId)];
    params.playerList.forEach(function(row){
      var player=one(active.native.playerList,'pos',row.pos),found=carry.chara.filter(function(r){return r.charaId===player.charId;});
      if(found.length>1)throw Error('duplicate_museum_chara');
      var entry=found[0];if(!entry){entry={userId:s.gameUser.userId,regularEventId:active.museumEventId,charaId:player.charId,createdAt:clock.format(now)};carry.chara.push(entry);}
      entry.damage=row.hp-row.hpRemain;entry.mp=row.mpRemain;entry.isRetired=row.hpRemain===0;
    });
    var qkey=String(active.quest.questBattleId);
    if(params.result==='FAILED'){
      carry.enemyCarry=carry.enemyCarry||{};
      carry.enemyCarry[qkey]={version:1,userId:s.gameUser.userId,regularEventId:active.museumEventId,
        questBattleId:active.quest.questBattleId,sourceReceiptId:active.id,rows:enemies};
    }else if(carry.enemyCarry){delete carry.enemyCarry[qkey];if(!Object.keys(carry.enemyCarry).length)delete carry.enemyCarry;}
    if(params.result==='SUCCESSFUL')s.gameUser.reachingAccomplish=Math.max(s.gameUser.reachingAccomplish||0,Number(active.quest.parameterMap.FLOOR));
    tx.body.gameUser=clone(s.gameUser);
    missions.advance(p,c,active.quest.questBattleId,params.result==='SUCCESSFUL',active.museumMissionContentTime||clock.format(clock.time(saved.profile,now)),now,tx.body);
    var receipt=p.battleReceipts[p.battleReceipts.length-1];receipt.museumEventId=active.museumEventId;receipt.response=settlement.cacheResponse(tx.body);
    return tx;
  }
  return history.wrap({captureLegacy:captureLegacy,enabled:enabled,project:project,page:page,handlesQuest:handlesQuest,handlesResult:handlesResult,start:start,get:get,result:result,cure:cure});
}));
