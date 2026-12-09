/* SPDX-License-Identifier: GPL-3.0-only
 * Finite campaign boxes. Inventory, remaining tickets and the retry receipt
 * form one profile transaction. Master rows never contain captured ownership.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'));
  else root.MagiaOfflineCampaignBox=factory(root.MagiaOfflineGrowth);
}(this,function(growth){
  'use strict';
  var OWN=Object.prototype.hasOwnProperty;
  function check(v,e){if(!v)throw Error(e);}
  function copy(v){if(v&&v.formatVersion===1&&v.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(v);return JSON.parse(JSON.stringify(v));}
  function whole(v){return typeof v==='number'&&isFinite(v)&&v>=0&&Math.floor(v)===v&&v<=9007199254740991;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'box_quantity_overflow');return a+b;}
  function stamp(t){check(typeof t==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(t),'invalid_box_clock');
    var d=new Date(t.replace(/\//g,'-').replace(' ','T')+'Z');check(isFinite(d.getTime())&&d.toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')===t,'invalid_box_clock');return t;}
  function catalogs(c){return (c.campaignBox?[c.campaignBox]:[]).concat(Object.keys(c.campaignBoxHistory||{}).map(function(k){return c.campaignBoxHistory[k];}));}
  function enabled(c){return catalogs(c).some(function(r){return r.routesEnabled===true;});}
  function has(c,id){return catalogs(c).some(function(r){return r.routesEnabled===true&&r.scheduleIds.indexOf(id)>=0;});}
  function rules(c,time,id){
    var found=catalogs(c).filter(function(r){
      if(r.routesEnabled!==true)return false;
      if(id!==undefined)return r.scheduleIds.indexOf(id)>=0;
      var s=r.schedules[r.scheduleIds[0]];return s&&time>=s.startAt&&time<=s.endAt;
    });
    check(found.length===1,'missing_or_ambiguous_box_catalog');
    var r=found[0];check(r.policy==='finite-box-counts-v1'&&r.repeatLast===true&&Array.isArray(r.scheduleIds)&&r.scheduleIds.length>0,'missing_box_catalog');return r;
  }
  function known(r,s){return !!s&&Array.isArray(r.boxes[s.gachaBoxSetId])&&r.boxes[s.gachaBoxSetId].length>0;}
  function pieceId(owner,request,slot){
    var input=owner+'|campaign-box|'+request+'|'+slot,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function definition(c,type,id){var t=c.tables[type],v=t&&OWN.call(t,String(id))&&t[String(id)];check(v,'missing_box_reward_master');return v;}
  function inspect(p,c,time,id){
    stamp(time);var r=rules(c,time,id),owner=p.state.gameUser.userId,root=p.campaignBox||{groups:{},receipts:[]},first=r.schedules[r.scheduleIds[0]];
    check(typeof owner==='string'&&owner.length>0&&first,'invalid_box_owner_or_schedule');
    var key=String(first.gachaGroupId),g=copy(root.groups[key]||{currentScheduleId:first.id,resetCount:0,counts:{},createdAt:time});
    var index=r.scheduleIds.indexOf(g.currentScheduleId),s=r.schedules[g.currentScheduleId];
    check(index>=0&&whole(g.resetCount)&&Math.min(g.resetCount,r.scheduleIds.length-1)===index,'invalid_box_progress');
    check(s.gachaType==='CAMPAIGN_BOX'&&s.gachaGroupId===first.gachaGroupId&&time>=stamp(s.startAt)&&time<=stamp(s.endAt),'box_outside_period');
    var rows=r.boxes[s.gachaBoxSetId],keys={},total=0,remain=0,bonus=0,hasBonus=false;
    check(Array.isArray(rows)&&rows.length>0,'missing_box_contents');
    rows.forEach(function(x){check(x.boxId===s.gachaBoxSetId&&x.gachaResultType==='REWARD'&&typeof x.itemId==='string'&&x.itemId===x.rewardCode&&!OWN.call(keys,x.itemId),'invalid_box_row');keys[x.itemId]=true;
      var n=OWN.call(g.counts,x.itemId)?g.counts[x.itemId]:0;
      check(whole(x.count)&&x.count>0&&whole(n)&&n<=x.count,'invalid_box_count');
      var a=x.reward;check(a&&whole(a.quantity)&&a.quantity>0&&['ITEM','GIFT','RICHE','MAXPIECE','PIECE','CARD'].indexOf(a.presentType)>=0,'unsupported_box_reward');
      if(a.presentType!=='RICHE')definition(c,a.presentType==='MAXPIECE'?'piece':a.presentType.toLowerCase(),a.presentType==='ITEM'?a.itemId:a.presentType==='CARD'?a.cardId:a.genericId);
      total=add(total,x.count);remain=add(remain,x.count-n);
      if(x.bonusFlg){hasBonus=true;bonus=add(bonus,x.count-n);}
    });
    check(Object.keys(g.counts).every(function(k){return OWN.call(keys,k);}),'unknown_box_count_key');
    // A depleted known box remains readable when its real next box is absent.
    // Do not invent that box, repeat box16, or discard the final paid reward.
    check(remain>0||r.coverage&&r.coverage.completeActivity===false,'box_advance_not_persisted');
    return {rules:r,key:key,group:g,schedule:s,rows:rows,total:total,remain:remain,canReset:hasBonus&&bonus===0,owner:owner,index:index};
  }
  function reward(c,row){var a=copy(row.reward),kind=a.presentType;
    if(kind==='ITEM'){a.item=copy(definition(c,'item',a.itemId));a.displayName=a.item.name;}
    else if(kind==='GIFT'){a.gift=copy(definition(c,'gift',a.genericId));a.displayName=a.gift.name;}
    else if(kind==='CARD'){a.card=copy(definition(c,'card',a.cardId));a.chara=copy(definition(c,'chara',a.card.charaNo));a.displayName=a.chara.name;}
    else if(kind==='MAXPIECE'||kind==='PIECE'){a.piece=copy(definition(c,'piece',a.genericId));a.displayName=a.piece.pieceName;}
    else a.displayName='CC';return a;
  }
  function rowsFor(c,id){var r=rules(c,null,id),s=r.schedules[id];check(s&&r.scheduleIds.indexOf(id)>=0,'unknown_box_schedule');check(known(r,s),'missing_box_contents');return r.boxes[s.gachaBoxSetId].map(function(x){var d=copy(x);d.reward=reward(c,x);return d;});}
  function groupDto(v){return {userId:v.owner,gachaGroupId:v.schedule.gachaGroupId,count:0,paid:0,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0,currentScheduleId:v.group.currentScheduleId,resetCount:v.group.resetCount,createdAt:v.group.createdAt};}
  function page(p,c,time){var v=inspect(p,c,time),r=v.rules;
    var ids=r.scheduleIds,hasGap=false;
    if(r.coverage&&r.coverage.completeActivity===false){
      // The retail contents dialog previews every subsequent schedule. Cut it
      // at the first unknown pool; never substitute another box or alter stock.
      for(var i=0;i<ids.length;i++)if(!known(r,r.schedules[ids[i]])){ids=ids.slice(0,i);hasGap=true;break;}
    }
    var schedules=ids.map(function(id,j){
      var s=copy(r.schedules[id]),lastKnown=hasGap&&j===ids.length-1;
      if(lastKnown)s.cnOfflineLastDocumentedBox=true;
      // enable selects the box to render; individual bean kinds govern draws.
      s.enable=id===v.group.currentScheduleId&&(v.remain>0||lastKnown)&&known(r,s);
      s.gachaKindList.forEach(function(k){k.enable=s.enable&&v.remain>0&&(k.beanKind!=='CAMPAIGN_BOX10'||v.remain>=10);k.item=copy(definition(c,'item',k.itemId));});return s;
    });
    return {gachaScheduleList:schedules,campaignList:[copy(r.campaign)],eventList:r.event?[copy(r.event)]:[],
      userGachaGroupList:[groupDto(v)],userGachaBoxList:rowsFor(c,v.schedule.id).map(function(x){return {userId:v.owner,boxId:x.boxId,gachaResultType:x.gachaResultType,itemId:x.itemId,count:v.group.counts[x.itemId]||0,createdAt:v.group.createdAt,gachaBoxSet:x};})};
  }
  function list(c,id){return {resultCode:'success',gachaBoxSetList:rowsFor(c,id)};}
  function apply(saved,c,action,params,accountTime,contentTime,random,hydrate,grantCard){
    check(['draw','fullDraw','maxDraw','reset'].indexOf(action)>=0,'unsupported_box_action');stamp(accountTime);
    check(params&&typeof params==='object'&&!Array.isArray(params),'invalid_box_request');
    check(Object.keys(params).every(function(k){return ['gachaScheduleId','gachaBeanKind','_offlineDrawId'].indexOf(k)>=0;}),'unexpected_box_request_field');
    check(action==='draw'||params.gachaBeanKind===undefined,'unexpected_box_kind');
    var request=params._offlineDrawId;check(typeof request==='string'&&/^[A-Za-z0-9._:-]{8,128}$/.test(request),'missing_or_invalid_draw_request_id');
    check(whole(saved.revision)&&saved.revision<9007199254740991,'invalid_box_revision');
    var old=saved.profile.campaignBox||{groups:{},receipts:[]},input=JSON.stringify([action,params.gachaScheduleId,params.gachaBeanKind||null]);
    var prior=old.receipts.filter(function(x){return x.requestId===request;});check(prior.length<=1,'duplicate_box_receipt');
    if(prior.length){check(prior[0].input===input,'draw_request_id_conflict');check(old.lastRequestId===request&&old.lastRevision===saved.revision,'draw_already_committed_reload_page');return {changed:false,body:copy(old.lastResponse)};}
    check(!saved.profile.battleSession&&!saved.profile.scene0Session,'battle_or_story_in_progress');
    var v=inspect(saved.profile,c,contentTime,params.gachaScheduleId);check(params.gachaScheduleId===v.schedule.id,'box_schedule_not_current');
    var p=copy(saved.profile),s=p.state,g=v.group,delta={},selected=[],aggregate={},animations=[],body={resultCode:'success'},charged=0;
    if(!old.groups[v.key])g.createdAt=accountTime;
    function stock(key,idKey,id){var a=s[key]||(s[key]=[]),found=a.filter(function(x){return x[idKey]===id;});check(found.length<=1,'duplicate_box_inventory');var x=found[0];
      if(x)check(x.userId===v.owner&&whole(x.quantity)&&(!x.environmentId||x.environmentId==='COMMON'),'invalid_box_inventory');
      return x||null;}
    function remember(key,x,idKey){var a=delta[key]||(delta[key]=[]);if(!a.some(function(r){return r[idKey]===x[idKey];}))a.push(x);}
    function advance(){var next=v.rules.scheduleIds[Math.min(v.index+1,v.rules.scheduleIds.length-1)];check(known(v.rules,v.rules.schedules[next]),'missing_next_box_contents');g.resetCount=add(g.resetCount,1);g.currentScheduleId=next;g.counts={};g.createdAt=accountTime;}
    if(action==='reset'){check(v.canReset,'box_bonus_remaining_or_no_reset');advance();}
    else{
      check(whole(s.gameUser.cardCapacity)&&(s.userPieceList||[]).length<s.gameUser.cardCapacity+100,'memoria_capacity_exceeded');
      var kinds=v.schedule.gachaKindList.filter(function(k){return k.beanKind===(action==='draw'?params.gachaBeanKind:'CAMPAIGN_BOX');});
      check(kinds.length===1,'invalid_box_kind');var k=kinds[0];
      check(k.needPointKind==='ITEM'&&k.itemId===v.rules.campaign.parameterMap.CAMPAIGN_ITEM_ID,'invalid_box_currency');
      var count=action==='draw'?(params.gachaBeanKind==='CAMPAIGN_BOX'?1:params.gachaBeanKind==='CAMPAIGN_BOX10'?10:0):v.remain;
      var singles=v.schedule.gachaKindList.filter(function(x){return x.beanKind==='CAMPAIGN_BOX';}),unit=singles.length===1?singles[0].needQuantity:0;
      check(whole(unit)&&unit>0&&whole(unit*count)&&k.needQuantity===(action==='draw'?unit*count:unit)&&count>0,'invalid_box_cost');
      var currency=stock('userItemList','itemId',k.itemId),balance=currency?currency.quantity:0;
      if(action!=='draw'){check(v.rules.bulkEnabled!==false&&g.resetCount+1>=v.rules.bulkFromBox,'box_bulk_not_open');if(action==='maxDraw')count=Math.min(v.remain,Math.floor(balance/unit));}
      check(count>0&&count<=v.remain,'box_insufficient_remaining');charged=unit*count;check(whole(charged)&&balance>=charged,'insufficient_box_currency');
      currency.quantity-=charged;remember('userItemList',currency,'itemId');
      if(count===v.remain){v.rows.forEach(function(x){for(var i=g.counts[x.itemId]||0;i<x.count;i++)selected.push(x);});}
      else{
        check(v.rules.samplingPolicy==='remaining-count-proportional'&&typeof random==='function','box_sampler_not_connected');
        for(var n=0;n<count;n++){
          var u=random();check(typeof u==='number'&&isFinite(u)&&u>=0&&u<1,'invalid_box_random');var ticket=Math.floor(u*(v.remain-n)),chosen=null;
          for(var i=0;i<v.rows.length;i++){var row=v.rows[i],left=row.count-(g.counts[row.itemId]||0);if(ticket<left){chosen=row;break;}ticket-=left;}
          check(chosen,'box_sampler_empty');g.counts[chosen.itemId]=add(g.counts[chosen.itemId]||0,1);selected.push(chosen);
        }
      }
      selected.forEach(function(x){var a=reward(c,x),type=a.presentType,id=type==='ITEM'?a.itemId:type==='CARD'?a.cardId:a.genericId,q=a.quantity,key=type+':'+(id||'');
        var cardAnimation=null;
        if(type==='CARD'){check(q===1&&typeof grantCard==='function','box_card_grant_unavailable');cardAnimation=grantCard(c,s,delta,{id:pieceId(v.owner,request,animations.length),cardId:a.cardId},accountTime);}
        else if(type==='MAXPIECE'||type==='PIECE'){
          var pieces=s.userPieceList||(s.userPieceList=[]),def=a.piece,limit=type==='MAXPIECE'?4:0,level=limit?growth.pieceMaxLevel(def.rank,limit):1,stats=growth.pieceStats(def,level,limit);
          check(pieces.length+q<=s.gameUser.cardCapacity+100,'memoria_capacity_exceeded');
          for(var j=0;j<q;j++){
            var owned={id:pieceId(v.owner,request,pieces.length),userId:v.owner,pieceId:id,level:level,experience:0,lbCount:limit,attack:stats.attack,defense:stats.defense,hp:stats.hp,protect:false,archive:0,createdAt:accountTime};
            check(!pieces.concat(s.userPieceArchiveList||[]).some(function(x){return x.id===owned.id;}),'box_piece_id_collision');
            pieces.push(owned);remember('userPieceList',owned,'id');
          }
        }else if(type==='RICHE'){s.gameUser.riche=add(s.gameUser.riche,q);delta.gameUser=s.gameUser;}
        else{var name=type==='ITEM'?'userItemList':'userGiftList',idKey=type==='ITEM'?'itemId':'giftId',it=stock(name,idKey,id);
          if(!it){it={userId:v.owner,quantity:0,createdAt:accountTime};it[idKey]=id;if(type==='ITEM'){it.environmentId='COMMON';it.total=0;}s[name].push(it);}
          it.quantity=add(it.quantity,q);remember(name,it,idKey);}
        if(!aggregate[key])aggregate[key]=type==='RICHE'?{richeNum:0}:type==='ITEM'?{item:a.item,num:0}:type==='MAXPIECE'||type==='PIECE'?{piece:a.piece,num:0}:type==='CARD'?{card:a.card,num:0}:{gift:a.gift,num:0};
        var field=type==='RICHE'?'richeNum':'num';aggregate[key][field]=add(aggregate[key][field],q);
        var anim={type:'REWARD',rarity:'RANK_1',rewardCode:x.rewardCode,direction:5,displayName:a.displayName,isNew:!!(cardAnimation&&cardAnimation.isNew)};
        if(cardAnimation&&cardAnimation.itemId)anim.itemId=cardAnimation.itemId;animations.push(anim);
      });
      if(count===v.remain){
        var next=v.rules.schedules[v.rules.scheduleIds[Math.min(v.index+1,v.rules.scheduleIds.length-1)]];
        if(known(v.rules,next))advance();
        else{check(v.rules.coverage&&v.rules.coverage.completeActivity===false,'missing_next_box_contents');v.rows.forEach(function(x){g.counts[x.itemId]=x.count;});}
      }
      if(action==='draw'){
        Object.keys(delta).forEach(function(key){body[key]=hydrate?hydrate(key,delta[key],c):copy(delta[key]);});
        body.gachaAnimation={live2dDetail:k.live2dDetail,live2dId:k.live2dId,messageId:k.messageId,message:k.message,direction1:1,direction2:1,direction3:1,gachaResultList:animations,userGachaGroup:groupDto(v),autoSalePieceIdList:[]};
      }else body.resultList=Object.keys(aggregate).map(function(key){return aggregate[key];});
    }
    var state=p.campaignBox||(p.campaignBox={groups:{},receipts:[]});state.groups[v.key]=g;
    // The original client reloads the page after bulk/reset; all three model
    // deltas are already durable even when that response contains only success.
    var groups=s.userGachaGroupList||(s.userGachaGroupList=[]),matches=groups.filter(function(x){return x.gachaGroupId===v.schedule.gachaGroupId;});
    check(matches.length<=1&&(!matches.length||matches[0].userId===v.owner),'invalid_box_group_owner');
    var dto=groupDto(v);if(matches.length)groups[groups.indexOf(matches[0])]=dto;else groups.push(dto);
    state.receipts.push({requestId:request,input:input,action:action,scheduleId:v.schedule.id,createdAt:accountTime,charged:charged,rewards:animations.map(function(x){return x.rewardCode;})});
    state.lastRequestId=request;state.lastRevision=saved.revision+1;state.lastResponse=copy(body);
    return {changed:true,profile:p,body:body};
  }
  return {page:page,list:list,apply:apply,enabled:enabled,has:has};
}));
