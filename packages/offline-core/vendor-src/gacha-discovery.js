/* SPDX-License-Identifier: GPL-3.0-only
 * Discovery survives selling, archiving and switching lottery types.
 * Reuse the durable collection ledger; do not add a second save writer.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineGachaDiscovery=factory();
}(this,function(){
  'use strict';
  function seen(profile){
    var out={},state=profile.state,owner=state.gameUser.userId;
    function add(id){if(typeof id==='number'&&isFinite(id)&&id>0&&Math.floor(id)===id&&id<=9007199254740991)out[id]=true;}
    function animation(value){
      ((value||{}).gachaResultList||[]).forEach(function(row){if(row.type==='PIECE')add(row.pieceId);});
    }
    ['userPieceList','userPieceArchiveList','userPieceCollectionList'].forEach(function(key){
      (state[key]||[]).forEach(function(row){if(row.userId===owner)add(row.pieceId);});
    });
    ['ordinaryGacha','supportGacha'].forEach(function(key){
      var gacha=profile[key]||{};
      if(Array.isArray(gacha.seenPieceIds))gacha.seenPieceIds.forEach(add);
      else (gacha.receipts||[]).forEach(function(receipt){animation(receipt.animation);});
    });
    var tutorial=profile.tutorialGacha;
    if(tutorial&&(!tutorial.history||tutorial.history.userId===owner))animation((tutorial.response||{}).gachaAnimation);
    return out;
  }
  // Both draw paths append receipts, never edit a historical row. Clone mutable
  // working state and ledger metadata, and own a new array for each existing ledger.
  function copyForDraw(profile,deepClone){
    var own=Object.prototype.hasOwnProperty,views={},lists={},view={};
    function put(o,k,v){Object.defineProperty(o,k,{value:v,writable:true,enumerable:true,configurable:true});}
    ['ordinaryGacha','supportGacha'].forEach(function(k){
      var ledger=profile[k];
      if(!own.call(profile,k)||!ledger||!Array.isArray(ledger.receipts))return;
      var shell={};Object.keys(ledger).forEach(function(p){put(shell,p,p==='receipts'?null:ledger[p]);});
      views[k]=shell;lists[k]=ledger.receipts;
    });
    if(!Object.keys(views).length)return deepClone(profile);
    Object.keys(profile).forEach(function(k){put(view,k,own.call(views,k)?views[k]:profile[k]);});
    var out=deepClone(view);Object.keys(lists).forEach(function(k){out[k].receipts=lists[k].slice();});
    return out;
  }
  return {seen:seen,copyForDraw:copyForDraw};
}));
