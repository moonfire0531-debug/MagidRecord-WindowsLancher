/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const F=require('./fixtures'), Session=require('../src/session'), Profile=require('../src/profiles'), Growth=require('../src/growth');
const now=Date.UTC(2026,10,12), method='/magica/api/userPiece/compose';
function setup(options={}) {
  const f=F.setup(), old=f.store.load('new'), p=old.profile,s=p.state,u=s.gameUser.userId,t=f.catalog.tables;
  s.user.tutorialId='TU997';
  t.title={2020001:{id:2020001,name:'existing',baseImage:'on',sortKey:2},1000011:{id:1000011,name:'earned',baseImage:'new',sortKey:1}};
  s.userTitleList=[{userId:u,titleId:2020001,createdAt:'2026/10/11 00:00:00'}];
  t.chapter[101]={chapterId:101,questType:'MAIN',chapterType:'NORMAL',partNo:1,chapterNo:1};
  t.item.MEMORIA_CIRCUIT={itemCode:'MEMORIA_CIRCUIT',itemType:'ITEM'};
  s.userChapterList=[{chapterId:101,userId:u,cleared:!options.noTitle}];
  s.userSectionList=[{sectionId:101001,userId:u,cleared:true}];
  t.section={...t.section,101001:{sectionId:101001,openFunctions:'ARCHIVE_DOPPEL'}};
  s.gameUser.closeFunctions='ARCHIVE_ENEMY,ARCHIVE_DOPPEL';
  p.contentClock={version:1,mode:'historical',anchor:Date.UTC(2019,5,15),selectedAt:now};
  p.supportGacha={lastFreeDay:options.invalid?'no_day':'2026/11/12'};
  s.userItemList=[{userId:u,itemId:'MEMORIA_CIRCUIT',quantity:5}];
  const m={pieceId:1001,rank:'RANK_4',pieceKind:'ABILITY',attack:100,defense:0,hp:200};
  t.piece={1001:m};
  for(const id of ['base','duplicate'])s.userPieceList.push({id,userId:u,pieceId:1001,level:1,experience:0,lbCount:0,archive:0,protect:options.locked&&id==='duplicate'||false,...Growth.pieceStats(m,1,0)});
  f.catalog.pieceCompose={policy:'client-indexed-piece-compose-v1',outcomePolicy:'normal-until-odds-recovered'};
  t.challenge={131:{id:131,count:1,bean:'COMPOSE_PIECE_TODAY'},17001:{id:17001,count:1,bean:'COMPOSE_PIECE'}};
  f.store.save('new',p,old.revision);
  const params=options.item?{baseUserPieceId:'base',useItem:{MEMORIA_CIRCUIT:1},_offlinePieceFrom:[1,0,0]}:{baseUserPieceId:'base',materialUserPieceIdList:['duplicate']};
  if(options.partial)params.useItem.MEMORIA_CIRCUIT_CORE=1;
  let draws=0;
  return {f,read:()=>Profile.createStore(f.bridge).load('new'),count:()=>draws,
    send:()=>Session.create({store:Profile.createStore(f.bridge),catalogs:{new:f.catalog},now:()=>now,random:()=>{draws++;return .2;}}).dispatch('POST',method,params)};
}
for(const item of [false,true])test('piece commit: earned and existing title survive cold lost-response retry '+(item?'item':'duplicate'),()=>{
  const t=setup({item}),pre=t.read(),first=t.send();
  assert.equal(first.status,200,JSON.stringify(first.body));
  const saved=t.read(),snapshot=JSON.stringify(t.f.bridge.data);
  assert.equal(saved.revision,pre.revision+1);
  assert.equal(saved.profile.state.userTitleList.length,2);
  assert.deepEqual(first.body.userTitleList.map(x=>x.titleId),[2020001,1000011]);
  assert.equal(first.body.gameUser.closeFunctions,'ARCHIVE_ENEMY');
  assert.equal(first.body.gameUser.freeGachaAt,'2019/06/15 00:00:00');
  assert.equal(saved.profile.state.gameUser.closeFunctions,'ARCHIVE_ENEMY,ARCHIVE_DOPPEL');
  for(const k of ['userChapterList','userSectionList','userQuestBattleList'])assert.deepEqual(saved.profile.state[k],pre.profile.state[k]);
  const state=saved.profile.state;
  assert.equal(state.userPieceList.length,item?2:1);
  assert.equal(state.userItemList[0].quantity,item?4:5);
  assert.equal(state.userPieceList[0].lbCount,item?0:1);
  assert.ok(state.gameUser.riche<pre.profile.state.gameUser.riche);
  const echo=t.send();
  assert.equal(t.count(),1);
  assert.equal(JSON.stringify(t.f.bridge.data),snapshot);
  assert.deepEqual(echo.body.userTitleList,first.body.userTitleList);
  assert.deepEqual(echo,first);
});
test('piece commit: no new title means no extra field',()=>{
  const t=setup({noTitle:true}),a=t.send(),b=t.send();
  assert.equal(a.status,200);assert.equal(a.body.userTitleList,undefined);assert.deepEqual(b,a);assert.equal(t.count(),1);
});
test('piece commit: invalid support date cannot commit costs, titles or materials',()=>{
  const t=setup({invalid:true}),pre=t.read(),state=JSON.stringify(t.f.bridge.data);
  for(let i=0;i<2;i++){
    const r=t.send();
    assert.equal(r.status,409);assert.equal(r.body.errorCode,'invalid_content_time');
    assert.deepEqual(t.read(),pre);assert.equal(JSON.stringify(t.f.bridge.data),state);
  }
});
test('piece commit: locked material rejected before any change',()=>{
  const t=setup({locked:true}),pre=t.read(),a=t.send();
  assert.equal(a.status,409);assert.equal(a.body.errorCode,'piece_material_locked_or_equipped');assert.deepEqual(t.read(),pre);assert.equal(t.count(),0);
});
test('piece commit: failed head leaves old bank readable. normal retry earns and spends once',()=>{
  const t=setup(),pre=t.read();t.f.bridge.fail('off3_new_head');
  const failed=t.send();assert.equal(failed.status,409);assert.equal(failed.body.errorCode,'persistence_failed');
  assert.deepEqual(t.read(),pre);
  t.f.bridge.fail('');
  const fresh=t.send(),after=t.read();assert.equal(fresh.status,200);assert.equal(after.revision,pre.revision+1);
  assert.equal(after.profile.state.userTitleList.length,2);assert.equal(after.profile.state.userPieceList.length,1);
  const cold=t.send();assert.deepEqual(t.read(),after);assert.deepEqual(cold,fresh);
});

