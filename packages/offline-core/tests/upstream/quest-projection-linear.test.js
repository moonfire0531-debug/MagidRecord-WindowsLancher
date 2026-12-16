/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const witch=require('../src/event-witch');
const pillar=require('../src/puella-pillar');

const now='2024/01/01 00:00:00';
const row=(questBattleId,cleared=false)=>({userId:'u',questBattleId,cleared});
function profile(){
  return {state:{gameUser:{userId:'u'},user:{tutorialId:'TU997'},
    userSectionList:[],userQuestBattleList:[],userQuestAdventureList:[]}};
}
function collection(){
  const actor={charaId:3,rewardPieceId:3,targetValue:1,storyId:'x',eventId:8};
  const w={
    exchangePolicy:{formatVersion:1,factorConsumption:false,onePerCharacter:true,rewardLevel:50,rewardLbCount:4},
    mapPolicy:{formatVersion:1},routesEnabled:true,
    eventWitchMaster:{eventType:'WITCH',eventId:8,startAt:now,endAt:'2024/02/01 00:00:00',closeAt:'2024/03/01 00:00:00',
      parameterMap:{NORMALSECTIONID:'1',SUBSECTIONID:'2',CHALLENGESECTIONID:'3'}},
    eventWitch:{eventId:8},eventWitchCharaList:[actor],questIds:[11,21,31]
  };
  for(const t of ['eyesight','hearing','smell','taste','touch']){
    w.eventWitch[t+'ItemId']='X';
    actor[t+'Factor']=0;
  }
  const tables={section:{},questBattle:{},item:{X:{}},piece:{3:{rank:'RANK_4'}}};
  for(const id of [1,2,3]){
    tables.section[id]={questType:'WITCH',eventId:8,openDate:now};
    tables.questBattle[id*10+1]={sectionId:id};
  }
  return {eventWitch:w,tables};
}
function finale(){
  const p=profile(),s=p.state;
  const c={puellaPillar:{gateStory:'g'},tables:{section:{},questBattle:{}}};
  for(const id of [3,1,2]){
    c.tables.section[id]={viewParameterMap:{PUELLAHISTORIA_NORMAL_NUM:99,PUELLAHISTORIA_NORMAL_LAST_SECTION:id===3?1:0}};
    c.tables.questBattle[id*10+1]={sectionId:id,startStory:id===3?'g':'earlier'};
    s.userSectionList.push({userId:'u',sectionId:id});
    s.userQuestBattleList.push(row(id*10+1,id!==3));
  }
  s.userQuestAdventureList.push({userId:'u',adventureId:'g'});
  return {p,c,s};
}

test('collection: strict ID, earned rows and catalog insertion order',()=>{
  const p=profile(),c=collection();
  p.state.userQuestBattleList.push(row('11'),row(21,true),row('__proto__'));
  const q=witch.project(p,c,now,now,false);
  assert.equal(p.state.userQuestBattleList.length,3);
  assert.deepEqual(q.state.userQuestBattleList.map(x=>x.questBattleId),['11',21,'__proto__',11,31]);
  assert.equal(q.state.userQuestBattleList[1].cleared,true);
  assert.deepEqual(witch.project(q,c,now,now,false),q);
});
test('collection: foreign unrelated rows rejected before duplicate, no change of error order',()=>{
  const p=profile(),c=collection(),a=p.state.userQuestBattleList;
  a.push(row(31),row(31),{userId:'v',questBattleId:777});
  assert.throws(()=>witch.project(p,c,now,now,true),/invalid_witch_owner_userQuestBattleList/);
  a.pop();
  assert.throws(()=>witch.project(p,c,now,now,true),/duplicate_witch_quest/);
  assert.deepEqual(a.map(x=>x.questBattleId),[31,31,11,21]);
});
test('finale: first uncleared across sections, not first in each or storage order',()=>{
  const {p,c,s}=finale();
  assert.equal(pillar.gate(p,c),true);
  s.userQuestBattleList[1].cleared=false;
  assert.equal(pillar.gate(p,c),false);
  s.userQuestBattleList[0].cleared=true;
  assert.equal(pillar.gate(p,c),true);
  s.userQuestAdventureList=[];
  assert.equal(pillar.gate(p,c),false);
  assert.deepEqual(s.userQuestBattleList.map(x=>x.questBattleId),[31,11,21]);
});
test('finale: mixed numeric/string IDs stay distinct; duplicates and other owners fail closed',()=>{
  const {p,c,s}=finale();
  const a=s.userQuestBattleList;
  a.push(row('11',true));
  assert.equal(pillar.gate(p,c),true);
  a.push(row(11,true));
  assert.throws(()=>pillar.gate(p,c),/pillar_state_owner/);
  a.pop();
  a[0].userId='v';
  assert.throws(()=>pillar.gate(p,c),/pillar_state_owner/);
  a[0].userId='u';
  s.userSectionList.push(s.userSectionList[0]);
  assert.throws(()=>pillar.gate(p,c),/pillar_state_owner/);
});
function countUnrelated(p,project){
  // Count accesses rather than timing the machine or depending on its heap.
  let reads=0;
  p.state.userQuestBattleList.push({userId:'u',get questBattleId(){reads++;return 900001;}});
  project();
  return reads;
}
test('collection: one unrelated ID read per map, not per master quest',()=>{
  const p=profile();
  assert.equal(countUnrelated(p,()=>witch.project(p,collection(),now,now,true)),1);
});
test('finale: one unrelated ID read across all owned final sections',()=>{
  const {p,c}=finale();
  assert.equal(countUnrelated(p,()=>pillar.gate(p,c)),1);
});

