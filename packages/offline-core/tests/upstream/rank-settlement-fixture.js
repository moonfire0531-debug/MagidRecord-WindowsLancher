/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
// Synthetic battle/profile only; rank thresholds are copied from the verified
// final157 input. No native battle, player save or network response is claimed.
const P=require('../src/profiles'),F=require('./fixtures');
const ranks=require('./fixtures/rank-table-final157.json').rows;
const copy=x=>JSON.parse(JSON.stringify(x)),now=Date.UTC(2026,10,10,9,34,0);
function fixture(level,exp,gained,missing){
 const c=F.catalog();c.tables.card[10011].charaNo=1001;c.battle={economy:{rankTable:copy(ranks)}};
 const q={questBattleId:9915801,sectionId:99158,questBattleType:'NORMAL',mission1:'NONE',mission2:'NONE',mission3:'NONE',autoRun:false};c.tables.questBattle[q.questBattleId]=q;
 const profile={formatVersion:1,kind:'new',state:copy(c.newAccount.state)},s=profile.state,id='host-only-battle-158';
 Object.assign(s.gameUser,{level,exp,totalExpForCurrentLevel:ranks[level].currentExp,totalExpForNextLevel:ranks[level].nextExp,userQuestBattleResultId:id});
 s.userStatusList=[{userId:s.gameUser.userId,statusId:'ACP',point:113},{userId:s.gameUser.userId,statusId:'MAX_ACP',point:ranks[level].maxAp}];
 s.userQuestBattleList=[{userId:s.gameUser.userId,questBattleId:q.questBattleId,cleared:true,clearCount:2,missionStatus1:'CLEARED',missionStatus2:'CLEARED',missionStatus3:'CLEARED',rewardDone:true,maxDamage:100}];
 // Local post-credit review: complete the synthetic page-projection shape.
 // Without these arrays a successful rank settlement reports an unrelated
 // undefined.map error in session.dispatch. No real profile is changed.
 s.userSectionList=[];s.userChapterList=[];
 const player={cardId:10011,charId:1001,pos:1,hp:3068,attack:878,defence:1157,blast:1000,charge:1000,mpup:1000,rateGainMpAtk:1000,rateGainMpDef:1000};
 const record={id,questBattleId:q.questBattleId,userId:s.gameUser.userId,level,battleType:'QUEST',questBattleStatus:'LOTTERY',formationSheetId:111,deckType:11,userCardId1:'synthetic-card',createdAt:'2026/11/10 09:33:00'};
 profile.battleSession={formatVersion:1,id,phase:'LOTTERY',quest:copy(q),record,native:{playerList:[player],waveList:[{enemyList:[{pos:1,hp:100,hpStart:100}]}]},rewardPlan:{formatVersion:1,exp:gained,riche:20,yell:0,cards:{'1':{exp:0,bondsBase:0,bondsTotal:0}},dropRewards:[],completedStories:[],rankTable:copy(ranks)}};
 if(missing)delete profile.battleSession.rewardPlan.rankTable[missing];
 const params={userQuestBattleResultId:id,result:'SUCCESSFUL',totalWave:1,totalTurn:1,continueNum:0,clearTime:1,killNum:1,deadNum:0,questLoop:true,waveList:[{totalDamage:100,mostDamage:100}],playerList:[Object.assign(copy(player),{hpRemain:3068,mpRemain:0})]};
 const b=F.bridge(),store=P.createStore(b);store.save('new',profile,0);store.select('new');return{catalog:c,profile,params,bridge:b,store};
}
module.exports={fixture,ranks,now,copy};
