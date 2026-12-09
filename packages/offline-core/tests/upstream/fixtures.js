// Synthetic data only; no player export or captured master dataset is committed.
'use strict';
const P = require('../src/profiles');
function catalog() {
 const card={cardId:10011,rank:'RANK_1',attributeId:'LIGHT',growthType:'BALANCE',attack:878,defense:1157,hp:3068};
  // Current activity defaults need indexed choices even in a reduced catalog.
  // These exact metadata fields come from the frozen C1-C6 catalog; entry gates
  // still run, and no arena/group gameplay routes are enabled by this projection.
  const activity=JSON.parse(JSON.stringify(require('./fixture-activity-defaults.json')));
  return {complete:false,arena:activity.arena,groupBattle:activity.groupBattle,tables:{card:{10011:card},chara:{1001:{id:1001,defaultCardId:10011,defaultCard:card}},
  formationSheet:{111:{id:111,name:'Synthetic formation'}},item:{
   COMPOSE_ITEM_LIGHT:{itemCode:'COMPOSE_ITEM_LIGHT',itemType:'COMPOSE'},
   COMPOSE_ITEM_ALL_PP:{itemCode:'COMPOSE_ITEM_ALL_PP',itemType:'COMPOSE'}},
  gift:{},piece:{},chapter:{},section:{},questBattle:{},live2d:{}},
  newAccount:{formatVersion:1,kind:'new',rules:{composeBonus:'normal'},
   provenance:{sourceKind:'JP_gameUser_create',starterCharaId:1001,playable:false},state:{
    user:{id:'synthetic-device',loginName:'Synthetic',tutorialId:'TU010',createdAt:'__LOCAL_TIME_0__'},
    gameUser:{userId:'synthetic-owner',leaderId:'synthetic-card',riche:100000,level:1,exp:0,progressTag:0,
     startdashCampaignExpiredAt:'__LOCAL_TIME_604800__'},
    userCardList:[{id:'synthetic-card',userId:'synthetic-owner',cardId:10011,level:1,experience:0,
     magiaLevel:1,revision:0,enabled:true,attack:878,defense:1157,hp:3068}],
    userCharaList:[{charaId:1001,userId:'synthetic-owner',userCardId:'synthetic-card',bondsTotalPt:0}],
    userFormationSheetList:[{userId:'synthetic-owner',formationSheetId:111}],
    userDeckList:[{deckType:11,userId:'synthetic-owner',formationSheetId:111,userCardId1:'synthetic-card',questPositionId1:5}],
    userItemList:[],userGiftList:[],userPieceList:[],userStatusList:[],userQuestBattleList:[],
    userTotalForces:{userId:'synthetic-owner',totalForces:5103}
   }}};
}
function bridge() {
 const data={deck:'{"production":"retained"}'};let failure='';
 return {data,fail(ns){failure=ns;},get(ns){return data[ns]??null;},list(){return JSON.stringify(Object.keys(data));},
  set(ns,value){if(ns===failure)return false;data[ns]=value;return true;}};
}
function setup() {
 const c=catalog(),b=bridge(),store=P.createStore(b),profile=P.createNew(c,1001,Date.UTC(2026,9,11));
 store.save('new',profile,0);store.select('new');return {catalog:c,bridge:b,store,profile};
}
module.exports={catalog,bridge,setup};
