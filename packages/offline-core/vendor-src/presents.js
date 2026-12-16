/* SPDX-License-Identifier: GPL-3.0-only
 * Offline inbox. Producers enqueue into their own profile transaction; receiving
 * commits inventory, history and a retry receipt together. No synthetic grants.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'));
  else root.MagiaOfflinePresents=factory(root.MagiaOfflineGrowth);
}(this,function(growth){
  'use strict';
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function check(v,e){if(!v)throw Error(e);}
  function whole(v){return typeof v==='number'&&isFinite(v)&&v>=0&&Math.floor(v)===v&&v<=9007199254740991;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'present_quantity_overflow');return a+b;}
  function stamp(ms){check(whole(ms),'invalid_present_clock');return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function uuid(owner,key){
    var input=owner+'|present|'+key,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function box(p){var b=p.presentBox||{formatVersion:1,items:[],history:[],sources:[]};
    check(b.formatVersion===1&&Array.isArray(b.items)&&Array.isArray(b.history)&&Array.isArray(b.sources),'invalid_present_box');return b;}
  function master(c,k,id){var d=c.tables[k]&&c.tables[k][String(id)];check(d,'missing_present_master_'+k+'_'+id);return d;}
  function cardRule(c,id){var d=master(c,'card',id),cid=d.charaNo,r=c.ordinaryGacha&&c.ordinaryGacha.unlocks[String(cid)]||c.presents&&c.presents.unlocks&&c.presents.unlocks[String(cid)];
    // Original scene0 F2 Day3 receive row 3056: the three-star Mabayu card
    // unlocks these exact four sections, twelve quests and the default costume.
    // Older catalogs contain all masters/native data but omit this inbox rule.
    if(!r&&id===20093&&cid===2009){
      r={sectionIds:[320091,320092,320093,320094],
        questBattleIds:[3200911,3200912,3200913,3200921,3200922,3200923,3200931,3200932,3200933,3200941,3200942,3200943],
        defaultLive2dIds:['00'],maxRarity:'RANK_5'};
      r.sectionIds.forEach(function(sid){check(master(c,'section',sid).genericId===cid,'invalid_scene0_character_section');});
      r.questBattleIds.forEach(function(qid){check(r.sectionIds.indexOf(master(c,'questBattle',qid).sectionId)>=0,'invalid_scene0_character_quest');});
    }
    check(r&&c.battle&&c.battle.players[String(id)],'missing_present_card_native_or_unlocks');var ch=master(c,'chara',cid);
    // Original support-shop character Kuro is a true one-star initial card.
    var kuro=id===39001&&cid===3900&&d.rank==='RANK_1'&&r.maxRarity==='RANK_1';
    check(ch.defaultCardId===id&&(kuro||['RANK_2','RANK_3','RANK_4'].indexOf(d.rank)>=0),'unsupported_present_initial_card');
    r.sectionIds.forEach(function(id){master(c,'section',id);});r.questBattleIds.forEach(function(id){master(c,'questBattle',id);});r.defaultLive2dIds.forEach(function(id){master(c,'live2d',cid+':'+id);});return r;}
  function validateReward(c,r){check(r&&whole(r.quantity)&&r.quantity>0,'invalid_present_quantity');
    if(r.type==='RICHE')return;
    if(r.type==='CARD'){check(r.quantity===1,'present_card_must_be_individual');cardRule(c,r.id);return;}
    check(r.type==='ITEM'||r.type==='GIFT','unsupported_present_type');var d=master(c,r.type.toLowerCase(),r.id);
    check(r.type!=='ITEM'||d.itemType!=='BACKGROUND','present_unique_item_requires_contract');
  }
  function active(p,time,contentTime){var owner=p.state.gameUser.userId,ids={};return box(p).items.filter(function(r){
    check(r.userId===owner&&typeof r.id==='string'&&!ids[r.id],'invalid_present_owner_or_id');ids[r.id]=true;
    check(typeof r.presentDate==='string'&&typeof r.expiredAt==='string','invalid_present_date');var clock=time;if(r.clockKind!==undefined){check(r.clockKind==='historical'&&typeof contentTime==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(contentTime),'invalid_historical_present_clock');clock=contentTime;}return r.presentDate<=clock&&clock<=r.expiredAt;
  }).slice().sort(function(a,b){return a.presentDate>b.presentDate?-1:a.presentDate<b.presentDate?1:a.sequence-b.sequence;});}
  function token(p,rows){return uuid(p.state.gameUser.userId,'inbox|'+JSON.stringify(rows.map(function(r){return r.id;})));}
  function rewardOf(r){return {type:r.presentType,id:r.cardId||r.itemId||r.genericId,quantity:r.quantity};}
  function dto(p,c,r,history){
    var o=clone(r);delete o.userId;delete o.sequence;delete o.originType;delete o.clockKind;
    if(history){o.presentId=o.id;delete o.id;o.originType=r.originType;delete o.isNew;}
    else o.isNew=false;
    var k=o.presentType,d;
    if(k==='CARD'){d=master(c,'card',o.cardId);o.card=clone(d);o.chara=clone(master(c,'chara',d.charaNo));o.displayName=o.chara.name;}
    else if(k==='ITEM'){o.item=clone(master(c,'item',o.itemId));o.displayName=o.item.name;}
    else if(k==='GIFT'){o.gift=clone(master(c,'gift',o.genericId));o.displayName=o.gift.name;}
    else if(k==='RICHE')o.displayName='CC';
    else throw Error('unsupported_present_type');return o;
  }
  function page(p,c,params,ms,history,contentTime){
    var value=params.page===undefined?'1':String(params.page);check(/^[1-9][0-9]*$/.test(value)&&whole(Number(value)),'invalid_present_page');
    var time=stamp(ms),rows=history?box(p).history.slice().reverse():active(p,time,contentTime),size=history?100:50,start=(Number(value)-1)*size;
    check(whole(start),'invalid_present_page');var out={};
    out[history?'presentHistoryCount':'presentCount']=rows.length;out[history?'presentHistoryList':'presentList']=rows.slice(start,start+size).map(function(r){return dto(p,c,r,history);});
    if(!history)out.offlinePresentToken=token(p,rows);return out;
  }
  // Caller owns atomic persistence; a duplicate producer key is never reissued.
  function enqueue(profile,c,rewards,origin,ms,key,clockKind){
    check(typeof key==='string'&&key.length>0&&key.length<=512,'invalid_present_source_key');
    check(origin&&['OTHER','QUEST','GACHA','LOGIN_BONUS'].indexOf(origin.type)>=0&&typeof origin.comment==='string','invalid_present_origin');
    check(Array.isArray(rewards)&&rewards.length>0,'empty_present_rewards');rewards.forEach(function(r){validateReward(c,r);});
    check(clockKind===undefined||clockKind==='historical','invalid_present_clock_kind');
    var input=JSON.stringify(clockKind===undefined?[rewards,origin]:[rewards,origin,clockKind]),b=clone(box(profile)),existing=b.sources.filter(function(r){return r.key===key;});
    if(existing.length){check(existing.length===1&&existing[0].input===input,'present_source_key_conflict');return false;}
    var time=stamp(ms),expiry=stamp(ms+100*86400000).slice(0,10)+' 23:59:59',owner=profile.state.gameUser.userId,sequence=b.sources.length;
    rewards.forEach(function(reward,i){var id=uuid(owner,key+'|'+i);check(!b.items.concat(b.history).some(function(r){return r.id===id;}),'present_id_collision');
      var row={id:id,userId:owner,presentType:reward.type,quantity:reward.quantity,presentDate:time,expiredAt:expiry,presentComment:origin.comment,originType:origin.type,createdAt:time,sequence:sequence+i/rewards.length};
      if(clockKind)row.clockKind=clockKind;
      if(reward.type==='CARD')row.cardId=reward.id;else if(reward.type==='ITEM')row.itemId=reward.id;else if(reward.type==='GIFT')row.genericId=reward.id;b.items.push(row);
    });b.sources.push({key:key,input:input});profile.presentBox=b;return true;
  }
  function grantCard(c,s,delta,r,time){
    var owner=s.gameUser.userId,row;
    function remember(k,row,id){var list=delta[k]||(delta[k]=[]);if(!list.some(function(x){return x[id]===row[id];}))list.push(row);}
    function insert(k,row,id){var list=s[k]||(s[k]=[]);check(!list.some(function(x){return x[id]===row[id];}),'duplicate_present_inventory');list.push(row);remember(k,row,id);}
    function unlock(cid,rule){
      // A matching key only fulfils this grant if it identifies one row of the
      // recipient. Keep the gift pending rather than committing a partial grant.
      function alreadyOwned(list,matches){
        var found=false;
        list.forEach(function(row){if(matches(row)){
          check(row.userId===owner,'foreign_present_unlock');
          check(!found,'duplicate_present_unlock');found=true;
        }});
        return found;
      }
      rule.sectionIds.forEach(function(id){var list=s.userSectionList||(s.userSectionList=[]),d=master(c,'section',id);if(!alreadyOwned(list,function(r){return r.sectionId===id;}))insert('userSectionList',{userId:owner,sectionId:id,canPlay:d.genericIndex===1,cleared:false,createdAt:time},'sectionId');});
      rule.questBattleIds.forEach(function(id){var list=s.userQuestBattleList||(s.userQuestBattleList=[]);if(!alreadyOwned(list,function(r){return r.questBattleId===id;}))insert('userQuestBattleList',{userId:owner,questBattleId:id,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR',rewardDone:false,clearCount:0,maxDamage:0,createdAt:time},'questBattleId');});
      rule.defaultLive2dIds.forEach(function(id){var list=s.userLive2dList||(s.userLive2dList=[]);if(!alreadyOwned(list,function(r){return r.charaId===cid&&r.live2dId===id;})){var row={userId:owner,charaId:cid,live2dId:id};list.push(row);(delta.userLive2dList||(delta.userLive2dList=[])).push(row);}});
    }
        var card=master(c,'card',r.cardId),cid=card.charaNo,chara=master(c,'chara',cid),rule=cardRule(c,r.cardId),owned=s.userCharaList.filter(function(x){return x.charaId===cid;});
        check(owned.length<=1,'duplicate_owned_character');var a={type:'CARD',rarity:card.rank,cardId:card.cardId,attributeId:card.attributeId,charaId:cid,direction:card.rank==='RANK_4'?4:3,displayName:chara.name,isNew:!owned.length};if(chara.title)a.subDisplayName=chara.title;
        if(owned.length){check(owned[0].userId===owner,'foreign_present_character');owned[0].lbItemNum=add(owned[0].lbItemNum,1);remember('userCharaList',owned[0],'charaId');a.itemId='LIMIT_BREAK_CHARA';}
        else{var stat=growth.stats(card,1),uid=uuid(owner,'card|'+r.id);row={id:uid,userId:owner,cardId:card.cardId,displayCardId:card.cardId,revision:0,attack:stat.attack,defense:stat.defense,hp:stat.hp,level:1,experience:0,magiaLevel:1,enabled:true,createdAt:time};
          for(var i=1;i<=6;i++)row['customized'+i]=false;insert('userCardList',row,'id');
          check(s.userTotalForces.userId===owner,'foreign_present_forces');s.userTotalForces.totalForces=add(s.userTotalForces.totalForces,stat.attack+stat.defense+stat.hp);delta.userTotalForces=s.userTotalForces;
          insert('userCharaList',{userId:owner,charaId:cid,bondsTotalPt:0,userCardId:uid,lbItemNum:0,visualizable:true,commandVisualType:'CHARA',commandVisualId:card.miniCharaNo,live2dId:'00',createdAt:time,addendAttack:0,addendDefense:0,addendHp:0,addendAccelBonus:0,addendBlastBonus:0,addendChargeBonus:0,emotionSkillList:[]},'charaId');unlock(cid,rule);
        }return a;
  }
  function receive(saved,c,params,ms,hydrate,contentTime,copyForWrite){
    check(!saved.profile.battleSession,'battle_in_progress');var time=stamp(ms),all=params.receiveType==='ALL';
    check(Object.keys(params).every(function(k){return ['receiveType','presentId','_offlinePresentToken','timeStamp'].indexOf(k)>=0;}),'unexpected_present_parameter');
    var ids,key;
    if(all){check(params.presentId===undefined&&typeof params._offlinePresentToken==='string','present_all_snapshot_required');key='ALL|'+params._offlinePresentToken;}
    else{check(params.receiveType===undefined&&params._offlinePresentToken===undefined&&Array.isArray(params.presentId)&&params.presentId.length>0,'invalid_present_selection');
      ids=params.presentId.slice();check(ids.every(function(id,i){return typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&ids.indexOf(id)===i;}),'invalid_present_ids');ids.sort();key=JSON.stringify(ids);}
    var last=saved.profile.presentLast;
    if(last&&last.key===key&&last.revision===saved.revision)return {changed:false,body:clone(last.body)};
    var rows=active(saved.profile,time,contentTime);
    if(all){check(params._offlinePresentToken===token(saved.profile,rows),'stale_present_snapshot');ids=rows.map(function(r){return r.id;});}
    check(ids.length>0,'no_receivable_presents');var selected=ids.map(function(id){var found=rows.filter(function(r){return r.id===id;});check(found.length===1,'present_missing_expired_or_received');return found[0];});
    selected.forEach(function(r){validateReward(c,rewardOf(r));});
    var p=(typeof copyForWrite==='function'?copyForWrite:clone)(saved.profile),s=p.state,b=box(p),owner=s.gameUser.userId,delta={},animations=[];
    function remember(k,row,id){var list=delta[k]||(delta[k]=[]);if(!list.some(function(x){return x[id]===row[id];}))list.push(row);}
    selected.forEach(function(r){var kind=r.presentType,n=r.quantity,row,k,idKey,id;
      if(kind==='RICHE'){s.gameUser.riche=add(s.gameUser.riche,n);delta.gameUser=s.gameUser;}
      else if(kind==='ITEM'||kind==='GIFT'){
        k=kind==='ITEM'?'userItemList':'userGiftList';idKey=kind==='ITEM'?'itemId':'giftId';id=kind==='ITEM'?r.itemId:r.genericId;
        var list=s[k]||(s[k]=[]),found=list.filter(function(x){return x[idKey]===id;});check(found.length<=1,'duplicate_present_inventory');row=found[0];
        if(!row){row={userId:owner,quantity:0,createdAt:time};row[idKey]=id;if(kind==='ITEM'){row.environmentId='COMMON';row.total=0;}list.push(row);}
        check(row.userId===owner&&(kind!=='ITEM'||row.environmentId===undefined||row.environmentId==='COMMON'),'foreign_present_inventory');row.quantity=add(row.quantity,n);remember(k,row,idKey);
      }else{
        animations.push(grantCard(c,s,delta,r,time));
      }
      var history=clone(r);history.createdAt=r.clockKind==='historical'?contentTime:time;b.history.push(history);
    });
    b.items=b.items.filter(function(r){return ids.indexOf(r.id)<0;});p.presentBox=b;
    var body={resultCode:'success'};Object.keys(delta).forEach(function(k){body[k]=hydrate(k,delta[k],c);});
    if(animations.length)body.gachaAnimation={direction1:1,direction2:1,direction3:1,gachaResultList:animations};
    p.presentLast={key:key,revision:saved.revision+1,body:clone(body)};return {changed:true,profile:p,body:body};
  }
  return {page:page,receive:receive,enqueue:enqueue,cardRule:cardRule,grantCard:grantCard};
}));
