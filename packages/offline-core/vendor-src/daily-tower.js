/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./ap'));
 else root.MagiaOfflineDailyTower=factory(root.MagiaOfflineAP);
}(this,function(ap){
 'use strict';
 function copy(x){if(x&&x.formatVersion===1&&x.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(x);return JSON.parse(JSON.stringify(x));}
 function check(x,e){if(!x)throw Error(e);}
 // The host serializes each dispatch. Reuse validated catalog definitions
 // only inside that synchronous request, including its derived catalog views.
 // No profile, date, availability result or cache survives the finally block.
 var catalogValidation=null;
 function withCatalogValidation(fn){var previous=catalogValidation;catalogValidation=[];
  try{return fn();}finally{catalogValidation=previous;}
 }
 function rememberDefinitions(c,all){if(catalogValidation)catalogValidation.push({catalog:c,all:all});return all;}
 function definitions(c){
  if(catalogValidation)for(var i=0;i<catalogValidation.length;i++)if(catalogValidation[i].catalog===c)return catalogValidation[i].all;
  var out={},quests={},sections={};
  function add(d,key,extension){
   if(!d||!d.routesEnabled)return;
   var e=d.event,id=e&&e.eventId,questIds;
   check(typeof id==='number'&&id>0&&id===Math.floor(id)&&e.eventType==='DAILYTOWER','daily_tower_event_identity');
   if(key!==undefined)check(String(id)===key,'daily_tower_registry_key');
   if(out[id]){check(out[id]===d||JSON.stringify(out[id])===JSON.stringify(d),'daily_tower_event_conflict');return;}
   // Registry entries are closed running definitions, not banner/event masters.
   // A header alone must never make an un-recovered event look playable.
   check(Array.isArray(d.sectionIds)&&d.sectionIds.length&&d.quests&&(questIds=Object.keys(d.quests)).length&&Array.isArray(d.schedule),'daily_tower_definition_incomplete');
   check(typeof e.startAt==='string'&&typeof e.endAt==='string'&&e.startAt<=e.endAt,'daily_tower_event_dates');
   d.sectionIds.forEach(function(sid){
    check(!sections[sid],'daily_tower_section_event_conflict');sections[sid]=id;
    if(extension){var s=c.tables.section[sid];check(s&&s.sectionId===sid&&s.eventId===id,'daily_tower_section_missing');}
   });
   for(var i=0;i<questIds.length;i++){
    var qid=questIds[i];
    check(!quests[qid],'daily_tower_quest_event_conflict');quests[qid]=id;
    if(extension){
     var q=c.tables.questBattle[qid],n=c.battle&&c.battle.quests[qid];
     check(q&&String(q.questBattleId)===qid&&q.eventId===id&&d.sectionIds.indexOf(q.sectionId)>=0,'daily_tower_quest_missing');
     check(n&&n.native&&Array.isArray(n.native.waveList)&&n.native.waveList.length,'daily_tower_native_missing');
    }
   }
   out[id]=d;
  }
  add(c.dailyTower,undefined,false);
  Object.keys(c.dailyTowerEvents||{}).forEach(function(key){add(c.dailyTowerEvents[key],key,true);});
  return rememberDefinitions(c,out);
 }
 function enabled(c){return Object.keys(definitions(c)).length>0;}
 function view(c,d,all,time){
  if(c.dailyTower===d&&!d.keyRule)return c;
  var result={};Object.keys(c).forEach(function(k){result[k]=c[k];});
  result.dailyTower=d;result.dailyTowerEvents=all;
  if(d.keyRule&&d.keyRule.contextualPieces){var visiblePieces=Object.keys(d.keyRule.contextualPieces).filter(function(n){return !d.keyRule.pieceOpensAt||!d.keyRule.pieceOpensAt[n]||time>=d.keyRule.pieceOpensAt[n];});result.tables={};Object.keys(c.tables).forEach(function(k){result.tables[k]=c.tables[k];});result.tables.piece={};Object.keys(c.tables.piece).forEach(function(k){result.tables.piece[k]=c.tables.piece[k];});visiblePieces.forEach(function(k){result.tables.piece[k]=d.keyRule.contextualPieces[k];});result.ordinaryGacha={};Object.keys(c.ordinaryGacha).forEach(function(k){result.ordinaryGacha[k]=c.ordinaryGacha[k];});result.ordinaryGacha.activeEventPieceIds=(c.ordinaryGacha.activeEventPieceIds||[]).slice();visiblePieces.map(Number).forEach(function(id){if(result.ordinaryGacha.activeEventPieceIds.indexOf(id)<0)result.ordinaryGacha.activeEventPieceIds.push(id);});}
  rememberDefinitions(result,all);return result;
 }
 function inWindow(d,time){return time>=d.event.startAt&&time<=d.event.endAt;}
 function requestedId(params){
  if(!Object.prototype.hasOwnProperty.call(params,'eventId'))return null;
  var id=params.eventId;
  check((typeof id==='number'&&id>0&&id===Math.floor(id))||(typeof id==='string'&&/^[1-9][0-9]*$/.test(id)),'daily_tower_invalid_event_id');
  return String(id);
 }
 function scope(c,p,params,time,path){
  var all=definitions(c),ids=Object.keys(all),top=path==='/magica/api/page/EventDailyTowerTop',matches=[];
  params=params||{};
  if(!ids.length)return c;
  if(top){
   // Original banners contain no eventId. Their shared route is selected by
   // the historical clock; an explicit ID constrains, never replaces, time.
   var id=requestedId(params);
   if(id!==null){check(!c.activityOverrideScope||!c.activityOverrideScope.dailyTowerEventId||String(c.activityOverrideScope.dailyTowerEventId)===id,'daily_tower_forced_event_mismatch');check(all[id],'daily_tower_event_not_restored');check(inWindow(all[id],time),'daily_tower_not_open');matches=[id];}
   else if(c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId){matches=[String(c.activityOverrideScope.dailyTowerEventId)];}
   else matches=ids.filter(function(k){return inWindow(all[k],time);});
   check(matches.length>0,'daily_tower_not_open');
   check(matches.length===1,'daily_tower_event_ambiguous');
   return view(c,all[matches[0]],all,time);
  }
  var qid=params.questBattleId;
  // Native continuation/result remains bound to the original active battle,
  // even if the event closes between start and settlement.
  // Mirrors share the native endpoint but have no quest master. Do not bind
  // their pending battle to a Daily Tower quest or block its native response.
  if(/^\/magica\/api\/quest\/native\//.test(path)&&p.battleSession&&p.battleSession.kind!=='ARENA')qid=p.battleSession.quest.questBattleId;
  if(qid!==undefined)matches=ids.filter(function(k){return all[k].quests[String(qid)];});
  if(!matches.length&&/^\/magica\/api\/userQuestAdventure\//.test(path)&&params.adventureId!==undefined)
   matches=ids.filter(function(k){return all[k].event.startStoryId===params.adventureId;});
  check(matches.length<=1,'daily_tower_binding_ambiguous');
  if(!matches.length)matches=ids.filter(function(k){return inWindow(all[k],time);});
  // Unrelated pages outside an event keep the legacy context; projection
  // still marks every known event's sections unavailable.
  if(matches.length!==1)return c;
  return view(c,all[matches[0]],all,time);
 }
 function owned(s,key){var rows=s[key]||[];check(Array.isArray(rows)&&rows.every(function(x){return x.userId===s.gameUser.userId;}),'daily_tower_owner_mismatch');return rows;}
 function active(p,c,time,definition){var e=(definition||c.dailyTower).event,forced=c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId;return (!forced||forced===e.eventId)&&p.state.user.tutorialId==='TU997'&&time>=e.startAt&&time<=e.endAt;}
 function previousSectionCleared(p,s,index){
  if(!s.openConditionSectionId)return true;
  var rows=index?(index.sections[typeof s.openConditionSectionId+':'+String(s.openConditionSectionId)]||[]):owned(p.state,'userSectionList').filter(function(r){return r.sectionId===s.openConditionSectionId;});
  check(rows.length<=1,'duplicate_daily_tower_prerequisite');return rows.length===1&&rows[0].cleared===true;
 }
 // Original schedules sometimes omit the year. Resolve only a unique real
 // timestamp inside this event's window; never compare MM/DD with YYYY/MM/DD.
 function validOpeningStamp(value){
  var m=typeof value==='string'&&/^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if(!m)return false;
  var y=Number(m[1]),month=Number(m[2]),day=Number(m[3]),hour=Number(m[4]),minute=Number(m[5]),second=Number(m[6]);
  var days=[31,(y%4===0&&(y%100!==0||y%400===0))?29:28,31,30,31,30,31,31,30,31,30,31];
  return y>0&&month>=1&&month<=12&&day>=1&&day<=days[month-1]&&hour<24&&minute<60&&second<60;
 }
 function effectiveOpeningStamp(d,raw){
  if(validOpeningStamp(raw))return raw;
  if(typeof raw!=='string'||!/^\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(raw))return null;
  var start=d.event.startAt,end=d.event.endAt,found=null;
  if(!validOpeningStamp(start)||!validOpeningStamp(end)||start>end)return null;
  for(var y=Number(start.slice(0,4)),last=Number(end.slice(0,4));y<=last;y++){
   var stamp=('0000'+y).slice(-4)+'/'+raw;
   if(validOpeningStamp(stamp)&&stamp>=start&&stamp<=end){if(found!==null)return null;found=stamp;}
  }
  return found;
 }
 function sectionDateReached(d,s,time){var stamp=effectiveOpeningStamp(d,s.openDate);return stamp!==null&&time>=stamp;}
 // The original schedule view sorts, groups and slices full YYYY/MM/DD dates.
 // Expand only unambiguous short stamps on the outgoing page copy, never the master.
 function pageSchedule(d){
  var rows=copy(d.schedule);rows.forEach(function(row){
   var raw=row.openDate;if(typeof raw==='string'&&raw.length===14){
    var resolved=effectiveOpeningStamp(d,raw);if(resolved!==null)row.openDate=resolved;
   }
  });return rows;
 }
 function sectionOpen(p,c,time,id,index,definition){var d=definition||c.dailyTower,s=c.tables.section[String(id)],forced=c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId===d.event.eventId;return active(p,c,time,d)&&d.sectionIds.indexOf(id)>=0&&s&&(forced||sectionDateReached(d,s,time))&&previousSectionCleared(p,s,index);}
 function projectionIndex(s){
  var index={sections:Object.create(null),quests:Object.create(null)};
  owned(s,'userSectionList').forEach(function(row){
   var key=typeof row.sectionId+':'+String(row.sectionId),map=index.sections;(map[key]||(map[key]=[])).push(row);
  });
  // Quests are only counted. Keep the full owner sweep and defer duplicate
  // rejection until the same event visits that id; section rows are writable.
  owned(s,'userQuestBattleList').forEach(function(row){
   var id=row.questBattleId;
   // Preserve invalid-ID coercion failures, but never alias a string or array to a number.
   if(typeof id!=='number'){String(row.questBattleId);return;}
   var map=index.quests;
   map[id]=(map[id]||0)+1;
  });return index;
 }
 function projectOne(p,c,time,stamp,index,d){
  // project() already validated every event once, owns this request's profile,
  // and validated both progress arrays. No catalog/save cache survives a call.
  var s=p.state,sections=s.userSectionList||[],quests=s.userQuestBattleList||[];
  d.sectionIds.forEach(function(id){var rows=index.sections[typeof id+':'+String(id)]||[];check(rows.length<=1,'duplicate_daily_tower_section');var available=sectionOpen(p,c,time,id,index,d);
   if(rows.length)rows[0].canPlay=available;
   else if(available){var row={userId:s.gameUser.userId,sectionId:id,canPlay:true,cleared:false,createdAt:stamp};sections.push(row);index.sections[typeof id+':'+String(id)]=[row];}
  });
  Object.keys(d.quests).forEach(function(key){var id=Number(key),q=c.tables.questBattle[key],count=index.quests[id]||0;check(count<=1,'duplicate_daily_tower_quest');
   if(!count&&sectionOpen(p,c,time,q.sectionId,index,d)){var row={userId:s.gameUser.userId,questBattleId:id,cleared:false,rewardDone:false,clearCount:0,maxDamage:0,createdAt:stamp};
    for(var i=1;i<=3;i++)row['missionStatus'+i]=q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';quests.push(row);index.quests[id]=1;}
  });s.userSectionList=sections;s.userQuestBattleList=quests;
  // Original ENDLESS mode selects three independent presets (61..63), not
  // three consecutive battles. Empty presets must exist before the UI opens.
  if(active(p,c,time,d)&&d.sectionIds.some(function(id){return c.tables.section[id].parameter==='DAILYTOWERTYPE=ENDLESSCHALLENGE'&&sectionOpen(p,c,time,id,index,d);})){var decks=owned(s,'userDeckList');
   [61,62,63].forEach(function(id){var matches=decks.filter(function(x){return x.deckType===id;});check(matches.length<=1,'duplicate_daily_tower_deck');if(!matches.length)decks.push({userId:s.gameUser.userId,deckType:id,formationSheetId:111,name:'队伍'+(id-60)});});s.userDeckList=decks;
  }
  return p;
 }
 function project(p,c,time,stamp,ownedProjection){
  var all=definitions(c),ids=Object.keys(all);if(!ids.length)return p;
  if(ownedProjection!==true)p=copy(p);
  var index=projectionIndex(p.state);
  // Projection reads only the shared section/quest masters and this event's
  // definition. Do not copy the entire catalog (including contextual gacha
  // metadata) for every historical event on every native/page request.
  // The original definition/owner/duplicate checks above still run per request.
  ids.forEach(function(id){p=projectOne(p,c,time,stamp,index,all[id]);});return p;
 }
 function metadata(p,c,time){
  var all=definitions(c);return Object.keys(all).filter(function(id){return active(p,c,time,all[id]);}).map(function(id){return copy(all[id].event);});
 }

 // Only select the caption. Never write synthetic quest clears or expose the archived battle IDs for admission.
 var earlyChallengePairs={"1028":[502811,502812,502890,502891,[5028111,5028112,5028113,5028114,5028115,5028116,5028117,5028118,5028119,5028120]],"1030":[503030,503040,503090,503091,[5030301,5030302,5030303,5030304,5030305,5030306,5030307,5030308,5030309,5030310]],"1040":[504020,504030,504090,504091,[5040201,5040202,5040203,5040204,5040205,5040206,5040207,5040208,5040209,5040210]],"1045":[504505,504506,504590,504591,[5045051,5045052,5045053,5045054,5045055,5045056,5045057,5045058,5045059,5045060]],"1054":[505430,505440,505490,505491,[5054301,5054302,5054303,5054304,5054305,5054306,5054307,5054308,5054309,5054310]]};
  // Compare Japan civil times and offset ISO times without depending on the host timezone.
  // Preserve sub-millisecond order at midnight and at the historical read clock.
  function stamp(v){
   var m=typeof v==='string'&&/^(\d{4})([-\/])(\d{2})\2(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(?:Z|([+-])(\d{2}):?(\d{2}))?$/.exec(v);
   if(!m||+m[1]<1000||+m[3]<1||+m[3]>12||+m[4]<1||+m[5]>23||+m[6]>59||+m[7]>59||m[9]&&(+m[10]>23||+m[11]>59))return null;
   var t=Date.UTC(+m[1],+m[3]-1,+m[4],+m[5],+m[6],+m[7]);if(new Date(t).getUTCDate()!==+m[4])return null;
   var off=m[9]?(m[9]==='-'?-1:1)*(60*(+m[10])+(+m[11])):v.slice(-1)==='Z'?0:540;
   return new Date(t-60000*off).toISOString().slice(0,19)+'.'+((m[8]||'')+'000000000').slice(0,9);
  }
 function applyHistoricalChallengeHeader(model,state,c){
  var e=model.eventList[0].eventId,pair=earlyChallengePairs[e],uid=state.gameUser.userId,history=c.dailySelectionSaveMasters;
  if(!pair||!uid||!history)return;
  var local=model.userSectionList.filter(function(u){return u.userId===uid&&u.sectionId===pair[3]&&u.canPlay===true;});
  if(local.length!==1)return;
  // Strip user-supplied hints: only this request's readback may provide one.
  var sec=c.tables.section[pair[3]],bind=sec&&sec.cnSelectionAtoms,archive=history.section[pair[1]];
  if(!bind||!archive||archive.eventId!==e||sec.eventId!==e||sec.parameter!=='DAILYTOWERTYPE=CHALLENGE'||
   !bind.selectionRange||bind.selectionRange.first!==11||bind.selectionRange.last!==20||!bind.atoms||bind.atoms.length!==1||
   bind.atoms[0].native.key!==String(pair[1])||typeof model.cnSelectionTime!=='string'||!sec.openDate||model.cnSelectionTime<sec.openDate)return;
  var old=state.userSectionList.filter(function(u){return u.sectionId===pair[1];});
  // The projected section is already open. A missing archived section row is not
  // a clear: only a dated, fully identified battle of the same player substitutes.
  var second=old[0],nest=second&&second.section;
  if(old.length>1||second&&(second.userId!==uid||second.canPlay!==true||
    second.eventId!==undefined&&second.eventId!==e||nest!==undefined&&(!nest||nest.sectionId!==undefined&&nest.sectionId!==pair[1]||
    nest.userId!==undefined&&nest.userId!==uid||nest.eventId!==undefined&&nest.eventId!==e||nest.questType!==undefined&&nest.questType!=='DAILYTOWER'||
    nest.parameter!==undefined&&nest.parameter!=='DAILYTOWERTYPE=CHALLENGE')))return;
  if(archive.sectionId!==pair[1]||archive.parameter!=='DAILYTOWERTYPE=CHALLENGE')return;
  var readAt=stamp(model.cnSelectionTime),endAt=stamp(model.eventList[0].endAt),startAt=stamp(model.eventList[0].startAt),openAt=stamp(sec.openDate);
  // Only a creation within this edition is evidence of content time.
  // Never let a later unlock corroborate an undated win or a mere prefix.
  // A separately dated, fully identified rear win remains independent.
  var born=second&&stamp(second.createdAt);
  if(born&&startAt&&endAt&&readAt&&born>=startAt&&born<=endAt&&born>readAt)second=null;
  function witness(row,m,id,section,strict){
   if(!m||m.questBattleId!==id||m.eventId!==e||m.sectionId!==section||!Number.isSafeInteger(m.sectionIndex)||m.sectionIndex<1||m.sectionIndex>10||
      row.userId!==uid||row.cleared!==true||row.canPlay!==undefined&&row.canPlay!==true||
      (strict||row.clearCount!==undefined)&&(!Number.isSafeInteger(row.clearCount)||row.clearCount<1))return false;
   var n=row.questBattle;
   if((strict||row.eventId!==undefined)&&row.eventId!==e||(strict||row.sectionId!==undefined)&&row.sectionId!==section||
     (strict||n!==undefined)&&(!n||typeof n!=='object'||Array.isArray(n)||(strict||n.eventId!==undefined)&&n.eventId!==e||
     (strict||n.sectionId!==undefined)&&n.sectionId!==section||(strict||n.questBattleId!==undefined)&&n.questBattleId!==id||
     n.userId!==undefined&&n.userId!==uid||(strict||n.sectionIndex!==undefined)&&n.sectionIndex!==m.sectionIndex))return false;
   var f=row.firstClearedAt,l=row.lastClearedAt;if(f===undefined&&l===undefined)return !strict;
   var a=stamp(f),z=stamp(l),lo=section===pair[1]?openAt:startAt;
   // A dated first win still predates a later replay. It is the first win
   // that selects the line, never the later replay date or the stored count alone.
   var laterRepeat=a&&Number.isSafeInteger(row.clearCount)&&row.clearCount>=2;
   if(!lo||!endAt||!readAt||f!==undefined&&(!a||a<lo||a>endAt)||l!==undefined&&(!z||z<lo||z>endAt&&!laterRepeat)||
     a&&z&&(z<a||row.clearCount===1&&z!==a))return false;
   return (a||z)<=readAt;
  }
  if(state.userQuestBattleList.some(function(r){
   return witness(r,history.questBattle[r.questBattleId],r.questBattleId,pair[1],!second);
  })){local[0].cnSameEditionChallengeAfter=pair[1];return;}
  if(!second)return;
  for(var i=0;i<pair[4].length;i++){
   var id=pair[4][i],rows=state.userQuestBattleList.filter(function(u){return u.questBattleId===id;});
   if(rows.length!==1||!witness(rows[0],history.questBattle[id],id,pair[0],false))return;
  }
  local[0].cnSameEditionChallengeAfter=pair[1];
 }
 // 1057 first-edition normal chapter: at the tenth original battle the official
 // number carries (5057110), unlike the offline row (50571010). The ordinary
 // row badge is timeless; it is not sufficient proof of the historical caption.
 function ui1057OriginalFinish(model,original,local,uid){
  var us=model.userSectionList.filter(function(x){return x.sectionId===505710;}),section=us[0],row=model.userQuestBattleList.filter(function(x){return x.questBattleId===50571010;});
  if(us.length!==1||row.length!==1||row[0]!==local||section.userId!==uid||section.cleared!==true||section.canPlay!==true||
     section.eventId!=null&&section.eventId!==1057||section.section&&section.section.eventId!==1057||
     original.canPlay!=null&&original.canPlay!==true||local.cnOriginalQuestClearId!==5057110)return false;
  var view=stamp(model.cnSelectionTime),lo=stamp('2019/04/26 16:45:00'),cut=stamp('2019/05/01 16:00:00');
  if(!view||view<lo||view>=cut)return false;
  // A first clear may predate a later replay. A last-only clear in the future,
  // a malformed time, or a reversed history never stands for an earlier win.
  function bounds(r){
   var vals=['firstClearedAt','clearedAt','lastClearedAt'].map(function(k){return r[k]==null?null:stamp(r[k]);});
   if(['firstClearedAt','clearedAt','lastClearedAt'].some(function(k,i){return r[k]!=null&&!vals[i];}))return false;
   var first=vals[0]||vals[1]||vals[2];
   if(first&&(first<lo||first>view)||vals.some(function(x){return x&&x<first;})||
      vals[2]&&vals[1]&&vals[2]<vals[1]||r.clearCount===1&&vals.some(function(x){return x&&x!==first;}))return false;
   return first||null;
  }
  var chapterAt=bounds(section),tailAt=bounds(original);
  if(chapterAt===false||tailAt===false||!chapterAt&&!tailAt||chapterAt&&tailAt&&chapterAt<tailAt)return false;
  // Other chapter progress must be the same owner's nine contiguous earlier wins.
  var end=tailAt||chapterAt;
  for(var n=1;n<=9;n++){
   var prev=model.userQuestBattleList.filter(function(x){return x.questBattleId===5057100+n;});
   if(prev.length!==1||prev[0].userId!==uid||prev[0].cleared!==true)return false;
   var at=bounds(prev[0]);if(at===false||at&&at>end)return false;
  }
  return true;
 }
 // 1030 B1 NEW: only disprove a first visit with this edition's dated original
 // clear. Its existing badge also represents undated or future clears.
 function ribbon1030PastWin(model,c,a,r,local){
  var history=c.dailySelectionSaveMasters,idx=a[4],m=history&&history.questBattle&&history.questBattle[a[0]],q=c.tables.questBattle[a[1]];
  if(a[2]!==503010||a[3]!==503010||idx<10||idx>12||a[0]!==5030100+idx||a[1]!==50301000+idx||
     !m||!q||m.eventId!==1030||q.eventId!==1030||m.sectionId!==503010||q.sectionId!==503010||
     m.sectionIndex!==idx||q.sectionIndex!==idx||m.questBattleId!==a[0]||q.questBattleId!==a[1]||
     m.questBattleType!=='NORMAL'||q.questBattleType!=='NORMAL'||
     r.canPlay!==undefined&&r.canPlay!==true||r.sectionIndex!==undefined&&r.sectionIndex!==idx||
     r.questBattleType!==undefined&&r.questBattleType!=='NORMAL'||
     r.questBattle&&(r.questBattle.startStory!==undefined&&r.questBattle.startStory!==m.startStory||
      r.questBattle.questBattleType!==undefined&&r.questBattle.questBattleType!=='NORMAL')||
     local.firstClearedAt!=null||local.clearedAt!=null||local.lastClearedAt!=null)return false;
  var normals=model.userSectionList.filter(function(x){var sec=c.tables.section[x.sectionId];return sec&&sec.parameter==='DAILYTOWERTYPE=NORMAL';});
  if(normals.length!==1||normals[0].sectionId!==503010||normals[0].userId!==local.userId||
     normals[0].cleared!==false||normals[0].canPlay!==true||c.tables.section[503010].eventId!==1030)return false;
  var us=normals[0],ns=us.section;
  if(us.eventId!==undefined&&us.eventId!==1030||ns!==undefined&&(!ns||typeof ns!=='object'||Array.isArray(ns)||
     ns.sectionId!==undefined&&ns.sectionId!==503010||ns.eventId!==undefined&&ns.eventId!==1030||
     ns.parameter!==undefined&&ns.parameter!=='DAILYTOWERTYPE=NORMAL'))return false;
  var view=stamp(model.cnSelectionTime),lo=stamp(c.tables.section[503010].openDate),end=stamp(model.eventList[0].endAt),
      keys=['firstClearedAt','clearedAt','lastClearedAt'],dates=[];
  if(!view||!lo||!end||view<lo||view>end)return false;
  for(var n=0;n<keys.length;n++)if(r[keys[n]]!=null){
   var t=stamp(r[keys[n]]);if(!t||t<lo||dates.length&&(t<dates[dates.length-1]||r.clearCount===1&&t!==dates[0]))return false;
   dates.push(t);
  }
  var distinct=0;for(var i=0;i<dates.length;i++)if(i===0||dates[i]!==dates[i-1])distinct++;
  return dates.length>0&&dates[0]<=view&&(r.clearCount===undefined||distinct<=r.clearCount);
 }
 // 1010: do not let a later normal-section victory change the speaker at an
 // earlier selected time. A date-only opening cannot substitute for that victory.
 // Work exclusively on the response; challenge is an independent date tab.
 function christmas1010ArchiveHeader(model,c,state,at,independent){
  var read=stamp(at),end=stamp('2017/12/25 14:59:59'),uid=state.gameUser.userId,
      cutoff=null,ss=model.userSectionList,lateWin={},lateSection={};
  ss.forEach(function(x){delete x.cn1010FirstSectionClear;});
  if(!uid||!read)return;
  state.userSectionList.forEach(function(x){
   if(!x||x.userId!==uid||x.cleared!==true||x.sectionId<501001||x.sectionId>501009)return;
   var id=x.sectionId,def=c.tables.section[id],next=c.tables.section[id+1],z=x.cn1010FirstSectionClear;
   if(independent[id])return;
   if(!Number.isSafeInteger(id)||!def||!next||def.sectionId!==id||next.openConditionSectionId!==id||
      def.eventId!==1010||next.eventId!==1010||def.parameter!=='DAILYTOWERTYPE=NORMAL'||
      x.eventId!=null&&x.eventId!==1010||x.section&&(x.section.eventId!==1010||x.section.sectionId!==id))return;
   var card=z&&c.tables.questBattle[z.quest],lo=stamp(def.openDate),raw=stamp(x.clearedAt),
       local=card&&card.eventId===1010&&card.sectionId===id&&card.questBattleId===z.quest&&z.edition===1010&&z.section===id&&z.user===uid&&
        typeof z.wall==='string'&&z.wall===x.clearedAt&&raw&&stamp(z.at);
   // Import dates outside the original period are not historical victories;
   // retain legacy displays without a valid first-win witness.
   if(lo&&((raw&&raw>=lo&&raw<=end&&raw>read)||(local&&local>=lo&&local<=end&&local>read))){
    lateSection[id]=true;
    if(local&&local>=lo&&local<=end&&local>read)lateWin[z.quest]=z.wall;
    if(cutoff===null||id<cutoff)cutoff=id;
   }
  });
  if(cutoff===null)return;
  function keep(id){return !(id>cutoff&&id<=501010);}
  model.userSectionList=ss.filter(function(x){
   if(lateSection[x.sectionId]){x.cleared=false;delete x.clearedAt;}
   return keep(x.sectionId);
  });
  model.userQuestBattleList=model.userQuestBattleList.filter(function(x){
   var q=c.tables.questBattle[x.questBattleId];if(!q||!q.sectionId)return true;
   if(!keep(q.sectionId))return false;
   if(!lateSection[q.sectionId]||x.userId!==uid||q.eventId!==1010||x.cleared!==true)return true;
   var lo=stamp(c.tables.section[q.sectionId].openDate),first=stamp(x.firstClearedAt);
   if(lateWin[x.questBattleId]&&lateWin[x.questBattleId]===x.firstClearedAt||first&&lo&&first>=lo&&first<=end&&first>read){
    // A first win strictly after the viewing instant has not earned these fields yet.
    x.cleared=false;x.clearCount=0;x.rewardDone=false;x.maxDamage=0;delete x.firstClearedAt;delete x.lastClearedAt;delete x.clearedAt;
    for(var i=1;i<=3;i++)x['missionStatus'+i]=q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';
   }
   return true;
  });
 }
 // Only a proved future first win hides a completed group on a rewind. Old saves
 // with wall-clock-only wins retain their legacy behavior. All edits below are on
 // the page copy, not progression, rewards, replays or the pending battle.
 function festival1093View(p,c,time){
  var d=c.dailyTower,uid=p.state.gameUser.userId,lo=d.event.startAt,end=stamp(d.event.endAt),now=stamp(time),
      out={future:{},quests:{},lateFirst:{},cut:509312};
  if(!uid||!now||!end||c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId===1093)return out;
  function sec(id){var v=c.tables.section[id];return v&&v.sectionId===id&&id>=509301&&id<=509311&&v.eventId===1093&&
    v.questType==='DAILYTOWER'&&v.parameter==='DAILYTOWERTYPE=NORMAL'&&
    (id===509301?!v.openConditionSectionId:v.openConditionSectionId===id-1)&&v;}
  function inPeriod(v,s){var b=stamp(effectiveOpeningStamp(d,s.openDate)),x=stamp(v);return b&&x&&x>=b&&x>=stamp(lo)&&x<=end&&x;}
  function matches(r,q,s){var n=r.questBattle,id=r.questBattleId;return r.userId===uid&&r.cleared===true&&
    (r.eventId==null||r.eventId===1093)&&(r.sectionId==null||r.sectionId===s.sectionId)&&
    (n==null||n.questBattleId===id&&n.sectionId===s.sectionId&&n.eventId===1093&&n.sectionIndex===q.sectionIndex)&&
    (r.clearCount==null||Number.isSafeInteger(r.clearCount)&&r.clearCount>0);}
  // Both original battles have a prerequisite downstream. Unpaired timestamps
  // outside the period are not proof. Never use a replay's wall date as the
  // historical date or synthesize progress for the original save.
  function closedTime(r,s,v){
   if(!v.closed||!Number.isSafeInteger(r.clearCount)||!validOpeningStamp(v.at)||
      v.at<=d.event.endAt||!validOpeningStamp(r.lastClearedAt))return null;
   function bound(start,wallStart,finish,wall){
    function ms(x){return Date.parse(x.replace(/\//g,'-').replace(' ','T')+'Z');}
    return validOpeningStamp(start)&&inPeriod(start,s)&&validOpeningStamp(wallStart)&&validOpeningStamp(wall)&&
      start<=finish&&wallStart<=wall&&Math.abs((ms(finish)-ms(start))-(ms(wall)-ms(wallStart)))<=1000;
   }
   if(!bound(v.closed.start,v.closed.wallStart,v.at,v.wall))return null;
   var b=v.replay;
   if(!b)return stamp(v.at);
   if(r.clearCount<2||!validOpeningStamp(b.at)||!bound(b.start,b.wallStart,b.at,b.wall)||
      b.wallStart<v.wall||b.wall>r.lastClearedAt||r.clearCount===2&&b.wall!==r.lastClearedAt)return stamp(v.at);
   return inPeriod(b.at,s)||stamp(v.at);
  }
  var needed={};(p.state.userQuestBattleList||[]).forEach(function(r){
   var id=r.questBattleId;if(id<5093011||id>5093112)return;
   var q=c.tables.questBattle[id],s=q&&sec(q.sectionId);if(!s||q.eventId!==1093||q.questBattleId!==id||
    q.questBattleType!=='NORMAL'||(q.sectionIndex!==1&&q.sectionIndex!==2)||id!==s.sectionId*10+q.sectionIndex||!matches(r,q,s))return;
   var f=stamp(r.firstClearedAt),l=stamp(r.lastClearedAt);if(!f||r.lastClearedAt!=null&&(!l||l<f||r.clearCount===1&&l!==f))return;
   var at=inPeriod(r.firstClearedAt,s),v=r.cn1093FirstWin;
   if(!at&&v&&v.event===1093&&v.section===s.sectionId&&v.quest===id&&v.user===uid&&v.wall===r.firstClearedAt){
    at=v.closed?closedTime(r,s,v):inPeriod(v.at,s);
    // Each second battle requires its own first. Scope the additional start
    // check to paired cross-close wins; leave unpaired older saves alone.
    if(v.closed&&q.sectionIndex===1&&at&&at>now)out.lateFirst[id]=true;
   }
   if(at&&at>now){out.quests[id]=true;needed[s.sectionId]=true;}
  });
  (p.state.userSectionList||[]).forEach(function(r){
   var id=r.sectionId,s=sec(id),n=r.section;if(!s||r.userId!==uid||r.cleared!==true||
     r.eventId!=null&&r.eventId!==1093||n!=null&&(n.sectionId!==id||n.eventId!==1093||n.parameter!==s.parameter))return;
   var when=inPeriod(r.clearedAt,s);
   if(needed[id]||when&&when>now){out.future[id]=true;out.cut=Math.min(out.cut,id);}
  });
  return out;
 }
 function festival1093Normal(id){return id>=509301&&id<=509311;}
 function festival1093Page(p,c,time,model){
  var v=festival1093View(p,c,time);
  model.userSectionList=model.userSectionList.filter(function(r){
    if(!festival1093Normal(r.sectionId))return true;if(r.sectionId>v.cut)return false;
    if(v.future[r.sectionId]){r.cleared=false;delete r.clearedAt;}return true;
  });
  model.userQuestBattleList=model.userQuestBattleList.filter(function(r){
    var q=c.tables.questBattle[r.questBattleId];if(!q||!festival1093Normal(q.sectionId))return true;if(q.sectionId>v.cut)return false;
    if(v.quests[r.questBattleId]){r.cleared=false;r.clearCount=0;r.rewardDone=false;r.maxDamage=0;
      delete r.firstClearedAt;delete r.lastClearedAt;delete r.clearedAt;
      for(var i=1;i<=3;i++)r['missionStatus'+i]=q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';}
    delete r.cn1093FirstWin;return true;
  });
 }
 // Four paired normal chapters. Only hide the rear when this owner's genuine
 // first section clear is known to be later; no timestamp migration for old banks.
 // A serial event opens the next original section only after both its
 // scheduled time and the same player's actual prerequisite clear.
 function datedStoryPair(e){return [1046,1057,1064,1067,1071,1080,1082,1087,1097,1100,1105,1107,1111,1114,1117,1125,1126].indexOf(e)!==-1;}
 // NORMAL first two section IDs (defining the step), then one required quest count per transition.
 // The save section need not be the oneShot key (506211 -> 506220).
 var pairedSequence={
  1010:[501001,501002,10,2,2,2,2,2,2,2,2],1014:[501401,501402,6,3,3,5,4,5,3,3,4],
  1028:[502801,502802,10],1030:[503010,503020,12],1054:[505410,505420,10],
  1062:[506210,506211,7],1081:[508101,508102,10],1092:[509210,509220,12],
  1120:[512010,512020,10],1127:[512710,512720,10],1216:[521610,521620,12],
  1021:[502101,502102,4,2,2,2,2,2,2,2,2],
  1033:[503301,503302,2,1,1,1,1,1,1,1,1],
  1045:[504501,504502,5,5,5],
  1050:[505001,505002,3,3,3,3,4,3,3,3,3,3],
  1069:[506901,506902,1,1,1,1,1,1,1,1,1],
  1098:[509810,509820,10,10],
  1121:[512110,512120,5,10],
  1130:[513001,513002,8,2,2,2,2,2,2]
 };
 function pairLast(v){return v[0]+(v.length-2)*(v[1]-v[0]);}
 function pairCount(v,id){
  var i=(id-v[0])/(v[1]-v[0]);
  return Number.isSafeInteger(i)&&i>=0&&i<v.length-2?v[2+i]:0;
 }
 function serialDaily(e){return typeof e==='number'&&!!pairedSequence[e]||e===1011||e===1056||e===1091||e===1108||e===1124;}
 function serialStep(e){var v=pairedSequence[e];return v?v[1]-v[0]:e===1124?10:1;}
 function serialFirst(e){return pairedSequence[e]?pairedSequence[e][0]:e===1124?512410:(4000+e)*100+1;}
 function serialLast(e){return pairedSequence[e]?pairLast(pairedSequence[e]):e===1124?512440:serialFirst(e)+(e===1091?1:e===1108?4:e===1011?6:7);}
 function inStoryTail(v,id){return id>=v.rear&&id<=v.last&&(v.step!==10||(id-v.rear)%10===0);}
 // Reuse the two earlier receipt formats on read only. A 1014 battle is a
 // section witness only at the section's own clear stamp, never on a later replay.
 function firstMenuReceipt(p,c,e,s){
  if(s.cnSequentialDailyFirst!=null)return s.cnSequentialDailyFirst;
  var id=s.sectionId,uid=p.state.gameUser.userId;
  if(e===1010&&id>=501001&&id<=501009){
   var z=s.cn1010FirstSectionClear;
   if(z&&z.edition===e&&z.section===id&&z.user===uid&&z.wall===s.clearedAt&&stamp(z.at)&&stamp(z.at)<=stamp(c.dailyTower.event.endAt))
    return {event:e,section:id,quest:z.quest,user:uid,wall:z.wall,at:z.at};
  }
  if(e!==1014||id<501401||id>501410||!s.clearedAt)return null;
  var hits=p.state.userQuestBattleList.filter(function(r){
   var q=c.tables.questBattle[r.questBattleId];
   return q&&q.eventId===e&&q.sectionId===id&&r.userId===uid&&r.cleared===true&&r.firstClearedAt===s.clearedAt;
  }),w=hits.length===1&&hits[0].cn1014FirstWin;
  if(w&&w.edition===e&&w.user===uid&&w.quest===hits[0].questBattleId&&stamp(w.at)&&stamp(w.at)<=stamp(c.dailyTower.event.endAt))
   return {event:e,section:id,quest:w.quest,user:uid,wall:s.clearedAt,at:w.at};
  return null;
 }
 // Only these menus have two independent ten-quest challenge tabs with
 // a first-uncleared-section caption. Their original oneShot IDs differ.
 function firstChallengeTab(e){
  return [1010,1021,1028,1030,1040,1045,1054].indexOf(e)<0?0:(4000+e)*100+90;
 }
 function laterFrontClear(p,c,time,serialFront,independent){
  var d=c.dailyTower,e=d.event.eventId,uid=p.state.gameUser.userId,read=stamp(time);
  var header=!!serialFront&&serialFront===firstChallengeTab(e);
  if((serialFront==null?(e<1134||e>1137)&&!datedStoryPair(e):!header&&!serialDaily(e))||!uid||!read||!p.contentClock||p.contentClock.mode!=='historical'||
     c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId===e)return null;
  var chain=serialFront!=null,first=serialFirst(e),last=serialLast(e),step=serialStep(e),f=chain?serialFront:(4000+e)*100+10,b=chain?f+step:f+10;
  // The challenge header changes on completing the first ten.
  // Its second section opens by date alone; never use this for admission.
  if(header){first=f;step=1;last=b=f+1;}
  if(chain&&(!Number.isSafeInteger(f)||f<first||f>=last||(f-first)%step!==0))return null;
  var def=c.tables.section[f],back=c.tables.section[b],t=header?'DAILYTOWERTYPE=CHALLENGE':'DAILYTOWERTYPE=NORMAL';
  if(!def||!back||def.eventId!==e||back.eventId!==e||def.sectionId!==f||back.sectionId!==b||
     def.parameter!==t||back.parameter!==t||(chain&&f!==first?def.openConditionSectionId!==f-step:!!def.openConditionSectionId)||(header?!!back.openConditionSectionId:back.openConditionSectionId!==f))return null;
  var ss=p.state.userSectionList.filter(function(x){return x.sectionId===f;}),s=ss[0],n=s&&s.section;
  if(ss.length!==1||s.userId!==uid||s.cleared!==true||s.eventId!=null&&s.eventId!==e||
     n!=null&&(n.sectionId!==f||n.eventId!==e||n.parameter!==t))return null;
  // These schedules also omit the year on intermediate (not just last) sections.
  function floorFor(section){
    if(!section)return null;
    return stamp(chain&&(header||e===1014||e===1069||e===1098)?effectiveOpeningStamp(d,section.openDate):section.openDate);
  }
  var lo=floorFor(def),end=stamp(d.event.endAt),wall=stamp(s.clearedAt),v=chain?firstMenuReceipt(p,c,e,s):s.cnPairStoryFirst,q=v&&c.tables.questBattle[v.quest],at=null,winningQuest=null;
  if(!lo||!end||!wall)return null;
  if(wall>=lo&&wall<=end)at=wall;
  var importedHeader=header&&at&&v==null;
  if(importedHeader){
    // On an import only, compare the same instant, not the spelling of JST/ISO.
    // Keep exact receipt identities for local saves and all story paths.
    var finalTen=Number(''+f+10),lastTen=p.state.userQuestBattleList.filter(function(x){return x.questBattleId===finalTen;});
    if(lastTen.length!==1||stamp(lastTen[0].firstClearedAt)!==wall||
       n!=null&&n.userId!==undefined&&n.userId!==uid)return null;
    q=c.tables.questBattle[finalTen];
    v={event:e,section:f,quest:finalTen,user:uid,at:s.clearedAt,wall:s.clearedAt};
  }
  if(v!=null){
    if(!q||q.eventId!==e||q.sectionId!==f||q.questBattleType!=='NORMAL'||q.questBattleId!==v.quest||
       q.sectionIndex<1||q.sectionIndex>(header?10:chain?(pairedSequence[e]?pairCount(pairedSequence[e],f):e===1124?[10,5,7][(f-first)/10]:e===1091?10:e===1108?[3,8,8,7][f-first]:f===first?6:2):e===1097?9:10)||v.quest!==Number(''+f+q.sectionIndex)||v.event!==e||
       v.section!==f||v.wall!==s.clearedAt||v.user!==uid||!stamp(v.at)||stamp(v.at)<lo)return null;
    // A replay cannot supply a missing first win. The stored finishing battle
    // must independently match this receipt; an old import without one stays old.
    var rr=p.state.userQuestBattleList.filter(function(x){return x.questBattleId===v.quest;}),r=rr[0],inner=r&&r.questBattle;
    if(rr.length!==1||r.userId!==uid||r.cleared!==true||!Number.isSafeInteger(r.clearCount)||r.clearCount<1||
       (!importedHeader&&r.firstClearedAt!==v.wall)||!stamp(r.lastClearedAt)||stamp(r.lastClearedAt)<wall||
       r.clearCount===1&&stamp(r.lastClearedAt)!==wall||r.eventId!=null&&r.eventId!==e||r.sectionId!=null&&r.sectionId!==f||
       importedHeader&&(r.sectionIndex!==undefined&&r.sectionIndex!==q.sectionIndex||inner!=null&&inner.userId!==undefined&&inner.userId!==uid)||
       inner!=null&&(inner.questBattleId!==v.quest||inner.sectionIndex!==q.sectionIndex||inner.sectionId!==f||inner.eventId!==e))return null;
    if((chain||datedStoryPair(e))&&at&&at!==stamp(v.at))return null;
    at=stamp(v.at);winningQuest=v.quest;
    // Keep the original first win; a separately earned in-period replay can
    // open the next section only from that replay's second. Chain sections use their own finale.
    var replayLength=e===1097?9:10;
    if(chain&&v.inPeriodReplay){
      var segment=(d.schedule||[]).filter(function(x){return x.sectionId===f&&x.parameter===t&&x.openDate===def.openDate;});
      replayLength=segment.length===1&&Number.isSafeInteger(segment[0].questNum)&&segment[0].questNum>0?segment[0].questNum:0;
    }
    var re=v.quest===Number(''+f+replayLength)&&at>end&&v.inPeriodReplay;
    if(re&&re.user===uid&&re.quest===v.quest&&re.firstWall===v.wall&&typeof re.receipt==='string'&&re.receipt&&
       Number.isSafeInteger(re.count)&&re.count>=2&&re.count<=r.clearCount&&stamp(re.wall)>=wall&&
       stamp(re.wall)<=stamp(r.lastClearedAt)&&(re.count!==r.clearCount||re.wall===r.lastClearedAt)&&
       stamp(re.at)>=lo&&stamp(re.at)<=end)at=stamp(re.at);
  }
  if(!at||at<=read)return null;
  if(header)return {front:f,win:winningQuest};
  // An imported, earlier clear of the actual rear contradicts this inferred
  // frontier. Keep the existing menu rather than making that earned entry vanish.
  var backLo=floorFor(back);
  if(!backLo&&chain&&e===1092&&b===509220)backLo=stamp(effectiveOpeningStamp(d,back.openDate));
  // The rerun pack stores BATTLE11's opening without the year.
  if(!backLo&&e===1091&&back.sectionId===509102&&typeof back.openDate==='string'&&/^\d{2}\/\d{2} /.test(back.openDate))backLo=stamp(def.openDate.slice(0,5)+back.openDate);
  // This rear was serialized as MM/DD, and opened with the first section.
  if(!backLo&&e===1097&&f===509710&&b===509720&&back.openDate==='05/01 17:00:00'&&def.openDate==='2020/05/01 17:00:00')backLo=lo;
  function descendant(id){return id===b||chain&&Number.isSafeInteger(id)&&id>b&&id<=last&&(id-b)%step===0;}
  function earlier(v,id){var z=stamp(v),floor=chain&&id!==b?floorFor(c.tables.section[id]):backLo;return z&&floor&&z>=floor&&z<=end&&z<at;}
  function localEarlier(r){
    if(!chain)return false;
    var w=firstMenuReceipt(p,c,e,r),qr=w&&c.tables.questBattle[w.quest],target=r.sectionId,rr=qr&&p.state.userQuestBattleList.filter(function(x){return x.questBattleId===w.quest;});
    return w&&w.user===uid&&w.event===e&&w.section===target&&r.clearedAt===w.wall&&qr&&qr.sectionId===target&&qr.eventId===e&&qr.questBattleType==='NORMAL'&&rr.length===1&&rr[0].userId===uid&&rr[0].cleared===true&&rr[0].firstClearedAt===w.wall&&earlier(w.at,target);
  }
  if(p.state.userSectionList.some(function(r){var i=r.section;return descendant(r.sectionId)&&r.userId===uid&&r.cleared===true&&
      (r.eventId==null||r.eventId===e)&&(i==null||i.sectionId===r.sectionId&&i.eventId===e&&i.parameter===t)&&(earlier(r.clearedAt,r.sectionId)||localEarlier(r));})||
     p.state.userQuestBattleList.some(function(r){var m=c.tables.questBattle[r.questBattleId],i=r.questBattle;
       if(!m||!descendant(m.sectionId)||m.eventId!==e||m.questBattleType!=='NORMAL'||r.userId!==uid||r.cleared!==true||
          r.eventId!=null&&r.eventId!==e||r.sectionId!=null&&r.sectionId!==m.sectionId||
          i!=null&&(i.questBattleId!==m.questBattleId||i.sectionId!==m.sectionId||i.eventId!==e||i.sectionIndex!==m.sectionIndex)||
          r.clearCount!=null&&(!Number.isSafeInteger(r.clearCount)||r.clearCount<1)||
          !(earlier(r.firstClearedAt,m.sectionId)||e===1014&&r.cn1014FirstWin&&r.cn1014FirstWin.edition===e&&
            r.cn1014FirstWin.user===uid&&r.cn1014FirstWin.quest===r.questBattleId&&earlier(r.cn1014FirstWin.at,m.sectionId)))return false;
       var l=stamp(r.lastClearedAt),f=stamp(r.firstClearedAt);
       return r.lastClearedAt==null||l&&l>=f&&(r.clearCount!==1||l===f);
     })){
    if(independent)independent[f]=true;
    return null;
  }

  return {front:f,rear:b,last:chain?last:b,step:step,win:winningQuest,uid:uid};
 }
 function storyClockGate(p,c,time,independent){
  var e=c.dailyTower.event.eventId;
  if(!serialDaily(e))return laterFrontClear(p,c,time);
  var first=serialFirst(e),last=serialLast(e),step=serialStep(e);
  for(var id=first;id<last;id+=step){var v=laterFrontClear(p,c,time,id,independent);if(v)return v;}
  return null;
 }
 function pairedStoryPage(p,c,time,model){
  var independent={},v=storyClockGate(p,c,time,independent),e=c.dailyTower.event.eventId,
      challenge=firstChallengeTab(e),header=challenge&&laterFrontClear(p,c,time,challenge);
  // A dated earlier win in a later section is independent evidence. Do not let
  // the old Christmas page filter contradict the admission check on mixed saves.
  if(e===1010)christmas1010ArchiveHeader(model,c,p.state,time,independent);
  model.userSectionList=model.userSectionList.filter(function(r){
    // Challenge 11 is independently dated. The original list stops after the
    // first uncleared battle, so never project a loss to change a caption.
    if(challenge){
      delete r.cnEarlierChallengeCaption;
      if(header&&r.sectionId===header.front)r.cnEarlierChallengeCaption=true;
    }
    if(serialDaily(e)||challenge===r.sectionId)delete r.cnSequentialDailyFirst;else delete r.cnPairStoryFirst;if(!v)return true;
    if(r.sectionId===v.front){r.cleared=false;delete r.clearedAt;}
    return !(inStoryTail(v,r.sectionId));
  });
  if(!v)return;
  model.userQuestBattleList=model.userQuestBattleList.filter(function(r){
    var q=c.tables.questBattle[r.questBattleId];if(!q||q.eventId!==e)return true;
    if(inStoryTail(v,q.sectionId))return false;
    if(v.win!==null&&r.questBattleId===v.win){
      if(e===1014)delete r.cn1014FirstWin;
      r.cleared=false;r.rewardDone=false;r.clearCount=0;r.maxDamage=0;
      delete r.firstClearedAt;delete r.lastClearedAt;delete r.clearedAt;
      for(var i=1;i<=3;i++)r['missionStatus'+i]=q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';
    }return true;
  });
 }
 // The original shop link needs a non-empty route parameter. These two
 // recovered primary shelves already exist under local IDs. Do not select
 // the ticket shelf, infer an ID from the calendar, or open a closed store.
 function bindDailyShop(e,c,time){
  if(e.shopId!=null||e.viewParameterMap&&e.viewParameterMap.BUTTON_LINK)return;
  var id=e.eventId===1033?180180821:e.eventId===1120?181120001:0;
  if(!id||!c.shops||!Array.isArray(c.shops.shopList))return;
  var coin='EVENT_DAILYTOWER_'+e.eventId+'_EXCHANGE_1';
  var hits=c.shops.shopList.filter(function(s){return s.shopId===id||s.itemId===coin;});
  if(hits.length!==1)return;
  var s=hits[0];
  if(s.shopId!==id||s.itemId!==coin||!Array.isArray(s.shopItemList)||!s.shopItemList.length)return;
  if(!s.shopItemList.every(function(o){return o.shopId===id&&o.needItemId===coin;}))return;
  if(s.shopItemList.some(function(o){return o.startAt<=time&&(time<o.endAt||
    e.eventId===1120&&time===o.endAt&&o._offlineOriginalCampaign==='jp-attribute-coin-shops-2020-21');}))e.shopId=id;
 }
 function top(p,c,time){
  check(enabled(c)&&active(p,c,time),'daily_tower_not_open');var d=c.dailyTower,s=p.state;
  var model={cnSelectionTime:time,eventList:[copy(d.event)],schedule:pageSchedule(d),userSectionList:owned(s,'userSectionList').filter(function(x){return d.sectionIds.indexOf(x.sectionId)>=0&&sectionOpen(p,c,time,x.sectionId);}).map(function(row){var u=copy(row);delete u.cnSameEditionChallengeAfter;return u;}),userQuestBattleList:owned(s,'userQuestBattleList').filter(function(x){return d.quests[String(x.questBattleId)]&&sectionOpen(p,c,time,c.tables.questBattle[x.questBattleId].sectionId);}).map(copy)};
  if(d.keyRule&&(d.keyRule.policy==='summer2021-original-ticket-v1'||(d.event.eventId===1081||d.event.eventId===1124)&&d.keyRule.policy==='daily-tower-rerun-tickets-v1'||d.event.eventId===1107&&d.keyRule.policy==='aquarium1107-original-ticket-v1')){
    var gate=d.keyRule.itemId,item=c.tables.item[gate];
    if(item&&gate==='EVENT_DAILYTOWER_'+d.event.eventId+'_KEY'&&item.itemCode===gate)
      model.cnOfflineQuestItemAcquisition={policy:'offline-event-key-acquisition-v1',eventId:d.event.eventId,itemId:gate,
        message:'本关使用「'+item.name+'」。活动期间通关实际消耗AP的主线等常驻关卡可获得此道具；首通免AP的场次不掉票。基础掉落采用离线参考分布。'};
  }
  if(d.event.eventId===1093)festival1093Page(p,c,time,model);
  if(firstChallengeTab(d.event.eventId)||serialDaily(d.event.eventId)||datedStoryPair(d.event.eventId)||d.event.eventId>=1134&&d.event.eventId<=1137)pairedStoryPage(p,c,time,model);
  // Compare complete original identity, but only decorate this detached, already-open page row.
  var ownedTail=c.dailySelectionEarlyTailDisplay&&c.dailySelectionEarlyTailDisplay[d.event.eventId],uid=s.gameUser.userId;
  model.userQuestBattleList.forEach(function(u){delete u.cnOriginalQuestClearId;if(d.event.eventId===1030)delete u.cnRibbon1030PastWin;if(d.event.eventId===1057 && u.questBattleId===50571010)delete u.cnUi1057OriginalFinish;});
  if(ownedTail&&uid){
   var original={},current={};
   s.userQuestBattleList.forEach(function(x){var k=x.questBattleId;(original[k]||(original[k]=[])).push(x);});
   model.userQuestBattleList.forEach(function(x){current[x.questBattleId]=x;});
   ownedTail.forEach(function(a){
    var rows=original[a[0]],u=current[a[1]];
    if(!u||u.userId!==uid||u.cleared!==false||!rows||rows.length!==1)return;
    var r=rows[0],inner=r.questBattle;
    if(r.userId!==uid||r.questBattleId!==a[0]||r.cleared!==true||r.clearCount!==undefined&&(!Number.isSafeInteger(r.clearCount)||r.clearCount<1)||
       r.sectionId!==undefined&&r.sectionId!==a[2]||r.eventId!==undefined&&r.eventId!==d.event.eventId||
       inner!==undefined&&(!inner||typeof inner!=='object'||Array.isArray(inner)||inner.sectionId!==undefined&&inner.sectionId!==a[2]||
         inner.questBattleId!==undefined&&inner.questBattleId!==a[0]||inner.eventId!==undefined&&inner.eventId!==d.event.eventId||inner.sectionIndex!==undefined&&inner.sectionIndex!==a[4]))return;
    u.cnOriginalQuestClearId=a[0];
    if(d.event.eventId===1030&&ribbon1030PastWin(model,c,a,r,u))u.cnRibbon1030PastWin=true;
    if(d.event.eventId===1057&&a[0]===5057110&&a[1]===50571010&&a[2]===505710&&a[4]===10&&ui1057OriginalFinish(model,r,u,uid))u.cnUi1057OriginalFinish=true;
   });
  }
  bindDailyShop(model.eventList[0],c,time);
  applyHistoricalChallengeHeader(model,s,c);return model;
 }
 function admit(p,c,params,time){
  if(!enabled(c)||!c.dailyTower.quests[String(params.questBattleId)])return;
  if(p.battleSession)return;
  check(sectionOpen(p,c,time,c.tables.questBattle[params.questBattleId].sectionId),'daily_tower_battle_not_open');
  var q=c.tables.questBattle[params.questBattleId];
  if(q.eventId===1093&&festival1093Normal(q.sectionId)){
    var fv1093=festival1093View(p,c,time);
    check(q.sectionId<=fv1093.cut,'daily_tower_battle_not_open');
    check(q.sectionIndex!==2||!fv1093.lateFirst[q.sectionId*10+1],'quest_locked');
  }
  if(serialDaily(q.eventId)&&q.questBattleType==='NORMAL'){
    var boundary=storyClockGate(p,c,time);
    if(boundary)check(!(inStoryTail(boundary,q.sectionId)),'daily_tower_battle_not_open');
  }
  if((datedStoryPair(q.eventId)||q.eventId>=1134&&q.eventId<=1137)&&q.sectionId===(4000+q.eventId)*100+20)check(!laterFrontClear(p,c,time),'daily_tower_battle_not_open');
  if(q.cnSeasideKeyCost||q.cnDailyTowerKeyCost){var balance=keyBalance(p,c.dailyTower);check(balance&&balance.quantity>=q.needItemNum,'daily_tower_insufficient_key');}
  if(q.questBattleType==='ENDLESS'){
   check(params.deckType>=61&&params.deckType<=63,'daily_tower_endless_deck_type');
   var decks=owned(p.state,'userDeckList').filter(function(x){return x.deckType===params.deckType;});check(decks.length===1,'daily_tower_endless_deck_missing');
   var cards=[];for(var i=1;i<=10;i++)if(decks[0]['userCardId'+i])cards.push(decks[0]['userCardId'+i]);
   check(cards.length>=3&&cards.length<=5,'daily_tower_endless_three_members_required');
   check(!params.helperUserId&&!params.helperUserCardId&&!params.npcHelpId,'daily_tower_endless_no_helper');
  }else check(params.deckType>=11&&params.deckType<=19,'daily_tower_deck_type');
 }
 function register(saved,c,params,skipped,stamp,time){
  if(!enabled(c)||params.adventureId!==c.dailyTower.event.startStoryId)return null;
  check(active(saved.profile,c,time),'daily_tower_story_not_open');
  check(Object.keys(params).every(function(k){return k==='adventureId'||k==='timeStamp';}),'daily_tower_story_params');
  check(!saved.profile.battleSession&&!saved.profile.scene0Session,'battle_or_story_in_progress');
  var rows=owned(saved.profile.state,'userQuestAdventureList'),held=rows.filter(function(x){return x.adventureId===params.adventureId;});check(held.length<=1,'duplicate_daily_tower_story');
  if(held.length&&held[0].skipped===skipped)return {changed:false,body:{resultCode:'success',userQuestAdventureList:[copy(held[0])]}};
  var p=copy(saved.profile),list=p.state.userQuestAdventureList||(p.state.userQuestAdventureList=[]),row=list.filter(function(x){return x.adventureId===params.adventureId;})[0];
  if(!row){row={userId:p.state.gameUser.userId,adventureId:params.adventureId,createdAt:stamp};list.push(row);}row.skipped=skipped;
  return {changed:true,profile:p,body:{resultCode:'success',userQuestAdventureList:[copy(row)]}};
 }
 function record(before,after,c,params,stamp){
  var a=before.battleSession;if(!enabled(c)||!a||!c.dailyTower.quests[String(a.quest.questBattleId)]||a.quest.recordType!=='TURN'||params.result!=='SUCCESSFUL')return;
  var id=String(a.quest.questBattleId),rows=after.dailyTowerBest||(after.dailyTowerBest={}),old=rows[id],uid=after.state.gameUser.userId;
  if(old){check(old.userId===uid,'daily_tower_best_owner');if(old.turn<=params.totalTurn)return;}
  rows[id]={userId:uid,questBattleId:a.quest.questBattleId,deckCardIds:a.native.playerList.filter(function(p){return !p.helper;}).map(function(p){return p.align+'_'+p.cardId;}).join(','),turn:params.totalTurn,maxDamage:Math.max.apply(Math,params.waveList.map(function(w){return w.mostDamage;})),createdAt:stamp};
 }
 function best(p,c,params){
  check(enabled(c)&&Array.isArray(params.questBattleIdList)&&params.questBattleIdList.length<=100,'daily_tower_best_request');
  check(Object.keys(params).every(function(k){return k==='questBattleIdList'||k==='timeStamp';}),'daily_tower_best_parameters');
  var seen={},out=[];params.questBattleIdList.forEach(function(id){
   check(typeof id==='number'&&!seen[id]&&c.dailyTower.quests[String(id)]&&c.tables.questBattle[id].recordType==='TURN','daily_tower_best_quest');seen[id]=true;
   var row=(p.dailyTowerBest||{})[String(id)];if(row){check(row.userId===p.state.gameUser.userId,'daily_tower_best_owner');out.push(copy(row));}
  });return {resultCode:'success',bestRecordList:out};
 }

 function keyNat(x){check(typeof x==='number'&&isFinite(x)&&x>=0&&Math.floor(x)===x&&x<=9007199254740991,'daily_tower_key_number');return x;}
 function keyEvent(c,id){var e=c.dailyTowerEvents&&c.dailyTowerEvents[id],policy=id===1107?'aquarium1107-original-ticket-v1':id===1216?'seaside1216-reference-dual-currency-v1':id===1040?'daily-tower1040-source-bound-ticket-v1':id===1054?'sakura1054-original-entry-v1':(id===1135||id===1136||id===1137)?'summer2021-original-ticket-v1':(id===1120||id===1121)?'winter-daily-original-tickets-v1':(id===1081||id===1117||id===1124||id===1127)?'daily-tower-rerun-tickets-v1':null;return policy&&e&&e.keyRule&&e.keyRule.policy===policy?e:null;}
 function earningKeyEvent(c,time){var rows=[1216,1040,1054,1081,1107,1117,1124,1127,1120,1121,1135,1136,1137].map(function(id){return keyEvent(c,id);}).filter(function(e){return e&&inWindow(e,time)&&(!c.activityOverrideScope||!c.activityOverrideScope.dailyTowerEventId||c.activityOverrideScope.dailyTowerEventId===e.event.eventId);});check(rows.length<=1,'daily_tower_key_event_ambiguous');return rows[0]||null;}
 function keyBalance(p,e){var rows=(p.state.userItemList||[]).filter(function(r){return r.itemId===e.keyRule.itemId;});check(rows.length<=1,'daily_tower_key_duplicate');if(!rows.length)return null;var r=rows[0];check(r.userId===p.state.gameUser.userId&&(!r.environmentId||r.environmentId==='COMMON'),'daily_tower_key_owner');keyNat(r.quantity);return r;}
 function keyBody(tr,c,e,row){var value=copy(row);value.item=copy(c.tables.item[e.keyRule.itemId]);tr.body.webData.userItemList=(tr.body.webData.userItemList||[]).filter(function(x){return x.itemId!==row.itemId;}).concat([value]);}
 function economyTransaction(before,tr,c,path,time,random){
  var a=tr.profile.battleSession;if(!a)return;var e=a.dailyTowerKeyCost?keyEvent(c,a.dailyTowerKeyCost.eventId):(a.quest.cnSeasideKeyCost||a.quest.cnDailyTowerKeyCost)?keyEvent(c,a.quest.eventId):earningKeyEvent(c,time);if(!e)return;
  if(path==='/magica/api/quest/native/get'){
   if(before.battleSession&&before.battleSession.nativeResponse)return;
   var cost=a.dailyTowerKeyCost;if(!cost)return;
   check(cost.policy===e.keyRule.policy&&cost.eventId===e.event.eventId&&cost.itemId===e.keyRule.itemId&&cost.quantity===a.quest.needItemNum&&cost.debited===false&&a.usedAp===0,'daily_tower_frozen_cost');
   var b=keyBalance(tr.profile,e);check(b&&b.quantity>=keyNat(cost.quantity),'daily_tower_insufficient_key');b.quantity-=cost.quantity;cost.debited=true;keyBody(tr,c,e,b);a.nativeResponse=copy(tr.body);return;
  }
  if(path!=='/magica/api/quest/start')return;
  if(a.quest.cnSeasideKeyCost||a.quest.cnDailyTowerKeyCost){check(a.quest.eventId===e.event.eventId&&a.quest.useItemId===e.keyRule.itemId&&a.usedAp===0,'daily_tower_key_quest');var b=keyBalance(tr.profile,e);check(b&&b.quantity>=a.quest.needItemNum,'daily_tower_insufficient_key');a.dailyTowerKeyCost={policy:e.keyRule.policy,eventId:e.event.eventId,itemId:e.keyRule.itemId,quantity:keyNat(a.quest.needItemNum),debited:false};return;}
  var sec=c.tables.section[a.quest.sectionId];
  if(!inWindow(e,time)||c.activityOverrideScope&&c.activityOverrideScope.dailyTowerEventId&&c.activityOverrideScope.dailyTowerEventId!==e.event.eventId||!sec||e.keyRule.earningQuestTypes.indexOf(sec.questType)<0)return;
  if((e.event.eventId===1081||e.event.eventId===1124||e.event.eventId===1107||e.event.eventId===1054||e.event.eventId===1120||e.event.eventId===1121||e.keyRule.policy==='summer2021-original-ticket-v1')&&a.usedAp===0)return; // 2019 notice excludes quests without paid AP.
  var basis=ap.ticketBasis(a,sec);if(!basis)return;
  var ref=e.keyRule.byAP[String(basis)];check(ref&&ref.paidAP===basis&&Array.isArray(ref.weights)&&ref.weights.length===101,'daily_tower_earning_reference');
  var u=(random||Math.random)();check(typeof u==='number'&&isFinite(u)&&u>=0&&u<1,'daily_tower_key_random');var total=0;ref.weights.forEach(function(w){total+=keyNat(w);});check(total===1000,'daily_tower_key_weights');
  var point=u*total,base=0;ref.weights.some(function(w,i){point-=w;if(point<0){base=i;return true;}return false;});
  var bonus=0,sources=[];(a.native.playerList||[]).forEach(function(player){(player.memoriaList||[]).forEach(function(id){var b=e.keyRule.equipmentBonuses[id];if(!b||(e.keyRule.pieceOpensAt&&e.keyRule.pieceOpensAt[b.pieceId]&&time<e.keyRule.pieceOpensAt[b.pieceId]))return;var piece=e.keyRule.contextualPieces[b.pieceId],sk=piece&&(piece.skillId===id?piece.pieceSkill:piece.pieceSkill2),art=sk&&sk.eventArt1;check(sk.id===id&&sk.eventId===e.event.eventId&&art.genericValue===e.keyRule.itemId&&art.effectValue===b.quantity*1000,'daily_tower_bonus_contract');bonus=keyNat(bonus+b.quantity);sources.push({skillId:id,pieceId:b.pieceId,quantity:b.quantity,helper:player.helper===true,pos:player.pos});});});
  check(a.rewardPlan&&Array.isArray(a.rewardPlan.dropRewards),'daily_tower_key_reward_plan');var quantity=keyNat(base+bonus),prefix='ITEM_'+e.keyRule.itemId+'_';check(!a.rewardPlan.dropRewards.some(function(x){return x.indexOf(prefix)===0;}),'daily_tower_key_duplicate_reward');
  if(quantity)a.rewardPlan.dropRewards.push(prefix+quantity);
  a.rewardPlan.dailyTowerKeyEarning={policy:e.keyRule.policy,eventId:e.event.eventId,itemId:e.keyRule.itemId,baseQuantity:base,bonusQuantity:bonus,quantity:quantity,paidAP:a.usedAp,referenceQuestId:ref.referenceQuestId,sources:sources};
  if(a.usedAp===0)a.rewardPlan.dailyTowerKeyEarning.firstFreeBasisAP=basis;
 }
 function economyRecord(before,after,c,params,body){
  var a=before.battleSession,cost=a&&a.dailyTowerKeyCost,e=cost&&keyEvent(c,cost.eventId);if(!e||!cost)return;
  check(cost.policy===e.keyRule.policy&&cost.eventId===e.event.eventId&&cost.itemId===e.keyRule.itemId&&cost.quantity===a.quest.needItemNum&&cost.debited===true,'daily_tower_settled_key_cost');
  if(params.result!=='FAILED'||params.failedType!=='GAMEOVER')return;
  check(Array.isArray(params.playerList)&&params.playerList.length>0&&params.playerList.every(function(p){return p.hpRemain===0;}),'daily_tower_gameover_players');
  var b=keyBalance(after,e);check(b,'daily_tower_refund_balance');b.quantity=keyNat(b.quantity+cost.quantity);var value=copy(b);value.item=copy(c.tables.item[b.itemId]);body.userItemList=(body.userItemList||[]).filter(function(r){return r.itemId!==b.itemId;}).concat([value]);
 }
 return {withCatalogValidation:withCatalogValidation,economyTransaction:economyTransaction,economyRecord:economyRecord,enabled:enabled,scope:scope,project:project,metadata:metadata,top:top,admit:admit,register:register,record:record,best:best};
}));
