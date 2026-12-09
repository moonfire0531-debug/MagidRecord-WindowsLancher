/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const only=require('../src/story-only'), catalog={tables:require('../data/part2-ch12-ep6-original.json')};
const uid='test',stamp='2026/11/26 00:00:00',key=n=>'103306-'+n+'_k0jv8';
function seed(clear=true){return {profile:{state:{gameUser:{userId:uid},userChapterList:[{userId:uid,chapterId:33}],userSectionList:[{userId:uid,sectionId:103305,cleared:clear}],userQuestBattleList:[],userQuestAdventureList:[]}}};}
const play=(s,k,skip=false)=>only.registerEpisode6(s,catalog,{adventureId:k},skip,stamp);
test('all seven script keys register before quest/start and never clear the quest',()=>{
 let s=seed();
 for(let i=1;i<=7;i++){
  const prev=structuredClone(s),a=play(s,key(i));assert.deepEqual(prev,s);assert.equal(a.changed,true);s={profile:a.profile};
  assert.equal(a.body.userQuestAdventureList[0].adventureId,key(i));const own=s.profile.state;
  assert.equal(own.userQuestBattleList.filter(r=>r.cleared).length,i-1);assert.ok(!own.userSectionList.find(r=>r.sectionId===103306).cleared);
  assert.equal(play(s,key(i)).changed,false);const skipped=play(s,key(i),true);assert.equal(skipped.body.userQuestAdventureList[0].skipped,true);
  own.userQuestBattleList.find(r=>r.questBattleId===1033060+i).cleared=true;
 }
 assert.equal(s.profile.state.userQuestAdventureList.length,7);
});
test('a script key does not unlock a later segment or override ownership',()=>{
 const s=seed();assert.throws(()=>play(seed(false),key(1)));assert.throws(()=>play(s,key(2)));
 assert.equal(play(s,'103306-1'),null);assert.equal(play(s,key(1)+'x'),null);
 const started={profile:play(s,key(1)).profile};started.profile.state.userQuestAdventureList[0].userId='other';assert.throws(()=>play(started,key(1)));
});
