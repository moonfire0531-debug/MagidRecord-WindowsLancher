/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const Session=require('../src/session'),Pages=require('../src/scene0-pages'),Presents=require('../src/presents'),F=require('./fixtures');
const dir=path.join(__dirname,'fixtures/scene0-f2d3'),masters=require('./fixtures/scene0-f2d3/masters.json');
const clone=x=>JSON.parse(JSON.stringify(x)),wall=Date.UTC(2026,10,12,11),PAGE='/magica/api/page/Scene0StorySelectAfterFilm1';
function fixture(){
 const f=F.setup(),c=f.catalog;Object.assign(c,{scene0Pages:clone(masters.scene0Pages),presents:clone(masters.presents),battle:clone(masters.battle)});
 for(const [key,rows]of Object.entries(masters.tables))Object.assign(c.tables[key],clone(rows));
 const saved=f.store.load('new'),s=saved.profile.state,owner=s.gameUser.userId;
 s.user.tutorialId='TU997';s.gameUser.createdAt='2026/11/12 00:00:00';s.userSectionList=[{userId:owner,sectionId:104201,canPlay:true,cleared:true},{userId:owner,sectionId:104202,canPlay:true,cleared:false}];
 s.userChapterList=[{userId:owner,chapterId:42,cleared:false}];s.userQuestBattleList=Object.values(c.scene0Pages.tables.questBattle).map(q=>({userId:owner,questBattleId:q.questBattleId,cleared:q.sectionId===104201||q.sectionIndex<3,clearCount:q.sectionId===104201||q.sectionIndex<3?1:0,rewardDone:false}));
 s.userQuestAdventureList=[];s.userItemList.push({userId:owner,itemId:'SCENEZERO_PLAY_TICKET',quantity:40,total:40});s.userLive2dList=[];
 f.store.save('new',saved.profile,saved.revision);f.now=wall;f.calls=[];
 f.saved=()=>f.store.load('new');f.change=fn=>{const x=f.saved();fn(x.profile);f.store.save('new',x.profile,x.revision);};
 f.call=(route,params={},method='POST')=>{const r=Session.create({store:f.store,catalogs:{new:c},now:()=>f.now}).dispatch(method,route,params);f.calls.push({route,params:clone(params),status:r.status,error:r.body.errorCode});return r;};
 f.ok=(route,params={},method='POST')=>{const r=f.call(route,params,method);assert.equal(r.status,200,route+' '+JSON.stringify(r.body));return r.body;};return f;
}
function cleared(f){f.change(p=>{const q=p.state.userQuestBattleList.find(x=>x.questBattleId===10420203);q.cleared=true;q.clearCount=1;});}
function frontend(f,questId=10420203){
 let callback;const ctx=vm.createContext({console:{log(){},warn(){}},document:{},window:{isLocal:false,isBrowser:false},location:{href:'#/QuestStoryOnly'},localStorage:{setItem(){},getItem(){return null;}}});ctx.self=ctx;
 for(const file of ['underscore-min.js','backbone-min.js'])vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),ctx);
 const common={storage:{},loading:{hide(){}},linkList:{questStart:'/magica/api/quest/start',questNativeGet:'/magica/api/quest/native/get',questNativeResultSend:'/magica/api/quest/native/result/send',receivePresent:'/magica/api/present/receive'}};
 function merge(body){for(const [key,id]of Object.entries({userSectionList:'sectionId',userChapterList:'chapterId',userQuestBattleList:'questBattleId',userQuestAdventureList:'adventureId',userItemList:'itemId',userCardList:'id',userCharaList:'charaId'})){if(!body[key])continue;const list=common.storage[key]||(common.storage[key]=new ctx.Backbone.Collection());for(const row of body[key]){const old=list.findWhere({[id]:row[id]});if(old)old.set(row);else list.add(row);}}}
 common.responseSetStorage=merge;common.playStory=o=>{f.ok('/magica/api/userQuestAdventure/regist',{adventureId:o.storyId});o.callback();};
 const jq=()=>({ajaxSend(){},ajaxStart(){},ajaxError(){},ajaxComplete(){},on(_event,fn){callback=fn;},off(){}});ctx.$=jq;jq.ajaxSetup=()=>{};jq.ajax=o=>{const r=f.call(o.url,o.data);if(r.status===200)o.success(r.body);else o.error({status:r.status,responseJSON:r.body});return {readyState:4};};
 const commands={setWebView(v){f.webView=v;},stopBgm(){},startPresentAnimation(a){f.animation=clone(a.gachaAnimation);callback();}};
 const mods={jquery:jq,underscore:ctx._,backbone:ctx.Backbone,backboneCommon:common,command:commands,QuestUtil:{},'js/quest/puellaHistoria/CreateModel':{getIsPuellaHistoriaInfo:()=>({num:false})}};
 function amd(file,id){let result;ctx.define=(deps,fn)=>result=fn(...deps.map(x=>mods[x]));vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),ctx);return mods[id]=result;}
 const ajax=amd('ajaxControl.js','ajaxControl');ajax.interruptCheck=()=>false;
 amd('Utility.js','js/quest/scene0/Utility');const quest=amd('QuestStoryOnly.js','quest');
 const page=f.ok(PAGE,{});merge(page);common.questStoryOnlyModel={sectionModel:page.userSectionList.find(x=>x.sectionId===104202),questBattleModel:f.catalog.scene0Pages.tables.questBattle[questId]};
 return {ctx,quest,common};
}
test('original frontend bytes and exact F2D3 first-clear master are retained',()=>{
 const p=require('./fixtures/scene0-f2d3/provenance.json');for(const [file,r]of Object.entries(p.frontends))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,path.basename(file)))).digest('hex'),r.sha256);
 assert.deepEqual(p.allScene0FirstClearRewards,[{questId:10420203,reward:'CARD_20093_1'}]);assert.equal(masters.tables.card['20093'].charaNo,2009);
});
test('real ajaxControl JSON null page succeeds; unrelated mutation null stays rejected',()=>{
 const f=fixture(),b=JSON.stringify(f.saved());assert.equal(f.call(PAGE,'null').status,200);assert.equal(JSON.stringify(f.saved()),b);
 for(const route of ['/magica/api/quest/start','/magica/api/present/receive','/magica/api/page/Scene0Top'])assert.equal(f.call(route,'null').status,400);
});
test('original QuestStoryOnly -> null page -> receive -> native callback returns, grants once at level 1',()=>{
 const f=fixture(),v=frontend(f);v.quest.init();assert.equal(v.ctx.location.href,'#/Scene0StorySelectAfterFilm1');assert.equal(f.webView,true);
 assert.ok(f.calls.some(x=>x.route===PAGE&&x.params==='null'&&x.status===200));assert.equal(f.saved().profile.state.userCharaList.filter(x=>x.charaId===2009).length,1);
 assert.equal(f.saved().profile.state.userCardList.find(x=>x.cardId===20093).level,1);assert.equal(f.saved().profile.state.userItemList.find(x=>x.itemId==='SCENEZERO_PLAY_TICKET').quantity,20);
 assert.equal(f.animation.gachaResultList[0].cardId,20093);assert.equal(f.animation.gachaResultList[0].isNew,true);
 const before=JSON.stringify(f.saved().profile);assert.equal(f.ok(PAGE,'null').receiveCardPresentId,undefined);assert.equal(JSON.stringify(f.saved().profile),before);
 v.quest.init();assert.equal(v.ctx.location.href,'#/Scene0StorySelectAfterFilm1');assert.equal(JSON.stringify(f.saved().profile.presentBox),JSON.stringify(JSON.parse(before).presentBox));assert.equal(f.saved().profile.state.userCharaList.find(x=>x.charaId===2009).lbItemNum,0);
});
test('existing cleared missing character repairs via inbox; cold page and receive retry grant once',()=>{
 const f=fixture();cleared(f);const first=f.ok(PAGE,'null'),id=first.receiveCardPresentId;assert.ok(id);assert.equal(f.saved().profile.state.userCharaList.some(x=>x.charaId===2009),false);
 const rev=f.saved().revision;assert.equal(f.ok(PAGE,'null').receiveCardPresentId,id);assert.equal(f.saved().revision,rev);
 const received=f.ok('/magica/api/present/receive',{presentId:[id]});assert.equal(received.userCardList[0].cardId,20093);const witness=require('./fixtures/scene0-f2d3/provenance.json').archiveReceiveContract;assert.deepEqual(received.userSectionList.map(x=>x.sectionId).sort(),witness.unlock.sectionIds);assert.deepEqual(received.userQuestBattleList.map(x=>x.questBattleId).sort(),witness.unlock.questBattleIds);for(const key of ['attack','defense','hp','level'])assert.equal(received.userCardList[0][key],witness.cardFields[0][key]);assert.deepEqual(received.userLive2dList.map(x=>x.live2dId),['00']);
 const saved=JSON.stringify(f.saved());assert.deepEqual(f.ok('/magica/api/present/receive',{presentId:[id]}),received);assert.equal(JSON.stringify(f.saved()),saved);assert.equal(f.ok(PAGE,'null').receiveCardPresentId,undefined);
});
test('already owned or not yet cleared never produces duplicate character reward',()=>{
 const f=fixture();assert.equal(f.ok(PAGE,'null').receiveCardPresentId,undefined);assert.equal(f.saved().profile.presentBox,undefined);cleared(f);
 f.change(p=>p.state.userCharaList.push({userId:p.state.gameUser.userId,charaId:2009,lbItemNum:0}));const before=JSON.stringify(f.saved());assert.equal(f.ok(PAGE,'null').receiveCardPresentId,undefined);assert.equal(JSON.stringify(f.saved()),before);
});
test('failed page gift save leaves profile unchanged and retry produces one pending present',()=>{
 const f=fixture();cleared(f);const before=JSON.stringify(f.saved());f.bridge.fail('off3_new_head');const fail=f.call(PAGE,'null');assert.equal(fail.status,409);assert.equal(JSON.stringify(f.saved()),before);f.bridge.fail('');assert.ok(f.ok(PAGE,'null').receiveCardPresentId);assert.equal(f.saved().profile.presentBox.items.length,1);
});
test('foreign clear, changed reward master and missing unlock dependency reject atomically',()=>{
 for(const mutate of [(f,p)=>p.state.userQuestBattleList.find(x=>x.questBattleId===10420203).userId='foreign',(f)=>f.catalog.scene0Pages.tables.questBattle[10420203].firstClearRewardCodes='CARD_20094_1',(f)=>delete f.catalog.tables.questBattle[3200931]]){
  const f=fixture();cleared(f);f.change(p=>mutate(f,p));const b=JSON.stringify(f.saved());assert.equal(f.call(PAGE,'null').status,409);assert.equal(JSON.stringify(f.saved()),b);
 }
});
test('consumed source receipt survives unrelated writes, reward expiry does not reissue',()=>{
 const f=fixture();cleared(f);const id=f.ok(PAGE,'null').receiveCardPresentId;f.now+=101*86400000;assert.equal(f.ok(PAGE,'null').receiveCardPresentId,undefined);assert.equal(f.saved().profile.presentBox.items[0].id,id);assert.equal(f.saved().profile.presentBox.sources.length,1);
});

