/* SPDX-License-Identifier: GPL-3.0-only
 * Permanent offline lottery: all changes belong to one profile commit.
 * Published weights are source data; hidden guarantee ordering is an explicit
 * local reconstruction, not a claim of original-server bit-for-bit parity.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'),require('./gacha-odds'),require('./gacha-discovery'));
  else root.MagiaOfflineOrdinaryGacha=factory(root.MagiaOfflineGrowth,root.MagiaOfflineGachaOdds,root.MagiaOfflineGachaDiscovery);
}(this,function(growth,odds,discovery){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function check(ok,code){if(!ok)throw Error(code);}
  function whole(x){return growth.integer(x)&&x>=0&&x<=9007199254740991;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'gacha_counter_overflow');return a+b;}
  function stamp(time){var d=new Date(time.replace(/\//g,'-').replace(' ','T')+'Z');
    check(isFinite(d.getTime())&&d.toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')===time,'invalid_gacha_clock');return d.getTime();}
  function day(time){return Math.floor(stamp(time)/86400000);}
  function localId(owner,key,slot){
    var input=owner+'|ordinary|'+key+'|'+slot,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}
      out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function simulated(pool){return !!(pool&&pool.approximation&&['offline-known-display-roster-uniform-v1','offline-confirmed-roster-uniform-v1'].indexOf(pool.approximation.policy)>=0&&pool.approximation.localOnly===true);}
  function madoiro753(p){return !!(p&&p.madoiro753==='madoiro-753-20210822-v1'&&p.schedule.id===753&&p.schedule.gachaGroupId===1700000753&&p.bonusItemId==='GACHA_FREEBIE_MEDAL_PINK_753');}
  function used753(profile){return (profile.ordinaryGacha&&profile.ordinaryGacha.receipts||[]).some(function(r){return r.scheduleId===753&&r.beanKind==='PICKUP10';});}
  function sourceBound(pool){return !!(pool&&pool.localReconstruction&&['historia-1530-1531-source-bound-v1','source-family-gacha-rules-v1','source-image-ten-guarantee-v1'].indexOf(pool.localReconstruction.policy)>=0);}
  // Receipt array order is durable commit order; historical clocks may move
  // backwards. Never sort these records by createdAt or reissue their rewards.
  function haregiFree(p,bean){return bean==='PICKUP10'&&p.sharedPity&&p.sharedPity.key==='haregi-pickup-20201228'&&
    p.sharedPity.groupId===1601212588&&[594,595,596].indexOf(p.schedule.id)>=0;}
  // Days belong to the profile's content clock. Ordinary paid transactions leave
  // this map alone. Unused dates need no entry and cannot accrue on later days.
  function haregiTaken(profile,time){
    var book=profile.historicalGachaUsage,days=book&&book.periods,d=time.slice(0,10);
    return ['historical-gacha-545','historical-gacha-544','historical-gacha-543'].some(function(k){
      var u=days&&days[k];return !!(u&&u.days&&u.days[d]);});
  }
  function typePityReplay(r){
    if(!r)return null;
    var familyGroup=r.scheduleId>=117&&r.scheduleId<=122?1600802117:[319,323,324].indexOf(r.scheduleId)>=0?1600909319:[588,589,590,594,595,596].indexOf(r.scheduleId)>=0?1601212588:0;
    if(!familyGroup)return null;
    if(r.sharedPityReplay)return clone(r.sharedPityReplay);
    var a=r.animation,g=a&&a.userGachaGroup,n=r.beanKind==='RARE10'||r.beanKind==='PICKUP10'&&[594,595,596].indexOf(r.scheduleId)>=0?10:r.beanKind==='RARE'?1:0,rs=a&&a.gachaResultList;
    if(!g||!n||!Array.isArray(rs)||rs.length!==n)return null;
    if(g.gachaGroupId!==1600000000+r.scheduleId&&g.gachaGroupId!==familyGroup)return null;
    if(!whole(g.count)||g.count>=100||!whole(g.paid))return null;
    if(rs.some(function(x){return !x||['CARD','PIECE'].indexOf(x.type)<0||!/^RANK_[1-4]$/.test(x.rarity);}))return null;
    return {version:1,userId:g.userId,groupId:g.gachaGroupId,draws:n,hasTop:rs.some(function(x){return x.type==='CARD'&&x.rarity==='RANK_4';}),postCount:g.count,paid:g.paid};
  }
  function haregiReturnCount(profile,held,family){
    var m=held.sharedPityMigration,rows=profile.ordinaryGacha&&profile.ordinaryGacha.receipts;
    if(!Array.isArray(rows)||!whole(m.afterReceipt)||m.afterReceipt<1||m.afterReceipt>=rows.length||
       !rows[m.afterReceipt-1]||rows[m.afterReceipt-1].requestId!==m.afterRequest)return held.count;
    var owner=profile.state.gameUser.userId,groups=profile.state.userGachaGroupList||[],left={},misses=0;
    // Walk backwards from the saved independent per-pool counts. If fewer than n
    // misses remain in a pool, this receipt contains its last top card. This
    // also works after the old client has compacted the result animations.
    for(var i=rows.length-1;i>=m.afterReceipt;i--){
      var r=rows[i];if(!r||family.indexOf(r.scheduleId)<0)continue;
      var id=r.scheduleId,n=r.beanKind==='RARE10'?10:r.beanKind==='RARE'?1:0;
      if(!n)return held.count;
      if(left[id]===undefined){
        var gs=groups.filter(function(g){return g.gachaGroupId===1600000000+id;});
        if(gs.length!==1||gs[0].userId!==owner||!whole(gs[0].count)||gs[0].count>=100)return held.count;
        left[id]=gs[0].count;
      }
      if(left[id]<n)return Math.min(99,misses+left[id]);
      left[id]-=n;misses+=n;
    }
    return Math.min(99,held.count+misses);
  }
  // Each published period owns an independent counter. Pre-fix source-image
  // draws reset count to zero and do not increment totalCount. Their receipts
  // prove whole misses but shuffle ten-draw results, so any mixed ten ends
  // the provable suffix (never guess the CARD_4 position).
  var attributePeriods=[582,647,795];
  var swimsuitSoloOrdinaryPeriods=[1062,1071];
  function independentAttribute(p){
    // Both old ordinary solo pools also shuffled ten-draws and stored zero streaks;
    // use the same conservative, owner-bound receipt suffix, never a paid-step receipt.
    return !!(p&&(p.attributePeriodPity==='publisher-attribute-independent-100-v1'&&attributePeriods.indexOf(p.schedule.id)>=0||
      p.soloSwimsuitOrdinaryPity==='jp-swimsuit-solo-2022-v1'&&swimsuitSoloOrdinaryPeriods.indexOf(p.schedule.id)>=0)&&
      p.schedule.gachaGroupId===1802000000+p.schedule.id&&p.rule.policy==='explicit-slot-guarantees-v1'&&p.rule.pityAt===100);
  }
  function attributeGroup(profile,p){
    var id=p.schedule.id,gid=p.schedule.gachaGroupId,oldId=1900000000+id,owner=profile.state.gameUser.userId,
      groups=profile.state.userGachaGroupList||[],rows=profile.ordinaryGacha&&profile.ordinaryGacha.receipts||[],
      saved=groups.filter(function(g){return g.gachaGroupId===gid;}),legacy=groups.filter(function(g){return g.gachaGroupId===oldId;});
    check(saved.length<=1,'duplicate_gacha_group');
    var h=saved[0],l=legacy[0],a=h&&h.attributePeriodCheckpoint,latest=l&&l.recentGachaAt||null;
    if(h)check(h.userId===owner&&whole(h.count)&&h.count<100&&whole(h.paid),'invalid_lottery_pity');
    function result(n){var g=h?clone(h):{userId:owner,gachaGroupId:gid,paid:0,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0,currentScheduleId:id,resetCount:0};
      g.count=Math.min(99,n);return {persisted:!!h,rebased:!!h&&h.count!==g.count,group:g,legacyLastAt:latest};}
    if(!Array.isArray(rows))return result(0);
    if(h&&(!a||!whole(a.row)||a.row<1||a.row>rows.length||!rows[a.row-1]||rows[a.row-1].scheduleId!==id||
            rows[a.row-1].requestId!==a.request||rows[a.row-1].id!==localId(owner,a.request,'receipt')))return result(0);
    // A malformed imported *old* group cannot reset verified new payments
    // forever. Only a new receipt in this period since the sealed checkpoint
    // introduces old-client draw uncertainty; unrelated receipts have no effect.
    if(legacy.length>1||l&&(l.userId!==owner||l.currentScheduleId!==id||l.count!==0||l.paid!==0||l.totalCount!==0||!latest)){
      if(h){for(var k=a.row;k<rows.length;k++)if(rows[k]&&rows[k].scheduleId===id)return result(0);}
      return result(h?h.count:0);
    }
    var floor=h?a.row:0,miss=0,saw=false,seen=Object.create(null);
    for(var j=rows.length-1;j>=floor;j--){
      var r=rows[j];if(!r||r.scheduleId!==id)continue;
      if(!l||!saw&&r.createdAt!==latest)return result(0);
      saw=true;
      var n=r.beanKind==='RARE10'?10:r.beanKind==='RARE'?1:0,an=r.animation,g=an&&an.userGachaGroup,rs=an&&an.gachaResultList;
      if(!n||!r.requestId||seen[r.requestId]||r.id!==localId(owner,r.requestId,'receipt')||
         !g||g.userId!==owner||g.gachaGroupId!==oldId||g.currentScheduleId!==id||g.count!==0||g.paid!==0||g.totalCount!==0||
         g.recentGachaAt!==r.createdAt||!Array.isArray(rs)||rs.length!==n||rs.some(function(x){return !x||
           (x.type!=='CARD'&&x.type!=='PIECE')||!/^RANK_[1-4]$/.test(x.rarity)||!whole(x.type==='CARD'?x.cardId:x.pieceId);}))return result(miss);
      seen[r.requestId]=true;
      if(rs.some(function(x){return x.type==='CARD'&&x.rarity==='RANK_4';}))return result(miss);
      miss+=n;if(miss>=99)return result(99);
    }
    if(!saw&&h&&latest!==a.legacyLastAt)return result(0);
    return result(miss+(h?h.count:0));
  }

  var mayGroupId=1800514085;
  function mayFamily(p){
    return !!(p&&p.mayAttributePity&&p.mayAttributePity.key==='jp-attribute-20180514'&&
      p.schedule.id>=85&&p.schedule.id<=89&&p.schedule.gachaGroupId===mayGroupId&&p.rule.pityAt===100);
  }
  function mayGroup(profile,pool){
    // Legacy draws did not track a streak: count=0 even after an ordinary miss.
    // The durable per-pool total counts individual cards. Use that to check
    // receipt continuity; never infer ten-draw order from a shuffled animation.
    var groups=profile.state.userGachaGroupList||[],owner=profile.state.gameUser.userId,
      rows=profile.ordinaryGacha&&profile.ordinaryGacha.receipts||[],totals=[0,0,0,0,0],seen={},bad=false;
    var held=groups.filter(function(g){return g.gachaGroupId===mayGroupId;});
    check(held.length<=1,'duplicate_gacha_group');
    var h=held[0],anchor=h&&h.may2018Anchor;
    if(h){check(h.userId===owner,'invalid_gacha_group_owner');check(whole(h.count)&&h.count<100,'invalid_lottery_pity');}
    groups.forEach(function(g){var id=g.gachaGroupId-1900000000,i=id-85;if(i<0||i>4||!whole(i))return;
      if(seen[id]||g.userId!==owner||!whole(g.totalCount)||g.count!==0||g.paid!==0){bad=true;totals[i]=-1;}
      else totals[i]=g.totalCount;seen[id]=true;
    });
    var valid=anchor&&Array.isArray(anchor.totals)&&anchor.totals.length===5&&anchor.totals.every(function(n){return n===-1||whole(n);});
    function result(count,basis){var g=h?clone(h):{userId:owner,gachaGroupId:mayGroupId,paid:0,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0,currentScheduleId:pool.schedule.id,resetCount:0};
      g.count=Math.min(99,count);return {status:'READY',group:g,persisted:!!h,rebased:!!h&&g.count!==h.count,totals:totals,basis:basis};}
    if(!Array.isArray(rows))return result(0,'unverified-legacy-state');
    if(valid&&anchor.totals.every(function(n,i){return n===totals[i];})&&(!bad||
       whole(anchor.row)&&anchor.row>0&&rows[anchor.row-1]&&rows[anchor.row-1].requestId===anchor.request&&
       !rows.slice(anchor.row).some(function(r){return r&&r.scheduleId>=85&&r.scheduleId<=89;})))return result(h.count,anchor.basis);
    if(bad)return result(0,'unverified-legacy-state');
    if(h&&(!valid||!whole(anchor.row)||anchor.row<1||!rows[anchor.row-1]||rows[anchor.row-1].requestId!==anchor.request))
      return result(0,'unverified-legacy-checkpoint');
    var cursor=valid?anchor.totals.slice():[0,0,0,0,0],count=h?h.count:0,basis=h?anchor.basis:'receipt-order',requests=Object.create(null);
    for(var j=h?anchor.row:0;j<rows.length;j++){
      var r=rows[j];if(!r||typeof r.scheduleId!=='number'||r.scheduleId<85||r.scheduleId>89)continue;
      var i=r.scheduleId-85,n=r.beanKind==='RARE10'?10:r.beanKind==='RARE'?1:0;
      var a=r.animation,g=a&&a.userGachaGroup,rs=a&&a.gachaResultList;
      if(!n||!r.id||!r.requestId||requests[r.requestId])return result(0,'unverified-legacy-history');
      requests[r.requestId]=true;
      cursor[i]+=n;
      if(!g||g.userId!==owner||g.gachaGroupId!==1900000000+r.scheduleId||g.currentScheduleId!==r.scheduleId||
         g.count!==0||g.paid!==0||!whole(g.totalCount)||g.totalCount<n||!Array.isArray(rs)||rs.length!==n||
         rs.some(function(v){return !v||['CARD','PIECE'].indexOf(v.type)<0||!/^RANK_[1-4]$/.test(v.rarity);})){
        count=0;basis='proven-suffix';continue;
      }
      if(g.totalCount!==cursor[i]){count=0;basis='proven-suffix';cursor[i]=g.totalCount;}
      var tops=rs.filter(function(x){return x.type==='CARD'&&x.rarity==='RANK_4';}).length;
      if(tops){count=0;basis=tops===n?'receipt-order':'proven-suffix';}
      else count+=n;
    }
    // There is an unlocated gap after the last observed draw in some pool, not
    // a proven string of misses. Do not mint credit, gifts, or a retroactive four-star.
    if(!cursor.every(function(n,i){return n===totals[i];}))return result(0,'unverified-legacy-tail');
    return result(count,basis);
  }

  function sharedPityState(profile,catalog,pool){
    var c=pool.sharedPity;if(!c)return null;
    // Source-bound families only; this is not an arbitrary shared-group API.
    var family=c.key==='daily-type-20180802'&&c.groupId===1600802117?[117,118,119,120,121,122]:
      c.key==='disc-pickup-20190909'&&c.groupId===1600909319&&c.sourceKey==='wiki:15411:45'&&c.sourceSectionSHA256==='84682aabe5fb82cc330fedb7502de555efabedfdf32ed31c7a4f803715f1c987'&&JSON.stringify(c.sourceKeys)==='["wiki:15411:45","wiki:15411:42","wiki:15411:38"]'?[319,323,324]:
      c.key==='haregi-pickup-20201228'&&c.groupId===1601212588&&c.sourceKey==='notice:278723508'?[588,589,590,594,595,596]:null;
    check(c.version===1&&family&&family.indexOf(pool.schedule.id)>=0&&Array.isArray(c.members)&&c.members.length===family.length&&pool.schedule.gachaGroupId===c.groupId&&pool.rule.pityAt===100,'invalid_shared_pity_contract');
    var owner=profile.state.gameUser.userId,groups=profile.state.userGachaGroupList||[],held=groups.filter(function(g){return g.gachaGroupId===c.groupId;});
    check(held.length<=1,'duplicate_shared_pity_group');
    if(held.length){var h=held[0],m=h.sharedPityMigration;check(h.userId===owner&&whole(h.count)&&h.count<100&&m&&m.version===1&&m.key===c.key,'invalid_shared_pity_state');var projected=clone(h);if(c.groupId===1601212588)projected.count=haregiReturnCount(profile,h,family);return {status:'READY',group:projected,persisted:true,rebased:projected.count!==h.count};}
    var ledger=profile.ordinaryGacha||{receipts:[]},rows=ledger.receipts,usage=profile.historicalGachaUsage,missing=[],seen={},count=0,total=0,last=null,anchor=null,local={},transactions={},legacyCounts={},unknown=[];
    check(Array.isArray(rows),'invalid_gacha_history');
    c.members.forEach(function(m,i){
      check(m.scheduleId===family[i]&&m.legacyGroupId===1600000000+m.scheduleId&&typeof m.periodKey==='string','invalid_shared_pity_member');
      var p=catalog.ordinaryGacha.pools[m.scheduleId];check(p&&p.sharedPity&&JSON.stringify(p.sharedPity)===JSON.stringify(c)&&p.historicalContract.periodKey===m.periodKey,'incomplete_shared_pity_family');
      local[m.scheduleId]={member:m,rows:[],groups:groups.filter(function(g){return g.gachaGroupId===m.legacyGroupId;})};transactions[m.scheduleId]=0;
    });
    rows.forEach(function(r,index){
      var l=r&&local[r.scheduleId];if(!l)return;
      transactions[r.scheduleId]++;l.rows.push(r);last=r;
      if(!r.id||!r.requestId||seen[r.id]||seen[r.requestId])missing.push({scheduleId:r.scheduleId,receiptId:r.id,reason:'duplicate_or_missing_receipt_identity'});
      seen[r.id]=true;seen[r.requestId]=true;
      var q=typePityReplay(r),n=r.beanKind==='RARE10'?10:r.beanKind==='RARE'?1:0;total=add(total,n);
      if(!q||q.version!==1||q.userId!==owner||q.groupId!==l.member.legacyGroupId||q.draws!==n||!n||typeof q.hasTop!=='boolean'||!whole(q.postCount)||q.postCount>=100||!whole(q.paid)||q.hasTop&&q.postCount>=n||!q.hasTop&&q.postCount<n){count=null;l.last=null;unknown.push(r.id);return;}
      // The stored post-count also works for older, shuffled ten-draw displays.
      // A first non-top receipt may inherit an unrecorded prefix. Its
      // post-count proves that zero is not a valid starting point; only a
      // later CARD4 in append order can anchor the shared counter again.
      if(l.rows.length===1&&!q.hasTop&&q.postCount>n){count=null;unknown.push(r.id);}
      if(l.last&&!q.hasTop&&q.postCount!==l.last.postCount+n)missing.push({scheduleId:r.scheduleId,receiptId:r.id,reason:'per_pool_counter_chain_mismatch'});
      l.last=q;
      if(q.hasTop){count=q.postCount;anchor=r.id;unknown=[];}else if(count!==null)count=add(count,n);
    });
    c.members.forEach(function(m){
      var l=local[m.scheduleId],gs=l.groups,u=usage&&usage.periods&&usage.periods[m.periodKey],tx=transactions[m.scheduleId];
      check(gs.length<=1,'duplicate_gacha_group');
      if((u&&u.total||0)!==tx||u&&(!whole(u.total)||usage.version!==1))missing.push({scheduleId:m.scheduleId,reason:'receipt_transaction_count_mismatch',receipts:tx,recordedTransactions:u&&u.total});
      if(tx&&!u)missing.push({scheduleId:m.scheduleId,reason:'missing_transaction_count'});
      if(tx&&!gs.length)missing.push({scheduleId:m.scheduleId,reason:'missing_legacy_group'});
      if(gs.length){var g=gs[0];
        check(g.userId===owner,'invalid_gacha_group_owner');check(whole(g.count)&&g.count<100,'invalid_lottery_pity');check(whole(g.paid),'gacha_counter_overflow');legacyCounts[m.legacyGroupId]=g.count;
        if(!tx&&(g.count||g.paid||g.recentGachaAt||g.totalCount))missing.push({scheduleId:m.scheduleId,reason:'legacy_group_without_receipts'});
        if(l.last&&(g.count!==l.last.postCount||g.paid!==l.last.paid))missing.push({scheduleId:m.scheduleId,reason:'latest_receipt_counter_mismatch'});
      }
    });
    if(count===null)missing.push({reason:'missing_results_after_latest_known_top',receiptIds:unknown,required:'CARD4 presence and post-count for the last unknown receipt, or a later CARD4 post-count; then every subsequent draw count in append order'});
    var fallback=missing.length>0,initial=fallback?Object.keys(legacyCounts).reduce(function(n,k){return Math.max(n,legacyCounts[k]);},0):Math.min(count,99);
    // Missing/cleared history does not disable the campaign. A one-time local
    // compatibility migration keeps the best extant counter, never their sum.
    // This is deliberately labelled fallback, not recovered chronological truth.
    // Legacy independent groups could exceed a shared threshold. Preserve the
    // observed debt in the audit; next draw is guaranteed, no retroactive grant.
    var group={userId:owner,gachaGroupId:c.groupId,count:initial,paid:0,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0,currentScheduleId:last?last.scheduleId:pool.schedule.id,resetCount:0,
      sharedPityMigration:{version:1,key:c.key,mode:fallback?'fallback-max-legacy-count-v1':last?'receipt-append-order-v1':'new-campaign-v1',legacyCounts:legacyCounts,reconstructionGaps:missing,legacyReceiptCount:Object.keys(transactions).reduce(function(n,k){return n+transactions[k];},0),lastLegacyReceiptId:last?last.id:null,lastTopReceiptId:anchor,observedDraws:total,observedSinceTop:fallback?null:count,overdueBeforeMigration:!fallback&&count>=100,legacyGroupsRetained:true}};
    if(last)group.recentGachaAt=last.createdAt;
    return {status:'READY',group:group,persisted:false};
  }
  // JP 2020 anime weekends and original dated Rare schedule records. Old
  // receipt order is commit order (content clocks are user-selectable).
  var animeIds=[394,400,404,412,417,423,434,439,446,452,461],datedRare=[380,407,426],animeTag='jp-2020-anime-permanent-rare-v1';
  function formerRare(id){return animeIds.indexOf(id)>=0?1600000000+id:datedRare.indexOf(id)>=0?2000000000+id:0;}
  function usesRare(p){return p&&(p.animeRarePity===animeTag||p.schedule.id===1573&&p.schedule.gachaGroupId===1);}
  function rareState(profile,catalog){
    var pools=catalog.ordinaryGacha&&catalog.ordinaryGacha.pools;
    if(!pools||!pools[394]||pools[394].animeRarePity!==animeTag)return null;
    var marker=profile.animeRareProgress,owner=profile.state.gameUser.userId;
    if(marker){check(marker.version===1&&marker.owner===owner&&['shared','preserved'].indexOf(marker.mode)>=0,'invalid_anime_rare_progress');return {mode:marker.mode,marked:true};}
    var groups=profile.state.userGachaGroupList||[],kinds=profile.state.userGachaKindList||[],periods=profile.historicalGachaUsage&&profile.historicalGachaUsage.periods||{};
    var ids=animeIds.concat(datedRare),legacy={},gs={},last={},tx={},rolls={},kg={},datedKinds={},reason=null,seen=Object.create(null),since=0,used=false,oldTail=null,firstPermanent=false;
    function gap(r){if(!reason)reason=r;}
    ids.forEach(function(id){var old=formerRare(id);legacy[old]=id;tx[id]=0;rolls[id]=0;});
    groups.forEach(function(g){if(!g||!(g.gachaGroupId===1||legacy[g.gachaGroupId]))return;
      var id=g.gachaGroupId===1?1573:legacy[g.gachaGroupId];if(gs[id]||g.userId!==owner||!whole(g.count)||g.count>=100||!whole(g.paid))gap('invalid_or_ambiguous_group');
      gs[id]=g;if(id!==1573)used=true;
    });
    kinds.forEach(function(k){if(!k)return;var id=Math.floor((k.gachaKindId-1601000002)/10);
      if(animeIds.indexOf(id)>=0&&1601000002+10*id===k.gachaKindId){if(kg[id]||k.userId!==owner||!whole(k.totalCount))gap('invalid_anime_daily_kind');kg[id]=k;used=true;}
      var d=Math.floor(k.gachaKindId/100);if(datedRare.indexOf(d)>=0){used=true;if(k.userId!==owner||!whole(k.totalCount)||datedKinds[k.gachaKindId]!==undefined)gap('invalid_native_rare_kind');datedKinds[k.gachaKindId]=k.totalCount;}
    });
    animeIds.forEach(function(id){if(periods[pools[id].historicalContract.periodKey])used=true;});
    var rows=profile.ordinaryGacha&&profile.ordinaryGacha.receipts||[];
    if(!Array.isArray(rows))gap('unreadable_receipts');
    else rows.forEach(function(r){if(!r)return;var id=r.scheduleId,old=formerRare(id),main=id===1573;
      if(!old&&!main){if(r.animation&&r.animation.userGachaGroup&&r.animation.userGachaGroup.gachaGroupId===1)gap('other_permanent_receipt');return;}if(!main)used=true;
      var gid=main?1:old,n=/10$/.test(r.beanKind)?10:['RARE','DAILY'].indexOf(r.beanKind)>=0?1:0;
      if(!main){tx[id]++;rolls[id]+=n;}
      if(!r.id||!r.requestId||seen[r.id]||seen[r.requestId]||!n){gap('incomplete_receipt_identity');return;}seen[r.id]=seen[r.requestId]=true;
      var a=r.animation,g=a&&a.userGachaGroup,rs=a&&a.gachaResultList;
      if(!g||g.gachaGroupId!==gid||g.userId!==owner||g.currentScheduleId!==id||!whole(g.count)||g.count>=100||!whole(g.paid)||!Array.isArray(rs)||rs.length!==n||rs.some(function(v){return !v||['CARD','PIECE'].indexOf(v.type)<0||!/^RANK_[1-4]$/.test(v.rarity);})){gap('missing_or_conflicting_receipt_detail');return;}
      var tops=rs.filter(function(v){return v.type==='CARD'&&v.rarity==='RANK_4';}).length;
      if(datedRare.indexOf(id)>=0){
        // The old independent simulator shuffled results and always stored zero.
        if(g.count!==0||g.totalCount!==rolls[id])gap('independent_history_incomplete');
        if(tops===n)since=0;else if(tops)since=null;else if(since!==null)since+=n;
      }else{
        var prev=last[id],start=prev?prev.count:0;
        if(main&&!firstPermanent){firstPermanent=true;if(!tops&&g.count!==n)gap('permanent_prefix_not_attributable');}
        if(tops){if(g.count>=n)gap('invalid_post_top_counter');since=g.count;}
        else{if(g.count!==start+n)gap('missing_counter_chain');if(since!==null)since+=n;}
      }
      oldTail=r.id;last[id]=g;
    });
    if(!used&&!reason)return {mode:'shared',count:null,reason:null};
    ids.forEach(function(id){var g=gs[id],l=last[id],t=tx[id],k=kg[id];
      if(t&&!g||g&&!t&&(g.count||g.paid||g.recentGachaAt||g.totalCount))gap('group_without_matching_receipts');
      if(l&&(!g||l.count!==g.count||l.paid!==g.paid||l.currentScheduleId!==g.currentScheduleId||l.recentGachaAt!==g.recentGachaAt))gap('latest_group_mismatch');
      if(animeIds.indexOf(id)>=0){var u=periods[pools[id].historicalContract.periodKey];
        if((k?k.totalCount:0)!==t||(u?u.total:0)!==t||u&&(profile.historicalGachaUsage.version!==1||!u.days||Object.keys(u.days).some(function(k){return u.days[k]!==1;})||Object.keys(u.days).length!==t))gap('daily_usage_receipts_disagree');
      }else{
        if(g&&g.totalCount!==rolls[id])gap('independent_total_mismatch');
        var daily=datedKinds[id*100+11]||0,free=datedKinds[id*100+31]||0;
        if(daily+free>t||!g&&(daily||free))gap('native_kind_without_receipts');
      }
    });
    var perm=gs[1573],end=last[1573];
    if(end&&(!perm||end.count!==perm.count||end.paid!==perm.paid||end.recentGachaAt!==perm.recentGachaAt||end.currentScheduleId!==perm.currentScheduleId)||!end&&perm&&(perm.count||perm.paid||perm.recentGachaAt||perm.totalCount))gap('permanent_tail_not_proven');
    if(since===null)gap('last_top_order_unavailable');
    // No guessed credit, no reset, no lockout. On ambiguous imported/compacted
    // histories each original counter stays usable; no write on page reads.
    return {mode:reason?'preserved':'shared',count:reason?null:Math.min(99,since),observed:reason?null:since,reason:reason,last:oldTail};
  }
  function rareRoute(pool,rs){return rs&&rs.mode==='preserved'&&pool.animeRarePity===animeTag?formerRare(pool.schedule.id):pool.schedule.gachaGroupId;}
  function projectGroups(profile,catalog){
    var out=clone(profile.state.userGachaGroupList||[]),seen={};
    Object.keys(catalog.ordinaryGacha&&catalog.ordinaryGacha.pools||{}).forEach(function(id){var pool=catalog.ordinaryGacha.pools[id],c=pool.sharedPity;if(!c||seen[c.key])return;seen[c.key]=true;var state;try{state=sharedPityState(profile,catalog,pool);}catch(e){if(['invalid_lottery_pity','invalid_gacha_group_owner','duplicate_gacha_group','gacha_counter_overflow'].indexOf(e.message)>=0)return;throw e;}if(state.status==='READY'&&!state.persisted)out.push(state.group);else if(state.rebased)out.filter(function(g){return g.gachaGroupId===c.groupId;})[0].count=state.group.count;});
    attributePeriods.concat(swimsuitSoloOrdinaryPeriods).forEach(function(id){
      var p=catalog.ordinaryGacha&&catalog.ordinaryGacha.pools[id];if(!independentAttribute(p))return;
      var state=attributeGroup(profile,p),g=out.filter(function(v){return v.gachaGroupId===p.schedule.gachaGroupId;})[0];
      if(g)g.count=state.group.count;else out.push(state.group);
    });
    var mp=catalog.ordinaryGacha&&catalog.ordinaryGacha.pools[85];
    if(mayFamily(mp)){var ms=mayGroup(profile,mp),mg=out.filter(function(g){return g.gachaGroupId===mayGroupId;})[0];
      if(mg)mg.count=ms.group.count;else out.push(ms.group);}
    var rs=rareState(profile,catalog);
    if(rs&&rs.mode==='shared'&&!rs.marked&&rs.count!==null){var row=out.filter(function(v){return v.gachaGroupId===1;})[0];
      if(!row){row={userId:profile.state.gameUser.userId,gachaGroupId:1};out.push(row);}row.count=rs.count;}
    return out;
  }
  function stepCount(profile,pool){
    var rows=(profile.state.userGachaGroupList||[]).filter(function(g){return g.gachaGroupId===pool.schedule.gachaGroupId;});
    check(rows.length<=1,'duplicate_gacha_group');var n=rows.length&&rows[0].historicalStepupDraws!==undefined?rows[0].historicalStepupDraws:0;
    check(whole(n)&&n<=pool.historicalStepup.steps.length,'invalid_stepup_progress');return n;
  }
  function poolOf(catalog,id){var all=catalog.ordinaryGacha;
    check(all&&all.activeScheduleIds.indexOf(id)>=0,'unsupported_gacha_schedule');
    var p=all.pools[String(id)];check(p&&p.schedule.id===id&&(['RARE','STARTDASH','STARTDASH_MEMORIA'].indexOf(p.schedule.gachaType)>=0||(sourceBound(p)||madoiro753(p))&&p.schedule.gachaType==='PICKUP'||simulated(p)&&(p.schedule.gachaType==='PICKUP'||p.confirmedSpecial===true&&p.schedule.gachaType==='SPECIAL')),'invalid_ordinary_pool');return p;}
  function starter(pool){return pool.schedule.gachaType==='STARTDASH'||pool.schedule.gachaType==='STARTDASH_MEMORIA';}
  function eligibility(profile,pool,contentTime,accountTime){
    var s=pool.schedule;
    // Calendar availability applies to every schedule, including starters.
    // Within that period retain the original account expiry and usage rules.
    if((s.startAt&&stamp(contentTime)<stamp(s.startAt))||(s.endAt&&stamp(contentTime)>stamp(s.endAt)))return 'gacha_outside_period';
    if(himena966(pool)){
      var g=(profile.state.userGachaGroupList||[]).filter(function(r){return r.gachaGroupId===378;});
      if(g.length>1||g.length&&(!g[0]||g[0].userId!==profile.state.gameUser.userId||g[0].currentScheduleId!==966||
        !whole(g[0].count)||g[0].count>=100||!whole(g[0].paid)))return 'invalid_himena966_source_counter';
    }
    if(pool.offlineUnavailable==='gacha_rules_unrecovered')return 'gacha_rules_unrecovered';
    if(sourceBound(pool)&&pool.historicalStepup&&stepCount(profile,pool)>=pool.historicalStepup.steps.length)return 'gacha_stepup_exhausted';
    if(starter(pool)){
      var field=s.gachaType==='STARTDASH'?'startdashGachaExpiredAt':'startdashMemoriaGachaExpiredAt';
      var expires=profile.state.gameUser[field],kind=s.gachaKindList[0];
      // A progressed/imported profile can have no starter entitlement. Keep
      // that offer absent; do not invent a new expiry or abort unrelated pools.
      // AnnounceView likewise treats an absent expiry as no starter offer.
      if(expires===undefined||expires===null)return 'startdash_not_available';
      check(typeof expires==='string','missing_startdash_expiry');
      var used=(profile.state.userGachaKindList||[]).some(function(k){return k.gachaKindId===kind.gachaKindId&&k.totalCount>0;});
      // Legacy receipts also protect a used one-time offer across migrations.
      used=used||((profile.ordinaryGacha||{}).receipts||[]).some(function(r){return r.scheduleId===s.id;});
      return used?'startdash_already_used':stamp(accountTime)>=stamp(expires)?'startdash_expired':null;
    }
    return null;
  }
  // Historical contracts are distinct from archived independent-weight pools.
  // The ledger is committed only as part of the existing lottery transaction.
  function himena966(pool){
    return pool.schedule.id===966&&pool.schedule.gachaGroupId===378&&pool.ruleEvidence&&pool.ruleEvidence.contractPolicy==='jp-20220523-himena-966-v1';
  }
  function himena967(pool){
    return pool.schedule.id===967&&pool.schedule.gachaGroupId===379&&pool.historicalContract&&pool.historicalContract.periodKey==='historical-gacha-817';
  }
  function historicalUsage(profile,pool,time){
    var c=pool.historicalContract;if(!c)return null;
    check(c.version===1&&typeof c.periodKey==='string','invalid_historical_gacha_contract');
    var all=profile.historicalGachaUsage||{version:1,periods:{}},u=all.periods[c.periodKey]||{total:0,days:{}};
    check(all.version===1&&whole(u.total),'invalid_historical_gacha_usage');
    // The archived 379 counter counts ten-draw transactions, not cards drawn.
    // Do not adopt obsolete local 25/250-stone receipts as paid steps.
    if(himena967(pool)){
      var h=(profile.state.userGachaGroupList||[]).filter(function(v){return v.gachaGroupId===379;}),g=h[0];
      var invalid=h.length>1||g&&(g.userId!==profile.state.gameUser.userId||g.currentScheduleId!==967||!whole(g.totalCount)||g.totalCount>5||
        !whole(g.count)||g.count>10*g.totalCount||!whole(g.paid)||['dailyCount','weeklyCount','monthlyCount'].some(function(k){return !whole(g[k])||g[k]>g.totalCount;})||
        (g.totalCount>0&&(typeof g.recentGachaAt!=='string'||!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(g.recentGachaAt))));
      if(all.periods[c.periodKey]&&(!g||u.total!==g.totalCount))invalid=true;
      return {contract:c,usage:{total:invalid?5:g?g.totalCount:0,days:{}},invalid:!!invalid,day:time.slice(0,10),daily:0};
    }
    var d=time.slice(0,10),n=u.days[d]||0;check(whole(n),'invalid_historical_gacha_daily');
    return {contract:c,usage:u,day:d,daily:n};
  }
  function historicalUnavailable(profile,pool,time){
    var x=historicalUsage(profile,pool,time);if(!x)return null;
    if(x.invalid)return 'invalid_himena967_source_counter';
    if(x.contract.kind==='STEPUP'&&x.usage.total!==x.contract.stepIndex)return x.usage.total>=x.contract.stepCount?'stepup_completed':'stepup_wrong_step';
    if(x.contract.lifetimeLimit&&x.usage.total>=x.contract.lifetimeLimit)return 'only_gacha_already_used';
    // Imported old profiles can retain the original local kind counter or a compact receipt without the period ledger.
    if(pool.schedule.offlinePaidSwimsuitSingle===true){
      var id=pool.schedule.id,owner=profile.state.gameUser.userId,k=pool.schedule.gachaKindList[0];
      if((profile.state.userGachaKindList||[]).some(function(v){return v.userId===owner&&v.gachaKindId===k.gachaKindId&&whole(v.totalCount)&&v.totalCount>0;})||
         ((profile.ordinaryGacha||{}).receipts||[]).some(function(v){return v.scheduleId===id&&(v.beanKind==='RARE10'||v.beanKind==='RARE');}))return 'only_gacha_already_used';
    }
    if(x.contract.dailyLimit&&x.daily>=x.contract.dailyLimit)return 'daily_gacha_already_used';
    return null;
  }
  function historicalCommit(profile,pool,time,bean){
    if(himena967(pool)){
      var hc=pool.historicalContract,book=profile.historicalGachaUsage||(profile.historicalGachaUsage={version:1,periods:{}});
      book.periods[hc.periodKey]={total:hc.stepIndex+1,days:{}};return;
    }
    var x=historicalUsage(profile,pool,time);if(!x)return;
    var all=profile.historicalGachaUsage||(profile.historicalGachaUsage={version:1,periods:{}}),u=all.periods[x.contract.periodKey];
    if(!u)u=all.periods[x.contract.periodKey]={total:0,days:{}};
    u.total=add(u.total,1);if(x.contract.dailyLimit||haregiFree(pool,bean))u.days[x.day]=add(u.days[x.day]||0,1);
  }
  function selectKind(profile,pool,bean,time){
    var kinds=pool.schedule.gachaKindList.filter(function(k){return k.beanKind===bean;});
    check(kinds.length===1,'unsupported_gacha_kind');var k=kinds[0];
    if(bean==='RARE'&&k.needQuantity===0){
      var used=(profile.state.userGachaKindList||[]).filter(function(x){return x.gachaKindId===k.gachaKindId;});
      check(used.length<=1,'duplicate_gacha_kind');
      // Clock rollback must not produce a second free draw for a past day.
      if(used.length&&day(used[0].recentGachaAt)>=day(time))k=pool.paidSingleKind;
    }
    k=clone(k);
    if(sourceBound(pool)&&pool.historicalStepup){
      var step=stepCount(profile,pool),plan=pool.historicalStepup.steps[Math.min(step,pool.historicalStepup.steps.length-1)];
      k.needQuantity=plan.cost;k.displayTitle='STEP '+(step+1)+' / 7 十连扭蛋';if(step===pool.historicalStepup.steps.length){k.enable=false;k.displayTitle='七步已完成';}
    }
    if(k.type==='DAILY'&&!haregiFree(pool,bean)&&!(pool.historicalContract&&pool.historicalContract.contentDayLedger)){
      var rows=(profile.state.userGachaKindList||[]).filter(function(x){return x.gachaKindId===k.gachaKindId;});
      if(rows.length&&day(rows[0].recentGachaAt)>=day(time))k.enable=false;
    }
    if((pool.confirmedSpecial===true||madoiro753(pool))&&k.type==='ONLY'){
      if(madoiro753(pool)&&used753(profile))k.enable=false;
      var only=(profile.state.userGachaKindList||[]).filter(function(x){return x.gachaKindId===k.gachaKindId;});
      check(only.length<=1,'duplicate_gacha_kind');
      if(only.length){check(only[0].userId===profile.state.gameUser.userId,'invalid_gacha_kind_owner');check(whole(only[0].totalCount),'invalid_gacha_kind_count');if(only[0].totalCount>=k.times)k.enable=false;}
    }
    return k;
  }
  function currentHistoricalPool(profile,pool,time){
    var dynamic=pool.historicalSteps;if(!dynamic)return pool;
    check(dynamic.version===1&&dynamic.policy==='single-public-id-internal-step-v1'&&Array.isArray(dynamic.steps)&&dynamic.steps.length>0,'invalid_single_id_step_contract');
    var use=historicalUsage(profile,pool,time),index=Math.min(use.usage.total,dynamic.steps.length-1),step=dynamic.steps[index];
    check(use.contract.kind==='STEPUP'&&step.historicalContract.periodKey===use.contract.periodKey&&step.historicalContract.stepIndex===index&&step.historicalContract.stepCount===dynamic.steps.length&&String(step.kind.gachaScheduleIds)===String(pool.schedule.id),'invalid_single_id_step_binding');
    var out=clone(pool);out.schedule.gachaKindList=[clone(step.kind)];out.rule=clone(step.rule);out.historicalContract=clone(step.historicalContract);return out;
  }
  // Original JP notices 278347147, 246557153 and 342428414: exactly these
  // three contemporary PICKUP schedules share one tea coin per result. The
  // IDs below select existing historical kinds; do not infer by bean or hue.
  var tea419='GACHA_FREEBIE_419_MEDAL';
  function teaPeriod(p){
    var s=p.schedule,id=s.id,group=s.gachaGroupId;
    if(s.gachaType!=='PICKUP')return false;
    if(id===422)return group===1900000422&&s.startAt==='2020/02/16 00:00:00'&&s.endAt==='2020/02/19 14:59:59'&&sourceBound(p);
    return (id===419&&group===2000000419&&s.startAt==='2020/02/14 17:00:00'&&s.endAt==='2020/02/25 14:59:59'||id===425&&group===2000000425&&s.startAt==='2020/02/23 00:00:00'&&s.endAt==='2020/02/26 14:59:59')&&s.viewParameterMap&&s.viewParameterMap.FREEBIE===tea419;
  }
  function teaKind(p,k){
    if(!teaPeriod(p)||!k.needQuantity)return false; // no change to free/promotional draw contracts
    var id=k.gachaKindId;
    if(p.schedule.id===422)return id===1800004221&&k.beanKind==='RARE'||id===1800004222&&k.beanKind==='RARE10';
    return id===p.schedule.id*100+11&&k.beanKind==='DAILY'||id===p.schedule.id*100+21&&k.beanKind==='PICKUP'||id===p.schedule.id*100+32&&k.beanKind==='PICKUP10';
  }
  // Original 38021 offers either one coupon or 25 stones, never both.
  // The proof is the displayed owner and exact tender, not an authority to spend.
  function cost380(profile,kind){
    var state=profile.state,owner=state.gameUser.userId,rows=state.userItemList||[];
    function held(id){
      var r=rows.filter(function(x){return x&&x.itemId===id;});
      if(!r.length)return {n:0,ok:true};
      if(r.length!==1||!whole(r[0].quantity))return {n:null,ok:false};
      if(r[0].userId!==owner)return {n:0,ok:r[0].quantity===0};
      return {n:r[0].quantity,ok:true};
    }
    var t=held('GACHA_TICKET'),f=held('PRESENTED_MONEY'),p=held('MONEY');
    var q={owner:owner,ownedTickets:t.n,free:f.n,paid:p.n,proof:null};
    if(typeof owner!=='string'||!owner||kind.gachaKindId!==38021||kind.gachaScheduleIds!=='380'||
       kind.beanKind!=='RARE'||kind.needPointKind!=='MONEY'||kind.needQuantity!==25||
       kind.substituteItemId!=='GACHA_TICKET'||!t.ok)return q;
    if(t.n>0)q.proof=JSON.stringify([owner,38021,'GACHA_TICKET',1,t.n]);
    else if(f.ok&&p.ok)q.proof=JSON.stringify([owner,38021,'MONEY',Math.min(f.n,25),25-Math.min(f.n,25),f.n,p.n]);
    return q;
  }
  function schedules(profile,catalog,time,contentTime){
    if(!catalog.ordinaryGacha)return [];
    var rare=rareState(profile,catalog);
    return catalog.ordinaryGacha.activeScheduleIds.map(function(id){var pool=currentHistoricalPool(profile,poolOf(catalog,id),contentTime||time),s=clone(pool.schedule);if(usesRare(pool))s.gachaGroupId=rareRoute(pool,rare);
      // The original result view reads this field on the played schedule;
      // 419/425 retain it already; only 422 uses reconstructed native kinds.
      if(s.id===422&&teaPeriod(pool)){s.viewParameterMap=s.viewParameterMap||{};s.viewParameterMap.FREEBIE=tea419;}
      var why=eligibility(profile,pool,contentTime||time,time),counterTime=simulated(pool)||pool.historicalContract?(contentTime||time):time;
      // Keep the original exhausted one-time offers. Historical schedules
      // outside their period are omitted instead of showing inert banners.
      var use=historicalUsage(profile,pool,contentTime||time);
      if(use&&use.contract.kind==='STEPUP'&&use.contract.stepIndex!==Math.min(use.usage.total,use.contract.stepCount-1))return null;
      var used=historicalUnavailable(profile,pool,contentTime||time);s.enable=!why&&!used;
      s.gachaKindList=s.gachaKindList.filter(function(k){return !haregiFree(pool,k.beanKind)||!haregiTaken(profile,counterTime);}).map(function(k){var kind=selectKind(profile,pool,k.beanKind,counterTime);if(s.id===380&&kind.gachaKindId===38021)kind.offlineCost380=cost380(profile,kind);if(why||used)kind.enable=false;return kind;});return why==='gacha_outside_period'||why==='startdash_not_available'?null:s;}).filter(function(s){return s!==null;});
  }
  function probability(catalog,id){return clone(poolOf(catalog,id).probability);}
  function hydrateResponse(raw,hydrate){var out=clone(raw);
    Object.keys(out).forEach(function(k){if(k!=='resultCode'&&k!=='gachaAnimation')out[k]=hydrate(k,out[k]);});return out;}
  // Old successful reconstructed-pool receipts may predate the three native
  // presentation fields. Repair a returned copy only: no reroll, debit or save.
  function animationProjection(animation,pool,bean){
    if(!pool||!pool.approximation||pool.approximation.batchPolicy!=='offline-local-reconstructed-gacha-batch-v1')return animation;
    var fields=['live2dDetail','messageId','message'];
    if(!fields.some(function(k){return animation[k]===undefined;}))return animation;
    var kinds=pool.schedule.gachaKindList.filter(function(k){return k.beanKind===bean;});
    check(kinds.length===1,'missing_reconstructed_native_kind');var kind=kinds[0];
    check(typeof kind.live2dDetail==='string'&&/^[0-9]{8}$/.test(kind.live2dDetail)&&whole(kind.messageId)&&kind.messageId>0&&typeof kind.message==='string'&&kind.message.length>0,'missing_reconstructed_native_animation');
    var out=clone(animation);fields.forEach(function(k){if(out[k]===undefined)out[k]=kind[k];});return out;
  }
  function draw(saved,catalog,params,time,random,hydrate,contentTime,preparedPool){
    var pool=preparedPool||currentHistoricalPool(saved.profile,poolOf(catalog,params.gachaScheduleId),contentTime||time),cfg=catalog.ordinaryGacha,request=params._offlineDrawId,selected=!!preparedPool,approx=simulated(pool);
    // 419 has bound PICKUP slot + streak evidence on top of its local approximate roster.
    var valentine=approx&&pool.schedule.id===419&&pool.schedule.gachaGroupId===2000000419&&pool.approximation.guaranteeSourcePolicy==='valentine419-pickup-guarantees-v1'&&pool.rule.policy==='explicit-slot-guarantees-v1';
    // The March 2020 rerun retains its approximate ordinary roster and durable group.
    // Only its notice-backed threshold and exact currency use the explicit rule path.
    var march455=approx&&pool.schedule.id===455&&pool.schedule.gachaGroupId===1900000455&&pool.approximation.noticeStreakPolicy==='jp-20200316-tsukuyo-455-v1'&&pool.rule.policy==='explicit-slot-guarantees-v1'&&pool.bonusItemId==='GACHA_FREEBIE_MEDAL_PURPLE_455';
    var dated=approx&&pool.animeRarePity===animeTag&&datedRare.indexOf(pool.schedule.id)>=0&&pool.rule.pityAt===100;
    var may=mayFamily(pool);
    if(approx)check(catalog.offlineApproxGacha&&catalog.offlineApproxGacha.enabled===true&&(pool.rule.policy==='offline-independent-samples-v1'||valentine||march455||dated||may),'offline_simulation_not_enabled');
    if(selected)check(pool.selectablePolicy==='indexed-selectable-draw-v1'&&pool.schedule.id===params.gachaScheduleId&&(pool.schedule.gachaType==='SELECTABLE_PICKUP'||pool.selectableMemoria===true&&pool.schedule.gachaType==='SELECTABLE_MEMORIA_PICKUP'),'invalid_selectable_draw_pool');
    check(typeof request==='string'&&/^[A-Za-z0-9._:-]{8,128}$/.test(request),'missing_or_invalid_draw_request_id');
    check((approx?['RARE','RARE10','PICKUP','PICKUP10','DAILY']:selected?(pool.guaranteedChoice?['RARE']:['PICKUP','PICKUP10','DAILY']):['RARE','RARE10','DAILY','STARTDASH10','STARTDASH_MEMORIA10']).indexOf(params.gachaBeanKind)>=0||madoiro753(pool)&&params.gachaBeanKind==='PICKUP10'||haregiFree(pool,params.gachaBeanKind),'unsupported_gacha_kind');
    check(params.cardId===undefined,'unexpected_selected_character');
    var ranks=params.autoSaleRankPieceList===undefined?[]:params.autoSaleRankPieceList;
    check(Array.isArray(ranks)&&ranks.every(function(r){return /^RANK_[1-4]$/.test(r);}), 'invalid_auto_sale_ranks');
    check(params.isSaleEvent===undefined||typeof params.isSaleEvent==='boolean','invalid_event_auto_sale');
    ranks=ranks.filter(function(r,i){return ranks.indexOf(r)===i;}).sort();
    var inputKey=JSON.stringify([params.gachaScheduleId,params.gachaBeanKind,ranks,params.isSaleEvent===true]);
    var old=saved.profile.ordinaryGacha||{receipts:[]},duplicate=old.receipts.filter(function(x){return x.requestId===request;});
    check(duplicate.length<=1,'duplicate_local_gacha_receipt');
    if(duplicate.length){
      check(duplicate[0].inputKey===inputKey,'draw_request_id_conflict');
      // Older receipts remain queryable, but replaying their old model delta
      // into today's UI would roll the client back. Legacy receipts without a
      // revision also require a page reload; never charge or sample them again.
      check(old.lastRequestId===request&&old.lastRevision===saved.revision,'draw_already_committed_reload_history');
      if(selected){var held=(saved.profile.state.userGachaGroupList||[]).filter(function(g){return g.gachaGroupId===pool.schedule.gachaGroupId;});
        check(held.length===1&&(pool.selectableMemoria?held[0].pieceIds===old.lastResponse.gachaAnimation.userGachaGroup.pieceIds:held[0].cardId===old.lastResponse.gachaAnimation.userGachaGroup.cardId),'draw_already_committed_reload_history');}
      var replay=hydrateResponse(old.lastResponse,hydrate);replay.gachaAnimation=animationProjection(replay.gachaAnimation,pool,duplicate[0].beanKind);
      return {changed:false,body:replay};
    }
    check(!saved.profile.battleSession,'battle_in_progress');stamp(time);
    var unavailable=eligibility(saved.profile,pool,contentTime||time,time);check(!unavailable,unavailable);
    var historicalError=historicalUnavailable(saved.profile,pool,contentTime||time);check(!historicalError,historicalError);
    var attr=independentAttribute(pool),pity=attr?attributeGroup(saved.profile,pool):may?mayGroup(saved.profile,pool):pool.sharedPity?sharedPityState(saved.profile,catalog,pool):null;
    var profile=discovery.copyForDraw(saved.profile,clone),s=profile.state,t=catalog.tables,owner=s.gameUser.userId;
    if(pity&&!pity.persisted){pity.group.createdAt=time;(s.userGachaGroupList||(s.userGachaGroupList=[])).push(pity.group);}
    check(whole(s.gameUser.cardCapacity)&&(s.userPieceList||[]).length<s.gameUser.cardCapacity+100,'memoria_capacity_exceeded');
    var counterTime=selected?contentTime:approx||pool.historicalContract?(contentTime||time):time,kind=selectKind(profile,pool,params.gachaBeanKind,counterTime),count=/10$/.test(kind.beanKind)?10:1;
    check(whole(kind.needQuantity),'invalid_gacha_cost');
    var kinds=s.userGachaKindList||(s.userGachaKindList=[]),found=kinds.filter(function(x){return x.gachaKindId===kind.gachaKindId;});
    check(found.length<=1,'duplicate_gacha_kind');var counter=found[0];
    if(haregiFree(pool,kind.beanKind)){check(kind.needQuantity===0&&kind.type==='DAILY'&&!kind.substituteItemId,'invalid_haregi_free_kind');check(!haregiTaken(profile,counterTime),'daily_gacha_already_used');}
    if(kind.type==='DAILY'&&counter&&!haregiFree(pool,kind.beanKind)&&!(pool.historicalContract&&pool.historicalContract.contentDayLedger))check(day(counter.recentGachaAt)<day(counterTime),'daily_gacha_already_used');
    if((selected||pool.confirmedSpecial===true)&&counter)check(counter.userId===owner,'invalid_gacha_kind_owner');
    if(madoiro753(pool)&&kind.beanKind==='PICKUP10'){
      check(kind.gachaKindId===1701007533&&kind.type==='ONLY'&&kind.times===1&&count===10&&kind.needPointKind==='PURCHASED_MONEY'&&kind.needQuantity===30&&!kind.substituteItemId,'invalid_753_paid_offer');
      check(!used753(profile)&&(!counter||counter.userId===owner&&whole(counter.totalCount)&&counter.totalCount<1),'only_gacha_already_used');
    }
    if(pool.guaranteedChoice||pool.confirmedSpecial===true){
      // ONLY is a declared lifetime quota, not necessarily the two-ticket
      // offer first recovered. Guaranteed choices still have exactly one use.
      check(kind.type==='ONLY'&&whole(kind.times)&&kind.times>0&&(!pool.guaranteedChoice||kind.times===1)&&count===1,'invalid_guaranteed_choice_kind');
      if(counter)check(whole(counter.totalCount)&&counter.totalCount<kind.times,'only_gacha_already_used');
    }
    var delta={userCardList:[],userCharaList:[],userPieceList:[],userSectionList:[],userQuestBattleList:[],userLive2dList:[],userItemList:[],userGiftList:[]};
    function def(type,id){var d=t[type]&&t[type][String(id)];check(d,'missing_gacha_master_'+type+'_'+id);return d;}
    function remember(key,row,idKey){if(!delta[key].some(function(x){return x[idKey]===row[idKey];}))delta[key].push(row);}
    function insert(key,row,idKey){var list=s[key]||(s[key]=[]);check(!list.some(function(x){return x[idKey]===row[idKey];}),'duplicate_local_'+key);list.push(row);delta[key].push(row);}
    function item(id){var rows=s.userItemList.filter(function(x){return x.itemId===id;});check(rows.length<=1,'duplicate_gacha_currency');
      if((selected||pool.confirmedSpecial===true||pool.marchPeriodCoin)&&rows.length)check(rows[0].userId===owner,'invalid_gacha_currency_owner');
      if(!rows.length)return null;check(whole(rows[0].quantity),'invalid_gacha_currency');return rows[0];}
    function charge(id,n){check(whole(n),'invalid_gacha_cost');if(!n)return;var row=item(id);check(row&&row.quantity>=n,'insufficient_gacha_currency');check(row.userId===owner,'invalid_gacha_currency_owner');row.quantity-=n;remember('userItemList',row,'itemId');}
    var ticket=kind.substituteItemId&&item(kind.substituteItemId);
    if(pool.schedule.id===380&&kind.gachaKindId===38021){
      var quote=cost380(saved.profile,kind);
      check(quote.proof!==null,'invalid_gacha_currency_owner');
      check(typeof params._offlineCost380==='string','gacha_cost_confirmation_required');
      check(params._offlineCost380===quote.proof,'gacha_cost_changed_reconfirm');
    }
    if(ticket&&ticket.quantity>0)charge(kind.substituteItemId,1);
    else if((pool.guaranteedChoice||pool.confirmedSpecial===true)&&kind.needPointKind==='ITEM')charge(kind.itemId,kind.needQuantity);
    else if(kind.needPointKind==='PURCHASED_MONEY')charge('MONEY',kind.needQuantity);
    else {check(kind.needPointKind==='MONEY','unsupported_gacha_currency');var free=item('PRESENTED_MONEY'),n=Math.min(free?free.quantity:0,kind.needQuantity);charge('PRESENTED_MONEY',n);charge('MONEY',kind.needQuantity-n);}
    var rare=usesRare(pool)?rareState(saved.profile,catalog):null,gid=rareRoute(pool,rare);
    var groups=s.userGachaGroupList||(s.userGachaGroupList=[]),gs=groups.filter(function(x){return x.gachaGroupId===gid;});
    check(gs.length<=1,'duplicate_gacha_group');
    var group=gs[0];if(pity&&pity.rebased)group.count=pity.group.count;if(!group){group={userId:owner,gachaGroupId:gid,count:0,paid:0,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0,currentScheduleId:pool.schedule.id,resetCount:0,createdAt:time};groups.push(group);}
    if(!gs[0]&&(himena966(pool)||himena967(pool)))group.createdAt=contentTime||time;
    if(rare){check(group.userId===owner&&whole(group.count)&&group.count<100&&whole(group.paid),'invalid_anime_rare_group');
      if(!rare.marked){
        if(rare.mode==='shared'&&rare.count!==null)group.count=rare.count;
        profile.animeRareProgress={version:1,owner:owner,mode:rare.mode,reason:rare.reason||null,lastLegacyReceipt:rare.last||null,observedSinceTop:rare.observed===undefined?null:rare.observed};
      }
    }
    if(pool.confirmedSpecial===true||madoiro753(pool))check(group.userId===owner,'invalid_gacha_group_owner');
    if(approx&&!(dated&&gid===1))group.totalCount=add(group.totalCount,count);
    var tables={};pool.probability.gachaProbabilityList.forEach(function(row,i){tables[String(i)]=row;});
    var lottery,stepPlan=null;
    if(sourceBound(pool)&&pool.historicalStepup){var stepIndex=stepCount(profile,pool);check(count===10&&stepIndex<pool.historicalStepup.steps.length,'invalid_stepup_draw');stepPlan=pool.historicalStepup.steps[stepIndex];}
    if(approx&&!valentine&&!march455&&!dated&&!may){
      // Explicitly independent simulation: never borrow another pool's pity.
      check(pool.probability.gachaProbabilityList.length===1,'invalid_simulation_tables');
      var compiledApprox=odds.compile(tables['0']),approxResults=[];
      for(var ai=0;ai<count;ai++)approxResults.push(odds.sample(compiledApprox,random||Math.random));
      lottery={results:approxResults,tablesUsed:approxResults.map(function(){return '0';}),sinceTop:0};
    }else if(pool.guaranteedChoice){
      var exact=pool.probability.gachaProbabilityList[0].cardProbabilityList.filter(function(row){return row.probability==='100.00000';});
      check(count===1&&exact.length===1&&exact[0].gachaResult.cardId===group.cardId,'invalid_guaranteed_choice_result');
      // A guaranteed choice has no random weights, ten-draw ordering or pity.
      lottery={results:[clone(exact[0].gachaResult)],tablesUsed:['0'],sinceTop:0};
    }else if(starter(pool)){
      check(count===10&&pool.rule.policy==='startdash-nine-normal-one-guarantee-v1','invalid_startdash_policy');
      var normal=odds.compile(tables['0']),guaranteed=odds.compile(tables['1']);
      var bucket=pool.schedule.gachaType==='STARTDASH'?'CARD_4':'PIECE_4';
      check(guaranteed.groups.every(function(g){return g.name===bucket;}),'invalid_startdash_guarantee');
      var rolls=[],usedTables=[];
      for(var slot=0;slot<10;slot++){rolls.push(odds.sample(slot===9?guaranteed:normal,random||Math.random));usedTables.push(slot===9?'1':'0');}
      // These pools have a one-time guarantee, not the permanent pool's pity.
      lottery={results:rolls,tablesUsed:usedTables,sinceTop:0};
    }else {
      var lotteryRule=pool.rule;
      if(stepPlan&&stepPlan.guaranteedCard4){lotteryRule=clone(pool.rule);lotteryRule.tenSlots[9]=lotteryRule.pityTable;}
      lottery=odds.batch(tables,lotteryRule,{sinceTop:group.count},count,random||Math.random);
    }
    if(stepPlan)group.historicalStepupDraws=stepIndex+1;
    var results=lottery.results;
    group.count=lottery.sinceTop;if(!himena967(pool))group.paid=add(group.paid,lottery.tablesUsed.filter(function(id){return id===pool.rule.pityTable;}).length);
    if(himena967(pool)){
      var prev=group.recentGachaAt,dst=contentTime||time,curDay=day(dst);
      group.totalCount=pool.historicalContract.stepIndex+1;
      group.dailyCount=add(prev&&day(prev)===curDay?group.dailyCount:0,1);
      group.weeklyCount=add(prev&&Math.floor((day(prev)+4)/7)===Math.floor((curDay+4)/7)?group.weeklyCount:0,1);
      group.monthlyCount=add(prev&&prev.slice(0,7)===dst.slice(0,7)?group.monthlyCount:0,1);
      group.recentGachaAt=dst;
    }
    group.currentScheduleId=pool.schedule.id;if(!selected&&!himena967(pool)&&!himena966(pool))group.recentGachaAt=time;
    // Pity-bearing draws keep visible order aligned with sinceTop: the
    // original response counts only rolls after its last visible CARD4.
    // Preserve existing presentation for starter, no-pity and simulation rules.
    if(pool.rule.policy!=='explicit-slot-guarantees-v1')
    for(var z=results.length-1;z>0;z--){var u=(random||Math.random)();check(typeof u==='number'&&isFinite(u)&&u>=0&&u<1,'invalid_lottery_random');var j=Math.floor(u*(z+1)),tmp=results[z];results[z]=results[j];results[j]=tmp;}
    var seen=discovery.seen(profile),animations=[],sold=[],id=localId(owner,request,'receipt');
    function unlock(cid){var rule=cfg.unlocks[String(cid)];check(rule,'missing_character_unlocks');
      rule.sectionIds.forEach(function(id){var master=def('section',id);if(!(s.userSectionList||[]).some(function(x){return x.sectionId===id;}))insert('userSectionList',{userId:owner,sectionId:id,canPlay:master.genericIndex===1,cleared:false,createdAt:time},'sectionId');});
      rule.questBattleIds.forEach(function(id){def('questBattle',id);if(!(s.userQuestBattleList||[]).some(function(x){return x.questBattleId===id;}))insert('userQuestBattleList',{userId:owner,questBattleId:id,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR',rewardDone:false,clearCount:0,maxDamage:0,createdAt:time},'questBattleId');});
      rule.defaultLive2dIds.forEach(function(id){def('live2d',cid+':'+id);if(!(s.userLive2dList||[]).some(function(x){return x.charaId===cid&&x.live2dId===id;})){var row={userId:owner,charaId:cid,live2dId:id};s.userLive2dList.push(row);delta.userLive2dList.push(row);}});
    }
    results.forEach(function(reward,slot){
      if(reward.type==='CARD'){
        var card=def('card',reward.cardId),cid=card.charaNo,chara=def('chara',cid),unlocks=cfg.unlocks[String(cid)];
        check(unlocks&&card.rank===reward.rarity&&cid===reward.charaId,'gacha_card_master_mismatch');
        var owned=s.userCharaList.filter(function(c){return c.charaId===cid;});check(owned.length<=1,'duplicate_owned_character');
        var a={type:'CARD',rarity:card.rank,maxRarity:unlocks.maxRarity,cardId:card.cardId,charaId:cid,attributeId:card.attributeId,direction:card.rank==='RANK_4'?4:3,displayName:chara.name,isNew:!owned.length};
        if(owned.length){owned[0].lbItemNum=add(owned[0].lbItemNum,1);a.itemId='LIMIT_BREAK_CHARA';remember('userCharaList',owned[0],'charaId');}
        else {
          var stat=growth.stats(card,1),uid=localId(owner,request,slot),row={id:uid,userId:owner,cardId:card.cardId,displayCardId:card.cardId,revision:0,attack:stat.attack,defense:stat.defense,hp:stat.hp,level:1,experience:0,magiaLevel:1,enabled:true,createdAt:time};
          for(var i=1;i<=6;i++)row['customized'+i]=false;insert('userCardList',row,'id');
          s.userTotalForces.totalForces=add(s.userTotalForces.totalForces,stat.attack+stat.defense+stat.hp);
          insert('userCharaList',{userId:owner,charaId:cid,bondsTotalPt:0,userCardId:uid,lbItemNum:0,visualizable:true,commandVisualType:'CHARA',commandVisualId:card.miniCharaNo,live2dId:'00',createdAt:time,addendAttack:0,addendDefense:0,addendHp:0,addendAccelBonus:0,addendBlastBonus:0,addendChargeBonus:0,emotionSkillList:[]},'charaId');unlock(cid);
        }
        animations.push(a);
      }else{
        var piece=def('piece',reward.pieceId);check(piece.rank===reward.rarity,'gacha_piece_master_mismatch');
        ['attack','defense','hp'].forEach(function(k){check(whole(piece[k]),'invalid_piece_stat');});
        var p={id:localId(owner,request,slot),userId:owner,pieceId:piece.pieceId,level:1,experience:0,lbCount:0,attack:piece.attack,defense:piece.defense,hp:piece.hp,protect:false,archive:0,createdAt:time};
        var eventPieces=cfg.activeEventPieceIds||[],sale=!!seen[piece.pieceId]&&ranks.indexOf(piece.rank)>=0&&(eventPieces.indexOf(piece.pieceId)<0||params.isSaleEvent===true);
        if(sale){check(whole(cfg.autoSaleRiche[piece.rank]),'missing_auto_sale_price');s.gameUser.riche=add(s.gameUser.riche,cfg.autoSaleRiche[piece.rank]);sold.push(p.id);delta.userPieceList.push(p);}
        else insert('userPieceList',p,'id');
        var pieceAnimation={type:'PIECE',rarity:piece.rank,pieceId:piece.pieceId,direction:piece.rank==='RANK_4'?2:1,displayName:piece.pieceName,isNew:!seen[piece.pieceId]};
        if(sale)pieceAnimation.price=cfg.autoSaleRiche[piece.rank];
        animations.push(pieceAnimation);seen[piece.pieceId]=true;
      }
    });
    var tea=!selected&&teaKind(pool,kind);
    var noCoin216=selected&&pool.schedule.id===216&&pool.schedule.gachaGroupId===1600000216&&pool.localReconstruction&&pool.localReconstruction.policy==='monogatari-choice-20190228-v1'&&!pool.bonusItemId;
    var june=catalog.datedJuneRed&&[499,500,501].indexOf(pool.schedule.id)!==-1&&catalog.datedJuneRed.itemCode==='GACHA_FREEBIE_MEDAL_RED_499';
    if(june||tea||march455||madoiro753(pool)||(selected&&!pool.guaranteedChoice&&!noCoin216&&(!pool.selectableMemoria||pool.bonusItemId))||((sourceBound(pool)||pool.historicalContract&&pool.historicalContract.kind==='STANDARD')&&pool.bonusItemId)){
      var bonus=june?catalog.datedJuneRed.itemCode:tea?tea419:pool.bonusItemId,bonusMaster=def('item',bonus),coin=item(bonus);
      var haregi=bonus==='GACHA_FREEBIE_MEDAL_YELLOW_588'&&pool.sharedPity&&pool.sharedPity.key==='haregi-pickup-20201228'&&[588,589,590,594,595,596].indexOf(pool.schedule.id)>=0;
      if(haregi)check(!selected&&bonusMaster.itemCode===bonus&&(!coin||coin.userId===owner),'invalid_haregi_coin_binding');
      if(madoiro753(pool))check(bonusMaster.itemCode===bonus&&(!coin||coin.userId===owner),'invalid_753_coin_binding');
      if(himena966(pool))check(bonus==='GACHA_FREEBIE_MEDAL_LIGHTBLUE_966'&&(!coin||coin.userId===owner),'invalid_himena966_coin');
      if(himena967(pool))check(bonus==='GACHA_FREEBIE_MEDAL_LIGHTBLUE_966'&&(!coin||coin.userId===owner),'invalid_himena967_coin');
      if(pool.marchPeriodCoin)check(!selected&&!pool.conditionalPieceBonus&&pool.marchPeriodCoin.itemCode===bonus&&bonusMaster.itemCode===bonus&&pool.marchPeriodCoin.perDraw===1,'invalid_march_coin_binding');
      if(june)check(!selected&&!pool.bonusItemId&&!pool.conditionalPieceBonus&&bonusMaster.itemCode===bonus&&(!coin||coin.userId===owner),'invalid_june_coin_binding');
      if(tea)check((!pool.bonusItemId||pool.bonusItemId===bonus)&&bonusMaster.itemCode===bonus&&(!coin||coin.userId===owner),'invalid_tea_coin_binding');
      if(!coin){coin={userId:owner,itemId:bonus,quantity:0,createdAt:time};if(june||tea||haregi||madoiro753(pool)||pool.historicalDailyFree||pool.marchPeriodCoin||himena966(pool)||himena967(pool))coin.environmentId='COMMON';s.userItemList.push(coin);}coin.quantity=add(coin.quantity,count);remember('userItemList',coin,'itemId');
      animations.forEach(function(a,i){
        var reward=results[i];
        if(june||tea||haregi)check(!reward.extraReward&&((reward.extraItemId===undefined&&reward.extraItemNum===undefined)||(reward.extraItemId===bonus&&reward.extraItemNum===1)),'conflicting_tea_coin_reward');
        else check(reward.extraItemId===bonus&&reward.extraItemNum===1,'unverified_selectable_bonus');
        a.extraItemId=bonus;a.extraItemNum=1;if(reward.genericValue)a.genericValue=reward.genericValue;
        if(a.type==='CARD'&&def('chara',a.charaId).title)a.subDisplayName=def('chara',a.charaId).title;
        a.extraReward={presentType:'ITEM',quantity:1,itemId:bonus,item:clone(bonusMaster),originType:'GACHA',displayName:bonusMaster.name,isNew:false};
      });
    }
    // Source-listed pickup memoria only; the +1 quantity is an internal
    // same-family reconstruction. Keep the legacy all-draw bonus separate.
    if(pool.conditionalPieceBonus){
      var cb=pool.conditionalPieceBonus;
      check(cb.version===1&&cb.policy==='archived-up-piece-bonus-v1'&&!pool.bonusItemId&&!selected&&
        [114,125,171,174,273,279,288].indexOf(pool.schedule.id)>=0&&Array.isArray(cb.pieceIds)&&cb.pieceIds.length>0&&cb.quantityPerPiece===1,'invalid_conditional_piece_bonus');
      var conditionalMaster=def('item',cb.itemId),bonusCount=0;
      animations.forEach(function(a,i){
        var reward=results[i],hit=a.type==='PIECE'&&cb.pieceIds.indexOf(a.pieceId)>=0;
        if(!hit){check(reward.extraItemId===undefined&&reward.extraItemNum===undefined&&!reward.extraReward,'unexpected_conditional_piece_bonus');return;}
        check(reward.extraItemId===cb.itemId&&reward.extraItemNum===cb.quantityPerPiece,'unverified_conditional_piece_bonus');
        a.extraItemId=cb.itemId;a.extraItemNum=cb.quantityPerPiece;
        a.extraReward={presentType:'ITEM',quantity:cb.quantityPerPiece,itemId:cb.itemId,item:clone(conditionalMaster),originType:'GACHA',displayName:conditionalMaster.name,isNew:false};
        bonusCount=add(bonusCount,cb.quantityPerPiece);
      });
      if(bonusCount){
        var conditionalItem=item(cb.itemId);
        if(!conditionalItem){conditionalItem={userId:owner,itemId:cb.itemId,quantity:0,createdAt:time,environmentId:'COMMON'};s.userItemList.push(conditionalItem);}
        check(conditionalItem.userId===owner,'invalid_conditional_bonus_owner');
        conditionalItem.quantity=add(conditionalItem.quantity,bonusCount);remember('userItemList',conditionalItem,'itemId');
      }
    }
    if(stepPlan)(stepPlan.confirmedRewards||[]).forEach(function(reward){
      var isItem=reward.type==='ITEM',table=isItem?'item':'gift',list=isItem?'userItemList':'userGiftList',idKey=isItem?'itemId':'giftId';
      check(isItem||reward.type==='GIFT','unsupported_stepup_reward');def(table,reward.id);check(whole(reward.quantity)&&reward.quantity>0,'invalid_stepup_reward');
      var rows=(s[list]||(s[list]=[])).filter(function(x){return x[idKey]===reward.id;});check(rows.length<=1,'duplicate_stepup_reward');
      var row=rows[0];if(!row){row={userId:owner,quantity:0,createdAt:time};row[idKey]=reward.id;s[list].push(row);}
      check(row.userId===owner,'invalid_stepup_reward_owner');row.quantity=add(row.quantity,reward.quantity);remember(list,row,idKey);
    });
    if(pool.historicalContract&&pool.historicalContract.bonusRewards){
      pool.historicalContract.bonusRewards.forEach(function(reward){
        check(whole(reward.quantity)&&reward.quantity>0,'invalid_historical_bonus');
        var gift=reward.type==='GIFT',listKey=gift?'userGiftList':'userItemList',idKey=gift?'giftId':'itemId';
        check(gift||reward.type==='ITEM','unsupported_historical_bonus');def(gift?'gift':'item',reward.id);
        // A campaign-local entitlement, not a persisted inventory row: the unmodified
        // previous service must still hydrate every item when this save is reopened.
        if(reward.id==='OFFLINE_MUSEUM_976_MEMORIA_TICKET'){
          check(!gift&&reward.quantity===1&&catalog.museum976LocalExchange&&pool.schedule.id===976&&pool.schedule.gachaGroupId===1600000976&&pool.historicalContract.stepIndex===2&&
            kind.needPointKind==='PURCHASED_MONEY'&&kind.needQuantity===100&&count===10&&!profile.museum976Voucher,'invalid_museum976_grant');
          profile.museum976Voucher={version:1,owner:owner,drawId:id,drawRequest:request,issuedAt:time,quantity:1};
          return;
        }
        var list=s[listKey]||(s[listKey]=[]),found=list.filter(function(x){return x[idKey]===reward.id;});
        check(found.length<=1,'duplicate_historical_bonus');var row=found[0];
        if(!row){row={userId:owner,quantity:0,createdAt:time};if(!gift)row.environmentId='COMMON';row[idKey]=reward.id;list.push(row);}
        check(row.userId===owner&&whole(row.quantity),'invalid_historical_bonus_owner');row.quantity=add(row.quantity,reward.quantity);remember(listKey,row,idKey);
      });
    }
    if(kind.type==='DAILY'||kind.type==='ADDITIONAL'||pool.guaranteedChoice||pool.confirmedSpecial===true||starter(pool)||madoiro753(pool)&&kind.type==='ONLY'||pool.historicalContract&&(kind.type==='ONLY'||kind.type==='DAILY')){
      if(!counter){counter={userId:owner,gachaKindId:kind.gachaKindId,totalCount:0,dailyCount:0,weeklyCount:0,monthlyCount:0,createdAt:time};kinds.push(counter);}
      var previous=counter.recentGachaAt,week=Math.floor((day(counterTime)+4)/7),oldWeek=previous?Math.floor((day(previous)+4)/7):-1;
      counter.totalCount=add(counter.totalCount,1);counter.dailyCount=kind.type==='ADDITIONAL'?add(previous&&day(previous)===day(counterTime)?counter.dailyCount:0,1):1;
      counter.weeklyCount=add(week===oldWeek?counter.weeklyCount:0,1);counter.monthlyCount=add(previous&&previous.slice(0,7)===counterTime.slice(0,7)?counter.monthlyCount:0,1);counter.recentGachaAt=counterTime;
      if(selected){counter.gachaKind=clone(kind);if(!pool.guaranteedChoice)counter.addCanRemainCountFlg=true;
        if(kind.type==='ADDITIONAL'){counter.canRemainCount=pool.additionalCounter.canRemainCount;check(counter.totalCount<=counter.canRemainCount,'free_gacha_quota_exhausted');}}
    }
    var focus=animations.slice().sort(function(a,b){if(a.type!==b.type)return a.type==='CARD'?-1:1;return a.rarity>b.rarity?-1:a.rarity<b.rarity?1:0;})[0];
    var effects=pool.animationSamples[focus.type+'_'+focus.rarity];check(effects,'missing_gacha_animation_pattern');
    var animation={live2dDetail:kind.live2dDetail,messageId:kind.messageId,message:kind.message,gachaResultList:animations,userGachaGroup:clone(group),autoSalePieceIdList:sold};
    Object.keys(effects).forEach(function(k){animation[k]=k==='direction2AttributeId'?focus.attributeId:effects[k];});
    // Christmas String first run: only the two attested pickup schedules use these
    // whiteout lines. Keep the existing animation layout, draw and saved replays intact.
    var ev1120=catalog.dailyTowerEvents&&catalog.dailyTowerEvents[1120],e1120=ev1120&&ev1120.event;
    if(!selected&&(pool.schedule.id===581||pool.schedule.id===582)&&
       e1120&&e1120.eventId===1120&&e1120.eventType==='DAILYTOWER'&&e1120.startAt==='2020/12/16 17:30:00'&&e1120.endAt==='2020/12/28 14:59:59'&&
       contentTime>=e1120.startAt&&contentTime<=e1120.endAt&&(kind.beanKind==='RARE'||kind.beanKind==='RARE10')){
      animation.live2dId=101751;
      animation.messageId=count===10?54:53;
      animation.message=count===10?'明明该是冷的，却这么温暖。究竟发生了什么……？':'不知在这平安夜，又会结下怎样的缘分呢？';
    }
    var raw={resultCode:'success',userTotalForces:clone(s.userTotalForces),gachaAnimation:animation};
    Object.keys(delta).forEach(function(k){if(delta[k].length)raw[k]=clone(delta[k]);});
    if(counter)raw.userGachaKindList=[clone(counter)];if(sold.length)raw.gameUser=clone(s.gameUser);
    var state=profile.ordinaryGacha||(profile.ordinaryGacha={receipts:[]});
    var historicalSchedule={id:pool.schedule.id,gachaType:pool.schedule.gachaType,imageBanner:pool.schedule.imageBanner,
      gachaKindList:[{beanKind:kind.beanKind,name:kind.name}]};
    state.receipts.push({id:id,requestId:request,inputKey:inputKey,scheduleId:pool.schedule.id,schedule:historicalSchedule,beanKind:kind.beanKind,createdAt:time,animation:clone(raw.gachaAnimation)});
    if(attr)group.attributePeriodCheckpoint={row:state.receipts.length,request:request,legacyLastAt:pity.legacyLastAt};
    if(may)group.may2018Anchor={row:state.receipts.length,request:request,totals:pity.totals,basis:pity.basis};
    if(pity&&gid===1601212588){group.sharedPityMigration.afterReceipt=state.receipts.length;group.sharedPityMigration.afterRequest=request;}
    if(pool.sharedPity)state.receipts[state.receipts.length-1].sharedPityReplay=typePityReplay(state.receipts[state.receipts.length-1]);
    state.seenPieceIds=Object.keys(seen).map(Number);
    if(pool.localReconstruction){raw.offlineSimulation=clone(pool.localReconstruction);state.receipts[state.receipts.length-1].offlineSimulation=clone(pool.localReconstruction);}
    if(approx){
      raw.offlineSimulation=clone(pool.approximation);
      state.receipts[state.receipts.length-1].offlineSimulation=clone(pool.approximation);
    }
    historicalCommit(profile,pool,contentTime||time,kind.beanKind);
    state.lastRequestId=request;state.lastRevision=saved.revision+1;state.lastResponse=clone(raw);
    return {changed:true,profile:profile,body:hydrateResponse(raw,hydrate)};
  }
  // Explicit maintenance primitive only: a caller must export the original
  // archive and obtain the user's keepRecent choice before committing this view.
  // Every request/routing receipt remains; only selected display details leave.
  function assertHistoryMaintenanceIdle(profile){
    Object.keys(profile).forEach(function(key){check(!(/Session$/.test(key)&&profile[key]),'gacha_history_pending_transaction');});
    check(!(profile.ordinaryGacha&&profile.ordinaryGacha.pending),'gacha_history_pending_transaction');
  }
  function clearHistoryDetails(profile,keepRecent){
    assertHistoryMaintenanceIdle(profile);
    check(whole(keepRecent)&&keepRecent>=1,'invalid_gacha_history_retention');
    var ledger=profile.ordinaryGacha;
    if(!ledger)return {changed:false,profile:profile,clearedDetails:0};
    check(Array.isArray(ledger.receipts),'invalid_gacha_history');
    var rows=ledger.receipts,from=Math.max(0,rows.length-keepRecent),count=0;
    function selected(r,i){return i<from&&r.requestId!==ledger.lastRequestId&&r.historyDetailsCleared!==true;}
    rows.forEach(function(r,i){if(selected(r,i))count++;});
    if(!count)return {changed:false,profile:profile,clearedDetails:0};
    function field(o,k,v){Object.defineProperty(o,k,{value:v,writable:true,enumerable:true,configurable:true});}
    var out={},next={};Object.keys(profile).forEach(function(k){field(out,k,k==='ordinaryGacha'?next:profile[k]);});
    Object.keys(ledger).forEach(function(k){field(next,k,ledger[k]);});
    // Legacy sold memoria can be known only through old animations. Preserve
    // the same discovery set before those optional display details are cleared.
    if(!Array.isArray(ledger.seenPieceIds))next.seenPieceIds=Object.keys(discovery.seen(profile)).map(Number);
    next.receipts=rows.map(function(r,i){
      if(!selected(r,i))return r;var compact={};
      Object.keys(r).forEach(function(k){if(k!=='animation'&&k!=='offlineSimulation'&&k!=='historyDetailsCleared')field(compact,k,r[k]);});
      var replay=typePityReplay(r);if(replay)field(compact,'sharedPityReplay',replay);
      field(compact,'historyDetailsCleared',true);return compact;
    });
    return {changed:true,profile:out,clearedDetails:count};
  }
  function history(profile,catalog){return ((profile.ordinaryGacha||{}).receipts||[]).filter(function(r){return r.historyDetailsCleared!==true;}).map(function(r){return {id:r.id,userId:profile.state.gameUser.userId,gachaScheduleId:r.scheduleId,gachaSchedule:clone(r.schedule),gachaBeanKind:r.beanKind,bonusTimeFlg:false,createdAt:r.createdAt};});}
  function result(profile,id,catalog){var rows=((profile.ordinaryGacha||{}).receipts||[]).filter(function(r){return r.id===id;});if(rows.length!==1)return null;check(rows[0].historyDetailsCleared!==true,'gacha_history_details_cleared');var row=rows[0],pool=catalog&&catalog.ordinaryGacha&&catalog.ordinaryGacha.pools[row.scheduleId];return {resultCode:'success',gachaAnimation:animationProjection(clone(row.animation),pool,row.beanKind)};}
  return {sharedPityState:sharedPityState,projectGroups:projectGroups,clearHistoryDetails:clearHistoryDetails,assertHistoryMaintenanceIdle:assertHistoryMaintenanceIdle,draw:draw,schedules:schedules,probability:probability,history:history,result:result};
}));
