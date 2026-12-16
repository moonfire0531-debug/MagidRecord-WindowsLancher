/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Session=require('../src/session'),Transport=require('../src/offline-transport'),patrol=require('../src/patrol'),F=require('./fixtures');
const copy=x=>JSON.parse(JSON.stringify(x)),WALL=Date.UTC(2026,10,12,11,4,30),ROUTE='/magica/api/patrol/endAll';
function fixture(){
 const f=F.setup(),p=f.store.load('new');f.now=WALL;f.requests=[];
 const s=p.profile.state,c=f.catalog,uid=s.gameUser.userId;s.user.tutorialId='TU997';
 c.tables.card['10011'].charaNo=1001;c.tables.chara['1001'].attributeId='LIGHT';
 for(let i=2;i<=3;i++){const cardId=10000+i*10+1,charaId=1000+i;c.tables.card[cardId]={...c.tables.card['10011'],cardId,charaNo:charaId};c.tables.chara[charaId]={id:charaId,attributeId:'LIGHT'};s.userCardList.push({...s.userCardList[0],id:'synthetic-card-'+i,cardId});s.userCharaList.push({userId:uid,charaId,userCardId:'synthetic-card-'+i,bondsTotalPt:0});}
 s.userTotalForces.totalForces*=3;s.userSectionList=[{userId:uid,sectionId:1,cleared:true}];c.tables.section['1']={sectionId:1};c.tables.gift['1']={id:1,giftId:1};
 const areas=[1,2,3].map(i=>({patrolAreaId:i,areaKey:i,nextAreaId:i,conditionSectionId:1,duration:'000001',exp:0,cardExp:110,riche:10,baseBondsPt:20,forcesBonusAttributeId:'NONE',targetTotalForces1:99999,targetTotalForces2:99999,targetTotalForces3:99999,dropItem1:{dropItemId:1,rewardCode1:'GIFT_1_2'}}));
 c.patrol={formatVersion:1,roots:{1:1,2:2,3:3},areaList:areas,rewardPolicy:'verified-patrol-weights-v1',dropWeights:{1:{source:'synthetic-host-test-only',choices:[{code:'GIFT_1_2',weight:1}]}}};
 f.store.save('new',p.profile,p.revision);f.session=()=>Session.create({store:f.store,catalogs:{new:c},now:()=>f.now,random:()=>0});
 f.dispatch=(method,route,input,session=f.session())=>{const result=session.dispatch(method,route,input);f.requests.push({method,route,input:typeof input==='string'?JSON.parse(input):copy(input),status:result.status,errorCode:result.body.errorCode||null,generation:result.body.offlinePatrolGeneration});return result;};
 return f;
}
function saved(f){return f.store.load('new');}
function stateBytes(f){return JSON.stringify(saved(f));}
function bridgeBytes(f){return JSON.stringify(f.bridge.data);}
function gen(f){return saved(f).profile.patrolLedger?.generation||0;}
function start(f,area=1){const r=f.dispatch('POST','/magica/api/patrol/start',{patrolAreaId:area,deckType:90+area,userCardIds:[area===1?'synthetic-card':'synthetic-card-'+area],_offlinePatrolFrom:gen(f)});assert.equal(r.status,200,JSON.stringify(r));return r;}
function end(f,g=gen(f),session){return f.dispatch('POST',ROUTE,{userPatrolResultId:0,_offlinePatrolFrom:g},session);}
function finish(f,id){return f.dispatch('POST','/magica/api/patrol/end',{userPatrolResultId:id});}
function ready(f,areas=[1]){for(const area of areas)start(f,area);f.now+=1000;}
function browser(f){
 class NativeXHR{dispatchEvent(){} open(){throw Error('network_not_used');}send(){throw Error('network_not_used');}abort(){}setRequestHeader(){}getResponseHeader(){}getAllResponseHeaders(){}overrideMimeType(){}}
 const root={CNOfflineHost:{active:()=>true},XMLHttpRequest:NativeXHR,URL,location:{href:'https://fixture.invalid/magica/index.html'},setTimeout,clearTimeout,Event};
 Transport.install(root,{session:{dispatch:(m,u,b)=>f.dispatch(m,u,b)}});
 return {call(method,url,input){const xhr=new root.XMLHttpRequest();xhr.open(method,url,false);xhr.send(JSON.stringify(input));return {status:xhr.status,body:JSON.parse(xhr.responseText)};}};
}
function assertStable(f,before){assert.equal(stateBytes(f),before);}
function oneBatch(f){ready(f);const g=gen(f),r=end(f,g);assert.equal(r.status,200,JSON.stringify(r));return{g,r,after:stateBytes(f)};}

