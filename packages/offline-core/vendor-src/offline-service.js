/* SPDX-License-Identifier: GPL-3.0-only
 * UI-independent application session. The host owns the sole execution queue.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./profiles'),require('./session'),require('./content-clock'),require('./archived-friends'),require('./activity-override'),require('./shops'),require('./patrol'),require('./full-unlock-growth'),require('./growth'));
 else root.MagiaOfflineService=factory(root.MagiaOfflineProfiles,root.MagiaOfflineSession,root.MagiaOfflineContentClock,root.MagiaOfflineArchivedFriends,root.MagiaOfflineActivityOverride,root.MagiaOfflineShops,root.MagiaOfflinePatrol,root.MagiaOfflineFullUnlockGrowth,root.MagiaOfflineGrowth);
}(this,function(Profiles,Session,Clock,Friends,ActivityOverride,Shops,Patrol,FullGrowth,Growth){
 'use strict';
 function publicOwnedPanels(response,panelOwner){
    // The original ordinary WebView consumes flat instance stats, not the
    // local editor's sparse fields. Project after persistence/receipt creation:
 // never overwrite the actual spirit board or classical memoria growth.
 if(response.status===200&&response.body&&panelOwner){
  var publicBody=response.body;
  var ownPanels=function(list,prop,isSpirit){
   var rows=publicBody[list],copyRows=null;if(!Array.isArray(rows))return;
   rows.forEach(function(row,i){
    if(!row||row.userId!==panelOwner||!row[prop])return;
    var values=row[prop],copyRow=null;
    ['attack','defense','hp'].forEach(function(k){
     if(!Object.prototype.hasOwnProperty.call(values,k))return;
     var v=values[k],field=isSpirit?({attack:'addendAttack',defense:'addendDefense',hp:'addendHp'})[k]:k;
     if(typeof v!=='number'||Math.floor(v)!==v||v<0||v>2147483647||row[field]===v)return;
     if(!copyRow){copyRow={};Object.keys(row).forEach(function(key){copyRow[key]=row[key];});}
     copyRow[field]=v;
    });
    if(copyRow){if(!copyRows)copyRows=rows.slice();copyRows[i]=copyRow;}
   });
   if(copyRows){
    if(publicBody===response.body){publicBody={};Object.keys(response.body).forEach(function(k){publicBody[k]=response.body[k];});}
    publicBody[list]=copyRows;
   }
  };
  ownPanels('userCharaList','offlineSpiritStats',true);
  ownPanels('userPieceList','offlinePieceStats',false);
  if(publicBody!==response.body)return {status:response.status,body:publicBody};
 }
 return response;
 }
 function unpackShapes(catalog){
  if(!catalog||!catalog.packedShapes)return catalog;
  var packed=catalog.packedShapes,shapes=packed.shapes;
  if(packed.formatVersion!==1||!Array.isArray(shapes)||!packed.roots||typeof packed.roots!=='object')throw Error('invalid_packed_shapes');
  shapes.forEach(function(keys){
   if(!Array.isArray(keys))throw Error('invalid_catalog_shape');
   var seen=Object.create(null);
   keys.forEach(function(k){if(typeof k!=='string'||k==='__proto__'||seen[k])throw Error('invalid_catalog_shape_key');seen[k]=true;});
  });
  function expand(node){
   if(node===null||typeof node!=='object')return node;
   if(!Array.isArray(node)||!node.length)throw Error('invalid_shaped_node');
   var id=node[0],out,i;
   if(id===-1){out=[];for(i=1;i<node.length;i++){out.push(expand(node[i]));node[i]=null;}return out;}
   if(typeof id!=='number'||id%1!==0||id<0||id>=shapes.length||node.length!==shapes[id].length+1)throw Error('invalid_catalog_shape_reference');
   out={};for(i=0;i<shapes[id].length;i++){out[shapes[id][i]]=expand(node[i+1]);node[i+1]=null;}return out;
  }
  Object.keys(packed.roots).forEach(function(k){
   if(['tables','battle','packedEnemies','packedRecords'].indexOf(k)<0||Object.prototype.hasOwnProperty.call(catalog,k))throw Error('invalid_shaped_root');
   catalog[k]=expand(packed.roots[k]);delete packed.roots[k];
  });
  delete catalog.packedShapes;return catalog;
 }
 function unpackCatalog(catalog){
  catalog=unpackShapes(catalog);
  var sharedRecords=[];
  function freezeRecord(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.keys(value).forEach(function(key){freezeRecord(value[key]);});Object.freeze(value);}return value;}
  if(catalog&&catalog.packedRecords){
   var records=catalog.packedRecords;
   if(records.formatVersion!==1||!Array.isArray(records.pool))throw Error('invalid_packed_records');
   var decoded=[],busy=[];
   function expandRecord(value){
    if(!value||typeof value!=='object')return value;
    if(!Array.isArray(value)&&Object.prototype.hasOwnProperty.call(value,'__catalogRecord')){
     var index=value.__catalogRecord;
     if(Object.keys(value).length!==1||typeof index!=='number'||index%1!==0||index<0||index>=records.pool.length)throw Error('invalid_catalog_record_reference');
     if(busy[index])throw Error('cyclic_catalog_record_reference');
     if(!decoded[index]){busy[index]=true;decoded[index]=expandRecord(records.pool[index]);busy[index]=false;}
     return decoded[index];
    }
    Object.keys(value).forEach(function(key){value[key]=expandRecord(value[key]);});return value;
   }
   ['tables','collectionGalleries','selectableGacha','battle','ordinaryGacha','packedEnemies','shops','missions'].forEach(function(key){if(catalog[key])catalog[key]=expandRecord(catalog[key]);});
   // Master data is read-only. Freeze shared records so accidental mutation
   // fails visibly instead of modifying multiple logically independent rows.
   sharedRecords=decoded;delete catalog.packedRecords;
  }
  if(!catalog||!catalog.packedEnemies){sharedRecords.forEach(freezeRecord);return catalog;}
  var packed=catalog.packedEnemies,pool=packed.pool;
  if(packed.formatVersion!==1||!Array.isArray(pool)||!catalog.battle||!catalog.battle.quests)throw Error('invalid_packed_enemies');
  function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.keys(value).forEach(function(k){freeze(value[k]);});Object.freeze(value);}return value;}
  pool.forEach(function(e){if(!e||typeof e!=='object'||Array.isArray(e)||typeof e.cardId!=='number')throw Error('invalid_enemy_template');freeze(e);});
  function waves(list){
   if(!list)return;
   if(!Array.isArray(list))throw Error('invalid_packed_waves');
   list.forEach(function(w){if(!Array.isArray(w.enemyList))throw Error('invalid_packed_enemy_list');w.enemyList=w.enemyList.map(function(i){
    if(i&&typeof i==='object'&&pool.indexOf(i)>=0)return i; // A shared wave was expanded by an earlier phase.
    if(typeof i!=='number'||i%1!==0||i<0||i>=pool.length)throw Error('invalid_enemy_reference');return pool[i];
   });});
  }
  Object.keys(catalog.battle.quests).forEach(function(id){
   var q=catalog.battle.quests[id];[q,q.repeat].forEach(function(p){if(!p)return;waves(p.native&&p.native.waveList);
    if(p.rewardRules&&p.rewardRules.outcomes)p.rewardRules.outcomes.forEach(function(o){waves(o.waveList);});
   });
  });
  delete catalog.packedEnemies;sharedRecords.forEach(freezeRecord);return catalog;
 }
 // Picker-only executor: never select a global profile, migrate UI fields,
 // apply a clock, restore/reset a profile, or create a durable profile.
 function activityOnly(bridge,catalog,options){
  var store=Profiles.createStore(bridge),control=ActivityOverride.createControl(bridge,store,catalog,options.profileId,options.now,false,function(){return Profiles.createInitial(catalog,options.profileId,options.now);},options.activitySlot);
  return {getActivityOverride:function(){return control.request('get');},setActivityOverride:function(input){return control.request('set',input);},
   describe:function(){return {profileId:options.profileId,activityOverrideOnly:true};},
   dispatch:function(method,url,body){return control.dispatch(method,url,body)||{status:403,body:{resultCode:'error',errorCode:'activity_override_only_route'}};}};
 }
 // Old offline DeckFormation.deckSet sorted the four visible members by
 // place, then appended the benched member with its PREVIOUS helper place.
 // Reconcile only this unambiguous layout. Never invent, remove or swap IDs.
 function repairBenchPositions(profile,catalog,apply) {
  if(!profile||profile.battleSession||!catalog||!catalog.tables)return false;
  var s=profile.state,user=s&&s.gameUser&&s.gameUser.userId,changed=false;
  if(!user||!Array.isArray(s.userDeckList)||!Array.isArray(s.userFormationSheetList)||!Array.isArray(s.userCardList))return false;
  s.userDeckList.forEach(function(d){
   if(!d||d.userId!==user||typeof d.deckType!=='number'||d.deckType%1!==0||d.deckType<11||d.deckType>19||
      !d.userCardId5||d.switchNpcEventId||s.userDeckList.filter(function(k){return k&&k.deckType===d.deckType;}).length!==1)return;
   var sheets=catalog.tables.formationSheet,sheet=sheets&&sheets[d.formationSheetId];
   if(!sheet||sheet.id!==d.formationSheetId||Object.keys(sheet).filter(function(k){return /^placeSkillId[1-9]$/.test(k);}).length!==5||
      !s.userFormationSheetList.some(function(k){return k&&k.userId===user&&k.formationSheetId===sheet.id;}))return;
   function valid(n){return typeof n==='number'&&n%1===0&&n>=1&&n<=9&&sheet['placeSkillId'+n]!==undefined;}
   var pos=d.questPositionHelper,old=d.questPositionId5,prev=0,duplicate=false,cards=[];
   if(!valid(pos)||!valid(old)||old===pos)return;
   for(var i=1;i<=10;i++){
    var id=d['userCardId'+i],p=d['questPositionId'+i];
    if(d['switchNpcFlag'+i]||d['rentalPieceSetId'+i])return;
    if(i>5){if(id!=null||p!=null)return;continue;}
    if(!id||typeof id!=='string'||cards.indexOf(id)>=0)return;
    cards.push(id);
    if(i===5)continue;
    if(!valid(p)||p<=prev||p===pos)return;
    if(p===old)duplicate=true;
    prev=p;
   }
   if(!duplicate||(d.questEpisodeUserCardId&&cards.indexOf(d.questEpisodeUserCardId)<0))return;
   if(!cards.every(function(id){
    var a=s.userCardList.filter(function(c){return c&&c.id===id;});
    return a.length===1&&a[0].enabled===true&&a[0].userId===user;
   }))return;
   if(apply)d.questPositionId5=pos;
   changed=true;
  });
  return changed;
 }
 function start(bridge,catalog,options){
  catalog=unpackCatalog(catalog);
  if(!catalog||!catalog.tables||!options)throw Error('missing_service_configuration');
  if(options.activityOverrideOnly===true)return activityOnly(bridge,catalog,options);
  // A service-instance view: this UI choice neither mutates shared masters nor the save.
  var peerRows=null,hasPeers=typeof bridge.localQuestSupportPeers==='function'&&!!options.activitySlot;
  if(options.ownQuestSupport===true||options.soloQuestSupport===true||hasPeers){
    var localView={};Object.keys(catalog).forEach(function(k){localView[k]=catalog[k];});catalog=localView;
    if(options.soloQuestSupport===true)catalog.soloQuestSupport=true;
    else if(options.ownQuestSupport===true)catalog.ownQuestSupport=true;
    if(hasPeers)catalog.localQuestSupportPeers=function(){
      if(peerRows===null){try{peerRows=JSON.parse(bridge.localQuestSupportPeers(catalog.tables.card));}catch(e){peerRows=[];}}
      return peerRows;
    };
  }
  var chosen=options.contentClock?Clock.validate(options.contentClock):null;
  var id=options.profileId,store=Profiles.createStore(bridge);
  var startup=options.profileManagement ? null : store.startupReader();
  var saved=startup ? startup.load(id) : store.load(id);
  if(!saved){
   startup=null; // A permitted first-time seed still uses the original creation and readback path.
   if(options.createNew!==true)throw Error('offline_profile_not_found');
   var initial=Profiles.createInitial(catalog,id,options.now);
   initial=ActivityOverride.prepareInitial(bridge,store,catalog,id,initial,options.activitySlot);
   store.save(id,initial,0);saved=store.load(id);
  }
  if(options.profileManagement){saved=Profiles.manage(store,catalog,id,options.profileManagement,options.now);}
  // Profile management keeps its exact-byte backup/restore contract.
  // Ordinary commits remove only replay-rehydratable legacy patrol masters,
  // even when the first action after upgrading is a quest or a draw.
  var saveBeforePatrolCompaction=store.save;
  store.save=function(profileId,profile,revision){return saveBeforePatrolCompaction(profileId,Patrol.compactForSave(profile),revision);};
  var growthSaved=Profiles.upgradeUi(store,id,options.now,catalog,saved);
  saved=null;
  var growthResult=FullGrowth.upgrade(growthSaved.profile,catalog);
  if(growthResult.changed){startup=null;store.save(id,growthSaved.profile,growthSaved.revision);}
  var panelOwner=growthSaved.profile.state.gameUser.userId;
  // The just-loaded profile already supplies the launch clock. Only reopen it if reconciliation is needed.
  var reconcileClock=chosen && (!!growthSaved.profile.historicalDayAdvance || !sameClock(growthSaved.profile.contentClock,chosen));
  var checkChapters=!options.profileManagement&&Array.isArray(growthSaved.profile.state.userChapterList)&&
    growthSaved.profile.state.userChapterList.some(function(r){return r&&!Object.prototype.hasOwnProperty.call(r,'userId');});
  var forceGap=!options.profileManagement&&Growth.editorForceGap(growthSaved.profile,catalog);
  var fixBench=!options.profileManagement&&repairBenchPositions(growthSaved.profile,catalog,false);
  growthSaved=null;
  if(checkChapters||forceGap||fixBench){
   // Drop the startup proof before reopening a large edited slot. Validate the
   // live bank inside one read scope, retaining the normal CAS and readback.
   startup=null;
   store.withReadScope(function(){
    var latest=store.load(id);
    if(!latest||latest.profile.state.gameUser.userId!==panelOwner)throw Error('stale_profile');
    var chapters=checkChapters&&Profiles.repairEditorChapters(latest.profile,catalog);
    if(forceGap){
     if(forceGap!==Growth.editorForceGap(latest.profile,catalog))throw Error('stale_profile');
     latest.profile.state.userTotalForces.totalForces+=forceGap;
    }
    var repaired=fixBench&&repairBenchPositions(latest.profile,catalog,true);
    if(chapters||forceGap||repaired)store.save(id,latest.profile,latest.revision);
   });
  }
  var launchClock=chosen;
  function slotToken(){var slot=options.activitySlot;return slot?String(slot.slotId)+'/'+String(slot.generation):id;}
  function sameClock(a,b){return a&&b&&a.version===b.version&&a.mode===b.mode&&a.anchor===b.anchor&&a.selectedAt===b.selectedAt;}
  // Reuse the existing multipart/clock proof for plain login-story records only.
  function loginClockRead(path,body){
   if(path!=='/magica/api/userQuestAdventure/regist'&&path!=='/magica/api/userQuestAdventure/skip')return false;
   var p=body;if(typeof p==='string'){try{p=JSON.parse(p);}catch(err){return false;}}
   if(!p||typeof p!=='object'||Object.keys(p).length!==1||typeof p.adventureId!=='string')return false;
   var l=catalog.loginStories;
   return !!(l&&l.formatVersion===1&&l.campaigns.some(function(f){return f.storyIds.indexOf(p.adventureId)>=0;}));
  }
  function applyChosenClock(claimTail){
   if(!chosen)return false;
   var latest=claimTail===true?store.loadClaimClock(id,chosen,control.apply):store.load(id);
   if(latest===true)return false; // Exact committed bank and fresh activity projection.
   // Saved advancement is authoritative if a process died before the picker mirror
   // updated. A new explicitly committed picker clock (including backwards) still wins.
   var mark=latest.profile.historicalDayAdvance;
   if(mark&&sameClock(mark.launch,launchClock)&&sameClock(mark.current,latest.profile.contentClock))chosen=Clock.validate(mark.current);
   if(sameClock(latest.profile.contentClock,chosen))return false;
   // The picker controls browsing immediately, even when recovery is deferred.
   // Retain the old era on this exact pending encounter, not on the whole UI.
   var pending=latest.profile.battleSession;
   if(pending&&!Object.prototype.hasOwnProperty.call(pending,'contentClock'))
    pending.contentClock=latest.profile.contentClock?Clock.validate(latest.profile.contentClock):
     {version:1,mode:'system',selectedAt:options.now===undefined?Date.now():options.now,anchor:0};
   // Bind legacy shop purchases before replacing their only effective-era
   // anchor. The migration and chosen clock publish in one atomic save.
   if(catalog.shops)latest.profile=Shops.prepare(latest.profile,catalog,options.now===undefined?Date.now():options.now).profile;
   latest.profile.contentClock=chosen;store.save(id,latest.profile,latest.revision);return true;
  }
  // Keep validation scoped to this startup clock transaction. The old bank is
  // still reread and compared by save(), without materializing it a second time.
  if(reconcileClock && store.withReadScope(applyChosenClock))startup=null;
  if(startup)startup.select(id);else store.select(id);
  startup=null;
  var catalogs={};catalogs[id]=catalog;
  var control=ActivityOverride.createControl(bridge,store,catalog,id,options.now,true),ordinaryLoad=store.load,ordinarySave=store.save;
  store.load=function(profileId){var loaded=ordinaryLoad(profileId);return profileId===id?control.apply(loaded):loaded;};
  store.save=function(profileId,profile,revision){return ordinarySave(profileId,profileId===id?control.persist(profile):profile,revision);};
  // Only the completed login-story handler can prove this request clock-neutral.
  // No profile graph or proof survives the next dispatch.
  var loginStoryClockNeutral=false;
  var session=Session.create({store:store,catalogs:catalogs,daySlot:slotToken(),now:options.now===undefined?undefined:function(){return options.now;},
   onLoginStoryComplete:function(clock){loginStoryClockNeutral=!!chosen&&JSON.stringify(clock)===JSON.stringify(chosen);}});
  // Native replay/result must keep the encounter's admission era. Use an
  // isolated request view; never publish that view over the chosen UI clock.
  var battleStore=Object.create(store),battleClockSnapshot=null;
  battleStore.load=function(profileId){
   var loaded=store.load(profileId),pending=loaded&&loaded.profile.battleSession;
   battleClockSnapshot=loaded?{id:profileId,revision:loaded.revision,hasClock:Object.prototype.hasOwnProperty.call(loaded.profile,'contentClock'),clock:loaded.profile.contentClock?Clock.validate(loaded.profile.contentClock):loaded.profile.contentClock}:null;
   if(pending&&pending.contentClock)loaded.profile.contentClock=Clock.validate(pending.contentClock);
   return loaded;
  };
  battleStore.save=function(profileId,profile,revision){
   // The save below still re-reads the bank and checks expected revision. Only
   // the browsing clock is borrowed from this request's pre-projection load.
   var snapshot=battleClockSnapshot,out={};
   if(!snapshot||snapshot.id!==profileId||snapshot.revision!==revision)throw Error('stale_profile');
   Object.keys(profile).forEach(function(key){out[key]=profile[key];});
   if(snapshot.hasClock)out.contentClock=snapshot.clock;
   else delete out.contentClock;
   return store.save(profileId,out,revision);
  };
  var battleSession=Session.create({store:battleStore,catalogs:catalogs,now:options.now===undefined?undefined:function(){return options.now;}});
  function requestSession(path){
   return /^\/magica\/api\/(quest\/start|quest\/native\/(get|result\/send|resume\/check|recovery\/(restart|cancel))|money\/process|arena\/start|regularEvent\/groupBattle\/battle\/(simulate\/)?start)$/.test(path)?battleSession:session;
  }
  function historicalDay(method,body){
   if(method!=='POST')return {status:405,body:{errorCode:'historical_day_method'}};
   try{
    var input=typeof body==='string'?JSON.parse(body):body||{};
    if(!input||Object.keys(input).length!==1||typeof input.expected!=='string')throw Error('historical_day_input');
    var wall=options.now===undefined?Date.now():options.now,latest=store.load(id),p=latest.profile;
    var panel=Clock.dayPanel(p,wall,slotToken()),old=p.historicalDayAdvance;
    if(!panel||p.battleSession||p.scene0Session||p.nativePrologue&&p.nativePrologue.phase==='opening')throw Error('historical_day_locked');
    if(old&&old.request===input.expected&&sameClock(old.current,p.contentClock))
      return {status:200,body:{resultCode:'success',clock:Clock.validate(old.current),previousClock:old.previous,launchClock:old.launch,date:panel.date,replayed:true}};
    if(input.expected!==panel.token)throw Error('historical_day_stale');
    if(!panel.canAdvance)throw Error('historical_day_limit');
    var advanced=Clock.validate({version:1,mode:'historical',anchor:(Math.floor(Clock.time(p,wall)/1000)*1000)+86400000,selectedAt:wall});
    if(catalog.shops)p=Shops.prepare(p,catalog,wall).profile;
    var previous=Clock.validate(p.contentClock);p.contentClock=advanced;p.historicalDayAdvance={launch:launchClock||chosen,previous:previous,current:advanced,request:input.expected};
    var rev=store.save(id,p,latest.revision),durable=store.load(id);
    if(!durable||durable.revision!==rev||!sameClock(durable.profile.contentClock,advanced))throw Error('historical_day_commit');
    chosen=advanced;
    return {status:200,body:{resultCode:'success',clock:advanced,previousClock:previous,launchClock:launchClock||previous,date:Clock.format(advanced.anchor).slice(0,10),replayed:false}};
   }catch(e){return {status:409,body:{resultCode:'error',errorCode:e.message}};}
  }
  function persistFriendRelation(userId,following){var latest=store.load(id),state=latest.profile.state;if(!state.archivedFriendRelations)state.archivedFriendRelations={};state.archivedFriendRelations[userId]=following;store.save(id,latest.profile,latest.revision);}
  return {getActivityOverride:function(){return control.request('get');},setActivityOverride:function(input){return control.request('set',input);},dispatch:function(method,url,body){
   peerRows=null;
   try{
   var configResponse=control.dispatch(method,url,body);if(configResponse)return configResponse;
   return store.withReadScope(function(){
    battleClockSnapshot=null;loginStoryClockNeutral=false;
    if(store.selected()!==id)return {status:409,body:{resultCode:'error',errorCode:'offline_profile_selection_changed'}};
    var activityPath=String(url).replace(/^https?:\/\/[^/]+/,'').split('?')[0];
    // A PatrolTop GET can migrate a legacy party. Keep its normal load
    // after writes. Only these two POSTs can use the verified commit tail.
    var claimPost=method==='POST'&&(activityPath==='/magica/api/userPiece/compose'||activityPath==='/magica/api/patrol/end');
    var pairedClock=claimPost||(method==='GET'&&activityPath==='/magica/api/page/PatrolTop');
    if(!((pairedClock||(method==='POST'&&(activityPath==='/magica/api/quest/native/recovery/check'||loginClockRead(activityPath,body)))||
         (method==='GET'&&(activityPath==='/magica/api/page/TopPage'||activityPath==='/magica/api/page/MyPage')))&&chosen&&
         store.checkStableClock(id,chosen,control.apply,pairedClock?'before':null,claimPost)))applyChosenClock();
    if(activityPath==='/magica/api/offline/historical-day/advance')return historicalDay(method,body);
    var response=Friends.dispatch(requestSession(activityPath),method,url,body,function(){return store.load(id).profile;},catalog,options.now===undefined?Date.now():options.now,persistFriendRelation,Session.peerProfiles);
    // Mutation dispatch is never replayed. The request-scoped battle store
    // preserves its original era without withholding the user's browsing date.
    // Re-project only read endpoints if a legacy handoff changed the clock.
    if(response.status===200&&!loginStoryClockNeutral&&
        !(pairedClock&&chosen&&store.checkStableClock(id,chosen,control.apply,'after'))&&
        applyChosenClock(claimPost)&&/^(GET|POST)$/i.test(method)&&
        /^\/magica\/api\/page\/(TopPage|MyPage|GachaTop|GachaResult|SelectableGachaCharaSelect|SelectableGachaPieceSelect|FormationTop)(?:\?|$)/.test(String(url).replace(/^https?:\/\/[^/]+/,'')))
     response=Friends.dispatch(requestSession(activityPath),method,url,body,function(){return store.load(id).profile;},catalog,options.now===undefined?Date.now():options.now,persistFriendRelation,Session.peerProfiles);
    return publicOwnedPanels(response,panelOwner);
   });
   }finally{peerRows=null;}
   },describe:function(){return store.describe(id,control.apply);}};
 }
 return {start:start,unpackCatalog:unpackCatalog};
}));
