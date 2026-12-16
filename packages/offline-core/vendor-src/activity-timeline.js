/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'));
  else root.MagiaOfflineActivityTimeline=factory(root.MagiaOfflineContentClock);
}(this,function(clock){
  'use strict';
  function clone(x){return JSON.parse(JSON.stringify(x));}
  function visible(row,at){
    return at>=clock.parse(clock.towerStartAt(row))&&at<=clock.parse(row.closeAt||row.endAt);
  }
  function metadata(profile,catalog,wall){
    var timeline=catalog.activityTimeline;if(!timeline)return null;
    if(timeline.formatVersion!==1)throw Error('invalid_activity_timeline');
    var at=clock.time(profile,wall),regular=[],seen={};
    (timeline.regularEventList||[]).concat(catalog.eventRecords?catalog.eventRecords.regularEventList:[]).forEach(function(row){
      if(seen[row.regularEventId])return;seen[row.regularEventId]=true;
      if(visible(row,at))regular.push(clone(row));
    });
    regular.sort(function(a,b){return clock.parse(b.startAt)-clock.parse(a.startAt);});
    return {regularEventList:regular,eventList:(timeline.eventList||[]).filter(function(row){return visible(row,at);}).map(clone)};
  }
  function entryCriteria(profile,event) {
    var rule=event.regularEventCondition;
    if(!rule)return true;
    if(rule.code!=='MAIN'||rule.value!==1||!/^\d+$/.test(String(rule.parameter)))throw Error('unsupported_event_entry_condition');
    var uid=profile.state.gameUser.userId,id=Number(rule.parameter),rows=(profile.state.userSectionList||[]).filter(function(x){return x.sectionId===id;});
    if(rows.length>1||(rows.length&&rows[0].userId!==uid))throw Error('foreign_event_gate_progress');
    return rows.length===1&&rows[0].cleared===true;
  }
  function groupAdmission(profile,catalog,wall) {
    if(!catalog.activityTimeline)return null;
    var event=catalog.groupBattle.event,at=clock.time(profile,wall),g=event.regularEventGroupBattle;
    // Settlement remains available after a round boundary. Only starting or
    // joining uses the selected content date; daily quotas retain wall time.
    // Only the explicitly indexed standalone heart opts out of the archived
    // online main-story participation prerequisite. This changes admission,
    // never userSectionList, completion, content dates, rewards or daily quota.
    var localEntry=(catalog.groupBattle.policy==='indexed-group-battle-2039-local-v1'||catalog.groupBattle.policy==='same-enemy-2036-local-v1')&&
      catalog.groupBattle.entryAccess==='local-indexed-heart-no-main-clear-v1'&&
      [2036,2039].indexOf(event.regularEventId)>=0;
    return {entryCriteria:localEntry||entryCriteria(profile,event),visible:visible(event,at),
      battlePeriod:(at>=clock.parse(g.preliminaryRoundStartAt)&&at<clock.parse(g.preliminaryRoundEndAt))||
        (at>=clock.parse(g.finalRoundStartAt)&&at<clock.parse(g.finalRoundEndAt))};
  }
  return {metadata:metadata,visible:visible,entryCriteria:entryCriteria,groupAdmission:groupAdmission};
}));
