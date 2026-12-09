/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
// Synthetic host compatibility cases, not a recovered player save or device run.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const source=process.env.MAGIA_TEST_SOURCE_ROOT||path.resolve(__dirname,'../..');
const F=require(path.join(source,'offline/tests/rank-settlement-fixture'));
const Session=require(path.join(source,'offline/src/session'));
function setup(version=2){
 const f=F.fixture(82,F.ranks[82].currentExp+20,20,82);
 f.catalog.battle.settlementReady=true;
 const saved=f.store.load('new'),plan=saved.profile.battleSession.rewardPlan;
 plan.formatVersion=version;if(version>=2)plan.firstClear=false;if(version===3)plan.masterFirstRewards=[];
 f.store.save('new',saved.profile,saved.revision);
 f.send=()=>Session.create({store:f.store,catalogs:{new:f.catalog},now:()=>F.now}).dispatch('POST','/magica/api/quest/native/result/send',f.params);
 return f;
}
const bank=f=>JSON.stringify(f.bridge.data);
function atomic(f,error){const before=bank(f);for(let n=0;n<2;n++){const r=f.send();assert.equal(r.status,409,JSON.stringify(r));assert.equal(r.body.errorCode,error);assert.equal(bank(f),before,'whole bank and pending preserved');}}
for(const version of [1,2,3])test(`format${version}: missing current rank uses checked current master, exactly once`,()=>{
 const f=setup(version),before=f.store.load('new').profile,request=JSON.stringify(f.params),master=JSON.stringify(f.catalog),first=f.send();
 assert.equal(first.status,200,JSON.stringify(first));const after=f.store.load('new').profile;
 assert.equal(after.state.gameUser.level,82);assert.equal(after.state.gameUser.exp,before.state.gameUser.exp+20);
 assert.equal(after.state.gameUser.riche,before.state.gameUser.riche+20);
 assert.equal(after.state.userQuestBattleList[0].clearCount,3);
 assert.equal(after.state.userStatusList.find(x=>x.statusId==='ACP').point,113);
 assert.equal(after.battleSession,undefined);assert.equal(after.battleReceipts.at(-1).id,before.battleSession.id);
 assert.equal(JSON.stringify(f.params),request);assert.equal(JSON.stringify(f.catalog),master);
 const once=bank(f);assert.equal(f.send().status,200);assert.equal(bank(f),once,'new Session cold replay never rewards twice');
});
test('missing current row plus conflicting shared master is atomic',()=>{const f=setup();f.catalog.battle.economy.rankTable[81].maxAp++;atomic(f,'rank_table_conflict');});
test('current row still absent from both versions is atomic',()=>{const f=setup();delete f.catalog.battle.economy.rankTable[82];atomic(f,'rank_table_missing');});
test('invalid borrowed current row is atomic',()=>{const f=setup();f.catalog.battle.economy.rankTable[82].maxAp=0;atomic(f,'invalid_rank_table');});
test('below-range EXP is not accepted merely because current row was absent',()=>{const f=setup(),p=f.store.load('new');p.profile.state.gameUser.exp=0;f.store.save('new',p.profile,p.revision);atomic(f,'invalid_rank_state');});
test('still-missing successor remains atomic after borrowing current row',()=>{const f=setup(),p=f.store.load('new');p.profile.battleSession.rewardPlan.exp=F.ranks[82].nextExp-p.profile.state.gameUser.exp;f.store.save('new',p.profile,p.revision);atomic(f,'rank_table_incomplete');});
