/* SPDX-License-Identifier: GPL-3.0-only
 * Free-rank Mirrors progression and BP. This is shared per-profile logic, not
 * a second account-specific dispatcher. Native battle validation/transaction
 * receipts belong to the arena lifecycle caller; this module does not save.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineArenaProgress=factory();
}(this,function(){
  'use strict';
  var OWN=Object.prototype.hasOwnProperty;
  function clone(v){if(v&&v.formatVersion===1&&v.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(v);return JSON.parse(JSON.stringify(v));}
  function nat(v){if(typeof v!=='number'||!isFinite(v)||Math.floor(v)!==v||v<0||v>9007199254740991)throw Error('invalid_arena_number');return v;}
  function time(ms){nat(ms);return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function config(catalog){
    var r=catalog.arena;
    if(!r||r.policy!=='indexed-free-rank-v1'||!r.classes||!r.bp||r.bp.checkPeriod!==60||r.bp.periodicPoint!==1)throw Error('missing_arena_rules');
    return r;
  }
  function definition(catalog,type){
    var d=config(catalog).classes[type];
    if(!d||d.arenaBattleFreeRankClass!==type)throw Error('unknown_arena_class');
    return d;
  }
  function owner(state){
    if(!state.gameUser||typeof state.gameUser.userId!=='string'||!state.gameUser.userId)throw Error('missing_arena_owner');
    return state.gameUser.userId;
  }
  function cleared(state,id){
    var rows=(state.userSectionList||[]).filter(function(r){return r.sectionId===id;}),uid=owner(state);
    if(rows.length>1||(rows.length&&rows[0].userId!==uid))throw Error('invalid_arena_section');
    return rows.length===1&&rows[0].cleared===true;
  }
  function unlocked(state){return cleared(state,101205);}
  function readAdventure(state,id){
    var rows=(state.userQuestAdventureList||[]).filter(function(r){return r.adventureId===id;}),uid=owner(state);
    if(rows.length>1||(rows.length&&rows[0].userId!==uid))throw Error('invalid_arena_adventure');
    return rows.length===1;
  }
  function classModel(catalog,type){
    var d=clone(definition(catalog,type));
    d.bonusRewardList=[];
    if(d.bonusRewardCodes){
      if(d.bonusRewardCodes!=='ITEM_PRESENTED_MONEY_25')throw Error('unsupported_arena_reward');
      var item=catalog.tables.item.PRESENTED_MONEY;
      if(!item)throw Error('missing_arena_reward_item');
      d.bonusRewardList.push({presentType:'ITEM',quantity:25,itemId:'PRESENTED_MONEY',item:clone(item),displayName:item.name});
    }
    if(d.openConditionSectionId){
      var section=catalog.tables.section[String(d.openConditionSectionId)];
      if(!section)throw Error('missing_arena_gate_section');
      var chapter=catalog.tables.chapter[String(section.genericId)];
      if(!chapter)throw Error('missing_arena_gate_chapter');
      d.openConditionSection=clone(section);d.openConditionChapter=clone(chapter);
      d.openConditionSection.openConditionChapter=clone(chapter);
    }
    return d;
  }
  function project(state,catalog,now){
    config(catalog);var uid=owner(state),a;
    if(state.userArenaBattle){
      a=clone(state.userArenaBattle);
      if(a.userId!==uid)throw Error('foreign_arena_progress');
      nat(a.freeRankArenaPoint);definition(catalog,a.currentFreeRankClassType);
    }else{
      a={userId:uid,freeRankArenaPoint:0,currentFreeRankClassType:'FREE_RANK_1',
        rankingArenaPoint:0,currentRankingTotalBattleCount:0,currentRankMatchTotalBattleCount:0,createdAt:time(now)};
    }
    var d=definition(catalog,a.currentFreeRankClassType);
    // Rehydrate shared master/localized text; old account models are not a
    // permanent copy of obsolete assets. Do not change earned points or names.
    a.currentFreeRankClass=classModel(catalog,a.currentFreeRankClassType);
    delete a.previousFreeRankClass;delete a.nextFreeRankClass;
    if(d.prevClass)a.previousFreeRankClass=classModel(catalog,d.prevClass);
    if(d.nextClass)a.nextFreeRankClass=classModel(catalog,d.nextClass);
    return a;
  }
  function canEnter(state,catalog,now){
    if(!unlocked(state))return false;
    var a=project(state,catalog,now),d=a.currentFreeRankClass;
    return a.currentFreeRankClassType==='FREE_RANK_1'||readAdventure(state,d.storyId)||
      !d.openConditionSectionId||cleared(state,d.openConditionSectionId);
  }
  function register(saved,catalog,id,skip,now){
    if(typeof id!=='string'||typeof skip!=='boolean')throw Error('invalid_arena_story');
    var matches=Object.keys(config(catalog).classes).filter(function(k){return definition(catalog,k).storyId===id;});
    if(matches.length!==1)throw Error('unknown_arena_story');
    if(saved.battleSession)throw Error('battle_in_progress');
    var profile=clone(saved),s=profile.state,a=project(s,catalog,now),prior=readAdventure(s,id);
    if(!prior&&(id!==a.currentFreeRankClass.storyId||!canEnter(s,catalog,now)))throw Error('arena_story_locked');
    var rows=s.userQuestAdventureList||(s.userQuestAdventureList=[]),row=rows.filter(function(r){return r.adventureId===id;})[0],changed=false;
    if(!row){row={userId:owner(s),adventureId:id,skipped:false,createdAt:time(now)};rows.push(row);changed=true;}
    // A replay never removes an existing skip/read marker or grants items.
    if(skip&&!row.skipped){row.skipped=true;changed=true;}
    return {changed:changed,profile:profile,body:{resultCode:'success',userQuestAdventureList:[clone(row)]}};
  }
  function oneStatus(rows,id,uid){
    var found=rows.filter(function(r){return r.statusId===id;});
    if(found.length!==1||found[0].userId!==uid)throw Error('invalid_arena_bp_status');
    nat(found[0].point);return found[0];
  }
  function statuses(state,catalog,now){
    var rule=config(catalog).bp,uid=owner(state);nat(now);
    if(!Array.isArray(state.userStatusList))throw Error('missing_arena_bp_status');
    var rows=clone(state.userStatusList),bp=oneStatus(rows,'BTP',uid),max=oneStatus(rows,'MAX_BTP',uid).point;
    if(max<1)throw Error('invalid_arena_bp_max');
    if(typeof bp.checkedAt!=='string'||!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(bp.checkedAt))throw Error('invalid_arena_bp_time');
    var prior=Date.parse(bp.checkedAt.replace(/\//g,'-').replace(' ','T')+'Z');
    if(!isFinite(prior)||time(prior)!==bp.checkedAt)throw Error('invalid_arena_bp_time');
    bp.checkPeriod=rule.checkPeriod;bp.periodicPoint=rule.periodicPoint;
    if(now<prior)return rows;
    if(bp.point>=max){bp.checkedAt=time(now);return rows;}
    var period=rule.checkPeriod*60000,elapsed=Math.floor((now-prior)/period);
    bp.point=Math.min(max,bp.point+elapsed*rule.periodicPoint);
    bp.checkedAt=time(bp.point>=max?now:prior+elapsed*period);return rows;
  }
  function debit(state,catalog,now){
    var rows=statuses(state,catalog,now),bp=oneStatus(rows,'BTP',owner(state));
    if(bp.point<1)throw Error('insufficient_bp');
    bp.point--;return rows;
  }
  function nextWins(previous,status){
    nat(previous);if(previous>7)throw Error('invalid_arena_streak');
    if(['WIN','LOSE','ABORTED'].indexOf(status)<0)throw Error('invalid_arena_status');
    return status==='WIN'?previous%7+1:0;
  }
  function score(catalog,type,status,opponent,consecutive,turns){
    var d=definition(catalog,type),r=config(catalog).score;nat(consecutive);nat(turns);
    if(['WIN','LOSE','ABORTED'].indexOf(status)<0||!r||!OWN.call(r.opponentNumerators,opponent))throw Error('invalid_arena_result');
    if(consecutive>7||(status==='WIN'&&consecutive<1)||(status!=='WIN'&&consecutive!==0))throw Error('invalid_arena_streak');
    if(!d.nextClass||status==='ABORTED')return 0;
    if(status==='LOSE')return 3;
    return Math.floor((r.baseWin+r.consecutiveBonus[consecutive])*r.opponentNumerators[opponent]*
      (turns<r.turnNumerators.length?r.turnNumerators[turns]:10)/100);
  }
  function outcome(state,catalog,result,previousWins,now){
    if(!canEnter(state,catalog,now))throw Error('arena_battle_locked');
    var a=project(state,catalog,now),d=definition(catalog,a.currentFreeRankClassType),originalPoint=a.freeRankArenaPoint;
    var wins=nextWins(previousWins,result.status),gain=score(catalog,a.currentFreeRankClassType,result.status,result.opponentType,wins,result.turns);
    var points=nat(a.freeRankArenaPoint+gain),awards=[],next=d;
    while(next.nextClass&&points>=nat(next.requiredPoint)){
      next=definition(catalog,next.nextClass);awards.push({classType:next.arenaBattleFreeRankClass,rewardCode:next.bonusRewardCodes});
    }
    // The final layer has no further points; the archived terminal total is
    // the final threshold. No online rank/history is synthesized from this.
    if(!next.nextClass&&next.prevClass)points=Math.min(points,nat(definition(catalog,next.prevClass).requiredPoint));
    var copy=typeof MagiaNativeProfileJSON==='function'?MagiaNativeProfileJSON.clone(state):clone(state);a.freeRankArenaPoint=points;a.currentFreeRankClassType=next.arenaBattleFreeRankClass;copy.userArenaBattle=a;
    return {userArenaBattle:project(copy,catalog,now),numberOfConsecutiveWins:wins,
      point:points-originalPoint,score:gain,rankRewards:awards};
  }
  return {unlocked:unlocked,project:project,canEnter:canEnter,register:register,classModel:classModel,
    statuses:statuses,debit:debit,nextWins:nextWins,score:score,outcome:outcome};
}));
