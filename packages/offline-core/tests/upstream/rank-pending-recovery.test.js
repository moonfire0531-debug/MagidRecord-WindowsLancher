/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
// Rebuilt locally after credit exhaustion; NOT the unretrieved API original.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const F=require('./rank-settlement-fixture');
const source=process.env.MAGIA_TEST_SOURCE_ROOT||path.resolve(__dirname,'../..');
const Session=require(path.join(source,'offline/src/session'));
const endpoint='/magica/api/quest/native/result/send';
function setup(level=81,exp=204540,gain=20,missing=82,version=1){
 const f=F.fixture(level,exp,gain,missing);f.catalog.battle.settlementReady=true;
 const saved=f.store.load('new'),plan=saved.profile.battleSession.rewardPlan;
 plan.formatVersion=version;if(version>=2)plan.firstClear=false;if(version===3)plan.masterFirstRewards=[];
 f.store.save('new',saved.profile,saved.revision);
 f.send=()=>Session.create({store:f.store,catalogs:{new:f.catalog},now:()=>F.now}).dispatch('POST',endpoint,f.params);
 return f;
}
const data=f=>JSON.stringify(f.bridge.data);
function refused(f,pattern){const before=data(f),result=f.send();assert.equal(result.status,409,JSON.stringify(result));assert.match(result.body.errorCode,pattern);assert.equal(data(f),before,'all persisted bytes, pending battle and rewards must stay intact');return result;}
for(const version of [1,2,3]){
 test(`format${version}: recover known rank82 without rebuilding rewards, once only`,()=>{
  const f=setup(81,204540,20,82,version),before=f.store.load('new').profile.state;
  const catalog=JSON.stringify(f.catalog),first=f.send();assert.equal(first.status,200,JSON.stringify(first));
  const after=f.store.load('new').profile.state;
  assert.equal(after.gameUser.level,82);assert.equal(after.gameUser.exp,204560);
  assert.equal(after.gameUser.riche,before.gameUser.riche+20);
  assert.equal(after.userStatusList.find(x=>x.statusId==='ACP').point,113+F.ranks[82].maxAp);
  assert.equal(JSON.stringify(f.catalog),catalog,'do not mutate rank masters');
  const once=data(f);f.send();assert.equal(data(f),once,'duplicate callback cannot award twice');
 });
 test(`format${version}: missing83 failure is atomic and NOT fixed`,()=>refused(setup(82,218122,117,null,version),/rank_table_incomplete/));
}
test('complete frozen plan remains authoritative if a newer catalog disagrees',()=>{const f=setup(81,204540,20);const p=f.store.load('new');p.profile.battleSession.rewardPlan.rankTable['82']=F.copy(F.ranks[82]);f.store.save('new',p.profile,p.revision);f.catalog.battle.economy.rankTable['82'].maxAp++;assert.equal(f.send().status,200);});
test('conflicting shared anchor cannot bridge catalog versions',()=>{const f=setup();f.catalog.battle.economy.rankTable['81'].maxAp++;refused(f,/rank_table_conflict/);});
test('missing settlement starting anchor cannot bridge catalog versions',()=>{const f=setup();delete f.catalog.battle.economy.rankTable['81'];refused(f,/rank_table_incomplete/);});
test('missing row in both frozen/current tables remains 409',()=>{const f=setup();delete f.catalog.battle.economy.rankTable['82'];refused(f,/rank_table_incomplete/);});
test('invalid borrowed AP does not commit rewards',()=>{const f=setup();f.catalog.battle.economy.rankTable['82'].maxAp=0;refused(f,/invalid_rank_table/);});
test('invalid borrowed EXP range does not commit rewards',()=>{const f=setup();f.catalog.battle.economy.rankTable['82'].nextExp=0;refused(f,/invalid_rank_table/);});
test('discontinuous borrowed row does not commit rewards',()=>{const f=setup();f.catalog.battle.economy.rankTable['82'].currentExp++;refused(f,/discontinuous_rank_table/);});
test('later missing83 rolls back an earlier borrowed82 including AP',()=>refused(setup(81,204540,14000,82),/rank_table_incomplete/));
test('rank82 one EXP below boundary still succeeds',()=>{const f=setup(82,218122,116,null);assert.equal(f.send().status,200);assert.equal(f.store.load('new').profile.state.gameUser.level,82);});
test('rank100 short run succeeds; not proof of all ranks working',()=>assert.equal(setup(100,828199,117,null).send().status,200));
test('rank101 to missing102 still fails atomically',()=>refused(setup(101,F.ranks[101].nextExp-1,1,null),/rank_table_incomplete/));
test('rank92 to missing93 still fails atomically',()=>refused(setup(92,F.ranks[92].nextExp-1,1,null),/rank_table_incomplete/));
test('same persisted failure repeats without deleting pending battle',()=>{const f=setup(82,218122,150,null);refused(f,/rank_table_incomplete/);refused(f,/rank_table_incomplete/);assert.ok(f.store.load('new').profile.battleSession);});
test('frozen gain is used, not a mutated quest EXP field',()=>{const f=setup();f.catalog.tables.questBattle['9915801'].exp=999999;assert.equal(f.send().status,200);assert.equal(f.store.load('new').profile.state.gameUser.exp,204560);});