test('patrol bulk claim: transport-updated generation replays real receipt without a second write',()=>{
 const f=fixture();ready(f,[1,2]);const b=browser(f);
 assert.equal(b.call('GET','/magica/api/page/PatrolTop',{value:[]}).status,200);
 const first=b.call('POST',ROUTE,{userPatrolResultId:0}),before=stateBytes(f),raw=bridgeBytes(f),second=b.call('POST',ROUTE,{userPatrolResultId:0});
 assert.equal(first.status,200,JSON.stringify(first));assert.equal(second.status,200,JSON.stringify(second));
 assert.deepEqual(f.requests.slice(-2).map(r=>r.input._offlinePatrolFrom),[2,4]);
 assert.deepEqual(second.body.userPatrolResultList,first.body.userPatrolResultList);
 assert.equal(second.body.gameUser.riche,100020);assert.equal(second.body.userGiftList[0].quantity,4);
 assertStable(f,before);assert.equal(bridgeBytes(f),raw);
});
test('patrol v1 key/body receipt survives client/session reload without migration fields',()=>{
 const f=fixture();oneBatch(f);const last=saved(f).profile.patrolLedger.lastBatchEnd;
 assert.deepEqual(Object.keys(last).sort(),['body','key']);
 const before=stateBytes(f),raw=bridgeBytes(f),r=browser(f).call('POST',ROUTE,{userPatrolResultId:0});
 assert.equal(r.status,200,JSON.stringify(r));assert.deepEqual(r.body.userPatrolResultList,last.body.userPatrolResultList);
 assertStable(f,before);assert.equal(bridgeBytes(f),raw);
});
test('old pre-commit request still replays exactly once',()=>{const f=fixture(),{g,r,after}=oneBatch(f);assert.deepEqual(end(f,g).body.userPatrolResultList,r.body.userPatrolResultList);assertStable(f,after);});
test('never completed anything remains real 409, no reward manufactured',()=>{const f=fixture(),before=stateBytes(f),r=end(f);assert.equal(r.status,409);assert.equal(r.body.errorCode,'patrol_none_finished');assertStable(f,before);});
test('new expedition invalidates old batch, incomplete new run remains pending',()=>{const f=fixture();oneBatch(f);start(f);const before=stateBytes(f),r=end(f);assert.equal(r.status,409);assert.equal(r.body.errorCode,'patrol_none_finished');assertStable(f,before);assert.equal(Object.keys(saved(f).profile.patrolLedger.active).length,1);});
test('other expedition becoming due settles a new batch, never stale prior rewards',()=>{const f=fixture();start(f,1);f.now+=500;start(f,2);f.now+=500;const first=end(f);f.now+=500;const second=end(f);assert.equal(second.status,200);assert.notEqual(second.body.userPatrolResultList[0].id,first.body.userPatrolResultList[0].id);assert.equal(second.body.gameUser.riche,first.body.gameUser.riche+10);assert.equal(second.body.userGiftList[0].quantity,4);const before=stateBytes(f);assert.deepEqual(end(f).body.userPatrolResultList,second.body.userPatrolResultList);assertStable(f,before);});
test('single finish advances generation and prevents previous bulk receipt replay',()=>{const f=fixture();start(f,1);f.now+=500;const s=start(f,2);f.now+=500;assert.equal(end(f).status,200);f.now+=500;assert.equal(finish(f,s.body.userPatrolResultList[0].id).status,200);const before=stateBytes(f),r=end(f);assert.equal(r.status,409);assert.equal(r.body.errorCode,'patrol_none_finished');assertStable(f,before);});
test('single patrol/end retains its existing stable result-id replay across reload',()=>{const f=fixture(),s=start(f);f.now+=1000;const id=s.body.userPatrolResultList[0].id,r=finish(f,id),before=stateBytes(f);assert.equal(r.status,200);assert.deepEqual(finish(f,id).body.userPatrolResultList,r.body.userPatrolResultList);assertStable(f,before);});
test('current balances are hydrated on replay, immutable earned receipt retained',()=>{const f=fixture(),{r}=oneBatch(f),p=saved(f);p.profile.state.gameUser.riche-=7;p.profile.state.userGiftList[0].quantity=1;f.store.save('new',p.profile,p.revision);const before=stateBytes(f),next=end(f);assert.equal(next.status,200);assert.equal(next.body.gameUser.riche,r.body.gameUser.riche-7);assert.equal(next.body.userGiftList[0].quantity,1);assert.deepEqual(next.body.userPatrolResultList,r.body.userPatrolResultList);assertStable(f,before);});
test('later member validation failure leaves the whole batch pending and all rewards unchanged',()=>{const f=fixture();ready(f,[1,2]);const p=saved(f);p.profile.state.userCardList[1].enabled=false;f.store.save('new',p.profile,p.revision);const before=stateBytes(f),raw=bridgeBytes(f),r=end(f);assert.equal(r.status,409);assert.equal(r.body.errorCode,'patrol_party_changed_owner');assertStable(f,before);assert.equal(bridgeBytes(f),raw);assert.equal(Object.keys(saved(f).profile.patrolLedger.active).length,2);});
test('actual store head commit failure preserves active batch, retry grants once',()=>{const f=fixture();ready(f,[1,2]);const before=stateBytes(f),g=gen(f);f.bridge.fail('off3_new_head');const rejected=end(f,g);assert.equal(rejected.status,409);assert.equal(rejected.body.errorCode,'persistence_failed');assertStable(f,before);f.bridge.fail('');const accepted=end(f,g);assert.equal(accepted.status,200,JSON.stringify(accepted));assert.equal(accepted.body.userGiftList[0].quantity,4);const once=stateBytes(f);assert.equal(end(f).status,200);assertStable(f,once);});


const XP=require('../src/growth'),PANEL=['attack','defense','hp'];
// Persist an already-dispatched expedition with owned panels above/below the
// unmodified level curve. Preserve unrelated party state and the frozen plan.
function panelRun(f,adjust,areas=[1,2],points=110){
 f.catalog.patrol.areaList.forEach(a=>a.cardExp=points);
 const p=saved(f),s=p.profile.state;
 for (let i=0;i<areas.length;i++){const c=s.userCardList[i];PANEL.forEach((k,j)=>{c[k]+=adjust[i][j];s.userTotalForces.totalForces+=adjust[i][j];});}
 f.store.save('new',p.profile,p.revision);ready(f,areas);return saved(f);
}
function assertEarned(f,old,claimed){
 assert.equal(claimed.status,200,JSON.stringify(claimed.body.errorCode));
 const s=old.profile.state,next=saved(f).profile.state,plans=Object.values(old.profile.patrolLedger.active);
 let diff=0,coins=0;
 plans.forEach(a=>{coins+=a.plan.riche;a.cardIds.forEach(id=>{
 const base=s.userCardList.find(c=>c.id===id),after=next.userCardList.find(c=>c.id===id),def=f.catalog.tables.card[base.cardId],beforeCurve=XP.stats(def,base.level),grown=XP.gainExperience(base,def,a.plan.cardExp);
 for(const k of PANEL){const v=grown.stats[k]-beforeCurve[k];assert.equal(after[k],base[k]+v);diff+=v;}
 assert.deepEqual([after.level,after.experience],[grown.level,grown.experience]);
 });});
 assert.equal(next.userTotalForces.totalForces,s.userTotalForces.totalForces+diff);
 assert.equal(next.gameUser.riche,s.gameUser.riche+coins);
 assert.equal(next.userGiftList[0].quantity,plans.length*2);
}
test('patrol panel: two due teams, existing absolute panel survives gain and cold bulk replay',()=>{
 const f=fixture(),before=panelRun(f,[[0,0,0],[15000,800,40000]]);
 const r=end(f);assertEarned(f,before,r);const after=stateBytes(f);
 assert.deepEqual(end(f).body.userPatrolResultList,r.body.userPatrolResultList);assertStable(f,after);
});
test('patrol panel: single claim never raises below-curve owned stats to the master base',()=>{
 const f=fixture(),before=panelRun(f,[[-400,-100,-700]],[1]);
 const id=before.profile.patrolLedger.active[1].result.id,r=finish(f,id);assertEarned(f,before,r);
 const after=stateBytes(f);assert.deepEqual(finish(f,id).body.userPatrolResultList,r.body.userPatrolResultList);assertStable(f,after);
});
test('patrol panel: earning experience below the next level does not change any stat',()=>{
 const f=fixture(),before=panelRun(f,[[2000,500,700]],[1],1);
 assertEarned(f,before,end(f));assert.equal(saved(f).profile.state.userCardList[0].experience,1);
});
test('patrol panel: a true aggregate overflow leaves both teams and all balances untouched',()=>{
 const f=fixture();ready(f,[1,2]);const p=saved(f);p.profile.state.userTotalForces.totalForces=Number.MAX_SAFE_INTEGER;
 f.store.save('new',p.profile,p.revision);const bytes=bridgeBytes(f),r=end(f);
 assert.equal(r.status,409);assert.equal(r.body.errorCode,'patrol_overflow');assert.equal(bridgeBytes(f),bytes);
});
test('patrol panel: never update a foreign aggregate even when cards belong to this player',()=>{
 const f=fixture();ready(f,[1,2]);const p=saved(f);p.profile.state.userTotalForces.userId='different-owner';
 f.store.save('new',p.profile,p.revision);const bytes=bridgeBytes(f),r=end(f);assert.equal(r.status,409);
 assert.equal(r.body.errorCode,'invalid_patrol_total_forces');assert.equal(bridgeBytes(f),bytes);
});

