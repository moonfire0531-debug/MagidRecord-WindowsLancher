/* SPDX-License-Identifier: GPL-3.0-only
 * Selected-profile API dispatcher. Storage commits precede success responses.
 * This module has no network fallback; Android transport/boot integration is separate.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./growth'), require('./offline-state'), require('./battle'), require('./settlement'), require('./gacha'),require('./ap'),require('./piece-compose'),require('./piece-operations'),require('./missions'),require('./shops'),require('./presents'),require('./content-clock'),require('./story-collection'),require('./collection-galleries'),require('./personalization'),require('./event-records'),require('./scene0-pages'),require('./scene0-flow'),require('./campaign-box'),require('./event-witch'),require('./stone-purchase'),require('./patrol'),require('./mental-enhancement'),require('./attribute-enhancement'),require('./arena'),require('./group-battle'),require('./group-battle-pages'),require('./activity-timeline'),require('./museum'),require('./museum-missions'),require('./extermination'),require('./login-stories'),require('./daily-tower'),require('./walpurgis'),require('./native-continue'),require('./side-story'),require('./profiles'),require('./sumo'),require('./support-observed'),require('./story-only'),require('./arena-mission'),require('./arena-ranking-local'),require('./arena-ranking-original'),require('./activity-override'),require('./puella-historia'),require('./puella-pillar'),require('./event-branch'),require('./event-training'),require('./event-tower'),require('./scene0-login-gifts'),require('./event-accomplish-selection'),require('./event-three-accomplish'),require('./event-singleraid-known-points'),require('./account-attendance'),require('./nanoha-point-story'),require('./mirror-finale'));
  else root.MagiaOfflineSession = factory(root.MagiaOfflineGrowth, root.MagirecoOfflineState, root.MagiaOfflineBattle, root.MagiaOfflineSettlement, root.MagiaOfflineGacha,root.MagiaOfflineAP,root.MagiaOfflinePieceCompose,root.MagiaOfflinePieceOperations,root.MagiaOfflineMissions,root.MagiaOfflineShops,root.MagiaOfflinePresents,root.MagiaOfflineContentClock,root.MagiaOfflineStoryCollection,root.MagiaOfflineCollectionGalleries,root.MagiaOfflinePersonalization,root.MagiaOfflineEventRecords,root.MagiaOfflineScene0Pages,root.MagiaOfflineScene0Flow,root.MagiaOfflineCampaignBox,root.MagiaOfflineEventWitch,root.MagiaOfflineStonePurchase,root.MagiaOfflinePatrol,root.MagiaOfflineMentalEnhancement,root.MagiaOfflineAttributeEnhancement,root.MagiaOfflineArena,root.MagiaOfflineGroupBattle,root.MagiaOfflineGroupBattlePages,root.MagiaOfflineActivityTimeline,root.MagiaOfflineMuseum,root.MagiaOfflineMuseumMissions,root.MagiaOfflineExtermination,root.MagiaOfflineLoginStories,root.MagiaOfflineDailyTower,root.MagiaOfflineWalpurgis,root.MagiaOfflineNativeContinue,root.MagiaOfflineSideStory,root.MagiaOfflineProfiles,root.MagiaOfflineSumo,root.MagiaOfflineObservedSupport,root.MagiaOfflineStoryOnly,root.MagiaOfflineArenaMission,root.MagiaOfflineLocalArenaRanking,root.MagiaOfflineOriginalArenaRanking,root.MagiaOfflineActivityOverride,root.MagiaOfflinePuellaHistoria,root.MagiaOfflinePuellaPillar,root.MagiaOfflineEventBranch,root.MagiaOfflineEventTraining,root.MagiaOfflineEventTower,root.MagiaOfflineScene0LoginGifts,root.MagiaOfflineEventAccomplishSelection,root.MagiaOfflineThreeAccomplish,root.MagiaOfflineSingleRaidKnownPoints,root.MagiaAccountAttendance,root.MagiaOfflineNanohaPointStory,root.MagiaMirrorFinale);
}(this, function (growth, core, battle, settlement, gacha, ap, pieceCompose, pieceOperations, missions, shops, presents, contentClock, storyCollection, galleries, personalization, eventRecords, scene0Pages, scene0Flow, campaignBox, eventWitch, stonePurchase, patrol, mentalEnhancement, attributeEnhancement, arena, groupBattle, groupPages, activityTimeline, museum, museumMissions, extermination, loginStories, dailyTower, walpurgis, nativeContinue, sideStory, profiles, sumo, observedSupport, storyOnly, arenaMission, localRanking, originalRanking, activityOverride, puellaHistoria, puellaPillar, eventBranch, eventTraining, eventTower, scene0LoginGifts, eventAccomplishSelection, threeAccomplish, singleRaidKnownPoints, attendance, nanohaPointStory, mirrorFinale) {
  'use strict';
  var OWN = Object.prototype.hasOwnProperty;
  var MASTERS = {userTitleList:'title',userCharaEnhancementCellList:'charaEnhancementCell',userCardList:'card',userCharaList:'chara',userItemList:'item',userGiftList:'gift',
    userPieceList:'piece',userPieceArchiveList:'piece',userPieceCollectionList:'piece',userLive2dList:'live2d',userQuestBattleList:'questBattle',userSectionList:'section',
    userChapterList:'chapter',userDeckList:'formationSheet',userFormationSheetList:'formationSheet',userTotalChallengeList:'challenge',userDailyChallengeList:'challenge',userDoppelChallengeList:'challenge'};
  // Page reads are deltas: a warm page with no value must retain its cached
  // pre-battle models until QuestResultView applies the native result.
  var BATTLE_PAGE = /\/page\/(QuestBattleSelect|QuestBackground|QuestResult|SupportSelect|ResumeBackground)$/;
  // The original memoria views keep equipFlag/equipDeck on cached models.
  // An unsolicited full list clears those fields before material selection.
  var MEMORIA_PAGE = /\/page\/(MemoriaTop|MemoriaList|MemoriaCompose|MemoriaEquip|MemoriaSetList|MemoriaSetEquip|PieceArchive)$/;
  var EMPTY_COLLECTIONS = ['userTitleList','userFollowList','userDailyChallengeList','userTotalChallengeList','userNormalAchievementList','userMoneyAchievementList','userLimitedChallengeList','userGachaKindList','userGachaGroupList','userPatrolList','userCharaEnhancementCellList','userCharaAtbEnhancementCellList'];
  var PAGE = /^\/magica\/api\/page\/(MyPage|TopPage|CameraTop|EventAprilFoolTop|CampaignSumoTop|CampaignSumoCharaSelect|CampaignSumoMain|MainQuest|MainQuestSingleRaid|SubQuest|MainQuestBranch|CharaQuest|PuellaHistoriaTop|PuellaHistoriaSingleRaid|CharaListTop|CharaListCompose|CharaListComposeMagia|CharaListCustomize|CharaListEquip|ItemListTop|ConfigTop|Help|FormationQuest|ProfileFormationSupport|DeckFormation|MemoriaTop|MemoriaList|MemoriaCompose|MemoriaEquip|MemoriaSetList|MemoriaSetEquip|PieceArchive|QuestBattleSelect|QuestBackground|QuestResult|SupportSelect|ResumeBackground)$/;
  var AWAKEN = /^\/magica\/api\/userCard\/(customize|bulkCustomize|evolve)$/;
  var LIMIT_BREAK = /^\/magica\/api\/userCard\/(limitBreak|limitBreakByItem)$/;
  var DECK = /^\/magica\/api\/userDeck\/(save|bulkSave|extermination\/bulkSave)$/;
  function clone(v, homeRow) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    // Preserve independent rows without temporary JSON strings on large home and patrol reads.
    if (homeRow === true && typeof MagiaNativeProfileJSON === 'function' && typeof MagiaNativeProfileJSON.clone === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  // Both draw ledgers are read-only in projections. The two transaction
  // handlers own their arrays and working metadata; public responses own their rows.
  function projectionCopy(profile) {
    var borrowed={},view={};
    ['ordinaryGacha','supportGacha'].forEach(function(k){
      if(OWN.call(profile,k)&&profile[k]&&Array.isArray(profile[k].receipts))borrowed[k]=profile[k];
    });
    if(!Object.keys(borrowed).length)return clone(profile);
    Object.keys(profile).forEach(function(key){
      Object.defineProperty(view,key,{value:OWN.call(borrowed,key)?null:profile[key],writable:true,enumerable:true,configurable:true});
    });
    var out=clone(view);Object.keys(borrowed).forEach(function(k){out[k]=borrowed[k];});return out;
  }
  // A compose request projects the whole account, but commits only the
  // original progress lists. Projectors may append battles. Puella Historia
  // also writes existing carry destinations, even before a receipt replay.
  // Detach those rows BEFORE storyQuests indexes them. Do not filter or
  // re-key the other rows: ownership and duplicate checks run in route order.
  function composeCopyTargets(profile, catalog) {
    var state=profile.state,rows=state.userQuestBattleList;
    if(!Array.isArray(rows)||rows.length<512||!state.user||state.user.tutorialId!=='TU997')
      return null;
    var carry=catalog.puellaHistoria&&catalog.puellaHistoria.limitedCarry;
    var targets=Object.create(null),i,j,links,id;
    if(carry){
      if(!Array.isArray(carry))return null;
      for(i=0;i<carry.length;i++){
        links=carry[i]&&carry[i].quests;
        if(!Array.isArray(links))return null;
        for(j=0;j<links.length;j++){
          id=links[j]&&links[j].to;
          if(!Number.isSafeInteger(id)||id<=0)return null;
          targets[id]=true;
        }
      }
    }
    return targets;
  }
  function composeCopy(profile, targets, commit) {
    var state=profile.state,rows=state.userQuestBattleList;
    if(!Array.isArray(rows))return projectionCopy(profile);
    // The first projection can write carry destinations. Only after it
    // has finished can a native compose transaction share read-only rows.
    var writing=commit===true&&typeof MagiaNativeProfileJSON==='function'&&typeof MagiaNativeProfileJSON.clone==='function';
    var view=writing?rows:rows.slice(),i;
    for(i=0;i<view.length;i++){
      var row=view[i];
      if(!row||!Number.isSafeInteger(row.questBattleId)||row.questBattleId<=0)
        return projectionCopy(profile);
      if(!writing&&targets[row.questBattleId])view[i]=clone(row,true);
    }
    // Keep field order, never remove a property from the source, and keep
    // all other writable state (including chapters and sections) independent.
    function replace(obj,key,value){
      var copy={};
      Object.keys(obj).forEach(function(k){
        Object.defineProperty(copy,k,{value:k===key?value:obj[k],writable:true,enumerable:true,configurable:true});
      });
      return copy;
    }
    if(writing){
      // Never mutate the pre-charge view: mission deltas compare against
      // it and a failed item/CC check can follow an earlier item debit.
      // plan() clones the target piece; apply replaces the inventory and
      // receipt. Mission and doppel ledgers detach before writing. The
      // dispatch footer restores all three original progress lists.
      var next=replace(state);
      ['gameUser','userItemList','userDailyChallengeList','userTotalChallengeList'].forEach(function(k){
        if(OWN.call(next,k)&&next[k]!=null)next[k]=clone(next[k],true);
      });
      return replace(profile,'state',next);
    }
    var copy=projectionCopy(replace(profile,'state',replace(state,'userQuestBattleList',null)));
    copy.state.userQuestBattleList=view;
    return copy;
  }
  // Only the dispatch footer consumes this object: title rows, quota clock
  // and gallery unlocks must still see the pre-commit projected sections.
  function pieceReplyView(p) {
    return {contentClock:p.contentClock,supportGacha:p.supportGacha,
      state:{gameUser:p.state.gameUser,userTitleList:p.state.userTitleList,
        userSectionList:p.state.userSectionList}};
  }
  function pieceAction(method,path) {
    if(String(method).toUpperCase()!=='POST')return null;
    if(path==='/magica/api/userPieceStorage/save')return 'storage';
    if(path==='/magica/api/userPieceSet/save')return 'set';
    var m=/^\/magica\/api\/userPiece\/(protect|unprotect|multipleProtect|unequip|sale|archive|unarchive|compose)$/.exec(path);
    return m&&m[1];
  }
  var storyLists=['userChapterList','userSectionList','userQuestBattleList'];
  function ok(body) { return {status:200,body:body}; }
  function failure(code, status) { return {status:status || 409,body:{resultCode:'error',title:'离线操作未完成',errorCode:code,errorTxt:code==='gacha_cost_changed_reconfirm'?'本次确认的抽卡费用已变更，未扣费。请返回卡池重新确认。':code==='gacha_cost_confirmation_required'?'未收到本次抽卡的费用确认，未扣费。请返回卡池重新确认。':code}}; }
  // Optional, owned import metadata stays local to this selected profile.
  // Existing shipped masters always win; no quests, rewards or inventory are granted.
  function importedStaticCatalog(catalog, profile, raid) {
    var state=profile.state, bag=state.offlineImportedMasters;
    if (!bag) return catalog;
    if (profile.kind!=='imported-progress' || bag.policy!=='owned-import-static-v1' ||
        bag.ownerId!==state.gameUser.userId || !bag.tables || typeof bag.tables!=='object')
      throw Error('invalid_imported_static_masters');
    var specs={live2d:'userLive2dList',section:'userSectionList',questBattle:'userQuestBattleList'},
      view={},tables={},changed=false;
    Object.keys(catalog).forEach(function(k){view[k]=catalog[k];});
    Object.keys(catalog.tables).forEach(function(k){tables[k]=catalog.tables[k];});
    function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.keys(v).forEach(function(k){freeze(v[k]);});Object.freeze(v);}return v;}
    function ident(kind,row){return kind==='live2d'?row.charaId+':'+row.live2dId:String(row[kind+'Id']);}
    Object.keys(bag.tables).forEach(function(kind){
      if(!OWN.call(specs,kind))throw Error('invalid_imported_master_kind');
      var definitions=bag.tables[kind],owned=Object.create(null),target=null;
      if(!definitions||typeof definitions!=='object'||Array.isArray(definitions))throw Error('invalid_imported_master_table');
      // Keep only the IDs needed by this import, not a second index of the entire save.
      var ids=Object.keys(definitions),rows=state[specs[kind]]||[],owner=state.gameUser.userId;
      if(!Array.isArray(rows))throw Error('invalid_imported_master_table');
      var scan=raid&&kind==='questBattle',field=kind==='live2d'?null:kind+'Id';
      for(var i=0;i<ids.length;i++)owned[ids[i]]=false;
      for(var j=0;j<rows.length;j++){
        if(!(j in rows))continue;
        var row=rows[j];
        // The old slice predicates inspect all numeric battle IDs; ownership
        // gates the imported definitions separately, never the slice hints.
        if(scan){
          var qid=row.questBattleId;
          if(qid===5061011||qid===5061021)raid.bell=true;
          if(qid===5072011)raid.cross=true;
        }
        if(row.userId===owner){
          // Use exact numeric property keys on the common path. Keep legacy
          // string forms, composite costume IDs and explicit String coercion.
          var key=field?row[field]:ident(kind,row);
          if(typeof key!=='number'&&typeof key!=='string')key=String(key);
          if(owned[key]===false)owned[key]=true;
        }
      }
      if(scan)raid.scanned=true;
      ids.forEach(function(id){
        var definition=definitions[id];
        if(!owned[id]||!definition||typeof definition!=='object'||Array.isArray(definition)||ident(kind,definition)!==id)
          throw Error('unowned_or_mismatched_imported_master');
        if(catalog.tables[kind]&&OWN.call(catalog.tables[kind],id))return;
        if(!target){
          var shipped=catalog.tables[kind]||{},keys=Object.keys(shipped);
          target={};
          for(var n=0;n<keys.length;n++)target[keys[n]]=shipped[keys[n]];
          tables[kind]=target;
        }
        // Detach even shallow-frozen imports before deep-freezing. The
        // profile copier falls back to the original JSON round trip.
        target[id]=freeze(clone(definition,true));changed=true;
      });
    });
    if(!changed)return catalog;
    view.tables=tables;return view;
  }

  // Two source-bound rerun menus, isolated from official event headers and account progress.
  var cnEndlessRerunSource={"1117":{"section":{"sectionId":511750,"eventId":1117,"questType":"DAILYTOWER","genericIndex":1,"title":"聖夜に刻む１ページ","parameter":"DAILYTOWERTYPE=ENDLESSCHALLENGE","openDate":"2020/11/27 15:10:00","clearRewardCode":"ITEM_GACHA_TICKET_1","imagePath":"20531","charaId":3031,"charaName":"綾野 梨花","defaultCardId":30313,"message":"あたしたちがいればだいじょーぶ！＠負ける気がしないよ！"},"quests":[{"questBattleId":5117501,"eventId":1117,"sectionId":511750,"sectionIndex":1,"questBattleType":"ENDLESS","recordType":"TURN","difficulty":95,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1117_KEY","needItemNum":5,"mission1":"ACTION_50","mission2":"ACTION_40","mission3":"ACTION_30","missionMaster1":{"description":"50ターン以内クリア"},"missionMaster2":{"description":"40ターン以内クリア"},"missionMaster3":{"description":"30ターン以内クリア"},"missionRewardCode":"ITEM_PRESENTED_MONEY_25","title":"チャレンジⅠ"},{"questBattleId":5117502,"eventId":1117,"sectionId":511750,"sectionIndex":2,"questBattleType":"ENDLESS","recordType":"TURN","difficulty":95,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1117_KEY","needItemNum":5,"mission1":"ACTION_60","mission2":"ACTION_50","mission3":"ACTION_40","missionMaster1":{"description":"60ターン以内クリア"},"missionMaster2":{"description":"50ターン以内クリア"},"missionMaster3":{"description":"40ターン以内クリア"},"missionRewardCode":"ITEM_PRESENTED_MONEY_25","title":"チャレンジⅡ"},{"questBattleId":5117503,"eventId":1117,"sectionId":511750,"sectionIndex":3,"questBattleType":"ENDLESS","recordType":"TURN","difficulty":95,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1117_KEY","needItemNum":5,"mission1":"ACTION_70","mission2":"ACTION_60","mission3":"ACTION_50","missionMaster1":{"description":"70ターン以内クリア"},"missionMaster2":{"description":"60ターン以内クリア"},"missionMaster3":{"description":"50ターン以内クリア"},"missionRewardCode":"ITEM_PRESENTED_MONEY_25","title":"チャレンジⅢ"}],"atom":{"stableId":"XLSX_SELECTION|quest-serifu-collection|总表!F35#speaker1","sourceCoordinate":"总表!F35#speaker1","eventId":1117,"sectionId":511750,"phase":"ENDLESSCHALLENGE","parameter":"DAILYTOWERTYPE=ENDLESSCHALLENGE","speakerName":"绫野梨花","speakerNameJa":"綾野　梨花","textCn":"有我们在就没问题！\n我可不觉得我们会输！","nativeSourceSectionId":511750,"native":{"key":"511750","type":1,"id":"0","modelId":350101,"charaId":3501,"outfitId":"01","motion":200,"face":"mtn_ex_010.exp.json"},"textJa":"あたしたちがいればだいじょーぶ！\n負ける気がしないよ！","archiveSectionSource":{"sameDayRevision":"981d80f0ac0337f1f71a7791c9a855c11d185e6f","sectionId":511750,"parameter":"DAILYTOWERTYPE=ENDLESSCHALLENGE","charaName":"綾野 梨花"}},"publicSelectionAt":"2020/11/27 17:00:00"},"1127":{"section":{"sectionId":512750,"eventId":1127,"questType":"DAILYTOWER","genericIndex":1,"title":"ウワサアクアリウムへようこそ","parameter":"DAILYTOWERTYPE=ENDLESSCHALLENGE","openDate":"2021/03/05 15:10:00","clearRewardCode":"ITEM_GACHA_TICKET_1","charaId":3502,"charaName":"万年桜のウワサ","defaultCardId":35024,"message":"｜まだまだ遊びたりないの？＠じゃあ、これはとっておき＠特別なおもてなしをしてあげる｜"},"quests":[{"questBattleId":5127501,"eventId":1127,"sectionId":512750,"sectionIndex":1,"questBattleType":"ENDLESS","recordType":"TURN","difficulty":95,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1127_KEY","needItemNum":5,"mission1":"ACTION_50","mission2":"ACTION_40","mission3":"ACTION_30","missionMaster1":{"description":"50ターン以内クリア"},"missionMaster2":{"description":"40ターン以内クリア"},"missionMaster3":{"description":"30ターン以内クリア"},"missionRewardCode":"ITEM_PRISM_5","title":"チャレンジⅠ"},{"questBattleId":5127502,"eventId":1127,"sectionId":512750,"sectionIndex":2,"questBattleType":"ENDLESS","recordType":"TURN","difficulty":95,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1127_KEY","needItemNum":5,"mission1":"ACTION_60","mission2":"ACTION_50","mission3":"ACTION_40","missionMaster1":{"description":"60ターン以内クリア"},"missionMaster2":{"description":"50ターン以内クリア"},"missionMaster3":{"description":"40ターン以内クリア"},"missionRewardCode":"ITEM_PRISM_5","title":"チャレンジⅡ"},{"questBattleId":5127503,"eventId":1127,"sectionId":512750,"sectionIndex":3,"questBattleType":"ENDLESS","recordType":"TURN","difficulty":95,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1127_KEY","needItemNum":5,"mission1":"ACTION_70","mission2":"ACTION_60","mission3":"ACTION_50","missionMaster1":{"description":"70ターン以内クリア"},"missionMaster2":{"description":"60ターン以内クリア"},"missionMaster3":{"description":"50ターン以内クリア"},"missionRewardCode":"ITEM_PRISM_5","title":"チャレンジⅢ"}],"atom":{"stableId":"XLSX_SELECTION|quest-serifu-collection|总表!F46#speaker1","sourceCoordinate":"总表!F46#speaker1","eventId":1127,"sectionId":512750,"phase":"ENDLESSCHALLENGE","parameter":"DAILYTOWERTYPE=ENDLESSCHALLENGE","speakerName":"万年樱之谣","speakerNameJa":"万年桜のウワサ","textCn":"｜还没玩够吗？\n那就拿出我的珍藏，\n给你一份特别的款待吧。｜","nativeSourceSectionId":512750,"native":{"key":"512750","type":1,"id":"0","modelId":350200,"charaId":3502,"outfitId":"00","motion":1,"face":"mtn_ex_010.exp.json"},"textJa":"｜まだまだ遊びたりないの？\nじゃあ、これはとっておき\n特別なおもてなしをしてあげる｜","archiveSectionSource":{"sameDayRevision":"18e31342d48598d126e3499669086e8befcd158e","sectionId":512750,"parameter":"DAILYTOWERTYPE=ENDLESSCHALLENGE","charaName":"万年桜のウワサ"}},"publicSelectionAt":"2021/03/05 16:00:00"}};
  function cnEndlessReference(body,c){
    var es=body.eventList,e=Array.isArray(es)&&es.length===1&&es[0],v=e&&cnEndlessRerunSource[e.eventId],stamp=body.cnSelectionTime;
    // Normal play uses the same verified selection, including its original
    // character model/action, as the archived reference that preceded it.
    if(v&&(e.eventId===1117||e.eventId===1127)&&e.parameterMap&&e.parameterMap.ENDLESSCHALLENGESECTIONID===String(v.section.sectionId)&&
       Array.isArray(body.userSectionList)&&c.dailyTower&&c.dailyTower.quests[v.section.sectionId*10+3]){
      body.userSectionList.forEach(function(row){
        var s=row.section;if(!s||s.sectionId!==v.section.sectionId||s.eventId!==e.eventId||s.parameter!==v.section.parameter)return;
        s=clone(s);s.message=v.atom.textCn;s.cnSelectionAtoms={formatVersion:1,policy:'reviewed-event-selection-complete-atoms-project-v1',
          eventId:e.eventId,sectionId:s.sectionId,parameter:s.parameter,phase:v.atom.phase,notBefore:v.publicSelectionAt,atoms:[clone(v.atom)]};row.section=s;
      });
      return;
    }
    if(!v||e.eventType!=='DAILYTOWER'||e.cnOfflineReconstructed!==true||e.eventId!==v.section.eventId||typeof stamp!=='string'||stamp<v.publicSelectionAt||stamp<v.section.openDate||stamp<e.startAt||stamp>e.endAt||!e.parameterMap||e.parameterMap.ENDLESSCHALLENGESECTIONID)return;
    var id=v.section.sectionId,existing=c.dailyTower,qs=v.quests;
    if(!existing||existing.event.eventId!==e.eventId||existing.sectionIds.indexOf(id)>=0||!Array.isArray(body.userSectionList)||!Array.isArray(body.userQuestBattleList)||!Array.isArray(body.schedule)||!existing.sectionIds.every(function(s){return c.tables.section[s]&&c.tables.section[s].eventId===e.eventId;})||body.userSectionList.some(function(s){return s.sectionId===id;})||body.schedule.some(function(s){return s.sectionId===id;})||c.tables.section[id]||qs.some(function(q){return c.tables.questBattle[q.questBattleId]||c.battle.quests[q.questBattleId]||existing.quests[q.questBattleId];}))return;
    body.cnEndlessRerunPreview={eventId:e.eventId,sectionId:id,mode:'original-master-reference',section:clone(v.section),quests:clone(qs),atom:clone(v.atom)};
  }
  // 1081 rerun: preserve genuine historical IDs as read-only master metadata.
  // Never register them as playable quests, exchange items, merge records, or award clears.
  var cnMaid1081History={"section":{"508111":{"eventId":1081,"openDate":"2019/11/22 15:10:00","clearReward":{"itemId":"PRESENTED_MONEY","item":{"itemCode":"PRESENTED_MONEY","treasureChestColor":"GOLD"},"presentType":"ITEM","displayName":"マギアストーン","quantity":10},"sectionId":508111,"openEnemyList":[],"clearRewardCode":"ITEM_PRESENTED_MONEY_10","title":"駆けだしメイド十七夜","questType":"DAILYTOWER","mapFileExtention":"ExportJson","defaultCardId":10124,"charaName":"御园花凛","charaId":1012,"message":"哈——哈哈哈！＠有什么烦恼，就交给＠魔法花凛吧！！","parameter":"DAILYTOWERTYPE=CHALLENGE","genericIndex":1,"__update__":"2019-11-22T07:03:29.093Z"},"508112":{"eventId":1081,"openDate":"2019/11/22 15:10:00","clearReward":{"itemId":"PRESENTED_MONEY","item":{"itemCode":"PRESENTED_MONEY","treasureChestColor":"GOLD"},"presentType":"ITEM","displayName":"マギアストーン","quantity":10},"sectionId":508112,"openEnemyList":[],"clearRewardCode":"ITEM_PRESENTED_MONEY_10","title":"駆けだしメイド十七夜","questType":"DAILYTOWER","mapFileExtention":"ExportJson","defaultCardId":10164,"charaName":"和泉十七夜","charaId":1016,"message":"你知道希凛吗？＠她是为了世人独自战斗的孤高战士……＠是个好人物，难怪画伯会喜欢她。","parameter":"DAILYTOWERTYPE=CHALLENGE","genericIndex":2,"__update__":"2019-11-22T08:36:38.761Z"}},"questBattle":{"5081111":{"bgm":"bgm01_battle01","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081111,"needItemNum":40,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":30,"bossBgm":"bgm01_battle01","exp":80,"sectionId":508111,"bossFlag":false,"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":50,"dropItemId1":102802,"dropItemId2":102801,"dropItemId3":405,"sectionIndex":1,"dropItem3":{"dropItemId":405,"rewardCode1":"GIFT_405_1"},"dropItem2":{"dropItemId":102801,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"dropItem1":{"dropItemId":102802,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"difficulty":40,"placeId":"14072","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["DARK","LIGHT"],"defaultDropItemId":101,"riche":500,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.111Z"},"5081112":{"bgm":"bgm01_anime12","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081112,"needItemNum":50,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":45,"bossBgm":"bgm01_anime12","exp":120,"sectionId":508111,"bossFlag":false,"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":75,"dropItemId1":102802,"dropItemId2":102810,"dropItemId3":309,"sectionIndex":2,"dropItem3":{"dropItemId":309,"rewardCode1":"GIFT_309_1"},"dropItem2":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102802,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"difficulty":50,"placeId":"47108","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER","DARK"],"defaultDropItemId":101,"riche":750,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.111Z"},"5081113":{"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081113,"needItemNum":60,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":45,"bossBgm":"bgm01_battle06","exp":120,"sectionId":508111,"bossFlag":false,"dropItem4":{"dropItemId":102502,"rewardCode1":"GIFT_242_1","rewardCode2":"GIFT_241_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":75,"dropItemId1":102810,"dropItemId2":102805,"dropItemId3":102801,"dropItemId4":102502,"sectionIndex":3,"dropItem3":{"dropItemId":102801,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"dropItem2":{"dropItemId":102805,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":55,"placeId":"46211","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT"],"defaultDropItemId":101,"riche":750,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.112Z"},"5081114":{"bgm":"bgm01_battle01","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081114,"needItemNum":70,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":60,"bossBgm":"bgm01_battle01","exp":160,"sectionId":508111,"bossFlag":false,"dropItem4":{"dropItemId":407,"rewardCode1":"GIFT_407_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":100,"dropItemId1":102810,"dropItemId2":102804,"dropItemId3":102801,"dropItemId4":407,"sectionIndex":4,"dropItem3":{"dropItemId":102801,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"dropItem2":{"dropItemId":102804,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":60,"placeId":"17141","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["FIRE","LIGHT"],"defaultDropItemId":101,"riche":1000,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.112Z"},"5081115":{"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081115,"needItemNum":80,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":60,"bossBgm":"bgm01_battle06","exp":160,"sectionId":508111,"bossFlag":false,"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":100,"dropItemId1":102810,"dropItemId2":102806,"dropItemId3":102506,"sectionIndex":5,"dropItem3":{"dropItemId":102506,"rewardCode1":"GIFT_232_1"},"dropItem2":{"dropItemId":102806,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_8"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":65,"placeId":"46211","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["TIMBER"],"defaultDropItemId":101,"riche":1000,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.111Z"},"5081116":{"bgm":"bgm01_anime12","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081116,"needItemNum":90,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":60,"bossBgm":"bgm01_anime15","exp":160,"sectionId":508111,"bossFlag":false,"dropItem4":{"dropItemId":552,"rewardCode1":"GIFT_552_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":100,"dropItemId1":102810,"dropItemId2":102803,"dropItemId3":102801,"dropItemId4":552,"dropItemId5":303,"dropItem5":{"dropItemId":303,"rewardCode1":"GIFT_303_1"},"sectionIndex":6,"dropItem3":{"dropItemId":102801,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"dropItem2":{"dropItemId":102803,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_2"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":65,"placeId":"46001","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["TIMBER"],"defaultDropItemId":101,"riche":1000,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.111Z"},"5081117":{"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081117,"needItemNum":100,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":75,"bossBgm":"bgm01_battle06","exp":200,"sectionId":508111,"bossFlag":false,"dropItem4":{"dropItemId":213,"rewardCode1":"GIFT_213_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":125,"dropItemId1":102807,"dropItemId2":102810,"dropItemId3":102804,"dropItemId4":213,"sectionIndex":7,"dropItem3":{"dropItemId":102804,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3"},"dropItem2":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102807,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_10"},"difficulty":70,"placeId":"46211","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER","FIRE"],"defaultDropItemId":101,"riche":1250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.111Z"},"5081118":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081118,"needItemNum":110,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":75,"bossBgm":"bgm01_battle05","exp":200,"sectionId":508111,"bossFlag":false,"dropItem4":{"dropItemId":503,"rewardCode1":"GIFT_503_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":125,"dropItemId1":102803,"dropItemId2":102810,"dropItemId3":102801,"dropItemId4":503,"dropItemId5":403,"dropItem5":{"dropItemId":403,"rewardCode1":"GIFT_403_1"},"sectionIndex":8,"dropItem3":{"dropItemId":102801,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"dropItem2":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102803,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_2"},"difficulty":75,"placeId":"12063","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT"],"defaultDropItemId":101,"riche":1250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.111Z"},"5081119":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081119,"needItemNum":120,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":75,"bossBgm":"bgm01_battle05","exp":200,"sectionId":508111,"bossFlag":false,"dropItem4":{"dropItemId":102506,"rewardCode1":"GIFT_232_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":125,"dropItemId1":102808,"dropItemId2":102810,"dropItemId3":102803,"dropItemId4":102506,"sectionIndex":9,"dropItem3":{"dropItemId":102803,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_2"},"dropItem2":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102808,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_15"},"difficulty":75,"placeId":"46211","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["FIRE","DARK","TIMBER"],"defaultDropItemId":101,"riche":1250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.112Z"},"5081120":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081120,"needItemNum":120,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":90,"bossBgm":"bgm01_battle05","exp":240,"sectionId":508111,"bossFlag":false,"dropItem4":{"dropItemId":504,"rewardCode1":"GIFT_504_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":150,"dropItemId1":102810,"dropItemId2":102804,"dropItemId3":102801,"dropItemId4":504,"sectionIndex":10,"dropItem3":{"dropItemId":102801,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"dropItem2":{"dropItemId":102804,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":80,"placeId":"13082","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["TIMBER"],"defaultDropItemId":101,"riche":1500,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T07:03:29.112Z"},"5081121":{"bgm":"bgm01_anime12","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081121,"needItemNum":90,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":60,"bossBgm":"bgm01_anime12","exp":160,"sectionId":508112,"bossFlag":false,"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":100,"dropItemId1":102810,"dropItemId2":102803,"dropItemId3":305,"sectionIndex":1,"dropItem3":{"dropItemId":305,"rewardCode1":"GIFT_305_1"},"dropItem2":{"dropItemId":102803,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_2"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":60,"placeId":"47105","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER"],"defaultDropItemId":101,"riche":1000,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.762Z"},"5081122":{"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081122,"needItemNum":100,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":60,"bossBgm":"bgm01_battle06","exp":160,"sectionId":508112,"bossFlag":false,"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":100,"dropItemId1":102804,"dropItemId2":102806,"dropItemId3":223,"sectionIndex":2,"dropItem3":{"dropItemId":223,"rewardCode1":"GIFT_223_1"},"dropItem2":{"dropItemId":102806,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_8"},"dropItem1":{"dropItemId":102804,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3"},"difficulty":65,"placeId":"46211","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["TIMBER","FIRE","WATER"],"defaultDropItemId":101,"riche":1000,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.762Z"},"5081123":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081123,"needItemNum":110,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":75,"bossBgm":"bgm01_battle05","exp":200,"sectionId":508112,"bossFlag":false,"dropItem4":{"dropItemId":502,"rewardCode1":"GIFT_502_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":125,"dropItemId1":102801,"dropItemId2":102802,"dropItemId3":102810,"dropItemId4":502,"sectionIndex":3,"dropItem3":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem2":{"dropItemId":102802,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"dropItem1":{"dropItemId":102801,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"difficulty":70,"placeId":"11094","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER"],"defaultDropItemId":101,"riche":1250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.761Z"},"5081124":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081124,"needItemNum":120,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":75,"bossBgm":"bgm01_battle05","exp":200,"sectionId":508112,"bossFlag":false,"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":125,"dropItemId1":102802,"dropItemId2":102810,"dropItemId3":501,"sectionIndex":4,"dropItem3":{"dropItemId":501,"rewardCode1":"GIFT_501_1"},"dropItem2":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102802,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"difficulty":70,"placeId":"46103","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["FIRE"],"defaultDropItemId":101,"riche":1250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.761Z"},"5081125":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081125,"needItemNum":130,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":75,"bossBgm":"bgm01_battle05","exp":200,"sectionId":508112,"bossFlag":false,"dropItem4":{"dropItemId":233,"rewardCode1":"GIFT_233_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":125,"dropItemId1":102802,"dropItemId2":102809,"dropItemId3":102810,"dropItemId4":233,"sectionIndex":5,"dropItem3":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem2":{"dropItemId":102809,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_20"},"dropItem1":{"dropItemId":102802,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_1"},"difficulty":75,"placeId":"46211","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["FIRE","WATER","TIMBER"],"defaultDropItemId":101,"riche":1250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.761Z"},"5081126":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081126,"needItemNum":140,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":75,"bossBgm":"bgm01_battle05","exp":200,"sectionId":508112,"bossFlag":false,"dropItem4":{"dropItemId":403,"rewardCode1":"GIFT_403_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":125,"dropItemId1":102803,"dropItemId2":102810,"dropItemId3":503,"dropItemId4":403,"sectionIndex":6,"dropItem3":{"dropItemId":503,"rewardCode1":"GIFT_503_1"},"dropItem2":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102803,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_2"},"difficulty":75,"placeId":"12063","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT"],"defaultDropItemId":101,"riche":1250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.762Z"},"5081127":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081127,"needItemNum":150,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":90,"bossBgm":"bgm01_battle05","exp":240,"sectionId":508112,"bossFlag":false,"dropItem4":{"dropItemId":556,"rewardCode1":"GIFT_556_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":150,"dropItemId1":102804,"dropItemId2":102810,"dropItemId3":102805,"dropItemId4":556,"dropItemId5":307,"dropItem5":{"dropItemId":307,"rewardCode1":"GIFT_307_1"},"sectionIndex":7,"dropItem3":{"dropItemId":102805,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem2":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102804,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3"},"difficulty":80,"placeId":"46106","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["DARK"],"defaultDropItemId":101,"riche":1500,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.761Z"},"5081128":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081128,"needItemNum":150,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":90,"bossBgm":"bgm01_battle05","exp":240,"sectionId":508112,"bossFlag":false,"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":150,"dropItemId1":102808,"dropItemId2":102809,"dropItemId3":243,"sectionIndex":8,"dropItem3":{"dropItemId":243,"rewardCode1":"GIFT_243_1"},"dropItem2":{"dropItemId":102809,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_20"},"dropItem1":{"dropItemId":102808,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_15"},"difficulty":85,"placeId":"46211","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["FIRE","LIGHT"],"defaultDropItemId":101,"riche":1500,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.761Z"},"5081129":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081129,"needItemNum":150,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":90,"bossBgm":"bgm01_battle05","exp":240,"sectionId":508112,"bossFlag":false,"dropItem4":{"dropItemId":407,"rewardCode1":"GIFT_407_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":150,"dropItemId1":102810,"dropItemId2":102804,"dropItemId3":102805,"dropItemId4":407,"dropItemId5":213,"dropItem5":{"dropItemId":213,"rewardCode1":"GIFT_213_1"},"sectionIndex":9,"dropItem3":{"dropItemId":102805,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem2":{"dropItemId":102804,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":90,"placeId":"17141","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["FIRE"],"defaultDropItemId":101,"riche":1500,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.761Z"},"5081130":{"bgm":"bgm01_battle05","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1081,"canUse":false,"name":"料金分の愛情が入ったパフェ","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1081_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム","unit":"個","description":"「駆け出しメイド十七夜 闊達自在！」のクエストプレイ用アイテム"},"eventId":1081,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5081130,"needItemNum":150,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","cardExp":90,"bossBgm":"bgm01_battle05","exp":240,"sectionId":508112,"bossFlag":false,"dropItem4":{"dropItemId":406,"rewardCode1":"GIFT_406_1"},"defaultDropItem":{"dropItemId":101,"rewardCode1":"RICHE_300"},"baseBondsPt":150,"dropItemId1":102810,"dropItemId2":102805,"dropItemId3":506,"dropItemId4":406,"sectionIndex":10,"dropItem3":{"dropItemId":506,"rewardCode1":"GIFT_506_1"},"dropItem2":{"dropItemId":102805,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"dropItem1":{"dropItemId":102810,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_3","rewardCode2":"ITEM_EVENT_DAILYTOWER_1081_EXCHANGE_1_5"},"difficulty":95,"placeId":"15062","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["DARK"],"defaultDropItemId":101,"riche":1500,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1081_KEY","__update__":"2019-11-22T08:36:38.761Z"}}};
  // Read-only originals for 1093 challenge/EX history. Never register these as playable quest or reward IDs.
  function cnFestival1093Record(type,id){
    switch(type+String(id)){
    case 'section509320':return {"eventId":1093,"openDate":"2020/04/02 15:10:00","clearReward":{"itemId":"PRESENTED_MONEY","item":{"treasureChestColor":"GOLD","itemCode":"PRESENTED_MONEY","itemType":"MONEY","unit":"個","name":"マギアストーン"},"presentType":"ITEM","displayName":"マギアストーン","quantity":10},"sectionId":509320,"openEnemyList":[],"clearRewardCode":"ITEM_PRESENTED_MONEY_10","title":"神Fes 神滨偶像节2020","questType":"DAILYTOWER","mapFileExtention":"ExportJson","defaultCardId":12014,"charaName":"小彩羽","charaId":1201,"message":"我……这次明明是C位，＠却好像连一件C位该做的事＠都没做呢……","parameter":"DAILYTOWERTYPE=CHALLENGE","genericIndex":1,"__update__":"2020-04-02T08:04:10.353Z"};
    case 'section509330':return {"eventId":1093,"openDate":"2020/04/02 15:10:00","clearReward":{"itemId":"PRESENTED_MONEY","item":{"treasureChestColor":"GOLD","itemCode":"PRESENTED_MONEY","itemType":"MONEY","unit":"個","name":"マギアストーン"},"presentType":"ITEM","displayName":"マギアストーン","quantity":10},"sectionId":509330,"openEnemyList":[],"clearRewardCode":"ITEM_PRESENTED_MONEY_10","title":"神Fes 神滨偶像节2020","questType":"DAILYTOWER","mapFileExtention":"ExportJson","defaultCardId":21023,"charaName":"圆前辈","charaId":2102,"message":"任务奖励，＠全都给支援点数就行了吧。","parameter":"DAILYTOWERTYPE=EXCHALLENGE","genericIndex":1,"__update__":"2020-04-02T08:04:10.352Z"};
    case 'questBattle5093201':return {"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093201,"needItemNum":40,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":36,"bossBgm":"bgm01_battle06","exp":96,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":60,"dropItemId1":109304,"dropItemId2":2431,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"sectionIndex":1,"dropItem2":{"dropItemId":2431,"rewardCode1":"GIFT_243_1"},"dropItem1":{"dropItemId":109304,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_5"},"difficulty":50,"placeId":"21181","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT","FIRE"],"defaultDropItemId":106,"riche":600,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.486Z"};
    case 'questBattle5093202':return {"bgm":"bgm01_battle01","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093202,"needItemNum":55,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":50,"bossBgm":"bgm01_battle01","exp":132,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":83,"dropItemId1":109306,"dropItemId2":4033,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"sectionIndex":2,"dropItem2":{"dropItemId":4033,"rewardCode1":"GIFT_403_1"},"dropItem1":{"dropItemId":109306,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_6","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_7"},"difficulty":50,"placeId":"12063","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT","DARK"],"defaultDropItemId":106,"riche":825,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.486Z"};
    case 'questBattle5093203':return {"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093203,"needItemNum":70,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":63,"bossBgm":"bgm01_battle06","exp":168,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":105,"dropItemId1":109308,"dropItemId2":2431,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"sectionIndex":3,"dropItem2":{"dropItemId":2431,"rewardCode1":"GIFT_243_1"},"dropItem1":{"dropItemId":109308,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_9","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_11","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_10"},"difficulty":60,"placeId":"21181","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT","WATER"],"defaultDropItemId":106,"riche":1050,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.486Z"};
    case 'questBattle5093204':return {"bgm":"bgm01_battle01","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093204,"needItemNum":85,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":77,"bossBgm":"bgm01_battle01","exp":204,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":128,"dropItemId1":109306,"dropItemId2":4043,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"sectionIndex":4,"dropItem2":{"dropItemId":4043,"rewardCode1":"GIFT_404_1"},"dropItem1":{"dropItemId":109306,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_6","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_7"},"difficulty":60,"placeId":"13082","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["FIRE","TIMBER"],"defaultDropItemId":106,"riche":1275,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.486Z"};
    case 'questBattle5093205':return {"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_30","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093205,"needItemNum":100,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":90,"bossBgm":"bgm01_battle06","exp":240,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":150,"dropItemId1":109309,"dropItemId2":2431,"missionMaster1":{"description":"合計残HPが30％以上でクリア"},"sectionIndex":5,"dropItem2":{"dropItemId":2431,"rewardCode1":"GIFT_243_1"},"dropItem1":{"dropItemId":109309,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_15","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_17","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_16"},"difficulty":75,"placeId":"21181","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT","DARK"],"defaultDropItemId":106,"riche":1500,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.486Z"};
    case 'questBattle5093206':return {"bgm":"bgm01_battle01","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093206,"needItemNum":110,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":99,"bossBgm":"bgm02_boss01","exp":264,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":165,"dropItemId1":109305,"dropItemId2":109311,"dropItemId3":5023,"sectionIndex":6,"dropItem3":{"dropItemId":5023,"rewardCode1":"GIFT_502_1"},"dropItem2":{"dropItemId":109311,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_5","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_4"},"dropItem1":{"rewardCode5":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_7","rewardCode4":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_6","dropItemId":109305,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_5","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_4"},"difficulty":75,"placeId":"11094","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER","TIMBER"],"defaultDropItemId":106,"riche":1650,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.486Z"};
    case 'questBattle5093207':return {"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093207,"needItemNum":120,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":108,"bossBgm":"bgm01_battle06","exp":288,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":180,"dropItemId1":109312,"dropItemId2":2431,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"sectionIndex":7,"dropItem2":{"dropItemId":2431,"rewardCode1":"GIFT_243_1"},"dropItem1":{"dropItemId":109312,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_22","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_23"},"difficulty":80,"placeId":"21181","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["LIGHT"],"defaultDropItemId":106,"riche":1800,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.485Z"};
    case 'questBattle5093208':return {"bgm":"bgm01_battle01","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093208,"needItemNum":130,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":117,"bossBgm":"bgm02_boss01","exp":312,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":195,"dropItemId1":109307,"dropItemId2":109303,"dropItemId3":5064,"sectionIndex":8,"dropItem3":{"dropItemId":5064,"rewardCode1":"GIFT_506_1"},"dropItem2":{"dropItemId":109303,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_2"},"dropItem1":{"dropItemId":109307,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_7","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_9","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_8"},"difficulty":80,"placeId":"15062","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER","DARK"],"defaultDropItemId":106,"riche":1950,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.485Z"};
    case 'questBattle5093209':return {"bgm":"bgm01_battle06","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","mission1":"HP_10","missionRewardCode":"ITEM_PRISM_3","questBattleId":5093209,"needItemNum":140,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":126,"bossBgm":"bgm01_battle06","exp":336,"sectionId":509320,"bossFlag":false,"dropItem4":{"dropItemId":2231,"rewardCode1":"GIFT_223_1"},"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":210,"dropItemId1":109308,"dropItemId2":109309,"dropItemId3":109311,"dropItemId4":2231,"sectionIndex":9,"dropItem3":{"dropItemId":109311,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_5","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_4"},"dropItem2":{"dropItemId":109309,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_15","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_17","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_16"},"dropItem1":{"dropItemId":109308,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_9","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_11","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_10"},"difficulty":90,"placeId":"21181","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER","LIGHT","FIRE","TIMBER"],"defaultDropItemId":106,"riche":2100,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.485Z"};
    case 'questBattle50932010':return {"bgm":"bgm01_battle01","questBattleType":"NORMAL","missionMaster2":{"description":"25ターン以内クリア"},"missionMaster3":{"description":"コンティニュー無しでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"missionMaster1":{"description":"合計残HPが10％以上でクリア"},"mission2":"ACTION_25","mission3":"NOT_CONTINUE","title":"1","missionRewardCode":"ITEM_PRISM_3","questBattleId":50932010,"needItemNum":150,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":135,"bossBgm":"bgm02_boss01","exp":360,"sectionId":509320,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":225,"dropItemId1":109309,"dropItemId2":109302,"dropItemId3":5065,"sectionIndex":10,"dropItem3":{"dropItemId":5065,"rewardCode1":"GIFT_506_1"},"dropItem2":{"dropItemId":109302,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_1"},"dropItem1":{"dropItemId":109309,"rewardCode1":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_15","rewardCode3":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_17","rewardCode2":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_16"},"difficulty":90,"mission1":"HP_10","placeId":"15062","automationPossibleAtFirst":true,"waveEnemyAttributeIdList":["WATER","DARK"],"defaultDropItemId":106,"riche":2250,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.483Z"};
    case 'questBattle5093301':return {"bgm":"bgm02_boss01","questBattleType":"NORMAL","missionMaster2":{"description":"1Wave内にクリア"},"missionMaster3":{"description":"5人以下のチームでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"WAVE_1","mission3":"ONLY_MEMBER_COUNT_5","mission1":"CLEAR","missionRewardCode":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_50","questBattleId":5093301,"needItemNum":5,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":5,"bossBgm":"bgm02_boss01","exp":12,"sectionId":509330,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":8,"dropItemId1":5021,"missionMaster1":{"description":"クリア"},"sectionIndex":1,"dropItem1":{"dropItemId":5021,"rewardCode1":"GIFT_502_1"},"difficulty":95,"placeId":"11094","waveEnemyAttributeIdList":["LIGHT"],"defaultDropItemId":106,"riche":75,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.503Z"};
    case 'questBattle5093302':return {"bgm":"bgm01_battle08","questBattleType":"NORMAL","missionMaster2":{"description":"1Wave内にクリア"},"missionMaster3":{"description":"5人以下のチームでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"WAVE_1","mission3":"ONLY_MEMBER_COUNT_5","mission1":"CLEAR","missionRewardCode":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_50","questBattleId":5093302,"needItemNum":5,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":5,"bossBgm":"bgm01_battle08","exp":12,"sectionId":509330,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":8,"dropItemId1":2432,"missionMaster1":{"description":"クリア"},"sectionIndex":2,"dropItem1":{"dropItemId":2432,"rewardCode1":"GIFT_243_1"},"difficulty":95,"placeId":"21181","waveEnemyAttributeIdList":["LIGHT"],"defaultDropItemId":106,"riche":75,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.503Z"};
    case 'questBattle5093303':return {"bgm":"bgm01_battle08","questBattleType":"NORMAL","missionMaster2":{"description":"1Wave内にクリア"},"missionMaster3":{"description":"5人以下のチームでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"WAVE_1","mission3":"ONLY_MEMBER_COUNT_5","mission1":"CLEAR","missionRewardCode":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_50","questBattleId":5093303,"needItemNum":5,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":5,"bossBgm":"bgm01_battle08","exp":12,"sectionId":509330,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":8,"dropItemId1":2132,"missionMaster1":{"description":"クリア"},"sectionIndex":3,"dropItem1":{"dropItemId":2132,"rewardCode1":"GIFT_213_1"},"difficulty":95,"placeId":"21181","waveEnemyAttributeIdList":["FIRE","TIMBER","DARK"],"defaultDropItemId":106,"riche":75,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.503Z"};
    case 'questBattle5093304':return {"bgm":"bgm01_battle08","questBattleType":"NORMAL","missionMaster2":{"description":"1Wave内にクリア"},"missionMaster3":{"description":"5人以下のチームでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"WAVE_1","mission3":"ONLY_MEMBER_COUNT_5","mission1":"CLEAR","missionRewardCode":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_50","questBattleId":5093304,"needItemNum":5,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":5,"bossBgm":"bgm01_battle08","exp":12,"sectionId":509330,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":8,"dropItemId1":2432,"missionMaster1":{"description":"クリア"},"sectionIndex":4,"dropItem1":{"dropItemId":2432,"rewardCode1":"GIFT_243_1"},"difficulty":95,"placeId":"21181","waveEnemyAttributeIdList":["LIGHT","DARK","WATER"],"defaultDropItemId":106,"riche":75,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.503Z"};
    case 'questBattle5093305':return {"bgm":"bgm01_battle08","questBattleType":"NORMAL","missionMaster2":{"description":"1Wave内にクリア"},"missionMaster3":{"description":"5人以下のチームでクリア"},"useItem":{"eventId":1093,"canUse":false,"name":"まどかPからの連絡","sortKey":0,"price":0,"isSellable":false,"itemCode":"EVENT_DAILYTOWER_1093_KEY","treasureChestColor":"ADDED_DROP","shortDescription":"「神フェス」のクエストプレイ用アイテム","unit":"個","description":"「神フェス」のクエストプレイ用アイテム"},"eventId":1093,"mission2":"WAVE_1","mission3":"ONLY_MEMBER_COUNT_5","mission1":"CLEAR","missionRewardCode":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_50","questBattleId":5093305,"needItemNum":5,"parameterMap":{},"firstClearRewardCodes":"ITEM_EVENT_DAILYTOWER_1093_EXCHANGE_1_3","cardExp":5,"bossBgm":"bgm01_battle08","exp":12,"sectionId":509330,"bossFlag":false,"defaultDropItem":{"dropItemId":106,"rewardCode1":"RICHE_300"},"baseBondsPt":8,"dropItemId1":2132,"missionMaster1":{"description":"クリア"},"sectionIndex":5,"dropItem1":{"dropItemId":2132,"rewardCode1":"GIFT_213_1"},"difficulty":95,"placeId":"21181","waveEnemyAttributeIdList":["FIRE","WATER","DARK","LIGHT"],"defaultDropItemId":106,"riche":75,"consumeType":"ITEM","useItemId":"EVENT_DAILYTOWER_1093_KEY","__update__":"2020-04-02T08:04:36.503Z"};
    default:return null;
    }
  }
  function cnDailyHistoryFind(table,id){
    if(!table||id===undefined||id===null||!Object.prototype.hasOwnProperty.call(table,String(id)))return null;
    return table[String(id)];
  }
  function cnReadArchivedMaster(key,row,owner,seen,eventId,extra){
    var type=key==='userSectionList'?'section':key==='userQuestBattleList'?'questBattle':null;
    if(!type||!row)return null;
    var idKey=type+'Id',id=row[idKey],inner=row[type],lookup=extra&&extra[type],m=extra?cnDailyHistoryFind(lookup,id):eventId===1081?cnMaid1081History[type][String(id)]:cnFestival1093Record(type,id);
    var reason=extra?'daily_selection_archived_':eventId===1081?'maid1081_archived_':'festival1093_archived_';
    if(!m){
      if(inner&&(extra?cnDailyHistoryFind(lookup,inner[idKey]):eventId===1081?cnMaid1081History[type][String(inner[idKey])]:cnFestival1093Record(type,inner[idKey])))throw Error(reason+'identity_conflict');
      return null;
    }
    if(extra)eventId=m.eventId;
    if(row.userId!==owner||!owner)throw Error(reason+'owner_mismatch');
    if(id!==m[idKey]||seen[type+id]||row.eventId!==undefined&&row.eventId!==eventId||type==='questBattle'&&row.sectionId!==undefined&&row.sectionId!==m.sectionId)throw Error(reason+'identity_conflict');
    seen[type+id]=true;
    var keys=type==='section'?['sectionId','eventId','parameter','questType','genericIndex']:['questBattleId','eventId','sectionId','sectionIndex'];
    if(extra&&keys.some(function(k){return row[k]!==undefined&&row[k]!==m[k];}))throw Error(reason+'identity_conflict');
    if(inner!==undefined&&(!inner||typeof inner!=='object'||Array.isArray(inner)||keys.some(function(k){return inner[k]!==undefined&&inner[k]!==m[k];})))throw Error(reason+'identity_conflict');
    return m;
  }
  // The rerun merges two original challenge sections. Only when BOTH section
  // rows are absent, an identified win inside the second one proves that the
  // owner had reached it. This decorates the open page, never the save or quest.
  function cnMaid1081DatedBack(row,m,event,when){
    var q=row.questBattle;
    if(!q||q.eventId!==1081||q.sectionId!==508112||q.questBattleId!==m.questBattleId||
       q.sectionIndex!==m.sectionIndex||q.questBattleType!==undefined&&q.questBattleType!==m.questBattleType||
       q.userId!==undefined&&q.userId!==row.userId||row.sectionIndex!==undefined&&row.sectionIndex!==m.sectionIndex||
       row.canPlay!==undefined&&row.canPlay!==true||row.cleared!==true||
       !Number.isSafeInteger(row.clearCount)||row.clearCount<1)return false;
    var first=row.firstClearedAt,last=row.lastClearedAt;
    try{
      contentClock.parse(when);contentClock.parse(first);
      if(last!=null)contentClock.parse(last);
    }catch(invalid){return false;}
    return event.startAt<=first&&first<=when&&when<=event.endAt&&
      (last==null||last>=first&&(row.clearCount>1||last===first));
  }
  // Local 508190 is one 20-battle section. This is a caption pointer only:
  // do not fabricate an archived row or hide the player's eleventh battle.
  function maid1081EarlierCaption(profile,when,event){
    var w=profile.offlineMaid1081TenthClock,clock=profile.contentClock,state=profile.state,uid=state.gameUser.userId;
    if(!uid||!w||w.version!==1||w.user!==uid||w.quest!==50819010||w.event!==1081||
       !clock||clock.version!==1||clock.mode!=='historical')return false;
    var rows=state.userQuestBattleList.filter(function(x){return x.questBattleId===50819010;}),r=rows[0];
    if(rows.length!==1||!r||r.userId!==uid||r.cleared!==true||r.firstClearedAt!==w.wall||
       !Number.isSafeInteger(r.clearCount)||r.clearCount<1||
       r.eventId!=null&&r.eventId!==1081||r.sectionId!=null&&r.sectionId!==508190||
       r.questBattle&&(r.questBattle.questBattleId!==50819010||r.questBattle.eventId!==1081||
                       r.questBattle.sectionId!==508190||r.questBattle.sectionIndex!==10))return false;
    function valid(t){try{return contentClock.format(contentClock.parse(t))===t;}catch(invalid){return false;}}
    var lo=event.startAt,hi=event.endAt;
    if(lo!=='2019/11/22 16:00:00'||hi!=='2019/11/29 14:59:59'||!valid(when)||when<lo||when>hi||
       !valid(w.wall)||!valid(w.at)||!valid(w.start)||!valid(r.lastClearedAt)||!w.receipt||
       w.start<lo||w.start>hi||w.at<w.start||w.wall>r.lastClearedAt||r.clearCount===1&&w.wall!==r.lastClearedAt||
       w.wall>=lo&&w.wall<=hi&&w.wall!==w.at)return false;
    var at=w.at,a=w.replay;
    if(at>hi&&a&&a.user===uid&&a.quest===w.quest&&a.firstWall===w.wall&&a.receipt&&a.receipt!==w.receipt&&
       Number.isSafeInteger(a.count)&&a.count>=2&&a.count<=r.clearCount&&valid(a.wall)&&valid(a.start)&&valid(a.at)&&
       a.wall>=w.wall&&a.wall<=r.lastClearedAt&&(a.count!==r.clearCount||a.wall===r.lastClearedAt)&&
       a.start>=lo&&a.start<=a.at&&a.at<=hi)at=a.at;
    return at>when;
  }
  // Two imported challenge sections share one local page. A future creation
  // cannot date the current header if another record already attests the rear.
  // Only use the owner's own pair, in this edition; never change progression.
  function maid1081BeforeRear(profile,event,when,front,rear){
    var c=profile.contentClock,lo=event.startAt,hi=event.endAt;
    if(!front||!rear||!c||c.version!==1||c.mode!=='historical'||
       lo!=='2019/11/22 16:00:00'||hi!=='2019/11/29 14:59:59')return false;
    function moment(v){
      var m=typeof v==='string'&&/^(\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d)(?:\.(\d{1,9}))?$/.exec(v);
      if(!m)return null;
      try{contentClock.parse(m[1]);}catch(invalid){return null;}
      return m[1]+'.'+((m[2]||'')+'000000000').slice(0,9);
    }
    var now=moment(when),f=moment(front.createdAt),r=moment(rear.createdAt);
    if(!now||!f||!r||f<moment(lo)||f>now||r<=now||r>moment(hi))return false;
    function valid(s){
      var m=cnMaid1081History.section[String(s.sectionId)];
      return s.canPlay===true&&(!s.section||s.section.userId===undefined||s.section.userId===s.userId)&&
        ['parameter','questType','genericIndex'].every(function(k){return s[k]===undefined||s[k]===m[k];});
    }
    if(!valid(front)||!valid(rear)||rear.cleared!==false||rear.clearedAt!=null||
       rear.firstClearedAt!=null||rear.lastClearedAt!=null||rear.clearCount!=null&&rear.clearCount!==0||
       rear.rewardDone!=null&&rear.rewardDone!==false)return false;
    // The earlier section alone must be sufficient. Leave conflicting evidence
    // and all confirmed or undated local tenth/later wins to the existing rules.
    if(front.cleared!==false&&front.cleared!==true)return false;
    if(front.cleared===true){
      var at=moment(front.clearedAt);
      if(!at||at<f||at>now)return false;
    }else if(front.clearedAt!=null||front.clearCount!=null&&front.clearCount!==0||
             front.firstClearedAt!=null||front.lastClearedAt!=null)return false;
    if(profile.offlineMaid1081TenthClock!=null)return false;
    return !(profile.state.userQuestBattleList||[]).some(function(q){
      if(!q)return false;
      var id=q.questBattleId;
      if(id>=5081121&&id<=5081130||q.sectionId===508112||q.questBattle&&q.questBattle.sectionId===508112)return true;
      return id>=50819010&&id<=50819020&&(q.cleared!==false||q.clearCount!==0||
        q.rewardDone!==false||q.firstClearedAt!=null||q.lastClearedAt!=null);
    });
  }
  function cnMaid1081Visible(body,profile,override){
    var state=profile.state;
    var event=body.eventList&&body.eventList[0];if(!event||event.eventId!==1081||event.eventType!=='DAILYTOWER'||!Array.isArray(body.userSectionList))return;
    var uid=state.gameUser.userId,seen={},header=0,hasSection=false,datedBack=false,front,rear;
    ['userSectionList','userQuestBattleList'].forEach(function(key){
      (state[key]||[]).forEach(function(row){var m=cnReadArchivedMaster(key,row,uid,seen,1081);
        // cnReadArchivedMaster has checked the owner, duplicates and original identities.
        if(key==='userSectionList'&&m){
          hasSection=true;
          if(m.sectionId===508111)front=row;
          if(m.sectionId===508112)rear=row;
        }
        if(key==='userQuestBattleList'&&m&&m.sectionId===508112&&cnMaid1081DatedBack(row,m,event,body.cnSelectionTime))datedBack=true;
        if(key==='userSectionList'&&m&&row.canPlay===true&&m.sectionId>header)header=m.sectionId;
      });
    });
    if(!hasSection&&datedBack)header=508112;
    if(header===508112&&!(override&&override.dailyTowerEventId===1081)&&
       maid1081BeforeRear(profile,event,body.cnSelectionTime,front,rear))header=508111;
    // The existing wire field selects an original oneShot. Genuine original
    // history always wins, including against a later local completion.
    if(!hasSection&&!header&&!(override&&override.dailyTowerEventId===1081)&&
       maid1081EarlierCaption(profile,body.cnSelectionTime,event))header=508111;
    body.userSectionList.forEach(function(row){if(row.sectionId!==508190)return;
      delete row.cnMaid1081OriginalHeader;
      if(header&&row.userId===uid&&row.canPlay===true&&row.section&&row.section.eventId===1081&&row.section.sectionId===row.sectionId)row.cnMaid1081OriginalHeader=header;
    });
  }

  // Read-only archived rows, never add these raids to battle.quests or a save.
  function formation1063Master(master,row,c,owner,seen){
    var b=c.firstNanohaNative,id=row[master+'Id'];
    if(!b||b.eventId!==1063||!Number.isSafeInteger(id))return null;
    var q=master==='questBattle'&&b.quests[id]&&b.quests[id].master,
        v=master==='section'?b.sections[id]:q,sec=v&&b.sections[v.sectionId],inner=row[master];
    if(!v||!sec||sec.eventId!==1063||sec.questType!=='SINGLERAID'||v.eventId!==1063||v[master+'Id']!==id)return null;
    if(!owner||row.userId!==owner||seen[master+id]||!inner||inner.eventId!==1063||inner[master+'Id']!==id||
      inner.sectionId!==v.sectionId||row.eventId!=null&&row.eventId!==1063||row.sectionId!=null&&row.sectionId!==v.sectionId||
      (master==='section'&&inner.questType!=null&&inner.questType!==sec.questType))throw Error('invalid_formation_legacy_master');
    seen[master+id]=true;return v;
  }
  // These six sections changed from ten stones to a specific memoria or a ticket.
  // Show only the owner's successful battle receipt, never today's catalogue prize.
  function summerSectionAwardView(body,catalog,battleId,owner){
    var results=body.userQuestBattleResultList,r=results&&results.length===1&&results[0],q=r&&r.questBattle;
    if(!q||!owner||r.userId!==owner||!battleId||r.id!==battleId||r.questBattleStatus!=='SUCCESSFUL'||q.questBattleId!==r.questBattleId)return;
    var sid=q.sectionId,eid=0,pid=0,index=2,cn;
    switch(sid){
      case 513410:eid=1134;pid=1625;index=1;cn='假面学生会参上！';break;
      case 513420:eid=1134;pid=1626;cn='决心的假面';break;
      case 513520:eid=1135;pid=1631;cn='合理而温柔的作战';break;
      case 513720:eid=1137;pid=1641;cn='像我一样，带着自豪感';break;
      case 513498:eid=1134;index=1;break;
      case 513798:eid=1137;index=1;break;
      default:return;
    }
    var n=q.sectionIndex,code=r.clearReward,award=pid?'MAXPIECE_'+pid+'_1':'ITEM_GACHA_TICKET_1',stones='ITEM_PRESENTED_MONEY_10';
    if((code!==award&&code!==stones)||r.battleType!==(pid?'QUEST':'NO_CONTINUE')||q.eventId!==eid||q.questBattleType!==(pid?'NORMAL':'ENDLESS')||
       !Number.isSafeInteger(n)||n<1||n>(pid?10:3)||q.questBattleId!==Number(''+sid+n))return;
    var sections=(body.userSectionList||[]).filter(function(x){return x.sectionId===sid;});
    if(sections.length!==1||sections[0].userId!==owner||sections[0].cleared!==true)return;
    var s=sections[0].section,view;
    if(!s||s.sectionId!==sid||s.eventId!==eid||s.questType!=='DAILYTOWER'||s.genericIndex!==index||
       s.parameter!==(pid?'DAILYTOWERTYPE=NORMAL':'DAILYTOWERTYPE=ENDLESSCHALLENGE')||
       (s.clearRewardCode!==stones&&s.clearRewardCode!==award))return;
    if(code===award&&pid){
      var p=catalog.tables.piece[pid];
      if(!p||p.pieceId!==pid||!p.pieceName||p.rank!=='RANK_4')return;
      view={presentType:'MAXPIECE',genericId:pid,quantity:1,displayName:cn,piece:{pieceId:pid,pieceName:cn,rank:p.rank}};
    }else{
      var key=code===stones?'PRESENTED_MONEY':'GACHA_TICKET',i=catalog.tables.item[key];
      if(!i||i.itemCode!==key||!i.name||!i.treasureChestColor)return;
      view={presentType:'ITEM',itemId:key,quantity:code===stones?10:1,displayName:i.name,item:{itemCode:key,itemType:i.itemType,name:i.name,treasureChestColor:i.treasureChestColor,unit:i.unit}};
    }
    s.clearRewardCode=code;s.clearReward=view;
  }
  // Present only the reward this owner's successful 1057 or 1087 battle actually paid.
  // Do not add this to the live section master: an older paid battle promises ten stones.
  function frontTowerAwardView(body,catalog,battleId,owner){
    summerSectionAwardView(body,catalog,battleId,owner);
    var results=body.userQuestBattleResultList;
    if(!results||results.length!==1)return;
    var r=results[0],code=r.clearReward;
    var chocolate=r.questBattle&&r.questBattle.sectionId===508710,sid=chocolate?508710:505710,eid=chocolate?1087:1057;
    var pid=chocolate?1461:1342,kind=chocolate?'MAXPIECE':'PIECE',prize=kind+'_'+pid+'_1';
    if(code!==prize&&code!=='ITEM_PRESENTED_MONEY_10')return;
    if(!owner||r.userId!==owner||!battleId||r.id!==battleId||r.questBattleStatus!=='SUCCESSFUL'||
       !r.questBattle||r.questBattle.questBattleId!==r.questBattleId||r.questBattle.sectionId!==sid||(chocolate&&r.questBattle.eventId!==eid))return;
    var sections=(body.userSectionList||[]).filter(function(x){return x.sectionId===sid;});
    if(sections.length!==1||sections[0].userId!==owner||sections[0].cleared!==true)return;
    var s=sections[0].section;
    if(!s||s.sectionId!==sid||s.eventId!==eid||s.questType!=='DAILYTOWER'||s.parameter!=='DAILYTOWERTYPE=NORMAL')return;
    var view;
    if(code===prize){
      var p=catalog.tables.piece[pid];
      if(!p||p.pieceId!==pid||!p.pieceName||!p.rank||(chocolate&&p.rank!=='RANK_3'))return;
      var label=chocolate?'盼望的巧克力约会！':p.pieceName;
      view={presentType:kind,genericId:p.pieceId,quantity:1,displayName:label,piece:{pieceId:p.pieceId,pieceName:label,rank:p.rank}};
    }else{
      var i=catalog.tables.item.PRESENTED_MONEY;
      if(!i||i.itemCode!=='PRESENTED_MONEY'||!i.name||!i.treasureChestColor)return;
      view={presentType:'ITEM',itemId:i.itemCode,quantity:10,displayName:i.name,item:{itemCode:i.itemCode,itemType:i.itemType,name:i.name,treasureChestColor:i.treasureChestColor,unit:i.unit}};
    }
    // This section is an already-detached response master; never persist the presentation.
    s.clearRewardCode=code;s.clearReward=view;
  }


  function hydrate(key, value, catalog, archivedOwner, formationRead, homeRow, missionProfile) {
    if(key==='gameUser'){
      value=clone(value);
      // The archived online account flags predate the local name API. Remove
      // only its closed-feature token in the projection, not in saved data.
      if(typeof value.closeFunctions==='string')value.closeFunctions=value.closeFunctions.split(',').filter(function(k){return k!=='CHANGE_NAME';}).join(',');
      [['bgItemId','bgItem','item'],['displayTitleId','displayTitle','title']].forEach(function(spec){
        if(!value[spec[0]]){delete value[spec[1]];return;}
        var definition=catalog.tables[spec[2]]&&catalog.tables[spec[2]][String(value[spec[0]])];
        if(!definition)throw Error('missing_profile_master_'+spec[2]);
        // Resolve display metadata on every read; do not pin obsolete text in
        // an older save after shared localization/master-data updates.
        value[spec[1]]=clone(definition);
      });
    }
    if (key === 'gameUser' && catalog.battle && catalog.battle.economy && catalog.battle.economy.rankTable) {
      // Creation captures omit these derived fields, but GlobalMenuView needs
      // them before the first battle. Hydrate the response, not the saved state.
      var gameUser = clone(value), rank = catalog.battle.economy.rankTable[String(gameUser.level)];
      if (!rank) throw Error('missing_rank_thresholds_' + gameUser.level);
      if (!growth.integer(rank.currentExp) || !growth.integer(rank.nextExp) ||
          rank.currentExp < 0 || rank.nextExp <= rank.currentExp) throw Error('invalid_rank_thresholds');
      if (!growth.integer(gameUser.exp) || gameUser.exp < rank.currentExp || gameUser.exp >= rank.nextExp)
        throw Error('invalid_rank_state');
      gameUser.totalExpForCurrentLevel = rank.currentExp;
      gameUser.totalExpForNextLevel = rank.nextExp;
      return gameUser;
    }
    var master = key==='userDoppelList'&&catalog.tables.doppel?'doppel':MASTERS[key];
    if (!master) return clone(value);
    // Original CharaQuest dereferences each costume section's owned live2d row.
    // Hide inaccessible admitted costume rows in responses, retain saved history.
    if(key==='userSectionList'&&catalog.battle&&catalog.battle.costumeStories){
      var costumeSections=catalog.battle.costumeStories.bySectionId;
      value=value.filter(function(row){return !costumeSections[String(row.sectionId)]||row.canPlay===true;});
    }
    var historySeen={};
    return value.map(function (row) {
      var historical=archivedOwner&&(cnReadArchivedMaster(key,row,archivedOwner,historySeen,1081)||cnReadArchivedMaster(key,row,archivedOwner,historySeen,1093)||(catalog.dailySelectionSaveMasters&&cnReadArchivedMaster(key,row,archivedOwner,historySeen,0,catalog.dailySelectionSaveMasters)));
      var out = clone(row,homeRow), id = master === 'live2d' ? row.charaId + ':' + row.live2dId : row[master+'Id'];
      // Original patrol decks have no formationSheetId and are not battle decks.
      if(key==='userDeckList' && [91,92,93].indexOf(row.deckType)>=0)return out;
      var table = catalog.tables[master], definition = table && table[String(id)];
      if(!definition && catalog.scene0Pages && ['chapter','section','questBattle'].indexOf(master)>=0)
        definition=catalog.scene0Pages.tables[master][String(id)];
      if (!definition && historical) definition=historical;
      if(!definition&&formationRead&&archivedOwner&&(master==='section'||master==='questBattle'))
        definition=formation1063Master(master,row,catalog,archivedOwner,historySeen);
      if (!definition) throw Error('missing_master_' + master + '_' + id);
      if(key==='userQuestBattleList'&&(definition.eventId===1142||definition.eventId===1082||settlement.isRerunStage(definition)||settlement.isChocolatEX1124(definition)||settlement.isFirstTowerStage(definition)||settlement.isKamihama1130(definition)||settlement.isWinter1120(definition)||settlement.isSummer2021Stage(definition)))settlement.view1142(out,row,definition,missionProfile);
      // Catalog definitions are read-only projection metadata; keep row ownership
      // separate without materializing the same master graph for every row.
      out[master] = Object.isFrozen(definition) ? definition : clone(definition);
      // Original CharaQuest renders the prerequisite from these nested masters,
      // not from openConditionSectionId. Restore omitted display data only.
      if(master==='section' && definition.questType==='CHARA' && definition.openConditionSectionId &&
          definition.openConditionSectionId!==999999 && (!definition.openConditionSection || !definition.openConditionChapter)){
        var prerequisite=catalog.tables.section[String(definition.openConditionSectionId)];
        var chapter=prerequisite&&catalog.tables.chapter[String(prerequisite.genericId)];
        if(!prerequisite||!chapter)throw Error('missing_character_story_gate_master');
        out.section=clone(definition);
        out.section.openConditionSection=clone(prerequisite);
        out.section.openConditionChapter=clone(chapter);
      }
      return out;
    });
  }
  function hydrateSpiritPageRows(rows,catalog,cid){
    var selected=[],table=catalog.tables.charaEnhancementCell;
    rows.forEach(function(row){
      // Retain the all-row missing-master guard; only the response is scoped.
      var id=row.charaEnhancementCellId;
      if(!table||!table[String(id)])throw Error('missing_master_charaEnhancementCell_'+id);
      if(row.charaId===cid)selected.push(row);
    });
    return hydrate('userCharaEnhancementCellList',selected,catalog);
  }
  function create(options) {
    var store = options.store, now = options.now || Date.now, currentProfile, titleUpdates=[];
    function save(id,profile,revision,shopReply,composeCommit){
      var catalog=options.catalogs[id],projection=Object.create(null),state=Object.create(null);
      // This synchronous serialization-only view owns every branch modified by
      // remember/compact; all other profile fields retain their original data.
      Object.keys(profile).forEach(function(key){projection[key]=profile[key];});
      Object.keys(profile.state).forEach(function(key){state[key]=profile.state[key];});
      projection.state=state;
      // The anniversary row is a view of a dated receipt. Do not persist a new master ID into old clients' validated mission rows.
      if(catalog.anniv1Earned&&state.userDailyChallengeList)state.userDailyChallengeList=state.userDailyChallengeList.filter(function(r){return r.challengeId!==catalog.anniv1Earned.mirrorId;});
      if(arena.enabled(catalog)&&state.userArenaBattle)state.userArenaBattle=clone(state.userArenaBattle);
      // Earned title rows share the gameplay commit; failed persistence emits no delta.
      var earned=personalization.restoreTitles(projection,catalog,now());
      if(composeCommit && earned.length){
        // The durable acknowledgement is prepared before titles are restored.
        // Retain the rows that triggered the footer, not the projected user,
        // so a retry can hydrate titles under its own current content clock.
        if(!profile.pieceComposeLast||profile.pieceComposeLast.revision!==revision+1||
            !profile.pieceComposeLast.response)throw Error('invalid_piece_title_receipt');
        projection.pieceComposeLast=clone(profile.pieceComposeLast);
        projection.pieceComposeLast.response.userTitleList=clone(earned);
      }
      if(shopReply){
        // LOCAL TAKEOVER: record the first response's title hydration in the
        // very same shop commit. Ordinary purchases with no new title retain
        // their small reply; a retry never charges, grants or commits again.
        if(!profile.shopLast||profile.shopLast.revision!==revision+1)throw Error('invalid_shop_title_receipt');
        projection.shopLast=clone(profile.shopLast);projection.shopLast.titleReplyVersion=1;
        if(earned.length){
          shopReply.userTitleList=hydrate('userTitleList',personalization.titleRows(projection.state,catalog),catalog);
          projection.shopLast.body.userTitleList=clone(shopReply.userTitleList);
        }
      }
      var committed=store.save(id,arena.compact(galleries.remember(projection,catalog,true),catalog,true),revision);
      titleUpdates=titleUpdates.concat(earned);return committed;
    }
    function recoverLegacyArenaPreparation(saved,id,method,path) {
      var boundary=(/^(GET|POST)$/i.test(method)&&/^\/magica\/api\/page\/(TopPage|MyPage)$/.test(path))||
        (/^POST$/i.test(method)&&/^\/magica\/api\/(quest\/start|arena\/start|regularEvent\/groupBattle\/battle\/(start|simulate\/start)|regularEvent\/extermination\/battle\/start)$/.test(path));
      var p=saved.profile,a=p.battleSession,s=p.state,owner=s.gameUser.userId;
      // Old builds could persist arena/start, then fail before native/get.
      // Such reservations never debit BP or publish a native save. New starts
      // carry a marker so ordinary page traffic cannot cancel a live handoff.
      if(!boundary||!a||a.kind!=='ARENA'||a.phase!=='CREATED'||OWN.call(a,'nativeScopeVersion')||
          OWN.call(a,'nativeResponse')||s.gameUser.userQuestBattleResultId||!a.record||!a.arenaRecord||
          a.record.id!==a.id||a.record.userId!==owner||a.record.battleType!=='ARENA'||a.record.questBattleStatus!=='CREATED'||
          a.arenaRecord.userQuestBattleResultId!==a.id||a.arenaRecord.userId!==owner||a.arenaRecord.arenaBattleStatus!=='CREATED')return saved;
      var completed=(p.arenaReceipts||[]).concat(p.battleReceipts||[],s.userQuestBattleResultList||[],s.userArenaBattleResultList||[]);
      if(completed.some(function(r){return r.id===a.id||r.userQuestBattleResultId===a.id;})||
          (p.arenaHistory||[]).concat(p.arenaPracticeHistory||[]).some(function(h){return h.result&&h.result.userQuestBattleResultId===a.id;}))return saved;
      var restored=clone(p);delete restored.battleSession;
      // This is not a result or reward transaction. Preserve every other byte
      // of the profile and let the existing CAS retain it on any write failure.
      store.save(id,restored,saved.revision);return store.load(id);
    }
    function heartRecovery(saved,id,path,params){
      var a=saved.profile.battleSession,isHeart=!!(a&&a.kind==='GROUP_BATTLE_EVENT'),bid=params.userQuestBattleResultId;
      var heartId=typeof bid==='string'&&bid.indexOf('offline-heart-')===0;
      if(!isHeart&&!heartId)return null;
      if(path==='/magica/api/quest/native/recovery/abandon'){
        if(params.confirm!==true||typeof bid!=='string'||!growth.integer(params.recoveryEpoch)||params.recoveryEpoch<1||
           !Object.keys(params).every(function(k){return ['userQuestBattleResultId','confirm','recoveryEpoch','timeStamp'].indexOf(k)>=0;}))return failure('invalid_recovery_abandon_request',400);
        var latest=store.load(id);
        if(latest.revision!==saved.revision||JSON.stringify(latest.profile.battleSession)!==JSON.stringify(a))return failure('stale_profile');
        var abandoned=groupBattle.recoveryAbandon(latest,id,params,now());
        if(abandoned.changed)store.save(id,abandoned.profile,latest.revision);
        return ok(abandoned.body);
      }
      if(path==='/magica/api/quest/native/recovery/check')return ok({resultCode:'success',pendingBattle:groupBattle.recoveryState(saved.profile,id,saved.revision)});
      if(path==='/magica/api/quest/native/recovery/restart'||path==='/magica/api/quest/native/recovery/cancel'){
        var pending=groupBattle.recoveryState(saved.profile,id,saved.revision);
        if(!pending||bid!==pending.userQuestBattleResultId)return failure('offline_recovery_state_mismatch');
        if(params.recoveryEpoch!==pending.recoveryEpoch)return failure('stale_recovery_epoch');
        return failure('offline_group_restart_not_supported');
      }
      if(path==='/magica/api/quest/native/resume/check'){
        var resume=groupBattle.recoveryState(saved.profile,id,saved.revision);
        if(resume&&resume.canResumeNative!==true)return failure('offline_resume_state_mismatch');
      }
      return null;
    }
    // Museum uses the same frozen battle record/native response protocol.
    // NO_CONTINUE forbids defeat revival, not canceling/resuming this encounter.
    function museumRecoveryIdentity(a) {
      return !!(a&&a.museumEventId&&a.quest&&a.record&&a.native&&a.native.scenario&&
        a.quest.regularEventId===a.museumEventId&&a.quest.consumeType==='NONE'&&
        a.quest.questBattleId===a.record.questBattleId&&a.record.deckType===81&&a.usedAp===0&&
        a.native.battleType==='NO_CONTINUE'&&a.native.scenario.questType==='REG_ACC');
    }
    // Paid QUEST and ARENA exits each detach the same two pointers. Copy only
    // the owners we modify; all identity, currency and revision checks stay at the call site.
    function paidExitProfile(profile) {
      var out=Object.create(null);
      Object.keys(profile).forEach(function(k){if(k!=='battleSession')out[k]=profile[k];});
      var state=Object.create(null),user=Object.create(null);
      Object.keys(profile.state).forEach(function(k){state[k]=profile.state[k];});
      Object.keys(state.gameUser).forEach(function(k){if(k!=='userQuestBattleResultId')user[k]=state.gameUser[k];});
      state.gameUser=user;out.state=state;
      return out;
    }
    // A paid event opponent is not a quest and must never be rolled again.
    function paidMissionState(p,slot){
      var a=p.battleSession,owner=p.state.gameUser,q=a.record,e=a.eventRecord,n=a.nativeResponse,
        rows=n&&n.webData&&n.webData.userQuestBattleResultList,r=rows&&rows.length===1&&rows[0];
      if(a.phase!=='LOTTERY'||typeof a.id!=='string'||!new RegExp('^offline-arena-mission-'+slot+'-(0|[1-9][0-9]*)$').test(a.id)||
         owner.userQuestBattleResultId!==a.id||!q||q.id!==a.id||q.userId!==owner.userId||q.battleType!=='ARENA_EVENT'||q.questBattleStatus!=='LOTTERY'||
         !e||e.eventId!==1006||!growth.integer(a.stageId)||a.stageId<1||e.stageId!==a.stageId||e.userId!==owner.userId||e.userQuestBattleResultId!==a.id||
         !r||r.id!==a.id||r.userId!==owner.userId||r.battleType!=='ARENA_EVENT'||n.battleType!=='ARENA_EVENT'||
         (p.arenaMissionReceipts||[]).concat(p.battleReceipts||[],p.battleRecoveryAbandonments||[]).some(function(x){return x.id===a.id;}))return null;
      return a;
    }
    function paidArenaRecovery(saved,id,catalog,path,params){
      // A cold resume fetches the already paid encounter, not a new match or catalogue view.
      if(path==='/magica/api/quest/native/get'){
        var retained=saved.profile.battleSession;
        if(!arena.enabled(catalog)||!retained||retained.kind!=='ARENA'||retained.phase!=='LOTTERY'||retained.id!==params.userQuestBattleResultId)return null;
        var paid=arena.recoveryState(saved.profile,id);
        if(!paid)return failure('offline_recovery_state_mismatch');
        return ok(clone(paid.nativeResponse));
      }
      if(!/^\/magica\/api\/quest\/native\/(resume\/check|recovery\/(check|restart|cancel|abandon))$/.test(path))return null;
      var p=saved.profile,a=p.battleSession,bid=params.userQuestBattleResultId;
      var abandoning=path==='/magica/api/quest/native/recovery/abandon';
      var mission=!!(a&&a.kind==='ARENA_MISSION'&&a.phase==='LOTTERY');
      var prior=(p.battleRecoveryAbandonments||[]).filter(function(r){return r.id===bid&&(r.recoveryKind==='ARENA'||r.recoveryKind==='ARENA_MISSION');});
      if(!mission&&(!a||a.kind!=='ARENA'||a.phase!=='LOTTERY')&&!(abandoning&&prior.length))return null;
      if(abandoning&&(params.confirm!==true||!Object.keys(params).every(function(k){return ['userQuestBattleResultId','confirm','timeStamp'].indexOf(k)>=0;})))
        return failure('invalid_recovery_abandon_request',400);
      if(abandoning&&prior.length){
        if(prior.length!==1||prior[0].userId!==p.state.gameUser.userId||prior[0].status!=='ABANDONED'||
           a&&a.id===bid||p.state.gameUser.userQuestBattleResultId===bid||
           (p.arenaReceipts||[]).concat(p.battleReceipts||[],p.arenaMissionReceipts||[]).some(function(r){return r.id===bid;}))return failure('offline_recovery_state_mismatch');
        return ok({resultCode:'success',abandonedBattle:clone(prior[0])});
      }
      a=mission?paidMissionState(p,id):arena.recoveryState(p,id);
      if(!a)return failure('offline_recovery_state_mismatch');
      if(path==='/magica/api/quest/native/recovery/check')return ok({resultCode:'success',pendingBattle:{
        userQuestBattleResultId:a.id,recoveryKind:a.kind,preparationOnly:false,usedBp:1,
        canResumeNative:true,canRestart:false,canAbandon:true,recoveryEpoch:1}});
      if(bid!==a.id)return failure('offline_recovery_state_mismatch');
      // No checkpoint means retain or explicitly abandon, never reroll/restart.
      if(path==='/magica/api/quest/native/recovery/restart'||path==='/magica/api/quest/native/recovery/cancel')return failure('offline_recovery_state_mismatch');
      if(abandoning){
        var latest=store.load(id);
        if(latest.revision!==saved.revision||JSON.stringify(latest.profile.battleSession)!==JSON.stringify(a))return failure('stale_profile');
        var out=paidExitProfile(latest.profile),receipt={id:a.id,userId:p.state.gameUser.userId,recoveryKind:a.kind,
          status:'ABANDONED',usedBp:1,abandonedAt:new Date(now()).toISOString()};
        delete out.battleSession;delete out.state.gameUser.userQuestBattleResultId;
        out.battleRecoveryAbandonments=(out.battleRecoveryAbandonments||[]).concat([receipt]).slice(-8);
        store.save(id,out,latest.revision);return ok({resultCode:'success',abandonedBattle:clone(receipt)});
      }
      var rows=a.nativeResponse.webData;
      if(params.offlineResumeModels!==true)return ok({resultCode:'success',offlineResumeHydration:true,
        userQuestBattleResultList:clone(rows.userQuestBattleResultList),userArenaBattleResultList:clone(rows.userArenaBattleResultList)});
      var reply=page(p.state,catalog,{value:['user','gameUser','userCardList','userCharaList','userTitleList',
        'userStatusList','userItemList','userQuestBattleList','userSectionList','userChapterList','userArenaBattle']},false);
      reply.body.userQuestBattleResultList=clone(rows.userQuestBattleResultList);
      reply.body.userArenaBattleResultList=clone(rows.userArenaBattleResultList);
      if(mission)reply.body.userEventArenaMissionBattleResultList=clone(rows.userEventArenaMissionBattleResultList);return reply;
    }
    function abandonRecovery(saved,id,catalog,params) {
      // Explicit user abandonment is not a fabricated native defeat or win.
      // Retain the paid cost, all rewards/receipts and every unrelated field.
      if(params.confirm!==true||typeof params.userQuestBattleResultId!=='string'||!params.userQuestBattleResultId||
         !Object.keys(params).every(function(k){return k==='userQuestBattleResultId'||k==='confirm'||k==='timeStamp';}))
        return failure('invalid_recovery_abandon_request',400);
      var p=saved.profile,owner=p.state.gameUser.userId,a=p.battleSession,bid=params.userQuestBattleResultId;
      var history=p.battleRecoveryAbandonments;
      if(history!==undefined&&(!Array.isArray(history)||history.length>8||history.some(function(r){
        return !r||typeof r.id!=='string'||r.userId!==owner||r.status!=='ABANDONED';})))
        return failure('invalid_recovery_abandon_receipts');
      history=history||[];
      var prior=history.filter(function(r){return r.id===bid;});
      if(prior.length>1||(p.battleReceipts||[]).concat(p.state.userQuestBattleResultList||[]).some(function(r){return r.id===bid;}))
        return failure('offline_recovery_state_mismatch');
      if(prior.length){
        if((a&&a.id===bid)||p.state.gameUser.userQuestBattleResultId===bid)return failure('offline_recovery_state_mismatch');
        return ok({resultCode:'success',abandonedBattle:clone(prior[0])});
      }
      var exEntered=enteredExtermination(p,catalog,a);
      if(!a||a.id!==bid||a.phase!=='LOTTERY'||a.kind||(a.museumEventId&&!museumRecoveryIdentity(a))||(a.exterminationEventId&&!exEntered)||
         !a.record||a.record.id!==bid||a.record.userId!==owner||a.record.questBattleStatus!=='LOTTERY'||
         (!exEntered&&['QUEST','NO_CONTINUE'].indexOf(a.record.battleType)<0)||p.state.gameUser.userQuestBattleResultId!==bid||
         !a.nativeResponse||!a.nativeResponse.webData||!a.startResponse||!a.quest)
        return failure('offline_recovery_state_mismatch');
      var request,start,native;
      try{request=JSON.parse(a.request);}catch(ignored){return failure('offline_recovery_state_mismatch');}
      var starts=a.startResponse.userQuestBattleResultList,natives=a.nativeResponse.webData.userQuestBattleResultList;
      if(!request||!Array.isArray(starts)||starts.length!==1||!Array.isArray(natives)||natives.length!==1)
        return failure('offline_recovery_state_mismatch');
      start=starts[0];native=natives[0];
      if(!start||!native||a.intent!==JSON.stringify([request.questBattleId,request.deckType])||
         !growth.integer(a.usedAp)||a.usedAp<0||a.record.usedAp!==a.usedAp||
         a.quest.questBattleId!==request.questBattleId||a.record.questBattleId!==request.questBattleId||a.record.deckType!==request.deckType||
         [start,native].some(function(r){return r.id!==bid||r.userId!==owner||r.questBattleId!==request.questBattleId||r.deckType!==request.deckType;})||
         !start.questBattle||start.questBattle.questBattleId!==request.questBattleId)
        return failure('offline_recovery_state_mismatch');
      var latest=store.load(id);
      if(latest.revision!==saved.revision||JSON.stringify(latest.profile.battleSession)!==JSON.stringify(a))return failure('stale_profile');
      var out=paidExitProfile(latest.profile);
      settlement.close1142(out,a);
      var receipt={id:bid,userId:owner,questBattleId:a.record.questBattleId,
        status:'ABANDONED',usedAp:a.usedAp,abandonedAt:new Date(now()).toISOString()};
      if(exEntered)receipt.recoveryKind='EXTERMINATION_EVENT';
      delete out.battleSession;delete out.state.gameUser.userQuestBattleResultId;
      out.battleRecoveryAbandonments=history.concat([receipt]).slice(-8);
      store.save(id,out,saved.revision);
      return ok({resultCode:'success',abandonedBattle:clone(receipt)});
    }
    // Modern Mirrors can stop after arena/start but before native/get. Keep
    // the frozen opponent/team and require an explicit decision; no BP was paid.
    // A stage and its selected candies are reserved by start, and charged only by
    // the first native/get. Never turn a missing start callback into a loss.
    // A ranking match reserves its opponent and lineup before the first native get.
    // Reopen or cancel that reservation; never manufacture a ranking result.
    function rankingPreparationRecovery(saved,id,catalog,path,params) {
      var pre='/magica/api/quest/native/recovery/',op=path.slice(pre.length);
      if(path.indexOf(pre)!==0||['check','restart','cancel'].indexOf(op)<0)return null;
      var p=saved.profile,a=p.battleSession,bid=params.userQuestBattleResultId;
      if(op==='cancel'&&typeof bid==='string'&&bid===p.canceledRankingPreparationId&&(!a||a.id!==bid))return ok({resultCode:'success'});
      if(!a||(a.kind!=='ORIGINAL_ARENA_RANKING'&&a.kind!=='LOCAL_ARENA_RANKING'))return null;
      if(a.phase!=='CREATED')return op==='cancel'&&a.phase==='LOTTERY'?failure(bid===a.id?'offline_ranking_preparation_already_entered':'offline_recovery_state_mismatch'):null;
      var original=a.kind==='ORIGINAL_ARENA_RANKING',eventId=original?a.eventId:a.localRankingEventId,
        ledger=original?p.originalArenaRanking:p.localArenaRanking,period=ledger&&ledger.periods&&ledger.periods[eventId],match=period&&period.match,
        owner=p.state.gameUser.userId,q=a.record,ar=a.arenaRecord,b=a.startResponse,req,sel,qv,row,
        one=function(ls){return Array.isArray(ls)&&ls.length===1&&ls[0];},bad=function(){return failure('offline_recovery_state_mismatch');};
      try{req=JSON.parse(a.request);}catch(ignored){}
      if(!a.id||!req||settlement.requestKey(req)!==a.request||req.arenaBattleType!=='RANKING'||p.scene0Session||p.state.gameUser.userQuestBattleResultId||OWN.call(a,'nativeResponse')||
         !ledger||ledger.userId!==owner||!period||period.userId!==owner||period.eventId!==eventId||!match||!Array.isArray(match.selections)||
         !q||q.id!==a.id||q.userId!==owner||q.battleType!=='ARENA'||q.questBattleStatus!=='CREATED'||
         !ar||ar.userQuestBattleResultId!==a.id||ar.userId!==owner||ar.arenaBattleStatus!=='CREATED'||ar.arenaBattleType!=='RANKING'||
         ar.opponentUserId!==req.opponentUserId||ar.arenaBattleOpponentTeamType!==req.arenaBattleOpponentTeamType||
         !a.native||a.native.battleType!=='ARENA'||!Array.isArray(a.native.playerList)||!a.native.playerList.length||!Array.isArray(a.native.waveList)||!a.native.waveList.length||
         !b||!(row=one(b.userQuestBattleResultList))||!one(b.userArenaBattleResultList)||settlement.requestKey(ar)!==settlement.requestKey(b.userArenaBattleResultList[0])||
         (period.receipts||[]).concat(p.state.userQuestBattleResultList||[],p.state.userArenaBattleResultList||[]).some(function(x){return x.id===a.id||x.userQuestBattleResultId===a.id;}))return bad();
      qv=clone(row);delete qv.formationSheet;if(settlement.requestKey(qv)!==settlement.requestKey(q))return bad();
      if(original){
        if(!originalRanking.enabled(catalog)||eventId!==1220||a.userId!==owner||!a.event||a.event.eventId!==eventId||!a.master||a.master.eventId!==eventId||
           !a.quota||a.quota.key!==match.quotaKey||!a.templateId||'offline-'+a.templateId!==ar.opponentUserId||b.cnOfflineRanking===true||
           match.selections.filter(function(x){return x===a.templateId;}).length!==1)return bad();
      }else{
        sel=a.arenaSelection;
        if(!localRanking.enabled(catalog)||!catalog.localArenaRanking.periods.some(function(e){return e.eventId===eventId;})||!a.localRankingDay||
           !sel||'offline-'+sel.templateId!==ar.opponentUserId||!q.replayId||q.replayId!==ar.replayId||b.cnOfflineRanking!==true||ar.cnOfflineRanking!==true||
           match.selections.filter(function(x){return x&&x.templateId===sel.templateId&&x.type===sel.type;}).length!==1)return bad();
      }
      if(op==='check')return ok({resultCode:'success',pendingBattle:{userQuestBattleResultId:a.id,recoveryKind:a.kind,preparationOnly:true,usedBp:0,recoveryEpoch:0}});
      if(bid!==a.id||(params.recoveryEpoch!==undefined&&params.recoveryEpoch!==0))return bad();
      if(op==='restart'){var same=clone(b);same.offlineRankingPreparation=a.kind;same.offlineRecoveryStartParams=clone(req);return ok(same);}
      var retained=Object.create(null);Object.keys(p).forEach(function(k){if(k!=='battleSession')retained[k]=p[k];});
      retained.canceledRankingPreparationId=a.id;store.save(id,retained,saved.revision);return ok({resultCode:'success'});
    }
    function eventPreparationRecovery(saved,id,catalog,path,params) {
      return rankingPreparationRecovery(saved,id,catalog,path,params)||missionPreparationRecovery(saved,id,catalog,path,params);
    }
    function missionPreparationRecovery(saved,id,catalog,path,params) {
      var prefix='/magica/api/quest/native/recovery/',op=path.slice(prefix.length);
      if(path.indexOf(prefix)!==0||['check','restart','cancel'].indexOf(op)<0)return null;
      var p=saved.profile,a=p.battleSession,bid=params.userQuestBattleResultId;
      if(op==='cancel'&&typeof bid==='string'&&bid===p.canceledMissionPreparationId&&(!a||a.id!==bid))return ok({resultCode:'success'});
      if(!a||a.kind!=='ARENA_MISSION'||a.phase!=='CREATED')return null;
      var owner=p.state.gameUser.userId,q=a.record,ar=a.arenaRecord,er=a.eventRecord,b=a.startResponse,req,
        st=p.arenaMission1006,match=st&&st.match,one=function(ls){return Array.isArray(ls)&&ls.length===1&&ls[0];};
      try{req=JSON.parse(a.request);}catch(ignored){}
      var qr=b&&one(b.userQuestBattleResultList),ra=b&&one(b.userArenaBattleResultList),re=b&&one(b.userEventArenaMissionBattleResultList);
      if(!arenaMission.enabled(catalog)||p.scene0Session||p.state.gameUser.userQuestBattleResultId||OWN.call(a,'nativeResponse')||
         !a.id||!req||settlement.requestKey(req)!==a.request||!q||!ar||!er||!qr||!ra||!re||!a.buffs||!a.opponent||
         q.id!==a.id||q.userId!==owner||q.battleType!=='ARENA_EVENT'||q.questBattleStatus!=='CREATED'||q.deckType!==22||OWN.call(q,'usedAp')||
         qr.id!==q.id||qr.userId!==owner||qr.replayId!==q.replayId||qr.deckType!==22||qr.battleType!==q.battleType||qr.questBattleStatus!==q.questBattleStatus||
         ar.userQuestBattleResultId!==q.id||ar.replayId!==q.replayId||ar.userId!==owner||ar.arenaBattleType!=='EVENT'||ar.arenaBattleStatus!=='CREATED'||
         ar.opponentUserId!==req.opponentUserId||a.opponent.userId!==req.opponentUserId||!a.stage||a.stage.eventId!==1006||a.stage.stageId!==a.stageId||
         er.userId!==owner||er.userQuestBattleResultId!==a.id||er.eventId!==1006||er.stageId!==a.stageId||Number(req.stageId)!==a.stageId||
         req.hpUpItemNum!==a.buffs.hp||req.attackUpItemNum!==a.buffs.attack||req.defenseUpItemNum!==a.buffs.defence||
         er.usedHpUpItem!==a.buffs.hp||er.usedAttackUpItem!==a.buffs.attack||er.usedDefenseUpItem!==a.buffs.defence||
         settlement.requestKey(ar)!==settlement.requestKey(ra)||settlement.requestKey(er)!==settlement.requestKey(re)||
         !match||st.userId!==owner||st.eventId!==1006||match.stageId!==a.stageId||!Array.isArray(match.selections)||
         match.selections.filter(function(x){return 'offline-am1006-'+x.templateId===ar.opponentUserId;}).length!==1||
         !a.native||a.native.battleType!=='ARENA_EVENT'||!Array.isArray(a.native.playerList)||!a.native.playerList.length||!Array.isArray(a.native.waveList)||!a.native.waveList.length||
         (p.arenaMissionReceipts||[]).concat(p.state.userQuestBattleResultList||[],p.state.userArenaBattleResultList||[]).some(function(r){return r.id===a.id||r.userQuestBattleResultId===a.id;}))
        return failure('offline_recovery_state_mismatch');
      if(op==='check')return ok({resultCode:'success',pendingBattle:{userQuestBattleResultId:a.id,recoveryKind:'ARENA_MISSION',preparationOnly:true,usedBp:0,recoveryEpoch:0}});
      if(bid!==a.id||(params.recoveryEpoch!==undefined&&params.recoveryEpoch!==0))return failure('offline_recovery_state_mismatch');
      if(op==='restart'){
        var same=clone(b);same.offlineArenaMissionPreparation=true;same.offlineRecoveryStartParams=clone(req);return ok(same);
      }
      // This handler runs before page projections. Drop only this reservation,
      // keeping the previous match, stage progress, rewards, inventory and BP.
      var retained=Object.create(null);
      Object.keys(p).forEach(function(k){if(k!=='battleSession')retained[k]=p[k];});
      retained.canceledMissionPreparationId=a.id;store.save(id,retained,saved.revision);return ok({resultCode:'success'});
    }
    function arenaPreparationRecovery(saved,id,catalog,path,params) {
      var p=saved.profile,a=p.battleSession,bid=params.userQuestBattleResultId;
      var cancel=path==='/magica/api/quest/native/recovery/cancel';
      if(cancel&&typeof bid==='string'&&bid===p.canceledArenaPreparationId&&(!a||a.id!==bid))
        return ok({resultCode:'success'});
      if(!a||a.kind!=='ARENA'||a.phase!=='CREATED'||a.nativeScopeVersion!==1)return null;
      var owner=p.state.gameUser.userId,request=null,start=a.startResponse,record=a.record,ar=a.arenaRecord;
      try{request=JSON.parse(a.request);}catch(ignored){}
      var valid=!!(request&&typeof a.id==='string'&&a.id.length&&record&&ar&&start&&
        !OWN.call(a,'nativeResponse')&&!p.state.gameUser.userQuestBattleResultId&&
        record.id===a.id&&record.userId===owner&&record.battleType==='ARENA'&&record.questBattleStatus==='CREATED'&&
        !OWN.call(record,'usedAp')&&ar.userQuestBattleResultId===a.id&&ar.userId===owner&&ar.arenaBattleStatus==='CREATED'&&
        ['FREE_RANK','SIMULATE'].indexOf(ar.arenaBattleType)>=0&&request.arenaBattleType===ar.arenaBattleType&&
        request.opponentUserId===ar.opponentUserId&&request.arenaBattleOpponentTeamType===ar.arenaBattleOpponentTeamType&&
        a.request===settlement.requestKey(request)&&a.arenaSelection&&'offline-'+a.arenaSelection.templateId===ar.opponentUserId&&
        a.native&&a.native.battleType==='ARENA'&&Array.isArray(a.native.playerList)&&a.native.playerList.length&&
        Array.isArray(a.native.waveList)&&a.native.waveList.length&&
        Array.isArray(start.userQuestBattleResultList)&&start.userQuestBattleResultList.length===1&&
        Array.isArray(start.userArenaBattleResultList)&&start.userArenaBattleResultList.length===1&&
        start.userQuestBattleResultList[0].id===a.id&&start.userQuestBattleResultList[0].userId===owner&&
        start.userQuestBattleResultList[0].battleType==='ARENA'&&start.userQuestBattleResultList[0].questBattleStatus==='CREATED'&&
        start.userQuestBattleResultList[0].replayId===record.replayId&&
        settlement.requestKey(start.userArenaBattleResultList[0])===settlement.requestKey(ar)&&
        !(p.arenaReceipts||[]).concat(p.battleReceipts||[],p.state.userQuestBattleResultList||[],p.state.userArenaBattleResultList||[])
          .some(function(r){return r.id===a.id||r.userQuestBattleResultId===a.id;}));
      if(!valid)return failure('offline_recovery_state_mismatch');
      if(path==='/magica/api/quest/native/recovery/check')return ok({resultCode:'success',pendingBattle:{
        userQuestBattleResultId:a.id,recoveryKind:'ARENA',preparationOnly:true,usedBp:0,recoveryEpoch:0}});
      if(bid!==a.id||params.recoveryEpoch!==undefined&&params.recoveryEpoch!==0)return failure('offline_recovery_state_mismatch');
      var latest=store.load(id);
      if(latest.revision!==saved.revision||JSON.stringify(latest.profile.battleSession)!==JSON.stringify(a))return failure('stale_profile');
      if(cancel){
        var out=clone(latest.profile);delete out.battleSession;out.canceledArenaPreparationId=a.id;
        store.save(id,out,latest.revision);return ok({resultCode:'success'});
      }
      // Return the existing start identity, not a new start or a native result.
      var reply=page(p.state,catalog,{value:['user','gameUser','userCardList','userCharaList','userTitleList',
        'userStatusList','userItemList','userQuestBattleList','userSectionList','userChapterList','userArenaBattle']},false);
      reply.body.userQuestBattleResultList=clone(start.userQuestBattleResultList);
      reply.body.userArenaBattleResultList=clone(start.userArenaBattleResultList);
      reply.body.offlineRecoveryStartParams=clone(request);reply.body.offlineArenaPreparation=true;
      return reply;
    }
    // A five-team challenge outlives an individual unpaid battle reservation.
    // Bind the reservation to the owner's selected cycle and its playable cell,
    // not merely to its quest number. Never retire or reset the challenge here.
    function exterminationCell(profile,catalog,a,phase) {
      if(!a||!a.exterminationEventId||a.kind||a.museumEventId||profile.scene0Session||a.phase!==phase||
         a.usedAp!==0||!a.record||a.record.battleType!=='EXTERMINATION_EVENT'||!a.native||
         a.native.battleType!=='EXTERMINATION_EVENT'||!a.native.scenario||a.native.scenario.questType!=='EXTERMINATION'||
         !extermination.enabled(catalog)||!a.quest)return false;
      var e=a.exterminationEventId,idx=a.exterminationIndex,diff=a.exterminationDifficultyId,
        owner=profile.state.gameUser.userId,st=profile.exterminationEvents&&profile.exterminationEvents[String(e)],
        q=catalog.extermination.tables.questBattle[String(a.quest.questBattleId)],events=catalog.extermination.events.filter(function(v){return v.regularEventId===e&&v.regularEventType==='EXTERMINATION';});
      if(!q||events.length!==1||!st||!st.header||!st.cycle||!Number.isInteger(idx)||idx<1||idx>5||
         st.header.userId!==owner||st.cycle.userId!==owner||st.header.inChallenging!==true||
         st.header.regularEventId!==e||st.cycle.regularEventId!==e||st.header.currentDifficultyId!==diff||
         st.cycle.difficultyId!==diff||st.cycle.cleared!==false||st.cycle['battle'+idx+'Status']!=='CANPLAY'||
         a.record.deckType!==70+idx||q.sectionIndex!==idx||q.regularEventId!==e||q.questBattleId!==a.record.questBattleId||
         a.quest.regularEventId!==e||a.quest.sectionId!==q.sectionId||a.quest.sectionIndex!==idx)return false;
      var defs=events[0].regularEventExtermination.difficultyList.filter(function(v){return v.difficultyId===diff&&v.sectionId===q.sectionId;});
      var starts=a.startResponse&&a.startResponse.userQuestBattleResultList,view=starts&&starts.length===1&&starts[0]&&starts[0].questBattle;
      return defs.length===1&&!!view&&view.regularEventId===e&&view.sectionId===q.sectionId&&view.sectionIndex===idx;
    }
    // The engine may have its own save. Offer the existing resume path or an
    // explicit exit of this one encounter, never a second start or a result.
    function enteredExtermination(p,catalog,a) {
      if(!exterminationCell(p,catalog,a,'LOTTERY'))return false;
      var owner=p.state.gameUser,record=a.record,web=a.nativeResponse&&a.nativeResponse.webData,
        q=a.quest.questBattleId,deck=record.deckType,starts=a.startResponse.userQuestBattleResultList,
        natives=web&&web.userQuestBattleResultList,request;
      if(typeof a.id!=='string'||!a.id||owner.userQuestBattleResultId!==a.id||record.usedAp!==0||
         !Array.isArray(natives)||natives.length!==1||a.nativeResponse.battleType!=='EXTERMINATION_EVENT'||
         !a.nativeResponse.scenario||a.nativeResponse.scenario.questType!=='EXTERMINATION'||
         !web.gameUser||web.gameUser.userId!==owner.userId||web.gameUser.userQuestBattleResultId!==a.id||
         (p.battleReceipts||[]).concat(p.state.userQuestBattleResultList||[],p.battleRecoveryAbandonments||[]).some(function(r){return r.id===a.id;}))return false;
      var cycle=p.exterminationEvents[String(a.exterminationEventId)].cycle,all=true;
      for(var i=1;i<=4;i++){var status=cycle['battle'+i+'Status'];if(status!=='CONQUERED'&&status!=='CANPLAY')return false;if(status!=='CONQUERED')all=false;}
      if(cycle.battle5Status!==(all?'CANPLAY':'LOCK'))return false;
      try{request=JSON.parse(a.request);}catch(ignored){return false;}
      function matches(r,status){return !!r&&r.id===a.id&&r.userId===owner.userId&&r.questBattleId===q&&r.deckType===deck&&r.battleType==='EXTERMINATION_EVENT'&&r.questBattleStatus===status;}
      var nativeRow=natives[0];
      return request&&request.questBattleId===q&&request.deckType===deck&&a.intent===JSON.stringify([q,deck])&&
        matches(record,'LOTTERY')&&matches(starts[0],'CREATED')&&matches(nativeRow,'LOTTERY')&&nativeRow.usedAp===0&&
        !!nativeRow.questBattle&&nativeRow.questBattle.questBattleId===q&&nativeRow.questBattle.sectionId===a.quest.sectionId&&
        nativeRow.questBattle.regularEventId===a.exterminationEventId&&nativeRow.questBattle.sectionIndex===a.exterminationIndex;
    }
    function nativeResumeMatches(profile,catalog,active,owner,params) {
      return !(!active||active.phase!=='LOTTERY'||active.id!==params.userQuestBattleResultId||
             owner.userQuestBattleResultId!==active.id||!active.record||active.record.userId!==owner.userId||
             !active.nativeResponse||!active.nativeResponse.webData||
             (profile.battleReceipts||[]).some(function(r){return r.id===active.id;}))&&(!active.exterminationEventId||enteredExtermination(profile,catalog,active));
    }
    function earlyPreparationCancel(profile,method,path,params) {
      // Keep special, paid and overlapping scene/story records on their own routes.
      if(String(method).toUpperCase()!=='POST'||path!=='/magica/api/quest/native/recovery/cancel')return false;
      var bid=params.userQuestBattleResultId,active=profile.battleSession;
      if(typeof bid!=='string'||profile.scene0Session||bid===profile.canceledScene0PreparationId||
         (profile.scene0Receipts||[]).some(function(r){return r.id===bid;}))return false;
      return active?(!active.kind&&!active.museumEventId&&active.phase==='CREATED'):bid===profile.canceledBattlePreparationId;
    }
    function pendingRecovery(saved,id,catalog,path,params,durableCancel,committedRestart) {
      var arenaRecovery=arenaPreparationRecovery(saved,id,catalog,path,params);if(arenaRecovery)return arenaRecovery;
      // Story-only sessions have no native save and are not battleSession.
      // Use the durable tree so explicit cancellation changes only this exact
      // unpaid preparation, not unrelated page projections or read records.
      var sceneId=params.userQuestBattleResultId;
      if(saved.profile.scene0Session||typeof sceneId==='string'&&(sceneId===saved.profile.canceledScene0PreparationId||
          (saved.profile.scene0Receipts||[]).some(function(r){return r.id===sceneId;}))){
        var sceneSaved=store.load(id);
        if(sceneSaved.revision!==saved.revision||JSON.stringify(sceneSaved.profile.scene0Session)!==JSON.stringify(saved.profile.scene0Session))return failure('stale_profile');
        var sceneRecovery=scene0Flow.recovery(sceneSaved,catalog,params,path.slice(path.lastIndexOf('/')+1),
          new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),hydrate);
        if(sceneRecovery){if(sceneRecovery.changed)store.save(id,sceneRecovery.profile,sceneSaved.revision);return ok(sceneRecovery.body);}
      }
      // Called only after the original native check reports no local save.
      // Replay an already paid ordinary encounter; never clear, re-admit,
      // settle, reroll or debit it. Native saves retain their original path.
      // NO_CONTINUE forbids a defeat revive, not recovery of the same encounter.
      var pending=saved.profile.battleSession,pendingOwner=saved.profile.state.gameUser;
      var pendingRequest=null,pendingStart=null,pendingNative=null;
      if(pending&&pending.phase==='LOTTERY'&&!pending.kind&&(!pending.museumEventId||museumRecoveryIdentity(pending))&&!pending.exterminationEventId&&
         pending.record&&(pending.record.battleType==='QUEST'||pending.record.battleType==='NO_CONTINUE')&&pending.record.userId===pendingOwner.userId&&
         pendingOwner.userQuestBattleResultId===pending.id&&pending.nativeResponse&&pending.nativeResponse.webData&&pending.startResponse&&
         !(saved.profile.battleReceipts||[]).some(function(r){return r.id===pending.id;})){
        try{pendingRequest=JSON.parse(pending.request);}catch(ignored){}
        pendingStart=(pending.startResponse.userQuestBattleResultList||[])[0];
        pendingNative=(pending.nativeResponse.webData.userQuestBattleResultList||[])[0];
      }
      var recoverable=!!(pendingRequest&&pendingStart&&pendingNative&&
        pending.intent===JSON.stringify([pendingRequest.questBattleId,pendingRequest.deckType])&&
        pendingStart.id===pending.id&&pendingNative.id===pending.id&&
        pendingStart.questBattleId===pendingRequest.questBattleId&&pendingNative.questBattleId===pendingRequest.questBattleId&&
        pendingStart.deckType===pendingRequest.deckType&&pendingNative.deckType===pendingRequest.deckType&&
        pendingStart.questBattle&&pendingStart.questBattle.questBattleId===pendingRequest.questBattleId);
      // A start response can be lost before native/get. This reservation has
      // frozen inputs but has not paid AP. Offer it explicitly; only the
      // user's cancel action may discard this exact unpaid preparation.
      // Tutorial preparations must return through the original tutorial router:
      // its start-story checkpoints and resultUrl are not ordinary quest routes.
      var tutorialDefinition=pending&&pending.record&&catalog.battle&&catalog.battle.quests&&catalog.battle.quests[pending.record.questBattleId];
      var tutorialProgress=pending&&pending.record?(saved.profile.state.userQuestBattleList||[]).filter(function(q){return q.questBattleId===pending.record.questBattleId;}):[];
      var pendingTutorial=!!(pending&&pending.native&&pending.native.battleType==='TUTORIAL'&&tutorialDefinition&&
        tutorialDefinition.native&&tutorialDefinition.native.battleType==='TUTORIAL'&&Array.isArray(tutorialDefinition.tutorialIds)&&
        tutorialDefinition.tutorialIds.indexOf(saved.profile.state.user.tutorialId)>=0&&tutorialProgress.length===1&&tutorialProgress[0].cleared!==true);
      var prepared=false,exPrepared=exterminationCell(saved.profile,catalog,pending,'CREATED'),preparationType=exPrepared?'EXTERMINATION_EVENT':'QUEST';
      if(pending&&pending.phase==='CREATED'&&!pending.kind&&(!pending.museumEventId||museumRecoveryIdentity(pending))&&(!pending.exterminationEventId||exPrepared)&&
         pending.record&&pending.record.battleType===preparationType&&pending.record.questBattleStatus==='CREATED'&&
         pending.record.id===pending.id&&pending.record.userId===pendingOwner.userId&&
         !pendingOwner.userQuestBattleResultId&&!OWN.call(pending,'nativeResponse')&&
         !OWN.call(pending.record,'usedAp')&&pending.native&&(pending.native.battleType==='QUEST'||pending.native.battleType==='NO_CONTINUE'||pendingTutorial||exPrepared)&&
         Array.isArray(pending.native.playerList)&&pending.native.playerList.length&&
         Array.isArray(pending.native.waveList)&&pending.native.waveList.length&&pending.quest&&pending.startResponse&&
         Array.isArray(pending.startResponse.userQuestBattleResultList)&&pending.startResponse.userQuestBattleResultList.length===1&&
         !(saved.profile.battleReceipts||[]).concat(saved.profile.state.userQuestBattleResultList||[]).some(function(r){return r.id===pending.id;})){
        try{pendingRequest=JSON.parse(pending.request);}catch(ignoredPreparation){}
        pendingStart=pending.startResponse.userQuestBattleResultList[0];
        prepared=!!(pendingRequest&&pendingStart&&typeof pending.id==='string'&&pending.id.length&&
          pending.intent===JSON.stringify([pendingRequest.questBattleId,pendingRequest.deckType])&&
          pendingStart.id===pending.id&&pendingStart.userId===pendingOwner.userId&&pendingStart.battleType===preparationType&&
          pendingStart.questBattleStatus==='CREATED'&&pendingStart.questBattleId===pendingRequest.questBattleId&&
          pendingStart.deckType===pendingRequest.deckType&&pending.record.questBattleId===pendingRequest.questBattleId&&
          pending.record.deckType===pendingRequest.deckType&&pending.quest.questBattleId===pendingRequest.questBattleId&&
          pendingStart.questBattle&&pendingStart.questBattle.questBattleId===pendingRequest.questBattleId);
      }
      if(path==='/magica/api/quest/native/recovery/cancel'){
        // A lost success reply may be retried after a different battle starts.
        // The retained exact-ID receipt never clears that newer reservation.
        if(typeof params.userQuestBattleResultId==='string'&&params.userQuestBattleResultId===saved.profile.canceledBattlePreparationId&&
           (!pending||pending.id!==params.userQuestBattleResultId))return ok({resultCode:'success'});
        if(!prepared||params.userQuestBattleResultId!==pending.id)return failure('offline_recovery_state_mismatch');
        // Page preparation may hydrate other state. Cancel from the durable
        // snapshot, not the projected tree, so unrelated save bytes survive.
        if(durableCancel===true){
          // No page projection has touched this validated request snapshot.
          // Only top-level fields change; the persistent store still rechecks
          // the old bank, revision and exact encoded parts before publication.
          var retained=Object.create(null);
          Object.keys(saved.profile).forEach(function(key){if(key!=='battleSession')retained[key]=saved.profile[key];});
          retained.canceledBattlePreparationId=pending.id;
          store.save(id,retained,saved.revision);return ok({resultCode:'success'});
        }
        var cancelSaved=store.load(id);
        if(cancelSaved.revision!==saved.revision||JSON.stringify(cancelSaved.profile.battleSession)!==JSON.stringify(pending))return failure('stale_profile');
        var canceled=clone(cancelSaved.profile);delete canceled.battleSession;
        canceled.canceledBattlePreparationId=pending.id;
        store.save(id,canceled,saved.revision);return ok({resultCode:'success'});
      }
      if(path==='/magica/api/quest/native/recovery/check'){
        if(pending&&pending.exterminationEventId&&pending.phase==='LOTTERY'){
          if(!enteredExtermination(saved.profile,catalog,pending))return failure('offline_recovery_state_mismatch');
          return ok({resultCode:'success',pendingBattle:{userQuestBattleResultId:pending.id,questBattleId:pending.record.questBattleId,
            recoveryKind:'EXTERMINATION_EVENT',preparationOnly:false,usedAp:0,canResumeNative:true,canRestart:false,canAbandon:true,recoveryEpoch:1}});
        }
        if(prepared){var preparationReply={resultCode:'success',pendingBattle:{userQuestBattleResultId:pending.id,
          questBattleId:pendingRequest.questBattleId,usedAp:pending.usedAp,preparationOnly:true,recoveryEpoch:0}};
          if(pendingTutorial)preparationReply.pendingBattle.tutorialPreparation=true;return ok(preparationReply);}
        if(pending&&pending.phase==='CREATED'&&!pending.kind&&(!pending.museumEventId||museumRecoveryIdentity(pending)))
          return failure('offline_recovery_state_mismatch');
        return ok({resultCode:'success',pendingBattle:recoverable?{
          userQuestBattleResultId:pending.id,questBattleId:pendingRequest.questBattleId,usedAp:pending.usedAp,canAbandon:true,recoveryEpoch:nativeContinue.recoveryEpoch(pending)}:null});
      }
      recoverable=recoverable||prepared;
      if(!recoverable||params.userQuestBattleResultId!==pending.id)return failure('offline_recovery_state_mismatch');
      if(prepared){
        if(params.recoveryEpoch!==undefined&&params.recoveryEpoch!==0)return failure('invalid_recovery_epoch');
      }else{
        // The explicit restart, not check/resume/native-get, starts a new
        // zero-count engine attempt. Preserve the durable source tree, not
        // the read-path's projected/hydrated copies.
        if(!committedRestart)return {paidRestart:{id:id,revision:saved.revision,session:JSON.stringify(pending),epoch:params.recoveryEpoch}};
        if(committedRestart.id!==id||committedRestart.revision!==saved.revision||
           committedRestart.session!==JSON.stringify(pending))return failure('stale_profile');
      }
      var restart=page(saved.profile.state,catalog,{value:[
        'user','gameUser','userCardList','userCharaList','userTitleList',
        'userStatusList','userItemList','userQuestBattleList','userSectionList','userChapterList'
      ]},false);
      restart.body.userQuestBattleResultList=clone(pending.startResponse.userQuestBattleResultList);
      restart.body.offlineRecoveryStartParams=clone(pendingRequest);
      if(prepared&&pendingTutorial)restart.body.offlineTutorialPreparation=true;
      return restart;
    }
    function contentTime(){return contentClock.format(contentClock.time(currentProfile,now()));}
    // Only for the contiguous, append-only story projections on a fresh
    // projectionCopy. Hold live rows, never cleared flags or rewards. Do not
    // carry the lookup into the witch view (which can replace progress lists).
    function storyQuests(state) {
      var list=state.userQuestBattleList;
      if(!Array.isArray(list)||list.length<512||!state.user||state.user.tutorialId!=='TU997')return null;
      var next=0,byId=Object.create(null),empty=[];
      function token(id) {
        if(typeof id==='number'&&id===id)return id;
        if(typeof id==='string')return '$'+id;
        return null;
      }
      function extend() {
        while(next<list.length){
          var row=list[next];
          if(!row||typeof row!=='object'||Array.isArray(row))return false;
          var id=token(row.questBattleId);
          if(id===null)return false;
          next++;
          var hit=byId[id];
          if(!hit)byId[id]=row;
          else if(Array.isArray(hit))hit.push(row);
          else byId[id]=[hit,row];
        }
        return true;
      }
      if(!extend())return null;
      return function(rows,id) {
        var key=token(id);
        if(rows!==list||next>list.length||key===null||!extend())
          return rows.filter(function(row){return row.questBattleId===id;});
        var hit=byId[key];
        return !hit?empty:Array.isArray(hit)?hit:[hit];
      };
    }
    function mainPartTwoProfile(profile,catalog,ownedProjection,findQuest) {
      var tables=catalog.tables,chapter=tables.chapter&&tables.chapter['21'],section=tables.section&&tables.section['102101'];
      if(!catalog.battle||!chapter||!section||profile.state.user.tutorialId!=='TU997')return profile;
      var gate=(profile.state.userChapterList||[]).filter(function(row){return row.chapterId===11;});
      // Original server result row 3320: clearing 1011035 opens chapter 21,
      // section 102101 and its NORMAL/HARD battles. Rank and part-I finale
      // are not entry conditions. Existing progress is never replaced.
      if(gate.length!==1||gate[0].cleared!==true||gate[0].userId!==profile.state.gameUser.userId)return profile;
      if(section.openDate&&contentTime()<section.openDate)return profile;
      if(chapter.partNo!==2||section.genericId!==21||section.questType!=='MAIN')throw Error('invalid_part_two_entry_master');
      var unlock=catalog.battle.sectionRules&&catalog.battle.sectionRules['101103']&&catalog.battle.sectionRules['101103'].unlock;
      if(!unlock||unlock.chapterIds.indexOf(21)<0||unlock.sectionIds.indexOf(102101)<0)throw Error('missing_part_two_entry_rule');
      var questIds=unlock.questBattleIds.filter(function(id){return tables.questBattle[String(id)]&&tables.questBattle[String(id)].sectionId===102101;});
      if(questIds.length!==6)throw Error('invalid_part_two_entry_quests');
      var p=ownedProjection===true?profile:clone(profile),s=p.state,owner=s.gameUser.userId;
      var stamp=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
      [['chapter',[21]],['section',[102101]],['questBattle',questIds]].forEach(function(pair){
        var kind=pair[0],key=kind+'Id',list='user'+kind[0].toUpperCase()+kind.slice(1)+'List';
        if(!Array.isArray(s[list]))throw Error('missing_part_two_progress_list');
        pair[1].forEach(function(id){
          var master=tables[kind][String(id)],rows=findQuest&&kind==='questBattle'?findQuest(s[list],id):s[list].filter(function(row){return row[key]===id;});
          if(!master||(kind==='questBattle'&&(master.sectionId!==102101||['NORMAL','HARD'].indexOf(master.questBattleType)<0)))throw Error('missing_part_two_entry_master');
          if(rows.length>1||(rows[0]&&rows[0].userId!==owner))throw Error('invalid_part_two_progress');
          if(rows.length)return;
          var row={userId:owner,cleared:false,createdAt:stamp};row[key]=id;
          if(kind==='section')row.canPlay=true;
          if(kind==='questBattle'){
            row.clearCount=0;row.maxDamage=0;row.rewardDone=false;
            for(var i=1;i<=3;i++)row['missionStatus'+i]=!master['mission'+i]||master['mission'+i]==='NONE'?'NONE':'NON_CLEAR';
          }
          s[list].push(row);
        });
      });
      return p;
    }
    // Only for many rows with numeric catalog targets. Retain two hits so duplicate
    // and wrong-owner checks run at the original point. Never cache across requests.
    function enhancementTargets(list,ids,key) {
      if(list.length<512||ids.length<4)return null;
      var index=Object.create(null),low=Infinity,high=-Infinity,i,n,r,h;
      for(i=0;i<ids.length;i++){n=ids[i];if(typeof n!=='number'||!isFinite(n))return null;index[n]=[];if(n<low)low=n;if(n>high)high=n;}
      for(i=0;i<list.length;i++){
        r=list[i];if(r==null){if(i in list)return null;continue;}
        n=r[key];if(typeof n!=='number'||n<low||n>high)continue;
        h=index[n];if(h&&h.length<2)h.push(r);
      }
      return index;
    }
    function enhancementProfile(profile,catalog,ownedProjection,findQuest) {
      var rules=catalog.battle && catalog.battle.enhancementQuest;
      if(!rules || profile.state.user.tutorialId!==rules.tutorialId)return profile;
      if(rules.formatVersion!==1 || !Array.isArray(rules.sectionIds) || !Array.isArray(rules.questBattleIds))throw Error('invalid_enhancement_catalog');
      // Read projection does not save or grant clears/items. The first ordinary
      // mutation saves these missing, uncleared catalog entries in its own CAS.
      var p=ownedProjection===true?profile:clone(profile),s=p.state,stamp=s.gameUser.createdAt || new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
      [['section',rules.sectionIds],['questBattle',rules.questBattleIds]].forEach(function(pair){
        var kind=pair[0],key=kind+'Id',list='user'+kind[0].toUpperCase()+kind.slice(1)+'List';
        if(!Array.isArray(s[list]))throw Error('missing_enhancement_progress_list');
        var lookup=findQuest&&kind==='questBattle',index=lookup?null:enhancementTargets(s[list],pair[1],key);
        pair[1].forEach(function(id){
          var master=catalog.tables[kind][String(id)];if(!master)throw Error('missing_enhancement_master');
          var rows=lookup?findQuest(s[list],id):index?index[id]:s[list].filter(function(row){return row[key]===id;});
          if(rows.length>1 || (rows[0]&&rows[0].userId!==s.gameUser.userId))throw Error('invalid_enhancement_progress');
          if(rows.length)return;
          var row={userId:s.gameUser.userId,cleared:false,createdAt:stamp};row[key]=id;
          if(kind==='section')row.canPlay=true;
          else{row.clearCount=0;row.maxDamage=0;row.rewardDone=false;for(var i=1;i<=3;i++)row['missionStatus'+i]=(master['mission'+i]||'NONE')==='NONE'?'NONE':'NON_CLEAR';}
          s[list].push(row);if(index)rows.push(row);
        });
      });
      return p;
    }
    function characterProfile(profile,catalog,ownedProjection,findQuest) {
      var rules=catalog.battle&&catalog.battle.characterStories;
      if(!rules||profile.state.user.tutorialId!=='TU997')return profile;
      if(rules.formatVersion!==1)throw Error('invalid_character_story_catalog');
      var p=ownedProjection===true?profile:projectionCopy(profile),s=p.state,stamp=s.gameUser.createdAt;
      var costumeRules=catalog.battle.costumeStories;
      // Per-request indices retain every duplicate and type; admission errors
      // are still raised at the same matching rule, not hidden by last-write wins.
      function typed(v){return typeof v+':'+String(v);}
      function index(list,key){var out=Object.create(null);list.forEach(function(row){var k=typed(row[key]);(out[k]||(out[k]=[])).push(row);});return out;}
      var characters=index(s.userCharaList,'charaId'),sections=index(s.userSectionList,'sectionId'),quests=findQuest?null:index(s.userQuestBattleList,'questBattleId'),previousSections=Object.create(null);
      // Reuse this owned projection's strict-id buckets for every story gate.
      var storyLookups={userCharaList:characters,userSectionList:sections};
      Object.keys(catalog.tables.section).forEach(function(id){var def=catalog.tables.section[id];if(def.questType==='CHARA'){var key=typed(def.genericId)+'/'+typed(def.genericIndex);(previousSections[key]||(previousSections[key]=[])).push(def);}});
      rules.sections.concat(costumeRules?costumeRules.sections:[]).forEach(function(rule){
        var def=catalog.tables.section[String(rule.sectionId)],owner=battle.characterStoryOwner(catalog,def),owned=!!characters[typed(owner)];
        if(def.questType==='COSTUME')owned=owned&&battle.characterSectionOpen(s,catalog,def,previousSections,storyLookups);
        var sectionKey=typed(rule.sectionId),rows=sections[sectionKey]||[];
        if(rows.length>1)throw Error('duplicate_character_story_section');
        if(rows.length&&rows[0].userId!==s.gameUser.userId)throw Error('foreign_character_story_section');
        if(!owned){if(rows.length)rows[0].canPlay=false;return;}
        if(!rows.length){rows=[{userId:s.gameUser.userId,sectionId:rule.sectionId,cleared:false,createdAt:stamp}];s.userSectionList.push(rows[0]);sections[sectionKey]=rows;}
        rows[0].canPlay=battle.characterSectionOpen(s,catalog,def,previousSections,storyLookups);
        rule.questBattleIds.forEach(function(id){
          var questKey=typed(id),found=findQuest?findQuest(s.userQuestBattleList,id):quests[questKey]||[],q=catalog.tables.questBattle[String(id)];
          if(found.length>1||(found.length&&found[0].userId!==s.gameUser.userId))throw Error('invalid_character_story_progress');
          if(found.length)return;
          var row={userId:s.gameUser.userId,questBattleId:id,cleared:false,rewardDone:false,clearCount:0,maxDamage:0,createdAt:stamp};
          for(var i=1;i<=3;i++)row['missionStatus'+i]=(q['mission'+i]||'NONE')==='NONE'?'NONE':'NON_CLEAR';
          s.userQuestBattleList.push(row);if(quests)quests[questKey]=[row];
        });
      });
      return p;
    }
    // 2017-11 JP originals: story 500701, challenge 500702 (openConditionSectionId=500701).
    // Never feed the presentation overlay to profile projection, join, save, admit or settlement.
    // First JP edition of 君と綴る日記: preloaded September 16, normal master 500031.
    // No native technical ID is inferred for any of its ten Challenge battles.
    // 2018 rerun only. These original quest IDs are not the 2017 numbering,
    // and story 11 follows challenge 10 numerically. Never rewrite the save.
    function tower1036MenuArchive(p,c,when,request){
      var e=eventTower.active(c,when),s=p.state,u=s.gameUser.userId;
      if(!e||e.event.eventId!==1036||e.calendarKey!=='timeline-387'||e.event.eventType!=='TOWER'||
        e.event.startAt!=='2018/09/18 16:00:00'||e.event.endAt!=='2018/09/25 14:59:59'||
        request.eventId!=null&&Number(request.eventId)!==1036||!u||s.user.tutorialId!=='TU997'||
        !e.challenge||e.challenge.enabled!==true||e.challenge.policy!=='guide-tower1036-challenges-v1')return null;
      var original=[[5036011,5036012,5036013,5036014,5036015,5036016,5036017,5036018,5036019,5036020,5036031,5036032,5036033,5036034],
                    [5036021,5036022,5036023,5036024,5036025,5036026,5036027,5036028,5036029,5036030]],
          expect={section:{},questBattle:{}},records={section:{},questBattle:{}},local={},matched=false,conflict=false,
          stars=['missionStatus1','missionStatus2','missionStatus3'];
      function object(v){return v&&typeof v==='object'&&!Array.isArray(v);}
      function agrees(v,m){return object(v)&&Object.keys(m).every(function(k){return v[k]===undefined||v[k]===m[k];});}
      for(var b=0;b<2;b++){
        var sec=503601+b,ls=19010360+b,sm=c.tables.section[ls];
        if(e.sectionIds[b]!==ls||!sm||sm.sectionId!==ls||sm.eventId!==1036||sm.genericIndex!==b+1||sm.questType!=='TOWER')return null;
        expect.section[sec]={sectionId:sec,eventId:1036,genericIndex:b+1,questType:'TOWER'};
        for(var i=0;i<original[b].length;i++){
          var ni=original[b][i],li=(b?1901036000:190103600)+i+1,q=c.tables.questBattle[li];
          if(e.questIds.indexOf(li)<0||!q||q.eventId!==1036||q.sectionId!==ls||q.sectionIndex!==i+1||q.questBattleId!==li||
            !b&&q.endStory!=='503610-'+(i+1))return null;
          expect.questBattle[ni]={questBattleId:ni,eventId:1036,sectionId:sec,sectionIndex:i+1};
          local[li]=ni;
        }
      }
      function take(kind,rows){
        var key=kind+'Id',defs=expect[kind],results=records[kind];
        return rows.filter(function(r){
          if(!object(r))return true;
          var id=r[key],d=defs[id],v=r[kind];
          if(!d){if(object(v)&&defs[v[key]])conflict=true;return true;}
          matched=true;
          if(r.userId!==u)throw Error('tower1036_archived_owner_mismatch');
          if(results[id]||object(v)&&v.userId!==undefined&&v.userId!==u||r.cleared===true&&(r.clearCount===0||r.canPlay===false)||!agrees(r,d)||v!==undefined&&!agrees(v,d)||c.tables[kind][id]&&!agrees(c.tables[kind][id],d)||
            r.canPlay!==undefined&&typeof r.canPlay!=='boolean'||r.cleared!==undefined&&typeof r.cleared!=='boolean'||
            r.clearCount!==undefined&&(typeof r.clearCount!=='number'||!isFinite(r.clearCount)||r.clearCount!==Math.floor(r.clearCount)||r.clearCount<0||r.clearCount>0&&r.cleared===false))conflict=true;
          results[id]=r;return false;
        });
      }
      var state={},ss=take('section',s.userSectionList||[]),qs=take('questBattle',s.userQuestBattleList||[]);
      if(!matched)return null;
      Object.keys(s).forEach(function(k){state[k]=s[k];});state.userSectionList=ss;state.userQuestBattleList=qs;
      // Do not splice two histories: the ordinary selector owns positive local progress.
      if(ss.some(function(r){return (r.sectionId===19010360||r.sectionId===19010361)&&r.cleared===true;})||
        qs.some(function(r){return local[r.questBattleId]&&(r.cleared===true||r.clearCount>0||r.rewardDone===true||stars.some(function(k){return r[k]==='CLEARED';}));}))conflict=true;
      var n=[0,0];
      original.forEach(function(ids,b){
        while(n[b]<ids.length&&records.questBattle[ids[n[b]]]&&records.questBattle[ids[n[b]]].cleared===true)n[b]++;
        var h=records.section[503601+b];
        if(h&&(h.canPlay===false&&(n[b]>0||h.cleared===true)||h.cleared===false&&n[b]===ids.length||
          h.cleared===true&&ids.some(function(id){return records.questBattle[id]&&records.questBattle[id].cleared===false;})))conflict=true;
      });
      // Replay this edition's owned native records as of the selected second.
      // A first victory can be known while a later replay's star grades are not.
      var levels={},head=records.section[503601],ch=records.section[503602];
      function day(t){try{contentClock.parse(t);return typeof t==='string'&&t>=e.event.startAt;}catch(invalid){return false;}}
      function headerAt(r){if(!r||r.cleared!==true||r.clearedAt==null)return 0;return day(r.clearedAt)&&r.clearedAt<=when?1:-1;}
      function level(r){
        var f=r.firstClearedAt,l=r.lastClearedAt;
        if(f==null&&l==null)return 2; // keep the original undated archive policy
        if(f!=null&&(!day(f)||f>when)||l!=null&&!day(l)||f!=null&&l!=null&&(f>l||f!==l&&r.clearCount===1))return 0;
        if(l==null)return r.clearCount===1?2:1;
        return l<=when?2:f==null?0:1;
      }
      var datedGap=false;
      original.forEach(function(ids,b){
        var h=headerAt(b?ch:head),nRaw=n[b];n[b]=0;
        ids.forEach(function(id,i){
          var r=records.questBattle[id];if(!r||r.cleared!==true)return;
          var weight=level(r);
          if(!b&&!weight)datedGap=true;
          if(i>=nRaw||i!==n[b]||!weight)return;
          if(i===ids.length-1&&h<0)return;
          levels[id]=weight;n[b]++;
        });
      });
      var open=headerAt(head)>=0&&!datedGap&&(n[0]===14||!!head&&head.cleared===true);
      if(ch&&ch.canPlay===false&&open)conflict=true;
      return {state:state,render:function(body,allS,allQ){
        if(conflict||!open&&!n[0])return body;
        var live={};body.userQuestBattleList.forEach(function(r){live[r.questBattleId]=true;});
        if(open&&!body.userSectionList.some(function(r){return r.sectionId===19010361;})){
          var headers=allS.filter(function(r){return r.userId===u&&r.sectionId===19010361&&r.section.eventId===1036&&r.section.genericIndex===2;});
          if(headers.length!==1)return body;headers[0].canPlay=true;body.userSectionList=body.userSectionList.concat(headers);
        }
        body.userQuestBattleList=allQ.filter(function(r){
          var q=r.questBattle,b=q&&q.sectionId===19010361?1:0;
          return q&&r.userId===u&&q.eventId===1036&&local[r.questBattleId]&&
            (live[r.questBattleId]||(!b||open)&&q.sectionIndex<=Math.min(original[b].length,n[b]+1));
        });
        body.userQuestBattleList.forEach(function(r){
          var q=r.questBattle,b=q.sectionId===19010361?1:0,from=records.questBattle[local[r.questBattleId]];
          if(from&&from.cleared===true&&q.sectionIndex<=n[b]){r.cleared=true;stars.forEach(function(k){if(levels[local[r.questBattleId]]===1)delete r[k];else if(from[k]==='CLEARED'||from[k]==='NON_CLEAR')r[k]=from[k];});}
          if(from&&from.cleared===true&&q.sectionIndex<=n[b]&&(from.firstClearedAt!=null||from.lastClearedAt!=null)){
            if(levels[local[r.questBattleId]]===2&&from.clearCount>0)r.clearCount=from.clearCount;else delete r.clearCount;
          }
          if(!live[r.questBattleId])r.cnTower1036ArchiveOnly=true;
        });return body;
      }};
    }
    // 1035 already reads its original 15 story IDs. Only the 10 challenge IDs
    // are historical aliases: keep the existing story gate and playable tracks.
    function tower1035ChallengeArchive(p,c,when,request){
      var e=eventTower.active(c,when),s=p.state,u=s.gameUser.userId;
      if(!e||e.event.eventId!==1035||e.event.eventType!=='TOWER'||e.calendarKey!=='timeline-386'||
        e.event.startAt!=='2018/09/10 15:10:00'||e.event.endAt!=='2018/09/18 14:59:59'||when<'2018/09/10 16:00:00'||
        request.eventId!=null&&Number(request.eventId)!==1035||!u||s.user.tutorialId!=='TU997'||!e.challenge||
        e.challenge.enabled!==true||e.challenge.policy!=='tower1035-challenge-c1-local-id-v1'||
        e.sectionIds[0]!==503501||e.challenge.sectionId!==19010350)return null;
      var story=[5035011,5035012,5035013,5035014,5035015,5035016,5035017,5035018,5035019,5035020,5035031,5035032,5035033,5035034,5035035],
          challenges=[5035021,5035022,5035023,5035024,5035025,5035026,5035027,5035028,5035029,5035030],
          stars=['missionStatus1','missionStatus2','missionStatus3'],own={},local={},normal={},heads={},found=false,bad=false;
      function obj(v){return v&&typeof v==='object'&&!Array.isArray(v);}
      function match(v,m){return obj(v)&&Object.keys(m).every(function(k){return v[k]===undefined||v[k]===m[k];});}
      function check(r,kind,m,key,map){
        if(r.userId!==u)throw Error('tower1035_archived_owner_mismatch');
        var v=r[kind],master=c.tables[kind][key];
        if(map[key]||v&&v.userId!==undefined&&v.userId!==u||!match(r,m)||v!==undefined&&!match(v,m)||master&&!match(master,m)||
          r.cleared!==undefined&&typeof r.cleared!=='boolean'||r.canPlay!==undefined&&typeof r.canPlay!=='boolean'||
          r.clearCount!==undefined&&(typeof r.clearCount!=='number'||!isFinite(r.clearCount)||Math.floor(r.clearCount)!==r.clearCount||r.clearCount<0||r.clearCount>0&&r.cleared===false))bad=true;
        map[key]=r;
      }
      function qm(id,section,index){return {eventId:1035,questBattleId:id,sectionId:section,sectionIndex:index};}
      var gates=e.sectionPrerequisites&&e.sectionPrerequisites['19010350'];
      if(!gates||gates.length!==story.length||story.some(function(id,i){var q=c.tables.questBattle[id];return gates[i]!==id||!q||q.eventId!==1035||q.sectionId!==503501||q.sectionIndex!==i+1||q.questBattleId!==id;})||
         challenges.some(function(id,i){var li=1901035001+i,q=c.tables.questBattle[li];return e.challenge.questBattleIds[i]!==li||!q||q.eventId!==1035||q.sectionId!==19010350||q.sectionIndex!==i+1||q.questBattleId!==li;}))return null;
      var ss=s.userSectionList.filter(function(r){
        var id=r.sectionId,v=r.section;if(id!==503501&&id!==503502){if(v&&(v.sectionId===503501||v.sectionId===503502))bad=true;return true;}
        check(r,'section',{eventId:1035,sectionId:id,questType:'TOWER',genericIndex:id===503501?1:2},id,heads);
        if(id===503501)return true;found=true;return false;
      }),qs=s.userQuestBattleList.filter(function(r){
        var id=r.questBattleId,i=challenges.indexOf(id),j=story.indexOf(id),v=r.questBattle;
        if(i>=0){found=true;check(r,'questBattle',qm(id,503502,i+1),id,own);return false;}
        if(j>=0)check(r,'questBattle',qm(id,503501,j+1),id,normal);
        else if(v&&(story.indexOf(v.questBattleId)>=0||challenges.indexOf(v.questBattleId)>=0))bad=true;
        if(id>=1901035001&&id<=1901035010)check(r,'questBattle',qm(id,19010350,id-1901035000),id,local);return true;
      });
      if(!found)return null;
      var state={};Object.keys(s).forEach(function(k){state[k]=s[k];});state.userSectionList=ss;state.userQuestBattleList=qs;
      var n=0;while(n<10&&own[challenges[n]]&&own[challenges[n]].cleared===true)n++;
      var sh=heads[503501],ch=heads[503502];
      // A complete native story section AND its 15 owned clear flags are the
      // narrow recovery witness. A generated false header or a partial story
      // alone never opens or extends a challenge tab.
      if(!sh||sh.cleared!==true||sh.canPlay===false||!story.every(function(id){return normal[id]&&normal[id].cleared===true;})||
         ch&&(ch.canPlay===false||ch.cleared===false&&n===10||ch.cleared===true&&challenges.some(function(id){return own[id]&&own[id].cleared===false;}))||
         ss.some(function(r){return r.sectionId===19010350&&r.cleared===true;})||
         Object.keys(local).some(function(id){var r=local[id];return r.cleared===true||r.clearCount>0||r.rewardDone===true||stars.some(function(k){return r[k]==='CLEARED';});}))bad=true;
      var rawN=n,levels={};n=0;
      for(var ci=0;ci<rawN;ci++){
        var row=own[challenges[ci]],level=eventTower.ren1035ArchiveLevel(row,e,when,true);
        if(!level||ci===9&&eventTower.ren1035HeaderLater(ch,e,when,true))break;
        levels[ci]=level;n++;
      }
      return {state:state,render:function(body,allS,allQ){
        if(bad||!n||!body.userSectionList.some(function(r){return r.userId===u&&r.sectionId===19010350&&r.canPlay===true;})||
          !body.userQuestBattleList.some(function(r){return r.userId===u&&r.questBattleId===1901035001;}))return body;
        var live={};body.userQuestBattleList.forEach(function(r){live[r.questBattleId]=r;});
        body.userQuestBattleList=allQ.filter(function(r){var q=r.questBattle;return live[r.questBattleId]||
          r.userId===u&&q&&q.eventId===1035&&q.sectionId===19010350&&q.sectionIndex>=1&&q.sectionIndex<=Math.min(10,n+1);}).map(function(r){return live[r.questBattleId]||r;});
        body.userQuestBattleList.forEach(function(r){
          var q=r.questBattle;if(q.sectionId!==19010350)return;var i=q.sectionIndex-1,from=own[challenges[i]];
          if(i<n&&from){r.cleared=true;stars.forEach(function(k){if(levels[i]===1)delete r[k];else if(from[k]==='CLEARED'||from[k]==='NON_CLEAR')r[k]=from[k];});
            if(from.firstClearedAt!=null||from.lastClearedAt!=null){if(levels[i]===2&&from.clearCount>0)r.clearCount=from.clearCount;else delete r.clearCount;}}
          if(!live[r.questBattleId])r.cnTower1035ArchiveOnly=true;
        });return body;
      }};
    }
    function tower1003MenuArchive(p,c,when,request){
      var e=eventTower.active(c,when),s=p.state,uid=s.gameUser.userId;
      if(!e||e.event.eventId!==1003||e.calendarKey!=='timeline-353'||e.event.eventType!=='TOWER'||
         e.event.startAt!=='2017/09/19 16:00:00'||e.event.endAt!=='2017/09/29 14:59:59'||
         (request.eventId!=null&&Number(request.eventId)!==1003)||s.user.tutorialId!=='TU997'||!uid||
         !e.challenge||e.challenge.enabled!==true||e.challenge.policy!=='guide-tower1003-challenges-v1')return null;
      var ids=[5000311,5000312,5000313,5000314,5000315,5000316,5000317,5000318,5000319,50003110],own={},head=null,found=false,bad=false;
      function agrees(row,keys){return row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(keys).every(function(k){return row[k]===undefined||row[k]===keys[k];});}
      function inspect(row,kind,keys){
        if(row.userId!==uid)throw Error('tower1003_archived_owner_mismatch');
        var id=keys[kind+'Id'],master=c.tables[kind][id],inner=row[kind];
        if(!agrees(row,keys)||(inner!==undefined&&(!agrees(inner,keys)||inner.userId!==undefined&&inner.userId!==uid))||(master&&!agrees(master,keys))||
           (row.cleared!==undefined&&typeof row.cleared!=='boolean')||
           (row.clearCount!==undefined&&(typeof row.clearCount!=='number'||!isFinite(row.clearCount)||row.clearCount<0||row.clearCount!==Math.floor(row.clearCount)||row.clearCount>0&&row.cleared===false)))bad=true;
      }
      var ns=(s.userSectionList||[]).filter(function(r){if(r.sectionId!==500031){if(r.section&&r.section.sectionId===500031)bad=true;return true;}found=true;
        inspect(r,'section',{sectionId:500031,eventId:1003,genericIndex:1,questType:'TOWER'});if(head)bad=true;head=r;return false;});
      var nq=(s.userQuestBattleList||[]).filter(function(r){var i=ids.indexOf(r.questBattleId);if(i<0){if(r.questBattle&&ids.indexOf(r.questBattle.questBattleId)>=0)bad=true;return true;}found=true;
        inspect(r,'questBattle',{questBattleId:ids[i],eventId:1003,sectionId:500031,sectionIndex:i+1});if(own[i+1])bad=true;own[i+1]=r;return false;});
      if(!found)return null;
      var view={},localC={},n=0,ch=0,j=0;
      Object.keys(s).forEach(function(k){view[k]=s[k];});view.userSectionList=ns;view.userQuestBattleList=nq;
      for(j=1;j<=10;j++){
        var normal=c.tables.questBattle[190100300+j],challenge=c.tables.questBattle[1901003000+j];
        if(!normal||normal.questBattleId!==190100300+j||normal.sectionId!==19010030||normal.sectionIndex!==j||normal.eventId!==1003||
           !challenge||challenge.questBattleId!==1901003000+j||challenge.sectionId!==19010031||challenge.sectionIndex!==j||challenge.eventId!==1003)bad=true;
      }
      function nonzero(r){return r.cleared===true||r.clearCount>0||r.rewardDone===true||[r.missionStatus1,r.missionStatus2,r.missionStatus3].indexOf('CLEARED')>=0;}
      nq.forEach(function(r){
        var i=r.questBattleId-1901003000;
        if(r.questBattleId>190100300&&r.questBattleId<=190100310&&nonzero(r))bad=true; // prefer local normal progress wholesale
        if(i>=1&&i<=10&&Math.floor(i)===i){if(localC[i])bad=true;inspect(r,'questBattle',{questBattleId:1901003000+i,eventId:1003,sectionId:19010031,sectionIndex:i});localC[i]=r;}
      });
      if(ns.some(function(r){return r.sectionId===19010030&&r.cleared===true;}))bad=true;
      // Original 2017 normal-quest rows use the event's civil clock. Game-created
      // compatibility rows use a separate account clock; never date-filter them here.
      function editionTime(t){
        try{contentClock.parse(t);}catch(invalidTime){return false;}
        return t>=e.event.startAt&&t<=e.event.endAt;
      }
      // 0: no clear established yet, 1: clear known but stars of a later replay
      // not established, 2: the retained mission flags belong to this point in time.
      function evidence(r){
        if(r.cleared!==true)return 0;
        var f=r.firstClearedAt,l=r.lastClearedAt;
        if(f==null&&l==null)return 2;
        if(l!=null){try{contentClock.parse(l);}catch(invalidReplay){return 0;}}
        if(f!=null&&(!editionTime(f)||f>when)||l!=null&&l<e.event.startAt||
           f!=null&&l!=null&&(f>l||f!==l&&r.clearCount===1))return 0;
        if(l!=null&&l>when)return f!=null?1:0;
        return l!=null||r.clearCount===1?2:1;
      }
      var levels={},headEvidence=head&&head.cleared===true&&
        (head.clearedAt==null||editionTime(head.clearedAt)&&head.clearedAt<=when);
      var futureOrInvalidHeader=head&&head.cleared===true&&!headEvidence;
      Object.keys(own).forEach(function(i){levels[i]=evidence(own[i]);});
      while(n<10&&levels[n+1]>0)n++;
      while(ch<10&&localC[ch+1]&&localC[ch+1].cleared===true)ch++;
      if(head&&(head.canPlay===false&&(n>0||head.cleared===true)||head.cleared===false&&n===10||
        head.cleared===true&&Object.keys(own).some(function(i){return own[i].cleared===false;})))bad=true;
      // An undated completion header cannot overrule a dated, not-yet-cleared
      // prerequisite. Nor can undated rows overrule an explicitly later header.
      var open=!futureOrInvalidHeader&&(n===10||!!headEvidence&&!Object.keys(own).some(function(i){
        return own[i].cleared===true&&!levels[i];
      }));
      return {state:view,render:function(body,allS,allQ){
        if(bad||!open&&!n)return body;
        var live={};body.userQuestBattleList.forEach(function(r){live[r.questBattleId]=true;});
        if(open&&!body.userSectionList.some(function(r){return r.sectionId===19010031;})){
          var hdr=allS.filter(function(r){return r.userId===uid&&r.sectionId===19010031&&r.section.eventId===1003&&r.section.genericIndex===2;});
          if(hdr.length!==1)return body;hdr[0].canPlay=true;body.userSectionList=body.userSectionList.concat(hdr);
        }
        body.userQuestBattleList=allQ.filter(function(r){var q=r.questBattle;
          if(!q||r.userId!==uid||q.eventId!==1003)return false;
          if(live[r.questBattleId])return true;
          return q.sectionId===19010030&&q.sectionIndex<=Math.min(n+1,10)||open&&q.sectionId===19010031&&q.sectionIndex<=Math.min(ch+1,10);
        });
        body.userQuestBattleList.forEach(function(r){var q=r.questBattle,i=q.sectionIndex;
          if(q.sectionId===19010030&&i<=n){r.cleared=true;['missionStatus1','missionStatus2','missionStatus3'].forEach(function(k){
            if(levels[i]===1)delete r[k];
            else if(own[i][k]==='CLEARED'||own[i][k]==='NON_CLEAR')r[k]=own[i][k];});
            if(levels[i]===1)delete r.clearCount;else if(own[i].firstClearedAt!=null||own[i].lastClearedAt!=null){if(own[i].clearCount>0)r.clearCount=own[i].clearCount;else delete r.clearCount;}}
          if(!live[r.questBattleId])r.cnTower1003ArchiveOnly=true;
        });
        return body;
      }};
    }
    function tower1007MenuArchive(p,c,when,request){
      var e=eventTower.active(c,when),s=p.state,uid=s.gameUser.userId;
      if(!e||e.event.eventId!==1007||e.calendarKey!=='timeline-358'||e.event.eventType!=='TOWER'||
        e.event.startAt!=='2017/11/10 16:00:00'||e.event.endAt!=='2017/11/20 14:59:59'||
        request.eventId!=null&&Number(request.eventId)!==1007||s.user.tutorialId!=='TU997'||!uid||
        !e.challenge||e.challenge.enabled!==true||e.challenge.policy!=='guide-tower1007-challenge-first5-v1')return null;
      var saved={section:{},questBattle:{}},nativeIds={section:{},questBattle:{}},compatIds={},
        ownedState={},found=false,bad=false,header,fields=['cleared','missionStatus1','missionStatus2','missionStatus3'];
      for(var b=1;b<=2;b++){
        var sec=500700+b,localSec=19010069+b,sm=c.tables.section[localSec];
        if(!sm||sm.eventId!==1007||sm.questType!=='TOWER'||sm.genericIndex!==b||sm.sectionId!==localSec||e.sectionIds.indexOf(localSec)<0)return null;
        nativeIds.section[sec]={sectionId:sec,eventId:1007,questType:'TOWER',genericIndex:b};
        for(var j=1;j<=10;j++){
          var nid=Number(String(sec)+String(j)),lid=(b===1?190100700:1901007000)+j,q=c.tables.questBattle[lid];
          if(!q||q.questBattleId!==lid||q.sectionId!==localSec||q.eventId!==1007||q.sectionIndex!==j||e.questIds.indexOf(lid)<0)return null;
          nativeIds.questBattle[nid]={questBattleId:nid,eventId:1007,sectionId:sec,sectionIndex:j};compatIds[lid]=nid;
        }
      }
      function agrees(x,m){return x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(m).every(function(k){return x[k]===undefined||x[k]===m[k];});}
      function subset(type,key){
        var rows=s[key]||[],next=rows.filter(function(r){
          if(!r)return true;
          var idKey=type+'Id',id=r[idKey],inner=r[type],m=nativeIds[type][id],other=inner&&nativeIds[type][inner[idKey]];
          if(!m&&!other)return true;
          // A conflicting other identity is not one of the proven leaves to remove.
          if(!m)return true;
          if(r.userId!==uid)throw Error('tower1007_archived_owner_mismatch');
          found=true; if(saved[type][id]||!agrees(r,m)||(inner!==undefined&&(!agrees(inner,m)||inner.userId!==undefined&&inner.userId!==uid))||
            (c.tables[type][id]&&!agrees(c.tables[type][id],m))||
            (r.cleared!==undefined&&typeof r.cleared!=='boolean')||
            (r.clearCount!==undefined&&(!isFinite(r.clearCount)||typeof r.clearCount!=='number'||Math.floor(r.clearCount)!==r.clearCount||r.clearCount<0||r.clearCount>0&&r.cleared===false)))bad=true;
          saved[type][id]=r;return false;
        });
        return next;
      }
      var sections=subset('section','userSectionList'),battles=subset('questBattle','userQuestBattleList');
      if(!found)return null;
      Object.keys(s).forEach(function(k){ownedState[k]=s[k];});ownedState.userSectionList=sections;ownedState.userQuestBattleList=battles;
      // Positive *local* history keeps its existing selector; never combine different tracks to open a boss.
      if(battles.some(function(r){return r&&compatIds[r.questBattleId]&&(r.cleared===true||r.clearCount>0||r.rewardDone===true||fields.slice(1).some(function(k){return r[k]==='CLEARED';}));})||
         sections.some(function(r){return r&&(r.sectionId===19010070||r.sectionId===19010071)&&r.cleared===true;}))bad=true;
      var n=0,ch=0;
      function prefix(base){var run=0;for(var i=1;i<=10;i++){var a=saved.questBattle[Number(String(base)+i)];if(!a||a.cleared!==true)break;run=i;}return run;}
      n=prefix(500701);ch=prefix(500702);header=saved.section[500701];
      // Explicit section clear attests the prerequisite, not ten separate stars or ten clear counts.
      if(header&&header.cleared===true&&Object.keys(saved.questBattle).some(function(k){var x=saved.questBattle[k];return nativeIds.questBattle[k].sectionId===500701&&x.cleared===false;})||
         header&&header.cleared===false&&n===10)bad=true;
      var unlocked=n===10||!!header&&header.cleared===true,challengeHeader=saved.section[500702];
      if(header&&header.canPlay===false&&(n>0||header.cleared===true)||
         challengeHeader&&(challengeHeader.canPlay===false&&unlocked||challengeHeader.cleared===false&&ch===10))bad=true;
      // A positive contiguous native challenge prefix witnesses historical access, not story
      // stars, a new attempt, or the next challenge. Never borrow a conflicting row.
      var sparse=!bad&&!unlocked&&ch>0&&
        (!header||(header.cleared!==false&&header.canPlay!==false))&&
        (!challengeHeader||challengeHeader.canPlay!==false)&&
        !Object.keys(saved.questBattle).some(function(k){
          var r=saved.questBattle[k],m=nativeIds.questBattle[k];
          return m.sectionId===500701&&(r.cleared===false||r.canPlay===false)||
            r.cleared===true&&(r.clearCount===0||r.canPlay===false)||
            m.sectionId===500702&&challengeHeader&&challengeHeader.cleared===true&&r.cleared===false;
        })&&
        ![['userSectionList','section'],['userQuestBattleList','questBattle']].some(function(pair){
          var type=pair[1],id=type+'Id';
          return (s[pair[0]]||[]).some(function(r){var inner=r&&r[type];return inner&&
            (nativeIds[type][r[id]]||nativeIds[type][inner[id]])&&
            (inner[id]!==undefined&&inner[id]!==r[id]||inner.userId!==undefined&&inner.userId!==uid);});
        });
      // Dated evidence is evaluated against this edition's content clock, not
      // the device clock. Old archives may have no times at all. A first clear
      // can prove a row without proving the later replay's stars or total.
      function sparseEvidence(row){
        var first=row.firstClearedAt,last=row.lastClearedAt,from=e.event.startAt;
        if(first==null&&last==null)return 2;
        try{
          if(first!=null)contentClock.parse(first);
          if(last!=null)contentClock.parse(last);
        }catch(invalidTime){return 0;}
        if(first!=null&&(first<from||first>when)||last!=null&&last<from||
           first!=null&&last!=null&&(first>last||first!==last&&row.clearCount===1))return 0;
        if(last==null)return row.clearCount===1?2:1;
        if(last>when)return first==null?0:1;
        return 2;
      }
      var sparseDetails={}, historyLevels={},storyHeader=saved.section[500701];
      function headerTime(r){
        if(!r||r.cleared!==true||r.clearedAt==null)return 0;
        try{contentClock.parse(r.clearedAt);}catch(invalid){return -1;}
        return r.clearedAt>=e.event.startAt&&r.clearedAt<=when?1:-1;
      }
      function asOfPrefix(sec,rawN,header){
        var result=0,lateHeader=headerTime(header)<0;
        for(var i=1;i<=rawN;i++){
          var id=Number(String(sec)+i),row=saved.questBattle[id],level=sparseEvidence(row);
          // A section first-clear in the future cannot certify that its undated
          // last battle was already cleared. Preserve independently dated rows.
          if(!level||i===10&&lateHeader&&row.firstClearedAt==null&&row.lastClearedAt==null)break;
          historyLevels[id]=lateHeader&&i===10?1:level;result=i;
        }
        return result;
      }
      var rawNormal=n;
      n=asOfPrefix(500701,n,storyHeader);
      var datedNormalGap=Object.keys(saved.questBattle).some(function(k){
        var r=saved.questBattle[k];return nativeIds.questBattle[k].sectionId===500701&&r.cleared===true&&!sparseEvidence(r);
      });
      unlocked=headerTime(storyHeader)>=0&&(n===10||!!storyHeader&&storyHeader.cleared===true&&!datedNormalGap);
      // A sparse challenge row alone is not evidence against a known later story clear.
      if(datedNormalGap||rawNormal!==n||headerTime(storyHeader)<0)sparse=false;
      if(!sparse)ch=asOfPrefix(500702,ch,challengeHeader);
      if(sparse){
        for(var si=1;si<=ch;si++){
          var level=sparseEvidence(saved.questBattle[Number('500702'+si)]);
          if(!level){ch=si-1;break;}
          sparseDetails[si]=level===2&&(si!==10||headerTime(challengeHeader)>=0);
        }
        sparse=ch>0;
      }
      var open=!bad&&(unlocked||sparse);
      return {state:ownedState,render:function(body,allSections,allBattles){
        if(bad)return body;
        var oldS=body.userSectionList,oldQ=body.userQuestBattleList;
        if(!open&&n===0)return body;
        var live={};oldQ.forEach(function(x){live[x.questBattleId]=true;});
        if(open&&!oldS.some(function(x){return x.sectionId===19010071;})){
          var cs=allSections.filter(function(x){return x.sectionId===19010071&&x.userId===uid;});
          if(cs.length!==1)return body;cs[0].canPlay=true;body.userSectionList=oldS.concat(cs);
        }
        var merged=allBattles.filter(function(x){
          var q=x.questBattle;if(!q||q.eventId!==1007||x.userId!==uid||!compatIds[x.questBattleId])return false;
          if(sparse&&q.sectionId===19010071)return q.sectionIndex<=ch;
          if(live[x.questBattleId])return true;
          return q.sectionId===19010070?q.sectionIndex<=Math.min(10,n+1):open&&q.sectionId===19010071&&q.sectionIndex<=Math.min(10,ch+1);
        });
        merged.forEach(function(x){var src=saved.questBattle[compatIds[x.questBattleId]],q=x.questBattle;
          if(src&&src.cleared===true&&q.sectionIndex<=(q.sectionId===19010070?n:ch)){
            x.cleared=true;fields.slice(1).forEach(function(k){
              if(historyLevels[compatIds[x.questBattleId]]===1||sparse&&q.sectionId===19010071&&!sparseDetails[q.sectionIndex])delete x[k];
              else if(src[k]==='CLEARED'||src[k]==='NON_CLEAR')x[k]=src[k];
              else if(sparse&&q.sectionId===19010071)delete x[k];
            });
          }
          if(sparse&&q.sectionId===19010071){
            x.cnTower1007ArchiveOnly=true;
            if(sparseDetails[q.sectionIndex]&&src.clearCount!==undefined)x.clearCount=src.clearCount;else delete x.clearCount;
          }else{if(historyLevels[compatIds[x.questBattleId]]===1)delete x.clearCount;else if(historyLevels[compatIds[x.questBattleId]]===2&&(src.firstClearedAt!=null||src.lastClearedAt!=null)){if(src.clearCount>0)x.clearCount=src.clearCount;else delete x.clearCount;}if(!live[x.questBattleId])x.cnTower1007ArchiveOnly=true;}
        });
        body.userQuestBattleList=merged;return body;
      }};
    }
    function ownedLive2dRows(state, catalog) {
      var rows = Array.isArray(state.userLive2dList) ? state.userLive2dList : [],
        charas = Array.isArray(state.userCharaList) ? state.userCharaList : [],
        table = catalog && catalog.tables && catalog.tables.live2d,
        owner = state.gameUser && state.gameUser.userId;
      if (!table || !owner || !charas.length) return rows;
      var hasDefault = Object.create(null), added = null;
      rows.forEach(function (r) {
        if (r && r.live2dId === '00' && r.charaId !== undefined) hasDefault[String(r.charaId)] = true;
      });
      charas.forEach(function (ch) {
        if (!ch || ch.userId !== owner || ch.charaId === undefined || hasDefault[String(ch.charaId)]) return;
        var def = table[ch.charaId + ':00'];
        if (!def || def.charaId !== ch.charaId || def.live2dId !== '00' || def.defaultOpened === false) return;
        if (!added) added = rows.slice();
        hasDefault[String(ch.charaId)] = true;
        added.push({userId: owner, charaId: ch.charaId, live2dId: '00', createdAt: ch.createdAt});
      });
      return added || rows;
    }
    // Warm pages refresh the shared quest rows even if they were not requested in value.
    // Bind receipt evidence to the same slot that supplied this unfiltered list.
    function hydrateOwnedState(key,profile,catalog){
      return hydrate(key,profile.state[key],catalog,profile.state.gameUser.userId,undefined,undefined,profile);
    }
    function patrolSnapshot(){
      var last,stamp,owner,source;
      return function(p,c,t){
        if(!last||t!==stamp||owner!==p||source!==c){
          last=patrol.project(p,c,t);stamp=t;owner=p;source=c;
        }
        return last;
      };
    }
    function page(state, catalog, params, deltaOnly, spiritCharaId, formationRead, homeRow, reviewHome, patrolRead) {
      var keys = params.value === undefined ? (deltaOnly ? [] : Object.keys(state)) :
        typeof params.value === 'string' ? params.value.split(',') : params.value;
      // Full bootstrap responses must create all three collections consumed by
      // GlobalMenuView; omitted empty lists are not initialized by Backbone.
      // Explicit projections and warm battle deltas must keep their cache contract.
      if (params.value === undefined && !deltaOnly) {
        ['userDailyChallengeList','userTotalChallengeList','userLimitedChallengeList'].forEach(function(key) {
          if (keys.indexOf(key) < 0) keys.push(key);
        });
      }
      if (!Array.isArray(keys)) throw Error('invalid_page_value');
      var result = {resultCode:'success',currentTime:contentTime(),
        currentPlatform:'ANDROID',resourceUpdated:false,forceClearCache:false,
        eventList:[],regularEventList:[],campaignList:[],functionMaintenanceList:[]};
      var enhancement=catalog.battle&&catalog.battle.enhancementQuest,expiry=state.gameUser.startdashCampaignExpiredAt;
      if(enhancement && expiry && now()<Date.parse(expiry.replace(/\//g,'-').replace(' ','T')+'Z')) {
        result.campaignList.push({id:1050,campaignType:'QUEST_DROP_FACTOR',parameters:'TARGET_QUEST_TYPES=ENHANCEMENT_AROUSAL;DROP_FACTOR='+enhancement.startdashDropFactor,
          parameterMap:{TARGET_QUEST_TYPES:'ENHANCEMENT_AROUSAL',DROP_FACTOR:String(enhancement.startdashDropFactor)},startAt:state.gameUser.createdAt,endAt:expiry});
      }
      keys.forEach(function (key) {
        if (typeof key !== 'string' || !key.trim()) throw Error('invalid_page_value');
        key = key.trim();
        if(key==='userEventPuellaRaid'&&walpurgis.enabled(catalog))result[key]=walpurgis.raid(currentProfile);
        else if(key==='atbEnhancementCellList'&&catalog.attributeEnhancement)result[key]=attributeEnhancement.page(catalog);
        else if(catalog.patrol && (key==='patrolAreaList'||key==='userPatrolList'))result[key]=(patrolRead?patrolRead(currentProfile,catalog,now()):patrol.project(currentProfile,catalog,now()))[key];
        else if(key==='userStatusList'&&((catalog.battle&&catalog.battle.apRule)||arena.enabled(catalog))){
          result[key]=catalog.battle&&catalog.battle.apRule?ap.statuses(state,catalog,now()):clone(state.userStatusList);
          if(arena.enabled(catalog)){var bpState={gameUser:state.gameUser};bpState.userStatusList=result[key];result[key]=arena.progress.statuses(bpState,catalog,now());}
        }
        else if(key==='userLimitedChallengeList'&&museumMissions.enabled(catalog))result[key]=museumMissions.rows(currentProfile,catalog,now());
        else if(key==='rentalPieceSetList')result[key]=extermination.rentals(currentProfile,catalog,now());
        else if(extermination.enabled(catalog)&&['userRegularEventExtermination','userRegularEventExterminationDifficulty'].indexOf(key)>=0){var em=extermination.page(currentProfile,catalog,now());if(em[key])result[key]=em[key];}
        else if(key==='userTitleList')result[key]=hydrate(key,personalization.titleRows(state,catalog),catalog);
        else if(key==='userCharaEnhancementCellList'&&spiritCharaId!==undefined)
          result[key]=hydrateSpiritPageRows(state[key]||[],catalog,spiritCharaId);
        else if(formationRead&&key==='userEventSingleRaidPointList'&&(state[key]||[]).some(function(r){return !r||r.userId!==state.gameUser.userId;}))throw Error('invalid_formation_owner_'+key);
        else if (key==='userLive2dList') result[key] = hydrate(key,ownedLive2dRows(state,catalog),catalog,state.gameUser.userId,formationRead,homeRow);
        else if (OWN.call(state,key)) result[key] = hydrate(key,state[key],catalog,state.gameUser.userId,formationRead,homeRow,
          currentProfile&&currentProfile.state===state?currentProfile:null);
        else if (EMPTY_COLLECTIONS.indexOf(key)>=0) result[key] = [];
        else if (['itemList','giftList','pieceList','titleList'].indexOf(key)>=0) {
          var table = catalog.tables[key.slice(0,-4)];
          if (!table) throw Error('missing_master_list_' + key);
          result[key] = Object.keys(table).sort().map(function (id) { return clone(table[id],!!patrolRead); });
        } else throw Error('unsupported_page_value_' + key);
      });
      var eventModels=eventWitch.metadata(state,catalog,contentTime());
      Object.keys(eventModels).forEach(function(k){result[k]=eventModels[k];});
      result.eventList=(result.eventList||[]).concat(dailyTower.metadata(currentProfile,catalog,contentTime()));
      result.eventList=result.eventList.concat(walpurgis.metadata(currentProfile,catalog,contentTime())).concat(eventBranch.metadata(currentProfile,catalog,contentTime()));
      var heartModels=groupPages.metadata(currentProfile,catalog,now());
      Object.keys(heartModels).forEach(function(k){
        if(k==='regularEventList')result[k]=heartModels[k].concat((result[k]||[]).filter(function(e){return e.regularEventType!=='GROUPBATTLE';}));
        else result[k]=heartModels[k];
      });
      var scheduled=activityTimeline.metadata(currentProfile,catalog,now());
      if(scheduled){
        activityOverride.filterMetadata(scheduled,catalog);
        // The calendar also contains archived hearts without the round schema
        // required by this client. Only the indexed heart has an executable
        // backend; never advertise another season while projecting its member.
        var localHeart=heartModels.regularEventList&&heartModels.regularEventList[0];
        result.regularEventList=scheduled.regularEventList.filter(function(e){
          return e.regularEventType!=='GROUPBATTLE'||(localHeart&&e.regularEventId===localHeart.regularEventId);
        }).map(function(e){return e.regularEventType==='GROUPBATTLE'?clone(localHeart):e;});
        // A durable member may still read its original record outside the
        // selected season. Keep its own complete dates and native period UI,
        // after other scheduled modes; this grants no battle or reward access.
        if(localHeart&&heartModels.userRegularEventGroupBattle&&
            heartModels.userRegularEventGroupBattle.regularEventId===localHeart.regularEventId&&
            !result.regularEventList.some(function(e){return e.regularEventId===localHeart.regularEventId;}))
          result.regularEventList.push(clone(localHeart));
        var byId={};scheduled.eventList.concat(result.eventList||[]).forEach(function(e){byId[e.eventId]=e;});
        result.eventList=Object.keys(byId).map(function(id){return byId[id];}).filter(function(e){return activityTimeline.visible(e,contentClock.time(currentProfile,now()));});
      }
      eventAccomplishSelection.metadata(currentProfile,contentTime()).concat(reviewHome?threeAccomplish.metadata(currentProfile,contentTime()):[]).forEach(function(e){if(!(result.eventList||[]).some(function(v){return v.eventId===e.eventId;}))result.eventList.push(e);});
      // Final write point: the durable-heart fallback and other domain merges
      // above must not reinsert a different family after the forced selection.
      activityOverride.filterMetadata(result,catalog);
      return ok(result);
    }
    function mainPage(profile,catalog,params,path,homeGet) {
      // DeckFormation onceGet sends value only for missing frontend models.
      // Keep warm cached models; explicit cold/partial projections remain complete.
      var result=page(profile.state,catalog,params,BATTLE_PAGE.test(path)||MEMORIA_PAGE.test(path)||path==='/magica/api/page/DeckFormation',undefined,path==='/magica/api/page/DeckFormation',homeGet === true && Array.isArray(profile.state.userCardList) && profile.state.userCardList.length >= 256,path==='/magica/api/page/MyPage');
      // Only a cloned read-model row on this page. Never populate inventory, global
      // master tables or the native registry with these display-only skill records.
      if(path==='/magica/api/page/MemoriaEquip'){
        var equip1491=function(row){
          if(!row||row.pieceId!==1491||row.rank!=='RANK_3'||row.pieceType!==undefined)return row;
          var display={
        "pieceType": "SKILL",
        "attributeId": "ALL",
        "attack": 0,
        "defense": 631,
        "hp": 571,
        "skillId": 149100,
        "pieceSkill": {
          "id": 149100,
          "groupId": 1096,
          "name": "点名[Ⅰ]",
          "type": "SKILL",
          "intervalTurn": 10,
          "shortDescription": "造成伤害DOWN[Ⅰ](敌全/3T) & 状态异常耐性UP[Ⅲ](自/3T)",
          "artId1": 430302201,
          "art1": {
            "artId": 430302201,
            "verbCode": "DEBUFF",
            "effectCode": "DAMAGE",
            "targetId": "ALL",
            "effectValue": 150,
            "enableTurn": 3,
            "growPoint": 25
          },
          "artId2": 330201503,
          "art2": {
            "artId": 330201503,
            "verbCode": "BUFF",
            "effectCode": "RESIST",
            "targetId": "SELF",
            "effectValue": 300,
            "enableTurn": 3,
            "growPoint": 25
          },
          "skillEffectRange": "ALL",
          "skillDisplayType": "MEMORIA"
        },
        "skillId2": 149101,
        "pieceSkill2": {
          "id": 149101,
          "groupId": 1096,
          "name": "点名[Ⅱ]",
          "type": "SKILL",
          "intervalTurn": 9,
          "shortDescription": "造成伤害DOWN[Ⅱ](敌全/3T) & 状态异常耐性UP[Ⅳ](自/3T)",
          "artId1": 430302202,
          "art1": {
            "artId": 430302202,
            "verbCode": "DEBUFF",
            "effectCode": "DAMAGE",
            "targetId": "ALL",
            "effectValue": 175,
            "enableTurn": 3,
            "growPoint": 25
          },
          "artId2": 330201504,
          "art2": {
            "artId": 330201504,
            "verbCode": "BUFF",
            "effectCode": "RESIST",
            "targetId": "SELF",
            "effectValue": 350,
            "enableTurn": 3,
            "growPoint": 25
          },
          "skillEffectRange": "ALL",
          "skillDisplayType": "MEMORIA"
        },
        "openDate": "2020/05/01 15:10:00"
      };
          // Never combine records from different source generations.
          if(Object.keys(display).some(function(k){return OWN.call(row,k);}))return row;
          var view=clone(row);
          Object.keys(display).forEach(function(k){view[k]=display[k];});
          // Typed display-only fields survive old clients' generic event-1097 skill translation.
          view.pieceSkill.ordinaryDisplayText=view.pieceSkill.shortDescription;
          view.pieceSkill2.ordinaryDisplayText=view.pieceSkill2.shortDescription;
          return view;
        };
        // Cold master lists and warm, already-existing inventory/archive projections.
        // The original AMD list and popup dereference userPieceList[*].piece. Hydration
        // may borrow a frozen catalog object, so never mutate that nested object in place.
        if(Array.isArray(result.body.pieceList))result.body.pieceList.some(function(r,i){
          if(r.pieceId!==1491)return false;
          result.body.pieceList[i]=equip1491(r);return true;
        });
        ['userPieceList','userPieceArchiveList'].forEach(function(k){
          if(Array.isArray(result.body[k]))result.body[k].forEach(function(r){
            if(r.pieceId===1491 && r.piece && r.piece.pieceId===1491)r.piece=equip1491(r.piece);
          });
        });
      }
      // A pre-opening banner is publicity, not a selectable quest. Keep the normal destination intact.
      if(result.status===200&&path==='/magica/api/page/MyPage'&&profile.contentClock&&profile.contentClock.mode==='historical'&&
         (!profile.activityOverride||profile.activityOverride.ordinarySelectionId!=='none')){
        // A suspended MyPage response may span the next preview. Use the same render stamp for both guards.
        var preStamp=result.body.currentTime,preInfo=null;
        switch(preStamp.slice(0,10)){
        case '2018/11/12':preInfo=["2018/11/12 15:10:00","2018/11/12 17:00:00",180,"0159","#/EventAccomplishTop",284369606];break;
        case '2019/06/17':preInfo=["2019/06/17 15:10:00","2019/06/17 16:00:00",262,"0244","#EventSingleRaidTop",270072238];break;
        // JP announcement planned 16:00; on the day the event actually opened at 16:15.
        // Banner 265 was already publicity. Show the actual time, not a premature selection.
        case '2019/07/01':preInfo=["2019/07/01 15:10:00","2019/07/01 16:15:00",265,"0247","#/EventDailyTowerTop",null];break;
        case '2020/04/22':preInfo=["2020/04/22 15:00:00","2020/04/22 17:00:00",415,"0375","#EventSingleRaidTop",112280552];break;
        case '2020/06/19':preInfo=["2020/06/19 15:10:00","2020/06/19 17:00:00",443,"0389","#EventSingleRaidTop",295610257];break;
        case '2020/07/27':preInfo=["2020/07/27 15:10:00","2020/07/27 17:00:00",460,"0396","#/EventAccomplishTop",137037496];break;
        case '2022/03/07':preInfo=["2022/03/07 15:10:00","2022/03/07 16:00:00",765,"0568","#EventSingleRaidTop",null];break;
        }
        // The same banner route resolves a different edition after a clock boundary.
        // Match the actual banner interval; it is NOT the playable interval.
        // event, banner, image, original target, render start/end, playable start/exclusive end.
        // Bind to the exact time used by MypageBanner.html. Another clock read
        // during this response may have already crossed the render boundary.
        var swStamp=result.body.currentTime, selectionWindows=[
          [1003,12,"0008","#/EventTowerTop","2017/09/19 15:10:00","2017/09/29 15:10:00","2017/09/19 16:00:00","2017/09/29 15:00:00"],
          [1007,28,"0019","#/EventTowerTop","2017/11/10 16:00:00","2017/11/20 14:59:59","2017/11/10 16:00:00","2017/11/20 15:00:00"],
          [1019,82,"0066","#/EventAccomplishTop","2018/03/23 00:00:00","2018/04/02 14:59:59","2018/03/23 17:00:00","2018/04/02 15:00:00"],
          [1027,114,"0092","#/EventAccomplishTop","2018/06/08 15:10:00","2018/06/18 14:59:59","2018/06/08 16:00:00","2018/06/18 15:00:00"],
          [1035,156,"0137","#/EventTowerTop","2018/09/10 15:10:00","2018/09/18 14:59:59","2018/09/10 16:00:00","2018/09/18 15:00:00"],
          [1036,158,"0141","#/EventTowerTop","2018/09/18 15:10:00","2018/09/25 14:59:59","2018/09/18 16:00:00","2018/09/25 15:00:00"],
          // SingleRaid: expiry only. Keep existing pre-opening paths; [6] is the display start,
          // not an assertion of playable time. The whole final second remains valid.
          [1008,31,"0022","#/EventSingleRaidTop","2017/11/20 16:00:00","2017/11/30 14:59:59","2017/11/20 16:00:00","2017/11/30 15:00:00"],
          [1015,72,"0057","#EventSingleRaidTop","2018/02/15 00:00:00","2018/02/28 14:59:59","2018/02/15 00:00:00","2018/02/28 15:00:00"],
          [1023,95,"0079","#/EventSingleRaidTop","2018/05/01 00:00:00","2018/05/14 14:59:59","2018/05/01 00:00:00","2018/05/14 15:00:00"],
          [1061,257,"0241","#EventSingleRaidTop","2019/06/03 15:10:00","2019/06/10 14:59:59","2019/06/03 15:10:00","2019/06/10 15:00:00"],
          [1063,262,"0244","#EventSingleRaidTop","2019/06/17 15:10:00","2019/07/01 14:59:59","2019/06/17 15:10:00","2019/07/01 15:00:00"],
          [1065,268,"0250","#EventSingleRaidTop","2019/07/12 15:10:00","2019/07/26 14:59:59","2019/07/12 15:10:00","2019/07/26 15:00:00"],
          [1072,296,"0279","#EventSingleRaidTop","2019/09/27 15:10:00","2019/10/09 14:59:59","2019/09/27 15:10:00","2019/10/09 15:00:00"],
          [1075,309,"0295","#EventSingleRaidTop","2019/10/31 15:10:00","2019/11/11 14:59:59","2019/10/31 15:10:00","2019/11/11 15:00:00"],
          [1096,415,"0375","#EventSingleRaidTop","2020/04/22 15:00:00","2020/05/01 14:59:59","2020/04/22 15:00:00","2020/05/01 15:00:00"],
          [1101,441,"0387","#EventSingleRaidTop","2020/06/12 15:10:00","2020/06/19 14:59:59","2020/06/12 15:10:00","2020/06/19 15:00:00"],
          [1102,443,"0389","#EventSingleRaidTop","2020/06/19 15:10:00","2020/06/29 14:59:59","2020/06/19 15:10:00","2020/06/29 15:00:00"],
          [1109,479,"0410","#EventSingleRaidTop","2020/09/07 15:10:00","2020/09/18 14:59:59","2020/09/07 15:10:00","2020/09/18 15:00:00"],
          [1122,549,"0451","#EventSingleRaidTop","2021/01/12 15:00:00","2021/01/25 14:59:59","2021/01/12 15:00:00","2021/01/25 15:00:00"],
          [1123,553,"0456","#EventSingleRaidTop","2021/01/25 18:00:00","2021/02/05 14:59:59","2021/01/25 18:00:00","2021/02/05 15:00:00"],
          [1129,579,"0467","#EventSingleRaidTop","2021/03/22 16:00:00","2021/04/02 14:59:59","2021/03/22 16:00:00","2021/04/02 15:00:00"],
          [1158,765,"0568","#EventSingleRaidTop","2022/03/07 15:10:00","2022/03/18 14:59:59","2022/03/07 15:10:00","2022/03/18 15:00:00"],
          // 49 DailyTower and 3 Accomplish editions. 68/534 change art mid-event;
          // 210 and 212 coexist. Always expire against the event, not the artwork.
          [1010,42,"0030","#/EventDailyTowerTop","2017/12/15 00:00:00","2017/12/25 14:59:59","2017/12/15 17:00:00","2017/12/25 15:00:00"],
          [1011,47,"0035","#/EventDailyTowerTop","2018/01/01 00:00:00","2018/01/09 14:59:59","2018/01/01 00:00:00","2018/01/09 15:00:00"],
          [1014,68,"0052","#/EventDailyTowerTop","2018/02/05 00:00:00","2018/02/09 15:59:59","2018/02/05 17:00:00","2018/02/15 15:00:00"],
          [1014,70,"0054","#/EventDailyTowerTop","2018/02/09 16:00:00","2018/02/15 14:59:59","2018/02/05 17:00:00","2018/02/15 15:00:00"],
          [1021,86,"0070","#/EventDailyTowerTop","2018/04/02 00:00:00","2018/04/13 14:59:59","2018/04/02 16:00:00","2018/04/13 15:00:00"],
          [1025,105,"0087","#/EventDailyTowerTop","2018/05/21 00:00:00","2018/06/01 14:59:59","2018/05/21 16:00:00","2018/06/01 15:00:00"],
          [1028,119,"0097","#/EventDailyTowerTop","2018/06/25 15:10:00","2018/07/06 14:59:59","2018/06/25 16:00:00","2018/07/06 15:00:00"],
          [1030,129,"0105","#/EventDailyTowerTop","2018/07/20 15:10:00","2018/08/02 14:59:59","2018/07/20 16:00:00","2018/08/02 15:00:00"],
          [1033,143,"0126","#/EventDailyTowerTop","2018/08/21 00:00:00","2018/09/03 14:59:59","2018/08/21 17:00:00","2018/09/03 15:00:00"],
          [1040,175,"0155","#/EventDailyTowerTop","2018/10/29 15:10:00","2018/11/09 14:59:59","2018/10/29 16:00:00","2018/11/09 15:00:00"],
          [1042,180,"0159","#/EventAccomplishTop","2018/11/12 15:10:00","2018/11/26 14:59:59","2018/11/12 17:00:00","2018/11/26 15:00:00"],
          [1045,191,"0169","#/EventDailyTowerTop","2018/12/11 15:10:00","2018/12/25 14:59:59","2018/12/11 16:00:00","2018/12/25 15:00:00"],
          [1046,197,"0170","#/EventDailyTowerTop","2019/01/01 00:00:00","2019/01/11 14:59:59","2019/01/01 00:00:00","2019/01/11 15:00:00"],
          [1050,210,"0197","#/EventDailyTowerTop","2019/02/04 15:10:00","2019/02/15 14:59:59","2019/02/04 16:00:00","2019/02/15 15:00:00"],
          [1050,212,"0203","#/EventDailyTowerTop","2019/02/08 15:10:00","2019/02/15 14:59:59","2019/02/04 16:00:00","2019/02/15 15:00:00"],
          [1054,233,"0216","#/EventDailyTowerTop","2019/03/25 15:10:00","2019/04/08 14:59:59","2019/03/25 17:00:00","2019/04/08 15:00:00"],
          [1056,243,"0225","#/EventDailyTowerTop","2019/04/15 15:10:00","2019/04/26 14:59:59","2019/04/15 17:00:00","2019/04/26 15:00:00"],
          [1057,246,"0230","#/EventDailyTowerTop","2019/04/26 15:10:00","2019/05/08 14:59:59","2019/04/26 16:45:00","2019/05/08 15:00:00"],
          [1062,260,"0242","#/EventDailyTowerTop","2019/06/10 15:10:00","2019/06/17 14:59:59","2019/06/10 16:00:00","2019/06/17 15:00:00"],
          [1064,265,"0247","#/EventDailyTowerTop","2019/07/01 15:10:00","2019/07/12 14:59:59","2019/07/01 16:15:00","2019/07/12 15:00:00"],
          [1067,272,"0254","#/EventDailyTowerTop","2019/07/26 15:10:00","2019/08/09 14:59:59","2019/07/26 16:00:00","2019/08/09 15:00:00"],
          [1069,279,"0268","#/EventDailyTowerTop","2019/08/22 00:00:00","2019/09/09 14:59:59","2019/08/22 00:00:00","2019/09/09 15:00:00"],
          [1071,294,"0278","#/EventDailyTowerTop","2019/09/17 15:10:00","2019/09/27 14:59:59","2019/09/17 16:00:00","2019/09/27 15:00:00"],
          [1081,317,"0302","#/EventDailyTowerTop","2019/11/22 15:10:00","2019/11/29 14:59:59","2019/11/22 16:00:00","2019/11/29 15:00:00"],
          [1080,326,"0312","#/EventDailyTowerTop","2019/12/16 16:00:00","2019/12/26 14:59:59","2019/12/16 16:00:00","2019/12/26 15:00:00"],
          [1082,332,"0323","#/EventDailyTowerTop","2020/01/01 00:00:00","2020/01/10 14:59:59","2020/01/01 00:00:00","2020/01/10 15:00:00"],
          [1085,350,"0335","#/EventAccomplishTop","2020/01/27 17:00:00","2020/02/07 14:59:59","2020/01/27 17:00:00","2020/02/07 15:00:00"],
          [1087,362,"0345","#/EventDailyTowerTop","2020/02/14 17:00:00","2020/02/21 14:59:59","2020/02/14 17:00:00","2020/02/21 15:00:00"],
          [1091,387,"0353","#/EventDailyTowerTop\t","2020/03/23 16:00:00","2020/03/27 14:59:59","2020/03/23 17:00:00","2020/03/27 15:00:00"],
          [1092,397,"0355","#/EventDailyTowerTop","2020/03/27 16:00:00","2020/04/02 14:59:59","2020/03/27 17:00:00","2020/04/02 15:00:00"],
          [1093,402,"0369","#/EventDailyTowerTop","2020/04/02 16:00:00","2020/04/13 14:59:59","2020/04/02 17:00:00","2020/04/13 15:00:00"],
          [1097,418,"0376","#/EventDailyTowerTop","2020/05/01 15:10:00","2020/05/08 14:59:59","2020/05/01 17:00:00","2020/05/08 15:00:00"],
          [1098,419,"0378","#/EventDailyTowerTop","2020/05/08 15:10:00","2020/05/18 14:59:59","2020/05/08 17:00:00","2020/05/18 15:00:00"],
          [1100,434,"0386","#/EventDailyTowerTop","2020/05/29 15:10:00","2020/06/12 14:59:59","2020/05/29 17:00:00","2020/06/12 15:00:00"],
          [1105,456,"0395","#/EventDailyTowerTop","2020/07/15 15:10:00","2020/07/27 14:59:59","2020/07/15 17:00:00","2020/07/27 15:00:00"],
          [1106,460,"0396","#/EventAccomplishTop","2020/07/27 15:10:00","2020/08/07 14:59:59","2020/07/27 17:00:00","2020/08/07 15:00:00"],
          [1107,462,"0398","#/EventDailyTowerTop","2020/08/07 15:10:00","2020/08/17 14:59:59","2020/08/07 17:00:00","2020/08/17 15:00:00"],
          [1108,473,"0403","#/EventDailyTowerTop","2020/08/21 11:00:00","2020/09/07 14:59:59","2020/08/21 14:30:00","2020/09/07 15:00:00"],
          [1111,488,"0416_1","#/EventDailyTowerTop","2020/09/28 15:10:00","2020/10/05 14:59:59","2020/09/28 17:00:00","2020/10/05 15:00:00"],
          [1114,493,"0421","#/EventDailyTowerTop","2020/10/12 15:10:00","2020/10/23 14:59:59","2020/10/12 17:00:00","2020/10/23 15:00:00"],
          [1117,514,"0429","#/EventDailyTowerTop","2020/11/27 15:10:00","2020/12/04 14:59:59","2020/11/27 17:00:00","2020/12/04 15:00:00"],
          [1120,524,"0439","#/EventDailyTowerTop","2020/12/16 15:00:00","2020/12/28 14:59:59","2020/12/16 17:30:00","2020/12/28 15:00:00"],
          [1121,534,"0441","#/EventDailyTowerTop","2020/12/28 15:00:00","2020/12/31 23:59:59","2020/12/28 17:00:00","2021/01/12 15:00:00"],
          [1121,542,"0442","#/EventDailyTowerTop","2021/01/01 00:00:00","2021/01/12 14:59:59","2020/12/28 17:00:00","2021/01/12 15:00:00"],
          [1124,558,"0455","#/EventDailyTowerTop","2021/02/05 15:10:00","2021/02/12 14:59:59","2021/02/05 17:00:00","2021/02/12 15:00:00"],
          [1125,562,"0457","#/EventDailyTowerTop","2021/02/12 16:00:00","2021/02/22 14:59:59","2021/02/12 16:00:00","2021/02/22 15:00:00"],
          [1126,567,"0463","#/EventDailyTowerTop","2021/02/22 17:00:00","2021/03/05 14:59:59","2021/02/22 17:00:00","2021/03/05 15:00:00"],
          [1127,570,"0462","#/EventDailyTowerTop","2021/03/05 16:00:00","2021/03/15 14:59:59","2021/03/05 16:00:00","2021/03/15 15:00:00"],
          [1130,586,"0471","#/EventDailyTowerTop","2021/04/02 16:00:00","2021/04/14 14:59:59","2021/04/02 16:00:00","2021/04/14 15:00:00"],
          [1134,613,"0482","#/EventDailyTowerTop","2021/05/24 16:00:00","2021/06/04 14:59:59","2021/05/24 16:00:00","2021/06/04 15:00:00"],
          [1135,619,"0484","#/EventDailyTowerTop","2021/06/04 16:00:00","2021/06/11 14:59:59","2021/06/04 16:00:00","2021/06/11 15:00:00"],
          [1136,620,"0486","#/EventDailyTowerTop","2021/06/11 16:00:00","2021/06/21 14:59:59","2021/06/11 16:00:00","2021/06/21 15:00:00"],
          [1137,631,"0495","#/EventDailyTowerTop","2021/06/28 15:10:00","2021/07/12 14:59:59","2021/06/28 16:00:00","2021/07/12 15:00:00"],
          [1213,1218,"0739","#/EventDailyTowerTop","2024/04/22 15:10:00","2024/04/30 14:59:59","2024/04/22 16:00:00","2024/04/30 15:00:00"],
          [1216,1233,"0741","#/EventDailyTowerTop","2024/05/22 15:10:00","2024/05/31 14:59:59","2024/05/22 16:00:00","2024/05/31 15:00:00"]
        ];
        for(var swIdx=0;swIdx<selectionWindows.length;swIdx++){
          var sw=selectionWindows[swIdx];
          if(swStamp<=sw[4]||swStamp>=sw[5])continue;
          var swClock=profile.contentClock;
          var swItem={
            eventId:sw[0],bannerId:sw[1],imagePath:'/magica/resource/image_web/banner/announce/banner_'+sw[2],bannerLink:sw[3],
            startAt:sw[4].replace(/\//g,'-'),endAt:sw[5].replace(/\//g,'-'),selectedAt:swClock.selectedAt,
            openWallMs:swClock.selectedAt+(contentClock.parse(sw[6])-swClock.anchor),
            closeWallMs:swClock.selectedAt+(contentClock.parse(sw[7])-swClock.anchor)
          };
          // Keep the original primary key and each simultaneous banner's own window.
          if(!result.body.cnHistoricalSelectionWindow)result.body.cnHistoricalSelectionWindow=swItem;
          else (result.body.cnHistoricalSelectionWindows||(result.body.cnHistoricalSelectionWindows=[])).push(swItem);
        }
        if(preInfo&&preStamp>preInfo[0]&&preStamp<preInfo[1]){
          result.body.cnHistoricalBannerPreview={bannerId:preInfo[2],imagePath:'/magica/resource/image_web/banner/announce/banner_'+preInfo[3],
            bannerLink:preInfo[4],noticeId:preInfo[5],openAt:preInfo[1],openWallMs:profile.contentClock.selectedAt+contentClock.parse(preInfo[1])-profile.contentClock.anchor};
        }
      }
      if(result.status===200&&path==='/magica/api/page/MyPage'&&profile.contentClock&&profile.contentClock.mode==='historical'&&profile.activityOverride&&profile.activityOverride.ordinarySelectionId==='none')result.body.cnHistoricalOrdinaryActivityOff=true;
      if(path==='/magica/api/page/MyPage'&&options.daySlot)result.body.offlineHistoricalDay=contentClock.dayPanel(profile,now(),options.daySlot,catalog.historicalEventLogin);
      // Original TopPage selects native opening solely by gameUser absence.
      // The backing template remains private to the store until createGameUser.
      if(path==='/magica/api/page/TopPage'&&openingPending(profile))delete result.body.gameUser;
      // Activity pages filter userSectionList/userQuestBattleList in Backbone storage;
      // refresh full shared quest progress on warm entry to ordinary quest pages.
      if(/^\/magica\/api\/page\/(MainQuest|MainQuestSingleRaid|MainQuestBranch|SubQuest|CharaQuest|PuellaHistoriaTop)$/.test(path)||(path==='/magica/api/page/PuellaHistoriaSingleRaid'&&puellaPillar.enabled(catalog))||(path==='/magica/api/page/QuestBattleSelect'&&params.value!==undefined))['userChapterList','userSectionList','userQuestBattleList'].forEach(function(k){result.body[k]=hydrateOwnedState(k,profile,catalog);});
      if(path==='/magica/api/page/MyPage'){
        missions.monoPage(profile,catalog,now(),result.body,hydrate);
        // Refresh the shared MyPage/SideMenu admission flag even on a warm
        // response; the underlying saved closeFunctions remains untouched.
        result.body.gameUser=hydrate('gameUser',profile.state.gameUser,catalog);
        activityOverride.filterMetadata(result.body,catalog);
        // Keep the 2017 carousel image on its original dates. Only mark an explicit
        // mirror mode which the arena-mission page itself rejects (including the
        // permanent default). Missing event metadata is not the same as rejection.
        var mirror1006=catalog.activityOverrideScope&&catalog.activityOverrideScope.mirrorSelectionId;
        if(profile.contentClock&&profile.contentClock.mode==='historical'&&catalog.arenaMission&&
           catalog.arenaMission.event.eventId===1006&&mirror1006&&mirror1006!=='auto'&&mirror1006!=='arena-mission:1006'&&
           contentTime()>=catalog.arenaMission.event.startAt&&contentTime()<=catalog.arenaMission.event.endAt)
          result.body.cnHistoricalArenaMissionBannerOff=true;
        if(catalog.presents){var inbox=walpurgis.projectPresents(profile,catalog,contentTime(),presents.enqueue);result.body.presentCount=presents.page(inbox,catalog,{},now(),false,contentTime()).presentCount;}
        var login=loginStories.metadata(profile,catalog,now());
        result.body.campaignList=result.body.campaignList.concat(login.campaignList);
        // Reconstructed player entry: use the box's own original title, not
        // the existing announcement link or the adjacent paid Nadeko banner.
        var monobox=catalog.campaignBoxHistory&&catalog.campaignBoxHistory[1035],mc=monobox&&monobox.routesEnabled&&monobox.campaign;
        if(mc&&contentTime()>=mc.startAt&&contentTime()<=mc.endAt&&!result.body.campaignList.some(function(row){return row.campaignType==='BOX_GACHA';}))result.body.campaignList.push(clone(mc));
        // Original MyPage.popupFlgs treats [] as truthy and dereferences row zero.
        // Match the server contract: omit this optional field when nothing is due.
        if(login.loginBonusCampaignList.length)result.body.loginBonusCampaignList=login.loginBonusCampaignList;
      }
      return result;
    }
    function magiaTrialUnlock(s,catalog,card,chara,response) {
      var rules=catalog.battle&&catalog.battle.magiaGrowth;if(!rules)return;
      var cm=catalog.tables.card[String(card.cardId)],changed=[];
      rules.trialRules.forEach(function(rule){
        if(rule.charaId!==chara.charaId||card.magiaLevel<rule.magiaLevel||Number(cm.rank.slice(-1))<rule.rank)return;
        var previous=s.userSectionList.filter(function(row){return row.sectionId===rule.previousSectionId&&row.userId===s.gameUser.userId&&row.cleared===true;});
        var sections=s.userSectionList.filter(function(row){return row.sectionId===rule.sectionId&&row.userId===s.gameUser.userId;});
        if(catalog.battle.doppelTrials&&!battle.characterSectionOpen(s,catalog,catalog.tables.section[String(rule.sectionId)]))return;
        if(previous.length===1&&sections.length===1&&!sections[0].canPlay){sections[0].canPlay=true;changed.push(sections[0]);}
      });
      if(changed.length)response.userSectionList=hydrate('userSectionList',changed,catalog);
    }
    function magiaChallenges(profile,catalog,maxed,response) {
      var s=profile.state,rules=catalog.battle.magiaGrowth,stamp=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
      var rows=s.userTotalChallengeList||[],counts=profile.magiaCounts||{},changed=[];
      ['upgrades','maxed'].forEach(function(kind){
        var definitions=rules.challengeFamilies[kind].map(function(id){return catalog.tables.challenge[id];}).sort(function(a,b){return a.count-b.count;});
        if(counts[kind]===undefined){counts[kind]=0;rows.forEach(function(row){if(definitions.some(function(d){return d.id===row.challengeId;}))counts[kind]=Math.max(counts[kind],row.clearedCount);});}
        if(!growth.integer(counts[kind])||counts[kind]<0)throw Error('invalid_magia_challenge_count');
        if(kind==='maxed'&&!maxed)return;
        var previous=counts[kind];counts[kind]++;if(!growth.integer(counts[kind]))throw Error('invalid_magia_challenge_count');
        var pending=false;
        definitions.forEach(function(def){
          if(def.count<=previous)return;
          if(def.count>counts[kind]){if(pending)return;pending=true;}
          var matches=rows.filter(function(row){return row.challengeId===def.id;});if(matches.length>1)throw Error('duplicate_magia_challenge');
          var row=matches[0]||{userId:s.gameUser.userId,challengeId:def.id,clearedCount:0};
          if(row.userId!==s.gameUser.userId)throw Error('foreign_magia_challenge');
          if(!matches.length)rows.push(row);
          row.clearedCount=Math.min(counts[kind],def.count);var complete=counts[kind]>=def.count;
          if(complete&&!row.clearedAt)row.clearedAt=stamp;
          var delta=hydrate('userTotalChallengeList',[row],catalog)[0];delta.update=complete;changed.push(delta);
        });
      });
      profile.magiaCounts=counts;s.userTotalChallengeList=rows;if(changed.length)response.userTotalChallengeList=changed;
    }
    function composeMagia(saved,id,catalog,params) {
      var profile=projectionCopy(saved.profile),s=profile.state,owner=s.gameUser.userId;
      var cards=s.userCardList.filter(function(c){return c.id===params.userCardId&&c.enabled===true;});
      if(cards.length!==1||cards[0].userId!==owner)throw Error('unknown_owned_card');
      var card=cards[0],definition=catalog.tables.card[String(card.cardId)];if(!definition)throw Error('missing_card_definition');
      // Optional compare-and-set for offline callers retaining a request across
      // retries. Legacy native page bodies still contain only userCardId.
      if(params._offlineMagiaFromLevel!==undefined&&params._offlineMagiaFromLevel!==card.magiaLevel)throw Error('stale_magia_level');
      var chars=s.userCharaList.filter(function(c){return c.charaId===definition.charaNo&&c.userCardId===card.id;});
      if(chars.length!==1||chars[0].userId!==owner)throw Error('invalid_owned_character');
      var chara=chars[0],plan=growth.magiaPlan(card,definition,chara,catalog),gifts=[];
      if(!growth.integer(s.gameUser.riche)||s.gameUser.riche<plan.cost)throw Error('insufficient_riche');
      if(!s.userTotalForces||!growth.integer(s.userTotalForces.totalForces)||s.userTotalForces.totalForces<0||!growth.integer(s.userTotalForces.totalForces+plan.forceDelta))throw Error('invalid_total_forces');
      Object.keys(plan.gifts).forEach(function(id){
        var rows=s.userGiftList.filter(function(g){return g.giftId===Number(id);});
        if(rows.length!==1||rows[0].userId!==owner||!growth.integer(rows[0].quantity)||rows[0].quantity<plan.gifts[id])throw Error('insufficient_gift_'+id);
        rows[0].quantity-=plan.gifts[id];gifts.push(rows[0]);
      });
      card.magiaLevel=plan.magiaLevel;s.gameUser.riche-=plan.cost;s.userTotalForces.totalForces+=plan.forceDelta;
      var response={resultCode:'success',gameUser:hydrate('gameUser',s.gameUser,catalog),userCardList:hydrate('userCardList',[card],catalog),userGiftList:hydrate('userGiftList',gifts,catalog),userTotalForces:clone(s.userTotalForces)};
      magiaTrialUnlock(s,catalog,card,chara,response);magiaChallenges(profile,catalog,card.magiaLevel===5,response);
      missions.advance(saved.profile,profile,catalog,{action:'magia'},now(),response,hydrate);
      save(id,profile,saved.revision);return ok(response);
    }
    function sellDestinyGems(saved,id,catalog,params) {
      if(saved.profile.battleSession)throw Error('battle_in_progress');
      if(!Object.keys(params).every(function(k){return k==='charaId'||k==='num'||k==='timeStamp';})||
          !growth.integer(params.charaId)||params.charaId<=0||!growth.integer(params.num)||params.num<=0)
        throw Error('invalid_destiny_sale_request');
      var profile=projectionCopy(saved.profile),s=profile.state,owner=s.gameUser.userId;
      var chars=s.userCharaList.filter(function(c){return c.charaId===params.charaId;});
      if(chars.length!==1||chars[0].userId!==owner)throw Error('invalid_owned_character');
      var chara=chars[0],cards=s.userCardList.filter(function(c){return c.id===chara.userCardId;});
      if(cards.length!==1||cards[0].userId!==owner||cards[0].enabled!==true)throw Error('unknown_owned_card');
      var card=cards[0],master=catalog.tables.chara[String(chara.charaId)],definition=catalog.tables.card[String(card.cardId)];
      if(!master||master.id!==chara.charaId||!definition||definition.charaNo!==chara.charaId)
        throw Error('missing_destiny_sale_master');
      var initial=catalog.tables.card[String(master.defaultCardId)],rank=initial&&initial.rank;
      if(!initial||initial.charaNo!==chara.charaId||!/^RANK_[1-6]$/.test(rank)||
          !growth.integer(card.revision)||card.revision<0||card.revision>3)
        throw Error('invalid_destiny_sale_card');
      if(!growth.integer(chara.lbItemNum)||chara.lbItemNum<params.num)throw Error('insufficient_destiny_gems');
      // Original ItemSalePopupView: PRISM follows initial rarity, not awakened
      // rarity. Fully unlocked initial 4-star cards also yield one crystal,
      // except the original glasses Homura character (2003).
      var factor=[0,1,1,3,10,20,30][Number(rank.slice(5))],rewards=[['PRISM',params.num*factor]];
      if(rank==='RANK_4'&&card.revision===3&&chara.charaId!==2003)rewards.push(['DESTINY_CRYSTAL',params.num]);
      var changed=[],stamp=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
      rewards.forEach(function(reward){
        var item=catalog.tables.item[reward[0]],rows=s.userItemList.filter(function(i){return i.itemId===reward[0];});
        if(!item||item.itemCode!==reward[0]||rows.length>1||!growth.integer(reward[1]))throw Error('invalid_destiny_sale_item');
        var row=rows[0];
        if(!row){row={userId:owner,itemId:reward[0],environmentId:'COMMON',quantity:0,total:0,createdAt:stamp};s.userItemList.push(row);}
        if(row.userId!==owner||!growth.integer(row.quantity)||row.quantity<0||!growth.integer(row.quantity+reward[1]))
          throw Error('invalid_destiny_sale_inventory');
        row.quantity+=reward[1];changed.push(row);
      });
      chara.lbItemNum-=params.num;
      var response={resultCode:'success',userCharaList:hydrate('userCharaList',[chara],catalog),userItemList:hydrate('userItemList',changed,catalog)};
      save(id,profile,saved.revision);return ok(response);
    }
    function limitBreak(saved, id, catalog, path, params) {
      var profile=projectionCopy(saved.profile), s=profile.state, owner=s.gameUser.userId;
      var cards=s.userCardList.filter(function(c){return c.id===params.userCardId && c.enabled===true;});
      if(cards.length!==1||cards[0].userId!==owner)throw Error('unknown_owned_card');
      var card=cards[0], definition=catalog.tables.card[String(card.cardId)];
      if(!definition)throw Error('missing_card_definition');
      var chars=s.userCharaList.filter(function(c){return c.charaId===definition.charaNo && c.userCardId===card.id;});
      if(chars.length!==1||chars[0].userId!==owner)throw Error('invalid_owned_character');
      var chara=chars[0], plan=growth.limitBreakPlan(card,definition,chara,catalog,/ByItem$/.test(path));
      if(!growth.integer(s.gameUser.riche)||s.gameUser.riche<plan.cost)throw Error('insufficient_riche');
      if(!s.userTotalForces||!growth.integer(s.userTotalForces.totalForces)||s.userTotalForces.totalForces<0||
          !growth.integer(s.userTotalForces.totalForces+plan.forceDelta))throw Error('invalid_total_forces');
      var response={resultCode:'success'};
      if(plan.item){
        var items=s.userItemList.filter(function(i){return i.itemId===plan.item;});
        if(items.length!==1||items[0].userId!==owner||!growth.integer(items[0].quantity)||items[0].quantity<1)
          throw Error('insufficient_limit_break_item');
        items[0].quantity--;response.userItemList=hydrate('userItemList',items,catalog);
      }else{
        chara.lbItemNum-=plan.gems;response.userCharaList=hydrate('userCharaList',[chara],catalog);
      }
      card.revision=plan.revision;s.gameUser.riche-=plan.cost;s.userTotalForces.totalForces+=plan.forceDelta;
      response.gameUser=hydrate('gameUser',s.gameUser,catalog);
      response.userCardList=hydrate('userCardList',[card],catalog);response.userTotalForces=clone(s.userTotalForces);
      missions.advance(saved.profile,profile,catalog,{action:'limitBreak'},now(),response,hydrate);
      save(id,profile,saved.revision);return ok(response);
    }
    function composeEpisode(saved,id,catalog,params) {
      var profile=projectionCopy(saved.profile),s=profile.state,owner=s.gameUser.userId;
      if(profile.scene0Session)throw Error('another_story_in_progress');
      var cards=(s.userCardList||[]).filter(function(c){return c.id===params.userCardId&&c.enabled===true;});
      if(cards.length!==1||cards[0].userId!==owner)throw Error('unknown_owned_card');
      var card=cards[0],definition=catalog.tables.card[String(card.cardId)];
      if(!definition)throw Error('missing_card_definition');
      var chars=(s.userCharaList||[]).filter(function(c){return c.charaId===definition.charaNo&&c.userCardId===card.id;});
      if(chars.length!==1||chars[0].userId!==owner)throw Error('invalid_owned_character');
      var chara=chars[0],plan=growth.episodePlan(card,definition,chara,params.useItem);
      if(!growth.integer(s.gameUser.riche)||s.gameUser.riche<plan.cost)throw Error('insufficient_riche');
      var items=(s.userItemList||[]).filter(function(r){return r.itemId==='EPISODE_COMPOSE_PP';});
      if(items.length!==1||items[0].userId!==owner||!growth.integer(items[0].quantity)||items[0].quantity<plan.count)throw Error('insufficient_episode_items');
      items[0].quantity-=plan.count;s.gameUser.riche-=plan.cost;chara.bondsTotalPt=plan.bondsTotalPt;
      if(plan.freeStones){
        var money=(s.userItemList||[]).filter(function(r){return r.itemId==='PRESENTED_MONEY';});
        if(money.length>1)throw Error('invalid_episode_reward_balance');
        var balance=money[0];
        if(!balance){balance={userId:owner,itemId:'PRESENTED_MONEY',environmentId:'COMMON',quantity:0,total:0};s.userItemList.push(balance);}
        if(balance.userId!==owner||!growth.integer(balance.quantity)||balance.quantity<0||
            !growth.integer(balance.quantity+plan.freeStones)||(balance.environmentId&&balance.environmentId!=='COMMON'))throw Error('invalid_episode_reward_balance');
        // Level 4 and 5 each grant five free stones. This is not a purchase;
        // the original receipt leaves the purchase total and paid stones alone.
        balance.quantity+=plan.freeStones;items.push(balance);
      }
      var response={resultCode:'success',composeEffect:plan.composeEffect,gameUser:hydrate('gameUser',s.gameUser,catalog),
        userCharaList:hydrate('userCharaList',[chara],catalog),userItemList:hydrate('userItemList',items,catalog)};
      // Re-evaluate story gates after bonds change, before the one durable
      // commit. Warm character pages receive the same new gates as a restart.
      var previous=s.userSectionList||[];profile=characterProfile(profile,catalog);
      (profile.state.userSectionList||[]).forEach(function(row){
        var old=previous.filter(function(r){return r.sectionId===row.sectionId;})[0];
        if(old&&old.canPlay===row.canPlay)return;
        response.userSectionList=(response.userSectionList||[]).concat(hydrate('userSectionList',[row],catalog));
      });
      missions.advance(saved.profile,profile,catalog,{action:'episode'},now(),response,hydrate);
      save(id,profile,saved.revision);return ok(response);
    }
    function useApItem(saved,id,catalog,params) {
      // APPopup submits this original endpoint, not the older standalone
      // offline-state runtime. Commit the selected profile's item and AP in
      // the same existing bank/head transaction; no second inventory store.
      if(!Object.keys(params).every(function(k){return k==='itemId'||k==='num'||k==='timeStamp';})||params.num!==1)
        return failure('invalid_item_payload',400);
      if(params.itemId==='CURE_BP'){var bpUse=ap.useBpItem(saved,catalog,params,now(),hydrate,arena.progress.statuses);save(id,bpUse.profile,saved.revision);return ok(bpUse.body);}
      if(params.itemId!=='CURE_AP'&&params.itemId!=='CURE_AP_50')return failure('unsupported_item_effect',404);
      if(saved.profile.battleSession)throw Error('battle_in_progress');
      var profile=projectionCopy(saved.profile),s=profile.state,owner=s.gameUser.userId;
      var items=(s.userItemList||[]).filter(function(r){return r.itemId===params.itemId;});
      if(items.length!==1||items[0].userId!==owner||!growth.integer(items[0].quantity)||items[0].quantity<1)
        throw Error('insufficient_item');
      var rows=ap.statuses(s,catalog,now()),current=rows.filter(function(r){return r.statusId==='ACP';}),maximum=rows.filter(function(r){return r.statusId==='MAX_ACP';});
      if(current.length!==1||maximum.length!==1||current[0].userId!==owner||maximum[0].userId!==owner||
          !growth.integer(current[0].point)||current[0].point<0||!growth.integer(maximum[0].point)||maximum[0].point<=0)
        throw Error('missing_item_status');
      var points=current[0].point,max=maximum[0].point,gain=params.itemId==='CURE_AP_50'?50:max;
      if(points>=max*3)throw Error('item_effect_limit');
      if(!growth.integer(points+gain))throw Error('invalid_ap_value');
      current[0].point=points+gain;
      if(current[0].point>=max)current[0].checkedAt=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
      items[0].quantity--;s.userStatusList=rows;
      var response={resultCode:'success',userStatusList:clone(rows),userItemList:hydrate('userItemList',items,catalog)};
      save(id,profile,saved.revision);return ok(response);
    }
    function compose(saved, id, catalog, params) {
      var profile = projectionCopy(saved.profile), s = profile.state;
      var cards = (s.userCardList || []).filter(function (c) { return c.id === params.userCardId; });
      if (cards.length !== 1) throw Error('unknown_owned_card');
      var card = cards[0], definition = catalog.tables.card && catalog.tables.card[String(card.cardId)];
      if (!definition) throw Error('missing_card_master');
      // Preserve legacy profile rules for APK compatibility. The local outcome
      // is selected here, never from a multiplier supplied in the request.
      if (!profile.rules || profile.rules.composeBonus !== 'normal') throw Error('compose_bonus_policy_not_configured');
      var plan = growth.plan(card,definition,params.useItem,1), changedItems = [];
      if (!growth.integer(s.gameUser.riche) || s.gameUser.riche < plan.cost) throw Error('insufficient_riche');
      Object.keys(plan.items).forEach(function (itemId) {
        var rows = (s.userItemList || []).filter(function (r) { return r.itemId === itemId; });
        if (rows.length !== 1 || !growth.integer(rows[0].quantity) || rows[0].quantity < plan.items[itemId]) throw Error('insufficient_item_' + itemId);
        rows[0].quantity -= plan.items[itemId]; changedItems.push(rows[0]);
      });
      var before = card.attack + card.defense + card.hp;
      if (!growth.integer(before) || before <= 0 || !s.userTotalForces || !growth.integer(s.userTotalForces.totalForces)) throw Error('invalid_total_forces');
      var outcome=growth.composeOutcome(options.random);
      if(outcome.composeEffect!==1)plan=growth.plan(card,definition,params.useItem,outcome.composeEffect);
      s.gameUser.riche -= plan.cost;card.level = plan.level;card.experience = plan.experience;
      ['attack','defense','hp'].forEach(function (key) { card[key] = plan.stats[key]; });
      s.userTotalForces.totalForces += card.attack + card.defense + card.hp - before;
      // Construct/validate the full client response before committing, so a
      // missing static definition cannot consume currency and then report failure.
      var response = {resultCode:'success',composeEffect:plan.composeEffect,gameUser:hydrate('gameUser',s.gameUser,catalog),
        userCardList:hydrate('userCardList',[card],catalog),
        userItemList:hydrate('userItemList',changedItems,catalog),userTotalForces:clone(s.userTotalForces)};
      missions.advance(saved.profile,profile,catalog,{action:'compose'},now(),response,hydrate);
      save(id,profile,saved.revision);
      return ok(response);
    }
    function awaken(saved,id,catalog,path,params) {
      var profile=projectionCopy(saved.profile),s=profile.state,rules=catalog.battle && catalog.battle.awakening;
      if(!rules||rules.policy!=='indexed-customize-evolve-v1'||rules.forcePerSlot!==200)throw Error('awakening_catalog_not_available');
      var cards=s.userCardList.filter(function(c){return c.id===params.userCardId && c.enabled===true;});
      if(cards.length!==1||cards[0].userId!==s.gameUser.userId)throw Error('unknown_owned_card');
      var card=cards[0],definition=catalog.tables.card[String(card.cardId)],response={resultCode:'success'};
      if(!definition)throw Error('missing_card_master');
      if(!s.userTotalForces||!growth.integer(s.userTotalForces.totalForces))throw Error('invalid_total_forces');
      if(path.slice(-7)!=='/evolve') {
        var targets=path.slice(-10)==='/customize'?[params.target]:params.targetList;
        var plan=growth.customizePlan(card,definition,targets),gifts=[];
        Object.keys(plan.gifts).forEach(function(gid){
          var rows=(s.userGiftList||[]).filter(function(g){return g.giftId===Number(gid);});
          if(rows.length!==1||!growth.integer(rows[0].quantity)||rows[0].quantity<plan.gifts[gid])throw Error('insufficient_gift_'+gid);
          rows[0].quantity-=plan.gifts[gid];gifts.push(rows[0]);
        });
        plan.targets.forEach(function(target){card['customized'+target]=true;});
        s.userTotalForces.totalForces+=plan.forceDelta;
        response.userCardList=hydrate('userCardList',[card],catalog);
        response.userGiftList=hydrate('userGiftList',gifts,catalog);
      } else {
        var chars=s.userCharaList.filter(function(c){return c.charaId===definition.charaNo && c.userCardId===card.id;});
        if(chars.length!==1||chars[0].userId!==s.gameUser.userId)throw Error('invalid_owned_character');
        var chara=chars[0],cm=catalog.tables.chara[String(chara.charaId)];
        if(!cm)throw Error('missing_character_master');
        var evolution=growth.evolvePlan(card,definition,cm,catalog),next=catalog.tables.card[String(evolution.cardId)];
        if(!growth.integer(s.gameUser.riche)||s.gameUser.riche<evolution.cost)throw Error('insufficient_riche');
        var newCard=clone(card),oldId=card.id;
        // Per-profile deterministic transaction UUID. Retry sees the old card
        // disabled; a failed storage commit retains the old complete profile.
        var input=s.gameUser.userId+'|evolve|'+saved.revision+'|'+evolution.cardId,hex='',h,i,j;
        for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}hex+=('00000000'+h.toString(16)).slice(-8);}
        newCard.id=hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-8'+hex.slice(17,20)+'-'+hex.slice(20);
        if(s.userCardList.some(function(c){return c.id===newCard.id || c.cardId===next.cardId && c.enabled;}))throw Error('evolution_card_already_exists');
        newCard.cardId=next.cardId;newCard.displayCardId=next.cardId;newCard.level=1;newCard.experience=0;
        newCard.createdAt=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
        ['attack','defense','hp'].forEach(function(k){newCard[k]=evolution.stats[k];});
        for(i=1;i<=6;i++)newCard['customized'+i]=false;
        card.enabled=false;s.userCardList.push(newCard);chara.userCardId=newCard.id;
        if(chara.commandVisualType==='CHARA')chara.commandVisualId=next.miniCharaNo;
        else if(chara.commandVisualType==='CARD')chara.commandVisualId=next.cardId;
        else throw Error('unsupported_character_visual_type');
        if(s.gameUser.leaderId===oldId)s.gameUser.leaderId=newCard.id;
        var decks=[];
        s.userDeckList.forEach(function(deck){var changed=false;Object.keys(deck).forEach(function(k){
          if((/^userCardId\d+$/.test(k)||k==='questEpisodeUserCardId')&&deck[k]===oldId){deck[k]=newCard.id;changed=true;}
        });if(changed)decks.push(deck);});
        s.gameUser.riche-=evolution.cost;s.userTotalForces.totalForces+=evolution.forceDelta;
        response.gameUser=hydrate('gameUser',s.gameUser,catalog);
        response.userCardList=hydrate('userCardList',[card,newCard],catalog);
        response.userCharaList=hydrate('userCharaList',[chara],catalog);
        response.userDeckList=hydrate('userDeckList',decks,catalog);
        response.evolution={current:{cardId:card.cardId,attr:definition.attributeId,rarity:Number(definition.rank.slice(-1))},
          result:{cardId:next.cardId,attr:next.attributeId,rarity:Number(next.rank.slice(-1))},giftIdList:evolution.giftIds};
        magiaTrialUnlock(s,catalog,newCard,chara,response);
      }
      if(!growth.integer(s.userTotalForces.totalForces)||s.userTotalForces.totalForces<0)throw Error('invalid_total_forces');
      response.userTotalForces=clone(s.userTotalForces);
      missions.advance(saved.profile,profile,catalog,{action:path.slice(-7)==='/evolve'?'evolve':'customize'},now(),response,hydrate);
      save(id,profile,saved.revision);return ok(response);
    }
    // 103305's five special teams are owned independently of ordinary formations.
    // Formation.js saves missing teams together; DeckFormation moves a member by
    // posting both affected teams in the SAME userDeck/bulkSave request.
    function secondPartDeck(saved,id,catalog,path,params,requests) {
      function type(k){return Number(k)>=101 && Number(k)<=105;}
      if(!Array.isArray(requests)||!requests.some(function(r){return r&&type(r.deckType);}))return null;
      var p=saved.profile,s=p.state,owner=s.gameUser.userId,entry=secondPartOpeningEntry,
          section=catalog.tables.section[103305],changed={},proposed={},touched=[],old=s.userDeckList||[];
      function rows(list,key,value){return (list||[]).filter(function(r){return r&&r[key]===value;});}
      function owned(list,key,value,why){
        var found=rows(list,key,value);
        if(found.length!==1||found[0].userId!==owner)throw Error(why);
        return found[0];
      }
      if(!entry||entry.id!==id||entry.owner!==owner||entry.rev!==saved.revision||s.gameUser.isWhcmClear!==true||
        !section||section.secret!=='eP5wU'||section.genericId!==33||section.genericIndex!==5||section.questType!=='MAIN'||
        p.battleSession||p.scene0Session||s.gameUser.userQuestBattleResultId)throw Error('second_part_deck_context_changed');
      var sec=owned(s.userSectionList,'sectionId',103305,'second_part_deck_section');
      if(sec.canPlay!==true||sec.cleared!==false||requests.length>5||
          (path!=='/magica/api/userDeck/save'&&path!=='/magica/api/userDeck/bulkSave'))throw Error('second_part_deck_scope');
      old.forEach(function(d){if(!type(d.deckType))return;
        if(typeof d.deckType!=='number'||d.userId!==owner||proposed[d.deckType])throw Error('second_part_deck_owner');
        proposed[d.deckType]=d;
      });
      requests.forEach(function(r){
        var k=r&&r.deckType;
        if(typeof k!=='number'||Math.floor(k)!==k||!type(k)||changed[k])throw Error('second_part_deck_scope');
        var quest=owned(s.userQuestBattleList,'questBattleId',1033050+(k-100),'second_part_deck_quest');
        if(quest.genericValue==='CONQUERED')throw Error('second_part_conquered_deck_locked');
        // The head team may be prepared while the head itself is still locked.
        var a=r.userCardIds,positions=r.questPositionIds,pieces=r.userPieceIdLists;
        if(!Array.isArray(a)||a.length>5||!Array.isArray(positions)||positions.length!==a.length||
          !Array.isArray(pieces)||pieces.length!==a.length||!r.formationSheetId)throw Error('invalid_second_part_deck_shape');
        Object.keys(r).forEach(function(key){if(['timeStamp','deckType','formationSheetId','name','userCardIds','questPositionIds','userPieceIdLists','episodeUserCardId','switchNpcFlagList','switchNpcEventId','rentalPieceSetIdList','questPositionHelper'].indexOf(key)<0)throw Error('invalid_second_part_deck_parameter');});
        if(r.questPositionHelper!=null||r.switchNpcEventId!=null||[r.switchNpcFlagList,r.rentalPieceSetIdList].some(function(l){return l!=null&&(!Array.isArray(l)||l.length>10||l.some(function(x){return x!=null;}));}))throw Error('second_part_deck_special_member');
        owned(s.userFormationSheetList,'formationSheetId',r.formationSheetId,'unowned_formation');
        var sheet=catalog.tables.formationSheet[r.formationSheetId],row=Object.assign({},proposed[k]||{}),
          seenPos={},seenPiece=Object.create(null);
        Object.keys(row).forEach(function(key){if(/^(userCardId|questPositionId|userPieceId|rentalPieceSetId|switchNpcFlag)\d+$/.test(key)||['questEpisodeUserCardId','questPositionHelper','switchNpcEventId','formationSheet'].indexOf(key)>=0)delete row[key];});
        if(!proposed[k])row.createdAt=contentTime();
        row.userId=owner;row.deckType=k;row.formationSheetId=r.formationSheetId;if(typeof r.name==='string')row.name=r.name;
        if(r.episodeUserCardId!=null&&r.episodeUserCardId!==''){
          if(a.indexOf(r.episodeUserCardId)<0)throw Error('invalid_episode_card');row.questEpisodeUserCardId=r.episodeUserCardId;
        }
        a.forEach(function(cid,i){
          var card=owned(s.userCardList,'id',cid,'invalid_deck_card'),cm=catalog.tables.card[card.cardId],pos=positions[i],mem=pieces[i];
          if(!cm||!cid||card.enabled!==true||owned(s.userCharaList,'charaId',cm.charaNo,'invalid_deck_chara').userCardId!==cid)throw Error('invalid_deck_card');
          if(!sheet||typeof pos!=='number'||pos%1||pos<1||pos>9||sheet['placeSkillId'+pos]==null||seenPos[pos])throw Error('invalid_second_part_position');
          seenPos[pos]=true;row['userCardId'+(i+1)]=cid;row['questPositionId'+(i+1)]=pos;
          if(!Array.isArray(mem)||mem.length>4||mem.length>card.revision+1)throw Error('piece_slot_locked');
          var defs={},counts={ABILITY:0,SKILL:0};
          mem.forEach(function(pid,j){var u=owned(s.userPieceList,'id',pid,'unowned_deck_piece'),m=catalog.tables.piece[u.pieceId];
            if(!m||u.archive!==0||seenPiece[pid]||defs[u.pieceId]||!OWN.call(counts,m.pieceType)||++counts[m.pieceType]>2||
              m.pieceKind==='REINFORCEMENT'||m.pieceKind==='LIMIT_BREAK'||(m.attributeId!=='ALL'&&m.attributeId!==cm.attributeId)||
              (m.charaList&&m.charaList.length&&!m.charaList.some(function(v){return v.charaId===cm.charaNo;})))throw Error('invalid_second_part_piece');
            seenPiece[pid]=true;defs[u.pieceId]=true;row['userPieceId0'+(i+1)+(j+1)]=pid;
          });
        });
        changed[k]=true;proposed[k]=row;touched.push(row);
      });
      var members=Object.create(null);
      Object.keys(proposed).forEach(function(k){for(var i=1;i<=10;i++){var cid=proposed[k]['userCardId'+i];if(!cid)continue;
        if(members[cid]&&(changed[k]||changed[members[cid]]))throw Error('second_part_member_already_assigned');members[cid]=k;
      }});
      var updated=old.map(function(d){return changed[d.deckType]?proposed[d.deckType]:d;});
      touched.forEach(function(d){if(!rows(old,'deckType',d.deckType).length)updated.push(d);});
      var body={resultCode:'success',userDeckList:hydrate('userDeckList',touched,catalog)};
      if(settlement.requestKey(updated)!==settlement.requestKey(old)){
        var raw=store.load(id);if(raw.revision!==saved.revision)throw Error('second_part_deck_context_changed');
        var next=Object.assign({},raw.profile,{state:Object.assign({},raw.profile.state,{userDeckList:updated})});
        // Preserve the ordinary deck action's existing 'equip a memoria' mission:
        // only the player's actual equipment actions qualify, never a bare team.
        if(touched.some(function(d){return Object.keys(d).some(function(k){return /^userPieceId\d+$/.test(k)&&d[k];});})){
          next=projectionCopy(next);
          missions.advance(raw.profile,next,catalog,{action:'deck',decks:touched},now(),body,hydrate);
        }
        entry.rev=store.save(id,next,saved.revision)||saved.revision+1;
      }
      return ok(body);
    }

    function deck(saved, id, catalog, path, params) {
      var mirrorDeck=secondPartDeck(saved,id,catalog,path,params,path.slice(-4)==='save'?[params]:params.userDeckList);if(mirrorDeck)return mirrorDeck;
      var profile = projectionCopy(saved.profile), s = profile.state;
      var missionReply={};
      var requests = path.slice(-4) === 'save' ? [params] : params.userDeckList;
      if (!Array.isArray(requests) || !requests.length) throw Error('invalid_deck_payload');
      requests.forEach(function (request) {
        if (!request || !Array.isArray(request.userCardIds) || request.userCardIds.length > 10) throw Error('invalid_deck_cards');
        var seen = {};
        request.userCardIds.forEach(function (cardId) {
          if (cardId === null || cardId === '') return;
          if (seen[cardId] || !s.userCardList.some(function (c) { return c.id === cardId && c.enabled === true; })) throw Error('invalid_deck_card');
          seen[cardId] = true;
        });
        if (!s.userFormationSheetList.some(function (r) { return r.formationSheetId === request.formationSheetId; })) throw Error('unowned_formation');
        if (request.episodeUserCardId && !seen[request.episodeUserCardId]) throw Error('invalid_episode_card');
        (request.userPieceIdLists || []).forEach(function (pieces) {
          (pieces || []).forEach(function (pieceId) {
            var ownedPiece=(s.userPieceList||[]).filter(function(p){return p.id===pieceId;})[0];
            if(pieceId&&!ownedPiece)throw Error('unowned_deck_piece');
            var pieceMaster=ownedPiece&&catalog.tables.piece[String(ownedPiece.pieceId)];
            if(pieceMaster&&(pieceMaster.pieceKind==='REINFORCEMENT'||pieceMaster.pieceKind==='LIMIT_BREAK'))throw Error('upgrade_material_not_equipment');
          });
        });
      });
      var deckValidationError=null;
      var runtime = core.createRuntime({adapter:{
        load:function () { return {userDeckList:s.userDeckList,formationSheets:catalog.tables.formationSheet}; },
        save:function (normalized) {
          s.userDeckList = Object.keys(normalized.decks).map(function (key) {
            var row = clone(normalized.decks[key].__row); row.userId = s.gameUser.userId;delete row.formationSheet; return row;
          });
          try { if(extermination.enabled(catalog))extermination.validateDecks(saved.profile,profile,catalog,requests,now()); }
          catch(e){deckValidationError=e;throw e;}
          hydrate('userDeckList',s.userDeckList,catalog);
          missions.advance(saved.profile,profile,catalog,{action:'deck',decks:s.userDeckList.filter(function(d){return requests.some(function(r){return r.deckType===d.deckType;});})},now(),missionReply,hydrate);
          save(id,profile,saved.revision);return true;
        }
      }});
      var result = runtime.dispatch('POST',path,params);
      if(deckValidationError)throw deckValidationError;
      if (result.status !== 200) return failure(result.body.error || 'deck_save_failed',result.status);
      result.body.userDeckList.forEach(function (r) { r.userId = s.gameUser.userId; });
      Object.keys(missionReply).forEach(function(k){result.body[k]=missionReply[k];});
      return result;
    }
    function cleared(state,qid){return (state.userQuestBattleList||[]).some(function(q){return q.questBattleId===qid&&q.cleared===true;});}
    // The 2019 1-1 recording shows ordinary supports and NPC 162 together.
    // Listing uses the actual profile/date-gated cards; no NPC data or saved rows are synthesized.
    function nanohaFirstSupportOpening(profile){
      var page=singleRaidKnownPoints.display1063(profile,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());
      var cap=page&&page.body&&page.body.offlineNanohaFirst;
      return !!(cap&&cap.eventId===1063&&cap.mode==='opening'&&cap.points.length===1&&cap.points[0].sectionId===506301&&cap.points[0].source==='opening');
    }
    function support(state,catalog,params){
      var reply=page(state,catalog,params,true,undefined,true),requested=params.strNpcHelpIds;
      // The retail support picker reads POINT_UP via campaignParse; campaign
      // 1050's YELL_MAIN applies to MAIN, never to DAILYTOWER or the other modes.
      var expiry=state.gameUser.startdashCampaignExpiredAt,ec=catalog.battle&&catalog.battle.economy;
      if(ec&&ec.startdashRates&&expiry&&now()<Date.parse(expiry.replace(/\//g,'-').replace(' ','T')+'Z')){
        var map={},pairs=[];
        ['EXPC_MAIN','EP_MAIN','CC_MAIN','EXPP_MAIN','YELL_MAIN'].forEach(function(k){
          var v=ec.startdashRates[k];if(typeof v==='number'&&v>=0){map[k]=String(v);pairs.push(k+'='+v);}
        });
        if(map.YELL_MAIN)reply.body.campaignList.push({id:1050,campaignType:'POINT_UP',parameters:pairs.join(','),parameterMap:map,startAt:state.gameUser.createdAt,endAt:expiry});
      }
      reply.body.npcHelpList=[];reply.body.switchNpcList=[];reply.body.supportUserList=[];
      delete reply.body.cnSoloQuestBattleId;delete reply.body.cnSoloSupportPreferred;
      var soloId=params._offlineSupportQuestId,soloMaster=Number.isSafeInteger(soloId)&&catalog.tables.questBattle[soloId],soloRoot=soloMaster&&catalog.battle&&catalog.battle.quests[soloId];
      if(soloRoot){
        var soloWon=cleared(state,soloId);
        if(!soloRoot.phasePolicy||soloWon){
          var soloDef=settlement.definitionForPhase(catalog,soloMaster,soloWon,state);
          if(battle.canGoWithoutSupport(state,catalog,soloMaster,soloDef)){reply.body.cnSoloQuestBattleId=soloId;if(catalog.soloQuestSupport===true)reply.body.cnSoloSupportPreferred=true;}
        }
      }
      Object.keys(params).filter(function(k){return /^strSwitchNpcId/.test(k);}).forEach(function(k){
        var tower=catalog.dailyTower,d=tower&&tower.switchCharacter;
        if(k!=='strSwitchNpcId1'||params[k]!=='364'||!d||d.policy!=='original-dailytower-switch-1218-v1')throw Error('unsupported_switch_npc');
        // A read projection does not grant a card or mutate the owned deck.
        var web=clone(d.web),owned=(state.userCharaList||[]).filter(function(x){return x.charaId===d.charaId&&x.userId===state.gameUser.userId;});
        web.userCharaList[0].userCardId=owned.length===1?owned[0].userCardId:'offline-switch-npc-364';
        reply.body.switchNpcList.push(web);
      });
      function localSupport(allowed){
        var local=catalog.battle && catalog.battle.localHelpers || {};
        Object.keys(local).forEach(function(id){
          var helper=local[id];
          if(allowed&&allowed.indexOf(id)<0)return;
          if(!profiles.localSupportAccess(state,catalog,helper,contentTime()))return;
          var web=battle.supportWeb(state,catalog,helper,contentTime(),hydrate);web.lastAccessDate=reply.body.currentTime;
          reply.body.supportUserList.push(web);
        });
        battle.slotHelpers(state,catalog,allowed,contentTime()).forEach(function(h){
          var web=battle.supportWeb(state,catalog,h,contentTime(),hydrate);
          if(web.userCardList.length)reply.body.supportUserList.push(web);
        });
      }
      if(String(params._offlineSupportQuestId)==='5109121'){
        if(!dzRerunBound(currentProfile,null,true)||params.regularEventId!=null||(params.eventId!=null&&String(params.eventId)!=='1109')||(params.sectionId!=null&&String(params.sectionId)!=='510912')||(params.questBattleId!=null&&String(params.questBattleId)!=='5109121')||(requested!=null&&requested!=='')||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);}))throw Error('daze1109_area2_support_locked');
        localSupport();return reply;
      }
      if(String(params._offlineSupportQuestId)==='5109111'){if(!dzRerunBound(currentProfile,null)||(requested!=null&&requested!=='')||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);}))throw Error('daze1109_first_support_locked');localSupport();return reply;}
      if(String(params._offlineSupportQuestId)==='5008111'){if(!dzFirstBound(currentProfile,null)||(requested!=null&&requested!=='')||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);}))throw Error('daze1008_first_support_locked');localSupport();return reply;}
      if(params._offlineSupportQuestId===5072011){if(!cross1072Ready(currentProfile)||(requested||'')!==''&&requested!=='144'||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);}))throw Error('cross1072_support_unavailable');localSupport();return reply;}
      if(params._offlineSupportQuestId===5061021){
        if(!bell1061SecondReady(currentProfile,true)||(requested||'')!==''&&requested!=='131'||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);}))throw Error('bell1061_second_support_locked');
        // 131 is optional; its original web/native object is not in this catalog. Offer only the owner's actual available helpers.
        localSupport();return reply;
      }
      if(params._offlineSupportQuestId===5061011){if(!bell1061Ready(currentProfile,true)||requested!==undefined&&requested!==''||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);}))throw Error('bell1061_support_unavailable');localSupport();return reply;}
      if(catalog.rebel1065Encounters&&catalog.rebel1065Encounters.quests[params._offlineSupportQuestId]){
        var bound=singleRaidKnownPoints.rebel1065Allowed(currentProfile,catalog,params._offlineSupportQuestId,contentTime());
        if(!bound||(requested||'')!==(bound.master.npcHelpId||'')||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);}))throw Error('rebel1065_support_context_unavailable');
        localSupport();return reply;
      }
      if(params._offlineSupportQuestId===5101011){
        if(requested!=='166'||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);})||!singleRaidKnownPoints.rebelFirstAdmitted(currentProfile,contentTime()))throw Error('rebel_first_support_context_unavailable');
        localSupport();return reply;
      }
      if(params._offlineSupportQuestId===5096011||params._offlineSupportQuestId===5096021||([5096041,5096042,5096043].indexOf(params._offlineSupportQuestId)>=0)){
        var a12=params._offlineSupportQuestId===5096021,a21=([5096041,5096042,5096043].indexOf(params._offlineSupportQuestId)>=0),sid1096=a21?509604:a12?509602:509601,admit1096=a21?singleRaidKnownPoints.rerun1096Area21:a12?singleRaidKnownPoints.rerun1096Second:singleRaidKnownPoints.rerun1096Opening;
        if((a21?requested!=null&&requested!=='':requested!=='162')||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);})||!admit1096(currentProfile,catalog,contentTime(),false,a21?params._offlineSupportQuestId:undefined))throw Error('nanoha1096_support_context_unavailable');
        // DeckFormationUtil uses this original section even after a successful
        // first start to select the native result and retire URLs. Page-model
        // GET hydrates the WebView collection; no progress is granted by a read.
        var archived1096=catalog.singleRaidArchiveMasters.editions[1096].section[sid1096],
            existing1096=(state.userSectionList||[]).filter(function(v){return v.sectionId===sid1096;})[0],
            projected1096=existing1096?clone(existing1096):{userId:state.gameUser.userId,sectionId:sid1096};
        if(!archived1096||archived1096.eventId!==1096||archived1096.sectionId!==sid1096||archived1096.questType!=='SINGLERAID')throw Error('nanoha1096_section_master_unavailable');
        projected1096.section=clone(archived1096);
        reply.body.userSectionList=(reply.body.userSectionList||[]).filter(function(v){return v.sectionId!==sid1096;}).concat([projected1096]);
        localSupport();return reply;
      }
      if(params._offlineSupportQuestId===5063011){
        if(requested!=='162'||Object.keys(params).some(function(k){return /^strSwitchNpcId/.test(k);})||!nanohaFirstSupportOpening(currentProfile))
          throw Error('nanoha_first_support_context_unavailable');
        localSupport();return reply;
      }
      if(requested===undefined || requested===''){localSupport();return reply;}
      if(typeof requested!=='string'||!/^\d+(,\d+)*$/.test(requested))throw Error('invalid_npc_help_ids');
      var requestedIds=requested.split(','),optional=false,allowed=[],definitions=catalog.battle&&catalog.battle.quests||{};
      function supportsRequested(def){
        var ids=def.npcHelpIds||(def.npcHelpId?[def.npcHelpId]:[]);
        return requestedIds.every(function(id){return ids.indexOf(Number(id))>=0;});
      }
      function admitOptional(def){
        if(def.optionalNpcSupport!==true||!Array.isArray(def.localSupportIds)||!def.localSupportIds.length)return false;
        def.localSupportIds.forEach(function(id){if(allowed.indexOf(id)<0)allowed.push(id);});return true;
      }
      // The same NPC is optional in some quests and compulsory in others.
      // Bind the list to the selected quest and its SAVED first/repeat phase;
      // another quest's optional flag must not offer an unstartable friend.
      if(params._offlineSupportQuestId!==undefined){
        var qid=params._offlineSupportQuestId,q=catalog.tables.questBattle[String(qid)],definition=definitions[String(qid)];
        if(typeof qid!=='number'||qid%1!==0||!q||!definition)throw Error('invalid_support_quest_context');
        var selected=settlement.definitionForPhase(catalog,q,cleared(state,qid),state),masterIds=String(q.npcHelpId).split(',');
        if(!selected||!requestedIds.every(function(id){return masterIds.indexOf(id)>=0;}))
          throw Error('quest_support_context_mismatch');
        optional=admitOptional(selected);
        // A master can list an NPC whose current native phase is not admitted.
        // Show only this phase's NPC subset (e.g. 1040019: 357/359, not 360).
        var selectedIds=selected.npcHelpIds||(selected.npcHelpId?[selected.npcHelpId]:[]);
        requestedIds=requestedIds.filter(function(id){return selectedIds.indexOf(Number(id))>=0;});
        if(!requestedIds.length&&!optional)throw Error('quest_support_context_mismatch');
        // One uncaptured alternative must not hide other real, valid NPCs.
        // No identity or player is synthesized; the battle validator is intact.
        requestedIds=requestedIds.filter(function(id){return catalog.battle.npcHelpers&&catalog.battle.npcHelpers[id];});
        if(!requestedIds.length&&!optional)throw Error('npc_support_not_available');
      }else{
        // Older clients have no quest context. Only expose friends when EVERY
        // matching playable phase permits them; ambiguity keeps the real NPC.
        var mandatory=false;
        Object.keys(definitions).forEach(function(key){
          var def=definitions[key],q=catalog.tables.questBattle[key];
          if(!q||def.phasePolicy==='repeat-only-v1'&&!cleared(state,Number(key)))return;
          def=settlement.definitionForPhase(catalog,q,cleared(state,Number(key)),state);
          if(!def||!supportsRequested(def))return;
          if(admitOptional(def))optional=true;else mandatory=true;
        });
        if(mandatory){optional=false;allowed=[];}
      }
      if(optional)localSupport(allowed);
      var seen={};requestedIds.forEach(function(id){
        if(seen[id])return;seen[id]=true;
        var npc=catalog.battle && catalog.battle.npcHelpers && catalog.battle.npcHelpers[id];
        if(!npc){if(optional)return;throw Error('npc_support_not_available');}
        if(!profiles.fullAccess(state,catalog)&&!npc.prerequisites.every(function(qid){return cleared(state,qid);})){
          if(optional)return;throw Error('npc_support_locked');
        }
        reply.body.npcHelpList.push(clone(npc.web));
      });return reply;
    }
    function exterminationDispatch(saved,id,catalog,method,path,params){
      if(extermination.enabled(catalog)&&(method==='GET'||method==='POST')&&/^\/magica\/api\/page\/RegularEventExtermination(Top|BattleSelect|BattleConfirm|Formation)$/.test(path)){
        var exPage=page(saved.profile.state,catalog,params,false),exModels=extermination.page(saved.profile,catalog,now());
        Object.keys(exModels).forEach(function(k){exPage.body[k]=exModels[k];});
        ['userSectionList','userQuestBattleList','userDeckList'].forEach(function(k){exPage.body[k]=hydrateOwnedState(k,saved.profile,catalog);});
        return exPage;
      }
      if(extermination.enabled(catalog)&&method==='POST'&&/^\/magica\/api\/regularEvent\/extermination\/(selectDifficulty|unconquered|retire|battle\/start)$/.test(path)){
        var exAction=path.slice(path.lastIndexOf('/')+1),exTx=exAction==='selectDifficulty'?extermination.select(saved,catalog,params,now()):exAction==='unconquered'?extermination.unconquer(saved,catalog,params,now()):exAction==='retire'?extermination.retire(saved,catalog,params,now()):extermination.start(saved,catalog,params,now(),'offline-extermination-'+id+'-'+saved.revision);
        if(exTx.changed)save(id,exTx.profile,saved.revision);return ok(exTx.body);
      }
      if(method==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&extermination.handlesResult(saved.profile,params.userQuestBattleResultId)){
        var exBattle=path==='/magica/api/quest/native/get'?extermination.get(saved,catalog,params,now()):extermination.result(saved,catalog,params,now());
        if(exBattle.changed)save(id,exBattle.profile,saved.revision);return ok(exBattle.body);
      }
      return null;
    }
    // 2019 first edition, before party selection. Session-only proof from this local map.
    // A completed callback records one original adventure row; no item/AP/mission or encounter writes.
    var r1065Ticket=null,r1065Serial=0,r1065Instance=Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
    function r1065Owner(p,cap){
      var st=p.state||{},g=st.gameUser||{},u=st.user||{},pt=cap&&cap.points&&cap.points.length===1&&cap.points[0];
      return typeof g.userId==='string'&&g.userId&&p.kind!=='full-unlock'&&p.contentClock&&p.contentClock.mode==='historical'&&
        ['TU997','TU999'].indexOf(u.tutorialId)>=0&&!openingPending(p)&&!p.scene0Session&&!p.battleSession&&!g.userQuestBattleResultId&&
        cap&&cap.eventId===1065&&(cap.phase===1||cap.phase===2)&&cap.partial===false&&pt&&pt.s===506501&&pt.state==='开放'&&
        (pt.from==='opening'||pt.from==='saved')?g.userId:null;
    }
    function r1065Row(p,uid){
      var arr=p.state.userQuestAdventureList;if(arr==null)return null;if(!Array.isArray(arr))throw Error('invalid_rebel1065_story_history');
      var found=arr.filter(function(r){return r&&r.adventureId==='506501-1_pVS7Z';});if(found.length>1||found.length&&found[0].userId!==uid)throw Error('invalid_rebel1065_owned_story');return found[0]||null;
    }
    function r1065Read(resp,saved,id){
      var p=saved.profile,cap=resp.body&&resp.body.offlineRebel1065,uid=resp.status===200&&r1065Owner(p,cap);if(!uid)return resp;
      if(r1065Row(p,uid)){resp.body.offlineRebelFirstIntro={seen:true};return resp;}
      // A rewound sparse map can look like a first visit. Only offer an intro
      // ticket that the unchanged registration-side view will actually accept.
      var strict=singleRaidKnownPoints.display1065(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());
      if(!strict||r1065Owner(p,strict.body.offlineRebel1065)!==uid)return resp;
      var epoch=p.localStorageEpoch||'',clock=JSON.stringify(p.contentClock),t=r1065Ticket;
      if(!t||t.slot!==id||t.uid!==uid||t.epoch!==epoch||t.clock!==clock||t.rev!==saved.revision){
        t=r1065Ticket={slot:id,uid:uid,epoch:epoch,clock:clock,rev:saved.revision,key:'r1065-'+r1065Instance+'-'+(++r1065Serial)};
      }
      resp.body.offlineRebelFirstIntro={seen:false,story:'506501-1_pVS7Z',ticket:t.key};return resp;
    }
    function r1065Record(saved,id,path,params){
      var t=r1065Ticket,p=saved.profile,story='506501-1_pVS7Z',invalid=function(){return failure('rebel1065_story_context_changed',409);};
      if(!t||params.adventureId!==story||path!=='/magica/api/userQuestAdventure/regist'||Object.keys(params).length!==2||params.offlineRebelFirstTicket!==t.key||
        id!==t.slot||!p.state.gameUser||p.state.gameUser.userId!==t.uid||(p.localStorageEpoch||'')!==t.epoch||JSON.stringify(p.contentClock)!==t.clock)return invalid();
      var view=singleRaidKnownPoints.display1065(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());
      if(!view||r1065Owner(p,view.body.offlineRebel1065)!==t.uid)return invalid();
      var old=r1065Row(p,t.uid);if(old)return ok({resultCode:'success',userQuestAdventureList:[clone(old)]});
      if(t.rev!==saved.revision)return invalid();
      var out=clone(p),row={userId:t.uid,adventureId:story,createdAt:contentTime(),skipped:false};
      if(!out.state.userQuestAdventureList)out.state.userQuestAdventureList=[];out.state.userQuestAdventureList.push(row);
      store.save(id,out,saved.revision);return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
    }
    var b1061Ticket=null,b1061Serial=0,b1061Instance=Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
    function b1061Owner(p,cap){
      var st=p.state||{},g=st.gameUser||{},u=st.user||{},pt=cap&&cap.points&&cap.points.length===1&&cap.points[0];
      return typeof g.userId==='string'&&g.userId&&p.kind!=='full-unlock'&&p.contentClock&&p.contentClock.mode==='historical'&&
        ['TU997','TU999'].indexOf(u.tutorialId)>=0&&!openingPending(p)&&!p.scene0Session&&!p.battleSession&&!g.userQuestBattleResultId&&
        cap&&cap.eventId===1061&&cap.phase===1&&cap.partial===false&&pt&&pt.s===506101&&pt.state==='开放'&&
        (pt.from==='opening'||pt.from==='saved')?g.userId:null;
    }
    var b1061SecondTicket=null;
    function b1061SecondOwner(p,cap){
      var st=p.state||{},g=st.gameUser||{},u=st.user||{},pt=cap&&cap.points&&cap.points.filter(function(x){return x.s===506102;});
      return typeof g.userId==='string'&&g.userId&&p.kind!=='full-unlock'&&p.contentClock&&p.contentClock.mode==='historical'&&
        ['TU997','TU999'].indexOf(u.tutorialId)>=0&&!openingPending(p)&&!p.scene0Session&&!p.battleSession&&!g.userQuestBattleResultId&&
        cap&&cap.eventId===1061&&cap.phase===1&&cap.partial===false&&pt&&pt.length===1&&['saved','documented-gate'].indexOf(pt[0].from)>=0?g.userId:null;
    }
    function b1061Row(p,uid,story){
      var arr=p.state.userQuestAdventureList;if(arr==null)return null;if(!Array.isArray(arr))throw Error('invalid_bell1061_story_history');
      var found=arr.filter(function(r){return r&&r.adventureId===(story||'506101-1');});if(found.length>1||found.length&&found[0].userId!==uid)throw Error('invalid_bell1061_owned_story');return found[0]||null;
    }
    function b1061Pending(p,row,id,uid,key,story){
      var x=p[key];
      return !!(row&&x&&x.version===1&&x.story===story&&x.slot===id&&x.uid===uid&&x.epoch===(p.localStorageEpoch||'')&&x.createdAt===row.createdAt&&typeof x.attempt==='string'&&x.attempt);
    }
    // 2017 Another Daze 1-1 beginner: original helper screen only; no published encounter/drop table.
    function dzFirstBound(p, cap) {
      if(!cap){var r=singleRaidKnownPoints.displayDaze1008(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());cap=r&&r.body.offlineDaze1008;}
      if(!dazeIntroMode(p,cap)||p.offlineDaze1008OpeningPending||!cap.points.some(function(v){return v.label==='1-1'&&v.sectionId===500811;}))return false;
      var st=p.state,uid=st.gameUser.userId,ls=st.userQuestAdventureList||[];
      function seen(s){var a=ls.filter(function(v){return v&&v.adventureId===s;});return a.length===1&&a[0].userId===uid;}
      return seen('510081-0')&&seen('510081-1')&&!(st.userQuestBattleList||[]).some(function(v){return v&&v.questBattleId===5008111&&v.canPlay===false;})&&!(st.userEventSingleRaidPointList||[]).some(function(v){return v&&v.point&&v.point.sectionId===500811&&v.point.startStory!=null&&v.point.startStory!=='510081-1';});
    }
    function dzFirstOffer(p,id,cap){
      if(!dzFirstBound(p,cap))return null;
      var cat=options.catalogs[id],rows=cat.battle&&cat.battle.localHelpers||{},available=Object.keys(rows).some(function(k){return profiles.localSupportAccess(p.state,cat,rows[k],contentTime());});
      return {mode:'support-readonly',available:available,quest:{"addDropItemId":"EVENT_SINGLERAID_1008_EXCHANGE_1","addDropLotArr":"0,800,100,100","addDropLotMap":{"0":0,"1":800,"2":100,"3":100},"addDropNum":1,"ap":5,"baseBondsPt":25,"bgm":"bgm01_battle02","bossBgm":"bgm01_battle02","cardExp":15,"consumeType":"NORMAL","difficulty":20,"eventId":1008,"exp":40,"limitTurn":99,"mission1":"HP_50","mission2":"ACTION_3","mission3":"NOT_CONTINUE","missionMaster1":{"condition":50,"description":"通关时全队总剩余 HP ≥ 50%","missionCode":"HP"},"missionMaster2":{"condition":3,"description":"3 回合内通关","missionCode":"ACTION"},"missionMaster3":{"condition":0,"description":"不续关通关","missionCode":"NOT","missionSubCode":"CONTINUE"},"missionRewardCode":"ITEM_PRESENTED_MONEY_1","parameter":"WAVE_LIMIT_DROP=100801","parameterMap":{"WAVE_LIMIT_DROP":"100801"},"placeId":"47103","questBattleId":5008111,"riche":250,"sectionId":500811,"sectionIndex":1,"waveEnemyAttributeIdList":["FIRE"]}};
    }
    // 2020 rerun 1-1 beginner: record-backed roster only; no battle or reward master is registered.
    // Rerun Memory 01: the installed 3323 file and the catalog's event 1109 first archive story.
    // Only issue a nonpersistent attempt for an untouched first area with no rerun progress in an eligible ordinary slot.
    var dzMemoryTicket=null,dzMemorySeq=0,dzMemoryKey='510911-1_RK87H';
    function dzMemoryFresh(p,id,cap){
      if(['new','imported-progress','halfway'].indexOf(p.kind)<0||!p.contentClock||p.contentClock.mode!=='historical'||!cap||cap.points.length!==1||cap.points[0].state!=='progress'||!dzRerunBound(p,cap,false))return false;
      var s=p.state,u=s.gameUser.userId,h=s.userQuestAdventureList||[],catalog=options.catalogs[id],gs=catalog&&catalog.storyCollection&&catalog.storyCollection.eventStoryList;
      if(!Array.isArray(h)||!Array.isArray(gs)||!gs.some(function(g){return g.eventId===1109&&g.eventType==='SINGLERAID'&&g.storyList[1]&&g.storyList[1].storyIds===dzMemoryKey;}))return false;
      if(h.some(function(r){return r&&(r.eventId===1109||/^5109\d\d-/.test(r.adventureId||'')&&(r.adventureId!=='510901-0'||r.userId!==u));}))return false;
      return !['userSectionList','userQuestBattleList','userEventSingleRaidPointList'].some(function(k){return (s[k]||[]).some(function(r){
        if(!r)return false;var b=r.section||r.questBattle||r.point||{};return r.eventId===1109||b.eventId===1109||/^5109\d{2,3}$/.test(r.sectionId||r.questBattleId||b.sectionId||'');
      });});
    }
    function dzMemoryOffer(saved,id,cap){
      if(!dzMemoryFresh(saved.profile,id,cap))return;
      var p=saved.profile,t=dzMemoryTicket,uid=p.state.gameUser.userId,epoch=p.localStorageEpoch||'',clock=JSON.stringify(p.contentClock);
      if(!t||t.slot!==id||t.uid!==uid||t.epoch!==epoch||t.rev!==saved.revision||t.clock!==clock)t=dzMemoryTicket={slot:id,uid:uid,epoch:epoch,rev:saved.revision,clock:clock,key:b1061Instance+'-dz1109-'+(++dzMemorySeq)};
      cap.firstMemory={story:dzMemoryKey,sectionId:510911,ticket:t.key};
    }
    function dzMemoryWrite(saved,id,path,params){
      var p=saved.profile,t=dzMemoryTicket,action=params.offlineDazeMemoryAction,fail=function(){return failure('daze1109_memory_context_changed',409);};
      if(!t||path!=='/magica/api/userQuestAdventure/regist'||Object.keys(params).length!==4||t.slot!==id||!p.state.gameUser||t.uid!==p.state.gameUser.userId||t.clock!==JSON.stringify(p.contentClock)||t.epoch!==(p.localStorageEpoch||'')||params.adventureId!==dzMemoryKey||params.sectionId!==510911||params.offlineDazeMemoryTicket!==t.key||(action!=='prepare'&&action!=='played'))return fail();
      if(t.done&&action==='played'&&saved.revision===t.post)return ok({resultCode:'success',offlineDazeMemoryPlayed:true});
      if(t.done||t.rev!==saved.revision)return fail();
      var r=singleRaidKnownPoints.displayDaze1109(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());
      if(!r||!r.body||!dzMemoryFresh(p,id,r.body.offlineDaze1109))return fail();
      if(action==='prepare'){t.started=true;return ok({resultCode:'success',offlineDazeMemoryPrepared:true});}
      if(!t.started)return fail();
      var out=Object.assign({},p),row={userId:t.uid,adventureId:dzMemoryKey,createdAt:contentTime(),skipped:false};
      out.state=Object.assign({},p.state);out.state.userQuestAdventureList=(p.state.userQuestAdventureList||[]).slice();
      out.state.userQuestAdventureList.push(row);t.post=store.save(id,out,saved.revision)||saved.revision+1;t.done=true;
      return ok({resultCode:'success',offlineDazeMemoryPlayed:true,userQuestAdventureList:[clone(row)]});
    }
    function dzRerunBound(p,cap,second){
      if(!cap){var r=singleRaidKnownPoints.displayDaze1109(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());cap=r&&r.body.offlineDaze1109;}
      var st=p.state,owner=st.gameUser&&st.gameUser.userId,selection=p.activityOverride&&p.activityOverride.ordinarySelectionId;
      if(!cap||cap.eventId!==1109||cap.schema!=='daze-rerun/1'||cap.maxChapter<1||cap.partial||!owner||!st.user||['TU997','TU999'].indexOf(st.user.tutorialId)<0||openingPending(p)||p.battleSession||p.scene0Session||st.gameUser.userQuestBattleResultId||selection&&selection!=='auto')return false;
      var section=second?510912:510911,quest=second?5109121:5109111,label=second?'1-2':'1-1';
      return cap.points.some(function(v){return v.label===label&&v.sectionId===section;})&&!(st.userQuestBattleList||[]).some(function(v){return v&&v.questBattleId===quest&&v.canPlay===false;});
    }
    function dzRerunOffer(p,id,cap,second){
      if(!dzRerunBound(p,cap,second))return null;
      var cat=options.catalogs[id],rows=cat.battle&&cat.battle.localHelpers||{};
      return {mode:'support-readonly',available:Object.keys(rows).some(function(k){return profiles.localSupportAccess(p.state,cat,rows[k],contentTime());}),quest:second?{"eventId":1109,"questBattleId":5109121,"sectionId":510912,"sectionIndex":1,"questBattleType":"NORMAL","ap":8,"difficulty":30,"limitTurn":99,"waveEnemyAttributeIdList":["WATER"],"mission1":"HP_50","mission2":"ACTION_25","mission3":"NOT_CONTINUE","missionMaster1":{"description":"通关时全队总剩余 HP ≥ 50%"},"missionMaster2":{"description":"25 回合内通关"},"missionMaster3":{"description":"不续关通关"}}:{"eventId":1109,"questBattleId":5109111,"sectionId":510911,"sectionIndex":1,"questBattleType":"NORMAL","ap":8,"difficulty":30,"limitTurn":99,"waveEnemyAttributeIdList":["FIRE"],"mission1":"HP_50","mission2":"ACTION_25","mission3":"NOT_CONTINUE","missionMaster1":{"description":"通关时全队总剩余 HP ≥ 50%"},"missionMaster2":{"description":"25 回合内通关"},"missionMaster3":{"description":"不续关通关"}}};
    }
    var dzAreaTicket=null,dzAreaSerial=0;
    function dzAreaMode(p,cap){
      var mode=dazeIntroMode(p,cap),uid=p.state.gameUser&&p.state.gameUser.userId,ls=p.state.userQuestAdventureList||[],z='510081-0',story='510081-1';
      if(!mode||p.offlineDaze1008OpeningPending||!cap.points.some(function(x){return x&&x.label==='1-1'&&x.sectionId===500811;}))return '';
      if(ls.some(function(x){return x&&(x.adventureId===story||x.adventureId===z&&x.userId!==uid);}))return '';
      if((p.state.userEventSingleRaidPointList||[]).some(function(x){var pt=x&&x.point;return pt&&pt.sectionId===500811&&pt.startStory!=null&&pt.startStory!==story;}))return '';
      if(mode==='first'&&!b1061Row(p,uid,z))return '';
      return mode;
    }
    function dzAreaOffer(saved,id,cap){
      var p=saved.profile,mode=dzAreaMode(p,cap);if(!mode)return null;
      var uid=p.state.gameUser.userId,clock=JSON.stringify(p.contentClock),t=dzAreaTicket;
      if(!t||t.slot!==id||t.uid!==uid||t.epoch!==(p.localStorageEpoch||'')||t.clock!==clock||t.rev!==saved.revision)t=dzAreaTicket={slot:id,uid:uid,epoch:p.localStorageEpoch||'',clock:clock,rev:saved.revision,key:'daze1008-area-'+b1061Instance+'-'+(++dzAreaSerial)};
      return {story:'510081-1',sectionId:500811,mode:mode,ticket:t.key};
    }
    function dzAreaWrite(saved,id,path,params){
      var t=dzAreaTicket,p=saved.profile,story='510081-1',action=params.offlineDazeAreaAction,ack=action==='played',bad=function(){return failure('daze1008_area_context_changed',409);};
      if(!t||t.key!==params.offlineDazeAreaTicket||params.adventureId!==story||params.sectionId!==500811||(!ack&&action!=='prepare')||Object.keys(params).length!==4||path!=='/magica/api/userQuestAdventure/regist'||t.slot!==id||t.uid!==p.state.gameUser.userId||t.clock!==JSON.stringify(p.contentClock)||t.epoch!==(p.localStorageEpoch||''))return bad();
      if(ack&&t.done&&saved.revision===t.post)return ok({resultCode:'success',offlineDazeAreaPlayed:true});
      if(t.rev!==saved.revision||t.done)return bad();
      var r=singleRaidKnownPoints.displayDaze1008(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());if(!r||!r.body||!dzAreaMode(p,r.body.offlineDaze1008))return bad();
      if(!ack){t.started=true;return ok({resultCode:'success',offlineDazeAreaPrepared:true});}
      if(!t.started)return bad();var out=clone(p),row={userId:t.uid,adventureId:story,createdAt:contentTime(),skipped:false};if(!out.state.userQuestAdventureList)out.state.userQuestAdventureList=[];out.state.userQuestAdventureList.push(row);t.post=store.save(id,out,saved.revision)||saved.revision+1;t.done=true;var intro=dazeIntroRead(r,{profile:out,revision:t.post},id),body={resultCode:'success',offlineDazeAreaPlayed:true,userQuestAdventureList:[clone(row)]};var offer=dzFirstOffer(out,id,r.body.offlineDaze1008);if(offer)body.offlineDazeFirstHelpers=offer;if(intro.body.offlineDazeOpening)body.offlineDazeOpening=intro.body.offlineDazeOpening;return ok(body);
    }

    var dazeIntroTicket=null,dazeIntroSerial=0;
    function dazeIntroMode(p,cap){
      if(!cap||cap.eventId!==1008||!(cap.maxChapter>=1&&cap.maxChapter<=9)||cap.partial||!p.state.gameUser||typeof p.state.gameUser.userId!=='string'||!p.state.gameUser.userId||!p.state.user||['TU997','TU999'].indexOf(p.state.user.tutorialId)<0||p.kind==='full-unlock'||openingPending(p)||p.battleSession||p.scene0Session||p.state.gameUser.userQuestBattleResultId)return '';
      var h=p.state.userQuestAdventureList||[],uid=p.state.gameUser.userId;if(!Array.isArray(h))return '';
      var op=h.filter(function(v){return v&&v.adventureId==='510081-0';});if(op.length>1||op.length&&op[0].userId!==uid)return '';
      var traces=['userSectionList','userQuestBattleList','userEventSingleRaidPointList'].some(function(key){var arr=p.state[key];return Array.isArray(arr)&&arr.some(function(v){if(!v)return false;var child=v.section||v.questBattle||v.point||{};return v.eventId===1008||child.eventId===1008||/^5008\d{2,3}$/.test(v.sectionId||v.questBattleId||'');});});
      return p.kind==='new'&&cap.points.length===1&&cap.points[0].label==='1-1'&&cap.points[0].sectionId===500811&&cap.points[0].state==='progress'&&!traces&&!h.some(function(v){return v&&(v.eventId===1008||(/^51008\d-/.test(v.adventureId)&&v.adventureId!=='510081-0'));})?'first':'choice';
    }
    function dazeIntroPending(v,id,p){return v&&v.version===1&&v.story==='510081-0'&&v.slot===id&&v.uid===p.state.gameUser.userId&&v.epoch===(p.localStorageEpoch||'')&&typeof v.attempt==='string'&&!!v.attempt&&typeof v.createdAt==='string';}
    function dazeIntroRead(resp,saved,id){
      if(!resp||!resp.body)return resp;var p=saved.profile,mode=dazeIntroMode(p,resp.body.offlineDaze1008);if(!mode)return resp;
      var uid=p.state.gameUser.userId,story='510081-0',row=b1061Row(p,uid,story),pending=p.offlineDaze1008OpeningPending;
      if(pending!=null&&(!dazeIntroPending(pending,id,p)||row))return resp;
      if(row){resp.body.offlineDazeOpening={seen:true};return resp;}
      var attempt=pending?pending.attempt:null,t=dazeIntroTicket,epoch=p.localStorageEpoch||'',clock=JSON.stringify(p.contentClock);
      if(!t||t.slot!==id||t.uid!==uid||t.epoch!==epoch||t.clock!==clock||(t.rev!==saved.revision&&t.post!==saved.revision)||t.attempt!==attempt)t=dazeIntroTicket={slot:id,uid:uid,epoch:epoch,clock:clock,rev:saved.revision,attempt:attempt,key:'daze1008-open-'+b1061Instance+'-'+(++dazeIntroSerial)};
      resp.body.offlineDazeOpening={seen:false,pending:!!pending,entry:pending?'resume':mode,story:story,ticket:t.key};return resp;
    }
    function dazeIntroWrite(saved,id,path,params){
      var p=saved.profile,t=dazeIntroTicket,story='510081-0',key='offlineDaze1008OpeningPending',ack=params.offlineDazeOpeningAction==='played',bad=function(){return failure('daze1008_opening_context_changed',409);};
      if(!t||params.adventureId!==story||path!=='/magica/api/userQuestAdventure/regist'||Object.keys(params).length!==(ack?3:2)||params.offlineDazeOpeningTicket!==t.key||t.slot!==id||t.uid!==p.state.gameUser.userId||t.epoch!==(p.localStorageEpoch||'')||t.clock!==JSON.stringify(p.contentClock)||(t.rev!==saved.revision&&t.post!==saved.revision))return bad();
      var v=singleRaidKnownPoints.displayDaze1008(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());if(!v||!v.body||!dazeIntroMode(p,v.body.offlineDaze1008))return bad();
      var pending=p[key],row=b1061Row(p,t.uid,story),out;
      if(row){if(pending||!ack||!t.done)return bad();return ok({resultCode:'success',offlineDazeOpeningPlayed:true,userQuestAdventureList:[clone(row)]});}
      if(pending!=null){
        if(!dazeIntroPending(pending,id,p)||pending.attempt!==t.attempt)return bad();
        if(!ack)return ok({resultCode:'success',offlineDazeOpeningPrepared:true});
        out=clone(p);delete out[key];row={userId:t.uid,adventureId:story,createdAt:contentTime(),skipped:false};if(!out.state.userQuestAdventureList)out.state.userQuestAdventureList=[];out.state.userQuestAdventureList.push(row);t.post=store.save(id,out,saved.revision)||saved.revision+1;t.done=true;
        var reply={resultCode:'success',offlineDazeOpeningPlayed:true,userQuestAdventureList:[clone(row)]},area=dzAreaOffer({profile:out,revision:t.post},id,v.body.offlineDaze1008);if(area)reply.offlineDazeAreaStory=area;return ok(reply);
      }
      if(ack||t.attempt!=null||t.done)return bad();
      out=clone(p);out[key]={version:1,story:story,slot:id,uid:t.uid,epoch:t.epoch,createdAt:contentTime(),attempt:t.key};t.post=store.save(id,out,saved.revision)||saved.revision+1;t.attempt=t.key;
      return ok({resultCode:'success',offlineDazeOpeningPrepared:true});
    }

    var crossIntroTicket=null,crossIntroSerial=0;
    function crossIntroMode(p,cap){
      if(!cap||cap.eventId!==1072||[1,2].indexOf(cap.phase)<0||cap.partial||!p.state.gameUser||typeof p.state.gameUser.userId!=='string'||!p.state.gameUser.userId||!p.state.user||['TU997','TU999'].indexOf(p.state.user.tutorialId)<0||p.kind==='full-unlock'||openingPending(p)||p.battleSession||p.scene0Session||p.state.gameUser.userQuestBattleResultId)return '';
      var h=p.state.userQuestAdventureList||[],uid=p.state.gameUser.userId;if(!Array.isArray(h))return '';var rows=h.filter(function(v){return v&&v.adventureId==='507201-0';});if(rows.length>1||rows.length&&rows[0].userId!==uid)return '';
      return p.kind==='new'&&!cap.hasRetainedArchive&&cap.points.length===1&&cap.points[0].s===507201&&cap.points[0].from==='opening'&&!p.offlineCross1072FirstArea&&!h.some(function(v){return v&&/^5072\d\d-/.test(v.adventureId)&&v.adventureId!=='507201-0';})?'first':'choice';
    }
    function crossIntroRead(resp,saved,id){
      var p=saved.profile,mode=crossIntroMode(p,resp.body.offlineCross1072);if(!mode)return resp;
      var uid=p.state.gameUser.userId,story='507201-0',row=b1061Row(p,uid,story),key='offlineCross1072OpeningPending',pending=b1061Pending(p,row,id,uid,key,story);
      if(p[key]!=null&&!pending)return resp;
      if(row&&!pending){resp.body.offlineCrossOpening={seen:true};return resp;}
      var t=crossIntroTicket,attempt=pending?p[key].attempt:null,epoch=p.localStorageEpoch||'',clock=JSON.stringify(p.contentClock);
      if(!t||id!==t.slot||uid!==t.uid||epoch!==t.epoch||clock!==t.clock||(t.rev!==saved.revision&&t.post!==saved.revision)||t.attempt!==attempt)t=crossIntroTicket={slot:id,uid:uid,epoch:epoch,clock:clock,rev:saved.revision,attempt:attempt,key:'cross1072-open-'+b1061Instance+'-'+(++crossIntroSerial)};
      resp.body.offlineCrossOpening={seen:false,pending:pending,entry:pending?'resume':mode,story:story,ticket:t.key};return resp;
    }
    function crossIntroWrite(saved,id,path,params){
      var p=saved.profile,t=crossIntroTicket,story='507201-0',key='offlineCross1072OpeningPending',ack=params.offlineCrossOpeningAction==='played',bad=function(){return failure('cross1072_opening_context_changed',409);};
      if(!t||params.adventureId!==story||path!=='/magica/api/userQuestAdventure/regist'||Object.keys(params).length!==(ack?3:2)||params.offlineCrossOpeningTicket!==t.key||t.slot!==id||t.uid!==p.state.gameUser.userId||t.epoch!==(p.localStorageEpoch||'')||t.clock!==JSON.stringify(p.contentClock)||(t.rev!==saved.revision&&t.post!==saved.revision))return bad();
      var v=singleRaidKnownPoints.display1072(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());if(!v||!crossIntroMode(p,v.body.offlineCross1072))return bad();
      var row=b1061Row(p,t.uid,story),pending=b1061Pending(p,row,id,t.uid,key,story),out;
      if(row){if(!pending){if(!ack||!t.done)return bad();return ok({resultCode:'success',offlineCrossOpeningPlayed:true});}
        if(p[key].attempt!==t.attempt)return bad();if(!ack)return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
        out=clone(p);delete out[key];t.post=store.save(id,out,saved.revision)||saved.revision+1;t.done=true;return ok({resultCode:'success',offlineCrossOpeningPlayed:true});
      }
      if(ack||p[key]!=null||t.attempt!=null||t.done)return bad();
      out=clone(p);row={userId:t.uid,adventureId:story,createdAt:contentTime(),skipped:false};
      if(!out.state.userQuestAdventureList)out.state.userQuestAdventureList=[];out.state.userQuestAdventureList.push(row);
      out[key]={version:1,story:story,slot:id,uid:t.uid,epoch:t.epoch,createdAt:row.createdAt,attempt:t.key};t.post=store.save(id,out,saved.revision)||saved.revision+1;t.attempt=t.key;
      return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
    }

    function b1061ReadOne(resp,saved,id,second){
      var p=saved.profile,cap=resp.body&&resp.body.offlineBell1061,uid=resp.status===200&&(second?b1061SecondOwner:b1061Owner)(p,cap),key=second?'offlineBell1061SecondPending':'offlineBell1061Pending',field=second?'offlineBellSecondIntro':'offlineBellFirstIntro',story=second?'506101-3':'506101-1';if(!uid)return resp;
      var row=b1061Row(p,uid,story),pending=b1061Pending(p,row,id,uid,key,story);if(row&&!pending){resp.body[field]={seen:true};return resp;}
      if(!row&&p[key]!=null)return resp;
      var epoch=p.localStorageEpoch||'',clock=JSON.stringify(p.contentClock),t=second?b1061SecondTicket:b1061Ticket,attempt=pending?p[key].attempt:null;
      if(!t||t.slot!==id||t.uid!==uid||t.epoch!==epoch||t.clock!==clock||(t.rev!==saved.revision&&t.postRev!==saved.revision)||t.attempt!==attempt){
        t={slot:id,uid:uid,epoch:epoch,clock:clock,rev:saved.revision,attempt:attempt,key:(second?'b1061-area2-':'b1061-')+b1061Instance+'-'+(++b1061Serial)};if(second)b1061SecondTicket=t;else b1061Ticket=t;
      }
      resp.body[field]={seen:false,pending:pending,story:story,ticket:t.key};return resp;
    }
    function b1061Read(resp,saved,id){b1061ReadOne(resp,saved,id,false);return b1061ReadOne(resp,saved,id,true);}
    function b1061Record(saved,id,path,params,second){
      var t=second?b1061SecondTicket:b1061Ticket,p=saved.profile,story=second?'506101-3':'506101-1',key=second?'offlineBell1061SecondPending':'offlineBell1061Pending',ack=params[second?'offlineBellSecondAction':'offlineBellFirstAction']==='played',invalid=function(){return failure('bell1061_story_context_changed',409);};
      if(!t||params.adventureId!==story||path!=='/magica/api/userQuestAdventure/regist'||Object.keys(params).length!==(ack?3:2)||params[second?'offlineBellSecondTicket':'offlineBellFirstTicket']!==t.key||
        id!==t.slot||!p.state.gameUser||p.state.gameUser.userId!==t.uid||(p.localStorageEpoch||'')!==t.epoch||JSON.stringify(p.contentClock)!==t.clock)return invalid();
      var view=singleRaidKnownPoints.display1061(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());
      if(!view||(second?b1061SecondOwner:b1061Owner)(p,view.body.offlineBell1061)!==t.uid)return invalid();
      var old=b1061Row(p,t.uid,story),pending=b1061Pending(p,old,id,t.uid,key,story),out,row;
      if(t.rev!==saved.revision&&t.postRev!==saved.revision)return invalid();
      if(old){
        if(!pending){if(!ack||!t.done)return invalid();return ok(second?{resultCode:'success',offlineBellSecondPlayed:true}:{resultCode:'success',offlineBellFirstPlayed:true});}
        if(p[key].attempt!==t.attempt)return invalid();
        if(!ack)return ok({resultCode:'success',userQuestAdventureList:[clone(old)]});
        out=clone(p);delete out[key];t.postRev=store.save(id,out,saved.revision)||saved.revision+1;t.done=true;
        return ok(second?{resultCode:'success',offlineBellSecondPlayed:true}:{resultCode:'success',offlineBellFirstPlayed:true});
      }
      if(ack||p[key]!=null||t.attempt!=null||t.done)return invalid();
      out=clone(p);row={userId:t.uid,adventureId:story,createdAt:contentTime(),skipped:false};
      if(!out.state.userQuestAdventureList)out.state.userQuestAdventureList=[];out.state.userQuestAdventureList.push(row);
      out[key]={version:1,story:story,slot:id,uid:t.uid,epoch:t.epoch,createdAt:row.createdAt,attempt:t.key};
      t.postRev=store.save(id,out,saved.revision)||saved.revision+1;t.attempt=t.key;
      return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
    }
    function adventure(saved,id,catalog,path,params){
      if(typeof params.adventureId==='string'&&/^103305-(?:[4-9]|1[0-9])(?:_eP5wU)?$/.test(params.adventureId)){
        var mirrorCopy=projectionCopy(saved.profile),mirrorRead=mirrorFinale.story(mirrorCopy,catalog,params,path.slice(-5)==='/skip',contentTime());
        if(mirrorRead){if(mirrorRead.changed)save(id,mirrorCopy,saved.revision);return ok(mirrorRead.body);}
      }
      if(OWN.call(params,'offlinePreviousLoginSkip')){
        if(path!=='/magica/api/userQuestAdventure/regist')throw Error('invalid_login_story_transition');
        var advance=loginStories.advance(saved,catalog,params,now());
        if(advance.changed)save(id,advance.profile,saved.revision);
        if(typeof options.onLoginStoryComplete==='function')options.onLoginStoryComplete(advance.profile.contentClock);
        return ok(advance.body);
      }
      var groupStory=groupBattle.register(saved,catalog,params,path.slice(-5)==='/skip',now());
      if(groupStory){if(groupStory.changed)save(id,groupStory.profile,saved.revision);return ok(groupStory.body);}
      var forcedStory=activityOverride.register(saved,catalog,params,path.slice(-5)==='/skip',now());
      if(forcedStory){if(forcedStory.changed)save(id,forcedStory.profile,saved.revision);return ok(forcedStory.body);}
      var amStory=arenaMission.register(saved,catalog,params,path.slice(-5)==='/skip',now());
      if(amStory){if(amStory.changed)save(id,amStory.profile,saved.revision);return ok(amStory.body);}
      var loginStory=loginStories.register(saved,catalog,params,path.slice(-5)==='/skip',now(),true);
      if(loginStory){
        if(loginStory.changed)save(id,loginStory.profile,saved.revision);
        if(typeof options.onLoginStoryComplete==='function')options.onLoginStoryComplete(loginStory.profile.contentClock);
        return ok(loginStory.body);
      }
      var exStory=extermination.register(saved,catalog,params,path.slice(-5)==='/skip',now());
      if(exStory){if(exStory.changed)save(id,exStory.profile,saved.revision);return ok(exStory.body);}
      if(arena.enabled(catalog)&&Object.keys(catalog.arena.classes).some(function(k){return catalog.arena.classes[k].storyId===params.adventureId;})){
        var mirrorStory=arena.progress.register(saved.profile,catalog,params.adventureId,path.slice(-5)==='/skip',now());
        if(mirrorStory.changed)save(id,mirrorStory.profile,saved.revision);return ok(mirrorStory.body);
      }
      var branchStory=eventBranch.register(saved,catalog,params,path.slice(-5)==='/skip',new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime());
      if(branchStory){if(branchStory.changed)save(id,branchStory.profile,saved.revision);return ok(branchStory.body);}
      var towerStory=dailyTower.register(saved,catalog,params,path.slice(-5)==='/skip',new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime());
      if(towerStory){if(towerStory.changed)save(id,towerStory.profile,saved.revision);return ok(towerStory.body);}
      var witchStory=eventWitch.register(saved,catalog,params,path.slice(-5)==='/skip',new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime());
      if(witchStory){if(witchStory.changed)save(id,witchStory.profile,saved.revision);return ok(witchStory.body);}
      var scene=scene0Flow.register(saved,catalog,params,path.slice(-5)==='/skip',new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
      if(scene){if(scene.changed)save(id,scene.profile,saved.revision);return ok(scene.body);}
      var pillarStory=puellaPillar.register(saved,catalog,params,path.slice(-5)==='/skip',new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
      if(pillarStory){if(pillarStory.changed)save(id,pillarStory.profile,saved.revision);return ok(pillarStory.body);}
      var chapterStory=storyOnly.registerEpisode6(saved,catalog,params,path.slice(-5)==='/skip',new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
      if(chapterStory){if(chapterStory.changed)save(id,chapterStory.profile,saved.revision);return ok(chapterStory.body);}
      var puellaStory=puellaHistoria.register(saved,catalog,params,path.slice(-5)==='/skip',new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
      if(puellaStory){if(puellaStory.changed)save(id,puellaStory.profile,saved.revision);return ok(puellaStory.body);}
      var rule=catalog.battle && catalog.battle.storyRules && catalog.battle.storyRules[params.adventureId];
      // A Museum floor can start its original story before or after native/get.
      // Only this owned, active encounter's exact master story may be registered.
      if(!rule){
        var held=saved.profile.battleSession, ownerId=saved.profile.state.gameUser.userId;
        var floor=held&&catalog.museum&&catalog.museum.tables.questBattle[String(held.record&&held.record.questBattleId)];
        if(floor&&museumRecoveryIdentity(held)&&(held.phase==='CREATED'||held.phase==='LOTTERY')&&
           held.id===held.record.id&&held.record.userId===ownerId&&floor.regularEventId===held.museumEventId&&
           typeof params.adventureId==='string'&&params.adventureId.length>0&&floor.startStory===params.adventureId&&
           held.quest.startStory===params.adventureId)rule={activeQuest:floor.questBattleId};
      }
      if(!rule)throw Error('story_registration_not_implemented');
      var profile=projectionCopy(saved.profile),state=profile.state;
      var activeId=profile.battleSession&&profile.battleSession.record.questBattleId,allowed=false;
      if(rule.activeQuest)allowed=activeId===rule.activeQuest;
      else if(rule.tutorialId)allowed=state.user.tutorialId===rule.tutorialId;
      else allowed=cleared(state,rule.clearedQuest);
      // The same original story can belong to a normal and a HARD quest. Extend
      // its declared triggers instead of overwriting the accepted normal rule.
      ['activeQuestIds','clearedQuestIds'].forEach(function(key){
        if(rule[key]===undefined)return;
        if(!Array.isArray(rule[key])||!rule[key].every(function(qid){return typeof qid==='number'&&isFinite(qid)&&Math.floor(qid)===qid&&qid>0;}))
          throw Error('invalid_story_trigger_list');
        if(key==='activeQuestIds'&&rule[key].indexOf(activeId)>=0)allowed=true;
        if(key==='clearedQuestIds'&&rule[key].some(function(qid){return cleared(state,qid);}))allowed=true;
      });
      // An upgrade can land between the old pre-battle finale and its native callback.
      // Honor only that player's still-active frozen start; a new end-story session never qualifies.
      if(!allowed&&(params.adventureId==='514210-10'||params.adventureId==='514220-10'||params.adventureId==='508210-10'||params.adventureId==='508220-10'||params.adventureId==='505410-10'||params.adventureId==='505420-10')){
        var finaleSection=Number(params.adventureId.slice(0,6)),finaleQuest=finaleSection*100+10,
          finaleEvent=Math.floor(finaleSection/100)-4000,
          carried=profile.battleSession,reqStory=params.adventureId,actual=carried&&carried.quest,
          startRows=carried&&carried.startResponse&&carried.startResponse.userQuestBattleResultList,
          first=startRows&&startRows.length===1&&startRows[0],promised=first&&first.questBattle;
        if(rule.clearedQuestIds&&rule.clearedQuestIds.length===1&&rule.clearedQuestIds[0]===finaleQuest&&
           carried&&(carried.phase==='CREATED'||carried.phase==='LOTTERY')&&actual&&carried.record&&first&&promised&&
           carried.id===carried.record.id&&carried.id===first.id&&carried.record.userId===state.gameUser.userId&&first.userId===state.gameUser.userId&&
           carried.record.questBattleId===finaleQuest&&first.questBattleId===finaleQuest&&
           actual.questBattleId===finaleQuest&&actual.sectionId===finaleSection&&actual.eventId===finaleEvent&&actual.sectionIndex===10&&
           promised.questBattleId===finaleQuest&&promised.sectionId===finaleSection&&promised.eventId===finaleEvent&&promised.sectionIndex===10&&
           actual.startStory===reqStory&&!actual.endStory&&promised.startStory===reqStory&&!promised.endStory&&
           carried.rewardPlan&&Array.isArray(carried.rewardPlan.completedStories)&&carried.rewardPlan.completedStories.indexOf(reqStory)>=0)allowed=true;
      }
      allowed=settlement.rerunRegister(profile,catalog,params.adventureId,allowed);
      var list=state.userQuestAdventureList || [],matches=list.filter(function(a){return a.adventureId===params.adventureId;});
      if(matches.length>1)throw Error('duplicate_story_record');
      var skipped=path.slice(-5)==='/skip',row=matches[0];
      if(row&&row.userId!==state.gameUser.userId)throw Error('foreign_story_record');
      // Forced replay re-registers an owned read story after its quest session
      // has ended. Its saved read record admits replay, not a new quest or reward.
      if(params.adventureId==='506101-2'&&catalog.bell1061First&&!row&&(!allowed||!profile.battleSession||profile.battleSession.phase!=='LOTTERY'))throw Error('story_not_unlocked');
      if(!allowed&&!row&&!profiles.fullAccess(state,catalog))throw Error('story_not_unlocked');
      if(row && row.skipped===skipped)return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
      if(!row){row={userId:state.gameUser.userId,adventureId:params.adventureId,createdAt:new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')};list.push(row);}
      row.skipped=skipped;state.userQuestAdventureList=list;
      save(id,profile,saved.revision);return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
    }
    // The 1129 notice/dated banner and the retail scenario corroborate the opening,
    // not the missing raid header. No point, quest, entitlement or reward is projected.
    var raid1129Pending=null,raid1129Serial=0;
    function raid1129Eligible(p,catalog) {
      var t=contentTime(),u=p.state.user,g=p.state.gameUser,m=catalog.singleRaidArchiveMasters;
      return m&&m.editions&&m.editions['1129']&&p.kind!=='full-unlock'&&p.contentClock&&p.contentClock.mode==='historical'&&
        !(p.activityOverride&&p.activityOverride.ordinarySelectionId==='none')&&
        t>='2021/03/22 16:00:00'&&t<'2021/04/02 15:00:00'&&u&&g&&g.userId&&
        ['TU997','TU999'].indexOf(u.tutorialId)>=0&&!openingPending(p)&&!p.scene0Session&&!p.battleSession&&!g.userQuestBattleResultId;
    }
    function raid1129Row(p){
      var rows=(p.state.userQuestAdventureList||[]).filter(function(r){return r.adventureId==='512901-0';});
      if(rows.length>1||rows.length&&rows[0].userId!==p.state.gameUser.userId)throw Error('invalid_owned_raid_opening');
      return rows[0]||null;
    }
    function raid1129Request(saved,id,catalog,method,path,params){
      var story='512901-0',pagePath='/magica/api/page/EventSingleRaidTop',reg='/magica/api/userQuestAdventure/regist',p=saved.profile;
      if(path===pagePath&&method==='GET'){
        raid1129Pending=null;
        if(!raid1129Eligible(p,catalog))return null;
        var seen=raid1129Row(p),response=page(p.state,catalog,params.value===undefined?{value:[]}:params,false);if(response.status!==200)return response;var body=response.body;
        var ticket=null;
        if(!seen){ticket='1129-'+(++raid1129Serial)+'-'+now()+'-'+saved.revision;
          raid1129Pending={ticket:ticket,slot:id,user:p.state.gameUser.userId,epoch:p.localStorageEpoch||'',rev:saved.revision,clock:JSON.stringify(p.contentClock)};}
        body.offlineSingleRaidOpening={version:1,eventId:1129,storyId:story,alreadyRegistered:!!seen,playbackTicket:ticket};return ok(body);
      }
      if(path!==reg||method!=='POST'||params.adventureId!==story||!OWN.call(params,'offlinePlaybackTicket'))return null;
      var ctx=raid1129Pending;
      if(!ctx||!raid1129Eligible(p,catalog)||ctx.slot!==id||ctx.user!==p.state.gameUser.userId||
        ctx.epoch!==(p.localStorageEpoch||'')||ctx.rev!==saved.revision||ctx.clock!==JSON.stringify(p.contentClock)||ctx.ticket!==params.offlinePlaybackTicket||
        Object.keys(params).length!==2||raid1129Row(p))return failure('raid_opening_not_pending',409);
      var out=projectionCopy(p),row={userId:ctx.user,adventureId:story,createdAt:contentTime(),skipped:false};
      if(!out.state.userQuestAdventureList)out.state.userQuestAdventureList=[];
      out.state.userQuestAdventureList.push(row);store.save(id,out,saved.revision);raid1129Pending=null;
      return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
    }
    function openingPending(profile) {
      return !!(profile.nativePrologue&&profile.nativePrologue.version===1&&
        profile.nativePrologue.phase==='opening');
    }
    function openingRegister(saved,id,params) {
      var profile=projectionCopy(saved.profile),user=profile.state.user;
      // Observed native checkpoint chain, distinct from the later TU quests.
      var steps=['OP000','OP010','OP020','OP030','OP040','OP050','OP060','OP070','OP080','OP999'];
      var before=steps.indexOf(user.tutorialId),after=steps.indexOf(params.tutorialId);
      if(before<0||after<0)throw Error('prologue_transition_not_implemented');
      if(after<=before)return ok({resultCode:'success',user:clone(user)});
      if(after!==before+1)throw Error('prologue_transition_out_of_order');
      user.tutorialId=params.tutorialId;
      save(id,profile,saved.revision);
      return ok({resultCode:'success',user:clone(user)});
    }
    function openingCreateGameUser(saved,id,params,catalog) {
      var profile=projectionCopy(saved.profile),marker=profile.nativePrologue;
      if(!marker||marker.version!==1)throw Error('prologue_not_pending');
      if(marker.phase==='opening'){
        // The original client sends OP080, then the native terminal callback
        // 'prologue' calls gameUser/create directly (no OP999 registration).
        // Keep OP999 compatible with already checkpointed legacy profiles.
        if(profile.state.user.tutorialId!=='OP080'&&profile.state.user.tutorialId!=='OP999')throw Error('prologue_not_completed');
        profile.state.user.tutorialId='TU010';marker.phase='created';
        // Hydrate before committing: an incomplete catalog must not publish a
        // completed opening or leave the frontend with a half-created account.
        var result=page(profile.state,catalog,{},false);
        save(id,profile,saved.revision);return result;
      }
      if(marker.phase!=='created')throw Error('invalid_prologue_phase');
      // Lost response/repeated callback: return this same account, never reset
      // its inventory, currency, name, clock or a later TU checkpoint.
      return page(profile.state,catalog,{},false);
    }
    function tutorial(saved,id,params,catalog) {
      if(openingPending(saved.profile))return openingRegister(saved,id,params);
      var profile=projectionCopy(saved.profile),current=profile.state.user.tutorialId,target=params.tutorialId;
      var steps=catalog.battle.tutorialSteps;
      if(steps){
        var names=steps.map(function(s){return s.id;}),before=names.indexOf(current),after=names.indexOf(target);
        if(before<0||after<0)throw Error('tutorial_transition_not_implemented');
        if(after<=before)return ok({resultCode:'success',user:clone(profile.state.user)});
        // Native TutorialUtil resumes completed battle stories straight to the
        // next page checkpoint; TU160/250/460 are display states, not mandatory
        // prologue/register requests. Keep only the original client edges.
        var resumeEdges={TU150:'TU210',TU160:'TU210',TU240:'TU310',TU250:'TU310',TU450:'TU510',TU460:'TU510',TU530:'TU550'};
        var nativeResume=resumeEdges[current]===target;
        if(after!==before+1&&!nativeResume)throw Error('tutorial_transition_out_of_order');
        var step=steps[after];
        if(step.activeQuest&&(!profile.battleSession||profile.battleSession.record.questBattleId!==step.activeQuest))throw Error('tutorial_battle_not_created');
        if(step.clearedQuest&&!cleared(profile.state,step.clearedQuest))throw Error('tutorial_battle_not_cleared');
        if(step.readStory&&!(profile.state.userQuestAdventureList||[]).some(function(a){return a.adventureId===step.readStory;})){
          // Original resume-story completion returns through this checkpoint,
          // without userQuestAdventure/regist. Persist that one original story
          // with the checkpoint, after its real battle-clear prerequisite.
          if(!nativeResume||!step.clearedQuest)throw Error('tutorial_story_not_read');
          if(!profile.state.userQuestAdventureList)profile.state.userQuestAdventureList=[];
          profile.state.userQuestAdventureList.push({userId:profile.state.gameUser.userId,adventureId:step.readStory,
            createdAt:new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),skipped:false});
        }
        if(step.gachaDraw&&!profile.tutorialGacha)throw Error('tutorial_gacha_not_committed');
        if(step.tutorialDeck){
          var selected=profile.tutorialGacha.cardId,owned=profile.state.userCardList.filter(function(c){return c.cardId===selected&&c.enabled;})[0];
          var team=profile.state.userDeckList.filter(function(d){return d.deckType===11;})[0],cards=[];
          if(team)for(var i=1;i<=10;i++)if(team['userCardId'+i])cards.push(team['userCardId'+i]);
          if(!owned||cards.indexOf(owned.id)<0||cards.length<2)throw Error('tutorial_deck_not_ready');
        }
        profile.state.user.tutorialId=target;save(id,profile,saved.revision);return ok({resultCode:'success',user:clone(profile.state.user)});
      }
      var sequence=['TU010','TU020','TU030','TU040','TU110'],from=sequence.indexOf(current),to=sequence.indexOf(target);
      if(from<0||to<0)throw Error('tutorial_transition_not_implemented');
      if(to<=from)return ok({resultCode:'success',user:clone(profile.state.user)});
      if(to!==from+1)throw Error('tutorial_transition_out_of_order');
      if(to===1||to===2){
        if(!profile.battleSession||profile.battleSession.record.questBattleId!==1011011)throw Error('tutorial_battle_not_created');
      }else if(!profile.state.userQuestBattleList.some(function(q){return q.questBattleId===1011011&&q.cleared===true;}))throw Error('tutorial_battle_not_cleared');
      profile.state.user.tutorialId=target;save(id,profile,saved.revision);
      return ok({resultCode:'success',user:clone(profile.state.user)});
    }
    // Keep the route families in a separate Java-compiled function. Every
    // response and write still returns through dispatch and its error boundary.
    function nativeBattleDispatch(saved,id,catalog,method,path,params){
        var special=path==='/magica/api/quest/secondPartLast/battle/start';
        if(method==='POST'&&path==='/magica/api/quest/secondPartLast/unconquered'){
          var copy=clone(saved.profile),release=mirrorFinale.release(copy,catalog,params,hydrate);
          if(release.changed)save(id,copy,saved.revision);return ok(release.body);
        }
        if(method==='POST'&&(special||path==='/magica/api/quest/start'&&params.questBattleId>=1033051&&params.questBattleId<=1033056)){
          mirrorFinale.admit(saved.profile,catalog,params,special);
          path='/magica/api/quest/start';
        }
        if (method === 'POST' && (path === '/magica/api/quest/start' || path === '/magica/api/quest/native/get')) {
          // Catalog-less profiles retain the old unsupported-route behavior.
          if (!catalog.battle) return failure('offline_route_not_implemented',404);
          if(path==='/magica/api/quest/start'){eventTower.admit(saved.profile,catalog,params,contentTime());eventBranch.admit(saved.profile,catalog,params,contentTime());puellaPillar.admit(saved.profile,catalog,params);puellaHistoria.admit(saved.profile,catalog,params,contentTime());eventWitch.admit(saved.profile,catalog,params,contentTime());dailyTower.admit(saved.profile,catalog,params,contentTime());eventTraining.admit(saved.profile,catalog,params,contentTime());walpurgis.admit(saved.profile,catalog,params,contentTime());}
          if(path==='/magica/api/quest/start')saved.profile=scene0Pages.prepareChallenge(saved.profile,catalog,params.questBattleId);
          var transaction = path === '/magica/api/quest/start' ? battle.start(saved,catalog,params,
            new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '), 'offline-'+id+'-'+saved.revision,now(),options.random,contentTime()) : battle.get(saved,catalog,params,now());
          if(transaction.changed)eventTower.transaction(saved.profile,transaction,catalog,params,path,contentTime(),hydrate);
          if(transaction.changed)eventTraining.transaction(saved.profile,transaction,catalog,params,path);
          if(transaction.changed)dailyTower.economyTransaction(saved.profile,transaction,catalog,path,contentTime(),options.random);
          if(transaction.changed)walpurgis.transaction(saved.profile,transaction,catalog,params,path,contentTime());
          if(transaction.changed&&path==='/magica/api/quest/start'&&(catalog.dailyTower&&catalog.dailyTower.quests[String(params.questBattleId)]||catalog.walpurgis&&catalog.walpurgis.questIds.indexOf(params.questBattleId)>=0))transaction.profile.battleSession.limitedMissionContentTime=contentTime();
          if(transaction.changed&&path==='/magica/api/quest/start')museumMissions.captureBattle(transaction.profile,catalog,params.questBattleId,contentTime());
          if (transaction.changed) save(id,transaction.profile,saved.revision);
          return ok(transaction.body);
        }
      return null;
    }
    // Typed primitive indices preserve strict equality and the first duplicate.
    // Accessor/inherited/exotic ID rows retain the original observable scans.
    function snapshotIdKey(value){
      if(value===null)return 'null:';
      var type=typeof value;
      if(type==='string'||type==='boolean'||type==='undefined'||type==='number'&&value===value)return type+':'+String(value);
      return null;
    }
    function snapshotIdIndex(values){
      var index=Object.create(null);
      values.forEach(function(value,i){var key=snapshotIdKey(value);if(key!==null&&!Object.prototype.hasOwnProperty.call(index,key))index[key]=i;});
      return index;
    }
    function snapshotIdPosition(index,row,field){
      if(!row||typeof row!=='object')return null;
      var proto=Object.getPrototypeOf(row);
      if(proto!==Object.prototype&&proto!==null)return null;
      var descriptor=Object.getOwnPropertyDescriptor(row,field);
      if(!descriptor||!Object.prototype.hasOwnProperty.call(descriptor,'value'))return null;
      var key=snapshotIdKey(descriptor.value);
      return key===null?null:Object.prototype.hasOwnProperty.call(index,key)?index[key]:-1;
    }
    function settlementDispatch(saved,id,catalog,method,path,params){
        if(method==='POST'&&path==='/magica/api/quest/native/result/send'&&catalog.battle&&catalog.battle.settlementReady===true){
          var rejoin=eventWitch.settlementRejoin(saved,catalog,params),settled=settlement.apply(saved,catalog,params,now());
          if(settled.changed){
            eventTower.record(saved.profile,settled.profile,catalog,params,settled.body,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime);
            eventBranch.record(saved.profile,settled,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime(),hydrate);
            eventTraining.record(saved.profile,settled.profile,catalog,params,settled.body);
            dailyTower.economyRecord(saved.profile,settled.profile,catalog,params,settled.body);
            walpurgis.record(saved.profile,settled.profile,catalog,params,settled.body);
            dailyTower.record(saved.profile,settled.profile,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
            museumMissions.advanceBattle(saved.profile,settled.profile,catalog,params,now(),settled.body);
            // Return newly satisfied character-section gates in the same durable
            // receipt; a warm original CharaQuest must not keep stale locks.
            // Settlement owns this uncommitted profile; snapshot only the fields
            // needed for the response delta, not another complete save graph.
            var priorSections=settled.profile.state.userSectionList.map(function(row){return {sectionId:row.sectionId,canPlay:row.canPlay};});
            var priorSectionIndex=snapshotIdIndex(priorSections.map(function(row){return row.sectionId;}));
            settled.profile=characterProfile(settled.profile,catalog,true);
            settled.profile.state.userSectionList.forEach(function(row){
              var position=snapshotIdPosition(priorSectionIndex,row,'sectionId');
              var old=position===null?priorSections.filter(function(x){return x.sectionId===row.sectionId;})[0]:position<0?undefined:priorSections[position];
              if(old&&old.canPlay===row.canPlay)return;
              var delta=settled.body.userSectionList||[];
              settled.body.userSectionList=delta.filter(function(x){return x.sectionId!==row.sectionId;}).concat(hydrate('userSectionList',[row],catalog));
            });
            // A newly completed MAIN/SUB chapter changes warm-page admission
            // in the same durable result receipt, not only after a cold login.
            if(sideStory.enabled(catalog)){
            var beforeSide={},beforeSideIndex={};
            [["userChapterList","chapterId"],["userSectionList","sectionId"],["userQuestBattleList","questBattleId"]].forEach(function(pair){
              beforeSide[pair[0]]=settled.profile.state[pair[0]].map(function(row){return row[pair[1]];});
              beforeSideIndex[pair[0]]=snapshotIdIndex(beforeSide[pair[0]]);
            });
            settled.profile=sideStory.project(settled.profile,catalog,true);
            [['userChapterList','chapterId'],['userSectionList','sectionId'],['userQuestBattleList','questBattleId']].forEach(function(pair){
              var key=pair[0],field=pair[1];
              settled.profile.state[key].forEach(function(row){
                var position=snapshotIdPosition(beforeSideIndex[key],row,field);
                if(position===null?beforeSide[key].some(function(old){return old===row[field];}):position>=0)return;
                settled.body[key]=(settled.body[key]||[]).filter(function(old){return old[field]!==row[field];}).concat(hydrate(key,[row],catalog));
              });
            });
            }
            puellaHistoria.refresh(settled,catalog,hydrate,contentTime(),true);
            missions.advance(saved.profile,settled.profile,catalog,{action:'battle',success:params.result==='SUCCESSFUL',questBattleId:saved.profile.battleSession.quest.questBattleId},now(),settled.body,hydrate);
            settled.profile.battleReceipts[settled.profile.battleReceipts.length-1].response=settlement.cacheResponse(settled.body);
          }
          if(settled.changed){if(rejoin)rejoin(settled.profile.state);save(id,settled.profile,saved.revision);}
          frontTowerAwardView(settled.body,catalog,params.userQuestBattleResultId,settled.profile.state.gameUser.userId);
          return ok(settled.body);
        }
      return null;
    }
    function arenaMissionPage(saved,id,catalog,method,path,params){
      var am=null;
      if(path.slice(-6)==='Result'&&catalog.activityOverrideScope&&catalog.activityOverrideScope.mirrorSelectionId==='closed'){
        if(!saved.profile.arenaMissionLastResult)throw Error('arena_mission_result_not_found');
        var closedMissionResult=page(saved.profile.state,catalog,params,false);
        Object.keys(saved.profile.arenaMissionLastResult).forEach(function(k){closedMissionResult.body[k]=clone(saved.profile.arenaMissionLastResult[k]);});
        activityOverride.filterMetadata(closedMissionResult.body,catalog);return closedMissionResult;
      }
      if(method==='POST'&&path.slice(-6)==='Result'){
        var lastScreen=arenaMission.lastScreen(saved.profile,catalog,now());
        if(lastScreen){
          var lastPage=page(saved.profile.state,catalog,params,false);
          Object.keys(saved.profile.arenaMissionLastResult).forEach(function(k){lastPage.body[k]=clone(saved.profile.arenaMissionLastResult[k]);});
          lastPage.body.userDeckList=hydrate('userDeckList',saved.profile.state.userDeckList,catalog);
          lastPage.body.eventList=lastScreen.eventList;
          lastPage.body.cnOfflineMissionResult=lastScreen.cnOfflineMissionResult;
          return lastPage;
        }
      }
      var amPrepared=arenaMission.prepare(saved,catalog,now());saved={profile:amPrepared.profile,revision:saved.revision};
      if(path.slice(-5)==='Stage')am=arenaMission.matching(saved,catalog,params,now(),false);
      var amModels=arenaMission.page(saved.profile,catalog,now()),amResponse=page(saved.profile.state,catalog,params,false);
      // prepare may create deck22 after the client cached its ordinary decks.
      // Publish the persisted deck projection even when warm value omits it.
      amResponse.body.userDeckList=hydrate('userDeckList',saved.profile.state.userDeckList,catalog);
      if(path.slice(-6)==='Result'){
        if(!saved.profile.arenaMissionLastResult)throw Error('arena_mission_result_not_found');
        Object.keys(saved.profile.arenaMissionLastResult).forEach(function(k){amResponse.body[k]=clone(saved.profile.arenaMissionLastResult[k]);});
      }
      Object.keys(amModels).forEach(function(k){amResponse.body[k]=amModels[k];});
      if(am){if(am.changed||amPrepared.changed)save(id,am.profile,saved.revision);Object.keys(am.body).forEach(function(k){amResponse.body[k]=am.body[k];});}
      else if(amPrepared.changed)save(id,saved.profile,saved.revision);
      return amResponse;
    }
    function branchDispatch(saved,id,catalog,method,path,params){
        if(eventBranch.enabled(catalog)&&((method==='GET'||method==='POST')&&path==='/magica/api/page/EventBranchTop'||method==='POST'&&path==='/magica/api/event/branch/alternative/end')){
          var branchSaved=saved.profile,branchTransaction=null,branchParams=params;
          if(path==='/magica/api/event/branch/alternative/end'){
            branchTransaction=eventBranch.alternative(saved,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime());
            branchSaved=branchTransaction.profile||saved.profile;branchParams={eventId:branchTransaction.eventId};
          }
          currentProfile=branchSaved;
          var branchPage=page(branchSaved.state,catalog,{},false),branchModels=eventBranch.top(branchSaved,catalog,branchParams,contentTime());
          Object.keys(branchModels).forEach(function(k){branchPage.body[k]=hydrate(k,branchModels[k],catalog);});
          if(branchTransaction&&branchTransaction.changed)save(id,branchSaved,saved.revision);return branchPage;
        }
      return null;
    }
    function readQueryValue(url,params){
      var query = String(url).split('?')[1];
      if (query && params.value === undefined) query.split('&').forEach(function (pair) {
        var parts = pair.split('=');
        if (decodeURIComponent(parts[0]) === 'value') params.value = decodeURIComponent(parts.slice(1).join('=').replace(/\+/g,' '));
      });
    }
    function patrolAction(patrolSaved,id,catalog,params,action){
      var handlers={start:'begin',startAll:'beginAll',end:'finish',endAll:'finishAll'};
      // Patrol writes own only its ledger, deck and earned asset deltas.
      // Do not commit unrelated generic page projections over imported data.
      var expedition=patrol[handlers[action]](patrolSaved.profile,catalog,params,now(),options.random||Math.random,
        (action==='end'||action==='endAll')?function(requestOwned){return requestOwned;}:projectionCopy);
      // Validate every response master before publishing the atomic save.
      // Single claims already detached the three reward lists. Use the same
      // native row copier as home reads, still validating every current master.
      Object.keys(expedition.body).forEach(function(k){
        if(MASTERS[k]||k==='gameUser')expedition.body[k]=hydrate(k,expedition.body[k],catalog,null,false,
          action==='end'&&(k==='userCharaList'||k==='userCardList'||k==='userGiftList'));
      });
      expedition.body.offlinePatrolGeneration=action==='end'?patrol.claimGeneration(expedition.profile,catalog,now()):
        patrol.project(expedition.profile,catalog,now()).offlinePatrolGeneration;
      if(expedition.changed)save(id,expedition.profile,patrolSaved.revision);currentProfile=expedition.profile;return ok(expedition.body);
    }
    function auxiliaryDispatch(saved,id,catalog,method,path,params,shopEntrySaved){
        if((method==='GET'||method==='POST')&&/^\/magica\/api\/page\/EventTraining(Top|CharaSelect)$/.test(path)){
          // Restore full shared progress even on a warm request; older training pages
          // replaced these collections with an event-only slice, losing character
          // story prerequisites and leaving stale event rows in the page cache.
          var trainingPage=page(saved.profile.state,catalog,params,false);
          ['userChapterList','userSectionList','userQuestBattleList'].forEach(function(k){trainingPage.body[k]=hydrateOwnedState(k,saved.profile,catalog);});
          return ok(eventTraining.page(saved.profile,catalog,contentTime(),trainingPage.body));
        }
        if(method==='POST'&&path==='/magica/api/event/training/set'){
          var trainingSet=eventTraining.set(saved,catalog,params,contentTime());
          if(trainingSet.changed)save(id,trainingSet.profile,saved.revision);return ok(trainingSet.body);
        }
        if((method==='GET'||method==='POST')&&/^\/magica\/api\/page\/CampaignSumo(Top|CharaSelect|Main)$/.test(path)){var sumoPage=page(saved.profile.state,catalog,params,false);sumoPage.body.offlineSumoPeriod=sumo.period(contentTime());return sumoPage;}
        if(method==='GET'&&path==='/magica/api/offline/sumo/state'){var sumoRead=sumo.read(saved.profile,contentTime());sumoRead.offlineProfileId=id;return ok(sumoRead);}
        if(method==='POST'&&/^\/magica\/api\/offline\/sumo\/(start|result)$/.test(path)){
          if(params._offlineProfileId!==id)return failure('sumo_profile_mismatch');
          var sumoWrite=sumo.apply(saved,path.split('/').pop(),params,now(),contentTime());
          if(sumoWrite.changed)save(id,sumoWrite.profile,saved.revision);
          sumoWrite.body.offlineProfileId=id;return ok(sumoWrite.body);
        }
        // A standalone profile has no remote friend directory. Empty search
        // results are real local semantics, not copied users or network fallback.
        // QuestUtil retries a wider range once, then accepts an empty directory.
        if(method==='POST'&&path==='/search/friend_search/_search')return ok({
          took:0,timed_out:false,_shards:{total:0,successful:0,failed:0},
          hits:{total:0,max_score:null,hits:[]}
        });
        // The actual ajaxControl.onceGet uses POST when its caller supplies
        // page parameters. It is still a page read, not an unsupported verb.
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/SupportSelect'){
          var supportAt=contentTime();
          eventTower.admitSupport(saved.profile,catalog,params,supportAt);
          eventTraining.admit(saved.profile,catalog,params,supportAt);
          return support(saved.profile.state,catalog,params);
        }
        if((method==='GET'||method==='POST')&&/^\/magica\/api\/page\/Scene0(Top|StorySelectBeforeFilm1|StorySelectAfterFilm1|BattleSelect|SideStorySelect)$/.test(path)){
          var sceneKeys=params.value===undefined?Object.keys(saved.profile.state):typeof params.value==='string'?params.value.split(','):params.value;
          if(!Array.isArray(sceneKeys))throw Error('invalid_page_value');
          var sceneParams={value:sceneKeys.filter(function(k){return ['userSectionList','userQuestBattleList','userChapterList'].indexOf(k)<0;})};
          // Scene0 Utility reads tickets from this page JSON, not Backbone's
          // cached inventory. A warm request omits userItemList even after a
          // successful shop delta; keep the page-local balance authoritative.
          if(sceneParams.value.indexOf('userItemList')<0)sceneParams.value.push('userItemList');
          var scenePage=page(saved.profile.state,catalog,sceneParams,false),sceneData=scene0Pages.project(saved.profile.state,catalog);
          // The original warm cache predates this entry. Refresh these three
          // models even when ajaxControl omits already-cached value keys.
          Object.keys(sceneData).forEach(function(k){scenePage.body[k]=sceneData[k];});
          if(path==='/magica/api/page/Scene0StorySelectAfterFilm1'){
            var sceneGift=scene0Pages.prepareCardPresent(saved.profile,catalog,now(),presents);
            if(sceneGift.changed)save(id,sceneGift.profile,saved.revision);
            if(sceneGift.presentId)scenePage.body.receiveCardPresentId=sceneGift.presentId;
          }
          return scenePage;
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/GachaHistory') {
          var historyPage=page(saved.profile.state,catalog,params,false),history=gacha.history(saved.profile,catalog,params,now(),
            catalog.supportObservedGacha?observedSupport.history:null);
          historyPage.body.gachaHistoryList=history.gachaHistoryList;historyPage.body.gachaHistoryCount=history.gachaHistoryCount;
          return historyPage;
        }
        if(method==='GET'&&/^\/magica\/api\/gacha\/result\/[^/]+$/.test(path)){
          var historical=observedSupport.result(saved.profile,path.slice(path.lastIndexOf('/')+1))||gacha.result(saved.profile,catalog,path.slice(path.lastIndexOf('/')+1));
          return historical?ok(historical):failure('local_gacha_receipt_not_found',404);
        }
        // Keep this optional until the archived event economy and resource set
        // are integrated; catalog availability alone must not advertise playability.
        if(walpurgis.enabled(catalog)){
          if((method==='GET'||method==='POST')&&path==='/magica/api/page/EventWalpurgisRaidTop'){
            var raidPage=page(saved.profile.state,catalog,params,false),raidModels=walpurgis.top(saved.profile,catalog,contentTime());
            Object.keys(raidModels).forEach(function(k){raidPage.body[k]=hydrate(k,raidModels[k],catalog);});return raidPage;
          }
          if((method==='GET'||method==='POST')&&['/magica/api/page/EventWalpurgisRaidQuestResultMainBoss','/magica/api/page/EventWalpurgisRaidQuestResultSubBoss'].indexOf(path)>=0){
            var raidResult=page(saved.profile.state,catalog,params,false);raidResult.body.userEventPuellaRaid=walpurgis.raid(saved.profile);return raidResult;
          }
          if(method==='POST'&&path==='/magica/api/event/walpurgisRaid/stamp/getList')return ok(walpurgis.feeds(saved.profile,catalog,params,contentTime(),'stamp'));
          if(method==='POST'&&path==='/magica/api/event/walpurgisRaid/attackInfo/getList')return ok(walpurgis.feeds(saved.profile,catalog,params,contentTime(),'damage'));
          if(method==='POST'&&path==='/magica/api/event/walpurgisRaid/stamp/send'){
            var localStamp=walpurgis.stamp(saved,catalog,params,contentTime());
            if(localStamp.changed)save(id,localStamp.profile,saved.revision);return ok(localStamp.body);
          }
        }
        if(catalog.eventTower&&(method==='GET'||method==='POST')&&path==='/magica/api/page/EventTowerTop'){
          var towerJoin=eventTower.join(saved,catalog,contentTime(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
          if(towerJoin.changed){save(id,towerJoin.profile,saved.revision);saved.profile=towerJoin.profile;currentProfile=towerJoin.profile;}
          // EventTowerTop's original ajaxControl merges cached models before the
          // response. Always refresh these two activity-scoped lists together:
          // the tower decorator filters them and must not replace omitted warm
          // delta fields with empty arrays or retain another historical era.
          var archive1007=tower1007MenuArchive(saved.profile,catalog,contentTime(),params)||tower1003MenuArchive(saved.profile,catalog,contentTime(),params)||tower1036MenuArchive(saved.profile,catalog,contentTime(),params)||tower1035ChallengeArchive(saved.profile,catalog,contentTime(),params),
              menuState=archive1007?archive1007.state:saved.profile.state;
          var towerPage=page(menuState,catalog,params,false).body;
          // A first event join may grant keys even when ajaxControl omits a warm item cache.
          if(towerJoin.changed)
            towerPage.userItemList=hydrate('userItemList',saved.profile.state.userItemList,catalog);
          towerPage.userSectionList=hydrate('userSectionList',menuState.userSectionList,catalog,saved.profile.state.gameUser.userId);
          towerPage.userQuestBattleList=hydrate('userQuestBattleList',menuState.userQuestBattleList,catalog,saved.profile.state.gameUser.userId);
          towerPage.cnOfflineTower1007CostumeMission=museumMissions.groups(saved.profile,catalog,now()).some(function(g){return g.eventId===1007&&g.id===1901007;});
          var sections1007=towerPage.userSectionList,quests1007=towerPage.userQuestBattleList;
          var towerResult=eventTower.page(saved.profile,catalog,contentTime(),towerPage);
          return ok(archive1007?archive1007.render(towerResult,sections1007,quests1007):towerResult);
        }
        if(dailyTower.enabled(catalog)&&method==='POST'&&path==='/magica/api/quest/getBestRecord')return ok(dailyTower.best(saved.profile,catalog,params));
        if(dailyTower.enabled(catalog)&&(method==='GET'||method==='POST')&&path==='/magica/api/page/EventDailyTowerTop'){
          var towerPage=page(saved.profile.state,catalog,params,false),towerModels=dailyTower.top(saved.profile,catalog,contentTime());
          Object.keys(towerModels).forEach(function(k){towerPage.body[k]=hydrate(k,towerModels[k],catalog,undefined,undefined,undefined,saved.profile);});cnEndlessReference(towerPage.body,catalog);cnMaid1081Visible(towerPage.body,saved.profile,catalog.activityOverrideScope);return towerPage;
        }
        if(catalog.eventWitch&&catalog.eventWitch.routesEnabled===true){
          if((method==='GET'||method==='POST')&&path==='/magica/api/page/EventWitchTopPage'&&catalog.eventWitch.mapPolicy){
            var mapPage=page(saved.profile.state,catalog,params,false),mapModels=eventWitch.top(saved.profile,catalog,contentTime());
            Object.keys(mapModels).forEach(function(k){mapPage.body[k]=hydrate(k,mapModels[k],catalog);});return mapPage;
          }
          if((method==='GET'||method==='POST')&&/^\/magica\/api\/page\/EventWitchExchange(Anime)?Page$/.test(path)){
            var witchPage=page(saved.profile.state,catalog,params,false),witchModels=eventWitch.page(saved.profile,catalog,contentTime(),/AnimePage$/.test(path));
            Object.keys(witchModels).forEach(function(k){witchPage.body[k]=witchModels[k];});return witchPage;
          }
          if(method==='POST'&&path==='/magica/api/event/witch/pieceExchange'){
            var witchClaim=eventWitch.claim(saved,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime());
            if(witchClaim.changed)save(id,witchClaim.profile,saved.revision);return ok(witchClaim.body);
          }
        }
        if(campaignBox.enabled(catalog)){
          if((method==='GET'||method==='POST')&&path==='/magica/api/page/CampaignBoxGachaTop'){
            var boxParams=clone(params);
            // The original bulk-result popup builds value with a leading comma.
            if(typeof boxParams.value==='string')boxParams.value=boxParams.value.split(',').filter(function(k){return !!k.trim();});
            var boxPage=page(saved.profile.state,catalog,boxParams,false),boxModels=campaignBox.page(saved.profile,catalog,contentTime());
            // Bind the insufficient-funds button to the natural 1082 currency source only.
            // Use the same civil-second eligibility as the natural battle page, not a calendar banner's millisecond visibility.
            var coinBox=boxModels.campaignList[0],coinTower=catalog.dailyTower&&catalog.dailyTower.event;
            if(coinBox&&coinBox.id===1094&&coinBox.parameterMap&&coinBox.parameterMap.CAMPAIGN_ITEM_ID==='EVENT_DAILYTOWER_1082_EXCHANGE_1'){
              var earnUntil=0,coinTime=now(),displayClock=contentClock.time(saved.profile,coinTime);
              if(!saved.profile.battleSession&&!saved.profile.scene0Session&&saved.profile.state.user.tutorialId==='TU997'&&
                  coinTower&&coinTower.eventId===1082){
                var first=contentClock.parse(coinTower.startAt),last=contentClock.parse(coinTower.endAt)+1000;
                if(displayClock>=first&&displayClock<last){
                  var coinTowers=dailyTower.metadata(saved.profile,catalog,contentClock.format(displayClock));
                  if(coinTowers.length===1&&coinTowers[0].eventId===1082){
                    // A historical clock holds its anchor if the device clock was set back.
                    var selectedClock=saved.profile.contentClock;
                    var clockBase=selectedClock&&selectedClock.mode==='historical'?Math.max(coinTime,selectedClock.selectedAt):coinTime;
                    earnUntil=clockBase+(last-displayClock);
                  }
                }
              }
              coinBox.cnOfflineEarnQuestUntil=earnUntil;
            }
            Object.keys(boxModels).forEach(function(k){boxPage.body[k]=boxModels[k];});return boxPage;
          }
          if(method==='POST'&&path==='/magica/api/campaign/boxGacha/list')return ok(campaignBox.list(catalog,params.gachaScheduleId));
          var boxAction=/^\/magica\/api\/campaign\/boxGacha\/(fullDraw|maxDraw|reset)$/.exec(path);
          if(method==='POST'&&(boxAction||path==='/magica/api/gacha/draw'&&campaignBox.has(catalog,params.gachaScheduleId))){
            var boxed=campaignBox.apply(saved,catalog,boxAction?boxAction[1]:'draw',params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime(),OWN.call(options,'random')?options.random:Math.random,hydrate,presents.grantCard);
            if(boxed.changed)save(id,boxed.profile,saved.revision);return ok(boxed.body);
          }
        }
        if ((method === 'GET' || method === 'POST') && catalog.gacha && /^\/magica\/api\/page\/(GachaTop|GachaResult|SelectableGachaCharaSelect|SelectableGachaPieceSelect|FormationTop)$/.test(path)) {
          var output=page(saved.profile.state,catalog,params,false);
          if(/\/(GachaTop|GachaResult)$/.test(path)){
            output.body.gachaScheduleList=gacha.schedule(saved.profile,catalog,now(),contentTime()).concat(observedSupport.schedules(catalog,contentTime()));
            // Original GachaTop campaign 1399 (rows 6841/291339): metadata only.
            // Its dated master and bound schedule must both be active. The free
            // kind may project as paid 157322 after use; never alter its quota.
            if(path==='/magica/api/page/GachaTop'){
              var freeCampaignPool=catalog.ordinaryGacha&&catalog.ordinaryGacha.pools['1573'];
              var freeCampaignSchedule=output.body.gachaScheduleList.some(function(s){return s.id===1573&&s.gachaType==='RARE';});
              var freeCampaignKind=freeCampaignPool&&freeCampaignPool.schedule.gachaKindList.some(function(k){
                return k.gachaKindId===157321&&k.gachaScheduleIds==='1573'&&k.beanKind==='RARE'&&k.type==='DAILY'&&k.needQuantity===0;
              });
              var freeCampaign={"id":1399,"campaignType":"FREE_GACHA","title":"毎日1回1連ガチャ無料(常設)","shortTitle":"毎日1回1連ガチャ無料","description":"毎日1回1連ガチャ無料","imagePath":"/magica/resource/image_web/common/global/gacha_badge_f.png","parameters":"GACHAKINDID=157321","startAt":"2023/09/23 00:00:00","endAt":"2030/12/31 23:59:59","parameterMap":{"GACHAKINDID":"157321"}};
              if(freeCampaignSchedule&&freeCampaignKind&&contentClock.inPeriod(freeCampaign,contentClock.parse(contentTime())))
                output.body.campaignList.push(freeCampaign);
            }
            var knownGachaIds={};
            ['ordinaryGacha','selectableGacha','supportObservedGacha'].forEach(function(family){
              var pools=catalog[family]&&catalog[family].pools;
              Object.keys(pools||{}).forEach(function(id){if(/^[1-9][0-9]*$/.test(id))knownGachaIds[id]=true;});
            });
            output.body.offlineGachaCatalog={version:1,scheduleIds:Object.keys(knownGachaIds).map(Number)};
            if(catalog.supportObservedGacha)output.body.gameUser=hydrate('gameUser',observedSupport.projectGameUser(saved.profile,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')),catalog);
            output.body.userGachaGroupList=gacha.projectGroups(saved.profile,catalog);
            if(catalog.selectableGacha&&catalog.selectableGacha.drawEnabled===true)
              output.body.userGachaKindList=gacha.projectKinds(saved.profile,catalog,contentTime());
            // Response-only bridge for campaign1399's unchanged native menu E.
            // Economic eligibility comes from the same effective schedule as draw;
            // never infer a quota from the content date or captured account counts.
            if(path==='/magica/api/page/GachaTop'&&output.body.campaignList.some(function(c){return c.id===1399;})){
              var badgeSchedule=output.body.gachaScheduleList.filter(function(s){return s.id===1573;})[0];
              var badgeMaster=freeCampaignPool.schedule.gachaKindList.filter(function(k){return k.gachaKindId===157321;})[0];
              var badgeEligible=badgeSchedule.enable===true&&badgeSchedule.gachaKindList.some(function(k){
                return k.gachaKindId===157321&&k.beanKind==='RARE'&&k.needQuantity===0&&k.enable===true;
              });
              var badgeRows=clone(output.body.userGachaKindList||[]);
              var badgeRow=badgeRows.filter(function(r){return r.gachaKindId===157321;})[0];
              // A pristine account has no durable counter. This minimal display
              // row carries neither inventory nor counters and is never saved.
              if(!badgeRow){badgeRow={gachaKindId:157321};badgeRows.push(badgeRow);}
              badgeRow.gachaKind=clone(badgeMaster);
              // The carrier compares only date equality, not ordering or enable.
              // Map effective account-day availability into its content-day view,
              // just as contentClock.projectUser maps freeGachaAt. These dates are
              // presentation sentinels, NOT fabricated draw-history timestamps.
              var badgeDay=contentTime().slice(0,10);
              badgeRow.recentGachaAt=badgeEligible?contentClock.format(contentClock.parse(badgeDay+' 00:00:00')-86400000):badgeDay+' 00:00:00';
              output.body.userGachaKindList=badgeRows;
            }
          }
          return output;
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/MissionTop' && (catalog.missions||museumMissions.enabled(catalog))) {
          // Isolate the mission page's mutable fields; never copy its unrelated lottery receipts.
          var missionState=catalog.missions?missions.project(projectionCopy(saved.profile),catalog,now(),true).state:saved.profile.state;
          var missionPage=page(missionState,catalog,params,false);
          missions.monoPage(saved.profile,catalog,now(),missionPage.body,hydrate);
          missionPage.body.limitedChallengeGroupList=museumMissions.groups(saved.profile,catalog,now());
          missionPage.body.cnOfflineLimitedMissionStatus=museumMissions.pageStatus(saved.profile,catalog,now());
          if(missionPage.body.userLimitedChallengeList!==undefined)
            missionPage.body.userLimitedChallengeList=museumMissions.pageRows(saved.profile,catalog,now());
          if(missions.doppelEnabled(catalog))missionPage.body.userDoppelChallengeList=hydrate('userDoppelChallengeList',saved.profile.state.userDoppelChallengeList,catalog);
          return missionPage;
        }
        if(missions.doppelEnabled(catalog)){
          if((method==='GET'||method==='POST')&&path==='/magica/api/page/DoppelMissionTop')return page(saved.profile.state,catalog,params,false);
          if(method==='POST'&&path==='/magica/api/userDoppelChallenge/receive'){
            var doppelClaim=missions.receiveDoppel(saved,catalog,params,now(),hydrate);
            if(doppelClaim.changed)save(id,doppelClaim.profile,saved.revision);return ok(doppelClaim.body);
          }
        }
        if(method==='POST'&&museumMissions.enabled(catalog)&&/^\/magica\/api\/userLimitedChallenge\/receive(\/all)?$/.test(path)){
          var limitedClaim=museumMissions.apply(saved,catalog,params,path.slice(-4)==='/all',now(),hydrate);
          if(limitedClaim.changed)save(id,limitedClaim.profile,saved.revision);return ok(limitedClaim.body);
        }
        var missionRoute=/^\/magica\/api\/user(Daily|Total)Challenge\/receive(\/all)?$/.exec(path);
        if(method==='POST'&&missionRoute&&catalog.missions){
          var received=missions.apply(saved,catalog,missionRoute[1].toLowerCase(),!!missionRoute[2],params,now(),hydrate);
          if(received.changed)save(id,received.profile,saved.revision);
          return ok(received.body);
        }
        if ((method === 'GET' || method === 'POST') && /^\/magica\/api\/page\/Present(List|History)$/.test(path) && catalog.presents) {
          var inboxProfile=walpurgis.projectPresents(saved.profile,catalog,contentTime(),presents.enqueue);
          var presentPage=page(saved.profile.state,catalog,params,true),presentData=presents.page(inboxProfile,catalog,params,now(),path.indexOf('History')>=0,contentTime());
          Object.keys(presentData).forEach(function(k){presentPage.body[k]=presentData[k];});return presentPage;
        }
        if(method==='POST'&&path==='/magica/api/present/receive'&&catalog.presents){
          var inboxSaved={profile:walpurgis.projectPresents(saved.profile,catalog,contentTime(),presents.enqueue),revision:saved.revision};
          var receivedPresent=presents.receive(inboxSaved,catalog,params,now(),hydrate,contentTime(),projectionCopy);
          if(receivedPresent.changed)save(id,receivedPresent.profile,saved.revision);
          return ok(receivedPresent.body);
        }
        if(catalog.attributeEnhancement && (method==='GET'||method==='POST') && path==='/magica/api/page/CharaListComposeAttribute'){
          var attributePage=page(saved.profile.state,catalog,params,true);
          attributePage.body.atbEnhancementCellList=attributeEnhancement.page(catalog);return attributePage;
        }
        if(catalog.attributeEnhancement && method==='POST' && /^\/magica\/api\/userCharaAtbEnhancementCell\/(open|openAll)$/.test(path)){
          var composedAttribute=attributeEnhancement.apply(saved.profile,catalog,params,path.split('/').pop(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),projectionCopy);
          Object.keys(composedAttribute.body).forEach(function(k){if(MASTERS[k]||k==='gameUser')composedAttribute.body[k]=hydrate(k,composedAttribute.body[k],catalog);});
          if(composedAttribute.changed){missions.advance(saved.profile,composedAttribute.profile,catalog,{action:'attribute',openedCells:composedAttribute.body.userCharaAtbEnhancementCellList.length},now(),composedAttribute.body,hydrate);save(id,composedAttribute.profile,saved.revision);}return ok(composedAttribute.body);
        }
        if(catalog.mentalEnhancement && (method==='GET'||method==='POST') && path==='/magica/api/page/CharaEnhancementTree'){
          var spiritProfile=mentalEnhancement.project(saved.profile,catalog,projectionCopy),spiritPage=page(spiritProfile.state,catalog,params,true,Number(params.charaId)),spiritTree=mentalEnhancement.page(spiritProfile,catalog,params);
          spiritPage.body.charaEnhancementCellList=spiritTree.charaEnhancementCellList;
          // The original tree renderer also needs START when the warm page
          // omits value and this account has never opened this screen before.
          // Original Backbone merges this collection by cell id; the tree reads
          // only where({charaId:selected}). Never hydrate all 230 characters.
          if(!OWN.call(spiritPage.body,'userCharaEnhancementCellList'))
            spiritPage.body.userCharaEnhancementCellList=hydrateSpiritPageRows(spiritProfile.state.userCharaEnhancementCellList,catalog,Number(params.charaId));
          return spiritPage;
        }
        if(catalog.mentalEnhancement && method==='POST' && /^\/magica\/api\/userCharaEnhancementCell\/(open|multiOpen|reset)$/.test(path)){
          var spirit=mentalEnhancement.mutate(saved.profile,catalog,params,path.split('/').pop(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),projectionCopy);
          Object.keys(spirit.body).forEach(function(k){if(MASTERS[k]||k==='gameUser')spirit.body[k]=hydrate(k,spirit.body[k],catalog);});
          if(spirit.changed)save(id,spirit.profile,saved.revision);
          return ok(spirit.body);
        }
        if(catalog.patrol && (method==='GET'||method==='POST') && /^\/magica\/api\/page\/Patrol(Top|Result|LumpFormation|LumpResult)$/.test(path)){
          // An existing ledger is never migrated by prepareImported. Avoid decoding the entire save twice.
          if(path==='/magica/api/page/PatrolTop' && saved.profile.patrolLedger===undefined){
            // Persist migration metadata on the owned, unprojected snapshot.
            // Page-only chapter/mission/arena views must not rewrite old progress.
            var patrolImportSaved=store.load(id),importedPatrol=patrol.prepareImported(patrolImportSaved.profile,catalog,now(),options.random||Math.random);
            if(importedPatrol.changed){
              save(id,importedPatrol.profile,patrolImportSaved.revision);
              saved.profile.patrolLedger=importedPatrol.profile.patrolLedger;currentProfile=saved.profile;
            }
          }
          // 原结果页先保存浏览器中的结算前数值，再应用 end 响应。热进入时没有
          // value，返回整份已结算存档会提前覆盖旧数值，令经验/羁绊增量消失。
          // The original PatrolTop GET requests both the full collection masters
          // and owned rows. Copy each independently with the native data-only
          // clone; keep non-plain rows on its original JSON fallback.
          var patrolRead=method==='GET'&&path==='/magica/api/page/PatrolTop';
          // Never carry a projection across requests or even a changed clock
          // tick. The first requested patrol field still performs validation.
          var view=patrolRead?patrolSnapshot():null;
          var patrolPage=page(saved.profile.state,catalog,params,true,undefined,false,patrolRead,false,view),
              patrolModels=(view||patrol.project)(saved.profile,catalog,now());
          // Current absolute device deadlines belong only to the PatrolTop reply, never a receipt or save.
          if(path==='/magica/api/page/PatrolTop' && saved.profile.patrolLedger){
            var activeTeams=saved.profile.patrolLedger.active||{},deadlines=[];
            patrolModels.userPatrolList.forEach(function(row){
              var live=activeTeams[String(row.patrolArea.areaKey)];
              if(!row.canPlay||!live||!live.result||!row.userPatrolResult||row.userPatrolResult.status!=='EXPEDITION'||row.userPatrolResultId!==live.result.id)return;
              var w=live.wallStartedAt,d=live.durationMs;
              if(typeof w==='number'&&typeof d==='number'&&w>=0&&d>0&&Math.floor(w)===w&&Math.floor(d)===d&&w+d<=9007199254740991)
                deadlines.push([live.result.id,w+d]);
            });
            if(deadlines.length)patrolModels.offlinePatrolDeadlines=deadlines;
          }
          var patrolResultPage=/Result$/.test(path);
          Object.keys(patrolModels).forEach(function(k){
            if(!patrolResultPage||k==='offlinePatrolGeneration')patrolPage.body[k]=patrolModels[k];
          });return patrolPage;
        }
        if(catalog.patrol && method==='POST' && /^\/magica\/api\/patrol\/(start|startAll)$/.test(path)){
          return patrolAction(store.load(id),id,catalog,params,path.split('/').pop());
        }
        if((method==='GET'||method==='POST')&&path==='/magica/api/money/shop/list'){
          var stonePage=stonePurchase.page(saved.profile);stonePage.offlineProfileId=id;return ok(stonePage);
        }
        if(method==='POST'&&path==='/magica/api/offline/money/purchase'){
          if(params._offlineProfileId!==id)return failure('offline_purchase_profile_changed');
          var stones=stonePurchase.buy(saved,catalog,params,now(),hydrate);
          if(stones.changed)save(id,stones.profile,saved.revision);
          stones.body.offlineProfileId=id;return ok(stones.body);
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/ShopTop' && catalog.shops) {
          var shopSaved=shopEntrySaved,shopMigration=shops.enter(shopSaved.profile,catalog,now());
          if(shopMigration.changed){store.save(id,shopMigration.profile,shopSaved.revision);saved.profile.shopLedger=shopMigration.profile.shopLedger;currentProfile=saved.profile;}
          var shopPage=page(saved.profile.state,catalog,params,false),shopData=shops.page(saved.profile,catalog,now());
          if(saved.profile.museum976Voucher&&shopPage.body.userItemList&&shopData.shopList.some(function(s){return s.shopId===1700000976;})){
            var held=shops.museumBalance(saved.profile,catalog);
            if(held){var wallet=shopPage.body.userItemList;
              shopPage.body.userItemList=wallet.concat(hydrate('userItemList',[held],catalog));}
          }
          Object.keys(shopData).forEach(function(k){shopPage.body[k]=shopData[k];});
          var winter=catalog.dailyTowerEvents&&catalog.dailyTowerEvents[1120],shopView=shopPage.body;
          // Christmas String first run: the original shop selects the nine recorded lines
          // from this model and prefix. Do not reuse the exchange deadline or affect gacha.
          if(winter&&winter.event&&winter.event.eventId===1120&&winter.event.eventType==='DAILYTOWER'&&
             winter.event.startAt==='2020/12/16 17:30:00'&&winter.event.endAt==='2020/12/28 14:59:59'&&
             shopView.currentTime>=winter.event.startAt&&shopView.currentTime<=winter.event.endAt&&
             Array.isArray(shopView.campaignList)&&!shopView.campaignList.some(function(row){return row&&row.campaignType==='SHOP_VIEW';})){
            shopView.campaignList=shopView.campaignList.concat([{campaignType:'SHOP_VIEW',parameterMap:{LIVE2D:'101751',VOICEID:'vo_game_0802_'}}]);
          }
          return shopPage;
        }
        if(method==='POST'&&path==='/magica/api/shop/buy'&&catalog.shops){
          var purchase=shops.buy(saved,catalog,params,now(),hydrate,presents.enqueue,contentClock.time(currentProfile,now()));
          if(purchase.changed)save(id,purchase.profile,saved.revision,purchase.body);
          else if(saved.profile.shopLast&&saved.profile.shopLast.titleReplyVersion!==1){
            // Legacy receipts may predate the atomic title-reply field. Repair
            // only the returned view from already-owned, valid title rows.
            var legacyShopTitles=personalization.titleRows(saved.profile.state,catalog);
            if(legacyShopTitles.length)purchase.body.userTitleList=hydrate('userTitleList',legacyShopTitles,catalog);
          }
          return ok(purchase.body);
        }
        if ((method === 'GET' || method === 'POST') && /^\/magica\/api\/page\/(CharaCollection|MemoriaCollection|PieceCollection|DoppelCollection|EnemyCollection)$/.test(path) && catalog.collectionGalleries) {
          var gallery=galleries.project(saved.profile,catalog,path.split('/').pop()),galleryState=typeof MagiaNativeProfileJSON==='function'?MagiaNativeProfileJSON.clone(saved.profile.state):clone(saved.profile.state);
          Object.keys(gallery).forEach(function(k){if(k.indexOf('user')===0)galleryState[k]=gallery[k];});
          var galleryPage=page(galleryState,catalog,params,false);
          Object.keys(gallery).forEach(function(k){galleryPage.body[k]=gallery[k];});return galleryPage;
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/EventArenaRankingHistory') {
          var rankingHistoryPage=page(saved.profile.state,catalog,params,false);
          rankingHistoryPage.body.userArenaBattleRankingHistoryList=eventRecords.rankingHistory(saved.profile);
          return rankingHistoryPage;
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/EventRecord') {
          var recordPage=page(saved.profile.state,catalog,params,false);
          recordPage.body.userGroupBattle=eventRecords.project(saved.profile,catalog);
          return recordPage;
        }
        if ((method === 'GET' || method === 'POST') && (path==='/magica/api/page/MagiRepo'||path==='/magica/api/page/MagiRepoDetail')) {
          // Original cold detail fetch loads the list first; detail itself only
          // projects its requested owned/base models. Neither page mutates saves.
          var magiRepoPage=page(saved.profile.state,catalog,params,true);
          if(path==='/magica/api/page/MagiRepo') {
            if(!catalog.magiRepo||!Array.isArray(catalog.magiRepo.magiRepoList))throw Error('missing_magirepo_catalog');
            magiRepoPage.body.magiRepoList=clone(catalog.magiRepo.magiRepoList);
          }
          return magiRepoPage;
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/CollectionTop') {
          // Refresh the two progress-derived archive gates on warm entry too;
          // keep all other requested collections/deltas exactly as requested.
          var collectionTop=page(saved.profile.state,catalog,params,false);
          collectionTop.body.gameUser=hydrate('gameUser',saved.profile.state.gameUser,catalog);
          return collectionTop;
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/StoryCollection') {
          var collection=storyCollection.project(saved.profile.state,catalog,contentClock.time(saved.profile,now())),collectionState=typeof MagiaNativeProfileJSON==='function'?MagiaNativeProfileJSON.clone(saved.profile.state):clone(saved.profile.state);
          collectionState.userArenaBattle=collection.userArenaBattle;
          var archivePage=page(collectionState,singleRaidKnownPoints.archiveCatalog(saved.profile,catalog),params,false);
          Object.keys(collection).forEach(function(k){archivePage.body[k]=collection[k];});
          archivePage.body.offlineRetainedSelectionContext={schema:1,profileId:id};
          return archivePage;
        }
        if(method==='POST'&&path==='/magica/api/eventStory/unlock') {
          var archiveUnlock=storyCollection.unlock(saved,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),hydrate,contentClock.time(saved.profile,now()));
          if(archiveUnlock.changed)save(id,archiveUnlock.profile,saved.revision);
          return ok(archiveUnlock.body);
        }
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/ConfigTop') {
          var configPage=page(saved.profile.state,catalog,params,false);
          // ConfigTop's original template consumes these page-level flags in
          // addition to its model list (86 indexed archive responses). Local
          // profiles have no server transfer password or redemption campaign.
          configPage.body.setPassword=false;
          configPage.body.canChangeLoginName=!saved.profile.battleSession;
          configPage.body.rewardList=[];
          return configPage;
        }
    }
    // Original ranking owns only its source event, pending IDs and receipts.
    // Keep this helper outside the legacy dispatch AOT jump span.
    function dispatchOriginalRanking(saved,catalog,id,method,url,path,params) {
      if(!catalog.originalArenaRanking)return;
      var p=saved.profile,orPending=p.battleSession&&p.battleSession.kind==='ORIGINAL_ARENA_RANKING';
      var orResult=p.state.userArenaBattleResultList&&p.state.userArenaBattleResultList[0];
      var orOpponent=function(value){return typeof value==='string'&&value.indexOf('offline-ranking1220-')===0;};
      var orSelected=catalog.activityOverrideScope&&catalog.activityOverrideScope.rankingEventId===1220;
      var orActive=originalRanking.active(p,catalog,now()),tx=null;
      var pageRoute=/\/page\/EventArenaRanking(Top|Result)$/.test(path),query=String(url).split('?')[1];
      if(pageRoute&&query&&params.value===undefined)query.split('&').forEach(function(pair){var parts=pair.split('=');if(decodeURIComponent(parts[0])==='value')params.value=decodeURIComponent(parts.slice(1).join('=').replace(/\+/g,' '));});
      if(method==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&originalRanking.handlesResult(p,params.userQuestBattleResultId))
        tx=path==='/magica/api/quest/native/get'?originalRanking.get(saved,catalog,params,now()):originalRanking.result(saved,catalog,params,now());
      else if(method==='GET'&&/^\/magica\/api\/friend\/user\/offline-ranking1220-[^/]+$/.test(path))
        return ok({resultCode:'success',userProfile:originalRanking.opponentProfile(p,catalog,path.split('/').pop(),now())});
      else if((method==='GET'||method==='POST')&&path==='/magica/api/page/EventArenaRankingResult'&&(orOpponent(params.strUserId)||(!params.strUserId&&orResult&&orOpponent(orResult.opponentUserId)))){
        var resultBody=originalRanking.resultPage(p,catalog,params),resultState=typeof MagiaNativeProfileJSON==='function'?MagiaNativeProfileJSON.clone(p.state):clone(p.state);resultState.userArenaBattle=clone(resultBody.userArenaBattle);
        var resultPage=page(resultState,catalog,params,true);Object.keys(resultBody).forEach(function(k){resultPage.body[k]=resultBody[k];});return resultPage;
      }else if((method==='GET'||method==='POST')&&path==='/magica/api/page/EventArenaRankingTop'&&(orActive||orSelected)){
        tx=originalRanking.matching(saved,catalog,params,now(),false);
        var matchState=typeof MagiaNativeProfileJSON==='function'?MagiaNativeProfileJSON.clone(tx.profile.state):clone(tx.profile.state);matchState.userArenaBattle=clone(tx.body.userArenaBattle);var matchPage=page(matchState,catalog,params,true);
        Object.keys(tx.body).forEach(function(k){matchPage.body[k]=tx.body[k];});tx.body=matchPage.body;
      }else if(method==='POST'&&path==='/magica/api/arena/start'&&params.arenaBattleType==='RANKING'&&(orPending||orOpponent(params.opponentUserId)||orActive||orSelected))
        tx=originalRanking.start(saved,catalog,params,'offline-original-ranking-'+id+'-'+saved.revision,now());
      else if(method==='POST'&&path==='/magica/api/arena/reload'&&params.arenaBattleType==='RANKING'&&(orActive||orSelected))tx=originalRanking.matching(saved,catalog,params,now(),true);
      else if(method==='POST'&&path==='/magica/api/arena/ranking/cureReloadCountOfRanking'&&params.eventId===1220)tx=originalRanking.cureReload(saved,catalog,params,now());
      if(tx){if(tx.changed)save(id,tx.profile,saved.revision);return ok(tx.body);}
    }
    // Keep the added ranking branch outside the legacy dispatch bytecode jump span.
    function dispatchLocalRanking(saved,catalog,id,method,url,path,params) {
      if(localRanking.enabled(catalog)){
        var lrQuery=String(url).split('?')[1];if(/\/page\/EventArenaRanking(Top|Result)$/.test(path)&&lrQuery&&params.value===undefined)lrQuery.split('&').forEach(function(pair){var parts=pair.split('=');if(decodeURIComponent(parts[0])==='value')params.value=decodeURIComponent(parts.slice(1).join('=').replace(/\+/g,' '));});
        var lr=null;
        if(method==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&localRanking.handlesResult(saved.profile,params.userQuestBattleResultId))
          lr=path==='/magica/api/quest/native/get'?localRanking.get(saved,catalog,params,now()):localRanking.result(saved,catalog,params,now());
        else if((method==='GET'||method==='POST')&&path==='/magica/api/page/EventArenaRankingTop'){
          lr=localRanking.matching(saved,catalog,params,now(),false);
          var lrState=typeof MagiaNativeProfileJSON==='function'?MagiaNativeProfileJSON.clone(lr.profile.state):clone(lr.profile.state);lrState.userArenaBattle=clone(lr.body.userArenaBattle);var lrPage=page(lrState,catalog,params,true);Object.keys(lr.body).forEach(function(k){lrPage.body[k]=lr.body[k];});lr.body=lrPage.body;
        }else if((method==='GET'||method==='POST')&&path==='/magica/api/page/EventArenaRankingResult'){
          var lrBody=localRanking.resultPage(saved.profile,catalog,now()),lrResultState=typeof MagiaNativeProfileJSON==='function'?MagiaNativeProfileJSON.clone(saved.profile.state):clone(saved.profile.state);lrResultState.userArenaBattle=clone(lrBody.userArenaBattle);var lrResult=page(lrResultState,catalog,params,true);Object.keys(lrBody).forEach(function(k){lrResult.body[k]=lrBody[k];});return lrResult;
        }else if(method==='POST'&&path==='/magica/api/arena/start'&&params.arenaBattleType==='RANKING')lr=localRanking.start(saved,catalog,params,'offline-local-ranking-'+id+'-'+saved.revision,now());
        else if(method==='POST'&&path==='/magica/api/arena/reload'&&params.arenaBattleType==='RANKING')lr=localRanking.matching(saved,catalog,params,now(),true);
        if(lr){if(lr.changed)save(id,lr.profile,saved.revision);return ok(lr.body);}
      }
    }
    function groupAction(saved,id,catalog,path,params) {
      var heartPath=path.slice('/magica/api/regularEvent/groupBattle/'.length),heartTransaction;
      if(heartPath==='join'||heartPath==='battle/start'||heartPath==='battle/simulate/start'){
        var admission=activityTimeline.groupAdmission(saved.profile,catalog,now());
        if(admission&&!admission.entryCriteria)throw Error('group_entry_condition_not_met');
        if(admission&&!admission.battlePeriod)throw Error('group_battle_out_of_period');
      }
      if(heartPath==='difficulty')heartTransaction=groupBattle.difficulty(saved,catalog,params,now());
      else if(heartPath==='join')heartTransaction=groupBattle.join(saved,catalog,now());
      else if(heartPath==='changeGroupName')heartTransaction=groupPages.changeName(saved,catalog,params,now());
      else if(heartPath==='battle/detail')return ok(groupPages.detail(saved.profile,catalog,params,now()));
      else if(heartPath==='battle/log')return ok(groupPages.logs(saved.profile,catalog,params,now()));
      else if(heartPath==='rankingList')return ok(groupPages.rankings(saved.profile,catalog,now()));
      else if(heartPath==='rewardList'){var rewards=clone(catalog.groupBattle.rewards);rewards.cnOfflinePermanent=!catalog.activityTimeline;return ok(rewards);}
      else if(heartPath==='battle/start'||heartPath==='battle/simulate/start')heartTransaction=groupBattle.start(saved,catalog,params,'offline-heart-'+id+'-'+saved.revision,now(),heartPath==='battle/simulate/start');
      else if(heartPath==='good')throw Error('offline_group_has_no_remote_members');
      else throw Error('unsupported_group_action');
      if(heartTransaction.changed)save(id,heartTransaction.profile,saved.revision);return ok(heartTransaction.body);
    }
    // Prepare from durable data; projected unlocks/teams/missions never flow back.
    // The historical gift and a real account day share a single CAS at the end.
    // These page/settings routes already own a private projected tree. Keep
    // all event validations and their original order without cloning the full slot twice.
    function projectHomeEvents(saved,catalog,method,path,ownedProjection){
      var ownedHome=ownedProjection&&(
        (/^(GET|POST)$/i.test(method)&&(path==='/magica/api/page/TopPage'||path==='/magica/api/page/MyPage'||path==='/magica/api/page/BackgroundSet'))||
        (method==='POST'&&(path==='/magica/api/userLive2d/set'||path==='/magica/api/gameUser/setBackground')));
      saved.profile=museum.project(saved.profile,catalog,now(),ownedHome);
      saved.profile=museumMissions.project(saved.profile,catalog,now(),ownedProjection);
      saved.profile=extermination.project(saved.profile,catalog,now(),ownedHome);
    }
    function homeEntry(saved,method,path){
      return path==='/magica/api/page/MyPage'&&/^(GET|POST)$/i.test(method)?{profile:saved.profile,revision:saved.revision,post:String(method).toUpperCase()==='POST'}:null;
    }
    function prepareHomeVisit(saved,entry,catalog){
      if(!entry)return;
      var wall=now(),gift=scene0LoginGifts.prepare(entry.profile,catalog,wall,projectionCopy),
          p=gift&&gift.changed?gift.profile:entry.profile,
          mark=gacha.annHome(entry.profile,catalog,contentTime());
      if(mark){p=Object.assign({},p);p.fourthAnniversaryHome=mark;saved.profile.fourthAnniversaryHome=mark;entry.ann=true;}
      var v=entry.post?attendance.prepare(p,catalog,wall):null;
      if(gift&&gift.changed)saved.profile.presentBox=clone(p.presentBox);
      if(v&&v.viewRows!==null)saved.profile.state.userTotalChallengeList=clone(v.viewRows);
      if(mark||v||gift&&gift.changed){entry.commit=v?v.profile:p;entry.gift=!!(gift&&gift.changed);entry.visit=!!v;entry.rows=!!(v&&v.rowsChanged);}
    }
    function loginAwareMainPage(saved,entry,id,catalog,params,path) {
      var result=mainPage(saved.profile,catalog,params,path,!!entry && !entry.post);
      if(entry&&entry.commit){
        var next=entry.commit,rev=store.save(id,next,entry.revision);
        // Return only the fields being confirmed, not the full pre-commit slot.
        // Read the new bank after the page-builder stack and its old trees unwind.
        result.homeReadback={id:id,rev:rev,gift:entry.gift,box:entry.gift?JSON.stringify(next.presentBox):null,
          ann:entry.ann,annStamp:entry.ann?JSON.stringify(next.fourthAnniversaryHome):null,
          visit:entry.visit,attendance:entry.visit?JSON.stringify(next.localAccountAttendance):null,
          newOwner:next.localAttendanceNewOwner,rows:entry.rows,challenge:entry.rows?JSON.stringify(next.state.userTotalChallengeList):null};
      }
      return result;
    }
    // Keep local profile projection outside the large dispatcher for Rhino AOT jump limits.
    function localFriendProfile(saved,catalog,id,path) {
      var profileUserId=path.split('/').pop();
      if(profileUserId===saved.profile.state.gameUser.userId)return ok(personalization.selfProfile(saved.profile,catalog,hydrate));
      var mirrorProfile=arena.opponentProfile(saved.profile,catalog,profileUserId,now(),function(){return store.loadReplays(id);});
      return mirrorProfile?ok(mirrorProfile):failure('local_profile_not_found',404);
    }
    // Keep metadata admission outside the large dispatcher for Rhino AOT jump limits.
    function pendingGroupMetadataScope(catalog) {
      var scope=catalog.activityOverrideScope;
      return scope&&/^group:/.test(scope.specialSelectionId)&&!scope.specialEvent&&groupPages.enabled(catalog)?scope:null;
    }
    function bindGroupMetadata(scope,profile,catalog,wallTime) {
      // A gated heart preference can leave the runtime on the actual dated
      // heart instead. Bind its metadata to this request's resolved backend,
      // not to the unavailable preference. Keep the original dates and entry
      // gates; never promote an out-of-period fallback or another mode.
      var admission=activityTimeline.groupAdmission(profile,catalog,wallTime);
      if(!admission||(admission.visible&&admission.entryCriteria))
        scope.specialEvent=catalog.groupBattle.event;
    }
    // Keep the native Rhino dispatch method below its short-branch limit.
    // The native router enters the mirror precursor, then POSTs whcmClear only from
    // its win URL. Retire returns to MainQuest. Neither a page nor a read grants a win.
    var secondPartOpeningEntry=null;
    function secondPartOpening(saved,id,catalog,method,path,params){
      var pg=path==='/magica/api/page/SecondPartLastRouter',pre='103305-1_eP5wU',post='103305-3_eP5wU';
      var win=path==='/magica/api/quest/secondPartLast/whcmClear',adv=params.adventureId;
      var reg=method==='POST'&&path==='/magica/api/userQuestAdventure/regist'&&(adv===pre||adv===post);
      if(secondPartOpeningEntry&&(secondPartOpeningEntry.id!==id||path==='/magica/api/page/MainQuest'))secondPartOpeningEntry=null;
      if(!pg&&!reg&&!win)return null;
      if((pg&&method!=='GET')||(win&&method!=='POST'))return failure('second_part_mirror_method',405);
      var p=saved.profile,st=p.state,user=st.gameUser,owner=user&&user.userId,sec=catalog.tables&&catalog.tables.section&&catalog.tables.section[103305];
      var sections=(st.userSectionList||[]).filter(function(v){return v&&v.sectionId===103305;});
      if(!owner||!sec||sec.questType!=='MAIN'||sec.genericId!==33||sec.genericIndex!==5||sec.secret!=='eP5wU'||
          sections.length!==1||sections[0].userId!==owner||sections[0].canPlay!==true||sections[0].cleared!==false||
          (user.isWhcmClear!=null&&typeof user.isWhcmClear!=='boolean')||!Array.isArray(st.userQuestAdventureList)||p.battleSession||p.scene0Session||
          p.nativePrologue&&p.nativePrologue.phase==='opening'||user.userQuestBattleResultId)throw Error('second_part_mirror_opening_not_available');
      function ownedRead(story){
        var rows=st.userQuestAdventureList.filter(function(v){return v&&v.adventureId===story;});
        if(rows.length>1||rows.length&&rows[0].userId!==owner)throw Error('second_part_mirror_inconsistent_record');
        return rows[0]||null;
      }
      if(pg){
        // Native onceGet omits value entirely when every model is already cached.
        var reply=page(st,catalog,params.value===undefined?{value:[]}:params,false);
        secondPartOpeningEntry={id:id,owner:owner,rev:saved.revision};return reply;
      }
      var entry=secondPartOpeningEntry;
      if(!entry||entry.id!==id||entry.owner!==owner||entry.rev!==saved.revision)throw Error('second_part_mirror_context_changed');
      if(win&&Object.keys(params).length)throw Error('second_part_mirror_result_shape');
      var before=ownedRead(pre),after=ownedRead(post),won=user.isWhcmClear===true;
      if(!won&&after)throw Error('second_part_mirror_inconsistent_record');
      function commit(nextState){
        var out=Object.assign({},p,{state:nextState});var rev=store.save(id,out,saved.revision);
        entry.rev=rev||saved.revision+1;
      }
      if(win){
        if(!before&&!won)throw Error('second_part_mirror_opening_not_read');
        var next=won?user:Object.assign({},user,{isWhcmClear:true});
        if(!won)commit(Object.assign({},st,{gameUser:next}));
        return ok({resultCode:'success',gameUser:hydrate('gameUser',next,catalog)});
      }
      if(Object.keys(params).length!==1||adv===pre&&won||adv===post&&!won)throw Error('second_part_mirror_story_phase');
      var existing=adv===pre?before:after;
      if(existing)return ok({resultCode:'success',userQuestAdventureList:[clone(existing)]});
      var row={userId:owner,adventureId:adv,skipped:false,createdAt:contentTime()};
      commit(Object.assign({},st,{userQuestAdventureList:st.userQuestAdventureList.concat([row])}));
      return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
    }
    function decodePageProjection(url,path,params){
      // A fully cached onceGet sends an explicit empty projection. Missing
      // value remains the legacy full-bootstrap contract for older clients.
      if (/^\/magica\/api\/page\//.test(path)) {
        var projectionQuery=String(url).split('?')[1];
        if(projectionQuery&&params.value===undefined)projectionQuery.split('&').forEach(function(pair){
          var parts=pair.split('=');
          if(decodeURIComponent(parts[0])==='value')params.value=decodeURIComponent(parts.slice(1).join('=').replace(/\+/g,' '));
        });
        if(params.value==='')params.value=[];
      }
    }
    function accomplishSelectionPage(saved,id,catalog,method,path,params){
        if(path==='/magica/api/page/EventSingleRaidTop'||params.offlinePlaybackTicket!==undefined){var entry1129=raid1129Request(saved,id,catalog,method,path,params);if(entry1129)return entry1129;}
      if (path==='/magica/api/page/EventAccomplishTop'||path==='/magica/api/quest/start'){var threeDisplay=threeAccomplish.dispatch(saved.profile,catalog,method,path,params,hydrate,contentTime());if(threeDisplay)return threeDisplay;}
      // Read-only ACCOMPLISH page consumes current owned state before unrelated projections.
      var accomplishSelectionReply=eventAccomplishSelection.dispatch(saved.profile,catalog,method,path,params,hydrate,contentTime(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
      if(accomplishSelectionReply){
        if(accomplishSelectionReply.updatedProfile){store.save(id,accomplishSelectionReply.updatedProfile,saved.revision);accomplishSelectionReply.body.offlineAccomplishSelection.initialization.persisted=true;}
        return {status:accomplishSelectionReply.status,body:accomplishSelectionReply.body};
      }
      return null;
    }
    // This restores the first documented route, not a general raid unlock.
    var blueFirstPending=null,blueFirstSerial=0,blueFirstInstance=Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
    function blueFirstEligibility(saved,catalog,cap){
      var p=saved.profile,pt=(cap.points||[]).filter(function(x){return x.pointId===11&&x.sectionId===512901&&x.status==='NEW';});
      if(!raid1129Eligible(p,catalog)||cap.eventId!==1129||cap.incomplete||cap.mode!=='opening'||pt.length!==1||cap.points.length!==1)return false;
      var src=catalog.singleRaidArchiveMasters.editions['1129'],master=src.pointBySection['512901'];
      return !!(master&&master.pointId===11&&master.initialStatus==='NEW'&&master.startStory==='512901-1_xkLfz'&&src.questBattle['5129011'].sectionId===512901);
    }
    function blueFirstOwned(p,aid){
      var list=(p.state.userQuestAdventureList||[]).filter(function(r){return r.adventureId===aid;});
      if(list.length>1||list.length&&list[0].userId!==p.state.gameUser.userId)throw Error('invalid_owned_raid_opening');
      return list.length===1;
    }
    function blueFirstRead(saved,id,catalog,method,url,params,blue){
      var cap=blue.body.offlineDependenceBlue,p=saved.profile;blueFirstPending=null;
      if(method!=='GET'||!blueFirstEligibility(saved,catalog,cap))return blue;
      var main=raid1129Row(p),point=blueFirstOwned(p,'512901-1_xkLfz');
      if(!main&&point)return blue;
      var pageRes=raid1129Request(saved,id,catalog,'GET','/magica/api/page/EventSingleRaidTop',params);
      if(!pageRes||pageRes.status!==200)return blue;
      var body=pageRes.body,base=body.offlineSingleRaidOpening;delete body.offlineSingleRaidOpening;
      body.offlineDependenceBlue=cap;var action={eventId:1129,pointId:11,sectionId:512901,questBattleId:5129011};
      if(!main){action.stage='opening';action.storyId=base.storyId;action.ticket=base.playbackTicket+'-'+blueFirstInstance;raid1129Pending.ticket=action.ticket;}
      else if(!point){
        action.stage='pointStory';action.storyId='512901-1_xkLfz';action.ticket='blue11-'+blueFirstInstance+'-'+(++blueFirstSerial)+'-'+now()+'-'+saved.revision;
        blueFirstPending={ticket:action.ticket,user:p.state.gameUser.userId,slot:id,epoch:p.localStorageEpoch||'',revision:saved.revision,clock:JSON.stringify(p.contentClock)};
      }else{
        action.stage='formation';var a=catalog.singleRaidArchiveMasters.editions['1129'];
        action.section=clone(a.section['512901']);action.quest=clone(a.questBattle['5129011']);
        action.displayTitle='宝崎のヒーローコンビ';action.battleAvailable=false;
      }
      body.offlineBlueFirstAction=action;return ok(body);
    }
    function blueFirstWrite(saved,id,catalog,method,path,params){
      if(method!=='POST')return null;
      if(path==='/magica/api/quest/start'&&params.questBattleId===5129011){
        var p=saved.profile;
        if(raid1129Eligible(p,catalog)&&raid1129Row(p)&&blueFirstOwned(p,'512901-1_xkLfz')){
          var hold=failure('raid1129_first_settlement_unavailable',409);
          hold.body.errorTxt='已到达首关出击确认。缺少本期掉落表及区域结算记录，未开战，未消耗AP。';return hold;
        }
        return null;
      }
      if(path!=='/magica/api/userQuestAdventure/regist'||params.adventureId!=='512901-1_xkLfz'||!OWN.call(params,'offlineBluePointTicket'))return null;
      var p2=saved.profile,v=blueFirstPending,view=singleRaidKnownPoints.display1129(p2,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());
      if(!v||!view||!blueFirstEligibility(saved,catalog,view.body.offlineDependenceBlue)||!raid1129Row(p2)||blueFirstOwned(p2,params.adventureId)||
        v.ticket!==params.offlineBluePointTicket||v.slot!==id||v.user!==p2.state.gameUser.userId||v.epoch!==(p2.localStorageEpoch||'')||v.revision!==saved.revision||v.clock!==JSON.stringify(p2.contentClock)||Object.keys(params).length!==2)return failure('blue1129_point_not_pending',409);
      var out=projectionCopy(p2),row={userId:v.user,adventureId:'512901-1_xkLfz',createdAt:contentTime(),skipped:false};
      out.state.userQuestAdventureList.push(row);store.save(id,out,saved.revision);blueFirstPending=null;return ok({resultCode:'success',userQuestAdventureList:[clone(row)]});
    }


    // Validate the actual selection on the same gameplay path as other single raids. No AP/reward transaction exists for this first edition yet.
    function firstNanohaConfirmation(saved,catalog,params){
      var wall=now(),prepared=singleRaidKnownPoints.prepare1063Party(saved.profile,catalog,params,'first1063-formation-check',wall);
      var party=prepared.native.playerList,selected=party.filter(function(p){return p.helper;})[0];
      var hold=failure('nanoha_first_formation_preview_only',409);
      hold.body.errorTxt='编队已核对：己方 '+(party.length-1)+' 人、助战 1 人。首发战利品规则仍待核实，本次未开战、未消耗 AP。';
      hold.body.offlineFirstFormation={questBattleId:5063011,memberCount:party.length,selectedSupportCardId:selected.cardId,selectedSupportPosition:selected.pos,baseAP:prepared.usedAp,chargedAP:0};
      return hold;
    }
    var rerunStories=nanohaPointStory.create(store,function(p){var r=singleRaidKnownPoints.display1096(p,'GET','/magica/api/page/EventSingleRaidTop',{eventId:1096},contentTime());return r&&r.body.offlineNanohaRerun;},contentTime,b1061Instance);
    function firstHistoricalRequest(saved,id,method,url,path,params){
      if(method==='POST'&&(OWN.call(params,'offlineNanohaStoryTicket')||OWN.call(params,'offlineNanohaStoryAction')))return rerunStories.write(saved,id,options.catalogs[id],path,params);
      if(method==='POST'&&(path==='/magica/api/userQuestAdventure/regist'||path==='/magica/api/userQuestAdventure/skip')&&OWN.call(params,'offlineDazeMemoryTicket'))return dzMemoryWrite(saved,id,path,params);
      if(method==='POST'&&(path==='/magica/api/userQuestAdventure/regist'||path==='/magica/api/userQuestAdventure/skip')&&OWN.call(params,'offlineDazeAreaTicket'))return dzAreaWrite(saved,id,path,params);
      if(method==='POST'&&(path==='/magica/api/userQuestAdventure/regist'||path==='/magica/api/userQuestAdventure/skip')&&OWN.call(params,'offlineDazeOpeningTicket'))return dazeIntroWrite(saved,id,path,params);
      if(method==='POST'&&(path==='/magica/api/userQuestAdventure/regist'||path==='/magica/api/userQuestAdventure/skip')&&OWN.call(params,'offlineCrossOpeningTicket'))return crossIntroWrite(saved,id,path,params);
      if(method==='POST'&&(path==='/magica/api/userQuestAdventure/regist'||path==='/magica/api/userQuestAdventure/skip')&&OWN.call(params,'offlineBellSecondTicket'))return b1061Record(saved,id,path,params,true);
      if(method==='POST'&&(path==='/magica/api/userQuestAdventure/regist'||path==='/magica/api/userQuestAdventure/skip')&&OWN.call(params,'offlineBellFirstTicket'))return b1061Record(saved,id,path,params);
      if(method==='POST'&&(path==='/magica/api/userQuestAdventure/regist'||path==='/magica/api/userQuestAdventure/skip')&&OWN.call(params,'offlineRebelFirstTicket'))return r1065Record(saved,id,path,params);
      var r=historicalSingleRaidPage(saved,id,method,url,path,params);return r&&r.body&&r.body.offlineRebel1065?r1065Read(r,saved,id):r;
    }
    function cross1072CatalogForProfile(c,p){
      if(p.offlineNanoha1096First&&p.offlineNanoha1096First.owner===p.state.gameUser.userId)c=singleRaidKnownPoints.nanoha1096Slice(c);
      // Request-local only: a missing imported table must use the original scan.
      var raid={scanned:false,bell:false,cross:false};
      c=importedStaticCatalog(c,p,raid);
      var active=p.battleSession&&p.battleSession.quest,rows=p.state.userQuestBattleList||[];
      if(c.battle&&(active&&(active.questBattleId===5061011||active.questBattleId===5061021)||
          (raid.scanned?raid.bell:rows.some(function(r){return r.questBattleId===5061011||r.questBattleId===5061021;}))))
        c=singleRaidKnownPoints.bell1061Slice(c);
      if(active&&active.questBattleId===5072011||
          (raid.scanned?raid.cross:rows.some(function(r){return r.questBattleId===5072011;})))
        c=singleRaidKnownPoints.cross1072Slice(c);
      return c;
    }
    function bell1061Ready(profile,requireIntro){
      if(!profile||profile.kind==='full-unlock'||profile.battleSession||profile.scene0Session||openingPending(profile)||!profile.state.user||['TU997','TU999'].indexOf(profile.state.user.tutorialId)<0||profile.state.gameUser.userQuestBattleResultId)return false;
      var cap=singleRaidKnownPoints.display1061(profile,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime()),v=cap&&cap.body.offlineBell1061,uid=profile.state.gameUser.userId;
      if(!v||!v.phase||v.partial||!v.points.some(function(x){return x.s===506101;}))return false;
      var f=profile.offlineBell1061FirstArea,qrows=(profile.state.userQuestBattleList||[]).filter(function(r){return r.questBattleId===5061011;}),points=(profile.state.userEventSingleRaidPointList||[]).filter(function(w){return w&&w.point&&w.point.sectionId===506101;});
      if(f&&(f.owner!==uid||!Number.isSafeInteger(f.count)||f.count<0||f.count>2)||qrows.length&&qrows[0].canPlay===false||points.some(function(w){return w.missionCount!=null&&(!Number.isSafeInteger(w.missionCount)||w.missionCount<0);}))return false;
      if(requireIntro&&(!b1061Row(profile,uid)||profile.offlineBell1061Pending!=null))return false;
      return true;
    }
    function bell1061SecondReady(p,withIntro){
      var x=singleRaidKnownPoints.display1061(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime()),uid=x&&b1061SecondOwner(p,x.body.offlineBell1061);
      return !!(uid&&(!withIntro||b1061Row(p,uid,'506101-3')&&p.offlineBell1061SecondPending==null));
    }
    function bell1061SecondPreview(saved,c,params){
      if(!bell1061SecondReady(saved.profile,true))throw Error('bell1061_second_area_locked');
      var b=singleRaidKnownPoints.bell1061SecondParty(saved.profile,c,params,now()),r=failure('bell1061_second_rewards_unverified',409),p=b.native.playerList;
      r.body.errorTxt='本期两波敌人与编队已核对；本关原掉落规则尚未核实，未开战、未扣 AP。';
      r.body.offlineBell1061SecondFormation={questBattleId:b.quest.questBattleId,sectionId:b.quest.sectionId,baseAP:b.usedAp,chargedAP:0,turnLimit:b.native.scenario.limitTurn,friendCard:p.filter(function(v){return v.helper;})[0].cardId,ownedMembers:p.filter(function(v){return !v.helper;}).length,waves:b.native.waveList.map(function(w){return w.enemyList.map(function(e){return {pos:e.pos,hp:e.hp,attribute:e.align};});})};
      return r;
    }
    function bell1061Start(saved,id,method,path,params){
      var p=saved.profile,c=singleRaidKnownPoints.bell1061Slice(importedStaticCatalog(options.catalogs[id],p));
      if(method!=='POST'||!p.battleSession&&!bell1061Ready(p,true)||!Number.isSafeInteger(params.deckType)||params.deckType<11||params.deckType>15||params.npcHelpId!==undefined||!params.helperUserId)throw Error('bell1061_normal_party_required');
      if(!p.battleSession){
        p=clone(p);saved={revision:saved.revision,profile:p};var st=p.state,uid=st.gameUser.userId;
        settlement.start1061Clock(p,Date.parse(contentTime().replace(/\//g,'-').replace(' ','T')+'Z'));
        [['userSectionList','sectionId',506101],['userQuestBattleList','questBattleId',5061011]].forEach(function(x){var list=st[x[0]],rows=list.filter(function(v){return v[x[1]]===x[2];});if(rows.length>1||rows.length&&(rows[0].userId!==uid||rows[0].canPlay===false))throw Error('bell1061_foreign_progress');
          if(!rows.length){var row={userId:uid,canPlay:true,cleared:false};row[x[1]]=x[2];if(x[2]===5061011)row.missionStatus1=row.missionStatus2=row.missionStatus3='NON_CLEAR';list.push(row);}
        });
      }
      return nativeBattleDispatch(saved,id,c,method,path,params);
    }
    function cross1072Ready(p,cap){
      if(!p||p.kind==='full-unlock'||p.battleSession||p.scene0Session||openingPending(p)||p.state.gameUser.userQuestBattleResultId||!p.state.user||['TU997','TU999'].indexOf(p.state.user.tutorialId)<0)return false;
      if(!cap){var r=singleRaidKnownPoints.display1072(p,'GET','/magica/api/page/EventSingleRaidTop',{},contentTime());cap=r&&r.body.offlineCross1072;}
      return !!(cap&&cap.eventId===1072&&cap.phase>=1&&!cap.partial&&cap.points.some(function(w){return w.s===507201;}));
    }
    function cross1072Start(saved,c,params){
      if(!cross1072Ready(saved.profile))throw Error('cross1072_first_locked');
      var b=singleRaidKnownPoints.cross1072Party(saved.profile,importedStaticCatalog(c,saved.profile),params,now()),r=failure('cross1072_first_rewards_unverified',409);
      r.body.errorTxt='真实编队与本关敌人已核对；金箱内物品和掉落分布待核实，未开战、未扣 AP。';
      r.body.offlineCross1072FirstFormation={questBattleId:b.quest.questBattleId,baseAP:b.usedAp,chargedAP:0,turnLimit:b.native.scenario.limitTurn,missionList:b.native.scenario.missionList,players:b.native.playerList.map(function(v){return {cardId:v.cardId,pos:v.pos,helper:!!v.helper,attribute:v.align};}),waves:b.native.waveList.map(function(w){return w.enemyList.map(function(e){return {pos:e.pos,hp:e.hp,attribute:e.align};});})};return r;
    }
    function historicalSingleRaidPage(saved,id,method,url,path,params) {
      var battleCatalog=options.catalogs[id],bank=battleCatalog.rebel1065Encounters;
      if(method==='POST'&&path==='/magica/api/quest/start'&&String(params.questBattleId)==='5109121'){var pending=failure('daze1109_area2_encounter_unavailable',409);pending.body.errorTxt='和美复刻 1-2 初级尚未开放战斗，未消耗 AP。';return pending;}
      if(method==='POST'&&path==='/magica/api/quest/start'&&String(params.questBattleId)==='5109111'){var hold=failure('daze1109_first_encounter_unavailable',409);hold.body.errorTxt='和美复刻 1-1 初级尚未开放战斗，未消耗 AP。';return hold;}
      if(method==='POST'&&path==='/magica/api/quest/start'&&String(params.questBattleId)==='5008111'){var hold=failure('daze1008_first_encounter_unavailable',409);hold.body.errorTxt='和美初版 1-1 初级尚未开放战斗，未消耗 AP。';return hold;}
      if(method==='POST'&&path==='/magica/api/quest/start'&&(params.questBattleId===5096011||params.questBattleId===5096021||([5096041,5096042,5096043].indexOf(params.questBattleId)>=0))){
        var a12=params.questBattleId===5096021,a21=([5096041,5096042,5096043].indexOf(params.questBattleId)>=0);
        var pp=saved.profile,cc=singleRaidKnownPoints.nanoha1096Slice(battleCatalog);
        if(!cc.nanoha1096Sliced||!Number.isSafeInteger(params.deckType)||params.deckType<11||params.deckType>15||params.npcHelpId!==undefined||!params.helperUserId)throw Error('nanoha1096_normal_helper_required');
        if(!pp.battleSession){
          if(!(a21?singleRaidKnownPoints.rerun1096Area21:a12?singleRaidKnownPoints.rerun1096Second:singleRaidKnownPoints.rerun1096Opening)(pp,battleCatalog,contentTime(),false,a21?params.questBattleId:undefined))throw Error('nanoha1096_first_locked');pp=clone(pp);saved={profile:pp,revision:saved.revision};
          if(a12||a21){var su=pp.state.gameUser.userId,sid=a21?509604:509602,key=a21?'area21':'area12';if(!pp.offlineNanoha1096First[key]){pp.offlineNanoha1096First[key]={owner:su,policy:a21?'area21-kills-v1':'area12-damage-v1',count:0};}
            if(!pp.state.userQuestBattleList.some(function(v){return v.questBattleId===params.questBattleId;})){if(a21&&params.questBattleId!==5096041){var area=pp.offlineNanoha1096First[key];if(!area.startedTiers)area.startedTiers={};area.startedTiers[params.questBattleId]=true;}pp.state.userQuestBattleList.push({userId:su,eventId:1096,sectionId:sid,questBattleId:params.questBattleId,canPlay:true,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR'});}}
          if(!pp.offlineNanoha1096First){var uid=pp.state.gameUser.userId,ob=cc.singleRaidArchiveMasters.editions[1096].pointBySection[509601];pp.offlineNanoha1096First={owner:uid,policy:'nanoha-first-v1',count:0,next:false};
            pp.state.userSectionList.push({userId:uid,eventId:1096,sectionId:509601,canPlay:true,cleared:false});pp.state.userQuestBattleList.push({userId:uid,eventId:1096,sectionId:509601,questBattleId:5096011,canPlay:true,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR'});
            if(!pp.state.userEventSingleRaidPointList)pp.state.userEventSingleRaidPointList=[];pp.state.userEventSingleRaidPointList.push({userId:uid,eventId:1096,pointId:11,point:clone(ob),status:'NEW',missionCount:0});}
        }
        return nativeBattleDispatch(saved,id,cc,method,path,params);
      }
      if(method==='POST'&&path==='/magica/api/quest/start'&&params.questBattleId===5072011)return cross1072Start(saved,battleCatalog,params);
      if(method==='POST'&&path==='/magica/api/quest/start'&&params.questBattleId===5061021)return bell1061SecondPreview(saved,importedStaticCatalog(battleCatalog,saved.profile),params);
      if(method==='POST'&&path==='/magica/api/quest/start'&&params.questBattleId===5061011)return bell1061Start(saved,id,method,path,params);
      if(method==='POST'&&path==='/magica/api/quest/start'&&bank&&bank.quests[params.questBattleId]){
        var form1065=singleRaidKnownPoints.prepare1065Party(saved.profile,battleCatalog,params,'rebel1065-party-check',now()),team1065=form1065.native.playerList,waves1065=form1065.native.waveList;
        var held1065=failure('rebel1065_settlement_unverified',409);
        held1065.body.errorTxt='本期编队已核对。因战利品与区域结算规则尚未核实，本次未开战、未消耗 AP。';
        held1065.body.offlineRebel1065Formation={questBattleId:params.questBattleId,baseAP:form1065.usedAp,chargedAP:0,ownedCards:team1065.filter(function(v){return !v.helper;}).length,helperCard:team1065.filter(function(v){return v.helper;})[0].cardId,waves:waves1065.length,enemyPositions:waves1065.reduce(function(n,w){return n+w.enemyList.length;},0),turnLimit:form1065.native.scenario.limitTurn};
        return held1065;
      }
      if(method==='POST'&&path==='/magica/api/quest/start'&&params.questBattleId===5101011&&singleRaidKnownPoints.rebelFirstAdmitted(saved.profile,contentTime())){
        var form=singleRaidKnownPoints.prepare1101Party(saved.profile,options.catalogs[id],params,'rebel-first-formation',now()),troop=form.native.playerList,es=form.native.waveList[0].enemyList;
        var res=failure('rebel_first_formation_only',409);
        res.body.errorTxt='首战编队已核对。战利品表尚未核实，未开战、未消耗 AP。';
        res.body.offlineRebelFirstFormation={questBattleId:5101011,baseAP:form.usedAp,chargedAP:0,ownedCards:troop.filter(function(p){return !p.helper;}).length,helperCard:troop.filter(function(p){return p.helper;})[0].cardId,enemies:es.map(function(e){return {pos:e.pos,hp:e.hpStart};}),turnLimit:form.native.scenario.limitTurn};
        return res;
      }
      if(method==='POST'&&path==='/magica/api/quest/start'&&params.questBattleId===5063011)
        return firstNanohaConfirmation(saved,options.catalogs[id],params);
      if(method==='POST'&&(params.offlineBluePointTicket!==undefined||path==='/magica/api/quest/start'&&params.questBattleId===5129011)){var firstWrite=blueFirstWrite(saved,id,options.catalogs[id],method,path,params);if(firstWrite)return firstWrite;}
      if(path==='/magica/api/page/EventSingleRaidTop'&&!/[?&](?:eventId|regularEventId)=/i.test(String(url))){
        var cross=singleRaidKnownPoints.display1072(saved.profile,method,path,params,contentTime());if(cross){var fc=cross.body.offlineCross1072;if(cross1072Ready(saved.profile,fc)){fc.firstFormationQuest=singleRaidKnownPoints.cross1072Form();fc.firstBattlePlayable=false;fc.firstFormationAvailable=Object.keys(battleCatalog.battle.localHelpers||{}).some(function(k){return profiles.localSupportAccess(saved.profile.state,battleCatalog,battleCatalog.battle.localHelpers[k],contentTime());});}return crossIntroRead(cross,saved,id);}
        var cross0=singleRaidKnownPoints.displayCross1023(saved.profile,method,path,params,contentTime());if(cross0)return cross0;
        var dz=singleRaidKnownPoints.displayDaze1008(saved.profile,method,path,params,contentTime());if(dz){if(dz.body&&dz.body.offlineDaze1008){var fo=dzFirstOffer(saved.profile,id,dz.body.offlineDaze1008);if(fo)dz.body.offlineDazeFirstHelpers=fo;}var ar=dz.body&&dzAreaOffer(saved,id,dz.body.offlineDaze1008);if(ar)dz.body.offlineDazeAreaStory=ar;return dazeIntroRead(dz,saved,id);}
        var dz=singleRaidKnownPoints.displayDaze1109(saved.profile,method,path,params,contentTime());if(dz){var cap1109=dz.body&&dz.body.offlineDaze1109,ro=cap1109&&dzRerunOffer(saved.profile,id,cap1109);if(ro)cap1109.firstHelpers=ro;var second=cap1109&&dzRerunOffer(saved.profile,id,cap1109,true);if(second)cap1109.secondHelpers=second;if(cap1109)dzMemoryOffer(saved,id,cap1109);return dz;}
        var bell=singleRaidKnownPoints.display1061(saved.profile,method,path,params,contentTime());if(bell){var bc=bell.body.offlineBell1061;if(bc&&b1061SecondOwner(saved.profile,bc)){bc.secondFormationQuest=singleRaidKnownPoints.bell1061SecondForm();bc.secondBattlePlayable=false;}if(bc&&bell1061Ready(saved.profile,false)){bc.firstFormationQuest=singleRaidKnownPoints.bell1061Form();bc.firstBattlePlayable=Object.keys(battleCatalog.battle.localHelpers||{}).some(function(k){return profiles.localSupportAccess(saved.profile.state,battleCatalog,battleCatalog.battle.localHelpers[k],contentTime());});if(!b1061Owner(saved.profile,bc)&&bell1061Ready(saved.profile,true))bell.body.offlineBellFirstIntro={seen:true};}return b1061Read(bell,saved,id);}
        var firstBell=singleRaidKnownPoints.display1015(saved.profile,method,path,params,contentTime());if(firstBell)return firstBell;
        var rebelFirst=singleRaidKnownPoints.display1065(saved.profile,method,path,params,contentTime(),true);if(rebelFirst){
          var open1065=singleRaidKnownPoints.rebel1065Allowed(saved.profile,battleCatalog,5065011,contentTime());
          if(open1065&&rebelFirst.body.offlineRebel1065){var selected1065={};['questBattleId','sectionId','eventId','sectionIndex','questBattleType','npcHelpId','ap','difficulty','limitTurn','waveEnemyAttributeIdList'].forEach(function(k){selected1065[k]=clone(open1065.master[k]);});rebelFirst.body.offlineRebel1065.firstFormationQuest=selected1065;}
          return rebelFirst;
        }
        var rebel=singleRaidKnownPoints.display1101(saved.profile,method,path,params,contentTime());if(rebel){
          var cap=rebel.body.offlineRebel1101;if(cap&&singleRaidKnownPoints.rebelFirstAdmitted(saved.profile,contentTime()))cap.firstFormationQuest={"questBattleId":5101011,"sectionId":510101,"eventId":1101,"sectionIndex":1,"questBattleType":"NORMAL","npcHelpId":"166","ap":8,"difficulty":40,"limitTurn":3,"waveEnemyAttributeIdList":["DARK"]};
          return rebel;
        }
        var rumorsReplay=singleRaidKnownPoints.display1122(saved.profile,method,path,params,contentTime());if(rumorsReplay)return rumorsReplay;
        var rumorsFirst=singleRaidKnownPoints.display1075(saved.profile,method,path,params,contentTime());if(rumorsFirst)return rumorsFirst;
        var blue=singleRaidKnownPoints.display1129(saved.profile,method,path,params,contentTime());if(blue)return blueFirstRead(saved,id,options.catalogs[id],method,url,params,blue);
        var flower=singleRaidKnownPoints.display1123(saved.profile,method,path,params,contentTime());if(flower)return flower;
        var legend=singleRaidKnownPoints.display1158(saved.profile,method,path,params,contentTime());if(legend)return legend;
        var firstLegend=singleRaidKnownPoints.display1102(saved.profile,method,path,params,contentTime());if(firstLegend)return firstLegend;
        var nanoha=singleRaidKnownPoints.display1096(saved.profile,method,path,params,contentTime());if(nanoha){rerunStories.offer(saved,id,options.catalogs[id],nanoha.body.offlineNanohaRerun);var formation1096=singleRaidKnownPoints.rerun1096Opening(saved.profile,battleCatalog,contentTime());
          var offered1096=nanoha.body.offlineNanohaRerun.points[0];if(!formation1096&&battleCatalog.nanoha1096Opening&&nanoha.body.offlineNanohaRerun.mode==='opening'&&nanoha.body.offlineNanohaRerun.points.length===1&&offered1096.pointId===11&&offered1096.sectionId===509601&&offered1096.startStory&&offered1096.startStory.adventureId==='509601-1_wNSgQ'&&saved.profile.state.user.tutorialId==='TU997')formation1096=battleCatalog.singleRaidArchiveMasters.editions[1096].questBattle[5096011];
          if(Object.keys(battleCatalog.battle.localHelpers||{}).some(function(k){return profiles.localSupportAccess(saved.profile.state,battleCatalog,battleCatalog.battle.localHelpers[k],contentTime());})){var pack1096=function(formation1096){return {questBattleId:formation1096.questBattleId,sectionId:formation1096.sectionId,eventId:1096,sectionIndex:formation1096.sectionIndex,questBattleType:formation1096.questBattleType,npcHelpId:formation1096.npcHelpId,ap:formation1096.ap,difficulty:formation1096.difficulty,limitTurn:formation1096.limitTurn,waveEnemyAttributeIdList:clone(formation1096.waveEnemyAttributeIdList)};
};if(formation1096)nanoha.body.offlineNanohaRerun.openingFormation=pack1096(formation1096);var q12=singleRaidKnownPoints.rerun1096Second(saved.profile,battleCatalog,contentTime());if(q12)nanoha.body.offlineNanohaRerun.secondFormation=pack1096(q12);var c21=nanoha.body.offlineNanohaRerun.points.find(function(v){return v.pointId===21&&v.sectionId===509604;}),q21=c21&&singleRaidKnownPoints.rerun1096Area21(saved.profile,battleCatalog,contentTime(),!!(c21.startStory||c21.afterStory));if(q21){nanoha.body.offlineNanohaRerun.area21Formation=pack1096(q21);var extra=[5096042,5096043].map(function(id){return singleRaidKnownPoints.rerun1096Area21(saved.profile,battleCatalog,contentTime(),!!(c21.startStory||c21.afterStory),id);}).filter(Boolean);if(extra.length)nanoha.body.offlineNanohaRerun.area21Upper=extra.map(pack1096);}}
          return nanoha;}var cupFirst=singleRaidKnownPoints.display1063(saved.profile,method,path,params,contentTime());if(cupFirst){
          if(nanohaFirstSupportOpening(saved.profile))cupFirst.body.offlineNanohaFirst.firstSupportPreview={questBattle:{"questBattleId":5063011,"eventId":1063,"sectionId":506301,"sectionIndex":1,"difficulty":40,"ap":8,"npcHelpId":"162","questBattleType":"NORMAL","waveEnemyAttributeIdList":["TIMBER","DARK"],"limitTurn":99},scope:'ordinary-support-formation-only'};
          return cupFirst;
        }
      }
      return singleRaidKnownPoints.dispatch(saved.profile,method,path,params,url,id);
    }
    function projectWitchAndTower(saved,catalog,ownedProjection,method,path,params){
      saved.profile=eventWitch.project(saved.profile,catalog,contentTime(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),ownedProjection,method,path,params,saved);
      saved.profile=dailyTower.project(saved.profile,catalog,contentTime(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),ownedProjection);
    }
    // Keep the fully projected page out of the write transaction. The plan is
    // private to this synchronous dispatch; nothing from the network can set it.
    function commitPaidRestart(plan){
      if(store.selected()!==plan.id)throw Error('stale_profile');
      var source=store.load(plan.id);
      if(!source||source.revision!==plan.revision||JSON.stringify(source.profile.battleSession)!==plan.session)
        throw Error('stale_profile');
      // load() hands its caller fresh mutable containers, never the projected
      // tree. The only mutations here replace recoveryAttempt and clear a quote.
      var session=source.profile.battleSession;
      if(nativeContinue.restartAttempt(session,plan.epoch))plan.revision=store.save(plan.id,source.profile,source.revision);
      plan.session=JSON.stringify(session);
    }
    // Keep separate bytecode methods for the native JS compiler; no route ordering change.
    function dispatchMuseumBattle(saved,id,catalog,method,path,params){
      if(museum.enabled(catalog)&&method==='POST'&&path==='/magica/api/regularEvent/accomplish/cure'){
        var recoveredMuseum=museum.cure(saved,catalog,params,now());
        if(recoveredMuseum.changed)save(id,recoveredMuseum.profile,saved.revision);return ok(recoveredMuseum.body);
      }
      if(method==='POST'&&path==='/magica/api/quest/start'&&museum.handlesQuest(catalog,params.questBattleId)){
        var museumStart=museum.start(saved,catalog,params,now(),'offline-museum-'+id+'-'+saved.revision);
        if(museumStart.changed)save(id,museumStart.profile,saved.revision);return ok(museumStart.body);
      }
      if(method==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&museum.handlesResult(saved.profile,params.userQuestBattleResultId)){
        var museumBattle=path==='/magica/api/quest/native/get'?museum.get(saved,catalog,params,now()):museum.result(saved,catalog,params,now());
        if(museumBattle.changed)save(id,museumBattle.profile,saved.revision);return ok(museumBattle.body);
      }
      return null;
    }
    function dispatch(method, url, input, committedRestart) {
      try {
        var id = store.selected();
        if (!id) return failure('no_selected_offline_profile',503);
        if(committedRestart&&id!==committedRestart.id)return failure('stale_profile');
        var saved = store.load(id), catalog = options.catalogs[id];
        if(committedRestart&&(!saved||saved.revision!==committedRestart.revision))return failure('stale_profile');
        if (!saved || !catalog || !catalog.tables) return failure('missing_profile_or_catalog',503);
        catalog=cross1072CatalogForProfile(catalog,saved.profile);
        currentProfile=saved.profile;
        var path = String(url).replace(/^(?:https?:)?\/\/[^/]+/i,'').split('?')[0];
        // Native confirmation sends form data, not JSON. Only the original
        // query, one AP refill and single-continue commands are accepted here.
        if (path === '/magica/api/money/process') {
          if (String(method).toUpperCase() !== 'POST') return failure('invalid_money_method',405);
          var continueOp;
          if(input==='COMMAND_TYPE=1')continueOp=nativeContinue.query(saved,catalog,hydrate);
          else if(input==='COMMAND_TYPE=2&ITEM_TYPE=1&ITEM_NUMBER=1')continueOp=ap.useMoney(saved,catalog,now(),hydrate);
          else if(input==='COMMAND_TYPE=2&ITEM_TYPE=3&ITEM_NUMBER=1')continueOp=nativeContinue.charge(saved,catalog,hydrate);
          else return failure('offline_money_command_not_implemented',400);
          if(continueOp.changed)store.save(id,continueOp.profile,saved.revision);
          return ok(continueOp.body);
        }
        // AnnounceView uses ajaxSimpleGet with no body to mark visible news read.
        // This changes only the selected profile's marker, not rewards/progress.
        if (path === '/magica/api/gameUser/read/announcement') {
          if (String(method).toUpperCase() !== 'GET') return failure('invalid_announcement_read_method',405);
          var readParams=(input===undefined||input===null||input==='')?{}:
            (typeof input==='string'?JSON.parse(input):input);
          if(!readParams||typeof readParams!=='object'||Array.isArray(readParams)||Object.keys(readParams).length)
            return failure('invalid_announcement_read_input',400);
          var readProfile=projectionCopy(saved.profile),readAt=contentTime();
          readProfile.state.gameUser.announcementViewAt=readAt;
          var readUser=contentClock.projectUser(hydrate('gameUser',readProfile.state.gameUser,catalog),readProfile,now());
          // Avoid unrelated gameplay projections on this small metadata write.
          if(saved.profile.state.gameUser.announcementViewAt!==readAt)store.save(id,readProfile,saved.revision);
          return ok({resultCode:'success',gameUser:readUser});
        }
        var params = typeof input === 'string' ? JSON.parse(input) : input || {};
        // The original ArenaHistoryView sends JSON null for this read-only list.
        // Keep null/scalar rejection unchanged for every mutating API.
        if (params === null && method === 'POST' &&
            (path === '/magica/api/arena/getSaveReplayList' || path === '/magica/api/page/Scene0StorySelectAfterFilm1')) params = {};
        // QuestStoryOnly F2 Day3 calls simplePageModelGet(..., null, callback).
        // ajaxControl serializes that exact page request as the JSON text null.
        if (!params || typeof params !== 'object' || Array.isArray(params)) return failure('invalid_json',400);
        decodePageProjection(url,path,params);
        var mirrorOpening=secondPartOpening(saved,id,catalog,method,path,params);if(mirrorOpening)return mirrorOpening;
        var knownRaidReply=firstHistoricalRequest(saved,id,method,url,path,params);if(knownRaidReply)return knownRaidReply;
        var accomplishReply=accomplishSelectionPage(saved,id,catalog,method,path,params);if(accomplishReply)return accomplishReply;
        // No global ranking exists in standalone play. Keep profile/catalog and
        // input validation above, but do not rebuild every gameplay projection
        // merely to return the unchanged unranked response.
        if(String(method).toUpperCase()==='GET'&&path==='/magica/api/totalForcesRanking/getRanking')return ok({resultCode:'success'});

        if(method==='POST'){var missionPrep=eventPreparationRecovery(saved,id,catalog,path,params);if(missionPrep)return missionPrep;}
        if(method==='POST'){var arenaRecoveryReply=paidArenaRecovery(saved,id,catalog,path,params);if(arenaRecoveryReply)return arenaRecoveryReply;var heartRecoveryReply=heartRecovery(saved,id,path,params);if(heartRecoveryReply)return heartRecoveryReply;}
        // Exit a broken frozen encounter before unrelated page/catalog projection.
        if(method==='POST'&&path==='/magica/api/quest/native/recovery/abandon')return abandonRecovery(saved,id,catalog,params);
        // QuestBattleSelect's original ON/OFF switch persists this preference.
        // Keep this metadata write independent of gameplay projections/rewards.
        if (path === '/magica/api/gameUser/skipAdventure') {
          if (String(method).toUpperCase() !== 'POST') return failure('invalid_skip_adventure_method',405);
          if (Object.keys(params).length !== 1 || typeof params.skipAdventure !== 'boolean')
            return failure('invalid_skip_adventure_input',400);
          var skipProfile=projectionCopy(saved.profile);
          skipProfile.state.gameUser.skipAdventure=params.skipAdventure;
          var skipUser=contentClock.projectUser(hydrate('gameUser',skipProfile.state.gameUser,catalog),skipProfile,now());
          if(saved.profile.state.gameUser.skipAdventure!==params.skipAdventure)
            store.save(id,skipProfile,saved.revision);
          return ok({resultCode:'success',gameUser:skipUser});
        }
        // Cold/legacy profiles predate title bookkeeping. Recover from their
        // durable owned progress before any page-only unlock projections run.
        if(/^(GET|POST)$/i.test(method)&&/^\/magica\/api\/page\/(TopPage|MyPage|ConfigTop)$/.test(path)){
          var restoredTitles=personalization.missingTitles(saved.profile,catalog,now());
          if(restoredTitles.length){
            var titleProfile=projectionCopy(saved.profile);titleProfile.state.userTitleList=(titleProfile.state.userTitleList||[]).concat(restoredTitles);
            store.save(id,titleProfile,saved.revision);titleProfile=null;titleUpdates=titleUpdates.concat(restoredTitles);saved=store.load(id);currentProfile=saved.profile;
          }
        }
        saved=recoverLegacyArenaPreparation(saved,id,method,path);currentProfile=saved.profile;
        // Old saves with episode 5 complete predate the 1+7 original episode 6 rows.
        // Cold pages need a projection only; the first real start includes those rows in its own commit.
        if(/^(GET|POST)$/i.test(method)&&/^\/magica\/api\/page\/(?:TopPage|MyPage|MainQuest|QuestBattleSelect|StoryCollection)$/.test(path))
          saved.profile=storyOnly.episode6Access(saved.profile,catalog,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '));
        catalog=activityOverride.scope(catalog,saved.profile,now(),path,params);
        catalog=museum.scope(catalog,saved.profile,now(),path,params);
        activityOverride.admit(saved.profile,catalog,path,params);
        // This metadata check validates the retained battle itself, not gallery,
        // event or character-page projections. Keep restart/cancel below intact.
        if((String(method).toUpperCase()==='POST'&&path==='/magica/api/quest/native/recovery/check')||earlyPreparationCancel(saved.profile,method,path,params))return pendingRecovery(saved,id,catalog,path,params,true);
        var originalRankingResponse=dispatchOriginalRanking(saved,catalog,id,method,url,path,params);
        if(originalRankingResponse)return originalRankingResponse;
        var rankingResponse=dispatchLocalRanking(saved,catalog,id,method,url,path,params);
        if(rankingResponse)return rankingResponse;
        // Arena-mission sessions have no questBattle master; route before DailyTower's quest selector.
        if(arenaMission.enabled(catalog)&&String(method).toUpperCase()==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&arenaMission.handlesResult(saved.profile,params.userQuestBattleResultId)){
          var amNative=path==='/magica/api/quest/native/get'?arenaMission.get(saved,catalog,params,now()):arenaMission.result(saved,catalog,params,now());
          if(amNative.changed)save(id,amNative.profile,saved.revision);return ok(amNative.body);
        }
        catalog=eventWitch.scope(catalog,saved.profile,params,contentTime(),path);
        var previousGroupEvent=saved.profile.groupBattle&&saved.profile.groupBattle.eventId;
        if(catalog.groupBattleEvents)catalog=groupBattle.scope(catalog,saved.profile,params,contentTime(),path);
        var groupMetadataScope=pendingGroupMetadataScope(catalog);
        if(groupMetadataScope)bindGroupMetadata(groupMetadataScope,saved.profile,catalog,now());
        var groupSelectionChanged=catalog.groupBattleEvents&&previousGroupEvent!==catalog.groupBattle.event.regularEventId;
        // Keep a request-scoped event view. Never replace the shared catalog or
        // persist a selected event over another profile's battle/save state.
        if((catalog.dailyTower||catalog.dailyTowerEvents)&&!(saved.profile.battleSession&&saved.profile.battleSession.kind==='ARENA_MISSION'))
          catalog=dailyTower.scope(catalog,saved.profile,params,contentTime(),path);
        if(String(method).toUpperCase()==='POST'&&path==='/magica/api/test/logger/error'){
          if(params.schema!=='MagiaCNClientError/v2'||typeof params.message!=='string')return failure('invalid_client_diagnostic',400);
          // Do not let a missing remote logging route replace the original JS
          // exception with a second generic 404 modal. No gameplay API is muted.
          var stored=false;
          try{
            var context={profileKind:saved.profile.kind,contentTime:contentTime(),clockMode:saved.profile.contentClock?saved.profile.contentClock.mode:'wall',
              limitedMissions:museumMissions.diagnostics(saved.profile,catalog)};
            var selection=catalog.activityOverrideScope;
            if(selection){context.mirrorSelectionId=selection.mirrorSelectionId;context.specialSelectionId=selection.specialSelectionId;}
            store.recordClientError(id,params,now(),context);stored=true;
          }catch(diagnosticError){}
          return ok({resultCode:'success',diagnosticStored:stored,localOnly:true});
        }
        // Single and batch claims use the unprojected durable profile and their own earned deltas.
        // Store loads provide independent containers; no global page model is needed to settle.
        if(catalog.patrol && String(method).toUpperCase()==='POST' && (path==='/magica/api/patrol/end'||path==='/magica/api/patrol/endAll')){
          readQueryValue(url,params);
          return patrolAction(saved,id,catalog,params,path.split('/').pop());
        }
        // Isolate once for every route, then transfer the request-owned tree
        // through projections. Mutation handlers still take their own working
        // copy; this removes repeated full-save cloning before those handlers.
        // Writable fields are owned. Read-only lottery history and the
        // non-carry battles on large compose requests may be shared.
        // Shop entry persists quota metadata on the unprojected snapshot, not the
        // page-only unlock view. Retain its revision for CAS instead of decoding
        // the same history again after projections. No write occurs before them.
        var shopEntrySaved=/^(GET|POST)$/i.test(method)&&path==='/magica/api/page/ShopTop'&&catalog.shops?{profile:saved.profile,revision:saved.revision}:null;
        // Memoria posts still run every validation and page projection. Only the
        // original progress lists may be serialized: their dated view is not a win.
        var pieceMethod=pieceAction(method,path),pieceProgress;
        if(pieceMethod){
          pieceProgress={};
          storyLists.forEach(function(k){
            if(OWN.call(saved.profile.state,k))pieceProgress[k]=saved.profile.state[k];
          });
        }
        var loginEntrySaved=homeEntry(saved,method,path);
        var ownedProjection=true;
        var targets=pieceMethod==='compose'&&composeCopyTargets(saved.profile,catalog);
        var copyPiece=targets?function(p){return composeCopy(p,targets);}:projectionCopy;
        saved.profile=copyPiece(saved.profile);
        prepareHomeVisit(saved,loginEntrySaved,catalog);
        var findQuest=storyQuests(saved.profile.state);
        saved.profile=mainPartTwoProfile(saved.profile,catalog,ownedProjection,findQuest);
        saved.profile=enhancementProfile(saved.profile,catalog,ownedProjection,findQuest);
        saved.profile=characterProfile(saved.profile,catalog,ownedProjection,findQuest);
        saved.profile=sideStory.project(saved.profile,catalog,ownedProjection,findQuest);
        saved.profile=puellaHistoria.project(saved.profile,catalog,ownedProjection,contentTime(),findQuest);
        saved.profile=eventTower.project(saved.profile,catalog,contentTime(),findQuest);
        saved.profile=puellaPillar.project(saved.profile,catalog,ownedProjection);
        saved.profile=eventBranch.project(saved.profile,catalog,contentTime(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),ownedProjection,findQuest);
        findQuest=null;
        projectWitchAndTower(saved,catalog,ownedProjection,method,path,params);
        saved.profile=walpurgis.project(saved.profile,catalog,contentTime(),new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),ownedProjection);
        saved.profile=eventTraining.project(saved.profile,catalog,contentTime(),ownedProjection);
        saved.profile=galleries.remember(saved.profile,catalog,ownedProjection);
        if(catalog.missions&&(catalog.missions.progress||missions.doppelEnabled(catalog)))saved.profile=missions.project(saved.profile,catalog,now(),ownedProjection);
        saved.profile=arena.prepare(saved.profile,catalog,now(),ownedProjection);
        if(groupPages.enabled(catalog))saved.profile=groupBattle.project(saved.profile,catalog,now(),ownedProjection);
        projectHomeEvents(saved,catalog,method,path,ownedProjection);
        currentProfile=eventWitch.finishOrdinaryView(saved);
        readQueryValue(url,params);
        method = String(method).toUpperCase();
        if(arenaMission.enabled(catalog)){
          var am=null,amPage=/^\/magica\/api\/page\/EventArenaMission(Top|Stage|Result)$/.test(path);
          if(amPage&&(method==='GET'||method==='POST'))return arenaMissionPage(saved,id,catalog,method,path,params);
          if(method==='POST'&&path==='/magica/api/event/arenaMission/reload')am=arenaMission.matching(saved,catalog,params,now(),true);
          else if(method==='POST'&&path==='/magica/api/event/arenaMission/start')am=arenaMission.start(saved,catalog,params,'offline-arena-mission-'+id+'-'+saved.revision,now());
          else if(method==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&arenaMission.handlesResult(saved.profile,params.userQuestBattleResultId))am=path==='/magica/api/quest/native/get'?arenaMission.get(saved,catalog,params,now()):arenaMission.result(saved,catalog,params,now());
          if(am){if(am.changed)save(id,am.profile,saved.revision);return ok(am.body);}
        }
        var auxiliaryResult=branchDispatch(saved,id,catalog,method,path,params)||auxiliaryDispatch(saved,id,catalog,method,path,params,shopEntrySaved);
        if(auxiliaryResult)return auxiliaryResult;
        var exResult=exterminationDispatch(saved,id,catalog,method,path,params);
        if(exResult)return exResult;
        if(museum.enabled(catalog)&&(method==='GET'||method==='POST')&&path==='/magica/api/page/RegularEventAccomplishTop'){
          var museumPage=page(saved.profile.state,catalog,params,false),museumModels=museum.page(saved.profile,catalog,now());
          Object.keys(museumModels).forEach(function(k){museumPage.body[k]=museumModels[k];});
          // Warm native views may omit cached model keys. Refresh only the two
          // progress collections that this original page needs to select a floor.
          ['userSectionList','userQuestBattleList'].forEach(function(k){museumPage.body[k]=hydrate(k,museumModels[k]||saved.profile.state[k],catalog,saved.profile.state.gameUser.userId);});
          return museumPage;
        }
        if(groupPages.enabled(catalog)&&(method==='GET'||method==='POST')&&path==='/magica/api/page/RegularEventGroupBattleTop'){
          var admission=activityTimeline.groupAdmission(saved.profile,catalog,now());
          if(admission&&(!admission.entryCriteria||(!admission.battlePeriod&&!saved.profile.groupBattle))){
            // Original frontend displays its own participation-condition/period
            // popup when no membership is projected. Retain any durable earlier
            // membership, rewards and decks; never create them on a locked read.
            var locked=page(saved.profile.state,catalog,params,false);
            locked.body.regularEventList=groupPages.metadata(saved.profile,catalog,now()).regularEventList;
            locked.body.entryCriteria=admission.entryCriteria;
            delete locked.body.userRegularEventGroupBattle;
            return locked;
          }
          var heartJoin=groupBattle.enter(saved,catalog,now());
          if(heartJoin.changed||groupSelectionChanged)save(id,heartJoin.profile,saved.revision);
          currentProfile=heartJoin.profile;
          var heartPage=page(currentProfile.state,catalog,params,false),heartModels=groupPages.page(currentProfile,catalog,now());
          Object.keys(heartModels).forEach(function(k){heartPage.body[k]=heartModels[k];});
          // A warm original client may omit these models. Always deliver the
          // newly seeded decks/quest/section, never leave its old locks cached.
          ['userDeckList','userQuestBattleList','userSectionList'].forEach(function(k){if(!OWN.call(heartPage.body,k))heartPage.body[k]=hydrateOwnedState(k,currentProfile,catalog);});
          if(OWN.call(heartPage.body,'userLimitedChallengeList')&&!OWN.call(heartPage.body,'userItemList')){
            var heldMedal=groupBattle.paidWallet(currentProfile,catalog,now());
            if(heldMedal)heartPage.body.userItemList=hydrate('userItemList',[heldMedal],catalog);
          }
          return heartPage;
        }
        if(groupPages.enabled(catalog)&&method==='POST'&&path.indexOf('/magica/api/regularEvent/groupBattle/')===0)return groupAction(saved,id,catalog,path,params);
        if(arena.enabled(catalog)&&(method==='GET'||method==='POST')&&/^\/magica\/api\/page\/Arena(Top|FreeRank|Simulate|Result|History|Reward)$/.test(path)){
          var mirrorName=path.split('/').pop(),mirrorTransaction=mirrorName==='ArenaFreeRank'?arena.matching(saved,catalog,now(),false):null;
          var mirrorPage=page(saved.profile.state,catalog,params,true),mirrorModels=mirrorTransaction?mirrorTransaction.body:arena.page(saved.profile,catalog,mirrorName,now());
          Object.keys(mirrorModels).forEach(function(k){mirrorPage.body[k]=mirrorModels[k];});
          if(mirrorName==='ArenaHistory'||mirrorName==='ArenaResult')mirrorPage.body.userArenaBattleResultList=arena.markSavedReplays(mirrorPage.body.userArenaBattleResultList||saved.profile.state.userArenaBattleResultList,store.loadReplays(id),now());
          mirrorPage.body.currentTime=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
          mirrorPage.body.eventList=[];mirrorPage.body.regularEventList=[];mirrorPage.body.campaignList=[];
          if(mirrorName==='ArenaTop'&&localRanking.enabled(catalog)&&arena.progress.canEnter(saved.profile.state,catalog,now())){var lrActive=localRanking.active(saved.profile,catalog,now());if(lrActive){var lrModels=localRanking.projected(saved.profile,catalog,lrActive,now());Object.keys(lrModels).forEach(function(k){mirrorPage.body[k]=lrModels[k];});mirrorPage.body.rankingClosing=false;}}
          if(mirrorName==='ArenaTop'&&originalRanking.enabled(catalog)&&arena.progress.canEnter(saved.profile.state,catalog,now())){var orEvent=originalRanking.active(saved.profile,catalog,now());if(orEvent){var orModels=originalRanking.projected(saved.profile,catalog,orEvent,now());Object.keys(orModels).forEach(function(k){mirrorPage.body[k]=orModels[k];});mirrorPage.body.rankingClosing=false;}}
          if(mirrorTransaction&&mirrorTransaction.changed)save(id,mirrorTransaction.profile,saved.revision);
          return mirrorPage;
        }
        if(arena.enabled(catalog)&&method==='POST'&&path==='/magica/api/arena/reload'){
          if(params.arenaBattleType!=='FREE_RANK')throw Error('unsupported_arena_battle_type');
          var mirrorReload=arena.matching(saved,catalog,now(),true);if(mirrorReload.changed)save(id,mirrorReload.profile,saved.revision);return ok(mirrorReload.body);
        }
        if(arena.enabled(catalog)&&method==='POST'&&path==='/magica/api/arena/start'){
          var mirrorStart=arena.start(saved,catalog,params,'offline-arena-'+id+'-'+saved.revision,now());
          if(mirrorStart.changed)mirrorStart.profile.battleSession.nativeScopeVersion=1;
          if(mirrorStart.changed)save(id,mirrorStart.profile,saved.revision);return ok(mirrorStart.body);
        }
        if ((method === 'GET' || method === 'POST') && PAGE.test(path)) return loginAwareMainPage(saved,loginEntrySaved,id,catalog,params,path);
        if ((method === 'GET' || method === 'POST') && path==='/magica/api/page/BackgroundSet')return page(saved.profile.state,catalog,params,false);
        if(method==='GET'&&/^\/magica\/api\/friend\/user\/[^/]+$/.test(path))return localFriendProfile(saved,catalog,id,path);

        if(method==='POST'&&(path==='/magica/api/user/changeName'||path==='/magica/api/prologue/changeName')){
          var renamed=personalization.apply(saved,catalog,'changeName',params,hydrate);
          if(renamed.changed)save(id,renamed.profile,saved.revision);
          return ok(renamed.body);
        }
        if(method==='POST'&&(/^\/magica\/api\/gameUser\/(changeLeader|editComment|setBackground|setDisplayTitle|setVisibleRankingClassType)$/.test(path)||path==='/magica/api/userLive2d/set'||path==='/magica/api/userChara/visualize')){
          var personalized=personalization.apply(saved,catalog,path==='/magica/api/userLive2d/set'?'live2d':path==='/magica/api/userChara/visualize'?'visualize':path.split('/').pop(),params,hydrate,now());
          if(personalized.changed)save(id,personalized.profile,saved.revision);
          return ok(personalized.body);
        }
        if ((method === 'GET' || method === 'POST') && catalog.battle && catalog.battle.enhancementQuest && /^\/magica\/api\/page\/(EventQuest|SearchQuest)$/.test(path)){
          var searchPage=page(saved.profile.state,catalog,params,false);
          ['userChapterList','userSectionList','userQuestBattleList'].forEach(function(k){if(!OWN.call(searchPage.body,k))searchPage.body[k]=hydrateOwnedState(k,saved.profile,catalog);});
          if(path==='/magica/api/page/EventQuest'&&Array.isArray(searchPage.body.userQuestBattleList)){
            searchPage.body.userQuestBattleList.forEach(function(row){
              if(row.questBattleId<4000711||row.questBattleId>4000764)return;
              var preview=settlement.awakeningDetailPreview(catalog,row);
              if(preview)row.cnAwakeningRewardDetail=preview;
            });
          }
          if(path==='/magica/api/page/SearchQuest'&&searchPage.body.userQuestBattleList){
            var searchSections={};(saved.profile.state.userSectionList||[]).forEach(function(s){searchSections[s.sectionId]=s.canPlay;});
            searchPage.body.userQuestBattleList.forEach(function(row){
              var q=row.questBattle,sid=q.sectionId;
              // Keep the original search's cleared and supported-section gates;
              // enrich only currently available quests in this response clone.
              if(!row.cleared||searchSections[sid]!==true||
                  (sid>=400000&&sid<400070)||(sid>=500000&&sid<700000)||sid>=800000)return;
              var ids=settlement.materialSearchIds(catalog,q,saved.profile.state);if(!ids)return;
              var present={};for(var i=1;i<=10;i++){
                var item=q['dropItem'+i];if(!item)continue;
                Object.keys(item).forEach(function(k){var m=/^rewardCode\d+$/.test(k)&&/^GIFT_(\d+)_\d+$/.exec(item[k]);if(m)present[Number(m[1])]=true;});
              }
              var missing=ids.filter(function(id){return !present[id];});if(!missing.length)return;
              // Hydration can share immutable catalog masters. Enrich only this response.
              q=clone(q);row.questBattle=q;
              var slot=1;while(slot<10&&q['dropItem'+slot])slot++;
              var item=q['dropItem'+slot]||(q['dropItem'+slot]={}),field=1;
              missing.forEach(function(id){while(item['rewardCode'+field]!==undefined)field++;item['rewardCode'+field++]='GIFT_'+id+'_1';});
            });
          }
          return searchPage;
        }
        if(method==='POST'&&(path==='/magica/api/quest/native/recovery/check'||path==='/magica/api/quest/native/recovery/restart'||path==='/magica/api/quest/native/recovery/cancel'))return pendingRecovery(saved,id,catalog,path,params,false,committedRestart);
        if(method==='POST'&&path==='/magica/api/quest/native/resume/check'){
          var active=saved.profile.battleSession,owner=saved.profile.state.gameUser;
          if(!nativeResumeMatches(saved.profile,catalog,active,owner,params))
            return failure('offline_resume_state_mismatch');
          // The native bridge carries at most 4 MiB. Send the original battle
          // identity only; TopPage preloads the complete pre-result models
          // through Web before asking native to resume the battle. Partial
          // collections must never masquerade as a complete frontend cache.
          if(params.offlineResumeModels!==true)return ok({resultCode:'success',
            offlineResumeHydration:true,
            userQuestBattleResultList:clone(active.nativeResponse.webData.userQuestBattleResultList)});
          // Same ownership check and encounter clock, with no save/reroll/reward.
          var resume=page(saved.profile.state,catalog,{value:[
            'user','gameUser','userCardList','userCharaList','userTitleList',
            'userStatusList','userItemList','userQuestBattleList','userSectionList','userChapterList'
          ]},false,undefined,true);
          resume.body.userQuestBattleResultList=clone(active.nativeResponse.webData.userQuestBattleResultList);
          return resume;
        }
        if(method==='POST'&&(path==='/magica/api/gacha/select'||path==='/magica/api/gacha/select/memoria')){
          var selectedGacha=gacha.select(saved,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime());
          if(selectedGacha.changed)save(id,selectedGacha.profile,saved.revision);
          return ok(selectedGacha.body);
        }
        if(method==='POST'&&path==='/magica/api/gacha/probability'&&observedSupport.has(catalog,params.gachaScheduleId))throw Error('support_probability_not_published');
        if(method==='POST'&&path==='/magica/api/gacha/probability')return ok(gacha.probability(catalog,params.gachaScheduleId,saved.profile));
        if(method==='POST'&&path==='/magica/api/gacha/draw'&&observedSupport.has(catalog,params.gachaScheduleId)){
          var supportDraw=observedSupport.draw(saved,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime(),
            OWN.call(options,'random')?options.random:Math.random,function(key,value){return hydrate(key,value,catalog);});
          if(supportDraw.changed)save(id,supportDraw.profile,saved.revision);
          return ok(supportDraw.body);
        }
        if(method==='POST'&&path==='/magica/api/gacha/draw'&&catalog.gacha){
          var draw=gacha.draw(saved,catalog,params,new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),options.random,
            function(key,value){return hydrate(key,value,catalog);},contentTime());
          // The previous program may replay the saved draw receipt. Keep its raw
          // models free of unknown inventory; add the grant only to our reply.
          var receiptProfile=draw.changed?draw.profile:saved.profile;
          if(params.gachaScheduleId===976&&receiptProfile.museum976Voucher&&receiptProfile.museum976Voucher.drawRequest===params._offlineDrawId){
            var voucherRow=shops.museumBalance(receiptProfile,catalog);
            if(voucherRow)draw.body.userItemList=(draw.body.userItemList||[]).concat(hydrate('userItemList',[voucherRow],catalog));
          }
          if(draw.changed)save(id,draw.profile,saved.revision);
          return ok(draw.body);
        }
        if(method==='POST'&&path==='/magica/api/prologue/register'&&catalog.battle)return tutorial(saved,id,params,catalog);
        if(method==='POST'&&path==='/magica/api/gameUser/create')return openingCreateGameUser(saved,id,params,catalog);
        if(method==='POST'&&/^\/magica\/api\/userQuestAdventure\/(regist|skip)$/.test(path))return adventure(saved,id,catalog,path,params);
        if(arena.enabled(catalog)&&method==='POST'&&['/magica/api/quest/native/save/replay','/magica/api/arena/getSaveReplayList','/magica/api/quest/getReplayData'].indexOf(path)>=0){
          var mirrorReplays=store.loadReplays(id);
          if(path==='/magica/api/arena/getSaveReplayList')return ok(arena.savedReplays(saved.profile,catalog,mirrorReplays,now()));
          if(path==='/magica/api/quest/getReplayData')return ok(arena.replayData(saved.profile,mirrorReplays,params.replayId,now()));
          var savedReplay=arena.saveReplay(saved.profile,catalog,params,mirrorReplays,now());
          if(savedReplay.changed)store.saveReplays(id,savedReplay.library,saved.revision,mirrorReplays.revision);
          return ok(savedReplay.body);
        }
        var museumReply=dispatchMuseumBattle(saved,id,catalog,method,path,params);
        if(museumReply)return museumReply;
        if(groupPages.enabled(catalog)&&method==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&groupBattle.handlesResult(saved.profile,params.userQuestBattleResultId)){
          var heartBattle=path==='/magica/api/quest/native/get'?groupBattle.get(saved,catalog,params,now()):groupBattle.result(saved,catalog,params,now());
          if(heartBattle.changed)save(id,heartBattle.profile,saved.revision);return ok(heartBattle.body);
        }
        if(arena.enabled(catalog)&&method==='POST'&&['/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0&&arena.handlesResult(saved.profile,params.userQuestBattleResultId)){
          var mirrorBattle=path==='/magica/api/quest/native/get'?arena.get(saved,catalog,params,now()):arena.result(saved,catalog,params,now());
          if(mirrorBattle.changed)save(id,mirrorBattle.profile,saved.revision);return ok(mirrorBattle.body);
        }
        if(method==='POST'&&['/magica/api/quest/start','/magica/api/quest/native/get','/magica/api/quest/native/result/send'].indexOf(path)>=0){
          var sceneStamp=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),sceneTransaction;
          var storyTransaction,storyNow=now();
          if(path==='/magica/api/quest/start')storyTransaction=storyOnly.start(saved,catalog,params,sceneStamp,'offline-story-'+id+'-'+saved.revision,storyNow);
          else if(path==='/magica/api/quest/native/get')storyTransaction=storyOnly.get(saved,catalog,params,hydrate);
          else storyTransaction=storyOnly.result(saved,catalog,params,sceneStamp,storyNow,hydrate);
          if(storyTransaction){puellaHistoria.refresh(storyTransaction,catalog,hydrate,contentTime());if(storyTransaction.changed&&path==='/magica/api/quest/native/result/send'){var puellaReceipts=storyTransaction.profile.storyOnlyReceipts;puellaReceipts[puellaReceipts.length-1].response=storyOnly.cacheResponse(storyTransaction.body);}if(storyTransaction.changed)save(id,storyTransaction.profile,saved.revision);return ok(storyTransaction.body);}
          if(path==='/magica/api/quest/start')sceneTransaction=scene0Flow.start(saved,catalog,params,sceneStamp,'offline-scene0-'+id+'-'+params.questBattleId+'-'+saved.revision);
          else if(path==='/magica/api/quest/native/get')sceneTransaction=scene0Flow.get(saved,catalog,params,hydrate);
          else sceneTransaction=scene0Flow.result(saved,catalog,params,sceneStamp,hydrate,function(p,questId,body){museumMissions.advance(p,catalog,questId,true,contentTime(),now(),body);});
          if(sceneTransaction){if(sceneTransaction.changed)save(id,sceneTransaction.profile,saved.revision);return ok(sceneTransaction.body);}
          if(saved.profile.scene0Session)throw Error('another_story_in_progress');
        }
        var nativeBattleResult=nativeBattleDispatch(saved,id,catalog,method,path,params);if(nativeBattleResult)return nativeBattleResult;
        var settledResult=settlementDispatch(saved,id,catalog,method,path,params);if(settledResult)return settledResult;
        if(pieceMethod){
          var pieceStamp=new Date(now()).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
          var pieceOp=pieceMethod==='compose'
            ?pieceCompose.apply(saved,catalog,params,pieceStamp,hydrate,options.random,
              targets?function(p){return composeCopy(p,targets,true);}:projectionCopy)
            :pieceOperations.apply(saved,catalog,pieceMethod,params,hydrate,pieceStamp,projectionCopy);
          // A malformed quota date must fail before we commit the cost, not
          // while preparing the first response after the head was advanced.
          // Discard this preview; the receipt keeps unshifted account dates.
          if(pieceMethod==='compose'&&pieceOp.body.gameUser)
            contentClock.projectUser(pieceOp.body.gameUser,currentProfile,now());
          if(pieceOp.changed){
            if(pieceMethod==='compose'){
              missions.advance(saved.profile,pieceOp.profile,catalog,{action:'piece'},now(),pieceOp.body,hydrate);
              pieceOp.profile.pieceComposeLast.response=clone(pieceOp.body);
            }
            // Transfer the untouched pre-projection rows, including absence and
            // original order. No second decode or additional deep copy of the slot.
            storyLists.forEach(function(k){
              if(OWN.call(pieceProgress,k))pieceOp.profile.state[k]=pieceProgress[k];
              else delete pieceOp.profile.state[k];
            });
            var pieceRevision=saved.revision;
            // Everything written below comes from the independently prepared
            // transaction. Keep the pre-commit view for the response footer,
            // not the entire projected slot during the second read and save.
            if(pieceMethod==='compose'&&currentProfile===saved.profile){
              currentProfile=pieceReplyView(currentProfile);
              saved=null;
            }
            save(id,pieceOp.profile,pieceRevision,null,pieceMethod==='compose');
          }
          return ok(pieceOp.body);
        }
        if(method==='POST'&&path==='/magica/api/userItem/use')return useApItem(saved,id,catalog,params);
        if(method==='POST'&&path==='/magica/api/userChara/sale')return sellDestinyGems(saved,id,catalog,params);
        if (method === 'POST' && (path === '/magica/api/userCard/compose' || path === '/magica/api/userCard/composeEpisodeByItem' || path === '/magica/api/userCard/composeMagia' || AWAKEN.test(path) || LIMIT_BREAK.test(path) || DECK.test(path))) {
          // Future deck edits do not replace the frozen native battle party.
          // Extermination occupancy and ranking result projection still read live decks.
          var deckBattle = saved.profile.battleSession;
          if (DECK.test(path) && !(deckBattle && (deckBattle.exterminationEventId || deckBattle.kind === 'LOCAL_ARENA_RANKING'))) return deck(saved,id,catalog,path,params);
          if (deckBattle) return failure('battle_in_progress');
          if (path === '/magica/api/userCard/composeEpisodeByItem') return composeEpisode(saved,id,catalog,params);
          if (path === '/magica/api/userCard/composeMagia') return composeMagia(saved,id,catalog,params);
          if (LIMIT_BREAK.test(path)) return limitBreak(saved,id,catalog,path,params);
          if (AWAKEN.test(path)) return awaken(saved,id,catalog,path,params);
          return compose(saved,id,catalog,params);
        }
        return failure('offline_route_not_implemented',404);
      } catch (error) { var rejected=failure(String(error && error.message || 'offline_failure'));
        if(error&&error.groupResultNumbers)rejected.body.groupResultNumbers=error.groupResultNumbers;return rejected; }
    }
    return {dispatch:function(method,url,input){return dailyTower.withCatalogValidation(function(){titleUpdates=[];try{var response=dispatch(method,url,input);
      if(response.homeReadback){
        var proof=response.homeReadback;delete response.homeReadback;
        try{
          var back=store.load(proof.id);
          if(!back||back.revision!==proof.rev||proof.gift&&JSON.stringify(back.profile.presentBox)!==proof.box)throw Error('login_gift_write_readback_failed');
          if(proof.ann&&JSON.stringify(back.profile.fourthAnniversaryHome)!==proof.annStamp)throw Error('anniversary_home_readback_failed');
          if(proof.visit&&(JSON.stringify(back.profile.localAccountAttendance)!==proof.attendance||back.profile.localAttendanceNewOwner!==proof.newOwner||
              proof.rows&&JSON.stringify(back.profile.state.userTotalChallengeList)!==proof.challenge))throw Error('login_attendance_write_readback_failed');
          back=null;
        }catch(error){return failure(String(error&&error.message||'offline_failure'));}
      }
      if(response.paidRestart){
        var plan=response.paidRestart;
        currentProfile=null;
        try{commitPaidRestart(plan);response=dispatch(method,url,input,plan);}
        catch(error){response=failure(String(error&&error.message||'offline_failure'));}
      }
      // MyProfilePopup sorts nested title masters. Keep warm caches current,
      // including replayed progression responses whose first reply was lost.
      var titleCatalog=options.catalogs[store.selected()],titleBody=response.body;
      if(response.status===200&&currentProfile&&titleCatalog&&titleCatalog.tables.title&&
          (titleUpdates.length||['userTitleList','userCardList','userDoppelList','userChapterList','userSectionList','gachaAnimation'].some(function(k){return OWN.call(titleBody,k);})||
           /\/page\/(TopPage|MyPage|ConfigTop)(?:\?|$)/.test(String(url)))){
        var titleRows={},titleOrder=[];
        personalization.titleRows(currentProfile.state,titleCatalog).concat(titleBody.userTitleList||[],titleUpdates).forEach(function(r){
          if(!OWN.call(titleRows,String(r.titleId)))titleOrder.push(String(r.titleId));titleRows[String(r.titleId)]=r;
        });
        titleBody.userTitleList=hydrate('userTitleList',titleOrder.map(function(k){return titleRows[k];}),titleCatalog);
      }
      if(response.status===200&&response.body.gameUser){
        response.body.gameUser=contentClock.projectUser(response.body.gameUser,currentProfile,now());
        // Section deltas are committed result output, not request parameters.
        // They cover a newly cleared final battle in the same warm response.
        response.body.gameUser=galleries.projectGameUser(response.body.gameUser,currentProfile&&currentProfile.state,titleCatalog,response.body.userSectionList);
      }
      return response;}finally{currentProfile=null;titleUpdates=[];}});}};
  }
  function peerProfiles(state,catalog,stamp,id){
    return battle.slotHelpers(state,catalog,null,stamp,id).filter(function(h){return h.userId!=='save-support:self';}).map(function(h){
      var p=battle.supportWeb(state,catalog,h,stamp,hydrate);
      // A social profile uses the donor's chosen leader, not necessarily a support-slot card.
      var avatar=h.slotSource.avatar,cm=avatar&&catalog.tables.card[avatar.cardId],ch=cm&&catalog.tables.chara[cm.charaNo],display=cm&&catalog.tables.card[avatar.displayCardId];
      if(cm&&ch&&(!cm.openDate||cm.openDate<=stamp)&&(!ch.openDate||ch.openDate<=stamp)){
        p.cardId=avatar.cardId;
        p.displayCardId=display&&display.charaNo===cm.charaNo&&(!display.openDate||display.openDate<=stamp)?avatar.displayCardId:avatar.cardId;
        p.attributeId=cm.attributeId;
        if(typeof avatar.level==='number'&&avatar.level>0)p.level=avatar.level;
      }
      p.gameUser={userId:p.userId,level:p.userRank,comment:''};p.leaderUserCard={cardId:p.cardId,displayCardId:p.displayCardId};
      p.followCount='—';p.followerCount='—';return p;
    }).filter(function(p){return p.userCardList.length;});
  }
  return {create:create,hydrate:hydrate,peerProfiles:peerProfiles};
}));
