/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
// Rebuilt locally from reviewed API intent; all masters and profiles below are synthetic.
const test=require('node:test'),assert=require('node:assert/strict'),Tower=require('../src/daily-tower');
const copy=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const c={tables:{section:{},questBattle:{},piece:{}},battle:{quests:{}},dailyTowerEvents:{}};
 for(const eventId of [1,2]){
  const sid=eventId*10,qid=sid*10,d={routesEnabled:true,event:{eventId,eventType:'DAILYTOWER',startAt:'2026/01/01 00:00:00',endAt:'2026/12/31 23:59:59'},sectionIds:[sid],quests:{[qid]:{}},schedule:[]};
  c.tables.section[sid]={sectionId:sid,eventId,openDate:'2026/01/01 00:00:00'};
  c.tables.questBattle[qid]={questBattleId:qid,eventId,sectionId:sid,mission1:'NONE',mission2:'NONE',mission3:'NONE'};
  c.battle.quests[qid]={native:{waveList:[{}]}};c.dailyTowerEvents[eventId]=d;if(eventId===1)c.dailyTower=d;
 }
 const p={formatVersion:1,state:{user:{tutorialId:'TU997'},gameUser:{userId:'synthetic'},userSectionList:[],userQuestBattleList:[],userDeckList:[]}};
 return{c,p,time:'2026/11/11 00:00:00',stamp:'2026/11/11 00:00:00'};
}
function project(f){return Tower.project(f.p,f.c,f.time,f.stamp);}
test('projects both independent events without mutating caller or catalog',()=>{const f=fixture(),a=JSON.stringify(f);const p=project(f);assert.deepEqual(p.state.userSectionList.map(x=>x.sectionId),[10,20]);assert.equal(p.state.userQuestBattleList.length,2);assert.equal(JSON.stringify(f),a);});
test('forced event excludes other active events',()=>{const f=fixture();f.c.activityOverrideScope={dailyTowerEventId:2};assert.deepEqual(project(f).state.userSectionList.map(x=>x.sectionId),[20]);});
test('tutorial-unfinished does not gain event access',()=>{const f=fixture();f.p.state.user.tutorialId='TU010';assert.equal(project(f).state.userSectionList.length,0);});
test('expired calendar disables previously projected sections',()=>{const f=fixture();f.p=project(f);f.time='2027/01/01 00:00:00';assert.ok(project(f).state.userSectionList.every(x=>x.canPlay===false));});
test('foreign-owner section is rejected',()=>{const f=fixture();f.p.state.userSectionList=[{userId:'other',sectionId:10}];assert.throws(()=>project(f),/daily_tower_owner_mismatch/);});
test('duplicate section identity is rejected',()=>{const f=fixture();f.p.state.userSectionList=[{userId:'synthetic',sectionId:10},{userId:'synthetic',sectionId:10}];assert.throws(()=>project(f),/duplicate_daily_tower_section/);});
test('duplicate quest identity is rejected',()=>{const f=fixture();f.p.state.userQuestBattleList=[{userId:'synthetic',questBattleId:100},{userId:'synthetic',questBattleId:100}];assert.throws(()=>project(f),/duplicate_daily_tower_quest/);});
test('unfulfilled prerequisite stays closed',()=>{const f=fixture();f.c.tables.section[20].openConditionSectionId=10;assert.deepEqual(project(f).state.userSectionList.map(x=>x.sectionId),[10]);});
test('completed prerequisite permits opening',()=>{const f=fixture();f.c.tables.section[20].openConditionSectionId=10;f.p.state.userSectionList=[{userId:'synthetic',sectionId:10,cleared:true}];assert.deepEqual(project(f).state.userSectionList.map(x=>x.sectionId),[10,20]);});
test('endless event creates exactly three independent decks',()=>{const f=fixture();f.c.tables.section[20].parameter='DAILYTOWERTYPE=ENDLESSCHALLENGE';const p=project(f);assert.deepEqual(p.state.userDeckList.map(x=>x.deckType),[61,62,63]);f.p=p;assert.equal(project(f).state.userDeckList.length,3);});
test('incomplete registry is rejected',()=>{const f=fixture();delete f.c.dailyTowerEvents[2].quests;assert.throws(()=>project(f),/daily_tower_definition_incomplete/);});
test('metadata contains only visible active event masters and copies them',()=>{const f=fixture(),m=Tower.metadata(f.p,f.c,f.time);assert.equal(m.length,2);m[0].eventId=99;assert.equal(f.c.dailyTower.event.eventId,1);f.time='2027/01/01 00:00:00';assert.deepEqual(Tower.metadata(f.p,f.c,f.time),[]);});