test('single claim validates the target and rolls back changes made before a bad gift',()=>{
 const f=fixture();ready(f);const initial=saved(f),team=initial.profile.patrolLedger.active['1'];
 initial.profile.state.userGiftList.push({userId:'different-owner',giftId:1,quantity:0});
 f.store.save('new',initial.profile,initial.revision);
 const bytes=bridgeBytes(f),bad=finish(f,team.result.id);
 assert.equal(bad.status,409);assert.equal(bad.body.errorCode,'foreign_patrol_gift');assert.equal(bridgeBytes(f),bytes);
});
test('single claim on the original result ID charges no other team; late retry stays read-only',()=>{
 const f=fixture();ready(f,[1,2]);const orig=saved(f),id=orig.profile.patrolLedger.active['1'].result.id;
 const bytes=bridgeBytes(f);
 for(const [url,req,code] of [['/magica/api/patrol/end',{userPatrolResultId:'missing'},'unknown_patrol_receipt'],['/magica/api/patrol/end?value=x',{userPatrolResultId:id},'unexpected_patrol_parameter']]){
  const r=f.dispatch('POST',url,req);assert.equal(r.status,409);assert.equal(r.body.errorCode,code);assert.equal(bridgeBytes(f),bytes);
 }
 const r=finish(f,id);assert.equal(r.status,200);const once=bridgeBytes(f),s=saved(f);
 assert.deepEqual(Object.keys(s.profile.patrolLedger.active),['2']);assert.deepEqual(s.profile.patrolLedger.active['2'],orig.profile.patrolLedger.active['2']);
 assert.equal(s.revision,orig.revision+1);assert.equal(s.profile.state.gameUser.riche-orig.profile.state.gameUser.riche,10);
 const replay=finish(f,id);assert.equal(replay.status,200);assert.deepEqual(replay.body.userPatrolResultList,r.body.userPatrolResultList);assert.equal(bridgeBytes(f),once);
});

test('cold PatrolTop checks import only before a ledger exists; full and warm reads never claim',()=>{
 const f=fixture(),route='/magica/api/page/PatrolTop',probe=patrol.prepareImported;let checked=0;
 patrol.prepareImported=function(){checked++;return probe.apply(this,arguments);};
 try{
  assert.equal(saved(f).profile.patrolLedger,undefined);
  assert.equal(f.dispatch('GET',route,{value:['userPatrolList']}).status,200);assert.equal(checked,1);
  ready(f);const before=bridgeBytes(f);
  for(const query of [['userPatrolList','userCardList','userDeckList'],['userPatrolList']]){
   const reply=f.dispatch('GET',route,{value:query});assert.equal(reply.status,200,JSON.stringify(reply.body.errorCode));
   assert.equal(reply.body.userPatrolList.length,3);assert.equal(checked,1);assert.equal(bridgeBytes(f),before);
  }
 }finally{patrol.prepareImported=probe;}
});

test('PatrolTop shows the import notice only while a transferred trip still exists',()=>{
 const f=fixture(),route='/magica/api/page/PatrolTop';
 ready(f,[1,2]);
 const old=saved(f),x=old.profile.patrolLedger,archived={version:1,importedActive:1,originalTimingRecovered:false};
 x.migration=copy(archived);x.active['1'].imported=true;
 f.store.save('new',old.profile,old.revision);
 function see(hasImport){
  const before=bridgeBytes(f),reply=f.dispatch('GET',route,{value:['userPatrolList']});
  assert.equal(reply.status,200);
  if(hasImport)assert.deepEqual(reply.body.offlinePatrolMigration,archived);
  else assert.equal(Object.hasOwn(reply.body,'offlinePatrolMigration'),false);
  assert.deepEqual(saved(f).profile.patrolLedger.migration,archived);
  assert.equal(bridgeBytes(f),before);
 }
 see(true);
 assert.equal(finish(f,x.active['2'].result.id).status,200);
 see(true);
 assert.equal(finish(f,x.active['1'].result.id).status,200);
 see(false);start(f,3);see(false);
});

test('PatrolTop only reuses the same view in one request and at one wall instant',()=>{
 const f=fixture(),route='/magica/api/page/PatrolTop',real=patrol.project,
  value=['patrolAreaList','userPatrolList','patrolAreaList'],session=f.session();
 ready(f);const before=bridgeBytes(f);let calls=0,step=false;
 patrol.project=(p,c,when)=>{calls++;const m=real(p,c,when);if(step)f.now++;return m;};
 try{
  const first=f.dispatch('GET',route,{value},session);
  assert.equal(first.status,200);assert.equal(calls,1);
  first.body.userPatrolList[0].clearCount=777;
  const again=f.dispatch('GET',route,{value},session);
  assert.equal(again.status,200);assert.equal(calls,2);
  assert.notEqual(again.body.userPatrolList[0].clearCount,777);
  step=true;calls=0;
  assert.equal(f.dispatch('GET',route,{value},session).status,200);
  assert.equal(calls,4);assert.equal(bridgeBytes(f),before);
 }finally{patrol.project=real;}
});

