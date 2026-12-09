'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const file=process.env.TOWER1003_STORY_FILE||path.join(__dirname,'../data/tower1003-story-minimum.json');
const doc=JSON.parse(fs.readFileSync(file,'utf8')),event=doc.events.find(e=>e.event.eventId===1003),d=event.definitions[190100310];
test('1003 STORY10 preserves the mixed second-wave group, not a choice of one pattern',()=>{
  for(const p of [d,d.repeat]) {
    assert.deepEqual(p.native.waveList.map(w=>w.enemyList.length),[5,5]);
    assert.deepEqual(p.native.waveList[1].enemyList.map(n=>n.hp).sort((a,b)=>a-b),[5000,5000,5000,5000,5450]);
    for(const w of p.native.waveList){
      assert.equal(new Set(w.enemyList.map(n=>n.pos)).size,w.enemyList.length);
      for(const n of w.enemyList){assert.equal(n.hpStart,n.hp);assert.equal(n.charId,7003);assert.equal(n.miniCharId,700300);assert.ok(n.pos>=1&&n.pos<=9);}
    }
    assert.equal(p.rewardRules.enemyDrops.length,10);
    for(const r of p.rewardRules.enemyDrops)assert.deepEqual(r,[{weight:1000,reward:'ITEM_EVENT_TOWER_1003_EXCHANGE_1',box:'BOX_GOLD'}]);
  }
});
test('first/repeat native battle and existing story, helper, cost and supplements agree',()=>{
  assert.deepEqual(d.native,d.repeat.native);
  const q=event.quests.find(q=>q.questBattleId===190100310);
  assert.equal(q.endStory,'510031-10');assert.equal(q.needItemNum,30);assert.equal(q.riche,300);
  assert.equal(q.dropItem1.rewardCode2,'GIFT_403_1');
  assert.deepEqual(d.rewardRules.storySupplement,d.repeat.rewardRules.storySupplement);
  assert.equal(d.rewardRules.storySupplement.charId,7003);
  assert.equal(d.rewardRules.storySupplement.reward,'GIFT_403_1');
  assert.ok(event.fixedHelperReconstruction.helpers[0].questIds.includes(190100310));
});
