/* SPDX-License-Identifier: GPL-3.0-only
 * Pure AP projection, with debit persisted in the native/get transaction.
 * Page reads never write; overflow from rank rewards is retained.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineAP=factory();
}(this,function(){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function nat(x){if(typeof x!=='number'||!isFinite(x)||Math.floor(x)!==x||x<0||x>9007199254740991)throw Error('invalid_ap_value');return x;}
  function one(rows,id){var a=rows.filter(function(r){return r.statusId===id;});if(a.length!==1)throw Error('missing_or_duplicate_ap_status');return a[0];}
  function time(ms){return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function statuses(state,catalog,now){
    var rows=clone(state.userStatusList),rule=catalog.battle&&catalog.battle.apRule;
    if(!rule)return rows;
    if(rule.policy!=='periodic-ap-v1'||rule.checkPeriod!==5||rule.periodicPoint!==1)throw Error('unsupported_ap_rule');
    nat(now);var ap=one(rows,'ACP'),max=nat(one(rows,'MAX_ACP').point),point=nat(ap.point),period=rule.checkPeriod*60000;
    var prior=Date.parse(String(ap.checkedAt).replace(/\//g,'-').replace(' ','T')+'Z');
    if(!isFinite(prior))throw Error('invalid_ap_checked_at');
    ap.checkPeriod=rule.checkPeriod;ap.periodicPoint=rule.periodicPoint;
    if(point>=max){ap.checkedAt=time(now);return rows;}
    // A wall-clock rollback does not grant points or move the accrual anchor backward.
    var count=Math.max(0,Math.floor((now-prior)/period));
    ap.point=Math.min(max,point+count*rule.periodicPoint);
    ap.checkedAt=time(ap.point>=max?now:prior+count*period);
    return rows;
  }
  function requireCost(state,catalog,cost,now){
    nat(cost);var rows=statuses(state,catalog,now);
    if(one(rows,'ACP').point<cost)throw Error('insufficient_ap');return rows;
  }
  function debit(state,catalog,cost,now){
    var rows=requireCost(state,catalog,cost,now);one(rows,'ACP').point-=cost;
    state.userStatusList=rows;return clone(rows);
  }
  function useBpItem(saved,catalog,params,now,hydrate,bpStatuses){
    // ArenaBpCureView uses the same item endpoint but restores BP to its cap,
    // not AP-style additive overflow. The caller publishes one bank/head save.
    if(params.itemId!=='CURE_BP'||params.num!==1||!Object.keys(params).every(function(k){return k==='itemId'||k==='num'||k==='timeStamp';}))
      throw Error('invalid_item_payload');
    if(saved.profile.battleSession)throw Error('battle_in_progress');
    var profile=clone(saved.profile),s=profile.state,uid=s.gameUser.userId;
    var items=(s.userItemList||[]).filter(function(r){return r.itemId==='CURE_BP';});
    if(items.length!==1||items[0].userId!==uid||typeof items[0].quantity!=='number'||
        !isFinite(items[0].quantity)||items[0].quantity%1!==0||items[0].quantity<1||items[0].quantity>9007199254740991)
      throw Error('insufficient_item');
    // Reuse Mirrors' natural recovery and strict status ownership/time checks.
    var rows=bpStatuses(s,catalog,now),bp=one(rows,'BTP'),max=one(rows,'MAX_BTP').point;
    if(bp.point>=max)throw Error('item_effect_limit');
    bp.point=max;
    var prior=Date.parse(bp.checkedAt.replace(/\//g,'-').replace(' ','T')+'Z');
    bp.checkedAt=time(Math.max(now,prior));items[0].quantity--;s.userStatusList=rows;
    var body={resultCode:'success',userStatusList:clone(rows),userItemList:hydrate('userItemList',items,catalog)};
    return {profile:profile,body:body,changed:true};
  }
  function useMoney(saved,catalog,now,hydrate){
    // APPopup's ITEM_TYPE=1 command buys one MAX_AP refill for five stones.
    // Its original calcExpendStone contract spends free stones before paid.
    if(saved.profile.battleSession)throw Error('battle_in_progress');
    var profile=clone(saved.profile),s=profile.state,owner=s.gameUser.userId;
    var rows=statuses(s,catalog,now),ap=one(rows,'ACP'),cap=one(rows,'MAX_ACP');
    if(ap.userId!==owner||cap.userId!==owner||nat(cap.point)===0)throw Error('missing_item_status');
    var point=nat(ap.point),max=cap.point;
    if(point>=max*3)throw Error('item_effect_limit');
    nat(point+max);
    function balance(id){
      var items=(s.userItemList||[]).filter(function(r){return r.itemId===id;});
      if(items.length>1)throw Error('duplicate_ap_money_balance');
      if(!items.length)return null;
      var r=items[0];
      if(r.userId!==owner)throw Error('invalid_ap_money_balance');
      nat(r.quantity);
      // Imported Android wallets predate environmentId. Only the observed
      // Android-only shape is shared with the local simulated stone shop.
      var legacy=r.environmentId===undefined&&r.iosQuantity===0&&
        typeof r.androidQuantity==='number'&&isFinite(r.androidQuantity)&&
        r.androidQuantity%1===0&&r.androidQuantity>=0&&r.androidQuantity<=r.quantity&&
        (id==='MONEY'||r.androidQuantity===0);
      if(r.environmentId!=='COMMON'&&!legacy)throw Error('invalid_ap_money_environment');
      return r;
    }
    var free=balance('PRESENTED_MONEY'),paid=balance('MONEY'),used=Math.min(free?free.quantity:0,5),rest=5-used,changed=[];
    if(rest>(paid?paid.quantity:0))throw Error('insufficient_ap_stones');
    function debit(row,n){if(!n)return;row.quantity-=n;
      if(row.itemId==='MONEY'&&row.environmentId===undefined)row.androidQuantity=Math.max(0,row.androidQuantity-n);
      changed.push(row);
    }
    debit(free,used);debit(paid,rest);ap.point=point+max;
    if(ap.point>=max)ap.checkedAt=time(now);s.userStatusList=rows;
    return {profile:profile,changed:true,body:{resultCode:'success',userStatusList:clone(rows),userItemList:hydrate('userItemList',changed,catalog)}};
  }
  function questCost(catalog,quest,cleared,definition){
    var native=definition.native,cost=nat(native.scenario.cost);
    // Preserve accepted tutorial/free-first-clear behavior. A new consume type
    // is never admitted merely because its captured native body has a cost.
    if(quest.consumeType==='FREE_AT_NOT_CLEAR'){
      if((!cleared&&cost!==0)||(cleared&&(native.battleType!=='QUEST'||cost<=0||!catalog.battle.apRule)))
        throw Error('quest_cost_rule_not_implemented');
      return cost;
    }
    var rule=definition.costRule,victory=definition.victoryRule;
    if(quest.consumeType==='ITEM'&&rule&&rule.policy==='tower-original-item-cost-configured-earn-v1'){
      var tower=catalog.eventTower&&catalog.eventTower.events[String(quest.eventId)];
      if(!tower||tower.calendarKey!==rule.calendarKey||[1003,1007,1035,1036].indexOf(tower.event.eventId)<0||tower.event.eventId!==quest.eventId||tower.routesEnabled!==true||
          tower.questIds.indexOf(quest.questBattleId)<0||rule.eventId!==quest.eventId||
          rule.questBattleId!==quest.questBattleId||quest.useItemId!==tower.keyRule.itemId||
          rule.itemId!==quest.useItemId||rule.itemCost!==quest.needItemNum||nat(rule.itemCost)<=0||
          native.scenario.questType!=='TOWER'||native.battleType!=='QUEST'||cost!==0)
        throw Error('tower_item_cost_contract_mismatch');
      // The separate, frozen item debit is committed only with native/get.
      return 0;
    }
    if(quest.consumeType==='ITEM'&&rule&&rule.policy==='daily-tower-reference-key-cost-v1'){
      var e=catalog.dailyTowerEvents&&catalog.dailyTowerEvents[1216];
      if(!e||!e.keyRule||e.keyRule.policy!=='seaside1216-reference-dual-currency-v1'||quest.eventId!==1216||
          !e.quests[quest.questBattleId]||rule.eventId!==1216||rule.questBattleId!==quest.questBattleId||
          quest.useItemId!==e.keyRule.itemId||rule.itemId!==quest.useItemId||rule.itemCost!==quest.needItemNum||
          nat(rule.itemCost)<=0||!quest.cnSeasideKeyCost||quest.cnSeasideKeyCost.quantity!==rule.itemCost||
          quest.ap!==0||native.scenario.questType!=='DAILYTOWER'||native.battleType!=='QUEST'||cost!==0)
        throw Error('daily_tower_key_cost_contract');
      return 0;
    }
    var aquarium=quest.eventId===1107&&rule&&rule.policy==='aquarium1107-stage-ticket-v1';
    var rerun=(quest.eventId===1081||quest.eventId===1117||quest.eventId===1124||quest.eventId===1127)&&rule&&rule.policy==='rerun-stage-ticket-cost-v1';
    var summer=(quest.eventId===1135||quest.eventId===1136||quest.eventId===1137)&&rule&&rule.policy==='summer2021-stage-ticket-v1';
    var winter=(quest.eventId===1120||quest.eventId===1121)&&rule&&rule.policy==='winter-stage-ticket-cost-v1';
    var sakura=quest.eventId===1054&&rule&&rule.policy==='sakura1054-ticket-cost-v1';
    if(quest.consumeType==='ITEM'&&rule&&(aquarium||summer||winter||sakura||rerun||rule.policy==='daily-tower1040-configured-key-cost-v1')){
      var eid=sakura?1054:(aquarium||summer||winter||rerun)?quest.eventId:1040,expected=aquarium?'aquarium1107-original-ticket-v1':summer?'summer2021-original-ticket-v1':winter?'winter-daily-original-tickets-v1':sakura?'sakura1054-original-entry-v1':rerun?'daily-tower-rerun-tickets-v1':'daily-tower1040-source-bound-ticket-v1';
      var entry=catalog.dailyTowerEvents&&catalog.dailyTowerEvents[eid];
      // These exact rerun Endless masters combine an item cost with native NO_CONTINUE.
      // Do not infer that contract from a presentation flag or from other daily tower entries.
      var er=rerun&&((eid===1117&&quest.sectionId===511750)||(eid===1127&&quest.sectionId===512750))&&
          quest.sectionIndex>=1&&quest.sectionIndex<=3&&Math.floor(quest.sectionIndex)===quest.sectionIndex&&
          quest.questBattleId===quest.sectionId*10+quest.sectionIndex&&quest.questBattleType==='ENDLESS'&&quest.recordType==='TURN'&&
          quest.needItemNum===5&&quest.cnDailyTowerKeyCost&&quest.cnDailyTowerKeyCost.originalQuestBattleId===quest.questBattleId&&
          catalog.tables.section[quest.sectionId]&&catalog.tables.section[quest.sectionId].eventId===eid&&
          catalog.tables.section[quest.sectionId].parameter==='DAILYTOWERTYPE=ENDLESSCHALLENGE';
      var winterEnd=winter&&((eid===1120&&quest.sectionId===512098)||(eid===1121&&quest.sectionId===512198))&&
          quest.sectionIndex>=1&&quest.sectionIndex<=3&&Math.floor(quest.sectionIndex)===quest.sectionIndex&&
          quest.questBattleId===quest.sectionId*10+quest.sectionIndex&&quest.questBattleType==='ENDLESS'&&quest.recordType==='TURN'&&
          quest.needItemNum===5&&quest.cnDailyTowerKeyCost&&quest.cnDailyTowerKeyCost.originalQuestBattleId===(eid===1120?5120500:5121600)+quest.sectionIndex&&
          catalog.tables.section[quest.sectionId]&&catalog.tables.section[quest.sectionId].eventId===eid&&
          catalog.tables.section[quest.sectionId].parameter==='DAILYTOWERTYPE=ENDLESSCHALLENGE';
      var summerEnd=summer&&eid===1137&&quest.sectionId===513798&&quest.sectionIndex>=1&&quest.sectionIndex<=3&&
          Math.floor(quest.sectionIndex)===quest.sectionIndex&&quest.questBattleId===5137980+quest.sectionIndex&&
          quest.questBattleType==='ENDLESS'&&quest.recordType==='TURN'&&quest.needItemNum===5&&
          quest.cnDailyTowerKeyCost&&quest.cnDailyTowerKeyCost.originalQuestBattleId===5137500+quest.sectionIndex&&
          catalog.tables.section[513798]&&catalog.tables.section[513798].eventId===eid&&catalog.tables.section[513798].parameter==='DAILYTOWERTYPE=ENDLESSCHALLENGE';
      if(!entry||!entry.keyRule||entry.keyRule.policy!==expected||quest.eventId!==eid||
          !entry.quests[quest.questBattleId]||rule.eventId!==eid||rule.questBattleId!==quest.questBattleId||
          quest.useItemId!==entry.keyRule.itemId||rule.itemId!==quest.useItemId||rule.itemCost!==quest.needItemNum||
          nat(rule.itemCost)<=0||!quest.cnDailyTowerKeyCost||quest.cnDailyTowerKeyCost.policy!==entry.keyRule.policy||quest.cnDailyTowerKeyCost.quantity!==rule.itemCost||
          quest.ap!==0||native.scenario.questType!=='DAILYTOWER'||native.battleType!==((er||winterEnd||summerEnd)?'NO_CONTINUE':'QUEST')||cost!==0)
        throw Error('daily_tower1040_key_cost_contract');
      return 0;
    }
    // Preserve the archived no-victory-animation mode only for a matching
    // survival contract; the presentation flag alone must not admit a quest.
    var noWinAction=native.battleType==='NO_WIN_ACTION'&&victory&&
      victory.policy==='survive-turn-limit-v1'&&victory.questBattleId===quest.questBattleId&&
      typeof victory.turnLimit==='number'&&isFinite(victory.turnLimit)&&
      Math.floor(victory.turnLimit)===victory.turnLimit&&victory.turnLimit>0&&
      quest.limitTurn===victory.turnLimit&&native.scenario.limitTurn===victory.turnLimit&&
      native.scenario.questType==='MAIN'&&catalog.tables.section[String(quest.sectionId)]&&
      catalog.tables.section[String(quest.sectionId)].questType==='MAIN';
    if(rule&&rule.policy==='mirror-finale-zero-ap-v1'&&definition.mirrorFinale===quest.questBattleId-1033050&&definition.mirrorFinale>=1&&definition.mirrorFinale<=6&&rule.questBattleId===quest.questBattleId&&quest.sectionId===103305&&quest.consumeType==='NORMAL'&&catalog.tables.section[103305].ap===0&&(quest.ap===undefined||quest.ap===0)&&native.battleType==='NO_CONTINUE'&&cost===0)return 0;
    if(quest.consumeType!=='NORMAL'||!rule||rule.policy!=='normal-base-ap-v1'||
        rule.questBattleId!==quest.questBattleId||!catalog.battle.apRule||
        (native.battleType!=='QUEST'&&native.battleType!=='NO_CONTINUE'&&!noWinAction))
      throw Error('quest_cost_rule_not_implemented');
    var hasOverride=Object.prototype.hasOwnProperty.call(quest,'ap');
    var section=catalog.tables.section[String(quest.sectionId)];
    if(!hasOverride&&!section)throw Error('missing_quest_cost_section');
    var expected=nat(hasOverride?quest.ap:section.ap);
    if(expected<=0||rule.basis!==(hasOverride?'quest':'section')||
        rule.baseCost!==expected||cost!==expected)throw Error('quest_cost_evidence_mismatch');
    // NORMAL charges on first attempts and repeats alike. Campaign discounts
    // require their own proven adapter, not a fallback to a historical cost.
    return cost;
  }
  // Ticket earnings use the quest's ordinary cost when the first battle is free.
  // Never charge that cost: AP debit continues to use the admitted usedAp.
  function ticketBasis(a,section){
    if(a.usedAp!==0)return a.usedAp;
    var q=a.quest;
    if(!section||q.consumeType!=='FREE_AT_NOT_CLEAR'||
       (q.questBattleType!=='NORMAL'&&q.questBattleType!=='HARD')||
       !a.native||!Array.isArray(a.native.waveList)||!a.native.waveList.length)return 0;
    var n=Object.prototype.hasOwnProperty.call(q,'ap')?q.ap:section.ap;
    return typeof n==='number'&&isFinite(n)&&n>0&&Math.floor(n)===n?n:0;
  }
  return {ticketBasis:ticketBasis,statuses:statuses,requireCost:requireCost,debit:debit,questCost:questCost,useBpItem:useBpItem,useMoney:useMoney};
}));