test('story lookups only share live quest rows within one isolated large projection',()=>{
 const f=fixture(),session=f.session(),route='/magica/api/page/PatrolTop';
 ready(f);
 const record=saved(f),s=record.profile.state,owner=s.gameUser.userId;
 const id=990001111,row=questBattleId=>({userId:owner,questBattleId,cleared:false});
 s.userQuestBattleList=Array.from({length:600},(_,i)=>row(id+i));
 s.userQuestBattleList.push(row(String(id)),row('__proto__'));
 f.store.save('new',record.profile,record.revision);
 const before=bridgeBytes(f),calls=[],modules=[
  [require('../src/side-story'),3],[require('../src/puella-historia'),4],
  [require('../src/event-tower'),3],[require('../src/event-branch'),5]
 ];
 const old=modules.map(([m])=>m.project);
 try{
  modules.forEach(([m,slot],i)=>{m.project=function(...args){
   calls.push({list:args[0].state.userQuestBattleList,find:args[slot]});
   return old[i].apply(this,args);
  };});
  for(let i=0;i<2;i++)assert.equal(f.dispatch('GET',route,{value:['userPatrolList']},session).status,200);
 }finally{modules.forEach(([m],i)=>{m.project=old[i];});}
 assert.equal(calls.length,8);
 const {list,find}=calls[0];
 assert.equal(typeof find,'function');
 assert.ok(calls.slice(0,4).every(c=>c.find===find));
 assert.notEqual(calls[4].find,find);
 assert.notEqual(calls[4].list,list);
 assert.equal(find(list,id)[0],list[0]);
 assert.equal(find(list,String(id))[0],list[600]);
 assert.equal(find(list,'__proto__')[0],list[601]);
 assert.equal(find(list,id).length,1);
 list[0].cleared=true;
 assert.equal(find(list,id)[0].cleared,true);
 const added=row(id);list.push(added);
 assert.deepEqual(find(list,id),[list[0],added]);
 assert.equal(find([added],id)[0],added);
 assert.equal(calls[4].find(calls[4].list,id)[0].cleared,false);
 list.push({},row(id));
 assert.equal(find(list,id).length,3);
 assert.equal(find(list,id).length,3);
 assert.equal(bridgeBytes(f),before);
});

test('cold dispatch reads each imported battle row once, without changing slice order or carrying hints',t=>{
 const known=require('../src/event-singleraid-known-points'), calls=[], catalog={tables:{questBattle:{1:{questBattleId:1,original:true}}},battle:{}};
 const owner='factory',bag={ownerId:owner,policy:'owned-import-static-v1',tables:{questBattle:{1:{questBattleId:1},2:{questBattleId:2}}}};
 const state={gameUser:{userId:owner},offlineImportedMasters:bag},profile={state,kind:'imported-progress'};
 let reads=0;
 const row=(q,userId=owner)=>({userId,questBattleId:q});
 const rows=ids=>{state.userQuestBattleList=new Proxy(ids.map(id=>typeof id==='object'?id:row(id)),{
   get(a,k,rcv){if(typeof k==='string'&&/^\d+$/.test(k))reads++;return Reflect.get(a,k,rcv);}
 });};
 for(const name of ['nanoha1096Slice','bell1061Slice','cross1072Slice']){
  const original=known[name];t.after(()=>{known[name]=original;});
  known[name]=c=>{calls.push({name,c});return c;};
 }
 const store={selected:()=>'test',load:()=>({revision:1,profile})};
 const session=Session.create({store,catalogs:{test:catalog}});
 function check(ids,expected,code='invalid_money_method'){
  rows(ids);calls.length=0;reads=0;
  const x=session.dispatch('GET','/magica/api/money/process','');
  assert.equal(x.body.errorCode,code);
  assert.deepEqual(calls.map(x=>x.name),expected);
  return reads;
 }
 const plain=[1,2,...Array.from({length:111},(_,i)=>1200+i)];
 assert.equal(check(plain,[]),plain.length);
 const bell='bell1061Slice',cross='cross1072Slice';
 assert.equal(check([1,2,5072011,5061021],[bell,cross]),4);
 const v=calls[0].c.tables.questBattle;
 assert.equal(v[1],catalog.tables.questBattle[1]);assert.equal(v[2].questBattleId,2);
 assert.ok(Object.isFrozen(v[2]));assert.equal(catalog.tables.questBattle[2],undefined);
 check([1,2,'5061011','5072011'],[]);
 check([1,2,row(5061011,'other')],[bell]);
 check([1,row(2,'other'),5061011],[],'unowned_or_mismatched_imported_master');
 bag.tables.questBattle[2].questBattleId=3;
 check([1,2,5072011],[],'unowned_or_mismatched_imported_master');
 bag.tables.questBattle[2].questBattleId=2;
 profile.battleSession={quest:{questBattleId:5072011}};
 check([1,2,5061011],[bell,cross]);delete profile.battleSession;
 profile.offlineNanoha1096First={owner};check([1,2,5061021,5072011],['nanoha1096Slice',bell,cross]);
 delete profile.offlineNanoha1096First;
 delete bag.tables.questBattle;check([5061011],[bell]);
 delete state.offlineImportedMasters;check([5072011],[cross]);
 delete catalog.battle;check([5061011,5072011],[cross]);
});
test('daily tower enumerates each request once and still checks every quest in order',()=>{
 const daily=require('../src/daily-tower');let count=0;
 const qs=new Proxy({1:{},2:{}},{ownKeys(x){count++;return Reflect.ownKeys(x);}});
 const d={routesEnabled:true,event:{eventId:12,eventType:'DAILYTOWER',startAt:'01',endAt:'02'},sectionIds:[5],quests:qs,schedule:[]};
 const c={dailyTowerEvents:{12:d},tables:{section:{5:{sectionId:5,eventId:12}},questBattle:{}},battle:{quests:{}}};
 for(const key of [1,2]){
  c.tables.questBattle[key]={questBattleId:key,eventId:12,sectionId:5};
  c.battle.quests[key]={native:{waveList:[{}]}};
 }
 daily.withCatalogValidation(()=>{assert.equal(daily.enabled(c),true);assert.equal(daily.enabled(c),true);});
 assert.equal(count,1);
 c.battle.quests[2].native.waveList=[];
 assert.throws(()=>daily.withCatalogValidation(()=>daily.enabled(c)),/daily_tower_native_missing/);
 c.tables.questBattle[1].eventId=11;
 assert.throws(()=>daily.withCatalogValidation(()=>daily.enabled(c)),/daily_tower_quest_missing/);
 assert.equal(count,3);
});

