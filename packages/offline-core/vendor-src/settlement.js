/* SPDX-License-Identifier: GPL-3.0-only
 * Native result -> one atomic profile commit. No battle outcome is fabricated.
 * Reward plans belong to the local server, are frozen before native combat,
 * and are never taken from an incoming native result or a captured account.
 */
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory(require('./growth'),require('./ap'),require('./native-continue'),require('./profiles'),require('./mirror-finale'));
  else root.MagiaOfflineSettlement=factory(root.MagiaOfflineGrowth,root.MagiaOfflineAP,root.MagiaOfflineNativeContinue,root.MagiaOfflineProfiles,root.MagiaMirrorFinale);
}(this,function(growth,ap,nativeContinue,profiles,mirrorFinale){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  // This transaction never modifies ordinary lottery history. Keep that ledger
  // read-only while independently owning every other mutable profile branch.
  function historyReadCopy(profile){
    if(!Object.prototype.hasOwnProperty.call(profile,'ordinaryGacha')||!profile.ordinaryGacha||!Array.isArray(profile.ordinaryGacha.receipts))return clone(profile);
    var history=profile.ordinaryGacha,view={};Object.keys(profile).forEach(function(k){
      Object.defineProperty(view,k,{value:k==='ordinaryGacha'?null:profile[k],writable:true,enumerable:true,configurable:true});
    });
    var out=clone(view);out.ordinaryGacha=history;return out;
  }
  function canonical(x){
    if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
    if(x && typeof x==='object')return '{'+Object.keys(x).sort().map(function(k){return JSON.stringify(k)+':'+canonical(x[k]);}).join(',')+'}';
    return JSON.stringify(x);
  }
  function requestKey(p){var x=clone(p);delete x.timeStamp;return canonical(x);}
  function number(n,key){if(!growth.integer(n)||n<0)throw Error('invalid_result_'+key);return n;}
  function add(a,b,key){return number(number(a,key)+number(b,key),key);}
  function one(rows,key,id){var list=(rows||[]).filter(function(r){return r[key]===id;});if(list.length!==1)throw Error('settlement_missing_'+key);return list[0];}
  function master(c,table,id){var value=c.tables[table]&&c.tables[table][String(id)];if(!value)throw Error('settlement_missing_master_'+table+'_'+id);return value;}
  function hydrated(c,table,row){var out=clone(row),id=table==='live2d'?row.charaId+':'+row.live2dId:row[table+'Id'];out[table]=clone(master(c,table,id));return out;}
  function time(ms){return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function enemyCount(waves){
    return waves.reduce(function(sum,wave){
      return sum+wave.enemyList.reduce(function(count,enemy){
        if(!enemy.posBody||enemy.posBody===enemy.pos)return count+1;
        // BIG enemies occupy extra target cells with zero HP; these cells are
        // linked to one living body and are not independent kills.
        var body=one(wave.enemyList,'pos',enemy.posBody);
        if(enemy.hp!==0||enemy.hpStart!==0||!(body.hp>0)||(body.posBody&&body.posBody!==body.pos))throw Error('invalid_enemy_body_link');
        return count;
      },0);
    },0);
  }
  // Same-edition manifest, never request fields. The official 2019 notice
  // allows either a turn-limit finish or eliminating all enemies. Bosses
  // require persistent owner-bound HP and are deliberately excluded.
  function rebel1065Victory(catalog,quest,definition,native){
    if(!definition||definition.rebel1065TurnRule!==true)return null;
    var b=catalog.rebel1065Encounters,x=b&&b.quests[quest.questBattleId],area=x&&b.areas[quest.sectionId];
    if(!x||!area||area.kind==='BOSS'||quest.eventId!==1065||quest.questBattleId!==x.master.questBattleId||
        quest.sectionId!==x.master.sectionId||quest.limitTurn!==x.master.limitTurn||!growth.integer(quest.limitTurn)||quest.limitTurn<=0||
        native.battleType!=='NO_CONTINUE'||native.scenario.questType!=='SINGLERAID'||native.scenario.limitTurn!==quest.limitTurn||
        definition.native!==x.native)throw Error('rebel1065_unbound_turn_rule');
    var obj=area.objective;
    if(obj&&(['ENEMY_COUNT','TOTAL_DAMAGE'].indexOf(obj[0])<0||!growth.integer(obj[1])||obj[1]<=0))throw Error('rebel1065_unbound_objective');
    return {policy:'rebel1065-turn-or-elimination-v1',questBattleId:quest.questBattleId,sectionId:quest.sectionId,turnLimit:quest.limitTurn,objective:obj?obj.slice():null};
  }
  var BELL_SECOND='c02a5285f6987463725561f49b70cf5f02b9b3d520fb3404b9d1457033ead8a9';
  function bellSecondBindings(q,n){return q&&q.questBattleId===5061021&&q.sectionId===506102&&q.eventId===1061&&q.limitTurn===99&&q.mission2==='ACTION_4'&&n&&n.battleType==='NO_CONTINUE'&&n.scenario.questType==='SINGLERAID'&&n.scenario.limitTurn===99&&n.waveList.length===2&&n.waveList[0].enemyList.length===4&&n.waveList[1].enemyList.length===1;}
  // June 2019 event notice: an elapsed limit OR elimination can clear. A HUD
  // turn number does not decide the outcome: only an already validated native
  // result can report success. This pure rule neither emits reports nor pays.
  function bellSecondOutcome(a,result,reason,turn,wave,kills,living){
    var b=a.rewardPlan&&a.rewardPlan.bell1061SecondDamage;
    if(!b||b.source!==BELL_SECOND||b.kind!=='TOTAL_DAMAGE'||b.goal!==25000||!bellSecondBindings(a.quest,a.native)||a.rewardPlan.victoryRule)throw Error('bell1061_second_result_scope');
    if(!growth.integer(turn)||turn<0||turn>a.quest.limitTurn||!growth.integer(wave)||wave<0||wave>2||!growth.integer(kills)||kills<0||kills>5||!wave&&kills||wave===1&&kills>4||wave===2&&kills<4||!growth.integer(living)||living<0||living>a.native.playerList.length)throw Error('bell1061_second_result_scope');
    if(result==='FAILED'&&(reason==='RETIRE'||reason==='GAMEOVER'))return 'FAILED';
    if(result!=='SUCCESSFUL'||reason!=null&&reason!=='NONE'||!turn||!wave||!living)throw Error('bell1061_second_result_scope');
    if(wave===2&&kills===5)return 'ELIMINATION';
    if(turn===a.quest.limitTurn)return 'ELAPSED_LIMIT';
    throw Error('incomplete_victory');
  }
  function bellSecondSummary(a,p,s,living){
    if(!a.quest||a.quest.questBattleId!==5061021)return;
    if(p.continueNum!==0||!p.totalWave&&s.totalDamage)throw Error('bell1061_second_result_scope');
    bellSecondOutcome(a,p.result,p.failedType,p.totalTurn,p.totalWave,p.killNum,living);
    s.enemyNum=p.killNum;s.bell1061SecondDamage=s.totalDamage;
  }
  function bellSecondRecord(profile,catalog,active,summary,success,stamp,response,changed){
    if(summary.bell1061SecondDamage===undefined)return;
    var s=profile.state,uid=s.gameUser.userId,goal=25000,prior=profile.offlineBell1061SecondArea,pts=(s.userEventSingleRaidPointList||[]).filter(function(v){return v&&v.point&&v.point.sectionId===506102;});
    if(!catalog.bell1061Second||catalog.bell1061Second.hash!==BELL_SECOND||pts.length>1||prior&&(prior.owner!==uid||prior.metric!=='TOTAL_DAMAGE'||!growth.integer(prior.count)||prior.count<0||prior.count>goal))throw Error('bell1061_second_progress');
    var pt=pts[0],ex=0;if(pt){var m=pt.point;if(pt.userId!==uid||pt.eventId!=null&&pt.eventId!==1061||m.eventId!=null&&m.eventId!==1061||m.missionType!=null&&m.missionType!=='TOTAL_DAMAGE'||m.missionRequiredCount!=null&&m.missionRequiredCount!==goal||pt.status==='HIDE'||pt.status==='LOCK'||pt.missionCount!=null&&(!growth.integer(pt.missionCount)||pt.missionCount<0)||pt.missionCount==null&&!prior&&!pt.completedAt)throw Error('bell1061_second_original_count_unknown');ex=pt.missionCount||0;}
    var was=Math.min(goal,Math.max(ex,prior?prior.count:0,pt&&pt.completedAt?goal:0)),delta=Math.min(goal-was,summary.bell1061SecondDamage),cnt=was+delta,wonFlag=was<goal&&cnt===goal;
    profile.offlineBell1061SecondArea={owner:uid,metric:'TOTAL_DAMAGE',count:cnt};
    if(pt){pt.missionCount=cnt;if(wonFlag&&!pt.completedAt)pt.completedAt=stamp;if(success&&!pt.clearedAt)pt.clearedAt=stamp;response.userEventSingleRaidPointList=[clone(pt)];}
    if(wonFlag)reward(s,catalog,'ITEM_EVENT_SINGLERAID_1061_EXCHANGE_2_1',stamp,changed);
    if(success){var area=one(s.userSectionList,'sectionId',506102);if(!area.cleared){area.cleared=true;area.clearedAt=stamp;}response.userSectionList=[hydrated(catalog,'section',area)];}
    response.offlineBell1061SecondResult={sectionId:506102,kind:'TOTAL_DAMAGE',reportedDamage:summary.bell1061SecondDamage,previous:was,count:cnt,goal:goal,newFlag:wonFlag};
  }
  // Reconcile a real 1-2 record without replacing its original status, dates,
  // mission tally or later quest rows. Ambiguous evidence does not hold a paid
  // 1-1 battle hostage, nor does it authorize inventing a NEW point.
  // Receipt time stays on the device clock. Record the selected era separately,
  // only on the transition that actually occurred, never when loading an old save.
  function nano1096Mark(profile,now,bucket,kind,pid,stamp,retry){
    var c=profile.contentClock,uid=profile.state.gameUser.userId;
    if(!bucket||bucket.owner!==uid||!c||c.version!==1||c.mode!=='historical'||
       !Number.isSafeInteger(c.anchor)||!Number.isSafeInteger(c.selectedAt)||c.selectedAt<0||!Number.isSafeInteger(now)||now<c.selectedAt)return;
    var ms=c.anchor+(now-c.selectedAt);
    var lo=Date.UTC(2020,3,22,17),hi=Date.UTC(2020,4,1,15),s=profile.battleSession,r=s&&s.record,op=r&&r.createdAt;
    var wall=typeof op==='string'?Date.parse(op.replace(/\//g,'-').replace(' ','T')+'Z'):NaN;
    var source=kind==='openedNext'?({12:11,21:12,22:21})[pid]:pid,q=r&&r.questBattleId;
    if(!Number.isSafeInteger(ms)||ms<lo||ms>=Date.UTC(2100,0,1)||!r||r.userId!==uid||
       !(source===11?q===5096011:source===12?q===5096021:source===21&&q>=5096041&&q<=5096043))return;
    var continuous=isFinite(wall)&&time(wall)===op&&c.selectedAt<=wall&&wall<=now;
    var begin=continuous?c.anchor+(wall-c.selectedAt):NaN;
    // The stored start is rounded to seconds. For a post-close witness the entire
    // possible start interval must lie inside this edition (or be independently stamped).
    var upper=continuous?c.anchor+(Math.min(now,wall+999)-c.selectedAt):NaN;
    // The paid quest and its result are real even if the saved wall start has
    // only second precision. Preserve the actual return clock, not a guessed start.
    var at=time(ms),from=continuous&&begin>=lo&&upper<hi?time(begin):null;
    if(retry&&!bucket.cn1096MapTimes)return;var marks=bucket.cn1096MapTimes||(bucket.cn1096MapTimes={});
    if(typeof marks!=='object'||Array.isArray(marks))return;var w=marks[kind],mark={event:1096,owner:uid,point:pid,receipt:stamp,at:at};
    if(ms>=hi||retry){mark.paidQuest=q;mark.paidId=s.id;mark.wallMs=now;mark.anchor=c.anchor;mark.selected=c.selectedAt;}
    if(from){mark.from=from;mark.wallStart=op;}
    if(!retry){if(!w)marks[kind]=mark;return;}
    // A fresh paid result can witness an earlier playable clock. Never pay the
    // first-completion reward again, and never backdate from a cold resubmission.
    if(w&&ms<hi&&w.event===1096&&w.owner===uid&&w.point===pid&&
       retry.indexOf(w.receipt)>=0&&stamp>=w.receipt&&at<w.at&&(!w.replay||at<w.replay.at))w.replay=mark;
  }
  function nanoha1096Next(profile,catalog,now,response,sid,pid){
    sid=sid||509602;pid=pid||12;var qid=sid*10+1;
    var s=profile.state,uid=s.gameUser.userId,ptSource=catalog.singleRaidArchiveMasters.editions[1096].pointBySection[sid],
        clock=profile.contentClock,wall=clock&&clock.mode==='historical'?clock.anchor+Math.max(0,now-clock.selectedAt):now;
    function dated(t){
      if(t==null)return true;if(typeof t!=='string')return false;
      var m=/^(\d{4})([-/])(\d\d)\2(\d\d)[ T](\d\d):(\d\d):(\d\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?$/.exec(t);
      if(!m||m[0]!==t||+m[3]<1||+m[3]>12||+m[4]<1||+m[5]>23||+m[6]>59||+m[7]>59)return false;
      var v=Date.UTC(+m[1],+m[3]-1,+m[4],+m[5],+m[6],+m[7]);if(new Date(v).getUTCDate()!==+m[4])return false;
      var z=m[9];if(z){var off=0;if(z!=='Z'){var h=Number(z.slice(1,3)),mn=Number(z.slice(-2));if(h>23||mn>59)return false;off=(z[0]==='-'?-1:1)*(60*h+mn);}v+=(540-off)*60000;}
      var frac=m[8]||'';v+=Number((frac+'000').slice(0,3));return v>=Date.UTC(2020,3,22,17)&&(v<wall||v===wall&&!/[1-9]/.test(frac.slice(3)));
    }
    function times(x){return ['createdAt','clearedAt','completedAt','firstClearedAt','lastClearedAt'].every(function(k){return dated(x[k]);});}
    var pp=(s.userEventSingleRaidPointList||[]).filter(function(x){return x&&(x.pointId===pid||x.point&&x.point.sectionId===sid)&&(x.eventId===1096||x.point&&(x.point.eventId===1096||x.point.sectionId===sid));}),
        ss=s.userSectionList.filter(function(x){return x&&x.sectionId===sid;}),qq=s.userQuestBattleList.filter(function(x){return x&&x.questBattleId===qid;}),p=pp[0],sec=ss[0],q=qq[0];
    function sameMaster(x,k,id){return !x||(x[k]===id&&(x.eventId==null||x.eventId===1096)&&(x.sectionId==null||x.sectionId===sid));}
    function ordinary(x){return x.userId===uid&&(x.eventId==null||x.eventId===1096)&&x.canPlay===true&&(x.cleared==null||typeof x.cleared==='boolean')&&!(x.cleared===false&&['clearedAt','firstClearedAt','lastClearedAt'].some(function(k){return x[k]!=null;}))&&times(x);}
    if(!ptSource||ptSource.pointId!==pid||ptSource.eventId!==1096||pp.length>1||ss.length>1||qq.length>1||
       p&&(p.userId!==uid||p.pointId!==pid||p.eventId!=null&&p.eventId!==1096||!p.point||p.point.sectionId!==sid||!sameMaster(p.point,'pointId',pid)||['NEW','CLEAR'].indexOf(p.status)<0||!times(p)||p.status==='NEW'&&p.clearedAt!=null||p.missionCount!=null&&(!growth.integer(p.missionCount)||p.missionCount<0||p.missionCount>ptSource.missionRequiredCount))||
       sec&&(!ordinary(sec)||!sameMaster(sec.section,'sectionId',sid))||q&&(!ordinary(q)||q.sectionId!=null&&q.sectionId!==sid||!sameMaster(q.questBattle,'questBattleId',qid))||
       p&&sec&&typeof sec.cleared==='boolean'&&sec.cleared!==(p.status==='CLEAR')||
       sec&&q&&typeof sec.cleared==='boolean'&&typeof q.cleared==='boolean'&&sec.cleared!==q.cleared||q&&typeof q.cleared==='boolean'&&p&&q.cleared!==(p.status==='CLEAR'))return false;
    // No credit (or deduction) for any 1-2 objective. If just one side was
    // preserved, fill only the missing container; never infer a clear timestamp.
    if(!p&&!sec&&!q&&(pid===12||pid===21||pid===22)){
      var ledger=profile.offlineNanoha1096First,from=pid===12?11:pid===21?12:21,bucket=pid===12?ledger:ledger&&(pid===21?ledger.area12:ledger.area21);
      var prior=(s.userEventSingleRaidPointList||[]).filter(function(x){return x&&x.userId===uid&&x.eventId===1096&&x.pointId===from;});
      var wallStamp=new Date(now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
      if(prior.length===1&&(prior[0].completedAt===wallStamp||prior[0].clearedAt===wallStamp))nano1096Mark(profile,now,bucket,'openedNext',pid,wallStamp);
    }
    if(!p){p={userId:uid,eventId:1096,pointId:pid,status:sec&&sec.cleared||q&&q.cleared?'CLEAR':'NEW',point:clone(ptSource)};if(!sec&&!q)p.missionCount=0;s.userEventSingleRaidPointList.push(p);}
    if(!sec){sec={userId:uid,eventId:1096,sectionId:sid,canPlay:true,cleared:p.status==='CLEAR'};s.userSectionList.push(sec);}
    response.userEventSingleRaidPointList.push(clone(p));response.userSectionList=(response.userSectionList||[]).concat([hydrated(catalog,'section',sec)]);return true;
  }
  function cross1072Record(profile,catalog,summary,success,stamp,response,row){
    var s=profile.state;
    if(summary.cross1072Kills!==undefined){
      var uid=s.gameUser.userId,old=profile.offlineCross1072FirstArea,rs=(s.userEventSingleRaidPointList||[]).filter(function(w){return w&&w.point&&w.point.sectionId===507201;}),pt=rs[0];
      if(!catalog.cross1072First||rs.length>1||pt&&(pt.userId!==uid||pt.eventId!=null&&pt.eventId!==1072||pt.point.eventId!=null&&pt.point.eventId!==1072||pt.status==='HIDE'||pt.status==='LOCK'||pt.point.missionType!=null&&pt.point.missionType!=='ENEMY_COUNT'||pt.point.missionRequiredCount!=null&&pt.point.missionRequiredCount!==2||pt.missionCount==null&&!pt.completedAt&&!old||pt.missionCount!=null&&(!growth.integer(pt.missionCount)||pt.missionCount<0))||old&&(old.owner!==uid||!growth.integer(old.count)||old.count<0||old.count>2))throw Error('cross1072_first_progress_conflict');
      var was=pt&&pt.completedAt?2:Math.min(2,Math.max(old?old.count:0,pt&&pt.missionCount||0)),cnt=Math.min(2,was+summary.cross1072Kills);
      profile.offlineCross1072FirstArea={owner:uid,count:cnt};
      if(pt){if(!pt.completedAt&&cnt===2)pt.completedAt=stamp;if(pt.missionCount==null||pt.missionCount<cnt)pt.missionCount=cnt;if(success&&!pt.clearedAt)pt.clearedAt=stamp;response.userEventSingleRaidPointList=[clone(pt)];}
      if(success){var sect=one(s.userSectionList,'sectionId',507201);if(!sect.cleared){sect.cleared=true;sect.clearedAt=stamp;}response.userSectionList=[hydrated(catalog,'section',sect)];}else row.dropRewardCodes='';
      response.offlineCross1072FirstResult={sectionId:507201,metric:'ENEMY_COUNT',previous:was,count:cnt,goal:2,creditedKills:summary.cross1072Kills,becameComplete:was<2&&cnt===2};
    }

  }
  function cross1072Summary(active,p,summary,total){
    if(active.rewardPlan&&active.rewardPlan.cross1072FirstKills){if(active.quest.questBattleId!==5072011||active.quest.eventId!==1072||p.continueNum!==0||p.totalTurn>99||p.killNum>2||!p.totalWave&&(p.killNum||total)||p.result==='SUCCESSFUL'&&(!p.totalTurn||p.totalWave!==1||p.killNum!==2)||p.result==='FAILED'&&['RETIRE','GIVEUP','GAMEOVER'].indexOf(p.failedType)<0)throw Error('cross1072_result_scope');summary.enemyNum=p.killNum;summary.cross1072Kills=p.killNum;}
  }
  function validateResult(active,p){
    if(active.phase!=='LOTTERY')throw Error('battle_not_started');
    if(p.result!=='SUCCESSFUL'&&p.result!=='FAILED')throw Error('unsupported_native_result');
    ['totalWave','totalTurn','continueNum','clearTime','killNum','deadNum'].forEach(function(k){number(p[k],k);});
    if(p.continueNum!==nativeContinue.attemptCount(active))throw Error('continue_payment_count_mismatch');
    if(p.questLoop!==undefined&&typeof p.questLoop!=='boolean')throw Error('invalid_result_questLoop');
    if(!Array.isArray(p.waveList)||p.waveList.length>active.native.waveList.length||p.totalWave!==p.waveList.length)throw Error('invalid_result_waves');
    var total=0,max=0;
    p.waveList.forEach(function(w){total=add(total,w.totalDamage,'damage');max=Math.max(max,number(w.mostDamage,'most_damage'));if(w.mostDamage>w.totalDamage)throw Error('invalid_wave_damage');});
    var enemies=enemyCount(active.native.waveList),requiredKills=enemies;
    // Museum retries freeze validated carry HP into native.hpStart at admission.
    // A body already defeated in a prior attempt cannot contribute a new kill.
    // Only this server-owned Museum session gets the reduced lower bound; keep
    // the full layout count, linked-body validation and ordinary quests intact.
    if(active.museumEventId)active.native.waveList.forEach(function(wave){
      wave.enemyList.forEach(function(enemy){
        if((!enemy.posBody||enemy.posBody===enemy.pos)&&enemy.hp>0&&enemy.hpStart===0)requiredKills--;
      });
    });
    // Some story encounters finish by surviving a fixed turn limit, not by
    // killing the boss. The local server freezes that explicit catalog rule
    // before battle; a callback cannot turn an ordinary quest into survival.
    var victory=active.rewardPlan&&active.rewardPlan.victoryRule,survived=false;
    var rebelTurn=!!(victory&&victory.policy==='rebel1065-turn-or-elimination-v1');
    var bellTurn=!!(victory&&victory.policy==='bell1061-three-or-elimination-v1');if(bellTurn&&(active.quest.questBattleId!==5061011||active.quest.eventId!==1061||active.quest.sectionId!==506101||active.native.battleType!=='NO_CONTINUE'||active.native.scenario.questType!=='SINGLERAID'||enemies!==3||p.killNum>3||p.totalTurn>3||p.continueNum!==0||p.result==='SUCCESSFUL'&&(!p.totalTurn||p.totalWave!==1)||!p.totalWave&&p.killNum))throw Error('bell1061_result_scope');
    if(rebelTurn&&(active.quest.eventId!==1065||active.quest.sectionId!==victory.sectionId||active.native.battleType!=='NO_CONTINUE'||active.native.scenario.questType!=='SINGLERAID'))throw Error('rebel1065_result_scope');
    if(victory){
      if((!rebelTurn&&!bellTurn&&victory.policy!=='survive-turn-limit-v1')||victory.questBattleId!==active.quest.questBattleId||
          !growth.integer(victory.turnLimit)||victory.turnLimit<=0||
          active.quest.limitTurn!==victory.turnLimit||active.native.scenario.limitTurn!==victory.turnLimit)
        throw Error('invalid_survival_victory_rule');
      if(p.result==='SUCCESSFUL'&&p.totalTurn>victory.turnLimit)throw Error('invalid_survival_turn_count');
      survived=p.totalTurn===victory.turnLimit;
    }
    // killNum counts defeats, including enemies defeated again after revival.
    // Original ARENA rows26081/26087 accepted five bodies and six kills (WIN);
    // there is no body-count upper bound. Keep the win lower bound and waves.
    // This does not grant extra drops/rewards for repeated defeats.
    // Reaching the timer may finish this original single raid before its final
    // wave. Other quests retain their established final-wave condition.
    if(rebelTurn&&((p.result==='SUCCESSFUL'&&(!p.totalWave||!p.totalTurn))||(!p.totalWave&&p.killNum>0)||p.totalTurn>victory.turnLimit||p.continueNum!==0))throw Error('rebel1065_invalid_result_span');
    // 5061021 runs its bound elimination/elapsed rule after the native roster
    // and remaining HP have been validated below. Other quest rules are unchanged.
    if(!(active.quest&&(active.quest.questBattleId===5061021||(active.quest.questBattleId===5096011||active.quest.questBattleId===5096021||([5096041,5096042,5096043].indexOf(active.quest.questBattleId)>=0))&&active.rewardPlan&&active.rewardPlan.nanoha1096First))&&p.result==='SUCCESSFUL' && ((p.totalWave!==active.native.waveList.length&&!(rebelTurn&&survived))||(p.killNum<requiredKills&&!survived)))throw Error('incomplete_victory');
    if(!Array.isArray(p.playerList)||p.playerList.length!==active.native.playerList.length)throw Error('invalid_result_players');
    var seen={},dead=0;
    p.playerList.forEach(function(row){
      var key=row.cardId+':'+row.pos;
      if(seen[key])throw Error('duplicate_result_player');seen[key]=true;
      var original=one(active.native.playerList,'pos',row.pos);
      if(row.cardId!==original.cardId||number(row.hp,'hp')!==original.hp||number(row.hpRemain,'hpRemain')>row.hp)throw Error('mismatched_result_player');
      number(row.mpRemain,'mpRemain');if(row.hpRemain===0)dead++;
      ['attack','defence','blast','charge','mpup','rateGainMpAtk','rateGainMpDef'].forEach(function(k){if(row[k]!==original[k])throw Error('mismatched_result_stat_'+k);});
    });
    // Native deadNum counts defeats, not only members still down at the end.
    // Original QUEST and NO_CONTINUE callbacks include extra defeats without
    // paid continues; revival does not erase them. Keep the provable lower
    // bound and the independent paid-continue check above, not an equality.
    if(p.deadNum<dead+p.continueNum*active.native.playerList.length)throw Error('inconsistent_dead_count');
    if(p.result==='SUCCESSFUL'&&survived&&p.killNum<enemies&&dead===p.playerList.length)throw Error('no_surviving_player');
    var summary={totalDamage:total,maxDamage:max,enemyNum:victory?p.killNum:enemies};
    bellSecondSummary(active,p,summary,p.playerList.length-dead);
    cross1072Summary(active,p,summary,total);
    // Arena result sessions share validation but have no quest or quest reward plan.
    if(active.rewardPlan&&active.rewardPlan.nanoha1096First&&(active.quest.questBattleId===5096011||active.quest.questBattleId===5096021||[5096041,5096042,5096043].indexOf(active.quest.questBattleId)>=0)){
      var secondArea=active.quest.questBattleId===5096021,area21=([5096041,5096042,5096043].indexOf(active.quest.questBattleId)>=0),layout=active.quest.questBattleId===5096043?[5,5,5,5]:active.quest.questBattleId===5096042?[4,4]:area21?[5]:secondArea?[4]:[4,4],bodyCount=layout.reduce(function(sum,v){return sum+v;},0),waveCount=layout.length,turnLimit=area21?10:99;
      var f=active.rewardPlan.nanoha1096First,n=active.native,w=p.totalWave,k=p.killNum,l=p.playerList.length-dead;
      var priorBodies=layout.slice(0,Math.max(0,w-1)).reduce(function(sum,v){return sum+v;},0),reachable=priorBodies+(w?layout[w-1]:0);
      if(f.policy!==(active.quest.questBattleId===5096042?'master-medals-only-v1':'local-one-completion-gift-v1')||active.quest.eventId!==1096||n.scenario.limitTurn!==turnLimit||n.waveList.length!==waveCount||n.waveList.some(function(wv,i){return wv.enemyList.length!==layout[i];})||f.size!==bodyCount||p.continueNum!==0||p.totalTurn>turnLimit||k>bodyCount||!w&&(k||total)||k<priorBodies||k>reachable)throw Error('nanoha1096_invalid_span');
      // A prior wave can only be left after its four bodies were eliminated.
      // The last reported wave needs per-instance, per-run HP; replay cannot turn
      // an aggregate kill counter, a borrowed enemy key or a duplicate into credit.
      var env=p.enemyList,seen={},actual=0;if(!secondArea&&p.result==='FAILED'&&w&&env===undefined)throw Error('nanoha1096_missing_failure_ledger');if(env!==undefined){if(!Array.isArray(env))throw Error('nanoha1096_missing_enemy_state');
      env.forEach(function(e){var found=null,wi=-1;if(!e||typeof e.enemyKey!=='string'||seen[e.enemyKey])throw Error('nanoha1096_duplicate_or_missing_enemy');
        n.waveList.forEach(function(wv,ix){wv.enemyList.forEach(function(v){if(v.enemyKey===e.enemyKey){found=v;wi=ix;}});});
        if(!found||wi>=w||!growth.integer(e.hpRemain)||e.hpRemain<0||e.hpRemain>found.hpStart||wi<w-1&&e.hpRemain!==0)throw Error('nanoha1096_foreign_or_invalid_enemy');seen[e.enemyKey]=e;
      });
      n.waveList.forEach(function(wv,wi){if(wi>=w)return;wv.enemyList.forEach(function(enemy){if(wi<w-1){actual++;return;}var e=seen[enemy.enemyKey];if(!e)throw Error('nanoha1096_incomplete_current_wave');if(e.hpRemain===0)actual++;});});
      if(k!==actual)throw Error('nanoha1096_inconsistent_deaths');} // Original callbacks also carry only killNum and waves. These eight ordinary, non-reviving bodies bound the native aggregate; never derive kills from SUCCESSFUL.
      if(p.result==='SUCCESSFUL'){if(p.failedType!=null&&p.failedType!=='NONE'||!w||!p.totalTurn||!l||!(w===waveCount&&k===bodyCount)&&p.totalTurn!==turnLimit)throw Error('nanoha1096_incomplete_clear');}
      else if(['RETIRE','GAMEOVER'].indexOf(p.failedType)<0||p.failedType==='GAMEOVER'&&l||k===bodyCount&&l>0)throw Error('nanoha1096_invalid_failure');
      summary.enemyNum=k;if(secondArea){
        // This objective reads native per-wave totalDamage, including failures.
        // Deaths, victory and HP are not a damage ledger. Cap progress at the
        // master target, not damage per enemy or the largest single attack.
        if(!w&&total||w&&k===4&&total===0)throw Error('nanoha1096_empty_damage');
        summary.nanoha1096Damage=total;
      }else if(area21)summary.nanoha1096Area21Kills=k;else summary.nanoha1096Kills=k;
    }

    if(rebelTurn&&victory.objective){
      // Use validated native result totals; failed attempts also contribute per
      // the original event notice. No transfer to a point, unlock or grant here.
      var metric=victory.objective[0],target=victory.objective[1];
      if(['ENEMY_COUNT','TOTAL_DAMAGE'].indexOf(metric)<0||!growth.integer(target)||target<=0)throw Error('rebel1065_result_objective');
      summary.rebel1065Objective={sectionId:victory.sectionId,kind:metric,target:target,contribution:metric==='ENEMY_COUNT'?p.killNum:total};
    }
    return summary;
  }
  function mission(code,p,active){
    if(code==='NONE')return null;
    if(code==='CLEAR')return p.result==='SUCCESSFUL';
    var waves=/^WAVE_(\d+)$/.exec(code);
    if(waves)return p.totalWave<=Number(waves[1]);
    // Original ONLY_MEMBER_COUNT description is "at most N members", not
    // exactly N. Count the frozen party, never mutable result hints.
    var count=/^ONLY_MEMBER_COUNT_(\d+)$/.exec(code);
    if(count)return active.native.playerList.length<=Number(count[1]);
    // Native deadNum belongs to this attempt. Earlier paid continues prove
    // a prior defeat, but do not reveal an exact lost death count.
    if(code==='NOT_DEAD')return p.deadNum===0&&nativeContinue.count(active)===0;
    if(code==='NOT_CONTINUE')return nativeContinue.count(active)===0;
    // Use the frozen, server-built owned party, never client-supplied charId.
    // Indexed character-story results confirm own-party presence/absence.
    var member=/^MEMBER_CHARA_(\d+)$/.exec(code);
    if(member)return active.native.playerList.some(function(player){return player.helper!==true&&player.charId===Number(member[1]);});
    var turns=/^ACTION_(\d+)$/.exec(code);if(turns)return p.totalTurn<=Number(turns[1]);
    var connects=/^COUNT_CONNECT_(\d+)$/.exec(code);
    if(connects)return number(p.connectNum===undefined?0:p.connectNum,'connectNum')>=Number(connects[1]);
    var magias=/^COUNT_MAGIA_(\d+)$/.exec(code);
    if(magias)return number(p.magiaNum===undefined?0:p.magiaNum,'magiaNum')>=Number(magias[1]);
    // Native QbCamp::getRateHp returns integer percent of the whole party's
    // current HP / maximum HP, not an average of per-character percentages.
    // Use the native aggregate: temporary max-HP effects belong to that engine.
    var hp=/^HP_(\d+)$/.exec(code);
    if(hp){
      var threshold=Number(hp[1]),rate=number(p.rateHp,'rateHp');
      if(threshold<1||threshold>100)throw Error('invalid_hp_mission_threshold');
      if(rate>100)throw Error('invalid_result_rateHp');
      return rate>=threshold;
    }
    throw Error('mission_rule_not_implemented_'+code);
  }
  function sectionPieceId(owner,grant,slot){
    var input=owner+'|section-reward|'+grant+'|'+slot,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function reward(s,c,code,stamp,changed,sectionGrant,verifiedSectionGrant){
    var doppel=/^DOPPEL_(\d+)$/.exec(code);
    if(doppel){
      // Only the server-frozen section rule grants this one-time ability.
      // A supplied drop code or client result cannot mint an owned unlock.
      var grant=/^section:(\d+)$/.exec(sectionGrant||''),id=Number(doppel[1]),trials=c.battle&&c.battle.doppelTrials,
        trial=grant&&trials&&trials.bySectionId[grant[1]];
      if(!trial||trials.policy!=='indexed-doppel-trial-v1'||trial.sectionId!==Number(grant[1])||trial.doppelId!==id)throw Error('invalid_doppel_section_reward');
      var section=master(c,'section',trial.sectionId),definition=master(c,'doppel',id),owned=one(s.userCharaList,'charaId',trial.charaId);
      if(owned.userId!==s.gameUser.userId||section.questType!=='CHARA'||section.genericIndex!==4||section.genericId!==trial.charaId||section.clearRewardCode!==code||!section.clearReward||
          section.clearReward.presentType!=='DOPPEL'||section.clearReward.genericId!==id||section.clearReward.quantity!==1||definition.id!==id)
        throw Error('invalid_doppel_reward_master');
      s.userDoppelList=s.userDoppelList||[];
      var matches=s.userDoppelList.filter(function(x){return x.doppelId===id;});
      if(matches.length>1||(matches.length&&matches[0].userId!==s.gameUser.userId))throw Error('invalid_doppel_reward_owner');
      if(!matches.length){var unlocked={userId:s.gameUser.userId,doppelId:id,createdAt:stamp};s.userDoppelList.push(unlocked);changed.userDoppelList[String(id)]=unlocked;}
      return;
    }
    var piece=/^(MAXPIECE|PIECE)_(\d+)_(\d+)$/.exec(code);
    if(piece){
      // This path grants an immutable section reward, not a client-picked draw.
      if(!sectionGrant||Number(piece[3])!==1)throw Error('unsupported_section_piece_reward');
      var maxed=piece[1]==='MAXPIECE',sectionId=Number(sectionGrant.split(':')[1]);
      var puellaSection=c.puellaHistoria&&c.puellaHistoria.chapters.some(function(ch){return ch.chapterId>=35&&ch.chapterId<=40&&ch.sectionIds.indexOf(sectionId)>=0;});
      // Only completeSection can supply these tokens for the matching frozen section promise.
      var promised1661=verifiedSectionGrant===verified1142Max&&sectionGrant==='section:514220'&&code==='MAXPIECE_1661_1';
      var promisedTower=verifiedSectionGrant===verifiedTowerMax&&(sectionGrant==='section:512020'&&code==='MAXPIECE_1577_1'||sectionGrant==='section:513001'&&code==='MAXPIECE_1614_1'||sectionGrant==='section:508210'&&code==='MAXPIECE_1446_1'||
        sectionGrant==='section:508710'&&code==='MAXPIECE_1461_1'||
        sectionGrant==='section:511720'&&code==='MAXPIECE_1439_1'||sectionGrant==='section:512720'&&code==='MAXPIECE_1531_1'||sectionGrant==='section:513410'&&code==='MAXPIECE_1625_1'||
        sectionGrant==='section:513420'&&code==='MAXPIECE_1626_1'||sectionGrant==='section:513520'&&code==='MAXPIECE_1631_1'||
        sectionGrant==='section:513720'&&code==='MAXPIECE_1641_1');
      if(maxed&&!promisedTower&&!promised1661&&(((!c.dailyTower||c.dailyTower.sectionIds.indexOf(sectionId)<0)&&!puellaSection)||master(c,'section',sectionId).clearRewardCode!==code))throw Error('invalid_maxpiece_section_reward');
      var pieceId=Number(piece[2]),definition=master(c,'piece',pieceId),level=maxed?growth.pieceMaxLevel(definition.rank,4):1,lb=maxed?4:0,stats=growth.pieceStats(definition,level,lb),
        id=sectionPieceId(s.gameUser.userId,sectionGrant+'|'+code,0);
      if((s.userPieceList||[]).concat(s.userPieceArchiveList||[]).some(function(p){return p.id===id;}))throw Error('duplicate_section_piece_id');
      var ownedPiece={id:id,userId:s.gameUser.userId,pieceId:pieceId,level:level,experience:0,lbCount:lb,
        attack:stats.attack,defense:stats.defense,hp:stats.hp,protect:false,archive:0,createdAt:stamp};
      s.userPieceList=s.userPieceList||[];s.userPieceList.push(ownedPiece);changed.userPieceList[id]=ownedPiece;return;
    }
    var gem=/^GEM_(\d+)_(\d+)$/.exec(code);
    if(gem){
      var gemChara=one(s.userCharaList,'charaId',Number(gem[1])),quantity=Number(gem[2]);
      if(quantity<=0)throw Error('invalid_chara_gem_reward');
      master(c,'chara',gemChara.charaId);
      gemChara.lbItemNum=add(gemChara.lbItemNum,quantity,'chara_gems');
      changed.userCharaList[String(gemChara.charaId)]=gemChara;return;
    }
    var costume=/^LIVE2D_(\d+)_([0-9]+)$/.exec(code);
    if(costume){
      var charaId=Number(costume[1]),live2dId=costume[2],costumeKey=charaId+':'+live2dId;
      master(c,'live2d',costumeKey);s.userLive2dList=s.userLive2dList||[];
      var matches=s.userLive2dList.filter(function(x){return x.charaId===charaId&&x.live2dId===live2dId;});
      if(matches.length>1)throw Error('duplicate_reward_costume');
      if(!matches.length){var owned={userId:s.gameUser.userId,charaId:charaId,live2dId:live2dId,createdAt:stamp};s.userLive2dList.push(owned);changed.userLive2dList[costumeKey]=owned;}
      return;
    }
    var m=/^(ITEM|GIFT)_(.+)_(\d+)$/.exec(code),r=/^RICHE_(\d+)$/.exec(code);
    if(r){s.gameUser.riche=add(s.gameUser.riche,Number(r[1]),'riche');return;}
    if(!m||Number(m[3])<=0)throw Error('reward_code_not_implemented_'+code);
    var table=m[1]==='ITEM'?'item':'gift',listName=table==='item'?'userItemList':'userGiftList',key=table+'Id',id=table==='gift'?Number(m[2]):m[2];
    master(c,table,id);if(!Array.isArray(s[listName]))s[listName]=[];
    var rows=s[listName].filter(function(row){return row[key]===id;});
    if(rows.length>1)throw Error('duplicate_reward_inventory');
    var row=rows[0];if(!row){row={userId:s.gameUser.userId,quantity:0,total:0,createdAt:stamp};row[key]=id;if(table==='item')row.environmentId='COMMON';s[listName].push(row);}
    row.quantity=add(row.quantity,Number(m[3]),'reward_quantity');changed[listName][String(id)]=row;
  }
  function codes(text){return text?String(text).split(',').filter(function(x){return !!x;}):[];}
  // Extra event currency is a separate master lottery, not an enemy chest.
  // Its index is the quantity; weights are per mille, not observed frequencies.
  // Freeze it at admission so native/get and settlement retries cannot reroll.
  function additionalDrops(catalog,quest,rule,random){
    var extra=rule.additionalDrop;
    if(!extra)return [];
    if(extra.policy!=='master-count-lottery-v1'||extra.itemId!==quest.addDropItemId||
        quest.addDropNum!==1||!Array.isArray(quest.addDropLotMap)||
        typeof quest.addDropLotArr!=='string')throw Error('invalid_additional_drop_rule');
    master(catalog,'item',extra.itemId);
    var weights=quest.addDropLotMap,raw=quest.addDropLotArr.split(','),total=0;
    if(raw.length!==weights.length||weights.length<1||weights.length>101)throw Error('invalid_additional_drop_table');
    weights.forEach(function(weight,i){
      total=add(total,weight,'additional_drop_weight');
      if(!/^\d+$/.test(raw[i])||Number(raw[i])!==weight)throw Error('additional_drop_master_mismatch');
    });
    if(total!==1000)throw Error('invalid_additional_drop_total');
    var draw=random();if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var point=draw*total,quantity=-1;
    weights.some(function(weight,i){point-=weight;if(point<0){quantity=i;return true;}return false;});
    if(quantity<0)throw Error('additional_drop_selection_failed');
    return quantity===0?[]:['ITEM_'+extra.itemId+'_'+quantity];
  }
  // The save editor can reopen a story battle without erasing its original win.
  // Keep the first-play encounter/AP; disburse a previously recorded award only once.
  // Bind this at admission, never reinterpret a pending pre-upgrade reward promise.
  function storyAwardHistory(state,catalog,quest,scenario,sectionRule){
    if(!scenario||(scenario.questType!=='MAIN'&&scenario.questType!=='SUB')||
        quest.eventId!=null||['NORMAL','HARD'].indexOf(quest.questBattleType)<0)return null;
    var def=catalog.tables.section&&catalog.tables.section[String(quest.sectionId)];
    if(!def||def.questType!==scenario.questType||def.eventId!=null)return null;
    var owner=state.gameUser.userId;
    function stamp(rows,k,id,field){
      var row=null;
      for(var i=0;rows&&i<rows.length;i++)if(rows[i][k]===id){if(row)return null;row=rows[i];}
      if(!row||row.userId!==owner||row.cleared!==false||typeof row[field]!=='string')return null;
      var str=row[field];
      if(!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(str))return null;
      var t=Date.parse(str.replace(/\//g,'-').replace(' ','T')+'Z');
      return isFinite(t)&&time(t)===str?str:null;
    }
    var qa=stamp(state.userQuestBattleList,'questBattleId',quest.questBattleId,'firstClearedAt'),
        sa=sectionRule&&stamp(state.userSectionList,'sectionId',quest.sectionId,'clearedAt'),
        cid=sectionRule&&sectionRule.completedChapter&&sectionRule.completedChapter.chapterId,
        ca=cid&&cid===def.genericId&&stamp(state.userChapterList,'chapterId',cid,'clearedAt');
    return qa||sa||ca?{user:owner,quest:quest.questBattleId,section:quest.sectionId,
      firstAt:qa||null,sectionAt:sa||null,chapterAt:ca||null}:null;
  }
  // M15 freezes the first-clear box in enemy order, rather than appending an
  // invisible extra reward after native combat. Old M8-M14 saves remain readable.
  function plannedDrops(active,progress){
    var plan=active.rewardPlan;
    if(!plan||!Array.isArray(plan.dropRewards))throw Error('missing_drop_plan');
    var out=clone(plan.dropRewards);
    if(plan.formatVersion===3){
      if(plan.firstClear!==(progress.cleared!==true)||!Array.isArray(plan.masterFirstRewards)||
          canonical(plan.masterFirstRewards)!==canonical(plan.firstClear?codes(active.quest.firstClearRewardCodes):[]))
        throw Error('first_clear_plan_state_changed');
      if(!(plan.storyAwardHistory&&plan.storyAwardHistory.firstAt))out=out.concat(plan.masterFirstRewards);
    }else if(plan.formatVersion===2){
      if(plan.firstClear!==(progress.cleared!==true))throw Error('first_clear_plan_state_changed');
    }else if(plan.formatVersion===1){
      if(progress.cleared!==true&&!(plan.storyAwardHistory&&plan.storyAwardHistory.firstAt))out=out.concat(codes(active.quest.firstClearRewardCodes));
    }else throw Error('missing_frozen_reward_plan');
    // Fixed first award, not an enemy drop or an additional RNG draw.
    // An already-paid legacy plan has no marker and remains byte-compatible.
    if(plan.tower1007FirstGem===true&&plan.formatVersion===1&&active.quest.questBattleId===1901007001&&
       active.quest.sectionId===19010071&&active.quest.eventId===1007&&progress.cleared!==true)
      out.push('ITEM_COMPOSE_ITEM_ALL_P_1');
    return out;
  }
  // The native DROPADD marker is explanatory, not a second inventory grant.
  // Its amount belongs to the party frozen before combat, including helpers.
  function displayDrops(active,progress){
    var out=plannedDrops(active,progress),extra=active.rewardPlan.additionalDrop;
    if(extra&&extra.equipmentBonus){
      var bonus=extra.equipmentBonus;
      if(bonus.policy!=='original-event-memoria-dropadd-v1'||number(bonus.quantity,'event_bonus')<1||
          !extra.itemId||out[0]!=='ITEM_'+extra.itemId+'_'+add(bonus.baseQuantity,bonus.quantity,'event_drop'))throw Error('invalid_frozen_event_bonus');
      out.splice(1,0,'EVENTEFFECT_DROPADD_'+extra.itemId+'_'+bonus.quantity);
    }
    var key=active.rewardPlan.dailyTowerKeyEarning;
    if(key&&key.bonusQuantity){
      if(!((key.policy==='seaside1216-reference-dual-currency-v1'&&key.eventId===1216&&key.itemId==='EVENT_DAILYTOWER_1216_KEY')||
          (key.policy==='aquarium1107-original-ticket-v1'&&key.eventId===1107&&key.itemId==='EVENT_DAILYTOWER_1107_KEY')||
          (key.policy==='summer2021-original-ticket-v1'&&(key.eventId===1135||key.eventId===1136||key.eventId===1137)&&key.itemId==='EVENT_DAILYTOWER_'+key.eventId+'_KEY')||
          (key.policy==='winter-daily-original-tickets-v1'&&(key.eventId===1120||key.eventId===1121)&&key.itemId==='EVENT_DAILYTOWER_'+key.eventId+'_KEY')||
          (key.policy==='daily-tower-rerun-tickets-v1'&&(key.eventId===1081||key.eventId===1117||key.eventId===1124||key.eventId===1127)&&key.itemId==='EVENT_DAILYTOWER_'+key.eventId+'_KEY')||
          (key.policy==='sakura1054-original-entry-v1'&&key.eventId===1054&&key.itemId==='EVENT_DAILYTOWER_1054_KEY')||
          (key.policy==='daily-tower1040-source-bound-ticket-v1'&&key.eventId===1040&&key.itemId==='EVENT_DAILYTOWER_1040_KEY'))||
          key.quantity!==add(key.baseQuantity,key.bonusQuantity,'daily_key_bonus')||out.indexOf('ITEM_'+key.itemId+'_'+key.quantity)<0)throw Error('invalid_frozen_daily_key_bonus');
      out.push('EVENTEFFECT_DROPADD_'+key.itemId+'_'+key.bonusQuantity);
    }
    return out;
  }
  function equipmentDropBonus(catalog,built,plan){
    var tower=catalog.dailyTower,q=built.quest,extra=plan.additionalDrop;
    var branch=catalog.eventBranchEvents&&catalog.eventBranchEvents[q.eventId];
    if(branch&&branch.localEntryBinding&&branch.localEntryBinding.policy==='source-topology-local-technical-ids-v1'&&
        branch.event.eventType==='BRANCH'&&branch.points[q.questBattleId]&&branch.equipmentBonuses){
      tower={event:branch.event,quests:branch.points,equipmentBonuses:branch.equipmentBonuses};
    }
    if((q.questBattleId===5061011||q.questBattleId===5061021&&catalog.bell1061Second)&&catalog.bell1061First)tower={event:{eventId:1061},quests:{5061011:true,5061021:true},equipmentBonuses:catalog.bell1061First.bonuses};
    if(q.questBattleId===5072011&&q.eventId===1072&&catalog.cross1072First)tower={event:{eventId:1072},quests:{5072011:true},equipmentBonuses:catalog.cross1072First.bonuses};
    var ny=q.eventId===1082&&catalog.dailyTowerEvents&&catalog.dailyTowerEvents[1082],binding=ny&&ny.exchangeBonus;
    var nano=(q.questBattleId===5096011||q.questBattleId===5096021||([5096041,5096042,5096043].indexOf(q.questBattleId)>=0))&&q.eventId===1096&&catalog.nanoha1096Opening;
    if(nano)binding={policy:'nanoha1096-equipped-medals-v1',skills:nano.bonusSkills,itemId:q.addDropItemId};
    if(binding){
      var section=catalog.tables.section[q.sectionId];
      if(!nano&&(ny.event.eventId!==1082||!ny.quests[q.questBattleId]||!section||q.ap<=0||
        (section.parameter!=='DAILYTOWERTYPE=NORMAL'&&section.parameter!=='DAILYTOWERTYPE=CHALLENGE')))return;
      if(!nano&&binding.policy!=='newyear1082-equipped-exchange-v1'||binding.itemId!==extra.itemId||q.addDropItemId!==binding.itemId)throw Error('invalid_newyear_exchange_bonus');
    }else if(!tower||!tower.equipmentBonuses||q.eventId!==tower.event.eventId||!tower.quests[String(q.questBattleId)])return;
    var quantity=0;
    (built.eventBonusPlayers||built.native.playerList).forEach(function(player){(player.memoriaList||[]).forEach(function(id){
      if(binding){
        var row=binding.skills[id];if(!row)return;
        var equipped=master(catalog,'piece',row.pieceId);
        if(!nano&&row.skillId!==id||(equipped.skillId!==id&&equipped.skillId2!==id))throw Error('invalid_newyear_equipped_skill');
        quantity=add(quantity,number(row.quantity,'event_bonus'),'event_bonus');return;
      }
      var bonus=tower.equipmentBonuses[String(id)];if(!bonus)return;
      var piece=master(catalog,'piece',bonus.pieceId),skill=piece.skillId===id?piece.pieceSkill:(piece.skillId2===id?piece.pieceSkill2:null),art=skill&&skill.eventArt1;
      if((q.questBattleId===5061011||q.questBattleId===5061021&&catalog.bell1061Second)&&catalog.bell1061First){var es=catalog.bell1061First.pieces[bonus.pieceId];skill=es&&(piece.skillId===id?es.pieceSkill:piece.skillId2===id?es.pieceSkill2:null);art=skill&&skill.eventArt1;}
      if(q.questBattleId===5072011&&q.eventId===1072&&catalog.cross1072First){var xs=catalog.cross1072First.pieces[bonus.pieceId];skill=xs&&(piece.skillId===id?xs.pieceSkill:piece.skillId2===id?xs.pieceSkill2:null);art=skill&&skill.eventArt1;}
      // Same skill IDs also exist outside the 2021 event. The original four
      // event arts are an edition-local overlay, not mutations of global pieces.
      if(q.eventId===1134&&bonus.tart1134Skill){
        if(!skill||skill.id!==id||bonus.tart1134Skill.eventArtId1!==bonus.artId)throw Error('tart1134_equipment_skill');
        skill=bonus.tart1134Skill;art=skill.eventArt1;
      }
      if(!art||skill.eventId!==q.eventId||bonus.eventId!==q.eventId||bonus.itemId!==extra.itemId||
          art.artId!==bonus.artId||art.effectCode!=='DROPADD'||art.genericValue!==extra.itemId||
          art.effectValue!==bonus.effectValue||bonus.effectValue!==number(bonus.quantity,'event_bonus')*1000)throw Error('invalid_event_bonus_master');
      quantity=add(quantity,bonus.quantity,'event_bonus');
    });});
    if(!quantity)return;
    var prefix='ITEM_'+extra.itemId+'_',base=plan.dropRewards.length?Number(plan.dropRewards[0].slice(prefix.length)):0;
    if(plan.dropRewards.length>1||(plan.dropRewards.length&&plan.dropRewards[0]!==prefix+base))throw Error('invalid_event_additional_drop');
    plan.dropRewards=[prefix+add(base,quantity,'event_drop')];
    extra.equipmentBonus={policy:'original-event-memoria-dropadd-v1',quantity:quantity,baseQuantity:base};
  }
  function observedTutorialDrops(state,catalog,built,rule,plan,rates,random){
    var questId=rule.questBattleId===undefined?1011011:rule.questBattleId;
    var enemyCount=rule.enemyCount===undefined?8:rule.enemyCount;
    var tutorial=rule.policy==='observed-tutorial-slots-v1'&&built.native.battleType==='TUTORIAL';
    var normal=rule.policy==='observed-first-clear-slots-v1'&&rule.battleType==='NO_CONTINUE'&&built.native.battleType==='NO_CONTINUE';
    var mature=rule.policy==='full-unlock-mature-first-slots-v1'&&rule.sourcePolicy==='observed-tutorial-slots-v1'&&
      built.admissionPhase==='full-unlock-mature-first-v1'&&built.repeat===false&&built.native.battleType==='NO_CONTINUE'&&
      profiles.fullAccess(state,catalog)&&state.user.tutorialId==='TU997';
    if((!tutorial&&!normal&&!mature)||built.quest.questBattleId!==questId||!growth.integer(enemyCount)||enemyCount<1)
      throw Error('unsupported_observed_drop_policy');
    var progress=one(state.userQuestBattleList,'questBattleId',built.quest.questBattleId),first=progress.cleared!==true;
    var firstCodes=codes(built.quest.firstClearRewardCodes),anchor=rule.firstClearBox;
    if(!anchor||!growth.integer(anchor.wave)||anchor.wave<0||anchor.wave>=built.native.waveList.length||!growth.integer(anchor.pos)||anchor.pos<1||anchor.pos>9||firstCodes.length!==1||!/^BOX_(BRONZE|SILVER|GOLD)$/.test(anchor.box))throw Error('invalid_first_clear_box');
    var pool=rule.outcomes;
    if(!Array.isArray(pool)||!pool.length)throw Error('missing_observed_outcomes');
    var draw=random();if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var selected=pool[Math.floor(draw*pool.length)],slots=[],found=0;
    if(selected && selected.waveList){
      if(!Array.isArray(selected.waveList)||selected.waveList.length!==built.native.waveList.length)throw Error('observed_encounter_shape_mismatch');
      built.native.waveList=clone(selected.waveList);
      built.native.waveList.forEach(function(w,wi){
        if(w.storyId&&(built.quest.questStoryList||[]).indexOf(w.storyId)<0)throw Error('observed_encounter_story_mismatch');
        var positions={};w.enemyList.forEach(function(e,ei){
          if(!growth.integer(e.pos)||e.pos<1||e.pos>9||positions[e.pos]||!Array.isArray(e.memoriaList)||e.memoriaList.length)throw Error('observed_encounter_enemy_mismatch');
          positions[e.pos]=true;e.enemyKey=built.record.id+'-w'+wi+'-e'+ei;
        });
      });
    }
    built.native.waveList.forEach(function(wave,wi){wave.enemyList.forEach(function(enemy){
      delete enemy.dropItemType;
      if(wi===anchor.wave&&enemy.pos===anchor.pos){found++;slots.push({enemy:enemy,first:true});}
      else slots.push({enemy:enemy,first:false});
    });});
    if(found!==1||slots.length!==enemyCount||!selected||!Array.isArray(selected.currencySlots)||selected.currencySlots.length!==enemyCount-1)throw Error('observed_drop_shape_mismatch');
    var amount=Math.floor(number(rule.currencyBase,'observed_currency_base')*rates.CC_MAIN/1000),index=0;
    if(amount<=0)throw Error('invalid_observed_currency');
    slots.forEach(function(slot){
      if(slot.first){if(first&&!(plan.storyAwardHistory&&plan.storyAwardHistory.firstAt)){slot.enemy.dropItemType=anchor.box;plan.dropRewards.push(firstCodes[0]);}}
      else{
        var drops=selected.currencySlots[index++];if(typeof drops!=='boolean')throw Error('invalid_observed_slot');
        if(drops){slot.enemy.dropItemType='BOX_BRONZE';plan.dropRewards.push('RICHE_'+amount);}
      }
    });
    plan.formatVersion=2;plan.firstClear=first;
    plan.dropPolicy={id:rule.policy,sourceRow:selected.sourceRow,originalProbabilitiesVerified:false};
  }
  // Local playability rates, not inferred official odds. Quest drop masters win;
  // otherwise use original non-first-clear enemy/material joins. Only missing
  // associations use the previously accepted authored material fallback.
  var LOCAL_MATERIAL_FAMILIES={"AI|RUMOR|BIG":[505],"BABYSITTER|WITCH|BIG":[556],"BABYSITTER|WITCH|SMALL":[307],"BEAR|RUMOR|BIG":[509],"BEAR|RUMOR|SMALL":[408],"CHELATE|RUMOR|BIG":[507],"CHELATE|RUMOR|SMALL":[407],"CHOCOLATE|WITCH|SMALL":[303],"EAR|WITCH|BIG":[552],"EAR|WITCH|SMALL":[303],"HAPPY|WITCH|SMALL":[301],"HORSE|RUMOR|BIG":[503],"HORSE|RUMOR|SMALL":[403],"IKIGAMI|WITCH|BIG":[557],"IKIGAMI|WITCH|SMALL":[308],"MAIL|RUMOR|SMALL":[405],"MEMORY|RUMOR|BIG":[506],"MEMORY|RUMOR|SMALL":[406],"MIRROR|WITCH|SMALL":[302],"MISERY|RUMOR|BIG":[504],"MISERY|RUMOR|SMALL":[404],"PENDULUM|WITCH|BIG":[555],"PENDULUM|WITCH|SMALL":[306],"ROOFTOP|WITCH|BIG":[554],"ROOFTOP|WITCH|SMALL":[305,402,406],"RUBBER|WITCH|BIG":[558],"RUBBER|WITCH|SMALL":[309],"SANDBOX|WITCH|BIG":[501],"SANDBOX|WITCH|SMALL":[401],"SHEEP|WITCH|BIG":[553],"SHEEP|WITCH|SMALL":[303,304],"SPEAKER|RUMOR|BIG":[508],"STAIRS|RUMOR|BIG":[502],"STAIRS|RUMOR|SMALL":[402],"WANDERING|WITCH|BIG":[559],"WANDERING|WITCH|SMALL":[310]};
  var LOCAL_ORDINARY=[301,302,303,304,305,306,307,308,309,310,401,402,403,404,405,406,407,408];
  var LOCAL_BOSS=[501,502,503,504,505,506,507,508,509,552,553,554,555,556,557,558,559];
  function localMaterialId(catalog,code){
    var match=typeof code==='string'&&/^GIFT_(\d+)_\d+$/.exec(code),id=match&&Number(match[1]);
    return id&&catalog.tables.gift[String(id)]?id:null;
  }
  function localMaterialPool(catalog,quest,enemy,legacy){
    if(!(enemy.hp>0))return null;
    if(legacy){
      // Existing reconstructed battles already offered both groups on every
      // live enemy. Narrow each group's source pool, never remove its eligibility.
      var small={hp:enemy.hp,genericValue:enemy.genericValue,enemyKindType:enemy.enemyKindType,enemySizeType:'SMALL'},
        big={hp:enemy.hp,genericValue:enemy.genericValue,enemyKindType:enemy.enemyKindType,enemySizeType:'BIG'},
        ordinary=localMaterialPool(catalog,quest,small,false),boss=localMaterialPool(catalog,quest,big,false);
      return {ids:ordinary.ids,bossIds:boss.ids,rewards:ordinary.rewards,bossRewards:boss.rewards,group:'mixed',source:ordinary.source+'/'+boss.source};
    }
    var group=enemy.enemySizeType==='BIG'?'boss':enemy.enemySizeType==='SMALL'?'ordinary':null;
    var declared=[],rewards={};
    Object.keys(quest).forEach(function(key){
      var item=quest[key];if(!/^dropItem\d+$/.test(key)||!item||typeof item!=='object')return;
      Object.keys(item).forEach(function(field){if(!/^rewardCode\d+$/.test(field))return;
        var id=localMaterialId(catalog,item[field]);if(id){if(declared.indexOf(id)<0)declared.push(id);var codes=rewards[id]||(rewards[id]=[]);if(codes.indexOf(item[field])<0)codes.push(item[field]);}
      });
    });
    // A declared orb/book is a real drop too. Human enemies need no invented
    // species/size to use that quest master. The numeric rate stays local.
    if(declared.length){
      if(!group)group=enemy.bossType===2?'boss':'ordinary';
      var allowed=group==='boss'?LOCAL_BOSS:LOCAL_ORDINARY;
      var ids=declared.filter(function(id){return master(catalog,'gift',id).type!==2||allowed.indexOf(id)>=0;});
      // Size is only a local rate classifier, never grounds to discard a
      // master-declared drop or replace it with an unrelated material family.
      if(!ids.length)ids=declared;
      return {ids:ids.sort(function(a,b){return a-b;}),group:group,source:'quest-drop-master',rewards:rewards};
    }
    if(!group)return null;
    var allowed=group==='boss'?LOCAL_BOSS:LOCAL_ORDINARY,ids=[];
    var source='quest-drop-master';
    if(!ids.length){source='original-enemy-association';ids=(LOCAL_MATERIAL_FAMILIES[[enemy.genericValue,enemy.enemyKindType,enemy.enemySizeType].join('|')]||[]).filter(function(id){return allowed.indexOf(id)>=0;});}
    if(!ids.length){source='authored-fallback';ids=allowed.slice();}
    ids.sort(function(a,b){return a-b;});
    ids.forEach(function(id){var gift=master(catalog,'gift',id);if(gift.id!==id||gift.type!==2)throw Error('invalid_local_material_'+id);});
    return {ids:ids,group:group,source:source};
  }
  function localMaterialChoice(catalog,enemy,slot,pool,draw,plan){
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var policy=plan.materialDropPolicy;
    if(!policy)policy=plan.materialDropPolicy={id:'source-associated-local-materials-v5',ordinaryRate:0.5,bossRate:0.3,originalProbabilitiesVerified:false,eligibleSlots:0,pools:{}};
    policy.eligibleSlots++;policy.pools[pool.source]=(policy.pools[pool.source]||0)+1;
    var ids=pool.ids,rewards=pool.rewards,rate=pool.group==='boss'?0.3:0.5,point=draw,box=pool.group==='boss'?'BOX_GOLD':'BOX_SILVER';
    if(pool.group==='mixed'){
      // Preserve the established reconstructed two-group denominator.
      if(draw>=0.5&&draw<0.8){ids=pool.bossIds;rewards=pool.bossRewards;rate=0.3;point=draw-0.5;box='BOX_GOLD';}
      else ids=pool.ids;
    }
    if(point<rate){
      var total=0;ids.forEach(function(id){total+=id<400?4:id<500?2:1;});
      var pick=point/rate*total,selected=ids[ids.length-1];
      ids.some(function(id){pick-=id<400?4:id<500?2:1;if(pick<0){selected=id;return true;}return false;});
      master(catalog,'gift',selected);
      var options=rewards&&rewards[selected],weight=selected<400?4:selected<500?2:1,code='GIFT_'+selected+'_1';
      if(options&&options.length){var fraction=Math.max(0,Math.min(0.999999999999,(pick+weight)/weight));code=options[Math.floor(fraction*options.length)];}
      return {reward:code,box:box};
    }
    // The new roll replaces an observed material, rather than passing through a
    // second old material lottery. Currency/null retain their original outcome.
    return localMaterialId(catalog,slot.reward)?{reward:null,box:null}:slot;
  }
  function localMissingMain(built,definition,rule){
    return built.native.scenario.questType==='MAIN'&&!definition.victoryRule&&!rule.policy&&
      rule.questBattleId===built.quest.questBattleId&&Array.isArray(rule.enemyDrops)&&
      rule.enemyDrops.every(function(choices){return choices.length===1&&choices[0].weight===1&&
        (choices[0].reward===null||/^RICHE_/.test(choices[0].reward));});
  }
  function localObservedMaterials(built,rule){
    return ['MAIN','SUB','CHARA','COSTUME','DAILYTOWER'].indexOf(built.native.scenario.questType)>=0&&
      ['observed-first-clear-rewards-v2','observed-repeat-rewards-v1','master-first-observed-same-quest-v1','master-first-observed-main-hard-v1','scene0-observed-rewards-v1','daily-tower-observed-rewards-v1'].indexOf(rule.policy)>=0;
  }
  // Keep the source encounter selection and declared currency base. Locally
  // authored material rates below replace the unverified captured frequencies.
  // Original row337 declares these rainbow loot identities; rows86110 and
  // 186028 bind gift551 to this existing enemy's gold box. Only missing repeat
  // identities are enabled. Conditional gem weights are local, not official.
  function enhancementRainbowDrop(built,enemy,slot,plan,random){
    var q=built.quest,item=q.dropItem5,tier={4000712:2,4000713:3,4000714:4,
      4000722:2,4000731:1,4000732:2,4000741:1,4000743:3,4000751:1,
      4000762:2,4000763:3}[q.questBattleId];
    // These first-clear captures already contain the same rainbow enemy/CC
    // slot and declared master table. Reuse its existing local branch only;
    // repeat pools, encounters and their nonzero rates are unchanged.
    if(!built.repeat&&!tier)tier={4000711:1,4000721:1,4000723:3,4000724:4,
      4000742:2,4000744:4,4000752:2,4000764:4}[q.questBattleId];
    var choices=tier===1?2:3,dropId=400006+tier;
    if(!tier||q.sectionId!==Math.floor(q.questBattleId/10)||q.sectionIndex!==tier||
        q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||
        built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q.dropItemId5!==dropId||!item||item.dropItemId!==dropId||Object.keys(item).length!==choices+1||
        item.rewardCode1!=='GIFT_551_1'||item.rewardCode2!=='RICHE_'+(tier===1?10000:tier===2?25000:50000)||
        item.rewardCode3!==(tier===1?undefined:'RICHE_10000')||
        enemy.cardId!==71015||enemy.charId!==7101||enemy.genericValue!=='HAPPY'||
        enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||
        slot.box!=='BOX_BRONZE'||(slot.reward!==item.rewardCode2&&slot.reward!==item.rewardCode3))return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    plan.enhancementDeclaredDrop={policy:q.questBattleId===4000714?
      'source-declared-fire-rainbow-v1':'source-declared-enhancement-rainbow-v1',dropItemId:dropId,
      originalProbabilitiesVerified:false,giftWeight:1,retainedCurrencyWeight:choices-1};
    return draw<1/choices?{reward:item.rewardCode1,box:'BOX_GOLD'}:slot;
  }
  // Derive the first-run preview from the same observed enemies/slots as settlement.
  // This is a read-only projection: never roll a plan or consume the player's RNG.
  function awakeningDetailPreview(catalog,row){
    var q=row.questBattle,id=row.questBattleId;
    if(!q||q.questBattleId!==id||q.sectionId<400071||q.sectionId>400076||
        q.sectionIndex<1||q.sectionIndex>4||id!==q.sectionId*10+q.sectionIndex||
        typeof row.cleared!=='boolean')return null;
    var d=catalog.battle.quests[id],rule=d&&d.rewardRules;
    if(!d||!d.native||!d.native.scenario||d.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
       !rule||rule.policy!=='observed-first-clear-rewards-v2'||!Array.isArray(rule.outcomes)||!rule.outcomes.length)return null;
    var info={policy:'awakening-detail-v1',questBattleId:id,cleared:row.cleared};
    if(row.cleared)return info;
    var icons={},built={quest:q,native:d.native,repeat:false};
    function add(code){
      if(code===null)return true;
      var m=typeof code==='string'&&/^(RICHE|ITEM_(COMPOSE_ITEM_[A-Z_]+)|GIFT_([0-9]+))_[1-9][0-9]*$/.exec(code);
      if(!m)return false;
      icons[m[2]?m[2].toLowerCase():m[3]?'item_gift_'+m[3]:'riche']=true;return true;
    }
    for(var r=0;r<rule.outcomes.length;r++){
      var o=rule.outcomes[r],anchor=o.firstClearBox,k=0,found=0;
      if(!anchor||!Array.isArray(o.waveList)||!Array.isArray(o.rewardSlots))return null;
      for(var w=0;w<o.waveList.length;w++) {
        var wave=o.waveList[w];if(!wave||!Array.isArray(wave.enemyList))return null;
        for(var i=0;i<wave.enemyList.length;i++){
          var enemy=wave.enemyList[i],slot=o.rewardSlots[k++];if(!slot||!enemy)return null;
          if(w===anchor.wave&&enemy.pos===anchor.pos){if(slot.reward!==q.firstClearRewardCodes)return null;found++;continue;}
          if(!add(slot.reward))return null;
          // The existing first-clear currency slot may also grant the declared rainbow orb.
          // Ask that exact eligibility rule for its alternate identity, not its probability.
          if(!add(enhancementRainbowDrop(built,enemy,slot,{},function(){return 0;}).reward))return null;
        }
      }
      if(found!==1||k!==o.rewardSlots.length)return null;
    }
    info.firstDropIcons=Object.keys(icons);return info;
  }
  // Original master row337 declares both default drops. Native row12571
  // binds the small TIMBER stone to72012's bronze box; repeat row160638
  // has the same enemy/box but only the currency branch. Preserve that
  // captured encounter and fill only this missing repeat identity. The1:1
  // conditional weights are local defaults, not an official probability.
  function enhancementTimberDefaultDrop(built,rule,enemy,slot,plan,random){
    var q=built.quest,item=q.defaultDropItem;
    if(rule.policy!=='observed-repeat-rewards-v1'||q.questBattleId!==4000732||
        q.sectionId!==400073||q.sectionIndex!==2||q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||
        built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||q.defaultDropItemId!==400003||
        !item||item.dropItemId!==400003||Object.keys(item).length!==3||
        item.rewardCode1!=='RICHE_300'||item.rewardCode2!=='ITEM_COMPOSE_ITEM_TIMBER_1'||
        enemy.cardId!==72012||enemy.charId!==7201||enemy.genericValue!=='SYMBOL'||
        enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||
        slot.box!=='BOX_BRONZE'||slot.reward!==item.rewardCode1)return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    plan.enhancementDefaultDrop={policy:'source-declared-timber-default-v1',dropItemId:400003,
      originalProbabilitiesVerified:false,itemWeight:1,retainedCurrencyWeight:1};
    return draw<0.5?{reward:item.rewardCode2,box:'BOX_BRONZE'}:slot;
  }
  // Original first-clear witnesses close these item/enemy/box identities;
  // the same quest's repeat keeps the enemy but omits this loot branch.
  // Only the named existing material slot is eligible. For4000723, bronze
  // is witnessed in first, not repeat: the silver-to-bronze branch below is
  // explicit local reconstruction. The1:5 weights are not official odds.
  function enhancementFirstWitnessGift(built,rule,enemy,slot,plan,random){
    if(rule.policy!=='observed-repeat-rewards-v1')return slot;
    var q=built.quest,r={
      4000721:{drop:400214,card:71011,from:'GIFT_122_2',box:'BOX_SILVER',to:'GIFT_222_1',targetBox:'BOX_SILVER',
        codes:['GIFT_121_2','GIFT_122_2','GIFT_123_1','GIFT_221_1','GIFT_222_1','GIFT_223_1']},
      4000723:{drop:400234,card:71011,from:'GIFT_122_1',box:'BOX_SILVER',to:'GIFT_221_1',targetBox:'BOX_BRONZE',
        codes:['GIFT_121_2','GIFT_122_1','GIFT_123_1','GIFT_221_1','GIFT_222_2','GIFT_223_2']},
      4000753:{drop:400534,card:71014,from:'GIFT_151_2',box:'BOX_BRONZE',to:'GIFT_251_1',targetBox:'BOX_BRONZE',
        codes:['GIFT_151_2','GIFT_152_1','GIFT_153_1','GIFT_251_1','GIFT_252_2','GIFT_253_2']}
    }[q.questBattleId],item=q.dropItem4;
    if(!r||q.sectionId!==Math.floor(q.questBattleId/10)||q.sectionIndex!==q.questBattleId%10||
        q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q.dropItemId4!==r.drop||!item||item.dropItemId!==r.drop||Object.keys(item).length!==7||
        !r.codes.every(function(code,i){return item['rewardCode'+(i+1)]===code;})||
        enemy.cardId!==r.card||enemy.charId!==7101||enemy.genericValue!=='HAPPY'||
        enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||slot.reward!==r.from||slot.box!==r.box)return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var selected=draw<1/6;
    (plan.enhancementGiftRepeatDrops||(plan.enhancementGiftRepeatDrops=[])).push({
      policy:'source-first-witness-enhancement-gift-v1',questBattleId:q.questBattleId,dropItemId:r.drop,
      enemyCardId:r.card,fromReward:r.from,fromBox:r.box,targetReward:r.to,targetBox:r.targetBox,
      originalProbabilitiesVerified:false,itemWeight:1,retainedWeight:5,selected:selected});
    return selected?{reward:r.to,box:r.targetBox}:slot;
  }
  // TIMBER gift master400314/400324/400334 each names six rewards.
  // Same71012 enemy: bronze131/231 in row190776, gold233 in190770,
  // gold133 in160654. Missing target-tier branches below are local
  // cross-tier reconstruction, not captured target-tier outcomes or odds.
  // Each new branch has conditional weight1/6; other draws retain the slot.
  function enhancementTimberGiftFamily(built,rule,enemy,slot,plan,random){
    if(rule.policy!=='observed-repeat-rewards-v1')return slot;
    var q=built.quest,r={
      4000731:{drop:400314,codes:['GIFT_131_2','GIFT_132_2','GIFT_133_1','GIFT_231_1','GIFT_232_1','GIFT_233_1'],
        slots:{GIFT_233_1:{box:'BOX_GOLD',targets:[{reward:'GIFT_133_1',box:'BOX_GOLD'}]}}},
      4000732:{drop:400324,codes:['GIFT_131_1','GIFT_132_2','GIFT_133_2','GIFT_231_2','GIFT_232_1','GIFT_233_3'],
        slots:{GIFT_132_2:{box:'BOX_SILVER',targets:[{reward:'GIFT_133_2',box:'BOX_GOLD'},{reward:'GIFT_233_3',box:'BOX_GOLD'}]},
          GIFT_131_1:{box:'BOX_BRONZE',targets:[{reward:'GIFT_231_2',box:'BOX_BRONZE'}]}}},
      4000733:{drop:400334,codes:['GIFT_131_2','GIFT_132_1','GIFT_133_1','GIFT_231_1','GIFT_232_2','GIFT_233_2'],
        slots:{GIFT_132_1:{box:'BOX_SILVER',targets:[{reward:'GIFT_131_2',box:'BOX_BRONZE'},{reward:'GIFT_231_1',box:'BOX_BRONZE'}]}}}
    }[q.questBattleId],item=q.dropItem4,s=r&&r.slots[slot.reward];
    if(!s||q.sectionId!==400073||q.sectionIndex!==q.questBattleId%10||
        q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q.dropItemId4!==r.drop||!item||item.dropItemId!==r.drop||Object.keys(item).length!==7||
        !r.codes.every(function(code,i){return item['rewardCode'+(i+1)]===code;})||
        enemy.cardId!==71012||enemy.charId!==7101||enemy.genericValue!=='HAPPY'||
        enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||slot.box!==s.box)return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var chosen=Math.floor(draw*6),target=chosen<s.targets.length?s.targets[chosen]:null;
    (plan.enhancementTimberGiftDrops||(plan.enhancementTimberGiftDrops=[])).push({
      policy:'source-master-cross-tier-timber-gift-v1',questBattleId:q.questBattleId,dropItemId:r.drop,
      enemyCardId:71012,fromReward:slot.reward,fromBox:slot.box,
      candidateRewards:s.targets.map(function(t){return t.reward;}),
      targetReward:target?target.reward:null,targetBox:target?target.box:null,
      originalProbabilitiesVerified:false,capturedTargetTierOutcome:false,
      eachTargetWeight:1,retainedWeight:6-s.targets.length,selected:!!target});
    return target?{reward:target.reward,box:target.box}:slot;
  }
  // WATER masters400214/400224/400234 declare these missing gift identities.
  // Same71011 enemy has gold123 in12516, gold223 in57322 and bronze121
  // in175424. Target quantities are taken verbatim from the target master.
  // These are local cross-tier branches, not captured target-tier outcomes
  // or official odds. Each target has weight1/6; other draws retain the slot.
  // The from slots do not overlap the prior first-witness gift helper.
  function enhancementWaterGiftFamily(built,rule,enemy,slot,plan,random){
    if(rule.policy!=='observed-repeat-rewards-v1')return slot;
    var q=built.quest,r={
      4000721:{drop:400214,codes:['GIFT_121_2','GIFT_122_2','GIFT_123_1','GIFT_221_1','GIFT_222_1','GIFT_223_1'],
        slots:{GIFT_121_2:{box:'BOX_BRONZE',targets:[{reward:'GIFT_123_1',box:'BOX_GOLD'},{reward:'GIFT_223_1',box:'BOX_GOLD'}]}}},
      4000722:{drop:400224,codes:['GIFT_121_1','GIFT_122_2','GIFT_123_2','GIFT_221_2','GIFT_222_1','GIFT_223_3'],
        slots:{GIFT_122_2:{box:'BOX_SILVER',targets:[{reward:'GIFT_123_2',box:'BOX_GOLD'},{reward:'GIFT_223_3',box:'BOX_GOLD'}]}}},
      4000723:{drop:400234,codes:['GIFT_121_2','GIFT_122_1','GIFT_123_1','GIFT_221_1','GIFT_222_2','GIFT_223_2'],
        slots:{GIFT_222_2:{box:'BOX_SILVER',targets:[{reward:'GIFT_121_2',box:'BOX_BRONZE'}]},
          GIFT_123_1:{box:'BOX_GOLD',targets:[{reward:'GIFT_223_2',box:'BOX_GOLD'}]}}}
    }[q.questBattleId],item=q.dropItem4,s=r&&r.slots[slot.reward];
    if(!s||q.sectionId!==400072||q.sectionIndex!==q.questBattleId%10||
        q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q.dropItemId4!==r.drop||!item||item.dropItemId!==r.drop||Object.keys(item).length!==7||
        !r.codes.every(function(code,i){return item['rewardCode'+(i+1)]===code;})||
        enemy.cardId!==71011||enemy.charId!==7101||enemy.genericValue!=='HAPPY'||
        enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||slot.box!==s.box)return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var chosen=Math.floor(draw*6),target=chosen<s.targets.length?s.targets[chosen]:null;
    (plan.enhancementWaterGiftDrops||(plan.enhancementWaterGiftDrops=[])).push({
      policy:'source-master-cross-tier-water-gift-v1',questBattleId:q.questBattleId,dropItemId:r.drop,
      enemyCardId:71011,fromReward:slot.reward,fromBox:slot.box,
      candidateRewards:s.targets.map(function(t){return t.reward;}),
      targetReward:target?target.reward:null,targetBox:target?target.box:null,
      originalProbabilitiesVerified:false,capturedTargetTierOutcome:false,
      eachTargetWeight:1,retainedWeight:6-s.targets.length,selected:!!target});
    return target?{reward:target.reward,box:target.box}:slot;
  }
  // DARK gift identities/quantities are declared by the target quest master.
  // Same71014 witnesses: gold253 in144104, bronze251 in23018, silver252
  // in160858. Mixed4000762 uses the TEN-entry gold table400624, not a
  // six-entry attribute table. Only existing same-box slots branch here.
  // Local conditional weights are1:5 for six-entry tables and1:9 for ten;
  // neither the table length nor these defaults establishes official odds.
  function enhancementDarkGiftFamily(built,rule,enemy,slot,plan,random){
    if(rule.policy!=='observed-repeat-rewards-v1')return slot;
    var q=built.quest,r={
      4000751:{drop:400514,codes:['GIFT_151_2','GIFT_152_2','GIFT_153_1','GIFT_251_1','GIFT_252_1','GIFT_253_1'],
        slots:{GIFT_153_1:{box:'BOX_GOLD',target:'GIFT_253_1'}}},
      4000752:{drop:400524,codes:['GIFT_151_1','GIFT_152_2','GIFT_153_2','GIFT_251_2','GIFT_252_1','GIFT_253_3'],
        slots:{GIFT_151_1:{box:'BOX_BRONZE',target:'GIFT_251_2'},GIFT_153_2:{box:'BOX_GOLD',target:'GIFT_253_3'}}},
      4000753:{drop:400534,codes:['GIFT_151_2','GIFT_152_1','GIFT_153_1','GIFT_251_1','GIFT_252_2','GIFT_253_2'],
        slots:{GIFT_152_1:{box:'BOX_SILVER',target:'GIFT_252_2'}}},
      4000762:{drop:400624,codes:['GIFT_113_1','GIFT_123_1','GIFT_133_1','GIFT_143_1','GIFT_153_1','GIFT_213_1','GIFT_223_1','GIFT_233_1','GIFT_243_1','GIFT_253_1'],
        slots:{GIFT_153_1:{box:'BOX_GOLD',target:'GIFT_253_1'}}}
    }[q.questBattleId],item=q.dropItem4,s=r&&r.slots[slot.reward];
    if(!s||q.sectionId!==Math.floor(q.questBattleId/10)||q.sectionIndex!==q.questBattleId%10||
        q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q.dropItemId4!==r.drop||!item||item.dropItemId!==r.drop||Object.keys(item).length!==r.codes.length+1||
        !r.codes.every(function(code,i){return item['rewardCode'+(i+1)]===code;})||
        enemy.cardId!==71014||enemy.charId!==7101||enemy.genericValue!=='HAPPY'||
        enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||slot.box!==s.box)return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var selected=draw<1/r.codes.length;
    (plan.enhancementDarkGiftDrops||(plan.enhancementDarkGiftDrops=[])).push({
      policy:'source-master-cross-tier-dark-gift-v1',questBattleId:q.questBattleId,dropItemId:r.drop,
      enemyCardId:71014,fromReward:slot.reward,fromBox:slot.box,targetReward:s.target,targetBox:s.box,
      originalProbabilitiesVerified:false,capturedTargetTierOutcome:false,
      targetWeight:1,retainedWeight:r.codes.length-1,totalWeight:r.codes.length,selected:selected});
    return selected?{reward:s.target,box:s.box}:slot;
  }
  // Remaining FIRE/LIGHT gift identities come from exact target masters;
  // same-enemy box witnesses are131191,244256,26611,144122. Mixed763
  // uses TEN bronze entries in dropItem2=400632, not dropItem4.
  // These cross-tier branches use local conditional weight1 per new target,
  // total6 for normal tables or10 for mixed763; no official odds are implied.
  function enhancementFireLightGiftFamilies(built,rule,enemy,slot,plan,random){
    if(rule.policy!=='observed-repeat-rewards-v1')return slot;
    var q=built.quest,r={
      4000711:{field:4,drop:400114,card:71010,from:'GIFT_212_1',box:'BOX_SILVER',
        codes:['GIFT_111_2','GIFT_112_2','GIFT_113_1','GIFT_211_1','GIFT_212_1','GIFT_213_1'],targets:[{reward:'GIFT_112_2',box:'BOX_SILVER'}]},
      4000712:{field:4,drop:400124,card:71010,from:'GIFT_112_2',box:'BOX_SILVER',
        codes:['GIFT_111_1','GIFT_112_2','GIFT_113_2','GIFT_211_2','GIFT_212_1','GIFT_213_3'],targets:[{reward:'GIFT_113_2',box:'BOX_GOLD'},{reward:'GIFT_213_3',box:'BOX_GOLD'}]},
      4000741:{field:4,drop:400414,card:71013,from:'GIFT_142_2',box:'BOX_SILVER',
        codes:['GIFT_141_2','GIFT_142_2','GIFT_143_1','GIFT_241_1','GIFT_242_1','GIFT_243_1'],targets:[{reward:'GIFT_143_1',box:'BOX_GOLD'},{reward:'GIFT_243_1',box:'BOX_GOLD'}]},
      4000743:{field:4,drop:400434,card:71013,from:'GIFT_141_2',box:'BOX_BRONZE',
        codes:['GIFT_141_2','GIFT_142_1','GIFT_143_1','GIFT_241_1','GIFT_242_2','GIFT_243_2'],targets:[{reward:'GIFT_241_1',box:'BOX_BRONZE'}]},
      4000763:{field:2,drop:400632,card:71013,from:'GIFT_141_1',box:'BOX_BRONZE',
        codes:['GIFT_111_1','GIFT_121_1','GIFT_131_1','GIFT_141_1','GIFT_151_1','GIFT_211_1','GIFT_221_1','GIFT_231_1','GIFT_241_1','GIFT_251_1'],targets:[{reward:'GIFT_241_1',box:'BOX_BRONZE'}]}
    }[q.questBattleId],item=r&&q['dropItem'+r.field];
    if(!r||q.sectionId!==Math.floor(q.questBattleId/10)||q.sectionIndex!==q.questBattleId%10||
        q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q['dropItemId'+r.field]!==r.drop||!item||item.dropItemId!==r.drop||Object.keys(item).length!==r.codes.length+1||
        !r.codes.every(function(code,i){return item['rewardCode'+(i+1)]===code;})||
        enemy.cardId!==r.card||enemy.charId!==7101||enemy.genericValue!=='HAPPY'||
        enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||slot.reward!==r.from||slot.box!==r.box)return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var chosen=Math.floor(draw*r.codes.length),target=chosen<r.targets.length?r.targets[chosen]:null;
    (plan.enhancementFireLightGiftDrops||(plan.enhancementFireLightGiftDrops=[])).push({
      policy:'source-master-cross-tier-fire-light-gift-v1',questBattleId:q.questBattleId,dropField:r.field,dropItemId:r.drop,
      enemyCardId:r.card,fromReward:slot.reward,fromBox:slot.box,candidateRewards:r.targets.map(function(t){return t.reward;}),
      targetReward:target?target.reward:null,targetBox:target?target.box:null,
      originalProbabilitiesVerified:false,capturedTargetTierOutcome:false,
      eachTargetWeight:1,retainedWeight:r.codes.length-r.targets.length,totalWeight:r.codes.length,selected:!!target});
    return target?{reward:target.reward,box:target.box}:slot;
  }
  // Remaining composition identities are in original default/compose tables.
  // Same-enemy box witnesses cover each target; missing target-quest samples
  // do not remove master-declared branches. Only these occupied source slots
  // are eligible. WATER722 also binds its source table400221 explicitly.
  // Local conditional totals2/6 below are not original drop probabilities.
  function enhancementComposeRepeatFamily(built,rule,enemy,slot,plan,random){
    if(rule.policy!=='observed-repeat-rewards-v1')return slot;
    var q=built.quest,small=['RICHE_300','ITEM_COMPOSE_ITEM_FIRE_1','ITEM_COMPOSE_ITEM_WATER_1','ITEM_COMPOSE_ITEM_TIMBER_1','ITEM_COMPOSE_ITEM_LIGHT_1','ITEM_COMPOSE_ITEM_DARK_1'],rows={
      4000722:[{field:'default',drop:400002,card:72011,char:7201,from:'ITEM_COMPOSE_ITEM_WATER_P_1',box:'BOX_SILVER',fromTable:400221,
        codes:['RICHE_300','ITEM_COMPOSE_ITEM_WATER_1'],targets:[{reward:'ITEM_COMPOSE_ITEM_WATER_1',box:'BOX_BRONZE'}]}],
      4000752:[{field:'default',drop:400005,card:72014,char:7201,from:'RICHE_300',box:'BOX_BRONZE',
        codes:['RICHE_300','ITEM_COMPOSE_ITEM_DARK_1'],targets:[{reward:'ITEM_COMPOSE_ITEM_DARK_1',box:'BOX_BRONZE'}]}],
      4000762:[{field:'default',drop:400012,card:72014,char:7201,from:'RICHE_300',box:'BOX_BRONZE',
        codes:small,targets:[{reward:'ITEM_COMPOSE_ITEM_DARK_1',box:'BOX_BRONZE'}]}],
      4000763:[{field:'default',drop:400013,card:72020,char:7202,from:'RICHE_300',box:'BOX_BRONZE',
        codes:small,targets:[{reward:'ITEM_COMPOSE_ITEM_DARK_1',box:'BOX_BRONZE'},{reward:'ITEM_COMPOSE_ITEM_FIRE_1',box:'BOX_BRONZE'}]},
        {field:'default',drop:400013,card:72021,char:7202,from:'RICHE_300',box:'BOX_BRONZE',
        codes:small,targets:[{reward:'ITEM_COMPOSE_ITEM_WATER_1',box:'BOX_BRONZE'}]}],
      4000764:[{field:'default',drop:400014,card:72024,char:7202,from:'RICHE_300',box:'BOX_BRONZE',
        codes:small,targets:[{reward:'ITEM_COMPOSE_ITEM_DARK_1',box:'BOX_BRONZE'}]}]
    }[q.questBattleId],r=rows&&rows.filter(function(row){return enemy.cardId===row.card&&slot.reward===row.from&&slot.box===row.box;})[0],
      field=r&&(r.field==='default'?'defaultDropItem':'dropItem'+r.field),idField=r&&(r.field==='default'?'defaultDropItemId':'dropItemId'+r.field),item=r&&q[field];
    if(!r||q.sectionId!==Math.floor(q.questBattleId/10)||q.sectionIndex!==q.questBattleId%10||
        q.questBattleType!=='NORMAL'||q.consumeType!=='NORMAL'||built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q[idField]!==r.drop||!item||item.dropItemId!==r.drop||Object.keys(item).length!==r.codes.length+1||
        !r.codes.every(function(code,i){return item['rewardCode'+(i+1)]===code;})||
        enemy.charId!==r.char||enemy.genericValue!=='SYMBOL'||enemy.enemyKindType!=='WITCH'||enemy.enemySizeType!=='SMALL'||
        (r.fromTable&&(q.dropItemId1!==r.fromTable||!q.dropItem1||q.dropItem1.dropItemId!==r.fromTable||
          Object.keys(q.dropItem1).length!==2||q.dropItem1.rewardCode1!==r.from)))return slot;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var chosen=Math.floor(draw*r.codes.length),target=chosen<r.targets.length?r.targets[chosen]:null;
    (plan.enhancementComposeRepeatDrops||(plan.enhancementComposeRepeatDrops=[])).push({
      policy:'source-master-cross-tier-compose-v1',questBattleId:q.questBattleId,dropField:r.field,dropItemId:r.drop,sourceTableId:r.fromTable||r.drop,
      enemyCardId:r.card,fromReward:slot.reward,fromBox:slot.box,candidateRewards:r.targets.map(function(t){return t.reward;}),
      targetReward:target?target.reward:null,targetBox:target?target.box:null,
      originalProbabilitiesVerified:false,capturedTargetTierOutcome:false,
      eachTargetWeight:1,retainedWeight:r.codes.length-r.targets.length,totalWeight:r.codes.length,selected:!!target});
    return target?{reward:target.reward,box:target.box}:slot;
  }
  // Supplemental repeat rainbow for the six captured pools with no rainbow
  // encounter. Identity/quantity come from this quest's dropItem5. Local rates
  // are the outcome-weighted current nonzero single-attribute peer pools:
  // tier1: 731/741/751 = 2/57; tier2: 712/722/732/742 = 1/18;
  // tier3: 713/743 = 1/11. These are NOT verified official probabilities.
  // One independent grant per run, on an existing HAPPY box; never replace
  // currency/materials, inject an enemy, or alter existing nonzero-rate quests.
  function enhancementRepeatRainbow(built,rule,plan,random){
    var q=built.quest,r={4000711:[1,2,57],4000721:[1,2,57],
      4000723:[3,1,11],4000733:[3,1,11],4000752:[2,1,18],
      4000753:[3,1,11]}[q.questBattleId],item=q.dropItem5;
    if(!r||!built.repeat||rule.policy!=='observed-repeat-rewards-v1'||
        built.native.scenario.questType!=='ENHANCEMENT_AROUSAL'||
        q.sectionId!==Math.floor(q.questBattleId/10)||q.sectionIndex!==r[0]||
        q.dropItemId5!==400006+r[0]||!item||item.dropItemId!==q.dropItemId5||
        item.rewardCode1!=='GIFT_551_1')return;
    var anchor=null;
    built.native.waveList.some(function(w){return w.enemyList.some(function(e){
      if(e.charId===7101&&e.genericValue==='HAPPY'&&e.enemyKindType==='WITCH'&&
          e.enemySizeType==='SMALL'&&e.hp>0){anchor=e;return true;}return false;
    });});
    if(!anchor)return;
    var draw=random();
    if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var selected=draw<r[1]/r[2];
    plan.enhancementRepeatRainbow={policy:'local-zero-pool-rainbow-supplement-v1',
      questBattleId:q.questBattleId,dropItemId:q.dropItemId5,enemyKey:anchor.enemyKey,
      originalProbabilitiesVerified:false,weight:r[1],totalWeight:r[2],selected:selected};
    if(selected){plan.dropRewards.push('GIFT_551_'+(plan.enhancementDropFactor||1));anchor.dropItemType='BOX_GOLD';}
  }
  // Each slot belongs to an evidenced encounter in this saved first/repeat phase.
  // Do not borrow from the default army, a derived repeat or an unrelated rule.
  function attachObservedEnemySkills(catalog,built,first,pool,chosen){
    var id=built.quest.questBattleId,book=catalog.battle.mainEnemyMagiaByOutcome,entry=book&&book[id];
    var slots=entry&&entry[first?'first':'repeat'];if(!slots)return;
    var def=catalog.battle.quests[id];if(!first)def=def.repeat;
    if(!def||def.rewardRules.outcomes!==pool)return;
    var index=pool.indexOf(chosen);
    if(index<0||slots.length!==pool.length)throw Error('main_enemy_magia_outcome_binding');
    var reg=slots[index];if(!reg)return;
    [['artList','artId'],['magiaList','magiaId']].forEach(function(keys){
      var field=keys[0],key=keys[1],dest=built.native[field];if(!Array.isArray(dest))throw Error('main_enemy_magia_missing_list');
      reg[field].forEach(function(row){
        var existing=dest.filter(function(value){return value[key]===row[key];});
        if(existing.some(function(value){return canonical(value)!==canonical(row);}))throw Error('main_enemy_magia_id_conflict');
        if(!existing.length)dest.push(clone(row));
      });
    });
  }
  function observedRewards(state,catalog,built,rule,plan,rates,random){
    if(rule.battleType!==built.native.battleType||rule.questBattleId!==built.quest.questBattleId)throw Error('observed_reward_quest_mismatch');
    var pool=rule.outcomes,draw=random(),scene0=rule.policy==='scene0-observed-rewards-v1';
    if(!Array.isArray(pool)||!pool.length||typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_observed_reward_pool');
    var chosen=pool[Math.floor(draw*pool.length)],witch=rule.policy==='event-witch-observed-rewards-v1',tower=rule.policy==='daily-tower-observed-rewards-v1',raid=rule.policy==='walpurgis-observed-rewards-v1';
    if(scene0||witch||tower||raid){
      if(!rule.sampleCount||!built.quest||built.quest.consumeType!=='NORMAL'||(!tower&&built.quest.firstClearRewardCodes)||
          (raid&&(built.quest.sectionId!==521710||built.quest.eventId!==1217||built.native.scenario.questType!=='PUELLA_RAID'))||
          (tower&&(built.native.scenario.questType!=='DAILYTOWER'||!!rule.additionalDrop!==!!built.quest.addDropItemId))||
          (scene0&&[104240,104250,104260].indexOf(built.quest.sectionId)<0)||
          (witch&&(built.native.scenario.questType!=='WITCH'||
            !!rule.additionalDrop!==!!built.quest.addDropItemId)))
        throw Error('invalid_observed_event_reward_rule');
      var total=0;pool.forEach(function(outcome){total=add(total,outcome.observations,'scene0_observations');});
      if(total!==rule.sampleCount)throw Error('invalid_scene0_observation_count');
      var point=Math.floor(draw*total),accumulated=0;
      pool.some(function(outcome){accumulated+=outcome.observations;if(point<accumulated){chosen=outcome;return true;}return false;});
    }
    var mainHardFirst=rule.policy==='master-first-observed-main-hard-v1';
    var masterFirst=rule.policy==='master-first-observed-same-quest-v1'||mainHardFirst;
    var anchor=chosen.firstClearBox,firstCodes=codes(built.quest.firstClearRewardCodes),repeat=rule.policy==='observed-repeat-rewards-v1'||masterFirst;
    // A missing first-clear capture is not a missing encounter. For ordinary
    // character quests, the same quest's observed repeat supplies the native
    // battle and random drops; the public quest master supplies its one-time
    // reward. Never fabricate a first-clear enemy box or an observed-first row.
    if(masterFirst&&(built.quest.consumeType!=='NORMAL'||
        (mainHardFirst?(built.quest.questBattleType!=='HARD'||built.native.scenario.questType!=='MAIN'||
          built.quest.specialLogic||built.quest.skipHelper||built.quest.onlyCharaIds||
          !((catalog.chapter5HardRecovered&&catalog.chapter5HardRecovered.policy==='indexed-chapter5-hard-v1'&&
          catalog.chapter5HardRecovered.questIds.indexOf(built.quest.questBattleId)>=0)||
          (catalog.mainChapter6FifthHardRecovered&&catalog.mainChapter6FifthHardRecovered.policy==='indexed-main-ch6-ep5-hard-v1'&&
          catalog.mainChapter6FifthHardRecovered.questIds.indexOf(built.quest.questBattleId)>=0)||
          (catalog.mainChapter8HardRecovered&&catalog.mainChapter8HardRecovered.policy==='indexed-main-ch8-hard-v1'&&
          catalog.mainChapter8HardRecovered.questIds.indexOf(built.quest.questBattleId)>=0)||
          (catalog.mainChapter10HardRecovered&&catalog.mainChapter10HardRecovered.policy==='indexed-main-ch10-hard-v1'&&
          catalog.mainChapter10HardRecovered.questIds.indexOf(built.quest.questBattleId)>=0)||
          (catalog.mainChapter6And7HardRecovered&&catalog.mainChapter6And7HardRecovered.policy==='indexed-main-ch6-ch7-hard-v1'&&
          catalog.mainChapter6And7HardRecovered.questIds.indexOf(built.quest.questBattleId)>=0)||
          (catalog.mainChapter9ReportedHardRecovered&&catalog.mainChapter9ReportedHardRecovered.policy==='indexed-main-ch9-reported-hard-v1'&&
          catalog.mainChapter9ReportedHardRecovered.questIds.indexOf(built.quest.questBattleId)>=0))):
          (built.quest.questBattleType!=='NORMAL'||(built.native.scenario.questType!=='CHARA'&&
            !(built.native.scenario.questType==='COSTUME'&&catalog.indexedOwnedCostumes&&
              catalog.indexedOwnedCostumes.policy==='indexed-owned-costume-v1'&&
              catalog.indexedOwnedCostumes.masterFirstIds.indexOf(built.quest.questBattleId)>=0))))||built.quest.specialLogicAtNotClear||
        canonical(rule.masterFirstRewardCodes)!==canonical(firstCodes)||!firstCodes.length||
        !rule.sameQuestRepeatEvidence||rule.sameQuestRepeatEvidence.questBattleId!==built.quest.questBattleId||
        rule.sameQuestRepeatEvidence.phase!=='repeat'||!Array.isArray(rule.sameQuestRepeatEvidence.sourceRows)||
        !rule.sameQuestRepeatEvidence.sourceRows.length||!rule.sameQuestRepeatEvidence.sourceRows.every(function(r){
          return growth.integer(r.row)&&r.row>0&&typeof r.sha256==='string'&&/^[a-f0-9]{64}$/.test(r.sha256);
        })))throw Error('invalid_master_first_encounter_rule');
    if((!repeat&&!scene0&&!witch&&!tower&&!raid&&(!anchor||!firstCodes.length))||!Array.isArray(chosen.rewardSlots)||!Array.isArray(chosen.waveList))throw Error('invalid_observed_reward_shape');
    var slotCount=chosen.waveList.reduce(function(n,w){return n+w.enemyList.length;},0);
    if(chosen.rewardSlots.length!==slotCount)throw Error('invalid_observed_reward_shape');
    var first=one(state.userQuestBattleList,'questBattleId',built.quest.questBattleId).cleared!==true,index=0,found=0;
    var awardFirst=first&&!(plan.storyAwardHistory&&plan.storyAwardHistory.firstAt);
    if(repeat&&first&&!masterFirst)throw Error('repeat_reward_before_first_clear');
    if(tower&&first&&firstCodes.length&&!anchor)throw Error('daily_tower_first_clear_evidence_missing');
    if(repeat)Object.keys(chosen.scenario).forEach(function(k){built.native.scenario[k]=chosen.scenario[k];});
    attachObservedEnemySkills(catalog,built,first,pool,chosen);
    built.native.waveList=clone(chosen.waveList);
    built.native.waveList.forEach(function(w,wi){
      if(w.storyId&&(built.quest.questStoryList||[]).concat(built.nativeStoryIds||[]).indexOf(w.storyId)<0)throw Error('observed_encounter_story_mismatch');
      var positions={};w.enemyList.forEach(function(enemy,ei){
        if(!growth.integer(enemy.pos)||enemy.pos<1||enemy.pos>9||positions[enemy.pos]||!Array.isArray(enemy.memoriaList))throw Error('observed_encounter_enemy_mismatch');
        if(!enemy.memoriaList.every(function(id){return (built.enemySkillIds||[]).indexOf(id)>=0;}))throw Error('enemy_skill_dependency_missing');
        positions[enemy.pos]=true;enemy.enemyKey=built.record.id+'-w'+wi+'-e'+ei;delete enemy.dropItemType;
        var slot=chosen.rewardSlots[index++];if(!slot)throw Error('observed_reward_slot_missing');
        var code=slot.reward,materialBox=null,isFirst=!repeat&&!scene0&&!witch&&!raid&&anchor&&wi===anchor.wave&&enemy.pos===anchor.pos;
        if(isFirst){
          // One native box may carry an ordered bundle of first-clear rewards.
          // Keep the legacy scalar form and freeze each grant independently;
          // the extra rewards must not create extra boxes or campaign scaling.
          var bundle=Array.isArray(code)?code:[code];found++;
          if(Array.isArray(code)!==(firstCodes.length>1)||bundle.length!==firstCodes.length||
              !bundle.every(function(value,i){return typeof value==='string'&&value===firstCodes[i];})||
              slot.box!==anchor.box||!/^BOX_(BRONZE|SILVER|GOLD)$/.test(slot.box))
            throw Error('first_reward_slot_mismatch');
          if(awardFirst){enemy.dropItemType=slot.box;bundle.forEach(function(value){plan.dropRewards.push(value);});}
          // A fixed first-clear bundle is an additional grant, not a permanent
          // veto on this enemy's material roll when its capture is replayed.
          if(localObservedMaterials(built,rule)){
            var firstPool=localMaterialPool(catalog,built.quest,enemy,false);
            if(firstPool){var extra=localMaterialChoice(catalog,enemy,{reward:null,box:null},firstPool,random(),plan);
              if(extra.reward){plan.dropRewards.push(extra.reward);if(!awardFirst)enemy.dropItemType=extra.box;}}
          }
          return;
        }
        if(code===null){if(slot.box!==null)throw Error('empty_reward_box');}
        else if(typeof code!=='string'||!/^BOX_(BRONZE|SILVER|GOLD)$/.test(slot.box))throw Error('invalid_observed_reward');
        var capturedEnhancementSlot=slot;
        slot=enhancementRainbowDrop(built,enemy,slot,plan,random);
        slot=enhancementTimberDefaultDrop(built,rule,enemy,slot,plan,random);
        slot=enhancementFirstWitnessGift(built,rule,enemy,slot,plan,random);
        slot=enhancementTimberGiftFamily(built,rule,enemy,slot,plan,random);
        slot=enhancementWaterGiftFamily(built,rule,enemy,slot,plan,random);
        slot=enhancementDarkGiftFamily(built,rule,enemy,slot,plan,random);
        slot=enhancementFireLightGiftFamilies(built,rule,enemy,slot,plan,random);
        slot=enhancementComposeRepeatFamily(built,rule,enemy,slot,plan,random);code=slot.reward;
        // Existing family completion must not spend a captured small orb to
        // grant the missing book/higher orb. Keep the original roll/quantity
        // as an independent grant; the existing supplemental draw is unchanged.
        if(built.repeat&&rule.policy==='observed-repeat-rewards-v1'&&
            built.native.scenario.questType==='ENHANCEMENT_AROUSAL'&&
            /^GIFT_(111|121|131|141|151)_[1-9][0-9]*$/.test(capturedEnhancementSlot.reward)&&
            code!==capturedEnhancementSlot.reward){
          var retained=capturedEnhancementSlot.reward,split=retained.lastIndexOf('_');
          retained=retained.slice(0,split+1)+number(Number(retained.slice(split+1))*(plan.enhancementDropFactor||1),'enhancement_drop_quantity');
          plan.dropRewards.push(retained);
          (plan.enhancementRetainedSmallOrbDrops||(plan.enhancementRetainedSmallOrbDrops=[])).push({
            policy:'preserve-captured-small-orb-v1',enemyKey:enemy.enemyKey,
            capturedReward:capturedEnhancementSlot.reward,retainedReward:retained,supplementReward:code});
        }
        // Fixed first-clear slots returned above. Event items and independent
        // quest-master additional rewards remain separate from the gift roll.
        if(localObservedMaterials(built,rule)){
          var materialPool=localMaterialPool(catalog,built.quest,enemy,false);
          if(materialPool){
            if(code===null||/^RICHE_/.test(code)||localMaterialId(catalog,code)){
              slot=localMaterialChoice(catalog,enemy,slot,materialPool,random(),plan);code=slot.reward;
            }else{
              // Keep growth gems/event/fixed rewards as independent grants; a
              // protected reward must not make the corresponding boss rate zero.
              var extra=localMaterialChoice(catalog,enemy,{reward:null,box:null},materialPool,random(),plan);
              if(extra.reward){plan.dropRewards.push(extra.reward);materialBox=extra.box;}
            }
          }
        }
        if(code===null)return;
        if(!isFirst&&code===rule.observedCurrencyCode){var amount=Math.floor(number(rule.currencyBase,'observed_currency_base')*rates.CC_MAIN/1000);if(amount<=0)throw Error('invalid_observed_currency');code='RICHE_'+amount;}
        if(plan.enhancementDropFactor>1){var split=code.lastIndexOf('_'),quantity=Number(code.slice(split+1));code=code.slice(0,split+1)+number(quantity*plan.enhancementDropFactor,'enhancement_drop_quantity');}
        enemy.dropItemType=materialBox||slot.box;plan.dropRewards.push(code);
      });
    });
    if(found!==((repeat||scene0||witch||raid||(tower&&!anchor))?0:1)||index!==slotCount)throw Error('observed_reward_count_mismatch');
    enhancementRepeatRainbow(built,rule,plan,random);
    plan.formatVersion=2;plan.firstClear=first;
    if(masterFirst){plan.formatVersion=3;plan.masterFirstRewards=first?clone(firstCodes):[];}
    plan.dropPolicy={id:rule.policy,sourceRow:chosen.sourceRow,originalProbabilitiesVerified:false};
  }
  // NORMAL observed first-clear slots already gate their one-time box on saved
  // progress. Reuse that verified contract on replay when no distinct phase was
  // captured; never infer a free/tutorial phase or invent a repeat reward table.
  // Full-unlock is mature ownership, not forged tutorial/clear history. This
  // first attempt retains the first encounter, zero-AP rule and observed drops;
  // only party admission comes from this same quest's ordinary playable phase.
  function matureFirstDefinition(catalog,quest,state,definition){
    if(!state||!profiles.fullAccess(state,catalog)||state.user.tutorialId!=='TU997'||
       [1011011,1011012,1011013,1011021,1011022].indexOf(quest.questBattleId)<0)return null;
    var progress=one(state.userQuestBattleList,'questBattleId',quest.questBattleId);
    if(progress.userId!==state.gameUser.userId||progress.cleared===true)return null;
    var d=definition,r=d&&d.repeat,n=d&&d.native,rn=r&&r.native;
    if(quest.consumeType!=='FREE_AT_NOT_CLEAR'||!n||n.battleType!=='TUTORIAL'||n.scenario.cost!==0||
       n.scenario.questType!=='MAIN'||!d.rewardRules||d.rewardRules.policy!=='observed-tutorial-slots-v1'||
       !r||r.normalParty!==true||!rn||rn.battleType!=='QUEST'||rn.scenario.questType!=='MAIN'||
       r.tutorialIds.indexOf('TU997')<0||r.maxPlayers!==4||!Array.isArray(r.formationSheetIds))
      throw Error('invalid_mature_first_definition');
    var out=clone(d);delete out.repeat;
    ['normalParty','maxPlayers','formationSheetIds','npcHelpId','npcHelpIds','localSupportIds','optionalNpcSupport'].forEach(function(k){
      delete out[k];if(r[k]!==undefined)out[k]=clone(r[k]);
    });
    out.tutorialIds=['TU997'];out.native.battleType='NO_CONTINUE';out.native.continuable=false;
    out.admissionPhase='full-unlock-mature-first-v1';
    out.rewardRules.sourcePolicy=out.rewardRules.policy;out.rewardRules.policy='full-unlock-mature-first-slots-v1';
    return out;
  }
  function definitionForPhase(catalog,quest,repeat,state){
    var definition=catalog.battle.quests[String(quest.questBattleId)];
    if(!repeat)return matureFirstDefinition(catalog,quest,state,definition)||definition;
    if(definition.mirrorFinale && quest.sectionId===103305)return definition; // Re-capture of a released arm is still zero AP and NO_CONTINUE.
    if(definition.repeat)return definition.repeat;
    var rule=definition.rewardRules,native=definition.native;
    // Missing ordinary MAIN replay captures must not turn a cleared free-first
    // quest into a permanent 409. Indexed same-family repeats (1011023 rows
    // 206682/206690; 1011031 row206981) switch NO_CONTINUE/AP0 to QUEST/base AP.
    // Keep this quest's observed encounter/reward slots: observedRewards gates
    // its first-clear box on saved progress and retains existing material rules.
    // This is a source-family phase adapter, not a claim of captured repeat odds.
    var section=quest.consumeType==='FREE_AT_NOT_CLEAR'&&catalog.tables&&catalog.tables.section&&
      catalog.tables.section[String(quest.sectionId)];
    if(quest.consumeType==='FREE_AT_NOT_CLEAR'&&quest.questBattleType==='NORMAL'&&
        definition.phasePolicy===undefined&&!Object.prototype.hasOwnProperty.call(definition,'repeat')&&
        definition.normalParty===true&&!definition.victoryRule&&!definition.partyRestriction&&
        !definition.switchCharacter&&!definition.costRule&&!quest.specialLogic&&!quest.specialLogicAtNotClear&&
        !quest.skipHelper&&!quest.onlyCharaIds&&!quest.containCharaIds&&!quest.limitTurn&&
        section&&section.questType==='MAIN'&&native&&native.battleType==='NO_CONTINUE'&&
        native.scenario&&native.scenario.questType==='MAIN'&&native.scenario.cost===0&&
        catalog.battle.settlementReady===true&&catalog.battle.economy&&catalog.battle.apRule&&
        rule&&rule.policy==='observed-first-clear-rewards-v2'&&rule.questBattleId===quest.questBattleId&&
        rule.battleType==='NO_CONTINUE'&&Array.isArray(rule.outcomes)&&rule.outcomes.length){
      var cost=Object.prototype.hasOwnProperty.call(quest,'ap')?quest.ap:section.ap;
      if(!growth.integer(cost)||cost<=0)throw Error('quest_cost_evidence_mismatch');
      var replay=clone(definition);
      replay.native.battleType='QUEST';replay.native.scenario.cost=cost;
      replay.rewardRules.battleType='QUEST';
      replay.admissionPhase='free-first-main-base-ap-repeat-v1';
      // Native continue remains governed by nativeContinue.prepare; no new
      // continue entitlement, user progress, or catalog mutation is introduced.
      ap.questCost(catalog,quest,true,replay);
      return replay;
    }
    if(quest.consumeType!=='NORMAL'||definition.phasePolicy!==undefined||
        Object.prototype.hasOwnProperty.call(definition,'repeat')||
        catalog.battle.settlementReady!==true||!catalog.battle.economy||
        !rule||rule.policy!=='observed-first-clear-rewards-v2'||
        rule.questBattleId!==quest.questBattleId||!definition.native||
        rule.battleType!==definition.native.battleType)
      throw Error('quest_cost_rule_not_implemented');
    // This retains exact quest/section AP, native type and survival checks.
    // Full reward-slot validation still runs before the start transaction saves.
    ap.questCost(catalog,quest,true,definition);
    return definition;
  }
  // Keep the established reconstructed-scope guards. Fixed/event/master rewards
  // are separate; material pools are selected per quest/enemy above.
  function authoredDropSlots(rule,currency,independentDrop){
    return rule&&!rule.policy&&(!rule.additionalDrop||rule.additionalDrop===independentDrop||rule.additionalDrop.localReconstruction&&rule.additionalDrop.localReconstruction.policy==='local-event-currency-gap-v1')&&Array.isArray(rule.enemyDrops)&&
      rule.enemyDrops.length>0&&rule.enemyDrops.every(function(choices){
        return Array.isArray(choices)&&choices.length===2&&
          choices[0].weight===3&&choices[0].reward===currency&&choices[0].box==='BOX_BRONZE'&&
          choices[1].weight===1&&choices[1].reward===null&&choices[1].box===null;
      });
  }
  function towerAuthoredDropSlots(q,r){
    // This original medal draw is independent of enemy boxes. Keep the same
    // enemy-material lottery and material search for both admission phases.
    if(q&&q.eventId===1134&&[513410,513420,513490].indexOf(q.sectionId)>=0&&growth.integer(q.sectionIndex)&&q.sectionIndex>=1&&q.sectionIndex<=10&&
       q.questBattleId===Number(''+q.sectionId+q.sectionIndex)&&r&&r.questBattleId===q.questBattleId&&q.addDropNum===1&&
       q.addDropItemId==='EVENT_DAILYTOWER_1134_EXCHANGE_1'&&r.additionalDrop&&r.additionalDrop.policy==='master-count-lottery-v1'&&r.additionalDrop.itemId===q.addDropItemId)
      return authoredDropSlots(r,'RICHE_100',r.additionalDrop);
    // Only the 38 bound anniversary rows use the recovered 300 CC default.
    // All other reconstructed event rules, including old 100 CC rules, keep their policy.
    if(!q||q.eventId!==1142||!r||r.questBattleId!==q.questBattleId||
        !r.anniv1142MasterDrop||r.anniv1142MasterDrop!==106)return authoredDropSlots(r,'RICHE_100');
    return [514210,514220,514290,514295,514298].indexOf(q.sectionId)>=0&&q.defaultDropItemId===106&&
      q.defaultDropItem&&q.defaultDropItem.dropItemId===106&&q.defaultDropItem.rewardCode1==='RICHE_300'&&authoredDropSlots(r,'RICHE_300');
  }
  function authoredPuellaDrop(catalog,built,definition,rule,tower){
    var registry=catalog.puellaHistoria,q=built.quest,main=built.native.scenario.questType==='MAIN';
    if(!registry||registry.policy!=='indexed-puella-historia-v1'||
        !Array.isArray(registry.battleQuestIds)||built.native.battleType!=='QUEST'||
        rule.questBattleId!==q.questBattleId||(!main&&!tower)||
        !authoredDropSlots(rule,'RICHE_300'))return false;
    var peerId=main?q.questBattleId:definition.sourceMainQuestBattleId;
    if(registry.battleQuestIds.indexOf(peerId)<0)return false;
    var peer=catalog.battle.quests[String(peerId)];
    peer=peer&&(built.repeat?peer.repeat:peer);
    if(!peer||!peer.native||peer.native.battleType!=='QUEST'||!peer.native.scenario||
        peer.native.scenario.questType!=='MAIN'||!peer.rewardRules||
        peer.rewardRules.questBattleId!==peerId||!authoredDropSlots(peer.rewardRules,'RICHE_300'))return false;
    if(main)return true;
    return Array.isArray(registry.limitedCarry)&&registry.limitedCarry.some(function(carry){
      return carry.eventId===q.eventId&&Array.isArray(carry.quests)&&carry.quests.some(function(pair){
        return pair.from===q.questBattleId&&pair.to===peerId;
      });
    });
  }
  function authoredLocalMaterials(catalog,built,definition,rule){
    var event=catalog.dailyTowerEvents&&catalog.dailyTowerEvents[String(built.quest.eventId)];
    var tower=definition.reconstructionPolicy==='source-backed-reconstruction-v1'&&
      built.native.scenario.questType==='DAILYTOWER'&&event&&event.event&&
      event.event.eventId===built.quest.eventId&&event.event.eventType==='DAILYTOWER'&&
      event.event.cnOfflineReconstructed===true;
    // Match only the existing authored CC100 / indexed Puella CC300 scope.
    // Other reward policies retain their separate handling above.
    if(!(tower&&towerAuthoredDropSlots(built.quest,rule))&&
        !authoredPuellaDrop(catalog,built,definition,rule,tower))return null;
    return true;
  }
  // Search uses the very same repeat-phase pools as settlement, not a second
  // enemy map. null leaves unrelated policies (enhancement/events) unchanged.
  function materialSearchIds(catalog,quest,state){
    var definition;
    try{definition=definitionForPhase(catalog,quest,true,state);}catch(e){return null;}
    var rule=definition.rewardRules,native=definition.native;
    if(!rule||!native||!native.scenario)return null;
    var built={quest:quest,native:native,repeat:true},observed=localObservedMaterials(built,rule),
      authored=authoredLocalMaterials(catalog,built,definition,rule),missing=localMissingMain(built,definition,rule);
    if(!observed&&!authored&&!missing)return null;
    var ids=[];
    function include(id){if(id&&ids.indexOf(id)<0)ids.push(id);}
    function visit(waves,slots,anchor){
      var index=0;
      waves.forEach(function(wave,wi){wave.enemyList.forEach(function(enemy){
        var slot=slots&&slots[index],choices=!slots&&rule.enemyDrops[index];index++;
        var pool=localMaterialPool(catalog,quest,enemy,!!authored);
        if(pool){pool.ids.forEach(include);(pool.bossIds||[]).forEach(include);}
        // A captured first-clear box is not a repeat drop. Gifts replaced by
        // the shared roll are represented by its pool, not the captured sample.
        if(anchor&&wi===anchor.wave&&enemy.pos===anchor.pos)return;
        if(slot){if(!pool)include(localMaterialId(catalog,slot.reward));}
        else if(!authored)(choices||[]).forEach(function(c){if(c.weight>0)include(localMaterialId(catalog,c.reward));});
      });});
    }
    if(observed)(rule.outcomes||[]).forEach(function(o){visit(o.waveList,o.rewardSlots,o.firstClearBox);});
    else visit(kamihama1130LootWaves(quest,native,rule)||rerun1117TrialLootWaves(quest,native,rule)||rerunRear13LootWaves(quest,native,rule)||rerun1117FrontLootWaves(quest,native,rule)||story1142LootWaves(quest,native,rule)||trial1142LootWaves(quest,native,rule)||ex1082LootWaves(quest,native,rule)||story1082LootWaves(quest,native,rule)||native.waveList,null,null);
    return ids.sort(function(a,b){return a-b;});
  }
  function episodeBonds(catalog,built,player){
    if(player.helper)return 0;
    var native=built.native,bonus=1000;
    // Resolve each equipped skill through the frozen native payload. Global
    // arts and helper equipment must not grant a bonus to the entire party.
    (player.memoriaList||[]).forEach(function(id){
      var skill=(native.memoriaList||[]).filter(function(s){return s.memoriaId===id;})[0];
      if(!skill)return;
      (skill.artList||[]).forEach(function(artId){
        var art=(native.artList||[]).filter(function(a){return a.artId===artId;})[0];
        if(art&&art.code==='OTHER'&&art.target==='SELF'&&art.sub==='EPISODE_UP')
          bonus=add(bonus,art.effect,'episode_equipment_rate');
      });
    });
    var q=built.quest,section=catalog.tables.section&&catalog.tables.section[String(q.sectionId)];
    var owner=section&&section.questType==='CHARA'&&section.charaId===player.charId;
    var leader=built.record.episodeUserCardId===built.record['userCardId'+player.pos];
    var rate=leader?number(catalog.battle.economy.episodeLeaderRate,'episode_leader_rate'):1000;
    // Original result chains: distinct 200+150 effects add; story owner x2;
    // base105 *1.5 *1.35 =212. Do not floor between these multipliers.
    // Campaign multiplication remains the separate bondsTotal phase below.
    return Math.floor(number(q.baseBondsPt,'base_bonds')*(owner?2:1)*rate*bonus/1000000);
  }
  // Original1007 guide formations are selected once before the durable battle
  // snapshot and reward plan. Retries use that snapshot; no battle-frame work.
  function tower1007Encounter(catalog,built,rule,random){
    var r=rule.tower1007Encounter;if(!r)return rule;
    var q=built.quest,e=catalog.eventTower&&catalog.eventTower.events[1007];
    if(r.policy!=='guide-tower1007-encounter-v1'||r.eventId!==1007||r.questBattleId!==q.questBattleId||
       q.eventId!==1007||q.sectionId!==19010071||[1901007001,1901007002,1901007003,1901007004,1901007005,1901007006,1901007007,1901007008,1901007009,1901007010].indexOf(q.questBattleId)<0||
       !e||e.calendarKey!=='timeline-358'||!e.challenge||e.challenge.policy!=='guide-tower1007-challenge-first5-v1'||
       canonical(r.randomWaves)!==([1901007007,1901007009,1901007010].indexOf(q.questBattleId)>=0?'[0,1]':'[0,1,2]'))throw Error('invalid_tower1007_encounter');
    function draw(){var n=random();if(typeof n!=='number'||!isFinite(n)||n<0||n>=1)throw Error('invalid_random_source');return n;}
    if(q.questBattleId===1901007004||q.questBattleId===1901007008){
      if(!Array.isArray(r.variants)||r.variants.length!==2||r.variants[0].waveList[2].enemyList.length!==2||r.variants[1].waveList[2].enemyList.length!==4)throw Error('invalid_tower1007_wave3');
      var choice=r.variants[Math.floor(draw()*2)];built.native.waveList=clone(choice.waveList);rule=clone(rule);rule.enemyDrops=clone(choice.enemyDrops);
    }else if(r.variants)throw Error('unexpected_tower1007_variants');
    r.randomWaves.forEach(function(wi){var w=built.native.waveList[wi],positions=[1,2,3,4,5,6,7,8,9];
      if(!w||w.boss||w.enemyList.length>5||w.enemyList.some(function(n){return n.posBody;}))throw Error('invalid_tower1007_random_wave');
      w.enemyList.forEach(function(n){var i=Math.floor(draw()*positions.length),pos=positions.splice(i,1)[0];n.pos=pos;n.formationId=100+pos;});
    });
    built.native.waveList.forEach(function(w,wi){w.enemyList.forEach(function(n,ni){n.enemyKey=built.record.id+'-w'+wi+'-e'+ni;});});return rule;
  }
  // Source guides identify these drops but not their original odds. Reuse the
  // same-family local 20% material / 10% CC rule on one physical body only.
  // Currency remains an independent grant, as in observedRewards bundles.
  // The original guide explicitly crosses family names at1003 S4/S5; keep
  // its declared303/305 identities, not a guessed enemy-family substitution.
  function towerStorySupplement(catalog,built,rule,plan,random){
    var r=rule.storySupplement;if(!r)return;
    var q=built.quest,e=catalog.eventTower&&catalog.eventTower.events[q.eventId],gift=q.eventId===1003,
      ordinal=q.questBattleId-(gift?190100300:190103600),id=gift?1003:1036,
      giftId=gift?[401,401,303,305,303,305,402,402,403,403][ordinal-1]:null,
      calendar=gift?'timeline-353':'timeline-387',rewardCode=gift?'GIFT_'+giftId+'_1':'RICHE_300',
      box=gift&&giftId>=400?'BOX_SILVER':'BOX_BRONZE',weight=gift?200:100,
      charId=gift?[7103,7103,7001,7001,7105,7105,7002,7002,7003,7003][ordinal-1]:[7104,7104,7105,7105,7002,7002,7003,7003,7004,7004,7107,7107,7007,7007][ordinal-1],
      currency=gift?'ITEM_EVENT_TOWER_1003_EXCHANGE_1':'ITEM_EVENT_TOWER_1036_EXCHANGE_1_1';
    if(r.policy!=='local-tower-story-supplement-v1'||q.eventId!==id||ordinal<1||ordinal>(gift?10:14)||
        q.sectionId!==(gift?19010030:19010360)||q.sectionIndex!==ordinal||q.questBattleType!=='NORMAL'||
        q.consumeType!=='ITEM'||q.useItemId!=='EVENT_TOWER_'+id+'_KEY'||built.native.scenario.questType!=='TOWER'||
        !e||e.calendarKey!==calendar||r.eventId!==id||r.questBattleId!==q.questBattleId||r.calendarKey!==calendar||
        r.waveIndex!==0||r.enemyIndex!==0||r.charId!==charId||r.miniCharId!==charId*100||
        r.reward!==rewardCode||r.box!==box||r.weight!==weight||r.totalWeight!==1000||
        !q.dropItem1||q.dropItem1.rewardCode2!==rewardCode||rule.policy||rule.additionalDrop||
        !rule.enemyDrops.every(function(choices){return choices.length===1&&choices[0].weight===1000&&choices[0].reward===currency&&choices[0].box==='BOX_GOLD';}))
      throw Error('invalid_tower_story_supplement');
    var enemy=built.native.waveList[0]&&built.native.waveList[0].enemyList[0];
    if(!enemy||enemy.pos!==1||enemy.posBody||enemy.charId!==charId||enemy.miniCharId!==charId*100||enemy.hp<=0||enemy.hp!==enemy.hpStart||enemy.dropItemType!=='BOX_GOLD')
      throw Error('invalid_tower_story_supplement_body');
    if(gift&&(!catalog.tables.gift[giftId]||catalog.tables.gift[giftId].id!==giftId))throw Error('missing_tower_story_gift');
    var draw=random();if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var awarded=draw>=(1000-weight)/1000;
    if(awarded){plan.dropRewards.push(rewardCode);enemy.dropItemType=box;}
    // Internal durable receipt metadata, never a new player-facing label.
    plan.towerStorySupplement={policy:r.policy,eventId:id,questBattleId:q.questBattleId,enemyKey:enemy.enemyKey,
      reward:rewardCode,awarded:awarded,weight:weight,totalWeight:1000,originalProbabilitiesVerified:false};
  }

  // Guides bind CC300 per box; S3 also observes two boxes in one result.
  // Reuse the existing native per-body reward list: S3 can append two separate
  // RICHE_300 codes, the other four one. Each carrier uses the local1036 10%
  // rule, not claimed original odds. Carrier indices are local choices which
  // keep the first body's material lottery and every diary grant independent.
  function towerStoryCurrencySupplement(catalog,built,rule,plan,random){
    var r=rule.storyCurrencySupplement;if(!r)return;
    var q=built.quest,ordinal=q.questBattleId-190100300,
      allowed={3:[7001,303],7:[7002,402],8:[7002,402],9:[7003,403],10:[7003,403]},
      binding=allowed[ordinal],indices=ordinal===3?[1,2]:[1],event=catalog.eventTower&&catalog.eventTower.events[1003];
    if(!binding||r.policy!=='local-tower1003-story-cc300-v1'||q.eventId!==1003||
        q.sectionId!==19010030||q.sectionIndex!==ordinal||q.questBattleType!=='NORMAL'||
        q.consumeType!=='ITEM'||q.useItemId!=='EVENT_TOWER_1003_KEY'||built.native.scenario.questType!=='TOWER'||
        !event||event.calendarKey!=='timeline-353'||r.eventId!==1003||r.questBattleId!==q.questBattleId||r.calendarKey!=='timeline-353'||
        r.waveIndex!==0||r.enemyIndex!==undefined||!Array.isArray(r.enemyIndices)||r.enemyIndices.length!==indices.length||!r.enemyIndices.every(function(n,i){return n===indices[i];})||
        r.charId!==binding[0]||r.miniCharId!==binding[0]*100||r.reward!=='RICHE_300'||r.box!=='BOX_BRONZE'||r.weight!==100||r.totalWeight!==1000||
        !q.dropItem1||q.dropItem1.rewardCode3!=='RICHE_300'||q.dropItem1.rewardCode2!=='GIFT_'+binding[1]+'_1'||
        !plan.towerStorySupplement||plan.towerStorySupplement.questBattleId!==q.questBattleId||
        rule.policy||rule.additionalDrop||!rule.enemyDrops.every(function(choices){return choices.length===1&&choices[0].weight===1000&&choices[0].reward==='ITEM_EVENT_TOWER_1003_EXCHANGE_1'&&choices[0].box==='BOX_GOLD';}))
      throw Error('invalid_tower1003_story_cc300');
    var wave=built.native.waveList[0],enemies=indices.map(function(index){return wave&&wave.enemyList[index];});
    // Validate every existing body before the first supplemental draw.
    enemies.forEach(function(enemy,i){if(!enemy||enemy.pos!==indices[i]+1||enemy.posBody||enemy.charId!==binding[0]||enemy.miniCharId!==binding[0]*100||enemy.hp<=0||enemy.hp!==enemy.hpStart||enemy.dropItemType!=='BOX_GOLD')throw Error('invalid_tower1003_story_cc300_body');});
    var carriers=[],awardedCount=0;
    enemies.forEach(function(enemy,i){
      var draw=random();if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
      var awarded=draw>=0.9;
      if(awarded){plan.dropRewards.push('RICHE_300');enemy.dropItemType='BOX_BRONZE';awardedCount++;}
      carriers.push({enemyKey:enemy.enemyKey,waveIndex:0,enemyIndex:indices[i],awarded:awarded});
    });
    plan.towerStoryCurrencySupplement={policy:r.policy,eventId:1003,questBattleId:q.questBattleId,reward:'RICHE_300',
      awardedCount:awardedCount,carriers:carriers,weight:100,totalWeight:1000,originalProbabilitiesVerified:false};
  }

  // C1/C2/C3/C6 explicitly list CC without an amount. Use the same event's
  // documented CC300 and local10% convention; do not claim original odds.
  // Add one independent lottery, preserving every existing diary/material pool.
  function towerChallengeCurrencySupplement(catalog,built,rule,plan,random){
    var r=rule.challengeCurrencySupplement;if(!r)return;
    var q=built.quest,n=q.questBattleId-1901003000,bindings={1:[3031,303100,2],2:[7001,700100,1],3:[7103,710300,1],6:[3009,300909,1]},b=bindings[n],
      event=catalog.eventTower&&catalog.eventTower.events[1003],pool=rule.enemyDrops&&rule.enemyDrops[0],preview=q.dropItem1;
    if(!b||r.policy!=='local-tower1003-challenge-cc300-v1'||q.eventId!==1003||q.sectionId!==19010031||q.sectionIndex!==n||q.questBattleType!=='NORMAL'||
        q.consumeType!=='ITEM'||q.useItemId!=='EVENT_TOWER_1003_KEY'||built.native.scenario.questType!=='TOWER'||
        !event||event.calendarKey!=='timeline-353'||r.eventId!==1003||r.questBattleId!==q.questBattleId||r.calendarKey!=='timeline-353'||
        r.waveIndex!==0||r.enemyIndex!==0||r.charId!==b[0]||r.miniCharId!==b[1]||r.reward!=='RICHE_300'||r.box!=='BOX_BRONZE'||r.weight!==100||r.totalWeight!==1000||
        !preview||preview['rewardCode'+(n===2||n===3?4:2)]!=='RICHE_300'||rule.policy||rule.additionalDrop||rule.storySupplement||rule.storyCurrencySupplement||
        !pool||pool.length!==1||pool[0].weight!==1000||pool[0].reward!=='ITEM_EVENT_TOWER_1003_EXCHANGE_'+(n===1?2:1)||pool[0].box!=='BOX_GOLD')
      throw Error('invalid_tower1003_challenge_cc300');
    var enemy=built.native.waveList[0]&&built.native.waveList[0].enemyList[0];
    if(!enemy||enemy.pos!==b[2]||enemy.posBody||enemy.charId!==b[0]||enemy.miniCharId!==b[1]||enemy.hp<=0||enemy.hp!==enemy.hpStart||enemy.dropItemType!=='BOX_GOLD')
      throw Error('invalid_tower1003_challenge_cc300_body');
    var draw=random();if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
    var awarded=draw>=0.9;
    if(awarded){plan.dropRewards.push('RICHE_300');enemy.dropItemType='BOX_BRONZE';}
    plan.towerChallengeCurrencySupplement={policy:r.policy,eventId:1003,questBattleId:q.questBattleId,enemyKey:enemy.enemyKey,
      reward:'RICHE_300',awarded:awarded,weight:100,totalWeight:1000,originalAmountVerified:false,originalProbabilitiesVerified:false};
  }

  function cross1072Bind(catalog,q,phaseDefinition,built,plan){
    if(q.questBattleId===5072011){var xs=catalog.cross1072First,es=built.native.waveList[0].enemyList;if(!xs||q.eventId!==1072||q.sectionId!==507201||phaseDefinition.native!==xs.native||q.limitTurn!==99||built.native.battleType!=='NO_CONTINUE'||built.native.waveList.length!==1||es.length!==2||!es.every(function(e,i){return e.hp===2000&&e.hpStart===2000&&e.pos===3+i&&e.align==='FIRE'&&e.charId===7103&&!e.memoriaList.length;}))throw Error('cross1072_encounter_mismatch');plan.cross1072FirstKills=true;}
  }
  // Combat now has four real enemies per story wave; the existing local drop
  // economy and material search still use its three original rolls and pools.
  // Use the old six reward slots, independently of the restored number of live enemies.
  function rerunBoxSlots(q,r){
    if(!r||!r.rerunDropMaster)return authoredDropSlots(r,'RICHE_100');
    if(!isRerunStage(q)||r.rerunDropMaster!==106||r.questBattleId!==q.questBattleId||r.additionalDrop||r.policy||
       q.defaultDropItemId!==106||!q.defaultDropItem||q.defaultDropItem.rewardCode1!=='RICHE_300')return false;
    var gift=null,trial=q.sectionId%100>=90;
    for(var i=1;i<=4;i++){var item=q['dropItem'+i];if(!item)continue;
      if(gift||!trial||item.dropItemId!==q['dropItemId'+i]||!/^GIFT_\d+_1$/.test(item.rewardCode1))return false;gift=item.rewardCode1;}
    return !!gift===trial&&r.enemyDrops.length===6&&r.enemyDrops.every(function(a){
      var cc=a[a.length-1];return cc&&cc.weight===2&&cc.reward==='RICHE_300'&&cc.box==='BOX_BRONZE'&&
        (gift?a.length===3&&a[0].reward===gift&&a[0].weight===5&&a[0].box==='BOX_SILVER'&&a[1].reward===gift&&a[1].weight===3&&a[1].box==='BOX_GOLD':
          a.length===2&&a[0].weight===8&&a[0].reward===null&&a[0].box===null);
    });
  }
  // 1130 predates its source encounter in ordinary saves. Roll the original three
  // slots per wave (including their material families); only the box carriers change.
  function kamihama1130LootWaves(q,n,r){
    var old=r&&r.kamihama1130Economy;if(!old)return null;
    var i=q.sectionIndex,sizes=[[2,2,2,1,3],[2,2,1,2,2,2],[2,1,2,2,3,1,3]][i-1];
    if(q.eventId!==1130||q.sectionId!==513098||!sizes||q.questBattleId!==5130980+i||r.questBattleId!==q.questBattleId||
       n.battleType!=='NO_CONTINUE'||n.scenario.questType!=='DAILYTOWER'||n.waveList.length!==sizes.length||
       !n.waveList.every(function(w,j){return w.field===21181&&w.enemyList.length===sizes[j]&&enemyCount([w])===sizes[j];})||
       !Array.isArray(old)||old.length!==sizes.length||!old.every(function(w){return w.enemyList.length===3&&w.enemyList.every(function(e){
         return e.hp>0&&e.genericValue==='SHEEP'&&e.enemyKindType==='WITCH'&&e.enemySizeType==='SMALL';
       });})||r.enemyDrops.length!==3*sizes.length||r.additionalDrop||!authoredDropSlots(r,'RICHE_100'))throw Error('kamihama1130_loot_scope');
    return old;
  }
  function rerun1117TrialLootWaves(q,n,r){
    var w=r&&r.rerun1117TrialLoot;if(!w)return null;
    var s=q.sectionId,i=q.sectionIndex,shape=s===511790?[[4,4],[3],[4,4],[3],[4,1],[4],[4,1],[4],[4,1],[3]]:s===511795?[[2],[3],[3],[3],[5,1]]:[];
    var live=shape[i-1];
    if(q.eventId!==1117||!live||q.questBattleId!==Number(''+s+i)||r.questBattleId!==q.questBattleId||
       n.battleType!=='QUEST'||n.scenario.questType!=='DAILYTOWER'||n.waveList.length!==live.length||
       !n.waveList.every(function(z,j){return enemyCount([z])===live[j];})||!Array.isArray(w)||w.length!==2||
       !w.every(function(z){return z.enemyList.length===3;})||r.policy||r.additionalDrop||r.enemyDrops.length!==6||!rerunBoxSlots(q,r))throw Error('rerun1117_trial_loot_scope');
    return w;
  }
  function rerunRear13LootWaves(q,n,r){
    var w=r&&r.rerunRear13Loot;if(!w)return null;
    var i=q.sectionIndex,s=q.sectionId,expected=q.eventId===1117&&s===511720&&i>=1&&i<=10?[8,1,1,8,1,1,11,11,8,8][i-1]:
      q.eventId===1127&&((s===512710&&(i===9||i===10))||(s===512720&&i===1))?8:0;
    if(!expected||q.questBattleId!==Number(''+s+i)||q.questBattleId!==r.questBattleId||n.battleType!=='QUEST'||n.scenario.questType!=='DAILYTOWER'||
        enemyCount(n.waveList)!==expected||!Array.isArray(w)||w.length!==2||!w.every(function(z){return z.enemyList.length===3;})||
        r.policy||r.additionalDrop||r.enemyDrops.length!==6||!rerunBoxSlots(q,r))throw Error('rerun_rear13_loot_scope');
    return w;
  }
  function rerun1117FrontLootWaves(q,n,r){
    var w=r&&r.rerun1117FrontLoot;if(!w)return null;
    var i=q.sectionIndex;
    if(q.eventId!==1117||q.sectionId!==511710||i<1||i>10||q.questBattleId!==Number('511710'+i)||r.questBattleId!==q.questBattleId||
        n.battleType!=='QUEST'||n.scenario.questType!=='DAILYTOWER'||n.waveList.length!==2||!Array.isArray(w)||w.length!==2||
        !w.every(function(z,j){return z.enemyList.length===3&&n.waveList[j].enemyList.length===4;})||r.enemyDrops.length!==6||!rerunBoxSlots(q,r))throw Error('rerun1117_front_loot_scope');
    return w;
  }
  function story1082LootWaves(q,n,r){
    var w=r&&r.newyear1082StoryLoot;if(!w)return null;
    var i=q.sectionIndex,boss=i===5||i===10;
    if(q.eventId!==1082||(q.sectionId!==508210&&q.sectionId!==508220)||i<1||i>10||
        q.questBattleId!==Number(''+q.sectionId+i)||r.questBattleId!==q.questBattleId||
        !r.additionalDrop||r.additionalDrop.itemId!=='EVENT_DAILYTOWER_1082_EXCHANGE_1'||r.additionalDrop.policy!=='master-count-lottery-v1'||
        n.battleType!=='QUEST'||n.scenario.questType!=='DAILYTOWER'||n.waveList.length!==(boss?1:2)||
        !n.waveList.every(function(z){return z.enemyList.length===(boss?1:4);})||
        w.length!==2||!w.every(function(z){return z.enemyList.length===3;}))throw Error('newyear1082_story_loot_scope');
    return w;
  }
  function ex1082LootWaves(q,n,r){
    var challenge=r&&r.newyear1082ChallengeLoot;
    if(challenge){
      var ex=q.sectionId===508295&&q.sectionIndex===1,idx=q.sectionIndex;
      if(q.eventId!==1082||!(ex||q.sectionId===508290&&idx>=1&&idx<=10)||
          q.questBattleId!==Number(''+q.sectionId+idx)||r.questBattleId!==q.questBattleId||
          n.battleType!=='QUEST'||n.scenario.questType!=='DAILYTOWER'||n.waveList.length!==2||
          enemyCount([n.waveList[0]])!==(ex?2:4)||enemyCount([n.waveList[1]])!==1||
          challenge.length!==2||!challenge.every(function(z){return z.enemyList.length===3;})||r.policy||!authoredDropSlots({enemyDrops:r.enemyDrops},'RICHE_100')||(!ex&&(!r.additionalDrop||r.additionalDrop.policy!=='master-count-lottery-v1'||r.additionalDrop.itemId!=='EVENT_DAILYTOWER_1082_EXCHANGE_1')))throw Error('1082_challenge_loot_scope');
      return challenge;
    }
    var w=r&&r.newyear1082EXLoot;if(!w)return null;
    if(q.eventId!==1082||q.sectionId!==508295||q.sectionIndex<2||q.sectionIndex>5||q.questBattleId!==5082950+q.sectionIndex||
        r.questBattleId!==q.questBattleId||n.battleType!=='QUEST'||n.scenario.questType!=='DAILYTOWER'||n.waveList.length!==1||
        n.waveList[0].enemyList.length!==2||w.length!==2||!w.every(function(v){return v.enemyList.length===3;})||!towerAuthoredDropSlots(q,r))throw Error('1082_ex_loot_scope');
    return w;
  }
  function trial1142LootWaves(q,n,r){
    var w=r&&r.anniv1142TrialLoot;if(!w)return null;
    var sid=q.sectionId;if(q.eventId!==1142||(sid!==514290&&sid!==514295&&sid!==514298)||r.questBattleId!==q.questBattleId||
        n.scenario.questType!=='DAILYTOWER'||n.battleType!==(sid===514298?'NO_CONTINUE':'QUEST')||
        !Array.isArray(w)||!w.length||!w.every(function(v){return v.enemyList.length===3;})||
        !towerAuthoredDropSlots(q,r))throw Error('anniv1142_trial_loot_scope');
    return w;
  }
  function trial1142LiveCarriers(waves){
    var live=[];waves.forEach(function(w){w.enemyList.forEach(function(e){delete e.dropItemType;
      if(e.hp>0&&(!e.posBody||e.posBody===e.pos))live.push(e);
    });});if(!live.length)throw Error('anniv1142_no_live_reward_carrier');return live;
  }
  function trial1142BoxRank(type){return type==='BOX_GOLD'?3:type==='BOX_SILVER'?2:type==='BOX_BRONZE'?1:0;}
  function story1142LootWaves(q,n,r){
    var w=r&&r.story1142LootSources;if(!w)return null;
    if(q.eventId!==1142||(q.sectionId!==514210&&q.sectionId!==514220)||q.questBattleId!==r.questBattleId||
        n.battleType!=='QUEST'||n.scenario.questType!=='DAILYTOWER'||!Array.isArray(w)||w.length!==2||
        n.waveList.length!==2||!w.every(function(z,i){return z.enemyList.length===3&&n.waveList[i].enemyList.length===4;})||
        !towerAuthoredDropSlots(q,r))throw Error('anniv1142_story_loot_scope');
    return w;
  }
  function story1142VacantSlot(id,wi){
    var n=0;for(var j=0;j<id.length;j++)n=(n*31+id.charCodeAt(j))>>>0;
    return ((n>>>8)+n+wi)%4;
  }
  function makePlan(state,catalog,built,now,random){
    var economy=catalog.battle.economy,definition=catalog.battle.quests[String(built.quest.questBattleId)];
    var phaseDefinition=definitionForPhase(catalog,built.quest,built.repeat,state),rule=phaseDefinition.rewardRules;
    if(built.quest.questBattleId===5072011&&!rule)throw Error('cross1072_first_rewards_unverified');
    if(built.quest.questBattleId===5061021&&!rule)throw Error('quest_reward_rules_incomplete');
    rule=tower1007Encounter(catalog,built,rule,random||Math.random);
    if(!economy||!rule||(!rule.policy&&!Array.isArray(rule.enemyDrops)))throw Error('quest_reward_rules_incomplete');
    var story1082=story1082LootWaves(built.quest,built.native,rule),
        historicalSlots=rerun1117FrontLootWaves(built.quest,built.native,rule)||story1142LootWaves(built.quest,built.native,rule)||(built.native.waveList.length===2&&story1082),trialSlots=kamihama1130LootWaves(built.quest,built.native,rule)||rerun1117TrialLootWaves(built.quest,built.native,rule)||rerunRear13LootWaves(built.quest,built.native,rule)||trial1142LootWaves(built.quest,built.native,rule)||ex1082LootWaves(built.quest,built.native,rule)||(built.native.waveList.length===1&&story1082),
        lootWaves=historicalSlots||trialSlots||built.native.waveList,trialBodies=trialSlots?trial1142LiveCarriers(built.native.waveList):null;
    var count=lootWaves.reduce(function(n,w){return n+w.enemyList.length;},0);
    if(!rule.policy&&rule.enemyDrops.length!==count)throw Error('quest_drop_table_incomplete');
    var rates={EXPP_MAIN:1000,EXPC_MAIN:1000,CC_MAIN:1000,EP_MAIN:1000,YELL_MAIN:1000};
    var until=state.gameUser.startdashCampaignExpiredAt;
    var enhancement=built.native.scenario.questType==='ENHANCEMENT_AROUSAL',starter=until && now<Date.parse(until.replace(/\//g,'-').replace(' ','T')+'Z');
    if(starter && !enhancement){
      Object.keys(rates).forEach(function(k){rates[k]=number(economy.startdashRates[k],k);});
    }
    // Use the admitted support record (not client flags). No-helper retains the
    // indexed tutorial base. Freeze once: resumed/paid battles keep their old plan.
    var rr=built.record||{}, selectedNpc=typeof rr.npcHelpId==='number'&&rr.npcHelpId>0;
    var selectedPlayer=typeof rr.helpUserId==='string'&&rr.helpUserId.length>0;
    var yellBase=selectedNpc||(selectedPlayer&&rr.follow===true&&rr.follower===true)?30:
      selectedPlayer?10:built.noSupportSelected===true?0:number(economy.yellBase,'base_yell');
    var yellRate=built.native.scenario.questType==='MAIN'?rates.YELL_MAIN:1000;
    var q=built.quest,plan={formatVersion:1,exp:Math.floor(number(q.exp,'base_exp')*rates.EXPP_MAIN/1000),
      riche:Math.floor(number(q.riche,'base_riche')*rates.CC_MAIN/1000),yell:Math.floor(yellBase*yellRate/1000),
      cards:{},dropRewards:[],rankTable:clone(economy.rankTable),completedStories:q.startStory?[q.startStory]:[]};
    if(enhancement){
      var rules=catalog.battle.enhancementQuest;
      if(!rules || rules.questBattleIds.indexOf(q.questBattleId)<0 || rules.startdashDropFactor!==2)throw Error('invalid_enhancement_reward_rules');
      plan.enhancementDropFactor=starter?rules.startdashDropFactor:1;
    }
    built.native.waveList.forEach(function(w){
      if(w.storyId && (q.questStoryList||[]).indexOf(w.storyId)>=0 && plan.completedStories.indexOf(w.storyId)<0)plan.completedStories.push(w.storyId);
    });
    built.native.playerList.forEach(function(p){
      if(p.helper)return;
      var bonds=episodeBonds(catalog,built,p);
      plan.cards[String(p.pos)]={exp:Math.floor(number(q.cardExp,'base_card_exp')*rates.EXPC_MAIN/1000),bondsBase:bonds,bondsTotal:Math.floor(bonds*rates.EP_MAIN/1000)};
    });
    // Original WALPURGIS native result rows award no rank/card/episode/CC
    // base rewards despite the generic quest masters carrying those fields.
    if(definition.walpurgisQuestId===q.questBattleId&&q.sectionId===521710&&q.eventId===1217){
      plan.exp=0;plan.riche=0;Object.keys(plan.cards).forEach(function(k){plan.cards[k]={exp:0,bondsBase:0,bondsTotal:0};});
    }
    // Freeze completion rules alongside rewards before combat. Settlement must
    // not pick up a different unlock graph from a later catalog update.
    var sectionRule=catalog.battle.sectionRules && catalog.battle.sectionRules[String(q.sectionId)];
    if(sectionRule){
      if(sectionRule.sectionId!==q.sectionId||!Array.isArray(sectionRule.requiredQuestIds)||!sectionRule.requiredQuestIds.length)
        throw Error('invalid_section_completion_rule');
      if(sectionRule.requiredQuestIds.indexOf(q.questBattleId)>=0)plan.sectionRule=clone(sectionRule);
      else{
        // HARD variants share the same section master, but are not members of
        // its declared NORMAL completion set. They grant their own first/mission
        // rewards, not another normal-section reward or chapter unlock.
        if(q.questBattleType!=='HARD'||!sectionRule.requiredQuestIds.every(function(id){
          var required=master(catalog,'questBattle',id);
          return required.sectionId===q.sectionId&&required.questBattleType==='NORMAL';
        }))throw Error('unrelated_section_completion_quest');
      }
    }
    var history=storyAwardHistory(state,catalog,q,built.native.scenario,plan.sectionRule);
    if(history)plan.storyAwardHistory=history;
    var original1065=rebel1065Victory(catalog,q,phaseDefinition,built.native);
    if(original1065)plan.victoryRule=original1065;
    cross1072Bind(catalog,q,phaseDefinition,built,plan);

    if(q.questBattleId===5061021){var b2=catalog.bell1061Second;if(!b2||b2.hash!==BELL_SECOND||!bellSecondBindings(q,built.native)||phaseDefinition.native!==b2.native)throw Error('bell1061_second_encounter_mismatch');plan.bell1061SecondDamage={source:BELL_SECOND,kind:'TOTAL_DAMAGE',goal:25000};}

    if(q.questBattleId===5061011&&catalog.bell1061First){if(q.eventId!==1061||q.sectionId!==506101||q.limitTurn!==3||built.native.battleType!=='NO_CONTINUE'||built.native.waveList.length!==1||enemyCount(built.native.waveList)!==3)throw Error('bell1061_encounter_mismatch');plan.victoryRule={policy:'bell1061-three-or-elimination-v1',questBattleId:5061011,sectionId:506101,turnLimit:3};}

    var victory=phaseDefinition.victoryRule;
    if(victory){
      if(victory.policy!=='survive-turn-limit-v1'||victory.questBattleId!==q.questBattleId||
          !growth.integer(victory.turnLimit)||victory.turnLimit<=0||q.limitTurn!==victory.turnLimit||
          built.native.scenario.limitTurn!==victory.turnLimit||(built.native.scenario.questType!=='MAIN'&&
          !(phaseDefinition.walpurgisQuestId===5217104&&q.questBattleId===5217104&&q.sectionId===521710&&q.eventId===1217&&built.native.scenario.questType==='PUELLA_RAID')))
        throw Error('invalid_survival_victory_rule');
      plan.victoryRule=clone(victory);
    }
    if(rule.policy==='mirror-finale-gold-bundle-v1'){
      if(q.sectionId!==103305||phaseDefinition.mirrorFinale!==q.questBattleId-1033050||rule.questBattleId!==q.questBattleId||built.native.waveList.length!==1||built.native.battleType!=='NO_CONTINUE'||!codes(q.firstClearRewardCodes).length)throw Error('mirror_fifth_reward_contract');
      var boxes=built.native.waveList[0].enemyList.filter(function(e){return e.dropItemType;});
      if(boxes.length!==1||boxes[0].pos!==rule.bodyPos||boxes[0].posBody||boxes[0].dropItemType!=='BOX_GOLD')throw Error('mirror_fifth_body_box');
      if(built.repeat||(history&&history.firstAt))delete boxes[0].dropItemType;
      if(q.questBattleId===1033056 && built.native.waveList[0].storyId==='103305-15_eP5wU' && (q.questStoryList||[]).indexOf('103305-15')>=0 && plan.completedStories.indexOf('103305-15')<0)plan.completedStories.push('103305-15');
      return plan;
    }
    var index=0;random=random||Math.random;
    if(rule.additionalDrop){
      plan.dropRewards=additionalDrops(catalog,q,rule,random);
      plan.additionalDrop={policy:rule.additionalDrop.policy,itemId:q.addDropItemId,weightsFromQuestMaster:true};
      if(rule.additionalDrop.localReconstruction){plan.additionalDrop.localReconstruction=clone(rule.additionalDrop.localReconstruction);plan.additionalDrop.originalProbabilitiesVerified=false;}
      equipmentDropBonus(catalog,built,plan);
    }
    if(rule.policy==='nanoha1096-native-first-local-v1'){
      var second=q.questBattleId===5096021,is21=([5096041,5096042,5096043].indexOf(q.questBattleId)>=0),bound=catalog.nanoha1096Opening&&(is21?(q.questBattleId===5096041?catalog.nanoha1096Opening.area21:catalog.nanoha1096Opening.area21.upper[q.questBattleId]):second?catalog.nanoha1096Opening.area12:catalog.nanoha1096Opening);
      if(!second&&!is21&&q.questBattleId!==5096011||q.eventId!==1096||q.sectionId!==(is21?509604:second?509602:509601)||!bound||phaseDefinition.native!==bound.native||built.native.battleType!=='NO_CONTINUE'||q.limitTurn!==(is21?10:99)||count!==(q.questBattleId===5096043?20:q.questBattleId===5096042?8:is21?5:second?4:8)||q.parameterMap.WAVE_LIMIT_DROP!=='106301')throw Error('nanoha1096_plan_scope');
      if(q.questBattleId===5096042){plan.nanoha1096First={policy:'master-medals-only-v1',size:count,awarded:false};return plan;}
      master(catalog,'gift',302);var draw=random();if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
      plan.nanoha1096First={policy:'local-one-completion-gift-v1',size:count,awarded:draw<0.25};if(draw<0.25)plan.dropRewards.push('GIFT_302_1');return plan;
    }
    if(rule.policy==='observed-first-clear-rewards-v2'||rule.policy==='observed-repeat-rewards-v1'||rule.policy==='master-first-observed-same-quest-v1'||rule.policy==='master-first-observed-main-hard-v1'||rule.policy==='scene0-observed-rewards-v1'||rule.policy==='event-witch-observed-rewards-v1'||rule.policy==='daily-tower-observed-rewards-v1'||rule.policy==='walpurgis-observed-rewards-v1'){observedRewards(state,catalog,built,rule,plan,rates,random);return plan;}
    if(rule.policy){observedTutorialDrops(state,catalog,built,rule,plan,rates,random);return plan;}
    var materials=authoredLocalMaterials(catalog,built,phaseDefinition,rule);
    lootWaves.forEach(function(wave,wi){
      // Three pre-existing draws feed four live units. Rotate the vacant display slot
      // between admissions without consuming the player's reward/voice random stream.
      var skip=historicalSlots?story1142VacantSlot(built.record.id,wi):-1;
      wave.enemyList.forEach(function(enemy,ei){
      var carrier=historicalSlots?built.native.waveList[wi].enemyList[ei+(ei>=skip?1:0)]:enemy;
      // Result codes retain every rolled item, in order. A live body can
      // display only one box: show the highest grade of its assigned rolls.
      if(rule.kamihama1130Economy||(rule.rerun1117TrialLoot&&built.native.waveList.length===2)){
        // Keep each original wave's three rolls in that wave, including waves with only one live body.
        var live=built.native.waveList[wi].enemyList.filter(function(e){return e.hp>0&&(!e.posBody||e.posBody===e.pos);});
        carrier=live[Math.floor((ei*live.length+story1142VacantSlot(built.record.id,wi)%Math.min(3,live.length))/3)];
      }else if(rule.rerunRear13Loot&&built.native.waveList.length===2){
        // Both restored waves have at least three live enemies. Keep each wave's three local rolls in that wave.
        var bodies=built.native.waveList[wi].enemyList;
        carrier=bodies[Math.floor((ei*bodies.length+story1142VacantSlot(built.record.id,wi)%3)/3)];
      }else if(trialBodies)carrier=trialBodies[Math.floor((index*trialBodies.length+story1142VacantSlot(built.record.id,0)%Math.min(count,trialBodies.length))/count)];
      else delete carrier.dropItemType;
      var choices=rule.enemyDrops[index++],total=0;
      if(!Array.isArray(choices)||!choices.length)throw Error('quest_drop_table_incomplete');
      choices.forEach(function(choice){total=add(total,choice.weight,'drop_weight');});
      if(total<=0)throw Error('invalid_drop_weights');
      var draw=random();if(typeof draw!=='number'||!isFinite(draw)||draw<0||draw>=1)throw Error('invalid_random_source');
      var pick=draw*total,selected;
      choices.some(function(choice){pick-=choice.weight;if(pick<0){selected=choice;return true;}return false;});
      // The accepted reconstructed scope remains eligible, including unknown
      // families. Both established material groups remain eligible, now 50/30.
      if(materials&&enemy.hp>0){
        var materialPool=localMaterialPool(catalog,q,enemy,true);
        selected=localMaterialChoice(catalog,enemy,choices[0],materialPool,draw,plan);
      }else if(enemy.hp>0&&localMissingMain(built,phaseDefinition,rule)){
        var missingPool=localMaterialPool(catalog,q,enemy,false);
        if(missingPool){var extra=localMaterialChoice(catalog,enemy,{reward:null,box:null},missingPool,draw,plan);
          if(extra.reward){if(selected.reward)plan.dropRewards.push(selected.reward);selected=extra;}}
      }
      if(selected.reward){
        if(typeof selected.reward!=='string'||!/^BOX_(BRONZE|SILVER|GOLD)$/.test(selected.box))throw Error('invalid_drop_definition');
        plan.dropRewards.push(selected.reward);
        if(!trialBodies||trial1142BoxRank(selected.box)>trial1142BoxRank(carrier.dropItemType))carrier.dropItemType=selected.box;
      }
    });});
    towerStorySupplement(catalog,built,rule,plan,random);
    towerStoryCurrencySupplement(catalog,built,rule,plan,random);
    towerChallengeCurrencySupplement(catalog,built,rule,plan,random);
    return plan;
  }
  function rank(s,plan,catalog){
    var g=s.gameUser,table=plan.rankTable,oldLevel=number(g.level,'rank'),level=oldLevel;
    if(!table)throw Error('rank_table_missing');
    g.exp=add(g.exp,plan.exp,'rank_exp');
    function checked(row){if(!row||!growth.integer(row.currentExp)||!growth.integer(row.nextExp)||row.currentExp<0||row.nextExp<=row.currentExp||!growth.integer(row.maxAp)||row.maxAp<=0)throw Error('invalid_rank_table');return row;}
    // Older pending encounters froze a sparse rank table. A later, source-backed
    // catalog can supply missing rows without rebuilding the reward plan or
    // rerolling EXP, currency, drops, missions, or paid continues. Existing
    // frozen rows remain authoritative; an older catalog is still usable.
    var current=catalog&&catalog.battle&&catalog.battle.economy&&catalog.battle.economy.rankTable,
      currentChecked=false,own=Object.prototype.hasOwnProperty;
    function missingRow(nextLevel){
      if(!current||!own.call(current,String(nextLevel)))return null;
      // Require the settlement's starting rank as an anchor, and agreement on every row
      // shared by the two versions. Do not bridge contradictory master data.
      if(!own.call(current,String(oldLevel)))throw Error('rank_table_incomplete');
      if(!currentChecked){
        Object.keys(table).forEach(function(key){
          if(!own.call(current,key))return;
          var frozen=checked(table[key]),known=checked(current[key]);
          if(frozen.currentExp!==known.currentExp||frozen.nextExp!==known.nextExp||frozen.maxAp!==known.maxAp)
            throw Error('rank_table_conflict');
        });
        currentChecked=true;
      }
      // Borrow immutable master data only for this transaction. A failure at
      // any later rank leaves the persisted pending plan and all rewards intact.
      return current[String(nextLevel)];
    }
    // The frozen table can also omit the already-current rank after a prior recovery.
    var row=table[String(level)]||missingRow(level);
    if(!row)throw Error('rank_table_missing');
    row=checked(row);
    if(g.exp<row.currentExp)throw Error('invalid_rank_state');
    while(g.exp>=row.nextExp){
      level++;var priorNext=row.nextExp;row=table[String(level)]||missingRow(level);if(!row)throw Error('rank_table_incomplete');row=checked(row);if(row.currentExp!==priorNext)throw Error('discontinuous_rank_table');
      var ap=one(s.userStatusList,'statusId','ACP'),max=one(s.userStatusList,'statusId','MAX_ACP');
      max.point=number(row.maxAp,'max_ap');ap.point=add(ap.point,max.point,'ap');
    }
    g.level=level;g.totalExpForCurrentLevel=row.currentExp;g.totalExpForNextLevel=row.nextExp;
  }
  // The original section reward requires ten genuine clears, not imported flags.
  // Retained first5 durable result receipts are migrated before their eight-row
  // retry cache rolls over; no absent history is manufactured.
  function tower1007History(profile,catalog,rule,stamp){
    var s=profile.state,ids=[1901007001,1901007002,1901007003,1901007004,1901007005,1901007006,1901007007,1901007008,1901007009,1901007010],uid=s.gameUser.userId,e=catalog.eventTower&&catalog.eventTower.events[1007];
    if(rule.policy!=='tower1007-proven-all10-v1'||rule.sectionId!==19010071||rule.eventId!==1007||rule.calendarKey!=='timeline-358'||rule.clearRewardCode!=='PIECE_1138_1'||canonical(rule.requiredQuestIds)!==canonical(ids)||!e||e.calendarKey!==rule.calendarKey||!e.challenge||!e.challenge.secondBatch||e.challenge.secondBatch.policy!=='guide-tower1007-challenge-last5-v1')throw Error('invalid_tower1007_completion_contract');
    var p=profile.tower1007ChallengeProgress;
    if(!p)p=profile.tower1007ChallengeProgress={version:1,policy:rule.policy,userId:uid,eventId:1007,calendarKey:rule.calendarKey,clears:{},rewarded:false};
    if(p.version!==1||p.policy!==rule.policy||p.userId!==uid||p.eventId!==1007||p.calendarKey!==rule.calendarKey||!p.clears||typeof p.clears!=='object'||Array.isArray(p.clears)||typeof p.rewarded!=='boolean')throw Error('invalid_tower1007_completion_history');
    Object.keys(p.clears).forEach(function(k){var r=p.clears[k];if(ids.indexOf(Number(k))<0||!r||r.questBattleId!==Number(k)||typeof r.battleId!=='string'||!r.battleId||r.userId!==uid||r.eventId!==1007||r.calendarKey!==rule.calendarKey||r.outcome!=='SUCCESSFUL')throw Error('invalid_tower1007_clear_proof');});
    (profile.battleReceipts||[]).forEach(function(receipt){
      var rows=receipt.response&&receipt.response.userQuestBattleResultList;if(receipt.responseVersion!==2||!rows||rows.length!==1)return;var r=rows[0],q=catalog.tables.questBattle[r.questBattleId];
      if(ids.slice(0,5).indexOf(r.questBattleId)<0||p.clears[r.questBattleId]||!q||q.eventId!==1007||q.sectionId!==19010071||r.userId!==uid||r.id!==receipt.id||r.battleType!=='QUEST'||r.questBattleStatus!=='SUCCESSFUL'||typeof receipt.requestKey!=='string')return;
      var request;try{request=JSON.parse(receipt.requestKey);}catch(ignore){return;}
      if(!request||request.userQuestBattleResultId!==receipt.id||request.result!=='SUCCESSFUL'||request.failedType!=='NONE'||!Array.isArray(request.enemyList)||!request.enemyList.length||!request.enemyList.every(function(n){return typeof n.enemyKey==='string'&&n.enemyKey.indexOf(receipt.id+'-w')===0&&n.hpRemain===0;})||request.killNum!==r.enemyNum||request.totalTurn!==r.turns)return;
      var period=profile.towerHistory&&profile.towerHistory.periods&&profile.towerHistory.periods[rule.calendarKey];if(!period||period.userId!==uid||period.eventId!==1007||period.calendarKey!==rule.calendarKey||period.spentKeys<q.needItemNum)return;
      p.clears[r.questBattleId]={questBattleId:r.questBattleId,battleId:receipt.id,userId:uid,eventId:1007,calendarKey:rule.calendarKey,outcome:'SUCCESSFUL',source:'retained-durable-result-v2',recordedAt:stamp};
    });
    return p;
  }
  function tower1007Proof(profile,catalog,active,rule,stamp){
    var p=tower1007History(profile,catalog,rule,stamp),uid=profile.state.gameUser.userId,t=active.tower;
    if(!t||t.eventId!==1007||t.calendarKey!==rule.calendarKey||t.debited!==true||active.quest.eventId!==1007||active.quest.sectionId!==19010071||rule.requiredQuestIds.indexOf(active.quest.questBattleId)<0)throw Error('invalid_tower1007_paid_clear');
    if(!p.clears[active.quest.questBattleId])p.clears[active.quest.questBattleId]={questBattleId:active.quest.questBattleId,battleId:active.id,userId:uid,eventId:1007,calendarKey:rule.calendarKey,outcome:'SUCCESSFUL',source:'paid-native-settlement',recordedAt:stamp};
    return p;
  }
  // The raw catalogue used local aliases for three JP sections. Do not infer a
  // promise from the reward string alone or let a later edition use this matrix.
  var verifiedTowerMax={};
  function checkedTowerSection(c,active,rule,def){
    var id=rule.sectionId,eid,pid;
    if(id===505410){eid=1054;pid=1329;}else if(id===508210){eid=1082;pid=1446;}
    else if(id===508710){eid=1087;pid=1461;}
    else if(id===511720){eid=1117;pid=1439;}
    else if(id===512720){eid=1127;pid=1531;}else return false;
    var old='ITEM_PRESENTED_MONEY_10',prize=(id===505410?'PIECE_':'MAXPIECE_')+pid+'_1',live=c.battle.sectionRules[id],q=active.quest,ids=[];
    for(var i=1;i<=10;i++)ids.push(Number(''+id+i));
    var allowed=function(code){return code===old||code===prize;};
    var valid=live&&q.sectionId===id&&q.eventId===eid&&ids[q.sectionIndex-1]===q.questBattleId&&def.sectionId===id&&
      def.eventId===eid&&def.questType==='DAILYTOWER'&&def.parameter==='DAILYTOWERTYPE=NORMAL'&&allowed(rule.clearRewardCode)&&allowed(def.clearRewardCode);
    if(valid){
      var shape={sectionId:id,requiredQuestIds:ids,clearRewardCode:rule.clearRewardCode,unlock:{chapterIds:[],sectionIds:[],questBattleIds:[]}};
      valid=canonical(rule)===canonical(shape);shape.clearRewardCode=def.clearRewardCode;valid=valid&&canonical(live)===canonical(shape);
    }
    if(!valid){if(id!==508210)throw Error('section_reward_definition_changed');return false;}
    return id!==505410&&rule.clearRewardCode===prize?verifiedTowerMax:true;
  }
  var verified1142Max={};
  function checked1142Section(c,a,rule,def){
    var id=rule.sectionId,q=a.quest,info;
    var kamihama=def.eventId===1130||q.eventId===1130,edition=kamihama?1130:1142;
    if(q.eventId!==edition&&def.eventId!==edition)return false;
    if(kamihama&&id!==513098)return false;
    switch(id){
    case 514210:info=[10,'NORMAL',1,'ITEM_HOME_EV_1142_20692_1'];break;
    case 514220:info=[10,'NORMAL',2,'MAXPIECE_1661_1'];break;
    case 514290:info=[10,'CHALLENGE',1,'ITEM_PRESENTED_MONEY_20'];break;
    case 514295:info=[5,'EXCHALLENGE',1,'ITEM_PRESENTED_MONEY_20'];break;
    case 513098:
    case 514298:info=[3,'ENDLESSCHALLENGE',1,'ITEM_GACHA_TICKET_1'];break;
    default:return false;
    }
    var old='ITEM_PRESENTED_MONEY_10',live=c.battle.sectionRules[id],tower=c.dailyTowerEvents&&c.dailyTowerEvents[edition];
    if(!tower||!tower.event||tower.event.eventId!==edition||!Array.isArray(tower.sectionIds)||tower.sectionIds.indexOf(id)<0){
      tower=c.dailyTower;
    }
    function reject(){throw Error('section_reward_definition_changed');}
    if(!tower||!tower.event||tower.event.eventId!==edition||!Array.isArray(tower.sectionIds)||tower.sectionIds.indexOf(id)<0||
       q.eventId!==edition||def.eventId!==edition||def.sectionId!==id||q.sectionId!==id||
       def.questType!=='DAILYTOWER'||def.parameter!=='DAILYTOWERTYPE='+info[1]||def.genericIndex!==info[2]||
       a.phase!=='LOTTERY'||!a.record||a.record.id!==a.id||a.record.questBattleId!==q.questBattleId||
       a.record.questBattleStatus!=='LOTTERY'||!growth.integer(a.usedAp)||a.usedAp<0||a.record.usedAp!==a.usedAp||
       !live||(def.clearRewardCode!==old&&def.clearRewardCode!==info[3])||
       (rule.clearRewardCode!==old&&rule.clearRewardCode!==info[3]))reject();
    if(kamihama&&(!isKamihama1130(q)||!rules1142(q)||rule.clearRewardCode!==(rules1142(q).newRules?info[3]:old)))reject();
    var ids=[];for(var i=1;i<=info[0];i++){
      var battleId=Number(''+id+i),battle=master(c,'questBattle',battleId);
      if(battle.questBattleId!==battleId||battle.eventId!==edition||battle.sectionId!==id||battle.sectionIndex!==i)reject();
      ids.push(battleId);
    }
    if(!growth.integer(q.sectionIndex)||ids[q.sectionIndex-1]!==q.questBattleId)reject();
    var expected={sectionId:id,requiredQuestIds:ids,clearRewardCode:rule.clearRewardCode,unlock:{chapterIds:[],sectionIds:[],questBattleIds:[]}};
    if(canonical(rule)!==canonical(expected))reject();
    expected.clearRewardCode=def.clearRewardCode;
    if(canonical(live)!==canonical(expected))reject();
    return id===514220&&rule.clearRewardCode===info[3]?verified1142Max:true;
  }
  // 1130 normal story. Only honor the two exact contracts for the same owned,
  // paid section. New starts carry a marker inside their immutable rule. Old
  // starts predate it. This applies both on upgrade and on a directed return.
  function checkedStory1130(c,a,rule,def,owner){
    var index=rule.sectionId-513000,all=['MAXPIECE_1614_1','ITEM_CURE_AP_50_2','ITEM_COMPOSE_ITEM_ALL_PP_50','RICHE_500000','GIFT_551_1','ITEM_PRISM_10',null,'ITEM_HOME_EV_1130_31081_1'];
    if(index<1||index>8||!all[index-1])return false;
    function reject(){throw Error('section_reward_definition_changed');}
    var id=rule.sectionId,e=c.dailyTowerEvents&&c.dailyTowerEvents[1130],q=a.quest;
    if(!e||!e.event||e.event.eventId!==1130||e.sectionIds.indexOf(id)<0||def.eventId!==1130||def.sectionId!==id||def.questType!=='DAILYTOWER'||
       def.parameter!=='DAILYTOWERTYPE=NORMAL'||def.genericIndex!==index||a.phase!=='LOTTERY'||!a.record||a.record.userId!==owner||
       a.record.id!==a.id||a.record.questBattleStatus!=='LOTTERY'||a.record.questBattleId!==q.questBattleId||a.usedAp!==a.record.usedAp||
       q.eventId!==1130||q.sectionId!==id||q.questBattleType!=='NORMAL'||!growth.integer(q.sectionIndex))reject();
    var ids=[],count=index===1?8:2;for(var j=1;j<=count;j++)ids.push(id*10+j);
    if(ids[q.sectionIndex-1]!==q.questBattleId||!e.quests[q.questBattleId])reject();
    var prior='ITEM_PRESENTED_MONEY_10',award=all[index-1],live=c.battle.sectionRules[id];
    function matches(r,code){
      if(!r||(code!==prior&&code!==award))return false;
      var expected={sectionId:id,requiredQuestIds:ids,clearRewardCode:code,unlock:{chapterIds:[],sectionIds:[],questBattleIds:[]}};
      if(code===award)expected.kamihama1130StoryReward=1;
      return canonical(r)===canonical(expected);
    }
    if(!matches(rule,rule.clearRewardCode)||!matches(live,def.clearRewardCode))reject();
    return index===1&&rule.clearRewardCode===award?verifiedTowerMax:true;
  }
  // The promise belongs to this paid run, not the catalogue on the day of settlement.
  function checkedPeriodSection(c,a,r,def,owner){
    var id=r.sectionId;
    var eid=Math.floor(id/100)-4000,piece=0,index=2;
    switch(id){
      case 512020:piece=1577;break;
      case 513410:piece=1625;index=1;break;
      case 513420:piece=1626;break;
      case 513520:piece=1631;break;
      case 513720:piece=1641;break;
      case 512098:case 513498:case 513798:index=1;break;
      default:return false;
    }
    var count=piece?10:3,award=piece?'MAXPIECE_'+piece+'_1':'ITEM_GACHA_TICKET_1',
      old='ITEM_PRESENTED_MONEY_10',q=a.quest,e=c.dailyTowerEvents&&c.dailyTowerEvents[eid],live=c.battle.sectionRules[id],ids=[];
    function reject(){throw Error('section_reward_definition_changed');}
    if(!e||!e.event||e.event.eventId!==eid||e.sectionIds.indexOf(id)<0||q.eventId!==eid||q.sectionId!==id||
       def.eventId!==eid||def.sectionId!==id||def.questType!=='DAILYTOWER'||def.genericIndex!==index||def.parameter!=='DAILYTOWERTYPE='+(piece?'NORMAL':'ENDLESSCHALLENGE')||
       a.phase!=='LOTTERY'||!a.record||a.record.userId!==owner||a.record.questBattleStatus!=='LOTTERY'||a.record.id!==a.id||a.record.questBattleId!==q.questBattleId||
       a.record.usedAp!==a.usedAp||!growth.integer(a.usedAp)||a.usedAp<0)reject();
    for(var i=1;i<=count;i++)ids.push(Number(''+id+i));
    if(!growth.integer(q.sectionIndex)||ids[q.sectionIndex-1]!==q.questBattleId||!e.quests[q.questBattleId])reject();
    function matches(rule,code){
      if(!rule||(code!==old&&code!==award))return false;
      var shape={sectionId:id,requiredQuestIds:ids,clearRewardCode:code,unlock:{chapterIds:[],sectionIds:[],questBattleIds:[]}};
      if(code===award)shape[eid===1120?'winter1120SectionAward':'summer2021SectionAward']=1;
      return canonical(rule)===canonical(shape);
    }
    if(!matches(r,r.clearRewardCode)||!matches(live,def.clearRewardCode))reject();
    return piece&&r.clearRewardCode===award?verifiedTowerMax:true;
  }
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
  // The short stamps of these specific editions refer to single-year events.
  function earnedOpening(definition){
    var d=definition.openDate;
    if((definition.eventId===1069||definition.eventId===1098)&&typeof d==='string'&&/^\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(d))
      return (definition.eventId===1069?'2019/':'2020/')+d;
    if(definition.eventId===1054&&definition.sectionId===505490&&d==='03/25 17:00:00')return '2019/'+d;
    if(definition.eventId===1014&&definition.sectionId===501402&&d==='02/05 17:00:00')return '2018/'+d;
    return d;
  }
  function completeSection(profile,catalog,active,plan,row,response,stamp,changed,now,first){
    var s=profile.state;
    var rule=plan.sectionRule;if(!rule)return;
    if(rule.sectionId!==active.quest.sectionId||!Array.isArray(rule.requiredQuestIds)||!rule.requiredQuestIds.length)throw Error('invalid_section_completion_rule');
    var required={};rule.requiredQuestIds.forEach(function(id){
      if(!growth.integer(id)||required[id]||master(catalog,'questBattle',id).sectionId!==rule.sectionId)throw Error('invalid_section_completion_quest');required[id]=true;
    });
    if(!required[active.quest.questBattleId])throw Error('unrelated_section_completion_quest');
    var towerProof=rule.policy==='tower1007-proven-all10-v1'?tower1007Proof(profile,catalog,active,rule,stamp):null;
    if(towerProof&&(towerProof.rewarded||!rule.requiredQuestIds.every(function(id){return !!towerProof.clears[id];})))return;
    if(!rule.requiredQuestIds.every(function(id){return one(s.userQuestBattleList,'questBattleId',id).cleared===true;}))return;
    var section=one(s.userSectionList,'sectionId',rule.sectionId),definition=master(catalog,'section',rule.sectionId);
    // Challenge 11 is independently dated. The first ten switch only the
    // original caption, not admission. Challenge sections step by one even
    // where the same edition's NORMAL sections step by ten.
    var headerTen=[1010,1021,1028,1030,1040,1045,1054].indexOf(active.quest.eventId)>=0&&
        definition.eventId===active.quest.eventId&&rule.sectionId===(4000+active.quest.eventId)*100+90&&
        definition.parameter==='DAILYTOWERTYPE=CHALLENGE'&&!definition.openConditionSectionId,
        expectedTab=headerTen?'DAILYTOWERTYPE=CHALLENGE':'DAILYTOWERTYPE=NORMAL';
    if(section.cleared===true&&!towerProof){
      // Only a real repeat of this edition's paid/started finale can
      // date the menu after a first win that landed across the closing second.
      var edition=active.quest.eventId,duo=typeof edition==='number'&&pairedSequence[edition],origin=duo?duo[0]:edition===1124?512410:(4000+edition)*100+1,
          serialReplay=headerTen||!!duo||edition===1011||edition===1056||edition===1091||edition===1108||edition===1124,
          witness=serialReplay?section.cnSequentialDailyFirst:section.cnPairStoryFirst,
          front=serialReplay?rule.sectionId:origin+9,step=headerTen?1:duo?duo[1]-duo[0]:serialReplay&&edition!==1124?1:10,
          ev=catalog.dailyTowerEvents&&catalog.dailyTowerEvents[edition],
          length=edition===1097?9:10;
      if(serialReplay&&witness){
        var schedules=ev&&Array.isArray(ev.schedule)&&ev.schedule.filter(function(sched){
          return sched.sectionId===front&&sched.parameter===expectedTab&&sched.openDate===definition.openDate;
        });
        if(!schedules||schedules.length!==1||!Number.isSafeInteger(schedules[0].questNum)||schedules[0].questNum<1)return;
        length=schedules[0].questNum;
        if(headerTen?length!==10:duo&&length!==pairCount(duo,front))return;
      }
      var finale=Number(''+front+length);
      if(!first&&witness&&(serialReplay||[1046,1057,1064,1067,1071,1080,1082,1087,1097,1100,1105,1107,1111,1114,1117,1125,1126,1134,1135,1136,1137].indexOf(edition)!==-1)&&
         rule.sectionId===front&&active.quest.questBattleId===finale&&active.quest.questBattleType==='NORMAL'&&
         active.quest.sectionIndex===length&&definition.sectionId===front&&definition.eventId===edition&&
         definition.parameter===expectedTab&&
         (serialReplay&&!headerTen&&front!==origin?front>origin&&definition.openConditionSectionId===front-step:!definition.openConditionSectionId)&&
         rule.requiredQuestIds.length===length&&rule.requiredQuestIds.every(function(id,i){return id===Number(''+front+(i+1));})){
        var back=catalog.tables.section[front+step],
            fin=one(s.userQuestBattleList,'questBattleId',finale),clock=profile.contentClock;
        if(ev&&ev.event&&ev.event.eventId===edition&&typeof ev.event.endAt==='string'&&back&&back.eventId===edition&&
           back.sectionId===front+step&&(headerTen?!back.openConditionSectionId:back.openConditionSectionId===front)&&back.parameter===definition.parameter&&
           section.userId===s.gameUser.userId&&witness.user===section.userId&&witness.event===edition&&
           witness.section===front&&witness.quest===finale&&witness.wall===section.clearedAt&&witness.wall===fin.firstClearedAt&&
           typeof witness.at==='string'&&witness.at>ev.event.endAt&&fin.userId===witness.user&&fin.cleared===true&&
           Number.isSafeInteger(fin.clearCount)&&fin.clearCount>=2&&fin.lastClearedAt===stamp&&stamp>=witness.wall&&
           clock&&clock.version===1&&clock.mode==='historical'&&Number.isSafeInteger(clock.selectedAt)&&
           Number.isSafeInteger(clock.anchor)&&Number.isSafeInteger(now)&&now>=clock.selectedAt){
          var msReplay=clock.anchor+(now-clock.selectedAt);
          if(Number.isSafeInteger(msReplay)&&msReplay>=0&&msReplay<=4102444800000){
            var when=time(msReplay),prior=witness.inPeriodReplay;
            if(when>=earnedOpening(definition)&&when>=ev.event.startAt&&when<=ev.event.endAt&&
               (!prior||prior.user===witness.user&&prior.quest===finale&&prior.firstWall===witness.wall&&when<prior.at))
              witness.inPeriodReplay={user:witness.user,quest:finale,firstWall:witness.wall,receipt:active.id,wall:stamp,at:when,count:fin.clearCount};
          }
        }
      }
      return;
    }
    var periodAward=checkedPeriodSection(catalog,active,rule,definition,s.gameUser.userId),story1130=checkedStory1130(catalog,active,rule,definition,s.gameUser.userId),anniv1142=checked1142Section(catalog,active,rule,definition),towerSection=checkedTowerSection(catalog,active,rule,definition);
    if(definition.clearRewardCode!==rule.clearRewardCode){
      // Honor only this edition's precisely matching, already-frozen older reward promise.
      // Existing cleared sections return above; they are never retroactively re-awarded.
      var archive=catalog.battle.festival1093SectionAwards,prior=archive&&archive.previous[rule.sectionId];
      // 1057: before the correction, a paid battle froze the whole ten-quest promise.
      // Settle that one exact old promise without re-awarding any previously cleared section.
      var front1057=false;
      if(active.quest.eventId===1057&&definition.eventId===1057&&definition.sectionId===505710&&
         definition.questType==='DAILYTOWER'&&definition.parameter==='DAILYTOWERTYPE=NORMAL'&&
         definition.clearRewardCode==='PIECE_1342_1'&&rule.sectionId===505710){
        var expected1057={sectionId:505710,requiredQuestIds:[5057101,5057102,5057103,5057104,5057105,5057106,5057107,5057108,5057109,50571010],
          clearRewardCode:'ITEM_PRESENTED_MONEY_10',unlock:{chapterIds:[],sectionIds:[],questBattleIds:[]}};
        front1057=canonical(rule)===canonical(expected1057);
        expected1057.clearRewardCode='PIECE_1342_1';
        front1057=front1057&&canonical(catalog.battle.sectionRules[505710])===canonical(expected1057);
      }
      var ny=catalog.battle.newyear1082LateReward,late1082=false;
      if(ny&&ny.policy==='newyear1082-late-background-v1'&&rule.sectionId===508220&&active.quest.eventId===1082&&
         definition.eventId===1082&&definition.sectionId===508220&&definition.questType==='DAILYTOWER'&&
         definition.parameter==='DAILYTOWERTYPE=NORMAL'&&ny.previous.clearRewardCode==='ITEM_PRESENTED_MONEY_10'&&
         ny.current.clearRewardCode==='ITEM_HOME_EV_1082_13017_1'){
        var isForward=definition.clearRewardCode===ny.current.clearRewardCode,
            promised=isForward?ny.previous:ny.current,liveRule=isForward?ny.current:ny.previous;
        late1082=definition.clearRewardCode===liveRule.clearRewardCode&&canonical(rule)===canonical(promised)&&
          canonical(liveRule)===canonical(catalog.battle.sectionRules[508220]);
      }
      if(!periodAward&&!story1130&&!anniv1142&&!towerSection&&!late1082&&!front1057&&(!prior||archive.policy!=='festival1093-original-area-awards-v1'||active.quest.eventId!==1093||
         definition.eventId!==1093||definition.questType!=='DAILYTOWER'||definition.clearRewardCode!==archive.current[rule.sectionId]||
         rule.clearRewardCode!=='ITEM_PRESENTED_MONEY_10'||canonical(rule)!==canonical(prior)))
        throw Error('section_reward_definition_changed');
    }
    var unlock=rule.unlock;if(!unlock)throw Error('missing_section_unlock_rule');
    // A converging branch opens only after every incoming section is cleared.
    // These conditions belong to the frozen section rule, not the live catalog.
    var gates=rule.sectionUnlockPrerequisites||{},ready={};
    Object.keys(gates).forEach(function(key){
      var target=Number(key),parents=gates[key],seen={};
      if(String(target)!==key||!growth.integer(target)||!Array.isArray(unlock.sectionIds)||unlock.sectionIds.indexOf(target)<0||
        !Array.isArray(parents)||!parents.length||parents.indexOf(rule.sectionId)<0||
        master(catalog,'section',target).genericId!==definition.genericId)throw Error('invalid_branch_unlock_gate');
      parents.forEach(function(id){
        if(!growth.integer(id)||seen[id]||id===target||master(catalog,'section',id).genericId!==definition.genericId)throw Error('invalid_branch_unlock_parent');
        seen[id]=true;
      });
      ready[key]=parents.every(function(id){
        if(id===rule.sectionId)return true; // This successful settlement clears it atomically below.
        var matches=s.userSectionList.filter(function(x){return x.sectionId===id;});
        if(matches.length>1)throw Error('duplicate_branch_parent_state');
        return matches.length===1&&matches[0].cleared===true;
      });
    });
    ['chapter','section','questBattle'].forEach(function(type){
      var idKey=type+'Id',listName='user'+type[0].toUpperCase()+type.slice(1)+'List',ids=unlock[type+'Ids'],seen={};
      if(!Array.isArray(ids))throw Error('invalid_section_unlock_ids');
      if(!Array.isArray(s[listName]))throw Error('missing_section_unlock_list');
      var delta=response[listName]||[];
      ids.forEach(function(id){
        if(!growth.integer(id)||seen[id])throw Error('duplicate_section_unlock_id');seen[id]=true;
        var def=master(catalog,type,id),matches=s[listName].filter(function(x){return x[idKey]===id;});
        var targetSection=type==='section'?id:(type==='questBattle'?def.sectionId:null);
        if(targetSection!==null&&ready[String(targetSection)]===false)return;
        if(matches.length>1)throw Error('duplicate_section_unlock_state');
        if(matches.length)return; // Never replace acquired progress with a seed.
        var next={userId:s.gameUser.userId,cleared:false,createdAt:stamp};next[idKey]=id;
        if(type==='section')next.canPlay=true;
        if(type==='questBattle'){
          next.rewardDone=false;next.clearCount=0;next.maxDamage=0;
          for(var i=1;i<=3;i++)next['missionStatus'+i]=!def['mission'+i]||def['mission'+i]==='NONE'?'NONE':'NON_CLEAR';
        }
        s[listName].push(next);delta.push(hydrated(catalog,type,next));
      });
      if(delta.length)response[listName]=delta;
    });
    var seen=plan.storyAwardHistory;
    if(!(seen&&seen.sectionAt))codes(rule.clearRewardCode).forEach(function(code){reward(s,catalog,code,stamp,changed,'section:'+rule.sectionId,periodAward||story1130||anniv1142||towerSection);});
    // 1010 normal menu: retain when THIS owner actually finished the preceding
    // group in the selected calendar. The new field is for the menu only.
    if(first&&active.quest.eventId===1010&&definition.eventId===1010&&definition.parameter==='DAILYTOWERTYPE=NORMAL'&&
       definition.sectionId===rule.sectionId&&rule.sectionId>=501001&&rule.sectionId<=501009&&
       section.userId===s.gameUser.userId&&section.cleared!==true&&!section.clearedAt&&!section.cn1010FirstSectionClear){
      var cc10=profile.contentClock,ids10=rule.requiredQuestIds,n10=rule.sectionId===501001?10:2;
      if(ids10.length===n10&&ids10.every(function(id,i){return id===Number(String(rule.sectionId)+String(i+1));})&&
         cc10&&cc10.version===1&&cc10.mode==='historical'&&Number.isSafeInteger(cc10.anchor)&&Number.isSafeInteger(cc10.selectedAt)&&
         Number.isSafeInteger(now)&&now>=cc10.selectedAt){
        var ms10=cc10.anchor+(now-cc10.selectedAt);
        if(Number.isSafeInteger(ms10)&&ms10>=0&&ms10<=4102444800000){
          var at10=time(ms10);if(at10>=definition.openDate&&at10<='2017/12/25 14:59:59')
            section.cn1010FirstSectionClear={edition:1010,section:rule.sectionId,quest:active.quest.questBattleId,user:section.userId,wall:stamp,at:at10};
        }
      }
    }
    // The local reward receipt uses wall time. Record the selected content clock
    // only on the real first completion of the edition-specific prerequisite.
    var pe=active.quest.eventId,sequence=typeof pe==='number'&&pairedSequence[pe],frontPair=(4000+pe)*100+10,serial=!!sequence||pe===1011||pe===1056||pe===1091||pe===1108||pe===1124,
        serialStep=sequence?sequence[1]-sequence[0]:pe===1124?10:1,firstSerial=sequence?sequence[0]:pe===1124?512410:(4000+pe)*100+1,lastSerial=sequence?pairLast(sequence):pe===1124?512440:firstSerial+(pe===1091?1:pe===1108?4:pe===1011?6:7),
        mark=serial?'cnSequentialDailyFirst':'cnPairStoryFirst',need=pe===1097?9:10;
    if(serial){frontPair=rule.sectionId;need=sequence?pairCount(sequence,frontPair):pe===1124?[10,5,7][(frontPair-firstSerial)/10]:pe===1091?10:pe===1108?[3,8,8,7][frontPair-firstSerial]:frontPair===firstSerial?6:2;}
    var nextSerial=sequence&&catalog.tables.section[frontPair+serialStep];
    var serialFront=serial&&(!sequence||need>0&&nextSerial&&nextSerial.eventId===pe&&nextSerial.sectionId===frontPair+serialStep&&
        nextSerial.parameter===definition.parameter)&&frontPair>=firstSerial&&frontPair<lastSerial&&(frontPair-firstSerial)%serialStep===0&&
        (frontPair===firstSerial?!definition.openConditionSectionId:definition.openConditionSectionId===frontPair-serialStep)&&
        catalog.tables.section[frontPair+serialStep]&&catalog.tables.section[frontPair+serialStep].openConditionSectionId===frontPair&&
        active.quest.sectionId===frontPair&&rule.requiredQuestIds.indexOf(active.quest.questBattleId)>=0;
    var pairedRear=[1046,1057,1064,1067,1071,1080,1082,1087,1097,1100,1105,1107,1111,1114,1117,1125,1126].indexOf(pe)!==-1&&catalog.tables.section[frontPair+10];
    var verifiedPair=pairedRear&&pairedRear.eventId===pe&&pairedRear.sectionId===frontPair+10&&
        pairedRear.parameter==='DAILYTOWERTYPE=NORMAL'&&!definition.openConditionSectionId&&pairedRear.openConditionSectionId===frontPair&&
        active.quest.sectionId===frontPair&&rule.requiredQuestIds.indexOf(active.quest.questBattleId)>=0;
    if(headerTen){frontPair=rule.sectionId;mark='cnSequentialDailyFirst';need=10;}
    if(first && (headerTen||serialFront||verifiedPair||pe>=1134&&pe<=1137) && definition.eventId===pe && definition.sectionId===frontPair &&
       rule.sectionId===frontPair && definition.parameter===expectedTab && active.quest.questBattleType==='NORMAL' &&
       section.userId===s.gameUser.userId && !section.cleared && !section.clearedAt && !section[mark] &&
       rule.requiredQuestIds.length===need && rule.requiredQuestIds.every(function(id,i){return id===Number(''+frontPair+(i+1));})){
      var clk=profile.contentClock;
      if(clk&&clk.mode==='historical'&&clk.version===1&&Number.isSafeInteger(clk.anchor)&&Number.isSafeInteger(clk.selectedAt)&&
         Number.isSafeInteger(now)&&now>=clk.selectedAt){
        var ms=clk.anchor+(now-clk.selectedAt);
        if(Number.isSafeInteger(ms)&&ms>=0&&ms<=4102444800000&&time(ms)>=earnedOpening(definition)&&
           // Keep the existing in-period receipt formats, including for downgrades.
           (pe!==1010||headerTen||time(ms)>'2017/12/25 14:59:59')&&
           (pe!==1014||time(ms)>'2018/02/15 14:59:59'))
          section[mark]={event:pe,section:frontPair,quest:active.quest.questBattleId,user:section.userId,wall:stamp,at:time(ms)};
      }
    }
    section.cleared=true;section.clearedAt=(seen&&seen.sectionAt)||stamp;
    if(!(seen&&seen.sectionAt))row.clearReward=rule.clearRewardCode;
    if(towerProof){towerProof.rewarded=true;towerProof.rewardBattleId=active.id;towerProof.rewardedAt=stamp;towerProof.rewardCode=rule.clearRewardCode;}
    response.userSectionList=response.userSectionList||[];response.userSectionList.push(hydrated(catalog,'section',section));
    if(rule.completedChapter){
      var chapterRule=rule.completedChapter,chapter=one(s.userChapterList,'chapterId',chapterRule.chapterId);
      if(!Array.isArray(chapterRule.requiredSectionIds)||!chapterRule.requiredSectionIds.length||chapterRule.requiredSectionIds.indexOf(rule.sectionId)<0)throw Error('invalid_chapter_completion_rule');
      if(!chapterRule.requiredSectionIds.every(function(id){return master(catalog,'section',id).genericId===chapterRule.chapterId&&one(s.userSectionList,'sectionId',id).cleared===true;}))throw Error('chapter_sections_incomplete');
      if(!chapter.cleared){chapter.cleared=true;chapter.clearedAt=(seen&&seen.chapterAt)||stamp;response.userChapterList=response.userChapterList||[];response.userChapterList.push(hydrated(catalog,'chapter',chapter));}
    }
  }
  // Large imported saves must not duplicate immutable masters in eight retry
  // receipts. Keep mutable results and receipt IDs; rehydrate from this catalog.
  var RESPONSE_TABLES={userCardList:'card',userCharaList:'chara',userQuestBattleList:'questBattle',userQuestBattleResultList:'questBattle',userSectionList:'section',userChapterList:'chapter',userItemList:'item',userGiftList:'gift',userLive2dList:'live2d',userPieceList:'piece',userDoppelList:'doppel',userDailyChallengeList:'challenge',userTotalChallengeList:'challenge'};
  // The two 2019 Sakura story finales changed from an old opening to a paid, post-win story.
  // A directed old catalog affects only outstanding promises; it never changes a new admission.
  // Only these original, edition-bound stories moved from quest admission to victory.
  var rerunEnds={'508101-16':50810110,"509720-7":5097207,"509101-10":50910110,"510510-9":5105109,"510510-10":51051010,"510520-4":5105204,"510520-5":5105205,"510520-8":5105208,"510520-10":51052010,"510710-12":51071010,"510720-10":51072010,"512430-5":5124303,"512430-6":5124304,"512430-10":5124307,"511710-1":5117101,"511710-2":5117102,"511710-3":5117103,"511710-4":5117104,"511710-5":5117105,"511710-6":5117106,"511710-7":5117107,"511710-8":5117108,"511710-9":5117109,"511720-1":5117201,"511720-4":5117203,"511720-5":5117204,"511720-6":5117205,"511720-7":5117206,"511720-8":5117207,"511720-10":5117209,"512710-12":51271010,"512720-10":51272010,"512010-10":51201010,"512020-10":51202010,"512110-5":5121105,"512120-10":51212010,"512130-10":51213010,"509210-5":5092105,"509210-6":5092106,"509210-11":50921010,"509210-12":50921011,"509210-13":50921012,"509220-17":5092204,"509220-18":5092205,"509220-21":5092208};
  function winterEnd(q){
    var names={51201010:'512010-10',51202010:'512020-10',5121105:'512110-5',51212010:'512120-10',51213010:'512130-10'};
    var aid=q&&names[q.questBattleId];return aid&&Number(aid.split('-')[0])===q.sectionId&&q.eventId===Math.floor(q.sectionId/100)-4000&&q.questBattleType==='NORMAL'&&String(q.sectionId)+q.sectionIndex===String(q.questBattleId)?aid:null;
  }
  // Sakura no Wadachi (2020). Eight original AP quests changed from an
  // admission scene to a victory scene; leave the ninth dual-scene quest alone.
  // Both original AP events freeze the timing of already admitted sessions.
  function apTowerEnd(q){
    if(!q||!(q.eventId===1097&&q.sectionId===509720&&q.sectionIndex===7&&q.questBattleId===5097207||q.eventId===1091&&q.sectionId===509101&&q.questBattleId===50910110||q.eventId===1092&&(q.sectionId===509210||q.sectionId===509220)||q.eventId===1105&&(q.sectionId===510510||q.sectionId===510520))||q.questBattleType!=='NORMAL'||
       q.consumeType!=='NORMAL'||q.ap!==10||q.useItemId||q.cnDailyTowerKeyCost||q.startStory&&q.endStory||
       String(q.sectionId)+q.sectionIndex!==String(q.questBattleId))return null;
    var aid=q.endStory||q.startStory;return rerunId(aid)===q.questBattleId&&Number(aid.split('-')[0])===q.sectionId?aid:null;
  }
  // Same-edition rerun: the third normal section has three post-victory-only scenes.
  function recipe1124End(q){
    if(!q||q.eventId!==1124||q.sectionId!==512430||q.questBattleType!=='NORMAL'||String(q.sectionId)+q.sectionIndex!==String(q.questBattleId)||!!q.startStory===!!q.endStory)return null;
    var aid=q.endStory||q.startStory,id=rerunId(aid),k=q.cnDailyTowerKeyCost;
    if(!id||id!==q.questBattleId||aid!=='512430-5'&&aid!=='512430-6'&&aid!=='512430-10')return null;
    // Older sessions may have paid 10 AP, or 30 recipes before the ending change.
    var ticket=q.consumeType==='ITEM'&&q.ap===0&&q.useItemId==='EVENT_DAILYTOWER_1124_KEY'&&q.needItemNum===30&&k&&k.policy==='daily-tower-rerun-tickets-v1'&&k.quantity===30&&k.originalQuestBattleId===id;
    var oldAP=q.startStory===aid&&q.consumeType==='NORMAL'&&q.ap===10&&!q.useItemId&&!k;
    return ticket||oldAP?aid:null;
  }
  // Initial August 2020 aquarium. Existing AP or invitation sessions keep their admission promise.
  function aquarium1107End(q){
    if(!q||q.eventId!==1107||q.sectionIndex!==10||q.questBattleType!=='NORMAL'||!!q.startStory===!!q.endStory)return null;
    var aid=q.endStory||q.startStory,id=rerunId(aid),k=q.cnDailyTowerKeyCost,qty=q.sectionId===510710?10:q.sectionId===510720?15:0;
    if(!qty||!id||q.questBattleId!==Number(String(q.sectionId)+'10')||id!==q.questBattleId)return null;
    var ticket=q.consumeType==='ITEM'&&q.ap===0&&q.useItemId==='EVENT_DAILYTOWER_1107_KEY'&&q.needItemNum===qty&&k&&k.policy==='aquarium1107-original-ticket-v1'&&k.originalQuestBattleId===id&&k.quantity===qty;
    var oldAP=q.startStory===aid&&q.consumeType==='NORMAL'&&q.ap===10&&!q.useItemId&&!k;
    return ticket||oldAP?aid:null;
  }
  // Existing AP admissions retain their start-only scene; new parfait admissions promise a victory ending.
  function maid1081End(q){
    var aid='508101-16';if(!q||q.eventId!==1081||q.questBattleId!==50810110||q.sectionId!==508101||q.sectionIndex!==10||q.questBattleType!=='NORMAL'||!!q.startStory===!!q.endStory||(q.startStory||q.endStory)!==aid)return null;
    var k=q.cnDailyTowerKeyCost,ticket=q.endStory===aid&&q.consumeType==='ITEM'&&q.ap===0&&q.useItemId==='EVENT_DAILYTOWER_1081_KEY'&&q.needItemNum===20&&k&&k.policy==='daily-tower-rerun-tickets-v1'&&k.quantity===20&&k.originalQuestBattleId===5081020;
    return ticket||q.startStory===aid&&q.consumeType==='NORMAL'&&q.ap===10&&!q.useItemId&&!k?aid:null;
  }
  // These four 2021 events have edition-specific victory scenes. A saved pre-update
  // admission keeps its original start scene, but a loss must never expose a new ending.
  var tower2021Ends={"513410-7":5134104,"513410-18":51341010,"513420-2":5134202,"513510-10":51351010,"513520-6":5135206,"513520-9":5135209,"513520-10":51352010,"513610-10":51361010,"513620-10":51362010,"513710-10":51371010,"513720-10":51372010};
  Object.keys(tower2021Ends).forEach(function(aid){rerunEnds[aid]=tower2021Ends[aid];});
  function tower2021End(q){
    if(!q||q.eventId<1134||q.eventId>1137||q.questBattleType!=='NORMAL'||!!q.startStory===!!q.endStory)return null;
    var aid=q.endStory||q.startStory,id=tower2021Ends[aid],sec=q.sectionId,k=q.cnDailyTowerKeyCost;
    if(!id||q.questBattleId!==id||String(sec)!==aid.split('-')[0]||Number(String(sec)+q.sectionIndex)!==id||Math.floor(sec/100)-4000!==q.eventId)return null;
    if(q.consumeType==='NORMAL'&&q.ap===10&&!q.useItemId&&!k&&(q.eventId===1134||q.startStory===aid))return aid;
    var cost=sec%100===10?20:30;
    return q.eventId!==1134&&q.consumeType==='ITEM'&&q.ap===0&&q.useItemId==='EVENT_DAILYTOWER_'+q.eventId+'_KEY'&&q.needItemNum===cost&&k&&k.policy==='summer2021-original-ticket-v1'&&k.quantity===cost&&k.originalQuestBattleId===id?aid:null;
  }
  function transitionEnd(q){return tower2021End(q)||maid1081End(q)||aquarium1107End(q)||recipe1124End(q)||apTowerEnd(q)||winterEnd(q);}
  function transitionResult(row,success){
    var q=row.questBattle,aid=transitionEnd(q);if(!aid||q.endStory!==aid||q.startStory||success)return;
    // A loss, withdrawal or pre-upgrade admission does not promise an ending.
    row.questBattle=clone(q);delete row.questBattle.endStory;
  }
  function rerunId(aid){return typeof aid==='string'&&Object.prototype.hasOwnProperty.call(rerunEnds,aid)?rerunEnds[aid]:0;}
  function rerunMaster(q,aid){
    var id=rerunId(aid),sec=id&&Number(aid.split('-')[0]);
    if(Object.prototype.hasOwnProperty.call(tower2021Ends,aid))return tower2021End(q)===aid;
    if(sec===508101)return maid1081End(q)===aid;
    if(sec===510710||sec===510720)return aquarium1107End(q)===aid;
    if(sec===512430)return recipe1124End(q)===aid;
    if(sec===509720||sec===509101||sec===509210||sec===509220||sec===510510||sec===510520)return apTowerEnd(q)===aid;
    return !!(id&&q&&q.questBattleId===id&&q.sectionId===sec&&q.eventId===Math.floor(sec/100)-4000&&
      q.questBattleType==='NORMAL'&&q.questBattleId===Number(String(sec)+q.sectionIndex)&&
      (q.cnDailyTowerKeyCost&&q.cnDailyTowerKeyCost.originalQuestBattleId===id||winterEnd(q)===aid&&q.startStory===aid&&!q.endStory&&q.consumeType==='NORMAL'&&q.ap===10&&!q.cnDailyTowerKeyCost));
  }
  function rerunFrozen(a,uid,aid,field){
    var id=rerunId(aid),q=a&&a.quest,r=a&&a.record,ls=a&&a.startResponse&&a.startResponse.userQuestBattleResultList,
      f=ls&&ls.length===1&&ls[0],p=f&&f.questBattle,list=a&&a.rewardPlan&&a.rewardPlan.completedStories,other=field==='startStory'?'endStory':'startStory';
    return !!(id&&uid&&a&&a.id&&r&&f&&a.id===r.id&&a.id===f.id&&r.userId===uid&&f.userId===uid&&
      r.questBattleId===id&&f.questBattleId===id&&r.battleType==='QUEST'&&f.battleType==='QUEST'&&
      rerunMaster(q,aid)&&rerunMaster(p,aid)&&q[field]===aid&&p[field]===aid&&!q[other]&&!p[other]&&
      Array.isArray(list)&&(list.indexOf(aid)>=0)===(field==='startStory'));
  }
  function rerunVictory(receipt,uid,aid){
    var id=rerunId(aid);if(!id||!uid||!receipt||receipt.rerunStoryEnd!==aid||receipt.responseVersion!==2)return false;
    var ls=receipt.response&&receipt.response.userQuestBattleResultList,r=ls&&ls.length===1&&ls[0],k;
    if(!r||!r.id||r.id!==receipt.id||r.userId!==uid||r.questBattleId!==id||r.battleType!=='QUEST'||r.questBattleStatus!=='SUCCESSFUL')return false;
    try{k=JSON.parse(receipt.requestKey);}catch(invalid){return false;}
    return !!k&&k.result==='SUCCESSFUL'&&k.userQuestBattleResultId===r.id;
  }
  function rerunEndResult(row,aid){
    var q=row.questBattle;if(!rerunMaster(q,aid))return;
    if(q.startStory===aid&&!q.endStory){row.questBattle=clone(q);delete row.questBattle.startStory;row.questBattle.endStory=aid;}
  }
  function rerunRegister(profile,c,aid,allowed){
    var id=rerunId(aid);if(!id)return allowed;
    var q=c.tables.questBattle[id],rule=c.battle.storyRules[aid],uid=profile.state.gameUser.userId,a=profile.battleSession,
      owned=(profile.state.userQuestBattleList||[]).filter(function(r){return r.questBattleId===id;});
    if(!rerunMaster(q,aid)||!rule)return allowed;
    var key=q.endStory===aid&&!q.startStory?'clearedQuestIds':q.startStory===aid&&!q.endStory?'activeQuestIds':null;
    if(!key||Object.keys(rule).length!==1||!Array.isArray(rule[key])||rule[key].length!==1||rule[key][0]!==id)return allowed;
    var won=owned.length===1&&owned[0].userId===uid&&owned[0].cleared===true;
    if(a&&(a.phase==='CREATED'||a.phase==='LOTTERY')&&rerunFrozen(a,uid,aid,'startStory'))return true;
    if(!won)return false;
    return key==='clearedQuestIds'||(profile.battleReceipts||[]).some(function(r){return rerunVictory(r,uid,aid);});
  }
  function sakuraSection(aid){return aid==='505410-10'?505410:aid==='505420-10'?505420:0;}
  function sakuraFrozen(a,uid,sec,ticket){
    var q=a&&a.quest,rec=a&&a.record,ls=a&&a.startResponse&&a.startResponse.userQuestBattleResultList,f=ls&&ls.length===1&&ls[0],p=f&&f.questBattle,id=sec*100+10,story=sec+'-10',cost=a&&a.dailyTowerKeyCost;
    if(!sec||!q||!rec||!p||!uid||a.id!==rec.id||a.id!==f.id||rec.userId!==uid||f.userId!==uid||rec.battleType!=='QUEST'||f.battleType!=='QUEST'||rec.questBattleId!==id||f.questBattleId!==id||
       q.eventId!==1054||p.eventId!==1054||q.sectionId!==sec||p.sectionId!==sec||q.sectionIndex!==10||p.sectionIndex!==10||q.questBattleId!==id||p.questBattleId!==id)return false;
    if(ticket)return q.endStory===story&&p.endStory===story&&!q.startStory&&!p.startStory&&cost&&cost.policy==='sakura1054-original-entry-v1'&&cost.eventId===1054&&cost.itemId==='EVENT_DAILYTOWER_1054_KEY'&&q.useItemId===cost.itemId&&p.useItemId===cost.itemId&&q.consumeType==='ITEM'&&p.consumeType==='ITEM'&&a.usedAp===0&&q.ap===0&&p.ap===0&&cost.quantity===(sec===505410?10:15)&&p.needItemNum===cost.quantity&&q.needItemNum===cost.quantity;
    return false;
  }
  function cacheResponse(body){
    var out=clone(body);Object.keys(RESPONSE_TABLES).forEach(function(key){(out[key]||[]).forEach(function(row){delete row[RESPONSE_TABLES[key]];if(key==='userQuestBattleResultList')delete row.formationSheet;});});return out;
  }
  function restoreResponse(receipt,catalog,uid){
    if(receipt.responseVersion===undefined)return clone(receipt.response);
    if(receipt.responseVersion!==2)throw Error('unknown_battle_receipt_version');
    var out=clone(receipt.response);Object.keys(RESPONSE_TABLES).forEach(function(key){if(out[key])out[key]=out[key].map(function(row){
      var result=hydrated(catalog,RESPONSE_TABLES[key],row);
      // Match session.hydrate's character prerequisite display metadata on replay.
      var definition=result.section;
      if(key==='userSectionList' && definition.questType==='CHARA' && definition.openConditionSectionId &&
          definition.openConditionSectionId!==999999 && (!definition.openConditionSection || !definition.openConditionChapter)){
        var prerequisite=catalog.tables.section[String(definition.openConditionSectionId)];
        var chapter=prerequisite&&catalog.tables.chapter[String(prerequisite.genericId)];
        if(!prerequisite||!chapter)throw Error('missing_character_story_gate_master');
        result.section.openConditionSection=clone(prerequisite);
        result.section.openConditionChapter=clone(chapter);
      }
      if(key==='userQuestBattleResultList'){
        result.formationSheet=clone(master(catalog,'formationSheet',row.formationSheetId));
        var proven=rerunVictory(receipt,uid,receipt.rerunStoryEnd);
        transitionResult(result,proven&&receipt.rerunStoryEnd===transitionEnd(result.questBattle));
        if(proven)rerunEndResult(result,receipt.rerunStoryEnd);
      }return result;
    });});return out;
  }
  function canLoop(state,catalog,active,params,now){
    // Original QuestResultView.autoQuest sends a fresh quest/start and then
    // native/get; the result flag is a continuation hint, not another battle.
    // Mirror QuestUtil's master/progress gate and stop normally when the next
    // captured repeat or its AP is unavailable, without losing this result.
    if(params.questLoop!==true||params.result!=='SUCCESSFUL')return false;
    var q=active.quest,rows=(state.userQuestBattleList||[]).filter(function(r){return r.questBattleId===q.questBattleId;});
    if(q.autoRun!==true||q.skipHelper||q.onlyCharaIds||q.containCharaIds||rows.length!==1||!rows[0].cleared||
        [1,2,3].some(function(i){return rows[0]['missionStatus'+i]!=='CLEARED';}))return false;
    try{
      var definition=definitionForPhase(catalog,q,true),cost=ap.questCost(catalog,q,true,definition);
      if(cost)ap.requireCost(state,catalog,cost,now);
      if(q.cnSeasideKeyCost||q.cnDailyTowerKeyCost){var keyRows=(state.userItemList||[]).filter(function(r){return r.itemId===q.useItemId;});if(keyRows.length!==1||keyRows[0].userId!==state.gameUser.userId||keyRows[0].quantity<q.needItemNum)return false;}
      return true;
    }catch(nextBattleUnavailable){return false;}
  }
  // Patch only the two known rule sets for the 38 fourth-anniversary battles.
  // A slot number is not a predicate. Store evidence of successful attempts, and
  // leave an old-readable projection between battles for a same-save rollback.
  var old1142=['NOT_DEAD','ACTION_15','NOT_CONTINUE'];
  function isRerunEX(q){
    if(!q||(q.eventId!==1117&&q.eventId!==1127))return false;
    var s=q.eventId===1117?511795:512795,i=q.sectionIndex;
    return q.sectionId===s&&i>=1&&i<=5&&i%1===0&&q.questBattleId===s*10+i;
  }
  // Not part of isRerunStage: that predicate also selects unrelated enemy drops.
  function isChocolatEX1124(q){
    return !!q&&q.eventId===1124&&q.sectionId===512495&&growth.integer(q.sectionIndex)&&q.sectionIndex>=1&&q.sectionIndex<=5&&q.questBattleId===5124950+q.sectionIndex;
  }
  function isRerunStage(q){
    if(isRerunEX(q))return true;
    if(!q||(q.eventId!==1117&&q.eventId!==1127))return false;
    var section=q.sectionId,part=section-(4000+q.eventId)*100,i=q.sectionIndex;
    return (part===10||part===20||part===90)&&i>=1&&i<=10&&i%1===0&&q.questBattleId===Number(''+section+i);
  }
  function firstTowerRule(q){
    if(!q)return null;
    var s=q.sectionId,n=q.sectionIndex,first=q.eventId===1040,second=q.eventId===1054;
    var story=first?s===504010:second&&(s===505410||s===505420);
    var challenge=first?(s===504090||s===504091):second&&(s===505490||s===505491);
    if(!(story||challenge)||n%1!==0||n<1||n>(first&&story?13:10)||q.questBattleId!==Number(''+s+n))return null;
    return [story||s===504090||n<=5?'HP_30':'HP_10',story?'ACTION_10':'ACTION_25','NOT_CONTINUE'];
  }
  function isFirstTowerStage(q){return !!firstTowerRule(q);}
  function isKamihama1130(q){
    return q&&q.eventId===1130&&q.sectionId===513098&&q.questBattleType==='ENDLESS'&&q.recordType==='TURN'&&
      q.sectionIndex>=1&&q.sectionIndex<=3&&growth.integer(q.sectionIndex)&&q.questBattleId===5130980+q.sectionIndex;
  }
  // Check persisted quest identity, not just the old slot number or its reward.
  function isWinter1120(q){
    if(!q||q.eventId!==1120)return false;
    var s=q.sectionId,n=q.sectionIndex,max=s===512098?3:s===512095?5:s===512010||s===512020||s===512090?10:0;
    return growth.integer(n)&&n>=1&&n<=max&&q.questBattleId===Number(''+s+n);
  }
  // The four original 2021 Daily Towers use the same proved mission vocabulary as 1120.
  function isSummer2021Stage(q){
    if(!q||[1134,1135,1136,1137].indexOf(q.eventId)<0||!growth.integer(q.sectionId))return false;
    var k=q.sectionId-(q.eventId+4000)*100,n=q.sectionIndex,max=k===10||k===20||k===90?10:k===95?5:k===98&&(q.eventId===1134||q.eventId===1137)?3:0;
    return growth.integer(n)&&n>=1&&n<=max&&q.questBattleId===Number(''+q.sectionId+n);
  }
  function rules1142(q){
    if(isWinter1120(q)||isSummer2021Stage(q)){
      var s1120=q.sectionId%100,i1120=q.sectionIndex,story1120=s1120===10||s1120===20,ex1120=s1120===95,end1120=s1120===98;
      var rev1120=end1120?[40+10*i1120,30+10*i1120,20+10*i1120].map(function(t){return 'ACTION_'+t;}):
        [ex1120?'CLEAR':(!story1120&&i1120>5?'HP_10':'HP_30'),story1120?'ACTION_10':'ACTION_25','NOT_CONTINUE'];
      var prize1120=end1120?'ITEM_PRISM_5':ex1120?'ITEM_EVENT_DAILYTOWER_'+q.eventId+'_EXCHANGE_1_50':story1120?'ITEM_PRESENTED_MONEY_3':'ITEM_PRISM_3';
      var fresh1120=q.missionRewardCode===prize1120&&rev1120.every(function(k,j){return q['mission'+(j+1)]===k;});
      if(!fresh1120&&!(q.missionRewardCode==='ITEM_PRESENTED_MONEY_3'&&old1142.every(function(k,j){return q['mission'+(j+1)]===k;})))return null;
      return {rev:rev1120,codes:fresh1120?rev1120:old1142,newRules:fresh1120,key:q.eventId===1120?'offline1120Conditions':'offlineSummer2021Conditions',ownedProof:true,useBestTurn:end1120};
    }
    if(isKamihama1130(q)){
      var n=q.sectionIndex,rev1130=[40+10*n,30+10*n,20+10*n].map(function(t){return 'ACTION_'+t;});
      var fresh=q.missionRewardCode==='ITEM_PRISM_5'&&!q.firstClearRewardCodes&&rev1130.every(function(k,j){return q['mission'+(j+1)]===k;});
      if(!fresh&&!(q.missionRewardCode==='ITEM_PRESENTED_MONEY_3'&&q.firstClearRewardCodes==='RICHE_1000'&&old1142.every(function(k,j){return q['mission'+(j+1)]===k;})))return null;
      return {rev:rev1130,codes:fresh?rev1130:old1142,newRules:fresh,key:'offline1130Conditions',ownedProof:true,useBestTurn:true};
    }
    var firstTower=firstTowerRule(q);
    if(firstTower){
      var firstPrize=firstTower[1]==='ACTION_10'?'ITEM_PRESENTED_MONEY_1':'ITEM_PRISM_3';
      var match=q.missionRewardCode===firstPrize&&firstTower.every(function(t,i){return t===q['mission'+(i+1)];});
      if(!match&&!(q.missionRewardCode==='ITEM_PRESENTED_MONEY_3'&&old1142.every(function(t,i){return t===q['mission'+(i+1)];})))return null;
      return {codes:match?firstTower:old1142,rev:firstTower,newRules:match,key:'offlineFirstTowerConditions'};
    }
    if(isRerunEX(q)||isChocolatEX1124(q)){
      var corrected=['CLEAR',q.eventId===1117&&q.sectionIndex===5?'WAVE_2':'ACTION_25','NOT_CONTINUE'];
      var coins='ITEM_EVENT_DAILYTOWER_'+q.eventId+'_EXCHANGE_1_50';
      var current=q.missionRewardCode===coins&&corrected.every(function(k,i){return q['mission'+(1+i)]===k;});
      if(!current&&!(q.missionRewardCode===(q.eventId===1117?coins:'ITEM_PRESENTED_MONEY_3')&&old1142.every(function(k,i){return q['mission'+(1+i)]===k;})))return null;
      return {codes:current?corrected:old1142,rev:corrected,newRules:current,key:q.eventId===1124?'offline1124ExConditions':'offlineRerunExConditions'};
    }
    if(isRerunStage(q)){
      var story=q.sectionId%100!==90;
      var desired=[story||q.sectionIndex<=5?'HP_30':'HP_10',story?'ACTION_10':'ACTION_25','NOT_CONTINUE'];
      var prizeCode=story?'ITEM_PRESENTED_MONEY_'+(q.eventId===1117?1:2):'ITEM_PRISM_3';
      var revised=q.missionRewardCode===prizeCode&&desired.every(function(k,i){return q['mission'+(1+i)]===k;});
      if(!revised&&!(q.missionRewardCode==='ITEM_PRESENTED_MONEY_3'&&old1142.every(function(k,i){return q['mission'+(1+i)]===k;})))return null;
      return {codes:revised?desired:old1142,rev:desired,newRules:revised,key:'offlineRerunStageConditions'};
    }
    if(q&&q.eventId===1082){
      var s=q.sectionId,n=q.sectionIndex,normal=s===508210||s===508220,ex=s===508295&&n>=1&&n<=5;
      if(!(normal||s===508290||ex)||n%1!==0||n<1||n>10||q.questBattleId!==Number(''+s+n))return null;
      var target=ex?['CLEAR',n===1?'WAVE_2':'WAVE_1','ONLY_MEMBER_COUNT_5']:[!normal&&n>5?'HP_10':'HP_30',normal?'ACTION_10':'ACTION_25','NOT_CONTINUE'];
      var prize=ex?'ITEM_EVENT_DAILYTOWER_1082_EXCHANGE_1_50':normal?'ITEM_PRESENTED_MONEY_5':'ITEM_PRISM_3';
      var v=q.missionRewardCode===prize&&target.every(function(code,i){return code===q['mission'+(1+i)];});
      if(!v&&!(q.missionRewardCode==='ITEM_PRESENTED_MONEY_3'&&old1142.every(function(code,i){return code===q['mission'+(1+i)];})))return null;
      return {codes:v?target:old1142,rev:target,newRules:v,key:'offline1082Conditions'};
    }
    if(!q||q.eventId!==1142)return null;
    var sid=q.sectionId,i=q.sectionIndex,normal=sid===514210||sid===514220,ch=sid===514290,ex=sid===514295,end=sid===514298;
    if(!(normal||ch||ex||end)||i%1!==0||i<1||i>(end?3:ex?5:10)||q.questBattleId!==Number(''+sid+i))return null;
    var rev=end?['ACTION_'+(40+10*i),'ACTION_'+(30+10*i),'ACTION_'+(20+10*i)]:
      [ex?'CLEAR':(ch&&i>5?'HP_10':'HP_30'),'ACTION_'+(normal?10:25),'NOT_CONTINUE'];
    var reward=end?'ITEM_PRISM_5':'ITEM_EVENT_DAILYTOWER_1142_EXCHANGE_1_'+(ex?2:1);
    function eq(codes){return codes.every(function(c,j){return c===q['mission'+(1+j)];});}
    if(eq(rev)&&q.missionRewardCode===reward)return {rev:rev,codes:rev,newRules:true};
    if(eq(old1142)&&q.missionRewardCode==='ITEM_PRESENTED_MONEY_3')return {rev:rev,codes:old1142,newRules:false};
    return null;
  }
  function absorb1142(e,code){
    if(code==='CLEAR')e.clear=true;
    else if(code==='NOT_CONTINUE')e.noContinue=true;
    else if(code==='NOT_DEAD'){e.noDead=true;e.noContinue=true;}
    else if(code==='WAVE_1'){e.wave1=true;e.wave2=true;}
    else if(code==='WAVE_2')e.wave2=true;
    else if(code==='ONLY_MEMBER_COUNT_5')e.team5=true;
    else if(code.indexOf('HP_')===0)e.hp=Math.max(e.hp||0,Number(code.slice(3)));
    else if(code.indexOf('ACTION_')===0)e.turns=Math.min(e.turns||Infinity,Number(code.slice(7)));
  }
  function met1142(e,code){
    if(code==='CLEAR')return !!e.clear;
    if(code==='NOT_CONTINUE')return !!e.noContinue;
    if(code==='NOT_DEAD')return !!e.noDead;
    if(code.indexOf('ACTION_')===0)return e.turns!==undefined&&e.turns<=Number(code.slice(7));
    if(code==='WAVE_1')return !!e.wave1;
    if(code==='WAVE_2')return !!e.wave2;
    if(code==='ONLY_MEMBER_COUNT_5')return !!e.team5;
    return (e.hp||0)>=Number(code.slice(3));
  }
  function result1142(e,p,continued,rule,partySize){
    if(!p||p.result!=='SUCCESSFUL')return;
    e.clear=true;
    if(rule.key==='offlineRerunExConditions'&&rule.rev[1]==='WAVE_2'&&growth.integer(p.totalWave)&&p.totalWave>0&&p.totalWave<=2)e.wave2=true;
    if(rule.key==='offline1082Conditions'){
      if(p.totalWave===1)e.wave1=true;
      if(growth.integer(p.totalWave)&&p.totalWave>0&&p.totalWave<=2)e.wave2=true;
      // Never derive a historical team size from the current deck or a player hint.
      if(growth.integer(partySize)&&partySize>0&&partySize<=5)e.team5=true;
    }
    if(growth.integer(p.totalTurn)&&p.totalTurn>0)e.turns=e.turns===undefined?p.totalTurn:Math.min(e.turns,p.totalTurn);
    if(growth.integer(p.rateHp)&&p.rateHp>=0&&p.rateHp<=100)e.hp=Math.max(e.hp||0,p.rateHp);
    if(continued===0){e.noContinue=true;if(p.deadNum===0)e.noDead=true;}
  }
  function evidence1142(row,rule,profile){
    var memo=row[rule.key||'offline1142Conditions'],marked=memo&&memo.v===1,e=marked?clone(memo):{v:1};
    // Imported rows carrying a matching original master can identify their own
    // predicate vocabulary. An ID, a save kind, or an unlabelled star cannot.
    var embedded=row.questBattle,source=embedded&&embedded.questBattleId===row.questBattleId&&rules1142(embedded);
    var slots=!marked&&source?source.codes:old1142;
    // Raw slots stay legacy-readable at rest. During a forward start they hold
    // the paid rule; an old executable may have settled that start since.
    if(rule.ownedProof){
      // Bare historical stars can belong to either vocabulary; keep them readable by
      // the old version, but do not assume they prove a number of turns.
      marked=!!(marked&&memo.owner===row.userId&&memo.quest===row.questBattleId);
      e=marked?clone(memo):{v:1,owner:row.userId,quest:row.questBattleId,legacyMask:0};
      if(!marked||!memo.pending){
        for(var j=0;j<3;j++)if(row['missionStatus'+(j+1)]==='CLEARED'){
          if(source&&!marked)absorb1142(e,source.codes[j]);
          // Even an unlabelled owned win can retain the common no-continue predicate.
          // Never convert a bare no-death or turn slot into HP or a different turn limit.
          if(!source&&!marked&&rule.key==='offlineSummer2021Conditions'&&old1142[j]===rule.rev[j]&&
             row.cleared===true&&row.clearCount>0&&profile&&profile.state.gameUser.userId===row.userId)absorb1142(e,old1142[j]);
          if(!source||!source.newRules||marked)e.legacyMask|=1<<j;
        }
      }
      slots=[];
      // Existing local best-turn records are independent of star slots. Only a
      // successful, owned progress row can use its own positive finite best.
      var best=rule.useBestTurn&&profile&&profile.dailyTowerBest&&profile.dailyTowerBest[String(row.questBattleId)];
      if(row.cleared===true&&row.clearCount>0&&best&&best.userId===row.userId&&best.questBattleId===row.questBattleId&&
         growth.integer(best.turn)&&best.turn>0)e.turns=e.turns===undefined?best.turn:Math.min(e.turns,best.turn);
    }
    if(!marked||!memo.pending){
      slots.forEach(function(code,i){if(row['missionStatus'+(1+i)]==='CLEARED')absorb1142(e,code);});
    }
    if(row.cleared===true&&row.clearCount>0)e.clear=true;
    if(profile&&(!marked||memo.count!==row.clearCount||memo.pending)){
      (profile.battleReceipts||[]).forEach(function(rec){
        var rr=rec.response&&rec.response.userQuestBattleResultList,previous=rr&&rr[0];
        if(!previous||previous.id!==rec.id||previous.questBattleId!==row.questBattleId||
            previous.userId!==row.userId||previous.questBattleStatus!=='SUCCESSFUL'||typeof rec.requestKey!=='string')return;
        var p;try{p=JSON.parse(rec.requestKey);}catch(ignore){return;}
        if(p&&p.userQuestBattleResultId===rec.id)result1142(e,p,previous.continuedNum,rule);
      });
    }
    return e;
  }
  function stars1142(row,e,codes){codes.forEach(function(c,i){row['missionStatus'+(i+1)]=met1142(e,c)||(codes===old1142&&((e.legacyMask||0)&(1<<i)))?'CLEARED':'NON_CLEAR';});}
  function begin1142(profile,q,id){
    var rule=rules1142(q);if(!rule||!rule.newRules)return;
    var row=one(profile.state.userQuestBattleList,'questBattleId',q.questBattleId);
    if(row.rewardDone&&!rule.ownedProof)return;
    var e=evidence1142(row,rule,profile);e.pending=id;e.count=row.clearCount||0;row[rule.key||'offline1142Conditions']=e;stars1142(row,e,rule.codes);
  }
  function close1142(profile,a){
    var rule=rules1142(a&&a.quest);if(!rule||!rule.newRules)return;
    var rows=profile.state.userQuestBattleList,row=one(rows,'questBattleId',a.quest.questBattleId),m=row[rule.key||'offline1142Conditions'];
    if((row.rewardDone&&!rule.ownedProof)||!m||m.v!==1||m.pending!==a.id)return;
    // The abandon route uses copy-on-write; copy only the one row and its list.
    var owned=clone(row),e=clone(m);delete e.pending;owned[rule.key||'offline1142Conditions']=e;
    stars1142(owned,e,old1142);
    profile.state.userQuestBattleList=rows.map(function(r){return r===row?owned:r;});
  }
  function view1142(out,src,q,profile){
    var rule=rules1142(q);if(!rule||!rule.newRules&&!src[rule.key||'offline1142Conditions'])return out;
    if(!src.rewardDone||rule.ownedProof){var e=evidence1142(src,rule,profile);stars1142(out,e,rule.codes);}
    delete out[rule.key||'offline1142Conditions'];return out;
  }
  // A local map witness, not the wall-clock battle receipt. Zero is an inherited
  // legacy fact (date unknown); null means not attained. No original map point is edited.
  var bellNever=4102444800000;
  function bellTime1061(v){return Number.isSafeInteger(v)&&v>=0&&v<=bellNever;}
  function bellFacts1061(p){
    var st=p.state,uid=st.gameUser.userId;
    if(!uid||p.kind==='full-unlock')return null;
    var points=st.userEventSingleRaidPointList,sects=st.userSectionList,quests=st.userQuestBattleList;
    if((points!=null&&!Array.isArray(points))||!Array.isArray(sects)||!Array.isArray(quests))return null;
    if((points||[]).some(function(w){return w&&w.point&&w.point.sectionId===506101&&(!w.userId||w.userId===uid);}))return null;
    function rows(list,key,id){return list.filter(function(r){return r&&r[key]===id;});}
    var a=rows(sects,'sectionId',506101),b=rows(quests,'questBattleId',5061011),pr=p.offlineBell1061FirstArea;
    if(a.length!==b.length||a.length>1||pr&&(pr.owner!==uid||!Number.isSafeInteger(pr.count)||pr.count<0||pr.count>2))return null;
    if(!a.length)return pr?null:{uid:uid,empty:true,wins:0,kills:0,stars:[false,false,false]};
    var s=a[0],q=b[0],stars=[1,2,3].map(function(i){return q['missionStatus'+i];});
    if(s.userId!==uid||q.userId!==uid||s.canPlay!==true||q.canPlay!==true||s.cleared!==q.cleared||
       (s.eventId!=null&&s.eventId!==1061)||(q.eventId!=null&&q.eventId!==1061)||
       typeof q.cleared!=='boolean'||!stars.every(function(v){return v==='CLEARED'||v==='NON_CLEAR';}))return null;
    var wins=q.clearCount==null?0:q.clearCount;
    if(!Number.isSafeInteger(wins)||wins<0||(wins>0)!==q.cleared||(!wins&&stars.indexOf('CLEARED')>=0))return null;
    return {uid:uid,empty:false,wins:wins,kills:pr?pr.count:0,stars:stars.map(function(v){return v==='CLEARED';})};
  }
  function known1061(p,f){
    var w=p.offlineBell1061FirstClock;
    if(!f||!w||w.version!==1||w.owner!==f.uid||w.quest!==5061011||!bellTime1061(w.seen)||!bellTime1061(w.start)||
       w.wins!==f.wins||!Array.isArray(w.killAt)||w.killAt.length!==f.kills||!w.killAt.every(bellTime1061)||
       (w.winAt!==null)!==!!f.wins||w.winAt!==null&&!bellTime1061(w.winAt)||!Array.isArray(w.starAt)||w.starAt.length!==3||
       !w.starAt.every(function(t,i){return (t===null&&!f.stars[i])||(f.stars[i]&&bellTime1061(t)&&t>=w.winAt);})||
       !w.killAt.every(function(t,i){return t>=w.seen&&(!i||t>=w.killAt[i-1]);})||
       w.winAt!==null&&w.winAt<w.seen||w.start<w.seen)return null;
    return w;
  }
  function start1061Clock(p,at){
    var f=bellFacts1061(p);if(!f||!bellTime1061(at))return;
    var w=p.offlineBell1061FirstClock;
    if(w==null){
      // Only original empty slots or locally settled legacy profiles. Do not date imported progress.
      if(!f.empty&&!p.offlineBell1061FirstArea)return;
      w=p.offlineBell1061FirstClock={version:1,owner:f.uid,quest:5061011,seen:f.empty?at:0,start:at,wins:f.wins,
        winAt:f.wins?0:null,killAt:Array(f.kills).fill(0),starAt:f.stars.map(function(v){return v?0:null;})};
    }else if(known1061(p,f)){w.seen=Math.min(w.seen,at);w.start=at;}
  }
  // Capture the content second only on the real tenth win. Never backfill an
  // imported clear, use wall time as event time, or affect the price or unlock.
  function maid1081TenthClock(profile,active,progress,first,stamp,now){
    var q=active.quest,c=profile.contentClock,h=profile.offlineMaid1081TenthClock,
        paid=active.dailyTowerKeyCost,uid=profile.state.gameUser.userId,start=active.limitedMissionContentTime,
        lo='2019/11/22 16:00:00',hi='2019/11/29 14:59:59';
    if(q.eventId!==1081||q.sectionId!==508190||q.sectionIndex!==10||q.questBattleType!=='NORMAL'||
       q.useItemId!=='EVENT_DAILYTOWER_1081_KEY'||!paid||paid.eventId!==1081||paid.itemId!==q.useItemId||
       paid.debited!==true||paid.quantity!==120||q.needItemNum!==120||!uid||progress.userId!==uid||
       active.record.userId!==uid||progress.questBattleId!==50819010||!active.id||
       !c||c.version!==1||c.mode!=='historical'||!Number.isSafeInteger(c.anchor)||
       !Number.isSafeInteger(c.selectedAt)||!Number.isSafeInteger(now)||now<c.selectedAt||
       typeof start!=='string'||start<lo||start>hi||typeof active.record.createdAt!=='string')return;
    var wall=Date.parse(active.record.createdAt.replace(/\//g,'-').replace(' ','T')+'Z');
    // Match the whole one-second creation stamp, including fractional anchors.
    var a=Math.max(wall,c.selectedAt),b=Math.min(wall+999,now),ms=c.anchor+(now-c.selectedAt);
    if(!Number.isSafeInteger(wall)||a>b||time(wall)!==active.record.createdAt||ms<0||ms>4102444800000||
       start<time(c.anchor+(a-c.selectedAt))||start>time(c.anchor+(b-c.selectedAt)))return;
    var at=time(ms);if(at<start)return;
    if(first){
      if(h===undefined&&!progress.firstClearedAt&&!progress.lastClearedAt&&!progress.clearCount)
        profile.offlineMaid1081TenthClock={version:1,event:1081,quest:50819010,user:uid,
          start:start,at:at,wall:stamp,receipt:active.id};
    }else if(h&&h.version===1&&h.event===1081&&h.user===uid&&h.quest===50819010&&h.wall===progress.firstClearedAt&&
             h.at>hi&&h.start>=lo&&h.start<=hi&&h.receipt&&h.receipt!==active.id&&stamp>=h.wall&&at<=hi&&
             Number.isSafeInteger(progress.clearCount)&&progress.clearCount>0&&(!h.replay||at<h.replay.at)){
      h.replay={user:uid,quest:h.quest,firstWall:h.wall,wall:stamp,start:start,at:at,count:progress.clearCount+1,receipt:active.id};
    }
  }
  function settle1061Clock(p,w,now,win,kills,row){
    if(!w)return;
    var c=p.contentClock,at=bellNever;
    if(c&&c.mode==='historical'&&c.version===1&&bellTime1061(c.anchor)&&bellTime1061(c.selectedAt)){
      var ms=c.anchor+Math.max(0,now-c.selectedAt);
      if(bellTime1061(ms))at=Math.max(w.start,Math.floor(ms/1000)*1000);
    }
    // Two independent encounters may be completed in reverse calendar order.
    // Keep only the earliest two kills; actual inventory and reward idempotency stay unchanged.
    for(var i=0;i<Math.min(2,kills);i++)w.killAt.push(at);
    w.killAt.sort(function(a,b){return a-b;});w.killAt.length=Math.min(2,w.killAt.length);
    if(win){w.wins++;w.winAt=w.winAt===null?at:Math.min(w.winAt,at);
      w.starAt=w.starAt.map(function(t,i){return row['clearedMission'+(i+1)]?(t===null?at:Math.min(t,at)):t;});}
  }
  function view1061Clock(p,at){
    if(!p.offlineBell1061FirstClock)return null;var w=known1061(p,bellFacts1061(p));if(!w||!bellTime1061(at))return null;
    function met(t){return t!==null&&t<=at;}
    return {seen:met(w.seen),cleared:met(w.winAt),count:w.killAt.filter(met).length,stars:w.starAt.map(met)};
  }

  function apply(saved,catalog,params,now){
    var profile=historyReadCopy(saved.profile),key=requestKey(params),receipts=profile.battleReceipts||[];
    var prior=receipts.filter(function(r){return r.id===params.userQuestBattleResultId;});
    if(prior.length){if(prior[0].requestKey!==key)throw Error('conflicting_battle_result');return {profile:profile,body:restoreResponse(prior[0],catalog,profile.state.gameUser.userId),changed:false};}
    var active=profile.battleSession;
    if(!active||active.id!==params.userQuestBattleResultId)throw Error('unknown_battle_session');
    var summary=validateResult(active,params),plan=active.rewardPlan;
    if(params.result==='SUCCESSFUL'&&(!plan||(plan.formatVersion!==1&&plan.formatVersion!==2&&plan.formatVersion!==3)))throw Error('missing_frozen_reward_plan');
    var s=profile.state,row=clone(active.record),stamp=time(now),q=active.quest,success=params.result==='SUCCESSFUL',
      progress=one(s.userQuestBattleList,'questBattleId',q.questBattleId),changed={userItemList:{},userGiftList:{},userLive2dList:{},userCharaList:{},userPieceList:{},userDoppelList:{}},changedCards=[],changedCharas=[];
    var witness1061=q.questBattleId===5061011&&plan&&plan.victoryRule&&plan.victoryRule.policy==='bell1061-three-or-elimination-v1'?known1061(profile,bellFacts1061(profile)):null;
    var response={resultCode:'success',questLoop:false,totalDamage:summary.totalDamage,playerList:clone(params.playerList)};
    if(catalog.battle.apRule)s.userStatusList=ap.statuses(s,catalog,now);
    row.questBattleStatus=params.result;row.turns=params.totalTurn;row.nativeClearTime=params.clearTime;row.continuedNum=nativeContinue.count(active);row.enemyNum=summary.enemyNum;
    if(active.recoveryAttempt)row.offlineRecovery={epoch:active.recoveryAttempt.epoch,
      paidContinueBase:active.recoveryAttempt.paidBase,nativeContinueNum:params.continueNum,
      previousAttemptDeathsKnown:false};
    row.serverClearTime=Math.max(0,Math.floor((now-Date.parse(row.createdAt.replace(/\//g,'-').replace(' ','T')+'Z'))/1000));
    if(params.lastAttackCardId!==undefined)row.lastAttackCardId=params.lastAttackCardId;
    ['diskAcceleNum','diskBlastNum','diskChargeNum','connectNum','skillNum','magiaNum','doppelNum','deadNum','chargeMax'].forEach(function(k){row[k]=number(params[k]===undefined?0:params[k],k);});
    // native/get advertised the provisional fixed item. A failed/retired
    // result must not present that item as earned; retain unrelated drop fields.
    if(!success&&plan&&plan.tower1007FirstGem===true&&q.questBattleId===1901007001){
      var lostCodes=codes(row.dropRewardCodes),lastGem=lostCodes.lastIndexOf('ITEM_COMPOSE_ITEM_ALL_P_1');
      if(lastGem>=0){lostCodes.splice(lastGem,1);row.dropRewardCodes=lostCodes.join(',');}
    }
    // Preserve genuine pre-upgrade first5 receipts before ANY new result rotates
    // the bounded retry cache, including failed or unrelated battles.
    var towerRule=catalog.battle.sectionRules&&catalog.battle.sectionRules[19010071];
    if(towerRule&&towerRule.policy==='tower1007-proven-all10-v1'&&(profile.tower1007ChallengeProgress||(profile.battleReceipts||[]).some(function(r){var rows=r.response&&r.response.userQuestBattleResultList;return rows&&rows.length===1&&rows[0].questBattleId>=1901007001&&rows[0].questBattleId<=1901007005;})))tower1007History(profile,catalog,towerRule,stamp);
    if(success){
      if(plan.storyAwardHistory&&canonical(plan.storyAwardHistory)!==canonical(
          storyAwardHistory(s,catalog,q,active.native.scenario,plan.sectionRule)))throw Error('story_award_history_changed');
      var first=progress.cleared!==true,dropCodes=plannedDrops(active,progress);
      row.dropRewardCodes=displayDrops(active,progress).join(',');row.exp=number(plan.exp,'reward_exp');row.riche=number(plan.riche,'reward_riche');
      rank(s,plan,catalog);s.gameUser.riche=add(s.gameUser.riche,row.riche,'riche');
      active.native.playerList.forEach(function(player){
        if(player.helper)return;
        var owned=one(s.userCardList,'id',row['userCardId'+player.pos]),card=master(catalog,'card',owned.cardId),
          chara=one(s.userCharaList,'charaId',card.charaNo),points=plan.cards[String(player.pos)];
        if(!points)throw Error('missing_card_reward_plan');
        var grown=growth.gainExperience(owned,card,number(points.exp,'card_exp'));
        // The editor stores absolute base panels. Apply only the earned curve
        // increment; comparing the edited base against the final curve would
        // erase it (or reject an otherwise valid win with a negative delta).
        var base=owned.level===grown.level?grown.stats:growth.stats(card,owned.level),forceGain=0;
        if(owned.userId!==s.gameUser.userId||!s.userTotalForces||s.userTotalForces.userId!==s.gameUser.userId)
          throw Error('invalid_result_total_forces');
        ['attack','defense','hp'].forEach(function(k){
          var previous=number(owned[k],'card_stat');if(!previous)throw Error('invalid_result_card_stat');
          var delta=Math.min(9007199254740991-previous,number(grown.stats[k]-base[k],'card_growth'));
          owned[k]=previous+delta;forceGain=add(forceGain,delta,'total_forces');
        });
        owned.level=grown.level;owned.experience=grown.experience;
        s.userTotalForces.totalForces=add(s.userTotalForces.totalForces,forceGain,'total_forces');
        var beforeBonds=chara.bondsTotalPt;
        // Original results294941/294987/294997/295007 keep maxed own
        // characters at64000 while still returning their full displayed award.
        // Canonicalize legacy overflow only on this successful party transaction.
        chara.bondsTotalPt=Math.min(64000,add(beforeBonds,points.bondsTotal,'bonds'));row['bondsPt'+player.pos]=number(points.bondsBase,'bonds_base');
        // Original result295007 grants5 free stones on the episode4 crossing;
        // original CharaResult and composeEpisode grant5 at both4 and5.
        // Use credited totals, not displayed campaign points. This stays inside
        // the one receipt-backed transaction, alongside the ordinary rewards.
        [14000,64000].forEach(function(threshold){
          if(beforeBonds<threshold&&chara.bondsTotalPt>=threshold)reward(s,catalog,'ITEM_PRESENTED_MONEY_5',stamp,changed);
        });
        changedCards.push(hydrated(catalog,'card',owned));changedCharas.push(hydrated(catalog,'chara',chara));
      });
      var m1142=rules1142(q),home1142=m1142&&rules1142(catalog.tables.questBattle[String(q.questBattleId)]),w1142;
      var liveRerun=catalog.tables.questBattle[String(q.questBattleId)];
      if(isChocolatEX1124(liveRerun)&&(!isChocolatEX1124(q)||!m1142||!home1142))throw Error('recipe1124_ex_frozen_mission_mismatch');
      if(isSummer2021Stage(liveRerun)&&(!isSummer2021Stage(q)||!m1142||!home1142))throw Error('summer2021_frozen_mission_mismatch');
      if(isWinter1120(liveRerun)&&(!isWinter1120(q)||!m1142||!home1142))throw Error('winter1120_frozen_mission_mismatch');
      if(isKamihama1130(liveRerun)&&(!isKamihama1130(q)||!m1142||!home1142))throw Error('kamihama1130_frozen_mission_mismatch');
      if(isFirstTowerStage(liveRerun)&&(!isFirstTowerStage(q)||!m1142||!home1142))throw Error('first_tower_frozen_mission_mismatch');
      if(isRerunStage(liveRerun)&&(!isRerunStage(q)||!m1142||!home1142))throw Error(isRerunEX(liveRerun)?'rerun_ex_frozen_mission_mismatch':'rerun_frozen_mission_mismatch');
      if(m1142&&home1142&&(home1142.newRules||m1142.newRules||progress[m1142.key||'offline1142Conditions'])&&(!progress.rewardDone||m1142.ownedProof)){
        w1142=evidence1142(progress,m1142,profile);result1142(w1142,params,nativeContinue.count(active),m1142,active.native.playerList.length);
        stars1142(progress,w1142,m1142.codes);
      }
      for(var i=1;i<=3;i++){
        var clear=mission(q['mission'+i],params,active);row['clearedMission'+i]=clear===true;
        if(clear===true)progress['missionStatus'+i]='CLEARED';
      }
      if(!progress.rewardDone && [1,2,3].every(function(i){return progress['missionStatus'+i]==='CLEARED'||q['mission'+i]==='NONE';}) && q.missionRewardCode){
        codes(q.missionRewardCode).forEach(function(code){reward(s,catalog,code,stamp,changed);});progress.rewardDone=true;
      }
      dropCodes.forEach(function(code){reward(s,catalog,code,stamp,changed);});
      if(q.questBattleId===50819010)maid1081TenthClock(profile,active,progress,first,stamp,now);
      // A 1093 Normal first win has two clocks. Keep the receipt on wall time.
      // Either battle can start in-period but finish after closing. Retain
      // both ends only for a continuous historical clock. A genuine in-period
      // replay can then advance the selector without paying the first win again.
      if(q.eventId===1093 && q.sectionId>=509301 && q.sectionId<=509311 &&
         q.questBattleType==='NORMAL' && (q.sectionIndex===1||q.sectionIndex===2) &&
         q.questBattleId===q.sectionId*10+q.sectionIndex && progress.questBattleId===q.questBattleId &&
         progress.userId===s.gameUser.userId){
        var fc=profile.contentClock,fw1093=progress.cn1093FirstWin;
        if(fc && fc.version===1 && fc.mode==='historical' && Number.isSafeInteger(fc.anchor) &&
           Number.isSafeInteger(fc.selectedAt) && Number.isSafeInteger(now) && now>=fc.selectedAt){
          var ft=fc.anchor+(now-fc.selectedAt);
          if(Number.isSafeInteger(ft) && ft>=0 && ft<=4102444800000){
            var when=time(ft),lo1093='2020/04/02 17:00:00',hi1093='2020/04/13 14:59:59';
            if(first && !progress.firstClearedAt && !progress.lastClearedAt && !progress.clearCount && !fw1093 &&
               when>=lo1093 && when<=hi1093){
              progress.cn1093FirstWin={event:1093,section:q.sectionId,quest:q.questBattleId,user:progress.userId,wall:stamp,at:when};
            }else if(row.userId===progress.userId && row.questBattleId===q.questBattleId){
              var from1093=active.limitedMissionContentTime,wall1093=row.createdAt;
              var ms1093=typeof wall1093==='string'?Date.parse(wall1093.replace(/\//g,'-').replace(' ','T')+'Z'):NaN;
              // Both recorded starts have second precision. Compare the whole
              // possible start interval, including a fractional clock anchor.
              var begin1093=Math.max(ms1093,fc.selectedAt),end1093=Math.min(ms1093+999,now);
              if(begin1093<=end1093 && time(ms1093)===wall1093 && typeof from1093==='string' &&
                 from1093>=lo1093 && from1093<=hi1093 && from1093<=when &&
                 from1093>=time(fc.anchor+begin1093-fc.selectedAt) && from1093<=time(fc.anchor+end1093-fc.selectedAt)){
                if(first && !progress.firstClearedAt && !progress.lastClearedAt && !progress.clearCount && !fw1093 && when>hi1093){
                  progress.cn1093FirstWin={event:1093,section:q.sectionId,quest:q.questBattleId,user:progress.userId,
                    wall:stamp,at:when,closed:{start:from1093,wallStart:wall1093}};
                }else if(!first && fw1093 && fw1093.closed && fw1093.at>hi1093 && when<=hi1093 &&
                   fw1093.event===1093 && fw1093.section===q.sectionId && fw1093.quest===q.questBattleId &&
                   fw1093.user===progress.userId && fw1093.wall===progress.firstClearedAt &&
                   Number.isSafeInteger(progress.clearCount) && progress.clearCount>0 && wall1093>=fw1093.wall &&
                   (!fw1093.replay||when<fw1093.replay.at)){
                  fw1093.replay={start:from1093,wallStart:wall1093,wall:stamp,at:when};
                }
              }
            }
          }
        }
      }
      // Diary rerun: a real local win uses wall time for its receipt. Preserve
      // the separately selected content time for its own story menu only.
      if(q.eventId===1035 && q.sectionId===503501 && q.questBattleType==='NORMAL' &&
         q.useItemId==='EVENT_TOWER_1035_KEY' && q.sectionIndex>=1 && q.sectionIndex<=15 &&
         q.questBattleId===(q.sectionIndex<=10?5035010:5035020)+q.sectionIndex &&
         progress.questBattleId===q.questBattleId && progress.userId===s.gameUser.userId){
        var rc35=profile.contentClock,mark35=progress.cn1035LocalSelection;
        if(rc35 && rc35.version===1 && rc35.mode==='historical' && typeof rc35.anchor==='number' &&
           typeof rc35.selectedAt==='number' && isFinite(now) && now>=rc35.selectedAt){
          var ms35=rc35.anchor+(now-rc35.selectedAt);
          if(isFinite(ms35)&&ms35>=0&&ms35<=4102444800000){
            var at35=time(ms35);
            if(first && !mark35 && !progress.firstClearedAt && !progress.lastClearedAt && !(progress.clearCount>0))
              progress.cn1035LocalSelection={edition:1035,quest:q.questBattleId,user:progress.userId,
                firstAt:at35,firstWall:stamp,minAt:at35,maxAt:at35,lastWall:stamp,seen:1};
            else if(!first && mark35 && mark35.edition===1035 && mark35.quest===q.questBattleId &&
                mark35.user===progress.userId && mark35.firstWall===progress.firstClearedAt &&
                mark35.lastWall===progress.lastClearedAt && mark35.seen===progress.clearCount &&
                mark35.seen>=1 && typeof mark35.minAt==='string' && typeof mark35.maxAt==='string' &&
                mark35.minAt<=mark35.firstAt && mark35.firstAt<=mark35.maxAt){
              if(at35<mark35.minAt)mark35.minAt=at35;
              if(at35>mark35.maxAt)mark35.maxAt=at35;
              mark35.seen++;mark35.lastWall=stamp;
            }
          }
        }
      }
      progress.cleared=true;progress.clearCount=add(progress.clearCount||0,1,'clear_count');progress.lastClearedAt=stamp;
      // 1014 only. Preserve the content clock for normal photo cursors as well as the challenge ending.
      // A win already present when upgrading has no known first local content time.
      if(first && q.eventId===1014 && ((q.sectionId===501490||q.sectionId===501491)&&q.sectionIndex<=5||
          q.questBattleType==='NORMAL'&&q.sectionId>=501401&&q.sectionId<=501410&&
          q.sectionIndex<=[6,3,3,5,4,5,3,3,4,5][q.sectionId-501401]) &&
          q.sectionIndex>=1 && q.questBattleId===q.sectionId*10+q.sectionIndex &&
          s.gameUser.userId===progress.userId && profile.contentClock && profile.contentClock.version===1 &&
          profile.contentClock.mode==='historical' && typeof profile.contentClock.anchor==='number' &&
          typeof profile.contentClock.selectedAt==='number'){
        var c1014=profile.contentClock,t1014=c1014.anchor+Math.max(0,now-c1014.selectedAt);
        if(isFinite(t1014)&&t1014>=0&&t1014<=4102444800000){
          var at1014=time(t1014);
          if(q.sectionId>=501490||(at1014>='2018/02/05 17:00:00'&&at1014<='2018/02/15 14:59:59'))
            progress.cn1014FirstWin={edition:1014,quest:q.questBattleId,user:progress.userId,at:at1014};
        }
      }
      // Capture only a new win needed to recognize the documented 1030 story B4 menu.
      // A replay or migrated save must not acquire an invented first-win content time.
      if(first && q.eventId===1030 && q.sectionId===503010 && q.questBattleType==='NORMAL' &&
          q.sectionIndex>=1 && q.sectionIndex<=3 && q.questBattleId===5030100+q.sectionIndex &&
          progress.userId===s.gameUser.userId && profile.contentClock && profile.contentClock.version===1 &&
          profile.contentClock.mode==='historical' && typeof profile.contentClock.anchor==='number' &&
          typeof profile.contentClock.selectedAt==='number'){
        var ribbonAt=profile.contentClock.anchor+Math.max(0,now-profile.contentClock.selectedAt);
        if(isFinite(ribbonAt)&&ribbonAt>=0&&ribbonAt<=4102444800000){
          var ribbonLocal=time(ribbonAt);
          if(ribbonLocal>='2018/07/20 16:00:00'&&ribbonLocal<='2018/08/02 14:59:59')
            progress.cnRibbon1030FirstWin={edition:1030,quest:q.questBattleId,user:progress.userId,at:ribbonLocal};
        }
      }
      if(first&&!(plan.storyAwardHistory&&plan.storyAwardHistory.firstAt))progress.firstClearedAt=stamp;progress.maxDamage=Math.max(progress.maxDamage||0,summary.maxDamage);
      if(w1142){
        w1142.count=progress.clearCount;delete w1142.pending;progress[m1142.key||'offline1142Conditions']=w1142;
        if(!progress.rewardDone||m1142.ownedProof)stars1142(progress,w1142,old1142);
      }
      response.userQuestBattleList=[hydrated(catalog,'questBattle',progress)];
      if(w1142||home1142&&home1142.newRules)view1142(response.userQuestBattleList[0],progress,catalog.tables.questBattle[String(q.questBattleId)]);
      if(q.sectionId===103305&&q.questBattleId>=1033051&&q.questBattleId<=1033056)mirrorFinale.win(s,catalog,q.questBattleId,response,hydrated);
      completeSection(profile,catalog,active,plan,row,response,stamp,changed,now,first);
      var stories=plan.completedStories||[],updated=[];s.userQuestAdventureList=s.userQuestAdventureList||[];
      stories.forEach(function(adventureId){
        var found=s.userQuestAdventureList.filter(function(r){return r.adventureId===adventureId;});
        if(!found.length){var adventure={userId:s.gameUser.userId,adventureId:adventureId,skipped:false,createdAt:stamp};s.userQuestAdventureList.push(adventure);updated.push(clone(adventure));}
      });
      // Gem grants can update a party member already included for bonds, or an
      // owned character outside the party. Return each final row exactly once.
      changedCharas.forEach(function(chara){changed.userCharaList[String(chara.charaId)]=one(s.userCharaList,'charaId',chara.charaId);});
      response.userQuestAdventureList=updated;response.userCardList=changedCards;response.userCharaList=[];
      response.userTotalForces=clone(s.userTotalForces);response.userStatusList=clone(s.userStatusList);
    }
    // Do not show an unpaid first-free ticket as a result on loss or retreat.
    var firstTicket=active.firstFreeTowerKeys||(plan&&plan.dailyTowerKeyEarning&&plan.dailyTowerKeyEarning.firstFreeBasisAP&&plan.dailyTowerKeyEarning);
    if(!success&&firstTicket&&firstTicket.itemId&&row.dropRewardCodes){
      var ticketPrefix='ITEM_'+firstTicket.itemId+'_',bonusPrefix='EVENTEFFECT_DROPADD_'+firstTicket.itemId+'_';
      row.dropRewardCodes=row.dropRewardCodes.split(',').filter(function(code){return code.indexOf(ticketPrefix)!==0&&code.indexOf(bonusPrefix)!==0;}).join(',');
    }
    if(q.questBattleId===5061021&&!success)row.dropRewardCodes='';
    if(summary.nanoha1096Damage!==undefined||summary.nanoha1096Area21Kills!==undefined){
      var is21=summary.nanoha1096Area21Kills!==undefined,sid2=is21?509604:509602,pid2=is21?21:12,target2=is21?20:32000,actual2=is21?summary.nanoha1096Area21Kills:summary.nanoha1096Damage,link2=is21?22:21;
      var aa2=profile.offlineNanoha1096First,area2=aa2&&(is21?aa2.area21:aa2.area12),u2=s.gameUser.userId,list2=s.userEventSingleRaidPointList||[],p2=one(list2.filter(function(x){return x.eventId===1096&&x.userId===u2;}),'pointId',pid2);
      if(!aa2||aa2.owner!==u2||!area2||area2.owner!==u2||area2.policy!==(is21?'area21-kills-v1':'area12-damage-v1')||!p2.point||p2.point.sectionId!==sid2||p2.point.missionType!==(is21?'ENEMY_COUNT':'TOTAL_DAMAGE')||p2.point.missionRequiredCount!==target2||!growth.integer(area2.count)||area2.count<0||area2.count>target2||p2.missionCount!==area2.count)throw Error('nanoha1096_area12_progress');
      var prev2=area2.count;area2.count=prev2+Math.min(target2-prev2,actual2);p2.missionCount=area2.count;var flag2=prev2<target2&&area2.count===target2;
      if(flag2){if(p2.completedAt||p2.point.missionRewardCodes!==(is21?'ITEM_EVENT_SINGLERAID_1096_EXCHANGE_2_3':'ITEM_EVENT_SINGLERAID_1096_EXCHANGE_2_1'))throw Error('nanoha1096_area12_flag_conflict');p2.completedAt=stamp;if(!is21)nano1096Mark(profile,now,area2,'objective',12,stamp);reward(s,catalog,p2.point.missionRewardCodes,stamp,changed);}
      var sec2=one(s.userSectionList,'sectionId',sid2);if(success){if(is21)area2.cleared=true;if(p2.status==='NEW'&&!p2.clearedAt)nano1096Mark(profile,now,area2,'firstClear',pid2,stamp);p2.status='CLEAR';if(!p2.clearedAt)p2.clearedAt=stamp;sec2.cleared=true;if(!sec2.clearedAt)sec2.clearedAt=stamp;response.userSectionList=[hydrated(catalog,'section',sec2)];}
      response.userEventSingleRaidPointList=[clone(p2)];if(!area2.next&&(success||area2.count===target2)&&p2.point.connectPointId===link2&&(!is21||!s.userQuestBattleList.some(function(v){return v&&(v.questBattleId===5096052||v.questBattleId===5096053);}))&&nanoha1096Next(profile,catalog,now,response,is21?509605:509604,link2))area2.next=true;
      if(!is21&&!flag2&&actual2>=target2&&p2.completedAt)nano1096Mark(profile,now,area2,'objective',pid2,stamp,[p2.completedAt]);
      if(success&&p2.clearedAt)nano1096Mark(profile,now,area2,'firstClear',pid2,stamp,[p2.clearedAt]);
      if(area2.next&&(success||actual2>=target2))nano1096Mark(profile,now,area2,'openedNext',link2,stamp,[p2.clearedAt,p2.completedAt]);
      if(!success)row.dropRewardCodes='';response.offlineNanoha1096Result={questBattleId:q.questBattleId,previous:prev2,count:area2.count,flag:flag2,nextPoint:area2.next?link2:null};response.offlineNanoha1096Result[is21?'defeats':'damage']=actual2;
    }
    if(summary.nanoha1096Kills!==undefined){
      var aa=profile.offlineNanoha1096First,uid=s.gameUser.userId,list=s.userEventSingleRaidPointList||[],p11=one(list.filter(function(x){return x.eventId===1096&&x.userId===uid;}),'pointId',11),ee=catalog.singleRaidArchiveMasters.editions[1096];
      if(!aa||aa.owner!==uid||aa.policy!=='nanoha-first-v1'||!growth.integer(aa.count)||aa.count<0||aa.count>8||p11.missionCount!==aa.count||p11.point.sectionId!==509601)throw Error('nanoha1096_progress_conflict');
      var before=aa.count;aa.count=Math.min(8,before+summary.nanoha1096Kills);p11.missionCount=aa.count;var earned=before<8&&aa.count===8;
      if(earned){if(p11.completedAt||p11.point.missionRewardCodes!=='ITEM_EVENT_SINGLERAID_1096_EXCHANGE_2_1')throw Error('nanoha1096_flag_conflict');p11.completedAt=stamp;nano1096Mark(profile,now,aa,'objective',11,stamp);reward(s,catalog,p11.point.missionRewardCodes,stamp,changed);}
      var sec=one(s.userSectionList,'sectionId',509601);if(success){if(p11.status==='NEW'&&!p11.clearedAt)nano1096Mark(profile,now,aa,'firstClear',11,stamp);p11.status='CLEAR';if(!p11.clearedAt)p11.clearedAt=stamp;sec.cleared=true;if(!sec.clearedAt)sec.clearedAt=stamp;response.userSectionList=[hydrated(catalog,'section',sec)];}
      response.userEventSingleRaidPointList=[clone(p11)];if(!aa.next&&(success||aa.count===8)){
        if(p11.point.connectPointId===12&&nanoha1096Next(profile,catalog,now,response)){aa.next=true;delete aa.nextHeld;}else aa.nextHeld=true;}
      if(!earned&&summary.nanoha1096Kills>=8&&p11.completedAt)nano1096Mark(profile,now,aa,'objective',11,stamp,[p11.completedAt]);
      if(success&&p11.clearedAt)nano1096Mark(profile,now,aa,'firstClear',11,stamp,[p11.clearedAt]);
      if(aa.next&&(success||summary.nanoha1096Kills>=8))nano1096Mark(profile,now,aa,'openedNext',12,stamp,[p11.clearedAt,p11.completedAt]);
      if(!success)row.dropRewardCodes='';response.offlineNanoha1096Result={questBattleId:5096011,defeats:summary.nanoha1096Kills,previous:before,count:aa.count,flag:earned,nextPoint:aa.next?12:null};
    }
    bellSecondRecord(profile,catalog,active,summary,success,stamp,response,changed);
    cross1072Record(profile,catalog,summary,success,stamp,response,row);
    if(q.questBattleId===5061011&&plan&&plan.victoryRule&&plan.victoryRule.policy==='bell1061-three-or-elimination-v1'){
      var uid=s.gameUser.userId,priorArea=profile.offlineBell1061FirstArea,pts=(s.userEventSingleRaidPointList||[]).filter(function(w){return w&&w.point&&w.point.sectionId===506101;});
      if(pts.length>1||pts.length&&(pts[0].userId!==uid||pts[0].eventId!=null&&pts[0].eventId!==1061||pts[0].point.eventId!=null&&pts[0].point.eventId!==1061))throw Error('bell1061_area_owner');
      var point=pts[0],existing=point&&point.missionCount!=null?point.missionCount:0;
      if(!growth.integer(existing)||existing<0||priorArea&&(priorArea.owner!==uid||!growth.integer(priorArea.count)||priorArea.count<0||priorArea.count>2))throw Error('bell1061_area_progress');
      var wasDone=!!(point&&point.completedAt)||priorArea&&priorArea.count===2,oldCount=wasDone?2:Math.min(2,Math.max(existing,priorArea?priorArea.count:0)),cnt=Math.min(2,oldCount+params.killNum);
      if(!priorArea&&!point&&cnt===0)profile.offlineBell1061FirstArea={owner:uid,count:0};
      if(cnt!==oldCount){profile.offlineBell1061FirstArea={owner:uid,count:cnt};if(point){point.missionCount=cnt;if(cnt===2&&!point.completedAt)point.completedAt=stamp;}if(cnt===2)reward(s,catalog,'ITEM_EVENT_SINGLERAID_1061_EXCHANGE_2_1',stamp,changed);}
      if(!success)row.dropRewardCodes='';
      if(success){var section=one(s.userSectionList,'sectionId',506101);if(!section.cleared){section.cleared=true;section.clearedAt=stamp;}response.userSectionList=[hydrated(catalog,'section',section)];if(point&&!point.clearedAt)point.clearedAt=stamp;}
      if(point)response.userEventSingleRaidPointList=[clone(point)];
      settle1061Clock(profile,witness1061,now,success,params.killNum,row);
      response.offlineBell1061FirstResult={sectionId:506101,enemyDefeats:params.killNum,count:cnt,objective:2,newFlag:!wasDone&&cnt===2};
    }
    if(catalog.battle.apRule){s.userStatusList=ap.statuses(s,catalog,now);response.userStatusList=clone(s.userStatusList);}
    delete s.gameUser.userQuestBattleResultId;s.userQuestBattleResultList=[clone(row)];
    var publicRow=hydrated(catalog,'questBattle',row);publicRow.formationSheet=clone(master(catalog,'formationSheet',row.formationSheetId));
    if(transitionEnd(publicRow.questBattle))transitionResult(publicRow,success&&rerunFrozen(active,row.userId,transitionEnd(publicRow.questBattle),'endStory'));
    response.userQuestBattleResultList=[publicRow];response.gameUser=clone(s.gameUser);response.user=clone(s.user);
    Object.keys(changed).forEach(function(list){var table={userItemList:'item',userGiftList:'gift',userLive2dList:'live2d',userCharaList:'chara',userPieceList:'piece',userDoppelList:'doppel'}[list],ids=Object.keys(changed[list]);if(ids.length)response[list]=ids.map(function(id){return hydrated(catalog,table,changed[list][id]);});});
    response.questLoop=canLoop(s,catalog,active,params,now);
    // Only the latest receipts are retained; older IDs still reject rather than
    // grant a second reward. A pending newer battle is not overwritten by retry.
    var receipt={id:active.id,requestKey:key,responseVersion:2,response:cacheResponse(response)};
    // If a forward win is already committed but its result page has not opened,
    // the directed old-catalog reader needs the same two post-battle promises.
    var finaleMaster=publicRow.questBattle,finaleId=finaleMaster.endStory;
    if(success&&(finaleId==='508210-10'||finaleId==='508220-10')&&finaleMaster.eventId===1082&&
       finaleMaster.sectionIndex===10&&finaleMaster.sectionId===Number(finaleId.slice(0,6))&&
       active.record.questBattleId===finaleMaster.sectionId*100+10&&
       active.quest.endStory===finaleId&&!active.quest.startStory&&
       Array.isArray(plan.completedStories)&&plan.completedStories.indexOf(finaleId)<0)
      receipt.directed1082EndStory=finaleId;
    var rerunEnd=active.quest&&active.quest.endStory;
    if(success&&rerunFrozen(active,s.gameUser.userId,rerunEnd,'endStory')){
      receipt.rerunStoryEnd=rerunEnd;rerunEndResult(publicRow,rerunEnd);
    }
    var sakuraEnd=active.quest&&active.quest.endStory,sakuraSec=sakuraSection(sakuraEnd);
    if(success&&sakuraSec&&sakuraFrozen(active,row.userId,sakuraSec,true)&&active.dailyTowerKeyCost.debited===true&&Array.isArray(plan.completedStories)&&plan.completedStories.indexOf(sakuraEnd)<0)
      receipt.directed1054EndStory=sakuraEnd;
    if(active.recoveryAttempt){receipt.recoveryAttempt=clone(active.recoveryAttempt);if(active.continueLedger)receipt.continueLedger=clone(active.continueLedger);}
    receipts.push(receipt);profile.battleReceipts=receipts.slice(-8);
    if(!success)close1142(profile,active);
    delete profile.battleSession;
    return {profile:profile,body:response,changed:true};
  }
  return {start1061Clock:start1061Clock,view1061Clock:view1061Clock,isWinter1120:isWinter1120,isSummer2021Stage:isSummer2021Stage,isKamihama1130:isKamihama1130,rerunRegister:rerunRegister,rerunEnds:function(){return clone(rerunEnds);},isFirstTowerStage:isFirstTowerStage,isRerunStage:isRerunStage,isChocolatEX1124:isChocolatEX1124,begin1142:begin1142,close1142:close1142,view1142:view1142,awakeningDetailPreview:awakeningDetailPreview,bellSecondOutcome:bellSecondOutcome,rebel1065Victory:rebel1065Victory,materialSearchIds:materialSearchIds,apply:apply,cacheResponse:cacheResponse,requestKey:requestKey,makePlan:makePlan,definitionForPhase:definitionForPhase,plannedDrops:plannedDrops,displayDrops:displayDrops,enemyCount:enemyCount,additionalDrops:additionalDrops,validateResult:validateResult};
}));
