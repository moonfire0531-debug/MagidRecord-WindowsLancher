/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const missions=require('../src/missions'), battle=require('../src/battle');
const now=Date.UTC(2026,11,15,10),stamp='2026/12/15 10:00:00';
const hydrate=(_,v)=>JSON.parse(JSON.stringify(v));
const row=(challengeId,n=0)=>({userId:'u',challengeId,clearedCount:n});
function task(id,bean,count=1){
  return {id,bean,count,rewardCodes:'RICHE_10',rewardList:[{presentType:'RICHE',quantity:10}]};
}
function setup(){
  const dailyBeans=['COMPOSE_PIECE_TODAY'],totalBeans=['COMPOSE_PIECE','USER_RANK'];
  const c={tables:{challenge:{}},missions:{formatVersion:1,dailyIds:[7],totalIds:[3,2,1,4],
    doppel:{formatVersion:1,ids:[11,12],cardChara:{}},
    progress:{policy:'indexed-producers-m75',dailyBeans,totalBeans}}};
  c.tables.challenge={1:task(1,totalBeans[0]),2:{...task(2,totalBeans[0],2),requiredChallengeId:1},
    3:task(3,totalBeans[1]),4:task(4,totalBeans[1],2),7:task(7,dailyBeans[0]),
    11:{...task(11,'GET_CHARA'),parameter:'5',charaNo:5},
    12:{...task(12,'GET_CHARA'),parameter:'6',charaNo:6}};
  const p={state:{gameUser:{userId:'u',level:1,riche:100},userItemList:[],
    userCharaList:[{userId:'u',charaId:5}],userDailyChallengeList:[],userTotalChallengeList:[],userDoppelChallengeList:[]}};
  return {p,c};
}
test('piece producer, parent threshold, ordered claim and same receipt do not alias state',()=>{
  const {p,c}=setup(), before=missions.project(p,c,now);
  assert.deepEqual(before.state.userTotalChallengeList.map(r=>r.challengeId),[1,3,4]);
  const s=hydrate(null,before),response={};
  missions.advance(before,s,c,{action:'piece'},now,response,hydrate);
  assert.deepEqual(response.userTotalChallengeList.map(r=>r.challengeId),[1,2]);
  assert.deepEqual(response.userDailyChallengeList.map(r=>r.challengeId),[7]);
  assert.equal(before.state.userTotalChallengeList[0].clearedCount,0);
  assert.equal(s.state.userTotalChallengeList[0].clearedAt,stamp);
  assert.deepEqual(s.state.userDoppelChallengeList.map(r=>r.clearedCount),[1,0]);
  response.userTotalChallengeList[0].clearedCount=99;
  assert.equal(s.state.userTotalChallengeList[0].clearedCount,1);
  const x=missions.apply({profile:s,revision:8},c,'total',true,{},now,hydrate);
  assert.equal(x.changed,true);
  assert.equal(x.profile.state.gameUser.riche,120);
  assert.equal(s.state.gameUser.riche,100);
  const y=missions.apply({profile:x.profile,revision:9},c,'total',true,{},now,hydrate);
  assert.equal(y.changed,false);assert.deepEqual(y.body,x.body);
  assert.equal(x.profile.state.gameUser.riche,120);
});
test('same catalog next call sees changed definitions; dated tracks and rewinds keep their own counters',()=>{
  const {p,c}=setup();
  p.state.userDailyChallengeList.push({...row(7,1),clearedAt:stamp});
  const a=missions.project(p,c,now);
  assert.equal(a.state.userDailyChallengeList[0].clearedCount,1);
  assert.equal(missions.project(a,c,now-86400000).state.userDailyChallengeList[0].clearedCount,0);
  const tomorrow=missions.project(a,c,now+86400000);
  assert.equal(tomorrow.state.userDailyChallengeList[0].clearedCount,0);
  assert.equal(tomorrow.state.userDailyChallengeList[0].clearedAt,undefined);
  c.monogatariLaterDaily=[{ids:[7]}];
  c.tables.challenge[4].startAt='2027/01/01 00:00:00';
  const b=missions.project(setup().p,c,now);
  assert.deepEqual(b.state.userDailyChallengeList,[]);
  assert.deepEqual(b.state.userTotalChallengeList.map(r=>r.challengeId),[1,3]);
  c.tables.challenge[4].startAt=stamp;
  c.missions.totalIds.splice(0,1);
  assert.deepEqual(missions.project(setup().p,c,now).state.userTotalChallengeList.map(r=>r.challengeId),[1,4]);
});
test('strict numeric membership, conflicting progress and malformed masters still reject in order',()=>{
  const checks=[
    [s=>{s.userTotalChallengeList=[row(1),row('3')];},'invalid_challenge_id'],
    [(s,c)=>{s.userTotalChallengeList=[row(1),row(3)];c.missions.totalIds[0]='3';},'unknown_mission_definition'],
    [s=>{s.userTotalChallengeList=[row(1),row(1)];},'duplicate_mission'],
    [s=>{s.userTotalChallengeList=[{...row(1),userId:'other'},row(1)];},'invalid_owned_mission'],
    [(s,c)=>{s.userTotalChallengeList=[row(1)];c.tables.challenge[1].count=0;},'invalid_mission_definition'],
    [s=>{s.userDoppelChallengeList=[row(11),row(11)];},'invalid_doppel_progress'],
    [s=>{s.userDoppelChallengeList=[row('11')];},'unknown_doppel_challenge'],
    [s=>{s.userDoppelChallengeList=[{...row(11),userId:'other'}];},'invalid_doppel_owner'],
    [(s,c)=>{c.missions.doppel.ids.push(11);},'duplicate_doppel_definition'],
    [(s,c)=>{c.tables.challenge[12].id=11;},'invalid_doppel_definition'],
    [(s,c)=>{s.userDoppelChallengeList=[row(12)];c.missions.doppel.ids[1]='12';},'unknown_doppel_challenge']
  ];
  for(const [modify,code]of checks){
    const {p,c}=setup();modify(p.state,c);const initial=JSON.stringify(p);
    assert.throws(()=>missions.project(p,c,now),{message:code});assert.equal(JSON.stringify(p),initial);
  }
});
test('episode projection and admission keep first and replay gates separate',()=>{
  const prev={sectionId:21,questType:'CHARA',genericId:5,genericIndex:1,charaId:5};
  const def={...prev,sectionId:22,genericIndex:2};
  const rules={laterSectionIds:[22],replaySectionIds:[],replayPolicy:'saved-cleared-character-replay-v1'};
  const c={tables:{section:{21:prev,22:def}},battle:{characterStories:rules}};
  const s=setup().p.state;s.userSectionList=[{userId:'u',sectionId:21,cleared:true}];
  const both=expected=>{
    assert.equal(battle.characterSectionOpen(s,c,def),expected);
    const lookup={};
    for(let i=0;i<2;i++)assert.equal(battle.characterSectionOpen(s,c,def,null,lookup),expected);
  };
  both(true);
  rules.laterSectionIds[0]='22';both(false);
  rules.replaySectionIds.push(22);both(false);
  s.userSectionList.push({userId:'other',sectionId:22,cleared:true});both(false);
  s.userSectionList[1].userId='u';both(true);
  s.userSectionList[0].cleared=false;both(false);
  s.userSectionList[0].cleared=true;
  s.userCharaList.push({userId:'u',charaId:5});both(false);
});