test('patrol model reads borrow no output objects from durable history, clocks, import or masters',()=>{
 const f=fixture();ready(f,[1,2]);const id=saved(f).profile.patrolLedger.active['1'].result.id;
 assert.equal(finish(f,id).status,200);
 const p=saved(f).profile,x=p.patrolLedger,a=x.active['2'];
 a.imported=true;x.migration={importedActive:1,detail:{area:2}};
 x.receipts[0].body.userPatrolList[0].patrolArea={old:{name:'kept'}};
 x.lastBatchEnd={key:'0',body:copy(x.receipts[0].body)};
 for(const anomalous of [false,true]){
  const source=copy(p),live=source.patrolLedger.active['2'];
  if(anomalous){live.result.id={legacy:['id']};live.result.startedAt={legacy:['stamp']};}
  const seen=new Set();
  function freeze(o){
   if(o===null||typeof o!=='object'||seen.has(o))return;
   seen.add(o);Object.values(o).forEach(freeze);Object.freeze(o);
  }
  const c=copy(f.catalog);freeze(source);freeze(c);
  const models=patrol.project(source,c,f.now),row=models.userPatrolList.find(x=>x.patrolAreaId===2);
  assert.deepEqual(row.userPatrolResultId,live.result.id);
  assert.deepEqual(row.userPatrolResult.offlineOriginalStartedAt,live.result.startedAt);
  assert.equal(models.userPatrolList.find(x=>x.patrolAreaId===1).clearCount,1);
  assert.deepEqual(models.offlinePatrolMigration,x.migration);
  function separate(v){
   if(!v||typeof v!=='object')return;
   assert.equal(seen.has(v),false,'owned data escaped into a response');
   seen.add(v);Object.values(v).forEach(separate);
  }
  separate(models);
  const original=structuredClone(models);
  models.userPatrolList[0].userPatrolResult.status='QA';
  row.userPatrolResult.exp=-1;models.offlinePatrolMigration.detail.area=3;
  assert.deepEqual(patrol.project(source,c,f.now),original);
 }
});
test('patrol projection avoids serializing the ledger or its receipts',()=>{
 const f=fixture();ready(f,[1,2]);assert.equal(end(f).status,200);
 const p=saved(f).profile,x=p.patrolLedger;
 const serialize=JSON.stringify;let full=0;
 try{
  JSON.stringify=function(v,...args){
   if(v===x||v===x.receipts||v===x.lastBatchEnd)full++;
   return serialize(v,...args);
  };
  assert.equal(patrol.project(p,f.catalog,f.now).offlinePatrolGeneration,x.generation);
 }finally{JSON.stringify=serialize;}
 assert.equal(full,0);
});
test('patrol model reads preserve time, missing-import and owner checks',()=>{
 const f=fixture();ready(f);const p=saved(f).profile;
 for(const patch of [{version:2},{userId:'foreign'},{generation:-1},{generation:1.2},{generation:'1'}]){
  const bad=copy(p);Object.assign(bad.patrolLedger,patch);
  assert.throws(()=>patrol.project(bad,f.catalog,f.now),/invalid_patrol_ledger/);
 }
 assert.throws(()=>patrol.project(p,f.catalog,-1),/invalid_patrol_clock/);
 const empty=copy(p);delete empty.patrolLedger;empty.state.userPatrolList=[];
 assert.equal(patrol.project(empty,f.catalog,f.now).offlinePatrolGeneration,0);
 empty.state.userPatrolList.push({});
 assert.throws(()=>patrol.project(empty,f.catalog,f.now),/patrol_existing_progress_migration_required/);
});

test('patrol single claim detaches only the returned area masters, including cold replay',()=>{
 const f=fixture();ready(f,[1,2]);
 const id=saved(f).profile.patrolLedger.active['1'].result.id;
 const areas=f.catalog.patrol.areaList,encode=JSON.stringify;
 const calls=[];
 for(const expected of [true,false]){
  const prior=saved(f);let r;const hits=[];
  try {
   JSON.stringify=function(v,...args){
    if(v===areas)hits.push('all');else if(areas.includes(v))hits.push(v.patrolAreaId);
    return encode(v,...args);
   };
   r=finish(f,id);
  }finally{JSON.stringify=encode;}
  assert.equal(r.status,200);
  assert.equal(saved(f).revision,prior.revision+Number(expected));
  assert.equal(r.body.offlinePatrolGeneration,gen(f));
  assert.deepEqual(r.body.userPatrolList.map(x=>x.patrolAreaId),[1]);
  assert.deepEqual(r.body.userPatrolList[0].patrolArea,areas[0]);
  r.body.userPatrolList[0].patrolArea.riche=0;assert.equal(areas[0].riche,10);
  calls.push(hits);
 }
 assert.deepEqual(calls,[[1],[1]]);
});
test('patrol single: a legacy receipt missing userPatrolList still checks all active rows before reading generation',()=>{
 for(const broken of [false,true]){
  const f=fixture();ready(f,[1,2]);
  const id=saved(f).profile.patrolLedger.active['1'].result.id;
  assert.equal(finish(f,id).status,200);
  const s=saved(f),l=s.profile.patrolLedger,v=l.receipts[0].body;
  delete v.userPatrolList;v.offlinePatrolGeneration=99;
  if(broken)delete l.active['2'].result;
  f.store.save('new',s.profile,s.revision);
  const b=bridgeBytes(f),r=finish(f,id);
  if(broken)assert.notEqual(r.status,200);
  else{
   assert.equal(r.status,200);
   assert.equal(Object.hasOwn(r.body,'userPatrolList'),false);
   assert.equal(r.body.offlinePatrolGeneration,l.generation);
  }
  assert.equal(bridgeBytes(f),b);
 }
});
test('patrol single: advancing a clock between result and generation still validates unreturned live dates before saving',()=>{
 const f=fixture();ready(f,[1,2]);const s=saved(f),l=s.profile.patrolLedger;
 const id=l.active['1'].result.id;
 s.profile.contentClock={version:1,mode:'historical',selectedAt:f.now+60000,anchor:946684800000};
 l.active['2'].wallStartedAt=f.now-946684800000-8640000000000000;
 f.store.save('new',s.profile,s.revision);
 const orig=patrol.finish,b=bridgeBytes(f),now=f.now,priorRevision=saved(f).revision;
 assert.equal(priorRevision,s.revision+1);
 let entered=0,answer;
 patrol.finish=function(...args){
  const prior=orig(...args);entered++;f.now++;
  return prior;
 };
 try{answer=finish(f,id);}finally{patrol.finish=orig;f.now=now;}
 assert.equal(entered,1);assert.notEqual(answer.status,200);
 assert.equal(bridgeBytes(f),b);
 const ok=finish(f,id);assert.equal(ok.status,200);
 assert.equal(ok.body.offlinePatrolGeneration,l.generation+1);
 assert.equal(saved(f).revision,priorRevision+1);
});

