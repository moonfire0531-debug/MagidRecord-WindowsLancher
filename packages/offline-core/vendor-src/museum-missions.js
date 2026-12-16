/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'),require('./growth'),require('./group-battle-missions'));
  else root.MagiaOfflineMuseumMissions=factory(root.MagiaOfflineContentClock,root.MagiaOfflineGrowth,root.MagiaOfflineGroupMissions);
}(this,function(clock,growth,heartMissions){
  'use strict';
  var KEY='userLimitedChallengeList',OWN=Object.prototype.hasOwnProperty;
  // Repeated mission lookups share one catalog-only index during a synchronous
  // public operation. Never retain profile rows, projections or a prior era.
  var lookupScope=null;
  function catalogValues(c){
    if(lookupScope.bulk===c&&lookupScope.bulkValues)return lookupScope.bulkValues;
    for(var i=0;i<lookupScope.length;i++)if(lookupScope[i].catalog===c)return lookupScope[i].values;
    var values=Object.create(null);
    lookupScope.push({catalog:c,values:values});
    return values;
  }
  function memo(c,key,build){
    if(!lookupScope)return build(c);
    var values=catalogValues(c);
    if(!OWN.call(values,key))values[key]=build(c);
    return values[key];
  }
  // Keep string IDs distinct without allocating a composite key and a
  // capturing builder on every lookup. Invalid IDs still use the direct path.
  function memoId(c,kind,id,build){
    if(!lookupScope||(typeof id!=='number'&&typeof id!=='string')||id!==id)return build(c,id);
    var values=catalogValues(c),key=typeof id==='number'?kind:kind+':string';
    var rows=values[key]||(values[key]=Object.create(null));
    if(!OWN.call(rows,id))rows[id]=build(c,id);
    return rows[id];
  }
  function scoped(fn){return function(){
    var previous=lookupScope;lookupScope=[];
    try{return fn.apply(this,arguments);}finally{lookupScope=previous;}
  };}

  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function check(v,code){if(!v)throw Error(code);}
  function whole(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v&&v>=0&&v<=9007199254740991;}
  // The shared limited-mission contract retains Museum plus the original,
  // separately keyed DailyTower1218 definitions. No unrelated group is enabled.
  function tower(c){
    // The selected DailyTower changes with the historical clock, but existing
    // 1218 mission progress still needs its original definition and visibility
    // rules. Keep the registered source after switching to another event.
    var d=c.dailyTower;
    if(!(d&&d.missions&&d.missions.policy==='indexed-dailytower-missions-1218-v1'))
      d=c.dailyTowerEvents&&c.dailyTowerEvents['1218'];
    return d&&d.missions&&d.missions.policy==='indexed-dailytower-missions-1218-v1'?d.missions:null;
  }
  function raid(c){return c.walpurgis&&c.walpurgis.missions&&c.walpurgis.missions.policy==='indexed-walpurgis-missions-1217-v1'?c.walpurgis.missions:null;}
  function raidMission(c,id){return !!(raid(c)&&OWN.call(raid(c).challenges,id));}
  // Original Tower1035 objectives use a separate local-ID namespace. Keep
  // the source registered when its new-entry switch is closed, so earned
  // claims and in-flight qualifications survive rollback without data loss.
  function diarySources(c){return memo(c,'diaries',buildDiarySources);}
  function buildDiarySources(c){
    var t=c.eventTower,out=[],ann=c.anniv1142Limited;
    if(ann&&ann.policy==='anniv1142-clear-limited-v1'&&ann.eventId===1142&&ann.calendarKey==='daily-tower-period-1142'){
      // The player can disable ordinary events independently of the historical clock.
      // Do not offer jumps into a closed tower. Keep this source resolvable for earned
      // claims and frozen battles; never mutate the shared catalog on a read.
      if(ann.entryEnabled===true&&c.activityOverrideScope&&c.activityOverrideScope.ordinarySelectionId==='none'){
        var closed={};Object.keys(ann).forEach(function(k){closed[k]=ann[k];});closed.entryEnabled=false;closed.hideClaimed=true;out.push(closed);
      }else out.push(ann);
    }
    var winter=c.winter1120ClearLimited;
    if(winter&&winter.eventId===1120&&winter.calendarKey==='daily-tower-period-1120'&&winter.policy==='winter1120-clear-limited-v1'){
      var activity=c.activityOverrideScope;
      if(activity&&(activity.ordinarySelectionId==='none'||activity.dailyTowerEventId&&activity.dailyTowerEventId!==1120)){
        var off={};Object.keys(winter).forEach(function(k){off[k]=winter[k];});off.entryEnabled=false;off.hideClaimed=true;out.push(off);
      }else out.push(winter);
    }
    var aq=c.aquarium1127Limited;
    if(aq&&aq.policy==='aquarium1127-first-win-limited-v1'&&aq.calendarKey==='daily-tower-period-1127'&&aq.eventId===1127){
      var scope=c.activityOverrideScope;
      if(scope&&(scope.ordinarySelectionId==='none'||scope.dailyTowerEventId&&scope.dailyTowerEventId!==1127)){
        var hidden={};Object.keys(aq).forEach(function(k){hidden[k]=aq[k];});hidden.entryEnabled=false;hidden.hideClaimed=true;out.push(hidden);
      }else out.push(aq);
    }
    if(!t)return out;
    if(t.missions&&t.missions.policy==='guide-tower1035-limited-missions-v1')out.push(t.missions);
    var s=t.missionSources&&t.missionSources['1036'];
    if(s&&s.eventId===1036&&s.policy==='guide-tower1036-limited-missions-v1')out.push(s);
    s=t.missionSources&&t.missionSources['1007'];
    if(s&&s.eventId===1007&&s.policy==='notice229-tower1007-costume-mission-v1')out.push(s);
    return out;
  }
  // A single source needs no array. Defer a conflict until that mission
  // is requested, including a non-enumerable duplicate in another source.
  var conflictSource={};
  function sourceIndex(list){
    var out=Object.create(null);
    list.forEach(function(s){
      // Some compact Rhino catalogs expose keys but no own names.
      var keys=Object.keys(s.challenges),names=Object.getOwnPropertyNames(s.challenges);
      (names.length>keys.length?names:keys).forEach(function(key){
        out[key]=out[key]?conflictSource:s;
      });
    });
    return out;
  }
  function missionSource(c,kind,list,id,code){
    if(!lookupScope||lookupScope.bulk!==c||!whole(id)){
      var found=list.filter(function(s){return OWN.call(s.challenges,id);});
      check(found.length<=1,code);
      return found[0];
    }
    var values=catalogValues(c),byId=values[kind]||(values[kind]=sourceIndex(list));
    return indexedSource(byId,id,code);
  }
  function indexedSource(byId,id,code){
    var source=byId[id];
    check(source!==conflictSource,code);
    return source;
  }
  function diaryForMission(c,id){
    var byId=lookupScope&&lookupScope.bulk===c&&lookupScope.bulkValues.diaryIndex;
    // Only a definite absence is final here. Hits still need the 1120
    // collection switch and the original per-ID conflict checks.
    if(byId&&whole(id)&&!byId[id])return null;
    return memoId(c,'diaryMission',id,loadDiaryForMission);
  }
  function loadDiaryForMission(c,id){
    var s=missionSource(c,'diaryIndex',diarySources(c),id,'conflicting_tower_mission_id');
    if(s&&s.eventId===1120&&s.collectIds&&s.collectIds.indexOf(id)>=0&&s.collectionEnabled===false){
      var off={};Object.keys(s).forEach(function(k){off[k]=s[k];});
      off.entryEnabled=false;off.hideClaimed=true;return off;
    }
    return s||null;
  }
  function diaryForQuest(c,id){var list=diarySources(c).filter(function(s){return OWN.call(s.questMissionIds,id);});check(list.length<=1,'conflicting_tower_mission_quest');return list[0]||null;}
  function diaryGroup(c,id){var list=diarySources(c).filter(function(s){return s.groups.some(function(g){return g.id===id;});});check(list.length<=1,'conflicting_tower_mission_group');return list[0]||null;}
  function diaryMission(c,id){return !!diaryForMission(c,id);}
  // Official notice229 binds only NORMAL10 to Kokoro's original costume.
  // Keep the source registered for earned/frozen claims when entry is disabled.
  function tower1007Costume(c,m){
    var s=diaryForMission(c,m.id),e=c.eventTower&&c.eventTower.events[1007],v=m.id===190100710?[190100710,10,'LIVE2D_3016_02']:m.id===1901007505?[1901007005,5,'LIVE2D_3029_02']:null,q=v&&c.tables.questBattle[v[0]];
    return !!(s&&e&&q&&s.eventId===1007&&s.policy==='notice229-tower1007-costume-mission-v1'&&s.calendarKey==='timeline-358'&&e.calendarKey===s.calendarKey&&q.eventId===1007&&q.sectionIndex===v[1]&&s.questMissionIds[v[0]]===m.id&&m.groupId===1901007&&m.bean==='EVENT_QUEST_CLEAR'&&m.parameter===String(v[0])&&m.count===1&&m.rewardCodes===v[2]&&m.startAt===e.event.startAt&&m.endAt===e.event.endAt&&m.closeAt===e.event.endAt&&(m.id===190100710||q.sectionId===19010071&&e.challenge&&e.challenge.policy==='guide-tower1007-challenge-first5-v1'));
  }
  function trainingSources(c){return memo(c,'training',buildTrainingSources);}
  function buildTrainingSources(c){
    var t=c.eventTraining,out=[];if(!t)return out;
    if(t.missions&&t.missions.policy==='guide-training1001-limited-missions-v1')out.push(t.missions);
    Object.keys(t.missionSources||{}).forEach(function(id){var s=t.missionSources[id];if(s&&(s.policy==='offline-training-quest-missions-v1'||s.policy==='original-training1094-limited-missions-v1')&&s.eventId===Number(id))out.push(s);});
    Object.keys(t.retiredMissionSources||{}).forEach(function(id){var s=t.retiredMissionSources[id];if(s&&s.policy==='offline-training-quest-missions-v1'&&s.eventId===Number(id)&&s.retired===true&&s.entryEnabled===false)out.push(s);});return out;
  }
  function training(c,eventId){var list=trainingSources(c).filter(function(s){return s.retired!==true&&s.eventId===(eventId===undefined?1001:eventId);});check(list.length<=1,'conflicting_training_mission_event');return list[0]||null;}
  function trainingForMission(c,id){
    var byId=lookupScope&&lookupScope.bulk===c&&lookupScope.bulkValues.trainingIndex;
    // In a projection this index already covers active and retired sources.
    // Preserve the conflict sentinel; other operations keep their direct path.
    if(byId&&whole(id))return indexedSource(byId,id,'conflicting_training_mission_id')||null;
    return memoId(c,'trainingMission',id,loadTrainingForMission);
  }
  function loadTrainingForMission(c,id){
    return missionSource(c,'trainingIndex',trainingSources(c),id,'conflicting_training_mission_id')||null;
  }
  function trainingMission(c,id){return !!trainingForMission(c,id);}
  function trainingGroup(c,id){var list=trainingSources(c).filter(function(s){return s.groups.some(function(g){return g.id===id;});});check(list.length<=1,'conflicting_training_mission_group');return list[0]||null;}
  function diaryEarned(r){return !!(r&&(r.clearedAt||r.receivedAt));}
  function diaryRowVisible(d,r,time){return !d||d.entryEnabled===true||diaryEarned(r)&&(!d.hideClaimed||!r.receivedAt&&time>=d.challenges[r.challengeId].startAt);}
  function creatable(c,m){
    var diary=diaryForMission(c,m.id);
    if(diary&&diary.entryEnabled!==true)return false;
    var trainingSource=trainingForMission(c,m.id);
    return !trainingSource||trainingSource.entryEnabled===true;
  }
  // Historical Museum views have their own mission availability, but old
  // progress still belongs to its original, registered 2024 definitions.
  function museumSource(c){var m=c.museum&&(c.museum.historyOriginal||c.museum);return m&&m.missions&&m.missions.policy==='indexed-museum-missions-v1'?m.missions:null;}
  function museumMission(c,id){var m=museumSource(c);return !!(m&&OWN.call(m.challenges,id));}
  function historicalMuseum(c){return !!(c.museum&&c.museum.historicalPeriod);}
  function sources(c){return memo(c,'sources',buildSources);}
  function buildSources(c){var out=[];if(museumSource(c))out.push(museumSource(c));if(tower(c))out.push(tower(c));if(raid(c))out.push(raid(c));out=out.concat(diarySources(c),trainingSources(c));if(scene(c))out.push(scene(c));return out;}
  function scene(c){return c.scene0Missions&&c.scene0Missions.policy==='indexed-scene0-film-missions-230-v1'?c.scene0Missions:null;}
  function sceneMission(c,id){return !!(scene(c)&&OWN.call(scene(c).challenges,id));}
  // Only owned progress in this profile qualifies old cleared films. Catalog
  // presets, a matching owned memoria, and display-only projected rows do not.
  // The Film objectives share a large quest log. Only retain matching rows
  // in this projection. A numeric string in a save must never count as a win.
  // Validate ownership and duplicates at the same point as the original scan.
  function sceneRows(p,c,id,scan){
    var list=p.state.userQuestBattleList||[];
    if(!scan.byId){
      var hits=Object.create(null),defs=scene(c).challenges;
      Object.keys(defs).forEach(function(k){
        var row=defs[k];
        if(row&&typeof row.parameter==='string'&&/^\d+$/.test(row.parameter))hits[Number(row.parameter)]=[];
      });
      list.forEach(function(row){
        var key=row.questBattleId;
        if(typeof key==='number'&&hits[key])hits[key].push(row);
      });
      scan.byId=hits;
    }
    return scan.byId[id]||list.filter(function(row){return row.questBattleId===id;});
  }
  function sceneClear(p,c,m,time,scan){
    if(!sceneMission(c,m.id)||!active(c,m,time))return false;
    var q=c.scene0Pages&&c.scene0Pages.tables.questBattle[m.parameter],rows=sceneRows(p,c,Number(m.parameter),scan);
    check(q&&q.questBattleType==='NONE','invalid_scene0_mission_quest');
    check(rows.length<=1&&(!rows.length||rows[0].userId===p.state.gameUser.userId),'invalid_scene0_mission_progress_owner');
    return rows.length===1&&rows[0].cleared===true;
  }
  function aquarium(m){return m&&m.groupId===1901127&&m.id>=190112701&&m.id<=190112703;}
  function freshAquarium(p,q){
    var s=p.state,u=s.gameUser.userId,id=q.questBattleId;
    function hasClear(r){return r.cleared===true||r.clearCount!=null&&r.clearCount!==0||r.firstClearedAt||r.lastClearedAt||r.clearedAt||r.completedAt||r.rewardDone||[r.missionStatus1,r.missionStatus2,r.missionStatus3].indexOf('CLEARED')>=0;}
    var rows=(s.userQuestBattleList||[]).filter(function(r){return Number(r.questBattleId)===id;});
    if(rows.length!==1||rows[0].userId!==u||rows[0].questBattleId!==id||rows[0].cleared!==false||hasClear(rows[0]))return false;
    function owned(r){return r&&(r.userId==null||r.userId===u);}
    function victory(r){return owned(r)&&Number(r.questBattleId)===id&&r.questBattleStatus==='SUCCESSFUL';}
    if((s.userSectionList||[]).some(function(r){return owned(r)&&Number(r.sectionId)===512750&&hasClear(r);})||
       (s.userTitleList||[]).some(function(r){return owned(r)&&Number(r.titleId)===5127001;})||
       (s.userQuestBattleResultList||[]).some(victory)||(p.battleReceipts||[]).some(function(r){return r&&r.response&&(r.response.userQuestBattleResultList||[]).some(victory);}))return false;
    // A retained original mission row can have a different group/ID. A known
    // clear/claim on this objective is not evidence for a second local reward.
    return !(s[KEY]||[]).some(function(r){
      var m=r&&r.challenge;return owned(r)&&(r.challengeId===190112700+q.sectionIndex||m&&m.bean==='EVENT_QUEST_CLEAR'&&m.parameter===String(id))&&
        (r.clearedAt||r.receivedAt||r.clearedCount>0||r.count>0);
    });
  }
  function aquariumProof(r,m,time){
    var w=r&&r.cnAquariumWin;
    return !!(w&&w.userId===r.userId&&w.questBattleId===Number(m.parameter)&&typeof w.battleId==='string'&&w.battleId.length&&
      w.clearedAt===r.clearedAt&&w.contentTime>=m.startAt&&w.contentTime<=m.endAt&&(!time||w.contentTime<=time));
  }
  function scenePieceId(owner,id){
    var input=owner+'|scene0-mission|'+id,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function enabled(c){return sources(c).length>0;}
  function originals(c,id){return memoId(c,'original',id,loadOriginals);}
  function loadOriginals(c,id){
    var s=missionSource(c,'allIndex',sources(c),id,'conflicting_limited_mission_id');
    return s?s.challenges[id]:null;
  }
  // Enumeration order and duplicates matter; unlike source membership,
  // this pass must not add hidden keys to a profile.
  function ids(c){
    var out=[];
    sources(c).forEach(function(s){
      var keys=Object.keys(s.challenges);
      for(var i=0;i<keys.length;i++)out.push(keys[i]);
    });
    return out;
  }
  function allGroups(c){return memo(c,'groups',buildAllGroups);}
  function buildAllGroups(c){var out=[];sources(c).forEach(function(s){out=out.concat(s.groups);});return out;}
  function at(p,now){return clock.format(clock.time(p,now));}
  function group(c,id){return memoId(c,'group',id,loadGroup);}
  function loadGroup(c,id){
    var rows=allGroups(c).filter(function(g){return g.id===id;});check(rows.length===1,'unknown_museum_mission_group');return rows[0];
  }
  function definition(c,id){return memoId(c,'definition',id,loadDefinition);}
  function loadDefinition(c,id){
    var original=originals(c,id);check(whole(id)&&id>0&&original,'unknown_museum_challenge');
    var m=c.tables.challenge[String(id)],isTower=tower(c)&&OWN.call(tower(c).challenges,id);
    check(m&&m.id===id&&whole(m.count)&&m.count>0,'invalid_museum_challenge');
    check(raidMission(c,id)?['USE_PUELLA_QUEST_AP','GET_PUELLA_QUEST_DP','DUMMY'].indexOf(m.bean)>=0:isTower?['EVENT_QUEST_CLEAR','ITEM_SUM','LIMITED_MEMBER_EVENT_QUEST'].indexOf(m.bean)>=0:trainingMission(c,id)&&trainingForMission(c,id).policy==='original-training1094-limited-missions-v1'?((m.bean==='EVENT_QUEST_CLEAR'&&/^\d+$/.test(m.parameter))||(m.bean==='ITEM_SUM'&&m.parameter===trainingForMission(c,id).currencyItemId)):m.bean==='ITEM_SUM'&&winterCollectionRow(c,m)?true:m.bean==='EVENT_QUEST_CLEAR'&&(trainingMission(c,id)||m.count===1)&&/^\d+$/.test(m.parameter),'invalid_museum_challenge');
    // Check all nine fields in order without a per-row array and closure.
    check(m.groupId===original.groupId&&m.bean===original.bean&&m.parameter===original.parameter&&
      m.parameter2===original.parameter2&&m.count===original.count&&m.rewardCodes===original.rewardCodes&&
      m.startAt===original.startAt&&m.endAt===original.endAt&&m.closeAt===original.closeAt,'conflicting_museum_challenge');
    group(c,m.groupId);return m;
  }
  function open(g,time){return time>=g.startAt&&time<=(g.closeAt||g.endAt);}
  function groupOpen(c,g,time){if(historicalMuseum(c)&&museumSource(c)&&museumSource(c).groups.some(function(x){return x.id===g.id;}))return false;return open(g,time)&&(!raid(c)||g.id!==252||time>=raid(c).provenance.effectiveStartAt);}
  function active(c,m,time){return groupOpen(c,group(c,m.groupId),time)&&time>=(raidMission(c,m.id)?raid(c).provenance.effectiveStartAt:m.startAt)&&time<=m.endAt;}
  // Eligibility recorded by a pre-fix battle still uses active() against its
  // immutable contract. Only new offers and claims use the announced opening.
  function offered(c,m,time){return m.groupId!==1901035||time>=clock.towerStartAt(group(c,m.groupId));}
  function visible(c,m,time){if(!offered(c,m,time))return false;return raidMission(c,m.id)?time>=raid(c).provenance.effectiveStartAt&&open(group(c,m.groupId),time)&&time<=m.closeAt:active(c,m,time);}
  function index(p,c){
    var result={},rows=p.state[KEY]||[];check(Array.isArray(rows),'invalid_limited_missions');
    rows.forEach(function(r){
      if(!!!originals(c,r.challengeId))return;
      definition(c,r.challengeId);check(!OWN.call(result,r.challengeId)&&r.userId===p.state.gameUser.userId,'invalid_museum_mission_owner');
      check(whole(r.clearedCount)&&(r.count===undefined||whole(r.count)),'invalid_museum_mission_progress');
      ['clearedAt','receivedAt'].forEach(function(k){if(r[k]!==undefined)clock.parse(r[k]);});
      result[r.challengeId]=r;
    });return result;
  }
  function project(profile,c,now,ownedProjection){
    if(!enabled(c))return profile;
    if(lookupScope){
      lookupScope.bulkValues=catalogValues(c);
      lookupScope.bulk=c;
    }
    var seen=index(profile,c),time=at(profile,now),dirty=false,scan={};
    ids(c).forEach(function(id){
      var m=definition(c,Number(id)),r=seen[id];
      if(!r&&creatable(c,m)&&visible(c,m,time)||r&&(r.challenge!==undefined||r.update!==false)||(!r||!r.receivedAt&&(!r.clearedAt||r.clearedCount<m.count))&&sceneClear(profile,c,m,time,scan))dirty=true;
    });
    // Once initialized, ordinary reads need no second full profile copy.
    if(!dirty)return profile;
    // Session passes an already isolated request graph; other callers keep copying.
    var p=ownedProjection===true?profile:clone(profile),rows=p.state[KEY]||(p.state[KEY]=[]);seen=index(p,c);
    if(p!==profile)scan={};
    ids(c).forEach(function(id){
      var m=definition(c,Number(id));
      if(!seen[id]&&creatable(c,m)&&visible(c,m,time)){var r={userId:p.state.gameUser.userId,challengeId:m.id,clearedCount:0,count:0,update:false};rows.push(r);seen[id]=r;}
      // Quest clears and a mission receipt are different facts. In particular,
      // old imported clears do not manufacture a claim or a new achievement.
      if(seen[id]){
        var owned=seen[id];
        if(!owned.receivedAt&&(!owned.clearedAt||owned.clearedCount<m.count)&&sceneClear(p,c,m,time,scan)){
          owned.clearedCount=m.count;owned.count=0;owned.clearedAt=clock.format(now);
        }
        delete owned.challenge;owned.update=false;
      }
    });return p;
  }
  function hydrated(row,c,update){
    var r=clone(row),m=clone(definition(c,row.challengeId));
    (m.rewardList||[]).forEach(function(x){if(x.presentType==='ITEM'&&c.tables.item[x.itemId])x.item=clone(c.tables.item[x.itemId]);});
    if(sceneMission(c,row.challengeId))r.viewType=group(c,m.groupId).viewType;
    r.challenge=m;r.count=r.count||0;r.update=!!update;return r;
  }
  // Reads may encounter mission rows retained by an older build/import. Resolve
  // their real same-ID definition without promoting them to implemented claim
  // rules. In particular, never delete an unresolved row or invent a reward.
  function legacyDefinition(row,c){
    var id=row&&row.challengeId,m=c.tables.challenge[String(id)];
    function usable(d){return d&&d.id===id&&typeof d.bean==='string'&&d.bean.length>0;}
    return usable(m)?m:usable(row&&row.challenge)?row.challenge:null;
  }
  function legacyRow(row,c){
    var r=clone(row),m=legacyDefinition(row,c);if(m)r.challenge=clone(m);return r;
  }
  function diagnostics(profile,c){
    var list=profile.state[KEY]||[],out={storedRows:list.length,unresolvedCount:0,unresolvedChallengeIds:[]};
    list.forEach(function(r){if(!legacyDefinition(r,c)){out.unresolvedCount++;if(out.unresolvedChallengeIds.length<64)out.unresolvedChallengeIds.push(r&&whole(r.challengeId)?r.challengeId:null);}});
    return out;
  }
  function rows(profile,c,now){
    var p=project(profile,c,now),time=at(p,now);index(p,c);
    return (p.state[KEY]||[]).filter(function(r){
      return !!!originals(c,r.challengeId)||visible(c,definition(c,r.challengeId),time)&&diaryRowVisible(diaryForMission(c,r.challengeId),r,time)&&(!trainingMission(c,r.challengeId)||trainingForMission(c,r.challengeId).entryEnabled===true||diaryEarned(r));
    }).map(function(r){
      var m=originals(c,r.challengeId),view=m?hydrated(r,c,false):legacyRow(r,c);
      if(aquarium(m)&&!r.receivedAt&&!aquariumProof(r,m,time)){view.clearedCount=0;delete view.clearedAt;}
      return view;
    }).concat(heartMissions.rows(p,c,now));
  }
  function groups(profile,c,now){
    var time=at(profile,now);
    // Only registered claim rules become actionable groups. Pending definitions
    // are returned separately by pageStatus; they do not break daily/total or
    // unrelated supported groups, and their saved rows are never deleted.
    var seen=index(profile,c);
    return allGroups(c).filter(function(g){
      if(!groupOpen(c,g,time)||time<clock.towerStartAt(g))return false;
      var tr=trainingGroup(c,g.id);if(tr&&tr.entryEnabled!==true)return Object.keys(seen).some(function(id){return OWN.call(tr.challenges,id)&&diaryEarned(seen[id]);});
      var dr=diaryGroup(c,g.id);if(!dr||dr.entryEnabled===true)return true;
      return Object.keys(seen).some(function(id){return OWN.call(dr.challenges,id)&&diaryRowVisible(dr,seen[id],time);});
    }).map(clone).concat(heartMissions.groups(profile,c,now));
  }
  function pageStatus(profile,c,now){
    var time=at(profile,now),pending=[],known={},d=diagnostics(profile,c);
    (profile.state[KEY]||[]).forEach(function(r){
      if(originals(c,r.challengeId)||known[r.challengeId])return;
      var m=legacyDefinition(r,c);if(m&&m.endAt&&m.endAt<time)return;
      known[r.challengeId]=true;pending.push({challengeId:r.challengeId,groupId:m&&m.groupId||null,reason:m?'claim_rules_pending':'definition_pending'});
    });
    var pendingGroups=clone(c.missions&&c.missions.activeLimitedGroups||[]),historical=null;
    if(historicalMuseum(c)&&!Object.keys(c.museum.missions&&c.museum.missions.challenges||{}).length){
      var period=c.museum.historicalPeriod;
      historical={key:period.key,name:period.name,reason:'historical_museum_missions_pending'};
    }
    var entries=c.eventTraining&&c.eventTraining.events||{},entryStates=Object.keys(entries).map(function(id){
      var e=entries[id],s=training(c,Number(id)),inPeriod=time>=e.event.startAt&&time<=e.event.endAt;
      return {eventId:Number(id),calendarKey:e.calendarKey,status:!inPeriod?'notInPeriod':s&&s.entryEnabled===true?'open':'catalogPending',sourceKind:s?(s.provenance&&s.provenance.sourceKind||'guideReconstruction'):'missing'};
    });
    return {version:1,status:pending.length||pendingGroups.length||historical||entryStates.some(function(x){return x.status==='catalogPending';})?'partial':'complete',storedRows:d.storedRows,
      unresolvedCount:d.unresolvedCount,pendingChallenges:pending,pendingGroups:pendingGroups,historicalMuseum:historical,entryStates:entryStates};
  }
  function pageRows(profile,c,now){
    var visibleGroups=groups(profile,c,now).map(function(g){return g.id;});
    return rows(profile,c,now).filter(function(r){
      if(heartMissions.owns(r.challengeId))return visibleGroups.indexOf(256)>=0;
      var m=originals(c,r.challengeId);return !!m&&visibleGroups.indexOf(m.groupId)>=0;});
  }
  function advance(p,c,questId,success,contentStamp,now,body,aquariumWin){
    if(!enabled(c)||!success)return;
    clock.parse(contentStamp);var seen=index(p,c),deltas=[];
    ids(c).forEach(function(id){
      var m=definition(c,Number(id));if(aquarium(m)&&!aquariumWin||trainingMission(c,m.id)||m.bean!=='EVENT_QUEST_CLEAR'||Number(m.parameter)!==questId||!active(c,m,contentStamp))return;
      var r=seen[id];if(!r){r={userId:p.state.gameUser.userId,challengeId:m.id,clearedCount:0,count:0};(p.state[KEY]||(p.state[KEY]=[])).push(r);}
      if(r.receivedAt||r.clearedCount>=m.count&&r.clearedAt)return;
      r.clearedCount=m.count;r.count=0;r.clearedAt=clock.format(now);r.update=false;
      if(aquarium(m))r.cnAquariumWin={userId:r.userId,questBattleId:questId,battleId:aquariumWin,contentTime:contentStamp,clearedAt:r.clearedAt};
      deltas.push(hydrated(r,c,true));
    });
    if(deltas.length)body[KEY]=(body[KEY]||[]).concat(deltas);
  }
  function apply(saved,c,params,all,now,hydrate){
    check(!saved.profile.battleSession&&!saved.profile.scene0Session,'battle_in_progress');
    check(Object.keys(params).every(function(k){return k==='timeStamp'||k===(all?'groupId':'challengeId');}),'unexpected_limited_mission_parameter');
    if(all?params.groupId===256:heartMissions.owns(params.challengeId))
      return heartMissions.claim(clone(saved.profile),c,now,params.challengeId,all,hydrate);
    var m=all?null:definition(c,params.challengeId),g=group(c,all?params.groupId:m.groupId);
    var aqGroup=g.id===1901127&&c.aquarium1127Limited,claimTime=at(saved.profile,now),late=aqGroup&&!groupOpen(c,g,claimTime);
    var sig=all?'all:'+g.id:'single:'+m.id,prior=saved.profile.museumMissionClaimLast;
    // Outside the period only acknowledge the exact last paid request, never a
    // fresh entitlement, and never expose a later receipt before its event.
    if(late)check(claimTime>g.endAt&&prior&&prior.signature===sig&&prior.ids.length>0&&prior.ids.every(function(id){
      var r=index(saved.profile,c)[id],d=originals(c,id);return aquarium(d)&&r&&r.receivedAt&&aquariumProof(r,d,claimTime);
    }),'limited_mission_not_in_period');
    check(whole(g.id)&&(late||groupOpen(c,g,claimTime)&&claimTime>=clock.towerStartAt(g)),'limited_mission_not_in_period');
    if(m){check(late||visible(c,m,claimTime),'limited_mission_not_in_period');check(m.bean!=='DUMMY','community_reward_delivered_as_present');}
    var p=clone(project(saved.profile,c,now)),s=p.state,seen=index(p,c),signature=all?'all:'+g.id:'single:'+m.id;
    var chosen=Object.keys(seen).map(function(id){return seen[id];}).filter(function(r){
      var d=definition(c,r.challengeId);return !late&&d.groupId===g.id&&(!m||r.challengeId===m.id)&&(!aqGroup||aquariumProof(r,d,claimTime))&&visible(c,d,claimTime)&&d.bean!=='DUMMY'&&!r.receivedAt&&r.clearedCount>=d.count&&!!r.clearedAt;
    });
    var last=p.museumMissionClaimLast,retry=[];
    if(!chosen.length){
      if(m){check(seen[m.id]&&seen[m.id].receivedAt&&(!aqGroup||aquariumProof(seen[m.id],m,claimTime)),'limited_mission_not_claimable');retry=[seen[m.id]];}
      else if(last&&last.signature===signature)retry=last.ids.map(function(id){check(seen[id]&&seen[id].receivedAt,'invalid_limited_claim_receipt');return seen[id];});
    }
    // A late Hyakka receipt must not reappear on an earlier MissionTop after a date change.
    if(aqGroup&&all&&retry.length)retry=retry.filter(function(r){return aquariumProof(r,definition(c,r.challengeId),claimTime);});
    if(all&&retry.length&&(c.anniv1142Limited&&g.id===c.anniv1142Limited.groups[0].id||c.winter1120ClearLimited&&g.id===c.winter1120ClearLimited.groups[0].id))retry=retry.filter(function(r){return visible(c,definition(c,r.challengeId),at(p,now));});
    var changed={userItemList:{},userGiftList:{},userLive2dList:{},userPieceList:{}},richeChanged=false,stamp=clock.format(now),currencyGain=0;
    // Only ITEM/GIFT rewards proven by the admitted original masters. Preserve
    // common/platform currency fields and credit the same durable transaction.
    (chosen.length?chosen:retry).forEach(function(r){
      var d=definition(c,r.challengeId),reward=d.rewardList,codes=String(d.rewardCodes).split(',');
      check(Array.isArray(reward)&&reward.length===codes.length&&reward.length>0,'unsupported_museum_mission_reward');
      if(!(tower(c)&&OWN.call(tower(c).challenges,d.id))&&!raidMission(c,d.id)&&!diaryMission(c,d.id)&&!trainingMission(c,d.id)&&!sceneMission(c,d.id))check(d.rewardCodes==='ITEM_PRESENTED_MONEY_10','unsupported_museum_mission_reward');
      reward.forEach(function(a,i){
        if(sceneMission(c,d.id)){
          var maxpiece=/^MAXPIECE_(\d+)_1$/.exec(codes[i]),pieceId=maxpiece&&Number(maxpiece[1]),master=pieceId&&c.tables.piece[pieceId];
          check(reward.length===1&&maxpiece&&a.presentType==='MAXPIECE'&&a.quantity===1&&a.genericId===pieceId&&master&&master.rank==='RANK_4','invalid_scene0_mission_reward');
          // A durable receivedAt survives moving, composing or selling the piece.
          // Retrying a claimed task returns its mission row, never a stale piece
          // snapshot that could resurrect a sold copy or undo later changes.
          if(!chosen.length)return;
          var receipt=p.scene0MissionRewardReceipts||{},key=String(d.id),uid=scenePieceId(s.gameUser.userId,d.id);
          check(!OWN.call(receipt,key),'duplicate_scene0_mission_receipt');
          check(!(s.userPieceList||[]).concat(s.userPieceArchiveList||[]).some(function(x){return x.id===uid;}),'duplicate_scene0_mission_piece');
          var level=growth.pieceMaxLevel(master.rank,4),stats=growth.pieceStats(master,level,4);
          var piece={id:uid,userId:s.gameUser.userId,pieceId:pieceId,level:level,experience:0,lbCount:4,attack:stats.attack,defense:stats.defense,hp:stats.hp,protect:false,archive:0,createdAt:stamp};
          (s.userPieceList||(s.userPieceList=[])).push(piece);changed.userPieceList[uid]=piece;
          receipt[key]={userId:s.gameUser.userId,pieceId:pieceId,userPieceId:uid,receivedAt:stamp};p.scene0MissionRewardReceipts=receipt;return;
        }
        var riche=/^RICHE_(\d+)$/.exec(codes[i]),costume=/^LIVE2D_(\d+)_(\d+)$/.exec(codes[i]);
        if(raidMission(c,d.id)&&riche){
          check(a.presentType==='RICHE'&&whole(a.quantity)&&a.quantity>0&&a.quantity===Number(riche[1])&&whole(s.gameUser.riche)&&whole(s.gameUser.riche+a.quantity),'invalid_limited_mission_riche');
          if(chosen.length)s.gameUser.riche+=a.quantity;richeChanged=true;return;
        }
        if((raidMission(c,d.id)||tower1007Costume(c,d))&&costume){
          var charaId=Number(costume[1]),live2dId=costume[2],costumeKey=charaId+':'+live2dId;
          check(a.presentType==='LIVE2D'&&a.quantity===1&&a.genericId===charaId&&a.genericCode===live2dId&&c.tables.live2d[costumeKey],'invalid_limited_mission_costume');
          var costumes=s.userLive2dList||(s.userLive2dList=[]),matches=costumes.filter(function(x){return x.charaId===charaId&&x.live2dId===live2dId;});
          check(matches.length<=1&&(!matches.length||matches[0].userId===s.gameUser.userId),'invalid_limited_mission_costume_owner');
          var owned=matches[0]||{userId:s.gameUser.userId,charaId:charaId,live2dId:live2dId};
          if(chosen.length&&!matches.length)costumes.push(owned);
          check(chosen.length||matches.length,'missing_limited_claim_costume');changed.userLive2dList[costumeKey]=owned;return;
        }
        var match=/^(ITEM|GIFT)_(.+)_(\d+)$/.exec(codes[i]);check(match&&a.presentType===match[1]&&whole(a.quantity)&&a.quantity>0&&a.quantity===Number(match[3]),'unsupported_museum_mission_reward');
        var kind=match[1]==='ITEM'?'item':'gift',key=kind+'Id',id=kind==='item'?match[2]:Number(match[2]),list=kind==='item'?'userItemList':'userGiftList';
        check(a[kind==='gift'?'genericId':key]===id&&c.tables[kind][id]&&Array.isArray(s[list]),'missing_limited_mission_inventory');
        var balances=s[list].filter(function(b){return b[key]===id;});check(balances.length<=1,'duplicate_limited_mission_balance');
        var balance=balances[0]||{userId:s.gameUser.userId,quantity:0,createdAt:stamp};balance[key]=id;
        if(!balances.length&&kind==='item'){balance.environmentId='COMMON';balance.total=0;}
        check(balance.userId===s.gameUser.userId&&(balance.environmentId===undefined||balance.environmentId==='COMMON')&&whole(balance.quantity)&&whole(balance.quantity+a.quantity),'invalid_limited_mission_balance');
        if(chosen.length){if(!balances.length)s[list].push(balance);balance.quantity+=a.quantity;if(kind==='item'&&id==='EVENT_DAILYTOWER_1218_EXCHANGE_1')currencyGain+=a.quantity;}
        changed[list][id]=balance;
      });
    });
    if(!chosen.length&&!retry.length)return {changed:false,body:{resultCode:'success'}};
    if(chosen.length){
      chosen.forEach(function(r){r.clearedCount=0;if(definition(c,r.challengeId).bean!=='LIMITED_MEMBER_EVENT_QUEST'&&!raidMission(c,r.challengeId))r.count=0;r.receivedAt=stamp;r.update=false;});
      p.museumMissionClaimLast={signature:signature,ids:chosen.map(function(r){return r.challengeId;})};
    }
    var body={resultCode:'success'};
    Object.keys(changed).forEach(function(key){var keys=Object.keys(changed[key]);if(keys.length)body[key]=hydrate(key,keys.map(function(id){return changed[key][id];}),c);});
    if(richeChanged)body.gameUser=hydrate('gameUser',s.gameUser,c);
    body[KEY]=(chosen.length?chosen:retry).map(function(r){return hydrated(r,c,true);});
    if(chosen.length&&currencyGain)progressTower(p,c,{currency:currencyGain},at(p,now),now,body);
    return {changed:chosen.length>0,profile:p,body:body};
  }
  function progressTower(p,c,event,stamp,now,body){return progressCounted(p,c,tower(c),event,stamp,now,body);}
  // One existing per-challenge durable counter; no parallel training ledger.
  function progressCounted(p,c,source,event,stamp,now,body){
    if(!source)return;var seen=index(p,c),deltas=[];
    Object.keys(source.challenges).forEach(function(id){
      var m=definition(c,Number(id));if(!active(c,m,stamp))return;
      var increment=m.bean==='ITEM_SUM'?(event.currency||0):m.bean==='EVENT_QUEST_CLEAR'?(Number(m.parameter)===event.questId?1:0):(event.member?1:0);
      if(!increment)return;
      var r=seen[id];if(!r){r={userId:p.state.gameUser.userId,challengeId:m.id,clearedCount:0,count:0,update:false};(p.state[KEY]||(p.state[KEY]=[])).push(r);}
      if(r.receivedAt||m.bean==='EVENT_QUEST_CLEAR'&&r.clearedAt)return;
      check(whole(increment)&&whole(r.clearedCount+increment),'invalid_limited_mission_progress');
      r.clearedCount+=increment;r.count=m.bean==='LIMITED_MEMBER_EVENT_QUEST'?r.clearedCount:0;r.update=false;
      if(r.clearedCount>=m.count&&!r.clearedAt)r.clearedAt=clock.format(now);
      deltas.push(hydrated(r,c,true));
    });
    if(deltas.length)body[KEY]=(body[KEY]||[]).concat(deltas);
  }
  function progressRaid(before,p,c,params,now,body){
    var a=before.battleSession;
    if(!raid(c)||!a||params.result!=='SUCCESSFUL'||c.walpurgis.questIds.indexOf(a.quest.questBattleId)<0)return;
    var stamp=a.limitedMissionContentTime||at(before,now),seen=index(p,c),deltas=[];clock.parse(stamp);
    function dp(profile){return profile.walpurgis1217&&profile.walpurgis1217.raid?profile.walpurgis1217.raid.totalDevotionPoint:0;}
    var gained=dp(p)-dp(before);check(whole(gained)&&whole(a.usedAp),'invalid_walpurgis_mission_gain');
    // Original announcement4381: AP spent on defeat/retire never counts.
    // Progress is the successful frozen battle's AP and committed personal DP,
    // not device time, imported quest clears, request counters or global damage.
    Object.keys(raid(c).challenges).forEach(function(id){
      var m=definition(c,Number(id));if(m.bean==='DUMMY'||!active(c,m,stamp))return;
      var inc=m.bean==='USE_PUELLA_QUEST_AP'?a.usedAp:gained;if(!inc)return;
      var r=seen[id];if(!r){r={userId:p.state.gameUser.userId,challengeId:m.id,clearedCount:0,count:0,update:false};(p.state[KEY]||(p.state[KEY]=[])).push(r);}
      if(r.receivedAt)return;
      check(whole(r.count||0)&&whole((r.count||0)+inc),'invalid_limited_mission_progress');
      r.count=(r.count||0)+inc;r.clearedCount=r.count;r.update=false;
      if(r.count>=m.count&&!r.clearedAt)r.clearedAt=clock.format(now);
      deltas.push(hydrated(r,c,true));
    });
    if(deltas.length)body[KEY]=(body[KEY]||[]).concat(deltas);
  }
  function diaryContract(m){return {id:m.id,groupId:m.groupId,bean:m.bean,parameter:m.parameter,count:m.count,rewardCodes:m.rewardCodes,startAt:m.startAt,endAt:m.endAt,closeAt:m.closeAt};}
  function captureTraining(p,c,questId,contentStamp){
    var a=p.battleSession,source=a&&a.training&&training(c,a.training.eventId),ids=source&&source.questMissionIds[String(questId)];if(!ids)return;
    check(a.quest.questBattleId===questId&&a.training.eventId===source.eventId&&a.training.calendarKey===source.calendarKey,'training_mission_capture_identity');clock.parse(contentStamp);
    var contracts=ids.map(function(id){return diaryContract(definition(c,id));}),legacy=source.eventId===1001,original=source.policy==='original-training1094-limited-missions-v1';
    a.trainingLimitedMissions={version:legacy?1:original?3:2,policy:legacy?'training1001-frozen-limited-qualification-v1':original?'training-original-frozen-limited-qualification-v3':'training-event-frozen-limited-qualification-v2',eventId:source.eventId,userId:p.state.gameUser.userId,questBattleId:questId,eligible:source.entryEnabled===true&&contracts.every(function(m){return active(c,m,contentStamp);}),contentTime:contentStamp,contracts:contracts};
    if(!legacy)a.trainingLimitedMissions.calendarKey=source.calendarKey;
  }
  function advanceTraining(before,p,c,params,now,body){
    var a=before.battleSession;if(!a||!a.training||params.result!=='SUCCESSFUL')return;
    var frozen=a.trainingLimitedMissions;if(!frozen)return; // No invented prior completion.
    // Old frozen battles finish against their exact retired definitions, never both catalogs.
    var first=frozen.contracts&&frozen.contracts[0],source=first&&trainingForMission(c,first.id)||training(c,a.training.eventId),ids=source&&source.questMissionIds[String(a.quest.questBattleId)];if(!ids)return;
    var legacy=source.eventId===1001,original=source.policy==='original-training1094-limited-missions-v1';
    check(a.training.eventId===source.eventId&&a.training.calendarKey===source.calendarKey&&frozen.version===(legacy?1:original?3:2)&&frozen.policy===(legacy?'training1001-frozen-limited-qualification-v1':original?'training-original-frozen-limited-qualification-v3':'training-event-frozen-limited-qualification-v2')&&frozen.eventId===source.eventId&&(legacy||frozen.calendarKey===source.calendarKey)&&frozen.userId===before.state.gameUser.userId&&frozen.userId===p.state.gameUser.userId&&frozen.questBattleId===a.quest.questBattleId&&typeof frozen.eligible==='boolean'&&Array.isArray(frozen.contracts)&&frozen.contracts.length===ids.length,'training_mission_frozen_identity');
    ids.forEach(function(id,i){var contract=diaryContract(definition(c,id)),old=frozen.contracts[i];check(old,'training_mission_frozen_identity');Object.keys(contract).forEach(function(k){check(old[k]===contract[k],'training_mission_definition_changed');});});
    clock.parse(frozen.contentTime);if(!frozen.eligible)return;
    check(ids.every(function(id){return active(c,definition(c,id),frozen.contentTime);}), 'training_mission_frozen_period');
    var event={questId:source.questAliases&&source.questAliases[String(a.quest.questBattleId)]||a.quest.questBattleId};
    if(original){
      function balance(profile){var rows=(profile.state.userItemList||[]).filter(function(r){return r.itemId===source.currencyItemId;});check(rows.length<=1,'duplicate_training_mission_currency');var r=rows[0];check(!r||r.userId===profile.state.gameUser.userId&&whole(r.quantity),'invalid_training_mission_currency');return r?r.quantity:0;}
      // Only the exact successful settlement's committed potion gain; not held balance,
      // shop inventory, other-period tokens, or a second replay of the result receipt.
      event.currency=balance(p)-balance(before);check(whole(event.currency),'invalid_training_mission_currency_gain');
    }
    progressCounted(p,c,source,event,frozen.contentTime,now,body);
  }
  function winterCollectionRow(c,m){
    var s=c.winter1120ClearLimited;return !!(s&&s.collectIds&&s.collectIds.indexOf(m.id)>=0&&s.challenges[m.id]&&m.groupId===1901120&&m.parameter==='EVENT_DAILYTOWER_1120_EXCHANGE_1'&&s.currencyItemId===m.parameter);
  }
  function captureWinterCollection(p,c,id,stamp){
    var w=c.winter1120ClearLimited,a=p.battleSession,t=c.dailyTowerEvents&&c.dailyTowerEvents[1120];
    if(!w||!w.collectIds||!t||!a||a.quest.eventId!==1120||!t.quests[id])return;
    if(a.quest.questBattleId!==id||a.quest.useItemId!=='EVENT_DAILYTOWER_1120_KEY')return;
    var m=definition(c,w.collectIds[0]),s=diaryForMission(c,m.id);
    a.winter1120Collection={version:1,eventId:1120,id:a.id,quest:id,userId:p.state.gameUser.userId,stamp:stamp,eligible:s.entryEnabled===true&&active(c,m,stamp)};
  }
  function advanceWinterCollection(before,p,c,params,now,body){
    var a=before.battleSession,f=a&&a.winter1120Collection,w=c.winter1120ClearLimited;
    if(!w||!w.collectIds||!f||params.result!=='SUCCESSFUL')return;
    check(f.version===1&&f.eventId===1120&&f.id===a.id&&f.quest===a.quest.questBattleId&&a.quest.eventId===1120&&f.userId===before.state.gameUser.userId&&f.userId===p.state.gameUser.userId&&typeof f.eligible==='boolean','winter1120_collection_frozen_identity');
    if(!f.eligible)return;
    var key=w.currencyItemId;
    function balance(profile){var rows=profile.state.userItemList.filter(function(x){return x.itemId===key;});check(rows.length<=1&&(!rows.length||rows[0].userId===f.userId&&whole(rows[0].quantity)),'winter1120_collection_wallet');return rows.length?rows[0].quantity:0;}
    var gain=balance(p)-balance(before);check(whole(gain),'winter1120_collection_gain');if(!gain)return;
    var pool={};w.collectIds.forEach(function(id){var m=definition(c,id);check(winterCollectionRow(c,m)&&active(c,m,f.stamp),'winter1120_collection_rules');pool[id]=m;});
    progressCounted(p,c,{challenges:pool},{currency:gain},f.stamp,now,body);
  }
  function captureBattle(p,c,questId,contentStamp){
    captureWinterCollection(p,c,questId,contentStamp);
    captureTraining(p,c,questId,contentStamp);
    var source=diaryForQuest(c,questId),id=source&&source.questMissionIds[String(questId)];if(!id)return;
    var a=p.battleSession;check(a&&a.quest.questBattleId===questId,'tower_mission_capture_identity');clock.parse(contentStamp);
    var m=definition(c,id),legacy=source.eventId===1035;a.towerLimitedMission={version:legacy?1:2,policy:legacy?'tower1035-frozen-limited-qualification-v1':'tower-event-frozen-limited-qualification-v2',eventId:source.eventId,questBattleId:questId,challengeId:id,eligible:source.entryEnabled===true&&offered(c,m,contentStamp)&&active(c,m,contentStamp),contentTime:contentStamp,contract:diaryContract(m)};
    if(aquarium(m))a.towerLimitedMission.eligible=a.towerLimitedMission.eligible&&freshAquarium(p,a.quest);
    if(!legacy){a.towerLimitedMission.calendarKey=source.calendarKey;a.towerLimitedMission.userId=p.state.gameUser.userId;}
  }
  function advanceDiary(before,p,c,params,now,body){
    var a=before.battleSession,source=a&&diaryForQuest(c,a.quest.questBattleId),id=source&&source.questMissionIds[String(a.quest.questBattleId)];if(!id||params.result!=='SUCCESSFUL')return;
    var m=definition(c,id),frozen=a.towerLimitedMission,contentStamp;
    if(frozen){
      var legacy=source.eventId===1035;
      check(frozen.version===(legacy?1:2)&&frozen.policy===(legacy?'tower1035-frozen-limited-qualification-v1':'tower-event-frozen-limited-qualification-v2')&&frozen.eventId===source.eventId&&(legacy||frozen.calendarKey===source.calendarKey&&frozen.userId===before.state.gameUser.userId&&frozen.userId===p.state.gameUser.userId)&&frozen.questBattleId===a.quest.questBattleId&&frozen.challengeId===id&&typeof frozen.eligible==='boolean'&&frozen.contract,'tower_mission_frozen_identity');
      var contract=diaryContract(m);Object.keys(contract).forEach(function(k){check(frozen.contract[k]===contract[k],'tower_mission_definition_changed');});
      clock.parse(frozen.contentTime);if(!frozen.eligible)return;contentStamp=frozen.contentTime;
      check(active(c,m,contentStamp),'tower_mission_frozen_period');
    }else{
      // A pre-feature pending battle can earn a task only on its actual new
      // successful result in the currently active period. Never backfill
      // imported clear flags or manufacture a receivedAt receipt.
      if(aquarium(m)||source.eventId===1142||source.eventId===1120||source.entryEnabled!==true)return;contentStamp=at(before,now);if(!offered(c,m,contentStamp)||!active(c,m,contentStamp))return;
    }
    if(aquarium(m)){
      var settledAt=at(before,now),result=body.userQuestBattleResultList&&body.userQuestBattleResultList[0];
      // Require the actual first victory and its current settlement. Old
      // quest/master rows, imports and an out-of-period finish are not grants.
      if(!freshAquarium(before,a.quest)||settledAt<contentStamp||!active(c,m,settledAt)||!result||
         result.userId!==frozen.userId||result.id!==a.id||result.questBattleStatus!=='SUCCESSFUL')return;
      advance(p,c,a.quest.questBattleId,true,settledAt,now,body,a.id);
    }else advance(p,c,a.quest.questBattleId,true,contentStamp,now,body);
  }
  function advanceBattle(before,p,c,params,now,body){
    advanceTraining(before,p,c,params,now,body);
    advanceDiary(before,p,c,params,now,body);
    advanceWinterCollection(before,p,c,params,now,body);
    progressRaid(before,p,c,params,now,body);
    var a=before.battleSession;if(!tower(c)||!a||params.result!=='SUCCESSFUL'||!c.dailyTower.quests[String(a.quest.questBattleId)])return;
    var stamp=a.limitedMissionContentTime||at(before,now),id='EVENT_DAILYTOWER_1218_EXCHANGE_1';clock.parse(stamp);
    function balance(profile){var rows=(profile.state.userItemList||[]).filter(function(r){return r.itemId===id;});check(rows.length<=1,'duplicate_limited_mission_balance');return rows.length?rows[0].quantity:0;}
    var gain=balance(p)-balance(before);check(whole(gain),'invalid_limited_mission_progress');
    // The original 29->30 witness counts the owned 1120 member; the current
    // admitted helpers are Momoko/NPC358, never 1120. Switching owned1120 keeps
    // its identity. Equipment and purchased balances are not progress sources.
    var member=a.native.playerList.some(function(player){return player.charId===1120&&!player.helper;});
    progressTower(p,c,{currency:gain,questId:a.quest.questBattleId,member:member},stamp,now,body);
  }
  return {pageStatus:scoped(pageStatus),pageRows:scoped(pageRows),diagnostics:scoped(diagnostics),captureBattle:scoped(captureBattle),advanceBattle:scoped(advanceBattle),enabled:scoped(enabled),project:scoped(project),rows:scoped(rows),groups:scoped(groups),advance:scoped(advance),apply:scoped(apply)};
}));
