/* Regression: only the old editor's ownerless chapter rows can be recovered. */
'use strict';
const assert = require('node:assert/strict');
const profiles = require('../src/profiles');
const clone = x => JSON.parse(JSON.stringify(x));
const base = {formatVersion:1,kind:'new',state:{
  gameUser:{userId:'slot'}, user:{id:'not-the-owner'},
  userChapterList:[{chapterId:11,cleared:true,userId:'slot'},
    {chapterId:12,createdAt:'2026/12/12 11:10:09',cleared:true},
    {chapterId:13,createdAt:'2026/12/12 11:10:09',cleared:true}],
  userSectionList:[12,13].map(id=>({sectionId:id*100,cleared:true,userId:'slot'})),
  userQuestBattleList:[12,13].map(id=>({questBattleId:id*1000,cleared:true,clearCount:1,userId:'slot'}))
}};
const catalog = {tables:{chapter:{},section:{},questBattle:{}},battle:{sectionRules:{}}};
for(const id of [12,13]){
  const sid=id*100,qid=id*1000;
  catalog.tables.chapter[id]={chapterId:id,questType:'MAIN',sectionCount:1};
  catalog.tables.section[sid]={sectionId:sid,genericId:id,questType:'MAIN'};
  catalog.battle.sectionRules[sid]={sectionId:sid,completedChapter:{chapterId:id,requiredSectionIds:[sid]},requiredQuestIds:[qid]};
  catalog.tables.questBattle[qid]={questBattleId:qid,sectionId:sid};
}
const fixed=clone(base);
assert.equal(profiles.repairEditorChapters(fixed,catalog),true);
const expected=clone(base);
for(const row of expected.state.userChapterList)row.userId='slot';
assert.deepEqual(fixed,expected);
assert.equal(profiles.repairEditorChapters(fixed,catalog),false);
const cases=[
 s=>s.gameUser.userId='', s=>s.userChapterList[2].userId='other',
 s=>s.userChapterList[2].userId=null, s=>s.userChapterList[2].userId='',
 s=>s.userChapterList[2].createdAt='2026/02/30 11:10:09',
 s=>s.userChapterList[2].cleared=false, s=>s.userChapterList[2].unknown=1,
 s=>s.userChapterList[2].chapterId=99, s=>s.userChapterList.push({...s.userChapterList[1]}),
 s=>s.userSectionList.push({...s.userSectionList[0]}),s=>s.userQuestBattleList.push({...s.userQuestBattleList[0]}),
 s=>s.userSectionList.pop(),s=>s.userQuestBattleList.pop(),s=>s.userQuestBattleList[1].clearCount=0,
 s=>s.userSectionList[1].userId='other',s=>s.userQuestBattleList[1].userId='other',
 s=>s.userSectionList[1].cleared=false,s=>s.userQuestBattleList[1].cleared=false,
 (s,c)=>c.battle.sectionRules[1300].completedChapter.requiredSectionIds.push(1301),
 (s,c)=>delete c.battle.sectionRules[1300].completedChapter, (s,c)=>c.battle.sectionRules[1300].completedChapter.requiredSectionIds=[], (s,c)=>c.tables.chapter[13].questType='EVENT',
 (s,c)=>c.tables.questBattle[13000].sectionId=1200,(s,c)=>c.battle.sectionRules[1300].requiredQuestIds=[]
];
for(const change of cases){
  const copy=clone(base),c=clone(catalog);
  change(copy.state,c);
  const old=clone(copy);
  assert.equal(profiles.repairEditorChapters(copy,c),false,String(change));
  assert.deepEqual(copy,old);
}
for(const fail of ['_b_0','_head']){
  const data={};let block=false;
  const store=profiles.createStore({get:k=>data[k]??null,list:()=>JSON.stringify(Object.keys(data)),
    set(k,v){if(block&&k.endsWith(fail))return false;data[k]=v;return true;}});
  store.save('new',base,0);
  function upgrade(){store.withReadScope(()=>{
    const x=store.load('new');
    if(profiles.repairEditorChapters(x.profile,catalog))store.save('new',x.profile,x.revision);
  });}
  block=true;assert.throws(upgrade,/persistence_failed/);
  assert.deepEqual(store.load('new'),{revision:1,profile:base});
  block=false;upgrade();upgrade();
  assert.deepEqual(store.load('new'),{revision:2,profile:expected});
}
console.log('Chapter ownership: exact repair, %d negative cases, part/head failures and retry OK',cases.length);

