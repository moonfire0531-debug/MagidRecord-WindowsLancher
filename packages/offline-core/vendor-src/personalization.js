/* SPDX-License-Identifier: GPL-3.0-only. Original home/profile actions, owned local state only. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();else root.MagiaOfflinePersonalization=factory();
}(this,function(){
 'use strict';
 function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
 function check(v,e){if(!v)throw Error(e);}
 function own(rows,key,value,uid){var found=rows.filter(function(r){return r[key]===value;});check(found.length===1&&found[0].userId===uid,'unowned_profile_selection');return found[0];}
 function master(c,k,id){var d=c.tables[k]&&c.tables[k][String(id)];check(d,'missing_profile_master_'+k);return d;}
 // Original TopPage row5 title masters define these four progression families:
 // 22 MAIN chapter clears, 210 character level80, 210 character story3,
 // and 208 Doppel unlocks. Other activity/ranking titles require their own
 // reward evidence. Rank alone never grants titles. The independent full-unlock
 // preset separately owns every existing title, as it owns home backgrounds.
 function missingTitles(profile,c,now){
  if(!c.tables.title)return [];
  var s=profile.state,uid=s.gameUser.userId,rows=s.userTitleList||[],owned={},earned={},added=[];
  // Historical unknown/foreign/duplicate rows are preserved, not repaired or
  // allowed to block an unrelated gameplay save. Occupied IDs are not granted
  // a second time; selection validates the requested target separately.
  if(!Array.isArray(rows))return [];
  rows.forEach(function(r){if(r&&typeof r.titleId==='number')owned[r.titleId]=true;});
  function earn(id){if(c.tables.title[String(id)]&&!owned[id])earned[id]=true;}
  var access=s.fullUnlockAccess,policy=c.fullUnlockPolicy;
  if(profile.kind==='full-unlock'&&access&&policy&&access.policy==='independent-full-unlock-v1'&&
     policy.policy===access.policy&&access.userId===uid)
   Object.keys(c.tables.title).forEach(function(id){if(Number(id)>0&&Number(id)%1===0)earn(Number(id));});
  (s.userChapterList||[]).forEach(function(r){
   var m=c.tables.chapter&&c.tables.chapter[String(r.chapterId)];
   if(r.userId===uid&&r.cleared===true&&m&&m.questType==='MAIN'&&m.chapterType==='NORMAL'&&
      (m.partNo===1||m.partNo===2)&&m.chapterNo>=1&&m.chapterNo<=(m.partNo===1?10:12))
    earn(1000000+m.partNo*10+m.chapterNo);
  });
  (s.userCardList||[]).forEach(function(r){
   var m=c.tables.card&&c.tables.card[String(r.cardId)];
   // Disabled evolution predecessors still prove an already reached level.
   if(r.userId===uid&&typeof r.level==='number'&&r.level%1===0&&r.level>=80&&m&&c.tables.chara&&c.tables.chara[String(m.charaNo)])
    earn(2000000+m.charaNo*100+1);
  });
  (s.userSectionList||[]).forEach(function(r){
   var m=c.tables.section&&c.tables.section[String(r.sectionId)];
   if(r.userId===uid&&r.cleared===true&&m&&m.questType==='CHARA'&&m.genericIndex===3)
    earn(2000000+m.genericId*100+2);
  });
  (s.userDoppelList||[]).forEach(function(r){
   if(r.userId===uid&&typeof r.doppelId==='number'&&r.doppelId%100===0&&c.tables.doppel&&c.tables.doppel[String(r.doppelId)]&&
      c.tables.chara&&c.tables.chara[String(r.doppelId/100)])earn(2000000+r.doppelId+3);
  });
  // Original EXTERMINATION completeRewardCodes and all-difficulty clears are
  // durable earning evidence, even after that event leaves the current period.
  // Restore titles only; never replay tickets, currency or completion rewards.
  if(c.extermination&&c.extermination.policy==='indexed-extermination-original-v1')
   (c.extermination.events||[]).forEach(function(e){
    var rule=e.regularEventExtermination,ds=rule&&rule.difficultyList;
    if(e.regularEventType!=='EXTERMINATION'||!Array.isArray(ds)||!ds.length)return;
    if(!ds.every(function(d){
     var m=c.tables.section&&c.tables.section[String(d.sectionId)],found=(s.userSectionList||[]).filter(function(r){return r.sectionId===d.sectionId;});
     return m&&m.questType==='EXTERMINATION'&&found.length===1&&found[0].userId===uid&&found[0].cleared===true;
    }))return;
    (rule.completeRewardCodes||'').split(',').forEach(function(code){var title=/^TITLE_(\d+)$/.exec(code);if(title)earn(Number(title[1]));});
   });
  // Original Scene0 despair-class section 104260 and per-boss title masters
  // bind these ten permanent titles to an actual owned quest win. Entry access,
  // section-only clears, lower difficulties and local ranking never prove it.
  var despairRules=[[8000001,10426001,"委員長の魔女"],[8000002,10426002,"薔薇園の魔女"],[8000003,10426003,"犬の魔女"],[8000004,10426004,"銀の魔女"],[8000005,10426005,"お菓子の魔女"],[8000006,10426006,"影の魔女"],[8000007,10426007,"ハコの魔女"],[8000008,10426008,"落書きの魔女"],[8000009,10426009,"芸術家の魔女"],[8000010,10426010,"鳥かごの魔女"]];
  var hyakkaIds=[5218501,5218502,5218503],specialId=5199984;
  // Original event-specific title descriptions and all-three-clear notices
  // map to these already playable offline Hyakka sections. These historical
  // quest IDs are local adaptations, not captured original quest masters.
  // Ambiguous reruns remain excluded; the special-edition rule is separate below.
  var localHyakkaRules=[
   [5108001,1108,510898,"百禍チャレンジクリア【全神祭で遊ぼう！】",[5108981,5108982,5108983]],
   [5120001,1120,512098,"百禍チャレンジクリア【Christmas String】",[5120981,5120982,5120983]],
   [5125001,1125,512598,"百禍チャレンジクリア【Bittersweet AI Memory】",[5125981,5125982,5125983]],
   [5134001,1134,513498,"百禍チャレンジクリア【仮面生徒会の逆襲】",[5134981,5134982,5134983]],
   [5137001,1137,513798,"百禍チャレンジクリア【梶の葉伝説物語】",[5137981,5137982,5137983]],
   [5141001,1141,514198,"百禍チャレンジクリア【お願い結菜さん】",[5141981,5141982,5141983]],
   [5144001,1144,514498,"百禍チャレンジクリア【Only Dreamers】",[5144981,5144982,5144983]],
   [5147001,1147,514798,"百禍チャレンジクリア【The Cuddly Despairs】",[5147981,5147982,5147983]],
   [5180001,1180,518098,"百禍チャレンジクリア【幻の物語】",[5180981,5180982,5180983]],
   [5184001,1184,518498,"百禍チャレンジクリア【バレンタインメッセージ】",[5184981,5184982,5184983]],
   [5195001,1195,519598,"百禍チャレンジクリア【ポップフェス】",[5195981,5195982,5195983]],
   [5201001,1201,520198,"百禍チャレンジクリア【Agent Magica】",[5201981,5201982,5201983]],
   [5208001,1208,520898,"百禍チャレンジクリア【彼方より、あなたへ】",[5208981,5208982,5208983]],
   [5212001,1212,521298,"百禍チャレンジクリア【神浜大運動会】",[5212981,5212982,5212983]],
   [5215001,1215,521598,"百禍チャレンジクリア【Last Bird's Hope】",[5215981,5215982,5215983]],
   [5121001,1121,512198,"百禍チャレンジクリア【けふをこえるゆめ】",[5121981,5121982,5121983]],
   [5130001,1130,513098,"百禍チャレンジクリア【神浜アルマゲドン】",[5130981,5130982,5130983]],
   [5142001,1142,514298,"百禍チャレンジクリア【時を越えた大宴会】",[5142981,5142982,5142983]],
   [5150001,1150,515098,"百禍チャレンジクリア【遊狩ミユリの現在修行中！】",[5150981,5150982,5150983]],
   [5176001,1176,517698,"百禍チャレンジクリア【闇色ハロウィン】",[5176981,5176982,5176983]],
   [5200001,1200,520098,"百禍チャレンジクリア【「普通」でありたい伊並満】",[5200981,5200982,5200983]],
   [5205001,1205,520598,"百禍チャレンジクリア【オモイデ・ドロップス】",[5205981,5205982,5205983]],
   [5206001,1206,520698,"百禍チャレンジクリア【明けまして竜突猛進！】",[5206981,5206982,5206983]],
   [5153001,1153,515398,"百禍チャレンジクリア【雪解けのベファーナ】",[5153981,5153982,5153983]],
   [5154001,1154,515498,"百禍チャレンジクリア【時女拾遺物語】",[5154981,5154982,5154983]],
   [5157001,1157,515798,"百禍チャレンジクリア【Homecoming】",[5157981,5157982,5157983]],
   [5167001,1167,516798,"百禍チャレンジクリア【恋は△ 愛は●】",[5167981,5167982,5167983]],
   [5178001,1178,517898,"百禍チャレンジクリア【アルちゃん注意報！】",[5178981,5178982,5178983]],
   [5183001,1183,518398,"百禍チャレンジクリア【神浜の戦神子編】",[5183981,5183982,5183983]],
   [5186001,1186,518698,"百禍チャレンジクリア【アレクサンドリアの蜃気楼編】",[5186981,5186982,5186983]],
   [5190001,1190,519098,"百禍チャレンジクリア【ヴィークのワルキューレ編】",[5190981,5190982,5190983]],
   [5191001,1191,519198,"百禍チャレンジクリア【チベットのラクシャーシー編】",[5191981,5191982,5191983]],
   [5194001,1194,519498,"百禍チャレンジクリア【邪馬台国の跡目編】",[5194981,5194982,5194983]],
   [5196001,1196,519698,"百禍チャレンジクリア【パクス・ロマーナの恋人編】",[5196981,5196982,5196983]],
   [5197001,1197,519798,"百禍チャレンジクリア【かごめの百怪波瀾】",[5197981,5197982,5197983]],
   [5213001,1213,521398,"百禍チャレンジクリア【百江なぎさは願いを叶えた】",[5213981,5213982,5213983]],
   [5216001,1216,521698,"百禍チャレンジクリア【波打ち際のリボン】",[5216981,5216982,5216983]]
  ];
  // Original 1117 and 1127 Hyakka I-III. Permanent titles depend on winning
  // all three, not on their star counts or on receiving the separate rewards.
  // Older imported wins may omit hydrated masters; the original IDs are fixed.
  var rerunTitles=[
   [1117,511750,5117001,'百禍チャレンジクリア【聖夜に刻む１ページ】'],
   [1127,512750,5127001,'百禍チャレンジクリア【ウワサアクアリウムへようこそ】']
  ], needed={}, wins={};

  // Index only title-bearing battle IDs, once per call. Match numeric ID
  // before checking ownership/clear: even a foreign or losing duplicate
  // invalidates the proof. null = unseen, false = ambiguous (also on 3+).
  var battles;
  function uniqueBattle(id){
   if(!battles){
    battles=Object.create(null);
    var need=function(k){battles[k]=null;};
    despairRules.forEach(function(r){need(r[1]);});
    hyakkaIds.forEach(need);
    localHyakkaRules.forEach(function(r){r[4].forEach(need);});
    rerunTitles.forEach(function(r){for(var n=1;n<=3;n++)need(r[1]*10+n);});
    need(specialId);
    var progress=s.userQuestBattleList;
    if(Array.isArray(progress))progress.forEach(function(row){
     var k=row&&row.questBattleId;
     if(typeof k==='number'&&battles[k]!==undefined)
      battles[k]=battles[k]===null?row:false;
    });
   }
   return battles[id];
  }
  function wonOnce(id){
   var row=uniqueBattle(id);
   return !!row&&row.userId===uid&&row.cleared===true;
  }
  var despair=c.tables.section&&c.tables.section['104260'];
  if(despair&&despair.sectionId===104260&&despair.questType==='MAIN'&&
     despair.genericId===42&&despair.genericIndex===60&&despair.difficulty===100&&
     despair.viewParameterMap&&despair.viewParameterMap.SCENE0_CHALLENGEBATTLE_NUM==='3'){
   despairRules.forEach(function(rule){
    var q=c.tables.questBattle&&c.tables.questBattle[String(rule[1])];
    if(!q||q.questBattleId!==rule[1]||q.sectionId!==104260||q.difficulty!==100||
       !q.parameterMap||q.parameterMap.BOSS_NAME!==rule[2])return;
    if(wonOnce(rule[1]))earn(rule[0]);
   });
  }
  // Original event1218 notice4389 requires all three Hyakka challenges.
  // Original result row22540 grants title5218001 after quest5218503; it is
  // not the identically named 2023 title5197001. Restore only this title,
  // from the three owned permanent clear rows, never replay other rewards.
  var hyakka=c.dailyTowerEvents&&c.dailyTowerEvents['1218'],
      hyakkaSection=c.tables.section&&c.tables.section['521850'];
  if(hyakka&&hyakka.event&&hyakka.event.eventId===1218&&hyakka.event.eventType==='DAILYTOWER'&&
     hyakka.event.parameterMap&&hyakka.event.parameterMap.ENDLESSCHALLENGESECTIONID==='521850'&&
     hyakkaSection&&hyakkaSection.sectionId===521850&&hyakkaSection.eventId===1218&&
     hyakkaSection.questType==='DAILYTOWER'&&hyakkaSection.parameter==='DAILYTOWERTYPE=ENDLESSCHALLENGE'){
   if(hyakkaIds.every(function(id,index){
    var q=c.tables.questBattle&&c.tables.questBattle[String(id)];
    if(!q||q.questBattleId!==id||q.eventId!==1218||q.sectionId!==521850||
       q.questBattleType!=='ENDLESS'||q.sectionIndex!==index+1)return false;
    return wonOnce(id);
   }))earn(5218001);
  }
  rerunTitles.forEach(function(r){
   var tm=c.tables.title[String(r[2])];
   if(!owned[r[2]]&&!earned[r[2]]&&tm&&tm.id===r[2]&&tm.description===r[3])
    for(var n=1;n<=3;n++)needed[r[1]*10+n]=r;
  });
  Object.keys(needed).forEach(function(key){
   var id=Number(key),r=needed[key],x=uniqueBattle(id);if(!x)return;
   // Duplicates, another player's row, and conflicting retained master data
   // do not prove a victory. Do not modify these rows to award a title.
   var rank=id-r[1]*10,b=x.questBattle;
   var matches=x.userId===uid&&x.cleared===true&&
    (x.clearCount==null||typeof x.clearCount==='number'&&x.clearCount>0&&x.clearCount%1===0)&&
    (x.eventId==null||x.eventId===r[0])&&(x.sectionId==null||x.sectionId===r[1])&&
    (x.sectionIndex==null||x.sectionIndex===rank)&&
    (b==null||typeof b==='object'&&b.questBattleId===id&&b.eventId===r[0]&&b.sectionId===r[1]&&
     b.sectionIndex===rank&&b.questBattleType==='ENDLESS'&&(b.userId==null||b.userId===uid));
   wins[id]=matches;
  });
  rerunTitles.forEach(function(r){
   if(wins[r[1]*10+1]&&wins[r[1]*10+2]&&wins[r[1]*10+3])earn(r[2]);
  });
  localHyakkaRules.forEach(function(rule){
   var title=c.tables.title[String(rule[0])],event=c.dailyTowerEvents&&c.dailyTowerEvents[String(rule[1])],
       section=c.tables.section&&c.tables.section[String(rule[2])];
   if(!title||title.id!==rule[0]||title.description!==rule[3]||!event||!event.event||
      event.event.eventId!==rule[1]||event.event.eventType!=='DAILYTOWER'||
      !event.event.parameterMap||event.event.parameterMap.ENDLESSCHALLENGESECTIONID!==String(rule[2])||
      !Array.isArray(event.sectionIds)||event.sectionIds.indexOf(rule[2])<0||!event.quests||
      !section||section.sectionId!==rule[2]||section.eventId!==rule[1]||
      section.questType!=='DAILYTOWER'||section.parameter!=='DAILYTOWERTYPE=ENDLESSCHALLENGE')return;
   // Bind the whole registered section, not merely a terminal clear or a
   // subset left behind by a changed event definition.
   var sectionQuests=Object.keys(event.quests).filter(function(id){
    var q=c.tables.questBattle&&c.tables.questBattle[id];return q&&q.sectionId===rule[2];
   });
   if(sectionQuests.length!==rule[4].length||!rule[4].every(function(id,index){
    var q=c.tables.questBattle&&c.tables.questBattle[String(id)];
    if(!Object.prototype.hasOwnProperty.call(event.quests,String(id))||!q||q.questBattleId!==id||
       q.eventId!==rule[1]||q.sectionId!==rule[2]||q.questBattleType!=='ENDLESS'||q.sectionIndex!==index+1)return false;
    return wonOnce(id);
   }))return;
   earn(rule[0]);
  });
  // Original notice3905 separately awards the special Paradise Shift title
  // for its special challenge. Existing local section519998 has I-III plus
  // that fourth stage; these quest IDs are local adaptations. The ordinary
  // title's exact reward threshold remains separate, never inferred here.
  var specialEvent=c.dailyTowerEvents&&c.dailyTowerEvents['1199'],
      specialSection=c.tables.section&&c.tables.section['519998'],
      specialTitle=c.tables.title['5199002'];
  if(specialTitle&&specialTitle.id===5199002&&
     specialTitle.description==='百禍チャレンジ特別編クリア【パラダイスシフト】'&&
     specialEvent&&specialEvent.event&&specialEvent.event.eventId===1199&&
     specialEvent.event.eventType==='DAILYTOWER'&&specialEvent.event.parameterMap&&
     specialEvent.event.parameterMap.ENDLESSCHALLENGESECTIONID==='519998'&&
     Array.isArray(specialEvent.sectionIds)&&specialEvent.sectionIds.indexOf(519998)>=0&&specialEvent.quests&&
     specialSection&&specialSection.sectionId===519998&&specialSection.eventId===1199&&
     specialSection.questType==='DAILYTOWER'&&specialSection.parameter==='DAILYTOWERTYPE=ENDLESSCHALLENGE'){
   var specialQuests=Object.keys(specialEvent.quests).filter(function(id){
    var q=c.tables.questBattle&&c.tables.questBattle[id];return q&&q.sectionId===519998;
   });
   if(specialQuests.length===4&&[5199981,5199982,5199983,5199984].every(function(id,index){
    var q=c.tables.questBattle&&c.tables.questBattle[String(id)];
    return Object.prototype.hasOwnProperty.call(specialEvent.quests,String(id))&&q&&q.questBattleId===id&&
     q.eventId===1199&&q.sectionId===519998&&q.questBattleType==='ENDLESS'&&q.sectionIndex===index+1;
   })){
    if(wonOnce(specialId))earn(5199002);
   }
  }
  var stamp=new Date(now===undefined?Date.now():now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
  Object.keys(earned).sort(function(a,b){return Number(a)-Number(b);}).forEach(function(id){added.push({userId:uid,titleId:Number(id),createdAt:stamp});});
  return added;
 }
 function restoreTitles(profile,c,now){
  var added=missingTitles(profile,c,now);
  if(added.length)profile.state.userTitleList=(profile.state.userTitleList||[]).concat(added);
  return added;
 }
 function titleRows(state,c){
  var rows=Array.isArray(state.userTitleList)?state.userTitleList:[],counts={};
  rows.forEach(function(r){if(r&&typeof r.titleId==='number')counts[r.titleId]=(counts[r.titleId]||0)+1;});
  return rows.filter(function(r){return r&&r.userId===state.gameUser.userId&&typeof r.titleId==='number'&&
   r.titleId>0&&r.titleId%1===0&&counts[r.titleId]===1&&c.tables.title&&c.tables.title[String(r.titleId)];});
 }
 function selfProfile(profile,c,hydrate){
  var s=profile.state,g=hydrate('gameUser',s.gameUser,c),uid=g.userId;
  var cards=hydrate('userCardList',s.userCardList.filter(function(r){return r.enabled===true;}),c);
  var leader=own(cards,'id',g.leaderId,uid),ch=master(c,'chara',leader.card.charaNo);
  var deck=own(s.userDeckList,'deckType',20,uid);
  for(var i=1;i<=6;i++)if(deck['userCardId'+i])own(cards,'id',deck['userCardId'+i],uid);
  // MyProfilePopup uses the same original friend/user contract for oneself.
  // Return this local profile only; no archived/remote accounts or fake ranks.
  var out={userId:uid,userName:s.user.loginName,userRank:g.level,
   gameUser:g,leaderUserCard:leader,userDeck:hydrate('userDeckList',[deck],c)[0],
   userCardList:cards,userCharaList:hydrate('userCharaList',s.userCharaList,c),
   userPieceList:hydrate('userPieceList',s.userPieceList,c),userDoppelList:clone(s.userDoppelList||[]),
   userStatusList:clone(s.userStatusList),followCount:(s.userFollowList||[]).length,followerCount:0,
   follow:false,follower:false,blocked:false,comment:g.comment||'',inviteCode:g.inviteCode,
   cardId:leader.cardId,displayCardId:leader.displayCardId,cardRank:leader.card.rank,
   attributeId:leader.card.attributeId,charaName:ch.name,level:leader.level,revision:leader.revision||0,
   visibleRankingClassType:!!g.visibleRankingClassType};
  if(g.displayTitle)out.displayTitle=clone(g.displayTitle);
  if(s.userArenaBattle)out.userArenaBattle=clone(s.userArenaBattle);
  return out;
 }
 function apply(saved,c,action,params,hydrate,now){
  check(!saved.profile.battleSession,'battle_in_progress');
  var fields={changeName:['name'],changeLeader:['userCardId'],editComment:['comment'],setBackground:['itemId'],setDisplayTitle:['titleId'],setVisibleRankingClassType:['visibleRankingClassType','emblemSettingClassType'],live2d:['charaId','live2dId'],visualize:['charaId','commandVisualType','commandVisualId','displayCardId']},allowed=fields[action];
  check(allowed,'unknown_profile_action');check(Object.keys(params).every(function(k){return allowed.indexOf(k)>=0||k==='timeStamp';}),'unexpected_profile_parameter');
  var visibilityOnly=action==='setVisibleRankingClassType'&&typeof params.visibleRankingClassType==='boolean'&&
   !Object.prototype.hasOwnProperty.call(params,'emblemSettingClassType')&&
   !Object.prototype.hasOwnProperty.call(saved.profile.state.gameUser,'emblemSettingClassType');
  allowed.forEach(function(k){if(visibilityOnly&&k==='emblemSettingClassType')return;check(Object.prototype.hasOwnProperty.call(params,k),'missing_profile_parameter_'+k);});
  // A profile edit owns only the containers it writes. Published profile lists
  // remain read-only until a validated edit replaces one of their entries.
  var ownCopy=function(o){var c=Object.create(null);Object.keys(o).forEach(function(k){c[k]=o[k];});return c;};
  var p=ownCopy(saved.profile),changed=false,body={resultCode:'success'},row,def;
  var s=p.state=ownCopy(p.state),uid=s.gameUser.userId;
  var userOnly=action==='changeName', charaEdit=action==='live2d'||action==='visualize';
  if(userOnly)s.user=ownCopy(s.user);
  else if(!charaEdit)s.gameUser=ownCopy(s.gameUser);
  var before=charaEdit?null:JSON.stringify(userOnly?s.user:s.gameUser);
  if(action==='changeName'){
   // Match the existing Chinese WebView editor: eight Unicode characters,
   // not eight UTF-16 units. Keep the same persistent field and ownership checks.
   var chars=typeof params.name==='string'?params.name.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g):null;
   check(chars&&chars.length>0&&chars.length<=8&&params.name===params.name.trim()&&
     !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(params.name),'invalid_player_name');
   try{encodeURIComponent(params.name);}catch(e){throw Error('invalid_player_name');}
   s.user.loginName=params.name;body.user=clone(s.user);
  }else if(action==='changeLeader'){
   check(typeof params.userCardId==='string','invalid_profile_card');row=own(s.userCardList,'id',params.userCardId,uid);
   check(row.enabled===true,'inactive_profile_card');def=master(c,'card',row.cardId);
   var ch=own(s.userCharaList,'charaId',def.charaNo,uid);check(ch.userCardId===row.id,'inactive_profile_card');
   s.gameUser.leaderId=row.id;body.user=clone(s.user);
  }else if(action==='editComment'){
   // Original MyProfilePopup requests a 50 UTF-16-unit native text limit.
   check(typeof params.comment==='string'&&params.comment.length<=50,'invalid_profile_comment');s.gameUser.comment=params.comment;
  }else if(action==='setBackground'){
   if(params.itemId===null){delete s.gameUser.bgItemId;delete s.gameUser.bgItem;}
   else{
    check(typeof params.itemId==='string','invalid_profile_background');row=own(s.userItemList,'itemId',params.itemId,uid);
    check(row.quantity>0,'unowned_profile_background');def=master(c,'item',params.itemId);check(def.itemType==='BACKGROUND'&&typeof def.backgroundImage==='string'&&def.backgroundImage.length,'invalid_profile_background');
    s.gameUser.bgItemId=params.itemId;delete s.gameUser.bgItem;
   }
  }else if(action==='setDisplayTitle'){
   // Restore only earned rows in this same transaction before ownership checks.
   if(restoreTitles(p,c,now).length){changed=true;body.userTitleList=hydrate('userTitleList',titleRows(s,c),c);}
   if(params.titleId===null){delete s.gameUser.displayTitleId;delete s.gameUser.displayTitle;}
   else{
    check(typeof params.titleId==='number'&&params.titleId>0&&params.titleId%1===0,'invalid_profile_title');own((Array.isArray(s.userTitleList)?s.userTitleList:[]).filter(function(r){return r&&r.titleId===params.titleId;}),'titleId',params.titleId,uid);
    master(c,'title',params.titleId);s.gameUser.displayTitleId=params.titleId;delete s.gameUser.displayTitle;
   }
  }else if(action==='setVisibleRankingClassType'){
   check(typeof params.visibleRankingClassType==='boolean'&&(visibilityOnly||['RANKING','RANK_MATCH'].indexOf(params.emblemSettingClassType)>=0),'invalid_profile_emblem');
   s.gameUser.visibleRankingClassType=params.visibleRankingClassType;if(!visibilityOnly)s.gameUser.emblemSettingClassType=params.emblemSettingClassType;
  }else if(action==='visualize'){
   ['charaId','displayCardId','commandVisualId'].forEach(function(k){check(typeof params[k]==='number'&&isFinite(params[k])&&params[k]>0&&params[k]%1===0&&params[k]<=9007199254740991,'invalid_profile_visual');});
   row=own(s.userCharaList,'charaId',params.charaId,uid);
   var visualCard=own(s.userCardList,'id',row.userCardId,uid);check(visualCard.enabled===true,'inactive_profile_card');
   def=master(c,'card',visualCard.cardId);check(def.charaNo===params.charaId,'invalid_profile_visual');
   var chara=master(c,'chara',params.charaId),ids=[chara.defaultCardId],rank=/^RANK_([1-5])$/.exec(def.rank);
   check(rank,'invalid_profile_visual');
   // CardPopup exposes the default art plus only evolution ranks already
   // reached by this owned active card. Same-character future art stays locked.
   for(var i=1;i<=5;i++)if(chara['evolutionCardId'+i])ids.push(chara['evolutionCardId'+i]);
   var available=ids.filter(function(id){var d=master(c,'card',id),r=/^RANK_([1-5])$/.exec(d.rank);return d.charaNo===params.charaId&&r&&Number(r[1])<=Number(rank[1]);});
   check(available.indexOf(visualCard.cardId)>=0&&available.indexOf(params.displayCardId)>=0,'locked_profile_visual');
   check((params.commandVisualType==='CHARA'&&params.commandVisualId===def.miniCharaNo)||
     (params.commandVisualType==='CARD'&&available.indexOf(params.commandVisualId)>=0),'invalid_profile_command_visual');
   changed=visualCard.displayCardId!==params.displayCardId||row.commandVisualType!==params.commandVisualType||row.commandVisualId!==params.commandVisualId;
   if(changed){
    var ci=s.userCardList.indexOf(visualCard),ri=s.userCharaList.indexOf(row);
    s.userCardList=s.userCardList.slice();s.userCharaList=s.userCharaList.slice();
    visualCard=s.userCardList[ci]=ownCopy(visualCard);row=s.userCharaList[ri]=ownCopy(row);
    visualCard.displayCardId=params.displayCardId;row.commandVisualType=params.commandVisualType;row.commandVisualId=params.commandVisualId;
   }
   body.userCardList=hydrate('userCardList',[visualCard],c);body.userCharaList=hydrate('userCharaList',[row],c);
  }else{
   check(typeof params.charaId==='number'&&params.charaId>0&&params.charaId%1===0&&typeof params.live2dId==='string'&&/^\d{2}$/.test(params.live2dId),'invalid_profile_costume');
   row=own(s.userCharaList,'charaId',params.charaId,uid);var card=own(s.userCardList,'id',row.userCardId,uid);check(card.enabled===true,'inactive_profile_card');
   var costume=(s.userLive2dList||[]).filter(function(r){return r.userId===uid&&r.charaId===params.charaId&&r.live2dId===params.live2dId;});
   var defaultDef=params.live2dId==='00'&&c.tables.live2d&&c.tables.live2d[params.charaId+':00'];
   if(!costume.length&&defaultDef&&defaultDef.charaId===params.charaId&&defaultDef.live2dId==='00'&&defaultDef.defaultOpened!==false&&
      !(s.userLive2dList||[]).some(function(r){return r&&r.charaId===params.charaId&&r.live2dId==='00';})){
    var healed={userId:uid,charaId:params.charaId,live2dId:'00',createdAt:row.createdAt};
    s.userLive2dList=(s.userLive2dList||[]).concat([healed]);costume=[healed];changed=true;
    body.userLive2dList=hydrate('userLive2dList',[healed],c);
   }
   check(costume.length===1,'unowned_profile_costume');master(c,'live2d',params.charaId+':'+params.live2dId);
   if(row.live2dId!==params.live2dId){
    changed=true;
    var index=s.userCharaList.indexOf(row);s.userCharaList=s.userCharaList.slice();
    row=ownCopy(row);row.live2dId=params.live2dId;s.userCharaList[index]=row;
   }
   body.userCharaList=hydrate('userCharaList',[row],c);
  }
  if(action!=='live2d'&&action!=='visualize'&&action!=='changeName')body.gameUser=hydrate('gameUser',s.gameUser,c);
  return {profile:p,body:body,changed:changed||(!charaEdit&&before!==JSON.stringify(userOnly?s.user:s.gameUser))};
 }
 return {apply:apply,selfProfile:selfProfile,restoreTitles:restoreTitles,missingTitles:missingTitles,titleRows:titleRows};
}));
