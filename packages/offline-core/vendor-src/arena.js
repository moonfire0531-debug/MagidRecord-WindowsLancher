/* SPDX-License-Identifier: GPL-3.0-only
 * Local Mirrors uses the original native ARENA engine, shared owned-team
 * builder and selected-profile atomic store. No remote match or result is used.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./arena-progress'),require('./battle'),require('./settlement'),require('./native-display-aliases'),require('./mission-progress'),require('./growth'));
  else root.MagiaOfflineArena=factory(root.MagiaOfflineArenaProgress,root.MagiaOfflineBattle,root.MagiaOfflineSettlement,root.MagiaNativeDisplayAliases,root.MagiaOfflineMissionProgress,root.MagiaOfflineGrowth);
}(this,function(progress,battle,settlement,displayAliases,missionProgress,growth){
  'use strict';
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function nat(v){if(typeof v!=='number'||!isFinite(v)||Math.floor(v)!==v||v<0||v>9007199254740991)throw Error('invalid_arena_number');return v;}
  function stamp(ms){return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function enabled(c){return !!(c.arena&&c.arena.routesEnabled===true);}
  function one(rows,key,id){var a=(rows||[]).filter(function(r){return r[key]===id;});if(a.length!==1)throw Error('missing_or_duplicate_arena_'+key);return a[0];}
  function master(c,kind,id){var m=c.tables[kind]&&c.tables[kind][String(id)];if(!m)throw Error('missing_arena_master_'+kind+'_'+id);return m;}
  function config(c){if(!enabled(c)||!Array.isArray(c.arena.opponents)||c.arena.opponents.length<3)throw Error('arena_catalog_not_ready');return c.arena;}
  function shortArenaRecord(row){var r=clone(row);['arenaDeckFormationSheet','arenaDeckCardList','oppFormationSheet','oppCardList','opponentUserArenaBattleInfo'].forEach(function(k){delete r[k];});return r;}
  function fullArenaRecord(row,c){
    var r=clone(row),opponentCatalog=c;
    // Original1220 results retain source-specific opponent masters. Resolve only
    // an exact accepted-template binding; never fill arbitrary global gaps.
    if(r.arenaBattleType==='RANKING'&&/^offline-ranking1220-/.test(r.opponentUserId||'')){
      var d=c.originalArenaRanking,n=d&&d.sourceOpponents,found=n&&(n.opponents||[]).filter(function(t){return 'offline-'+t.id===r.opponentUserId;});
      if(!d||!d.event||d.event.eventId!==1220||!n||n.eventId!==1220||!found||found.length!==1)throw Error('invalid_original_ranking_record_binding');
      var t=found[0];
      if(r.oppDeckFormationId!==t.formationSheetId||r.oppCardIds!==t.cards.map(function(x){return x.cardId;}).join(',')||r.arenaBattleOpponentTeamType!==t.arenaBattleOpponentTeamType)throw Error('invalid_original_ranking_record_binding');
      opponentCatalog={tables:n.tables};
    }
    [['arenaDeckCardIds','arenaDeckCardList'],['oppCardIds','oppCardList']].forEach(function(pair){
      r[pair[1]]=r[pair[0]].split(',').filter(function(id){return id!=='';}).map(function(id){return clone(master(pair[0]==='oppCardIds'?opponentCatalog:c,'card',id));});
    });
    r.arenaDeckFormationSheet=clone(master(c,'formationSheet',r.arenaDeckFormationId));r.oppFormationSheet=clone(master(opponentCatalog,'formationSheet',r.oppDeckFormationId));return r;
  }
  function compactBody(body){
    var b=clone(body);if(b.userArenaBattle)['currentFreeRankClass','previousFreeRankClass','nextFreeRankClass'].forEach(function(k){delete b.userArenaBattle[k];});
    if(b.userArenaBattleResultList)b.userArenaBattleResultList=b.userArenaBattleResultList.map(shortArenaRecord);
    if(b.userQuestBattleResultList)b.userQuestBattleResultList.forEach(function(r){delete r.formationSheet;});
    if(b.userItemList)b.userItemList.forEach(function(r){delete r.item;});return b;
  }
  function restoreBody(body,c,now){
    var b=clone(body);if(b.userArenaBattle)b.userArenaBattle=progress.project({gameUser:b.gameUser,userArenaBattle:b.userArenaBattle},c,now);
    if(b.userArenaBattleResultList)b.userArenaBattleResultList=b.userArenaBattleResultList.map(function(r){return fullArenaRecord(r,c);});
    if(b.userQuestBattleResultList)b.userQuestBattleResultList=b.userQuestBattleResultList.map(function(r){return publicRecord(r,c);});
    if(b.userItemList)b.userItemList.forEach(function(r){r.item=clone(master(c,'item',r.itemId));});return b;
  }
  function compact(profile,c,ownedProjection){
    if(!enabled(c))return profile;var p=ownedProjection===true?profile:clone(profile),s=p.state;
    if(s.userArenaBattle)['currentFreeRankClass','previousFreeRankClass','nextFreeRankClass'].forEach(function(k){delete s.userArenaBattle[k];});
    if(s.userArenaBattleResultList)s.userArenaBattleResultList=s.userArenaBattleResultList.map(shortArenaRecord);
    return p;
  }
  function prepare(profile,c,now,ownedProjection){
    if(!enabled(c))return profile;
    var p=ownedProjection===true?profile:clone(profile),s=p.state;s.userArenaBattle=progress.project(s,c,now);
    if(s.userArenaBattleResultList)s.userArenaBattleResultList=s.userArenaBattleResultList.map(function(r){return fullArenaRecord(r,c);});
    {
      var closed=typeof s.gameUser.closeFunctions==='string'?s.gameUser.closeFunctions.split(',').filter(function(k){return !!k;}):[];
      if(progress.unlocked(s))closed=closed.filter(function(k){return k!=='ARENA';});
      else if(closed.indexOf('ARENA')<0)closed.push('ARENA');
      s.gameUser.closeFunctions=closed.join(',');
    }
    return p;
  }
  function deck(s){var d=one(s.userDeckList,'deckType',21);if(d.userId!==s.gameUser.userId)throw Error('foreign_arena_deck');return d;}
  function ownTeam(s,c,record){
    var d=deck(s),sheets=(s.userFormationSheetList||[]).map(function(r){return r.formationSheetId;});
    var p=battle.makePlayers(s,c,d,{formationSheetIds:sheets,normalParty:true,maxPlayers:5},record);
    if(!d.questEpisodeUserCardId)throw Error('arena_leader_not_selected');
    p.playerList.forEach(function(r){r.leader=record['userCardId'+r.pos]===d.questEpisodeUserCardId;r.ai=3;});
    return p;
  }
  function power(players){return players.reduce(function(n,p){return nat(n+p.hp+p.attack+p.defence);},0);}
  function template(c,id){return one(config(c).opponents.concat(c.arena.practiceOpponents||[]),'id',id);}
  function selectedTemplate(c,selection){
    var t=selection.localTemplate;
    if(!t)return template(c,selection.templateId);
    if(t.policy!=='local-mirror-growth-v1'||t.id!==selection.templateId||!/^mirror-local-/.test(t.id)||
        !t.native||t.power!==power(t.native.waveList[0].enemyList))throw Error('invalid_local_mirror_template');
    return t;
  }
  // Offline matching policy, not a reconstruction of the original server.
  // Keep archived teams unchanged inside 75-110% of the current native rating.
  // Sparse bands get owned-team growth mirrors, never an out-of-band opponent.
  function candidatePool(s,c,score,rotation,now){
    var pool=config(c).opponents.filter(function(t){return t.power>=score*0.75&&t.power<=score*1.10;});
    pool.sort(function(a,b){return Math.abs(a.power-score)-Math.abs(b.power-score)||(a.id<b.id?-1:1);});
    pool=pool.slice(0,9);
    var needed=3-pool.length;
    for(var i=0;i<needed;i++)pool.push(localTemplate(s,c,score,rotation,i,now));
    return pool;
  }
  function localTemplate(s,c,score,rotation,index,now){
    var d=clone(deck(s)),ids=[],q={},factor=[0.8,0.9,1][index],id='mirror-local-'+now+'-'+rotation+'-'+index;
    for(var slot=1;slot<=5;slot++)if(d['userCardId'+slot])ids.push(d['userCardId'+slot]);
    // The builder only reads these values. Copy just the selected owned rows;
    // do not clone inventory or persist master tables with the frozen opponent.
    ['gameUser','userCharaList','userPieceList','userStatusList','userFormationSheetList','userDoppelList','userCharaEnhancementCellList'].forEach(function(k){q[k]=s[k];});
    q.userDeckList=[d];q.userCardList=ids.map(function(cid){return clone(one(s.userCardList,'id',cid));});
    q.userCardList.forEach(function(row){
      var level=Math.max(1,Math.floor(row.level*factor)),stats=growth.stats(master(c,'card',row.cardId),level);
      row.level=level;row.experience=0;row.hp=stats.hp;row.attack=stats.attack;row.defense=stats.defense;
    });
    var party=ownTeam(q,c,{}),rating=power(party.playerList);
    // A discrete growth step may fall below the band. Rebuild at the original
    // levels rather than scaling native HP/attack or admitting a stronger team.
    if(rating<score*0.75||rating>score*1.10){
      q.userCardList=ids.map(function(cid){return clone(one(s.userCardList,'id',cid));});
      party=ownTeam(q,c,{});rating=power(party.playerList);
    }
    var cards=q.userCardList.map(function(row,i){
      var out=clone(row),old=out.id;out.id=id+'-card-'+(i+1);delete out.card;
      Object.keys(d).forEach(function(k){if(d[k]===old)d[k]=out.id;});return out;
    });
    Object.keys(d).forEach(function(k){if(/^userPieceId/.test(k)||k==='formationSheet')delete d[k];});
    var native={};['artList','connectList','magiaList','doppelList','memoriaList','formationJsonObjectList'].forEach(function(k){native[k]=clone(party[k]);});
    native.formationJsonObjectList.forEach(function(f){f.formationId+=100;});
    var enemies=party.playerList.map(function(player,i){
      var e=clone(player);e.formationId=100+e.pos;e.action=1;e.bossType=0;e.magnification=100;e.enemyKey=id+'-enemy-'+i;
      e.hpRateGimmickList=[];e.enemyKindType='HUMAN';e.initialType=master(c,'card',e.cardId).initialType||'ATTACK';
      delete e.helper;delete e.friend;delete e.memoriaMax;delete e.diskId;delete e._offlineDisplayCardId;delete e._offlineDisplayCardFallback;
      return e;
    });
    native.waveList=[{field:config(c).opponents[0].native.waveList[0].field,boss:false,sheetType:party.sheetType,
      formationPositionList:party.formationPositionList,enemyList:enemies}];
    return {policy:'local-mirror-growth-v1',id:id,rank:1,localIndex:index+1,formationSheetId:d.formationSheetId,
      cards:cards,deck:d,native:native,power:rating};
  }
  function opponent(c,selection,now){
    var t=selectedTemplate(c,selection),uid='offline-'+t.id,when=stamp(now),d=clone(t.deck);
    d.userId=uid;d.deckType=21;d.name='离线镜像';d.formationSheetId=t.formationSheetId;d.formationSheet=clone(master(c,'formationSheet',d.formationSheetId));
    var cards=t.cards.map(function(row){var v=clone(row);v.userId=uid;v.createdAt=when;v.card=clone(master(c,'card',v.cardId));return v;});
    var practice=(c.arena.practiceOpponents||[]).indexOf(t)>=0,pool=practice?c.arena.practiceOpponents:c.arena.opponents;
    var leader=one(cards,'id',d.questEpisodeUserCardId),charas=cards.map(function(card){
      var id=card.card.charaNo;return {userId:uid,charaId:id,userCardId:card.id,bondsTotalPt:0,chara:clone(master(c,'chara',id))};
    });
    return {userId:uid,type:selection.type,userName:t.policy==='local-mirror-growth-v1'?'本地成长镜像·'+t.localIndex:(practice?'离线演习·':'离线镜像·')+(pool.indexOf(t)+1),userRank:t.rank,
      leaderUserCard:clone(leader),userArenaBattle:{userId:uid,currentFreeRankClassType:'FREE_RANK_1',freeRankArenaPoint:0},
      userDeck:d,userCardList:cards,userCharaList:charas,arenaBattleOpponentTeamType:practice?t.arenaBattleOpponentTeamType:'A',follow:false,follower:false,userRatingPoint:t.power,
      visibleRankingClassType:'NONE',isNpc:true,gameUser:{userId:uid,level:t.rank,leaderId:leader.id,comment:t.policy==='local-mirror-growth-v1'?'按匹配时阵容成长生成，非原服玩家':'本地离线对手'},lastAccessDate:when};
  }
  // Friend popup reuses the selected profile's frozen opponent bindings.
  // Never rebuild a historical growth mirror from the current owned team or
  // admit arbitrary catalog opponents that this profile has not encountered.
  function opponentProfile(profile,c,uid,now,readReplays){
    if(!enabled(c)||typeof uid!=='string'||!/^offline-(mirror-|practice-)/.test(uid))return null;
    var owner=profile.state.gameUser.userId,choices=[],active=profile.battleSession;
    function add(selection){if(selection&&'offline-'+selection.templateId===uid)choices.push(selection);}
    function history(rows){(rows||[]).slice().reverse().forEach(function(row){
      if(row.result&&row.result.userId===owner&&row.result.opponentUserId===uid)add(row.opponent);
    });}
    if(active&&active.kind==='ARENA'&&active.arenaRecord&&active.arenaRecord.userId===owner&&active.arenaRecord.opponentUserId===uid)add(active.arenaSelection);
    add(profile.arenaLastOpponent);
    (profile.arenaMatch&&profile.arenaMatch.selections||[]).forEach(add);
    history(profile.arenaHistory);history(profile.arenaPracticeHistory);
    if(!choices.length&&typeof readReplays==='function'){
      var library=readReplays();
      if(library.userId!==owner)throw Error('foreign_replay_owner');
      history(liveReplays(library,now));
    }
    if(!choices.length)return null;
    var out=opponent(c,choices[0],now);
    // FollowPopup.html dereferences currentFreeRankClass.className; the
    // slimmer ArenaResult opponent projection only carries the class key.
    out.userArenaBattle=progress.project({gameUser:out.gameUser,userArenaBattle:out.userArenaBattle},c,now);
    // Friend-profile slots are attribute selectors, not the battle grid's
    // positions 1..9. Keep the frozen cards/formation, project only this popup's
    // slot labels from their actual card masters; the saved deck is untouched.
    var attributes={ALL:1,FIRE:2,WATER:3,TIMBER:4,LIGHT:5,DARK:6,VOID:1};
    for(var slot=1;slot<=6;slot++)if(out.userDeck['userCardId'+slot]){
      var card=one(out.userCardList,'id',out.userDeck['userCardId'+slot]);
      var attribute=attributes[card.card.attributeId];
      if(!attribute)throw Error('unknown_mirror_profile_attribute');
      out.userDeck['questPositionId'+slot]=attribute;
    }
    out.followCount=0;out.followerCount=0;out.blocked=false;
    return out;
  }
  function practiceSelections(s,c){
    var pool=config(c).practiceOpponents;if(!Array.isArray(pool)||!pool.length)throw Error('arena_practice_catalog_not_ready');
    var score=power(ownTeam(s,c,{}).playerList);
    return pool.map(function(t){var ratio=t.power/score;return {templateId:t.id,type:ratio>1.1?'HIGHER':ratio<0.9?'LOWER':'SAME'};});
  }
  function practicePage(profile,c,now){
    var s=profile.state;if(!progress.canEnter(s,c,now))throw Error('arena_battle_locked');
    var infos=practiceSelections(s,c).map(function(sel){return opponent(c,sel,now);});
    return {userArenaBattleMatch:{userId:s.gameUser.userId,arenaBattleType:'SIMULATE',userRatingPoint:power(ownTeam(s,c,{}).playerList),
      matchedAt:stamp(now),expiredAt:stamp(now+900000),enable:true,isNew:false,
      opponentUserIdList:infos.map(function(o){return o.userId;}),opponentUserArenaBattleInfoList:infos},userStatusList:progress.statuses(s,c,now)};
  }
  function matching(saved,c,now,renew){
    config(c);var p=prepare(saved.profile,c,now),s=p.state;
    // Viewing opponents does not start a new fight or debit BP. Retain the
    // frozen battle; paid refresh and competing starts keep their own guards.
    if(p.scene0Session||(p.battleSession&&renew))throw Error('battle_in_progress');
    if(!progress.canEnter(s,c,now))throw Error('arena_battle_locked');
    var old=p.arenaMatch;
    if(!renew&&old&&now<old.expiresAt&&now>=old.createdAt)return {profile:p,changed:false,body:matchBody(p,c,now)};
    if(renew)s.userStatusList=progress.debit(s,c,now);
    var score=power(ownTeam(s,c,{}).playerList),rotation=old?nat(old.rotation+1):0;
    var pool=candidatePool(s,c,score,rotation,now),range=pool.length,picks=[];
    for(var i=0;i<3;i++){
      var t=pool[(rotation+i)%range],ratio=t.power/score,selection={templateId:t.id,type:ratio>1.1?'HIGHER':ratio<0.9?'LOWER':'SAME'};
      if(t.policy==='local-mirror-growth-v1')selection.localTemplate=t;
      picks.push(selection);
    }
    p.arenaMatch={createdAt:now,expiresAt:now+900000,rotation:rotation,selections:picks};
    return {profile:p,changed:true,body:matchBody(p,c,now)};
  }
  function matchBody(p,c,now){
    var s=p.state,m=p.arenaMatch,b={userId:s.gameUser.userId,arenaBattleType:'FREE_RANK',userRatingPoint:power(ownTeam(s,c,{}).playerList),
      matchedAt:stamp(m.createdAt),expiredAt:stamp(m.expiresAt),enable:true,isNew:false,opponentUserIdList:[]};
    m.selections.forEach(function(sel,i){var o=opponent(c,sel,now);b['opponentUserId'+(i+1)]=o.userId;b['opponentUserArenaBattleInfo'+(i+1)]=o;b.opponentUserIdList.push(o.userId);});
    return {resultCode:'success',currentTime:stamp(now),userArenaBattleMatch:b,userStatusList:progress.statuses(s,c,now)};
  }
  function combine(own,other,key){
    var out=clone(own),map={};out.forEach(function(r){map[r[key]]=r;});
    other.forEach(function(r){
      var prior=map[r[key]];
      if(prior){var a=clone(prior),b=clone(r);['name','description'].forEach(function(k){delete a[k];delete b[k];});
        if(settlement.requestKey(a)!==settlement.requestKey(b))throw Error('arena_native_definition_conflict_'+key+'_'+r[key]);
      }else{out.push(clone(r));map[r[key]]=r;}
    });return out;
  }
  function publicRecord(row,c){var r=clone(row);r.formationSheet=clone(master(c,'formationSheet',r.formationSheetId));return r;}
  function arenaRecord(s,c,q,op,type,when,battleType){
    var d=deck(s),own=[];for(var i=1;i<=5;i++)if(d['userCardId'+i])own.push(one(s.userCardList,'id',d['userCardId'+i]).cardId);
    var enemy=op.userCardList.map(function(r){return r.cardId;});
    return {userQuestBattleResultId:q.id,userId:s.gameUser.userId,arenaDeckCardIds:own.join(','),arenaDeckFormationId:d.formationSheetId,
      arenaDeckFormationSheet:clone(master(c,'formationSheet',d.formationSheetId)),arenaDeckCardList:own.map(function(id){return clone(master(c,'card',id));}),
      oppCardIds:enemy.join(','),oppDeckFormationId:op.userDeck.formationSheetId,oppFormationSheet:clone(op.userDeck.formationSheet),oppCardList:enemy.map(function(id){return clone(master(c,'card',id));}),
      opponentUserId:op.userId,arenaBattleType:battleType,arenaBattleStatus:'CREATED',arenaBattleOpponentType:type,arenaBattleOpponentTeamType:op.arenaBattleOpponentTeamType,
      numberOfConsecutiveWins:0,point:0,replayId:q.replayId,isReplaySaved:false,createdAt:when};
  }
  function start(saved,c,params,id,now){
    config(c);var p=prepare(saved.profile,c,now),s=p.state,key=settlement.requestKey(params),active=p.battleSession;
    if(active){if(active.kind!=='ARENA'||active.request!==key)throw Error('another_battle_in_progress');return {profile:p,changed:false,body:clone(active.startResponse)};}
    Object.keys(params).forEach(function(k){if(['arenaBattleType','opponentUserId','arenaBattleOpponentTeamType','timeStamp'].indexOf(k)<0)throw Error('unsupported_arena_start_field');});
    var practice=params.arenaBattleType==='SIMULATE';
    if(!practice&&(params.arenaBattleType!=='FREE_RANK'||params.arenaBattleOpponentTeamType!=='A'))throw Error('unsupported_arena_battle_type');
    if(p.scene0Session||!progress.canEnter(s,c,now))throw Error('arena_battle_locked');
    if(!practice&&(!p.arenaMatch||now>=p.arenaMatch.expiresAt||now<p.arenaMatch.createdAt))throw Error('arena_match_expired');
    var selections=(practice?practiceSelections(s,c):p.arenaMatch.selections).filter(function(r){return 'offline-'+r.templateId===params.opponentUserId;});
    if(selections.length!==1)throw Error('unknown_arena_opponent');
    progress.debit(s,c,now); // Check affordability without consuming before native/get.
    var selected=selections[0],t=selectedTemplate(c,selected),op=opponent(c,selected,now),when=stamp(now),d=deck(s);
    if(params.arenaBattleOpponentTeamType!==op.arenaBattleOpponentTeamType)throw Error('arena_opponent_team_mismatch');
    var row=battle.emptyRecord(s,{},d,id,when);row.battleType='ARENA';row.replayId=publicReplayId(id+'-replay');row.dropRewardCodes='';
    var party=ownTeam(s,c,row),native=clone(c.arena.nativeFlags);
    native.scenario=clone(c.arena.scenario);native.scenario.sheetType=party.sheetType;native.scenario.formationPositionList=party.formationPositionList;
    native.playerList=party.playerList;native.waveList=clone(t.native.waveList);native.userName=s.user.loginName;
    native.waveList.forEach(function(w,wi){w.enemyList.forEach(function(e,ei){e.enemyKey=id+'-w'+wi+'-e'+ei;});});
    [['artList','artId'],['connectList','connectId'],['magiaList','magiaId'],['doppelList','doppelId'],['memoriaList','memoriaId'],['formationJsonObjectList','formationId']].forEach(function(spec){native[spec[0]]=combine(party[spec[0]],t.native[spec[0]],spec[1]);});
    var ar=arenaRecord(s,c,row,op,selected.type,when,params.arenaBattleType),body={resultCode:'success',userQuestBattleResultList:[publicRecord(row,c)],userArenaBattleResultList:[ar]};
    p.battleSession={formatVersion:1,kind:'ARENA',id:id,request:key,phase:'CREATED',record:row,native:native,arenaRecord:ar,
      arenaSelection:clone(selected),previousWins:nat(s.gameUser.numberOfFreeRankConsecutiveWins||0),startResponse:clone(body)};
    return {profile:p,changed:true,body:body};
  }
  function get(saved,c,params,now){
    var p=clone(saved.profile),a=p.battleSession;
    if(!a||a.kind!=='ARENA'||a.id!==params.userQuestBattleResultId)throw Error('unknown_arena_session');
    if(a.nativeResponse)return {profile:p,changed:false,body:clone(a.nativeResponse)};
    var s=p.state;s.userStatusList=progress.debit(s,c,now);s.gameUser.userQuestBattleResultId=a.id;
    a.record.questBattleStatus='LOTTERY';
    var body=clone(a.native);body.webData={resultCode:'success',gameUser:clone(s.gameUser),userStatusList:clone(s.userStatusList),
      userQuestBattleResultList:[publicRecord(a.record,c)],userArenaBattleResultList:[clone(a.arenaRecord)]};
    if(c.battle.nativeDisplayAliases)body=displayAliases.applyNativeDisplayAliases(body,displayAliases.buildIndex(c.battle.nativeDisplayAliases));
    a.phase='LOTTERY';a.nativeResponse=clone(body);return {profile:p,changed:true,body:body};
  }
  function credit(s,c,id,amount,now){
    var item=master(c,'item',id),rows=s.userItemList.filter(function(r){return r.itemId===id;});
    if(rows.length>1||(rows.length&&rows[0].userId!==s.gameUser.userId))throw Error('invalid_arena_reward_inventory');
    var row=rows[0];if(!row){row={userId:s.gameUser.userId,itemId:id,environmentId:'COMMON',quantity:0,total:0,createdAt:stamp(now)};s.userItemList.push(row);}
    row.quantity=nat(nat(row.quantity)+nat(amount));var out=clone(row);out.item=clone(item);return out;
  }
  function refundPracticeBp(s,c,a,now){
    // Original completed SIMULATE (win or loss) returns its one native/get BP.
    // Keep natural recovery and existing overflow, but never manufacture a new
    // overflow when recovery filled the bar while the battle was in flight.
    var rows=progress.statuses(s,c,now),uid=s.gameUser.userId,bp=one(rows,'statusId','BTP'),max=one(rows,'statusId','MAX_BTP');
    var debit=one(a.nativeResponse.webData.userStatusList,'statusId','BTP');
    if(bp.userId!==uid||max.userId!==uid||debit.userId!==uid)throw Error('foreign_practice_bp');
    bp.point=Math.min(nat(bp.point+1),Math.max(nat(max.point),nat(debit.point+1)));
    if(bp.point>=max.point){var prior=Date.parse(bp.checkedAt.replace(/\//g,'-').replace(' ','T')+'Z');bp.checkedAt=stamp(Math.max(now,prior));}
    return rows;
  }
  function result(saved,c,params,now){
    var p=clone(saved.profile),key=settlement.requestKey(params),receipts=p.arenaReceipts||[],old=receipts.filter(function(r){return r.id===params.userQuestBattleResultId;});
    if(old.length){if(old[0].requestKey!==key)throw Error('conflicting_arena_result');return {profile:p,changed:false,body:restoreBody(old[0].body,c,now)};}
    var a=p.battleSession;if(!a||a.kind!=='ARENA'||a.id!==params.userQuestBattleResultId)throw Error('unknown_arena_session');
    var summary=settlement.validateResult(a,params),status=params.result==='SUCCESSFUL'?'WIN':'LOSE',s=p.state;
    var practice=a.arenaRecord.arenaBattleType==='SIMULATE',when=stamp(now),earned=practice?{numberOfConsecutiveWins:0,point:0}:progress.outcome(s,c,{status:status,opponentType:a.arenaSelection.type,turns:params.totalTurn},a.previousWins,now);
    var body={resultCode:'success',questLoop:false,totalDamage:summary.totalDamage,playerList:clone(params.playerList)};
    if(practice)s.userStatusList=refundPracticeBp(s,c,a,now);
    else {
    body.userItemList=[];
    body.userItemList.push(credit(s,c,'ARENA_COIN',status==='WIN'?3:1,now));
    if(earned.rankRewards.length){
      earned.rankRewards.forEach(function(r){if(r.rewardCode!=='ITEM_PRESENTED_MONEY_25')throw Error('unsupported_arena_rank_reward');});
      body.userItemList.push(credit(s,c,'PRESENTED_MONEY',25*earned.rankRewards.length,now));
    }
    s.userArenaBattle=earned.userArenaBattle;s.gameUser.freeRankArenaPoint=earned.userArenaBattle.freeRankArenaPoint;
    s.gameUser.numberOfFreeRankConsecutiveWins=earned.numberOfConsecutiveWins;
    if(status==='WIN')s.gameUser.numberOfFreeRankTotalWins=nat(nat(s.gameUser.numberOfFreeRankTotalWins||0)+1);
    }
    var q=clone(a.record);q.questBattleStatus=params.result;q.turns=params.totalTurn;q.nativeClearTime=params.clearTime;q.completedAt=when;
    q.serverClearTime=Math.max(0,Math.floor((now-Date.parse(q.createdAt.replace(/\//g,'-').replace(' ','T')+'Z'))/1000));
    ['diskAcceleNum','diskBlastNum','diskChargeNum','connectNum','skillNum','magiaNum','doppelNum','deadNum','chargeMax'].forEach(function(k){q[k]=nat(params[k]===undefined?0:params[k]);});
    var ar=clone(a.arenaRecord);ar.arenaBattleStatus=status;ar.numberOfConsecutiveWins=earned.numberOfConsecutiveWins;ar.point=earned.point;ar.completedAt=when;
    body.userQuestBattleResultList=[publicRecord(q,c)];body.userArenaBattleResultList=[ar];body.userArenaBattle=progress.project(s,c,now);
    delete s.gameUser.userQuestBattleResultId;s.userQuestBattleResultList=[clone(q)];s.userArenaBattleResultList=[clone(ar)];
    body.gameUser=clone(s.gameUser);body.user=clone(s.user);body.userStatusList=progress.statuses(s,c,now);
    if(c.arena.dailyMissionProgress===true){
      missionProgress.advance(saved.profile,p,c,{action:'arena'},now,body,function(key,rows){
        if(key!=='userDailyChallengeList')throw Error('unexpected_arena_mission_delta');
        return rows.map(function(row){var out=clone(row);out.challenge=clone(master(c,'challenge',out.challengeId));return out;});
      });
    }
    p.arenaLastOpponent=clone(a.arenaSelection);
    var historyKey=practice?'arenaPracticeHistory':'arenaHistory';
    p[historyKey]=(p[historyKey]||[]).concat([{result:shortArenaRecord(ar),opponent:clone(a.arenaSelection)}]).slice(-20);
    p.arenaReceipts=receipts.concat([{id:a.id,requestKey:key,body:compactBody(body)}]).slice(-8);
    delete p.battleSession;if(!practice)delete p.arenaMatch;
    return {profile:p,changed:true,body:body};
  }
  function resultPage(profile,c,now){if(!profile.arenaLastOpponent)throw Error('missing_arena_result');return {userProfile:opponent(c,profile.arenaLastOpponent,now)};}
  function page(profile,c,name,now){
    if(name==='ArenaTop')return {userArenaBattle:progress.project(profile.state,c,now),rankingClosing:false,rankMatchClosing:false,userArenaRankMatchHistory:[],battlePossibleCount:0,
      arenaBonusResult:{total:0,wins:0,rankMatchWins:0}};
    if(name==='ArenaSimulate')return practicePage(profile,c,now);
    if(name==='ArenaResult')return resultPage(profile,c,now);
    if(name==='ArenaHistory')return {userArenaBattleResultList:(profile.arenaHistory||[]).slice().reverse().map(function(v){var r=fullArenaRecord(v.result,c);r.opponentUserArenaBattleInfo=opponent(c,v.opponent,now);return r;})};
    if(name==='ArenaReward')return {arenaBattleFreeRankClassList:Object.keys(c.arena.classes).sort(function(a,b){return Number(a.split('_')[2])-Number(b.split('_')[2]);}).map(function(k){return progress.classModel(c,k);})};
    throw Error('unsupported_arena_page');
  }
  // Resume owns an already paid Mirrors encounter, not a quest definition.
  // Validate the frozen start/native identities; no current matchmaking or BP
  // debit is consulted, and older paid saves need no new nativeScopeVersion.
  function recoveryState(p,profileId){
    var a=p.battleSession,s=p.state,owner=s.gameUser.userId;
    if(!a||a.kind!=='ARENA'||a.phase!=='LOTTERY')return null;
    function bad(){throw Error('offline_recovery_state_mismatch');}
    var r=a.record,ar=a.arenaRecord,n=a.nativeResponse,w=n&&n.webData,start=a.startResponse,req;
    try{req=JSON.parse(a.request);}catch(e){bad();}
    if(a.formatVersion!==1||typeof a.id!=='string'||a.id.indexOf('offline-arena-'+profileId+'-')!==0||
       !/^(0|[1-9][0-9]*)$/.test(a.id.slice(('offline-arena-'+profileId+'-').length))||
       !r||!ar||!w||!start||!req||s.gameUser.userQuestBattleResultId!==a.id||
       r.id!==a.id||r.userId!==owner||r.battleType!=='ARENA'||r.questBattleStatus!=='LOTTERY'||
       ar.userQuestBattleResultId!==a.id||ar.userId!==owner||ar.arenaBattleStatus!=='CREATED'||
       ['FREE_RANK','SIMULATE'].indexOf(ar.arenaBattleType)<0||
       req.arenaBattleType!==ar.arenaBattleType||req.opponentUserId!==ar.opponentUserId||
       req.arenaBattleOpponentTeamType!==ar.arenaBattleOpponentTeamType||a.request!==settlement.requestKey(req)||
       !a.arenaSelection||'offline-'+a.arenaSelection.templateId!==ar.opponentUserId||
       !a.native||a.native.battleType!=='ARENA'||n.battleType!=='ARENA'||w.resultCode!=='success'||
       !w.gameUser||w.gameUser.userId!==owner||w.gameUser.userQuestBattleResultId!==a.id)bad();
    [a.native,n].forEach(function(v){if(!Array.isArray(v.playerList)||!v.playerList.length||!Array.isArray(v.waveList)||!v.waveList.length)bad();});
    [[start,'CREATED'],[w,'LOTTERY']].forEach(function(pair){var b=pair[0],q=b.userQuestBattleResultList,rows=b.userArenaBattleResultList;
      if(b.resultCode!=='success'||!Array.isArray(q)||q.length!==1||!Array.isArray(rows)||rows.length!==1||
         q[0].id!==a.id||q[0].userId!==owner||q[0].battleType!=='ARENA'||q[0].questBattleStatus!==pair[1]||
         q[0].replayId!==r.replayId||q[0].deckType!==r.deckType||q[0].formationSheetId!==r.formationSheetId||
         settlement.requestKey(rows[0])!==settlement.requestKey(ar))bad();
    });
    [p.arenaReceipts||[],p.battleReceipts||[],p.battleRecoveryAbandonments||[],s.userQuestBattleResultList||[],s.userArenaBattleResultList||[]].forEach(function(rows){
      if(!Array.isArray(rows)||rows.some(function(r){return r.id===a.id||r.userQuestBattleResultId===a.id;}))bad();
    });
    return a;
  }
  function handlesResult(profile,id){return !!(profile.battleSession&&profile.battleSession.kind==='ARENA')||(profile.arenaReceipts||[]).some(function(r){return r.id===id;});}
  // The original manual replay form accepts exactly ten alphanumeric chars.
  // Local result revisions are unique per profile. Base62 encodes every safe
  // integer into nine chars without a hash collision or an extra save write.
  function publicReplayId(id){
    var m=typeof id==='string'&&/^offline-arena-(new|progress)-(0|[1-9][0-9]*)-replay$/.exec(id);
    if(!m)return id;
    var n=Number(m[2]);nat(n);
    var alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',code='';
    do{code=alphabet.charAt(n%62)+code;n=Math.floor(n/62);}while(n);
    while(code.length<9)code='0'+code;
    return (m[1]==='new'?'N':'P')+code;
  }
  function replayExpiry(e){
    // Earlier saves used seven days, contrary to ArenaResultView's +30 days.
    // Recognize only that exact old shape; never renew on retry/read/restart.
    var created=e.data&&e.data.createdAt,expires=e.expiresAt;
    if(e.retentionDays===undefined&&typeof created==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(created)){
      var saved=Date.parse(created.replace(/\//g,'-').replace(' ','T')+'Z'),age=expires-saved;
      if(age>=7*86400000&&age<7*86400000+1000)return expires+23*86400000;
    }
    return expires;
  }
  function liveReplays(library,now){
    return library.entries.filter(function(e){return typeof e.expiresAt==='number'&&now<replayExpiry(e);});
  }
  function saveReplay(profile,c,params,library,now){
    config(c);
    if(typeof params.replayData!=='string'||!params.replayData.length||params.replayData.length>=512*1024||params.replayData.length%4!==0||
       !/^[A-Za-z0-9+/]*={0,2}$/.test(params.replayData)||typeof params.replayVersion!=='string'||!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(params.replayVersion))throw Error('invalid_native_replay');
    if(library.userId!==profile.state.gameUser.userId)throw Error('foreign_replay_owner');
    var prior=library.entries.filter(function(e){return e.data.replayId===params.replayId;});
    if(prior.length){
      if(prior.length!==1||prior[0].data.userQuestBattleResultId!==params.userQuestBattleResultId||prior[0].data.replayData!==params.replayData||prior[0].data.replayVersion!==params.replayVersion)throw Error('conflicting_native_replay');
      if(now>=replayExpiry(prior[0]))throw Error('native_replay_expired');
      return {changed:false,body:{resultCode:'success'}};
    }
    var history=(profile.arenaHistory||[]).concat(profile.arenaPracticeHistory||[]).filter(function(e){return e.result.userQuestBattleResultId===params.userQuestBattleResultId;});
    if(history.length!==1||history[0].result.userId!==library.userId||history[0].result.replayId!==params.replayId||['WIN','LOSE'].indexOf(history[0].result.arenaBattleStatus)<0)throw Error('unknown_completed_arena_replay');
    var entry=clone(history[0]);entry.result.isReplaySaved=true;entry.retentionDays=30;entry.expiresAt=now+30*86400000;
    entry.data={replayId:params.replayId,userQuestBattleResultId:params.userQuestBattleResultId,replayData:params.replayData,replayVersion:params.replayVersion,createdAt:stamp(now)};
    // Validate referenced models before publishing. Keep the native payload
    // byte-for-byte; no synthetic native callback, decode or reward mutation.
    fullArenaRecord(entry.result,c);opponent(c,entry.opponent,now);
    if(library.entries.some(function(e){return publicReplayId(e.data.replayId)===publicReplayId(entry.data.replayId);}))throw Error('conflicting_native_replay_id');
    var next=clone(library);next.entries=liveReplays(next,now).concat([entry]);
    return {library:next,changed:true,body:{resultCode:'success'}};
  }
  function savedReplays(profile,c,library,now){
    if(library.userId!==profile.state.gameUser.userId)throw Error('foreign_replay_owner');
    return {resultCode:'success',savedResultList:liveReplays(library,now).slice().reverse().map(function(e){var r=fullArenaRecord(e.result,c);r.replayId=publicReplayId(r.replayId);r.isReplaySaved=true;r.opponentUserArenaBattleInfo=opponent(c,e.opponent,now);return r;})};
  }
  function replayData(profile,library,id,now){
    if(library.userId!==profile.state.gameUser.userId)throw Error('foreign_replay_owner');
    var rows=liveReplays(library,now).filter(function(e){return e.data.replayId===id||publicReplayId(e.data.replayId)===id;});
    if(rows.length!==1)throw Error('missing_or_expired_native_replay');
    var data=clone(rows[0].data);data.replayId=publicReplayId(data.replayId);
    return {resultCode:'success',replayData:data};
  }
  function markSavedReplays(rows,library,now){
    var live=liveReplays(library,now);
    return (rows||[]).map(function(row){var r=clone(row);r.isReplaySaved=live.some(function(e){return e.data.replayId===r.replayId&&e.data.userQuestBattleResultId===r.userQuestBattleResultId;});r.replayId=publicReplayId(r.replayId);return r;});
  }
  return {enabled:enabled,prepare:prepare,compact:compact,matching:matching,start:start,get:get,result:result,page:page,opponentProfile:opponentProfile,
    recoveryState:recoveryState,handlesResult:handlesResult,progress:progress,saveReplay:saveReplay,savedReplays:savedReplays,replayData:replayData,markSavedReplays:markSavedReplays};
}));
