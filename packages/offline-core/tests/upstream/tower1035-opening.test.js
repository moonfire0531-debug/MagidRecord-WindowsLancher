/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const clock=require('../src/content-clock'),timeline=require('../src/activity-timeline');
const tower=require('../src/event-tower'),missions=require('../src/museum-missions');
const data=require('../data/event-tower-1035.json').events[0];
const rules=require('../data/event-tower-missions-1035.json');
const entry={...data,questIds:rules.questIds};
const catalog={tables:{challenge:rules.challenges,item:{}},eventTower:{events:{1035:entry},missions:rules}};
const raw='2018/09/10 15:10:00',early='2018/09/10 15:59:59',live='2018/09/10 16:00:00';
const profile=()=>({state:{gameUser:{userId:'test'},userItemList:[],userQuestBattleList:[],userLimitedChallengeList:[]}});
test('1035: activation follows the announced event time, not the archive header',()=>{
  assert.equal(data.event.startAt,raw);
  for(const time of [raw,early,live,data.event.endAt]){
    const available=time>=live;
    assert.equal(timeline.visible(data.event,clock.parse(time)),available);
    assert.equal(tower.active(catalog,time),available?entry:null);
    assert.equal(missions.groups(profile(),catalog,clock.parse(time)).length,available?1:0);
    assert.equal(missions.pageRows(profile(),catalog,clock.parse(time)).length,available?25:0);
  }
  assert.equal(tower.active(catalog,'2018/09/18 15:00:00'),null);
  assert.equal(timeline.visible(data.event,clock.parse('2018/09/18 15:00:00')),true);
  assert.equal(data.event.startAt,raw);
  assert.equal(rules.groups[0].startAt,raw);
  for(const alt of [{eventId:1003},{eventType:'OTHER'},{endAt:'2018/09/18 15:00:00'}])
    assert.equal(clock.towerStartAt({...data.event,...alt}),raw);
});
test('1035: guard identified support links without disturbing a pending battle',()=>{
  for(const id of entry.questIds){
    const p=profile(),params={_offlineSupportQuestId:id};
    assert.throws(()=>tower.admitSupport(p,catalog,params,early),/outside_period/);
    tower.admitSupport(p,catalog,params,live);
    p.battleSession={quest:{questBattleId:id}};
    tower.admitSupport(p,catalog,params,early);
  }
  for(const params of [{},{_offlineSupportQuestId:10110151}])tower.admitSupport(profile(),catalog,params,early);
});
test('1035: paid and free-first-clear ordinary quests freeze only in the live period',()=>{
  for(const questType of data.keyRule.earningQuestTypes)for(const usedAp of [0,7])for(const time of [early,live]){
    const p=profile(),c={...catalog,tables:{section:{7:{questType}}}};
    const s=p.battleSession={usedAp,quest:{questBattleId:10,sectionId:7,questBattleType:'NORMAL',consumeType:'FREE_AT_NOT_CLEAR',ap:7},
      native:{playerList:[],waveList:[{}]},rewardPlan:{dropRewards:[]}};
    tower.transaction(profile(),{profile:p},c,{},'/magica/api/quest/start',time);
    const grant=usedAp?s.towerKeyEarning:s.firstFreeTowerKeys;
    assert.equal(grant?grant.quantity:0,time===live?7:0);
    assert.deepEqual(s.rewardPlan.dropRewards,time===live&&!usedAp?['ITEM_EVENT_TOWER_1035_KEY_7']:[]);
  }
});
test('1035: old eligible stamp survives; current offers never create it early',()=>{
  const a=profile(),qid=5035011;
  a.battleSession={quest:{questBattleId:qid}};
  missions.captureBattle(a,catalog,qid,early);
  const ticket=a.battleSession.towerLimitedMission;
  assert.equal(ticket.contract.startAt,raw);
  assert.equal(ticket.eligible,false);
  const settle=()=>{const p=profile();missions.advanceBattle(a,p,catalog,{result:'SUCCESSFUL'},clock.parse(early),{});return p.state.userLimitedChallengeList;};
  assert.equal(settle().length,0);
  ticket.eligible=true; // Frozen before the opening-time correction.
  assert.equal(settle()[0].challengeId,190103501);
  ticket.contract.count++;
  assert.throws(settle,/tower_mission_definition_changed/);
  delete a.battleSession.towerLimitedMission;
  assert.equal(settle().length,0);
});