function profileCopier(action){
 const previous=Object.getOwnPropertyDescriptor(global,'MagiaNativeProfileJSON'),hits=[];
 function bridge(x){return JSON.stringify(x);}
 bridge.clone=function(v){
  for(const key of ['chara','card','gift'])if(v&&v[key]&&v[key+'Id']!=null)hits.push(key);
  return copy(v);
 };
 try{global.MagiaNativeProfileJSON=bridge;return action(hits,bridge);}
 finally{if(previous)Object.defineProperty(global,'MagiaNativeProfileJSON',previous);else delete global.MagiaNativeProfileJSON;}
}
test('patrol claim projection: reuse the profile copier only for detached single-claim rows',()=>{
 const f=fixture();ready(f,[1,2]);const id=saved(f).profile.patrolLedger.active[1].result.id;
 const expected=['card','chara','gift'];
 for(const paid of [false,true]){
  const old=saved(f);
  profileCopier(hits=>{
   const r=finish(f,id);assert.equal(r.status,200);
   assert.deepEqual(hits.sort(),expected);
   const after=stateBytes(f);
   assert.equal(saved(f).revision,old.revision+(paid?0:1));
   for(const [key,m] of [['userCardList','card'],['userCharaList','chara'],['userGiftList','gift']]){
    const row=r.body[key][0],source=f.catalog.tables[m][row[m+'Id']];
    assert.deepEqual(row[m],source);
    assert.notEqual(row[m],source);
    row[m].writtenBack=1;row.userId='other';assert.equal(source.writtenBack,undefined);
   }
   assert.equal(stateBytes(f),after);
  });
 }
 const remaining=gen(f);
 profileCopier(hits=>{
  assert.equal(end(f,remaining).status,200);const prior=stateBytes(f);
  assert.equal(end(f,remaining).status,200);
  assert.equal(stateBytes(f),prior);assert.deepEqual(hits,[]);
 });
});
test('patrol claim projection: re-read current masters on cold retry and leave damaged definitions unpaid',()=>{
 for(const paid of [false,true])for(const kind of ['card','chara','gift']){
  const f=fixture();ready(f);const id=saved(f).profile.patrolLedger.active[1].result.id;
  if(paid)assert.equal(finish(f,id).status,200);
  const table=f.catalog.tables[kind],key=({card:10011,chara:1001,gift:1})[kind],master=table[key];
  const prior=stateBytes(f);
  delete table[key];
  const bad=profileCopier(()=>finish(f,id));
  assert.equal(bad.status,409);assert.equal(bad.body.errorCode,'patrol_missing_master_'+kind+'_'+key);assert.equal(stateBytes(f),prior);
  table[key]={...master,probe:{label:'new'}};
  const ok=profileCopier(()=>finish(f,id));assert.equal(ok.status,200);
  const field=({card:'userCardList',chara:'userCharaList',gift:'userGiftList'})[kind];
  const nested=ok.body[field][0][kind].probe;
  assert.deepEqual(nested,{label:'new'});nested.label='changed';assert.equal(table[key].probe.label,'new');
  if(paid)assert.equal(stateBytes(f),prior);
 }
});
test('patrol claim projection: JSON-only and profile copier responses agree for full and compact receipts',()=>{
 const f=fixture();ready(f);const id=saved(f).profile.patrolLedger.active[1].result.id;
 const first=finish(f,id);assert.equal(first.status,200);
 for(const legacy of [false,true]){
  if(legacy){
   const data=saved(f),receipt=data.profile.patrolLedger.receipts.find(x=>x.id===id);
   receipt.body=copy(first.body);
   receipt.body.userCardList[0].card={label:'stale'};
   receipt.body.userCharaList[0].chara={label:'stale'};
   receipt.body.userGiftList[0].gift={label:'stale'};
   f.store.save('new',data.profile,data.revision);
  }
  const before=stateBytes(f);
  const js=finish(f,id),native=profileCopier(()=>finish(f,id));
  assert.equal(js.status,200);assert.deepEqual(native,js);
  assert.deepEqual(js.body.userCardList[0].card,f.catalog.tables.card['10011']);
  assert.equal(stateBytes(f),before);
 }
});

function importedSession(t,defs,rows,shipped={}){
 const owner='boundary',known=require('../src/event-singleraid-known-points');
 const bag={ownerId:owner,policy:'owned-import-static-v1',tables:{questBattle:defs}};
 const state={offlineImportedMasters:bag,gameUser:{userId:owner},userQuestBattleList:rows};
 const profile={kind:'imported-progress',state},catalog={tables:{questBattle:shipped},battle:{}};
 const session=Session.create({store:{selected:()=>'qa',load:()=>({profile,revision:3})},catalogs:{qa:catalog}});
 const calls=[];
 for(const name of ['nanoha1096Slice','bell1061Slice','cross1072Slice']){
  const original=known[name];t.after(()=>{known[name]=original;});
  known[name]=c=>{calls.push({name,c});return c;};
 }
 function dispatch(code='invalid_money_method'){
  calls.length=0;
  const r=session.dispatch('GET','/magica/api/money/process','');
  assert.equal(r.body.errorCode,code);
  return calls.map(v=>v.name);
 }
 return {profile,owner,dispatch,bag,catalog,state,calls};
}
test('import catalog: exact legacy ID spellings and numeric-only selectors remain separate',t=>{
 const f=importedSession(t,{},[]),bad='unowned_or_mismatched_imported_master';
 const row=x=>({userId:f.owner,questBattleId:x});
 for(const id of [0,1,2147483647,2147483648,4294967295,9007199254740991,'01','002','-0',1e-8,'constructor','toString']){
  f.bag.tables.questBattle={[id]:{questBattleId:id}};
  for(const key of [id,String(id)]){
   f.state.userQuestBattleList=[row(key)];
   assert.deepEqual(f.dispatch(),[]);
  }
  f.state.userQuestBattleList=[row('0'+id)];f.dispatch(bad);
 }
 f.bag.tables.questBattle={'5061011':row(5061011)};
 f.state.userQuestBattleList=[row('5061011'),row('5072011')];assert.deepEqual(f.dispatch(),[]);
 f.state.userQuestBattleList.push({userId:'other',questBattleId:5061021},row(5072011));
 assert.deepEqual(f.dispatch(),['bell1061Slice','cross1072Slice']);
 f.bag.tables.live2d={'1107:02':{charaId:1107,live2dId:'02'}};
 f.state.userLive2dList=[{userId:f.owner,charaId:1107,live2dId:2}];f.dispatch(bad);
 f.state.userLive2dList[0].live2dId='02';f.dispatch();
 f.bag.tables.section={10:{sectionId:10}};
 f.state.userSectionList=[{userId:f.owner,sectionId:'010'}];f.dispatch(bad);
 f.state.userSectionList[0].sectionId='10';f.dispatch();
});
test('import catalog: empty tables still scan sparse rows; verify ownership even under shipped keys before later errors',t=>{
 const shipped={1:{questBattleId:1,shipped:true}},f=importedSession(t,{},[, {userId:'other',questBattleId:5061011},{questBattleId:5072011}],shipped);
 assert.deepEqual(f.dispatch(),['bell1061Slice','cross1072Slice']);
 f.state.userQuestBattleList={};f.dispatch('invalid_imported_master_table');
 f.state.userQuestBattleList=false;assert.deepEqual(f.dispatch(),[]);
 f.bag.tables={questBattle:{1:{questBattleId:1}},unknown:{}};
 f.state.userQuestBattleList=[{userId:'other',questBattleId:1}];
 assert.deepEqual(f.dispatch('unowned_or_mismatched_imported_master'),[]);
 f.bag.tables={unknown:{},questBattle:f.bag.tables.questBattle};f.dispatch('invalid_imported_master_kind');
 delete f.bag.tables.unknown;
 f.state.userQuestBattleList[0].userId=f.owner;
 f.bag.tables.questBattle[1].questBattleId=2;f.dispatch('unowned_or_mismatched_imported_master');
 f.bag.tables.questBattle[1].questBattleId=1;f.dispatch();
 f.bag.ownerId='foreign';f.dispatch('invalid_imported_static_masters');
});
test('import catalog: detach and deep-freeze imported rows using the existing copier, never freeze the source',t=>{
 const nested={parts:[{name:'old'}]},def=Object.freeze({questBattleId:5072011,nested});
 const f=importedSession(t,{5072011:def},[{userId:'boundary',questBattleId:5072011}]);
 const copies=[];
 profileCopier((_,bridge)=>{
  const original=bridge.clone;
  bridge.clone=x=>{if(x===def)copies.push(x);return original(x);};
  assert.deepEqual(f.dispatch(),['cross1072Slice']);
  const rows=f.calls[0].c.tables.questBattle,first=rows[5072011];
  assert.notEqual(first,def);assert.ok(Object.isFrozen(first)&&Object.isFrozen(first.nested.parts[0]));
  assert.ok(!Object.isFrozen(nested));nested.parts[0].name='new';
  f.dispatch();assert.equal(f.calls[0].c.tables.questBattle[5072011].nested.parts[0].name,'new');
  assert.equal(first.nested.parts[0].name,'old');
  assert.equal(Object.hasOwn(f.catalog.tables.questBattle,5072011),false);
 });
 assert.deepEqual(copies,[def,def]);
});
test('import catalog: retain own enumerable string keys only and never replace bundled definitions',t=>{
 const marker=Symbol('private'),source=Object.create({inherited:{questBattleId:99}});
 source[5072011]={questBattleId:5072011,role:'shipped'};source[marker]='not a catalog ID';
 Object.defineProperty(source,'hidden',{value:1});Object.freeze(source);
 const f=importedSession(t,{1:{questBattleId:1},5072011:{questBattleId:5072011,role:'archived'}},
  [1,5072011].map(questBattleId=>({userId:'boundary',questBattleId})),source);
 const check=()=>{
  f.dispatch();const table=f.calls[0].c.tables.questBattle;
  assert.deepEqual(Reflect.ownKeys(table),['1','5072011']);
  assert.equal(table[5072011],source[5072011]);assert.equal(table[1].questBattleId,1);
  assert.equal(table.inherited,undefined);assert.equal(source[1],undefined);
 };
 check();profileCopier(check);
 f.catalog.tables.questBattle=Object.freeze({5072011:source[5072011]});
 profileCopier(check);
});
test('import catalog: mutable shipped getters use the initial list of field names',t=>{
 const f=importedSession(t,{5072011:{questBattleId:5072011}},[{userId:'boundary',questBattleId:5072011}]);
 const c=f.catalog.tables.questBattle;
 Object.defineProperty(c,'a',{enumerable:true,get(){delete c.b;return 7;}});c.b=8;
 profileCopier(()=>{f.dispatch();});
 const v=f.calls[0].c.tables.questBattle;
 assert.equal(v.a,7);assert.ok(Object.hasOwn(v,'b'));assert.equal(v.b,undefined);
});

