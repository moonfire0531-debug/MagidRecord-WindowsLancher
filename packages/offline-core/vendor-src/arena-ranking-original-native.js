/* SPDX-License-Identifier: GPL-3.0-only
 * Original ranking opponent/native assembly. Shared owned-party validation is
 * reused without calling FREE_RANK start/get or charging its BP currency.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./battle'),require('./settlement'));
 else root.MagiaOfflineOriginalRankingNative=factory(root.MagiaOfflineBattle,root.MagiaOfflineSettlement);
}(this,function(battle,settlement){
 'use strict';
 function clone(x){return JSON.parse(JSON.stringify(x));}
 function one(rows,k,id){var a=(rows||[]).filter(function(x){return x[k]===id;});if(a.length!==1)throw Error('ranking_native_missing_'+k);return a[0];}
 function master(t,k,id){var x=t[k]&&t[k][String(id)];if(!x)throw Error('ranking_native_missing_master_'+k+'_'+id);return clone(x);}
 function combine(a,b,key){
  var out=clone(a),map={};out.forEach(function(x){map[x[key]]=x;});
  b.forEach(function(x){var old=map[x[key]];if(old){var left=clone(old),right=clone(x);['name','description'].forEach(function(k){delete left[k];delete right[k];});if(settlement.requestKey(left)!==settlement.requestKey(right))throw Error('ranking_native_definition_conflict_'+key+'_'+x[key]);}
   else{map[x[key]]=x;out.push(clone(x));}});return out;
 }
 function opponent(tables,t,when){
  var uid='offline-'+t.id,d=clone(t.deck);d.userId=uid;d.deckType=21;d.name='镜界排名队伍';d.formationSheet=master(tables,'formationSheet',t.formationSheetId);
  var cards=t.cards.map(function(x){var r=clone(x);r.userId=uid;r.createdAt=when;r.card=master(tables,'card',r.cardId);return r;});
  var leader=one(cards,'id',d.questEpisodeUserCardId),ar=clone(t.sourceArenaRankingFields||{});ar.userId=uid;
  return {userId:uid,type:t.sourceOpponentType,userName:'对手',userRank:t.rank,leaderUserCard:clone(leader),userArenaBattle:ar,userDeck:d,userCardList:cards,
   userCharaList:cards.map(function(x){var id=x.card.charaNo;return {userId:uid,charaId:id,userCardId:x.id,chara:master(tables,'chara',id)};}),
   arenaBattleOpponentTeamType:t.arenaBattleOpponentTeamType,userRatingPoint:t.sourceRatingPoint,visibleRankingClassType:true,isNpc:true,
   gameUser:{userId:uid,level:t.rank,leaderId:leader.id},lastAccessDate:when};
 }
 function build(state,catalog,tables,t,id,when){
  var s=state,d=one(s.userDeckList,'deckType',21);if(d.userId!==s.gameUser.userId)throw Error('foreign_ranking_deck');
  if(!d.questEpisodeUserCardId)throw Error('ranking_leader_not_selected');
  var record=battle.emptyRecord(s,{},d,id,when);record.battleType='ARENA';record.dropRewardCodes='';
  var party=battle.makePlayers(s,catalog,d,{formationSheetIds:(s.userFormationSheetList||[]).map(function(x){return x.formationSheetId;}),normalParty:true,maxPlayers:5},record);
  party.playerList.forEach(function(p){p.leader=record['userCardId'+p.pos]===d.questEpisodeUserCardId;p.ai=3;});
  if(party.playerList.filter(function(p){return p.leader;}).length!==1)throw Error('ranking_leader_not_in_party');
  var op=opponent(tables,t,when),native=clone(t.nativeFlags);native.scenario=clone(t.scenario);native.scenario.sheetType=party.sheetType;native.scenario.formationPositionList=party.formationPositionList;
  native.playerList=party.playerList;native.waveList=clone(t.native.waveList);native.userName=s.user.loginName;
  native.waveList.forEach(function(w,wi){w.enemyList.forEach(function(e,ei){e.enemyKey=id+'-w'+wi+'-e'+ei;});});
  [['artList','artId'],['connectList','connectId'],['magiaList','magiaId'],['doppelList','doppelId'],['memoriaList','memoriaId'],['formationJsonObjectList','formationId']].forEach(function(k){native[k[0]]=combine(party[k[0]],t.native[k[0]],k[1]);});
  var own=party.playerList.map(function(p){return p.cardId;}),enemy=op.userCardList.map(function(c){return c.cardId;});
  var ar={userQuestBattleResultId:id,userId:s.gameUser.userId,arenaDeckCardIds:own.join(','),arenaDeckFormationId:d.formationSheetId,arenaDeckFormationSheet:master(catalog.tables,'formationSheet',d.formationSheetId),arenaDeckCardList:own.map(function(i){return master(catalog.tables,'card',i);}),oppCardIds:enemy.join(','),oppDeckFormationId:t.formationSheetId,oppFormationSheet:clone(op.userDeck.formationSheet),oppCardList:enemy.map(function(i){return master(tables,'card',i);}),opponentUserId:op.userId,arenaBattleType:'RANKING',arenaBattleStatus:'CREATED',arenaBattleOpponentType:t.sourceOpponentType,arenaBattleOpponentTeamType:t.arenaBattleOpponentTeamType,numberOfConsecutiveWins:0,point:0,createdAt:when};
  return {record:record,native:native,arenaRecord:ar,opponentProfile:op};
 }
 function rating(state,catalog,when){
  var d=one(state.userDeckList,'deckType',21);if(d.userId!==state.gameUser.userId)throw Error('foreign_ranking_deck');
  if(!d.questEpisodeUserCardId)throw Error('ranking_leader_not_selected');
  var record=battle.emptyRecord(state,{},d,'ranking-rating',when),party=battle.makePlayers(state,catalog,d,{formationSheetIds:(state.userFormationSheetList||[]).map(function(x){return x.formationSheetId;}),normalParty:true,maxPlayers:5},record);
  if(party.playerList.filter(function(p){return record['userCardId'+p.pos]===d.questEpisodeUserCardId;}).length!==1)throw Error('ranking_leader_not_in_party');
  return party.playerList.reduce(function(n,p){return n+p.hp+p.attack+p.defence;},0);
 }
 return {build:build,opponent:opponent,rating:rating};
}));
