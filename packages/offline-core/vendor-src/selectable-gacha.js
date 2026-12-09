/* SPDX-License-Identifier: GPL-3.0-only
 * Source-backed selectable pickup, date-accrued quota and published odds.
 * Ownership and receipt writes reuse the existing atomic lottery transaction.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineSelectableGacha=factory();
}(this,function(){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function check(x,code){if(!x)throw Error(code);}
  function integer(x){return typeof x==='number'&&isFinite(x)&&Math.floor(x)===x&&x>0&&x<=9007199254740991;}
  function has(catalog,id){return !!(integer(id)&&catalog.selectableGacha&&catalog.selectableGacha.pools&&Object.prototype.hasOwnProperty.call(catalog.selectableGacha.pools,String(id)));}
  function pool(catalog,id){
    check(has(catalog,id),'unsupported_selectable_gacha');
    var p=catalog.selectableGacha.pools[String(id)];
    check(p.schedule.id===id&&((p.schedule.gachaType==='SELECTABLE_PICKUP'&&['published-selected-card-weights-v1','configured-selected-card-weights-v1','original-guaranteed-choice-v1'].indexOf(p.policy)>=0)||(p.schedule.gachaType==='SELECTABLE_MEMORIA_PICKUP'&&p.policy==='source-listed-four-memoria-v1')),'invalid_selectable_gacha_catalog');
    return p;
  }
  function stamp(value){
    check(typeof value==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(value),'invalid_gacha_clock');
    var d=new Date(value.replace(/\//g,'-').replace(' ','T')+'Z');
    check(isFinite(d.getTime())&&d.toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')===value,'invalid_gacha_clock');return d.getTime();
  }
  function period(p,time){var t=stamp(time);check(t>=stamp(p.schedule.startAt)&&t<=stamp(p.schedule.endAt),'gacha_outside_period');}
  function group(profile,p){
    var rows=(profile.state.userGachaGroupList||[]).filter(function(x){return x.gachaGroupId===p.schedule.gachaGroupId;});
    check(rows.length<=1,'duplicate_gacha_group');
    if(rows.length)check(rows[0].userId===profile.state.gameUser.userId,'invalid_gacha_group_owner');
    return rows[0];
  }
  function memoria(p){return p.policy==='source-listed-four-memoria-v1';}
  function noFreeQuota(p){return p.drawRules&&p.drawRules.quotaPolicy==='no-free-quota-announced-v1';}
  function validPieces(p,ids){
    check(Array.isArray(ids)&&ids.length===4,'selectable_memoria_four_required');
    var seen={};ids.forEach(function(id){check(integer(id)&&p.selectablePieceIds.indexOf(id)>=0&&!seen[id],'invalid_selected_memoria');seen[id]=true;});
  }
  function pieces(p,g){
    check(g&&g.currentScheduleId===p.schedule.id&&typeof g.pieceIds==='string'&&/^[1-9][0-9]*(,[1-9][0-9]*){3}$/.test(g.pieceIds),'selectable_memoria_required');
    var ids=g.pieceIds.split(',').map(Number);validPieces(p,ids);return ids;
  }
  function validCard(p,id){check(integer(id)&&p.selectableCardIds.indexOf(id)>=0,'invalid_selected_character');}
  // The replaced ordinary simulations had no actual pity and shuffled its ten outcomes.
  // On first choice only, credit provable trailing misses, never a guessed order
  // inside a mixed legacy ten or an amount inferred from currency. Keep the old group.
  function priorOrdinaryMisses(p,profile){
    var id=p.schedule.id,legacyId=1900000000+id;
    if(!p.reconstruction||!(id===755&&p.schedule.gachaGroupId===1600000755&&p.reconstruction.policy==='madoka-fourth-14-only-v1'||
         id===216&&p.schedule.gachaGroupId===1600000216&&p.reconstruction.policy==='monogatari-choice-20190228-v1'))return 0;
    var owner=profile.state.gameUser.userId,gs=(profile.state.userGachaGroupList||[]).filter(function(g){return g.gachaGroupId===legacyId;});
    if(gs.length!==1||gs[0].userId!==owner||gs[0].currentScheduleId!==id||!integer(gs[0].totalCount))return 0;
    var expect=gs[0].totalCount,credit=0,rs=profile.ordinaryGacha&&profile.ordinaryGacha.receipts||[];
    for(var i=rs.length-1;i>=0&&expect>0&&credit<99;i--){
      var r=rs[i];if(r.scheduleId!==id)continue;
      var a=r.animation,old=a&&a.userGachaGroup,ls=a&&a.gachaResultList,len=r.beanKind==='RARE10'?10:r.beanKind==='RARE'?1:0;
      if(!len||!r.schedule||r.schedule.id!==id||r.schedule.gachaType!=='RARE'||!old||old.gachaGroupId!==legacyId||
         old.userId!==owner||old.totalCount!==expect||!Array.isArray(ls)||ls.length!==len||expect<len)break;
      if(ls.some(function(x){return !x||['CARD','PIECE'].indexOf(x.type)<0||!/^RANK_[2-4]$/.test(x.rarity)||x.type==='CARD'&&x.rarity==='RANK_4';}))break;
      credit+=len;expect-=len;
    }
    return Math.min(99,credit);
  }
  function select(saved,catalog,params,time,contentTime){
    var p=pool(catalog,params.gachaScheduleId);period(p,contentTime);stamp(time);
    if(memoria(p)){check(params.cardId===undefined,'unexpected_selected_character');validPieces(p,params.pieceIdList);}
    else {check(params.pieceIdList===undefined,'unexpected_selected_memoria');validCard(p,params.cardId);}
    check(!saved.profile.battleSession,'battle_in_progress');
    if(p.policy==='original-guaranteed-choice-v1')check(counter(saved.profile,p.schedule.gachaKindList[0]).totalCount<p.schedule.gachaKindList[0].times,'only_gacha_already_used');
    var old=group(saved.profile,p);
    if(old&&(memoria(p)?old.pieceIds===params.pieceIdList.join(','):old.cardId===params.cardId)&&old.currentScheduleId===p.schedule.id)
      return {changed:false,body:{resultCode:'success',userGachaGroup:clone(old)}};
    var profile=clone(saved.profile),s=profile.state,g=group(profile,p);
    if(!g){
      g={userId:s.gameUser.userId,gachaGroupId:p.schedule.gachaGroupId,count:0,paid:0,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0,currentScheduleId:p.schedule.id,resetCount:0,createdAt:time};
      if(p.schedule.id===755||p.schedule.id===216)g.count=priorOrdinaryMisses(p,profile);
      if(!s.userGachaGroupList)s.userGachaGroupList=[];s.userGachaGroupList.push(g);
    }
    // The archive confirms reselection preserves accumulated pity/counters.
    // Never import a captured owner, balance, counter or selection.
    if(memoria(p))g.pieceIds=params.pieceIdList.join(',');else g.cardId=params.cardId;g.currentScheduleId=p.schedule.id;
    return {changed:true,profile:profile,body:{resultCode:'success',userGachaGroup:clone(g)}};
  }
  function probability(catalog,id,profile){
    var p=pool(catalog,id),g=group(profile,p);
    if(memoria(p)){
      var ids=pieces(p,g),result=clone(p.probability);
      result.gachaProbabilityList.forEach(function(table){
        var total=Object.keys(table.lotteryMap).reduce(function(n,k){return n+table.lotteryMap[k];},0),rate=(table.lotteryMap.PIECE_4||0)*100/total/4;
        table.pieceProbabilityList.forEach(function(row){if(row.gachaResult.rarity==='RANK_4')row.probability=ids.indexOf(row.gachaResult.pieceId)>=0?rate.toFixed(5):'0.00000';});
      });
      result.gachaDrawList=result.gachaDrawList.filter(function(r){return r.type!=='PIECE'||r.rarity!=='RANK_4'||ids.indexOf(r.pieceId)>=0;});return result;
    }
    check(g&&g.currentScheduleId===id,'selectable_gacha_character_required');validCard(p,g.cardId);
    var out=clone(p.probability);
    out.gachaProbabilityList.forEach(function(table,i){
      var weights=p.weights[i],found=false;
      table.cardProbabilityList.forEach(function(row){
        if(row.gachaResult.rarity!=='RANK_4')return;
        var selected=row.gachaResult.cardId===g.cardId;found=found||selected;
        row.probability=selected?weights.selected:weights.other;
      });
      check(found,'selected_character_missing_from_probability');
    });
    return out;
  }
  // Pool 756 has a dated banner, but no archived per-item rates. Its local
  // draw engine consumes weights inside a rarity bucket; GachaProbabilityPop
  // prints percentages of the whole draw. Convert only the returned UI copy.
  function probabilityView(catalog,id,profile){
    var out=probability(catalog,id,profile);
    if(id!==756)return out;
    var p=pool(catalog,id);
    if(p.schedule.gachaGroupId!==1600000756||p.policy!=='configured-selected-card-weights-v1'||
       !p.historicalDailyFree||p.historicalDailyFree.periodKey!=='historical-gacha-661'||
       !p.ruleEvidence||p.ruleEvidence.officialProbabilitiesRecovered!==false)return out;
    out.gachaProbabilityList.forEach(function(t){
      var sum=0,weights={},rows=t.cardProbabilityList.concat(t.pieceProbabilityList);
      Object.keys(t.lotteryMap).forEach(function(k){sum+=t.lotteryMap[k];});
      function bucket(r){return r.gachaResult.type+'_'+r.gachaResult.rarity.slice(-1);}
      function units(r){return Math.round(Number(r.probability)*1000000000);}
      rows.forEach(function(r){var k=bucket(r);weights[k]=(weights[k]||0)+units(r);});
      rows.forEach(function(r){var k=bucket(r),mass=t.lotteryMap[k]||0;
        r.probability=(mass&&weights[k]?100*mass/sum*units(r)/weights[k]:0).toFixed(5);
      });
      t.displayName+='（离线）';
    });return out;
  }
  function active(catalog){return !!(catalog.selectableGacha&&catalog.selectableGacha.drawEnabled===true);}
  function rules(p){check(p.drawRules&&p.drawRules.policy==='indexed-selectable-draw-v1','selectable_draw_not_configured');return p.drawRules;}
  function counter(profile,kind){
    var rows=(profile.state.userGachaKindList||[]).filter(function(x){return x.gachaKindId===kind.gachaKindId;});
    check(rows.length<=1,'duplicate_gacha_kind');
    if(rows.length){
      check(rows[0].userId===profile.state.gameUser.userId,'invalid_gacha_kind_owner');
      ['totalCount','dailyCount','weeklyCount','monthlyCount'].forEach(function(k){var v=rows[0][k];check(v===0||integer(v),'invalid_gacha_kind_counter');});
      if(rows[0].recentGachaAt)stamp(rows[0].recentGachaAt);
    }
    return rows.length?clone(rows[0]):{userId:profile.state.gameUser.userId,gachaKindId:kind.gachaKindId,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0};
  }
  // Notices 293314878 and 113893554: one common first login, two independent
  // free-ten ledgers. No credits accrue from visiting a calendar or a gacha page.
  var annStart='2021/08/22',annEnd='2021/09/06',annKeys=['historical-gacha-661','historical-4th-free-757'];
  function annDay(d){return typeof d==='string'&&/^2021\/(08\/(2[2-9]|3[01])|09\/0[1-6])$/.test(d);}
  function annIndex(d){return (stamp(d+' 00:00:00')-stamp(annStart+' 00:00:00'))/86400000;}
  function anniversary(p){var id=p&&p.schedule.id;return (id===756||id===757)&&p.schedule.gachaGroupId===1600000000+id&&
    p.schedule.startAt===annStart+' 00:00:00'&&p.schedule.endAt===annEnd+' 23:59:59'&&p.historicalDailyFree&&
    p.historicalDailyFree.periodKey===annKeys[id-756]&&p.drawRules.quotaPolicy==='first-login-bank-and-expiring-daily-v1';}
  function annHome(profile,catalog,time){
    var day=time.slice(0,10),who=profile.state.gameUser;
    if(!annDay(day)||!active(catalog)||!anniversary(catalog.selectableGacha.pools[756])||
       Object.prototype.hasOwnProperty.call(profile,'fourthAnniversaryHome')||!who||!who.userId||
       !profile.state.user||profile.state.user.tutorialId!=='TU997'||profile.battleSession||profile.scene0Session||
       who.userQuestBattleResultId||profile.nativePrologue&&profile.nativePrologue.phase==='opening')return null;
    // Pre-upgrade profiles had no reliable universal first-login timestamp.
    // Positive dated home/usage evidence prevents granting an invented legacy bank.
    var book=profile.historicalGachaUsage&&profile.historicalGachaUsage.periods,legacy=false;
    annKeys.forEach(function(key){if(book&&book[key]&&book[key].total>0)legacy=true;});
    if(!legacy)legacy=(profile.presentBox&&profile.presentBox.sources||[]).some(function(r){
      var k=r.key||'';return /^login:(anime2:weekend-key:v1:|historical-event:v1:)/.test(k)&&annDay(k.slice(-10));});
    if(!legacy)legacy=(profile.ordinaryGacha&&profile.ordinaryGacha.receipts||[]).some(function(r){return r.scheduleId===756||r.scheduleId===757;});
    if(!legacy)legacy=(profile.state.userGachaKindList||[]).some(function(r){return (r.gachaKindId===1601007563||r.gachaKindId===1601007573)&&r.totalCount>0;});
    return {version:1,owner:who.userId,firstObservedDay:day,bank:legacy?0:annIndex(day),priorEvidence:legacy};
  }
  function annBalance(profile,p,day,row,u){
    var h=profile.fourthAnniversaryHome,used=u.days[day]||0,spent=0;
    // The daily kind and receipt identities survive downgrades. Respect older
    // kind counters too, even if the per-content-day map was not retained.
    if(row.recentGachaAt&&row.totalCount>0&&row.recentGachaAt.slice(0,10)===day)used=Math.max(1,used);
    if(!annDay(day))return 0;
    if(h===undefined)return used?0:1;
    check(h&&h.version===1&&h.owner===profile.state.gameUser.userId&&annDay(h.firstObservedDay)&&
      typeof h.priorEvidence==='boolean'&&h.bank===(h.priorEvidence?0:annIndex(h.firstObservedDay)),'invalid_anniversary_first_login');
    Object.keys(u.days).forEach(function(d){
      var n=u.days[d];check(annDay(d)&&(n===0||integer(n))&&n<=16,'invalid_anniversary_free_ledger');
      spent+=d<h.firstObservedDay?n:Math.max(0,n-1);
    });
    var bank=Math.max(0,h.bank-spent);
    // A backwards visit before the first login can only spend one of those
    // already banked days, never mint a new independent daily entitlement.
    if(day<h.firstObservedDay)return used?0:Math.min(bank,1);
    return bank+(used?0:1);
  }
  function quota(profile,p,time){
    var k=rules(p).freeTenKind,t=stamp(time),start=stamp(k.startAt),end=stamp(k.endAt),row=counter(profile,k);
    // canRemainCount is the accrued allowance, not the remaining draws.
    // Consumption is lifetime-persistent: revisiting a date never resets it.
    var granted=t<start?0:Math.floor(Math.min(t,end)/86400000)-Math.floor(start/86400000)+1;
    if(p.historicalDailyFree){
      var all=profile.historicalGachaUsage||{version:1,periods:{}},u=all.periods[p.historicalDailyFree.periodKey]||{total:0,days:{}},used=u.days[time.slice(0,10)]||0;
      check(used===0||integer(used),'invalid_historical_free_quota');
      if(anniversary(p)){
        var left=annBalance(profile,p,time.slice(0,10),row,u);
        row.canRemainCount=row.totalCount+left;row.gachaKind=clone(k);row.gachaKind.type='ADDITIONAL';
        row.addCanRemainCountFlg=!!row.recentGachaAt;row.gachaKind.enable=t>=start&&t<=end&&left>0;return row;
      }
      row.canRemainCount=1;row.gachaKind=clone(k);row.gachaKind.enable=t>=start&&t<=end&&used<1;return row;
    }
    row.canRemainCount=granted;row.addCanRemainCountFlg=!!row.recentGachaAt;row.gachaKind=clone(k);
    row.gachaKind.enable=t>=start&&t<=end&&row.totalCount<granted;return row;
  }
  function prepared(profile,catalog,id,time,needSelection,replay,bean){
    check(active(catalog),'selectable_draw_disabled');var p=pool(catalog,id),r=rules(p),copy=clone(p);
    if(memoria(p)&&!r.freeTenKind){
      if(!replay)period(p,time);
      if(needSelection)copy.probability=probability(catalog,id,profile);
      copy.rule=clone(r.lotteryRule);copy.animationSamples=clone(r.animationSamples);
      copy.selectablePolicy='indexed-selectable-draw-v1';copy.selectableMemoria=true;
      copy.localReconstruction=clone(p.reconstruction);if(r.bonusItemId)copy.bonusItemId=r.bonusItemId;return copy;
    }
    if(p.policy==='original-guaranteed-choice-v1'){
      if(!replay)period(p,time);
      var k=copy.schedule.gachaKindList[0],used=counter(profile,k);
      check(copy.schedule.gachaKindList.length===1&&k.type==='ONLY'&&k.times===1&&k.needPointKind==='ITEM'&&k.needQuantity===1,'invalid_guaranteed_choice_kind');
      k.enable=used.totalCount<k.times;
      if(needSelection)copy.probability=probability(catalog,id,profile);
      copy.guaranteedChoice=true;copy.rule={pityTable:null};copy.animationSamples=clone(r.animationSamples);
      copy.selectablePolicy='indexed-selectable-draw-v1';return copy;
    }
    if(noFreeQuota(p)){
      check(!r.freeTenKind&&copy.schedule.gachaKindList.length>0&&copy.schedule.gachaKindList.every(function(k){return (k.beanKind==='PICKUP'||k.beanKind==='PICKUP10')&&k.needPointKind==='MONEY'&&integer(k.needQuantity)&&!k.type;}),'invalid_selectable_no_free_quota');
      if(!replay)period(p,time);
      if(needSelection)copy.probability=probability(catalog,id,profile);
      copy.rule=clone(r.lotteryRule);copy.animationSamples=clone(r.animationSamples);
      copy.selectablePolicy='indexed-selectable-draw-v1';copy.bonusItemId=r.bonusItemId;
      copy.localReconstruction=clone(p.reconstruction);return copy;
    }
    var q=quota(profile,p,time);
    if(!replay)period(p,time);
    copy.schedule.gachaKindList=copy.schedule.gachaKindList.map(function(k){
      if(k.beanKind==='PICKUP10'&&q.gachaKind.enable)k=clone(q.gachaKind);
      k.enable=true;
      if(k.type==='DAILY'&&!p.historicalDailyFree){var row=counter(profile,k);if(row.recentGachaAt&&Math.floor(stamp(row.recentGachaAt)/86400000)>=Math.floor(stamp(time)/86400000))k.enable=false;}
      return k;
    });
    if(needSelection)copy.probability=probability(catalog,id,profile);
    copy.rule=clone(r.lotteryRule);copy.animationSamples=clone(r.animationSamples);
    copy.selectablePolicy='indexed-selectable-draw-v1';copy.bonusItemId=r.bonusItemId;
    if(p.historicalDailyFree&&bean==='PICKUP10'&&q.gachaKind.enable)copy.historicalContract={version:1,kind:'DAILY_FREE10',periodKey:p.historicalDailyFree.periodKey,dailyLimit:anniversary(p)?16:1,contentDayLedger:true};
    copy.additionalCounter=q;
    if(memoria(p))copy.selectableMemoria=true;
    if(p.reconstruction)copy.localReconstruction=clone(p.reconstruction);
    return copy;
  }
  function schedules(profile,catalog,time){
    if(!active(catalog))return [];
    return Object.keys(catalog.selectableGacha.pools).filter(function(id){var p=pool(catalog,Number(id)),t=stamp(time);return t>=stamp(p.schedule.startAt)&&t<=stamp(p.schedule.endAt);}).map(function(id){
      var p=prepared(profile,catalog,Number(id),time,false);p.schedule.enable=p.schedule.gachaKindList.some(function(k){return k.enable;});return p.schedule;
    });
  }
  function projectKinds(profile,catalog,time){
    var out=clone(profile.state.userGachaKindList||[]);if(!active(catalog))return out;
    schedules(profile,catalog,time).forEach(function(s){var p=pool(catalog,s.id),q,found=false;
      if((memoria(p)&&!rules(p).freeTenKind)||noFreeQuota(p))return;
      if(p.policy==='original-guaranteed-choice-v1'){q=counter(profile,s.gachaKindList[0]);q.gachaKind=clone(s.gachaKindList[0]);}
      else q=quota(profile,p,time);
      out=out.map(function(row){if(row.gachaKindId!==q.gachaKindId)return row;found=true;return q;});if(!found)out.push(q);
    });return out;
  }
  function draw(saved,catalog,params,time,random,hydrate,contentTime,transaction){
    check(active(catalog),'selectable_draw_disabled');
    var replay=((saved.profile.ordinaryGacha||{}).receipts||[]).some(function(r){return r.requestId===params._offlineDrawId;});
    // Existing receipts from the previous explicitly reconstructed ordinary
    // pool remain replayable without demanding a new selection or charging.
    var prior=((saved.profile.ordinaryGacha||{}).receipts||[]).filter(function(r){return r.requestId===params._offlineDrawId;})[0];
    var configured=pool(catalog,params.gachaScheduleId),oldPool=catalog.ordinaryGacha&&catalog.ordinaryGacha.pools[params.gachaScheduleId];
    var legacyChoice=configured.policy==='configured-selected-card-weights-v1'&&configured.reconstruction&&configured.reconstruction.legacyReceiptPolicy==='retained-ordinary-receipt-v1'&&oldPool&&prior&&prior.schedule&&prior.schedule.gachaType===oldPool.schedule.gachaType&&['RARE','PICKUP'].indexOf(prior.schedule.gachaType)>=0;
    if(prior&&prior.schedule&&((memoria(configured)&&prior.schedule.gachaType==='RARE')||legacyChoice)){
      // The production loader freezes catalog properties. Define private own
      // properties instead of assigning through inherited read-only fields.
      var legacy=Object.create(catalog),ordinaryView=Object.create(catalog.ordinaryGacha);
      Object.defineProperty(ordinaryView,'activeScheduleIds',{value:catalog.ordinaryGacha.activeScheduleIds.concat([params.gachaScheduleId]),enumerable:true});
      Object.defineProperty(legacy,'ordinaryGacha',{value:ordinaryView,enumerable:true});
      return transaction(saved,legacy,params,time,random,hydrate,contentTime);
    }
    // A committed 756 draw with a retired choice still replays its exact receipt.
    // The transaction validates request arguments, revision and selected group before returning it.
    var retired=configured.ruleEvidence&&configured.ruleEvidence.retiredPriorSelectionCardIds;
    var oldChoice=prior&&params.gachaScheduleId===756&&prior.schedule&&prior.schedule.id===756&&
      Array.isArray(retired)&&retired.indexOf((group(saved.profile,configured)||{}).cardId)>=0;
    var p=prepared(saved.profile,catalog,params.gachaScheduleId,contentTime,!oldChoice,replay,params.gachaBeanKind);
    return transaction(saved,catalog,params,time,random,hydrate,contentTime,p);
  }
  return {annHome:annHome,has:has,select:select,probability:probabilityView,schedules:schedules,projectKinds:projectKinds,draw:draw};
}));
