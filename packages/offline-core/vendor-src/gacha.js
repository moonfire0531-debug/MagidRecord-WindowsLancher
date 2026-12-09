/* SPDX-License-Identifier: GPL-3.0-only
 * Initial selectable draw: generate local ownership; never replay an account.
 * The observed-layout policy is explicitly approximate, not original odds.
 * The caller commits profile + immutable receipt atomically before replying.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'),require('./ordinary-gacha'),require('./selectable-gacha'),require('./gacha-discovery'));
  else root.MagiaOfflineGacha=factory(root.MagiaOfflineGrowth,root.MagiaOfflineOrdinaryGacha,root.MagiaOfflineSelectableGacha,root.MagiaOfflineGachaDiscovery);
}(this,function(growth,ordinary,selectable,discovery){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function check(ok,message){if(!ok)throw Error(message);}
  function integer(x){return growth.integer(x);}
  function localId(owner,revision,slot){
    // Deterministic per committed transaction. No recorded IDs or global state.
    var input=owner+'|tutorial98|'+revision+'|'+slot,hex='',i,j,h;
    for(i=0;i<4;i++){
      h=2166136261+i;
      for(j=0;j<input.length;j++){h^=input.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}
      hex+=('00000000'+h.toString(16)).slice(-8);
    }
    return hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-8'+hex.slice(17,20)+'-'+hex.slice(20);
  }
  function draw(saved,catalog,params,time,random,hydrate,contentTime){
    if(selectable.has(catalog,params.gachaScheduleId))return selectable.draw(saved,catalog,params,time,random,hydrate,contentTime,ordinary.draw);
    if(params.gachaScheduleId!==98)return ordinary.draw(saved,catalog,params,time,random,hydrate,contentTime);
    var rule=catalog.gacha;
    check(rule&&rule.policy==='uniform-observed-tutorial-layouts-v1','tutorial_gacha_not_configured');
    check(params.gachaBeanKind==='SELECTABLE_TUTORIAL'&&params.gachaScheduleId===98,'unsupported_gacha_schedule');
    check(integer(params.cardId)&&rule.schedule.selectableCharaList.some(function(c){return c.defaultCardId===params.cardId;}),'invalid_selected_character');
    var ranks=params.autoSaleRankPieceList===undefined?[]:params.autoSaleRankPieceList;
    check(Array.isArray(ranks)&&ranks.every(function(r){return /^RANK_[1-4]$/.test(r);}), 'invalid_auto_sale_ranks');
    var prior=saved.profile.tutorialGacha;
    if(prior){
      check(prior.cardId===params.cardId,'tutorial_draw_already_committed_for_other_character');
      return {changed:false,body:clone(prior.response)};
    }
    check(!saved.profile.battleSession,'battle_in_progress');
    var profile=clone(saved.profile),s=profile.state,t=catalog.tables,owner=s.gameUser.userId;
    check(s.user.tutorialId==='TU520','tutorial_gacha_not_ready');
    check((s.userQuestBattleList||[]).some(function(q){return q.questBattleId===1011022&&q.cleared;}),'tutorial_battle_not_cleared');
    check((s.userQuestAdventureList||[]).some(function(a){return a.adventureId==='101102-4';}),'tutorial_story_not_read');
    check(integer(rule.cost)&&rule.cost===25&&rule.costItemId==='PRESENTED_MONEY','invalid_tutorial_cost');
    // MONEY in the original draw contract is total stones, not free stones only.
    // Match ordinary draws: spend free stones first, then purchased stones.
    // Debits are made on the transaction copy; rejected draws never touch saves.
    var money=[],remaining=rule.cost;
    ['PRESENTED_MONEY','MONEY'].forEach(function(itemId){
      var rows=s.userItemList.filter(function(x){return x.itemId===itemId;});
      check(rows.length<=1,'duplicate_tutorial_currency');
      if(!rows.length)return;
      var row=rows[0];
      check(row.userId===owner&&integer(row.quantity)&&row.quantity>=0&&row.quantity<=2147483647,'invalid_tutorial_currency');
      var debit=Math.min(row.quantity,remaining);
      if(debit){row.quantity-=debit;remaining-=debit;money.push(row);}
    });
    check(remaining===0,'insufficient_tutorial_currency');
    check(s.userTotalForces&&integer(s.userTotalForces.totalForces),'invalid_total_forces');
    var rng=(random||Math.random)();check(typeof rng==='number'&&isFinite(rng)&&rng>=0&&rng<1,'invalid_gacha_random');
    check(Array.isArray(rule.layouts)&&rule.layouts.length>0,'missing_tutorial_layouts');
    var layout=rule.layouts[Math.floor(rng*rule.layouts.length)],items=layout.items;
    check(items.length===10&&items.filter(function(x){return x.type==='SELECTED';}).length===1,'invalid_tutorial_layout');
    var delta={userCardList:[],userCharaList:[],userPieceList:[],userSectionList:[],userQuestBattleList:[],userLive2dList:[]};
    var animations=[],seenPieces=discovery.seen(profile);
    function add(key,row,idKey){
      if(!s[key])s[key]=[];
      check(!s[key].some(function(x){return x[idKey]===row[idKey];}),'duplicate_local_'+key);
      s[key].push(row);delta[key].push(row);
    }
    function remember(key,row,idKey){if(!delta[key].some(function(x){return x[idKey]===row[idKey];}))delta[key].push(row);}
    function definition(kind,id){var d=t[kind]&&t[kind][String(id)];check(d,'missing_gacha_master_'+kind+'_'+id);return d;}
    function unlock(cid){
      var u=rule.unlocks[String(cid)];check(u,'missing_character_unlocks');
      u.sectionIds.forEach(function(id){
        var def=definition('section',id);
        if(!(s.userSectionList||[]).some(function(x){return x.sectionId===id;}))
          add('userSectionList',{userId:owner,sectionId:id,canPlay:def.genericIndex===1,cleared:false,createdAt:time},'sectionId');
      });
      u.questBattleIds.forEach(function(id){
        definition('questBattle',id);
        if(!(s.userQuestBattleList||[]).some(function(x){return x.questBattleId===id;}))
          add('userQuestBattleList',{userId:owner,questBattleId:id,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR',rewardDone:false,clearCount:0,maxDamage:0,createdAt:time},'questBattleId');
      });
      u.defaultLive2dIds.forEach(function(id){
        definition('live2d',cid+':'+id);
        if(!(s.userLive2dList||[]).some(function(x){return x.charaId===cid&&x.live2dId===id;})){
          var row={userId:owner,charaId:cid,live2dId:id};
          if(!s.userLive2dList)s.userLive2dList=[];s.userLive2dList.push(row);delta.userLive2dList.push(row);
        }
      });
    }
    items.forEach(function(item,slot){
      var id=item.type==='SELECTED'?params.cardId:item.id;
      if(item.type==='SELECTED'||item.type==='CARD'){
        var card=definition('card',id),cid=card.charaNo,chara=definition('chara',cid),u=rule.unlocks[String(cid)];
        check(u,'missing_character_unlocks');
        var owned=(s.userCharaList||[]).filter(function(x){return x.charaId===cid;});check(owned.length<=1,'duplicate_owned_character');
        var entry={type:'CARD',rarity:card.rank,maxRarity:u.maxRarity,cardId:id,charaId:cid,attributeId:card.attributeId,
          direction:card.rank==='RANK_4'?4:3,displayName:chara.name,isNew:owned.length===0};
        if(owned.length){
          check(integer(owned[0].lbItemNum)&&owned[0].lbItemNum>=0,'invalid_destiny_gems');
          owned[0].lbItemNum++;entry.itemId='LIMIT_BREAK_CHARA';remember('userCharaList',owned[0],'charaId');
        }else{
          var stats=growth.stats(card,1),uid=localId(owner,saved.revision,slot);
          var row={id:uid,userId:owner,cardId:id,displayCardId:id,revision:0,attack:stats.attack,defense:stats.defense,hp:stats.hp,
            level:1,experience:0,magiaLevel:1,enabled:true,createdAt:time};
          for(var i=1;i<=6;i++)row['customized'+i]=false;
          add('userCardList',row,'id');s.userTotalForces.totalForces+=stats.attack+stats.defense+stats.hp;
          add('userCharaList',{userId:owner,charaId:cid,bondsTotalPt:0,userCardId:uid,lbItemNum:0,visualizable:true,
            commandVisualType:'CHARA',commandVisualId:card.miniCharaNo,live2dId:'00',createdAt:time,
            addendAttack:0,addendDefense:0,addendHp:0,addendAccelBonus:0,addendBlastBonus:0,addendChargeBonus:0,emotionSkillList:[]},'charaId');
          unlock(cid);
        }
        animations.push(entry);
      }else{
        check(item.type==='PIECE','unsupported_tutorial_reward');
        var piece=definition('piece',id);
        ['attack','defense','hp'].forEach(function(k){check(integer(piece[k])&&piece[k]>=0,'invalid_piece_stat');});
        var p={id:localId(owner,saved.revision,slot),userId:owner,pieceId:id,level:1,experience:0,lbCount:0,
          attack:piece.attack,defense:piece.defense,hp:piece.hp,protect:false,archive:0,createdAt:time};
        add('userPieceList',p,'id');
        animations.push({type:'PIECE',rarity:piece.rank,pieceId:id,direction:1,displayName:piece.pieceName,isNew:!seenPieces[id]});
        seenPieces[id]=true;
      }
    });
    check(integer(s.userTotalForces.totalForces),'total_forces_overflow');
    s.user.tutorialId='TU550';
    var group={userId:owner,gachaGroupId:10,count:0,paid:0,totalCount:1,dailyCount:1,weeklyCount:1,monthlyCount:1,
      cardId:params.cardId,recentGachaAt:time,currentScheduleId:98,resetCount:0,createdAt:time};
    check(!(s.userGachaGroupList||[]).some(function(x){return x.gachaGroupId===10;}),'existing_tutorial_gacha_group');
    s.userGachaGroupList=(s.userGachaGroupList||[]).concat([group]);
    var kind=rule.schedule.gachaKindList[0],response={resultCode:'success',user:clone(s.user),userTotalForces:clone(s.userTotalForces),
      userItemList:hydrate('userItemList',money),gachaAnimation:{live2dDetail:kind.live2dDetail,messageId:kind.messageId,message:kind.message,
        direction1:2,direction2:2,direction2AttributeId:definition('card',params.cardId).attributeId,direction3:1,
        gachaResultList:animations,userGachaGroup:clone(group),autoSalePieceIdList:[]}};
    Object.keys(delta).forEach(function(key){response[key]=hydrate(key,delta[key]);});
    profile.tutorialGacha={cardId:params.cardId,createdAt:time,policy:rule.policy,layoutSourceRow:layout.sourceRow,
      history:{id:localId(owner,'history:'+time,-1),userId:owner,gachaScheduleId:98,gachaSchedule:clone(rule.schedule),
        gachaBeanKind:'SELECTABLE_TUTORIAL',bonusTimeFlg:false,createdAt:time},
      ignoredAutoSaleRanks:clone(ranks),response:clone(response)};
    return {changed:true,profile:profile,body:clone(response)};
  }
  function schedule(profile,catalog,now,contentTime){
    check(catalog.gacha,'tutorial_gacha_not_configured');
    var out=clone(catalog.gacha.schedule);out.enable=!profile.tutorialGacha;
    var pools=ordinary.schedules(profile,catalog,new Date(now===undefined?Date.now():now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),contentTime);
    if(contentTime)pools=pools.concat(selectable.schedules(profile,catalog,contentTime));
    // Older original schedules carry the availability dates but omit their
    // display aliases. GachaTopView2 formats viewEndAt directly. Reuse only the
    // recorded dates, preserving any explicit display window and availability.
    pools.forEach(function(s){
      // Availability aliases support confirmation text, not permission to add
      // a date label on an older baked banner. Retain original display provenance.
      s.offlineRecordedViewEndAt=typeof s.viewEndAt==='string'&&!!s.viewEndAt;
      if(!s.viewStartAt&&s.startAt)s.viewStartAt=s.startAt;
      if(!s.viewEndAt&&s.endAt)s.viewEndAt=s.endAt;
    });
    // An empty historical list must not resurrect the completed tutorial draw.
    return /^TU(997|999)$/.test(profile.state.user.tutorialId)?pools:[out].concat(pools);
  }
  function receipt(profile,catalog){
    var saved=profile.tutorialGacha;if(!saved)return null;
    check(saved.response&&saved.response.gachaAnimation,'invalid_local_gacha_receipt');
    var owner=profile.state.gameUser.userId,h=saved.history;
    // M22-M47 receipts predate history metadata. Project a stable local ID
    // without rewriting the save or replaying another player's archive rows.
    if(!h){
      check(catalog.gacha&&catalog.gacha.schedule,'missing_local_gacha_schedule');
      h={id:localId(owner,'history:'+saved.createdAt,-1),userId:owner,gachaScheduleId:98,
        gachaSchedule:catalog.gacha.schedule,gachaBeanKind:'SELECTABLE_TUTORIAL',bonusTimeFlg:false,createdAt:saved.createdAt};
    }
    check(h.userId===owner&&h.createdAt===saved.createdAt&&h.gachaScheduleId===98,'invalid_local_gacha_receipt');
    return {history:h,animation:saved.response.gachaAnimation};
  }
  function history(profile,catalog,params,now,mergeSupport){
    var n=params.page===undefined?1:params.page;
    if(typeof n==='string'){check(/^[1-9][0-9]*$/.test(n),'invalid_gacha_history_page');n=Number(n);}
    check(integer(n)&&n>0&&n<=9007199254740991,'invalid_gacha_history_page');
    var r=receipt(profile,catalog),rows=[];
    if(r){
      var stamp=r.history.createdAt;
      check(typeof stamp==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp),'invalid_local_gacha_timestamp');
      var date=new Date(stamp.replace(/\//g,'-').replace(' ','T')+'Z'),time=date.getTime();
      check(isFinite(time)&&date.toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')===stamp,'invalid_local_gacha_timestamp');
      check(typeof now==='number'&&isFinite(now),'invalid_gacha_history_clock');
      // Original history UI promises the last ten days. Keep the receipt on
      // disk even when it ages out; moving the local clock back loses no data.
      if(now-time<10*86400000)rows.push(r.history);
    }
    // Sort references, not detached UI models. Old animations stay in the ledger.
    // Retain the ten-day rule (including future rows on a rewound clock).
    function visit(raw){
      var ms=new Date(raw.createdAt.replace(/\//g,'-').replace(' ','T')+'Z').getTime();
      if(now-ms<10*86400000)rows.push(raw);
    }
    function project(raw){
      if(r&&raw===r.history)return clone(raw);
      return {id:raw.id,userId:profile.state.gameUser.userId,gachaScheduleId:raw.scheduleId,
        gachaSchedule:clone(raw.schedule),gachaBeanKind:raw.beanKind,bonusTimeFlg:false,createdAt:raw.createdAt};
    }
    ((profile.ordinaryGacha||{}).receipts||[]).forEach(function(raw){if(raw.historyDetailsCleared!==true)visit(raw);});
    if(mergeSupport){
      if(typeof mergeSupport.visitReceipts==='function')mergeSupport.visitReceipts(profile,visit);
      else return mergeSupport(profile,rows.map(project),params,now); // existing extension contract
    }
    rows.sort(function(a,b){return a.createdAt>b.createdAt?-1:a.createdAt<b.createdAt?1:a.id<b.id?-1:a.id>b.id?1:0;});
    return {gachaHistoryCount:rows.length,gachaHistoryList:rows.slice((n-1)*50,n*50).map(project)};
  }
  function result(profile,catalog,id){
    var r=receipt(profile,catalog);
    return r&&r.history.id===id?{resultCode:'success',gachaAnimation:clone(r.animation)}:ordinary.result(profile,id,catalog);
  }
  // Native JP probability rows bind outfit text to card AND character identity, not to a shared name.
  // Only copy attested missing fields in a returned, reconstructed probability response; never edit the draw table.
  var observedOutfitLabels={
    11014:[1101,"環 いろは","水着ver."],
    11024:[1102,"やちよ・みふゆ","始まりver."],
    11064:[1106,"梓 みふゆ","おとぎ話ver."],
    11074:[1107,"灯花・ねむ","聖夜ver."],
    11094:[1109,"レナちゃん","アイドルver."],
    11104:[1110,"十咎 ももこ","シスターver."],
    11124:[1112,"かりん・アリナ","ハロウィンver."],
    11134:[1113,"竜城 明日香","新春龍神ver."],
    11164:[1116,"和泉 十七夜","ヴァンパイアver."],
    11174:[1117,"八雲 みたま","晴着ver."],
    11184:[1118,"天音姉妹","水着ver."],
    11204:[1120,"佐鳥 かごめ","百鬼夜行ver."],
    11214:[1121,"結菜・樹里","ヴァンパイアver."],
    11254:[1125,"時女 静香","初日の出ver."],
    11334:[1133,"氷室 ラビ","キモチver."],
    11374:[1137,"那由他・みかげ","クリスマスver."],
    11394:[1139,"佐和 月出里","バレンタインver."],
    11434:[1143,"黒江","水着ver."],
    12024:[1202,"七海 やちよ","七夕ver."],
    12034:[1203,"鶴乃・フェリシア","宅配ver."],
    12094:[1209,"レナ・かえで","水着ver."],
    12104:[1210,"ももこ・みたま","人魚ver."],
    12164:[1216,"和泉 十七夜","常闇ver."],
    12174:[1217,"八雲 みたま","常闇ver."],
    13024:[1302,"七海 やちよ","アニメver."],
    13034:[1303,"ウワサの鶴乃","アニメver."],
    13094:[1309,"水波 レナ","アニメver."],
    14014:[1401,"いろは・うい","巫女ver."],
    14024:[1402,"七海 やちよ","おとぎ話ver."],
    15014:[1501,"環 いろは","アニメver."],
    21004:[2100,"鹿目 まどか","晴着ver."],
    21054:[2105,"鹿目 まどか","scene0 ver."],
    21064:[2106,"鹿目 まどか","水着ver."],
    22034:[2203,"暁美 ほむら","晴着ver."],
    23004:[2300,"暁美 ほむら","水着ver."],
    23014:[2301,"暁美 ほむら","scene0 ver."],
    24004:[2400,"美樹 さやか","晴着ver."],
    24014:[2401,"美樹 さやか","波乗りver."],
    24024:[2402,"美樹 さやか","scene0 ver."],
    25014:[2501,"巴 マミ","水着ver."],
    25024:[2502,"ホーリーマミ","アニメver."],
    25034:[2503,"巴 マミ","scene0 ver."],
    26004:[2600,"佐倉 杏子","水着ver."],
    26014:[2601,"佐倉 杏子","scene0 ver."],
    26024:[2602,"佐倉 杏子","ドッペルver."],
    27004:[2700,"百江 なぎさ","バレンタインver."],
    27014:[2701,"百江 なぎさ","水着ver."],
    35014:[3501,"梨花・れん","クリスマスver."],
    35024:[3502,"万年桜のウワサ","水着ver."],
    35044:[3504,"まさら・こころ","花嫁ver."],
    40044:[4004,"美国 織莉子","ver.Final"],
    40284:[4028,"タルト","ver.Final"],
    41214:[4121,"イザボー","魔女ver."]
  };
  function addObservedOutfit(r){
    if(!r||r.type!=='CARD'||Object.prototype.hasOwnProperty.call(r,'subDisplayName'))return;
    var t=observedOutfitLabels[r.cardId];
    if(t&&r.charaId===t[0]&&r.displayName===t[1])r.subDisplayName=t[2];
  }
  function probability(catalog,id,profile){
    var choice=selectable&&selectable.has(catalog,id);
    var out=choice?selectable.probability(catalog,id,profile):ordinary.probability(catalog,id);
    var p=(choice?catalog.selectableGacha:catalog.ordinaryGacha).pools[id];
    if(choice?p.policy==='configured-selected-card-weights-v1':(p.localReconstruction||p.approximation||p.localBalance||p.rosterCompletion)){
      (out.gachaDrawList||[]).forEach(addObservedOutfit);
      (out.gachaProbabilityList||[]).forEach(function(t){(t.cardProbabilityList||[]).forEach(function(row){addObservedOutfit(row.gachaResult);});});
    }
    return out;
  }
  function projectGroups(profile,catalog){
    var rows=ordinary.projectGroups(profile,catalog),p=catalog.selectableGacha&&catalog.selectableGacha.pools&&catalog.selectableGacha.pools[756];
    var retired=p&&p.ruleEvidence&&p.ruleEvidence.retiredPriorSelectionCardIds;
    if(Array.isArray(retired))rows.forEach(function(g){
      // Correct the on-screen choice, never the player's owned cards, receipt or pity count.
      if(g.gachaGroupId===p.schedule.gachaGroupId&&g.currentScheduleId===756&&retired.indexOf(g.cardId)>=0)delete g.cardId;
    });
    return rows;
  }
  return {annHome:selectable.annHome,projectGroups:projectGroups,draw:draw,schedule:schedule,history:history,result:result,probability:probability,select:selectable&&selectable.select,projectKinds:selectable.projectKinds};
}));