test('import catalog: a non-extensible table may still change during the original key snapshot',t=>{
 const first=Object.create(null);
 Object.defineProperty(first,'first',{enumerable:true,get(){delete first.next;return 1;}});
 first.next=2;
 Object.preventExtensions(first);
 const f=importedSession(t,{5072011:{questBattleId:5072011}},[{userId:'boundary',questBattleId:5072011}],first);
 profileCopier(()=>{f.dispatch();});
 const v=f.calls[0].c.tables.questBattle;
 assert.equal(v.first,1);assert.ok(Object.hasOwn(v,'next'));assert.equal(v.next,undefined);
});

function fullSingleHistory(){
 const f=fixture();ready(f,[1,2]);
 const id=saved(f).profile.patrolLedger.active[1].result.id;
 const first=finish(f,id);assert.equal(first.status,200);
 const p=saved(f).profile,x=p.patrolLedger;
 x.receipts=Array.from({length:16},(_,i)=>{
  const body=copy(first.body);
  body.extra={label:i,nested:[{v:'old'}]};
  for(const [field,key] of [['userCardList','card'],['userCharaList','chara'],['userGiftList','gift'],['userPatrolList','patrolArea']])
   body[field][0][key]={stale:true};
  return {id:i===3||i===15?id:'old-'+i,body};
 });
 x.lastBatchEnd={key:'keep',body:copy(x.receipts[0].body)};
 return {f,p,x,id};
}
function freezeClaim(v){
 if(v&&typeof v==='object'&&!Object.isFrozen(v)){
  Object.freeze(v);Object.values(v).forEach(freezeClaim);
 }
 return v;
}
test('single patrol replay: detach the first paid body once without copying the rest of a full ledger',()=>{
 const {f,p,x,id}=fullSingleHistory();
 p.state.gameUser.riche+=17;p.state.userGiftList=[];
 f.catalog.tables.card[10011].extension={current:true};
 freezeClaim(p);freezeClaim(f.catalog);
 const run=()=>{
  const stringify=JSON.stringify,seen=[0,0,0,0];
  const watch=[x,x.receipts[3].body,x.receipts[15].body,x.lastBatchEnd.body];
  let result;
  try{
   JSON.stringify=function(v,...args){
    const i=watch.indexOf(v);if(i>=0)seen[i]++;
    return stringify(v,...args);
   };
   result=patrol.finish(p,f.catalog,{userPatrolResultId:id},f.now,null,v=>v);
  }finally{JSON.stringify=stringify;}
  assert.deepEqual(seen,[0,1,0,0]);
  assert.equal(result.changed,false);assert.equal(result.profile,p);
  const b=result.body;
  assert.equal(b.extra.label,3);assert.equal(b.gameUser.riche,p.state.gameUser.riche);
  assert.equal(b.userGiftList[0].quantity,0);
  assert.deepEqual(b.userGiftList[0].gift,f.catalog.tables.gift[1]);
  assert.deepEqual(b.userCharaList[0].chara,f.catalog.tables.chara[1001]);
  assert.deepEqual(b.userCardList[0].card,f.catalog.tables.card[10011]);
  assert.equal(b.userPatrolList[0].patrolArea.stale,undefined);
  b.userCardList[0].card.extension.current=false;b.extra.nested[0].v='changed';
  b.userPatrolResultList[0].status='changed';b.userGiftList[0].quantity=42;
  assert.equal(x.receipts[3].body.extra.nested[0].v,'old');
  assert.equal(x.receipts[3].body.userPatrolResultList[0].status,'COMPLETE');
  assert.equal(f.catalog.tables.card[10011].extension.current,true);
 };
 run();profileCopier(run);
});
test('single patrol replay: receipt is private before the caller can modify the profile',()=>{
 const {f,p,x,id}=fullSingleHistory();
 const result=patrol.finish(p,f.catalog,{userPatrolResultId:id},f.now,null,v=>{
  x.receipts[3].body.extra.label=99;v.state.gameUser.riche=55;return v;
 });
 assert.equal(result.body.extra.label,3);
 assert.equal(result.body.gameUser.riche,55);
 assert.equal(x.receipts[3].body.userCardList[0].card.stale,true);
});
test('single patrol replay: validate ledger, later rows and current balances even on a receipt hit',()=>{
 const {f,p,id}=fullSingleHistory();
 const reject=(edit,error)=>{
  const q=copy(p);edit(q,q.patrolLedger);freezeClaim(q);
  assert.throws(()=>patrol.finish(q,f.catalog,{userPatrolResultId:id},f.now,null,v=>v),error);
 };
 reject((q,x)=>{x.userId='foreign';},/invalid_patrol_ledger/);
 reject((q,x)=>{x.generation=-1;},/invalid_patrol_ledger/);
 reject((q,x)=>{x.receipts.push(null);},TypeError);
 reject(q=>{q.state.userGiftList.push(copy(q.state.userGiftList[0]));},/duplicate_patrol_gift/);
 reject(q=>{q.battleSession={};},/battle_in_progress/);
 assert.throws(()=>patrol.finish(p,f.catalog,{userPatrolResultId:'unknown'},f.now),/unknown_patrol_receipt/);
 delete f.catalog.tables.card[10011];
 assert.throws(()=>patrol.finish(p,f.catalog,{userPatrolResultId:id},f.now),/patrol_missing_master_card_10011/);
});
test('single patrol settlement owns the complete history on a miss and rolls the seventeenth receipt',()=>{
 const {f,p,x}=fullSingleHistory(),id=x.active[2].result.id;
 freezeClaim(p);freezeClaim(f.catalog);
 const run=()=>{
  const result=patrol.finish(p,f.catalog,{userPatrolResultId:id},f.now);
  const next=result.profile.patrolLedger;
  assert.equal(result.changed,true);assert.equal(next.generation,x.generation+1);
  assert.deepEqual(next.receipts.map(v=>v.id),x.receipts.slice(1).map(v=>v.id).concat(id));
  assert.equal(next.active[2],undefined);assert.equal(next.lastBatchEnd.key,'keep');
  for(const row of next.receipts.concat(next.lastBatchEnd)){
   for(const [field,key] of [['userCardList','card'],['userCharaList','chara'],['userGiftList','gift'],['userPatrolList','patrolArea']])
    assert.equal(Object.hasOwn(row.body[field][0],key),false);
  }
  next.receipts[0].body.extra.nested[0].v='new';
  result.body.userPatrolResultList[0].status='changed';
  assert.equal(next.receipts[15].body.userPatrolResultList[0].status,'COMPLETE');
  assert.equal(next.history[2].userPatrolResult.status,'COMPLETE');
  assert.equal(x.receipts[1].body.extra.nested[0].v,'old');
  assert.equal(x.lastBatchEnd.body.userCardList[0].card.stale,true);
  assert.equal(x.active[2].result.id,id);
 };
 run();profileCopier(run);
});

