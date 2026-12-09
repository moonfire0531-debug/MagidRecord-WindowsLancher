/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),A=require('node:assert/strict'),e=require('../data/tower1003-story-minimum.json').events[0];
const ids=[190100303,190100307,190100308,190100309,190100310],gifts={190100303:303,190100307:402,190100308:402,190100309:403,190100310:403};
test('five source-bound CC300 story previews and first/repeat policies',()=>{
 for(const id of ids){const q=e.quests.find(q=>q.questBattleId===id),d=e.definitions[id];A.equal(q.dropItem1.rewardCode3,'RICHE_300');
  for(const v of [d,d.repeat]){const n=v.native.waveList[0].enemyList[1];A.deepEqual(v.rewardRules.storyCurrencySupplement,{policy:'local-tower1003-story-cc300-v1',eventId:1003,questBattleId:id,calendarKey:'timeline-353',waveIndex:0,charId:n.charId,miniCharId:n.miniCharId,reward:'RICHE_300',box:'BOX_BRONZE',weight:100,totalWeight:1000,enemyIndices:id===190100303?[1,2]:[1]});}
 }
});
test('CC remains scoped to exact five guide rows, not every story or challenge',()=>{
 A.deepEqual(Object.entries(e.definitions).filter(([,d])=>d.rewardRules.storyCurrencySupplement).map(([id])=>+id).sort((a,b)=>a-b),ids);
 for(const q of e.quests.filter(q=>!ids.includes(q.questBattleId)))A.equal(q.dropItem1.rewardCode3,undefined);
 const c=require('../data/tower1003-challenges.json');for(const d of Object.values(c.definitions))for(const v of [d,d.repeat])A.equal(v.rewardRules.storyCurrencySupplement,undefined);
});
test('material first carrier is distinct from one or two CC carriers',()=>{
 for(const id of ids){const q=e.quests.find(q=>q.questBattleId===id),d=e.definitions[id];A.equal(q.dropItem1.rewardCode2,'GIFT_'+gifts[id]+'_1');
  for(const v of [d,d.repeat]){A.equal(v.rewardRules.storySupplement.enemyIndex,0);A.equal(v.rewardRules.storySupplement.weight,200);const n=v.native.waveList[0].enemyList[1];A.equal(n.pos,2);A.ok(!n.posBody);A.equal(n.hp,n.hpStart);A.ok(n.hp>0);}
 }
});
test('all independent diary choices remain guaranteed and enemy-count aligned',()=>{
 for(const id of ids)for(const v of [e.definitions[id],e.definitions[id].repeat]){A.equal(v.rewardRules.enemyDrops.length,v.native.waveList.reduce((n,w)=>n+w.enemyList.length,0));for(const p of v.rewardRules.enemyDrops)A.deepEqual(p,[{weight:1000,reward:'ITEM_EVENT_TOWER_1003_EXCHANGE_1',box:'BOX_GOLD'}]);}
});
test('newCC is not a first-clear or mission award and applies to both phases',()=>{
 for(const id of ids){const q=e.quests.find(q=>q.questBattleId===id),d=e.definitions[id];A.equal(q.firstClearRewardCodes,undefined);A.equal(q.firstClearRewardCode,undefined);A.equal(q.missionRewardCode,undefined);A.deepEqual(d.rewardRules.storyCurrencySupplement,d.repeat.rewardRules.storyCurrencySupplement);}
});

test('S3 observed doubleCC is representable with two existing physical boxes',()=>{
 for(const v of [e.definitions[190100303],e.definitions[190100303].repeat]){const r=v.rewardRules.storyCurrencySupplement;A.deepEqual(r.enemyIndices,[1,2]);const n=v.native.waveList[0].enemyList[2];A.equal(n.pos,3);A.ok(!n.posBody);A.equal(n.charId,r.charId);A.equal(n.hp,n.hpStart);A.ok(n.hp>0);}
 for(const id of ids.filter(id=>id!==190100303))A.deepEqual(e.definitions[id].rewardRules.storyCurrencySupplement.enemyIndices,[1]);
});
