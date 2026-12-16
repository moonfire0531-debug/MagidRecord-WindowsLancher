/* Synthetic inputs only. No account or real save required. */
'use strict';
const assert=require('node:assert/strict');
const G=require('../src/growth');
const userId='slot',createdAt='2026/12/12 07:10:22';
const c={tables:{card:{},chara:{}}};
const p={kind:'new',provenance:{sourceKind:'JP_gameUser_create'},state:{
 gameUser:{userId},userTotalForces:{userId,totalForces:5103},userCharaList:[],userCardList:[],
 userCharaEnhancementCellList:[],userCharaAtbEnhancementCellList:[]
}};
function add(charaId,id,editor){
 const cardId=charaId*10+1;
 c.tables.chara[charaId]={defaultCardId:cardId};
 c.tables.card[cardId]={cardId,charaNo:charaId,miniCharaNo:charaId*100,rank:'RANK_1',growthType:'BALANCE',attack:878,defense:1157,hp:3068};
 p.state.userCharaList.push({userId,charaId,userCardId:id,emotionSkillList:[],createdAt,
   commandVisualType:'CHARA',commandVisualId:editor?charaId:charaId*100});
 p.state.userCardList.push({userId,id,cardId,displayCardId:cardId,level:1,experience:0,magiaLevel:1,
   attack:878,defense:1157,hp:3068,enabled:true,revision:0,createdAt});
}
add(1001,'starter',false);
add(2001,'01234567-0123-4123-a123-0123456789ab',true);
const gap=x=>G.editorForceGap(x,c);
assert.equal(gap(p),5103);
for(const mutate of [
 x=>x.kind='full-unlock', x=>x.battleSession={},x=>x.scene0Session={},
 x=>x.state.userTotalForces.totalForces+=73,x=>x.state.userTotalForces.totalForces+=5103,
 x=>x.state.userTotalForces.userId='other',x=>x.state.userCardList[1].userId='other',
 x=>x.state.userCardList[1].attack++,x=>x.state.userCharaList[1].commandVisualId=200100,
 x=>x.state.userCharaList[1].userCardId='starter',x=>x.state.userCharaList[0].addendAttack=5,
 x=>x.state.userCardList[0].enabled=false,x=>x.state.userCharaEnhancementCellList.push({})
]){
 const value=JSON.parse(JSON.stringify(p));mutate(value);
 const before=JSON.stringify(value);
 assert.equal(gap(value),0,String(mutate));assert.equal(JSON.stringify(value),before);
}
add(2002,'01234567-0123-4123-b123-0123456789ab',true);
assert.equal(gap(p),10206);
p.state.userTotalForces.totalForces+=gap(p);
assert.equal(gap(p),0);
console.log('editor force gaps, unknown bonuses, foreign rows and repeat: OK');
