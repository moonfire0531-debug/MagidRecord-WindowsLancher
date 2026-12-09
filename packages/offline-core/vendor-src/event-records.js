/* SPDX-License-Identifier: GPL-3.0-only. Original EventRecord read projection; never grants results. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();else root.MagiaOfflineEventRecords=factory();
}(this,function(){
 'use strict';
 var OWN=Object.prototype.hasOwnProperty;
 function check(v,e){if(!v)throw Error(e);}
 function clone(v){return JSON.parse(JSON.stringify(v));}
 function integer(n){return typeof n==='number'&&isFinite(n)&&n>=0&&n<=9007199254740991&&Math.floor(n)===n;}
 function project(profile,catalog){
  var rules=catalog.eventRecords;
  check(rules&&rules.formatVersion===1&&Array.isArray(rules.regularEventList),'missing_event_record_catalog');
  var known={},saved=profile.state.userGroupBattle;
  rules.regularEventList.forEach(function(m){
   check(integer(m.regularEventId)&&m.regularEventId>0&&!OWN.call(known,String(m.regularEventId)),'invalid_event_record_master');
   known[String(m.regularEventId)]=true;
  });
  // Original new/unparticipated accounts use empty arrays for both maps.
  // Scores are read only from this local profile, never archive account data.
  if(saved===undefined)return {allRegularEventList:clone(rules.regularEventList),totalMap:[],dailyMap:[]};
  check(saved&&typeof saved==='object'&&!Array.isArray(saved),'invalid_event_record_state');
  function map(kind){
   var value=saved[kind];
   check(value&&typeof value==='object','invalid_event_record_'+kind);
   check(!Array.isArray(value)||value.length===0,'invalid_event_record_map_array');
   Object.keys(value).forEach(function(id){
    check(/^[1-9][0-9]*$/.test(id)&&OWN.call(known,id),'missing_event_record_master_'+id);
    var record=value[id];
    if(kind==='totalMap'){
     // The original page excludes events2001/2002; archived2001 may use grade"0".
     // Preserve that witnessed sentinel without allowing it for other events.
     var validGrade=record&&(rules.grades.indexOf(record.grade)>=0||
       (record.grade==='0'&&(rules.legacyGradeZeroEventIds||[]).indexOf(Number(id))>=0));
     check(record&&typeof record==='object'&&!Array.isArray(record)&&integer(record.totalGp)&&validGrade,'invalid_event_record_total');
    }else{
     check(Array.isArray(record)&&record.length>0&&record.length<=5,'invalid_event_record_daily');
     var days={};record.forEach(function(day){
      check(day&&integer(day.days)&&day.days>=1&&day.days<=5&&!days[day.days]&&integer(day.maxDailyDamage)&&rules.emblems.indexOf(day.emblem)>=0,'invalid_event_record_day');
      days[day.days]=true;
     });
     check(saved.totalMap&&OWN.call(saved.totalMap,id),'event_record_daily_without_total');
    }
   });
   return clone(value);
  }
  return {allRegularEventList:clone(rules.regularEventList),totalMap:map('totalMap'),dailyMap:map('dailyMap')};
 }
 // Ranking history is a personal record, not a shared event master. The
 // original HistoryView consumes this list directly from the page response.
 // Keep an untouched/new bank empty; never seed it with an archive player's
 // points, class, or participation just because the event definition exists.
 function rankingHistory(profile){
  var s=profile.state,owner=s.gameUser.userId,rows=s.userArenaBattleRankingHistoryList;
  if(rows===undefined)return [];
  check(Array.isArray(rows),'invalid_ranking_history_list');
  var seen={};
  rows.forEach(function(row){
   check(row&&row.userId===owner,'foreign_ranking_history');
   var id=row.eventId,e=row.event;
   check(integer(id)&&id>0&&!OWN.call(seen,String(id)),'invalid_or_duplicate_ranking_history_event');seen[id]=true;
   check(e&&e.eventId===id&&e.eventType==='ARENARANKING'&&typeof e.name==='string'&&e.name.length>0,'invalid_ranking_history_event');
   ['startAt','endAt'].forEach(function(k){check(typeof e[k]==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(e[k]),'invalid_ranking_history_date');});
   check(e.startAt<=e.endAt,'invalid_ranking_history_period');
   check(integer(row.rankingArenaPoint)&&integer(row.rankingBattleCount),'invalid_ranking_history_score');
   // These are the fifteen rank emblems in the original ArenaCommon.css.
   check(row.definiteClassRank===undefined||(typeof row.definiteClassRank==='string'&&/^[SABCD][123]$/.test(row.definiteClassRank)),'invalid_ranking_history_class');
   check(row.eventArenaRanking===undefined||(row.eventArenaRanking&&row.eventArenaRanking.eventId===id),'invalid_ranking_history_rules');
  });
  return clone(rows);
 }
 return {project:project,rankingHistory:rankingHistory};
}));
