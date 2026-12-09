/* SPDX-License-Identifier: GPL-3.0-only
 * Local-only simulated stone purchases. No billing SDK, remote receipt or money
 * is involved. MONEY is the original paid-stone inventory key, not a cash charge.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineStonePurchase=factory();
}(this,function(){
  'use strict';
  var MAX=2147483647,AMOUNTS=[25,100,250,500,5000];
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  // Purchase changes only wallet rows and replaces stonePurchases. Own their
  // containing roots and item list; all other fields are read-only until save.
  // In particular, do not duplicate every historical gacha animation here.
  function purchaseCopy(profile){
    var out={},state={};
    Object.keys(profile).forEach(function(k){Object.defineProperty(out,k,{value:k==='state'?state:profile[k],writable:true,enumerable:true,configurable:true});});
    Object.keys(profile.state).forEach(function(k){Object.defineProperty(state,k,{value:k==='userItemList'?clone(profile.state[k]):profile.state[k],writable:true,enumerable:true,configurable:true});});
    return out;
  }
  function check(ok,code){if(!ok)throw Error(code);}
  function whole(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<=MAX;}
  function ledger(p){var l=p.stonePurchases||{sequence:0};check(whole(l.sequence),'invalid_local_purchase_sequence');return l;}
  function inventory(p){
    var owner=p.state.gameUser.userId,out={paid:0,free:0};
    ['MONEY','PRESENTED_MONEY'].forEach(function(id){
      var rows=p.state.userItemList.filter(function(x){return x.itemId===id;});
      check(rows.length<=1,'duplicate_local_stone_balance');
      if(rows.length){var r=rows[0];check(r.userId===owner&&whole(r.quantity)&&(!r.environmentId||r.environmentId==='COMMON'),'invalid_local_stone_balance');out[id==='MONEY'?'paid':'free']=r.quantity;}
    });
    check(out.paid+out.free<=MAX,'local_stone_balance_overflow');return out;
  }
  function page(p){
    return {resultCode:'success',offlinePurchase:true,offlinePurchaseSequence:ledger(p).sequence,
      offlineStoneBalance:inventory(p),userCommonMoneyList:AMOUNTS.map(function(n){
        return {moneyCode:'offline-stones-'+n,purchaseStatus:'available',offlineStoneAmount:n,
          commonMoney:{name:'魔法石 ×'+n,description:'无需付款',money:n,coin:0}};
      })};
  }
  function body(p,c,hydrate){
    var out=page(p);out.userItemList=hydrate('userItemList',p.state.userItemList.filter(function(x){return x.itemId==='MONEY'||x.itemId==='PRESENTED_MONEY';}),c);return out;
  }
  function buy(saved,c,params,ms,hydrate){
    check(Object.keys(params).every(function(k){return ['moneyCode','_offlinePurchaseSequence','_offlineProfileId'].indexOf(k)>=0;}),'unexpected_local_purchase_parameter');
    check(whole(params._offlinePurchaseSequence),'local_purchase_sequence_required');
    var offers=page(saved.profile).userCommonMoneyList.filter(function(x){return x.moneyCode===params.moneyCode;});
    check(offers.length===1,'unknown_local_stone_offer');
    var l=ledger(saved.profile),from=params._offlinePurchaseSequence;
    if(l.last&&l.last.from===from){
      check(l.last.moneyCode===params.moneyCode,'local_purchase_retry_conflict');
      // Replayed replies use CURRENT balances, even after stones were spent.
      return {changed:false,body:body(saved.profile,c,hydrate)};
    }
    check(from===l.sequence,'stale_local_purchase_sequence');
    check(l.sequence<MAX,'local_purchase_sequence_overflow');
    var p=purchaseCopy(saved.profile),s=p.state,n=offers[0].offlineStoneAmount,b=inventory(p);
    check(b.paid+b.free+n<=MAX,'local_stone_balance_overflow');
    var rows=s.userItemList.filter(function(x){return x.itemId==='MONEY';}),r=rows[0];
    if(!r){
      var d=new Date(ms);check(isFinite(d.getTime()),'invalid_local_purchase_clock');
      r={userId:s.gameUser.userId,itemId:'MONEY',environmentId:'COMMON',quantity:0,total:0,
        createdAt:d.toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')};s.userItemList.push(r);
    }
    if(r.total!==undefined){check(whole(r.total)&&r.total+n<=MAX,'local_stone_total_overflow');r.total+=n;}
    r.quantity+=n;
    p.stonePurchases={sequence:l.sequence+1,last:{from:from,moneyCode:params.moneyCode}};
    // Resolve every response master before the caller commits the profile.
    return {changed:true,profile:p,body:body(p,c,hydrate)};
  }
  return {page:page,buy:buy};
}));
