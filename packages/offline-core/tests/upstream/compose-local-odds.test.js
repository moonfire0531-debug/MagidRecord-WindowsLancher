/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module');
const source=process.env.MAGIA_TEST_PRODUCTION_ROOT||path.resolve(__dirname,'../..');
// Sparse candidate loading is host-only; ordinary runs load the actual source.
if(process.env.MAGIA_COMPOSE_OVERLAY)for(const leaf of ['growth.js','piece-compose.js','session.js']){
 const file=path.join(source,'offline/src',leaf),m=new Module(file,module);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));require.cache[file]=m;
 m._compile(fs.readFileSync(path.join(process.env.MAGIA_COMPOSE_OVERLAY,'offline/src',leaf),'utf8'),file);
}
const Growth=require(path.join(source,'offline/src/growth')),Session=require(path.join(source,'offline/src/session')),F=require(path.join(source,'offline/tests/fixtures'));
const role='/magica/api/userCard/compose',memoria='/magica/api/userPiece/compose',clone=x=>JSON.parse(JSON.stringify(x));
function fixture(draw){
 const f=F.setup(),saved=f.store.load('new'),s=saved.profile.state,u=s.gameUser.userId;
 s.user.tutorialId='TU997';s.userItemList=[{userId:u,itemId:'COMPOSE_ITEM_LIGHT',quantity:20}];
 f.catalog.tables.piece={1001:{pieceId:1001,rank:'RANK_4',pieceKind:'ABILITY',attack:100,defense:0,hp:200},1002:{pieceId:1002,rank:'RANK_2',pieceKind:'ABILITY',attack:10,defense:0,hp:20}};
 for(const [id,pieceId]of [['base',1001],['material',1002],['duplicate',1001]]){
  const m=f.catalog.tables.piece[pieceId];s.userPieceList.push({id,userId:u,pieceId,level:1,experience:0,lbCount:0,archive:0,protect:false,...Growth.pieceStats(m,1,0)});
 }
 f.catalog.pieceCompose={policy:'client-indexed-piece-compose-v1',outcomePolicy:'normal-until-odds-recovered'};
 f.catalog.tables.challenge={131:{id:131,count:1,bean:'COMPOSE_PIECE_TODAY'},17001:{id:17001,count:1,bean:'COMPOSE_PIECE'}};
 f.store.save('new',saved.profile,saved.revision);f.draws=0;f.saved=()=>f.store.load('new');f.bytes=()=>JSON.stringify(f.saved());
 f.call=(route,body)=>Session.create({store:f.store,catalogs:{new:f.catalog},now:()=>Date.UTC(2026,10,12),random:()=>{f.draws++;return draw;}}).dispatch('POST',route,body);
 f.change=fn=>{const a=f.saved();fn(a.profile);f.store.save('new',a.profile,a.revision);};
 f.role=(extra={})=>f.call(role,{userCardId:'synthetic-card',useItem:{COMPOSE_ITEM_LIGHT:1},...extra});
 f.piece=(material='material')=>f.call(memoria,{baseUserPieceId:'base',materialUserPieceIdList:[material]});return f;
}
test('local probabilities: exact boundaries and 10000 stratified draws give 7500/2000/500',()=>{
 for(const [draw,type]of [[0,1],[.749999999,1],[.75,2],[.949999999,2],[.95,3],[.999999999,3]])assert.deepEqual(Growth.composeOutcome(()=>draw),{successType:type,composeEffect:[1,1.5,2][type-1]});
 const counts=[0,0,0];for(let i=0;i<10000;i++)counts[Growth.composeOutcome(()=>(i+.5)/10000).successType-1]++;assert.deepEqual(counts,[7500,2000,500]);
});
test('invalid probability input is rejected',()=>{for(const n of [-1,1,NaN,Infinity,'0',null])assert.throws(()=>Growth.composeOutcome(()=>n),/invalid_compose_random/);assert.throws(()=>Growth.composeOutcome(1),/invalid_compose_random/);});
for(const [draw,type,effect]of [[.1,1,1],[.8,2,1.5],[.99,3,2]]){
 test('card experience outcome '+type+' uses original effect and charges materials once',()=>{
  const f=fixture(draw),before=f.saved(),card=before.profile.state.userCardList[0],m=f.catalog.tables.card[card.cardId],expected=Growth.plan(card,m,{COMPOSE_ITEM_LIGHT:1},effect),r=f.role();
  assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.body.composeEffect,effect);assert.equal(f.draws,1);const after=f.saved();
  assert.equal(after.profile.state.gameUser.riche,before.profile.state.gameUser.riche-expected.cost);assert.equal(after.profile.state.userItemList[0].quantity,19);
  assert.equal(after.profile.state.userCardList[0].level,expected.level);assert.equal(after.profile.state.userCardList[0].experience,expected.experience);assert.equal(after.profile.rules.composeBonus,'normal');
 });
 test('memoria experience outcome '+type+' persists original enum and replay does not reroll',()=>{
  const f=fixture(draw),r=f.piece();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.body.memoria.successType,type);assert.equal(f.draws,1);
  const piece=f.saved().profile.state.userPieceList.find(x=>x.id==='base');assert.equal(Growth.pieceExperience(piece.level,piece.experience),200*effect);
  assert.equal(f.saved().profile.state.userPieceList.some(x=>x.id==='material'),false);const after=f.bytes(),again=f.piece();assert.equal(again.status,200);assert.deepEqual(again.body,r.body);assert.equal(f.bytes(),after);assert.equal(f.draws,1);
 });
}
test('memoria limit break bonus changes experience, not limit break count',()=>{const f=fixture(.99),r=f.piece('duplicate');assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.body.memoria.successType,3);const p=f.saved().profile.state.userPieceList.find(x=>x.id==='base');assert.equal(p.lbCount,1);assert.equal(Growth.pieceExperience(p.level,p.experience),2000);});
test('request-supplied bonuses are not trusted',()=>{const f=fixture(.1);assert.equal(f.role({composeEffect:2,successType:3}).body.composeEffect,1);const before=f.bytes(),r=f.call(memoria,{baseUserPieceId:'base',materialUserPieceIdList:['material'],successType:3});assert.equal(r.status,409);assert.equal(f.bytes(),before);});
test('invalid resources and random results leave both routes unchanged',()=>{
 for(const route of ['role','piece']){
  const f=fixture(.99);f.change(p=>p.state.gameUser.riche=0);const before=f.bytes(),r=f[route]();assert.equal(r.status,409);assert.equal(f.bytes(),before);assert.equal(f.draws,0);
  const bad=fixture(NaN),old=bad.bytes(),reject=bad[route]();assert.equal(reject.status,409);assert.equal(reject.body.errorCode,'invalid_compose_random');assert.equal(bad.bytes(),old);
 }
});
test('failed commit grants nothing; successful retry grants one upgrade',()=>{
 for(const route of ['role','piece']){const f=fixture(.99),before=f.bytes();f.bridge.fail('off3_new_head');const r=f[route]();assert.equal(r.status,409);assert.equal(r.body.errorCode,'persistence_failed');assert.equal(f.bytes(),before);f.bridge.fail('');const retry=f[route]();assert.equal(retry.status,200,JSON.stringify(retry));assert.equal(route==='role'?retry.body.composeEffect:retry.body.memoria.successType,route==='role'?2:3);}
});
test('old normal memoria receipt replays even with the new probability policy',()=>{
 const f=fixture(.1),r=f.piece();assert.equal(r.status,200);const before=f.bytes();f.call=(route,body)=>Session.create({store:f.store,catalogs:{new:f.catalog},now:()=>Date.UTC(2026,10,12),random:()=>{throw Error('must_not_reroll');}}).dispatch('POST',route,body);assert.deepEqual(f.piece().body,r.body);assert.equal(f.bytes(),before);
});
