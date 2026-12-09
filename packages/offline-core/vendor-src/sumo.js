/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MagiaOfflineSumo=factory();}(this,function(){
 'use strict';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function check(v,e){if(!v)throw Error(e);}
 function integer(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<2147483647;}
 // Original 2021 roster16; 2022 adds the twelve original IDs18..29.
 // Original 2024 local physics/assets are reused, not claimed byte-identical to historical releases.
 function definition(id,start,end,max){var ids=[];for(var i=1;i<=max;i++)if(i!==17)ids.push(i);return {key:'banner-activity-'+id,bannerId:id,eventType:'SUMO',startAt:start,endAt:end,closeAt:end,characterIds:ids,physicsRevisionReused:2024,exactHistoricalPhysicsVerified:false};}
 var periods=[definition(585,'2021/04/01 00:00:00','2021/04/14 14:59:59',16),definition(784,'2022/04/01 00:00:00','2022/04/18 14:59:59',29)];
 var current=definition(1202,'2024/04/01 00:00:00','2024/04/22 14:59:59',41);
 function period(time){for(var i=0;i<periods.length;i++)if(time>=periods[i].startAt&&time<=periods[i].endAt)return clone(periods[i]);return clone(current);}
 function chara(n,spec){return integer(n)&&spec.characterIds.indexOf(n)>=0;}
 function ledger(profile,spec){var s=(spec.bannerId===1202?profile.sumo:profile.sumoPeriods&&profile.sumoPeriods[spec.key])||{version:1,generation:0,lastRound:0,active:null,receipts:[],totals:{win:0,lose:0,draw:0,abandoned:0}};check(s.version===1&&integer(s.generation)&&integer(s.lastRound)&&Array.isArray(s.receipts)&&s.totals,'invalid_sumo_ledger');return clone(s);}
 function body(s,spec){var out=clone(s);out.period=clone(spec);return {resultCode:'success',offlineSumo:out};}
 function read(profile,time){var spec=period(time);return body(ledger(profile,spec),spec);}
 function apply(saved,action,input,now,time){
  var spec=period(time);check(input._offlinePeriodKey===undefined||input._offlinePeriodKey===spec.key,'sumo_period_mismatch');
  var p=clone(saved.profile),s=ledger(p,spec),changed=false;
  if(action==='start'){
   check(typeof input.requestId==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(input.requestId),'invalid_sumo_request');
   check(chara(input.playerId,spec)&&chara(input.enemyId,spec)&&typeof input.transformed==='boolean','invalid_sumo_character');
   check(!input.transformed||input.playerId===2,'invalid_sumo_transformation');
   if(s.active&&s.active.requestId===input.requestId){check(s.active.playerId===input.playerId&&s.active.enemyId===input.enemyId&&s.active.transformed===input.transformed,'sumo_request_conflict');return {changed:false,profile:p,body:body(s,spec)};}
   check(integer(input.generation)&&input.generation===s.generation,'stale_sumo_generation');
   if(s.active)s.totals.abandoned++;
   s.lastRound++;s.generation++;s.active={id:'sumo-'+(spec.bannerId===1202?'':spec.bannerId+'-')+s.lastRound,requestId:input.requestId,round:s.lastRound,playerId:input.playerId,enemyId:input.enemyId,transformed:input.transformed,startedAt:now};changed=true;
  }else if(action==='result'){
   check(['win','lose','draw'].indexOf(input.result)>=0&&integer(input.playerTaps)&&integer(input.enemyTaps),'invalid_sumo_result');
   var previous=s.receipts.filter(function(r){return r.id===input.id;})[0];
   if(previous){check(previous.result===input.result&&previous.playerTaps===input.playerTaps&&previous.enemyTaps===input.enemyTaps,'sumo_result_conflict');return {changed:false,profile:p,body:body(s,spec)};}
   check(s.active&&s.active.id===input.id,'sumo_round_not_active');
   var receipt=clone(s.active);receipt.result=input.result;receipt.playerTaps=input.playerTaps;receipt.enemyTaps=input.enemyTaps;receipt.finishedAt=now;
   s.receipts.push(receipt);if(s.receipts.length>32)s.receipts.shift();s.totals[input.result]++;s.active=null;s.generation++;changed=true;
  }else throw Error('unsupported_sumo_action');
  if(spec.bannerId===1202)p.sumo=s;else{p.sumoPeriods=p.sumoPeriods||{};p.sumoPeriods[spec.key]=s;}return {changed:changed,profile:p,body:body(s,spec)};
 }
 return {read:read,apply:apply,period:period,historicalPeriods:function(){return clone(periods);}};
}));
