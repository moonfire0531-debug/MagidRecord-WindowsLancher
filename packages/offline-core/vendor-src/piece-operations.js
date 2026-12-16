/* SPDX-License-Identifier: GPL-3.0-only
 * Original memoria protection, unequip, sale and archive transactions.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'));
  else root.MagiaOfflinePieceOperations=factory(root.MagiaOfflineGrowth);
}(this,function(growth){
  'use strict';
  var OWN=Object.prototype.hasOwnProperty,PRICES=[0,100,300,1000,5000,2000];
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function check(v,message){if(!v)throw Error(message);}
  function lookup(state,id){
    var found=[];
    ['userPieceList','userPieceArchiveList'].forEach(function(name){(state[name]||[]).forEach(function(p){if(p.id===id)found.push({name:name,piece:p});});});
    check(found.length===1,'unknown_or_duplicate_owned_piece');var entry=found[0],p=entry.piece;
    check(p.userId===state.gameUser.userId&&growth.integer(p.archive)&&p.archive>=0,'invalid_piece_owner_or_archive');
    check((entry.name==='userPieceList')===(p.archive===0),'piece_archive_list_mismatch');return entry;
  }
  function slotKeys(row,name){return Object.keys(row).filter(function(k){return name==='userDeckList'?/^userPieceId[0-9]{2}[1-4]$/.test(k):/^userPieceId[1-4]$/.test(k);});}
  function equipped(state,id){return ['userDeckList','userPieceSetList'].some(function(name){return (state[name]||[]).some(function(row){return slotKeys(row,name).some(function(k){return row[k]===id;});});});}
  function price(piece,master){
    check(master&&master.pieceId===piece.pieceId&&/^RANK_[1-5]$/.test(master.rank),'missing_sale_piece_master');
    check(growth.integer(piece.lbCount)&&piece.lbCount>=0&&piece.lbCount<=4,'invalid_piece_lb_count');
    return PRICES[Number(master.rank.slice(-1))]*(piece.lbCount+1);
  }
  function unequip(state,id,hydrate,catalog,response){
    var changed=false;
    ['userDeckList','userPieceSetList'].forEach(function(name){
      var rows=[];(state[name]||[]).forEach(function(row){
        var keys=slotKeys(row,name),groups={};
        keys.forEach(function(k){if(row[k]===id)groups[k.slice(0,-1)]=true;});
        if(!Object.keys(groups).length)return;
        check(row.userId===state.gameUser.userId,'invalid_owned_piece_equipment');
        Object.keys(groups).forEach(function(prefix){
          var keep=[];for(var i=1;i<=4;i++){var key=prefix+i;if(OWN.call(row,key)&&row[key]!==id&&row[key]!==null&&row[key]!=='')keep.push(row[key]);delete row[key];}
          keep.forEach(function(value,index){row[prefix+(index+1)]=value;});
        });rows.push(row);changed=true;
      });
      if(rows.length)response[name]=hydrate(name,rows,catalog);
    });return changed;
  }
  function storageRow(state,setNum){
    check(growth.integer(setNum)&&setNum>=1&&setNum<=4,'invalid_piece_storage_number');
    var rows=(state.userPieceStorageList||[]).filter(function(row){return row.setNum===setNum;});
    check(rows.length===1&&rows[0].userId===state.gameUser.userId,'missing_or_foreign_piece_storage');return rows[0];
  }
  function archive(saved,catalog,operation,params,hydrate,copyForWrite){
    check(params&&typeof params==='object'&&!Array.isArray(params),'invalid_piece_archive_request');
    check(!saved.profile.battleSession,'battle_in_progress');
    var fields=operation==='archive'?['setNum','archiveUserPieceIdList']:operation==='unarchive'?['archiveUserPieceIdList']:['setNum','name'];
    check(Object.keys(params).length===fields.length&&fields.every(function(k){return OWN.call(params,k);}), 'invalid_piece_archive_fields');
    var profile=(copyForWrite||clone)(saved.profile),state=profile.state,changed=false,body={resultCode:'success'};
    if(operation==='storage'){
      var row=storageRow(state,params.setNum);
      check(typeof params.name==='string'&&params.name.length>0&&params.name.length<=10,'invalid_piece_storage_name');
      changed=row.name!==params.name;row.name=params.name;body.userPieceStorageList=[clone(row)];
    }else{
      var dest=operation==='archive'?params.setNum:0,ids=params.archiveUserPieceIdList,seen={};
      if(dest!==0)storageRow(state,dest);
      else check(operation==='unarchive','invalid_piece_storage_number');
      check(Array.isArray(ids)&&ids.length>0,'empty_piece_archive_request');
      ids.forEach(function(id){check(typeof id==='string'&&id.length>0&&id.length<=128&&!OWN.call(seen,id),'duplicate_or_invalid_piece_id');seen[id]=true;});
      var entries=ids.map(function(id){return lookup(state,id);}),moved={};
      entries.forEach(function(entry){
        var piece=entry.piece;
        if(piece.archive!==0)storageRow(state,piece.archive);
        if(piece.archive!==dest){check(!equipped(state,piece.id),'piece_archive_equipped');moved[piece.id]=true;changed=true;}
      });
      if(changed){
        var destination=dest===0?'userPieceList':'userPieceArchiveList';
        var occupied=(state[destination]||[]).filter(function(p){return p.archive===dest;}).length;
        var capacity=dest===0?state.gameUser.cardCapacity:500;
        check(growth.integer(capacity)&&capacity>=0&&occupied+Object.keys(moved).length<=capacity,'piece_archive_capacity_exceeded');
        ['userPieceList','userPieceArchiveList'].forEach(function(name){state[name]=(state[name]||[]).filter(function(p){return !OWN.call(moved,p.id);});});
        entries.forEach(function(entry){var p=entry.piece;if(OWN.call(moved,p.id)){p.archive=dest;state[destination].push(p);}});
      }
      // The original archive and retrieval callbacks both consume userPieceList,
      // then move records between their own collections; no fake deletion DTO.
      body.userPieceList=hydrate('userPieceList',entries.map(function(e){return e.piece;}),catalog);
    }
    return {changed:changed,profile:profile,body:body};
  }
  function saveSet(saved,catalog,params,now,copyForWrite){
    check(params&&typeof params==='object'&&!Array.isArray(params),'invalid_piece_set_request');
    check(Object.keys(params).length===3&&['setNum','name','userPieceIdList'].every(function(k){return OWN.call(params,k);}), 'invalid_piece_set_fields');
    check(!saved.profile.battleSession,'battle_in_progress');
    check(growth.integer(params.setNum)&&params.setNum>=1&&params.setNum<=20,'invalid_piece_set_number');
    // Both original views provide a default for an empty name; do not invent a
    // non-empty restriction. Native text input is limited to 15 UTF-16 units.
    check(typeof params.name==='string'&&params.name.length<=15,'invalid_piece_set_name');
    var ids=params.userPieceIdList,profile=(copyForWrite||clone)(saved.profile),state=profile.state,seen={},masters={},types={ABILITY:0,SKILL:0};
    check(Array.isArray(ids)&&ids.length<=4,'invalid_piece_set_size');
    ids.forEach(function(id){
      check(typeof id==='string'&&id.length>0&&id.length<=128&&!OWN.call(seen,id),'duplicate_or_invalid_piece_id');seen[id]=true;
      var entry=lookup(state,id),p=entry.piece,m=catalog.tables.piece[String(p.pieceId)];
      check(p.archive===0,'piece_set_archived');
      check(m&&m.pieceId===p.pieceId&&OWN.call(types,m.pieceType),'missing_piece_set_master');
      check(m.pieceKind!=='REINFORCEMENT'&&m.pieceKind!=='LIMIT_BREAK','upgrade_material_not_equipment');
      check(!OWN.call(masters,String(p.pieceId)),'piece_set_duplicate_master');masters[String(p.pieceId)]=true;
      types[m.pieceType]++;check(types[m.pieceType]<=2,'piece_set_type_limit');
    });
    var rows=state.userPieceSetList||[],found=rows.filter(function(r){return r.setNum===params.setNum;});
    check(found.length<=1,'duplicate_piece_set');
    if(found.length)check(found[0].userId===state.gameUser.userId,'foreign_piece_set');
    var row=found.length?clone(found[0]):{userId:state.gameUser.userId,setNum:params.setNum,createdAt:now};
    // Legacy presets may omit createdAt. Record the first successful save time
    // only for that absent field; preserve existing timestamps and reject malformed ones.
    var missingCreatedAt=found.length&&!OWN.call(row,'createdAt');
    if(missingCreatedAt)row.createdAt=now;
    check(typeof row.createdAt==='string'&&row.createdAt.length>0,'missing_piece_set_created_at');
    Object.keys(row).forEach(function(k){if(/^userPieceId[1-4]$/.test(k))delete row[k];});
    row.name=params.name;ids.forEach(function(id,i){row['userPieceId'+(i+1)]=id;});
    var changed=!found.length||missingCreatedAt||found[0].name!==row.name;
    for(var i=1;i<=4;i++)if(found.length&&found[0]['userPieceId'+i]!==row['userPieceId'+i])changed=true;
    if(changed){
      if(found.length)rows[rows.indexOf(found[0])]=row;else rows.push(row);
      state.userPieceSetList=rows;
    }
    // Presets may share memories and may reference deck-equipped memories.
    // Applying a preset is performed by the original UI and deck/save, not here.
    return {changed:changed,profile:profile,body:{resultCode:'success',userPieceSetList:[row]}};
  }
  function multipleProtect(saved,catalog,params,hydrate,copyForWrite){
    check(params&&typeof params==='object'&&!Array.isArray(params),'invalid_piece_protection_request');
    var fields=['protectUserPieceIdList','unprotectUserPieceIdList'];
    check(Object.keys(params).length>0&&Object.keys(params).every(function(k){return fields.indexOf(k)>=0;}),'invalid_piece_protection_fields');
    check(!saved.profile.battleSession,'battle_in_progress');
    var profile=(copyForWrite||clone)(saved.profile),state=profile.state,seen={},rows=[],changed=false;
    // The original list submits the desired states, not a toggle. Repeating a
    // warm callback or retry must therefore leave the same locks in place.
    fields.forEach(function(field,index){
      if(!OWN.call(params,field))return;
      var ids=params[field],want=index===0;check(Array.isArray(ids),'invalid_piece_protection_list');
      ids.forEach(function(id){
        check(typeof id==='string'&&id.length>0&&id.length<=128&&!OWN.call(seen,id),'duplicate_or_invalid_piece_id');seen[id]=true;
        var p=lookup(state,id).piece;check(typeof p.protect==='boolean','invalid_piece_protection');
        changed=changed||p.protect!==want;p.protect=want;rows.push(p);
      });
    });
    check(rows.length>0,'empty_piece_protection_request');
    // Both inventory and archive views consume userPieceList. Hydrate every
    // selected row before the caller commits, so a bad row never half-applies.
    return {changed:changed,profile:profile,body:{resultCode:'success',userPieceList:hydrate('userPieceList',rows,catalog)}};
  }
  function apply(saved,catalog,operation,params,hydrate,now,copyForWrite){
    if(operation==='multipleProtect')return multipleProtect(saved,catalog,params,hydrate,copyForWrite);
    if(operation==='set')return saveSet(saved,catalog,params,now,copyForWrite);
    if(['archive','unarchive','storage'].indexOf(operation)>=0)return archive(saved,catalog,operation,params,hydrate,copyForWrite);
    check(['protect','unprotect','unequip','sale'].indexOf(operation)>=0,'unsupported_piece_operation');
    check(params&&typeof params==='object'&&!Array.isArray(params),'invalid_piece_operation_request');
    var field=operation==='sale'?'saleUserPieceIdList':'userPieceId';
    check(Object.keys(params).length===1&&OWN.call(params,field),'invalid_piece_operation_fields');
    var ids=operation==='sale'?params[field]:[params[field]];
    check(Array.isArray(ids)&&ids.length>0,'empty_piece_operation');var seen={};
    ids.forEach(function(id){check(typeof id==='string'&&id.length>0&&id.length<=128&&!OWN.call(seen,id),'duplicate_or_invalid_piece_id');seen[id]=true;});
    var key=JSON.stringify(ids.slice().sort()),receipt=saved.profile.pieceSaleLast;
    if(operation==='sale'&&receipt&&receipt.requestKey===key){
      check(receipt.revision===saved.revision,'piece_sale_retry_state_advanced');return {changed:false,body:clone(receipt.response)};
    }
    check(!saved.profile.battleSession,'battle_in_progress');
    // These operations never write to draw history. Use the existing transaction
    // copy: it still owns all piece rows, but does not duplicate both draw ledgers.
    var profile=(copyForWrite||clone)(saved.profile),state=profile.state,entries=ids.map(function(id){return lookup(state,id);});
    var response={resultCode:'success'},changed=false;
    if(operation==='protect'||operation==='unprotect'){
      var piece=entries[0].piece,want=operation==='protect';check(typeof piece.protect==='boolean','invalid_piece_protection');
      changed=piece.protect!==want;piece.protect=want;
      // Original popup remaps this response to userPieceArchiveList itself.
      response.userPieceList=hydrate('userPieceList',[piece],catalog);
    }else if(operation==='unequip')changed=unequip(state,ids[0],hydrate,catalog,response);
    else{
      var gain=0;
      entries.forEach(function(entry){var p=entry.piece;check(p.protect===false&&!equipped(state,p.id),'piece_sale_locked_or_equipped');gain+=price(p,catalog.tables.piece[String(p.pieceId)]);});
      check(growth.integer(gain)&&gain>0&&growth.integer(state.gameUser.riche)&&state.gameUser.riche>=0&&growth.integer(state.gameUser.riche+gain),'invalid_piece_sale_riche');
      state.gameUser.riche+=gain;
      ['userPieceList','userPieceArchiveList'].forEach(function(name){if(state[name])state[name]=state[name].filter(function(p){return !OWN.call(seen,p.id);});});
      response.gameUser=hydrate('gameUser',state.gameUser,catalog);changed=true;
      profile.pieceSaleLast={requestKey:key,revision:saved.revision+1,response:clone(response)};
    }
    return {changed:changed,profile:profile,body:response};
  }
  return {apply:apply,price:price,equipped:equipped};
}));
