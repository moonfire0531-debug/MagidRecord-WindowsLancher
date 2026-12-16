/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const missions=require('../src/group-battle-missions');
const coin='EVENT_GROUPBATTLE_2039_COIN',t=Date.parse('2024-07-16T20:30:14Z');
const event={regularEventId:2039,startAt:'2024/07/16 15:10:00',endAt:'2024/07/21 15:59:59',closeAt:'2024/07/29 14:59:59',
  viewParameterMap:{CHALLENGE_GROUP_ID:'256'},regularEventGroupBattle:{medalItemId:coin}};
const c={groupBattle:{policy:'indexed-group-battle-2039-local-v1',boss:{questBattleId:4203901},event},
  tables:{item:{[coin]:{itemCode:coin,name:'medal'}}}};
const copy=x=>JSON.parse(JSON.stringify(x)),hydrate=(k,a)=>copy(a);
function profile(){
  return {state:{gameUser:{userId:'qa'},userItemList:[{itemId:coin,userId:'qa',quantity:0,total:0}]},
    groupBattle:{formatVersion:1,eventId:2039,userId:'qa',member:{userId:'qa',regularEventId:2039,groupId:'offline-group-2039-qa',
      totalBattleCount:0,totalGp:0,totalDamage:0}}};
}
function send(p,at,gp,damage,status='SUCCESSFUL'){
  const g=p.groupBattle,m=g.member,body={},simulate=status==='SIMULATE';
  const battle=p.battleSession={simulate,id:'battle-'+at,quest:{questBattleId:4203901}};
  missions.begin(p,c,at);delete p.battleSession;
  if(!simulate){m.totalBattleCount++;m.totalGp+=gp;m.totalDamage+=damage;}
  missions.advance(p,c,at,battle,{regularEventId:2039,groupBattleStatus:status,userId:'qa',groupId:m.groupId,
    userQuestBattleResultId:battle.id,gp,damage},body);
  return body.userLimitedChallengeList;
}
test('2039: empty roots, no simulate, sparse deltas and failed scored fights',()=>{
  const p=profile();
  assert.deepEqual(missions.rows(p,c,t).map(x=>x.challengeId),[203901,203907,203921]);
  assert.equal(send(p,t,10000000,30000000,'SIMULATE'),undefined);
  assert.equal(send(p,t+1,10784175,181246648).length,28);
  assert.equal(send(p,t+2,47082,1730992,'FAILED'),undefined);
  const r=send(p,t+3,364,21443,'FAILED');
  assert.deepEqual(r.map(x=>[x.challengeId,x.update]),[[203902,true],[203903,false]]);
  const counts=missions.rows(p,c,t+3);
  assert.equal(counts.length,29);
  assert.equal(counts.find(x=>x.challengeId===203907).clearedCount,10831621);
  assert.equal(counts.find(x=>x.challengeId===203921).clearedCount,181246648);
});
test('2039: claim a later tier first; batch and single replay after spending are read-only',()=>{
  const p=profile();send(p,t,10784175,181246648);
  missions.claim(p,c,t,203931,false,hydrate);
  assert.equal(missions.claim(p,c,t,0,true,hydrate).body.userLimitedChallengeList.length,26);
  assert.deepEqual(missions.rows(p,c,t).map(x=>x.challengeId),[203902]);
  const w=p.state.userItemList[0];assert.equal(w.quantity,850);assert.equal(w.total,850);
  w.quantity=0;
  const cold=copy(p);
  for(const all of [true,false]){
    const res=missions.claim(cold,c,t,203931,all,hydrate);
    assert.equal(res.changed,false);assert.equal(res.body.userItemList,undefined);
  }
  assert.deepEqual(cold,p);
});
test('2039: separate play and claim windows, keep receipts on rewind and block foreign inventory',()=>{
  const p=profile();send(p,t,1708715,47863179);
  const close=Date.parse('2024-07-29T14:59:59Z');
  assert.throws(()=>missions.claim(p,c,t-1,203901,false,hydrate));
  const bad=copy(p);bad.state.userItemList[0].userId='other';
  const before=copy(bad);
  assert.throws(()=>missions.claim(bad,c,close,0,true,hydrate));assert.deepEqual(bad,before);
  assert.equal(missions.claim(p,c,close,0,true,hydrate).changed,true);
  assert.equal(missions.groups(p,c,close).length,1);assert.equal(missions.groups(p,c,close+1000).length,0);
  assert.throws(()=>missions.claim(p,c,close+1000,0,true,hydrate));
  assert.throws(()=>missions.claim(p,c,t,0,true,hydrate));
  assert.equal(p.state.userItemList[0].quantity,850);
});
test('2039: no automatic credit from prior totals, competing legacy rows or an older in-flight battle',()=>{
  const p=profile();p.groupBattle.member.totalBattleCount=14;
  assert.equal(missions.rows(p,c,t)[0].clearedCount,0);
  missions.advance(p,c,t,{simulate:false,quest:{questBattleId:4203901}}, {},{});
  assert.throws(()=>missions.claim(p,c,t,0,true,hydrate));
  p.state.userLimitedChallengeList=[{challengeId:203901,userId:'qa'}];
  assert.deepEqual(missions.rows(p,c,t),[]);
});

test('2039: only a current local paid ledger may refresh a single owned medal balance',()=>{
  const p=profile();
  assert.equal(missions.paidWallet(p,c,t),null);
  send(p,t,10784175,181246648);
  assert.equal(missions.paidWallet(p,c,t),null);
  missions.claim(p,c,t,203931,false,hydrate);
  const wallet=p.state.userItemList[0];
  assert.equal(wallet.quantity,30);
  wallet.quantity=0; // All spent, total earned remains positive.
  const snapshot=copy(p);
  assert.equal(missions.paidWallet(p,c,t),wallet);
  assert.deepEqual(p,snapshot);
  assert.equal(missions.paidWallet(p,c,Date.parse('2024-07-29T15:00:00Z')),null);
  for(const edit of [
    x=>x.groupBattle.userId='foreign',x=>x.groupBattle.eventId=2019,
    x=>x.state.userItemList.push(copy(wallet)),x=>x.state.userItemList[0].userId='foreign',
    x=>x.state.userItemList[0].quantity=-1,x=>x.state.userItemList=[],
    x=>x.state.userLimitedChallengeList=[{challengeId:203931}]
  ]){
    const x=copy(p);edit(x);assert.equal(missions.paidWallet(x,c,t),null);
  }
});