const tower=require('../src/daily-tower');
function towerCatalog(){
  return {
    dailyTower:{routesEnabled:true,sectionIds:[100],schedule:[],quests:{420:{}},
      event:{eventId:1800,eventType:'DAILYTOWER',startAt:now,endAt:'2024/02/01 00:00:00'}},
    tables:{section:{100:{sectionId:100,openDate:now}},questBattle:{420:{questBattleId:420,sectionId:100}}}
  };
}
test('tower: numeric presence stays separate from duplicate text IDs, and a new row counts on re-entry',()=>{
  const p=profile(),c=towerCatalog();
  p.state.userQuestBattleList=[row('420'),row('420'),row([420]),row(19),row(19)];
  const projected=tower.project(p,c,now,now);
  assert.equal(p.state.userQuestBattleList.length,5);
  assert.equal(p.state.userSectionList.length,0);
  assert.deepEqual(projected.state.userQuestBattleList.map(x=>x.questBattleId),['420','420',[420],19,19,420]);
  assert.equal(projected.state.userSectionList[0].canPlay,true);
  const saved=JSON.stringify(projected);
  tower.project(projected,c,now,now,true);
  assert.equal(JSON.stringify(projected),saved);
  projected.state.userQuestBattleList.pop();
  tower.project(projected,c,now,now,true);
  assert.equal(JSON.stringify(projected),saved);
});
test('tower: ownership and malformed ID checks precede event-specific duplicate rejection',()=>{
  const p=profile(),c=towerCatalog(),rows=p.state.userQuestBattleList;
  rows.push(row(420),row(420),row({toString:null}),{...row(8),userId:'other'});
  const run=()=>tower.project(p,c,now,now,true);
  assert.throws(run,/daily_tower_owner_mismatch/);
  rows.pop();
  assert.throws(run,TypeError);
  rows.pop();
  assert.throws(run,/duplicate_daily_tower_quest/);
});
test('tower: indexing a large unrelated history does not push saved quest rows into per-ID lists',()=>{
  const p=profile(),c=towerCatalog();
  const rows=p.state.userQuestBattleList=Array.from({length:2048},(_,i)=>row(i+1000));
  const history=new WeakSet(rows),push=Array.prototype.push;
  let copies=0;
  // Limit instrumentation to this synchronous projection; do not count newly opened rows.
  try{
    Array.prototype.push=function(...args){
      for(const entry of args)if(history.has(entry))copies++;
      return Reflect.apply(push,this,args);
    };
    tower.project(p,c,now,now,true);
  }finally{Array.prototype.push=push;}
  assert.equal(copies,0);
  assert.equal(rows.length,2049);
});