function carryCase(size,opts={}){
  const t=setup(opts),f=t.f,c=f.catalog,slot=t.read(),s=slot.profile.state,uid=s.gameUser.userId;
  const from=630001,to=640001;
  c.tables.questBattle[from]={questBattleId:from,sectionId:6300};
  c.tables.questBattle[to]={questBattleId:to,sectionId:6400};
  c.tables.questBattle[to+1]={questBattleId:to+1,sectionId:6400};
  c.puellaHistoria={policy:'indexed-puella-historia-v1',questIds:[to,to+1],modernUnlockRules:{},
    chapters:[{chapterId:34,eventId:1070,firstSectionId:6400,lastSectionId:6400,sectionIds:[6400]}],
    limitedCarry:[{eventId:1070,endAt:opts.live?'2020/01/01 00:00:00':'2018/01/01 00:00:00',
      sections:[{from:6300,to:6400}],quests:[{from,to}]}]};
  s.userSectionList.push({userId:uid,sectionId:6300,cleared:true},{userId:uid,sectionId:6400,cleared:false});
  const target={userId:opts.foreign?'not-owner':uid,questBattleId:to,cleared:false,clearCount:0,
    rewardDone:false,missionStatus1:'NON_CLEAR',questBattle:{questBattleId:to,retained:[1,2]}};
  s.userQuestBattleList=Array.from({length:size},(_,i)=>({userId:uid,questBattleId:800000+i,cleared:false}));
  s.userQuestBattleList[0]={userId:uid,questBattleId:from,cleared:true,clearCount:3,rewardDone:true,
    missionStatus1:'CLEARED',maxDamage:1278,firstClearedAt:'2017/01/02 03:04:05'};
  s.userQuestBattleList[size-1]=target;
  if(opts.duplicate)s.userQuestBattleList[1]={...target};
  if(opts.mixed)s.userQuestBattleList[1].questBattleId=String(to);
  if(opts.tutorial)s.user.tutorialId='TU001';
  f.store.save('new',slot.profile,slot.revision);
  return t;
}
for(const size of [511,512,2051])test('compose: archive projection is visible but never durable, including replay '+size,()=>{
  const t=carryCase(size),before=t.read(),api=require('../src/piece-compose'),apply=api.apply;
  const visits=[];
  api.apply=function(saved,...args){
    const rows=saved.profile.state.userQuestBattleList,row=rows[size-1];
    visits.push([rows.length,row.cleared,row.clearCount,row.rewardDone,row.missionStatus1,row.maxDamage,row.firstClearedAt]);
    return apply.call(this,saved,...args);
  };
  try{
    const a=t.send(),after=t.read(),b=t.send();
    assert.equal(a.status,200,JSON.stringify(a.body));assert.deepEqual(a,b);assert.equal(t.count(),1);
    const v=[size+1,true,3,true,'CLEARED',1278,'2017/01/02 03:04:05'];
    assert.deepEqual(visits,[v,v]);
    for(const k of ['userChapterList','userSectionList','userQuestBattleList']){
      assert.deepEqual(after.profile.state[k],before.profile.state[k]);assert.equal(k in a.body,false);
    }
    assert.deepEqual(t.read(),after);assert.equal(after.revision,before.revision+1);
  }finally{api.apply=apply;}
});
for(const flag of ['duplicate','foreign','locked'])test('compose: preserve projection errors and source for '+flag,()=>{
  const t=carryCase(512,{[flag]:true}),before=t.read(),a=t.send();
  assert.equal(a.status,409);assert.equal(a.body.errorCode,flag==='locked'?'piece_material_locked_or_equipped':'puella_state_owner');
  assert.deepEqual(t.read(),before);assert.equal(t.count(),0);
});
test('compose: eligible native writes clone the account only for the first projection',()=>{
  const old=global.MagiaNativeProfileJSON;
  try{
    for(const [size,flags,fast,carried] of [[511,{},false,true],[512,{},true,true],[512,{mixed:true},false,true],
      [512,{live:true},true,false],[512,{tutorial:true},false,false],[512,{item:true},true,true]]){
      const t=carryCase(size,flags),before=t.read(),records=[];
      const api=require('../src/piece-compose'),apply=api.apply,seen=[];
      api.apply=function(saved,...args){
        seen.push(saved.profile.state.userQuestBattleList[size-1].cleared);
        return apply.call(this,saved,...args);
      };
      const native=global.MagiaNativeProfileJSON=()=>{};
      native.clone=x=>{
        if(x&&x.formatVersion===1&&x.state)records.push(x.state.userQuestBattleList===null);
        return JSON.parse(JSON.stringify(x));
      };
      try{
        const a=t.send();assert.equal(a.status,200,JSON.stringify(a.body));
        const after=t.read();assert.deepEqual(after.profile.state.userQuestBattleList,before.profile.state.userQuestBattleList);
        assert.equal(records.filter(Boolean).length,fast?1:0,'first dispatch');
        assert.deepEqual(t.send(),a);assert.equal(t.count(),1);assert.deepEqual(seen,[carried,carried]);
        assert.equal(records.filter(Boolean).length,fast?2:0,'profile clones: '+size+' '+JSON.stringify(flags));
      }finally{api.apply=apply;delete global.MagiaNativeProfileJSON;}
    }
  }finally{if(old===undefined)delete global.MagiaNativeProfileJSON;else global.MagiaNativeProfileJSON=old;}
});

