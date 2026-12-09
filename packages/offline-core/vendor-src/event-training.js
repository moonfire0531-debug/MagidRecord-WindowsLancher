/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflineEventTraining=factory();
}(this,function(){
 'use strict';
 function copy(x){if(x&&x.formatVersion===1&&x.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(x);return JSON.parse(JSON.stringify(x));}
 function check(x,e){if(!x)throw Error('training_'+e);}
 function entries(c){return c.eventTraining&&c.eventTraining.events||{};}
 function forQuest(c,qid){var ids=Object.keys(entries(c));for(var i=0;i<ids.length;i++){var e=entries(c)[ids[i]];if(e.questIds.indexOf(Number(qid))>=0)return e;}return null;}
 function active(c,time){var forced=c.activityOverrideScope&&c.activityOverrideScope.trainingEventId,rows=Object.keys(entries(c)).map(function(id){return entries(c)[id];}).filter(function(e){return forced?e.event.eventId===forced:time>=e.event.startAt&&time<=e.event.endAt;});check(rows.length<=1,'ambiguous_period');return rows[0]||null;}
 function progress(p,e){var root=p.trainingProgress;if(root)check(root.formatVersion===1&&root.events&&typeof root.events==='object','progress_format');return root&&root.events[e.calendarKey]||null;}
 function ensure(p,e){if(!p.trainingProgress)p.trainingProgress={formatVersion:1,events:{}};var r=progress(p,e);if(!r){r={eventId:e.event.eventId,calendarKey:e.calendarKey,selectedCharaIds:[],locked:false,clearedQuestIds:[]};p.trainingProgress.events[e.calendarKey]=r;}check(r.eventId===e.event.eventId&&r.calendarKey===e.calendarKey&&Array.isArray(r.selectedCharaIds)&&Array.isArray(r.clearedQuestIds),'progress_identity');return r;}
 function migrate(p,e){
  if(progress(p,e))return;
  var s=p.state,g=s.gameUser;if(g.eventTrainingId!==e.event.eventId||typeof g.trainingSelectedCharaNos!=='string')return;
  var ids=g.trainingSelectedCharaNos.split(',').map(Number),fixed=Object.keys(e.config.charaIdDefaultCardIdMap||{}).map(Number),seen={};
  if(ids.length!==e.config.charaCount||!ids.every(function(id){if(!(id>0&&Math.floor(id)===id)||seen[id])return false;seen[id]=true;return fixed.indexOf(id)>=0||s.userCharaList.some(function(r){return r.charaId===id&&r.userId===g.userId;});})||!fixed.every(function(id){return seen[id];}))return;
  var r=ensure(p,e);r.selectedCharaIds=ids;r.clearedQuestIds=(s.userQuestBattleList||[]).filter(function(q){return q.userId===g.userId&&q.cleared&&e.questIds.indexOf(q.questBattleId)>=0;}).map(function(q){return q.questBattleId;});r.locked=r.clearedQuestIds.length>0;r.migration={policy:'same-event-owned-selection-v1',legacyEventId:g.eventTrainingId};
 }
 // A large historical save contains thousands of unrelated quest rows.
 // Index just this event for this projection, never keep a cache on a save.
 function eventRows(list,ids,key){
  if(!Array.isArray(list)||list.length<512||ids.length<4)return null;
  var map=Object.create(null),i,n,r,rows,lo=Infinity,hi=-Infinity;
  for(i=0;i<ids.length;i++){
   n=ids[i];if(typeof n!=='number'||n!==n)return null;
   if(n<lo)lo=n;if(n>hi)hi=n;map[n]=[];
  }
  for(i=0;i<list.length;i++){
   r=list[i];if(r==null){if(i in list)return null;continue;}
   n=r[key];if(typeof n!=='number'||n<lo||n>hi)continue;
   rows=map[n];if(rows&&rows.length<2)rows.push(r);
  }
  return map;
 }
 function project(p,c,time,owned){if(!c.eventTraining)return p;var out=owned?p:copy(p),e=active(c,time);if(!e)return out;migrate(out,e);var s=out.state,uid=s.gameUser.userId,row=progress(out,e);
  if(row&&row.selectedCharaIds.length){s.gameUser.eventTrainingId=e.event.eventId;s.gameUser.trainingSelectedCharaNos=row.selectedCharaIds.join(',');}else{delete s.gameUser.eventTrainingId;delete s.gameUser.trainingSelectedCharaNos;}
  var index=eventRows(s.userSectionList,e.sectionIds,'sectionId');
  e.sectionIds.forEach(function(id){var list=s.userSectionList||(s.userSectionList=[]),rows=index?index[id]:list.filter(function(x){return x.sectionId===id;});check(rows.length<=1,'duplicate_section');if(rows.length){check(rows[0].userId===uid,'foreign_section');rows[0].canPlay=true;}else{list.push({userId:uid,sectionId:id,canPlay:true,cleared:false,createdAt:e.event.startAt});if(index)rows.push(list[list.length-1]);}});
  index=eventRows(s.userQuestBattleList,e.questIds,'questBattleId');
  e.questIds.forEach(function(id){var list=s.userQuestBattleList||(s.userQuestBattleList=[]),rows=index?index[id]:list.filter(function(x){return x.questBattleId===id;});check(rows.length<=1,'duplicate_quest');if(rows.length)check(rows[0].userId===uid,'foreign_quest');else{list.push({userId:uid,questBattleId:id,cleared:false,clearCount:0,rewardDone:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR',createdAt:e.event.startAt});if(index)rows.push(list[list.length-1]);}});return out;
 }
 function userEvent(p,e){var r=progress(p,e);return {eventId:e.event.eventId,isReselect:!(r&&r.locked)};}
 // Ordinary EXTRA only. Per-quest JP master order (event + EXTRA section +
 // index + AP/difficulty match); quantities, odds, and enemy ownership are not
 // inferred from this list. A future native preview always takes precedence.
 var extraPreviewOrder={
  1026:{
   5026041:["RICHE","ITEM_EVENT_TRAINING_1026","GIFT_303"],
   5026042:["RICHE","ITEM_EVENT_TRAINING_1026","GIFT_407","GIFT_507"],
   5026043:["RICHE","ITEM_EVENT_TRAINING_1026","GIFT_305","GIFT_554"],
   5026044:["RICHE","ITEM_EVENT_TRAINING_1026","GIFT_303"],
   5026045:["RICHE","ITEM_EVENT_TRAINING_1026","GIFT_407","GIFT_507"],
   5026046:["RICHE","ITEM_EVENT_TRAINING_1026","GIFT_305","GIFT_554"]
  },
  1029:{
   5029041:["RICHE","ITEM_EVENT_TRAINING_1029","GIFT_303","GIFT_552"],
   5029042:["RICHE","ITEM_EVENT_TRAINING_1029","GIFT_401","GIFT_501"],
   5029043:["RICHE","ITEM_EVENT_TRAINING_1029","GIFT_402","GIFT_502"],
   5029044:["RICHE","ITEM_EVENT_TRAINING_1029","GIFT_303","GIFT_552"],
   5029045:["RICHE","ITEM_EVENT_TRAINING_1029","GIFT_401","GIFT_501"],
   5029046:["RICHE","ITEM_EVENT_TRAINING_1029","GIFT_402","GIFT_502"]
  },
  1031:{
   5031042:["RICHE","ITEM_EVENT_TRAINING_1031","GIFT_304","GIFT_553"],
   5031043:["RICHE","ITEM_EVENT_TRAINING_1031","GIFT_403","GIFT_503"],
   5031044:["RICHE","ITEM_EVENT_TRAINING_1031","GIFT_302","GIFT_301"],
   5031045:["RICHE","ITEM_EVENT_TRAINING_1031","GIFT_304","GIFT_553"],
   5031046:["RICHE","ITEM_EVENT_TRAINING_1031","GIFT_403","GIFT_503"]
  },
  1034:{
   5034042:["RICHE","ITEM_EVENT_TRAINING_1034","GIFT_402"],
   5034043:["RICHE","ITEM_EVENT_TRAINING_1034","GIFT_303"],
   5034044:["RICHE","ITEM_EVENT_TRAINING_1034","GIFT_305","GIFT_554"],
   5034045:["RICHE","ITEM_EVENT_TRAINING_1034","GIFT_402","GIFT_502"],
   5034046:["RICHE","ITEM_EVENT_TRAINING_1034","GIFT_303","GIFT_552"]
  },
  1037:{
   5037042:["RICHE","ITEM_EVENT_TRAINING_1037","GIFT_303"],
   5037043:["RICHE","ITEM_EVENT_TRAINING_1037","GIFT_306"],
   5037044:["RICHE","ITEM_EVENT_TRAINING_1037","GIFT_407","GIFT_507"],
   5037045:["RICHE","ITEM_EVENT_TRAINING_1037","GIFT_303","GIFT_552"],
   5037046:["RICHE","ITEM_EVENT_TRAINING_1037","GIFT_306","GIFT_555"]
  },
  1043:{
   5043042:["RICHE","ITEM_EVENT_TRAINING_1043","GIFT_404"],
   5043043:["RICHE","ITEM_EVENT_TRAINING_1043","GIFT_406"],
   5043044:["RICHE","ITEM_EVENT_TRAINING_1043","GIFT_307","GIFT_556"],
   5043045:["RICHE","ITEM_EVENT_TRAINING_1043","GIFT_404","GIFT_504"],
   5043046:["RICHE","ITEM_EVENT_TRAINING_1043","GIFT_406","GIFT_506"]
  },
  1044:{
   5044042:["RICHE","ITEM_EVENT_TRAINING_1044","GIFT_303"],
   5044043:["RICHE","ITEM_EVENT_TRAINING_1044","GIFT_308"],
   5044044:["RICHE","ITEM_EVENT_TRAINING_1044","GIFT_402","GIFT_502"],
   5044045:["RICHE","ITEM_EVENT_TRAINING_1044","GIFT_303","GIFT_552"],
   5044046:["RICHE","ITEM_EVENT_TRAINING_1044","GIFT_308","GIFT_557"]
  },
  1047:{
   5047041:["RICHE","GIFT_305","ITEM_EVENT_TRAINING_1047"],
   5047042:["RICHE","GIFT_403","ITEM_EVENT_TRAINING_1047"],
   5047043:["RICHE","GIFT_310","ITEM_EVENT_TRAINING_1047"],
   5047044:["RICHE","GIFT_554","ITEM_EVENT_TRAINING_1047","GIFT_305"],
   5047045:["RICHE","GIFT_503","ITEM_EVENT_TRAINING_1047","GIFT_403"],
   5047046:["RICHE","GIFT_508","ITEM_EVENT_TRAINING_1047","GIFT_223"]
  },
  1048:{
   5048042:["RICHE","ITEM_EVENT_TRAINING_1048","GIFT_303"],
   5048043:["RICHE","ITEM_EVENT_TRAINING_1048","GIFT_406"],
   5048044:["RICHE","ITEM_EVENT_TRAINING_1048","GIFT_402","GIFT_502"],
   5048045:["RICHE","ITEM_EVENT_TRAINING_1048","GIFT_303","GIFT_552"],
   5048046:["RICHE","ITEM_EVENT_TRAINING_1048","GIFT_406","GIFT_506"]
  },
  1051:{
   5051042:["RICHE","ITEM_EVENT_TRAINING_1051","GIFT_304"],
   5051043:["RICHE","ITEM_EVENT_TRAINING_1051","GIFT_407"],
   5051044:["RICHE","ITEM_EVENT_TRAINING_1051","GIFT_401","GIFT_501"],
   5051045:["RICHE","ITEM_EVENT_TRAINING_1051","GIFT_304","GIFT_553"],
   5051046:["RICHE","ITEM_EVENT_TRAINING_1051","GIFT_407","GIFT_507"]
  },
  1052:{
   5052042:["RICHE","ITEM_EVENT_TRAINING_1052","GIFT_401"],
   5052043:["RICHE","ITEM_EVENT_TRAINING_1052","GIFT_403"],
   5052044:["RICHE","ITEM_EVENT_TRAINING_1052","GIFT_306","GIFT_555"],
   5052045:["RICHE","ITEM_EVENT_TRAINING_1052","GIFT_401","GIFT_501"],
   5052046:["RICHE","ITEM_EVENT_TRAINING_1052","GIFT_403","GIFT_503"]
  },
  1073:{
   5073042:["RICHE","ITEM_EVENT_TRAINING_1073","GIFT_403"],
   5073043:["RICHE","ITEM_EVENT_TRAINING_1073","GIFT_305"],
   5073044:["RICHE","ITEM_EVENT_TRAINING_1073","GIFT_304","GIFT_553"],
   5073045:["RICHE","ITEM_EVENT_TRAINING_1073","GIFT_403","GIFT_503"],
   5073046:["RICHE","ITEM_EVENT_TRAINING_1073","GIFT_305","GIFT_554"]
  },
  1076:{
   5076042:["RICHE","ITEM_EVENT_TRAINING_1076","GIFT_404"],
   5076043:["RICHE","ITEM_EVENT_TRAINING_1076","GIFT_307"],
   5076044:["RICHE","ITEM_EVENT_TRAINING_1076","GIFT_401","GIFT_501"],
   5076045:["RICHE","ITEM_EVENT_TRAINING_1076","GIFT_404","GIFT_504"],
   5076046:["RICHE","ITEM_EVENT_TRAINING_1076","GIFT_307","GIFT_556"]
  },
  1079:{
   5079042:["RICHE","ITEM_EVENT_TRAINING_1079","GIFT_304"],
   5079043:["RICHE","ITEM_EVENT_TRAINING_1079","GIFT_406"],
   5079044:["RICHE","ITEM_EVENT_TRAINING_1079","GIFT_305","GIFT_554"],
   5079045:["RICHE","ITEM_EVENT_TRAINING_1079","GIFT_304","GIFT_553"],
   5079046:["RICHE","ITEM_EVENT_TRAINING_1079","GIFT_406","GIFT_506"]
  },
  1084:{
   5084042:["RICHE","ITEM_EVENT_TRAINING_1084","GIFT_406"],
   5084043:["RICHE","ITEM_EVENT_TRAINING_1084","GIFT_403"],
   5084044:["RICHE","ITEM_EVENT_TRAINING_1084","GIFT_308","GIFT_557"],
   5084045:["RICHE","ITEM_EVENT_TRAINING_1084","GIFT_406","GIFT_506"],
   5084046:["RICHE","ITEM_EVENT_TRAINING_1084","GIFT_403","GIFT_503"]
  },
  1089:{
   5089042:["RICHE","ITEM_EVENT_TRAINING_1089","GIFT_407"],
   5089043:["RICHE","ITEM_EVENT_TRAINING_1089","GIFT_402"],
   5089044:["RICHE","ITEM_EVENT_TRAINING_1089","GIFT_307","GIFT_556"],
   5089045:["RICHE","ITEM_EVENT_TRAINING_1089","GIFT_407","GIFT_507"],
   5089046:["RICHE","ITEM_EVENT_TRAINING_1089","GIFT_402","GIFT_502"]
  },
  1094:{
   5094042:["RICHE","ITEM_EVENT_TRAINING_1094","GIFT_304"],
   5094043:["RICHE","ITEM_EVENT_TRAINING_1094","GIFT_306"],
   5094044:["RICHE","ITEM_EVENT_TRAINING_1094","GIFT_305","GIFT_554"],
   5094045:["RICHE","ITEM_EVENT_TRAINING_1094","GIFT_304","GIFT_553"],
   5094046:["RICHE","ITEM_EVENT_TRAINING_1094","GIFT_306","GIFT_555"]
  },
  1095:{
   5095042:["RICHE","ITEM_EVENT_TRAINING_1095","GIFT_308"],
   5095043:["RICHE","ITEM_EVENT_TRAINING_1095","GIFT_408"],
   5095044:["RICHE","ITEM_EVENT_TRAINING_1095","GIFT_305","GIFT_554"],
   5095045:["RICHE","ITEM_EVENT_TRAINING_1095","GIFT_308","GIFT_557"],
   5095046:["RICHE","ITEM_EVENT_TRAINING_1095","GIFT_408","GIFT_509"]
  },
  1103:{
   5103042:["RICHE","ITEM_EVENT_TRAINING_1103","GIFT_406"],
   5103043:["RICHE","ITEM_EVENT_TRAINING_1103","GIFT_407"],
   5103044:["RICHE","ITEM_EVENT_TRAINING_1103","GIFT_401","GIFT_501"],
   5103045:["RICHE","ITEM_EVENT_TRAINING_1103","GIFT_406","GIFT_506"],
   5103046:["RICHE","ITEM_EVENT_TRAINING_1103","GIFT_407","GIFT_507"]
  },
  1110:{
   5110041:["RICHE","ITEM_EVENT_TRAINING_1110","GIFT_305"],
   5110042:["RICHE","ITEM_EVENT_TRAINING_1110","GIFT_405"],
   5110043:["RICHE","ITEM_EVENT_TRAINING_1110","GIFT_406"],
   5110044:["RICHE","ITEM_EVENT_TRAINING_1110","GIFT_305","GIFT_554"],
   5110045:["RICHE","ITEM_EVENT_TRAINING_1110","GIFT_405","GIFT_505"],
   5110046:["RICHE","ITEM_EVENT_TRAINING_1110","GIFT_406","GIFT_506"]
  },
  1116:{
   5116042:["RICHE","ITEM_EVENT_TRAINING_1116","GIFT_306"],
   5116043:["RICHE","ITEM_EVENT_TRAINING_1116","GIFT_407"],
   5116044:["RICHE","ITEM_EVENT_TRAINING_1116","GIFT_403","GIFT_503"],
   5116045:["RICHE","ITEM_EVENT_TRAINING_1116","GIFT_306","GIFT_555"],
   5116046:["RICHE","ITEM_EVENT_TRAINING_1116","GIFT_407","GIFT_507"]
  },
  1133:{
   5133042:["RICHE","ITEM_EVENT_TRAINING_1133","GIFT_402"],
   5133043:["RICHE","ITEM_EVENT_TRAINING_1133","GIFT_303"],
   5133044:["RICHE","ITEM_EVENT_TRAINING_1133","GIFT_305","GIFT_554"],
   5133045:["RICHE","ITEM_EVENT_TRAINING_1133","GIFT_402","GIFT_502"],
   5133046:["RICHE","ITEM_EVENT_TRAINING_1133","GIFT_303","GIFT_552"]
  }
 };
 function projectExtraPreviews(c,e,body){
  var byQuest=extraPreviewOrder[e.event.eventId],rows=body.userQuestBattleList;
  if(!byQuest||!Array.isArray(rows)||!c.battle||!c.battle.quests)return;
  for(var i=0;i<rows.length;i++){
   var row=rows[i],id=row.questBattleId,order=byQuest[id],q=row.questBattle;
   if(!order||!q||q.eventId!==e.event.eventId||q.questBattleId!==id)continue;
   if(q.defaultDropItem||q.dropItem1||q.dropItem2||q.dropItem3||q.dropItem4||q.dropItem5)continue;
   var def=c.battle.quests[id],phase=def&&(row.cleared?def.repeat:def);
   var pools=phase&&phase.rewardRules&&phase.rewardRules.enemyDrops;
   if(!Array.isArray(pools))continue;
   var available={},list={},n=0;
   pools.forEach(function(pool){pool.forEach(function(option){
    var code=option.reward,match=typeof code==='string'&&/^(.+)_([1-9][0-9]*)$/.exec(code);
    if(option.weight>0&&match&&!available[match[1]])available[match[1]]=code;
   });});
   order.forEach(function(kind){if(available[kind])list['rewardCode'+(++n)]=available[kind];});
   // QuestUtil needs display codes, not a made-up drop table ID. Hydrated page
   // rows are fresh; always copy the nested quest, which may alias the catalog.
   if(n){var out=Object.assign({},row);out.questBattle=Object.assign({},q,{dropItem1:list});rows[i]=out;}
  }
 }
 function page(p,c,time,body){var e=active(c,time);check(e,'not_open');body.eventList=(body.eventList||[]).filter(function(x){return x.eventType!=='TRAINING';}).concat([copy(e.event)]);body.eventTraining=copy(e.config);if(body.eventTraining.live2dDetail==='101000')body.eventTraining.live2dDetail='502200';body.userEventTraining=userEvent(p,e);body.gameUser=body.gameUser||copy(p.state.gameUser);/* Shared collections remain complete: CharaResult and MainQuest reuse them. Scope only the training view. */body.offlineTrainingScope={eventId:e.event.eventId,sectionIds:e.sectionIds.slice(),questIds:e.questIds.slice()};projectExtraPreviews(c,e,body);return body;}
 function set(saved,c,params,time){var e=active(c,time);check(e,'not_open');check(Object.keys(params).every(function(k){return k==='charaIdList'||k==='timeStamp';}),'unexpected_parameter');var list=params.charaIdList,forced=Object.keys(e.config.charaIdDefaultCardIdMap||{}).map(Number);check(Array.isArray(list)&&list.length===e.config.charaCount,'selection_count');var seen={};list.forEach(function(id){check(typeof id==='number'&&id>0&&Math.floor(id)===id&&!seen[id],'selection_identity');seen[id]=true;if(forced.indexOf(id)<0)check(saved.profile.state.userCharaList.some(function(r){return r.charaId===id&&r.userId===saved.profile.state.gameUser.userId;}),'character_not_owned');});check(forced.every(function(id){return list.indexOf(id)>=0;}),'fixed_character_missing');var old=progress(saved.profile,e);if(old&&JSON.stringify(old.selectedCharaIds)===JSON.stringify(list))return {profile:saved.profile,changed:false,body:{resultCode:'success',gameUser:copy(saved.profile.state.gameUser),userEventTraining:userEvent(saved.profile,e)}};
  check(!saved.profile.battleSession&&!saved.profile.scene0Session,'pending_battle');check(!old||!old.locked,'selection_locked');var p=copy(saved.profile),r=ensure(p,e);r.selectedCharaIds=list.slice();p=project(p,c,time,true);return {profile:p,changed:true,body:{resultCode:'success',gameUser:copy(p.state.gameUser),userEventTraining:userEvent(p,e)}};
 }
 function admit(p,c,params,time){var e=forQuest(c,params.questBattleId);if(!e)return;var opened=active(c,time);check(opened&&opened.calendarKey===e.calendarKey,'outside_period');var r=progress(p,e);check(r&&r.selectedCharaIds.length===e.config.charaCount,'selection_required');}
 function transaction(before,tr,c,params,path){if(path!=='/magica/api/quest/start')return;var e=forQuest(c,params.questBattleId);if(!e)return;var r=progress(before,e),session=tr.profile.battleSession;check(r&&session&&session.rewardPlan,'missing_frozen_plan');session.training={calendarKey:e.calendarKey,eventId:e.event.eventId,selectedCharaIds:r.selectedCharaIds.slice()};var map=c.tables.questBattle[params.questBattleId].parameterMap||{},plan=session.rewardPlan;
  session.native.playerList.forEach(function(player){if(player.helper||r.selectedCharaIds.indexOf(player.charId)<0)return;var row=plan.cards[String(player.pos)];check(row,'missing_player_plan');if(map.EXPC){var exp=Number(map.EXPC);check(exp>0&&Math.floor(exp)===exp,'invalid_exp_factor');row.exp=Math.floor(row.exp*exp/1000);}if(map.EP){var ep=Number(map.EP);check(ep>0&&Math.floor(ep)===ep,'invalid_episode_factor');row.bondsTotal=Math.floor(row.bondsTotal*ep/1000);}});
 }
 function record(before,after,c,params,body){var s=before.battleSession;if(!s||!s.training||params.result!=='SUCCESSFUL')return;var e=forQuest(c,s.quest.questBattleId);check(e&&e.calendarKey===s.training.calendarKey,'receipt_period');var r=ensure(after,e);check(JSON.stringify(r.selectedCharaIds)===JSON.stringify(s.training.selectedCharaIds),'receipt_selection');r.locked=true;if(r.clearedQuestIds.indexOf(s.quest.questBattleId)<0)r.clearedQuestIds.push(s.quest.questBattleId);body.userEventTraining=userEvent(after,e);}
 return {active:active,forQuest:forQuest,project:project,page:page,set:set,admit:admit,transaction:transaction,record:record};
}));
