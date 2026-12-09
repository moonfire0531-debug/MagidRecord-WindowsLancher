/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),a=require('node:assert/strict'),only=require('../src/story-only');
const ep5=require('../data/part2-ch12-ep5-original-native.json'),ep6=require('./fixtures/part2-ch12/mrtop-empty-native.json');
test('six mirror-witch battles retain their distinct original waves and triggered enemy skills',()=>{
 a.deepEqual(Object.keys(ep5.quests),Array.from({length:6},(_,i)=>String(1033051+i)));
 for(const [id,{native:n,enemySkills:s}] of Object.entries(ep5.quests)){
  a.equal(n.scenario.questType,'MAIN');a.equal(n.scenario.cost,0);a.equal(n.battleType,'NO_CONTINUE');a.equal(n.continuable,[true,true,true,true,true,true][Number(id)-1033051]);
  a.equal(n.waveList.length,1);let enemies=n.waveList[0].enemyList;a.equal(enemies.length,[3,5,5,4,5,5][Number(id)-1033051]);
  a.ok(!('webData'in n||'userName'in n||'playerList'in n));let arts=new Set(s.artList.map(v=>v.artId)),mem=new Set(s.memoriaList.map(v=>v.memoriaId)),mag=new Set(s.magiaList.map(v=>v.magiaId)),dop=new Set(s.doppelList.map(v=>v.doppelId));
  for(const e of enemies){a.ok(!('enemyKey'in e));for(const i of e.memoriaList||[])a.ok(mem.has(i));for(const g of e.hpRateGimmickList||[])for(const i of g.memoriaIdList||[])a.ok(mem.has(i));if(e.magiaId)a.ok(mag.has(e.magiaId));if(e.doppelId)a.ok(dop.has(e.doppelId))}
  for(const r of [...s.memoriaList,...s.magiaList,...s.doppelList])for(const i of r.artList||[])a.ok(arts.has(i));
 }
 let w=ep5.quests[1033056].native.waveList[0];a.equal(w.storyId,'103305-15_eP5wU');
 let g=w.enemyList.flatMap(e=>e.hpRateGimmickList||[]).sort((a,b)=>b.hpRate-a.hpRate);
 a.deepEqual(g.map(x=>x.hpRate),[100,70,40,10]);a.deepEqual(g.map(x=>x.storyId||null),[null,'103305-16_eP5wU','103305-17_eP5wU','103305-18_eP5wU']);
});
test('all seven epilogue quests deliver the captured empty body plus the live slot response',()=>{
 const c={tables:require('../data/part2-ch12-ep6-original.json')},uid='local-user',s='2026/11/26 00:00:00';a.equal(ep6.ids.length,7);
 for(const q of ep6.ids){let p={state:{gameUser:{userId:uid,level:30},userStatusList:[{userId:uid,statusId:'ACP',point:23}],userChapterList:[{userId:uid,chapterId:33}],userSectionList:[{userId:uid,sectionId:103305,cleared:true}],userQuestBattleList:[]}};p=only.episode6Access(p,c,s);
 for(const r of p.state.userQuestBattleList)r.cleared=r.questBattleId<q;
 const id='local-'+q,start=only.start({profile:p},c,{questBattleId:q,deckType:1},s,id,1000);const r=only.get({profile:start.profile},c,{userQuestBattleResultId:id},(k,rows)=>structuredClone(rows));const {webData,...staticBody}=r.body;
 a.deepEqual(staticBody,ep6.nativeStatic);a.deepEqual(Object.keys(webData).sort(),ep6.webDataKeys);const row=webData.userQuestBattleResultList[0];a.equal(row.id,id);a.equal(row.userId,uid);a.equal(row.questBattleId,q);a.equal(row.usedAp,0);a.equal(webData.userStatusList[0].point,23);
 }
});