test('neighbor F2 Day4 keeps normal settlement, no special null request or extra grant',()=>{
 const f=fixture();cleared(f);f.change(p=>p.state.userCharaList.push({userId:p.state.gameUser.userId,charaId:2009,lbItemNum:0}));const v=frontend(f,10420204);v.quest.init();assert.equal(v.ctx.location.href,'#/Scene0StorySelectAfterFilm1');assert.equal(f.calls.filter(x=>x.route===PAGE&&x.params==='null').length,0);assert.equal(f.saved().profile.presentBox,undefined);assert.equal(f.saved().profile.state.userQuestBattleList.find(x=>x.questBattleId===10420204).cleared,true);
});
test('failed receive save preserves pending gift and retry grants exactly once',()=>{
 const f=fixture();cleared(f);const id=f.ok(PAGE,'null').receiveCardPresentId,before=JSON.stringify(f.saved());f.bridge.fail('off3_new_head');assert.equal(f.call('/magica/api/present/receive',{presentId:[id]}).status,409);assert.equal(JSON.stringify(f.saved()),before);f.bridge.fail('');f.ok('/magica/api/present/receive',{presentId:[id]});f.change(p=>{p.state.gameUser.riche++;});assert.equal(f.ok(PAGE,'null').receiveCardPresentId,undefined);assert.equal(f.saved().profile.presentBox.history.length,1);assert.equal(f.saved().profile.state.userCharaList.find(x=>x.charaId===2009).lbItemNum,0);
});

