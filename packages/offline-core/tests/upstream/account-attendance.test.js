/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),att=require('../src/account-attendance');
const at=Date.UTC(2026,10,19,23,59,59);
const defs=[{id:14001,count:3},{id:14002,count:5,requiredChallengeId:14001},{id:14149,count:1430,requiredChallengeId:14148}].map(x=>({...x,bean:'LOGIN_DAYS'}));
const C={missions:{formatVersion:1,progress:{policy:'indexed-producers-m75',totalBeans:[]},totalIds:defs.map(d=>d.id)},tables:{challenge:Object.fromEntries(defs.map(d=>[d.id,d]))}};
const profile=kind=>({kind,state:{user:{tutorialId:'TU997'},gameUser:{userId:'one',riche:23}}});
test('first home and later same-day mission lookup are distinct; no payout or clock-picker credit',()=>{
 const p=profile('new');p.localAttendanceNewOwner='one';const init=JSON.stringify(p),visit=att.prepare(p,C,at);
 assert.equal(JSON.stringify(p),init);assert.equal(visit.viewRows[0].clearedCount,0);assert.equal(visit.profile.state.userTotalChallengeList[0].clearedCount,1);
 assert.equal(att.prepare({...visit.profile,contentClock:{mode:'historical',anchor:0}},C,at+100),null);
 const future=att.prepare(visit.profile,C,at+10*86400000);assert.equal(future.profile.localAccountAttendance.visits,2);
 assert.equal(future.viewRows[0].clearedCount,2);assert.equal(att.prepare(future.profile,C,at),null);assert.equal(future.profile.state.gameUser.riche,23);
});
test('an observed imported snapshot is a baseline, not authority to recreate earlier tickets',()=>{
 const p=profile('imported-progress');p.state.userTotalChallengeList=[{userId:'one',challengeId:14149,clearedCount:1420,update:false}];
 const first=att.prepare(p,C,at);assert.equal(first.viewRows,null);assert.equal(first.profile.state,p.state);
 const second=att.prepare(first.profile,C,at+2000);assert.deepEqual(second.viewRows,[{userId:'one',challengeId:14149,clearedCount:1421,update:false}]);
 const mixed=att.prepare({...p,kind:'new',localAttendanceNewOwner:'one'},C,at);assert.equal(mixed.viewRows,null);assert.equal(mixed.profile.state,p.state);
 const empty=att.prepare(profile('full-unlock'),C,at);assert.equal(att.prepare(empty.profile,C,at+2000).profile.state.userTotalChallengeList,undefined);
});
test('tutorial, battle, damaged receipt and another save generation do not mint visits',()=>{
 const p=profile('new'),ok=att.prepare(p,C,at).profile;
 for(const q of [{...p,state:{...p.state,user:{tutorialId:'TU010'}}},{...p,battleSession:{}},{...p,scene0Session:{}},{...p,nativePrologue:{phase:'opening'}},{...ok,localStorageEpoch:'reset'},{...ok,localAccountAttendance:null},{...ok,state:{...ok.state,gameUser:{userId:'someone-else'}}}])
   assert.equal(att.prepare(q,C,at+2000),null);
});
