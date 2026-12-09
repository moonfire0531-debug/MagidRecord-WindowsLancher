/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),mirror=require('../src/mirror-finale');
const B=1033050,S=103305,uid='fixture';
function sample(){const q=Array.from({length:6},(_,i)=>({userId:uid,questBattleId:B+1+i,cleared:false,clearCount:0}));return {p:{state:{gameUser:{userId:uid,isWhcmClear:true},userSectionList:[{userId:uid,sectionId:S,canPlay:true,cleared:false}],userQuestBattleList:q,userQuestAdventureList:[],userDeckList:[11,16,101,102,103,104,105].map(k=>({userId:uid,deckType:k,userCardId1:'c'+k}))}},c:{tables:{section:{[S]:{secret:'eP5wU'}},questBattle:Object.fromEntries(q.map((r,i)=>[r.questBattleId,{endStory:'103305-'+[5,7,11,9,13,19][i]}]))}},q};}
test('arm occupation and permanent clears are independent; the central seal can close again',()=>{
 const {p,c,q}=sample();const uid=p.state.gameUser.userId;const enter=i=>mirror.admit(p,c,{questBattleId:B+i,deckType:100+i},true),release=()=>mirror.release(p,c,{questBattleId:B+1},(key,v)=>v);
 assert.throws(()=>enter(5));assert.throws(()=>mirror.admit(p,c,{questBattleId:B+1,deckType:101},false));assert.throws(()=>mirror.story(p,c,{adventureId:'103305-12_eP5wU'},false,'T'));
 for(let i of [4,1,2,3]){enter(i);const row=q[i-1];row.cleared=true;row.clearCount=1;mirror.win(p.state,c,B+i,{},(c,k,r)=>r);}
 enter(5);assert.equal(mirror.story(p,c,{adventureId:'103305-12_eP5wU'},false,'T').changed,true);
 let delta=release();assert.deepEqual(delta.body.userQuestBattleList.map(v=>v.genericValue),['CANPLAY','LOCK']);assert.equal(q[0].clearCount,1);assert.equal(q[0].cleared,true);assert.equal(release().changed,false);assert.throws(()=>enter(5));
 enter(1);q[0].clearCount++;mirror.win(p.state,c,B+1,{},(c,k,r)=>r);enter(5);q[4].cleared=true;q[4].clearCount=1;mirror.win(p.state,c,B+5,{},(c,k,r)=>r);
 assert.throws(release);assert.throws(()=>enter(1));mirror.admit(p,c,{questBattleId:B+6,deckType:16},false);
 p.state.userSectionList[0].cleared=true;assert.throws(()=>mirror.admit(p,c,{questBattleId:B+6,deckType:11},false));assert.equal(q[0].userId,uid);
});
test('ownership, already occupied units and wrong decks do not admit an arm',()=>{
 const {p,c,q}=sample();const enter=()=>mirror.admit(p,c,{questBattleId:B+2,deckType:102},true);
 p.state.gameUser.isWhcmClear=false;assert.throws(enter);p.state.gameUser.isWhcmClear=true;
 q[0].cleared=true;q[0].clearCount=1;q[0].genericValue='CONQUERED';p.state.userDeckList.find(r=>r.deckType===102).userCardId1='c101';assert.throws(enter,/occupied_member/);
 p.state.userDeckList.find(r=>r.deckType===102).userCardId1='c102';enter();
 q[1].userId='other';assert.throws(enter,/missing_owned/);
});
