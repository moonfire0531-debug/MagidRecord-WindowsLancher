/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
// LOCAL TAKEOVER regression: lost first shop reply must retain owned titles on
// a cold retry without a second charge, grant, title grant or save revision.
const test=require('node:test'),A=require('node:assert/strict'),path=require('node:path'),F=require('./fixtures');
const source=process.env.MAGIA_TEST_PRODUCTION_ROOT||path.resolve(__dirname,'../..'),P=require(path.join(source,'offline/src/profiles')),Session=require(path.join(source,'offline/src/session')),Shops=require(path.join(source,'offline/src/shops'));
const copy=x=>JSON.parse(JSON.stringify(x)),when=Date.UTC(2026,10,11,8),route='/magica/api/shop/buy';
function fixture(){
 const c=F.catalog();c.tables.title={1000011:{id:1000011,name:'Synthetic earned title',baseImage:'synthetic',sortKey:1}};
 c.tables.chapter[101]={chapterId:101,questType:'MAIN',chapterType:'NORMAL',partNo:1,chapterNo:1};
 c.tables.item.TEST_CURRENCY={itemCode:'TEST_CURRENCY',itemType:'ITEM'};c.tables.item.TEST_REWARD={itemCode:'TEST_REWARD',itemType:'ITEM'};
 c.shops={formatVersion:1,shopList:[{shopId:1,name:'Synthetic test shop',itemId:'TEST_CURRENCY',shopItemList:[{id:101,shopId:1,name:'Synthetic reward',consumeType:'ITEM',needItemId:'TEST_CURRENCY',needNumber:5,limitedNumber:3,_offlinePeriod:'once',_offlineRewards:[{type:'ITEM',id:'TEST_REWARD',quantity:2}]}]}]};
 const bridge=F.bridge(),store=P.createStore(bridge),profile=P.createNew(c,1001,when),uid=profile.state.gameUser.userId;
 profile.state.userChapterList=[{chapterId:101,userId:uid,cleared:true}];profile.state.userSectionList=[];profile.state.userTitleList=[];
 profile.state.userItemList=[{itemId:'TEST_CURRENCY',userId:uid,quantity:20,environmentId:'COMMON',total:20}];
 store.save('new',profile,0);store.select('new');
 const token=Shops.page(profile,c,when).shopList[0].shopItemList[0].offlineShopPeriod;
 const input={shopId:1,shopItemId:101,num:1,_offlineShopFrom:0,_offlineShopPeriod:token};
 function send(params=input){return Session.create({store:P.createStore(bridge),catalogs:{new:c},now:()=>when}).dispatch('POST',route,params);}
 return{c,bridge,store,input,send,all:()=>JSON.stringify(bridge.data)};
}
test('first purchase response and cold exact-retry both contain earned title hydration',()=>{
 const f=fixture(),first=f.send();A.equal(first.status,200,JSON.stringify(first));A.deepEqual(first.body.userTitleList.map(x=>x.titleId),[1000011]);
 const once=f.all(),saved=f.store.load('new');A.equal(saved.profile.state.userTitleList.length,1);
 const retry=f.send();A.equal(retry.status,200);A.deepEqual(retry.body,first.body);A.equal(f.all(),once);
 A.equal(f.store.load('new').revision,saved.revision);A.equal(f.store.load('new').profile.state.userItemList.find(x=>x.itemId==='TEST_CURRENCY').quantity,15);A.equal(f.store.load('new').profile.state.userItemList.find(x=>x.itemId==='TEST_REWARD').quantity,2);
});
test('storage failure emits no delta and leaves the committed bank and revision unchanged',()=>{
 // The two-bank store may write an inactive staging bank before a failed head
 // publication. Test the committed readable state, not absence of staging I/O.
 const f=fixture(),before=copy(f.store.load('new')),head=f.bridge.data.off3_new_head,deck=f.bridge.data.deck;f.bridge.fail('off3_new_head');const result=f.send();A.equal(result.status,409);A.equal(Object.hasOwn(result.body,'userTitleList'),false);A.equal(Object.hasOwn(result.body,'userItemList'),false);A.deepEqual(f.store.load('new'),before);A.equal(f.bridge.data.off3_new_head,head);A.equal(f.bridge.data.deck,deck);
 f.bridge.fail('');A.equal(f.send().status,200);A.equal(f.store.load('new').profile.state.userTitleList.length,1);
});
test('a stale retry cannot earn a title, spend currency, or write a new revision',()=>{
 const f=fixture(),before=f.all();const result=f.send({...f.input,_offlineShopFrom:2});A.equal(result.status,409);A.equal(Object.hasOwn(result.body,'userTitleList'),false);A.equal(f.all(),before);
});
test('ordinary purchases with titles already owned keep a small reply on first and retry',()=>{
 const f=fixture(),saved=f.store.load('new');saved.profile.state.userTitleList=[{userId:saved.profile.state.gameUser.userId,titleId:1000011,createdAt:'2026/10/01 00:00:00'}];f.store.save('new',saved.profile,saved.revision);
 const first=f.send();A.equal(first.status,200);A.equal(Object.hasOwn(first.body,'userTitleList'),false);const once=f.all();A.equal(f.store.load('new').profile.shopLast.titleReplyVersion,1);
 const retry=f.send();A.deepEqual(retry.body,first.body);A.equal(Object.hasOwn(retry.body,'userTitleList'),false);A.equal(f.all(),once);
});
test('an old receipt without the title-reply marker is hydrated read-only from owned titles',()=>{
 const f=fixture(),first=f.send();A.equal(first.status,200);const legacy=f.store.load('new');delete legacy.profile.shopLast.titleReplyVersion;delete legacy.profile.shopLast.body.userTitleList;legacy.profile.shopLast.revision=legacy.revision+1;f.store.save('new',legacy.profile,legacy.revision);
 const held=f.all(),retry=f.send();A.equal(retry.status,200);A.deepEqual(retry.body,first.body);A.equal(f.all(),held,'old receipt must not be rewritten or charged on retry');
});
