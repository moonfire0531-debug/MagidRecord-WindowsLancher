/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(function(){return require('./content-clock');},function(){return require('./arena-progress');});
  else root.MagiaOfflineMissionProgress=factory(function(){return root.MagiaOfflineContentClock;},function(){return root.MagiaOfflineArenaProgress;});
}(this,function(getClock,getArena){
  'use strict';
  var KEYS={daily:'userDailyChallengeList',total:'userTotalChallengeList'};
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function check(v,s){if(!v)throw Error(s);}
  function integer(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v&&v>=0&&v<=9007199254740991;}
  function plus(a,b){check(integer(a)&&integer(b)&&integer(a+b),'invalid_mission_counter');return a+b;}
  function time(ms){return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function enabled(c){return c.missions&&c.missions.progress&&c.missions.progress.policy==='indexed-producers-m75';}
  // One catalog scan per kind per pass. Keep master order, duplicate
  // IDs, and the original per-producer checks and reward ordering.
  function definitions(c,kind,bean,pass){
    if(!pass.all){
      pass.all=c.missions[kind+'Ids'].map(function(id){return c.tables.challenge[String(id)];});
      var groups=Object.create(null);
      for(var i=0;i<pass.all.length;i++){
        var d=pass.all[i];
        if(!d||typeof d.bean!=='string'){groups=null;break;}
        (groups[d.bean]||(groups[d.bean]=[])).push(d);
      }
      pass.groups=groups;
    }
    var rows=pass.groups&&typeof bean==='string'?(pass.groups[bean]||[]):pass.all;
    return rows.filter(function(d){return d.bean===bean&&!annivMission(c,d.id)&&!monoId(c,d.id);})
      .sort(function(a,b){return a.count-b.count||a.id-b.id;});
  }
  function rowMap(s,kind){var map={};(s[KEYS[kind]]||[]).forEach(function(r){check(!map[r.challengeId]&&r.userId===s.gameUser.userId&&integer(r.clearedCount),'invalid_mission_counter_row');map[r.challengeId]=r;});return map;}
  function priorCount(s,c,kind,bean,day,pass){
    var n=0,rows=rowMap(s,kind);definitions(c,kind,bean,pass).forEach(function(d){var r=rows[d.id];if(!r)return;
      // A daily count without a dated completion/receipt has no reliable day.
      // Do not import that ambiguous historical count as today's achievements.
      if(kind==='daily'&&!((r.clearedAt&&r.clearedAt.slice(0,10)===day)||(r.receivedAt&&r.receivedAt.slice(0,10)===day)))return;
      n=Math.max(n,r.clearedCount,(r.clearedAt||r.receivedAt)?d.count:0);
    });return n;
  }
  function chapterCount(s,c,bean){
    var match=/^CLEAR_(MAIN|SUB)_CHAPTER(_2)?$/.exec(bean);if(!match)return null;
    var n=0;(s.userChapterList||[]).forEach(function(r){var d=c.tables.chapter[String(r.chapterId)];if(r.cleared&&d&&d.questType===match[1]&&c.missions.progress.chapterTypes.indexOf(d.chapterType)>=0&&d.partNo===(match[2]?2:1))n=Math.max(n,d.chapterNo+c.missions.progress.chapterOffsets[bean]);});return n;
  }
  function ledger(p,c,stamp){
    var day=stamp.slice(0,10),old=p.missionProgress,s=p.state,rule=c.missions.progress;
    if(old){check(old.formatVersion===1&&old.userId===s.gameUser.userId&&typeof old.day==='string','invalid_mission_progress_ledger');}
    var out=old?clone(old):{formatVersion:1,userId:s.gameUser.userId,day:day,total:{},daily:{}};
    if(out.day<day){out.day=day;out.daily={};}
    ['daily','total'].forEach(function(kind){var pass=Object.create(null);rule[kind+'Beans'].forEach(function(bean){
      var n=out[kind][bean];if(n===undefined)n=priorCount(s,c,kind,bean,day,pass);check(integer(n),'invalid_mission_counter');
      if(kind==='total'){
        if(bean==='USER_RANK')n=Math.max(n,s.gameUser.level);
        if(bean==='OPEN_ATB_ENHANCEMENT_CELL')n=Math.max(n,(s.userCharaAtbEnhancementCellList||[]).length);
        var chapter=chapterCount(s,c,bean);if(chapter!==null)n=Math.max(n,chapter);
        if(bean==='MAGIA_LEVEL_UP'&&p.magiaCounts)n=Math.max(n,p.magiaCounts.upgrades||0);
        if(bean==='MAGIA_LEVEL_MAX'&&p.magiaCounts)n=Math.max(n,p.magiaCounts.maxed||0);
      }
      check(integer(n),'invalid_mission_counter');out[kind][bean]=n;
    });});return out;
  }
  // This historical daily uses the profile's content day, not the regular wall-day counter.
  // A receipt for each of the eight civil days survives rewinds and repeated claims.
  function annivMission(c,id){return !!c.anniv1Earned&&id===c.anniv1Earned.mirrorId;}
  function annivDate(p,c,ms){if(!c.anniv1Earned)return '';var clock=getClock(),t=clock.format(clock.time(p,ms));
    return t>=c.anniv1Earned.from&&t<c.anniv1Earned.until?t:'';}
  function annivProgress(p,c,ms,increment,readOnly){
    if(!c.anniv1Earned)return;
    var id=c.anniv1Earned.mirrorId,s=p.state,t=annivDate(p,c,ms),day=t.slice(0,10),book=p.anniv1MirrorDays;
    var rows=s.userDailyChallengeList||[],i;if(!readOnly)for(i=rows.length-1;i>=0;i--)if(rows[i].challengeId===id)rows.splice(i,1);
    if(!day||!getArena().unlocked(s))return;
    var d=book&&book[day];
    if(increment&&(!d||!d.receivedAt&&d.count<5)){
      if(!book)book=p.anniv1MirrorDays={};
      if(!d)d=book[day]={count:0};
      d.count++;if(d.count===5)d.clearedAt=t;
    }
    if(d)check(integer(d.count)&&d.count<=5,'invalid_anniv_mirror_daily');
    var row={userId:s.gameUser.userId,challengeId:id,clearedCount:d&&!d.receivedAt?d.count:0};
    if(d&&d.clearedAt)row.clearedAt=d.clearedAt;if(d&&d.receivedAt)row.receivedAt=d.receivedAt;
    if(!readOnly){rows.push(row);s.userDailyChallengeList=rows;}return row;
  }
  function annivClaim(p,c,ms){var t=annivDate(p,c,ms),d=p.anniv1MirrorDays&&p.anniv1MirrorDays[t.slice(0,10)];
    check(t&&d&&d.count===5&&!d.receivedAt,'mission_not_claimable');d.receivedAt=t;return t;}
  // Several simultaneous tracks may share a campaign date, never a counter.
  function datedRules(c,t){
    var a=c.anniv4Daily;if(a&&a.from<=t&&t<a.until)return a.tracks;
    var first=c.monogatariDaily;if(first&&first.from<=t&&t<first.until)return [first];
    var later=c.monogatariLaterDaily||[];for(var i=0;i<later.length;i++)if(later[i].from<=t&&t<later[i].until)return [later[i]];
    return [];
  }
  function trackEnabled(p,r){
    return r.mode==='quest'||r.mode==='main'||(getArena().unlocked(p.state)&&(','+(p.state.gameUser.closeFunctions||'')+',').indexOf(',ARENA,')<0);
  }
  function monoId(c,id){return !!(c.monogatariDaily&&c.monogatariDaily.ids.indexOf(id)>=0)||(c.monogatariLaterDaily||[]).concat(c.anniv4Daily?c.anniv4Daily.tracks:[]).some(function(r){return r.ids.indexOf(id)>=0;});}
  function monoTime(p,c,ms){
    if(!c.monogatariDaily)return '';var cl=getClock(),t=cl.format(cl.time(p,ms));
    return datedRules(c,t).some(function(r){return trackEnabled(p,r);})?t:'';
  }
  // Source of truth for progress is the first five settlement INSTANCES in
  // historical-time order (equal timestamps still denote different battles).
  // Thus a sixth settlement after rewinding can replace the previously fifth.
  function monoStamp(v,day){return typeof v==='string'&&v.length===19&&v.slice(0,10)===day&&/^\d{4}\/\d\d\/\d\d (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);}
  function monoStamps(d,ids,day){
    if(!d)return [];
    check(integer(d.count)&&d.count<=5&&d.cleared&&d.claimed,'invalid_monogatari_mirror_count');
    var seq=d.firstFive?d.firstFive.slice():[],i,last='',thresholds=[1,3,5];
    check(Array.isArray(seq)&&seq.length<=d.count&&seq.every(function(v,i){return monoStamp(v,day)&&(!i||v>=seq[i-1]);}),'invalid_monogatari_mirror_times');
    // Old private candidates saved the count and 1st/3rd/5th timestamps only.
    // Missing intermediate times become visible no sooner than the following
    // proven completion, or the day's final second if no such mark exists.
    // Never treat an old, out-of-order fifth claim as five earlier battles.
    last=seq.length?seq[seq.length-1]:'';
    for(i=seq.length+1;i<=d.count;i++){
      var j=0,v;while(j<ids.length&&thresholds[j]<i)j++;
      while(j<ids.length&&!monoStamp(d.cleared[ids[j]],day))j++;
      v=j<ids.length?d.cleared[ids[j]]:day+' 23:59:59';if(v<last)v=last;
      seq.push(v);last=v;
    }
    return seq;
  }
  function monoRows(p,c,ms,increment,target){
    var t=monoTime(p,c,ms);if(!t)return [];
    return (target?[target]:datedRules(c,t)).filter(function(r){return trackEnabled(p,r);}).reduce(function(rows,r){return rows.concat(trackRows(p,c,r,t,increment));},[]);
  }
  function trackRows(p,c,r,t,increment){
    var key=r.ledger||'monogatariMirrorDays',day=t.slice(0,10),book=p[key],d=book&&book[day],ids=r.ids,at=monoStamps(d,ids,day);
    if(increment&&(at.length<5||t<at[4])){
      if(!book)book=p[key]={};
      if(!d)d=book[day]={count:0,cleared:{},claimed:{}};
      at.push(t);at.sort();if(at.length>5)at.pop();d.firstFive=at;d.count=at.length;
      ids.forEach(function(id){var gate=at[c.tables.challenge[id].count-1];if(gate)d.cleared[id]=gate;});
    }
    var n=at.filter(function(v){return v<=t;}).length,rows=[];
    ids.forEach(function(id){var limit=c.tables.challenge[id].count,got=d&&d.claimed[id],row={userId:p.state.gameUser.userId,challengeId:id,clearedCount:got&&got<=t?0:Math.min(n,limit)};
      // Wallet grants never unwind with the date selector. Once redeemed at a
      // later time, do not offer the same tier again or expose the future receipt.
      if(got&&got>t&&n>=limit)return;
      if(n>=limit)row.clearedAt=at[limit-1];if(got&&got<=t)row.receivedAt=got;rows.push(row);
    });return rows;
  }
  function monoClaim(p,c,id,t){var r=datedRules(c,t).filter(function(x){return x.ids.indexOf(id)>=0&&trackEnabled(p,x);})[0];check(r,'mission_not_claimable');var day=t.slice(0,10),book=p[r.ledger||'monogatariMirrorDays'],d=book&&book[day],at=monoStamps(d,r.ids,day),gate=at[c.tables.challenge[id].count-1];
    check(gate&&gate<=t&&!d.claimed[id],'mission_not_claimable');d.claimed[id]=t;return t;}
  function monoReplay(c,last,t){return !last.body||!(last.body.userDailyChallengeList||[]).some(function(r){return monoId(c,r.challengeId)&&(!t||r.clearedAt>t||r.receivedAt>t);});}
  function monoPage(p,c,ms,body,hydrate){if(!Array.isArray(body.userDailyChallengeList))return;
    var rows=monoRows(p,c,ms,false);if(rows.length)body.userDailyChallengeList=body.userDailyChallengeList.concat(hydrate('userDailyChallengeList',rows,c));}
  function sync(p,c,stamp,ms,arenaCompleted){
    var s=p.state,l=ledger(p,c,stamp),rule=c.missions.progress;p.missionProgress=l;
    (s.userDailyChallengeList||[]).forEach(function(r){var d=c.tables.challenge[String(r.challengeId)];if(rule.dailyBeans.indexOf(d.bean)<0&&r.clearedAt&&r.clearedAt.slice(0,10)!==l.day)r.clearedCount=0;});
    ['daily','total'].forEach(function(kind){
      var map=rowMap(s,kind),rows=s[KEYS[kind]]||[],pass=Object.create(null);
      if(kind==='daily'&&l.day>stamp.slice(0,10)){rows.forEach(function(r){r.clearedCount=0;});s[KEYS[kind]]=rows;return;}
      rule[kind+'Beans'].forEach(function(bean){var count=l[kind][bean];
        definitions(c,kind,bean,pass).forEach(function(d){
          var existing=map[d.id],parent=d.requiredChallengeId&&c.tables.challenge[String(d.requiredChallengeId)];
          if(!existing&&kind==='total'&&parent){
            var parentCount=l.total[parent.bean],parentRow=map[parent.id];
            if(!(integer(parentCount)&&parentCount>=parent.count)&&!(parentRow&&(parentRow.clearedAt||parentRow.receivedAt)))return;
          }
          if(!existing&&d.startAt&&d.startAt>stamp)return;
          var r=existing;if(!r){r={userId:s.gameUser.userId,challengeId:d.id,clearedCount:0};rows.push(r);map[d.id]=r;}
          if(r.receivedAt&&(kind==='total'||r.receivedAt.slice(0,10)>=l.day)){r.clearedCount=0;return;}
          if(kind==='daily'&&r.clearedAt&&r.clearedAt.slice(0,10)!==l.day)delete r.clearedAt;
          r.clearedCount=count;
          if(count>=d.count&&!r.clearedAt)r.clearedAt=stamp;
        });
      });s[KEYS[kind]]=rows;
    });annivProgress(p,c,ms,arenaCompleted);return p;
  }
  function project(p,c,ms,ownedProjection){if(!enabled(c))return p;return sync(ownedProjection===true?p:clone(p),c,time(ms),ms,false);}
  function increment(l,kind,bean,n){check(Object.prototype.hasOwnProperty.call(l[kind],bean),'unconfigured_mission_producer');l[kind][bean]=plus(l[kind][bean],n);}
  function activeCards(s){var out={};(s.userCardList||[]).forEach(function(r){if(r.enabled)out[r.id]=r;});return out;}
  function crossings(before,after,c,cap,field){
    var old=activeCards(before),total=0;Object.keys(old).forEach(function(id){var next=(after.userCardList||[]).filter(function(r){return r.id===id&&r.enabled;})[0];if(!next)return;var d=c.tables.card[String(next.cardId)],limit=cap(d);if(old[id][field]<limit&&next[field]>=limit)total++;});return total;
  }
  function advance(before,p,c,event,ms,response,hydrate){
    if(!enabled(c))return;
    var stamp=time(ms),l=ledger(before,c,stamp),s=p.state,old=before.state,changed={},held=l.day>stamp.slice(0,10);p.missionProgress=l;
    if(held)s.userDailyChallengeList=clone(old.userDailyChallengeList||[]);
    function bump(kind,bean,n){if(n&&!(kind==='daily'&&held)){increment(l,kind,bean,n);changed[bean]=true;}}
    function maximum(bean,n){check(integer(n),'invalid_mission_counter');l.total[bean]=Math.max(l.total[bean],n);changed[bean]=true;}
    var action=event.action;
    if(action==='arena'){
      // Original SIMULATE and formal WIN/LOSE responses advance the same daily
      // one/three-battle milestones, not ordinary quest clears or rank growth.
      bump('daily','ARENA_BATTLE_TODAY',1);
    }else if(action==='battle'){
      if(event.success){bump('daily','CLEAR_QUEST_TODAY',1);maximum('USER_RANK',s.gameUser.level);
        ['CLEAR_MAIN_CHAPTER','CLEAR_MAIN_CHAPTER_2','CLEAR_SUB_CHAPTER','CLEAR_SUB_CHAPTER_2'].forEach(function(bean){maximum(bean,chapterCount(s,c,bean));});
      }
    }else if(action==='compose')bump('total','COMPOSE_CARD',1);
    else if(action==='customize')bump('total','CUSTOMIZE_CARD',1); // One operation, not slots.
    else if(action==='evolve')bump('total','EVOLVE_CARD',1);
    else if(action==='limitBreak')bump('total','LIMIT_BREAK_CARD',1);
    else if(action==='deck'){
      var decks=event.decks||[];
      if(decks.some(function(d){return d.deckType===20;}))maximum('SAVE_SUPPORT_DECK',1);
      if(decks.some(function(d){return Object.keys(d).some(function(k){return /^userPieceId\d+$/.test(k)&&typeof d[k]==='string'&&d[k].length;});}))maximum('EQUIPMENT_PIECE',1);
    }else if(action==='piece'){
      maximum('COMPOSE_PIECE',1);if(!held){l.daily.COMPOSE_PIECE_TODAY=Math.max(l.daily.COMPOSE_PIECE_TODAY,1);changed.COMPOSE_PIECE_TODAY=true;}
    }else if(action==='attribute'){
      bump('total','OPEN_ATB_ENHANCEMENT_CELL',event.openedCells);
    }else if(action==='magia'){
      maximum('MAGIA_LEVEL_UP',p.magiaCounts.upgrades);maximum('MAGIA_LEVEL_MAX',p.magiaCounts.maxed||0);
    }else if(action!=='episode')check(false,'unknown_mission_producer');
    if(action==='episode'||action==='battle'&&event.success){
      var chars={};(old.userCharaList||[]).forEach(function(r){chars[r.charaId]=r;});
      var episode=0;(s.userCharaList||[]).forEach(function(r){if(chars[r.charaId]&&chars[r.charaId].bondsTotalPt<c.missions.progress.episodeMax&&r.bondsTotalPt>=c.missions.progress.episodeMax)episode++;});bump('total','CARD_EPISODE_LEVEL_MAX',episode);
    }
    if(action==='compose'||action==='battle'&&event.success){
      var capped=crossings(old,s,c,function(d){return c.missions.progress.cardMaxLevel[d.rank];},'level');bump('total','CARD_LEVEL_MAX',capped);
    }
    sync(p,c,stamp,ms,action==='arena');
    var prevMono,deltaMono;
    if(c.monogatariDaily&&(action==='arena'||action==='battle'&&event.success)){
      var t=monoTime(p,c,ms),session=before.battleSession,rules=t?datedRules(c,t):[];
      if(session)rules.forEach(function(rule){
        if(!trackEnabled(p,rule))return;
        var counted=false;
        if((rule.mode==='quest'||rule.mode==='main')&&action==='battle'&&session.quest&&session.quest.questBattleId===event.questBattleId){
          var qb=c.tables.questBattle[event.questBattleId],section=qb&&c.tables.section[qb.sectionId];
          counted=!!section&&(rule.mode==='quest'||section.questType==='MAIN');
        }else if(rule.mode!=='main'&&rule.mode!=='quest'&&action==='arena')counted=!!session.arenaRecord&&session.arenaRecord.arenaBattleType==='FREE_RANK';
        if(counted){prevMono=monoRows(before,c,ms,false,rule);deltaMono=monoRows(p,c,ms,true,rule);}
      });
    }
    ['daily','total'].forEach(function(kind){var prior=rowMap(old,kind),deltas=[];
      if(kind==='daily'&&action==='arena'){var prev=annivProgress(before,c,ms,false,true);if(prev)prior[prev.challengeId]=prev;}
      (s[KEYS[kind]]||[]).forEach(function(r){var d=c.tables.challenge[String(r.challengeId)];if(!changed[d.bean])return;
        if(JSON.stringify(prior[r.challengeId])===JSON.stringify(r))return;
        var delta=hydrate(KEYS[kind],[r],c)[0];delta.update=!!r.clearedAt&&!r.receivedAt&&!(prior[r.challengeId]&&prior[r.challengeId].clearedAt);
        if(kind==='daily'&&r.receivedAt&&r.receivedAt.slice(0,10)!==stamp.slice(0,10))delta.update=!!r.clearedAt&&!(prior[r.challengeId]&&prior[r.challengeId].clearedAt&&prior[r.challengeId].clearedAt.slice(0,10)===stamp.slice(0,10));
        if(action==='battle'&&event.questBattleId===1011011&&old.user.tutorialId!==c.missions.progress.completedTutorial)delta.update=false;
        deltas.push(delta);
      });
      if(kind==='daily'&&deltaMono)deltaMono.forEach(function(r,i){var old=prevMono.filter(function(x){return x.challengeId===r.challengeId;})[0];if(!old||JSON.stringify(old)!==JSON.stringify(r)){
        var x=hydrate(KEYS[kind],[r],c)[0];x.update=!!(r.clearedAt&&!r.receivedAt&&!(old&&old.clearedAt));deltas.push(x);}});
      if(deltas.length)response[KEYS[kind]]=deltas;
      else if(action==='piece'||action==='magia')delete response[KEYS[kind]];
    });
  }
  return {enabled:enabled,project:project,advance:advance,annivMission:annivMission,annivDate:annivDate,annivClaim:annivClaim,monoId:monoId,monoTime:monoTime,monoRows:monoRows,monoClaim:monoClaim,monoPage:monoPage,monoReplay:monoReplay};
}));
