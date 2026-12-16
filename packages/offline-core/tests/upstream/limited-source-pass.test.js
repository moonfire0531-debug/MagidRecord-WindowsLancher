/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../src/museum-missions'),clock=require('../src/content-clock');
const date='2020/12/16 17:30:00',end='2020/12/28 14:59:59',now=clock.parse(date);
const user='limited-owner',key='userLimitedChallengeList';
function profile(){return {state:{gameUser:{userId:user},[key]:[],userItemList:[],userQuestBattleList:[]}};}
function fixture(){
  const c={tables:{challenge:{},item:{PRESENTED_MONEY:{itemId:'PRESENTED_MONEY'}}},eventTraining:{missionSources:{}}};
  function source(eventId,ids,groupId){
    const group={id:groupId,startAt:date,endAt:end,closeAt:end};
    const out={eventId,entryEnabled:true,policy:'offline-training-quest-missions-v1',groups:[group],challenges:{}};
    ids.forEach(id=>{
      const m={id,groupId,bean:'EVENT_QUEST_CLEAR',parameter:String(id),count:1,rewardCodes:'ITEM_PRESENTED_MONEY_10',
        rewardList:[{presentType:'ITEM',itemId:'PRESENTED_MONEY',quantity:10}],startAt:date,endAt:end,closeAt:end};
      out.challenges[id]=m;c.tables.challenge[id]={...m};
    });
    return out;
  }
  const t=c.eventTraining.missionSources[1094]=source(1094,[30,31],19);
  const w=c.winter1120ClearLimited=source(1120,[10,11],1901120);
  Object.assign(w,{policy:'winter1120-clear-limited-v1',calendarKey:'daily-tower-period-1120',collectIds:[11],collectionEnabled:false});
  return {c,t,w};
}
function ids(c,p=profile(),at=now){return M.project(p,c,at).state[key].map(r=>r.challengeId);}
test('same catalog: hidden 1120 subset and training entry are checked on each projection',()=>{
  const {c,t,w}=fixture();
  assert.deepEqual(ids(c),[10,30,31]);
  const p=M.project(profile(),c,now);
  assert.equal(M.project(p,c,now),p);
  t.entryEnabled=false;w.collectionEnabled=true;
  assert.deepEqual(ids(c),[10,11]);
  c.activityOverrideScope={ordinarySelectionId:'none'};
  assert.deepEqual(ids(c),[]);
  t.entryEnabled=true;
  assert.deepEqual(ids(c),[30,31]);
  delete c.activityOverrideScope;
  assert.deepEqual(ids(c),[10,11,30,31]);
  assert.deepEqual(ids(c,profile(),now-1),[]);
  assert.deepEqual(ids(c,profile(),clock.parse(end)+999),[10,11,30,31]);
  assert.deepEqual(ids(c,profile(),clock.parse(end)+1000),[]);
});
test('bulk index: exact types, ownership, hidden conflicts and strict first-error order',()=>{
  const {c,t,w}=fixture(),p=profile();
  const r={challengeId:30,clearedCount:0,update:false,userId:'other'};
  p.state[key]=[r];
  Object.defineProperty(w.challenges,31,{value:t.challenges[31],configurable:true});
  const held=JSON.stringify(p);
  assert.throws(()=>ids(c,p),/invalid_museum_mission_owner/);
  assert.equal(JSON.stringify(p),held);
  r.userId=user;
  assert.throws(()=>ids(c,p),/conflicting_limited_mission_id/);
  delete w.challenges[31];r.challengeId='30';
  assert.throws(()=>ids(c,p),/unknown_museum_challenge/);
  r.challengeId=30;
  assert.deepEqual(ids(c,p),[30,10,31]);
  for(const field of ['groupId','bean','parameter','parameter2','count','rewardCodes','startAt','endAt','closeAt']){
    const before=t.challenges[31];
    t.challenges[31]={...before,[field]:null};
    assert.throws(()=>ids(c,p),/conflicting_museum_challenge/,field);
    t.challenges[31]=before;
  }
  assert.deepEqual(ids(c),[10,30,31]);
});
test('retirement hides new entries, not prior earned claims; reentry cannot pay twice',()=>{
  const {c,t}=fixture(),p=M.project(profile(),c,now);
  const old=p.state[key].find(r=>r.challengeId===31);
  Object.assign(old,{clearedCount:1,clearedAt:date});
  delete c.eventTraining.missionSources[1094];
  c.eventTraining.retiredMissionSources={1094:{...t,entryEnabled:false,retired:true}};
  assert.deepEqual(ids(c),[10]);
  const claim=q=>M.apply({profile:q},c,{challengeId:31},false,now,(k,v)=>v);
  const first=claim(p);
  assert.equal(first.changed,true);assert.equal(first.profile.state.userItemList[0].quantity,10);
  assert.equal(p.state.userItemList.length,0);
  const retry=claim(first.profile);
  assert.equal(retry.changed,false);assert.equal(retry.profile.state.userItemList[0].quantity,10);
  assert.deepEqual(retry.profile,first.profile);
  c.eventTraining.missionSources[1094]=t;
  assert.throws(()=>claim(p),/conflicting_limited_mission_id/);
});