// A completed chapter may have been undone in the old editor after reopening.
// A newly unowned downstream row can only follow that exact reset, not a gap.
const stamp='2026/12/12 09:15:03';
const undone={state:{gameUser:{userId:'slot'},userChapterList:[],userSectionList:[],userQuestBattleList:[]}};
const map={tables:{chapter:{},section:{},questBattle:{}},battle:{sectionRules:{}}};
for(const id of [21,22]){
  const sid=id===21?102101:102201;
  undone.state.userChapterList.push({chapterId:id,cleared:false,createdAt:stamp});
  map.tables.chapter[id]={chapterId:id,chapterType:'NORMAL',questType:'MAIN',partNo:2,sectionCount:1};
  map.tables.section[sid]={sectionId:sid,genericId:id,genericIndex:1,questType:'MAIN'};
  map.battle.sectionRules[sid]={sectionId:sid,requiredQuestIds:[sid*10+1,sid*10+2],
    completedChapter:{chapterId:id,requiredSectionIds:[sid]},unlock:{chapterIds:[id+1],sectionIds:[sid+100]}};
}
undone.state.userSectionList.push({sectionId:102101,canPlay:true,cleared:false,createdAt:stamp,userId:'slot'});
for(const questBattleId of [1021011,1021012,10210151]){
  const hard=questBattleId===10210151,won=questBattleId===1021011,v=won?'CLEARED':'NON_CLEAR';
  map.tables.questBattle[questBattleId]={questBattleId,sectionId:102101,sectionIndex:questBattleId%10,questBattleType:hard?'HARD':'NORMAL'};
  undone.state.userQuestBattleList.push({questBattleId,userId:'slot',cleared:won,clearCount:+won,
    maxDamage:0,rewardDone:false,createdAt:stamp,missionStatus1:v,missionStatus2:v,missionStatus3:v});
}
const resetBad=[
 s=>s.userChapterList.shift(),s=>s.userChapterList[0].userId='other',s=>s.userChapterList[1].userId=null,
 s=>s.userChapterList[0].cleared=0,s=>s.userChapterList[1].createdAt='2026/12/12 09:15:04',
 s=>s.userSectionList[0].createdAt='2026/12/12 01:00:00',s=>s.userSectionList[0].canPlay=false,
 s=>s.userSectionList[0].cleared=true,s=>s.userSectionList[0].userId='other',s=>s.userSectionList.pop(),
 s=>s.userQuestBattleList.pop(),s=>s.userQuestBattleList.shift(),s=>s.userQuestBattleList[1].userId='other',
 s=>s.userQuestBattleList[1].missionStatus2='CLEARED',s=>s.userQuestBattleList[0].rewardDone=true,
 s=>s.userQuestBattleList[1].clearCount=2,s=>s.userQuestBattleList[1].unknown=1,
 s=>s.userQuestBattleList.push({...s.userQuestBattleList[0]}),
 (s,c)=>c.tables.chapter[21].chapterType='BRANCH',(s,c)=>c.tables.chapter[21].questType='SUB',
 (s,c)=>c.tables.questBattle[10210151].sectionIndex=2,(s,c)=>c.battle.sectionRules[102101].unlock.chapterIds=[],
 (s,c)=>c.battle.sectionRules[102101].unlock.sectionIds=[],(s,c)=>c.tables.chapter[22].partNo=1
];
for(const change of resetBad){
  const copy=clone(undone),c=clone(map);
  change(copy.state,c);
  const old=clone(copy);
  assert.equal(profiles.repairEditorChapters(copy,c),false,String(change));
  assert.deepEqual(copy,old);
}
for(const downstream of [false,true]){
  const copy=clone(undone);
  if(!downstream)copy.state.userChapterList.pop();
  const want=clone(copy);
  for(const row of want.state.userChapterList)row.userId='slot';
  assert.equal(profiles.repairEditorChapters(copy,map),true);
  assert.equal(profiles.repairEditorChapters(copy,map),false);
  assert.deepEqual(copy,want);
}
console.log('Chapter cancellation: partial and linked resets, %d guards OK',resetBad.length);

