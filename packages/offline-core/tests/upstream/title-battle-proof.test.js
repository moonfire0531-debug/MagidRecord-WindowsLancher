/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {missingTitles,restoreTitles}=require('../src/personalization');
const now=Date.UTC(2020,11,21,3,4,5),uid='owner',other='another';
function build(){
 const state={gameUser:{userId:uid},userTitleList:[],userQuestBattleList:[]};
 const p={kind:'normal',state},c={tables:{title:{},section:{},questBattle:{}},dailyTowerEvents:{}};
 const {title,section,questBattle}=c.tables;
 function tower(eventId,sectionId,titleId,description,size=3){
  title[titleId]={id:titleId,description};
  const quests={};
  const parameterMap={ENDLESSCHALLENGESECTIONID:String(sectionId)};
  c.dailyTowerEvents[eventId]={event:{eventId,eventType:'DAILYTOWER',parameterMap},sectionIds:[sectionId],quests};
  section[sectionId]={sectionId,eventId,questType:'DAILYTOWER',parameter:'DAILYTOWERTYPE=ENDLESSCHALLENGE'};
  for(let i=1;i<=size;i++){
   const id=sectionId*10+i;
   quests[id]={};questBattle[id]={questBattleId:id,eventId,sectionId,questBattleType:'ENDLESS',sectionIndex:i};
  }
 }
 tower(1120,512098,5120001,'百禍チャレンジクリア【Christmas String】');
 tower(1197,519798,5197001,'百禍チャレンジクリア【かごめの百怪波瀾】');
 tower(1218,521850,5218001,title[5197001].description);
 tower(1199,519998,5199002,'百禍チャレンジ特別編クリア【パラダイスシフト】',4);
 title[5117001]={id:5117001,description:'百禍チャレンジクリア【聖夜に刻む１ページ】'};
 title[5127001]={id:5127001,description:'百禍チャレンジクリア【ウワサアクアリウムへようこそ】'};
 section[104260]={sectionId:104260,questType:'MAIN',genericId:42,genericIndex:60,difficulty:100,viewParameterMap:{SCENE0_CHALLENGEBATTLE_NUM:'3'}};
 for(const [id,boss] of [[10426001,'委員長の魔女'],[10426010,'鳥かごの魔女']]){
  questBattle[id]={questBattleId:id,sectionId:104260,difficulty:100,parameterMap:{BOSS_NAME:boss}};
  const n=id-10426000+8000000;title[n]={id:n};
 }
 return {p,c,state,rows:state.userQuestBattleList,ids:()=>missingTitles(p,c,now).map(x=>x.titleId)};
}
function win(questBattleId,extra){return {questBattleId,userId:uid,cleared:true,...extra};}
const trio=section=>[1,2,3].map(i=>win(section*10+i));
test('battle titles: one bounded scan for simultaneous rules, one save and no repeated award',()=>{
 const {p,c,rows,state}=build();
 let reads=0;
 for(let i=0;i<6802;i++)rows.push(Object.freeze({get questBattleId(){reads++;return 300000+i;}}));
 rows.push(win(10426010),...trio(511750),...trio(512750),...trio(512098),...trio(521850),win(5199984),win(10426001));
 Object.freeze(rows);
 const before=state.userTitleList;
 const added=restoreTitles(p,c,now);
 assert.deepEqual(added,[5117001,5120001,5127001,5199002,5218001,8000001,8000010].map(titleId=>({userId:uid,titleId,createdAt:'2020/12/21 03:04:05'})));
 assert.equal(reads,6802);assert.equal(before.length,0);
 const kept=state.userTitleList;assert.deepEqual(kept,added);
 assert.deepEqual(restoreTitles(p,c,now),[]);assert.equal(state.userTitleList,kept);
});
test('battle titles: duplicates are ambiguous before ownership and win checks, even with a third good row',()=>{
 for(const id of [10426001,5199984,5120981,5218501,5117501,5127501]){
  const {rows,ids}=build();
  if(id!==10426001&&id!==5199984)rows.push(win(id+1),win(id+2));
  rows.push(null,win(String(id)),win(id,{userId:other}),win(id));
  assert.deepEqual(ids(),[]);
  rows.push(win(id));assert.deepEqual(ids(),[]);
  rows.splice(-3,2);assert.equal(ids().length,1);
  rows.push(win(id,{cleared:false}));assert.deepEqual(ids(),[]);
  rows.pop();rows.at(-1).cleared=1;assert.deepEqual(ids(),[]);
  rows.at(-1).cleared=true;rows.at(-1).userId=other;assert.deepEqual(ids(),[]);
  rows.pop();assert.deepEqual(ids(),[]);
 }
});
test('battle titles: numeric identity only and no state cached across edits or slots',()=>{
 const {p,c,state,rows,ids}=build();
 rows.push(win('10426001'),win(new Number(10426001)),win({toString(){throw Error('coercion');}}));
 assert.deepEqual(ids(),[]);
 rows.push(win(10426001));assert.deepEqual(ids(),[8000001]);
 rows.at(-1).questBattleId=10426010;assert.deepEqual(ids(),[8000010]);
 state.userQuestBattleList=[win(10426001)];assert.deepEqual(ids(),[8000001]);
 const b=build();assert.deepEqual(missingTitles(b.p,c,now),[]);
 assert.equal(p.state.userTitleList.length,0);
 for(const list of [undefined,null,{},'10426001',Array(25)]){state.userQuestBattleList=list;assert.deepEqual(ids(),[]);}
});
test('battle titles: event 1218, original local triple, and special fourth stage keep distinct proofs',()=>{
 const {c,ids,rows}=build();
 rows.push(...trio(519998),...trio(519798),win(5218503));
 assert.deepEqual(ids(),[5197001]);
 rows.splice(0,6,win(5199984),win(5218501),win(5218502));assert.deepEqual(ids(),[5199002,5218001]);
 c.tables.questBattle[5218502].sectionIndex=1;
 assert.deepEqual(ids(),[5199002]);
 delete c.dailyTowerEvents[1199].quests[5199981];assert.deepEqual(ids(),[]);
 rows.push(...trio(512098));assert.deepEqual(ids(),[5120001]);
 c.tables.questBattle[5120984]={sectionId:512098};c.dailyTowerEvents[1120].quests[5120984]={};
 assert.deepEqual(ids(),[]);
});
test('battle titles: reruns require coherent retained masters, absent masters remain allowed',()=>{
 const {rows,ids}=build();
 rows.push(...trio(511750),...trio(512750),...trio(512098));
 const ok=[5117001,5120001,5127001],bad=[5120001,5127001];
 const master={questBattleId:5117502,eventId:1117,sectionId:511750,sectionIndex:2,questBattleType:'ENDLESS'};
 assert.deepEqual(ids(),ok);
 for(const extra of [{clearCount:0},{clearCount:'1'},{clearCount:1.2},{sectionId:512750},{eventId:1127},{sectionIndex:3},
  ...[{userId:other},{questBattleId:5117501},{eventId:1127},{sectionId:512750},{sectionIndex:1},{questBattleType:'CHALLENGE'}].map(x=>({questBattle:{...master,...x}}))]){
  rows[1]=win(5117502,extra);assert.deepEqual(ids(),bad);
 }
 rows[1]=win(5117502,{clearCount:1,questBattle:master});assert.deepEqual(ids(),ok);
 rows[6]=win(5120981,{clearCount:0,questBattle:{eventId:1127}});assert.deepEqual(ids(),ok);
});
test('battle titles: preserve legacy occupied IDs, master gates and independent full unlock policy',()=>{
 const {p,c,state,ids,rows}=build();
 rows.push(win(10426001),win(10426010),...trio(512098));
 const foreign={titleId:8000001,userId:other};
 state.userTitleList=[foreign,{...foreign}];assert.deepEqual(ids(),[5120001,8000010]);
 c.tables.questBattle[10426010].parameterMap.BOSS_NAME='other';
 c.tables.title[5120001].description='other';assert.deepEqual(ids(),[]);
 assert.deepEqual(state.userTitleList,[foreign,foreign]);
 p.kind='full-unlock';state.fullUnlockAccess={userId:uid,policy:'independent-full-unlock-v1'};
 c.fullUnlockPolicy={policy:state.fullUnlockAccess.policy};
 assert.deepEqual(ids(),Object.keys(c.tables.title).map(Number).filter(id=>id!==8000001).sort((a,b)=>a-b));
 state.userTitleList={};assert.deepEqual(ids(),[]);
});
