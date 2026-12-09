/* SPDX-License-Identifier: GPL-3.0-only
 * Support-point settlement, separate from the unverified lottery weights.
 * The resolver is an internal dependency, never a draw request field. The
 * caller commits the returned profile once before sending the model delta.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'),require('./gacha-discovery'));
  else root.MagiaOfflineSupportGacha=factory(root.MagiaOfflineGrowth,root.MagiaOfflineGachaDiscovery);
}(this,function(growth,discovery){
  'use strict';
  var OWN=Object.prototype.hasOwnProperty,PRICES={RANK_1:100,RANK_2:300,RANK_3:1000,RANK_4:5000};
  function check(v,code){if(!v)throw Error(code);}
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function whole(v){return growth.integer(v)&&v>=0&&v<=9007199254740991;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'support_counter_overflow');return a+b;}
  function stamp(t){
    check(typeof t==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(t),'invalid_support_clock');
    var d=new Date(t.replace(/\//g,'-').replace(' ','T')+'Z');
    check(isFinite(d.getTime())&&d.toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')===t,'invalid_support_clock');
    return d.getTime();
  }
  function localId(owner,request,slot){
    var input=owner+'|support|'+request+'|'+slot,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}
      out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function freeDay(profile){
    var at=profile.state.gameUser.freeGachaAt,day=(profile.supportGacha||{}).lastFreeDay;
    if(day!==undefined)stamp(day+' 00:00:00');
    if(at){stamp(at);at=at.slice(0,10);if(!day||day<at)day=at;}
    return day||null;
  }
  function projectGameUser(profile,accountTime){
    stamp(accountTime);var user=clone(profile.state.gameUser),used=freeDay(profile);
    // The original button tests date inequality. A future quota timestamp after
    // clock rollback must display paid, not a free offer that charges on click.
    if(used&&used>=accountTime.slice(0,10))user.freeGachaAt=accountTime.slice(0,10)+' 00:00:00';
    return user;
  }
  function quote(profile,pool,bean,accountTime,contentTime){
    var s=pool&&pool.schedule;stamp(accountTime);stamp(contentTime);
    check(pool&&pool.policy==='indexed-support-settlement-v1'&&s&&s.gachaType==='NORMAL'&&s.gachaVisibleType==='NONE','invalid_support_pool');
    check(s.enable!==false&&stamp(contentTime)>=stamp(s.startAt)&&stamp(contentTime)<=stamp(s.endAt),'support_outside_period');
    check(bean==='NORMAL'||bean==='NORMAL10','unsupported_support_kind');
    var rows=s.gachaKindList.filter(function(k){return k.beanKind===bean;});
    check(rows.length===1,'invalid_support_kind');var kind=rows[0],count=bean==='NORMAL10'?10:1;
    check(kind.enable!==false&&kind.needPointKind==='YELL'&&kind.needQuantity===count*200,'invalid_support_cost');
    var used=freeDay(profile),free=count===10&&(!used||used<accountTime.slice(0,10));
    return {count:count,cost:free?0:kind.needQuantity,isFree:free,kind:clone(kind)};
  }
  function response(raw,hydrate){
    var out=clone(raw);if(hydrate)Object.keys(out).forEach(function(k){if(k!=='resultCode'&&k!=='gachaAnimation')out[k]=hydrate(k,out[k]);});return out;
  }
  function settle(saved,catalog,pool,params,accountTime,contentTime,resolve,hydrate){
    check(params&&typeof params==='object'&&!Array.isArray(params),'invalid_support_request');
    var fields=['gachaScheduleId','gachaBeanKind','autoSaleRankPieceList','isSaleEvent','_offlineDrawId'];
    check(Object.keys(params).every(function(k){return fields.indexOf(k)>=0;}),'unexpected_support_request_field');
    var request=params._offlineDrawId;
    check(typeof request==='string'&&/^[A-Za-z0-9._:-]{8,128}$/.test(request),'missing_or_invalid_draw_request_id');
    check(pool&&pool.schedule&&pool.schedule.id===params.gachaScheduleId,'support_schedule_mismatch');
    check(whole(saved.revision)&&saved.revision<9007199254740991,'invalid_support_revision');
    var ranks=params.autoSaleRankPieceList===undefined?[]:params.autoSaleRankPieceList;
    check(Array.isArray(ranks)&&ranks.every(function(r){return typeof r==='string'&&/^RANK_[1-4]$/.test(r);}),'invalid_auto_sale_ranks');
    check(params.isSaleEvent===undefined||typeof params.isSaleEvent==='boolean','invalid_event_auto_sale');
    ranks=ranks.filter(function(r,i){return ranks.indexOf(r)===i;}).sort();
    var input=JSON.stringify([params.gachaScheduleId,params.gachaBeanKind,ranks,params.isSaleEvent===true]);
    var old=saved.profile.supportGacha||{receipts:[]},prior=old.receipts.filter(function(r){return r.requestId===request;});
    check(prior.length<=1,'duplicate_support_receipt');
    if(prior.length){
      check(prior[0].inputKey===input,'draw_request_id_conflict');
      check(old.lastRequestId===request&&old.lastRevision===saved.revision,'draw_already_committed_reload_history');
      return {changed:false,body:response(old.lastResponse,hydrate)};
    }
    check(!saved.profile.battleSession,'battle_in_progress');
    var q=quote(saved.profile,pool,params.gachaBeanKind,accountTime,contentTime);
    var profile=discovery.copyForDraw(saved.profile,clone),s=profile.state,owner=s.gameUser.userId;
    check(typeof owner==='string'&&owner.length>0,'invalid_support_owner');
    check(whole(s.gameUser.cardCapacity)&&(s.userPieceList||[]).length<s.gameUser.cardCapacity+100,'memoria_capacity_exceeded');
    var delta={userItemList:[],userPieceList:[]},sold=[],animations=[],seen=discovery.seen(profile),ids={};
    function master(type,id){var table=catalog.tables[type],m=table&&OWN.call(table,String(id))&&table[String(id)];check(m,'missing_support_master');return m;}
    function item(id){var rows=(s.userItemList||[]).filter(function(r){return r.itemId===id;});check(rows.length<=1,'duplicate_support_item');
      if(rows.length)check(rows[0].userId===owner&&whole(rows[0].quantity),'invalid_support_item');return rows[0]||null;}
    function remember(row){if(!delta.userItemList.some(function(r){return r.itemId===row.itemId;}))delta.userItemList.push(row);}
    if(q.cost){var currency=item('YELL');check(currency&&currency.quantity>=q.cost,'insufficient_support_points');currency.quantity-=q.cost;remember(currency);}
    check(typeof resolve==='function','support_lottery_not_connected');
    var lottery=resolve(q.count),rewards=lottery&&lottery.results,effects=lottery&&lottery.effects;
    check(Array.isArray(rewards)&&rewards.length===q.count,'invalid_support_reward_count');
    check(effects&&(effects.direction1===1||effects.direction1===2)&&effects.direction2===1&&effects.direction3===1,'invalid_support_animation');
    check(Array.isArray(pool.rewardKeys)&&pool.rewardKeys.length>0&&Array.isArray(pool.activeEventPieceIds),'missing_support_reward_set');
    (s.userPieceList||[]).concat(s.userPieceArchiveList||[]).forEach(function(p){ids[p.id]=true;});
    rewards.forEach(function(r,slot){
      check(r&&((r.type==='PIECE'&&whole(r.pieceId)&&r.pieceId>0)||(r.type==='ITEM'&&typeof r.itemId==='string')),'invalid_support_reward');
      var id=r.type==='PIECE'?r.pieceId:r.itemId;
      check(pool.rewardKeys.indexOf(r.type+':'+id)>=0,'reward_not_in_support_pool');
      if(r.type==='ITEM'){
        check(/^COMPOSE_ITEM_(?:FIRE|WATER|TIMBER|LIGHT|DARK|ALL)(?:_P|_PP)?$/.test(id),'invalid_support_material');
        var m=master('item',id),rank=/_PP$/.test(id)?'RANK_3':/_P$/.test(id)?'RANK_2':'RANK_1';
        check(m.itemCode===id&&r.rarity===rank,'support_item_master_mismatch');
        var it=item(id);if(!it){it={userId:owner,itemId:id,quantity:0,createdAt:accountTime};(s.userItemList||(s.userItemList=[])).push(it);}
        it.quantity=add(it.quantity,1);remember(it);
        animations.push({type:'ITEM',rarity:rank,itemId:id,direction:rank==='RANK_3'?6:5,displayName:m.name,isNew:false});
      }else{
        var piece=master('piece',id);check(piece.pieceId===id&&/^RANK_[1-4]$/.test(piece.rank)&&piece.rank===r.rarity,'support_piece_master_mismatch');
        ['attack','defense','hp'].forEach(function(k){check(whole(piece[k]),'invalid_piece_stat');});
        var uid=localId(owner,request,slot);check(!OWN.call(ids,uid),'duplicate_local_support_piece');ids[uid]=true;
        var row={id:uid,userId:owner,pieceId:id,level:1,experience:0,lbCount:0,attack:piece.attack,defense:piece.defense,hp:piece.hp,protect:false,archive:0,createdAt:accountTime};
        // First ownership survives auto-sale; a later copy in the same ten may
        // be sold. Archive response order need not match animation order.
        var sale=!!seen[id]&&ranks.indexOf(piece.rank)>=0&&(pool.activeEventPieceIds.indexOf(id)<0||params.isSaleEvent===true);
        if(sale){s.gameUser.riche=add(s.gameUser.riche,PRICES[piece.rank]);sold.push(uid);}
        else (s.userPieceList||(s.userPieceList=[])).push(row);
        delta.userPieceList.push(row);
        animations.push({type:'PIECE',rarity:piece.rank,pieceId:id,direction:piece.rank==='RANK_4'?2:1,displayName:piece.pieceName,isNew:!seen[id]});seen[id]=true;
      }
    });
    var state=profile.supportGacha||(profile.supportGacha={receipts:[]});
    if(q.isFree){s.gameUser.freeGachaAt=accountTime;state.lastFreeDay=accountTime.slice(0,10);}
    var animation={live2dDetail:q.kind.live2dDetail,messageId:q.kind.messageId,message:q.kind.message,
      direction1:effects.direction1,direction2:effects.direction2,direction3:effects.direction3,gachaResultList:animations,autoSalePieceIdList:sold};
    var raw={resultCode:'success',gachaAnimation:animation};
    Object.keys(delta).forEach(function(k){if(delta[k].length)raw[k]=clone(delta[k]);});
    if(q.count===10||sold.length)raw.gameUser=projectGameUser(profile,accountTime);
    state.receipts.push({id:localId(owner,request,'receipt'),requestId:request,inputKey:input,scheduleId:pool.schedule.id,
      schedule:{id:pool.schedule.id,gachaType:'NORMAL',imageBanner:pool.schedule.imageBanner,gachaKindList:[{beanKind:q.kind.beanKind,name:q.kind.name}]},
      beanKind:q.kind.beanKind,createdAt:accountTime,animation:clone(animation),chargedPoints:q.cost,free:q.isFree});
    state.seenPieceIds=Object.keys(seen).map(Number);state.lastRequestId=request;state.lastRevision=saved.revision+1;state.lastResponse=clone(raw);
    return {changed:true,profile:profile,body:response(raw,hydrate)};
  }
  function history(profile){return ((profile.supportGacha||{}).receipts||[]).map(function(r){return {id:r.id,userId:profile.state.gameUser.userId,gachaScheduleId:r.scheduleId,gachaSchedule:clone(r.schedule),gachaBeanKind:r.beanKind,bonusTimeFlg:false,createdAt:r.createdAt};});}
  function result(profile,id){var rows=((profile.supportGacha||{}).receipts||[]).filter(function(r){return r.id===id;});return rows.length===1?{resultCode:'success',gachaAnimation:clone(rows[0].animation)}:null;}
  return {quote:quote,settle:settle,projectGameUser:projectGameUser,history:history,result:result};
}));