// Prove a multi-chapter cancellation by the catalog edges all the way
// back to the owned, retained progress. A missing edge or cycle must fail.
const chain=clone(undone),longMap=clone(map);
chain.state.userChapterList.push({chapterId:23,cleared:false,createdAt:stamp});
longMap.tables.chapter[23]={...longMap.tables.chapter[22],chapterId:23};
longMap.tables.section[102301]={...longMap.tables.section[102201],sectionId:102301,genericId:23};
longMap.battle.sectionRules[102301]={sectionId:102301,requiredQuestIds:[1023011],
  completedChapter:{chapterId:23,requiredSectionIds:[102301]},unlock:{chapterIds:[],sectionIds:[]}};
for(const fault of ['ok','gap','foreign','different-time','cycle']){
  const p=clone(chain),c=clone(longMap);
  if(fault==='gap')c.battle.sectionRules[102201].unlock.chapterIds=[];
  if(fault==='foreign')p.state.userChapterList[2].userId='other';
  if(fault==='different-time')p.state.userChapterList[2].createdAt='2026/12/12 09:16:03';
  if(fault==='cycle'){
    c.battle.sectionRules[102101].unlock.chapterIds=[];
    c.battle.sectionRules[102301].unlock={chapterIds:[22],sectionIds:[102201]};
  }
  const want=clone(p);
  if(fault==='ok')for(const row of want.state.userChapterList)row.userId='slot';
  assert.equal(profiles.repairEditorChapters(p,c),fault==='ok',fault);
  assert.deepEqual(p,want);
}
console.log('Chained reset: validated roots, missing edge, mixed owner, split date, cycle OK');

// Separate saves: 22 opened 23, a later edit finished it and was undone.
// The IDs and unlock edges are both required. Do not assign arbitrary rows.
const later='2026/12/12 10:11:12';
function splitPair(undoEarlier) {
  const p=clone(undone),c=clone(longMap),s=p.state,t=c.tables,rules=c.battle.sectionRules;
  p.formatVersion=1;p.kind='new';
  s.userChapterList.unshift({chapterId:11,userId:'slot',cleared:true});
  t.chapter[11]={chapterId:11,questType:'MAIN'};
  for(const sid of [101101,101102,101103]){
    const q=sid*10+1;
    t.section[sid]={sectionId:sid,genericId:11,questType:'MAIN'};
    rules[sid]={sectionId:sid,requiredQuestIds:[q]};
    t.questBattle[q]={questBattleId:q,sectionId:sid};
    s.userSectionList.push({sectionId:sid,userId:'slot',cleared:true});
    s.userQuestBattleList.push({userId:'slot',questBattleId:q,cleared:true,clearCount:1});
  }
  rules[101103].unlock={chapterIds:[21],sectionIds:[102101]};
  s.userChapterList[1].cleared=s.userSectionList[0].cleared=true;
  Object.assign(s.userQuestBattleList[1],{cleared:true,clearCount:1,missionStatus1:'CLEARED',missionStatus2:'CLEARED',missionStatus3:'CLEARED'});
  function section(sid,won,hardTime){
    s.userSectionList.push({sectionId:sid,userId:'slot',cleared:won,canPlay:true,createdAt:stamp});
    rules[sid].requiredQuestIds=[sid*10+1];
    for(const id of [sid*10+1,sid*100+51]){
      const hard=id===sid*100+51,done=!hard&&won,value=done?'CLEARED':'NON_CLEAR';
      t.questBattle[id]={sectionId:sid,questBattleId:id,sectionIndex:1,questBattleType:hard?'HARD':'NORMAL'};
      s.userQuestBattleList.push({questBattleId:id,userId:'slot',cleared:done,clearCount:+done,maxDamage:0,rewardDone:false,
        createdAt:hard?hardTime:stamp,missionStatus1:value,missionStatus2:value,missionStatus3:value});
    }
  }
  s.userChapterList[2].cleared=!undoEarlier;
  s.userChapterList.push({chapterId:23,createdAt:later,cleared:false});
  section(102201,!undoEarlier,stamp);
  if(!undoEarlier)section(102301,false,later);
  return [p,c];
}
for(const prior of [true,false]){
  const [p,c]=splitPair(prior),expected=clone(p);
  for(const row of expected.state.userChapterList)row.userId='slot';
  const after=clone(p);assert.equal(profiles.repairEditorChapters(after,c),true);
  assert.deepEqual(after,expected);assert.equal(profiles.repairEditorChapters(after,c),false);
  const faults=[
    (s,r)=>r[102201].unlock.chapterIds=[],
    (s,r)=>r[102201].unlock.sectionIds=[102302],
    (s,r,m)=>m.tables.chapter[22].partNo=1,
    s=>s.userChapterList[3].createdAt='2026/12/01 01:01:01',
    s=>s.userChapterList[2].userId='other',s=>s.userChapterList.push({...s.userChapterList[3]}),
    s=>s.userChapterList.splice(2,1),s=>s.userChapterList.reverse(),
    s=>s.userSectionList.at(-1).userId='other',
    s=>s.userQuestBattleList.at(-1).createdAt='2026/12/01 01:01:01'
  ];
  if(prior)faults.push(s=>s.userChapterList[0].cleared=false,(s,r)=>r[101103].unlock.chapterIds=[],(s,r)=>r[102101].unlock.sectionIds=[]);
  else faults.push(s=>s.userQuestBattleList.at(-1).rewardDone=true,s=>s.userSectionList.at(-1).createdAt=later);
  for(const change of faults){
    const bad=clone(p),badMap=clone(c);
    change(bad.state,badMap.battle.sectionRules,badMap);
    const before=clone(bad);
    assert.equal(profiles.repairEditorChapters(bad,badMap),false,String(change));assert.deepEqual(bad,before);
  }
  console.log('Split edit, earlier chapter reset:',prior,'guards:',faults.length);
}

