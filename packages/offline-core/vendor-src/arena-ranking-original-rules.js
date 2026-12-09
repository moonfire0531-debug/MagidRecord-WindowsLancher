/* SPDX-License-Identifier: GPL-3.0-only
 * Original 2024 ranking calendar and source-derived settlement arithmetic.
 * Request/session ownership, durable debits and atomic receipts belong to the
 * ranking route adapter; this module neither starts fights nor mutates profiles.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'));
 else root.MagiaOfflineOriginalArenaRankingRules=factory(root.MagiaOfflineContentClock);
}(this,function(clock){
 'use strict';
 var MAX=9007199254740991,DAY=86400000;
 function nat(n){if(typeof n!=='number'||!isFinite(n)||Math.floor(n)!==n||n<0||n>MAX)throw Error('invalid_original_ranking_number');return n;}
 function add(a,b){return nat(nat(a)+nat(b));}
 function mul(a,b){return nat(nat(a)*nat(b));}
 function phase(m,at){
  nat(at);
  if(at<clock.parse(m.preliminaryRoundStartAt))return false;
  if(at<clock.parse(m.preliminaryRoundEndAt))return 'prelim';
  if(at<clock.parse(m.finalRoundStartAt))return 'counting';
  if(at<clock.parse(m.finalRoundEndAt))return 'final';
  return 'isOver';
 }
 function quota(m,at){
  var p=phase(m,at),key,reset,hhmm=m.preliminaryRoundTerminationTime;
  if(p!=='prelim'&&p!=='final')throw Error('original_ranking_not_in_battle_period');
  if(p==='prelim'){
   if(typeof hhmm!=='string'||!/^\d{4}$/.test(hhmm)||+hhmm.slice(0,2)>23||+hhmm.slice(2)>59)throw Error('invalid_ranking_reset_time');
   var offset=(+hhmm.slice(0,2)*60 + +hhmm.slice(2))*60000;
   reset=Math.floor((at-offset)/DAY)*DAY+offset;
   key='prelim:'+clock.format(reset).slice(0,10);
  }else{reset=clock.parse(m.finalRoundStartAt);key='final';}
  return {phase:p,key:key,resetAt:clock.format(reset),battleLimit:nat(m[p==='prelim'?'preliminaryRoundBattleCount':'finalRoundBattleCount']),reloadLimit:nat(m[p==='prelim'?'preliminaryRoundReloadCount':'finalRoundReloadCount']),endAt:m[p==='prelim'?'preliminaryRoundEndAt':'finalRoundEndAt']};
 }
 function rewards(m,won){
  if(typeof won!=='boolean')throw Error('invalid_original_ranking_outcome');
  return [{itemId:'ARENA_COIN',quantity:nat(m[won?'winArenaItemCount':'loseArenaItemCount'])},{itemId:m.rewardItemId,quantity:nat(m[won?'winRewardItemCount':'loseRewardItemCount'])}];
 }
 function score(m,period,remaining,outcome,team,q,players){
  if(period!=='prelim'&&period!=='final')throw Error('invalid_original_ranking_settlement_period');
  if(outcome!=='WIN'&&outcome!=='LOSE')throw Error('invalid_original_ranking_outcome');
  var power={A:120,B:120,C:120,D:115,E:110,F:100,G:100,H:100,I:100}[team];
  if(!power)throw Error('invalid_original_ranking_team_type');
  var limit=nat(m[period==='prelim'?'preliminaryRoundBattleCount':'finalRoundBattleCount']);
  nat(remaining);if(remaining>limit)throw Error('invalid_original_ranking_remaining');
  var count=limit-remaining,won=outcome==='WIN',base=nat(m[won?'winPoint':'losePoint']);
  if(!won)return {point:base,battleCount:count,powerCents:100,breakCents:100,battleCents:100,rewards:rewards(m,false)};
  ['turns','skillNum','connectNum','magiaNum','doppelNum','chargeMax'].forEach(function(k){nat(q[k]);});
  if(!Array.isArray(players)||players.length<1||players.length>5)throw Error('invalid_original_ranking_players');
  var hp=0,remain=0,alive=0;
  players.forEach(function(p){if(nat(p.hp)===0)throw Error('invalid_original_ranking_hp');hp=add(hp,p.hp);remain=add(remain,p.hpRemain);if(p.hpRemain>0)alive++;});
  var hpPct=Math.floor(mul(remain,100)/hp),turn=[110,110,110,90,72,50,10],charge=[0,0,0,0,0,15,16,17,18,19,25,26,27,28,29,35,36,37,38,39,45];
  var battle=100+(q.turns<7?turn[q.turns]:0)+5*Math.min(q.skillNum,3)+20*Math.min(q.connectNum,Math.min(q.turns-1,3))+
   [0,16,22,27][Math.min(q.magiaNum,3)]+[0,30,40,49][Math.min(q.doppelNum,3)]+
   (hpPct>=80?20:hpPct>=70?15:hpPct>=60?10:hpPct>=50?5:0)+Math.floor(alive*15/players.length)+charge[Math.min(q.chargeMax,20)];
  nat(battle);var digit=count%10,br=digit===3?150:digit===7?200:100;
  // Integer hundredths avoid 3335.9999999999995 -> 3335. Truncation is
  // intentional: source row174860 awards3877, not3878, for exact3877.5.
  var numerator=mul(mul(mul(base,power),br),battle);
  return {point:Math.floor(numerator/1000000),battleCount:count,powerCents:power,breakCents:br,battleCents:battle,rewards:rewards(m,true)};
 }
 function recoverReload(m,at,remaining,itemQuantity){
  quota(m,at);nat(remaining);nat(itemQuantity);
  if(remaining!==0)throw Error('original_ranking_reload_not_empty');
  if(itemQuantity<1)throw Error('insufficient_CURE_BP');
  return {itemId:'CURE_BP',quantity:itemQuantity-1,remainReloadCountOfRanking:3};
 }
 return {phase:phase,quota:quota,score:score,rewards:rewards,recoverReload:recoverReload};
}));