test('compose: older carry targets stay unchanged on invalid time and interrupted commit',()=>{
  for(const invalid of [true,false]){
    const t=carryCase(512,{invalid}),before=t.read();
    if(!invalid)t.f.bridge.fail('off3_new_head');
    const failed=t.send();
    assert.equal(failed.status,409);
    assert.equal(failed.body.errorCode,invalid?'invalid_content_time':'persistence_failed');
    assert.deepEqual(t.read(),before);
    if(invalid)continue;
    t.f.bridge.fail('');
    const a=t.send(),after=t.read();
    assert.equal(a.status,200);
    for(const key of ['userChapterList','userSectionList','userQuestBattleList'])
      assert.deepEqual(after.profile.state[key],before.profile.state[key]);
    assert.equal(after.revision,before.revision+1);
    assert.deepEqual(t.send(),a);assert.deepEqual(t.read(),after);
  }
});
test('compose: an advanced replay still checks archive ownership before stale receipt',()=>{
  for(const foreign of [false,true]){
    const t=carryCase(512),first=t.send(),prior=t.read();
    assert.equal(first.status,200);
    if(foreign)prior.profile.state.userQuestBattleList[511].userId='other';
    else prior.profile.state.gameUser.riche++;
    t.f.store.save('new',prior.profile,prior.revision);
    const current=t.read(),bad=t.send();
    assert.equal(bad.status,409);
    assert.equal(bad.body.errorCode,foreign?'puella_state_owner':'piece_retry_state_advanced');
    assert.deepEqual(t.read(),current);assert.equal(t.count(),1);
  }
});

