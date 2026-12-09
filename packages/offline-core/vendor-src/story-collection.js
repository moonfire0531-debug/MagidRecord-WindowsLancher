/* SPDX-License-Identifier: GPL-3.0-only
 * Original archive/replay page. Definition data never grants captured progress.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./login-stories'));
  else root.MagiaOfflineStoryCollection=factory(root.MagiaOfflineLoginStories);
}(this,function(loginStories){
  'use strict';
  var LISTS=['eventStoryList','campaignStoryList','puellaStoryList'];
  var IDS=['eventId','campaignId','regularEventId'];
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function config(c){if(!c.storyCollection||c.storyCollection.formatVersion!==1)throw Error('story_collection_catalog_missing');return c.storyCollection;}
  function identity(row){var fields=IDS.filter(function(k){return row[k]!==undefined;});if(fields.length!==1)throw Error('invalid_story_archive_identity');return fields[0];}
  function owned(state){
    var rows=state.userQuestAdventureList||[],owner=state.gameUser.userId;
    if(rows.some(function(r){return r.userId!==owner;}))throw Error('foreign_story_progress');
    return rows;
  }
  function unlocked(rows,group){var key=identity(group);return rows.some(function(r){return r[key]===group[key];});}
  function readStory(rows,ids){var list=ids.split(',').filter(function(x){return !!x;});return list.length>0&&list.every(function(id){return rows.some(function(r){return r.adventureId===id||r.adventureId===id.split('_')[0];});});}
  function project(state,catalog,at){
    var c=config(catalog),rows=owned(state),result={};
    LISTS.forEach(function(name){result[name]=c[name].filter(function(master){return loginStories.archiveVisible(catalog,master.campaignId,at);}).map(function(master){
      var g=clone(master),all=unlocked(rows,g);
      g.storyList.forEach(function(s){s.isOpen=all||readStory(rows,s.storyIds);});
      g.isOpen=all||(g.storyList.length>0&&g.storyList.every(function(s){return s.isOpen;}));return g;
    });});
    result.sectionStillList=clone(c.sectionStillList);
    result.arenaBattleFreeRankClassList=clone(c.arenaBattleFreeRankClassList);
    // Collection-only projection for a profile that has never entered Mirrors.
    // It grants no battle progress, points, adventures, or saved arena model.
    result.userArenaBattle=state.userArenaBattle?clone(state.userArenaBattle):{userId:state.gameUser.userId,currentFreeRankClassType:'FREE_RANK_1'};
    return result;
  }
  function unlock(saved,catalog,params,stamp,hydrate,at){
    var c=config(catalog),key=identity(params),id=params[key];
    if(typeof id!=='number'||!isFinite(id)||Math.floor(id)!==id||id<1)throw Error('invalid_story_archive_id');
    var matches=[];LISTS.forEach(function(name){c[name].forEach(function(g){if(g[key]===id)matches.push(g);});});
    if(!matches.length)throw Error('unknown_story_archive');
    if(!loginStories.archiveVisible(catalog,params.campaignId,at))throw Error('story_archive_not_available');
    if(saved.profile.battleSession)throw Error('battle_in_progress');
    var profile=clone(saved.profile),state=profile.state,rows=owned(state);
    var markers=rows.filter(function(r){return r[key]===id;});
    if(markers.length>1)throw Error('duplicate_story_unlock');
    if(markers.length)return {changed:false,profile:profile,body:{resultCode:'success',userQuestAdventureList:[clone(markers[0])]}};
    var items=state.userItemList.filter(function(r){return r.itemId===c.unlockItem;});
    if(items.length!==1||items[0].userId!==state.gameUser.userId||typeof items[0].quantity!=='number'||!isFinite(items[0].quantity)||Math.floor(items[0].quantity)!==items[0].quantity||items[0].quantity<1)throw Error('insufficient_story_unlock_key');
    items[0].quantity--;
    var marker={userId:state.gameUser.userId,createdAt:stamp};marker[key]=id;
    rows.push(marker);state.userQuestAdventureList=rows;
    // Hydrate and validate before the caller's atomic store commit.
    return {changed:true,profile:profile,body:{resultCode:'success',userQuestAdventureList:[clone(marker)],userItemList:hydrate('userItemList',items,catalog)}};
  }
  return {project:project,unlock:unlock};
}));
