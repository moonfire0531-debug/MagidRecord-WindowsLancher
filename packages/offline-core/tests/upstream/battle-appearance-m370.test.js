/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const root=process.argv[2]?path.resolve(process.argv[2]):path.resolve(__dirname,'../..');
const F=require(path.join(root,'offline/tests/fixtures')),P=require(path.join(root,'offline/src/profiles')),
 S=require(path.join(root,'offline/src/session')),B=require(path.join(root,'offline/src/battle'));
const clone=x=>JSON.parse(JSON.stringify(x));let count=0;
const test=(name,f)=>{f();count++;console.log('PASS '+name);};
function fixture(){
 const f=F.setup(),c=f.catalog,s=f.profile.state,card=c.tables.card[10011];
 Object.assign(card,{charaNo:1001,miniCharaNo:100100,magiaCharaNo:100100,cardName:'Synthetic',skillId:1,magiaId:2,
  commandType1:'MPUP',commandType2:'MPUP',commandType3:'RANGE_H',commandType4:'RANGE_H',commandType5:'CHARGE',
  rateGainMpAtk:1000,rateGainMpDef:1200,cardSkill:{id:1,name:'Connect',groupId:1,shortDescription:'Synthetic',artId1:101,art1:{artId:101}},
  cardMagia:{id:2,name:'Magia',groupId:2,shortDescription:'Synthetic',artId1:102,art1:{artId:102}}});
 Object.assign(c.tables.formationSheet[111],{sheetType:6,placeSkillId5:1,placeSkill5:{id:1,name:'Formation',groupId:3,
  shortDescription:'Synthetic',artId1:103,art1:{artId:103}}});
 s.userSectionList=[{sectionId:10,canPlay:true}];s.userQuestBattleList=[{questBattleId:123,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR'}];
 c.tables.section[10]={sectionId:10,questType:'MAIN'};
 c.tables.questBattle[123]={questBattleId:123,sectionId:10,consumeType:'FREE_AT_NOT_CLEAR',missionMaster1:{description:'One'},missionMaster2:{description:'Two'},missionMaster3:{description:'Three'}};
 c.battle={formatVersion:1,settlementReady:false,quests:{123:{prerequisites:[],tutorialIds:['TU010'],formationSheetIds:[111],maxPlayers:1,native:{
  battleType:'TUTORIAL',scenario:{cost:0},waveList:[{enemyList:[{hp:200,attack:10,defence:20,memoriaList:[]}]}],continuable:true}}},
  players:{10011:{prototype:{maxMp:1000,memoriaMax:1,blast:0,charge:0,mpup:0},cardDefinition:structuredClone(card)}},
  arts:{101:{artId:101,code:'HEAL',target:'CONNECT',sub:'HP',effect:100,growPoint:10},
   102:{artId:102,code:'ATTACK',target:'ALL',effect:3000,growPoint:100},
   103:{artId:103,code:'OTHER',target:'SELF',sub:'FORMATION_ATTACK_UP',effect:100,growPoint:0}}};
 const old=f.store.load('new');f.store.save('new',f.profile,old.revision);
 f.r=()=>S.create({store:P.createStore(f.bridge),catalogs:{new:c},now:()=>Date.UTC(2026,9,11)});
 f.start=(extra={})=>f.r().dispatch('POST','/magica/api/quest/start',{questBattleId:123,deckType:11,...extra});
 f.get=id=>f.r().dispatch('POST','/magica/api/quest/native/get',{userQuestBattleResultId:id});
 return f;
}
function appearance(kind='new') {
 const f=fixture(),c=f.catalog;
 c.tables.card[10012]={...clone(c.tables.card[10011]),cardId:10012,rank:'RANK_2'};
 c.tables.card[10013]={...clone(c.tables.card[10011]),cardId:10013,rank:'RANK_3'};
 Object.assign(c.tables.chara[1001],{evolutionCardId1:10012,evolutionCardId2:10013});
 c.battle.players[10012]={...clone(c.battle.players[10011]),cardDefinition:clone(c.tables.card[10012])};
 const p=clone(f.store.load('new').profile);p.kind=kind;
 Object.assign(p.state.userCardList[0],{cardId:10012,displayCardId:10012});
 Object.assign(p.state.userCharaList[0],{commandVisualType:'CHARA',commandVisualId:100100});
 f.store.save('new',p,f.store.load('new').revision);
 f.visual=(type='CARD',id=10011,displayCardId=10012)=>f.r().dispatch('POST','/magica/api/userChara/visualize',
  {charaId:1001,commandVisualType:type,commandVisualId:id,displayCardId});
 f.native=()=>{const a=f.start();assert.equal(a.status,200,JSON.stringify(a));const b=f.get(a.body.userQuestBattleResultList[0].id);assert.equal(b.status,200,JSON.stringify(b));return b.body;};
 return f;
}
if(process.argv[3]==='baseline') {
 const f=appearance();assert.equal(f.visual().status,200);const p=f.native().playerList[0];
 assert.equal(f.store.load('new').profile.state.userCharaList[0].commandVisualId,10011);assert.equal(p.diskId,0);
 console.log('BASELINE save=200 savedVisual=10011 native.diskId=0 BUG_REPRODUCED');process.exit(0);
}
test('four profile kinds: saved card art reaches fresh native input without changing combat identity/stats',()=>{
 for(const kind of ['new','imported-progress','halfway','full-unlock']) {
  const sd=appearance(kind).native().playerList[0],f=appearance(kind);assert.equal(f.visual().status,200);
  const body=f.native(),p=body.playerList[0];assert.equal(p.diskId,10011);assert.equal(p.cardId,10012);
  assert.equal(p.miniCharId,100100);assert.equal(p.miniMagiaId,100100);
  assert.deepEqual({...p,diskId:0},sd);assert.equal(f.store.load('new').profile.state.userCardList[0].displayCardId,10012);
 }
});
test('selection at current rank and SD switch use distinct native assets; display art is independent',()=>{
 for(const [type,id,expected] of [['CARD',10011,10011],['CARD',10012,10012],['CHARA',100100,0]]){
  const f=appearance();assert.equal(f.visual('CARD',10012).status,200);assert.equal(f.visual(type,id,10011).status,200);
  assert.equal(f.native().playerList[0].diskId,expected);
 }
});
test('first native get, retry and cold store reload preserve selected art and frozen session',()=>{
 const f=appearance();assert.equal(f.visual().status,200);const a=f.start(),id=a.body.userQuestBattleResultList[0].id;
 const b=f.get(id),saved=f.store.load('new');assert.equal(b.body.playerList[0].diskId,10011);
 assert.deepEqual(f.get(id),b);assert.deepEqual(f.store.load('new'),saved);
 assert.notEqual(f.visual('CHARA',100100).status,200);assert.deepEqual(f.store.load('new'),saved);
});
test('legacy unset or invalid cosmetic selections fall back to SD without changing profile',()=>{
 for(const v of [{},{commandVisualType:'CARD',commandVisualId:10013},{commandVisualType:'CARD',commandVisualId:20011},
  {commandVisualType:'CARD',commandVisualId:'10011'},{commandVisualType:'CARD',commandVisualId:99999},{commandVisualType:'OTHER',commandVisualId:10011}]){
  const f=appearance();f.catalog.tables.card[20011]={...clone(f.catalog.tables.card[10011]),cardId:20011,charaNo:2001};
  const old=f.store.load('new');delete old.profile.state.userCharaList[0].commandVisualType;delete old.profile.state.userCharaList[0].commandVisualId;
  Object.assign(old.profile.state.userCharaList[0],v);f.store.save('new',old.profile,old.revision);
  const before=clone(old.profile.state.userCharaList);assert.equal(f.native().playerList[0].diskId,0);
  assert.deepEqual(f.store.load('new').profile.state.userCharaList,before);
 }
});
test('same-character variants remain isolated; shared event/arena builder honors each owned selection',()=>{
 const f=appearance(),c=f.catalog,s=f.store.load('new').profile.state;
 c.tables.card[20011]={...clone(c.tables.card[10011]),cardId:20011,charaNo:2001,miniCharaNo:200100};
 c.tables.chara[2001]={id:2001,defaultCardId:20011};
 c.battle.players[20011]={prototype:clone(c.battle.players[10011].prototype),cardDefinition:clone(c.tables.card[20011])};
 s.userCardList.push({...clone(s.userCardList[0]),id:'second',cardId:20011});
 s.userCharaList.push({...clone(s.userCharaList[0]),charaId:2001,userCardId:'second',commandVisualType:'CHARA',commandVisualId:200100});
 Object.assign(s.userCharaList[0],{commandVisualType:'CARD',commandVisualId:10011});
 const sheet=c.tables.formationSheet[111];sheet.placeSkillId4=1;sheet.placeSkill4=clone(sheet.placeSkill5);
 Object.assign(s.userDeckList[0],{userCardId2:'second',questPositionId2:4});
 for(const normalParty of [false,true]){
  const before=clone(s),ps=B.makePlayers(s,c,s.userDeckList[0],{formationSheetIds:[111],normalParty,maxPlayers:2},{questBattleId:123}).playerList;
  assert.deepEqual(ps.map(p=>p.diskId),[10011,0]);assert.deepEqual(ps.map(p=>p.miniCharId),[100100,200100]);assert.deepEqual(s,before);
 }
});
console.log('BATTLE_APPEARANCE_M370_PASS '+count);
