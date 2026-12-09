/* SPDX-License-Identifier: GPL-3.0-only
 * Scene0 original-page read models. No captured progress, tickets or clears.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineScene0Pages=factory();
}(this,function(){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  // The full Top response at archive row 98442 exposes these twelve side
  // sections with Film1 cleared and Film2 still uncleared. Their quests are
  // randomly selected by SideStorySelect, not unlocked in DAY order.
  var SIDE_SECTIONS=[104221,104222,104223,104224,104225,104226,104227,104228,104229,104230,104231,104232];
  var CHALLENGE_SECTIONS=[104240,104250,104260];
  function challenge(catalog,id){
    var c=catalog.scene0Pages,s=c&&c.tables.section[id],battle=catalog.battle;
    if(CHALLENGE_SECTIONS.indexOf(id)<0||!s||!s.viewParameterMap||!s.viewParameterMap.SCENE0_CHALLENGEBATTLE_NUM||!battle)return false;
    var ids=Object.keys(c.tables.questBattle).filter(function(k){return c.tables.questBattle[k].sectionId===id;});
    return ids.length===10&&ids.every(function(k){var d=battle.quests[k],r=d&&d.scene0Challenge;
      return r&&r.policy==='scene0-challenge-v1'&&r.filmSectionId===c.initialSectionId&&d.native&&d.native.waveList.length>0;
    });
  }
  function isSide(c,id){
    var s=c.tables.section[id];
    return SIDE_SECTIONS.indexOf(id)>=0&&!!(s&&s.viewParameterMap&&s.viewParameterMap.SCENE0_SIDESTORY_NUM);
  }
  function project(state,catalog){
    var c=catalog.scene0Pages;
    if(!c||c.formatVersion!==1)throw Error('scene0_page_catalog_missing');
    var owner=state.gameUser.userId,stamp=state.gameUser.createdAt;
    var result={},sections={},quests={},chapters={};
    [['userSectionList','section',sections],['userQuestBattleList','questBattle',quests],['userChapterList','chapter',chapters]].forEach(function(spec){
      var name=spec[0],kind=spec[1],seen=spec[2],idKey=kind+'Id';
      if(!Array.isArray(state[name]))throw Error('scene0_progress_list_missing');
      result[name]=state[name].map(function(row){
        if(row.userId!==owner||seen[row[idKey]])throw Error('scene0_invalid_owned_progress');
        seen[row[idKey]]=true;
        var out=clone(row),master=c.tables[kind][row[idKey]]||catalog.tables[kind][row[idKey]];
        if(!master)throw Error('scene0_missing_'+kind+'_master');
        out[kind]=clone(master);return out;
      });
    });
    // Initial film and uncleared quest rows are witnessed in the archive. Only
    // expose the initial section plus sections actually owned by this profile.
    // In particular, the archive account's completed films are never imported.
    var first=c.initialSectionId,chapter=c.tables.section[first].genericId;
    if(!chapters[chapter])result.userChapterList.push({userId:owner,chapterId:chapter,chapter:clone(c.tables.chapter[chapter]),cleared:false,createdAt:stamp});
    if(!sections[first])result.userSectionList.push({userId:owner,sectionId:first,section:clone(c.tables.section[first]),canPlay:true,cleared:false,createdAt:stamp});
    if(result.userSectionList.some(function(s){return s.sectionId===first&&s.cleared===true;})){
      SIDE_SECTIONS.forEach(function(id){
        if(sections[id]||!isSide(c,id))return;
        result.userSectionList.push({userId:owner,sectionId:id,section:clone(c.tables.section[id]),canPlay:true,cleared:false,createdAt:stamp});
        sections[id]=true;
      });
      // The original Film1 result unlocks these three challenge sections.
      // Recover only absent rows in older saves; never grant a clear or reward.
      CHALLENGE_SECTIONS.forEach(function(id){
        if(sections[id]||!challenge(catalog,id))return;
        result.userSectionList.push({userId:owner,sectionId:id,section:clone(c.tables.section[id]),canPlay:true,cleared:false,createdAt:stamp});
        sections[id]=true;
      });
    }
    result.userSectionList.forEach(function(section){
      if(!c.tables.section[section.sectionId])return;
      Object.keys(c.tables.questBattle).sort().forEach(function(id){
        var q=c.tables.questBattle[id];
        if(q.sectionId!==section.sectionId||quests[id])return;
        var row={userId:owner,questBattleId:q.questBattleId,questBattle:clone(q),cleared:false,rewardDone:false,createdAt:stamp};
        for(var i=1;i<=3;i++)row['missionStatus'+i]=(q['mission'+i]||'NONE')==='NONE'?'NONE':'NON_CLEAR';
        result.userQuestBattleList.push(row);quests[id]=true;
      });
    });
    return result;
  }
  function prepareChallenge(profile,catalog,questId){
    var c=catalog.scene0Pages,q=c&&c.tables.questBattle[questId];
    if(!q||!challenge(catalog,q.sectionId)||profile.battleSession)return profile;
    var p=clone(profile),projection=project(p.state,catalog);
    [['userSectionList','sectionId','section'],['userQuestBattleList','questBattleId','questBattle']].forEach(function(spec){
      projection[spec[0]].forEach(function(row){
        var section=spec[1]==='sectionId'?row.sectionId:row.questBattle.sectionId;
        if(CHALLENGE_SECTIONS.indexOf(section)<0||p.state[spec[0]].some(function(old){return old[spec[1]]===row[spec[1]];}))return;
        var added=clone(row);delete added[spec[2]];p.state[spec[0]].push(added);
      });
    });
    return p;
  }
  // Original archive 3054 -> 3055 -> 3056: settling 10420203 does not
  // directly grant a card. This page exposes a one-time inbox present, which
  // the unchanged Utility receives before its native animation/return callback.
  function prepareCardPresent(profile,catalog,ms,presents){
    var c=catalog.scene0Pages,q=c&&c.tables.questBattle[10420203];
    if(!q||!catalog.presents)return {changed:false};
    var owner=profile.state.gameUser.userId,rows=(profile.state.userQuestBattleList||[]).filter(function(r){return r.questBattleId===10420203;});
    if(rows.length>1||rows.length&&rows[0].userId!==owner)throw Error('scene0_invalid_reward_progress');
    if(!rows.length||rows[0].cleared!==true)return {changed:false};
    if(q.firstClearRewardCodes!=='CARD_20093_1')throw Error('scene0_unknown_card_reward');
    var marker=profile.scene0MabayuPresent,p=profile,changed=false;
    if(!marker){
      // Pre-fix saves with the character already owned must not receive another
      // copy. Existing cleared but unowned saves repair only this proven reward.
      var owned=(profile.state.userCharaList||[]).filter(function(r){return r.charaId===2009;});
      if(owned.length>1||owned.length&&owned[0].userId!==owner)throw Error('scene0_invalid_reward_owner');
      if(owned.length)return {changed:false};
      p=clone(profile);var before=(p.presentBox&&p.presentBox.items||[]).map(function(r){return r.id;});
      if(!presents.enqueue(p,catalog,[{type:'CARD',id:20093,quantity:1}],
          {type:'QUEST',comment:'scene0 Film2 Day3 首通奖励'},ms,'quest:scene0:10420203:first-card:v1'))throw Error('scene0_missing_card_receipt');
      var added=p.presentBox.items.filter(function(r){return before.indexOf(r.id)<0;});
      if(added.length!==1)throw Error('scene0_invalid_card_present');
      marker={questBattleId:10420203,presentId:added[0].id};p.scene0MabayuPresent=marker;changed=true;
    }
    if(marker.questBattleId!==10420203||typeof marker.presentId!=='string')throw Error('scene0_invalid_card_receipt');
    var pending=(p.presentBox&&p.presentBox.items||[]).filter(function(r){return r.id===marker.presentId;});
    if(pending.length>1)throw Error('scene0_duplicate_card_present');
    if(pending.length&&(pending[0].userId!==owner||pending[0].presentType!=='CARD'||pending[0].cardId!==20093||pending[0].quantity!==1))throw Error('scene0_invalid_card_present');
    var time=new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
    return {changed:changed,profile:p,presentId:pending.length&&pending[0].presentDate<=time&&time<=pending[0].expiredAt?marker.presentId:null};
  }
  return {project:project,isSide:isSide,prepareChallenge:prepareChallenge,prepareCardPresent:prepareCardPresent};
}));
