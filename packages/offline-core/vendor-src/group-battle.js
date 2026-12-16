/* SPDX-License-Identifier: GPL-3.0-only
 * Heart battles: shared owned-party/native validation, selected-profile state.
 * Historical players/rankings are never substituted for the local player.
 * UI/calendar routing is integrated separately; this core does not open pages.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./battle'),require('./settlement'),require('./native-display-aliases'),require('./group-battle-periods'),require('./group-battle-missions'));
  else root.MagiaOfflineGroupBattle=factory(root.MagiaOfflineBattle,root.MagiaOfflineSettlement,root.MagiaNativeDisplayAliases,root.MagiaOfflineGroupBattlePeriods,root.MagiaOfflineGroupMissions);
}(this,function(battle,settlement,displayAliases,periods,heartMissions){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function nat(n){if(typeof n!=='number'||!isFinite(n)||Math.floor(n)!==n||n<0||n>9007199254740991)throw Error('invalid_group_battle_number');return n;}
  function add(a,b){return nat(nat(a)+nat(b));}
  function stamp(ms){return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function config(c){
    var r=c.groupBattle;
    if(periods.accepts(r))return r;
    if(r&&r.policy==='indexed-group-battle-2039-local-v1'&&r.event.regularEventId===2039)return r;
    // One explicit same-enemy native reconstruction with named local economy.
    if(!r||r.policy!=='same-enemy-2036-local-v1'||
       r.event.regularEventId!==2036||r.boss.questBattleId!==4203601||r.boss.bossId!==41||
       r.event.viewParameterMap.BOSS_ID!=='6416'||r.event.regularEventGroupBattle.limitedTurn!==6||
       r.native.waveList.length!==1||r.native.waveList[0].field!==46416||
       !r.native.waveList[0].enemyList.some(function(e){return e.charId===6416&&e.cardId===64160&&e.miniCharId===641600&&e.pos===5;}))
      throw Error('group_battle_catalog_not_ready');
    return r;
  }
  function one(rows,key,id){var a=(rows||[]).filter(function(r){return r[key]===id;});if(a.length!==1)throw Error('missing_or_duplicate_group_'+key);return a[0];}
  function master(c,kind,id){var r=c.tables[kind]&&c.tables[kind][String(id)];if(!r)throw Error('missing_group_master_'+kind+'_'+id);return r;}
  function quotaDay(now,r){
    nat(now);var hhmm=r.event.regularEventGroupBattle.dayTerminationTime,h=Math.floor(hhmm/100),m=hhmm%100;
    if(h<0||h>23||m<0||m>59)throw Error('invalid_group_reset_time');return Math.floor((now-(h*60+m)*60000)/86400000);
  }
  function initial(p,c,now){
    var r=config(c),s=p.state,uid=s.gameUser.userId,event=r.event.regularEventId,group='offline-group-'+event+'-'+uid,when=stamp(now);
    var membership={formatVersion:1,userId:uid,eventId:event,quotaDay:quotaDay(now,r),dailyDamage:0,history:[],receipts:[],
      member:{userId:uid,regularEventId:event,groupId:group,preliminaryGroupId:group,deckType:51,grade:'D1',totalGp:0,
        totalDamage:0,lastDamage:0,maxDamage:0,maxDailyDamage:0,maxEmblem:'C',remainBattleCount:r.event.regularEventGroupBattle.maxBattleCount,
        remainGoodCount:r.event.regularEventGroupBattle.maxGoodCount||0,difficultyId:r.variants?1:undefined,takeOverMp:0,takeOverChargeCount:0,totalBattleCount:0,
        maxUseMagiaCount:0,maxUseDoppelCount:0,resultViewedAt:when,countResetAt:when,createdAt:when,changeTerm:false}};
    // JSON omits undefined object properties. Keep a fresh membership in its
    // durable shape so a large save stays on the verified packed-graph path.
    if(!r.variants)delete membership.member.difficultyId;
    return membership;
  }
  function project(profile,c,now,ownedProjection){
    var p=ownedProjection===true?profile:clone(profile),g=p.groupBattle,r=config(c);
    if(c.groupBattleEvents){
      var states=p.groupBattleStates||(p.groupBattleStates={});
      if(g&&g.eventId!==r.event.regularEventId){
        if(!c.groupBattleEvents[String(g.eventId)]||g.userId!==p.state.gameUser.userId)throw Error('foreign_group_battle_state');
        states[String(g.eventId)]=clone(g);delete p.groupBattle;g=null;
      }
      if(!g&&states[String(r.event.regularEventId)])g=p.groupBattle=clone(states[String(r.event.regularEventId)]);
    }
    if(!g)return p;
    if(g.formatVersion!==1||g.eventId!==r.event.regularEventId||g.userId!==p.state.gameUser.userId||g.member.userId!==g.userId||g.member.groupId!=='offline-group-'+g.eventId+'-'+g.userId)throw Error('foreign_group_battle_state');
    var day=quotaDay(now,r);
    // Quotas use the supplied real game clock, never the selectable event era.
    // Clock reversal does not refill attempts or erase earned progress.
    if(day>g.quotaDay){g.quotaDay=day;g.dailyDamage=0;g.member.remainBattleCount=r.event.regularEventGroupBattle.maxBattleCount;
      g.member.remainGoodCount=r.event.regularEventGroupBattle.maxGoodCount;g.member.takeOverMp=0;g.member.takeOverChargeCount=0;g.member.countResetAt=stamp(now);}
    return p;
  }
  // Read-only heart views need only the mutable membership projection. Own
  // its root, state map and current member; borrow unrelated profile/state data.
  // project() writes only these owned fields. Transactional paths keep project().
  function readProjection(profile,c,now){
    var p={};Object.keys(profile).forEach(function(k){p[k]=profile[k];});
    if(profile.groupBattle)p.groupBattle=clone(profile.groupBattle);
    if(profile.groupBattleStates){
      p.groupBattleStates={};Object.keys(profile.groupBattleStates).forEach(function(k){p.groupBattleStates[k]=profile.groupBattleStates[k];});
    }
    return project(p,c,now,true);
  }
  function join(saved,c,now){
    var p=project(saved.profile,c,now);if(p.groupBattle)return {profile:p,changed:false,body:{resultCode:'success',groupId:p.groupBattle.member.groupId}};
    var s=p.state,uid=s.gameUser.userId,when=stamp(now),r=config(c),decks=s.userDeckList;
    var source=decks.filter(function(d){return d.deckType===11;})[0]||decks.filter(function(d){return d.deckType===51||d.deckType===21;})[0];
    if(!source||source.userId!==uid)throw Error('missing_group_initial_owned_deck');
    // Four new team slots start from an existing owned formation. Existing
    // slots are never replaced and continue through the shared deck API.
    [51,52,53,54].forEach(function(type){var existing=decks.filter(function(d){return d.deckType===type;});
      if(existing.length>1||(existing.length&&existing[0].userId!==uid))throw Error('foreign_group_deck');
      if(!existing.length){var d=clone(source);delete d.questPositionHelper;d.deckType=type;d.name='心魔编队'+(type-50);
        if(!d.questEpisodeUserCardId)for(var i=1;i<=9;i++)if(d['userCardId'+i]){d.questEpisodeUserCardId=d['userCardId'+i];break;}
        decks.push(d);}
    });
    var quests=r.variants?Object.keys(r.tables.questBattle).map(function(id){return master(c,'questBattle',id);}):[master(c,'questBattle',r.boss.questBattleId)];
    quests.forEach(function(quest){
    [['userQuestBattleList','questBattleId',quest.questBattleId],['userSectionList','sectionId',quest.sectionId]].forEach(function(spec){
      var rows=s[spec[0]]||(s[spec[0]]=[]),found=rows.filter(function(x){return x[spec[1]]===spec[2];});
      if(found.length>1||(found.length&&found[0].userId!==uid))throw Error('foreign_group_quest_progress');
      if(!found.length){var row={userId:uid,cleared:false,createdAt:when};row[spec[1]]=spec[2];
        if(spec[0]==='userQuestBattleList'){row.clearCount=0;row.maxDamage=0;row.rewardDone=false;row.missionStatus1='NONE';row.missionStatus2='NONE';row.missionStatus3='NONE';}else row.canPlay=true;
        rows.push(row);}
    });
    });
    p.groupBattle=initial(p,c,now);return {profile:p,changed:true,body:{resultCode:'success',groupId:p.groupBattle.member.groupId}};
  }
  // Entering the heart Top replenishes local attempts without touching score,
  // rewards, carry-over resources or receipts. Pending battles retain their
  // frozen reservation/debit, including recovery before and after native/get.
  function enter(saved,c,now){
    var tx=join(saved,c,now),p=tx.profile;
    if(p.battleSession)return tx;
    var maximum=nat(config(c).event.regularEventGroupBattle.maxBattleCount);
    if(p.groupBattle.member.remainBattleCount!==maximum){
      p.groupBattle.member.remainBattleCount=maximum;tx.changed=true;
    }
    return tx;
  }
  function requireGroup(p,params){
    if(!p.groupBattle||params.groupId!==p.groupBattle.member.groupId)throw Error('unknown_local_group');return p.groupBattle;
  }
  function threshold(rows,key,value){
    var list=rows.slice().sort(function(a,b){return a[key]-b[key];}),found=list[0];
    list.forEach(function(r){if(value>=r[key])found=r;});return found;
  }
  function bossForDamage(c,damage){
    var r=config(c),b=clone(r.boss),base=nat(b.maxHp),step=nat(r.bossHpIncrement);nat(damage);
    // Sum the increasing HP pools without 32-bit coercions or negative levels.
    function spent(n){return n*base+step*n*(n-1)/2;}
    var hi=Math.floor(damage/base)+1,lo=0;
    while(lo+1<hi){var mid=Math.floor((lo+hi)/2);if(spent(mid)<=damage)lo=mid;else hi=mid;}
    var used=nat(spent(lo));b.level=lo+(r.variants?r.boss.level:1);b.maxHp=add(base,step*lo);b.currentHp=b.maxHp-(damage-used);return b;
  }
  function detail(profile,c,params,now){
    var p=readProjection(profile,c,now),g=requireGroup(p,params),r=config(c),s=p.state,m=g.member;
    var grades=r.rewards.gradeRewardList.slice().sort(function(a,b){return a.requiredGp-b.requiredGp;}),current=threshold(grades,'requiredGp',m.totalGp),index=grades.indexOf(current);
    var leader=one(s.userCardList,'id',s.gameUser.leaderId),card=master(c,'card',leader.cardId);
    return {resultCode:'success',userRegularEventGroupBattle:clone(m),boss:bossForDamage(c,m.totalDamage),lastDamage:m.lastDamage,dailyDamage:g.dailyDamage,
      prevRequiredGp:current.requiredGp,nextRequiredGp:index+1<grades.length?grades[index+1].requiredGp:current.requiredGp,
      groupMemberList:[{userId:m.userId,leaderCardId:leader.cardId,leaderCardAttributeId:card.attributeId,level:s.gameUser.level,loginName:s.user.loginName,
        totalGp:m.totalGp,totalDamage:m.totalDamage,emblem:m.maxEmblem,maxDailyDamage:m.maxDailyDamage,remainBattleCount:m.remainBattleCount}]};
  }
  function gcd(a,b){while(b){var t=a%b;a=b;b=t;}return a;}
  function score(damage,gpRate,params,players){
    nat(damage);nat(gpRate);if(!Array.isArray(players)||players.length<1||players.length>5)throw Error('invalid_group_result_party');
    var dead=nat(params.deadNum),magia=nat(params.magiaNum||0),doppel=nat(params.doppelNum||0),skill=nat(params.skillNum||0),connect=nat(params.connectNum||0);
    if(dead>players.length)throw Error('invalid_group_dead_count');
    var evaluation=Math.max(1000,Math.min(3500,nat((players.length-dead)*500+dead*300+magia*200+doppel*300+skill*100+connect*100)));
    var numerator=nat(gpRate*evaluation),denominator=100000000,divisor=gcd(numerator,denominator);numerator/=divisor;denominator/=divisor;
    // Reduce before multiplying. Large native boss damage exceeds int32 and
    // the naive damage * rate * evaluation can exceed exact JS integer range.
    var gp=add(nat(Math.floor(damage/denominator)*numerator),Math.floor(nat((damage%denominator)*numerator)/denominator));
    var mp=0;players.forEach(function(player){mp=add(mp,nat(player.mpRemain));});
    var charge=nat(params.stackedChargeNum||0);
    return {evaluationBonusRate:evaluation,gp:gp,medal:Math.min(70,30+10*Math.floor(gp/10000)),takeOverMp:mp,takeOverChargeCount:charge};
  }
  // Original arm64 QbInfoWave/QbCamp clamp each accumulator by comparing
  // float32(sum) with QbDef::MAX_LIMIT_VALUE (1e9). The half-ULP tie
  // 1e9+32 rounds to 1e9 and remains an integer until the next clamp.
  var nativeDamageLimit=1000000000,nativeDamageMax=1000000032;
  function nativeWaveDamage(params){
    var saturated=false;params.waveList.forEach(function(w){
      if(nat(w.totalDamage)>nativeDamageMax)throw Error('invalid_group_wave_damage');
      if(w.totalDamage>=nativeDamageLimit)saturated=true;
    });return saturated;
  }
  function nativeTurnDamage(n){
    // Turn logs are pre-apply diagnostic int32 values, not scored damage.
    // Native counts before group non-lethal HP clipping; Int serialization
    // also preserves signed wrap. Keep that value, never infer lost damage.
    if(typeof n!=='number'||!isFinite(n)||Math.floor(n)!==n||n< -2147483648||n>2147483647)throw Error('invalid_group_turn_damage');
    return n;
  }
  function scoreDamage(c,params,waveDamage,saturatedWave){
    if(config(c).scoreDamagePolicy!=='typed-attack-total-v1')throw Error('unknown_group_damage_policy');
    var total=0;['Fire','Water','Timber','Light','Dark','Void','Skill'].forEach(function(k){
      var n=nat(params['totalDamageBy'+k]);if(n>nativeDamageMax)throw Error('invalid_group_typed_damage');total=add(total,n);
    });
    // Each typed accumulator is capped independently; only an uncapped wave
    // total is an upper bound on their sum. Scoring always uses typed totals.
    if(total>waveDamage&&!saturatedWave)throw Error('inconsistent_group_typed_damage');return total;
  }
  function merge(a,b,key){
    var out=clone(a),seen={};out.forEach(function(r){seen[r[key]]=r;});
    b.forEach(function(r){var old=seen[r[key]];if(old){var x=clone(old),y=clone(r);['name','description'].forEach(function(k){delete x[k];delete y[k];});
      if(settlement.requestKey(x)!==settlement.requestKey(y))throw Error('conflicting_group_native_'+key+'_'+r[key]);
    }else{out.push(clone(r));seen[r[key]]=r;}});return out;
  }
  function publicQuest(row,c){var r=clone(row);r.questBattle=clone(master(c,'questBattle',r.questBattleId));r.formationSheet=clone(master(c,'formationSheet',r.formationSheetId));return r;}
  function publicGroup(row,c){var r=clone(row);for(var i=1;i<=9;i++)if(r['userCard'+i])r['userCard'+i].card=clone(master(c,'card',r['userCard'+i].cardId));return r;}
  function unusedSupportHints(params,c,s){
    // The original shared questFunc retains questSupportModel after an ordinary
    // quest and sends its hints even for GROUPBATTLE. Validate that exact known
    // support identity, but never add it to this owned-only heart party.
    function empty(v){return v===undefined||v===null||v==='';}
    var uid=params.helperUserId,cid=params.helperUserCardId,npc=params.npcHelpId,
      att=params.helpAttributeId,pos=params.helperPositionId;
    if(!empty(uid)||!empty(cid)){
      var h=typeof uid==='string'&&c.battle.localHelpers&&c.battle.localHelpers[uid];
      if(!h||h.userId!==uid||!battle.selectSupport(s,c,h,cid,null,null,0)||!empty(npc))throw Error('invalid_group_unused_support');
    }else if(!empty(npc)){
      if(typeof npc!=='number'||!c.battle.npcHelpers||!c.battle.npcHelpers[String(npc)])throw Error('invalid_group_unused_support');
    }
    if(!empty(att)&&['ALL','FIRE','WATER','TIMBER','LIGHT','DARK','VOID'].indexOf(att)<0)throw Error('invalid_group_unused_support_attribute');
    if(!empty(pos)&&(typeof pos!=='number'||Math.floor(pos)!==pos||pos<1||pos>9))throw Error('invalid_group_unused_support_position');
  }
  function start(saved,c,params,id,now,simulate){
    var r=config(c),p=project(saved.profile,c,now),s=p.state,key=settlement.requestKey(params),active=p.battleSession;
    if(active){if(active.kind!=='GROUP_BATTLE_EVENT'||active.request!==key||active.simulate!==!!simulate)throw Error('another_battle_in_progress');return {profile:p,changed:false,body:clone(active.startResponse)};}
    var g=requireGroup(p,params);if(p.scene0Session)throw Error('another_battle_in_progress');
    if(!simulate&&g.member.remainBattleCount<=0)throw Error('group_daily_attempts_exhausted');
    if(params.questBattleId!==r.boss.questBattleId||[51,52,53,54].indexOf(params.deckType)<0)throw Error('invalid_group_battle_selection');
    var deck=one(s.userDeckList,'deckType',params.deckType);if(deck.userId!==s.gameUser.userId)throw Error('foreign_group_deck');
    unusedSupportHints(params,c,s);
    Object.keys(params).forEach(function(k){
      if(['questBattleId','deckType','groupId','timeStamp'].indexOf(k)>=0)return;
      if(['helperUserId','helperUserCardId','npcHelpId','helpAttributeId','helperPositionId'].indexOf(k)>=0)return;
      if(/^(userCardId|questPositionId)[1-9]$/.test(k)&&params[k]===deck[k])return;
      if(/^userPieceId0[1-9][1-4]$/.test(k)&&Object.prototype.hasOwnProperty.call(deck,k)&&params[k]===deck[k])return;
      throw Error('unsupported_group_start_parameter_'+k);
    });
    var when=stamp(now),q=clone(master(c,'questBattle',r.boss.questBattleId));q.limitTurn=r.event.regularEventGroupBattle.limitedTurn;
    var row=battle.emptyRecord(s,q,deck,id,when);row.battleType=simulate?'SIMULATE_GROUP_BATTLE_EVENT':'GROUP_BATTLE_EVENT';row.dropRewardCodes='';
    var party=battle.makePlayers(s,c,deck,{formationSheetIds:s.userFormationSheetList.map(function(x){return x.formationSheetId;}),normalParty:true,maxPlayers:5},row);
    if(!deck.questEpisodeUserCardId)throw Error('group_leader_not_selected');
    var native=clone(r.nativeFlags),carry=Math.floor(g.member.takeOverMp/party.playerList.length);
    native.battleType=row.battleType;native.scenario=clone(r.scenario);native.scenario.limitTurn=q.limitTurn;
    native.scenario.title='心魔战';if(simulate)native.scenario.titleExtend='模拟战';
    native.scenario.sheetType=party.sheetType;native.scenario.formationPositionList=party.formationPositionList;
    native.scenario.chargeCountStart=g.member.takeOverChargeCount;
    party.playerList.forEach(function(x){x.leader=row['userCardId'+x.pos]===deck.questEpisodeUserCardId;x.mpStart=Math.min(carry,x.maxMp,native.limitMp);});
    native.playerList=party.playerList;native.waveList=clone(r.native.waveList);native.userName=s.user.loginName;
    // Reconstructed periods borrowed ordinary-quest HP, which status 2 clips
    // at HP-1. Use the paid/simulated 2039 scoring durability for new starts
    // only; public pools, historical stats and durable pending inputs stay put.
    if(['same-enemy-indexed-group-period-v1','actual-model-group-period-v1','same-enemy-2036-local-v1'].indexOf(r.policy)>=0)
      native.waveList.forEach(function(w){w.enemyList.forEach(function(e){
        if(e.hp>0&&(!e.posBody||e.posBody===e.pos))e.hp=e.hpStart=2000000000;
      });});
    native.waveList.forEach(function(w,wi){w.enemyList.forEach(function(e){e.enemyKey=id+'-w'+wi+'-e'+e.pos;});});
    [['artList','artId'],['connectList','connectId'],['magiaList','magiaId'],['doppelList','doppelId'],['memoriaList','memoriaId'],['formationJsonObjectList','formationId']].forEach(function(spec){native[spec[0]]=merge(party[spec[0]],r.native[spec[0]],spec[1]);});
    var boss=bossForDamage(c,g.member.totalDamage),gr={groupId:g.member.groupId,userQuestBattleResultId:id,userId:s.gameUser.userId,regularEventId:r.event.regularEventId,
      groupBattleStatus:'CREATED',bossId:boss.bossId,loginName:s.user.loginName,damage:0,gpRate:boss.gpRate,evaluationBonusRate:0,
      takeOverMp:0,takeOverChargeCount:0,gp:0,medal:0,bossName:boss.name,bossLevel:boss.level,bossAttributeId:boss.attributeId,formationSheetId:0,createdAt:when};
    var cards=[];for(var i=1;i<=9;i++)if(row['userCardId'+i]){var owned=clone(one(s.userCardList,'id',row['userCardId'+i]));delete owned.card;cards.push({pos:i,owned:owned});}
    var body={resultCode:'success',userQuestBattleResultList:[publicQuest(row,c)],UserRegularEventGroupBattleResultList:[clone(gr)]};
    p.battleSession={formatVersion:1,kind:'GROUP_BATTLE_EVENT',id:id,request:key,phase:'CREATED',record:row,groupRecord:gr,cards:cards,
      simulate:!!simulate,quest:q,native:native,startResponse:clone(body),
      rewardPlan:{victoryRule:{policy:'survive-turn-limit-v1',questBattleId:q.questBattleId,turnLimit:q.limitTurn}}};
    heartMissions.begin(p,c,now);
    return {profile:p,changed:true,body:body};
  }
  function withAlignmentRates(native,c){
    var body=clone(native),rates=body.attackAlignmentRateTable;
    if(rates===undefined)rates=config(c).nativeFlags.attackAlignmentRateTable;
    if(!Array.isArray(rates)||rates.length!==8||rates.some(function(x){return typeof x!=='number'||!isFinite(x)||Math.floor(x)!==x||x<0||x>9007199254740991;}))throw Error('invalid_group_alignment_rate_table');
    body.attackAlignmentRateTable=clone(rates);return body;
  }
  function get(saved,c,params,now){
    var p=project(saved.profile,c,now),a=p.battleSession;
    if(!a||a.kind!=='GROUP_BATTLE_EVENT'||a.id!==params.userQuestBattleResultId)throw Error('unknown_group_battle');
    if(a.nativeResponse){
      var replay=withAlignmentRates(a.nativeResponse,c);
      if(a.nativeResponse.attackAlignmentRateTable!==undefined)return {profile:p,changed:false,body:replay};
      // Repair the old durable LOTTERY input once. Do not re-admit the battle,
      // debit attempts, change player/enemy attributes or touch reward state.
      a.native.attackAlignmentRateTable=clone(replay.attackAlignmentRateTable);a.nativeResponse=clone(replay);
      return {profile:p,changed:true,body:replay};
    }
    var body=withAlignmentRates(a.native,c);
    var m=p.groupBattle.member,s=p.state;if(!a.simulate){if(m.remainBattleCount<=0)throw Error('group_daily_attempts_exhausted');m.remainBattleCount--;m.deckType=a.record.deckType;}
    s.gameUser.userQuestBattleResultId=a.id;a.record.questBattleStatus='LOTTERY';a.phase='LOTTERY';
    body.webData={resultCode:'success',gameUser:clone(s.gameUser),userQuestBattleResultList:[publicQuest(a.record,c)]};
    if(c.battle.nativeDisplayAliases)body=displayAliases.applyNativeDisplayAliases(body,displayAliases.buildIndex(c.battle.nativeDisplayAliases));
    a.nativeResponse=clone(body);return {profile:p,changed:true,body:body};
  }
  function credit(s,c,id,n,now){
    var item=master(c,'item',id),rows=s.userItemList.filter(function(x){return x.itemId===id;});
    if(rows.length>1||(rows.length&&rows[0].userId!==s.gameUser.userId))throw Error('foreign_group_reward_inventory');
    var row=rows[0];if(!row){row={userId:s.gameUser.userId,itemId:id,environmentId:'COMMON',quantity:0,total:0,createdAt:stamp(now)};s.userItemList.push(row);}
    row.quantity=add(row.quantity,n);row.total=add(row.total||0,n);var out=clone(row);out.item=clone(item);return out;
  }
  function restore(body,c){var b=clone(body);b.userQuestBattleResultList=b.userQuestBattleResultList.map(function(x){return publicQuest(x,c);});b.UserRegularEventGroupBattleResultList=b.UserRegularEventGroupBattleResultList.map(function(x){return publicGroup(x,c);});
    (b.userItemList||[]).forEach(function(x){x.item=clone(master(c,'item',x.itemId));});(b.userQuestBattleList||[]).forEach(function(x){x.questBattle=clone(master(c,'questBattle',x.questBattleId));});return b;}
  function compact(body){var b=clone(body);b.userQuestBattleResultList.forEach(function(x){delete x.questBattle;delete x.formationSheet;});b.UserRegularEventGroupBattleResultList.forEach(function(x){for(var i=1;i<=9;i++)if(x['userCard'+i])delete x['userCard'+i].card;});
    (b.userItemList||[]).forEach(function(x){delete x.item;});(b.userQuestBattleList||[]).forEach(function(x){delete x.questBattle;});return b;}
  function checkedResult(saved,c,params,now){
    var p=project(saved.profile,c,now),g=p.groupBattle,key=settlement.requestKey(params),old=g&&(g.receipts||[]).filter(function(x){return x.id===params.userQuestBattleResultId;});
    if(old&&old.length){if(old[0].key!==key)throw Error('conflicting_group_result');return {profile:p,changed:false,body:restore(old[0].body,c)};}
    var a=p.battleSession,r=config(c);if(!g||!a||a.kind!=='GROUP_BATTLE_EVENT'||a.id!==params.userQuestBattleResultId)throw Error('unknown_group_battle');
    if(params.totalTurn>a.quest.limitTurn)throw Error('invalid_group_turns');
    var summary=settlement.validateResult(a,params);if(!Array.isArray(params.turnList)||params.turnList.length>params.totalTurn)throw Error('invalid_group_turn_list');
    var saturatedWave=nativeWaveDamage(params);
    params.turnList.forEach(function(t){nativeTurnDamage(t.totalDamage);nat(t.skillNum);if(!Array.isArray(t.charaList))throw Error('invalid_group_turn_charas');});
    var damage=scoreDamage(c,params,summary.totalDamage,saturatedWave),earned=score(damage,a.groupRecord.gpRate,params,params.playerList),when=stamp(now),s=p.state,m=g.member,gr=clone(a.groupRecord),q=clone(a.record);
    Object.keys(earned).forEach(function(k){gr[k]=earned[k];});gr.damage=damage;gr.groupBattleStatus=a.simulate?'SIMULATE':params.result;
    gr.completedAt=when;gr.formationSheetId=q.formationSheetId;gr.cardIdAndPosNos=a.cards.map(function(x){gr['userCard'+x.pos]=clone(x.owned);return x.owned.cardId+'_'+x.pos;}).join(',');
    q.questBattleStatus=params.result;q.turns=params.totalTurn;q.nativeClearTime=params.clearTime;q.enemyNum=params.killNum;
    q.serverClearTime=Math.max(0,Math.floor((now-Date.parse(q.createdAt.replace(/\//g,'-').replace(' ','T')+'Z'))/1000));
    ['diskAcceleNum','diskBlastNum','diskChargeNum','connectNum','skillNum','magiaNum','doppelNum','deadNum','chargeMax'].forEach(function(k){q[k]=nat(params[k]||0);});
    var body={resultCode:'success',questLoop:false,totalDamage:summary.totalDamage,playerList:clone(params.playerList),turnList:clone(params.turnList),
      userQuestBattleResultList:[publicQuest(q,c)],UserRegularEventGroupBattleResultList:[publicGroup(gr,c)]};
    if(!a.simulate){
      m.totalGp=add(m.totalGp,earned.gp);m.totalDamage=add(m.totalDamage,damage);m.lastDamage=damage;m.maxDamage=Math.max(m.maxDamage,damage);
      g.dailyDamage=add(g.dailyDamage,damage);m.maxDailyDamage=Math.max(m.maxDailyDamage,g.dailyDamage);
      m.grade=threshold(r.rewards.gradeRewardList,'requiredGp',m.totalGp).grade;m.maxEmblem=threshold(r.rewards.emblemRewardList,'threshold',m.maxDailyDamage).emblem;
      m.takeOverMp=earned.takeOverMp;m.takeOverChargeCount=earned.takeOverChargeCount;m.totalBattleCount=add(m.totalBattleCount,1);
      m.maxUseMagiaCount=Math.max(m.maxUseMagiaCount,nat(params.magiaNum||0));m.maxUseDoppelCount=Math.max(m.maxUseDoppelCount,nat(params.doppelNum||0));
      body.userItemList=[credit(s,c,r.event.regularEventGroupBattle.medalItemId,earned.medal,now)];
      if(params.result==='SUCCESSFUL'){
        var progress=one(s.userQuestBattleList,'questBattleId',q.questBattleId);if(progress.userId!==s.gameUser.userId)throw Error('foreign_group_quest_progress');
        if(!progress.cleared)progress.firstClearedAt=when;progress.cleared=true;progress.lastClearedAt=when;progress.clearCount=add(progress.clearCount||0,1);progress.maxDamage=Math.max(progress.maxDamage||0,summary.maxDamage);
        var pub=clone(progress);pub.questBattle=clone(master(c,'questBattle',q.questBattleId));body.userQuestBattleList=[pub];
      }
      g.history=g.history.concat([clone(gr)]).slice(-30);
      // Settled RETIRE and GAMEOVER with observed combat count; empty shells do not.
      if(params.totalWave>0&&params.totalTurn>0)heartMissions.advance(p,c,now,a,gr,body);
    }
    delete s.gameUser.userQuestBattleResultId;s.userQuestBattleResultList=[clone(q)];body.gameUser=clone(s.gameUser);
    g.receipts=g.receipts.concat([{id:a.id,key:key,body:compact(body)}]).slice(-8);delete p.battleSession;
    return {profile:p,changed:true,body:body};
  }

  // Read only the frozen durable contract; recovery never re-projects quotas,
  // rewards, current decks or a different event into the retained encounter.
  function recoveryState(p,profileId,revision){
    var a=p.battleSession;if(!a||a.kind!=='GROUP_BATTLE_EVENT')return null;
    var prepared=a.phase==='CREATED';
    function check(v){if(!v)throw Error('offline_recovery_state_mismatch');}
    function idrow(row,phase){check(row&&row.id===a.id&&row.userId===owner&&row.questBattleId===quest&&row.deckType===deck&&row.battleType===type&&row.questBattleStatus===phase);}
    function gr(row){check(row&&row.userQuestBattleResultId===a.id&&row.userId===owner&&row.regularEventId===event&&row.groupId===group&&row.groupBattleStatus==='CREATED');}
    function absent(rows){check(rows===undefined||Array.isArray(rows));(rows||[]).forEach(function(r){check(r&&r.id!==a.id&&r.userQuestBattleResultId!==a.id);});}
    check(/^(new|progress|half|full)$/.test(profileId)&&p.kind===({new:'new',progress:'imported-progress',half:'halfway',full:'full-unlock'})[profileId]);
    check(typeof a.id==='string'&&a.id.length<=128&&new RegExp('^offline-heart-'+profileId+'-[1-9][0-9]*$').test(a.id)&&a.formatVersion===1&&(prepared||a.phase==='LOTTERY')&&typeof a.simulate==='boolean');
    var owner=p.state.gameUser.userId,q=a.quest,r=a.record,g=p.groupBattle,request;
    check(typeof owner==='string'&&owner&&q&&r&&g&&g.member);
    // CREATED is an unpaid reservation, never a native checkpoint. Only an
    // explicit exact-ID/epoch exit may remove it after a failed native/get.
    if(prepared)check(!p.state.gameUser.userQuestBattleResultId&&!Object.prototype.hasOwnProperty.call(a,'nativeResponse')&&!Object.prototype.hasOwnProperty.call(a,'nativeStartedAt'));
    else check(p.state.gameUser.userQuestBattleResultId===a.id);
    var quest=nat(q.questBattleId),event=nat(q.regularEventId),deck=nat(r.deckType),turns=nat(q.limitTurn),type=a.simulate?'SIMULATE_GROUP_BATTLE_EVENT':'GROUP_BATTLE_EVENT',group='offline-group-'+event+'-'+owner;
    check(quest>0&&event>0&&turns>0&&deck>=51&&deck<=54&&q.consumeType==='GROUPBATTLE');idrow(r,prepared?'CREATED':'LOTTERY');
    check(g.formatVersion===1&&g.eventId===event&&g.userId===owner&&g.member.userId===owner&&g.member.regularEventId===event&&g.member.groupId===group);gr(a.groupRecord);
    try{request=JSON.parse(a.request);}catch(ignored){check(false);}
    check(request&&request.questBattleId===quest&&request.deckType===deck&&request.groupId===group);
    var start=a.startResponse,web=a.nativeResponse&&a.nativeResponse.webData;
    check(start&&start.resultCode==='success'&&Array.isArray(start.userQuestBattleResultList)&&start.userQuestBattleResultList.length===1&&Array.isArray(start.UserRegularEventGroupBattleResultList)&&start.UserRegularEventGroupBattleResultList.length===1);
    idrow(start.userQuestBattleResultList[0],'CREATED');gr(start.UserRegularEventGroupBattleResultList[0]);
    var records=[start.userQuestBattleResultList[0]],natives=[a.native];
    if(!prepared){
      check(web&&web.resultCode==='success'&&web.gameUser&&web.gameUser.userId===owner&&web.gameUser.userQuestBattleResultId===a.id&&Array.isArray(web.userQuestBattleResultList)&&web.userQuestBattleResultList.length===1);idrow(web.userQuestBattleResultList[0],'LOTTERY');
      records.push(web.userQuestBattleResultList[0]);natives.push(a.nativeResponse);
    }
    records.forEach(function(row){check(row.formationSheetId===r.formationSheetId&&row.questBattle&&row.questBattle.questBattleId===quest&&row.questBattle.regularEventId===event&&row.questBattle.consumeType==='GROUPBATTLE');});
    var mask=0;for(var pos=1;pos<=9;pos++)if(Object.prototype.hasOwnProperty.call(r,'userCardId'+pos)){check(typeof r['userCardId'+pos]==='string'&&r['userCardId'+pos]);mask|=1<<pos;}
    natives.forEach(function(n){
      check(n&&n.battleType===type&&n.scenario&&n.scenario.questType==='GROUPBATTLE'&&n.scenario.limitTurn===turns&&Array.isArray(n.playerList)&&n.playerList.length>0&&n.playerList.length<=5&&Array.isArray(n.waveList)&&n.waveList.length>0);
      var seen=0;n.playerList.forEach(function(player){var pos=nat(player.pos);check(pos>=1&&pos<=9&&!(seen&(1<<pos)));seen|=1<<pos;});check(seen===mask);
      n.waveList.forEach(function(w,wi){check(w&&Array.isArray(w.enemyList)&&w.enemyList.length>0);var seen=0;w.enemyList.forEach(function(e){var pos=nat(e.pos);check(pos>=1&&pos<=9&&!(seen&(1<<pos))&&e.enemyKey===a.id+'-w'+wi+'-e'+pos);seen|=1<<pos;});});
    });
    absent(p.battleReceipts);absent(g.receipts);absent(p.state.userQuestBattleResultList);absent(p.battleRecoveryAbandonments);
    if(p.groupBattleStates!==undefined){check(p.groupBattleStates&&typeof p.groupBattleStates==='object'&&!Array.isArray(p.groupBattleStates));Object.keys(p.groupBattleStates).forEach(function(key){absent(p.groupBattleStates[key].receipts);});}
    check(nat(revision)>0);
    var pending={userQuestBattleResultId:a.id,questBattleId:quest,recoveryKind:'GROUP_BATTLE_EVENT',canResumeNative:!prepared,canRestart:false,canAbandon:true,recoveryEpoch:revision,attemptCharged:!prepared&&!a.simulate};
    if(prepared)pending.preparationOnly=true;return pending;
  }
  function recoveryAbandon(saved,profileId,params,now){
    var p=saved.profile,owner=p.state.gameUser.userId,bid=params.userQuestBattleResultId,history=p.battleRecoveryAbandonments||[];
    if(!Array.isArray(history)||history.length>8||history.some(function(r){return !r||typeof r.id!=='string'||r.userId!==owner||r.status!=='ABANDONED';}))throw Error('invalid_recovery_abandon_receipts');
    if(typeof bid!=='string'||!new RegExp('^offline-heart-'+profileId+'-[1-9][0-9]*$').test(bid))throw Error('offline_recovery_state_mismatch');
    var old=history.filter(function(r){return r.id===bid;});if(old.length>1)throw Error('offline_recovery_state_mismatch');
    if(old.length){
      if(old[0].kind!=='GROUP_BATTLE_EVENT'||old[0].recoveryEpoch!==params.recoveryEpoch||(p.battleSession&&p.battleSession.id===bid)||p.state.gameUser.userQuestBattleResultId===bid)throw Error('stale_recovery_epoch');
      var settled=(p.battleReceipts||[]).concat(p.state.userQuestBattleResultList||[],p.groupBattle?p.groupBattle.receipts||[]:[]);
      Object.keys(p.groupBattleStates||{}).forEach(function(k){settled=settled.concat(p.groupBattleStates[k].receipts||[]);});
      if(settled.some(function(r){return r.id===bid||r.userQuestBattleResultId===bid;}))throw Error('offline_recovery_state_mismatch');
      return {profile:p,changed:false,body:{resultCode:'success',abandonedBattle:clone(old[0])}};
    }
    var pending=recoveryState(p,profileId,saved.revision);
    if(!pending||pending.userQuestBattleResultId!==bid)throw Error('offline_recovery_state_mismatch');
    if(params.recoveryEpoch!==pending.recoveryEpoch)throw Error('stale_recovery_epoch');
    // Only these three owners change on an explicit abandonment. Frozen data,
    // rewards and the per-event attempt records are retained without another full clone.
    function copyOwner(obj){var out=Object.create(null);Object.keys(obj).forEach(function(k){out[k]=obj[k];});return out;}
    var out=copyOwner(p);out.state=copyOwner(p.state);out.state.gameUser=copyOwner(p.state.gameUser);
    var receipt={id:bid,userId:owner,questBattleId:pending.questBattleId,kind:'GROUP_BATTLE_EVENT',status:'ABANDONED',recoveryEpoch:pending.recoveryEpoch,attemptCharged:pending.attemptCharged,abandonedAt:new Date(now).toISOString()};
    delete out.battleSession;delete out.state.gameUser.userQuestBattleResultId;
    out.battleRecoveryAbandonments=history.concat([receipt]).slice(-8);
    return {profile:out,changed:true,body:{resultCode:'success',abandonedBattle:clone(receipt)}};
  }
  function resultNumbers(params){
    function safe(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<=9007199254740991;}
    function sum(rows){if(!Array.isArray(rows)||rows.length>10000)return null;var total=0;for(var i=0;i<rows.length;i++){var n=rows[i]&&rows[i].totalDamage;if(!safe(n)||!safe(total+n))return null;total+=n;}return total;}
    var typed=0;['Fire','Water','Timber','Light','Dark','Void','Skill'].forEach(function(k){var n=params['totalDamageBy'+k];typed=typed!==null&&safe(n)&&safe(typed+n)?typed+n:null;});
    return {schema:'MagiaGroupResultNumbers/v1',turnCount:Array.isArray(params.turnList)?params.turnList.length:null,totalTurn:safe(params.totalTurn)?params.totalTurn:null,turnDamageSum:sum(params.turnList),waveDamage:sum(params.waveList),typedDamage:typed};
  }
  function result(saved,c,params,now){
    try{return checkedResult(saved,c,params,now);}catch(error){
      if(error&&/^inconsistent_group_(turn|typed)_damage$/.test(error.message)&&saved.profile.battleSession&&saved.profile.battleSession.kind==='GROUP_BATTLE_EVENT'&&saved.profile.battleSession.id===params.userQuestBattleResultId)error.groupResultNumbers=resultNumbers(params);
      throw error;
    }
  }

  function scope(c,p,params,time,path){
    var all=c.groupBattleEvents;if(!all)return c;
    var ids=Object.keys(all),selected=null,nativePath=/^\/magica\/api\/quest\/native\//.test(path),active=p.battleSession;
    if(nativePath&&active&&active.kind==='GROUP_BATTLE_EVENT')selected=String(active.quest.regularEventId);
    if(nativePath&&!selected&&params.userQuestBattleResultId){
      var states=clone(p.groupBattleStates||{});if(p.groupBattle)states[String(p.groupBattle.eventId)]=p.groupBattle;
      ids.forEach(function(id){if(states[id]&&(states[id].receipts||[]).some(function(x){return x.id===params.userQuestBattleResultId;})){
        if(selected&&selected!==id)throw Error('ambiguous_group_receipt');selected=id;
      }});
    }
    if(!selected&&c.activityOverrideScope&&c.activityOverrideScope.groupEventId)selected=String(c.activityOverrideScope.groupEventId);
    var matches=ids.filter(function(id){var e=all[id].event;return time>=e.startAt&&time<=(e.closeAt||e.endAt);});
    if(!selected){if(matches.length>1)throw Error('ambiguous_group_period');selected=matches[0]||String(c.groupBattle.event.regularEventId);}
    if(!all[selected])throw Error('unknown_group_battle_event');
    if(/^\/magica\/api\/(page\/RegularEventGroupBattleTop|regularEvent\/groupBattle\/)/.test(path)){
      if(params.regularEventId!==undefined&&String(params.regularEventId)!==selected)throw Error('group_event_period_mismatch');
      if(active&&active.kind==='GROUP_BATTLE_EVENT'&&String(active.quest.regularEventId)!==selected)throw Error('another_battle_in_progress');
    }
    var out={};Object.keys(c).forEach(function(k){out[k]=c[k];});out.groupBattle=periods.select(all[selected],p);return out;
  }
  function handlesResult(p,id){return !!(p.battleSession&&p.battleSession.kind==='GROUP_BATTLE_EVENT')||!!(p.groupBattle&&(p.groupBattle.receipts||[]).some(function(r){return r.id===id;}));}
  return {paidWallet:heartMissions.paidWallet,isPeriod:periods.accepts,register:periods.register,difficulty:periods.difficulty,scope:scope,join:join,enter:enter,project:project,readProjection:readProjection,detail:detail,bossForDamage:bossForDamage,score:score,scoreDamage:scoreDamage,start:start,get:get,result:result,handlesResult:handlesResult,recoveryState:recoveryState,recoveryAbandon:recoveryAbandon};
}));
