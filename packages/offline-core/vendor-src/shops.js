/* SPDX-License-Identifier: GPL-3.0-only
 * Local shop transactions: original prices and stock, durable compare-state
 * receipts, and entry-scoped replenishment. Existing owned inventory is never reset.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'),function(){return require('./content-clock');},require('./shop-selector'));
  else root.MagiaOfflineShops=factory(root.MagiaOfflineGrowth,function(){return root.MagiaOfflineContentClock;},root.MagiaOfflineShopSelector);
}(this,function(growth,getClock,shopSelector){
  'use strict';
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  // Entry only migrates/replaces quota metadata. Own that ledger and the root;
  // inventory, receipts and all other fields stay read-only through publication.
  // Purchases retain their separate transaction working-copy path below.
  function entryCopy(profile){
    var out={};Object.keys(profile).forEach(function(key){
      Object.defineProperty(out,key,{value:key==='shopLedger'?clone(profile[key]):profile[key],writable:true,enumerable:true,configurable:true});
    });return out;
  }
  // Buying changes wallet, rewards and quota metadata, never lottery history.
  // Retain that immutable history while independently copying every other branch.
  function purchaseCopy(profile){
    if(!Object.prototype.hasOwnProperty.call(profile,'ordinaryGacha')||!profile.ordinaryGacha||!Array.isArray(profile.ordinaryGacha.receipts))return clone(profile);
    var history=profile.ordinaryGacha,view={};Object.keys(profile).forEach(function(k){
      Object.defineProperty(view,k,{value:k==='ordinaryGacha'?null:profile[k],writable:true,enumerable:true,configurable:true});
    });var out=clone(view);out.ordinaryGacha=history;return out;
  }
  function check(v,e){if(!v)throw Error(e);}
  function whole(v){return typeof v==='number'&&isFinite(v)&&v>=0&&Math.floor(v)===v&&v<=9007199254740991;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'shop_quantity_overflow');return a+b;}
  function mul(a,b){check(whole(a)&&whole(b)&&whole(a*b),'shop_quantity_overflow');return a*b;}
  function stamp(ms){check(whole(ms),'invalid_shop_clock');return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function period(o,time){check(['once','month','day'].indexOf(o._offlinePeriod)>=0,'invalid_shop_period');return o._offlinePeriod==='once'?'once':time.slice(0,o._offlinePeriod==='day'?10:7);}
  function recurring(o){return o._offlinePeriod==='month'||o._offlinePeriod==='day';}
  function nextRefresh(o,ms){var d=new Date(ms);return o._offlinePeriod==='day'?Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()+1):Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1);}
  // Only the explicitly attached Training offers participate in this window policy.
  // For a forced period outside its historical window, pin daily quota to that
  // offer's original first day; changing a neutral wall date never mints new stock.
  function trainingWindow(c,o,time){
    if(o._offlineTrainingEventId===undefined)return null;
    var id=o._offlineTrainingEventId,e=c.eventTraining&&c.eventTraining.events[String(id)],forced=c.activityOverrideScope&&c.activityOverrideScope.trainingEventId;
    check(e&&e.event.shopId===o.shopId&&o.needItemId==='EVENT_TRAINING_'+id,'invalid_training_shop_binding');
    var inside=(!o.startAt||time>=o.startAt)&&(!o.endAt||time<o.endAt);
    return {available:forced?forced===id:inside,time:forced===id&&!inside?o.startAt:time,forced:forced===id};
  }
  // S0 is a permanent offline entry. Keep only its two original support-point
  // offers reachable on historical dates; prices, lifetime stock and receipts
  // still use the unmodified shop transaction below. No implicit ticket grant.
  function fixedMedalStock(o){return o._offlineOriginalCampaign==='jp-attribute-coin-shops-2020-21'||o._offlineOriginalCampaign==='jp-haregi-yellow-20201228'||o._offlineOriginalCampaign==='jp-launch-medal-2017'||o._offlineOriginalCampaign==='jp-release200-2018'||o._offlineOriginalCampaign==='jp-first-anniversary-2018'||o._offlineOriginalCampaign==='jp-release400-20180925'||o._offlineOriginalCampaign==='jp-halloween-2018'||o._offlineOriginalCampaign==='jp-halloween-2019'||o._offlineOriginalCampaign==='jp-tea-20200214'||o._offlineOriginalCampaign==='local-june-red-20200612'||o._offlineOriginalCampaign==='local-march-2022-first-copies'||o._offlineOriginalCampaign==='jp-fourth-2021-coin-first-copy';}
  function offerWindow(c,o,time){
    // This campaign's source deadline includes the whole 14:59 minute.
    // Do not let manual shop selection extend the spent launch currency's window.
    if(fixedMedalStock(o))return {available:time>=o.startAt&&time<=o.endAt,time:time,forced:false};
    // The 10Pt anniversary ticket belongs to its original nine-day campaign,
    // even when the permanent support shop is selected manually.
    if(o._offlineOriginalCampaign==='madoka-tv-10th-20210107'){
      check(o.id===12721&&o.shopId===3&&o.needItemId==='YELL'&&o.needNumber===10&&o.startAt==='2021/01/07 00:00:00'&&o.endAt==='2021/01/16 00:00:00','invalid_support_campaign');
      return {available:time>=o.startAt&&time<o.endAt,time:time,forced:false};
    }
    var selected=shopSelector.window(c,o,time);if(selected)return selected;
    var target=o.id===32341?{item:'SCENEZERO_PLAY_TICKET',quantity:20,limit:135}:
      o.id===32342?{item:'SCENEZERO_SIDE_TICKET',quantity:1,limit:143}:null;
    var scene=c.scene0Pages,rewards=o._offlineRewards;
    if(target&&scene&&scene.initialSectionId===104201&&o.shopId===3&&
      o._offlineTrainingEventId===undefined&&o._offlinePeriod==='once'&&
      o.consumeType==='ITEM'&&o.needItemId==='YELL'&&o.needNumber===10&&
      o.limitedNumber===target.limit&&Array.isArray(rewards)&&rewards.length===1&&
      rewards[0].type==='ITEM'&&rewards[0].id===target.item&&rewards[0].quantity===target.quantity)
      return {available:true,time:time,forced:true};
    return trainingWindow(c,o,time);
  }
  function prepare(profile,c,ms,entryOnly){
    // Old wall-clock rows have no reliable last-purchase timestamp: createdAt
    // survives later purchases. Preserve their whole count in the first observed
    // effective content period instead of guessing a historical month or zeroing.
    var p=profile,changed=false,time=stamp(ms),content=stamp(getClock().time(profile,ms));
    c.shops.shopList.forEach(function(shop){shop.shopItemList.forEach(function(o){
      if(!recurring(o))return;
      var ledger=p.shopLedger,history=ledger&&ledger.periods&&ledger.periods[String(o.id)];
      if(history)return;
      var window=offerWindow(c,o,content),offerTime=window?window.time:content;
      var held=ledger&&ledger.stock&&ledger.stock[String(o.id)],old=stock(p,o,offerTime);
      if(!held&&!old.num&&!old.createdAt)return;
      if(!changed){p=entryOnly?entryCopy(profile):clone(profile);changed=true;}
      ledger=p.shopLedger||(p.shopLedger={stock:{}});if(!ledger.periods)ledger.periods={};
      var current=period(o,offerTime),rows={};
      rows[current]={num:old.num,createdAt:old.createdAt,period:current,
        legacyWallPeriod:held&&held.period||null,legacyPeriodBoundAt:time,
        migration:'preserve-count-first-content-period'};
      ledger.periods[String(o.id)]=rows;
    });});return {changed:changed,profile:p};
  }
  // The offline shop refills repeatable limited goods on each full ShopTop entry.
  // Keep legacy purchase history and every owned state row intact. This visit
  // ledger is quota metadata only; it never grants, removes or refunds items.
  function refillable(c,o){
    // Source-listed campaign stock is per player, not per opening of ShopTop.
    if(fixedMedalStock(o)||localFragment(o))return false;
    if(!whole(o.limitedNumber)||o.limitedNumber===0||!Array.isArray(o._offlineRewards)||!o._offlineRewards.length)return false;
    return !o._offlineRewards.some(function(r){
      return r.type==='LIVE2D'||r.type==='FORMATION_SHEET'||r.type==='ITEM'&&c.tables.item[r.id]&&c.tables.item[r.id].itemType==='BACKGROUND';
    });
  }
  function visitRow(p,o,time){
    var visit=p.shopLedger&&p.shopLedger.visit,r=visit&&visit.stock&&visit.stock[String(o.id)];
    if(!r||r.period!==period(o,time))return null;
    check(whole(visit.epoch)&&visit.epoch>0&&whole(r.num),'invalid_shop_visit');return r;
  }
  function stockToken(p,o,time){
    return period(o,time)+(visitRow(p,o,time)?'@entry:'+p.shopLedger.visit.epoch:'');
  }
  function enter(profile,c,ms){
    check(!profile.battleSession,'battle_in_progress');
    var prepared=prepare(profile,c,ms,true),p=prepared.changed?prepared.profile:entryCopy(profile),time=stamp(ms),content=stamp(getClock().time(p,ms));
    var ledger=p.shopLedger||(p.shopLedger={stock:{}}),previous=ledger.visit,rows={};
    var epoch=add(previous?previous.epoch:0,1);
    c.shops.shopList.forEach(function(shop){shop.shopItemList.forEach(function(o){
      if(!refillable(c,o))return;
      var window=offerWindow(c,o,content),at=window?window.time:content;
      if(window?!window.available:!recurring(o)&&((o.startAt&&content<o.startAt)||(o.endAt&&content>=o.endAt)))return;
      // An explicit zero row replaces a sold-out cached frontend model too.
      rows[String(o.id)]={num:0,createdAt:time,period:period(o,at)};
    });});
    ledger.visit={epoch:epoch,stock:rows};return {changed:true,profile:p};
  }
  function find(c,shopId,id){
    check(c.shops&&c.shops.formatVersion===1,'missing_shop_catalog');
    var shops=c.shops.shopList.filter(function(s){return s.shopId===shopId;});check(shops.length===1,'unknown_shop');
    var rows=shops[0].shopItemList.filter(function(o){return o.id===id;});check(rows.length===1,'unknown_shop_item');return rows[0];
  }
  function stock(p,o,time){
    var ledger=p.shopLedger||{},key=String(o.id),current=period(o,time),history=ledger.periods&&ledger.periods[key],r;
    var visit=visitRow(p,o,time);if(visit)return clone(visit);
    if(recurring(o)&&history){
      r=history[current];
      if(!r)return {num:0,period:current};
      check(whole(r.num)&&r.period===current,'invalid_shop_stock');return clone(r);
    }
    r=ledger.stock&&ledger.stock[key];
    if(!r){
      var rows=(p.state.userShopItemList||[]).filter(function(x){return x.shopItemId===o.id;});check(rows.length<=1,'duplicate_shop_stock');
      r=rows[0];if(r)check(r.userId===p.state.gameUser.userId,'foreign_shop_stock');
    }
    if(!r)return {num:0,period:current};
    check(whole(r.num)&&(!r.period||r.period==='once'||/^\d{4}\/\d\d(?:\/\d\d)?$/.test(r.period)),'invalid_shop_stock');
    r=clone(r);if(recurring(o))r.period=current;return r;
  }
  // Retain a known event shop with an unknown lineup. The original ShopTop
  // already renders an empty list; dropping its identity falsely says expired.
  function knownEmptyGroupShop(c,shop,time){
    var id=shop._offlineEmptyGroupEventId,h=c.groupBattleEvents&&c.groupBattleEvents[String(id)],e=h&&h.event;
    return whole(id)&&id>0&&e&&e.regularEventId===id&&e.shopId===shop.shopId&&
      e.regularEventGroupBattle.medalItemId===shop.itemId&&c.tables.item[shop.itemId]&&
      time>=e.startAt&&time<(e.closeAt||e.endAt);
  }
  // Build only the visible response. Cloning the complete historical catalog
  // creates a multi-MB JSON string and a second object graph before discarding
  // almost every offer; internal reward metadata is never part of this page.
  function pageCopy(value){
    // Reuse the existing native JSON-compatible graph copier when present;
    // hosts without the Android bridge retain the original JSON semantics.
    return typeof MagiaNativeProfileJSON === 'function' ? MagiaNativeProfileJSON.clone(value) : clone(value);
  }
  function pageShop(source){
    var out={};Object.keys(source).forEach(function(k){out[k]=k==='shopItemList'?[]:source[k];});return pageCopy(out);
  }
  // These seven archived single-reward rows used a synthetic SET image name.
  // Project only the original item icon. Purchases still read the untouched
  // catalog reward, price, quantity, availability and stock fields.
  function sourceBoundOfferIcon(source,out){
    var rows={
      1006001304:[13,'SOURCE_ROW_4','ITEM_ARENA_COIN_200','ITEM','ARENA_COIN',200,'ARENA_COIN'],
      1006001305:[13,'SOURCE_ROW_5','RICHE_300000','RICHE',null,300000,'RICHE'],
      1006001306:[13,'SOURCE_ROW_6','ITEM_COMPOSE_ITEM_ALL_PP_10','ITEM','COMPOSE_ITEM_ALL_PP',10,'COMPOSE_ITEM_ALL_PP'],
      1025000105:[710025,'','RICHE_100000','RICHE',null,100000,'RICHE'],
      1025000139:[710025,'','RICHE_1000','RICHE',null,1000,'RICHE'],
      1040000106:[710040,'','RICHE_100000','RICHE',null,100000,'RICHE'],
      1040000141:[710040,'','RICHE_1000','RICHE',null,1000,'RICHE']
    },row=rows[source.id],rewards=source._offlineRewards;
    if(!row||out.displayIconId||source.shopId!==row[0]||source.shopItemType!=='SET'||
      source.genericId!==row[1]||source.rewardCode!==row[2]||
      !Array.isArray(rewards)||rewards.length!==1)return;
    var reward=rewards[0];
    if(reward.type===row[3]&&(row[4]===null?reward.id===undefined:reward.id===row[4])&&
      reward.quantity===row[5])out.displayIconId=row[6];
  }
  function localFragment(o){return o._offlineLocalValueProvenance&&o._offlineLocalValueProvenance.policy==='local-group-fragment-v1';}
  function pageOffer(source){
    var out={};Object.keys(source).forEach(function(k){
      if(k!=='_offlineTrainingEventId'&&k!=='_offlineRewards'&&k!=='_offlinePeriod'&&k!=='_offlineContentEra'&&k!=='_offlineOriginalCampaign')out[k]=source[k];
    });if(localFragment(source))out.name=source.name+'（本地补全）';
    // Reuse published Chinese names: shopItemList 51/52 and pieceList 1779.
    // Only the response copy is changed. Preserve the original offer and ledger.
    if(source.shopId===3&&source.needItemId==='YELL'){
      if(source.id===34025&&source.shopItemType==='ITEM'&&source.genericId==='CURE_BP'&&out.name==='BP回復薬1個')out.name='BP回复药1个';
      else if(source.id===34026&&source.shopItemType==='ITEM'&&source.genericId==='CURE_AP'&&out.name==='AP回復薬1個')out.name='AP回复药1个';
      else if(source.id===1931779001&&source.shopItemType==='PIECE'&&source.genericId==='1779'&&out.name==='誰も知らない、私たちの記録')out.name='无人知晓的，我们的记录';
    }
    sourceBoundOfferIcon(source,out);return pageCopy(out);
  }
  function page(p,c,ms){
    // Availability, stock tokens and labels share the profile's effective game
    // clock. The UI timer remains an absolute wall deadline for natural advance.
    var displayMs=getClock().time(p,ms),time=stamp(displayMs),display=time,list=[],stocks=[],next=null;
    c.shops.shopList.forEach(function(source){var shop=null;
      source.shopItemList.forEach(function(offer){
        var window=offerWindow(c,offer,time),offerTime=window?window.time:time;
        if(window?!window.available:!recurring(offer)&&((offer.startAt&&display<offer.startAt)||(offer.endAt&&display>=offer.endAt)))return;
        var r=stock(p,offer,offerTime),o=pageOffer(offer);o.offlineShopPeriod=stockToken(p,offer,offerTime);
        if(offer._offlineOriginalCampaign==='jp-attribute-coin-shops-2020-21'||offer._offlineOriginalCampaign==='jp-haregi-yellow-20201228'||offer._offlineOriginalCampaign==='jp-fourth-2021-coin-first-copy'||offer._offlineOriginalCampaign==='local-march-2022-first-copies'||offer._offlineOriginalCampaign==='jp-release400-20180925')o.endAt=stamp(getClock().parse(offer.endAt)+1000);
        if(recurring(offer)){
          var offerMs=window?Date.parse(offerTime.replace(/\//g,'-').replace(' ','T')+'Z'):displayMs,reset=nextRefresh(offer,offerMs),wallReset=ms+(reset-offerMs),begin=offer._offlinePeriod==='day'?offerTime.slice(0,10)+' 00:00:00':offerTime.slice(0,7)+'/01 00:00:00';
          o.startAt=begin;o.viewStartAt=begin;o.endAt=stamp(reset);
          if(!window||!window.forced){o.offlineShopRefreshAt=wallReset;if(next===null||wallReset<next)next=wallReset;}
        }
        if(window&&window.forced){o.startAt='2000/01/01 00:00:00';o.viewStartAt=o.startAt;o.endAt='2099/12/31 23:59:59';delete o.offlineShopRefreshAt;}
        if(r.num||r.createdAt)stocks.push({userId:p.state.gameUser.userId,shopItemId:o.id,num:r.num,createdAt:r.createdAt});
        if(!shop)shop=pageShop(source);shop.shopItemList.push(o);
      });
      if(shop)list.push(shop);else if(knownEmptyGroupShop(c,source,time))list.push(pageShop(source));
    });
    var axis=c.activityOverrideScope||{},selected=axis.shopId,hearts=0,active=null;
    list.forEach(function(s){
      var e=shopSelector.medalEvent(c,s);if(!e)return;hearts++;
      // Original ShopTop renders ＠ as a tab line break and drops it in the title.
      // Keep the number out of the name: its native balance field updates on purchase.
      s.name=e.regularEventId+'期＠心魔奖章';
      if(c.groupBattle&&c.groupBattle.event.regularEventId===e.regularEventId&&
        (!axis.specialSelectionId||axis.specialSelectionId==='auto'||axis.groupEventId===e.regularEventId)&&time>=e.startAt&&time<(e.closeAt||e.endAt))active=s;
    });
    if(active&&hearts>1){active.name='当前'+active.name;if(!selected)selected=active.shopId;}
    if(selected){
      var first=0;list.forEach(function(s){if(typeof s.sortkey==='number'&&isFinite(s.sortkey)&&s.sortkey<first)first=s.sortkey;});
      list.forEach(function(s){if(s.shopId===selected)s.sortkey=first-1;});
      list.sort(function(a,b){return (a.shopId===selected?0:1)-(b.shopId===selected?0:1);});
    }
    return {shopList:list,userShopItemList:stocks,offlineShopNextRefreshAt:next,offlineShopClock:'content'};
  }
  // View only. The actual single-use right is bound to this profile's original
  // paid step receipt. Historical imports and previous-version draws get no grant.
  function museumBalance(p,c){
    var key='OFFLINE_MUSEUM_976_MEMORIA_TICKET',d=c.museum976LocalExchange,v=p.museum976Voucher;
    if(!v||!d||d.policy!=='museum-976-local-exchange-v1'||d.localShopId!==1700000976||d.localToken!==key)return null;
    var owner=p.state.gameUser.userId;
    if(v.version!==1||v.owner!==owner||(v.quantity!==1&&v.quantity!==0)||
       !p.ordinaryGacha||!Array.isArray(p.ordinaryGacha.receipts)||!p.ordinaryGacha.receipts.some(function(r){
         return r.id===v.drawId&&r.requestId===v.drawRequest&&r.scheduleId===976&&r.beanKind==='RARE10'&&r.createdAt===v.issuedAt;
       }))return null;
    return {userId:owner,itemId:key,quantity:v.quantity,environmentId:'COMMON',createdAt:v.issuedAt};
  }
  function uuid(owner,key,slot){
    var input=owner+'|shop|'+key+'|'+slot,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function buy(saved,c,params,ms,hydrate,enqueue,contentMs){
    check(!saved.profile.battleSession,'battle_in_progress');
    check(Object.keys(params).every(function(k){return ['shopId','shopItemId','num','_offlineShopFrom','_offlineShopPeriod','timeStamp'].indexOf(k)>=0;}),'unexpected_shop_parameter');
    ['shopId','shopItemId','num'].forEach(function(k){check(whole(params[k])&&params[k]>0,'invalid_shop_'+k);});
    check(whole(params._offlineShopFrom),'shop_retry_guard_required');
    var o=find(c,params.shopId,params.shopItemId),time=stamp(ms),availableAt=stamp(contentMs===undefined?getClock().time(saved.profile,ms):contentMs),window=offerWindow(c,o,availableAt);
    if(window)availableAt=window.time;
    var current=period(o,availableAt),token=stockToken(saved.profile,o,availableAt),key=JSON.stringify([o.shopId,o.id,recurring(o)?'content:'+token:token,params._offlineShopFrom,params.num]);
    check(params._offlineShopPeriod===token,'stale_shop_period');
    var last=saved.profile.shopLast;
    if(last&&last.key===key&&last.revision===saved.revision)return {changed:false,body:clone(last.body)};
    var prepared=prepare(saved.profile,c,ms,true),original=stock(prepared.profile,o,availableAt);
    check(original.num===params._offlineShopFrom,'stale_shop_stock');
    // A visit has its own stock and retry identity. Changing the game date
    // never changes owned inventory or reuses a previous visit's reward IDs.
    if(window)check(window.available,'training_shop_not_open');
    else{check(!o.startAt||recurring(o)||o.startAt<=availableAt,'shop_not_started');
    check(!o.endAt||recurring(o)||availableAt<o.endAt,'shop_expired');}
    var total=add(original.num,params.num);check(o.limitedNumber===undefined||whole(o.limitedNumber),'invalid_shop_limit');
    check(!o.limitedNumber||total<=o.limitedNumber,'shop_stock_exceeded');
    (o.openConditionIdList||[]).forEach(function(id){var d=find(c,o.shopId,id),r=stock(prepared.profile,d,availableAt);check(d.limitedNumber>0&&r.num>=d.limitedNumber,'shop_condition_not_met');});
    var p=purchaseCopy(prepared.profile),s=p.state,owner=s.gameUser.userId,t=c.tables,delta={},cost=mul(o.needNumber,params.num),slot=0;
    function remember(k,row,id){var rows=delta[k]||(delta[k]=[]);if(!rows.some(function(x){return x[id]===row[id];}))rows.push(row);}
    function master(k,id){var v=t[k]&&t[k][String(id)];check(v,'missing_shop_master_'+k+'_'+id);return v;}
    function item(k,id,idKey,create){
      var list=s[k]||(s[k]=[]),rows=list.filter(function(r){return r[idKey]===id;});check(rows.length<=1,'duplicate_shop_inventory');
      if(rows.length){
        var r=rows[0];check(r.userId===owner&&whole(r.quantity),'invalid_shop_inventory');
        if(k==='userItemList'){
          // Imported shared-item rows omit environmentId and carry two zero
          // platform quantities. Keep reward grants on this shared-item path;
          // legacy Android-only wallets below are admitted only for debit.
          var legacyShared=r.environmentId===undefined&&(r.androidQuantity===undefined||r.androidQuantity===0)&&(r.iosQuantity===undefined||r.iosQuantity===0)&&
            id!=='MONEY'&&id!=='PRESENTED_MONEY'&&master('item',id).itemType!=='MONEY';
          var legacyMoney=!create&&r.environmentId===undefined&&(id==='MONEY'||id==='PRESENTED_MONEY')&&
            r.iosQuantity===0&&whole(r.androidQuantity)&&r.androidQuantity<=r.quantity&&
            (id==='MONEY'||r.androidQuantity===0);
          check(r.environmentId==='COMMON'||legacyShared||legacyMoney,'invalid_shop_item_environment');
        }
        return r;
      }
      if(!create)return null;
      var row={userId:owner,quantity:0,createdAt:time};row[idKey]=id;if(k==='userItemList'){row.environmentId='COMMON';row.total=0;}list.push(row);return row;
    }
    function charge(id,n){if(!n)return;if(id==='RICHE'){check(whole(s.gameUser.riche)&&s.gameUser.riche>=n,'insufficient_shop_currency');s.gameUser.riche-=n;delta.gameUser=s.gameUser;return;}
      if(id==='OFFLINE_MUSEUM_976_MEMORIA_TICKET'&&o.shopId===1700000976){
        var v=museumBalance(p,c);check(v&&v.quantity===1&&n===1,'insufficient_shop_currency');
        check(o.consumeType==='ITEM'&&o.needNumber===1&&o.shopItemType==='PIECE','invalid_museum976_offer');
        p.museum976Voucher.quantity=0;p.museum976Voucher.redeemedOfferId=o.id;
        v.quantity=0;remember('userItemList',v,'itemId');return;
      }
      master('item',id);var r=item('userItemList',id,'itemId',false);check(r&&r.quantity>=n,'insufficient_shop_currency');r.quantity-=n;
      if(id==='MONEY'&&r.environmentId===undefined)r.androidQuantity=Math.max(0,r.androidQuantity-n);
      remember('userItemList',r,'itemId');}
    check(whole(o.needNumber)&&o.needNumber>0,'invalid_shop_price');
    if(o.consumeType==='MONEY'){
      check(o.needItemId==='MONEY','invalid_shop_money_currency');var free=item('userItemList','PRESENTED_MONEY','itemId',false),used=Math.min(free?free.quantity:0,cost);charge('PRESENTED_MONEY',used);charge('MONEY',cost-used);
    }else if(o.consumeType==='PURCHASED_MONEY'){check(o.needItemId==='MONEY','invalid_shop_money_currency');charge('MONEY',cost);}
    else{check(o.consumeType==='ITEM','unsupported_shop_consume');charge(o.needItemId,cost);}
    check(Array.isArray(o._offlineRewards)&&o._offlineRewards.length>0,'missing_shop_rewards');
    o._offlineRewards.forEach(function(reward){
      var n=mul(reward.quantity,params.num);check(n>0,'invalid_shop_reward');var k,idKey,r,def;
      if(reward.type==='CARD'){
        check(n===1&&typeof enqueue==='function','shop_card_inbox_contract_required');
        var shop=c.shops.shopList.filter(function(x){return x.shopId===o.shopId;})[0];
        check(typeof shop.name==='string'&&typeof o.name==='string','missing_shop_card_comment');
        check(enqueue(p,c,[{type:'CARD',id:reward.id,quantity:1}],{type:'OTHER',comment:'【ショップ】'+shop.name+'：'+o.name},ms,'shop|'+key),'shop_card_source_already_used');
        return;
      }
      if(reward.type==='RICHE'){s.gameUser.riche=add(s.gameUser.riche,n);delta.gameUser=s.gameUser;return;}
      if(reward.type==='LIVE2D'){
        var costume=/^([1-9][0-9]*):([0-9]{2})$/.exec(String(reward.id));
        check(costume&&n===1,'invalid_shop_costume');
        def=master('live2d',reward.id);
        var charaId=Number(costume[1]),live2dId=costume[2],costumes=s.userLive2dList||(s.userLive2dList=[]);
        check(def.charaId===charaId&&def.live2dId===live2dId,'invalid_shop_costume_master');
        check(!costumes.some(function(x){return x.charaId===charaId&&x.live2dId===live2dId;}),'shop_unique_already_owned');
        r={userId:owner,charaId:charaId,live2dId:live2dId,createdAt:time};costumes.push(r);
        // A costume has a composite identity; acquiring it never changes the
        // selected character, equipped costume, or character ownership.
        (delta.userLive2dList||(delta.userLive2dList=[])).push(r);return;
      }
      if(reward.type==='ITEM'||reward.type==='GIFT'){
        k=reward.type==='ITEM'?'userItemList':'userGiftList';idKey=reward.type==='ITEM'?'itemId':'giftId';def=master(reward.type.toLowerCase(),reward.id);
        r=item(k,reward.id,idKey,true);check(def.itemType!=='BACKGROUND'||r.quantity===0&&n===1,'shop_unique_already_owned');r.quantity=add(r.quantity,n);remember(k,r,idKey);return;
      }
      if(reward.type==='FORMATION_SHEET'){
        check(n===1,'invalid_shop_formation');def=master('formationSheet',reward.id);
        var allowed=[131,141,151,161,171,181,191,201,211,221,231,234,235,241,253,261,271,283],forms=s.userFormationSheetList||(s.userFormationSheetList=[]);
        check(allowed.indexOf(reward.id)>=0&&def.id===reward.id,'unsupported_shop_formation');
        check(!forms.some(function(x){return x.formationSheetId===reward.id;}),'shop_unique_already_owned');
        r={userId:owner,formationSheetId:reward.id,createdAt:time};forms.push(r);remember('userFormationSheetList',r,'formationSheetId');return;
      }
      if(reward.type==='GEM'){
        master('chara',reward.id);var chars=s.userCharaList.filter(function(x){return x.charaId===reward.id;});check(chars.length===1&&chars[0].userId===owner,'shop_character_not_owned');r=chars[0];r.lbItemNum=add(r.lbItemNum,n);remember('userCharaList',r,'charaId');return;
      }
      check(reward.type==='PIECE'||reward.type==='MAXPIECE','unsupported_shop_reward');def=master('piece',reward.id);
      check(whole(s.gameUser.cardCapacity)&&s.userPieceList.length+n<=s.gameUser.cardCapacity+100,'memoria_capacity_exceeded');
      var lb=reward.type==='MAXPIECE'?4:0,level=lb?growth.pieceMaxLevel(def.rank,lb):1,stats=growth.pieceStats(def,level,lb);
      for(var i=0;i<n;i++){
        r={id:uuid(owner,key,slot++),userId:owner,pieceId:reward.id,level:level,experience:0,lbCount:lb,attack:stats.attack,defense:stats.defense,hp:stats.hp,protect:false,archive:0,createdAt:time};
        check(!s.userPieceList.concat(s.userPieceArchiveList||[]).some(function(x){return x.id===r.id;}),'shop_piece_id_collision');s.userPieceList.push(r);remember('userPieceList',r,'id');
      }
    });
    var ledger=p.shopLedger||(p.shopLedger={stock:{}}),row={userId:owner,shopItemId:o.id,num:total,createdAt:original.createdAt||time};
    if(visitRow(p,o,availableAt)){
      ledger.visit.stock[String(o.id)]={num:total,createdAt:row.createdAt,period:current};
    }else{
      if(!ledger.stock)ledger.stock={};
      ledger.stock[String(o.id)]={num:total,createdAt:row.createdAt,period:current};
      if(recurring(o)){
        if(!ledger.periods)ledger.periods={};
        var history=ledger.periods[String(o.id)]||(ledger.periods[String(o.id)]={});
        history[current]=clone(original);history[current].num=total;history[current].createdAt=row.createdAt;history[current].period=current;
      }
    }
    var list=s.userShopItemList||(s.userShopItemList=[]);s.userShopItemList=list.filter(function(x){return x.shopItemId!==o.id;}).concat([row]);
    var body={resultCode:'success',userShopItemList:[clone(row)]};Object.keys(delta).forEach(function(k){body[k]=hydrate(k,delta[k],c);});
    p.shopLast={key:key,revision:saved.revision+1,body:clone(body)};return {changed:true,profile:p,body:body};
  }
  return {page:page,buy:buy,stock:stock,prepare:prepare,enter:enter,museumBalance:museumBalance};
}));