test('first single claim: copy earned rows, masters and receipt independently; never compact the reply',()=>{
 const f=fixture();ready(f,[1,2]);const p=saved(f).profile,id=p.patrolLedger.active[1].result.id;
 const c=f.catalog;
 c.tables.card[10011].probe={v:'card'};c.tables.chara[1001].probe={v:'chara'};c.tables.gift[1].probe={v:'gift'};
 p.state.userCardList.find(v=>v.id==='synthetic-card').probe={v:'owned-card'};
 p.state.userCharaList.find(v=>v.charaId===1001).probe={v:'owned-chara'};
 freezeClaim(p);freezeClaim(c);
 const call=()=>patrol.finish(p,c,{userPatrolResultId:id},f.now);
 const plain=call();
 profileCopier((_,bridge)=>{
  const seen=[],clone=bridge.clone;
  bridge.clone=v=>{seen.push(v);return clone(v);};
  const result=call(),b=result.body,x=result.profile.patrolLedger,s=result.profile.state;
  assert.deepEqual(result,plain);
  assert.equal(result.changed,true);
  assert.equal(seen.filter(v=>v===b).length,1);
  const receipt=x.receipts.find(v=>v.id===id).body;
  for(const [list,key] of [['userCardList','card'],['userCharaList','chara'],['userGiftList','gift']]){
   const row=b[list][0],master=c.tables[key][row[key+'Id']];
   assert.ok(seen.includes(master));assert.equal(row[key].probe.v,key);
   assert.ok(!Object.hasOwn(receipt[list][0],key));
   row[key].probe.v='changed';assert.equal(master.probe.v,key);
   if(key==='gift'){
    const amount=row.quantity;row.quantity=999;
    assert.equal(receipt[list][0].quantity,amount);
    assert.equal(s[list].find(r=>r.giftId===1).quantity,amount);
   }else{
    row.probe.v='changed';assert.equal(receipt[list][0].probe.v,'owned-'+key);
    receipt[list][0].probe.v='changed';
    assert.equal(s[list][0].probe.v,'owned-'+key);
   }
  }
  assert.equal(Object.keys(x.active).length,1);assert.ok(x.active[2]);
 });
});
test('first bulk settlement still has its own copier and no single-claim attachment path',()=>{
 const f=fixture();ready(f,[1,2]);const p=saved(f).profile;
 const args={userPatrolResultId:0,_offlinePatrolFrom:p.patrolLedger.generation};
 const run=()=>patrol.finishAll(p,f.catalog,args,f.now);
 freezeClaim(p);freezeClaim(f.catalog);
 const before=run();
 profileCopier((_,bridge)=>{
  const clone=bridge.clone,unexpected=[];
  bridge.clone=v=>{
   if(v&&v.resultCode==='success'&&v.userPatrolResultList)unexpected.push('receipt');
   if(v===f.catalog.tables.card[10011])unexpected.push('master');
   return clone(v);
  };
  const after=run();
  assert.deepEqual(after,before);assert.deepEqual(unexpected,[]);
  assert.equal(after.profile.patrolLedger.receipts.length,2);
  assert.equal(after.body.userPatrolResultList.length,2);
 });
});
