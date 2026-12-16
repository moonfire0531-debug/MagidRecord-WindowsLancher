/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineDoppelMissions=factory();
}(this,function(){
  'use strict';
  var KEY='userDoppelChallengeList',OWN=Object.prototype.hasOwnProperty;
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function check(v,code){if(!v)throw Error(code);}
  function whole(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v&&v>=0&&v<=9007199254740991;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'invalid_doppel_reward_balance');return a+b;}
  function validTime(s){return typeof s==='string'&&/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/.test(s)&&isFinite(Date.parse(s.replace(/\//g,'-').replace(' ','T')+'Z'));}
  function time(ms){check(whole(ms),'invalid_doppel_clock');return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function enabled(c){return !!(c.missions&&c.missions.doppel);}
  function rules(c){var r=c.missions&&c.missions.doppel;check(r&&r.formatVersion===1&&Array.isArray(r.ids),'doppel_catalog_unavailable');return r;}
  function definition(c,id,members){
    var r=rules(c);check(whole(id)&&id>0&&(members||r.ids).indexOf(id)>=0,'unknown_doppel_challenge');
    var d=c.tables.challenge[String(id)];
    check(d&&d.id===id&&whole(d.charaNo)&&d.charaNo>0&&whole(d.count)&&d.count>0&&/^\d+$/.test(d.parameter),'invalid_doppel_definition');return d;
  }
  function owned(rows,owner){
    check(Array.isArray(rows),'invalid_doppel_state');
    rows.forEach(function(r){check(r&&r.userId===owner,'invalid_doppel_owner');});return rows;
  }
  function indexes(s,c){
    var owner=s.gameUser.userId,cards={},characters={},sections={},doppels={},relevant=rules(c).cardChara;
    check(relevant&&typeof relevant==='object','missing_doppel_card_index');
    owned(s.userCardList||[],owner).forEach(function(r){
      // A historical profile may contain cards outside this challenge catalog.
      // They do not participate in these predicates and must not block the page.
      if(!OWN.call(relevant,r.cardId))return;
      var master=c.tables.card[String(r.cardId)];check(master&&master.charaNo===relevant[r.cardId],'missing_doppel_card_master');
      (cards[r.cardId]||(cards[r.cardId]=[])).push(r);
    });
    owned(s.userCharaList||[],owner).forEach(function(r){check(!OWN.call(characters,r.charaId),'duplicate_doppel_character');characters[r.charaId]=r;});
    owned(s.userSectionList||[],owner).forEach(function(r){check(!OWN.call(sections,r.sectionId),'duplicate_doppel_section');sections[r.sectionId]=r;});
    owned(s.userDoppelList||[],owner).forEach(function(r){doppels[r.doppelId]=true;});
    return {cards:cards,characters:characters,sections:sections,doppels:doppels};
  }
  function count(d,index,c){
    var parameter=Number(d.parameter),r=rules(c),cards=index.cards[parameter]||[],n=0,chara=index.characters[d.charaNo];
    if(d.bean==='GET_CHARA')return chara?1:0;
    if(d.bean==='CARD_EPISODE_LEVEL_UP'){
      if(!chara)return 0;
      check(whole(chara.bondsTotalPt)&&Array.isArray(r.episodeThresholds)&&r.episodeThresholds.length===5,'invalid_doppel_episode');
      r.episodeThresholds.forEach(function(p){if(chara.bondsTotalPt>=p)n++;});return n;
    }
    if(d.bean==='OPEN_DOPPEL'){
      var id=r.doppelIdByChara[String(parameter)];check(whole(id)&&id>0,'missing_doppel_identity');return index.doppels[id]?1:0;
    }
    if(d.bean==='CLEAR_CHARA_STORY')return index.sections[parameter]&&index.sections[parameter].cleared===true?1:0;
    if(d.bean==='MAGIA_LEVEL_UP'||d.bean==='EVOLVE_CARD'){
      Object.keys(index.cards).forEach(function(id){
        var master=c.tables.card[id];if(master.charaNo!==d.charaNo)return;
        index.cards[id].forEach(function(card){
          if(d.bean==='MAGIA_LEVEL_UP'){check(whole(card.magiaLevel),'invalid_doppel_magia');n=Math.max(n,card.magiaLevel);}
          else if(Number(master.rank.slice(-1))>Number(c.tables.card[String(parameter)].rank.slice(-1)))n=1;
        });
      });return n;
    }
    cards.forEach(function(card){
      if(d.bean==='CUSTOMIZE_CARD'){
        var slots=0;for(var i=1;i<=6;i++)if(card['customized'+i]===true)slots++;n=Math.max(n,slots);
      }else if(d.bean==='CARD_LEVEL_MAX'){
        var cap=r.cardMaxLevel[c.tables.card[String(parameter)].rank];check(whole(cap)&&cap>0&&whole(card.level),'invalid_doppel_level');if(card.level>=cap)n=1;
      }else check(false,'unsupported_doppel_producer');
    });
    check(d.bean==='CUSTOMIZE_CARD'||d.bean==='CARD_LEVEL_MAX','unsupported_doppel_producer');return n;
  }
  function project(profile,c,ms,ownedProjection){
    if(!enabled(c))return profile;
    var p=ownedProjection===true?profile:clone(profile),s=p.state,stamp=time(ms),index=indexes(s,c),prior={},seen={};
    // Repeated indexOf on a compact master boxes IDs on every access.
    // Take a dense snapshot for this pass only; keep strict ID checks.
    var members=rules(c).ids.slice();
    owned(s[KEY]||[],s.gameUser.userId).forEach(function(row){
      definition(c,row.challengeId,members);check(!OWN.call(prior,row.challengeId)&&whole(row.clearedCount),'invalid_doppel_progress');
      ['clearedAt','receivedAt'].forEach(function(k){check(row[k]===undefined||validTime(row[k]),'invalid_doppel_timestamp');});
      prior[row.challengeId]=row;
    });
    s[KEY]=rules(c).ids.map(function(id){
      check(!OWN.call(seen,id),'duplicate_doppel_definition');seen[id]=true;
      var d=definition(c,id,members),row=prior[id]||{userId:s.gameUser.userId,challengeId:id,clearedCount:0};
      // Retain imported achievements/receipts even if an old save omits an
      // already-evolved disabled card. Unreceived tasks never grant inventory.
      row.clearedCount=Math.max(row.clearedCount,count(d,index,c),row.receivedAt?d.count:0);
      if(row.clearedCount>=d.count&&!row.clearedAt)row.clearedAt=stamp;
      row.update=false;delete row.challenge;return row;
    });return p;
  }
  function advance(p,c,ms){
    if(!enabled(c))return;
    // Projection reads the other state fields, and only edits challenge rows.
    // Keep those rows private until every definition/count check succeeds;
    // an exception leaves the caller's profile and history untouched.
    var view={state:{}};Object.keys(p.state).forEach(function(k){
      Object.defineProperty(view.state,k,{value:p.state[k],writable:true,enumerable:true,configurable:true});
    });
    view.state[KEY]=clone(p.state[KEY]||[]);
    p.state[KEY]=project(view,c,ms,true).state[KEY];
  }
  // The support draw creates this shared item without an environment field.
  // Accept only its original four-field row and its matching saved draw.
  function fromSupportDraw(p,c,row,id){
    if(id!=='COMPOSE_ITEM_ALL_PP'||row.userId!==p.state.gameUser.userId||
       Object.keys(row).sort().join(',')!=='createdAt,itemId,quantity,userId'||
       !validTime(row.createdAt))return false;
    var receipts=p.supportGacha&&p.supportGacha.receipts,pools=c.supportObservedGacha&&c.supportObservedGacha.pools;
    return !!pools&&Array.isArray(receipts)&&receipts.some(function(r){
      if(!r||r.createdAt!==row.createdAt||!r.schedule||r.schedule.id!==r.scheduleId||
         r.schedule.gachaType!=='NORMAL'||!OWN.call(pools,r.scheduleId))return false;
      var list=r.animation&&r.animation.gachaResultList,slots=r.beanKind==='NORMAL'?1:r.beanKind==='NORMAL10'?10:0;
      return slots>0&&Array.isArray(list)&&list.length===slots&&list.some(function(x){
        return x&&x.type==='ITEM'&&x.itemId===id&&x.rarity==='RANK_3';
      });
    });
  }
  // The 100-level progress preset stores these shared balances as two zero
  // platform amounts, without environmentId. Credit the existing row, not
  // a second balance. Paid stones and platform-specific balances are distinct.
  function sharedRewardRow(row,id,master){
    return (id==='COMPOSE_ITEM_ALL_PP'||id==='CURE_AP'||id==='PRESENTED_MONEY')&&
      master.itemCode===id&&((id==='PRESENTED_MONEY')===(master.itemType==='MONEY'))&&
      Object.keys(row).sort().join(',')==='androidQuantity,iosQuantity,itemId,quantity,total,userId'&&
      row.androidQuantity===0&&row.iosQuantity===0&&whole(row.total);
  }
  function apply(saved,c,params,ms,hydrate){
    check(!saved.profile.battleSession,'battle_in_progress');
    check(Object.keys(params).every(function(k){return k==='challengeId'||k==='timeStamp';}),'unexpected_doppel_parameter');
    var d=definition(c,params.challengeId),p=project(saved.profile,c,ms),s=p.state,stamp=time(ms);
    var row=s[KEY].filter(function(x){return x.challengeId===d.id;})[0];
    check(row&&row.clearedCount>=d.count,'doppel_mission_not_claimable');
    check(Array.isArray(d.rewardList)&&d.rewardList.length===1,'invalid_doppel_reward');
    var code=String(d.rewardCodes||''),item=/^ITEM_(.+)_(\d+)$/.exec(code),gift=/^GIFT_(\d+)_(\d+)$/.exec(code),riche=/^RICHE_(\d+)$/.exec(code);
    check(item||gift||riche,'unsupported_doppel_reward');
    var match=item||gift||riche,quantity=Number(match[riche?1:2]),reward=d.rewardList[0],body={},already=!!row.receivedAt;
    check(whole(quantity)&&quantity>0&&reward.quantity===quantity,'invalid_doppel_reward_quantity');
    if(riche){
      check(reward.presentType==='RICHE','doppel_reward_mismatch');check(whole(s.gameUser.riche),'invalid_doppel_reward_balance');
      if(!already)s.gameUser.riche=add(s.gameUser.riche,quantity);
      body.gameUser=hydrate('gameUser',s.gameUser,c);
    }else{
      var key=item?'userItemList':'userGiftList',idKey=item?'itemId':'giftId',id=item?match[1]:Number(match[1]),master=c.tables[item?'item':'gift'][String(id)];
      check(master&&reward.presentType===(item?'ITEM':'GIFT')&&(item?reward.itemId===id:reward.genericId===id),'doppel_reward_mismatch');
      var rows=owned(s[key],s.gameUser.userId).filter(function(x){return x[idKey]===id;});check(rows.length<=1,'duplicate_doppel_reward');
      var balance=rows[0];
      if(!balance){balance={userId:s.gameUser.userId,quantity:0};balance[idKey]=id;
        if(item){balance.environmentId='COMMON';balance.total=0;balance.createdAt=stamp;}
        if(!already)s[key].push(balance);
      }
      check(whole(balance.quantity)&&(!item||balance.environmentId==='COMMON'||sharedRewardRow(balance,id,master)||fromSupportDraw(p,c,balance,id)),'invalid_doppel_reward_balance');
      if(!already)balance.quantity=add(balance.quantity,quantity);
      body[key]=hydrate(key,[balance],c);
    }
    // A retried claim returns the current balance, not a stale cached delta.
    // The receipt and reward become visible in the same profile-bank commit.
    if(already)return {changed:false,body:body};
    row.receivedAt=stamp;return {changed:true,profile:p,body:body};
  }
  return {enabled:enabled,project:project,advance:advance,apply:apply};
}));
