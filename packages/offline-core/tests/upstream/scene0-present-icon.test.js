/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),gift=require('../src/scene0-login-gifts'),presents=require('../src/presents');
const fixture=path.join(__dirname,'fixtures/scene0-present-icon'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const js=fs.readFileSync(path.join(fixture,'ItemImgPartsView.js'),'utf8');
let view;vm.runInNewContext(js,{define(_names,f){view=f({template:()=>x=>x},{View:{extend:x=>x}},{},{},{},'');}});
function render(row,type){const instance={model:JSON.parse(JSON.stringify(row)),type,template:x=>x,$el:{addClass(){},html(x){this.last=x;}}};view.render.call(instance);return instance.model.imagePath;}
const item={description:'scene0 ストーリー解放用アイテム',itemCode:'SCENEZERO_PLAY_TICKET',name:'リコールランプ',treasureChestColor:'GOLD',unit:'枚'};
function setup(){return {profile:{formatVersion:1,state:{user:{tutorialId:'TU997'},gameUser:{userId:'synthetic-scene0'},userItemList:[]}},catalog:{presents:{},scene0Pages:{},tables:{item:{SCENEZERO_PLAY_TICKET:item}}},wall:Date.UTC(2026,10,12)};}
const rel='magica/resource/image_web/item/main/scenezero_play_ticket.png';
test('renderer is byte-bound to the installed and signed 1.5.8 consumer',()=>{
 const provenance=JSON.parse(fs.readFileSync(path.join(fixture,'provenance.json')));
 assert.equal(hash(Buffer.from(js)),provenance.rendererSHA256);
 assert.equal(provenance.rendererSHA256,'fc15720ee5125c2e0423d104cec434ac13bf50817a15f971a529d21af13f96bc');
});
test('first login and existing unclaimed gift use the original item image route',()=>{
 const f=setup(),before=JSON.stringify(f.profile),first=gift.prepare(f.profile,f.catalog,f.wall);
 assert.equal(first.changed,true);assert.equal(JSON.stringify(f.profile),before);
 const page=presents.page(first.profile,f.catalog,{},f.wall,false),row=page.presentList[0];
 assert.equal(page.presentCount,1);assert.equal(row.quantity,300);assert.equal(row.item.itemCode,item.itemCode);
 assert.equal(render(row,'ITEM'),'/'+rel);
 assert.equal(gift.prepare(first.profile,f.catalog,f.wall+1000).changed,false);
 assert.equal(render(presents.page(JSON.parse(JSON.stringify(first.profile)),f.catalog,{},f.wall+1000,false).presentList[0],'ITEM'),'/'+rel);
});
test('the requested path is packaged as a byte-identical original-icon alias',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'recovered-resources/manifest.json')));
 const rows=manifest.files.filter(x=>x.path===rel);assert.equal(rows.length,1,'missing scene0 lamp image route');
 assert.equal(manifest.policy,'missing-only');
 const bytes=fs.readFileSync(path.join(root,'recovered-resources/files',rel));
 assert.equal(rows[0].sourcePath,'magica/resource/image_web/common/icon/icon_scenezero_play_ticket.png');
 assert.equal(hash(bytes),'6fe38209cfc9b4e1dd227a1594a8440d4e5cdf4df4f69377b4298b6af1ae2c8c');
 assert.equal(hash(bytes),rows[0].sha256);assert.equal(bytes.length,rows[0].bytes);
 assert.equal(bytes.readUInt32BE(16),68);assert.equal(bytes.readUInt32BE(20),68);
});
test('claim, cold retry and history preserve 300 lamps and one source receipt',()=>{
 const f=setup(),first=gift.prepare(f.profile,f.catalog,f.wall),saved={revision:2,profile:first.profile};
 const row=presents.page(saved.profile,f.catalog,{},f.wall,false).presentList[0],params={presentId:[row.id]};
 const hydrate=(_key,rows)=>JSON.parse(JSON.stringify(rows));
 const received=presents.receive(saved,f.catalog,params,f.wall,hydrate);
 assert.equal(received.profile.state.userItemList[0].quantity,300);
 assert.equal(received.body.userItemList[0].quantity,300);
 assert.equal(saved.profile.state.userItemList.length,0);
 const cold={revision:3,profile:JSON.parse(JSON.stringify(received.profile))};
 assert.equal(presents.receive(cold,f.catalog,params,f.wall+1000,hydrate).changed,false);
 const history=presents.page(cold.profile,f.catalog,{},f.wall+1000,true).presentHistoryList;
 assert.equal(history.length,1);assert.equal(history[0].quantity,300);assert.equal(render(history[0],'ITEM'),'/'+rel);
 assert.equal(gift.prepare(cold.profile,f.catalog,f.wall+1000).changed,false);
});
test('unrelated item, scene0 film, money and set routing remain unchanged',()=>{
 for(const [code,want] of [['SCENEZERO_SIDE_TICKET','main/scenezero_side_ticket'],['GACHA_TICKET','main/gacha_ticket'],['EVENT_TRAINING_1','event/event_training_potion']])
  assert.equal(render({item:{itemCode:code},quantity:1},'ITEM'),'/magica/resource/image_web/item/'+want+'.png');
 assert.equal(render({quantity:1},'RICHE'),'/magica/resource/image_web/item/main/riche.png');
 assert.equal(render({genericId:'SET_SCENEZERO_PLAY_TICKET',quantity:1},'SET'),'/magica/resource/image_web/item/set/set_scenezero_play_ticket.png');
});