function withFrozenCompose(t,run){
  const api=require('../src/piece-compose'),apply=api.apply,old=global.MagiaNativeProfileJSON;
  function freeze(x){
    if(!x||typeof x!=='object'||Object.isFrozen(x))return;
    Object.freeze(x);
    Object.values(x).forEach(freeze);
  }
  let visits=0;
  api.apply=function(saved,...args){
    visits++;
    freeze(saved.profile);
    return apply.call(this,saved,...args);
  };
  const native=global.MagiaNativeProfileJSON=()=>{};
  native.clone=x=>JSON.parse(JSON.stringify(x));
  try{run(t);assert.ok(visits>0);}
  finally{
    api.apply=apply;
    if(old===undefined)delete global.MagiaNativeProfileJSON;else global.MagiaNativeProfileJSON=old;
  }
}
for(const item of [false,true])for(const future of [false,true])
  test('compose: frozen prior, title, parent and held-day deltas; item='+item+' future='+future,()=>{
    const t=carryCase(512,{item}),c=t.f.catalog,o=t.read(),p=o.profile,u=p.state.gameUser.userId;
    c.tables.challenge[17002]={id:17002,count:2,bean:'COMPOSE_PIECE',requiredChallengeId:17001};
    c.missions={formatVersion:1,dailyIds:[131],totalIds:[17001,17002],
      progress:{policy:'indexed-producers-m75',dailyBeans:['COMPOSE_PIECE_TODAY'],totalBeans:['COMPOSE_PIECE']}};
    p.state.userDailyChallengeList=[{userId:u,challengeId:131,clearedCount:0}];
    p.state.userTotalChallengeList=[{userId:u,challengeId:17001,clearedCount:0}];
    if(future)p.missionProgress={formatVersion:1,userId:u,day:'2026/11/13',daily:{COMPOSE_PIECE_TODAY:0},total:{}};
    t.f.store.save('new',p,o.revision);
    const before=t.read();
    withFrozenCompose(t,()=>{
      t.f.bridge.fail('off3_new_head');
      const denied=t.send();
      assert.equal(denied.body.errorCode,'persistence_failed');
      assert.deepEqual(t.read(),before);
      t.f.bridge.fail('');
      const a=t.send(),paid=t.read();
      assert.equal(a.status,200,JSON.stringify(a.body));
      assert.deepEqual(a.body.userTitleList.map(x=>x.titleId),[2020001,1000011]);
      assert.deepEqual(a.body.userTotalChallengeList.map(x=>[x.challengeId,x.clearedCount,x.update]),[[17001,1,true],[17002,1,false]]);
      if(future)assert.equal(a.body.userDailyChallengeList,undefined);
      else assert.equal(a.body.userDailyChallengeList[0].update,true);
      assert.equal(paid.profile.state.userDailyChallengeList[0].clearedCount,future?0:1);
      assert.equal(paid.profile.state.userItemList[0].quantity,item?4:5);
      assert.equal(paid.profile.state.userPieceList.length,item?2:1);
      assert.equal(paid.revision,before.revision+1);
      assert.deepEqual(t.send(),a);assert.deepEqual(t.read(),paid);
      assert.equal(t.count(),2);
    });
  });
test('compose: insufficient second circuit or money leaves the original item and account untouched',()=>{
  for(const partial of [true,false]){
    const t=carryCase(512,{item:true,partial});
    if(!partial){const o=t.read();o.profile.state.gameUser.riche=0;t.f.store.save('new',o.profile,o.revision);}
    const before=t.read();
    withFrozenCompose(t,()=>{
      const a=t.send();
      assert.equal(a.status,409);
      assert.equal(a.body.errorCode,partial?'insufficient_piece_compose_item':'insufficient_riche');
      assert.deepEqual(t.read(),before);assert.equal(t.count(),0);
    });
  }
});