// In the old editor a cancelled single battle does not undo later wins
// in the same section. Require every original row, not just a victory count.
for(const older of [true,false]){
  const [p,c]=splitPair(false),s=p.state,m=c.tables,rules=c.battle.sectionRules;
  if(!older){
    s.userChapterList.at(-1).createdAt=stamp;
    s.userQuestBattleList.at(-1).createdAt=stamp;
  }
  const sample=s.userQuestBattleList.find(q=>q.questBattleId===1023011);
  for(const id of [1023012,1023013,1023014]){
    m.questBattle[id]={...m.questBattle[1023011],questBattleId:id,sectionIndex:id%10};
    rules[102301].requiredQuestIds.push(id);
    s.userQuestBattleList.push({...sample,questBattleId:id,cleared:true,clearCount:1,
      missionStatus1:'CLEARED',missionStatus2:'CLEARED',missionStatus3:'CLEARED'});
  }
  const bad=clone(p),laterWin=bad.state.userQuestBattleList.at(-2);
  Object.assign(laterWin,{...sample,questBattleId:laterWin.questBattleId});
  const old=clone(bad);
  assert.equal(profiles.repairEditorChapters(bad,c),false);
  assert.deepEqual(bad,old);
  const expected=clone(p);
  for(const row of expected.state.userChapterList)row.userId='slot';
  assert.equal(profiles.repairEditorChapters(p,c),true);assert.deepEqual(p,expected);
}
{
  const [p,c]=splitPair(true),s=p.state,m=c.tables;
  m.chapter[24]={...m.chapter[23],chapterId:24};
  m.section[102401]={...m.section[102301],sectionId:102401,genericId:24};
  c.battle.sectionRules[102301].unlock={chapterIds:[24],sectionIds:[102401]};
  s.userChapterList.push({userId:'slot',chapterId:24,cleared:false,createdAt:later});
  for(const change of [
    st=>st.userChapterList.at(-1).userId='other',st=>st.userChapterList.at(-1).cleared=true,
    st=>st.userChapterList.at(-1).createdAt=stamp,st=>st.userChapterList.at(-1).createdAt='2026/13/01 00:00:00',
    st=>st.userSectionList.push({userId:'slot',sectionId:102401,cleared:false})]){
    const bad=clone(p);change(bad.state);const old=clone(bad);
    assert.equal(profiles.repairEditorChapters(bad,c),false);assert.deepEqual(bad,old);
  }
  const expected=clone(p);
  for(const row of expected.state.userChapterList)row.userId='slot';
  assert.equal(profiles.repairEditorChapters(p,c),true);assert.deepEqual(p,expected);
}
console.log('Single cancelled battle and owned empty successor: matched and malformed controls OK');
