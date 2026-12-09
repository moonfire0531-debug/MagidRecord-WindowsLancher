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
