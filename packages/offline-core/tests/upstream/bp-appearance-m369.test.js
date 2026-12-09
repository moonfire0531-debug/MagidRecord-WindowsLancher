/* SPDX-License-Identifier: GPL-3.0-only; original BP popup and character visual settings. */
'use strict';
const A=require('node:assert/strict'),path=require('node:path'),F=require('./fixtures');
const src=path.resolve(process.argv[2]||path.join(__dirname,'../src')),P=require(path.join(src,'profiles')),S=require(path.join(src,'session'));
const rules=require('../data/arena-free-rank.json'),clone=x=>JSON.parse(JSON.stringify(x)),NOW=Date.UTC(2026,9,22,12);
const slots={new:'new',progress:'imported-progress',halfway:'halfway',full:'full-unlock'};
let groups=0;
function setup(id='new',point=1){
 const f=F.setup(),c=f.catalog,uid=f.profile.state.gameUser.userId;
 c.arena=clone(rules);c.tables.item.CURE_BP={itemCode:'CURE_BP',itemType:'CURE',name:'BP回复药'};
 Object.assign(c.tables.card[10011],{charaNo:1001,miniCharaNo:100100,rank:'RANK_1'});
 c.tables.card[10012]=Object.assign(clone(c.tables.card[10011]),{cardId:10012,rank:'RANK_2',miniCharaNo:100101});
 Object.assign(c.tables.chara[1001],{defaultCardId:10011,evolutionCardId1:10012});
 const p=clone(f.store.load('new').profile),s=p.state;
 s.userItemList=[{userId:uid,itemId:'CURE_BP',quantity:3,total:7}];
 s.userStatusList=[{userId:uid,statusId:'BTP',point,checkedAt:'2026/10/22 10:30:00'},
  {userId:uid,statusId:'MAX_BTP',point:5},{userId:uid,statusId:'ACP',point:31,checkedAt:'2026/10/22 10:00:00'}];
 Object.assign(s.userCardList[0],{cardId:10012,displayCardId:10012});
 Object.assign(s.userCharaList[0],{commandVisualType:'CHARA',commandVisualId:100101,live2dId:'00'});
 for(const slot of Object.keys(slots)){const q=clone(p);q.kind=slots[slot];f.store.save(slot,q,f.store.load(slot)?.revision||0);}
 f.store.select(id);f.id=id;f.time=NOW;
 f.get=(slot=id)=>P.createStore(f.bridge).load(slot);
 f.edit=fn=>{const old=f.get();fn(old.profile);P.createStore(f.bridge).save(id,old.profile,old.revision);};
 f.run=(route,params)=>S.create({store:P.createStore(f.bridge),catalogs:Object.fromEntries(Object.keys(slots).map(k=>[k,c])),now:()=>f.time}).dispatch('POST','/magica/api/'+route,params);
 f.bp=params=>f.run('userItem/use',params||{itemId:'CURE_BP',num:1});
 f.visual=params=>f.run('userChara/visualize',params||{charaId:1001,commandVisualType:'CARD',commandVisualId:10011,displayCardId:10011});
 return f;
}
function test(name,fn){fn();groups++;console.log('PASS '+name);}
if(process.argv[3]==='baseline'){
 for(const id of Object.keys(slots)){
  const f=setup(id),before=f.get(),b=f.bp(),v=f.visual();
  A.equal(b.status,404);A.equal(b.body.errorCode,'unsupported_item_effect');
  A.equal(v.status,404);A.equal(v.body.errorCode,'offline_route_not_implemented');A.deepEqual(f.get(),before);
  console.log('BASELINE '+id+' BP=404/unsupported_item_effect VISUAL=404/offline_route_not_implemented unchanged=true');
 }process.exit(0);
}
test('all four profile kinds: original BP payload restores cap and deducts one owned item atomically',()=>{
 for(const id of Object.keys(slots)){
  const f=setup(id),before=f.get(),others=Object.fromEntries(Object.keys(slots).filter(k=>k!==id).map(k=>[k,f.get(k)])),r=f.bp();
  A.equal(r.status,200,JSON.stringify(r));A.equal(r.body.resultCode,'success');
  A.equal(r.body.userStatusList[0].point,5);A.equal(r.body.userStatusList[0].checkedAt,'2026/10/22 12:00:00');
  A.equal(r.body.userItemList[0].quantity,2);A.equal(r.body.userItemList[0].total,7);A.equal(r.body.userItemList[0].item.itemCode,'CURE_BP');
  const expected=clone(before.profile);expected.state.userItemList[0].quantity=2;expected.state.userStatusList=r.body.userStatusList;
  A.deepEqual(f.get().profile,expected);A.deepEqual(r.body.userStatusList[2],before.profile.state.userStatusList[2]);
  for(const k of Object.keys(others))A.deepEqual(f.get(k),others[k]);A.equal(f.bridge.data.deck,'{"production":"retained"}');
 }
});
test('cold repeat after response loss is not charged; a later actual BP spend permits a new use',()=>{
 const f=setup();A.equal(f.bp().status,200);const done=f.get();
 for(let i=0;i<3;i++){A.equal(f.bp().body.errorCode,'item_effect_limit');A.deepEqual(f.get(),done);}
 f.time+=3600000;A.equal(f.bp().body.errorCode,'item_effect_limit');A.deepEqual(f.get(),done);
 f.edit(p=>Object.assign(p.state.userStatusList[0],{point:4,checkedAt:'2026/10/22 13:00:00'}));A.equal(f.bp().status,200);A.equal(f.get().profile.state.userItemList[0].quantity,1);
});
test('natural recovery reaching the cap, overflow, and clock rollback never overcharge',()=>{
 for(const point of [4,5,6]){const f=setup('new',point),before=f.get();A.equal(f.bp().body.errorCode,'item_effect_limit');A.deepEqual(f.get(),before);}
 const f=setup();f.time=Date.UTC(2026,9,22,9);A.equal(f.bp().status,200);A.equal(f.get().profile.state.userStatusList[0].checkedAt,'2026/10/22 10:30:00');
});
test('invalid BP payload, ownership, status, rules, masters, battle and inventory preserve state',()=>{
 for(const params of [{itemId:'CURE_BP',num:0},{itemId:'CURE_BP',num:2},{itemId:'CURE_BP',num:'1'},{itemId:'CURE_BP',num:1,quantity:99}]){
  const f=setup(),before=f.get();A.notEqual(f.bp(params).status,200);A.deepEqual(f.get(),before);
 }
 for(const edit of [p=>p.state.userItemList[0].quantity=0,p=>p.state.userItemList[0].quantity=1.5,p=>p.state.userItemList[0].userId='foreign',
  p=>p.state.userItemList.push(clone(p.state.userItemList[0])),p=>p.state.userStatusList[0].userId='foreign',p=>p.state.userStatusList[1].userId='foreign',
  p=>p.state.userStatusList[0].checkedAt='bad',p=>p.state.userStatusList[1].point=0,p=>p.state.userStatusList.push(clone(p.state.userStatusList[0])),p=>p.battleSession={id:'active'}]){
  const f=setup();f.edit(edit);const before=f.get();A.notEqual(f.bp().status,200);A.deepEqual(f.get(),before);
 }
 for(const edit of [c=>delete c.tables.item.CURE_BP,c=>delete c.arena]){const f=setup();edit(f.catalog);const before=f.get();A.notEqual(f.bp().status,200);A.deepEqual(f.get(),before);}
});
test('BP failed inactive-bank/head write preserves inventory; cold retry commits exactly once',()=>{
 for(const kind of ['part','head']){
  const f=setup(),before=f.get(),bank=JSON.parse(f.bridge.data.off3_new_head).bank==='a'?'b':'a';
  f.bridge.fail('off3_new_'+(kind==='head'?'head':bank+'_0'));A.equal(f.bp().status,409);A.deepEqual(f.get(),before);
  f.bridge.fail('');A.equal(f.bp().status,200);A.equal(f.get().profile.state.userItemList[0].quantity,2);
  const done=f.get();A.equal(f.bp().status,409);A.deepEqual(f.get(),done);
 }
});
test('all four profile kinds: art belongs to userCard, discs to userChara, repeat is revision-stable',()=>{
 for(const id of Object.keys(slots)){
  const f=setup(id),before=f.get(),others=Object.fromEntries(Object.keys(slots).filter(k=>k!==id).map(k=>[k,f.get(k)])),r=f.visual();
  A.equal(r.status,200,JSON.stringify(r));A.equal(r.body.userCardList[0].displayCardId,10011);A.equal(r.body.userCardList[0].card.cardId,10012);
  A.equal(r.body.userCharaList[0].commandVisualType,'CARD');A.equal(r.body.userCharaList[0].commandVisualId,10011);A.ok(r.body.userCharaList[0].chara);
  const expected=clone(before.profile);expected.state.userCardList[0].displayCardId=10011;
  Object.assign(expected.state.userCharaList[0],{commandVisualType:'CARD',commandVisualId:10011});A.deepEqual(f.get().profile,expected);
  const done=f.get();A.equal(f.visual().status,200);A.deepEqual(f.get(),done);for(const k of Object.keys(others))A.deepEqual(f.get(k),others[k]);
  A.equal(f.visual({charaId:1001,displayCardId:10012,commandVisualType:'CHARA',commandVisualId:100101}).status,200);
  A.equal(f.get().profile.state.userCharaList[0].live2dId,'00');
 }
});
test('unowned/foreign/disabled cards, locked future art, cross-character and invalid fields fail without writes',()=>{
 const valid={charaId:1001,displayCardId:10011,commandVisualType:'CARD',commandVisualId:10011};
 for(const params of [{...valid,charaId:9999},{...valid,charaId:'1001'},{...valid,displayCardId:99999},
  {...valid,commandVisualType:'CHARA',commandVisualId:100100},{...valid,commandVisualType:'OTHER'},
  {...valid,commandVisualId:'10011'},{...valid,displayCardId:null},{...valid,quantity:99},
  {charaId:1001,displayCardId:10011,commandVisualType:'CARD'}]){
  const f=setup(),before=f.get();A.notEqual(f.visual(params).status,200);A.deepEqual(f.get(),before);
 }
 for(const edit of [p=>p.state.userCharaList[0].userId='foreign',p=>p.state.userCardList[0].userId='foreign',p=>p.state.userCardList[0].enabled=false,
  p=>p.state.userCharaList[0].userCardId='missing',p=>p.state.userCharaList.push(clone(p.state.userCharaList[0])),
  p=>p.state.userCardList.push(clone(p.state.userCardList[0])),p=>p.battleSession={id:'active'}]){
  const f=setup();f.edit(edit);const before=f.get();A.notEqual(f.visual().status,200);A.deepEqual(f.get(),before);
 }
 const f=setup();f.edit(p=>p.state.userCardList[0].cardId=10011);const before=f.get();
 A.notEqual(f.visual({...valid,displayCardId:10012}).status,200);A.notEqual(f.visual({...valid,commandVisualId:10012}).status,200);A.deepEqual(f.get(),before);
 for(const edit of [c=>delete c.tables.card[10011],c=>delete c.tables.chara[1001],c=>c.tables.card[10012].charaNo=9999]){
  const f=setup();edit(f.catalog);const before=f.get();A.notEqual(f.visual().status,200);A.deepEqual(f.get(),before);
 }
});
test('visual inactive-bank/head failure leaves both records unchanged; cold retry then replay succeeds once',()=>{
 for(const kind of ['part','head']){
  const f=setup(),before=f.get(),bank=JSON.parse(f.bridge.data.off3_new_head).bank==='a'?'b':'a';
  f.bridge.fail('off3_new_'+(kind==='head'?'head':bank+'_0'));A.equal(f.visual().status,409);A.deepEqual(f.get(),before);
  f.bridge.fail('');A.equal(f.visual().status,200);const done=f.get();A.equal(f.visual().status,200);A.deepEqual(f.get(),done);
 }
});
console.log('BP_APPEARANCE_TESTS_PASS groups='+groups+' profileKinds=4');
