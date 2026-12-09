const SOURCE=process.env.MAGIA_SOURCE_ROOT||require('node:path').resolve(__dirname,'../..');
/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Session=require(SOURCE+'/offline/src/session'),Transport=require(SOURCE+'/offline/src/offline-transport'),patrol=require(SOURCE+'/offline/src/patrol'),F=require(SOURCE+'/offline/tests/fixtures');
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


const fs=require('node:fs'),vm=require('node:vm');
const frontend=process.env.MAGIA_PATROL_FRONTEND||SOURCE+'/offline/patrol-frontend/js/patrol/PatrolLumpResult.js';
function page(f,opts={}){
 let module,posts=[],renders=0;const b=browser(f);
 assert.equal(b.call('GET','/magica/api/page/PatrolLumpResult',{value:[]}).status,200);
 const common={ready:{target:{}},linkList:{patrolLumpEnd:ROUTE},setStyle(){},...opts.common};
 const backbone={Model:{extend:()=>function(){}},View:{extend:()=>function(){}}};
 const underscore={each:(items,fn)=>Object.keys(items||{}).forEach(k=>fn(items[k],k,items)),sortBy:(items,fn)=>items.slice().sort((a,b)=>fn(a)-fn(b))};
 const ajax={ajaxPost(url,input,callback){const result=b.call('POST',url,input);posts.push({url,input:copy(input),status:result.status,errorCode:result.body.errorCode||null});if(result.status===200)callback(result.body);},pageModelGet(){}};
 const command={setWebView(){renders++;}};
 vm.runInNewContext(fs.readFileSync(frontend,'utf8'),{define:(deps,factory)=>{module=factory(underscore,backbone,common,ajax,'','','',{},command,{},function(){},{});},window:{isLocal:opts.local!==false},$:()=>({on(){}}),setTimeout,clearTimeout,console});
 module.init();return {posts,renders};
}
test('cold local result replays the committed batch with valid existing bulk-id and no new grant',()=>{
 const f=fixture();const first=oneBatch(f);const before=stateBytes(f),raw=bridgeBytes(f);const p=page(f);
 assert.equal(p.posts.length,1);assert.deepEqual(p.posts[0].input,{userPatrolResultId:0});assert.equal(p.posts[0].status,200,JSON.stringify(p.posts));assert.equal(p.renders,1);assertStable(f,before);assert.equal(bridgeBytes(f),raw);
});
test('cold local result with a due batch claims once then subsequent cold page replays',()=>{
 const f=fixture();ready(f);const p=page(f);assert.equal(p.posts[0].status,200);assert.equal(p.renders,1);const once=stateBytes(f);assert.equal(saved(f).profile.state.gameUser.riche,100010);assert.equal(saved(f).profile.state.userGiftList[0].quantity,2);assert.equal(page(f).posts[0].status,200);assertStable(f,once);
});
test('warm start/end responses and online warm page issue no new patrol claim',()=>{
 const f=fixture();const {r}=oneBatch(f);for(const options of [{common:{patrolEndResponse:r.body}},{common:{patrolStartResponse:r.body}},{local:false,common:{patrolEndResponse:r.body}}]){const before=stateBytes(f),p=page(f,options);assert.equal(p.posts.length,0);assert.equal(p.renders,1);assertStable(f,before);}
});
test('no completed batch remains an actual error and does not render forged success',()=>{
 const f=fixture(),before=stateBytes(f),p=page(f);assert.equal(p.posts[0].status,409);assert.equal(p.posts[0].errorCode,'patrol_none_finished');assert.equal(p.renders,0);assertStable(f,before);
});
test('cold claim commit failure retains pending and retry settles only once',()=>{
 const f=fixture();ready(f);const before=stateBytes(f);f.bridge.fail('off3_new_head');const p=page(f);assert.equal(p.posts[0].status,409);assert.equal(p.posts[0].errorCode,'persistence_failed');assert.equal(p.renders,0);assertStable(f,before);f.bridge.fail('');assert.equal(page(f).posts[0].status,200);assert.equal(saved(f).profile.state.userGiftList[0].quantity,2);
});
