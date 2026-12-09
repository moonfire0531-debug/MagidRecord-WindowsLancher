/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const O=require('../src/gacha-odds');let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name);}
const entry=(type,id,rarity,probability)=>({gachaResult:{type,[type==='CARD'?'cardId':'pieceId']:id,rarity,isNew:true},probability});
const normal={displayName:'normal',lotteryMap:{CARD_4:10,CARD_2:490,PIECE_2:500},
 cardProbabilityList:[entry('CARD',10014,'RANK_4','1.00000'),entry('CARD',10022,'RANK_2','24.50000'),entry('CARD',10032,'RANK_2','24.50000')],
 pieceProbabilityList:[entry('PIECE',1001,'RANK_2','50.00000')]};
const top={displayName:'top',lotteryMap:{CARD_4:1},cardProbabilityList:[entry('CARD',10014,'RANK_4','100.00000')],pieceProbabilityList:[]};
function rng(values){let i=0;return ()=>values[i++%values.length];}
test('strict exact-decimal parsing and guards',()=>{
 assert.equal(O.weight('0.01666'),16660000);assert.equal(O.weight('1'),1000000000);assert.equal(O.weight('0.000000001'),1);
 for(const s of ['-1','NaN','Infinity','1e2','01','1.1234567890',' 1','1.',1,null,'999999999999999999999'])assert.throws(()=>O.weight(s));
});
test('two-stage boundaries and canonical order',()=>{
 const c=O.compile(normal);assert.equal(c.groups.length,3);
 assert.equal(O.sample(c,rng([0,0])).cardId,10022);
 assert.equal(O.sample(c,rng([0,.5])).cardId,10032);
 assert.equal(O.sample(c,rng([.49,0])).cardId,10014);
 assert.equal(O.sample(c,rng([.5,0])).pieceId,1001);
 assert.equal(O.sample(c,rng([1-Number.EPSILON,1-Number.EPSILON])).pieceId,1001);
 const r=structuredClone(normal);r.cardProbabilityList.reverse();assert.deepEqual(O.compile(r),c);
});
test('no observed isNew replay or input mutation',()=>{
 const before=JSON.stringify(normal),c=O.compile(normal),a=O.sample(c,()=>0);assert.equal('isNew' in a,false);
 a.cardId=7;assert.equal(O.sample(c,()=>0).cardId,10022);assert.equal(JSON.stringify(normal),before);
});
test('invalid tables are rejected rather than silently dropping rewards',()=>{
 for(const edit of [t=>delete t.cardProbabilityList,t=>t.cardProbabilityList.push(t.cardProbabilityList[0]),
  t=>delete t.lotteryMap.CARD_4,t=>t.lotteryMap.CARD_5=3,t=>t.lotteryMap.PIECE_2=-1,
  t=>t.cardProbabilityList[0].gachaResult.type='ITEM',t=>t.cardProbabilityList[0].probability='0',
  t=>t.cardProbabilityList[0].gachaResult.cardId='10014',t=>t.pieceProbabilityList.push(t.cardProbabilityList[0])]){
  const t=structuredClone(normal);edit(t);assert.throws(()=>O.compile(t));
 }
 for(const v of [-1,1,NaN,Infinity,'0',null])assert.throws(()=>O.sample(O.compile(normal),()=>v));
});
const rules={policy:'explicit-slot-guarantees-v1',singleTable:'normal',pityTable:'top',pityAt:100,tenSlots:Array(10).fill('normal')};
test('pity crossing and reset within ten draws, without mutating saved counters',()=>{
 const state={sinceTop:98},before=JSON.stringify(state),r=O.batch({normal,top},rules,state,10,()=>.99);
 assert.equal(r.results.length,10);assert.deepEqual(r.tablesUsed,['normal','top',...Array(8).fill('normal')]);
 assert.equal(r.sinceTop,8);assert.equal(JSON.stringify(state),before);
 const hit=O.batch({normal,top},rules,{sinceTop:0},1,rng([.49,0]));assert.equal(hit.sinceTop,0);
});
test('explicit slot policies and pity override are separate from undocumented game rules',()=>{
 const rule={...rules,tenSlots:['top',...Array(9).fill('normal')]};
 const r=O.batch({normal,top},rule,{sinceTop:0},10,()=>.9);assert.equal(r.results[0].rarity,'RANK_4');assert.equal(r.sinceTop,9);
 assert.throws(()=>O.batch({normal,top},{...rule,pityTable:'normal'},{sinceTop:0},10,()=>0));
 for(const count of [0,2,11,'10'])assert.throws(()=>O.batch({normal,top},rule,{sinceTop:0},count,()=>0));
 for(const sinceTop of [-1,100,NaN])assert.throws(()=>O.batch({normal,top},rule,{sinceTop},1,()=>0));
 assert.throws(()=>O.batch({normal,top},{...rule,policy:'assumed'},{sinceTop:0},1,()=>0));
});
test('rarity interval sweep matches declared map exactly',()=>{
 const c=O.compile(normal),counts={};for(let i=0;i<1000;i++){
  const r=O.sample(c,rng([(i+.5)/1000,.2])),k=r.type+'_'+r.rarity.slice(-1);counts[k]=(counts[k]||0)+1;
 }assert.deepEqual(counts,{CARD_2:490,CARD_4:10,PIECE_2:500});
});
test('unusual own table keys do not alter the compiled table map prototype',()=>{
 const tables=JSON.parse('{"__proto__":null,"top":null}');tables.__proto__=normal;tables.top=top;
 const rule={...rules,singleTable:'__proto__',tenSlots:Array(10).fill('__proto__')};
 assert.equal(O.batch(tables,rule,{sinceTop:0},1,()=>.9).results[0].pieceId,1001);
 assert.throws(()=>O.batch(null,rule,{sinceTop:0},1,()=>0));
});
test('UMD browser engine matches CommonJS',()=>{
 const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/gacha-odds.js'),'utf8'),ctx);
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.MagiaOfflineGachaOdds.compile(normal))),O.compile(normal));
});
if(process.argv[2])test('all archived tables compile and every positive reward is reachable',()=>{
 const input=JSON.parse(fs.readFileSync(process.argv[2])),before=JSON.stringify(input);let tables=0,rewards=0;
 for(const pool of Object.values(input.pools))for(const t of pool.gachaProbabilityList){
  const c=O.compile(t);tables++;let groupBefore=0;
  for(const g of c.groups){let itemBefore=0;for(const item of g.items){
   const r=O.sample(c,rng([(groupBefore+g.weight/2)/c.total,(itemBefore+item.weight/2)/g.total]));
   assert.equal(r.type+':'+(r.cardId||r.pieceId),item.key);assert.equal('isNew' in r,false);rewards++;itemBefore+=item.weight;
  }groupBefore+=g.weight;}
 }
 assert.equal(JSON.stringify(input),before);console.log('ARCHIVE_REACHABILITY '+JSON.stringify({tables,rewards,indexedResponses:input.indexedResponses}));
});
console.log('GACHA_ODDS_TESTS '+passed+' PASS; pure lottery only, not inventory or Android acceptance');
