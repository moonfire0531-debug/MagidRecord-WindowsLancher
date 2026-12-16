/* SPDX-License-Identifier: GPL-3.0-only
 * Original galleries, projected exclusively from this local profile.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineCollectionGalleries=factory();
}(this,function(){
  'use strict';
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function integer(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v;}
  function rows(state,key){var r=state[key]||[];if(!Array.isArray(r)||r.some(function(x){return x.userId!==state.gameUser.userId;}))throw Error('foreign_gallery_'+key);return r;}
  function config(c){if(!c.collectionGalleries||c.collectionGalleries.formatVersion!==1)throw Error('gallery_catalog_missing');return c.collectionGalleries;}
  function remember(profile,catalog,ownedProjection){
    if(!catalog.collectionGalleries)return profile;
    var p=ownedProjection===true?profile:clone(profile),s=p.state,seen={},out=[];
    function merge(r,history){
      var id=r.pieceId,master=catalog.tables.piece[String(id)],level=history?r.maxLevel:r.level,lb=history?r.maxLbCount:r.lbCount;
      if(!master||!integer(id)||!integer(level)||level<1||!integer(lb)||lb<0||lb>4)throw Error('invalid_piece_collection_record');
      var old=seen[id];if(old){old.maxLevel=Math.max(old.maxLevel,level);old.maxLbCount=Math.max(old.maxLbCount,lb);return;}
      old={userId:s.gameUser.userId,pieceId:id,maxLevel:level,maxLbCount:lb,createdAt:r.createdAt||s.gameUser.createdAt};seen[id]=old;out.push(old);
    }
    rows(s,'userPieceCollectionList').forEach(function(r){merge(r,true);});
    rows(s,'userPieceList').concat(rows(s,'userPieceArchiveList')).forEach(function(r){merge(r,false);});
    s.userPieceCollectionList=out.sort(function(a,b){return a.pieceId-b.pieceId;});return p;
  }
  function project(profile,catalog,kind){
    var c=config(catalog),s=profile.state,result={};
    if(kind==='CharaCollection'){
      var owned=rows(s,'userCardList');rows(s,'userCharaList');
      result.charaList=c.charaList.map(function(g){var out=clone(g);out.cardList.forEach(function(card){
        var found=owned.filter(function(r){return r.cardId===card.cardId;});
        if(found.length>1)throw Error('duplicate_gallery_card');
        if(found.length)card.userCardId=found[0].id;
      });return out;});
    }else if(kind==='PieceCollection'||kind==='MemoriaCollection'){
      result.userPieceCollectionList=remember(profile,catalog).state.userPieceCollectionList.map(function(r){var out=clone(r);out.piece=clone(catalog.tables.piece[String(r.pieceId)]);return out;});
    }else if(kind==='DoppelCollection'){
      result.doppelList=clone(c.doppelList);
      result.userDoppelList=rows(s,'userDoppelList').map(function(r){var out=clone(r),id=r.doppelId,master=integer(id)&&catalog.tables.doppel[String(id)];if(!master||master.id!==id)throw Error('unknown_owned_doppel');out.doppel=clone(master);return out;});
    }else if(kind==='EnemyCollection'){
      var seen={};
      rows(s,'userQuestBattleList').forEach(function(r){
        var q=catalog.battle&&catalog.battle.quests[String(r.questBattleId)];
        if(!r.cleared||!q)return;
        if(q.phasePolicy==='repeat-only-v1')q=q.repeat;
        if(!q||!q.native)return;
        q.native.waveList.forEach(function(w){w.enemyList.forEach(function(e){if(integer(e.charId))seen[e.charId]=true;});});
      });
      result.enemyList=clone(c.enemyList);
      result.userEnemyList=c.enemyList.filter(function(e){return seen[e.enemyNo];}).map(function(e){return {userId:s.gameUser.userId,enemyId:e.enemyId,enemy:clone(e)};});
    }else throw Error('unknown_gallery');
    return result;
  }
  // These two original archive entrances open from section master metadata,
  // never from account rank, historical time, or all-features-unlocked flags.
  // Project only the response; saved records and transaction receipts stay intact.
  function projectGameUser(gameUser,state,catalog,sectionDelta){
    var out=clone(gameUser),owner=state&&state.gameUser&&state.gameUser.userId;
    if(!owner||out.userId!==owner||typeof out.closeFunctions!=='string')return out;
    var sections=catalog&&catalog.tables&&catalog.tables.section,opened={};
    if(!sections)return out;
    var base=Array.isArray(state.userSectionList)?state.userSectionList:[];
    base.concat(Array.isArray(sectionDelta)?sectionDelta:[]).forEach(function(row){
      if(!row||row.userId!==owner||row.cleared!==true)return;
      var def=sections[String(row.sectionId)];
      if(!def||def.sectionId!==row.sectionId||typeof def.openFunctions!=='string')return;
      def.openFunctions.split(',').forEach(function(token){
        if(token==='ARCHIVE_DOPPEL'||token==='ARCHIVE_ENEMY')opened[token]=true;
      });
    });
    out.closeFunctions=out.closeFunctions.split(',').filter(function(token){return opened[token]!==true;}).join(',');
    return out;
  }
  return {remember:remember,project:project,projectGameUser:projectGameUser};
}));