test('first character grant never consumes a gift against ambiguous story or costume rows',()=>{
 const route='/magica/api/present/receive';
 for(const [list,fields] of [
  ['userSectionList',{sectionId:320091,canPlay:true,cleared:true}],
  ['userQuestBattleList',{questBattleId:3200911,cleared:true,clearCount:2}],
  ['userLive2dList',{charaId:2009,live2dId:'00'}]
 ])for(const owners of [['foreign'],[null],['own','foreign'],['own','own']]){
  const f=fixture();cleared(f);const id=f.ok(PAGE,'null').receiveCardPresentId;
  f.change(p=>owners.forEach(o=>p.state[list].push({...fields,...(o?{userId:o==='own'?p.state.gameUser.userId:o}:{})})));
  const before=JSON.stringify(f.saved());for(let i=0;i<2;i++){
   const r=f.call(route,{presentId:[id]});assert.equal(r.status,409);assert.match(r.body.errorCode,/^(duplicate|foreign)_present_unlock$/);
   assert.equal(JSON.stringify(f.saved()),before);
  }
  assert.equal(f.saved().profile.presentBox.items[0].id,id);
 }
});

test('receive-all with a conflicting costume rolls back the preceding gift; clean retry pays once',()=>{
 const f=fixture(),route='/magica/api/present/receive';cleared(f);const id=f.ok(PAGE,'null').receiveCardPresentId;
 f.now+=1000;const initial=f.saved().profile.state.gameUser.riche;
 f.change(p=>{
  Presents.enqueue(p,f.catalog,[{type:'RICHE',quantity:13}],{type:'OTHER',comment:'test'},f.now,'separate-test-gift');
  p.state.userLive2dList.push({charaId:2009,live2dId:'00',userId:'foreign'});
 });
 const page=f.ok('/magica/api/page/PresentList',{});assert.equal(page.presentList[0].presentType,'RICHE');
 const args={receiveType:'ALL',_offlinePresentToken:page.offlinePresentToken},before=JSON.stringify(f.saved());
 assert.equal(f.call(route,args).status,409);assert.equal(JSON.stringify(f.saved()),before);
 // Remove the injected conflict only in this test copy. The pending rewards are unchanged.
 f.change(p=>p.state.userLive2dList.pop());
 const received=f.ok(route,args);assert.equal(received.gameUser.riche,initial+13);assert.equal(received.userCardList[0].cardId,20093);
 assert.ok(f.saved().profile.presentBox.history.some(x=>x.id===id));const after=JSON.stringify(f.saved());
 assert.deepEqual(f.ok(route,args),received);assert.equal(JSON.stringify(f.saved()),after);
});
