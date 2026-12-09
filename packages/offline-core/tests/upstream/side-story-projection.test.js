/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const story=require('../src/side-story');
const copy=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const owner='host-only-owner',p={formatVersion:1,state:{user:{tutorialId:'TU997'},gameUser:{userId:owner,createdAt:'2026/11/10 00:00:00'},
  userChapterList:[{userId:owner,chapterId:1,cleared:true},{userId:owner,chapterId:2,cleared:false}],userSectionList:[],userQuestBattleList:[]}};
 const c={sideStory:{policy:'indexed-side-story-v1',chapters:{11:{chapterId:11,mainChapterId:1,firstSectionId:111},12:{chapterId:12,mainChapterId:2,previousChapterId:11,firstSectionId:121}},questIds:[1111,1112,1211]},tables:{questBattle:{
  1111:{sectionId:111,mission1:'NONE',mission2:'TOTAL_TURN',mission3:'NONE'},1112:{sectionId:111},1211:{sectionId:121}}}};
 return {p,c,owner};
}
test('owned uncleared progress is inserted once; caller tree is unchanged by default',()=>{
 const {p,c,owner}=fixture(),before=copy(p),out=story.project(p,c);
 assert.deepEqual(p,before);assert.equal(out.state.userChapterList.length,3);
 assert.deepEqual(out.state.userSectionList,[{userId:owner,sectionId:111,canPlay:true,cleared:false,createdAt:'2026/11/10 00:00:00'}]);
 assert.deepEqual(out.state.userQuestBattleList.map(r=>[r.questBattleId,r.cleared,r.clearCount,r.missionStatus2]),[[1111,false,0,'NON_CLEAR'],[1112,false,0,'NONE']]);
 assert.deepEqual(story.project(out,c),out);
});
test('main and prior chapter gates both remain required',()=>{
 const {p,c}=fixture();p.state.userChapterList[1].cleared=true;
 let out=story.project(p,c,true);assert.equal(out,p);assert.equal(out.state.userSectionList.length,1);
 out.state.userChapterList.find(r=>r.chapterId===11).cleared=true;
 out=story.project(out,c,true);assert.deepEqual(out.state.userSectionList.map(r=>r.sectionId),[111,121]);
});
for(const [list,key,id] of [['userChapterList','chapterId',1],['userSectionList','sectionId',111],['userQuestBattleList','questBattleId',1111]]){
 test('duplicates remain errors: '+list,()=>{const {p,c,owner}=fixture();p.state[list].push({[key]:id,userId:owner},{[key]:id,userId:owner});assert.throws(()=>story.project(p,c),/invalid_side_story_owner/);});
 test('foreign matching row remains an error: '+list,()=>{const {p,c}=fixture();p.state[list]=[{[key]:id,userId:'other',cleared:true}];assert.throws(()=>story.project(p,c),/invalid_side_story_owner/);});
}
test('numeric and string IDs retain strict matching; unrelated foreign rows stay untouched',()=>{
 const {p,c}=fixture();p.state.userQuestBattleList=[{questBattleId:'1111',userId:'other',cleared:true}];
 const out=story.project(p,c);assert.equal(out.state.userQuestBattleList.length,3);assert.equal(out.state.userQuestBattleList[0].questBattleId,'1111');
});
test('same-rule duplicates see rows added earlier in the same projection',()=>{
 const {p,c}=fixture();c.sideStory.chapters.repeat=copy(c.sideStory.chapters[11]);c.sideStory.questIds.push(1111);
 const out=story.project(p,c);assert.equal(out.state.userSectionList.length,1);assert.equal(out.state.userQuestBattleList.length,2);
});
test('locked content does not inspect unused malformed progress arrays',()=>{
 const {p,c}=fixture();p.state.userChapterList.forEach(r=>r.cleared=false);p.state.userSectionList=null;p.state.userQuestBattleList=null;
 assert.equal(story.project(p,c,true),p);
});
test('accessor and inherited IDs retain original lookup reads',()=>{
 for(const inherited of [false,true]){
  const {p,c,owner}=fixture();let reads=0;
  const id={get questBattleId(){reads++;return 1111;}};
  const row=inherited?Object.assign(Object.create(id),{userId:owner}):Object.defineProperties({userId:owner},{questBattleId:Object.getOwnPropertyDescriptor(id,'questBattleId')});
  p.state.userQuestBattleList=[row];const out=story.project(p,c,true);
  assert.equal(reads,2);assert.equal(out.state.userQuestBattleList.length,2);assert.equal(out.state.userQuestBattleList[0],row);
 }
});
test('indices are refreshed after another request changes IDs or owner',()=>{
 const {p,c}=fixture();story.project(p,c,true);p.state.userQuestBattleList[0].questBattleId=999;
 story.project(p,c,true);assert.equal(p.state.userQuestBattleList.length,3);
 p.state.userQuestBattleList.find(r=>r.questBattleId===1111).userId='other';assert.throws(()=>story.project(p,c,true),/invalid_side_story_owner/);
});
test('normal tutorial and disabled catalog remain unchanged',()=>{
 const {p,c}=fixture();p.state.user.tutorialId='TU110';assert.equal(story.project(p,c,true),p);assert.equal(story.project(p,{},true),p);
});
