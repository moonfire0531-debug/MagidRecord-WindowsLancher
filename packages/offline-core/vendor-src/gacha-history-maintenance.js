/* SPDX-License-Identifier: GPL-3.0-only
 * Opt-in maintenance primitive for a future reader. No route, UI or auto-run hook.
 * The trusted host must supply a verified complete export and reader capability.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./ordinary-gacha'));
  else root.MagiaOfflineGachaHistoryMaintenance=factory(root.MagiaOfflineOrdinaryGacha);
}(this,function(ordinary){
  'use strict';
  var CAPABILITY='gacha-history-details-cleared-v1',ACTION='CLEAR_OLD_GACHA_DETAILS';
  function check(ok,code){if(!ok)throw Error(code);}
  function integer(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<=9007199254740991;}
  function plan(saved,id,keepRecent){
    check(saved&&integer(saved.revision),'missing_gacha_history_profile');
    var tx=ordinary.clearHistoryDetails(saved.profile,keepRecent),ledger=saved.profile.ordinaryGacha||{receipts:[]},rows=ledger.receipts||[],after=(tx.profile.ordinaryGacha||{}).receipts||[],selected=[];
    rows.forEach(function(row,i){if(row.historyDetailsCleared!==true&&after[i].historyDetailsCleared===true)selected.push([row.id,row.requestId,row.inputKey]);});
    var value={operation:ACTION,readerCapability:CAPABILITY,profileId:id,revision:saved.revision,keepRecent:keepRecent,totalReceipts:rows.length,clearDetails:selected.length,
      retainedDetails:after.filter(function(row){return row.historyDetailsCleared!==true;}).length,lastRequestId:ledger.lastRequestId||null,
      selection:selected};
    value.binding=JSON.stringify([ACTION,CAPABILITY,id,saved.revision,keepRecent,rows.length,value.lastRequestId,selected]);return {preview:value,transaction:tx};
  }
  function create(options){
    options=options||{};var store=options.store;check(store&&typeof store.load==='function'&&typeof store.save==='function','gacha_history_store_required');
    function preview(id,keepRecent){check(typeof id==='string'&&id.length>0,'gacha_history_profile_required');return plan(store.load(id),id,keepRecent).preview;}
    function commit(request){
      check(options.enabled===true&&options.readerCapability===CAPABILITY,'gacha_history_maintenance_disabled');
      check(request&&request.confirmation===ACTION,'gacha_history_confirmation_required');
      var expected=request.preview;check(expected&&expected.operation===ACTION&&expected.readerCapability===CAPABILITY,'invalid_gacha_history_preview');
      check(integer(expected.revision)&&typeof expected.profileId==='string','invalid_gacha_history_preview');
      var saved=store.load(expected.profileId);check(saved&&saved.revision===expected.revision,'stale_gacha_history_preview');
      var current=plan(saved,expected.profileId,expected.keepRecent);
      check(JSON.stringify(current.preview)===JSON.stringify(expected),'gacha_history_preview_changed');
      if(!current.transaction.changed)return {changed:false,revision:saved.revision,clearedDetails:0,retainedDetails:current.preview.retainedDetails};
      check(typeof options.verifyCompleteExport==='function'&&typeof request.exportId==='string'&&request.exportId.length>0,'gacha_history_verified_export_required');
      // This is a trusted host callback, never a boolean/receipt accepted from the request.
      // It must re-open/validate the complete ZIP and compare its decoded profile to this snapshot.
      var proof=options.verifyCompleteExport({exportId:request.exportId,profileId:expected.profileId,revision:saved.revision,profile:saved.profile});
      check(proof&&proof.verified===true&&proof.complete===true&&proof.profileMatches===true&&proof.profileId===expected.profileId&&proof.revision===saved.revision&&typeof proof.archiveSHA256==='string'&&/^[a-f0-9]{64}$/.test(proof.archiveSHA256),'gacha_history_export_mismatch');
      // Unchanged two-bank save performs final CAS; a draw during export verification loses this race safely.
      var revision=store.save(expected.profileId,current.transaction.profile,saved.revision);
      return {changed:true,revision:revision,clearedDetails:current.preview.clearDetails,retainedDetails:current.preview.retainedDetails,archiveSHA256:proof.archiveSHA256};
    }
    return {preview:preview,commit:commit};
  }
  return {create:create,capability:CAPABILITY,confirmation:ACTION};
}));
