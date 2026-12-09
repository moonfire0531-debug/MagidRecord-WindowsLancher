/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaLoginMilestones=factory();
}(this,function(){
  'use strict';
  var own=Object.prototype.hasOwnProperty;
  function nat(x){return typeof x==='number'&&isFinite(x)&&x>=0&&x<=9007199254740991&&Math.floor(x)===x;}
  function time(x){
    if(typeof x!=='string'||!/^\d{4}\/\d\d\/\d\d (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(x))return false;
    var iso=x.replace(/\//g,'-').replace(' ','T')+'Z',d=new Date(iso);
    return isFinite(+d)&&d.toISOString().slice(0,19)===iso.slice(0,19);
  }
  function result(rows,changed,reason){return {changed:changed,reason:reason,rows:rows};}
  function inspect(s,c,stamp,fresh){
    var rows=s&&s.userTotalChallengeList,uid=s&&s.gameUser&&s.gameUser.userId;
    function fail(reason){return {stop:result(rows,false,reason)};}
    if(!uid||typeof uid!=='string'||!time(stamp))return fail('invalid_owner_or_stamp');
    if(!Array.isArray(rows)&&!(fresh&&rows===undefined))return fail('needs_full_mission_list');
    if(!c||!c.missions||c.missions.formatVersion!==1||!Array.isArray(c.missions.totalIds)||!c.tables||!c.tables.challenge)return fail('missing_mission_master');
    var rule=c.missions.progress;
    if(rule&&Array.isArray(rule.totalBeans)&&rule.totalBeans.indexOf('LOGIN_DAYS')>=0)return fail('conflicting_generic_login_producer');
    var defs=Object.create(null),succ=Object.create(null),seen=Object.create(null),all=c.tables.challenge,ids=c.missions.totalIds;
    var i,id,d,r;
    for(i=0;i<ids.length;i++){
      id=ids[i];d=all[id];if(!d||d.id!==id)return fail('invalid_total_definition');
      if(d.bean!=='LOGIN_DAYS')continue;
      if(!nat(id)||!id||!nat(d.count)||!d.count||defs[id])return fail('invalid_login_definition');
      defs[id]=d;
      if(d.requiredChallengeId!==undefined){
        if(!nat(d.requiredChallengeId)||!d.requiredChallengeId)return fail('invalid_login_definition');
        (succ[d.requiredChallengeId]||(succ[d.requiredChallengeId]=[])).push(d);
      }
    }
    var active=[],open=[],closed=[];
    for(i=0;rows&&i<rows.length;i++){
      r=rows[i];if(!r||!nat(r.challengeId)||!own.call(all,r.challengeId))return fail('unknown_mission_row');
      id=r.challengeId;
      if(all[id].bean!=='LOGIN_DAYS')continue;
      if(!defs[id]||seen[id]||r.userId!==uid||!nat(r.clearedCount))return fail('invalid_owned_login_row');
      seen[id]=true;
      if(r.clearedAt!==undefined&&(!time(r.clearedAt)||r.clearedAt>stamp))return fail('invalid_clear_time');
      if(r.receivedAt!==undefined){
        if(!time(r.receivedAt)||!r.clearedAt||r.receivedAt<r.clearedAt||r.receivedAt>stamp||r.clearedCount!==0)return fail('invalid_login_receipt');
        closed.push(r);continue; // Local claims retain this row. Never rewrite or revive it.
      }
      open.push(r);if(!r.clearedAt)active.push(r);
    }
    return {rows:rows,uid:uid,defs:defs,succ:succ,seen:seen,active:active,open:open,closed:closed};
  }
  // Caller certifies a complete *owned* state and exactly one actual, not previously
  // accounted visit. Claim deltas, page reads, elapsed time and loginCount are not visits.
  function advanceVisit(state,catalog,stamp){
    var x=inspect(state,catalog,stamp,false);if(x.stop)return x.stop;
    var rows=x.rows,active=x.active,open=x.open,closed=x.closed,defs=x.defs;
    function hold(reason){return result(rows,false,reason);}
    if(active.length!==1)return hold(active.length?'ambiguous_frontier':'no_active_frontier');
    var cur=active[0],def=defs[cur.challengeId],base=cur.clearedCount,n=base+1,pred=defs[def.requiredChallengeId],i;
    if(base>=def.count||pred&&pred.count>base)return hold('inconsistent_frontier');
    for(i=0;i<open.length;i++){
      if(open[i].clearedCount!==base||(open[i].clearedAt&&defs[open[i].challengeId].count>base))return hold('inconsistent_frontier');
    }
    for(i=0;i<closed.length;i++)if(defs[closed[i].challengeId].count>base)return hold('inconsistent_receipt');
    var hit=n===def.count,next=hit?(x.succ[def.id]||[]):[];
    if(hit&&(next.length>1||next.length&&(next[0].count<=n||x.seen[next[0].id])))return hold('ambiguous_successor');
    var out=[];
    rows.forEach(function(r){
      if(!defs[r.challengeId]||r.receivedAt){out.push(r);return;}
      var copy={};Object.keys(r).forEach(function(k){copy[k]=r[k];});
      copy.clearedCount=n;copy.update=false;
      if(hit&&r===cur){
        copy.clearedAt=stamp;copy.update=true;
        if(next.length)out.push({userId:x.uid,challengeId:next[0].id,clearedCount:n,update:false});
      }
      out.push(copy);
    });
    return result(out,true,hit?(next.length?'threshold_and_successor':'threshold_no_known_successor'):'advanced');
  }
  // Only a verified brand-new account transaction, never an old/empty imported or full preset.
  // The new-account first MyPage baseline is 0/3. The actual first visit is a separate +1.
  function initializeNewAccount(state,catalog,stamp){
    var x=inspect(state,catalog,stamp,true);if(x.stop)return x.stop;
    var d=x.defs[14001];
    if(!d||d.count!==3||d.requiredChallengeId!==undefined)return result(x.rows,false,'missing_original_first_mission');
    if(x.open.length||x.closed.length)return result(x.rows,false,'existing_login_rows');
    return result((x.rows||[]).concat([{userId:x.uid,challengeId:14001,clearedCount:0,update:false}]),true,'initialized_zero');
  }
  return {advanceVisit:advanceVisit,initializeNewAccount:initializeNewAccount};
}));
