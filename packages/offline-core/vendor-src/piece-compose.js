/* SPDX-License-Identifier: GPL-3.0-only
 * Original memory-upgrade contract; one durable profile commit per mutation.
 * Observed client multipliers use the shared user-approved local probability
 * policy. The retained catalog contract identifies old data, not forced normal.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'));
  else root.MagiaOfflinePieceCompose=factory(root.MagiaOfflineGrowth);
}(this,function(growth){
  'use strict';
  var OWN=Object.prototype.hasOwnProperty,BASE_EXP=[0,100,200,500,1000];
  var ITEMS={MEMORIA_CIRCUIT:{rank:'RANK_2',kind:'REINFORCEMENT'},MEMORIA_CIRCUIT_CORE:{rank:'RANK_4',kind:'REINFORCEMENT'},
    OVER_LIMITTER_PIECE:{rank:'RANK_2',kind:'LIMIT_BREAK'},OVER_LIMITTER:{rank:'RANK_3',kind:'LIMIT_BREAK'},OVER_LIMITTER_CORE:{rank:'RANK_4',kind:'LIMIT_BREAK'}};
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function check(value,message){if(!value)throw Error(message);}
  function whole(x){return growth.integer(x)&&x>=0;}
  function master(catalog,id){var m=catalog.tables.piece[String(id)];check(m&&m.pieceId===id,'missing_piece_master');return m;}
  function keyOf(params){
    check(params&&typeof params==='object'&&!Array.isArray(params),'invalid_piece_compose_request');
    Object.keys(params).forEach(function(k){check(['baseUserPieceId','materialUserPieceIdList','useItem','_offlinePieceFrom'].indexOf(k)>=0,'unknown_piece_compose_field');});
    check(typeof params.baseUserPieceId==='string'&&params.baseUserPieceId.length>0&&params.baseUserPieceId.length<=128,'invalid_base_piece_id');
    var materials=params.materialUserPieceIdList,items=params.useItem;
    check((materials!==undefined)!==(items!==undefined),'piece_material_source_required');
    if(materials!==undefined){
      check(Array.isArray(materials)&&materials.length>0&&materials.length<=10,'invalid_piece_material_count');
      materials.forEach(function(id){check(typeof id==='string'&&id.length>0&&id.length<=128,'invalid_piece_material_id');});
    }else{
      check(items&&typeof items==='object'&&!Array.isArray(items)&&Object.keys(items).length>0,'invalid_piece_use_item');
      Object.keys(items).forEach(function(id){check(OWN.call(ITEMS,id)&&whole(items[id])&&items[id]>0&&items[id]<=100,'invalid_piece_compose_item');});
      check(params._offlinePieceFrom!==undefined,'piece_item_retry_guard_required');
    }
    var guard=params._offlinePieceFrom;
    if(guard!==undefined){
      check(Array.isArray(guard)&&guard.length===3&&guard.every(whole),'invalid_piece_retry_guard');
    }
    var sortedItems=[];if(items)Object.keys(items).sort().forEach(function(id){sortedItems.push([id,items[id]]);});
    return JSON.stringify([params.baseUserPieceId,materials||null,sortedItems,guard||null]);
  }
  function equipped(state,id){
    return ['userDeckList','userPieceSetList','userPieceStorageList'].some(function(name){
      return (state[name]||[]).some(function(row){return Object.keys(row).some(function(k){
        return /^userPieceId/.test(k)&&(row[k]===id||Array.isArray(row[k])&&row[k].indexOf(id)>=0);
      });});
    });
  }
  function plan(base,definition,materials,successType){
    growth.pieceState(base,definition);check(definition.pieceKind!=='REINFORCEMENT'&&definition.pieceKind!=='LIMIT_BREAK','material_piece_not_upgrade_target');
    check(Array.isArray(materials)&&materials.length>0,'no_piece_materials');
    check([1,2,3].indexOf(successType)>=0,'invalid_piece_success_type');
    var expTenths=0,breaks=0,normal=0;
    materials.forEach(function(material){
      var m=material.master,p=material.owned;growth.pieceState(p,m);
      var rank=Number(m.rank.slice(-1)),limit=m.pieceKind==='LIMIT_BREAK'||m.pieceId===definition.pieceId;
      if(m.pieceKind==='LIMIT_BREAK')check(m.rank===definition.rank,'piece_limit_break_rank_mismatch');
      if(limit)breaks++;else normal++;
      expTenths+=BASE_EXP[rank]*10+growth.pieceExperience(p.level,p.experience);
      check(whole(expTenths),'piece_material_exp_overflow');
    });
    check(!(breaks&&normal),'mixed_piece_compose_modes');
    if(breaks)check(breaks<=4-base.lbCount,'piece_limit_break_overflow');
    else check(base.level<growth.pieceMaxLevel(definition.rank,base.lbCount),'piece_already_max_level');
    var multiplier=successType===1?[1,1]:successType===2?[3,2]:[2,1];
    var gained=Math.floor(expTenths*multiplier[0]/(10*multiplier[1]));
    check(whole(gained)&&gained>0,'invalid_piece_gained_experience');
    var after=growth.pieceGain(base,definition,gained,base.lbCount+breaks),card=clone(base);
    card.level=after.level;card.experience=after.experience;card.lbCount=after.lbCount;
    ['hp','attack','defense'].forEach(function(k){card[k]=after.stats[k];});
    var cost=(49+base.level)*Number(definition.rank.slice(-1))*materials.length;check(whole(cost)&&cost>0,'invalid_piece_compose_cost');
    return {piece:card,cost:cost,memoria:{memoriaId:base.pieceId,successType:successType,
      status:{current:growth.pieceAnimationStatus(base,definition),result:growth.pieceAnimationStatus(card,definition)},
      materialList:materials.filter(function(m){return !m.item;}).map(function(m){return m.owned.pieceId;})}};
  }
  function challenges(state,catalog,time,response){
    var owner=state.gameUser.userId;
    [['userDailyChallengeList',131,true],['userTotalChallengeList',17001,false]].forEach(function(info){
      var name=info[0],id=info[1],daily=info[2],definition=catalog.tables.challenge[String(id)];
      check(definition&&definition.id===id&&definition.count===1&&definition.bean===(daily?'COMPOSE_PIECE_TODAY':'COMPOSE_PIECE'),'piece_challenge_definition_missing');
      var list=state[name]||[],found=list.filter(function(x){return x.challengeId===id;});check(found.length<=1,'duplicate_piece_challenge');
      var row=found[0];
      if(row){check(row.userId===owner&&whole(row.clearedCount),'invalid_owned_piece_challenge');
        if(catalog.missions&&catalog.missions.progress&&row.receivedAt&&(!daily||row.receivedAt.slice(0,10)>=time.slice(0,10)))return;
        if(row.clearedCount>=1&&(!daily||row.clearedAt&&row.clearedAt.slice(0,10)>=time.slice(0,10)))return;
      }else{row={userId:owner,challengeId:id,clearedCount:0};list.push(row);}
      row.clearedCount=1;row.clearedAt=time;state[name]=list;
      var delta=clone(row);delta.challenge=clone(definition);delta.update=true;response[name]=[delta];
    });
  }
  function apply(saved,catalog,params,time,hydrate,random,copyForWrite){
    var key=keyOf(params),old=saved.profile.pieceComposeLast;
    if(old&&old.requestKey===key){check(old.revision===saved.revision,'piece_retry_state_advanced');return {changed:false,body:clone(old.response)};}
    check(!saved.profile.battleSession,'battle_in_progress');
    // Legacy catalog marker is retained; outcome sampling lives in growth.js.
    check(catalog.pieceCompose&&catalog.pieceCompose.policy==='client-indexed-piece-compose-v1'&&catalog.pieceCompose.outcomePolicy==='normal-until-odds-recovered','piece_compose_policy_not_configured');
    var profile=(typeof copyForWrite==='function'?copyForWrite:clone)(saved.profile),s=profile.state,owner=s.gameUser.userId,all=s.userPieceList||[];
    var found=all.filter(function(p){return p.id===params.baseUserPieceId;});check(found.length===1,'unknown_base_piece');
    var base=found[0],definition=master(catalog,base.pieceId);check(base.userId===owner&&base.archive===0,'invalid_base_piece_owner_or_archive');
    if(params._offlinePieceFrom)check(JSON.stringify(params._offlinePieceFrom)===JSON.stringify([base.level,base.experience,base.lbCount]),'stale_piece_compose_state');
    var materials=[],ids={},changedItems=[];
    if(params.materialUserPieceIdList){
      params.materialUserPieceIdList.forEach(function(id){
        check(id!==base.id&&!OWN.call(ids,id),'duplicate_or_self_piece_material');ids[id]=true;
        var matches=all.filter(function(p){return p.id===id;});check(matches.length===1,'unknown_piece_material');
        var p=matches[0];check(p.userId===owner&&p.archive===0&&p.protect===false&&!equipped(s,id),'piece_material_locked_or_equipped');
        materials.push({owned:p,master:master(catalog,p.pieceId)});
      });
    }else{
      Object.keys(params.useItem).sort().forEach(function(id){
        var matches=(s.userItemList||[]).filter(function(i){return i.itemId===id;}),count=params.useItem[id],rule=ITEMS[id];
        check(matches.length===1&&matches[0].userId===owner&&whole(matches[0].quantity)&&matches[0].quantity>=count,'insufficient_piece_compose_item');
        var model={pieceId:-Number(rule.rank.slice(-1)),rank:rule.rank,pieceKind:rule.kind,attack:0,defense:0,hp:0};
        var owned={pieceId:model.pieceId,level:growth.pieceMaxLevel(model.rank,4),experience:0,lbCount:4,attack:0,defense:0,hp:0};
        for(var i=0;i<count;i++)materials.push({item:id,owned:owned,master:model});
        matches[0].quantity-=count;changedItems.push(matches[0]);
      });
    }
    var result=plan(base,definition,materials,1);
    check(whole(s.gameUser.riche)&&s.gameUser.riche>=result.cost,'insufficient_riche');
    var outcome=growth.composeOutcome(random);
    if(outcome.successType!==1)result=plan(base,definition,materials,outcome.successType);
    s.gameUser.riche-=result.cost;s.userPieceList=all.filter(function(p){return !OWN.call(ids,p.id);}).map(function(p){return p.id===base.id?result.piece:p;});
    var response={resultCode:'success',gameUser:hydrate('gameUser',s.gameUser,catalog),memoria:result.memoria,
      userPieceList:hydrate('userPieceList',[result.piece],catalog)};
    if(changedItems.length)response.userItemList=hydrate('userItemList',changedItems,catalog);
    challenges(s,catalog,time,response);
    profile.pieceComposeLast={requestKey:key,revision:saved.revision+1,response:clone(response)};
    return {changed:true,profile:profile,body:response};
  }
  return {plan:plan,apply:apply,keyOf:keyOf};
}));
