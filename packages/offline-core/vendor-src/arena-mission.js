/* SPDX-License-Identifier: GPL-3.0-only
 * Original 1006 stage/UI contract with explicitly local opponent/point rules.
 * The native engine owns combat; this module owns atomic event progression.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./battle'),require('./settlement'),require('./content-clock'),require('./arena-progress'),require('./native-display-aliases'));
  else root.MagiaOfflineArenaMission=factory(root.MagiaOfflineBattle,root.MagiaOfflineSettlement,root.MagiaOfflineContentClock,root.MagiaOfflineArenaProgress,root.MagiaNativeDisplayAliases);
}(this,function(battle,settlement,clock,bp,aliases){
 'use strict';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function nat(x){if(typeof x!=='number'||!isFinite(x)||Math.floor(x)!==x||x<0||x>9007199254740991)throw Error('invalid_arena_mission_number');return x;}
 function one(xs,k,id){var a=(xs||[]).filter(function(x){return x[k]===id;});if(a.length!==1)throw Error('arena_mission_missing_'+k);return a[0];}
 function enabled(c){return !!(c.arenaMission&&c.arenaMission.policy==='offline-arena-mission-1006-v1');}
 function cfg(c){if(!enabled(c))throw Error('arena_mission_not_ready');return c.arenaMission;}
 function master(c,k,id){var x=c.tables[k]&&c.tables[k][String(id)];if(!x)throw Error('arena_mission_missing_master_'+k+'_'+id);return x;}
 function event(p,c,now,close){var mirror=c.activityOverrideScope&&c.activityOverrideScope.mirrorSelectionId;if(mirror&&mirror!=='auto'&&mirror.indexOf('arena-mission:')!==0)throw Error('arena_mission_not_in_period');var e=cfg(c).event,at=clock.time(p,now);if(at<clock.parse(e.startAt)||at>clock.parse(close?e.closeAt:e.endAt))throw Error('arena_mission_not_in_period');return e;}
 function idOf(v){if(typeof v==='string'&&/^[1-9][0-9]*$/.test(v))v=Number(v);nat(v);return v;}
 function state(p){var m=p.arenaMission1006;if(m&&m.userId!==p.state.gameUser.userId)throw Error('foreign_arena_mission_state');return m||{userId:p.state.gameUser.userId,eventId:1006,eventPoint:0,consecutiveWins:0,stages:{},introGranted:false};}
 function row(p,c,id,now){var q=one(cfg(c).stages,'stageId',id),m=state(p),held=m.stages[String(id)]||{},e=cfg(c).event;
  return {userId:m.userId,eventId:1006,stageId:id,rewardDone:held.rewardDone===true,missionStatus1:held.missionStatus1||'NON_CLEAR',missionStatus2:held.missionStatus2||'NON_CLEAR',missionStatus3:held.missionStatus3||'NON_CLEAR',createdAt:p.state.gameUser.createdAt||clock.format(now),eventArenaMissionStage:clone(q),canPlay:(!q.openDate||clock.time(p,now)>=clock.parse(q.openDate))&&(!q.openConditionStageId||!!(m.stages[String(q.openConditionStageId)]||{}).rewardDone)&&clock.time(p,now)>=clock.parse(e.startAt)&&clock.time(p,now)<=clock.parse(e.endAt)};
 }
 function header(p){var m=state(p);return {userId:m.userId,eventId:1006,eventPoint:m.eventPoint,consecutiveWins:m.consecutiveWins,numberOfConsecutiveWins:m.consecutiveWins,localOnly:true};}
 function page(p,c,now){event(p,c,now,true);return {eventList:[clone(cfg(c).event)],userEventArenaMission:header(p),userEventArenaMissionStageList:cfg(c).stages.map(function(s){return row(p,c,s.stageId,now);}),cnOfflineSimulation:cfg(c).disclosure};}
 function prepare(saved,c,now){event(saved.profile,c,now,true);var p=clone(saved.profile),s=p.state,rows=s.userDeckList.filter(function(x){return x.deckType===22;});if(rows.length>1||(rows[0]&&rows[0].userId!==s.gameUser.userId))throw Error('foreign_arena_mission_deck');if(rows.length)return {profile:p,changed:false};var base=clone(one(s.userDeckList,'deckType',21));base.deckType=22;base.name='舞台对战';s.userDeckList.push(base);return {profile:p,changed:true};}
 function eligible(p,c,id,now){event(p,c,now,false);var r=row(p,c,id,now);if(!r.canPlay)throw Error('arena_mission_stage_locked');return r;}
 function hydrateItems(p,c,ids){return ids.map(function(id){var x=clone(one(p.state.userItemList,'itemId',id));x.item=clone(master(c,'item',id));return x;});}
 function credit(p,c,id,amount,now){master(c,'item',id);var s=p.state,rows=s.userItemList||(s.userItemList=[]),found=rows.filter(function(x){return x.itemId===id;});if(found.length>1||(found.length&&found[0].userId!==s.gameUser.userId))throw Error('foreign_arena_mission_item');var x=found[0];if(!x){x={userId:s.gameUser.userId,itemId:id,environmentId:'COMMON',quantity:0,total:0,createdAt:clock.format(now)};rows.push(x);}x.quantity=nat(nat(x.quantity)+amount);}
 function reward(p,c,code,now){var m=/^ITEM_(.+)_([1-9][0-9]*)$/.exec(code);if(!m)throw Error('unsupported_arena_mission_reward');credit(p,c,m[1],Number(m[2]),now);return m[1];}
 function register(saved,c,params,skip,now){if(!enabled(c))return null;var d=cfg(c),story=params.adventureId,list=d.stages.filter(function(s){return s.startStory===story||s.endStory===story;});if(story!==d.event.startStoryId&&!list.length)return null;
  var p=clone(saved.profile),m=state(p),isIntro=story===d.event.startStoryId;event(p,c,now,true);if(p.battleSession||p.scene0Session)throw Error('battle_in_progress');
  if(!isIntro){var q=list[0],r=row(p,c,q.stageId,now);if(q.endStory===story?!r.rewardDone:(!r.canPlay&&!r.rewardDone))throw Error('arena_mission_story_locked');}
  var rows=p.state.userQuestAdventureList||(p.state.userQuestAdventureList=[]),held=rows.filter(function(x){return x.adventureId===story;});if(held.length>1||(held[0]&&held[0].userId!==m.userId))throw Error('foreign_arena_mission_story');
  var changed=false,out=held[0],items=[];if(!out){out={userId:m.userId,adventureId:story,skipped:skip,createdAt:clock.format(now)};rows.push(out);changed=true;}else if(skip&&!out.skipped){out.skipped=true;changed=true;}
  if(isIntro&&!m.introGranted){Object.keys(d.event.parameterMap).forEach(function(k){var id=d.event.parameterMap[k];credit(p,c,id,1,now);items.push(id);});m.introGranted=true;changed=true;}
  p.arenaMission1006=m;var body={resultCode:'success',userQuestAdventureList:[clone(out)]};if(items.length)body.userItemList=hydrateItems(p,c,items);return {profile:p,changed:changed,body:body};
 }
 function team(s,c,record){var d=one(s.userDeckList,'deckType',22);if(d.userId!==s.gameUser.userId)throw Error('foreign_arena_mission_deck');var x=battle.makePlayers(s,c,d,{formationSheetIds:s.userFormationSheetList.map(function(r){return r.formationSheetId;}),normalParty:true,maxPlayers:5},record);if(!d.questEpisodeUserCardId)throw Error('arena_mission_no_leader');x.playerList.forEach(function(r){r.leader=record['userCardId'+r.pos]===d.questEpisodeUserCardId;r.ai=3;});return x;}
 function power(xs){return xs.reduce(function(n,x){return nat(n+x.hp+x.attack+x.defence);},0);}
 function template(c,id){return one(c.arena.opponents,'id',id);}
 function opponent(c,selection,now){var t=template(c,selection.templateId),uid='offline-am1006-'+t.id,d=clone(t.deck),cards=t.cards.map(function(x){x=clone(x);x.userId=uid;x.card=clone(master(c,'card',x.cardId));return x;});d.userId=uid;d.deckType=21;d.formationSheetId=t.formationSheetId;d.formationSheet=clone(master(c,'formationSheet',d.formationSheetId));return {userId:uid,type:selection.type,userName:'对手 '+(c.arena.opponents.indexOf(t)+1),userRank:t.rank,userRatingPoint:t.power,userDeck:d,userCardList:cards,leaderUserCard:clone(one(cards,'id',d.questEpisodeUserCardId)),userArenaBattle:{userId:uid,currentFreeRankClassType:'FREE_RANK_1',freeRankArenaPoint:0},userEventArenaMission:{userId:uid,eventId:1006,eventPoint:0},isNpc:true,localOnly:true,lastAccessDate:clock.format(now)};}
 // The original 2017 confirm template reads legacy placeN strings, while the
 // indexed formations use placeSkillIdN/placeSkillN. Project only match-response
 // copies; native inputs, formation masters, saved matches and receipts stay exact.
 function previewSheet(sheet){var out=clone(sheet);for(var pos=1;pos<=9;pos++){
  if(out['place'+pos]!==undefined||out['placeSkillId'+pos]===undefined)continue;
  var skill=out['placeSkill'+pos],effects=[];
  if(!skill||skill.id!==out['placeSkillId'+pos])throw Error('arena_mission_missing_preview_skill');
  Object.keys(skill).filter(function(k){return /^artId[1-9][0-9]*$/.test(k);}).sort(function(a,b){return Number(a.slice(5))-Number(b.slice(5));}).forEach(function(k){
   var art=skill['art'+k.slice(5)],kind=art&&{FORMATION_ATTACK_UP:'ATTACK',FORMATION_DEFENSE_UP:'DEFENSE'}[art.effectCode],level=art&&{100:1,150:2,200:3}[art.effectValue];
   // Legacy assets have only ATK/DEF I-III icons. Other modern effects (e.g.
   // auto-heal) remain intact in placeSkillN; never invent a legacy buff icon.
   if(kind&&level)effects.push(art.attributeId+'_'+kind+'_UP'+level);
  });
  out['place'+pos]=effects.length?effects.join(','):'ALL_NONE_0';
 }return out;}
 function matchingBody(p,c,now){var m=state(p).match,s=p.state,out={userId:s.gameUser.userId,eventId:1006,stageId:m.stageId,userRatingPoint:m.power,matchedAt:clock.format(m.createdAt),expiredAt:clock.format(m.expiresAt),arenaBattleType:'EVENT',enable:true,isNew:false};m.selections.forEach(function(x,i){var op=opponent(c,x,now);op.userDeck.formationSheet=previewSheet(op.userDeck.formationSheet);out['opponentUserId'+(i+1)]=op.userId;out['opponentUserType'+(i+1)]=x.type;out['opponentUserArenaBattleInfo'+(i+1)]=op;});return {resultCode:'success',userArenaMissionStageMatch:out,userStatusList:bp.statuses(s,c,now),currentTime:clock.format(now)};}
 function matching(saved,c,params,now,renew){var p=clone(saved.profile),id=idOf(params.stageId),m=state(p);eligible(p,c,id,now);if(p.battleSession||p.scene0Session)throw Error('battle_in_progress');if(!renew&&m.match&&m.match.stageId===id&&now>=m.match.createdAt&&now<m.match.expiresAt)return {profile:p,changed:false,body:matchingBody(p,c,now)};
  if(renew)p.state.userStatusList=bp.debit(p.state,c,now);var score=power(team(p.state,c,{}).playerList),pool=c.arena.opponents.slice().sort(function(a,b){return Math.abs(a.power-score)-Math.abs(b.power-score);}),rotation=m.match?m.match.rotation+1:0,picks=[];
  for(var i=0;i<Math.min(pool.length,3);i++){var t=pool[(rotation+i)%Math.min(pool.length,9)],ratio=t.power/score;picks.push({templateId:t.id,type:ratio>1.1?'HIGHER':ratio<0.9?'LOWER':'SAME'});}if(!picks.length)throw Error('arena_mission_no_opponents');m.match={stageId:id,power:score,rotation:rotation,createdAt:now,expiresAt:now+1800000,selections:picks};p.arenaMission1006=m;return {profile:p,changed:true,body:matchingBody(p,c,now)};
 }
 function combine(a,b,key){var out=clone(a||[]),map={};out.forEach(function(x){map[x[key]]=x;});(b||[]).forEach(function(x){if(map[x[key]]){var old=clone(map[x[key]]),fresh=clone(x);['name','description'].forEach(function(k){delete old[k];delete fresh[k];});if(settlement.requestKey(old)!==settlement.requestKey(fresh))throw Error('arena_mission_native_conflict_'+key);}else{out.push(clone(x));map[x[key]]=x;}});return out;}
 function publicRecord(q,c){q=clone(q);q.formationSheet=clone(master(c,'formationSheet',q.formationSheetId));return q;}
 function replayId(text){var s='',i,j,h;for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<text.length;j++){h^=text.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}s+=('00000000'+h.toString(16)).slice(-8);}return s.slice(0,8)+'-'+s.slice(8,12)+'-4'+s.slice(13,16)+'-8'+s.slice(17,20)+'-'+s.slice(20);}
 function start(saved,c,params,id,now){var p=clone(saved.profile),key=settlement.requestKey(params),a=p.battleSession;if(a){if(a.kind!=='ARENA_MISSION'||a.request!==key)throw Error('another_battle_in_progress');return {profile:p,changed:false,body:clone(a.startResponse)};}
  if(p.scene0Session)throw Error('battle_in_progress');Object.keys(params).forEach(function(k){if(['stageId','opponentUserId','hpUpItemNum','attackUpItemNum','defenseUpItemNum','timeStamp'].indexOf(k)<0)throw Error('unsupported_arena_mission_start_field');});
  var sid=idOf(params.stageId),stage=eligible(p,c,sid,now).eventArenaMissionStage,m=state(p),match=m.match,s=p.state;
  if(!match||match.stageId!==sid||now<match.createdAt||now>=match.expiresAt)throw Error('arena_mission_match_expired');
  var choices=match.selections.filter(function(x){return 'offline-am1006-'+x.templateId===params.opponentUserId;});if(choices.length!==1)throw Error('arena_mission_unknown_opponent');
  var buffs={hp:nat(params.hpUpItemNum),attack:nat(params.attackUpItemNum),defence:nat(params.defenseUpItemNum)},total=buffs.hp+buffs.attack+buffs.defence;if(total>3)throw Error('arena_mission_too_many_candies');
  var itemIds={hp:cfg(c).event.parameterMap.HPUP_ITEM_ID,attack:cfg(c).event.parameterMap.ATKUP_ITEM_ID,defence:cfg(c).event.parameterMap.DEFUP_ITEM_ID};Object.keys(buffs).forEach(function(k){if(buffs[k]){var x=one(s.userItemList,'itemId',itemIds[k]);if(x.userId!==s.gameUser.userId||nat(x.quantity)<buffs[k])throw Error('arena_mission_candy_insufficient');}});bp.debit(s,c,now);
  var d=one(s.userDeckList,'deckType',22),q=battle.emptyRecord(s,{},d,id,clock.format(now));q.battleType='ARENA_EVENT';q.replayId=replayId(id);q.dropRewardCodes='';var own=team(s,c,q),choice=choices[0],t=template(c,choice.templateId),op=opponent(c,choice,now),n=clone(c.arena.nativeFlags);n.battleType='ARENA_EVENT';n.scenario=clone(cfg(c).nativeScenario);n.scenario.sheetType=own.sheetType;n.scenario.formationPositionList=own.formationPositionList;n.scenario.missionList=[1,2,3].map(function(i){return {description:stage['missionMaster'+i].description,clear:false};});n.playerList=own.playerList;n.waveList=clone(t.native.waveList);n.userName=s.user.loginName;
  n.playerList.forEach(function(x){Object.keys(buffs).forEach(function(k){if(buffs[k]){var factor=[100,120,150,200][buffs[k]];x[k]=Math.floor(x[k]*factor/100);if(k==='hp'&&x.hpStart!==undefined)x.hpStart=x.hp;}});});
  n.waveList.forEach(function(w,wi){w.enemyList.forEach(function(x,ei){x.enemyKey=id+'-w'+wi+'-e'+ei;});});
  [['artList','artId'],['connectList','connectId'],['magiaList','magiaId'],['doppelList','doppelId'],['memoriaList','memoriaId'],['formationJsonObjectList','formationId']].forEach(function(spec){n[spec[0]]=combine(own[spec[0]],t.native[spec[0]],spec[1]);});
  var cards=own.playerList.map(function(x){return clone(master(c,'card',x.cardId));}),ar={userQuestBattleResultId:id,userId:s.gameUser.userId,arenaBattleType:'EVENT',arenaBattleStatus:'CREATED',arenaBattleOpponentType:choice.type,arenaDeckCardIds:cards.map(function(x){return x.cardId;}).join(','),arenaDeckCardList:cards,arenaDeckFormationId:d.formationSheetId,arenaDeckFormationSheet:clone(master(c,'formationSheet',d.formationSheetId)),oppCardIds:op.userCardList.map(function(x){return x.cardId;}).join(','),oppCardList:op.userCardList.map(function(x){return x.card;}),oppDeckFormationId:op.userDeck.formationSheetId,oppFormationSheet:op.userDeck.formationSheet,opponentUserId:op.userId,point:0,numberOfConsecutiveWins:m.consecutiveWins,replayId:q.replayId,createdAt:clock.format(now)};
  var er={userQuestBattleResultId:id,userId:s.gameUser.userId,eventId:1006,stageId:sid,usedAttackUpItem:buffs.attack,usedDefenseUpItem:buffs.defence,usedHpUpItem:buffs.hp,point:0,isReturningItem:false,createdAt:clock.format(now)},body={resultCode:'success',userQuestBattleResultList:[publicRecord(q,c)],userArenaBattleResultList:[ar],userEventArenaMissionBattleResultList:[er]};
  p.battleSession={formatVersion:1,kind:'ARENA_MISSION',id:id,request:key,phase:'CREATED',record:q,native:n,stageId:sid,stage:clone(stage),opponent:clone(op),buffs:buffs,itemIds:itemIds,arenaRecord:ar,eventRecord:er,startResponse:clone(body)};return {profile:p,changed:true,body:body};
 }
 function get(saved,c,params,now){var p=clone(saved.profile),a=p.battleSession;if(!a||a.kind!=='ARENA_MISSION'||a.id!==params.userQuestBattleResultId)throw Error('unknown_arena_mission_session');if(a.nativeResponse)return {profile:p,changed:false,body:clone(a.nativeResponse)};
  var s=p.state,items=[];s.userStatusList=bp.debit(s,c,now);Object.keys(a.buffs).forEach(function(k){if(a.buffs[k]){var id=a.itemIds[k],x=one(s.userItemList,'itemId',id);if(x.userId!==s.gameUser.userId||nat(x.quantity)<a.buffs[k])throw Error('arena_mission_candy_insufficient');x.quantity-=a.buffs[k];items.push(id);}});s.gameUser.userQuestBattleResultId=a.id;a.record.questBattleStatus='LOTTERY';var body=clone(a.native);body.webData={resultCode:'success',gameUser:clone(s.gameUser),userStatusList:clone(s.userStatusList),userQuestBattleResultList:[publicRecord(a.record,c)],userArenaBattleResultList:[clone(a.arenaRecord)],userEventArenaMissionBattleResultList:[clone(a.eventRecord)]};if(items.length)body.webData.userItemList=hydrateItems(p,c,items);if(c.battle.nativeDisplayAliases)body=aliases.applyNativeDisplayAliases(body,aliases.buildIndex(c.battle.nativeDisplayAliases));a.phase='LOTTERY';a.nativeResponse=clone(body);return {profile:p,changed:true,body:body};
 }
 function metric(r,k){if(r[k]===undefined)throw Error('missing_arena_mission_native_metric_'+k);return nat(r[k]);}
 function mission(code,r,a,summary,c){var m;
  if(code==='NOT_DEAD')return r.deadNum===0;if(code==='NOT_DAMAGE')return metric(r,'totalDamage')===0;if(code==='NOT_MAGIA')return metric(r,'magiaNum')===0&&metric(r,'doppelNum')===0;if(code==='NOT_DOPING')return a.buffs.hp+a.buffs.attack+a.buffs.defence===0;
  if((m=/^ACTION_(\d+)$/.exec(code)))return r.totalTurn<=Number(m[1]);if((m=/^ONLY_MEMBER_COUNT_(\d+)$/.exec(code)))return a.native.playerList.length<=Number(m[1]);if((m=/^MEMBER_CHARA_(\d+)$/.exec(code)))return a.native.playerList.some(function(x){return x.charId===Number(m[1]);});
  if((m=/^HP_(\d+)$/.exec(code))){var hp=metric(r,'rateHp');if(hp>100)throw Error('invalid_arena_mission_hp_rate');return hp>=Number(m[1]);}
  if((m=/^DAMAGE_(\d+)$/.exec(code)))return summary.maxDamage>=Number(m[1]);
  if((m=/^COMBO_(ACCELE|BLAST|CHARGE)_(\d+)$/.exec(code)))return metric(r,'combo'+m[1][0]+m[1].slice(1).toLowerCase()+'Num')>=Number(m[2]);
  if((m=/^COUNT_(CONNECT|MAGIA|SKILL|AVOID|COUNTER)_(\d+)$/.exec(code)))return metric(r,m[1].toLowerCase()+'Num')>=Number(m[2]);
  if((m=/^ABNORMAL_(BURN|CHARM|FOG|POISON)$/.exec(code)))return metric(r,'bad'+m[1][0]+m[1].slice(1).toLowerCase()+'Num')>0;
  if((m=/^END_(ACCELE|BLAST|CHARGE|MAGIA)$/.exec(code))){if(typeof r.finishType!=='string')throw Error('missing_arena_mission_finishType');return r.finishType===m[1];}
  if(code==='END_ATTRIBUTE_FIRE'){var card=one(a.native.playerList,'cardId',metric(r,'lastAttackCardId'));return master(c,'card',card.cardId).attributeId==='FIRE';}
  if((m=/^ONLY_DAMAGE_ATTRIBUTE_(LIGHT|TIMBER)$/.exec(code))){var total=0,own=0;['Fire','Water','Timber','Light','Dark','Void','Skill'].forEach(function(k){var x=metric(r,'totalDamageBy'+k);total+=x;if(k.toUpperCase()===m[1])own=x;});return own>0&&total===own;}
  throw Error('unsupported_arena_mission_condition_'+code);
 }
 function handlesResult(p,id){return !!(p.battleSession&&p.battleSession.kind==='ARENA_MISSION'&&p.battleSession.id===id)||(p.arenaMissionReceipts||[]).some(function(x){return x.id===id;});}
 function result(saved,c,params,now){var p=clone(saved.profile),key=settlement.requestKey(params),receipts=p.arenaMissionReceipts||[],held=receipts.filter(function(x){return x.id===params.userQuestBattleResultId;});if(held.length){if(held[0].requestKey!==key)throw Error('conflicting_arena_mission_result');return {profile:p,changed:false,body:clone(held[0].body)};}
  var a=p.battleSession;if(!a||a.kind!=='ARENA_MISSION'||a.id!==params.userQuestBattleResultId)throw Error('unknown_arena_mission_session');var summary=settlement.validateResult(a,params),s=p.state,m=state(p),old=m.stages[String(a.stageId)]||{},r=clone(old),won=params.result==='SUCCESSFUL',items=[],points=0;
  if(won){for(var i=1;i<=3;i++){var status='missionStatus'+i;if(mission(a.stage['mission'+i],params,a,summary,c)&&r[status]!=='CLEARED'){r[status]='CLEARED';items.push(reward(p,c,a.stage['mission'+i+'RewardCode'],now));}}if(!old.rewardDone){points=Math.min(cfg(c).pointRule.win,Math.max(0,a.stage.maxPoint-m.eventPoint));m.eventPoint=nat(m.eventPoint+points);if(m.eventPoint>=a.stage.needClearPoint){r.rewardDone=true;items.push(reward(p,c,a.stage.stageClearRewardCode,now));}}m.consecutiveWins=nat(m.consecutiveWins+1);}else m.consecutiveWins=0;
  m.stages[String(a.stageId)]=r;p.arenaMission1006=m;s.gameUser.eventArenaMissionPoint=m.eventPoint;s.gameUser.numberOfEventArenaMissionConsecutiveWins=m.consecutiveWins;delete s.gameUser.userQuestBattleResultId;
  var q=clone(a.record);q.questBattleStatus=params.result;q.turns=params.totalTurn;q.nativeClearTime=params.clearTime;q.completedAt=clock.format(now);q.enemyNum=summary.enemyNum;for(i=1;i<=3;i++)q['clearedMission'+i]=won&&r['missionStatus'+i]==='CLEARED';
  var ar=clone(a.arenaRecord);ar.arenaBattleStatus=won?'WIN':'LOSE';ar.point=points;ar.numberOfConsecutiveWins=m.consecutiveWins;var er=clone(a.eventRecord);er.point=points;s.userQuestBattleResultList=[q];s.userArenaBattleResultList=[clone(ar)];s.userStatusList=bp.statuses(s,c,now);
  var body={resultCode:'success',questLoop:false,totalDamage:summary.totalDamage,playerList:clone(params.playerList),gameUser:clone(s.gameUser),user:clone(s.user),userStatusList:clone(s.userStatusList),userQuestBattleResultList:[publicRecord(q,c)],userArenaBattleResultList:[ar],userEventArenaMissionBattleResultList:[er],userEventArenaMission:header(p),userEventArenaMissionStageList:cfg(c).stages.map(function(x){return row(p,c,x.stageId,now);}),userArenaBattle:bp.project(s,c,now),userProfile:clone(a.opponent)};
  if(items.length)body.userItemList=hydrateItems(p,c,items.filter(function(x,i,all){return all.indexOf(x)===i;}));p.arenaMissionLastResult=clone(body);receipts.push({id:a.id,requestKey:key,body:clone(body)});p.arenaMissionReceipts=receipts.slice(-8);delete p.battleSession;return {profile:p,changed:true,body:body};
 }
 // Read the just-finished match, never a playable stage or a new matching session.
 // An abandoned/cancelled preparation can leave a perfectly intact older result.
 function lastScreen(p,c,now){
  var spec=cfg(c),ev=spec.event,mirror=c.activityOverrideScope&&c.activityOverrideScope.mirrorSelectionId;
  if(ev.eventId!==1006||ev.cnOfflineArenaMission!==true)return null;
  // Only the exact event object projected by the supported mirror selector.
  if(mirror&&mirror!=='auto'&&(mirror!=='arena-mission:1006'||
     ev.cnOfflineForced!==true||c.activityOverrideScope.mirrorEvent!==ev))return null;
  var at=clock.time(p,now);if(at<clock.parse(ev.startAt))return null;
  var s=p.state,owner=s.gameUser.userId,m=p.arenaMission1006,receipts=p.arenaMissionReceipts,body=p.arenaMissionLastResult;
  function single(xs){return Array.isArray(xs)&&xs.length===1&&xs[0];}
  function valid(t){return t&&t.userId===owner;}
  function stage(b,id){
   var rows=b&&b.userEventArenaMissionStageList;
   return Array.isArray(rows)&&single(rows.filter(function(x){return x&&x.stageId===id&&x.eventId===1006&&valid(x);}));
  }
  function num(k){
   var match=typeof k==='string'&&/^offline-arena-mission-(.+)-([1-9][0-9]*)$/.exec(k);
   return match&&Number.isSafeInteger(+match[2])?match:null;
  }
  if(!owner||!valid(m)||m.eventId!==1006||p.battleSession||p.scene0Session||s.gameUser.userQuestBattleResultId||
     !body||!Array.isArray(receipts)||!receipts.length||receipts.length>8)return null;
  var last=receipts[receipts.length-1],id=last&&last.id,tail=num(id);
  function older(k){var n=num(k);return n&&n[1]===tail[1]&&+n[2]<+tail[2];}
  if(!tail||!last.body||receipts.filter(function(v){return v&&v.id===id;}).length!==1||
     (p.canceledMissionPreparationId&&!older(p.canceledMissionPreparationId))||
     (p.battleRecoveryAbandonments||[]).some(function(x){return x.recoveryKind==='ARENA_MISSION'&&!older(x.id);}))return null;
  var q=single(body.userQuestBattleResultList),a=single(body.userArenaBattleResultList),e=single(body.userEventArenaMissionBattleResultList),
      qs=single(s.userQuestBattleResultList),as=single(s.userArenaBattleResultList),head=body.userEventArenaMission,match=m.match;
  if(!valid(q)||!valid(a)||!valid(e)||!valid(qs)||!valid(as)||!valid(head)||!match||
     q.id!==id||qs.id!==id||a.userQuestBattleResultId!==id||as.userQuestBattleResultId!==id||e.userQuestBattleResultId!==id||
     q.battleType!=='ARENA_EVENT'||qs.battleType!==q.battleType||a.arenaBattleType!=='EVENT'||as.arenaBattleType!=='EVENT'||
     qs.questBattleStatus!==q.questBattleStatus||as.arenaBattleStatus!==a.arenaBattleStatus||as.opponentUserId!==a.opponentUserId||
     as.point!==a.point||e.point!==a.point||!Number.isSafeInteger(e.point)||e.point<0||e.eventId!==1006||head.eventId!==1006||
     head.eventPoint!==m.eventPoint||head.consecutiveWins!==m.consecutiveWins||match.stageId!==e.stageId||
     !Array.isArray(match.selections)||!single(match.selections.filter(function(x){return 'offline-am1006-'+x.templateId===a.opponentUserId;})))return null;
  var won=q.questBattleStatus==='SUCCESSFUL',request;
  if(won?a.arenaBattleStatus!=='WIN':q.questBattleStatus!=='FAILED'||a.arenaBattleStatus!=='LOSE'||e.point!==0)return null;
  try{request=JSON.parse(last.requestKey);}catch(bad){return null;}
  if(!request||request.result!==q.questBattleStatus||request.userQuestBattleResultId!==id)return null;
  var sid=e.stageId,newStage=stage(body,sid);
  if(!newStage||!single(spec.stages.filter(function(x){return x.stageId===sid;}))||
     JSON.stringify(last.body)!==JSON.stringify(body))return null;
  var held=row(p,c,sid,now),keys=['missionStatus1','missionStatus2','missionStatus3','rewardDone'];
  if(keys.some(function(k){return held[k]!==newStage[k];}))return null;
  var prev=receipts[receipts.length-2],oldStage,oldHead;
  if(prev){
   if(!older(prev.id)||!prev.body)return null;
   oldStage=stage(prev.body,sid);oldHead=prev.body.userEventArenaMission;
   if(!oldStage||!valid(oldHead)||oldHead.eventId!==1006||!Number.isSafeInteger(oldHead.eventPoint)||
      oldHead.eventPoint+e.point!==m.eventPoint||(won?oldHead.consecutiveWins+1:0)!==m.consecutiveWins)return null;
   keys.forEach(function(k){held[k]=oldStage[k];});
  }else{
   // A first-ever match has no preceding receipt. No partial historical inference.
   if(sid!==1||m.eventPoint!==e.point||m.consecutiveWins!==(won?1:0)||Object.keys(m.stages).length!==1)return null;
   oldHead=header(p);oldHead.eventPoint=oldHead.consecutiveWins=oldHead.numberOfConsecutiveWins=0;
   held.rewardDone=false;held.missionStatus1=held.missionStatus2=held.missionStatus3='NON_CLEAR';
  }
  return {eventList:[clone(ev)],cnOfflineMissionResult:{id:id,beforeStage:held,beforeHeader:clone(oldHead),
    route:at>clock.parse(ev.closeAt)?'home':at>clock.parse(ev.endAt)?'event':'stage'}};
 }
 return {enabled:enabled,prepare:prepare,lastScreen:lastScreen,page:page,register:register,matching:matching,start:start,get:get,result:result,handlesResult:handlesResult,mission:mission};
}));
