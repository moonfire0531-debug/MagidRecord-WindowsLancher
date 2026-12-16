/* SPDX-License-Identifier: GPL-3.0-only. Local read entry for the two captured 1023 masters. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./battle'),require('./profiles'),require('./content-clock'),require('./settlement'));
 else root.MagiaOfflineSingleRaidKnownPoints=factory(root.MagiaOfflineBattle,root.MagiaOfflineProfiles,root.MagiaOfflineContentClock,root.MagiaOfflineSettlement);
}(this,function(Battle,Profiles,Clock,Settlement){
 'use strict';
 var SOURCE={"eventId":1023,"sourcePointIds":[11,12],"points":[{"eventId":1023,"pointId":11,"sectionId":502301,"areaNo":1,"areaSubNo":1,"pointIndex":11,"title":"０：２８","displayCharaName":"粟根 こころ","displayCharaMessage":"見つけちゃったら＠仕方ないよね…＠ひとりでも、ここは行くしか…！","pointX":528,"pointY":1140,"miniCharaNos":"403100","connectPointId":12,"pointType":"LARGE","missionType":"ENEMY_COUNT","missionRequiredCount":2,"missionRewardCodes":"ITEM_EVENT_SINGLERAID_1023_EXCHANGE_2_1","clearStory":"502301-1","completeStory":"502301-1","initialStatus":"NEW"},{"eventId":1023,"pointId":12,"sectionId":502302,"areaNo":1,"areaSubNo":2,"pointIndex":12,"title":"１３：２６","displayCharaName":"成見 亜里紗","displayCharaMessage":"…ん？…あれ…？＠なんかいい匂いしてきた…＠この匂いは…どこから…？","pointX":746,"pointY":1100,"miniCharaNos":"403300,403400","connectPointId":13,"pointType":"BOSS","missionType":"TOTAL_DAMAGE","missionRequiredCount":10000,"missionRewardCodes":"ITEM_EVENT_SINGLERAID_1023_EXCHANGE_2_1","clearStory":"502301-2","completeStory":"502301-2","initialStatus":"HIDE","openConditionGroupId":1211023}],"sections":[{"sectionId":502301,"questType":"SINGLERAID","eventId":1023,"genericIndex":1,"imagePath":"47103","openEnemyList":[],"openDate":"2018/05/01 15:10:00"},{"sectionId":502302,"questType":"SINGLERAID","eventId":1023,"genericIndex":2,"imagePath":"14021","openEnemyList":[],"openDate":"2018/05/01 15:10:00"}],"quests":[{"questBattleId":5023021,"sectionId":502302,"eventId":1023,"sectionIndex":1,"questBattleType":"NORMAL","bossFlag":false,"placeId":"47106","bgm":"bgm01_anime12","bossBgm":"bgm01_anime12","consumeType":"NORMAL","ap":6,"difficulty":20,"limitTurn":99,"exp":48,"cardExp":18,"baseBondsPt":30,"riche":300,"parameter":"0","mission1":"HP_20","missionMaster1":{"description":"合計残HPが20％以上でクリア"},"mission2":"ACTION_4","missionMaster2":{"description":"4ターン以内クリア"},"mission3":"NOT_CONTINUE","missionMaster3":{"description":"コンティニュー無しでクリア"},"missionRewardCode":"ITEM_PRESENTED_MONEY_1","waveEnemyAttributeIdList":["FIRE"],"parameterMap":{},"addDropNum":1,"addDropItemId":"EVENT_SINGLERAID_1023_EXCHANGE_1","addDropLotArr":"0,800,100,100","addDropLotMap":{"0":0,"1":800,"2":100,"3":100}},{"questBattleId":5023011,"sectionId":502301,"eventId":1023,"sectionIndex":1,"questBattleType":"NORMAL","bossFlag":false,"placeId":"47103","bgm":"bgm01_anime12","bossBgm":"bgm01_anime12","consumeType":"NORMAL","ap":5,"difficulty":10,"limitTurn":3,"exp":40,"cardExp":15,"baseBondsPt":25,"riche":250,"parameter":"0","mission1":"HP_50","missionMaster1":{"description":"合計残HPが50％以上でクリア"},"mission2":"ACTION_3","missionMaster2":{"description":"3ターン以内クリア"},"mission3":"NOT_CONTINUE","missionMaster3":{"description":"コンティニュー無しでクリア"},"missionRewardCode":"ITEM_PRESENTED_MONEY_1","waveEnemyAttributeIdList":["FIRE"],"parameterMap":{},"addDropNum":1,"addDropItemId":"EVENT_SINGLERAID_1023_EXCHANGE_1","addDropLotArr":"0,800,100,100","addDropLotMap":{"0":0,"1":800,"2":100,"3":100}}],"sourcePointers":{"points:11":"/userEventSingleRaidPointList/0/point","points:12":"/userEventSingleRaidPointList/1/point","sections:502301":"/userSectionList/15/section","sections:502302":"/userSectionList/16/section","quests:5023021":"/userQuestBattleList/139/questBattle","quests:5023011":"/userQuestBattleList/221/questBattle"}};
 var ROUTE='/magica/api/page/EventSingleRaidKnownPoints';
 function clone(v){return JSON.parse(JSON.stringify(v));}
 function check(v,e){if(!v)throw Error(e);}
 function integer(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v&&v>0;}
 function same(a,b){
  if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  var ak=Object.keys(a),bk=Object.keys(b);return ak.length===bk.length&&ak.every(function(k){return Object.prototype.hasOwnProperty.call(b,k)&&same(a[k],b[k]);});
 }
 function project(profile,requestedPoint,expectedUserId){
  var s=profile&&profile.state,owner=s&&s.gameUser&&s.gameUser.userId;
  check(typeof owner==='string'&&owner.length>0,'singleraid_known_missing_owner');
  check(expectedUserId===undefined||(typeof expectedUserId==='string'&&expectedUserId===owner),'singleraid_known_selected_profile_changed');
  var points=s.userEventSingleRaidPointList===undefined?[]:s.userEventSingleRaidPointList;
  check(Array.isArray(points),'singleraid_known_invalid_points');
  var sectionRows=s.userSectionList,questRows=s.userQuestBattleList;
  check(Array.isArray(sectionRows)&&Array.isArray(questRows),'singleraid_known_invalid_progress_lists');
  var ownedPoints={},unmodelled=[];
  points.forEach(function(row){
   // Identity conflicts claiming 1023 on either side are errors, never silently dropped.
   if(!row||(row.eventId!==1023&&(!row.point||row.point.eventId!==1023)))return;
   check(row.eventId===1023&&row.userId===owner&&integer(row.pointId),'singleraid_known_foreign_point');
   check(!ownedPoints[row.pointId],'singleraid_known_duplicate_point');ownedPoints[row.pointId]=row;
   var master=SOURCE.points.filter(function(p){return p.pointId===row.pointId;})[0];
   if(master){if(row.point!==undefined)check(same(row.point,master),'singleraid_known_point_master_conflict');}
   else{if(row.point!==undefined)check(row.point.eventId===1023&&row.point.pointId===row.pointId,'singleraid_known_unknown_point_identity');unmodelled.push(row.pointId);}
  });
  function owned(rows,id,key,master,masterKey){
   var a=rows.filter(function(r){return r&&r[key]===id;});
   check(a.length<=1,'singleraid_known_duplicate_'+masterKey);
   if(!a.length)return null;
   check(a[0].userId===owner,'singleraid_known_foreign_'+masterKey);
   if(a[0][masterKey]!==undefined)check(same(a[0][masterKey],master),'singleraid_known_'+masterKey+'_master_conflict');
   // The master is attached only to a response copy. Every current-user field is unchanged.
   var out=clone(a[0]);out[masterKey]=clone(master);return out;
  }
  var rows=SOURCE.points.map(function(p){
   var section=SOURCE.sections.filter(function(s){return s.sectionId===p.sectionId;})[0];
   var qs=SOURCE.quests.filter(function(q){return q.sectionId===p.sectionId;});
   var point=ownedPoints[p.pointId]?clone(ownedPoints[p.pointId]):null;
   if(point)point.point=clone(p);
   var currentSection=owned(sectionRows,section.sectionId,'sectionId',section,'section');
   var currentQuests=qs.map(function(q){return owned(questRows,q.questBattleId,'questBattleId',q,'questBattle');}).filter(function(q){return q!==null;});
   return {pointId:p.pointId,point:clone(p),section:clone(section),questBattleList:clone(qs),
    currentUser:{point:point,section:currentSection,quests:currentQuests},
    ownedJoinComplete:!!point&&!!currentSection&&currentQuests.length===qs.length,
    selectable:!!point&&!!currentSection&&currentQuests.length===qs.length&&currentSection.canPlay===true&&['NEW','CLEAR'].indexOf(point.status)>=0,
    canInspect:true,nativeBattleReady:false};
  });
  if(requestedPoint!==undefined){check(integer(requestedPoint),'singleraid_known_invalid_point_id');rows=rows.filter(function(r){return r.pointId===requestedPoint;});check(rows.length===1,'singleraid_known_point_not_captured');}
  var selection=null,selectionReason=requestedPoint===undefined?'NO_EXPLICIT_POINT_SELECTION':'CURRENT_USER_JOIN_INCOMPLETE';
  if(requestedPoint!==undefined&&rows[0].ownedJoinComplete){
   var selected=rows[0],current=selected.currentUser;
   selectionReason='CURRENT_POINT_NOT_SELECTABLE';
   if(selected.selectable){
    var model=clone(current.section);model.section.questBattleList=clone(current.quests);model.pointModel=clone(current.point);
    selection={eventObj:{eventId:1023,eventType:'SINGLERAID'},sectionModel:model};
    selectionReason='EXPLICIT_OWNED_POINT_PROJECT_IDENTITY_ONLY';
   }
  }
  return {resultCode:'success',offlineSingleRaidKnownPoints:{schema:1,eventId:1023,ownerUserId:owner,
   scope:'TWO_CAPTURED_MASTERS_WITH_CURRENT_USER_PROGRESS_ONLY',eventMaster:null,
   capturedPointCount:SOURCE.points.length,fullEventPointCount:null,foreignCapturePointCount:52,
   nativeMapReady:false,nativeBattleReady:false,unmodelledOwnedPointIds:unmodelled,points:rows,
   selectionInput:selection,selectionReason:selectionReason,eventObjIsProjectIdentityOnly:true}};
 }
 function dispatch(profile,method,path,params,url,profileId){
  if(path!==ROUTE)return null;
  if(method!=='GET')return {status:405,body:{resultCode:'error',errorCode:'singleraid_known_read_only'}};
  check(params&&typeof params==='object'&&!Array.isArray(params),'singleraid_known_invalid_input');
  params=clone(params);
  var query=String(url||'').split('?')[1],seen={};
  if(query)query.split('&').forEach(function(pair){
   var parts=pair.split('='),key=decodeURIComponent(parts.shift()),value=decodeURIComponent(parts.join('=').replace(/\+/g,' '));
   check(!seen[key],'singleraid_known_duplicate_query');seen[key]=true;
   if(key==='timeStamp'||key==='_'){check(/^\d{1,20}$/.test(value),'singleraid_known_invalid_cache_key');return;}
   if(key==='value')return; // Session already decoded the page projection key.
   check(['eventId','pointId','expectedUserId','expectedProfileId'].indexOf(key)>=0,'singleraid_known_unknown_query');
   if(key==='eventId'||key==='pointId'){check(/^[1-9][0-9]*$/.test(value),'singleraid_known_invalid_query_id');value=Number(value);}
   check(params[key]===undefined||params[key]===value,'singleraid_known_query_conflict');params[key]=value;
  });
  Object.keys(params).forEach(function(k){check(['eventId','pointId','value','expectedUserId','expectedProfileId'].indexOf(k)>=0,'singleraid_known_unknown_input');});
  check(params.expectedProfileId===undefined||(typeof params.expectedProfileId==='string'&&params.expectedProfileId===profileId),'singleraid_known_selected_slot_changed');
  check(params.eventId===undefined||params.eventId===1023,'singleraid_known_event_mismatch');
  var body=project(profile,params.pointId,params.expectedUserId);body.offlineSingleRaidKnownPoints.profileId=profileId;return {status:200,body:body};
 }
 function archiveCatalog(profile,catalog){
  // Only StoryCollection uses this view. The original catalog and battle lookup stay unchanged.
  project(profile);
  function shallow(o){var out={};Object.keys(o).forEach(function(k){out[k]=o[k];});return out;}
  var out=shallow(catalog);out.tables=shallow(catalog.tables);
  [['sections','section','sectionId'],['quests','questBattle','questBattleId']].forEach(function(spec){
   var table=shallow(catalog.tables[spec[1]]);out.tables[spec[1]]=table;
   SOURCE[spec[0]].forEach(function(master){var key=String(master[spec[2]]);
    check(!table[key]||same(table[key],master),'singleraid_known_catalog_master_conflict');
    if(!table[key])table[key]=clone(master);
   });
  });
  // Called only by the existing StoryCollection page. Never invent player progress or
  // publish archive-only definitions to battle/reward lookup. Saved imported masters win.
  var bag=catalog.singleRaidArchiveMasters;
  if(bag&&bag.schema===1){
   var owner=profile.state.gameUser.userId;
   [['userSectionList','section','sectionId'],['userQuestBattleList','questBattle','questBattleId']].forEach(function(spec){
    var table=out.tables[spec[1]],seen={};
    (profile.state[spec[0]]||[]).forEach(function(row){
     var id=row&&row[spec[2]];
     if(!integer(id))return;
     var key=String(id),found=null;
     // Iterate six indexed dictionaries, never trust an event id supplied by the caller.
     Object.keys(bag.editions).some(function(e){
      var candidate=bag.editions[e][spec[1]][key];
      if(candidate&&candidate.eventId===Number(e)&&candidate[spec[2]]===id){found=candidate;return true;}
      return false;
     });
     if(!found)return;
     check(row.userId===owner&&!seen[key],'singleraid_archive_invalid_owned_'+spec[1]);seen[key]=true;
     if(!table[key])table[key]=found;
    });
   });
  }
  return out;
 }
// Reconstruct only the dated selection screen; do not create battle/quest or player records.
 var db1129={"11":{"jn":"宮尾 時雨","jt":"これから教官に会うんだ…＠うぅ…緊張する…","cn":"接下来就要见教官了……<br>呜……好紧张……","name":"宫尾时雨","s":512901,"q":[5129011],"l":false,"c":1,"a":1,"i":"NEW","x":514,"y":3720},"12":{"jn":"安積 はぐむ","jt":"え、え、どういうこと？＠宝崎を守る魔法少女…？","cn":"诶、诶，怎么回事？<br>守护宝崎的魔法少女……？","name":"安积育梦","s":512902,"q":[5129021,5129022,5129023],"l":false,"c":1,"a":2,"i":"HIDE","x":258,"y":3526},"13":{"jn":"飾利 潤","jt":"逃げようなんて考えず＠盗んだモンは置いてきなァ","cn":"别想着逃跑，<br>把偷来的东西留下。","name":"饰利润","s":512903,"q":[5129031],"l":false,"c":1,"a":3,"i":"HIDE","x":725,"y":3535},"14":{"jn":"遊狩 ミユリ","jt":"さあさあ着きましたよ！＠ここがミユたちの公民館ですぅ！","cn":"来来来，我们到了！<br>这里就是美由和大家的公民馆哦！","name":"游狩美由利","s":512904,"q":[5129041,5129042,5129043],"l":false,"c":1,"a":4,"i":"HIDE","x":778,"y":3812},"15":{"jn":"飾利 潤","jt":"…………","cn":"…………","name":"饰利润","s":512905,"q":[5129051],"l":false,"c":1,"a":5,"i":"HIDE","x":960,"y":3655},"21":{"jn":"宮尾 時雨","jt":"アイツむかつく…＠もう少し言い方があると思う…","cn":"那家伙真气人……<br>就不能换个好听点的说法吗……","name":"宫尾时雨","s":512906,"q":[5129061],"l":false,"c":2,"a":1,"i":"HIDE","x":1580,"y":3710},"22":{"jn":"宮尾 時雨","jt":"ふふ…＠さっそく解決できちゃったかも…","cn":"呵呵……<br>也许这么快就解决了呢……","name":"宫尾时雨","s":512907,"q":[5129071,5129072,5129073],"l":false,"c":2,"a":2,"i":"HIDE","x":1793,"y":3666},"23":{"jn":"三輪 みつね","jt":"５人で一緒に戦えるなんて＠こんなの初めて！","cn":"我们五个人一起战斗，<br>我还是头一回呢！","name":"三轮光音","s":512908,"q":[5129081,5129082,5129083],"l":false,"c":2,"a":3,"i":"HIDE","x":1680,"y":3512},"24":{"jn":"三輪 みつね","jt":"…………","cn":"…………","name":"三轮光音","s":512909,"q":[5129091],"l":false,"c":2,"a":4,"i":"HIDE","x":1357,"y":3617},"31":{"jn":"安積 はぐむ","jt":"時雨ちゃんが藍家さんを嫌う気持ち＠私にもわかるけど＠もう少し歩み寄れないかなぁ…","cn":"小时雨讨厌蓝家小姐的心情，<br>我也能理解，<br>但能不能再试着靠近她一点呢……","name":"安积育梦","s":512910,"q":[5129101],"l":false,"c":3,"a":1,"i":"HIDE","x":1226,"y":3411},"32":{"jn":"藍家 ひめな","jt":"しぐりんのことは任せて＠私チャンは私チャンで動かないと＠ねっ、ヒコ君","cn":"时雨儿那边就先交给别人，<br>人家也得做自己该做的事。<br>对吧，彦君。","name":"蓝家姬奈","s":512911,"q":[5129111,5129112,5129113],"l":false,"c":3,"a":2,"i":"HIDE","x":1016,"y":3361},"33":{"jn":"安積 はぐむ","jt":"えへへ、そっか私＠お姉ちゃんみたいなんだなぁ","cn":"嘿嘿，原来如此，<br>我就像个姐姐一样啊。","name":"安积育梦","s":512912,"q":[5129121,5129122,5129123],"l":false,"c":3,"a":3,"i":"HIDE","x":1126,"y":3201},"34":{"jn":"宮尾 時雨","jt":"みんなでお風呂とか緊張するよ…＠修学旅行でもこっそり入ってたのに…","cn":"大家一起洗澡什么的，好紧张啊……<br>就连修学旅行时，我都是偷偷去洗的……","name":"宫尾时雨","s":512913,"q":[5129131],"l":false,"c":3,"a":4,"i":"HIDE","x":789,"y":3314},"35":{"jn":"飾利 潤","jt":"…………","cn":"…………","name":"饰利润","s":512914,"q":[5129141],"l":false,"c":3,"a":5,"i":"HIDE","x":946,"y":3080},"41":{"jn":"宮尾 時雨","jt":"姫はぼくたちと全然違うけど＠少しだけ似てるところもある＠…のかな？","cn":"姬虽然跟我们完全不同，<br>却也有些相似的地方，<br>……是这样吧？","name":"宫尾时雨","s":512915,"q":[5129151],"l":false,"c":4,"a":1,"i":"HIDE","x":528,"y":2991},"42":{"jn":"藍家 ひめな","jt":"話す度にヒコ君を殺すみたいで＠ぶっちゃけイヤなんだよね…","cn":"每说一次，就好像又杀死了彦君，<br>说实话，我真的不愿意……","name":"蓝家姬奈","s":512916,"q":[5129161,5129162,5129163],"l":false,"c":4,"a":2,"i":"HIDE","x":258,"y":3034},"43":{"jn":"安積 はぐむ","jt":"ふたりとも宝崎まで来て＠何をしてるか＠ちゃんと話を聞かないと！","cn":"她们两个特地来了宝崎，<br>究竟在做什么，<br>得好好听她们说一说才行！","name":"安积育梦","s":512917,"q":[5129171],"l":false,"c":4,"a":3,"i":"HIDE","x":316,"y":2773},"44":{"jn":"宮尾 時雨","jt":"三輪さんたちの話＠ちゃんと姫にも伝えておこう","cn":"三轮小姐她们的事，<br>也得好好告诉姬。","name":"宫尾时雨","s":512918,"q":[5129181],"l":false,"c":4,"a":4,"i":"HIDE","x":707,"y":2865},"45":{"jn":"三輪 みつね","jt":"…………","cn":"…………","name":"三轮光音","s":512919,"q":[5129191],"l":false,"c":4,"a":5,"i":"HIDE","x":510,"y":2705},"51":{"jn":"アリナ・グレイ","jt":"アナタたちの話をヒアリングして＠トレードするかは決めるカラ","cn":"先听完你们的说法，<br>再决定要不要交易。","name":"阿莉娜·格雷","s":512920,"q":[5129201,5129202,5129203],"l":false,"c":5,"a":1,"i":"HIDE","x":1465,"y":2932},"52":{"jn":"三輪 みつね","jt":"これが変わるきっかけになるなら＠頑張ってみよう…","cn":"如果这能成为改变的契机，<br>就试着努力一下吧……","name":"三轮光音","s":512921,"q":[5129211],"l":false,"c":5,"a":2,"i":"HIDE","x":1862,"y":2865},"53":{"jn":"宮尾 時雨","jt":"よく考えたら不安だな…＠アリナさんが育てた魔女＠どれぐらい強いんだろ…","cn":"仔细一想，还真有点不安……<br>阿莉娜小姐培育的魔女，<br>到底会有多强呢……","name":"宫尾时雨","s":512922,"q":[5129221],"l":false,"c":5,"a":3,"i":"HIDE","x":1603,"y":2728},"54":{"jn":"神楽 燦","jt":"安積と宮尾も頑張ってくれたし＠私も本気で挑まないといけないわね","cn":"安积和宫尾也这么努力了，<br>我也必须全力以赴才行呢。","name":"神乐灿","s":512923,"q":[5129231,5129232,5129233],"l":false,"c":5,"a":4,"i":"HIDE","x":1772,"y":2535},"55":{"jn":"藍家 ひめな","jt":"ワンチャン、私チャンの固有魔法で＠一気に片付けるしかないよね！","cn":"看来只能赌一把，靠人家的固有魔法，<br>一口气解决啦！","name":"蓝家姬奈","s":512924,"q":[5129241,5129242,5129243],"l":false,"c":5,"a":5,"i":"HIDE","x":1305,"y":2766},"56":{"jn":"安積 はぐむ","jt":"私の力は預けたから＠お願い、時雨ちゃん！","cn":"我的力量已经托付给你了，<br>拜托了，小时雨！","name":"安积育梦","s":512925,"q":[5129251],"l":false,"c":5,"a":6,"i":"HIDE","x":1149,"y":2597},"57":{"jn":"三輪 みつね","jt":"…………","cn":"…………","name":"三轮光音","s":512926,"q":[5129261],"l":false,"c":5,"a":7,"i":"HIDE","x":1583,"y":2381},"61":{"jn":"宮尾 時雨","jt":"どうしたんだろ、ぼく…＠なんだかボンヤリしてる…？","cn":"我这是怎么了……<br>总觉得有点恍惚……？","name":"宫尾时雨","s":512951,"q":[5129511,5129512,5129513],"l":true,"c":6,"a":1,"i":"HIDE","x":1579,"y":2049},"62":{"jn":"飾利 潤","jt":"偽りを真実に…正しいはずだ…＠けど、あたしとは少しズレてる気が＠するんだよなァ…","cn":"把虚假变成真实……应该是对的……<br>但总觉得，这跟我的想法<br>有些不一样啊……","name":"饰利润","s":512952,"q":[5129521,5129522,5129523],"l":true,"c":6,"a":2,"i":"HIDE","x":1772,"y":1940},"63":{"jn":"遊狩 ミユリ","jt":"ただでさえ祭りが終わるのに＠なんてひどい仕打ちでしょうか","cn":"祭典本来就要结束了，<br>竟然还要受到这么过分的对待。","name":"游狩美由利","s":512953,"q":[5129531],"l":true,"c":6,"a":3,"i":"HIDE","x":1368,"y":1847},"64":{"jn":"飾利 潤","jt":"あした屋を避けていた理由…＠自分で楔を打ち込むなんて＠何かあるはずだ…","cn":"一直避着明日屋的理由……<br>居然会自己给自己设下限制，<br>一定是有什么原因……","name":"饰利润","s":512954,"q":[5129541,5129542,5129543],"l":true,"c":6,"a":4,"i":"HIDE","x":1006,"y":1879},"65":{"jn":"三輪 みつね","jt":"…………","cn":"…………","name":"三轮光音","s":512955,"q":[5129551],"l":true,"c":6,"a":5,"i":"HIDE","x":1198,"y":1956},"71":{"jn":"藍家 ひめな","jt":"山の中で知らされた真実＠それを思い出すのが＠手っ取り早いよね","cn":"在山里得知的真相，<br>只要把它想起来，<br>就是最快的办法了吧。","name":"蓝家姬奈","s":512956,"q":[5129561,5129562,5129563],"l":true,"c":7,"a":1,"i":"HIDE","x":705,"y":2415},"72":{"jn":"藍家 ひめな","jt":"本当に偶然だよね＠少しでもタイミングが違えば＠ヒコ君の仮説も立たなかったし","cn":"还真是巧合呢。<br>时机稍微错开一点，<br>彦君的假说就没法成立了。","name":"蓝家姬奈","s":512957,"q":[5129571],"l":true,"c":7,"a":2,"i":"HIDE","x":575,"y":2233},"73":{"jn":"藍家 ひめな","jt":"真実を伝えたあとで＠記憶が変わったのは＠ぶっちゃけ誤算だよね","cn":"说出了真相之后，<br>记忆却发生了变化，<br>说实话，这是意料之外的事啊。","name":"蓝家姬奈","s":512958,"q":[5129581,5129582,5129583],"l":true,"c":7,"a":3,"i":"HIDE","x":288,"y":2143},"74":{"jn":"三輪 みつね","jt":"…………","cn":"…………","name":"三轮光音","s":512959,"q":[5129591],"l":true,"c":7,"a":4,"i":"HIDE","x":683,"y":2062},"81":{"jn":"神楽 燦","jt":"青年会のみんなは＠私たちにとっては家族のようなもの＠やらせないわ…","cn":"青年会的各位，<br>对我们来说就像家人一样。<br>我不会让你们得逞……","name":"神乐灿","s":512960,"q":[5129601],"l":true,"c":8,"a":1,"i":"HIDE","x":566,"y":1774},"82":{"jn":"遊狩 ミユリ","jt":"燦様…ミユ嫌な予感がします…＠まさかみんなが向かってるのは…","cn":"灿大人……美由有种不祥的预感……<br>难道大家正要去的地方是……","name":"游狩美由利","s":512961,"q":[5129611,5129612,5129613],"l":true,"c":8,"a":2,"i":"HIDE","x":313,"y":1521},"83":{"jn":"飾利 潤","jt":"…………","cn":"…………","name":"饰利润","s":512962,"q":[5129621],"l":true,"c":8,"a":3,"i":"HIDE","x":748,"y":1559},"91":{"jn":"飾利 潤","jt":"みつねの魔力はあたしが一番知ってる＠見つけねェと…あたしが…！","cn":"光音的魔力，我最清楚。<br>得找到她……我一定得……！","name":"饰利润","s":512963,"q":[5129631,5129632,5129633],"l":true,"c":9,"a":1,"i":"HIDE","x":1403,"y":1339},"92":{"jn":"安積 はぐむ","jt":"潤ちゃんひとりが行っても…＠私たちだって早く追いつかないと…！","cn":"光让小润一个人去的话……<br>我们也得赶紧追上她……！","name":"安积育梦","s":512964,"q":[5129641],"l":true,"c":9,"a":2,"i":"HIDE","x":1772,"y":1302},"93":{"jn":"宮尾 時雨","jt":"行こうはぐむん…！＠ふたりを連れ帰って＠一緒に夢を叶えよう…！","cn":"走吧，育梦梦……！<br>把她们两个带回来，<br>一起实现梦想吧……！","name":"宫尾时雨","s":512965,"q":[5129651],"l":true,"c":9,"a":3,"i":"HIDE","x":1551,"y":1062},"94":{"jn":"三輪 みつね","jt":"一緒に変わろうとする仲間がいる…＠宝崎に来て良かったよ…潤","cn":"有同伴愿意和我一起改变……<br>能来宝崎真好啊……润。","name":"三轮光音","s":512966,"q":[5129661,5129662,5129663],"l":true,"c":9,"a":4,"i":"HIDE","x":1205,"y":1230},"95":{"jn":"飾利 潤","jt":"…………","cn":"…………","name":"饰利润","s":512967,"q":[5129671],"l":true,"c":9,"a":5,"i":"HIDE","x":1111,"y":1010},"101":{"jn":"三輪 みつね","jt":"どうして、＠今になって前の話なんて…","cn":"为什么……<br>都这个时候了，还要提以前的事……","name":"三轮光音","s":512968,"q":[5129681],"l":true,"c":10,"a":1,"i":"HIDE","x":681,"y":983},"102":{"jn":"三輪 みつね","jt":"ごめんね潤、私が弱いせいで…","cn":"对不起，润，都怪我太软弱了……","name":"三轮光音","s":512969,"q":[5129691,5129692,5129693],"l":true,"c":10,"a":2,"i":"HIDE","x":380,"y":873},"103":{"jn":"藍家 ひめな","jt":"必ず間に合わせて…＠みんなで神浜に…!!","cn":"一定要赶上啊……<br>大家还要一起去神滨……！！","name":"蓝家姬奈","s":512970,"q":[5129701,5129702,5129703],"l":true,"c":10,"a":3,"i":"HIDE","x":597,"y":729},"111":{"jn":"飾利 潤","jt":"ごめんな…みつね…","cn":"对不起啊……光音……","name":"饰利润","s":512971,"q":[5129711],"l":true,"c":11,"a":1,"i":"HIDE","x":483,"y":569},"121":{"jn":"三輪 みつね","jt":"どうしてるかな、潤","cn":"不知道你现在怎么样了呢，润。","name":"三轮光音","s":512972,"q":[5129721],"l":true,"c":12,"a":1,"i":"HIDE","x":1490,"y":351}},ch1129={"512927":{"s":512927,"q":[5129271,5129272,5129273],"l":false,"a":1,"x":1366,"y":1620,"err":4,"bg":"21111","cn":"哪怕同伴能多一点，\n我也会觉得有所回报……","name":"宫尾时雨","ja":"少しでも仲間が増えれば\n報われた気がするんだけど…","jaName":"宮尾　時雨","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":102901,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512928":{"s":512928,"q":[5129281,5129282,5129283],"l":false,"a":2,"x":1530,"y":1620,"err":4,"bg":"21111","cn":"经过树里小姐她们的磨炼，\n我的胆量……是不是稍微大了一点呢……？","name":"安积育梦","ja":"樹里さんたちに揉まれて\n少しだけ度胸がついた…のかな…？","jaName":"安積　はぐむ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_041.exp.json","id":103001,"motion":300,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512929":{"s":512929,"q":[5129291,5129292,5129293],"l":false,"a":3,"x":1693,"y":1620,"err":4,"bg":"21111","cn":"总觉得宫尾和安积在Magius之翼时，\n比现在还要自卑呢。","name":"神乐灿","ja":"宮尾も安積もマギウスの翼に居た頃は\nもっと卑屈だった気がするわ","jaName":"神楽　燦","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_011.exp.json","id":103101,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512930":{"s":512930,"q":[5129301,5129302,5129303],"l":false,"a":4,"x":1855,"y":1620,"err":4,"bg":"21111","cn":"美由虽然不认识羽翼的人，\n但从灿大人那里，\n听说过宫尾和安积的事哦！","name":"游狩美由利","ja":"ミユ、羽根の人は知りませんでしたが\n燦様から宮尾と安積のことは\n聞いてましたよ！","jaName":"遊狩　ミユリ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":103201,"motion":200,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512973":{"s":512973,"q":[5129731,5129732,5129733],"l":true,"a":5,"x":163,"y":325,"err":4,"bg":"19311","cn":"只要我们能相互认可，\n就算被人嘲笑也没关系吧。","name":"安积育梦","ja":"私たちがお互いを認め合えたら\n笑われたって構わないよね","jaName":"安積　はぐむ","actor":{"cheek":1,"eyeClose":1,"face":"mtn_ex_010.exp.json","id":103001,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512974":{"s":512974,"q":[5129741,5129742,5129743],"l":true,"a":6,"x":327,"y":325,"err":4,"bg":"19311","cn":"就算受了伤，\n我们之间的联系也会因此更深。","name":"神乐灿","ja":"たとえ傷ついても\nその分私たちは強く結ばれるわ","jaName":"神楽　燦","actor":{"cheek":1,"eyeClose":1,"face":"mtn_ex_010.exp.json","id":103101,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512975":{"s":512975,"q":[5129751,5129752,5129753],"l":true,"a":7,"x":490,"y":325,"err":4,"bg":"19311","cn":"我也……知道了姬心中的伤痛……\n总觉得，好像能信任她了……","name":"宫尾时雨","ja":"ぼくも…姫の傷を知って…\nなんだか信頼できた気がする…","jaName":"宮尾　時雨","actor":{"cheek":0,"eyeClose":1,"face":"mtn_ex_010.exp.json","id":102901,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512976":{"s":512976,"q":[5129761,5129762,5129763],"l":true,"a":8,"x":654,"y":325,"err":4,"bg":"19311","cn":"从今以后，我们就一同\n抚平彼此心中的伤痛吧！","name":"游狩美由利","ja":"これからはみんなの傷を\n一緒に癒しあっていくんですよ！","jaName":"遊狩　ミユリ","actor":{"cheek":0,"eyeClose":1,"face":"mtn_ex_010.exp.json","id":103201,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512977":{"s":512977,"q":[5129771,5129772,5129773],"l":true,"a":9,"x":817,"y":325,"err":4,"bg":"19311","cn":"总之，从今往后，\n就青涩又任性地走下去吧。","name":"蓝家姬奈","ja":"とりあえずこれからは\n青くワガママにいこうよ","jaName":"藍家　ひめな","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_011.exp.json","id":102801,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}}};

 var db1123={"11":{"jn":"美琴 椿","jt":"ふふっ…＠よく晴れていて…＠いい１日になりそうですね","cn":"呵呵……<br>天气这么晴朗……<br>看来会是美好的一天呢。","name":"美琴椿","s":512301,"q":[5123011],"l":false,"c":1,"a":1,"i":"NEW","x":1317,"y":844},"12":{"jn":"日向 茉莉","jt":"みんな一緒なら大丈夫！＠負けないよ！","cn":"只要大家在一起就没问题！<br>我们不会输的！","name":"日向茉莉","s":512302,"q":[5123021],"l":false,"c":1,"a":2,"i":"HIDE","x":1745,"y":898},"13":{"jn":"美琴 椿","jt":"…嫌な気配がします＠慎重に対処しましょう","cn":"……有股不祥的气息。<br>我们小心应对吧。","name":"美琴椿","s":512303,"q":[5123031],"l":false,"c":1,"a":3,"i":"HIDE","x":1242,"y":1027},"21":{"jn":"江利 あいみ","jt":"なんで、学校で感じたのと＠同じ花の香りが…？","cn":"咦，这股花香……<br>怎么跟我在学校闻到的一样？","name":"江利爱实","s":512304,"q":[5123041],"l":false,"c":2,"a":1,"i":"HIDE","x":1316,"y":1205},"22":{"jn":"美琴 椿","jt":"いつもと違うメンバーですし＠しっかり作戦を練ってから＠挑みましょう","cn":"这次的伙伴和平时不一样，<br>我们先好好商量对策，<br>再去迎战吧。","name":"美琴椿","s":512305,"q":[5123051,5123052,5123053],"l":false,"c":2,"a":2,"i":"HIDE","x":963,"y":1388},"23":{"jn":"江利 あいみ","jt":"わっ!?ヤバッ！＠なんか強そうなのがいる!!","cn":"哇！？糟了！<br>那边有个看起来很厉害的家伙！！","name":"江利爱实","s":512306,"q":[5123061],"l":false,"c":2,"a":3,"i":"HIDE","x":785,"y":1517},"31":{"jn":"日向 華々莉","jt":"…一緒に行くって言ったけど＠なんだか…＠嫌なカンジがするんだよねぇ…","cn":"……虽然说好要一起去了，<br>可总觉得……<br>有种不好的感觉呢……","name":"日向华华莉","s":512307,"q":[5123071],"l":false,"c":3,"a":1,"i":"HIDE","x":883,"y":988},"32":{"jn":"天乃 鈴音","jt":"…どこから行く？＠まだ中央区の地理に明るくないから＠ふたりに任せるわ","cn":"……从哪儿走？<br>我还不熟悉中央区的路，<br>就交给你们俩了。","name":"天乃铃音","s":512308,"q":[5123081,5123082,5123083],"l":false,"c":3,"a":2,"i":"HIDE","x":604,"y":1178},"33":{"jn":"日向 茉莉","jt":"また魔女…＠なんで香りがするところに＠いるんだろう？","cn":"又是魔女……<br>为什么有花香的地方，<br>就会有魔女呢？","name":"日向茉莉","s":512309,"q":[5123091,5123092,5123093],"l":false,"c":3,"a":3,"i":"HIDE","x":396,"y":925},"34":{"jn":"加賀見 まさら","jt":"…気になることはあるけれど＠今は、戦いに集中するときね","cn":"……虽说还有些事让我在意，<br>但现在该专心战斗了。","name":"加贺见真良","s":512310,"q":[5123101],"l":false,"c":3,"a":4,"i":"HIDE","x":598,"y":620},"35":{"jn":"日向 華々莉","jt":"…………＠……………………","cn":"…………<br>……………………","name":"日向华华莉","s":512311,"q":[5123111],"l":false,"c":3,"a":5,"i":"HIDE","x":808,"y":345},"36":{"jn":"天乃 鈴音","jt":"ひとりで対処するには危険な敵だわ＠協力して倒しましょう","cn":"这个敌人，一个人对付太危险了。<br>我们合力打倒它吧。","name":"天乃铃音","s":512312,"q":[5123121],"l":false,"c":3,"a":6,"i":"HIDE","x":861,"y":715},"41":{"jn":"日向 華々莉","jt":"“触るな”って言われた“花”…＠触ったらどうなるんだろう…？","cn":"那朵被告诫过“别碰”的“花”……<br>要是碰了，会怎么样呢……？","name":"日向华华莉","s":512313,"q":[5123131],"l":false,"c":4,"a":1,"i":"HIDE","x":1014,"y":511},"42":{"jn":"加賀見 まさら","jt":"…………＠…こういうことだったのね、あいみ","cn":"…………<br>……原来是这么回事啊，爱实。","name":"加贺见真良","s":512314,"q":[5123141,5123142,5123143],"l":false,"c":4,"a":2,"i":"HIDE","x":1257,"y":354},"43":{"jn":"天乃 鈴音","jt":"…うっ…ぐす…＠ツバキ…私…私…………","cn":"……呜……呜呜……<br>椿……我……我…………","name":"天乃铃音","s":512315,"q":[5123151],"l":false,"c":4,"a":3,"i":"HIDE","x":1365,"y":617},"44":{"jn":"日向 茉莉","jt":"…また出たね＠被害が出る前に＠マツリ達でやっつけちゃおう！","cn":"……又出现了呢。<br>趁还没人受伤，<br>茉莉和大家一起把它打倒吧！","name":"日向茉莉","s":512316,"q":[5123161],"l":false,"c":4,"a":4,"i":"HIDE","x":1499,"y":388},"51":{"jn":"加賀見 まさら","jt":"…今はまだ詳しく話せない＠話は魔女を倒して＠“花”に触れたあとよ…","cn":"……现在还没法细说。<br>等打倒魔女、碰过那朵“花”<br>再说吧……","name":"加贺见真良","s":512317,"q":[5123171,5123172,5123173],"l":false,"c":5,"a":1,"i":"HIDE","x":1755,"y":563},"52":{"jn":"粟根 こころ","jt":"…花の香りはこの辺りからだね＠魔女の結界もある…＠まずは魔女を倒そう…","cn":"……花香是从这附近传来的吧。<br>这里也有魔女的结界……<br>先打倒魔女吧……","name":"粟根心","s":512318,"q":[5123181],"l":false,"c":5,"a":2,"i":"HIDE","x":1961,"y":837},"53":{"jn":"加賀見 まさら","jt":"…何が出ても同じよ＠全て倒すだけ…","cn":"……不管出现什么，都一样。<br>全部打倒就是了……","name":"加贺见真良","s":512319,"q":[5123191],"l":false,"c":5,"a":3,"i":"HIDE","x":2112,"y":1025},"61":{"jn":"美琴 椿","jt":"例え…＠スズネの姿を真似ていたとしても＠敵ならば容赦はしません","cn":"就算……<br>模仿的是铃音的模样，<br>只要是敌人，我就不会留情。","name":"美琴椿","s":512320,"q":[5123201,5123202,5123203],"l":false,"c":6,"a":1,"i":"HIDE","x":1840,"y":1184},"62":{"jn":"日向 華々莉","jt":"…うーん、困ったなぁ＠相手をしてる場合じゃないんだけど…＠どうしよっかなぁ…","cn":"……唔，这下伤脑筋了。<br>现在可没工夫应付它……<br>怎么办好呢……","name":"日向华华莉","s":512321,"q":[5123211],"l":false,"c":6,"a":2,"i":"HIDE","x":1609,"y":1261},"71":{"jn":"日向 茉莉","jt":"スズネちゃんとツバキが…＠あんなこと…＠どうして…？","cn":"小铃音和椿……<br>怎么会那样……<br>为什么……？","name":"日向茉莉","s":512351,"q":[5123511,5123512,5123513],"l":true,"c":7,"a":1,"i":"HIDE","x":2039,"y":1499},"72":{"jn":"粟根 こころ","jt":"邪魔をするなら…＠手加減はできない＠どいてもらうよ…！","cn":"要是挡我们的路……<br>我可没法手下留情。<br>让开吧……！","name":"粟根心","s":512352,"q":[5123521],"l":true,"c":7,"a":2,"i":"HIDE","x":1755,"y":1500},"81":{"jn":"常盤 ななか","jt":"…魔女ではない“何か”＠そして、“天乃スズネ”…＠考えるべきことが多いですね…","cn":"……不是魔女的“某种东西”，<br>还有“天乃铃音”……<br>要想清楚的事还真不少……","name":"常盘七香","s":512353,"q":[5123531],"l":true,"c":8,"a":1,"i":"HIDE","x":2633,"y":1531},"82":{"jn":"空穂 夏希","jt":"過去から、来た人…？＠私が思ってる以上に＠ややこしいことになってる…？","cn":"从过去来的人……？<br>事情比我想的<br>还要复杂吗……？","name":"空穗夏希","s":512354,"q":[5123541,5123542,5123543],"l":true,"c":8,"a":2,"i":"HIDE","x":2853,"y":1560},"83":{"jn":"加賀見 まさら","jt":"…あいみ、無事だったのね＠そう…","cn":"……爱实，你没事啊。<br>这样啊……","name":"加贺见真良","s":512355,"q":[5123551],"l":true,"c":8,"a":3,"i":"HIDE","x":2696,"y":1278},"84":{"jn":"加賀見 まさら","jt":"今は、悠長に＠相手をしている場合ではないのに…＠厄介ね","cn":"现在明明没工夫<br>慢慢应付它……<br>真棘手。","name":"加贺见真良","s":512356,"q":[5123561],"l":true,"c":8,"a":4,"i":"HIDE","x":2976,"y":1408},"91":{"jn":"日向 茉莉","jt":"…ホントは怖いよ＠でも、それでも…＠逃げたらダメだって思うから…","cn":"……其实我很害怕。<br>可是，就算这样……<br>我也觉得自己不能逃……","name":"日向茉莉","s":512357,"q":[5123571,5123572,5123573],"l":true,"c":9,"a":1,"i":"HIDE","x":2310,"y":1284},"92":{"jn":"加賀見 まさら","jt":"…また同じ魔女の結界＠ここには何度でも出るのね","cn":"……又是同一个魔女的结界。<br>看来这里会反复出现呢。","name":"加贺见真良","s":512358,"q":[5123581],"l":true,"c":9,"a":2,"i":"HIDE","x":2375,"y":991},"93":{"jn":"日向 茉莉","jt":"どんなことにだって＠マツリは立ち向かうよ…＠だから、ここで負けられない","cn":"不管遇见什么，<br>茉莉都会勇敢面对……<br>所以，我不能在这里输掉。","name":"日向茉莉","s":512359,"q":[5123591],"l":true,"c":9,"a":3,"i":"HIDE","x":2669,"y":965},"101":{"jn":"美琴 椿","jt":"もし…＠辛いことが待っているとしても＠向き合わなければならないときですね","cn":"就算……<br>前面等着我们的事会让人痛苦，<br>现在也该去面对了。","name":"美琴椿","s":512360,"q":[5123601],"l":true,"c":10,"a":1,"i":"HIDE","x":2226,"y":759},"102":{"jn":"美琴 椿","jt":"…貴方達とは戦いたくありません＠でも、互いに譲れないんですね…","cn":"……我不想和你们交手。<br>可我们谁也退让不了，是吗……","name":"美琴椿","s":512361,"q":[5123611],"l":true,"c":10,"a":2,"i":"HIDE","x":2369,"y":489},"103":{"jn":"美琴 椿","jt":"スズネ…カガリ…＠ごめんなさい…＠でも、止まるわけにいきません…","cn":"铃音……华华莉……<br>对不起……<br>可是，我还不能停下……","name":"美琴椿","s":512362,"q":[5123621,5123622,5123623],"l":true,"c":10,"a":3,"i":"HIDE","x":2682,"y":664},"104":{"jn":"美琴 椿","jt":"お互いの情報を整理すれば＠どうすればいいか＠わかるかもしれません…","cn":"把彼此掌握的情报理一理，<br>也许就能知道<br>下一步该怎么做了……","name":"美琴椿","s":512363,"q":[5123631,5123632,5123633],"l":true,"c":10,"a":4,"i":"HIDE","x":2970,"y":589},"105":{"jn":"美琴 椿","jt":"…通してもらいます＠真実を知らなければ＠何も決められませんから","cn":"……请让我过去。<br>不知道真相，<br>我就什么也决定不了。","name":"美琴椿","s":512364,"q":[5123641],"l":true,"c":10,"a":5,"i":"HIDE","x":3086,"y":405},"111":{"jn":"天乃 鈴音","jt":"…私は、もうツバキを失いたくない…＠こんなチャンス…二度とない…＠そうだよね…カガリ…","cn":"……我不想再失去椿了……<br>这样的机会……不会再有第二次……<br>是这样吧……华华莉……","name":"天乃铃音","s":512365,"q":[5123651,5123652,5123653],"l":true,"c":11,"a":1,"i":"HIDE","x":3334,"y":599},"112":{"jn":"美琴 椿","jt":"これが偽りの幸せを守るものなら…＠このままにはしておけません","cn":"如果它守护的<br>是这份虚假的幸福……<br>我就不能坐视不理。","name":"美琴椿","s":512366,"q":[5123661],"l":true,"c":11,"a":2,"i":"HIDE","x":3533,"y":702},"121":{"jn":"美琴 椿","jt":"私は、この子達を信じている＠負けるわけにはいきません","cn":"我相信这些孩子。<br>我不能输。","name":"美琴椿","s":512367,"q":[5123671],"l":true,"c":12,"a":1,"i":"HIDE","x":3176,"y":803},"131":{"jn":"美琴 椿","jt":"…どうか強く生きて＠素敵な未来を手にしてくださいね＠私の大切な子達…","cn":"……请你们坚强地活下去，<br>亲手抓住美好的未来。<br>我珍爱的孩子们……","name":"美琴椿","s":512368,"q":[5123681],"l":true,"c":13,"a":1,"i":"HIDE","x":3328,"y":1186},"132":{"jn":"常盤 ななか","jt":"これにて終幕＠…と、思いたいですね","cn":"至此，落幕了。<br>……但愿如此。","name":"常盘七香","s":512369,"q":[5123691,5123692,5123693],"l":true,"c":13,"a":2,"i":"HIDE","x":3530,"y":1424},"133":{"jn":"日向 華々莉","jt":"そして、魔法少女たちは＠幸せに暮らしました！＠…なーんてうまくいくわけないでしょ","cn":"从此，魔法少女们<br>过上了幸福的生活！<br>……才怪，哪有那么顺利。","name":"日向华华莉","s":512370,"q":[5123701,5123702,5123703],"l":true,"c":13,"a":3,"i":"HIDE","x":3225,"y":1577}},ch1123={"512322":{"s":512322,"q":[5123221,5123222,5123223],"l":false,"a":1,"x":1867,"y":319,"err":3,"bg":"21132","cn":"不知为什么……\n内心如此平静，\n感觉真是久违了呢……","name":"天乃铃音","ja":"何故かしらね…\nこんなに穏やかな気持ちになるのは\nとても久しぶりな気がするの…","jaName":"天乃　鈴音","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_050.exp.json","id":403101,"motion":300,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512323":{"s":512323,"q":[5123231,5123232,5123233],"l":false,"a":2,"x":2069,"y":319,"err":3,"bg":"21132","cn":"转学啊……真是经典桥段呢……\n那样的情境也……\n呵呵呵……","name":"江利爱实","ja":"転校かぁ…テンプレだよねぇ…\nそういうシチュエーションも…\nふふふっ…","jaName":"江利　あいみ","actor":{"cheek":1,"eyeClose":0,"face":"mtn_ex_011.exp.json","id":302301,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512324":{"s":512324,"q":[5123241,5123242,5123243],"l":false,"a":3,"x":2271,"y":319,"err":3,"bg":"21132","cn":"搬到陌生的城市去，\n会是什么感觉呢？\n只要有家人在一起，就不害怕……吗……","name":"粟根心","ja":"知らない町に引っ越すって\nどんな感じなんだろう？\n家族が一緒なら怖くない、のかなぁ…","jaName":"粟根　こころ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_050.exp.json","id":301601,"motion":200,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512325":{"s":512325,"q":[5123251,5123252,5123253],"l":false,"a":4,"x":2473,"y":319,"err":3,"bg":"21132","cn":"当魔法少女的时间久了，\n好的相遇和坏的相遇都会经历。\n无论哪一种，我都想好好珍惜。","name":"美琴椿","ja":"長い間、魔法少女をやっていると\nよい出会いも悪い出会いもあります\n私はどの出会いも大切にしたいんです","jaName":"美琴　椿","actor":{"cheek":0,"eyeClose":1,"face":"mtn_ex_010.exp.json","id":403600,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512371":{"s":512371,"q":[5123711,5123712,5123713],"l":true,"a":5,"x":2695,"y":1780,"err":3,"bg":"14103","cn":"如果大家能快快乐乐地\n笑着生活……\n我觉得，那一定很幸福。","name":"日向茉莉","ja":"みんなで楽しく\n笑って暮らせたら…\nとっても幸せだって思うよ","jaName":"日向　茉莉","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_011.exp.json","id":403200,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512372":{"s":512372,"q":[5123721,5123722,5123723],"l":true,"a":6,"x":2895,"y":1780,"err":3,"bg":"14103","cn":"为了帮助大家，\n得做些力所能及的事……！","name":"空穗夏希","ja":"みんなを助けるために\nできることをやらないと…！","jaName":"空穂　夏希","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_030.exp.json","id":300200,"motion":200,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512373":{"s":512373,"q":[5123731,5123732,5123733],"l":true,"a":7,"x":3095,"y":1780,"err":3,"bg":"14103","cn":"……这座城市始终风波不断，\n也可以认为……是有“某个人”的意志\n在起作用呢。","name":"常盘七香","ja":"…この町で騒動が絶えないのは\n“誰か”の意志が働いている\n…とも考えられますね","jaName":"常盤　ななか","actor":{"cheek":-1,"eyeClose":0,"face":"mtn_ex_020.exp.json","id":300500,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512374":{"s":512374,"q":[5123741,5123742,5123743],"l":true,"a":8,"x":3295,"y":1780,"err":3,"bg":"14103","cn":"……打倒敌人，\n仅此而已。","name":"加贺见真良","ja":"…敵は倒す\nそれだけよ","jaName":"加賀見　まさら","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_020.exp.json","id":302900,"motion":400,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"512375":{"s":512375,"q":[5123751,5123752,5123753],"l":true,"a":9,"x":3495,"y":1780,"err":3,"bg":"14103","cn":"……都说时间久了，痛苦就会淡去，\n可是……\n在不经意的时候，还是会痛呢……","name":"日向华华莉","ja":"…時間が経てば痛みは薄れる\nっていうけど…\nふとしたときに、痛むよねぇ…","jaName":"日向　華々莉","actor":{"cheek":1,"eyeClose":1,"face":"mtn_ex_030.exp.json","id":403700,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}}};
 // These two original maps reuse numeric point IDs. An owned row that explicitly
 // names opposite editions at its two levels is not a second copy of either point.
 // Only recognize original inner section, ID and coordinates shared by the pair.
 function crossed1101and1129Point(w,owner){
  var p=w&&w.point,k=w&&w.pointId;
  if(!p||w.userId!==owner||!Number.isSafeInteger(k)||k<1||p.pointId!==k||!Number.isSafeInteger(p.sectionId))return false;
  var dep=db1129[k],rebel;
  if(!dep)return false;
  if(w.eventId===1129&&p.eventId===1101){
   rebel=rebel1101Catalog[p.sectionId];
   return !!(rebel&&rebel.pid===k&&rebel.xy&&p.pointX===rebel.xy[0]&&p.pointY===rebel.xy[1]);
  }
  return w.eventId===1101&&p.eventId===1129&&dep.s===p.sectionId&&p.pointX===dep.x&&p.pointY===dep.y&&
   Object.keys(rebel1101Catalog).some(function(s){return rebel1101Catalog[s].pid===k;});
 }
 function recordedMapInstant(t){
   if(typeof t!=='string')return null;
   var m=/^(\d{4})([-/])(\d\d)\2(\d\d)[ T](\d\d):(\d\d):(\d\d)(?:\.(\d{1,9}))?(?:Z|([+-])(\d\d):?(\d\d))?$/.exec(t);
   if(!m||m[0]!==t||+m[1]<1000||+m[3]<1||+m[3]>12||+m[4]<1||+m[5]>23||+m[6]>59||+m[7]>59||m[9]&&(+m[10]>23||+m[11]>59))return null;
   var ms=Date.UTC(+m[1],+m[3]-1,+m[4],+m[5],+m[6],+m[7]);
   if(new Date(ms).getUTCDate()!==+m[4])return null;
   var off=m[9]?(m[9]==='-'?-1:1)*(60*(+m[10])+(+m[11])):(t.charAt(t.length-1)==='Z'?0:540);
   return [ms-off*60000,Number(((m[8]||'')+'000000000').slice(0,9))];
  }
 function recordedMapTime(t,stamp,earliest){
   var p=recordedMapInstant(t);
   if(!p||earliest&&p[0]<Clock.parse(earliest)-540*60000)return false;
   var diff=p[0]-(Clock.parse(stamp)-540*60000);
   return diff<0||diff===0&&p[1]===0;
  }
 function displayHistoricalRaid(profile,method,path,params,stamp,edition,db1129,ch1129,start,end,cut,capKey){
  if(path!=='/magica/api/page/EventSingleRaidTop'||!profile||!profile.contentClock||profile.contentClock.mode!=='historical'||(profile.activityOverride||{}).ordinarySelectionId==='none'||typeof stamp!=='string'||stamp<start||stamp>end||params.eventId!=null&&String(params.eventId)!==String(edition)||params.regularEventId!=null)return null;
  if(method!=='POST'&&method!=='GET')return {status:405,body:{resultCode:'error',errorCode:'historical_display_read_only'}};
  var st=profile.state,owner=st&&st.gameUser&&st.gameUser.userId,partial=false,any=false,ids={},bySec={},byQuest={},out=[],late=cut!=null&&stamp>=cut;
  if(typeof owner!=='string'||!owner)return {status:409,body:{resultCode:'error',errorCode:'historical_display_no_owner'}};
  Object.keys(db1129).forEach(function(k){var m=db1129[k];bySec[m.s]=+k;m.q.forEach(function(id){byQuest[id]=+k;});});
  Object.keys(ch1129).forEach(function(key){var m=ch1129[key];bySec[m.s]='C'+m.a;m.q.forEach(function(id){byQuest[id]='C'+m.a;});});
  var ownedC={},challengeIds={},allIds={};
  // Imported state can include another player's rows for these exact same map ids.
  // Unknown ownership still follows the original incomplete-data checks.
  function otherPlayer(row){return row&&typeof row.userId==='string'&&row.userId.length>0&&row.userId!==owner;}
  // Native timestamps are Japan civil time; a serializer can provide an explicit offset.
  // A timestamp alone is weaker evidence than a saved CLEAR flag.
  function completedBy(t,earliest){return recordedMapTime(t,stamp,earliest);}
  function rows(name){var x=st[name];if(x==null)return [];if(!Array.isArray(x)){partial=true;return [];}return x;}
  function sourceIs(p,n,t,cn,ct){function words(x){return String(x).replace(/[\s　]+/g,'');}function line(x){return String(x).replace(/<br\s*\/?>|＠|\r|\n/gi,'');}
   return (!p||p.displayCharaName==null||[words(n),words(cn)].indexOf(words(p.displayCharaName))>=0)&&(!p||p.displayCharaMessage==null||[line(t),line(ct)].indexOf(line(p.displayCharaMessage))>=0);}
  function tracked(x){return x&&(+x.eventId===edition||x.point&&+x.point.eventId===edition);}
  var crossedEditionPoint=false;
  var sections={},quests={};
  function collect(list,field,key,table,dest){
   rows(list).forEach(function(x){
    if(!x||otherPlayer(x))return;var id=x[field],master=x[key],k=table[id];
    if(!k&&!(+x.eventId===edition||master&&+master.eventId===edition))return;
    any=true;if(!k)return;var m=db1129[k]||ch1129[key==='section'?id:-1]||Object.keys(ch1129).map(function(n){return ch1129[n];}).find(function(g){return 'C'+g.a===k;});
    if(x.userId!==owner||typeof id!=='number'||x.eventId!=null&&x.eventId!==edition||master&&(master[field]!==id||master.eventId!==edition||master.sectionId!==m.s)||dest[id]!==undefined){dest[id]=null;partial=true;return;}
    dest[id]=x;
   });
  }
  collect('userSectionList','sectionId','section',bySec,sections);collect('userQuestBattleList','questBattleId','questBattle',byQuest,quests);
  rows('userEventSingleRaidPointList').forEach(function(x){if(!tracked(x)||otherPlayer(x))return;any=true;var k=x.pointId,m=db1129[k],p=x.point,cm=p&&ch1129[p.sectionId];
   if(edition===1129&&crossed1101and1129Point(x,owner)){crossedEditionPoint=true;return;}
   if(!Number.isSafeInteger(k)||k<1){partial=true;return;}
   allIds[k]=(allIds[k]||0)+1;
   if(cm){if(ownedC[cm.s]!==undefined||m||x.eventId!==edition||x.userId!==owner||p.eventId!==edition||p.pointId!==k||(!sourceIs(p,cm.jaName,cm.ja,cm.name,cm.cn)&&!((edition===1158||edition===1102)&&sourceIs(p,({2:'メリッサ・ド・ヴィニョル',3:'エリザ・ツェリスカ',6:'タルト'})[cm.a]||cm.jaName,cm.ja,cm.name,cm.cn)))||p.pointType!=='CHALLENGE'||p.areaSubNo!==cm.a||!Number.isSafeInteger(p.pointX)||!Number.isSafeInteger(p.pointY)||((edition===1158||edition===1102||edition===1096)&&(p.pointX<0||p.pointX>=2048||p.pointY<0||p.pointY>=4096||typeof p.displayCharaMessage!=='string'||typeof p.displayCharaName!=='string'))||(edition!==1102&&cm.x!==null&&(Math.abs(p.pointX-cm.x)>cm.err||Math.abs(p.pointY-cm.y)>cm.err))){partial=true;ownedC[cm.s]=null;return;}ownedC[cm.s]=x;return;}
   if(!m){partial=true;return;}if(ids[k]!==undefined||x.userId!==owner||x.eventId!==edition||typeof k!=='number'||x.point&&(x.point.eventId!==edition||x.point.pointId!==k||x.point.sectionId!==m.s||x.point.pointX!==m.x||x.point.pointY!==m.y||!sourceIs(x.point,m.jn,m.jt,m.name,m.cn))){ids[k]=null;partial=true;return;}ids[k]=x;
  });
  if(st.userEventSingleRaid&&st.userEventSingleRaid.eventId===edition&&!otherPlayer(st.userEventSingleRaid))any=true;
  ['userEventSingleRaidList','userEventSingleRaidChallengeList'].forEach(function(n){if(rows(n).some(function(x){return tracked(x)&&!otherPlayer(x);}))any=true;});
  function nanohaSavedLevels(m,x){
   if(edition===1096&&m.s===509605&&x&&x.status==='NEW'&&profile.offlineNanoha1096First&&profile.offlineNanoha1096First.owner===owner&&profile.offlineNanoha1096First.area21&&profile.offlineNanoha1096First.area21.next===true&&sections[m.s]&&sections[m.s].canPlay===true&&!m.q.some(function(id){return !!quests[id];}))return true;
   if(edition===1096&&m.s===509604&&x&&x.status==='NEW'&&profile.offlineNanoha1096First&&profile.offlineNanoha1096First.owner===owner&&profile.offlineNanoha1096First.area12&&profile.offlineNanoha1096First.area12.next===true&&sections[m.s]&&sections[m.s].canPlay===true&&!quests[5096041])return true;
   if(edition===1096&&m.s===509602&&x&&(x.status==='NEW'||x.status==='CLEAR')&&profile.offlineNanoha1096First&&profile.offlineNanoha1096First.owner===owner&&profile.offlineNanoha1096First.next===true&&sections[m.s]&&sections[m.s].canPlay===true&&!quests[5096021])return true;
   if(m.q.every(function(id){return !!quests[id];})||sparseSavedMapClear(m,x))return true;
   if(edition!==1096||x&&(x.userId!==owner||x.eventId!==1096||['NEW','CLEAR'].indexOf(x.status)<0)||m.q.length!==3||
      !(m.kind==='LARGE'||m.kind==='SMALL'||m.a&&ch1129[m.s]===m))return false;
   var playable=false,cleared=false,sec=sections[m.s];
   if(!sec||sec.canPlay!==true||x&&x.status==='NEW'&&sec.cleared===true||x&&x.status==='CLEAR'&&sec.cleared===false)return false;
   for(var j=0;j<m.q.length;j++){
    var id=m.q[j],z=quests[id];if(z===undefined)continue;
    if(!z||z.sectionId!=null&&z.sectionId!==m.s||z.canPlay!=null&&typeof z.canPlay!=='boolean'||z.cleared!=null&&typeof z.cleared!=='boolean'||z.cleared===true&&(z.canPlay===false||x&&x.status==='NEW'))return false;
    if(z.canPlay===true){playable=true;if(z.cleared===true)cleared=true;}
   }
   return playable&&(x&&x.status==='NEW'||cleared);
  }
  // 1123: a cleared 6-1 difficulty can expose the second half, but a later
  // first clear, or a different area in this same owner's import, is not that win.
  // A later replay does not erase an already witnessed first clear.
  // 1123 has three independent witnesses (point, section, difficulty).
  // An undated legacy flag is not a licence to ignore a date on that same row.
  function existedAtMap(r){return !r||r.createdAt==null||completedBy(r.createdAt,null);}
  function flowerRowWin(r,lo){
   if(!r||!existedAtMap(r))return false;
   if(r.clearedAt==null)return true;
   if(!completedBy(r.clearedAt,lo))return false;
   var b=recordedMapInstant(r.createdAt),w=recordedMapInstant(r.clearedAt);
   return !b||b[0]<w[0]||b[0]===w[0]&&b[1]<=w[1];
  }
  // Existing detail pages only: current rank, not the last state of all three.
  // Never turn a later replay into an early victory or cancel an earlier dated win.
  function mapRankAt(m,q,index){
   if(!q||!existedAtMap(q)||q.sectionId!=null&&q.sectionId!==m.s||
      q.sectionIndex!=null&&q.sectionIndex!==index+1||
      q.questBattle&&(q.questBattle.userId!=null&&q.questBattle.userId!==owner||
        q.questBattle.sectionIndex!=null&&q.questBattle.sectionIndex!==index+1))return {};
   if(q.cleared!==true)return q;
   var first=q.firstClearedAt!=null?q.firstClearedAt:q.clearedAt,last=q.lastClearedAt;
   if(first==null&&last==null)return q;
   var lo=m.l&&cut?cut:start,win=first!=null?first:last,unknown={canPlay:q.canPlay};
   if(q.canPlay!=null&&q.canPlay!==true||q.clearCount!=null&&(!Number.isSafeInteger(q.clearCount)||q.clearCount<1)||
      !completedBy(win,lo))return unknown;
   var b=recordedMapInstant(q.createdAt),w=recordedMapInstant(win),l=recordedMapInstant(last);
   function cmp(a,z){return a[0]-z[0]||a[1]-z[1];}
   if(b&&cmp(b,w)>0||last!=null&&(!l||cmp(l,w)<0||q.clearCount===1&&cmp(l,w)!==0))return unknown;
   return q;
  }
  function flowerSixIdentity(q,i){return !!q&&q.questBattleId===5123201+i&&(q.sectionId==null||q.sectionId===512320)&&(q.sectionIndex==null||q.sectionIndex===i+1)&&(!q.questBattle||q.questBattle.sectionIndex==null||q.questBattle.sectionIndex===i+1);}
  function flowerSixWin(q,index){
   if(!flowerSixIdentity(q,index)||q.cleared!==true||q.canPlay!=null&&q.canPlay!==true||
      q.clearCount!=null&&(!Number.isSafeInteger(q.clearCount)||q.clearCount<1))return false;
   if(mapRankAt(db1129[61],q,index).cleared!==true)return false;
   var f=q.firstClearedAt!=null?q.firstClearedAt:q.clearedAt,l=q.lastClearedAt;
   if(f!=null&&!completedBy(f,start)||l!=null&&!recordedMapTime(l,f!=null?end:stamp,start))return false;
   if(f!=null&&l!=null){
    // Both values already passed the strict civil/ISO/offset range checks.
    function ordered(s){var m=/^(....).(..).(..)[ T](..):(..):(..)(?:\.(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?$/.exec(s);
     var z=m[8],off=!z?540:z==='Z'?0:(z[0]==='-'?-1:1)*(60*(+z.slice(1,3))+(+z.slice(-2)));
     return [Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6])-off*60000,Number(((m[7]||'')+'000000000').slice(0,9))];}
    var aa=ordered(f),bb=ordered(l);if(aa[0]>bb[0]||aa[0]===bb[0]&&aa[1]>bb[1])return false;
    if(q.clearCount===1&&(aa[0]!==bb[0]||aa[1]!==bb[1]))return false;
   }
   return true;
  }
  var afterSix=false,sixQuestWon=false;
  if(edition===1123&&sections[512320]&&existedAtMap(sections[512320])&&sections[512320].canPlay===true&&ids[61]&&(ids[61].sectionId==null||ids[61].sectionId===512320)&&allIds[61]===1&&['NEW','CLEAR'].indexOf(ids[61].status)>=0){
   var edge=db1129[61],q6=edge.q.map(function(k){return quests[k];});
   // The contemporary 1123 recording shows 7-1 NEW with only the first 6-1 diamond lit.
   // Later difficulties may have no row in a partial save. Null denotes a rejected/conflicting row, not an absent one.
   sixQuestWon=q6.every(function(q){return q!==null;})&&q6.some(function(q,i){return (i===0||q&&q.canPlay===true)&&flowerSixWin(q,i);});
   afterSix=sixQuestWon||q6.every(Boolean)&&(ids[61].status==='CLEAR'&&flowerRowWin(ids[61],start)||
     sections[512320].cleared===true&&flowerRowWin(sections[512320],start)||q6.some(flowerSixWin));}
  // 1123's publisher opens the later chapter after ANY 6-1 difficulty.
  // A dated, owned win can survive an import without the map point. This
  // attests access to 6-1, not that its area mission or any other rank cleared.
  var sixLevels=[false,false,false];
  function recoveredFlowerSix(){
    if(edition!==1123||partial||allIds[61])return false;
    var m=db1129[61],sec=sections[512320];
    if(!m||m.s!==512320||m.q.length!==3||!sec||!existedAtMap(sec)||sec.userId!==owner||sec.canPlay!==true||
       sec.section&&sec.section.userId!=null&&sec.section.userId!==owner)return false;
    // A disagreeing own point or nested identity is not an absent point.
    if(rows('userEventSingleRaidPointList').some(function(x){if(!x||otherPlayer(x))return false;
      var v=x.point||{};return x.sectionId===512320||v.sectionId===512320||
        (tracked(x)||x.eventId==null&&v.eventId==null)&&(x.pointId===61||v.pointId===61);}))return false;
    if(rows('userQuestBattleList').some(function(x){var q=x&&x.questBattle;
      return x&&!otherPlayer(x)&&q&&m.q.indexOf(q.questBattleId)>=0&&q.questBattleId!==x.questBattleId;}))return false;
    if(rows('userSectionList').some(function(x){return x&&!otherPlayer(x)&&x.section&&x.section.sectionId===512320&&x.sectionId!==512320;}))return false;
    for(var j=0;j<3;j++){var z=quests[m.q[j]];if(z===undefined)continue;
      if(!z||z.userId!==owner||!flowerSixIdentity(z,j)||z.questBattle&&z.questBattle.userId!=null&&z.questBattle.userId!==owner||
         z.canPlay!=null&&typeof z.canPlay!=='boolean'||z.cleared!=null&&typeof z.cleared!=='boolean'||
         z.cleared===true&&z.canPlay===false)return false;
      sixLevels[j]=z.canPlay===true&&(z.firstClearedAt!=null||z.lastClearedAt!=null)&&flowerSixWin(z,j);
    }return sixLevels.some(function(v){return v;});
  }
  var sixFromSave=recoveredFlowerSix();
  if(sixFromSave)afterSix=true; // Do not synthesize 7-1 NEW off a missing map point.
  var legendEdition=edition===1102||edition===1158,gateId=legendEdition?db1129[73].s:0,afterSeven=false;
  // On the original Jeanne and Dependence Blue maps clearedAt is the clear marker; completedAt
  // marks a different condition (area missions). Never infer NEW from a save.
  var sourcePartial=partial; // Keep ambiguous imported identities fail-closed; a later, local display omission belongs to that point alone.
  if(crossedEditionPoint)partial=true; // Report incomplete and disable inference, but retain independent saved status evidence.
  // A Jeanne or Dependence Blue point already cleared by this player can still be viewed when an
  // import retains only some difficulty rows. Other difficulties remain unknown.
  // The original SingleRaid client populates a challenge from the returned owner's
  // quest masters, by sectionIndex. canPlay on a non-boss row is assigned by the
  // view; its absence in a native response is not a lock. This exception covers
  // NEW, explicitly uncleared Legend challenges only, never battle admission.
  function legendNewRanks(m,x){
   if(!legendEdition||sourcePartial||!m||ch1129[m.s]!==m||m.q.length!==3||
      !x||ownedC[m.s]!==x||allIds[x.pointId]!==1||x.status!=='NEW'||x.clearedAt!=null||
      x.createdAt!=null&&!completedBy(x.createdAt,null))return null;
   var sec=sections[m.s],native=sec&&sec.section,ids=[],open=false;
   if(!native||sec.userId!==owner||sec.canPlay!==true||sec.cleared!==false||
      sec.clearedAt!=null||sec.createdAt!=null&&!completedBy(sec.createdAt,null)||
      native.sectionId!==m.s||native.eventId!==edition||native.questType!=='SINGLERAID'||
      native.userId!=null&&native.userId!==owner||native.openDate!=null&&!completedBy(native.openDate,null))return null;
   if(rows('userQuestBattleList').some(function(z){var n=z&&z.questBattle;
    return z&&!otherPlayer(z)&&n&&m.q.indexOf(n.questBattleId)>=0&&z.questBattleId!==n.questBattleId;}))return null;
   if(rows('userSectionList').some(function(z){return z&&!otherPlayer(z)&&z.section&&z.section.sectionId===m.s&&z.sectionId!==m.s;}))return null;
   for(var j=0;j<m.q.length;j++){
    var id=m.q[j],q=quests[id];if(q===undefined)continue;
    if(!q||q.userId!==owner||q.sectionId!=null&&q.sectionId!==m.s||q.sectionIndex!=null&&q.sectionIndex!==j+1||
       q.cleared!==false||q.clearCount!=null&&q.clearCount!==0||q.clearedAt!=null||q.firstClearedAt!=null||q.lastClearedAt!=null||
       q.createdAt!=null&&!completedBy(q.createdAt,null)||
       Object.prototype.hasOwnProperty.call(q,'canPlay')&&typeof q.canPlay!=='boolean')return null;
    var master=q.questBattle;
    if(!master||master.eventId!==edition||master.sectionId!==m.s||master.questBattleId!==id||
       master.sectionIndex!==j+1||master.bossFlag!==false||master.userId!=null&&master.userId!==owner)return null;
    ids.push(id);if(q.canPlay!==false)open=true;
   }
   return open?ids:null;
  }
  function sparseSavedMapClear(m,x){
   if(!(legendEdition||edition===1129&&!crossedEditionPoint)||sourcePartial||!m||m.q.length!==3||!x||x.userId!==owner||x.eventId!==edition||allIds[x.pointId]!==1)return false;
   var section=sections[m.s],owned=false,sparse=false;
   if(!section||section.canPlay!==true||section.cleared!==true)return false;
   if(Object.prototype.hasOwnProperty.call(x,'status')?x.status!=='CLEAR':!completedBy(x.clearedAt,m.l&&cut?cut:start))return false;
   if(x.clearedAt!=null&&!completedBy(x.clearedAt,m.l&&cut?cut:start))return false;
   for(var j=0;j<m.q.length;j++){
    var z=quests[m.q[j]];
    if(z===undefined){sparse=true;continue;}
    if(!z||z.userId!==owner||z.sectionId!=null&&z.sectionId!==m.s||typeof z.canPlay!=='boolean'||typeof z.cleared!=='boolean'||z.cleared&&!z.canPlay)return false;
    if(z.canPlay&&z.cleared)owned=true;
   }
   return sparse&&owned;
  }
  // Only new, owned 1096 chapter-one receipts carry paired civil/receipt times.
  // Genuine event-era native dates are preferred. Unpaired legacy saves are not migrated.
  function nano1096Time(x,kind,noReplay){
    if(edition!==1096||!x||x.eventId!==1096||x.userId!==owner||!x.point)return null;
    var pid=x.pointId,born=kind==='openedNext',source=born?(pid===12?11:pid===21?12:pid===22?21:0):pid;
    if(source!==11&&source!==12&&source!==21||source===21&&kind==='objective'||x.point.sectionId!==({11:509601,12:509602,21:509604,22:509605})[pid])return null;
    var base=profile.offlineNanoha1096First,ledger=source===11?base:base&&(source===12?base.area12:base.area21),from=ids[source];
    if(!base||base.owner!==owner||base.policy!=='nanoha-first-v1'||!ledger||ledger.owner!==owner||
       source===12&&ledger.policy!=='area12-damage-v1'||source===21&&ledger.policy!=='area21-kills-v1'||!from||from.userId!==owner||from.eventId!==1096||!from.point||
       from.point.sectionId!==({11:509601,12:509602,21:509604})[source])return null;
    var nativeTime=kind==='firstClear'?x.clearedAt:born?x.createdAt:x.completedAt;
    if(recordedMapTime(nativeTime,end,start))return nativeTime;
    var w=ledger.cn1096MapTimes&&ledger.cn1096MapTimes[kind];
    function stampOK(v,requireStart){
     if(!v||v.event!==1096||v.owner!==owner||v.point!==pid||typeof v.receipt!=='string'||!recordedMapInstant(v.receipt))return false;
     if(!requireStart&&recordedMapTime(v.at,end,start))return true;
     if(!(source===11?v.paidQuest===5096011:source===12?v.paidQuest===5096021:v.paidQuest>=5096041&&v.paidQuest<=5096043)||
        typeof v.paidId!=='string'||!v.paidId||!Number.isSafeInteger(v.selected)||!Number.isSafeInteger(v.anchor)||
        !Number.isSafeInteger(v.wallMs)||v.wallMs<v.selected)return false;
     var ms=v.anchor+(v.wallMs-v.selected);return Number.isSafeInteger(ms)&&ms>=Date.UTC(2020,3,22,17)&&ms<Date.UTC(2100,0,1)&&
       v.wallMs>=0&&v.wallMs<Date.UTC(2100,0,1)&&Clock.format(v.wallMs)===v.receipt&&Clock.format(ms)===v.at;
    }
    if(!stampOK(w,false))return null;
    if(born){if(ledger.next!==true||from.point.connectPointId!==pid||w.receipt!==from.clearedAt&&w.receipt!==from.completedAt)return null;}
    else if(w.receipt!==nativeTime)return null;
    if(kind==='objective'&&(from.missionCount!==(source===11?8:32000)||ledger.count!==from.missionCount))return null;
    var rp=w.replay;
    return !noReplay&&stampOK(rp,true)&&recordedMapTime(rp.at,end,start)&&rp.at<w.at&&rp.receipt>=w.receipt?rp.at:w.at;
  }
  function nano1096Due(x){var at=nano1096Time(x,'objective'),a=profile.offlineNanoha1096First,ledger=x.pointId===11?a:a&&a.area12;return at?completedBy(at,start):!(ledger&&ledger.cn1096MapTimes&&Object.prototype.hasOwnProperty.call(ledger.cn1096MapTimes,'objective'));}
  // 8-1 and 8-2 retain their own records. An adjacent point is not a clock.
  // For a conflicting NEW, preserve the original projection (including rank).
  function jeanneEntryConsistent(m,x,q){
   if(!x||x.status!=='NEW'||(m!==db1129[81]&&m!==db1129[82]))return true;
   var sec=sections[m.s];
   function same(row){
    return row&&(row.userId==null||row.userId===owner)&&
     (row.eventId==null||row.eventId===edition)&&(row.sectionId==null||row.sectionId===m.s);
   }
   function aligned(row){
    return same(row)&&(row.clearCount==null||row.clearCount===0)&&row.completed!==true&&
     row.rewardDone!==true&&row.cleared!==true&&
     row.missionStatus1!=='CLEARED'&&row.missionStatus2!=='CLEARED'&&row.missionStatus3!=='CLEARED';
   }
   // The edition includes its final civil second. Playback still compares
   // the exact instant, including any nonzero fractional tail.
   function localDate(v){return v==null||recordedMapTime(v,stamp,cut)||archivePendingMoment(v,stamp,cut,end);}
   return aligned(x)&&same(sec)&&same(q)&&(!x.point||same(x.point))&&
    (!sec.section||same(sec.section))&&(!q.questBattle||same(q.questBattle)&&
      (q.questBattle.sectionIndex==null||q.questBattle.sectionIndex===1))&&
    (q.sectionIndex==null||q.sectionIndex===1)&&
    (sec.cleared!==false||aligned(sec))&&(q.cleared!==false||aligned(q))&&
    localDate(sec.createdAt)&&localDate(q.createdAt);
  }
  // A corrupt timestamp is not a future timestamp. Preserve this rank's
  // existing projection rather than suppressing a known win or playability.
  function jeanneRankDates(q){
   var a=recordedMapInstant(q.createdAt),f=recordedMapInstant(q.firstClearedAt),
       c=recordedMapInstant(q.clearedAt),l=recordedMapInstant(q.lastClearedAt);
   function after(x,y){return x&&y&&(x[0]>y[0]||x[0]===y[0]&&x[1]>y[1]);}
   if(q.createdAt!=null&&!a||q.firstClearedAt!=null&&!f||q.clearedAt!=null&&!c||q.lastClearedAt!=null&&!l)return false;
   // An uncleared rank still uses its own creation time, not a stray win field.
   if(q.cleared!==true)return !!a;
   if(after(a,f)||after(a,c)||after(a,l)||after(f,l)||after(c,l)||after(f,c))return false;
   if(q.clearCount===1&&(after(l,f)||after(l,c)||after(c,f)))return false;
   return !!(a||f||c||l);
  }
  function laterJeanneEntry(m,x){
   if(!legendEdition||!x||x.status!=='NEW'||(m!==db1129[81]&&m!==db1129[82])||
      m.q.length!==1||x.createdAt!=null||x.completedAt!=null||x.clearedAt!=null)return false;
   var sec=sections[m.s],q=quests[m.q[0]];
   return jeanneEntryConsistent(m,x,q)&&sec.canPlay===true&&q.canPlay===true&&
    sec.cleared===false&&q.cleared===false&&sec.clearedAt==null&&q.clearedAt==null&&
    q.firstClearedAt==null&&q.lastClearedAt==null&&!existedAtMap(sec)&&!existedAtMap(q);
  }
  function savedStatus(x,m){
   if(laterJeanneEntry(m,x))return null;
   if(edition===1123&&x){
    if(!existedAtMap(x)||!existedAtMap(sections[m.s]))return null;
    if(x.status==='CLEAR'&&!flowerRowWin(x,m.l&&cut?cut:start))return null;
   }
   if(legendEdition&&ch1129[m.s]===m&&!existedAtMap(sections[m.s]))return null;
   if(edition===1096&&x){
    var opened=nano1096Time(x,'openedNext'),cleared=nano1096Time(x,'firstClear');
    if(opened&&!completedBy(opened,start))return null;
    if(x.status==='CLEAR'&&cleared&&!completedBy(cleared,start)){
      // NEW only when that was the saved state immediately before this first win.
      return cleared!==x.clearedAt?'NEW':null;
    }
   }
   // These archives store the latest point status, not necessarily the status at the selected time.
   // On Jeanne, a single remaining quest in 7-3 / 8-1 can also disprove an early CLEAR. Never fabricate NEW.
   if((legendEdition||edition===1129)&&x){
    var born=x.createdAt,won=x.clearedAt;
    if(born!=null&&!completedBy(born,null))return null;
    if(legendEdition&&(m.s===gateId||m.s===db1129[81].s)&&(x.status==='CLEAR'||!Object.prototype.hasOwnProperty.call(x,'status'))&&!legendResultPossible(m))return null;
    if(won!=null&&(x.status==='CLEAR'||!Object.prototype.hasOwnProperty.call(x,'status'))){
     if(!completedBy(won,m.l&&cut?cut:start))return null;
     if(born!=null){
      var b=recordedMapInstant(born),w=recordedMapInstant(won);
      if(b[0]>w[0]||b[0]===w[0]&&b[1]>w[1])return null;
     }
    }
   }
   if(!x||!(legendEdition||edition===1129)||Object.prototype.hasOwnProperty.call(x,'status'))return x&&x.status;
   var sec=sections[m.s];
   if(sourcePartial||!completedBy(x.clearedAt,m.l&&cut?cut:start)||!sec||sec.canPlay!==true||sec.cleared===false)return null;
   var q=m.q.map(function(id){return quests[id];});
   return (q.length&&q.every(Boolean)&&q.some(function(v){return v.canPlay===true&&v.cleared===true;})||sparseSavedMapClear(m,x))?'CLEAR':null;
  }
  // Only the single-quest 7-3 / 8-1 entries in the two Legend maps. Where a
  // timestamp is absent, keep the established legacy flag; do not use mission
  // completion or the time of the latest replay to replace a known first win.
  function legendResultPossible(m){
   var lo=m.l&&cut?cut:start,sec=sections[m.s],q=quests[m.q[0]];
   if(sec&&(sec.createdAt!=null&&!completedBy(sec.createdAt,null)||sec.clearedAt!=null&&!completedBy(sec.clearedAt,lo)))return false;
   if(!q)return true; // Missing/invalid identity is handled by the caller's own row checks.
   if(q.createdAt!=null&&!completedBy(q.createdAt,null)||q.clearedAt!=null&&!completedBy(q.clearedAt,lo))return false;
   var first=q.firstClearedAt,last=q.lastClearedAt;
   if(first!=null&&!completedBy(first,lo)||first==null&&last!=null&&!completedBy(last,lo))return false;
   if(first!=null&&last!=null){
    var f=recordedMapInstant(first),l=recordedMapInstant(last);
    if(!l||f[0]>l[0]||f[0]===l[0]&&f[1]>l[1]||q.clearCount===1&&(f[0]!==l[0]||f[1]!==l[1]))return false;
   }
   return true;
  }
  if(legendEdition&&ids[73]&&allIds[73]===1&&sections[gateId]&&sections[gateId].canPlay===true&&['NEW','CLEAR'].indexOf(savedStatus(ids[73],db1129[73]))>=0){
    var finalQuest=db1129[73].q.map(function(id){return quests[id];});afterSeven=finalQuest.every(Boolean)&&legendResultPossible(db1129[73])&&(savedStatus(ids[73],db1129[73])==='CLEAR'||sections[gateId].cleared===true||finalQuest.some(function(v){return v.cleared===true;}));}
  // Jeanne 2020 and 2022: 7-3 has exactly one quest and its original map
  // master connects to 8-1. Some imports retain both native clear records
  // and dated quest progress, but not the map point itself.
  function ownedJeanne73(){
   if(!legendEdition||sourcePartial||allIds[73]||!db1129[73]||db1129[73].q.length!==1)return false;
   var sec=sections[gateId],id=db1129[73].q[0],q=quests[id];
   if(!sec||sec.canPlay!==true||sec.cleared!==true||!q||q.canPlay!==true||q.cleared!==true||
     sec.clearedAt!=null&&!completedBy(sec.clearedAt,start)||q.clearedAt!=null&&!completedBy(q.clearedAt,start)||
     q.sectionId!=null&&q.sectionId!==gateId||q.sectionIndex!=null&&q.sectionIndex!==1||
     q.questBattle&&q.questBattle.sectionIndex!=null&&q.questBattle.sectionIndex!==1||
     q.clearCount!=null&&(!Number.isSafeInteger(q.clearCount)||q.clearCount<1))return false;
   var first=q.firstClearedAt,last=q.lastClearedAt;
   // A lone last clear only proves the quest had already been cleared at
   // that date. A later replay does not invalidate a dated earlier first clear.
   if(first==null&&last==null||first!=null&&!completedBy(first,start)||
      last!=null&&!recordedMapTime(last,first==null?stamp:end,start))return false;
   if(first!=null&&last!=null){
    function timeKey(t){var m=/^(....).(..).(..)[ T](..):(..):(..)(?:\.(\d{1,9}))?(Z|[+-]\d\d:?\d\d)?$/.exec(t),z=m[8];
     var offset=z==='Z'?0:!z?540:(z[0]==='-'?-1:1)*(60*(+z.slice(1,3))+(+z.slice(-2)));
     return new Date(Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5],+m[6])-offset*60000).toISOString().slice(0,19)+'.'+((m[7]||'')+'000000000').slice(0,9);}
    var f=timeKey(first),l=timeKey(last);if(f>l||q.clearCount===1&&f!==l)return false;
   }
   return true;
  }
  var recoveredJeanne73=ownedJeanne73()&&legendResultPossible(db1129[73]);
  if(recoveredJeanne73)afterSeven=true;
  var admitLate=late&&(edition!==1123||afterSix)&&(!legendEdition||afterSeven);
  function put(k,status){var m=db1129[k];out.push({pointId:+k,sectionId:m.s,x:m.x,y:m.y,chapter:m.c,area:m.a,status:status});}
  if(any||partial){Object.keys(ids).forEach(function(k){var x=ids[k],m=db1129[k];if(edition===1096&&+k===12&&profile.offlineNanoha1096First&&profile.offlineNanoha1096First.owner===owner&&profile.offlineNanoha1096First.nextHeld&&!profile.offlineNanoha1096First.next)return;if(!x||allIds[k]!==1||m.l&&!admitLate||['NEW','CLEAR'].indexOf(savedStatus(x,m))<0)return;
    if(!sections[m.s]||sections[m.s].canPlay!==true||!(edition===1123&&+k===61&&sixQuestWon)&&!nanohaSavedLevels(m,x)){partial=true;return;}put(k,savedStatus(x,m));});}
  else Object.keys(db1129).forEach(function(k){if(db1129[k].i==='NEW'&&!db1129[k].l)put(k,'NEW');});
  // Chapter 1 boss appearance is separate from access to battle. Do not
  // manufacture a boss progress record or override an independently saved one.
  if(edition===1096&&!allIds[13]&&!sections[509603]&&db1129[13]&&!db1129[13].q.some(function(id){return !!quests[id];})){
   var aa1096=profile.offlineNanoha1096First,p11=ids[11],p12=ids[12];
   if(aa1096&&aa1096.owner===owner&&aa1096.count===8&&aa1096.area12&&aa1096.area12.owner===owner&&aa1096.area12.count===32000&&p11&&p12&&p11.completedAt&&p12.completedAt&&nano1096Due(p11)&&nano1096Due(p12)&&p11.missionCount===8&&p12.missionCount===32000&&out.some(function(q){return q.pointId===11;})&&out.some(function(q){return q.pointId===12;}))put(13,'NEW');
  }
  // The publisher allows ANY difficulty. The recording shows the first 7-1 marker; a partial save need not retain beginner. Do not
  // generate a mission result, other difficulty, encounter, reward, or profile write.
  if(edition===1123&&admitLate&&sixQuestWon&&!partial&&!allIds[71]&&savedStatus(ids[61],db1129[61])){
   var seventh=db1129[71], nextSection=sections[seventh.s];
   var contrary=!!nextSection&&(nextSection.canPlay===false||nextSection.cleared===true);
   var later=function(record){return record&&(record.cleared===true||record.canPlay===true);};
   var laterKnown=Object.keys(db1129).some(function(k){var m=db1129[k];if(!m.l||+k===71)return false;
    return !!allIds[k]||later(sections[m.s])||m.q.some(function(q){return later(quests[q]);});})||
    Object.keys(ch1129).some(function(k){var m=ch1129[k];return m.l&&(ownedC[k]!==undefined||later(sections[m.s])||m.q.some(function(q){return later(quests[q]);}));});
   if(!laterKnown&&!contrary&&!seventh.q.some(function(id){var q=quests[id];return q&&(id===seventh.q[0]&&q.canPlay===false||q.cleared===true);}))put(71,'NEW');
  }
  if(sixFromSave){
    put(61,'RECORDED');var recovered61=out.pop();recovered61.source='owned-dated-1123-six-quest';
    var at61=0;while(at61<out.length&&out[at61].pointId<61)at61++;out.splice(at61,0,recovered61);
  }
  if(recoveredJeanne73){
   // Do not create the next point. The existing downstream reads still need
   // their own positive records and the second-half clock.
   put(73,'CLEAR');var recovered73=out.pop();recovered73.source='owned-dated-7-3-section-and-sole-quest';
   var at73=0;while(at73<out.length&&out[at73].pointId<73)at73++;out.splice(at73,0,recovered73);
  }
  // Two Jeanne editions: the only fight in 8-1 and its section are both
  // explicitly cleared in this player's save, but its map row was not imported.
  // Restore the read-only selection, never a NEW flag or battle state.
  if(legendEdition&&admitLate&&!partial&&!allIds[81]&&legendResultPossible(db1129[81])){
   var entry=db1129[81],entrySection=sections[entry.s],entryQuest=entry.q.length===1&&quests[entry.q[0]];
   if(entrySection&&entrySection.canPlay===true&&entrySection.cleared===true&&entryQuest&&entryQuest.canPlay===true&&entryQuest.cleared===true){
    put(81,'CLEAR');out[out.length-1].source='owned-section-and-sole-quest-cleared';
    var recovered=out.pop(),at=0;while(at<out.length&&out[at].pointId<81)at++;out.splice(at,0,recovered);
   }
  }
  var legendRanks={};
  Object.keys(ownedC).forEach(function(k){var x=ownedC[k],c=ch1129[k];if(!x||allIds[x.pointId]!==1||c.l&&!admitLate||['NEW','CLEAR'].indexOf(savedStatus(x,c))<0)return;
    var ranks=legendNewRanks(c,x);if(ranks)legendRanks[k]=ranks;
    if(!sections[k]||sections[k].canPlay!==true||(!ranks&&!nanohaSavedLevels(c,x))){partial=true;return;}
    out.push({kind:'challenge',sectionId:c.s,pointId:x.pointId,area:c.a,x:x.point.pointX,y:x.point.pointY,status:savedStatus(x,c)});});
  // 1096 only. Without a saved point, RECORDED must be justified by this
  // owner's actual difficulty at the chosen clock, not a future lone last win.
  // 0: no usable win; 1: retain the old rank; 2: won, later replay results unknown.
  function recorded1096Win(m,id){
   var q=quests[id],rank=m.q.indexOf(id)+1,b=q&&q.questBattle;
   if(!q||q.cleared!==true||q.canPlay===false||q.userId!==owner||!rank||
      q.sectionId!=null&&q.sectionId!==m.s||q.sectionIndex!=null&&q.sectionIndex!==rank||
      q.canPlay!=null&&q.canPlay!==true||q.clearCount!=null&&(!Number.isSafeInteger(q.clearCount)||q.clearCount<1)||
      b&&(b.userId!=null&&b.userId!==owner||b.sectionIndex!=null&&b.sectionIndex!==rank))return 0;
   var first=q.firstClearedAt!=null?q.firstClearedAt:q.clearedAt,last=q.lastClearedAt;
   if(first==null&&last==null)return 1; // keep the existing undated import path
   var witness=first==null?last:first;
   if(!completedBy(witness,start))return 0;
   var win=recordedMapInstant(witness),born=recordedMapInstant(q.createdAt),replay=recordedMapInstant(last);
   function cmp(a,b){return a[0]-b[0]||a[1]-b[1];}
   if(q.createdAt!=null&&(!born||cmp(born,win)>0))return 0;
   if(first!=null&&last!=null){
    if(!replay||cmp(replay,win)<0||q.clearCount===1&&cmp(replay,win)!==0)return 0;
    if(!completedBy(last,start))return 2;
   }
   return 1;
  }
  if(edition===1096&&any&&!sourcePartial){Object.keys(db1129).forEach(function(k){var v=db1129[k],z=sections[v.s];if(allIds[k]||!z||z.canPlay!==true||!['LARGE','SMALL'].includes(v.kind)||!nanohaSavedLevels(v,null)||!v.q.some(function(id){return recorded1096Win(v,id);}))return;put(k,'RECORDED');out[out.length-1].source='owned-cleared-quest';});
   Object.keys(ch1129).forEach(function(id){var v=ch1129[id],z=sections[id];if(ownedC[id]!==undefined||!z||z.canPlay!==true||!nanohaSavedLevels(v,null)||!v.q.some(function(id){return recorded1096Win(v,id);}))return;
   out.push({kind:'challenge',sectionId:v.s,pointId:null,area:v.a,x:null,y:null,status:'RECORDED',source:'owned-cleared-quest'});});}
  var result={resultCode:'success',currentTime:stamp};result[capKey]={schema:'selection-map-'+edition+'/1',readOnly:true,eventId:edition,phase:late?2:1,mode:!any&&!partial?'opening':out.length?'saved':'incomplete',incomplete:partial,points:out};if(edition===1096||edition===1123||legendEdition){if(edition===1123)result[capKey].chapterSixClear=afterSix;else if(legendEdition)result[capKey].chapterSevenClear=afterSeven;out.forEach(function(point){
     var def=point.kind==='challenge'?ch1129[point.sectionId]:db1129[point.pointId];if(!any||!def)return;
     if(edition===1096){
       var master=point.kind==='challenge'?ownedC[point.sectionId]:ids[point.pointId];
       if(master&&completedBy(nano1096Time(master,'objective')||master.completedAt,start))point.observedMissionComplete=true;
       var first21=master&&point.pointId===21&&master.status==='CLEAR'&&nano1096Time(master,'firstClear',true);
       if(master&&!(first21&&!completedBy(first21,start)&&master.missionCount>0&&!point.observedMissionComplete)&&(master.completedAt==null||point.observedMissionComplete)&&Number.isSafeInteger(master.missionCount)&&master.missionCount>=0)point.observedMissionCount=master.missionCount;
       if(master&&master.point&&point.kind==='challenge'&&['TOTAL_DAMAGE','ENEMY_COUNT','MAGIA_COUNT'].indexOf(master.point.missionType)>=0&&Number.isSafeInteger(master.point.missionRequiredCount)&&master.point.missionRequiredCount>0)point.observedObjective=[master.point.missionType,master.point.missionRequiredCount];
     }
     var seenRanks=legendRanks[def.s];if(seenRanks&&seenRanks.length<def.q.length)point.recordedChallengeRanks=seenRanks;
     point.difficultyProgress=def.q.map(function(id,index){var q=quests[id]||{};if(legendEdition&&(def.s===gateId||def.s===db1129[81].s)&&q.cleared===true&&!legendResultPossible(def))q=(q.createdAt!=null&&!completedBy(q.createdAt,null)?{}:{canPlay:q.canPlay});if(sixFromSave&&point.sectionId===512320&&!sixLevels[index])q={};if(edition===1123&&point.sectionId===512320&&!flowerSixIdentity(q,index))q={};
       // Project only dated ordinary ranks. Preserve the legacy undated rows.
       if(edition===1123&&point.sectionId!==512320||legendEdition&&
          (point.kind==='challenge'||jeanneRankDates(q)&&
            jeanneEntryConsistent(def,ids[point.pointId],q)))q=mapRankAt(def,q,index);
       var rank={id:id,playable:typeof q.canPlay==='boolean'?q.canPlay:seenRanks&&seenRanks.indexOf(id)>=0?true:null,cleared:edition===1123&&point.sectionId===512320&&q.cleared===true&&!flowerSixWin(q,index)?null:typeof q.cleared==='boolean'?q.cleared:null};
       if(edition===1096&&q.cleared===true){
         if(point.source==='owned-cleared-quest'){
           var grade=recorded1096Win(def,id);
           if(!grade){rank.cleared=null;rank.playable=null;return rank;}
           if(grade===2)return rank;
         }
         var win=q.firstClearedAt||q.clearedAt;
         if(win!=null&&!completedBy(win,start)){rank.cleared=null;return rank;}
         rank.missions=[q.missionStatus1,q.missionStatus2,q.missionStatus3].map(function(v){return v==='CLEARED'?true:v==='NON_CLEAR'?false:null;});
       }
       return rank;
     });});}return {status:200,body:result};
 }
 function display1129(p,m,u,i,t){return displayHistoricalRaid(p,m,u,i,t,1129,db1129,ch1129,'2021/03/22 16:00:00','2021/04/02 14:59:59','2021/03/26 17:00:00','offlineDependenceBlue');}
 var db1158={"11":{"jn":"万年桜のウワサ","jt":"｜ういの攻撃…＠弾かれた…？｜","cn":"｜忧的攻击……<br>被弹开了……？｜","name":"万年樱之谣","s":515801,"q":[5158011],"l":false,"c":1,"a":1,"i":"NEW","x":1690,"y":3712},"12":{"jn":"少女","jt":"不思議なところ…＠誰か、いませんか…？","cn":"好奇怪的地方……<br>有人在吗……？","name":"少女","s":515802,"q":[5158021],"l":false,"c":1,"a":2,"i":"HIDE","x":1566,"y":3636},"13":{"jn":"リズ・ホークウッド","jt":"この子…カトリーヌに＠似ている気がするけど…","cn":"这孩子……<br>感觉有点像凯瑟琳……","name":"莉兹·霍克伍德","s":515803,"q":[5158031],"l":false,"c":1,"a":3,"i":"HIDE","x":1412,"y":3752},"14":{"jn":"万年桜のウワサ","jt":"｜この敵は…＠なぜ、ここに…？｜","cn":"｜这个敌人……<br>为什么会在这里……？｜","name":"万年樱之谣","s":515804,"q":[5158041],"l":false,"c":1,"a":4,"i":"HIDE","x":1407,"y":3624},"21":{"jn":"環 うい","jt":"いきなり…＠襲いかかってくるなんて…","cn":"竟然……<br>突然就扑了过来……","name":"环忧","s":515805,"q":[5158051,5158052,5158053],"l":false,"c":2,"a":1,"i":"HIDE","x":1114,"y":3635},"22":{"jn":"少女","jt":"いま見えたのって…＠誰の記憶？","cn":"刚才看到的……<br>是谁的记忆？","name":"少女","s":515806,"q":[5158061],"l":false,"c":2,"a":2,"i":"HIDE","x":929,"y":3635},"23":{"jn":"環 うい","jt":"ここって…＠魔女の結界…だよね？","cn":"这里……<br>是魔女的结界……对吧？","name":"环忧","s":515807,"q":[5158071],"l":false,"c":2,"a":3,"i":"HIDE","x":874,"y":3469},"31":{"jn":"エリザ・ツェリスカ","jt":"仮面の姉妹などに＠後れは取りませんわ…！","cn":"我绝不会输给<br>那些戴面具的姐妹……！","name":"爱丽莎·瑟尔斯加","s":515808,"q":[5158081,5158082,5158083],"l":false,"c":3,"a":1,"i":"HIDE","x":760,"y":3790},"32":{"jn":"環 うい","jt":"あれって、神浜の魔女だよね…？＠どうしてここにいるんだろう","cn":"那是神滨的魔女吧……？<br>为什么会在这里呢？","name":"环忧","s":515809,"q":[5158091,5158092,5158093],"l":false,"c":3,"a":2,"i":"HIDE","x":393,"y":3790},"33":{"jn":"メリッサ・ド・ヴィニョル","jt":"花びらの記憶…？＠いったい何が見えたのでしょう？","cn":"花瓣的记忆……？<br>到底看到了什么呢？","name":"梅丽莎·德·维尼奥勒","s":515810,"q":[5158101],"l":false,"c":3,"a":3,"i":"HIDE","x":609,"y":3637},"34":{"jn":"万年桜のウワサ","jt":"｜ういに危害を加えるなら＠倒すのが私の役目｜","cn":"｜要是敢伤害忧，<br>打倒对方就是我的职责｜","name":"万年樱之谣","s":515811,"q":[5158111],"l":false,"c":3,"a":4,"i":"HIDE","x":415,"y":3469},"41":{"jn":"環 うい","jt":"あれがペレネルさん…？＠早く助けなきゃ…！","cn":"那就是佩尔内勒小姐……？<br>得快点救她……！","name":"环忧","s":515812,"q":[5158121,5158122,5158123],"l":false,"c":4,"a":1,"i":"HIDE","x":742,"y":3107},"42":{"jn":"少女","jt":"…………？＠いま見えたのって…？","cn":"…………？<br>刚才看到的是……？","name":"少女","s":515813,"q":[5158131],"l":false,"c":4,"a":2,"i":"HIDE","x":1026,"y":3107},"43":{"jn":"少女","jt":"私が…＠“乙女”だっていうの？","cn":"你是说……<br>我就是“圣女”？","name":"少女","s":515814,"q":[5158141],"l":false,"c":4,"a":3,"i":"HIDE","x":1322,"y":3107},"44":{"jn":"メリッサ・ド・ヴィニョル","jt":"天使様のお声がまた聞けて＠本当によかったです！","cn":"又能听见天使大人的声音，<br>真是太好了！","name":"梅丽莎·德·维尼奥勒","s":515815,"q":[5158151],"l":false,"c":4,"a":4,"i":"HIDE","x":1193,"y":2917},"45":{"jn":"環 うい","jt":"どうして桜子ちゃんまで＠召喚されちゃったのかな…？","cn":"为什么连小樱子<br>也被召唤来了呢……？","name":"环忧","s":515816,"q":[5158161],"l":false,"c":4,"a":5,"i":"HIDE","x":862,"y":2917},"46":{"jn":"万年桜のウワサ","jt":"｜生者の記憶から＠作られた魔女たち…＠…あれもそのひとつ？｜","cn":"｜由生者的记忆<br>制造出来的魔女们……<br>……那也是其中之一？｜","name":"万年樱之谣","s":515817,"q":[5158171],"l":false,"c":4,"a":6,"i":"HIDE","x":558,"y":3034},"51":{"jn":"コルボー","jt":"血みどろのなぶり合い…＠フフッ…期待してるぜ！","cn":"鲜血淋漓地互相折磨……<br>呵呵……我可是很期待啊！","name":"可鲁波","s":515818,"q":[5158181],"l":false,"c":5,"a":1,"i":"HIDE","x":319,"y":2486},"61":{"jn":"ラピヌ","jt":"お前も、お前も…＠みんなぶっ潰してやる!!","cn":"你也好，你也好……<br>我全都要打个稀巴烂！！","name":"拉皮努","s":515819,"q":[5158191],"l":false,"c":6,"a":1,"i":"HIDE","x":1586,"y":2392},"71":{"jn":"ミヌゥ","jt":"自ら舞台に上がるのは＠あまり好みではないのですが…","cn":"亲自登上舞台，<br>并不是我的喜好呢……","name":"米诺","s":515820,"q":[5158201],"l":false,"c":7,"a":1,"i":"HIDE","x":1586,"y":1856},"72":{"jn":"ラピヌ","jt":"殺す…＠必ず殺してやるっ!!","cn":"杀了你……<br>我一定要杀了你！！","name":"拉皮努","s":515821,"q":[5158211,5158212,5158213],"l":false,"c":7,"a":2,"i":"HIDE","x":1535,"y":1652},"73":{"jn":"ミヌゥ","jt":"ああ…＠偉大なるお母さま…","cn":"啊啊……<br>伟大的母亲大人……","name":"米诺","s":515822,"q":[5158221],"l":false,"c":7,"a":3,"i":"HIDE","x":1384,"y":1856},"74":{"jn":"万年桜のウワサ","jt":"｜未来の…私たちの記憶から＠この魔女たちは＠作り出されているというの？｜","cn":"｜难道这些魔女，<br>是由未来的……我们的记忆<br>创造出来的？｜","name":"万年樱之谣","s":515823,"q":[5158231],"l":false,"c":7,"a":4,"i":"HIDE","x":1302,"y":1491},"81":{"jn":"万年桜のウワサ","jt":"｜テレパシーは使えない…＠私だけ仲間外れ｜","cn":"｜用不了心灵感应……<br>只有我被排除在外｜","name":"万年樱之谣","s":515851,"q":[5158511],"l":true,"c":8,"a":1,"i":"HIDE","x":1352,"y":2780},"82":{"jn":"環 うい","jt":"未来が覆されたって＠…どういう意味？","cn":"未来被改写了，<br>……是什么意思？","name":"环忧","s":515852,"q":[5158521],"l":true,"c":8,"a":2,"i":"HIDE","x":1233,"y":2565},"83":{"jn":"メリッサ・ド・ヴィニョル","jt":"そう…私は確かに＠おふたりと一緒に旅をしたんです","cn":"是的……我确实<br>曾和两位一起旅行。","name":"梅丽莎·德·维尼奥勒","s":515853,"q":[5158531],"l":true,"c":8,"a":3,"i":"HIDE","x":1132,"y":2760},"84":{"jn":"万年桜のウワサ","jt":"｜私がここに来たのは＠偶然じゃなかったというの…？｜","cn":"｜难道说，我来到这里<br>并非偶然……？｜","name":"万年樱之谣","s":515854,"q":[5158541,5158542,5158543],"l":true,"c":8,"a":4,"i":"HIDE","x":1006,"y":2554},"85":{"jn":"環 うい","jt":"未来が魔女の世界に＠なってしまわないように＠頑張らなきゃ…！","cn":"为了不让未来<br>变成魔女的世界，<br>必须加油才行……！","name":"环忧","s":515855,"q":[5158551],"l":true,"c":8,"a":5,"i":"HIDE","x":1148,"y":2195},"91":{"jn":"エリザ・ツェリスカ","jt":"何人かかってこようが＠すべて撃ち抜いてみせますわ！","cn":"不管有多少人攻过来，<br>我都会把来犯者一一击穿！","name":"爱丽莎·瑟尔斯加","s":515856,"q":[5158561,5158562,5158563],"l":true,"c":9,"a":1,"i":"HIDE","x":887,"y":2740},"92":{"jn":"メリッサ・ド・ヴィニョル","jt":"いろはさんたちと会ったとき＠私はまだ、魔法少女では＠ありませんでした…","cn":"遇见彩羽小姐她们的时候，<br>我还不是<br>魔法少女……","name":"梅丽莎·德·维尼奥勒","s":515857,"q":[5158571],"l":true,"c":9,"a":2,"i":"HIDE","x":764,"y":2531},"93":{"jn":"タルト","jt":"未来からきたあなたたちが＠希望を届けてくれたんです","cn":"是来自未来的你们，<br>为我们带来了希望。","name":"塔鲁特","s":515858,"q":[5158581],"l":true,"c":9,"a":3,"i":"HIDE","x":794,"y":2350},"94":{"jn":"万年桜のウワサ","jt":"｜いろはとういを未来に帰すまで＠負けるわけにはいかない｜","cn":"｜在把彩羽和忧送回未来之前，<br>我绝不能输｜","name":"万年樱之谣","s":515859,"q":[5158591],"l":true,"c":9,"a":4,"i":"HIDE","x":520,"y":2078},"101":{"jn":"タルト","jt":"あの魔女は…いろはさんたちの＠時代から来たというのですか？","cn":"你是说……那只魔女，<br>来自彩羽小姐她们的时代吗？","name":"塔鲁特","s":515860,"q":[5158601,5158602,5158603],"l":true,"c":10,"a":1,"i":"HIDE","x":1028,"y":1828},"102":{"jn":"環 うい","jt":"タルトさんたちが＠元の世界に帰るまで…＠わたしたちが食い止めなきゃ！","cn":"在塔鲁特小姐她们<br>回到原来的世界之前……<br>我们必须挡住敌人！","name":"环忧","s":515861,"q":[5158611],"l":true,"c":10,"a":2,"i":"HIDE","x":793,"y":1690},"103":{"jn":"タルト","jt":"あれが天国の扉…＠このまま駆け抜けます！","cn":"那就是天堂之门……<br>就这样一口气冲过去！","name":"塔鲁特","s":515862,"q":[5158621],"l":true,"c":10,"a":3,"i":"HIDE","x":1000,"y":1486},"111":{"jn":"エリザ・ツェリスカ","jt":"イザボーのもとに仕える侍女…＠意思を失ったお人形さんですわね","cn":"侍奉伊莎贝拉的侍女……<br>真是失去了意志的人偶呢。","name":"爱丽莎·瑟尔斯加","s":515863,"q":[5158631],"l":true,"c":11,"a":1,"i":"HIDE","x":997,"y":965},"112":{"jn":"ミヌゥ","jt":"“乙女”とお仲間…＠あの方に、一歩たりとも＠近づけさせはしませんわ","cn":"“圣女”和她的同伴们……<br>我绝不会让你们靠近那位大人一步。","name":"米诺","s":515864,"q":[5158641,5158642,5158643],"l":true,"c":11,"a":2,"i":"HIDE","x":595,"y":750},"113":{"jn":"タルト","jt":"たとえ…＠どんなに強大な相手だって","cn":"就算……<br>对手再怎么强大，","name":"塔鲁特","s":515865,"q":[5158651],"l":true,"c":11,"a":3,"i":"HIDE","x":405,"y":480},"121":{"jn":"環 いろは","jt":"あの扉の向こうに＠私たちの未来があるんだね！","cn":"我们的未来，<br>就在那扇门的另一边吧！","name":"环彩羽","s":515866,"q":[5158661],"l":true,"c":12,"a":1,"i":"HIDE","x":892,"y":491},"131":{"jn":"万年桜のウワサ","jt":"｜…………｜","cn":"｜…………｜","name":"万年樱之谣","s":515867,"q":[5158671],"l":true,"c":13,"a":1,"i":"HIDE","x":1546,"y":305},"132":{"jn":"万年桜のウワサ","jt":"｜これが…＠“乙女”の伝説の終わり…｜","cn":"｜这就是……<br>“圣女”传说的终结……｜","name":"万年樱之谣","s":515868,"q":[5158681],"l":true,"c":13,"a":2,"i":"HIDE","x":1546,"y":550},"133":{"jn":"万年桜のウワサ","jt":"｜私を呼んだのは…誰？｜","cn":"｜呼唤我的……是谁？｜","name":"万年樱之谣","s":515869,"q":[5158691],"l":true,"c":13,"a":3,"i":"HIDE","x":1546,"y":794}},ch1158={"515824":{"s":515824,"q":[5158241,5158242,5158243],"l":false,"a":1,"x":1682,"y":3253,"err":14,"bg":"31062","cn":"继续前进吧。\n我会与你同在……","name":"莉兹·霍克伍德","ja":"進んでいきなさい\n私はあなたとともにあるから…","jaName":"リズ・ホークウッド","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":402200,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"515825":{"s":515825,"q":[5158251,5158252,5158253],"l":false,"a":2,"x":1682,"y":3119,"err":14,"bg":"31062","cn":"我已经决定了，\n要跟随塔鲁特直到最后。","name":"梅丽莎·德·维尼奥勒","ja":"決めたんです\nタルトに最後までついていくって","jaName":"メリッサ・ド・ウィニョル","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":402300,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"515826":{"s":515826,"q":[5158261,5158262,5158263],"l":false,"a":3,"x":1682,"y":2986,"err":14,"bg":"31062","cn":"我可不打算\n就这样结束！","name":"爱丽莎·瑟尔斯加","ja":"このままで\n終わるつもりはありませんわよ！","jaName":"エリサ・ツェリスカ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_020.exp.json","id":402600,"motion":200,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"515870":{"s":515870,"q":[5158701,5158702,5158703],"l":true,"a":4,"x":282,"y":1577,"err":15,"bg":"31062","cn":"为了让大家还能再相见，\n我们一起加油吧！","name":"环忧","ja":"みんなでまた会えるように\n一緒にがんばろうね！","jaName":"環　うい","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_041.exp.json","id":101500,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"515871":{"s":515871,"q":[5158711,5158712,5158713],"l":true,"a":5,"x":282,"y":1392,"err":15,"bg":"31062","cn":"｜这就是，传说的终结……｜","name":"万年樱之谣","ja":"｜これが、伝説の終わり…｜","jaName":"万年桜のウワサ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_030.exp.json","id":304300,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"515872":{"s":515872,"q":[5158721,5158722,5158723],"l":true,"a":6,"x":282,"y":1237,"err":15,"bg":"31062","cn":"我相信……\n心愿一定会传达出去。","name":"塔鲁特（最终ver.）","ja":"信じています…\n願いは、届くって","jaName":"タルトver.Final","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":402800,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}}};
 var db1102={"11":{"s":510201,"q":[5102011],"i":"NEW","l":false,"c":1,"a":1,"x":1690,"y":3712,"jt":"｜ういの攻撃…＠弾かれた…？｜","jn":"万年桜のウワサ","cn":"｜忧的攻击……<br>被弹开了……？｜","name":"万年樱之谣"},"12":{"s":510202,"q":[5102021],"i":"HIDE","l":false,"c":1,"a":2,"x":1566,"y":3636,"jt":"不思議なところ…＠誰か、いませんか…？","jn":"少女","cn":"好奇怪的地方……<br>有人在吗……？","name":"少女"},"13":{"s":510203,"q":[5102031],"i":"HIDE","l":false,"c":1,"a":3,"x":1412,"y":3752,"jt":"この子…カトリーヌに＠似ている気がするけど…","jn":"リズ・ホークウッド","cn":"这孩子……<br>感觉有点像凯瑟琳……","name":"莉兹·霍克伍德"},"14":{"s":510204,"q":[5102041],"i":"HIDE","l":false,"c":1,"a":4,"x":1407,"y":3624,"jt":"｜この敵は…＠なぜ、ここに…？｜","jn":"万年桜のウワサ","cn":"｜这个敌人……<br>为什么会在这里……？｜","name":"万年樱之谣"},"21":{"s":510205,"q":[5102051,5102052,5102053],"i":"HIDE","l":false,"c":2,"a":1,"x":1114,"y":3635,"jt":"いきなり…＠襲いかかってくるなんて…","jn":"環 うい","cn":"竟然……<br>突然就扑了过来……","name":"环忧"},"22":{"s":510206,"q":[5102061],"i":"HIDE","l":false,"c":2,"a":2,"x":929,"y":3635,"jt":"いま見えたのって…＠誰の記憶？","jn":"少女","cn":"刚才看到的……<br>是谁的记忆？","name":"少女"},"23":{"s":510207,"q":[5102071],"i":"HIDE","l":false,"c":2,"a":3,"x":874,"y":3469,"jt":"ここって…＠魔女の結界…だよね？","jn":"環 うい","cn":"这里……<br>是魔女的结界……对吧？","name":"环忧"},"31":{"s":510208,"q":[5102081,5102082,5102083],"i":"HIDE","l":false,"c":3,"a":1,"x":760,"y":3790,"jt":"仮面の姉妹などに＠後れは取りませんわ…！","jn":"エリザ・ツェリスカ","cn":"我绝不会输给<br>那些戴面具的姐妹……！","name":"爱丽莎·瑟尔斯加"},"32":{"s":510209,"q":[5102091,5102092,5102093],"i":"HIDE","l":false,"c":3,"a":2,"x":393,"y":3790,"jt":"あれって、神浜の魔女だよね…？＠どうしてここにいるんだろう","jn":"環 うい","cn":"那是神滨的魔女吧……？<br>为什么会在这里呢？","name":"环忧"},"33":{"s":510210,"q":[5102101],"i":"HIDE","l":false,"c":3,"a":3,"x":609,"y":3637,"jt":"花びらの記憶…？＠いったい何が見えたのでしょう？","jn":"メリッサ・ド・ヴィニョル","cn":"花瓣的记忆……？<br>到底看到了什么呢？","name":"梅丽莎·德·维尼奥勒"},"34":{"s":510211,"q":[5102111],"i":"HIDE","l":false,"c":3,"a":4,"x":415,"y":3469,"jt":"｜ういに危害を加えるなら＠倒すのが私の役目｜","jn":"万年桜のウワサ","cn":"｜要是敢伤害忧，<br>打倒对方就是我的职责｜","name":"万年樱之谣"},"41":{"s":510212,"q":[5102121,5102122,5102123],"i":"HIDE","l":false,"c":4,"a":1,"x":742,"y":3107,"jt":"あれがペレネルさん…？＠早く助けなきゃ…！","jn":"環 うい","cn":"那就是佩尔内勒小姐……？<br>得快点救她……！","name":"环忧"},"42":{"s":510213,"q":[5102131],"i":"HIDE","l":false,"c":4,"a":2,"x":1026,"y":3107,"jt":"…………？＠いま見えたのって…？","jn":"少女","cn":"…………？<br>刚才看到的是……？","name":"少女"},"43":{"s":510214,"q":[5102141],"i":"HIDE","l":false,"c":4,"a":3,"x":1322,"y":3107,"jt":"私が…＠“乙女”だっていうの？","jn":"少女","cn":"你是说……<br>我就是“圣女”？","name":"少女"},"44":{"s":510215,"q":[5102151],"i":"HIDE","l":false,"c":4,"a":4,"x":1193,"y":2917,"jt":"天使様のお声がまた聞けて＠本当によかったです！","jn":"メリッサ・ド・ヴィニョル","cn":"又能听见天使大人的声音，<br>真是太好了！","name":"梅丽莎·德·维尼奥勒"},"45":{"s":510216,"q":[5102161],"i":"HIDE","l":false,"c":4,"a":5,"x":862,"y":2917,"jt":"どうして桜子ちゃんまで＠召喚されちゃったのかな…？","jn":"環 うい","cn":"为什么连小樱子<br>也被召唤来了呢……？","name":"环忧"},"46":{"s":510217,"q":[5102171],"i":"HIDE","l":false,"c":4,"a":6,"x":558,"y":3034,"jt":"｜生者の記憶から＠作られた魔女たち…＠…あれもそのひとつ？｜","jn":"万年桜のウワサ","cn":"｜由生者的记忆<br>制造出来的魔女们……<br>……那也是其中之一？｜","name":"万年樱之谣"},"51":{"s":510218,"q":[5102181],"i":"HIDE","l":false,"c":5,"a":1,"x":319,"y":2486,"jt":"血みどろのなぶり合い…＠フフッ…期待してるぜ！","jn":"コルボー","cn":"鲜血淋漓地互相折磨……<br>呵呵……我可是很期待啊！","name":"可鲁波"},"61":{"s":510219,"q":[5102191],"i":"HIDE","l":false,"c":6,"a":1,"x":1586,"y":2392,"jt":"お前も、お前も…＠みんなぶっ潰してやる!!","jn":"ラピヌ","cn":"你也好，你也好……<br>我全都要打个稀巴烂！！","name":"拉皮努"},"71":{"s":510220,"q":[5102201],"i":"HIDE","l":false,"c":7,"a":1,"x":1586,"y":1856,"jt":"自ら舞台に上がるのは＠あまり好みではないのですが…","jn":"ミヌゥ","cn":"亲自登上舞台，<br>并不是我的喜好呢……","name":"米诺"},"72":{"s":510221,"q":[5102211,5102212,5102213],"i":"HIDE","l":false,"c":7,"a":2,"x":1535,"y":1652,"jt":"殺す…＠必ず殺してやるっ!!","jn":"ラピヌ","cn":"杀了你……<br>我一定要杀了你！！","name":"拉皮努"},"73":{"s":510222,"q":[5102221],"i":"HIDE","l":false,"c":7,"a":3,"x":1384,"y":1856,"jt":"ああ…＠偉大なるお母さま…","jn":"ミヌゥ","cn":"啊啊……<br>伟大的母亲大人……","name":"米诺"},"74":{"s":510223,"q":[5102231],"i":"HIDE","l":false,"c":7,"a":4,"x":1302,"y":1491,"jt":"｜未来の…私たちの記憶から＠この魔女たちは＠作り出されているというの？｜","jn":"万年桜のウワサ","cn":"｜难道这些魔女，<br>是由未来的……我们的记忆<br>创造出来的？｜","name":"万年樱之谣"},"81":{"s":510251,"q":[5102511],"i":"HIDE","l":true,"c":8,"a":1,"x":1352,"y":2780,"jt":"｜テレパシーは使えない…＠私だけ仲間外れ｜","jn":"万年桜のウワサ","cn":"｜用不了心灵感应……<br>只有我被排除在外｜","name":"万年樱之谣"},"82":{"s":510252,"q":[5102521],"i":"HIDE","l":true,"c":8,"a":2,"x":1233,"y":2565,"jt":"未来が覆されたって＠…どういう意味？","jn":"環 うい","cn":"未来被改写了，<br>……是什么意思？","name":"环忧"},"83":{"s":510253,"q":[5102531],"i":"HIDE","l":true,"c":8,"a":3,"x":1132,"y":2760,"jt":"そう…私は確かに＠おふたりと一緒に旅をしたんです","jn":"メリッサ・ド・ヴィニョル","cn":"是的……我确实<br>曾和两位一起旅行。","name":"梅丽莎·德·维尼奥勒"},"84":{"s":510254,"q":[5102541,5102542,5102543],"i":"HIDE","l":true,"c":8,"a":4,"x":1006,"y":2554,"jt":"｜私がここに来たのは＠偶然じゃなかったというの…？｜","jn":"万年桜のウワサ","cn":"｜难道说，我来到这里<br>并非偶然……？｜","name":"万年樱之谣"},"85":{"s":510255,"q":[5102551],"i":"HIDE","l":true,"c":8,"a":5,"x":1148,"y":2195,"jt":"未来が魔女の世界に＠なってしまわないように＠頑張らなきゃ…！","jn":"環 うい","cn":"为了不让未来<br>变成魔女的世界，<br>必须加油才行……！","name":"环忧"},"91":{"s":510256,"q":[5102561,5102562,5102563],"i":"HIDE","l":true,"c":9,"a":1,"x":887,"y":2740,"jt":"何人かかってこようが＠すべて撃ち抜いてみせますわ！","jn":"エリザ・ツェリスカ","cn":"不管有多少人攻过来，<br>我都会把来犯者一一击穿！","name":"爱丽莎·瑟尔斯加"},"92":{"s":510257,"q":[5102571],"i":"HIDE","l":true,"c":9,"a":2,"x":764,"y":2531,"jt":"いろはさんたちと会ったとき＠私はまだ、魔法少女では＠ありませんでした…","jn":"メリッサ・ド・ヴィニョル","cn":"遇见彩羽小姐她们的时候，<br>我还不是<br>魔法少女……","name":"梅丽莎·德·维尼奥勒"},"93":{"s":510258,"q":[5102581],"i":"HIDE","l":true,"c":9,"a":3,"x":794,"y":2350,"jt":"未来からきたあなたたちが＠希望を届けてくれたんです","jn":"タルト","cn":"是来自未来的你们，<br>为我们带来了希望。","name":"塔鲁特"},"94":{"s":510259,"q":[5102591],"i":"HIDE","l":true,"c":9,"a":4,"x":520,"y":2078,"jt":"｜いろはとういを未来に帰すまで＠負けるわけにはいかない｜","jn":"万年桜のウワサ","cn":"｜在把彩羽和忧送回未来之前，<br>我绝不能输｜","name":"万年樱之谣"},"101":{"s":510260,"q":[5102601,5102602,5102603],"i":"HIDE","l":true,"c":10,"a":1,"x":1028,"y":1828,"jt":"あの魔女は…いろはさんたちの＠時代から来たというのですか？","jn":"タルト","cn":"你是说……那只魔女，<br>来自彩羽小姐她们的时代吗？","name":"塔鲁特"},"102":{"s":510261,"q":[5102611],"i":"HIDE","l":true,"c":10,"a":2,"x":793,"y":1690,"jt":"タルトさんたちが＠元の世界に帰るまで…＠わたしたちが食い止めなきゃ！","jn":"環 うい","cn":"在塔鲁特小姐她们<br>回到原来的世界之前……<br>我们必须挡住敌人！","name":"环忧"},"103":{"s":510262,"q":[5102621],"i":"HIDE","l":true,"c":10,"a":3,"x":1000,"y":1486,"jt":"あれが天国の扉…＠このまま駆け抜けます！","jn":"タルト","cn":"那就是天堂之门……<br>就这样一口气冲过去！","name":"塔鲁特"},"111":{"s":510263,"q":[5102631],"i":"HIDE","l":true,"c":11,"a":1,"x":997,"y":965,"jt":"イザボーのもとに仕える侍女…＠意思を失ったお人形さんですわね","jn":"エリザ・ツェリスカ","cn":"侍奉伊莎贝拉的侍女……<br>真是失去了意志的人偶呢。","name":"爱丽莎·瑟尔斯加"},"112":{"s":510264,"q":[5102641,5102642,5102643],"i":"HIDE","l":true,"c":11,"a":2,"x":595,"y":750,"jt":"“乙女”とお仲間…＠あの方に、一歩たりとも＠一歩も近づけさせはしませんわ","jn":"ミヌゥ","cn":"“圣女”和她的同伴们……<br>我绝不允许你们靠近那位大人一步，<br>一步也绝不允许。","name":"米诺"},"113":{"s":510265,"q":[5102651],"i":"HIDE","l":true,"c":11,"a":3,"x":405,"y":480,"jt":"たとえ…＠どんなに強大な相手だって","jn":"タルト","cn":"就算……<br>对手再怎么强大，","name":"塔鲁特"},"121":{"s":510266,"q":[5102661],"i":"HIDE","l":true,"c":12,"a":1,"x":892,"y":491,"jt":"あの扉の向こうに＠私たちの未来があるんだね！","jn":"環 いろは","cn":"我们的未来，<br>就在那扇门的另一边吧！","name":"环彩羽"},"131":{"s":510267,"q":[5102671],"i":"HIDE","l":true,"c":13,"a":1,"x":1546,"y":305,"jt":"｜…………｜","jn":"万年桜のウワサ","cn":"｜…………｜","name":"万年樱之谣"},"132":{"s":510268,"q":[5102681],"i":"HIDE","l":true,"c":13,"a":2,"x":1546,"y":550,"jt":"｜これが…＠“乙女”の伝説の終わり…｜","jn":"万年桜のウワサ","cn":"｜这就是……<br>“圣女”传说的终结……｜","name":"万年樱之谣"},"133":{"s":510269,"q":[5102691],"i":"HIDE","l":true,"c":13,"a":3,"x":1546,"y":794,"jt":"｜私を呼んだのは…誰？｜","jn":"万年桜のウワサ","cn":"｜呼唤我的……是谁？｜","name":"万年樱之谣"}},ch1102={"510224":{"s":510224,"q":[5102241,5102242,5102243],"l":false,"a":1,"x":1683,"y":3252,"err":12,"bg":"31062","cn":"继续前进吧。\n我会与你同在……","name":"莉兹·霍克伍德","ja":"進んでいきなさい\n私はあなたとともにあるから…","jaName":"リズ・ホークウッド","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":402200,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"510225":{"s":510225,"q":[5102251,5102252,5102253],"l":false,"a":2,"x":1683,"y":3117,"err":12,"bg":"31062","cn":"我已经决定了，\n要跟随塔鲁特直到最后。","name":"梅丽莎·德·维尼奥勒","ja":"決めたんです\nタルトに最後までついていくって","jaName":"メリッサ・ド・ウィニョル","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":402300,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"510226":{"s":510226,"q":[5102261,5102262,5102263],"l":false,"a":3,"x":1682,"y":2985,"err":12,"bg":"31062","cn":"我可不打算\n就这样结束！","name":"爱丽莎·瑟尔斯加","ja":"このままで\n終わるつもりはありませんわよ！","jaName":"エリサ・ツェリスカ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_020.exp.json","id":402600,"motion":200,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"510270":{"s":510270,"q":[5102701,5102702,5102703],"l":true,"a":4,"x":282,"y":1577,"err":12,"bg":"31062","cn":"为了让大家还能再相见，\n我们一起加油吧！","name":"环忧","ja":"みんなでまた会えるように\n一緒にがんばろうね！","jaName":"環　うい","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_041.exp.json","id":101500,"motion":100,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"510271":{"s":510271,"q":[5102711,5102712,5102713],"l":true,"a":5,"x":282,"y":1392,"err":12,"bg":"31062","cn":"｜这就是，传说的终结……｜","name":"万年樱之谣","ja":"｜これが、伝説の終わり…｜","jaName":"万年桜のウワサ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_030.exp.json","id":304300,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}},"510272":{"s":510272,"q":[5102721,5102722,5102723],"l":true,"a":6,"x":null,"y":null,"err":null,"bg":"31062","cn":"我相信……\n心愿一定会传达出去。","name":"塔鲁特（最终ver.）","ja":"信じています…\n願いは、届くって","jaName":"タルトver.Final","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":402800,"motion":1,"pos":1,"posY":-50,"soulGem":1,"tear":0}}};
 var db1096={"11":{"s":509601,"q":[5096011],"i":"NEW","l":false,"c":1,"a":1,"x":1018,"y":3616,"jt":"最強魔法少女チーム決定戦かぁ…＠まずは訓練スペースの怪物を退治して＠準備運動だね！","jn":"高町 なのは","cn":"最强魔法少女团体赛啊……<br>先去打倒训练空间的怪物，<br>做做热身吧！","name":"高町奈叶","kind":"LARGE"},"12":{"s":509602,"q":[5096021],"i":"HIDE","l":false,"c":1,"a":2,"x":880,"y":3424,"jt":"試合前に魔力は回復してくれるみたい＠消耗は気にしないで＠思いっきり練習してよさそう","jn":"フェイト・T・ハラオウン","cn":"比赛前似乎会帮我们恢复魔力。<br>不用在意消耗，<br>尽情练习应该也没关系。","name":"菲特·T·哈洛温","kind":"SMALL"},"13":{"s":509603,"q":[5096031],"i":"HIDE","l":false,"c":1,"a":3,"x":1100,"y":3438,"jt":"このあたりは安全って聞いたけど…＠ちょっと、手ごわそうな相手やね！","jn":"八神 はやて","cn":"听说这一带很安全……<br>可这个对手，好像挺难缠的呀！","name":"八神疾风","kind":"BOSS"},"21":{"s":509604,"q":[5096041,5096042,5096043],"i":"HIDE","l":false,"c":2,"a":1,"x":692,"y":3294,"jt":"あれっ…!?＠あっちで誰か戦ってる…？","jn":"八神 はやて","cn":"咦……！？<br>那边是不是有人在战斗……？","name":"八神疾风","kind":"LARGE"},"22":{"s":509605,"q":[5096051,5096052,5096053],"i":"HIDE","l":false,"c":2,"a":2,"x":646,"y":3072,"jt":"魔法少女のコピー…＠練習相手には悪くないかも＠…わたしのコピーもいるのかな？","jn":"高町 なのは","cn":"魔法少女的复制体……<br>或许是不错的练习对手。<br>……会不会也有我的复制体呢？","name":"高町奈叶","kind":"LARGE"},"23":{"s":509606,"q":[5096061],"i":"HIDE","l":false,"c":2,"a":3,"x":740,"y":2880,"jt":"ちょっと不気味な場所だけど…＠本番前にもう少し戦っておきたいな＠試合には万全の調子で臨みたいし","jn":"フェイト・T・ハラオウン","cn":"这里虽然有点阴森……<br>但正式比赛前，我还想再战斗一会儿。<br>我想以最佳状态迎接比赛。","name":"菲特·T·哈洛温","kind":"SMALL"},"24":{"s":509607,"q":[5096071],"i":"HIDE","l":false,"c":2,"a":4,"x":528,"y":2876,"jt":"ここ…大丈夫やろか？＠結構強いコピーさんもいるから＠あんまり奥へ行くなって言われたけど","jn":"八神 はやて","cn":"这里……不要紧吧？<br>他们说也有相当厉害的复制体，<br>叫我们别太往深处走……","name":"八神疾风","kind":"BOSS"},"31":{"s":509608,"q":[5096081],"i":"HIDE","l":false,"c":3,"a":1,"x":982,"y":2996,"jt":"いよいよミラーズカップの初戦だぞ！＠優勝できなかったらチームは解散…＠１回も負けられないな！","jn":"十咎 ももこ","cn":"终于要迎来镜界杯的首战了！<br>拿不到冠军，队伍就要解散……<br>一场都不能输啊！","name":"十咎桃子","kind":"LARGE"},"32":{"s":509609,"q":[5096091,5096092,5096093],"i":"HIDE","l":false,"c":3,"a":2,"x":1136,"y":2772,"jt":"ふぅ…なんとか勝てたよぉ…＠次の対戦相手は…や、やな予感…＠負けちゃったらどうしよう…？","jn":"秋野 かえで","cn":"呼……总算是赢了……<br>下一场的对手是……有、有种不祥的预感……<br>要是输了，该怎么办……？","name":"秋野枫","kind":"SMALL"},"33":{"s":509610,"q":[5096101],"i":"HIDE","l":false,"c":3,"a":3,"x":1366,"y":2722,"jt":"なっ…!?＠大会に参加してない魔法少女が…＠さては、鏡の魔女が生んだコピーね！","jn":"水波 レナ","cn":"什……！？<br>没有参赛的魔法少女……<br>看来，是镜之魔女制造的复制体！","name":"水波玲奈","kind":"BOSS"},"41":{"s":509611,"q":[5096111],"i":"HIDE","l":false,"c":4,"a":1,"x":1266,"y":2540,"jt":"次の試合も、わたしの戦い方で…＠速攻で決めます！","jn":"フェイト・T・ハラオウン","cn":"下一场比赛，也要用我的战斗方式……<br>速战速决！","name":"菲特·T·哈洛温","kind":"LARGE"},"42":{"s":509612,"q":[5096121,5096122,5096123],"i":"HIDE","l":false,"c":4,"a":2,"x":1038,"y":2422,"jt":"強そうな人たちが相手だよ…！＠でも、負けない！","jn":"高町 なのは","cn":"对手都是些看起来很厉害的人……！<br>不过，我不会输！","name":"高町奈叶","kind":"SMALL"},"43":{"s":509613,"q":[5096131,5096132,5096133],"i":"HIDE","l":false,"c":4,"a":3,"x":858,"y":2250,"jt":"いよいよ、やちよさんたちとの対戦…＠昔のアタシとは違うってところ＠見せてやる！","jn":"十咎 ももこ","cn":"终于要和八千代小姐她们交手了……<br>我得让她们看看，<br>我可不是从前的我了！","name":"十咎桃子","kind":"LARGE"},"44":{"s":509614,"q":[5096141],"i":"HIDE","l":false,"c":4,"a":4,"x":1048,"y":2192,"jt":"このあたりは魔力素が濃いみたい…＠ちょっと…不吉な感じだね＠強いコピーがいるかも","jn":"高町 なのは","cn":"这一带的魔力素似乎很浓……<br>感觉……有点不祥呢。<br>也许有很强的复制体在。","name":"高町奈叶","kind":"BOSS"},"51":{"s":509651,"q":[5096511],"i":"HIDE","l":false,"c":5,"a":1,"x":668,"y":2100,"jt":"練習試合なら付き合うよ！＠いちおう優勝狙ってたのに＠途中で負けちゃったからね","jn":"遊佐 葉月","cn":"练习赛的话，我奉陪哦！<br>毕竟本来也是冲着冠军来的，<br>结果却在半途就输了。","name":"游佐叶月","kind":"LARGE"},"52":{"s":509652,"q":[5096521,5096522,5096523],"i":"HIDE","l":false,"c":5,"a":2,"x":528,"y":1904,"jt":"本当は決勝で会いたかったのですが…＠真剣勝負でいきましょう＠おたがいを、高めあうために…！","jn":"常盤 ななか","cn":"其实，本来想在决赛与您相见的……<br>让我们认真一决胜负吧。<br>为了让彼此都能有所进步……！","name":"常盘七香","kind":"SMALL"},"53":{"s":509653,"q":[5096531,5096532,5096533],"i":"HIDE","l":false,"c":5,"a":3,"x":646,"y":1696,"jt":"さきほどは不覚を取りましたが＠練習試合でリベンジでございます…！＠ねー、月咲ちゃん！","jn":"天音 月夜","cn":"方才是在下失策了，<br>这次定要在练习赛中一雪前耻……！<br>对吧，月咲！","name":"天音月夜","kind":"SMALL"},"54":{"s":509654,"q":[5096541],"i":"HIDE","l":false,"c":5,"a":4,"x":384,"y":1750,"jt":"この結界は、奥の鏡層に行くほど＠強いコピーが現れるんだって！＠未知の強敵…会ってみたい気もするね","jn":"高町 なのは","cn":"听说在这个结界里，镜层越深，<br>出现的复制体就越强！<br>未知的强敌……也有点想见识一下呢。","name":"高町奈叶","kind":"BOSS"},"61":{"s":509655,"q":[5096551],"i":"HIDE","l":false,"c":6,"a":1,"x":858,"y":1556,"jt":"クロスレンジは正直苦手やけど…＠ここはなんとかしのぎ切るよ！","jn":"八神 はやて","cn":"说实话，我不擅长近身战……<br>但这回一定要想办法撑过去！","name":"八神疾风","kind":"LARGE"},"62":{"s":509656,"q":[5096561,5096562,5096563],"i":"HIDE","l":false,"c":6,"a":2,"x":1094,"y":1420,"jt":"近づかせないように突き放す！","jn":"高町 なのは","cn":"把对手击退，不让对方靠近！","name":"高町奈叶","kind":"LARGE"},"63":{"s":509657,"q":[5096571],"i":"HIDE","l":false,"c":6,"a":3,"x":914,"y":1316,"jt":"…危険な気配を感じる＠ただ魔力が強いだけじゃない＠これは…殺意を帯びた魔力？","jn":"フェイト・T・ハラオウン","cn":"……感觉到一股危险的气息。<br>不单单是魔力强大，<br>这是……带着杀意的魔力？","name":"菲特·T·哈洛温","kind":"BOSS"},"71":{"s":509658,"q":[5096581],"i":"HIDE","l":false,"c":7,"a":1,"x":1356,"y":1342,"jt":"逃げた雫さんのコピー…＠早く探してつかまえないと＠次元災害が起きちゃうかも…！","jn":"高町 なのは","cn":"逃走的雫小姐的复制体……<br>得赶快找到并抓住她，<br>不然可能会引发次元灾害……！","name":"高町奈叶","kind":"LARGE"},"72":{"s":509659,"q":[5096591,5096592,5096593],"i":"HIDE","l":false,"c":7,"a":2,"x":1414,"y":1076,"jt":"魔法少女のお姉さんがた！＠時空管理局へのご協力感謝しますっ！","jn":"八神 はやて","cn":"魔法少女姐姐们！<br>感谢各位对时空管理局的协助！","name":"八神疾风","kind":"SMALL"},"73":{"s":509660,"q":[5096601],"i":"HIDE","l":false,"c":7,"a":3,"x":1584,"y":1200,"jt":"ちょっと…奥に入りすぎたかな？＠鏡の世界で迷子にならないように＠気をつけないと…！","jn":"フェイト・T・ハラオウン","cn":"是不是……走得太深了？<br>得小心，<br>别在镜中世界迷路了……！","name":"菲特·T·哈洛温","kind":"BOSS"},"81":{"s":509661,"q":[5096611,5096612,5096613],"i":"HIDE","l":false,"c":8,"a":1,"x":1212,"y":972,"jt":"雫さんのコピー…どこだろ？＠近くにいるはずなんだけど…","jn":"高町 なのは","cn":"雫小姐的复制体……在哪里呢？<br>应该就在附近才对……","name":"高町奈叶","kind":"LARGE"},"82":{"s":509662,"q":[5096621,5096622,5096623],"i":"HIDE","l":false,"c":8,"a":2,"x":1152,"y":776,"jt":"大変なことになっちゃったけど＠あとひと息で解決だよ！＠みんな、がんばろ！","jn":"フェイト・T・ハラオウン","cn":"虽然事情变得很棘手，<br>但再加把劲就能解决了！<br>大家，加油！","name":"菲特·T·哈洛温","kind":"LARGE"},"83":{"s":509663,"q":[5096631],"i":"HIDE","l":false,"c":8,"a":3,"x":984,"y":928,"jt":"勝利の秘訣？＠やっぱチームワークだろ！","jn":"十咎 ももこ","cn":"取胜的秘诀？<br>果然还是团队合作吧！","name":"十咎桃子","kind":"BOSS"},"91":{"s":509664,"q":[5096641],"i":"HIDE","l":false,"c":9,"a":1,"x":894,"y":614,"jt":"わたしのコピーか…厄介やなあ＠巻き添えとか気にしないで＠でっかい魔法撃ってきそうやしなぁ…","jn":"八神 はやて","cn":"我的复制体啊……还真棘手呢。<br>她大概会不管会不会殃及别人，<br>直接轰出大威力魔法吧……","name":"八神疾风","kind":"EXTRA_BOSS"},"92":{"s":509665,"q":[5096651],"i":"HIDE","l":false,"c":9,"a":2,"x":1168,"y":498,"jt":"大丈夫…＠わたしたちのチームワークは＠誰にもコピーできない…！","jn":"フェイト・T・ハラオウン","cn":"没关系……<br>我们的团队默契，<br>谁都复制不了……！","name":"菲特·T·哈洛温","kind":"EXTRA_BOSS"},"93":{"s":509666,"q":[5096661],"i":"HIDE","l":false,"c":9,"a":3,"x":1418,"y":614,"jt":"いよいよ、最後の１体…！＠後のことは考えずに＠全力全開でやっつけよ！","jn":"高町 なのは","cn":"终于，只剩下最后一个了……！<br>别去考虑之后的事，<br>火力全开，把它打倒吧！","name":"高町奈叶","kind":"EXTRA_BOSS"}},ch1096={"509615":{"s":509615,"q":[5096151,5096152,5096153],"l":false,"a":1,"x":null,"y":null,"err":null,"bg":"21183","cn":"离下半场开始还有些时间呢！\n要不要在训练空间打场练习赛，\n为下半场做好准备？","name":"高町奈叶","ja":"後半戦開始まで、まだ時間があるね！\n訓練スペースで練習試合をして\n後半戦に備えようか？","jaName":"高町　なのは","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":405101,"motion":100,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509616":{"s":509616,"q":[5096161,5096162,5096163],"l":false,"a":2,"x":null,"y":null,"err":null,"bg":"21183","cn":"面对未知的对手，切忌大意……\n必须小心应对！","name":"菲特·T·哈洛温","ja":"未知の相手に油断は厳禁…\n気をつけていかないと！","jaName":"フェイト・T・ハラオウン","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_020.exp.json","id":405201,"motion":1,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509617":{"s":509617,"q":[5096171,5096172,5096173],"l":false,"a":3,"x":null,"y":null,"err":null,"bg":"21183","cn":"小心……！\n这个……也许是个危险的对手……！","name":"菲特·T·哈洛温","ja":"注意して…！\nこれは…危険な相手かも…！","jaName":"フェイト・T・ハラオウン","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_020.exp.json","id":405201,"motion":200,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509618":{"s":509618,"q":[5096181,5096182,5096183],"l":false,"a":4,"x":null,"y":null,"err":null,"bg":"21183","cn":"难道没有比我们更小的孩子\n参加吗……？","name":"八神疾风","ja":"わたしたちより小さい子は\n参加してないんかな…？","jaName":"八神　はやて","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":405301,"motion":100,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509619":{"s":509619,"q":[5096191,5096192,5096193],"l":false,"a":5,"x":null,"y":null,"err":null,"bg":"21183","cn":"到神滨市外面去，\n是不是还有更强的孩子们呢……？\n毕竟世界很大嘛～","name":"八神疾风","ja":"神浜市の外に行けば\nもっと強い子たちがおるんやろか…？\n世の中、広いもんなあ〜","jaName":"八神　はやて","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_011.exp.json","id":405301,"motion":1,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509667":{"s":509667,"q":[5096671,5096672,5096673],"l":false,"a":6,"x":null,"y":null,"err":null,"bg":"21183","cn":"身为镜界杯的冠军队伍，\n就得不断与强敌交战，\n拉开与对手们的差距才行！","name":"十咎桃子","ja":"ミラーズカップ優勝チームとしては\n常に強敵と戦って\nライバルと差をつけないとなっ！","jaName":"十咎　ももこ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_010.exp.json","id":101000,"motion":100,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509668":{"s":509668,"q":[5096681,5096682,5096683],"l":false,"a":7,"x":null,"y":null,"err":null,"bg":"21183","cn":"为了寻找强敌，还要往更深处走……？\n好吧，要是桃子她们想去，\n我就陪着去好了？","name":"水波玲奈","ja":"強敵を求めてもっと奥をめざす…？\nまあ、ももこたちがそうしたいなら\n付き合うけど？","jaName":"水波　レナ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_020.exp.json","id":100900,"motion":200,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509669":{"s":509669,"q":[5096691,5096692,5096693],"l":false,"a":8,"x":null,"y":null,"err":null,"bg":"21183","cn":"那个……要不就到这里吧？\n总觉得这里会冒出\n我很不擅长应付的对手啊……！","name":"秋野枫","ja":"あの…もう、やめない？\nなんかここ、すごく苦手な相手が\n出てくる気がするよぅ…！","jaName":"秋野　かえで","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_030.exp.json","id":101100,"motion":300,"pos":1,"posY":-50,"soulGem":0,"tear":0}},"509670":{"s":509670,"q":[5096701,5096702,5096703],"l":false,"a":9,"x":null,"y":null,"err":null,"bg":"21183","cn":"诶，真的假的……！？\n那几个孩子的复制体……\n这里竟然也有！？","name":"水波玲奈","ja":"えっ、うそ…！？\nあの子たちのコピー…\nここにもいたのね！？","jaName":"水波　レナ","actor":{"cheek":0,"eyeClose":0,"face":"mtn_ex_050.exp.json","id":100900,"motion":400,"pos":1,"posY":-50,"soulGem":0,"tear":0}}};
 var firstCupDB={"506301":{"s":506301,"q":[5063011],"a":1,"c":1,"l":false,"k":"AREA","x":1017.2,"y":3616.6,"bg":"21181","name":"高町奈叶","jn":"高町　なのは","ja":"最強魔法少女チーム決定戦かぁ…\nまずは訓練スペースの怪物を退治して\n準備運動だね！","cn":"最强魔法少女团体赛啊……\n先去打倒训练空间的怪物，\n做做热身吧！","event":1063,"weak":false,"objective":["ENEMY_COUNT",8]},"506302":{"s":506302,"q":[5063021],"a":2,"c":1,"l":false,"k":"AREA","x":880.4,"y":3422.6,"bg":"21181","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"試合前に魔力は回復してくれるみたい\n消耗は気にしないで\n思いっきり練習してよさそう","cn":"比赛前似乎会帮我们恢复魔力。\n不用在意消耗，\n尽情练习应该也没关系。","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",32000]},"506303":{"s":506303,"q":[5063031],"a":3,"c":1,"l":false,"k":"BOSS","x":1098.8,"y":3440.2,"bg":"21181","name":"八神疾风","jn":"八神　はやて","ja":"このあたりは安全って聞いたけど…\nちょっと、手ごわそうな相手やね！","cn":"听说这一带很安全……\n可这个对手，好像挺难缠的呀！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",300000]},"506304":{"s":506304,"q":[5063041,5063042,5063043],"a":1,"c":2,"l":false,"k":"AREA","x":691.3,"y":3294.3,"bg":"21181","name":"八神疾风","jn":"八神　はやて","ja":"あれっ…！？\nあっちで誰か戦ってる…？","cn":"咦……！？\n那边是不是有人在战斗……？","event":1063,"weak":false,"objective":["ENEMY_COUNT",20]},"506305":{"s":506305,"q":[5063051,5063052,5063053],"a":2,"c":2,"l":false,"k":"AREA","x":646.2,"y":3071.7,"bg":"21181","name":"高町奈叶","jn":"高町　なのは","ja":"魔法少女のコピー…\n練習相手には悪くないかも\n…わたしのコピーもいるのかな？","cn":"魔法少女的复制体……\n或许是不错的练习对手。\n……会不会也有我的复制体呢？","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",240000]},"506306":{"s":506306,"q":[5063061],"a":3,"c":2,"l":false,"k":"AREA","x":740.5,"y":2880.1,"bg":"21181","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"ちょっと不気味な場所だけど…\n本番前にもう少し戦っておきたいな\n試合には万全の調子で臨みたいし","cn":"这里虽然有点阴森……\n但正式比赛前，我还想再战斗一会儿。\n我想以最佳状态迎接比赛。","event":1063,"weak":false,"objective":["ENEMY_COUNT",25]},"506307":{"s":506307,"q":[5063071],"a":4,"c":2,"l":false,"k":"BOSS","x":528.4,"y":2876.9,"bg":"21183","name":"八神疾风","jn":"八神　はやて","ja":"ここ…大丈夫やろか？\n結構強いコピーさんもいるから\nあんまり奥へ行くなって言われたけど","cn":"这里……不要紧吧？\n他们说也有相当厉害的复制体，\n叫我们别太往深处走……","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",500000]},"506308":{"s":506308,"q":[5063081],"a":1,"c":3,"l":false,"k":"AREA","x":981.3,"y":2998.2,"bg":"21182","name":"十咎桃子","jn":"十咎　ももこ","ja":"いよいよミラーズカップの初戦だぞ！\n優勝できなかったらチームは解散…\n１回も負けられないな！","cn":"终于要迎来镜界杯的首战了！\n拿不到冠军，队伍就要解散……\n一场都不能输啊！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",80000]},"506309":{"s":506309,"q":[5063091,5063092,5063093],"a":2,"c":3,"l":false,"k":"AREA","x":1135.0,"y":2771.0,"bg":"21182","name":"秋野枫","jn":"秋野　かえで","ja":"ふぅ…なんとか勝てたよぉ…\n次の対戦相手は…や、やな予感…\n負けちゃったらどうしよう…？","cn":"呼……总算是赢了……\n下一场的对手是……有、有种不祥的预感……\n要是输了，该怎么办……？","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",240000]},"506310":{"s":506310,"q":[5063101],"a":3,"c":3,"l":false,"k":"BOSS","x":1366.1,"y":2721.6,"bg":"21181","name":"水波玲奈","jn":"水波　レナ","ja":"なっ…！？\n大会に参加してない魔法少女が…\nさては、鏡の魔女が生んだコピーね！","cn":"什……！？\n没有参赛的魔法少女……\n看来，是镜之魔女制造的复制体！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",600000]},"506311":{"s":506311,"q":[5063111],"a":1,"c":4,"l":false,"k":"AREA","x":1264.9,"y":2540.6,"bg":"21182","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"次の試合も、わたしの戦い方で…\n速攻で決めます！","cn":"下一场比赛，也要用我的战斗方式……\n速战速决！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",80000]},"506312":{"s":506312,"q":[5063121,5063122,5063123],"a":2,"c":4,"l":false,"k":"AREA","x":1037.4,"y":2419.7,"bg":"21182","name":"高町奈叶","jn":"高町　なのは","ja":"強そうな人たちが相手だよ…！\nでも、負けない！","cn":"对手都是些看起来很厉害的人……！\n不过，我不会输！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",250000]},"506313":{"s":506313,"q":[5063131,5063132,5063133],"a":3,"c":4,"l":false,"k":"AREA","x":857.1,"y":2252.1,"bg":"21183","name":"十咎桃子","jn":"十咎　ももこ","ja":"いよいよ、やちよさんたちとの対戦…\n昔のアタシとは違うってところ\n見せてやる！","cn":"终于要和八千代小姐她们交手了……\n我得让她们看看，\n我可不是从前的我了！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",600000]},"506314":{"s":506314,"q":[5063141],"a":4,"c":4,"l":false,"k":"BOSS","x":1047.5,"y":2191.6,"bg":"21181","name":"高町奈叶","jn":"高町　なのは","ja":"このあたりは魔力素が濃いみたい…\nちょっと…不吉な感じだね\n強いコピーがいるかも","cn":"这一带的魔力素似乎很浓……\n感觉……有点不祥呢。\n也许有很强的复制体在。","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",700000]},"506351":{"s":506351,"q":[5063511],"a":1,"c":5,"l":true,"k":"AREA","x":667.8,"y":2099.9,"bg":"21182","name":"游佐叶月","jn":"遊佐　葉月","ja":"練習試合なら付き合うよ！\nいちおう優勝狙ってたのに\n途中で負けちゃったからね","cn":"练习赛的话，我奉陪哦！\n毕竟本来也是冲着冠军来的，\n结果却在半途就输了。","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",60000]},"506353":{"s":506353,"q":[5063531,5063532,5063533],"a":3,"c":5,"l":true,"k":"AREA","x":645.9,"y":1696.6,"bg":"21182","name":"天音月夜","jn":"天音　月夜","ja":"さきほどは不覚を取りましたが\n練習試合でリベンジでございます…！\nねー、月咲ちゃん！","cn":"方才是在下失策了，\n这次定要在练习赛中一雪前耻……！\n对吧，月咲！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",240000]},"506355":{"s":506355,"q":[5063551],"a":1,"c":6,"l":true,"k":"AREA","x":857.5,"y":1557.1,"bg":"21183","name":"八神疾风","jn":"八神　はやて","ja":"クロスレンジは正直苦手やけど…\nここはなんとかしのぎ切るよ！","cn":"说实话，我不擅长近身战……\n但这回一定要想办法撑过去！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",100000]},"506356":{"s":506356,"q":[5063561,5063562,5063563],"a":2,"c":6,"l":true,"k":"AREA","x":1094.5,"y":1420.8,"bg":"21183","name":"高町奈叶","jn":"高町　なのは","ja":"近づかせないように突き放す！","cn":"把对手击退，不让对方靠近！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",200000]},"506357":{"s":506357,"q":[5063571],"a":3,"c":6,"l":true,"k":"BOSS","x":913.7,"y":1315.2,"bg":"21181","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"…危険な気配を感じる\nただ魔力が強いだけじゃない\nこれは…殺意を帯びた魔力？","cn":"……感觉到一股危险的气息。\n不单单是魔力强大，\n这是……带着杀意的魔力？","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",800000]},"506358":{"s":506358,"q":[5063581],"a":1,"c":7,"l":true,"k":"AREA","x":1356.0,"y":1342.7,"bg":"21181","name":"高町奈叶","jn":"高町　なのは","ja":"逃げた雫さんのコピー…\n早く探してつかまえないと\n次元災害が起きちゃうかも…！","cn":"逃走的雫小姐的复制体……\n得赶快找到并抓住她，\n不然可能会引发次元灾害……！","event":1063,"weak":false,"objective":["ENEMY_COUNT",60]},"506359":{"s":506359,"q":[5063591,5063592,5063593],"a":2,"c":7,"l":true,"k":"AREA","x":1413.3,"y":1074.2,"bg":"21181","name":"八神疾风","jn":"八神　はやて","ja":"魔法少女のお姉さんがた！\n時空管理局へのご協力感謝しますっ！","cn":"魔法少女姐姐们！\n感谢各位对时空管理局的协助！","event":1063,"weak":false,"objective":["ENEMY_COUNT",35]},"506360":{"s":506360,"q":[5063601],"a":3,"c":7,"l":true,"k":"BOSS","x":1581.8,"y":1200.9,"bg":"21181","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"ちょっと…奥に入りすぎたかな？\n鏡の世界で迷子にならないように\n気をつけないと…！","cn":"是不是……走得太深了？\n得小心，\n别在镜中世界迷路了……！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",800000]},"506361":{"s":506361,"q":[5063611,5063612,5063613],"a":1,"c":8,"l":true,"k":"AREA","x":1210.8,"y":970.5,"bg":"21181","name":"高町奈叶","jn":"高町　なのは","ja":"雫さんのコピー…どこだろ？\n近くにいるはずなんだけど…","cn":"雫小姐的复制体……在哪里呢？\n应该就在附近才对……","event":1063,"weak":false,"objective":["ENEMY_COUNT",35]},"506362":{"s":506362,"q":[5063621,5063622,5063623],"a":2,"c":8,"l":true,"k":"AREA","x":1152.0,"y":776.3,"bg":"21181","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"大変なことになっちゃったけど\nあとひと息で解決だよ！\nみんな、がんばろ！","cn":"虽然事情变得很棘手，\n但再加把劲就能解决了！\n大家，加油！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",250000]},"506315":{"s":506315,"q":[5063151,5063152,5063153],"a":1,"c":0,"l":false,"k":"CHALLENGE","x":1643.1,"y":3163.3,"bg":"21183","name":"高町奈叶","jn":"高町　なのは","ja":"後半戦開始まで、まだ時間があるね！\n訓練スペースで練習試合をして\n後半戦に備えようか？","cn":"离下半场开始还有些时间呢！\n要不要在训练空间打场练习赛，\n为下半场做好准备？","event":1063,"weak":false,"objective":["ENEMY_COUNT",10]},"506316":{"s":506316,"q":[5063161,5063162,5063163],"a":2,"c":0,"l":false,"k":"CHALLENGE","x":1643.6,"y":2933.6,"bg":"21183","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"未知の相手に油断は厳禁…\n気をつけていかないと！","cn":"面对未知的对手，切忌大意……\n必须小心应对！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",500000]},"506317":{"s":506317,"q":[5063171,5063172,5063173],"a":3,"c":0,"l":false,"k":"CHALLENGE","x":1643.6,"y":2712.0,"bg":"21183","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"注意して…！\nこれは…危険な相手かも…！","cn":"小心……！\n这个……也许是个危险的对手……！","event":1063,"weak":false,"objective":["ENEMY_COUNT",70]},"506318":{"s":506318,"q":[5063181,5063182,5063183],"a":4,"c":0,"l":false,"k":"CHALLENGE","x":1642.4,"y":2507.4,"bg":"21183","name":"八神疾风","jn":"八神　はやて","ja":"わたしたちより小さい子は\n参加してないんかな…？","cn":"难道没有比我们更小的孩子\n参加吗……？","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",650000]},"506319":{"s":506319,"q":[5063191,5063192,5063193],"a":5,"c":0,"l":false,"k":"CHALLENGE","x":1642.4,"y":2304.8,"bg":"21183","name":"八神疾风","jn":"八神　はやて","ja":"神浜市の外に行けば\nもっと強い子たちがおるんやろか…？\n世の中、広いもんなあ〜","cn":"到神滨市外面去，\n是不是还有更强的孩子们呢……？\n毕竟世界很大嘛～","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",1200000]},"506367":{"s":506367,"q":[5063671,5063672,5063673],"a":6,"c":0,"l":true,"k":"CHALLENGE","x":363.3,"y":1364.3,"bg":"21183","name":"十咎桃子","jn":"十咎　ももこ","ja":"ミラーズカップ優勝チームとしては\n常に強敵と戦って\nライバルと差をつけないとなっ！","cn":"身为镜界杯的冠军队伍，\n就得不断与强敌交战，\n拉开与对手们的差距才行！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",500000]},"506368":{"s":506368,"q":[5063681,5063682,5063683],"a":7,"c":0,"l":true,"k":"CHALLENGE","x":365.2,"y":1129.5,"bg":"21183","name":"水波玲奈","jn":"水波　レナ","ja":"強敵を求めてもっと奥をめざす…？\nまあ、ももこたちがそうしたいなら\n付き合うけど？","cn":"为了寻找强敌，还要往更深处走……？\n好吧，要是桃子她们想去，\n我就陪着去好了？","event":1063,"weak":false,"objective":["ENEMY_COUNT",75]},"506369":{"s":506369,"q":[5063691,5063692,5063693],"a":8,"c":0,"l":true,"k":"CHALLENGE","x":365.2,"y":921.8,"bg":"21183","name":"秋野枫","jn":"秋野　かえで","ja":"あの…もう、やめない？\nなんかここ、すごく苦手な相手が\n出てくる気がするよぅ…！","cn":"那个……要不就到这里吧？\n总觉得这里会冒出\n我很不擅长应付的对手啊……！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",650000]},"506370":{"s":506370,"q":[5063701,5063702,5063703],"a":9,"c":0,"l":true,"k":"CHALLENGE","x":364.3,"y":702.1,"bg":"21183","name":"水波玲奈","jn":"水波　レナ","ja":"えっ、うそ…！？\nあの子たちのコピー…\nここにもいたのね！？","cn":"诶，真的假的……！？\n那几个孩子的复制体……\n这里竟然也有！？","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",700000]},"506352":{"s":506352,"q":[5063521,5063522,5063523],"a":2,"c":5,"l":true,"k":"AREA","x":529.4,"y":1904.1,"bg":"21182","name":"常盘七香","jn":"常盤　ななか","ja":"本当は決勝で会いたかったのですが…\n真剣勝負でいきましょう\nおたがいを、高めあうために…！","cn":"其实，本来想在决赛与您相见的……\n让我们认真一决胜负吧。\n为了让彼此都能有所进步……！","event":1063,"weak":true,"objective":["TOTAL_DAMAGE",320000]},"506354":{"s":506354,"q":[5063541],"a":4,"c":5,"l":true,"k":"BOSS","x":384.2,"y":1746.1,"bg":"21181","name":"高町奈叶","jn":"高町　なのは","ja":"この結界は、奥の鏡層に行くほど\n強いコピーが現れるんだって！\n未知の強敵…会ってみたい気もするね","cn":"听说在这个结界里，镜层越深，\n出现的复制体就越强！\n未知的强敌……也有点想见识一下呢。","event":1063,"weak":true,"objective":["TOTAL_DAMAGE",700000]},"506363":{"s":506363,"q":[5063631],"a":3,"c":8,"l":true,"k":"BOSS","x":983.8,"y":928.2,"bg":"21181","name":"十咎桃子","jn":"十咎　ももこ","ja":"勝利の秘訣？\nやっぱチームワークだろ！","cn":"取胜的秘诀？\n果然还是团队合作吧！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",800000]},"506364":{"s":506364,"q":[5063641],"a":1,"c":9,"l":true,"k":"BOSS","x":893.9,"y":612.5,"bg":"21183","name":"八神疾风","jn":"八神　はやて","ja":"わたしのコピーか…厄介やなあ\n巻き添えとか気にしないで\nでっかい魔法撃ってきそうやしなぁ…","cn":"我的复制体啊……还真棘手呢。\n她大概会不管会不会殃及别人，\n直接轰出大威力魔法吧……","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",1800000]},"506365":{"s":506365,"q":[5063651],"a":2,"c":9,"l":true,"k":"BOSS","x":1168.1,"y":498.3,"bg":"21183","name":"菲特·T·哈洛温","jn":"フェイト・T・ハラオウン","ja":"大丈夫…\nわたしたちのチームワークは\n誰にもコピーできない…！","cn":"没关系……\n我们的团队默契，\n谁都复制不了……！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",2500000]},"506366":{"s":506366,"q":[5063661],"a":3,"c":9,"l":true,"k":"BOSS","x":1417.8,"y":609.2,"bg":"21183","name":"高町奈叶","jn":"高町　なのは","ja":"いよいよ、最後の一体…！\n後のことは考えずに\n全力全開でやっつけよ！","cn":"终于，只剩下最后一个了……！\n别去考虑之后的事，\n火力全开，把它打倒吧！","event":1063,"weak":false,"objective":["TOTAL_DAMAGE",3500000]}};
 function display1063(profile,method,path,params,stamp){
  var ev=1063;if(path!=='/magica/api/page/EventSingleRaidTop'||!profile||!profile.contentClock||profile.contentClock.mode!=='historical'||(profile.activityOverride||{}).ordinarySelectionId==='none'||typeof stamp!=='string'||stamp<'2019/06/17 16:00:00'||stamp>'2019/07/01 14:59:59'||params.eventId!=null&&String(params.eventId)!=='1063'||params.regularEventId!=null)return null;
  if(method!=='POST'&&method!=='GET')return {status:405,body:{resultCode:'error',errorCode:'historical_display_read_only'}};
  var st=profile.state,owner=st&&st.gameUser&&st.gameUser.userId;if(typeof owner!=='string'||!owner)return {status:409,body:{resultCode:'error',errorCode:'historical_display_no_owner'}};
  var late=stamp>='2019/06/24 16:00:00',any=false,partial=false,ss=Object.create(null),qs=Object.create(null),pts=Object.create(null),qid=Object.create(null),dups=new Set(),bad=new Set(),out=[],seen=new Set();
  function rows(k){if(st[k]==null)return [];if(!Array.isArray(st[k])){partial=true;return [];}return st[k];}
  function ed(v){return v==null||v===ev;}
  function flat(v){return String(v).normalize('NFKC').replace(/<br\s*\/?>|[@＠\s]/gi,'').replace(/最後の一体/g,'最後の1体');}
  function exact(v,a,b){return v==null||flat(v)===flat(a)||flat(v)===flat(b);}
  Object.keys(firstCupDB).forEach(function(k){firstCupDB[k].q.forEach(function(id){qid[id]=+k;});});
  // In a mixed export, a positive row belongs to the signed-in save only.
  // Keep the original incomplete-data behavior when no matching owned row exists.
  function foreign(v){return typeof v.userId==='string'&&v.userId.trim()!==''&&v.userId!==owner;}
  function ownKeys(list,key){var ids=new Set();list.forEach(function(v){if(v&&v.userId===owner){var k=key(v);if(k!=null)ids.add(k);}});return ids;}
  function pointKey(v){return v.point&&Number.isSafeInteger(v.point.sectionId)&&Number.isSafeInteger(v.pointId)?v.point.sectionId+':'+v.pointId:null;}
  function collect(key,idkey,nested,dest,sections){var list=rows(key),mine=ownKeys(list,function(v){return Number.isSafeInteger(v[idkey])?v[idkey]:null;});list.forEach(function(v){if(!v||foreign(v)&&mine.has(v[idkey]))return;var m=v[nested],id=v[idkey],sid=sections?id:qid[id];if(!firstCupDB[sid]&&v.eventId!==ev&&(!m||m.eventId!==ev))return;any=true;if(!firstCupDB[sid])return;
    if(v.userId!==owner||!Number.isSafeInteger(id)||!ed(v.eventId)||m&&(!ed(m.eventId)||m[idkey]!=null&&m[idkey]!==id||m.sectionId!=null&&m.sectionId!==sid||sections&&m.questType!=null&&m.questType!=='SINGLERAID')||Object.prototype.hasOwnProperty.call(dest,id)){dest[id]=null;bad.add(sid);partial=true;return;}dest[id]=v;});}
  collect('userSectionList','sectionId','section',ss,true);collect('userQuestBattleList','questBattleId','questBattle',qs,false);
  var pointRows=rows('userEventSingleRaidPointList'),ownPointKeys=ownKeys(pointRows,pointKey);
  pointRows.forEach(function(v){if(!v||foreign(v)&&ownPointKeys.has(pointKey(v)))return;var m=v.point,sid=m&&m.sectionId;if(v.eventId!==ev&&(!m||m.eventId!==ev)&&!firstCupDB[sid])return;any=true;
    if((v.userId!==owner)||!ed(v.eventId)||!m||!ed(m.eventId)||!firstCupDB[sid]||!Number.isSafeInteger(sid)){if(firstCupDB[sid])bad.add(sid);partial=true;return;}var d=firstCupDB[sid],id=v.pointId;
    if(!Number.isSafeInteger(id)||id<=0||m.pointId!=null&&m.pointId!==id||d.k==='CHALLENGE'&&m.areaSubNo!=null&&m.areaSubNo!==d.a||m.pointType!=null&&(d.k==='BOSS'?['BOSS','EXTRA_BOSS'].indexOf(m.pointType)<0:d.k==='CHALLENGE'?m.pointType!=='CHALLENGE':['LARGE','SMALL'].indexOf(m.pointType)<0)||!exact(m.displayCharaMessage,d.ja,d.cn)||!exact(m.displayCharaName,d.jn,d.name)||pts[sid]||!['NEW','CLEAR'].includes(v.status)){bad.add(sid);partial=true;}if(seen.has(id))dups.add(id);seen.add(id);pts[sid]=v;
  });
  if(st.userEventSingleRaid&&st.userEventSingleRaid.eventId===ev)any=true;
  ['userEventSingleRaidList','userEventSingleRaidChallengeList'].forEach(function(k){if(rows(k).some(function(x){return x&&x.eventId===ev;}))any=true;});
  function good(sid){var d=firstCupDB[sid],p=pts[sid];return d&&ss[sid]&&ss[sid].canPlay===true&&!bad.has(sid)&&(!p||!dups.has(p.pointId))&&d.q.some(function(id){return !!qs[id];});}
  function cupStart(sid){return firstCupDB[sid].l?'2019/06/24 16:00:00':'2019/06/17 16:00:00';}
  function recorded1063(t,sid){return recordedMapTime(t,stamp,cupStart(sid));}
  function beaten(sid){return good(sid)&&(ss[sid].cleared===true||firstCupDB[sid].q.some(function(id){return qs[id]&&qs[id].cleared===true;})||!!(pts[sid]&&(pts[sid].status==='CLEAR'||recorded1063(pts[sid].clearedAt,sid))));}
  function areaDone(sid){var p=pts[sid];return !!(good(sid)&&p&&recorded1063(p.completedAt,sid));}
  // A point just before part two opened cannot prove a part-two win.
  // Keep the 4-3 gate on part one and compare both bound checks in game time.
  function cupWinTime(sid,v){
   var end='2019/07/01 15:00:00';
   if(!recordedMapTime(v,end,cupStart(sid))||recordedMapTime(v,end,end))return 0;
   return recorded1063(v,sid)?1:-1;
  }
  function cupQuestTime(sid,q){
   if(!q||q.cleared!==true)return 0;
   var first=cupWinTime(sid,q.firstClearedAt),last=cupWinTime(sid,q.lastClearedAt);
   if(first)return first;
   // A later repeat alone cannot date the first clear. A past last clear is a win.
   return last>0||last<0&&q.clearCount===1&&!q.firstClearedAt?last:0;
  }
  // Only for the original 1063 challenge prerequisites. A completed area
  // is independently sufficient; never infer a first win from a later repeat.
  function cupWinAtClock(sid){
   if(!good(sid))return false;
   var z=ss[sid],p=pts[sid],ts=[z.cleared===true?cupWinTime(sid,z.clearedAt):0,p?cupWinTime(sid,p.clearedAt):0];
   firstCupDB[sid].q.forEach(function(id){ts.push(cupQuestTime(sid,qs[id]));});
   if(ts.indexOf(1)>=0)return true;
   return ts.indexOf(-1)<0&&!!beaten(sid);
  }
  var clear43=cupWinAtClock(506313),eight=areaDone(506361)&&areaDone(506362);
  function clearedAreaOrQuest(sid){return cupWinAtClock(sid)||areaDone(sid);}
  function challengeGate1063(sid){
   return sid>=506315&&sid<=506318||sid>=506366&&sid<=506369;
  }
  function meetsGates(sid,d){if(d.l&&(!late||!clear43))return false;
   if(d.k==='BOSS'&&d.c>=1&&d.c<=8){return Object.keys(firstCupDB).every(function(k){var v=firstCupDB[k];return v.c!==d.c||v.k!=='AREA'||areaDone(+k);});}
   if(d.k==='CHALLENGE'){
    if(d.a<=5&&!clear43)return false;
    if(d.a>=6&&!clearedAreaOrQuest(506366))return false;
    var start=d.a<=5?1:6;for(var i=start;i<d.a;i++){var prev=i<=5?506314+i:506361+i;if(!clearedAreaOrQuest(prev))return false;}
   }return true;
  }
  Object.keys(firstCupDB).forEach(function(k){var sid=+k,d=firstCupDB[k],z=ss[k],v=pts[k],m=v&&v.point,opening=!any&&!partial&&sid===506301;
   if(!opening&&(!good(sid)||(!v&&!d.q.some(function(id){var q=qs[id];return q&&(q.canPlay===true||q.cleared===true); }))))return;
   if(!meetsGates(sid,d))return;
   var isRealXY=m&&Number.isSafeInteger(m.pointX)&&m.pointX>=0&&m.pointX<2048&&Number.isSafeInteger(m.pointY)&&m.pointY>=0&&m.pointY<4096;
   var it={sectionId:sid,pointId:v?v.pointId:null,kind:d.k==='CHALLENGE'?'challenge':'area',chapter:d.c,area:d.a,x:isRealXY?m.pointX:d.x,y:isRealXY?m.pointY:d.y,geometrySource:isRealXY?'saved':'2019-recording',status:opening?'NEW':v?v.status:'RECORDED',source:opening?'opening':v?'owned-point':'owned-section',difficultyProgress:[]};
   var gate=challengeGate1063(sid);
   if(it.status==='CLEAR'&&(sid===506313&&!clear43||gate&&(cupWinTime(sid,v.clearedAt)<0||!cupWinAtClock(sid))))it.status='RECORDED';
   if(v&&recorded1063(v.completedAt,sid))it.observedMissionComplete=true;
   if(v&&(v.completedAt==null||it.observedMissionComplete)&&Number.isSafeInteger(v.missionCount)&&v.missionCount>=0)it.observedMissionCount=v.missionCount;
   if(m&&['ENEMY_COUNT','TOTAL_DAMAGE','MAGIA_COUNT'].includes(m.missionType)&&Number.isSafeInteger(m.missionRequiredCount)&&m.missionRequiredCount>0&&(!d.objective||m.missionType===d.objective[0]&&m.missionRequiredCount===d.objective[1]))it.observedObjective=[m.missionType,m.missionRequiredCount];
   if(z&&z.section&&String(z.section.imagePath)===d.bg)it.observedBg=String(z.section.imagePath);
   d.q.forEach(function(id){var q=qs[id];if(q){var n={id:id};if(typeof q.canPlay==='boolean')n.playable=q.canPlay;if((sid===506313||gate)&&cupQuestTime(sid,q)<0){it.difficultyProgress.push(n);return;}
    if(gate&&q.cleared===true&&cupWinTime(sid,q.lastClearedAt)<0){
     if(cupQuestTime(sid,q)>0)n.cleared=true;
     it.difficultyProgress.push(n);return;
    }
    if(typeof q.cleared==='boolean')n.cleared=q.cleared;var ms=[q.missionStatus1,q.missionStatus2,q.missionStatus3].map(function(v){return v==='CLEARED'?true:v==='NON_CLEAR'?false:null;});if(ms.some(function(v){return v!==null;}))n.missions=ms;it.difficultyProgress.push(n);}});
   out.push(it);
  });
  return {status:200,body:{resultCode:'success',currentTime:stamp,offlineNanohaFirst:{schema:'selection-map-1063/1',readOnly:true,eventId:1063,phase:late?2:1,chapterFourClear:clear43,chapterEightAreasDone:eight,mode:!any&&!partial?'opening':out.length?'saved':'incomplete',incomplete:partial,points:out}}};
 }


 function display1096(p,m,u,i,t){return displayHistoricalRaid(p,m,u,i,t,1096,db1096,ch1096,'2020/04/22 17:00:00','2020/05/01 14:59:59',null,'offlineNanohaRerun');}
 function display1102(p,m,u,i,t){return displayHistoricalRaid(p,m,u,i,t,1102,db1102,ch1102,'2020/06/19 17:00:00','2020/06/29 14:59:59','2020/06/24 17:00:00','offlineLegendFirst');}
 function display1158(p,m,u,i,t){return displayHistoricalRaid(p,m,u,i,t,1158,db1158,ch1158,'2022/03/07 16:00:00','2022/03/18 14:59:59','2022/03/11 16:00:00','offlineLegendRerun');}
 function display1123(p,m,u,i,t){return displayHistoricalRaid(p,m,u,i,t,1123,db1123,ch1123,'2021/01/25 18:00:00','2021/02/05 14:59:59','2021/01/29 16:00:00','offlineMemorableFlower');}
 // Original 2019 single-raid battle material; not a rerun or a global quest grant.
 function nanohaEncounter(c,id){
  if(!Number.isSafeInteger(id)||!c||!c.firstNanohaNative||c.firstNanohaNative.eventId!==1063)return null;
  var bank=c.firstNanohaNative,x=bank.quests[String(id)],q=x&&x.master,sec=q&&bank.sections[String(q.sectionId)];
  if(!q||!sec||sec.eventId!==1063||q.eventId!==1063||q.questBattleId!==id||!firstCupDB[sec.sectionId]||firstCupDB[sec.sectionId].q.indexOf(id)<0)return null;
  return {quest:q,section:sec,native:x.native,enemySkills:x.enemySkills};
 }
 function rerun1096Opening(profile,c,stamp){
  var st=profile&&profile.state,owner=st&&st.gameUser&&st.gameUser.userId,bank=c&&c.nanoha1096Opening,ed=c&&c.singleRaidArchiveMasters&&c.singleRaidArchiveMasters.editions[1096];
  if(!owner||!bank||!ed||!st.user||st.user.tutorialId!=='TU997'||profile.battleSession||profile.scene0Session||profile.nativePrologue&&profile.nativePrologue.phase==='opening'||String(st.gameUser.userQuestBattleResultId||'')||stamp<'2020/04/22 17:00:00'||stamp>'2020/05/01 14:59:59')return null;
  var response=display1096(profile,'GET','/magica/api/page/EventSingleRaidTop',{},stamp),cap=response&&response.body.offlineNanohaRerun;
  var saved=profile.offlineNanoha1096First,live=saved&&saved.owner===owner&&saved.policy==='nanoha-first-v1'&&Number.isSafeInteger(saved.count)&&saved.count>=0&&saved.count<=8;
  if(!cap||!cap.points.some(function(p){return p.pointId===11&&p.sectionId===509601;})||!live&&!(cap.mode==='opening'&&cap.points.length===1)||saved&&!live)return null;
  var read=(st.userQuestAdventureList||[]).filter(function(r){return r&&r.adventureId===ed.pointBySection[509601].startStory;});
  var qr=(st.userQuestBattleList||[]).filter(function(r){return r.questBattleId===5096011;}),sr=(st.userSectionList||[]).filter(function(r){return r.sectionId===509601;});
  if(read.length!==1||read[0].userId!==owner||live&&(qr.length!==1||sr.length!==1||qr[0].userId!==owner||sr[0].userId!==owner||qr[0].canPlay!==true||sr[0].canPlay!==true)||!live&&(qr.length||sr.length))return null;
  return ed.questBattle[5096011];
 }
 // Only a locally earned opening with a known clean beginning, or the same
 // already started local area. A museum/archive marker is not admission.
 function rerun1096Second(p,c,stamp){return nanohaBoundArea(p,c,stamp,false,false);}
 function rerun1096Area21(p,c,stamp,offerStory,id){return nanohaBoundArea(p,c,stamp,true,offerStory,id);}
 function nanohaBoundArea(p,c,stamp,is21,offerStory,id){
  var sid=is21?509604:509602,pid=is21?21:12,limit=is21?20:32000,kind=is21?'ENEMY_COUNT':'TOTAL_DAMAGE',policy=is21?'area21-kills-v1':'area12-damage-v1',reward=is21?'ITEM_EVENT_SINGLERAID_1096_EXCHANGE_2_3':'ITEM_EVENT_SINGLERAID_1096_EXCHANGE_2_1',input=c.nanoha1096Opening&&(is21?c.nanoha1096Opening.area21:c.nanoha1096Opening.area12);
  var qid=id||sid*10+1;if(qid!==sid*10+1&&(!is21||[5096042,5096043].indexOf(qid)<0||!input||!input.upper||input.upper.settleOnly===true||!input.upper[qid]))return null;
  if(!input||input.settleOnly===true||!rerun1096Opening(p,c,stamp))return null;
  var s=p.state,a=p.offlineNanoha1096First,u=s.gameUser.userId;if(!a||a.owner!==u||a.next!==true||a.nextHeld||is21&&(!a.area12||a.area12.owner!==u||a.area12.next!==true))return null;
  var points=(s.userEventSingleRaidPointList||[]).filter(function(x){return x&&x.pointId===pid&&(x.eventId===1096||x.point&&x.point.eventId===1096);}),
      rows=s.userSectionList.filter(function(x){return x.sectionId===sid;}),qs=s.userQuestBattleList.filter(function(x){return is21?[5096041,5096042,5096043].indexOf(x.questBattleId)>=0:x.questBattleId===sid*10+1;});
  var x=points[0],sec=rows[0],next=is21?a.area21:a.area12;
  if(points.length!==1||rows.length!==1||x.userId!==u||x.eventId!==1096||!x.point||x.point.eventId!==1096||x.point.pointId!==pid||x.point.sectionId!==sid||x.point.missionType!==kind||x.point.missionRequiredCount!==limit||x.point.missionRewardCodes!==reward||x.point.connectPointId!==(is21?22:21)||sec.userId!==u||sec.canPlay!==true||sec.eventId!=null&&sec.eventId!==1096||x.status!=='NEW'&&x.status!=='CLEAR')return null;
  if(next){if(next.owner!==u||next.policy!==policy||!Number.isSafeInteger(next.count)||next.count<0||next.count>limit||x.missionCount!==next.count||!qs.length||qs.some(function(row,i){return qs.slice(0,i).some(function(t){return t.questBattleId===row.questBattleId;})||row.userId!==u||row.canPlay!==true||row.sectionId!==sid||row.eventId!=null&&row.eventId!==1096||row.questBattleId!==sid*10+1&&(!next.startedTiers||next.startedTiers[row.questBattleId]!==true);})||typeof sec.cleared!=='boolean'||sec.cleared!==(x.status==='CLEAR'))return null;}
  else if([x.createdAt,sec.createdAt].some(function(v){return v!=null&&!recordedMapTime(v,stamp,'2020/04/22 17:00:00');})||qs.length||x.status!=='NEW'||sec.cleared!==false||x.missionCount!==0||x.completedAt||x.clearedAt||sec.completedAt||sec.clearedAt)return null;
  if(is21){
   if(x.point.startStory!=='509601-18_wNSgQ'||x.point.clearStory!=='509601-2_wNSgQ'||x.point.completeStory!==x.point.clearStory)return null;
   var read=s.userQuestAdventureList.filter(function(v){return v.adventureId===x.point.startStory;}),post=s.userQuestAdventureList.filter(function(v){return v.adventureId===x.point.clearStory;});
   if(read.length>1||read.length&&read[0].userId!==u||post.length>1||post.length&&post[0].userId!==u||!offerStory&&(!read.length||next&&(next.cleared||next.count===20)&&!post.length))return null;
  }
  return c.singleRaidArchiveMasters.editions[1096].questBattle[qid];
 }
 function nanoha1096Slice(c){
  if(!c.nanoha1096Opening||c.nanoha1096Sliced)return c;function head(o){var t={};Object.keys(o).forEach(function(k){t[k]=o[k];});return t;}
  var out=head(c),tables=head(c.tables),b=head(c.battle),bank=c.nanoha1096Opening,e=c.singleRaidArchiveMasters.editions[1096];out.tables=tables;out.battle=b;out.nanoha1096Sliced=true;
  tables.questBattle=head(c.tables.questBattle);tables.section=head(c.tables.section);b.quests=head(c.battle.quests);[509601,509602,509604,509605].forEach(function(s){tables.section[s]=e.section[s];});
  function addBound(id,input){var q=head(e.questBattle[id]);var weights=q.addDropLotArr.split(',').map(Number);if(weights.length!==Object.keys(q.addDropLotMap).length||!weights.every(function(w,i){return q.addDropLotMap[i]===w;})||q.parameterMap.WAVE_LIMIT_DROP!=='106301')throw Error('nanoha1096_quest_lottery');q.addDropLotMap=weights;
  tables.questBattle[id]=q;var d={native:input.native,enemySkills:input.enemySkills,normalParty:true,maxPlayers:4,formationSheetIds:Object.keys(c.tables.formationSheet).map(Number),prerequisites:[],tutorialIds:['TU997'],localSupportIds:Object.keys(c.battle.localHelpers||{}),nativeStoryIds:[],costRule:{policy:'normal-base-ap-v1',questBattleId:id,basis:'quest',baseCost:q.ap},rewardRules:{policy:'nanoha1096-native-first-local-v1',additionalDrop:{policy:'master-count-lottery-v1',itemId:q.addDropItemId}}};
  b.quests[id]=head(d);b.quests[id].repeat=d;}addBound(5096011,bank);if(bank.area12)addBound(5096021,bank.area12);if(bank.area21){addBound(5096041,bank.area21);[5096042,5096043].forEach(function(id){if(bank.area21.upper&&bank.area21.upper[id])addBound(id,bank.area21.upper[id]);});}return out;
 }
 function prepare1063Party(profile,c,params,runId,wall){
  var id=params&&params.questBattleId,x=nanohaEncounter(c,id);
  if(!x)throw Error('nanoha_first_encounter_unbound');
  var stamp=Clock.format(Clock.time(profile,wall)),map=display1063(profile,'GET','/magica/api/page/EventSingleRaidTop',{eventId:1063},stamp);
  if(!map||map.status!==200)throw Error('nanoha_first_wrong_period');
  var s=profile.state,owner=s.gameUser.userId,panel=map.body.offlineNanohaFirst,row=panel.points.filter(function(p){return p.sectionId===x.section.sectionId;});
  if(row.length!==1||panel.incomplete)throw Error('nanoha_first_section_not_available');
  // Only the first original quest currently has direct support/formation evidence.
  if(id!==5063011||x.section.sectionId!==506301||String(x.quest.npcHelpId)!=='162')throw Error('nanoha_first_other_party_unverified');
  if(!Number.isSafeInteger(params.deckType)||params.deckType<11||params.deckType>15||!runId||typeof runId!=='string')throw Error('nanoha_first_quest_deck_required');
  var opening=row[0].source==='opening'&&row[0].status==='NEW'&&panel.mode==='opening';
  var qs=(s.userQuestBattleList||[]).filter(function(r){return r.questBattleId===id;}),ss=(s.userSectionList||[]).filter(function(r){return r.sectionId===x.section.sectionId;});
  if(opening?(qs.length||ss.length):(qs.length!==1||ss.length!==1||qs[0].userId!==owner||ss[0].userId!==owner||ss[0].canPlay!==true||qs[0].canPlay===false))throw Error('nanoha_first_conflicting_progress');
  // The original 1-1 recording shows normal players beside NPC 162; never make a guessed NPC body.
  if(params.npcHelpId!==undefined)throw Error('nanoha_first_162_native_input_not_verified');
  var st=Object.create(s);
  if(opening){st.userQuestBattleList=(s.userQuestBattleList||[]).concat([{userId:owner,questBattleId:id,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR'}]);
   st.userSectionList=(s.userSectionList||[]).concat([{userId:owner,sectionId:x.section.sectionId,canPlay:true,cleared:false}]);}
  if(s.user.tutorialId!=='TU997')throw Error('nanoha_first_tutorial_not_complete');
  var local=c.battle.localHelpers||{},allowed=Object.keys(local).filter(function(k){return Profiles.localSupportAccess(s,c,local[k],stamp);});
  if(!params.helperUserId||(allowed.indexOf(params.helperUserId)<0&&!Battle.slotSupportId(params.helperUserId)))throw Error('nanoha_first_select_available_helper');
  function head(o){var out={};Object.keys(o).forEach(function(k){out[k]=o[k];});return out;}
  var slice=head(c),tables=head(c.tables),b=head(c.battle);slice.tables=tables;slice.battle=b;
  tables.questBattle=Object.create(c.tables.questBattle);tables.section=Object.create(c.tables.section);b.quests=Object.create(c.battle.quests);
  tables.questBattle[id]=x.quest;tables.section[x.section.sectionId]=x.section;
  var eligible=Object.keys(c.tables.formationSheet).map(Number).filter(function(n){return Number.isSafeInteger(n)&&n>0;});
  b.quests[id]={native:x.native,enemySkills:x.enemySkills,normalParty:true,maxPlayers:4,formationSheetIds:eligible,prerequisites:[],tutorialIds:['TU997'],localSupportIds:allowed,costRule:{policy:'normal-base-ap-v1',questBattleId:id,basis:'quest',baseCost:x.quest.ap}};
  // build() reads owned cards/equipment, resolves the selected helper and creates per-run enemy keys.
  // Never call start/get/result here: this step must not debit AP, persist progress or award provisional drops.
  return Battle.build(st,slice,params,runId,Clock.format(wall),wall,stamp);
 }


 // Archive-only: an own, dated, edition-bound battle can witness its own
 // selection even when the point and section rows were lost. Not an area
 // objective, and never a substitute for the first edition's calendar gates.
 function rumorsSparseMenuClear(eid,sid,ids,qs,from,now){
  var witnessed=false;
  for(var i=0;i<ids.length;i++){
   var x=qs[ids[i]];if(!x)continue;
   var b=x.questBattle;
   if(!b||b.eventId!==eid||b.sectionId!==sid||b.questBattleId!==ids[i]||b.questBattleType!=='NORMAL'||b.sectionIndex!==i+1||
      x.eventId!=null&&x.eventId!==eid||x.sectionId!=null&&x.sectionId!==sid||x.sectionIndex!=null&&x.sectionIndex!==b.sectionIndex||
      x.canPlay!==undefined&&x.canPlay!==true)return false;
   if(x.cleared===false&&x.clearCount===0&&x.firstClearedAt==null&&x.lastClearedAt==null)continue;
   var f=x.firstClearedAt,l=x.lastClearedAt,fmt=/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/;
   if(x.cleared!==true||!Number.isSafeInteger(x.clearCount)||x.clearCount<1||typeof f!=='string'||typeof l!=='string'||
      !fmt.test(f)||!fmt.test(l)||f>l||!recordedMapTime(f,now,from)||!recordedMapTime(l,eid===1075?'2019/11/11 14:59:59':'2021/01/25 14:59:59',from)||f!==l&&x.clearCount<2&&l>now)return false;
   witnessed=true;
  }
  return witnessed;
 }


 // These are request-local indexes, already checked for owner, edition and
 // duplicate ids. Project each witness separately; one later clear must not
 // overwrite a different rank's earlier win, or erase an earlier objective.
 // A mission total belongs to its completion, not necessarily to the
 // first cleared difficulty. Unknown prior progress is not a zero.
 function raidPointAsOf(w,s,now,lo,end){
  if(!w||w.status!=='NEW'&&w.status!=='CLEAR'||w.sectionId!=null&&w.sectionId!==s||
     w.point.userId!=null&&w.point.userId!==w.userId||
     w.createdAt!=null&&!recordedMapTime(w.createdAt,now,lo))return w;
  var n=w.point.missionRequiredCount;
  if(Number.isSafeInteger(w.missionCount)&&w.missionCount>0&&
     (n==null||Number.isSafeInteger(n)&&n>0&&w.missionCount>=n)&&
     archivePendingMoment(w.completedAt,now,lo,end,w.createdAt))
   w=Object.assign({},w,{missionCount:null});
  return w;
 }
// Entries for 1-1 are also used for the local first battle. Keep those
 // receipts out of this projection. Only dated owner rows in this edition
 // can contradict the corresponding saved flag. Never collapse the three
 // independent sources of a win into one date.
 function raidStartAsOf(ps,ss,qs,db,s,eid,uid,now,lo,end){
  var w=ps[s],u=ss[s];
  function later(t,c){return archivePendingMoment(t,now,lo,end,c);}
  function member(v){return v.userId===uid&&v.eventId===eid&&(v.sectionId==null||v.sectionId===s);}
  function nested(v){return v&&v.eventId===eid&&v.sectionId===s&&(v.userId==null||v.userId===uid);}
  function reached(t){return recordedMapTime(t,now,lo);}
  if(w){
   if(!member(w)||!nested(w.point)||w.status!=='CLEAR'&&w.status!=='NEW')return;
   if(later(w.createdAt)){
    if((w.clearedAt==null||later(w.clearedAt,w.createdAt))&&
       (w.completedAt==null||later(w.completedAt,w.createdAt))&&
       (w.status==='NEW'||w.clearedAt!=null))delete ps[s];
   }else if(w.createdAt==null||reached(w.createdAt)){
    w=ps[s]=raidPointAsOf(w,s,now,lo,end);
    if(w.status==='CLEAR'&&later(w.clearedAt,w.createdAt))
     ps[s]=Object.assign({},w,{status:'NEW'});
   }
  }
  if(u&&u.cleared===true&&member(u)&&nested(u.section)&&u.section.questType==='SINGLERAID'&&
     (u.createdAt==null||menuWindowInstant(u.createdAt,lo,end))&&later(u.clearedAt,u.createdAt))
   ss[s]=Object.assign({},u,{cleared:false});
  db[s].q.forEach(function(id,index){
   var b=qs[id],q=b&&b.questBattle;
   if(!b||!member(b)||!nested(q)||q.questBattleId!==id||q.sectionIndex!=null&&q.sectionIndex!==index+1||
      b.cleared!==true||b.createdAt!=null&&!menuWindowInstant(b.createdAt,lo,end)||
      b.clearCount!=null&&(!Number.isSafeInteger(b.clearCount)||b.clearCount<1))return;
   var f=b.firstClearedAt,l=b.lastClearedAt;
   if(l!=null&&!menuWindowInstant(l,lo,end,b.createdAt)||f!=null&&!menuWindowInstant(f,lo,end,b.createdAt))return;
   var ahead=later(f,b.createdAt)&&(l==null||later(l,b.createdAt))||
      f==null&&b.clearCount===1&&later(l,b.createdAt);
   if(!ahead&&!(reached(f)&&later(l,b.createdAt)&&b.clearCount>1))return;
   var v=qs[id]=Object.assign({},b);
   if(ahead)v.cleared=false;
   delete v.missionStatus1;delete v.missionStatus2;delete v.missionStatus3;
  });
 }

 function raidMenuAsOf(ps,ss,qs,db,bad,eid,from,now,end){
  Object.keys(db).forEach(function(k){
   var s=Number(k),def=db[k],w=ps[k],u=ss[k];
   // 1061's first two areas have their own settlement and damage clocks.
   if(bad.has(s)||eid===1061&&(s===506101||s===506102))return;
   var lo=eid===1075&&def.l?'2019/11/06 16:00:00':from;
   function reached(t){return recordedMapTime(t,now,lo);}
   // A parseable witness cannot fall back to an undated flag just because
   // it belongs to another edition or is past the final playable second.
   // Test against this chapter's lower bound and the playback instant;
   // recordedMapTime retains zone offsets and subsecond precision.
   function outside(t){return !!recordedMapInstant(t)&&!reached(t);}
   // A preloaded row is not a win. Still honor a dated in-window result
   // on it. A future creation is contradictory and is never projected.
   function hiddenBirth(t,earned){return outside(t)&&(!earned||!recordedMapTime(t,now));}
   if(w&&w.status!=='LOCK'&&w.status!=='HIDE'){
    var ahead=w.status==='CLEAR'&&outside(w.clearedAt);
    if(hiddenBirth(w.createdAt,reached(w.clearedAt)||reached(w.completedAt))||ahead&&!reached(w.createdAt)&&!reached(w.completedAt)){
     delete ps[k];
    }else if(ahead){
     ps[k]=Object.assign({},w,{status:'NEW'});
    }
    if(ps[k])ps[k]=raidPointAsOf(ps[k],s,now,lo,end);
   }
   if(u&&u.canPlay!==false){
    if(hiddenBirth(u.createdAt,u.cleared===true&&reached(u.clearedAt)))delete ss[k];
    else if(u.cleared===true&&outside(u.clearedAt))ss[k]=Object.assign({},u,{cleared:false});
   }else if(u&&u.cleared===true&&outside(u.clearedAt)){
    // A disabled section still gates successors. Keep it disabled but ignore
    // its out-of-window clear, without vetoing independent earlier wins.
    ss[k]=Object.assign({},u);
    delete ss[k].cleared;
   }
   def.q.forEach(function(id){
    var r=qs[id];if(!r)return;
    var f=r.firstClearedAt,l=r.lastClearedAt;
    var earned=r.cleared===true&&(reached(f)||f==null&&r.clearCount===1&&reached(l));
    if(hiddenBirth(r.createdAt,earned)){delete qs[id];return;}
    if(r.cleared!==true)return;
    // A bad repeat/count cannot make a dated first win happen sooner.
    // Last alone only dates a first win when explicitly the sole win.
    var firstAhead=outside(f)||f==null&&r.clearCount===1&&outside(l);
    // A repeat can be dated beyond the close. It cannot date an earlier win
    // or prove the later mission stars at the historical clock.
    var replayAhead=reached(f)&&recordedMapInstant(l)&&!recordedMapTime(l,now);
    if(!firstAhead&&!replayAhead)return;
    var v=qs[id]=Object.assign({},r);
    delete v.missionStatus1;delete v.missionStatus2;delete v.missionStatus3;
    if(v.canPlay!==false&&!reached(r.createdAt))delete v.canPlay;
    if(firstAhead){v.cleared=false;v.clearCount=0;delete v.firstClearedAt;delete v.lastClearedAt;}
   });
  });
 }
 function rumorsGateBattle(x,rank,from,now,end){
  if(!x||x.cleared!==true)return false;
  var b=x.questBattle,fmt=/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/,f=x.firstClearedAt,l=x.lastClearedAt;
  if(x.canPlay===false||x.clearCount!=null&&(!Number.isSafeInteger(x.clearCount)||x.clearCount<1)||x.sectionIndex!=null&&x.sectionIndex!==rank||
     b&&(b.sectionIndex!=null&&b.sectionIndex!==rank||b.questBattleType!=null&&b.questBattleType!=='NORMAL'))return false;
  if(f!=null&&!recordedMapTime(f,now,from))return false;
  if(l!=null&&(!f&&!recordedMapTime(l,now,from)||!recordedMapTime(l,end,from)))return false;
  return !(typeof f==='string'&&typeof l==='string'&&fmt.test(f)&&fmt.test(l)&&f>l);
 }
 var rumors1075Catalog={"507501":{"k":"AREA","c":1,"a":1,"l":false,"q":[5075011]},"507502":{"k":"AREA","c":1,"a":2,"l":false,"q":[5075021]},"507503":{"k":"AREA","c":1,"a":3,"l":false,"q":[5075031,5075032,5075033]},"507504":{"k":"AREA","c":1,"a":4,"l":false,"q":[5075041,5075042,5075043]},"507505":{"k":"BOSS","c":1,"a":5,"l":false,"q":[5075051]},"507506":{"k":"AREA","c":2,"a":1,"l":false,"q":[5075061]},"507507":{"k":"AREA","c":2,"a":2,"l":false,"q":[5075071,5075072,5075073]},"507508":{"k":"AREA","c":2,"a":3,"l":false,"q":[5075081]},"507509":{"k":"AREA","c":2,"a":4,"l":false,"q":[5075091,5075092,5075093]},"507510":{"k":"AREA","c":2,"a":5,"l":false,"q":[5075101]},"507511":{"k":"BOSS","c":2,"a":6,"l":false,"q":[5075111]},"507512":{"k":"AREA","c":3,"a":1,"l":false,"q":[5075121]},"507513":{"k":"AREA","c":3,"a":2,"l":false,"q":[5075131,5075132,5075133]},"507514":{"k":"AREA","c":3,"a":3,"l":false,"q":[5075141]},"507515":{"k":"AREA","c":3,"a":4,"l":false,"q":[5075151,5075152,5075153]},"507516":{"k":"BOSS","c":3,"a":5,"l":false,"q":[5075161]},"507517":{"k":"AREA","c":4,"a":1,"l":false,"q":[5075171]},"507518":{"k":"AREA","c":4,"a":2,"l":false,"q":[5075181,5075182,5075183]},"507519":{"k":"AREA","c":4,"a":3,"l":false,"q":[5075191,5075192,5075193]},"507520":{"k":"AREA","c":4,"a":4,"l":false,"q":[5075201,5075202,5075203]},"507521":{"k":"AREA","c":4,"a":5,"l":false,"q":[5075211]},"507522":{"k":"BOSS","c":4,"a":6,"l":false,"q":[5075221]},"507523":{"k":"AREA","c":5,"a":1,"l":false,"q":[5075231,5075232,5075233]},"507524":{"k":"AREA","c":5,"a":2,"l":false,"q":[5075241]},"507525":{"k":"AREA","c":5,"a":3,"l":false,"q":[5075251,5075252,5075253]},"507526":{"k":"AREA","c":5,"a":4,"l":false,"q":[5075261,5075262,5075263]},"507527":{"k":"BOSS","c":5,"a":5,"l":false,"q":[5075271]},"507528":{"k":"CHALLENGE","c":0,"a":1,"l":false,"q":[5075281,5075282,5075283]},"507529":{"k":"CHALLENGE","c":0,"a":2,"l":false,"q":[5075291,5075292,5075293]},"507530":{"k":"CHALLENGE","c":0,"a":3,"l":false,"q":[5075301,5075302,5075303]},"507531":{"k":"CHALLENGE","c":0,"a":4,"l":false,"q":[5075311,5075312,5075313]},"507551":{"k":"AREA","c":6,"a":1,"l":true,"q":[5075511]},"507552":{"k":"AREA","c":6,"a":2,"l":true,"q":[5075521,5075522,5075523]},"507553":{"k":"AREA","c":6,"a":3,"l":true,"q":[5075531]},"507554":{"k":"AREA","c":6,"a":4,"l":true,"q":[5075541,5075542,5075543]},"507555":{"k":"BOSS","c":6,"a":5,"l":true,"q":[5075551]},"507556":{"k":"AREA","c":7,"a":1,"l":true,"q":[5075561]},"507557":{"k":"AREA","c":7,"a":2,"l":true,"q":[5075571]},"507558":{"k":"AREA","c":7,"a":3,"l":true,"q":[5075581,5075582,5075583]},"507559":{"k":"AREA","c":7,"a":4,"l":true,"q":[5075591,5075592,5075593]},"507560":{"k":"BOSS","c":7,"a":5,"l":true,"q":[5075601]},"507561":{"k":"AREA","c":8,"a":1,"l":true,"q":[5075611,5075612,5075613]},"507562":{"k":"AREA","c":8,"a":2,"l":true,"q":[5075621]},"507563":{"k":"AREA","c":8,"a":3,"l":true,"q":[5075631,5075632,5075633]},"507564":{"k":"AREA","c":8,"a":4,"l":true,"q":[5075641,5075642,5075643]},"507565":{"k":"AREA","c":8,"a":5,"l":true,"q":[5075651]},"507566":{"k":"BOSS","c":8,"a":6,"l":true,"q":[5075661]},"507567":{"k":"AREA","c":9,"a":1,"l":true,"q":[5075671,5075672,5075673]},"507568":{"k":"AREA","c":9,"a":2,"l":true,"q":[5075681,5075682,5075683]},"507569":{"k":"AREA","c":9,"a":3,"l":true,"q":[5075691,5075692,5075693]},"507570":{"k":"AREA","c":9,"a":4,"l":true,"q":[5075701,5075702,5075703]},"507571":{"k":"AREA","c":9,"a":5,"l":true,"q":[5075711]},"507572":{"k":"AREA","c":9,"a":6,"l":true,"q":[5075721,5075722,5075723]},"507573":{"k":"AREA","c":9,"a":7,"l":true,"q":[5075731]},"507574":{"k":"AREA","c":9,"a":8,"l":true,"q":[5075741]},"507575":{"k":"BOSS","c":10,"a":1,"l":true,"q":[5075751]},"507576":{"k":"AREA","c":11,"a":1,"l":true,"q":[5075761]},"507577":{"k":"AREA","c":11,"a":2,"l":true,"q":[5075771,5075772,5075773]},"507578":{"k":"AREA","c":11,"a":3,"l":true,"q":[5075781,5075782,5075783]},"507579":{"k":"AREA","c":11,"a":4,"l":true,"q":[5075791]},"507580":{"k":"CHALLENGE","c":0,"a":5,"l":true,"q":[5075801,5075802,5075803]},"507581":{"k":"CHALLENGE","c":0,"a":6,"l":true,"q":[5075811,5075812,5075813]},"507582":{"k":"CHALLENGE","c":0,"a":7,"l":true,"q":[5075821,5075822,5075823]},"507583":{"k":"CHALLENGE","c":0,"a":8,"l":true,"q":[5075831,5075832,5075833]},"507584":{"k":"CHALLENGE","c":0,"a":9,"l":true,"q":[5075841,5075842,5075843]}};
 function display1075(profile,method,path,params,stamp){
 var ev=1075;if(path!=='/magica/api/page/EventSingleRaidTop'||!profile||!profile.contentClock||profile.contentClock.mode!=='historical'||(profile.activityOverride||{}).ordinarySelectionId==='none'||typeof stamp!=='string'||stamp<'2019/10/31 15:10:00'||stamp>'2019/11/11 14:59:59'||params.regularEventId!=null||params.eventId!=null&&String(params.eventId)!=='1075')return null;
 if(method!=='GET'&&method!=='POST')return {status:405,body:{resultCode:'error',errorCode:'historical_display_read_only'}};
 var st=profile.state,owner=st&&st.gameUser&&st.gameUser.userId;if(typeof owner!=='string'||!owner)return {status:409,body:{resultCode:'error',errorCode:'historical_display_no_owner'}};
 var db=rumors1075Catalog,late=stamp>='2019/11/06 16:00:00',pre=stamp<'2019/10/31 16:00:00',sections=Object.create(null),qs=Object.create(null),ps=Object.create(null),qindex=Object.create(null),bad=new Set(),pids=new Map(),has=false,partial=false;
 var keys=Object.keys(db).map(Number);keys.forEach(function(k){db[k].q.forEach(function(id){qindex[id]=k;});});
 function read(k){if(st[k]==null)return [];if(!Array.isArray(st[k])){partial=true;return [];}return st[k];}
 function validTime(id,t){return recordedMapTime(t,stamp,db[id].l?'2019/11/06 16:00:00':'2019/10/31 16:00:00');}
 function own(v){return v===undefined||v===ev;}function notice(s){bad.add(s);partial=true;}
 function collect(key,field,nested,dst,sect){read(key).forEach(function(v){if(!v||typeof v.userId==='string'&&v.userId.length>0&&v.userId!==owner)return;var n=v[nested],id=v[field],sid=sect?id:qindex[id];if(!db[sid])return;
  // A saved battle naming another section cannot corroborate this menu. Other independent rows remain valid.
        if (!sect && v.userId===owner && v.sectionId!=null && v.sectionId!==sid) return;
        if(v.userId!==owner||!Number.isSafeInteger(id)||!own(v.eventId)||n&&(!own(n.eventId)||n[field]!=null&&n[field]!==id||n.sectionId!=null&&n.sectionId!==sid||sect&&n.questType!=null&&n.questType!=='SINGLERAID')||Object.prototype.hasOwnProperty.call(dst,id)){notice(sid);return;}has=true;dst[id]=v;
 });}
 collect('userSectionList','sectionId','section',sections,true);collect('userQuestBattleList','questBattleId','questBattle',qs,false);
 read('userEventSingleRaidPointList').forEach(function(w){var p=w&&w.point,sid=p&&p.sectionId,r=db[sid];if(!r||!w||typeof w.userId==='string'&&w.userId.length>0&&w.userId!==owner)return;var id=w.pointId;
 if(w.userId!==owner||!own(w.eventId)||!own(p.eventId)||!Number.isSafeInteger(id)||id<=0||p.pointId!==undefined&&p.pointId!==id||ps[sid]||!['NEW','CLEAR'].includes(w.status)||p.pointType!=null&&(r.k==='BOSS'?!['BOSS','EXTRA_BOSS'].includes(p.pointType):r.k==='CHALLENGE'?p.pointType!=='CHALLENGE':!['SMALL','LARGE'].includes(p.pointType))||r.c&&p.areaNo!=null&&String(p.areaNo)!==String(r.c)||r.k!=='BOSS'&&p.areaSubNo!=null&&String(p.areaSubNo)!==String(r.a)){notice(sid);return;}
 if(pids.has(id)){notice(pids.get(id));notice(sid);return;}pids.set(id,sid);has=true;ps[sid]=w;
 });
 raidMenuAsOf(ps,sections,qs,db,bad,ev,'2019/10/31 16:00:00',stamp,'2019/11/11 14:59:59');
  function eligibleRecord(id){return !bad.has(id)&&(!sections[id]||sections[id].canPlay!==false);}
 function completed(id){var w=ps[id];return !bad.has(id)&&!!w&&validTime(id,w.completedAt);}
 function cleared(id){var w=ps[id],s=sections[id];return !bad.has(id)&&!!(w&&(w.status==='CLEAR'||validTime(id,w.clearedAt))||s&&s.cleared===true||db[id].q.some(function(x,i){return w||s?qs[x]&&qs[x].cleared===true:rumorsGateBattle(qs[x],i+1,db[id].l?'2019/11/06 16:00:00':'2019/10/31 16:00:00',stamp,'2019/11/11 14:59:59');}));}
 function areaPassed(id){return completed(id)||cleared(id);}
 var chap5=completed(507527),chap11=[507576,507577,507578,507579].every(areaPassed);
 var firstLocked={};function required(id){
  var r=db[id],why=[];if(r.l&&(!late||!chap5))why.push(!late?'后篇开放于 11 月 6 日 16:00':'先完成前篇第 5 章');
  if(r.k==='BOSS'&&r.c!==10){keys.forEach(function(s){var t=db[s];if(t.c===r.c&&t.k==='AREA'&&!completed(s))why.push(r.c+'-'+t.a+' 的区域任务');});}
  if(id===507506){if(!cleared(507504))why.push('通关 1-4');if(!completed(507505))why.push('1-BOSS 的区域任务');}
  if(r.k==='CHALLENGE'){if(r.a<=4&&!chap5)why.push('通关第 5 章');if(r.a>=5&&!chap11)why.push('通关第 11 章');
   var first=r.a<=4?1:5;for(var a=first;a<r.a;a++){var prev=a<=4?507527+a:507575+a;if(!areaPassed(prev))why.push('通关挑战 '+a);}}
  return why;
 }
 function historicState(sid){var r=db[sid],w=ps[sid],s=sections[sid];
   if(!w&&!s&&eligibleRecord(sid)&&rumorsSparseMenuClear(ev,sid,r.q,qs,r.l?'2019/11/06 16:00:00':'2019/10/31 16:00:00',stamp))return true;
   return !!(eligibleRecord(sid)&&(w||s&&s.canPlay===true&&r.q.some(function(id){var b=qs[id];return !!b&&(b.canPlay===true||b.cleared===true); })));
 }
 var accessible=[],needs=Object.create(null);
 keys.forEach(function(sid){var r=db[sid],w=ps[sid],why=required(sid);if(why.length)needs[sid]=why;
   if(pre||!eligibleRecord(sid)||why.length)return;
   var from=historicState(sid)?'saved':null;
   if(!from&&sid===507501&&!partial)from='opening';
   if(!from&&!partial){
    if((r.k==='BOSS'&&r.c!==10)||sid===507506)from='documented-gate';
    else if(sid===507551&&chap5&&late)from='documented-gate';
    else if(r.k==='CHALLENGE')from='documented-gate';
    else if(r.k==='AREA'&&r.a>1){var prev=keys.find(function(k){return db[k].c===r.c&&db[k].a===r.a-1&&db[k].k==='AREA';});if(prev&&areaPassed(prev))from='documented-gate';}
   }
   if(!from)return;
   var p=w&&w.point,entry={s:sid,from:from,state:completed(sid)?'任务已达成':cleared(sid)?'已通关':w&&w.status==='NEW'||from!=='saved'?'开放':'已留存',q:[]};
   if(w){entry.pointId=w.pointId;if(Number.isSafeInteger(w.missionCount)&&w.missionCount>=0)entry.count=w.missionCount;
    if(typeof p.displayCharaMessage==='string'&&p.displayCharaMessage.length>0&&p.displayCharaMessage.length<=1000&&typeof p.displayCharaName==='string'&&p.displayCharaName.length>0&&p.displayCharaName.length<=70)entry.savedLine=[p.displayCharaName,p.displayCharaMessage];
   }else if(!has&&!partial&&sid===507501)entry.count=0;
   r.q.forEach(function(id){var b=qs[id];if(!b)return;if(!w&&!sections[sid]&&b.cleared===true&&typeof b.lastClearedAt==='string'&&b.lastClearedAt>stamp&&from==='saved'){entry.q.push({id:id,playable:null,cleared:true,missions:[null,null,null]});return;}var marks=[b.missionStatus1,b.missionStatus2,b.missionStatus3].map(function(x){return x==='CLEARED'?true:x==='NON_CLEAR'?false:null;});entry.q.push({id:id,playable:typeof b.canPlay==='boolean'?b.canPlay:null,cleared:typeof b.cleared==='boolean'?b.cleared:null,missions:marks});});accessible.push(entry);
 });
 var openIds=new Set(accessible.map(function(p){return p.s;})),locks=[];
 if(!pre&&!partial){
   var visible=[];if(cleared(507504))visible.push(507505,507506);
   if(late&&chap5&&(cleared(507554)||openIds.has(507556)))visible.push(507555);
   if(chap5)visible.push(507529,507530,507531);
   if(chap11&&chap5&&late)visible.push(507581,507582,507583,507584);
   visible.forEach(function(s){if(!openIds.has(s)&&eligibleRecord(s)&&needs[s]&&needs[s].length)locks.push({s:s,unmet:needs[s]});});
 }
 return {status:200,body:{resultCode:'success',currentTime:stamp,offlineRumorsFirst:{schema:'rumors-1075/1',eventId:ev,readOnly:true,phase:pre?0:late?2:1,frontClear:chap5,lastClear:chap11,partial:partial,points:accessible,lockedPins:locks,gates:needs}}};
}
 var replay1122Catalog={"512201":{"k":"AREA","c":1,"a":1,"q":[5122011]},"512202":{"k":"AREA","c":1,"a":2,"q":[5122021]},"512203":{"k":"AREA","c":1,"a":3,"q":[5122031,5122032,5122033]},"512204":{"k":"AREA","c":1,"a":4,"q":[5122041,5122042,5122043]},"512205":{"k":"BOSS","c":1,"a":5,"q":[5122051]},"512206":{"k":"AREA","c":2,"a":1,"q":[5122061]},"512207":{"k":"AREA","c":2,"a":2,"q":[5122071,5122072,5122073]},"512208":{"k":"AREA","c":2,"a":3,"q":[5122081]},"512209":{"k":"AREA","c":2,"a":4,"q":[5122091,5122092,5122093]},"512210":{"k":"AREA","c":2,"a":5,"q":[5122101]},"512211":{"k":"BOSS","c":2,"a":6,"q":[5122111]},"512212":{"k":"AREA","c":3,"a":1,"q":[5122121]},"512213":{"k":"AREA","c":3,"a":2,"q":[5122131,5122132,5122133]},"512214":{"k":"AREA","c":3,"a":3,"q":[5122141]},"512215":{"k":"AREA","c":3,"a":4,"q":[5122151,5122152,5122153]},"512216":{"k":"BOSS","c":3,"a":5,"q":[5122161]},"512217":{"k":"AREA","c":4,"a":1,"q":[5122171]},"512218":{"k":"AREA","c":4,"a":2,"q":[5122181,5122182,5122183]},"512219":{"k":"AREA","c":4,"a":3,"q":[5122191,5122192,5122193]},"512220":{"k":"AREA","c":4,"a":4,"q":[5122201,5122202,5122203]},"512221":{"k":"AREA","c":4,"a":5,"q":[5122211]},"512222":{"k":"BOSS","c":4,"a":6,"q":[5122221]},"512223":{"k":"AREA","c":5,"a":1,"q":[5122231,5122232,5122233]},"512224":{"k":"AREA","c":5,"a":2,"q":[5122241]},"512225":{"k":"AREA","c":5,"a":3,"q":[5122251,5122252,5122253]},"512226":{"k":"AREA","c":5,"a":4,"q":[5122261,5122262,5122263]},"512227":{"k":"BOSS","c":5,"a":5,"q":[5122271]},"512228":{"k":"CHALLENGE","c":0,"a":1,"q":[5122281,5122282,5122283]},"512229":{"k":"CHALLENGE","c":0,"a":2,"q":[5122291,5122292,5122293]},"512230":{"k":"CHALLENGE","c":0,"a":3,"q":[5122301,5122302,5122303]},"512231":{"k":"CHALLENGE","c":0,"a":4,"q":[5122311,5122312,5122313]},"512251":{"k":"AREA","c":6,"a":1,"q":[5122511]},"512252":{"k":"AREA","c":6,"a":2,"q":[5122521,5122522,5122523]},"512253":{"k":"AREA","c":6,"a":3,"q":[5122531]},"512254":{"k":"AREA","c":6,"a":4,"q":[5122541,5122542,5122543]},"512255":{"k":"BOSS","c":6,"a":5,"q":[5122551]},"512256":{"k":"AREA","c":7,"a":1,"q":[5122561]},"512257":{"k":"AREA","c":7,"a":2,"q":[5122571]},"512258":{"k":"AREA","c":7,"a":3,"q":[5122581,5122582,5122583]},"512259":{"k":"AREA","c":7,"a":4,"q":[5122591,5122592,5122593]},"512260":{"k":"BOSS","c":7,"a":5,"q":[5122601]},"512261":{"k":"AREA","c":8,"a":1,"q":[5122611,5122612,5122613]},"512262":{"k":"AREA","c":8,"a":2,"q":[5122621]},"512263":{"k":"AREA","c":8,"a":3,"q":[5122631,5122632,5122633]},"512264":{"k":"AREA","c":8,"a":4,"q":[5122641,5122642,5122643]},"512265":{"k":"AREA","c":8,"a":5,"q":[5122651]},"512266":{"k":"BOSS","c":8,"a":6,"q":[5122661]},"512267":{"k":"AREA","c":9,"a":1,"q":[5122671,5122672,5122673]},"512268":{"k":"AREA","c":9,"a":2,"q":[5122681,5122682,5122683]},"512269":{"k":"AREA","c":9,"a":3,"q":[5122691,5122692,5122693]},"512270":{"k":"AREA","c":9,"a":4,"q":[5122701,5122702,5122703]},"512271":{"k":"AREA","c":9,"a":5,"q":[5122711]},"512272":{"k":"AREA","c":9,"a":6,"q":[5122721,5122722,5122723]},"512273":{"k":"AREA","c":9,"a":7,"q":[5122731]},"512274":{"k":"AREA","c":9,"a":8,"q":[5122741]},"512275":{"k":"BOSS","c":10,"a":1,"q":[5122751]},"512276":{"k":"AREA","c":11,"a":1,"q":[5122761]},"512277":{"k":"AREA","c":11,"a":2,"q":[5122771,5122772,5122773]},"512278":{"k":"AREA","c":11,"a":3,"q":[5122781,5122782,5122783]},"512279":{"k":"AREA","c":11,"a":4,"q":[5122791]},"512280":{"k":"CHALLENGE","c":0,"a":5,"q":[5122801,5122802,5122803]},"512281":{"k":"CHALLENGE","c":0,"a":6,"q":[5122811,5122812,5122813]},"512282":{"k":"CHALLENGE","c":0,"a":7,"q":[5122821,5122822,5122823]},"512283":{"k":"CHALLENGE","c":0,"a":8,"q":[5122831,5122832,5122833]},"512284":{"k":"CHALLENGE","c":0,"a":9,"q":[5122841,5122842,5122843]}};
function display1122(profile, method, path, params, stamp) {
    var _a, _b, _c;
    var event = 1122, db = replay1122Catalog, keys = Object.keys(db).map(Number);
    if (path !== '/magica/api/page/EventSingleRaidTop' || !profile || ((_a = profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || typeof stamp !== 'string' || stamp < '2021/01/12 15:00:00' || stamp > '2021/01/25 14:59:59' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1122')
        return null;
    if (method !== 'GET' && method !== 'POST')
        return { status: 405, body: { resultCode: 'error', errorCode: 'historical_display_read_only' } };
    var st = profile.state, owner = (_c = st === null || st === void 0 ? void 0 : st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (typeof owner !== 'string' || !owner)
        return { status: 409, body: { resultCode: 'error', errorCode: 'historical_display_no_owner' } };
    var qs = {}, ss = {}, ps = {}, bad = new Set(), byq = {}, pointIds = new Map(), part = false, opening = stamp >= '2021/01/12 16:00:00';
    keys.forEach(function (k) { return db[k].q.forEach(function (id) { return byq[id] = k; }); });
    function read(key) { if (st[key] == null)
        return []; if (!Array.isArray(st[key])) {
        part = true;
        return [];
    } return st[key]; }
    function mismatch(s) { part = true; bad.add(s); }
    function foreign(v) { return v != null && v !== event; }
    function collect(key, field, nested, dst, sect) { read(key).forEach(function (v) { if (!v || typeof v.userId === 'string' && v.userId.length > 0 && v.userId !== owner)
        return; var id = v[field], sid = sect ? id : byq[id], n = v[nested]; if (!db[sid])
        return; // A saved battle naming another section cannot corroborate this menu. Other independent rows remain valid.
        if (!sect && v.userId===owner && v.sectionId!=null && v.sectionId!==sid) return;
        if (!Number.isSafeInteger(id) || v.userId !== owner || foreign(v.eventId) || n && (foreign(n.eventId) || n[field] != null && n[field] !== id || n.sectionId != null && n.sectionId !== sid || sect && n.questType != null && n.questType !== 'SINGLERAID') || dst[id]) {
        mismatch(sid);
        return;
    } dst[id] = v; }); }
    collect('userSectionList', 'sectionId', 'section', ss, true);
    collect('userQuestBattleList', 'questBattleId', 'questBattle', qs, false);
    read('userEventSingleRaidPointList').forEach(function (w) {
        var p = w && w.point, s = p && p.sectionId, r = db[s];
        if (!r || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner)
            return;
        var id = w.pointId;
        if (!Number.isSafeInteger(s) || w.userId !== owner || foreign(w.eventId) || foreign(p.eventId) || !Number.isSafeInteger(id) || id <= 0 || p.pointId != null && p.pointId !== id || ps[s] || !['CLEAR', 'NEW'].includes(w.status) || p.pointType != null && (r.k === 'BOSS' ? !['BOSS', 'EXTRA_BOSS'].includes(p.pointType) : r.k === 'CHALLENGE' ? p.pointType !== 'CHALLENGE' : !['SMALL', 'LARGE'].includes(p.pointType)) || r.c && p.areaNo != null && String(p.areaNo) !== String(r.c) || r.k !== 'BOSS' && p.areaSubNo != null && String(p.areaSubNo) !== String(r.a)) {
            mismatch(s);
            return;
        }
        if (pointIds.has(id)) {
            mismatch(s);
            mismatch(pointIds.get(id));
            return;
        }
        pointIds.set(id, s);
        ps[s] = w;
    });
    raidMenuAsOf(ps,ss,qs,db,bad,event,'2021/01/12 16:00:00',stamp,'2021/01/25 14:59:59');
    function dated(t) { return recordedMapTime(t,stamp,'2021/01/12 16:00:00'); }
    function objective(s) { var _a; return !bad.has(s) && dated((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.completedAt); }
    function cleared(s) { var _a, _b, _c; return !bad.has(s) && !!(((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.status) === 'CLEAR' || dated((_b = ps[s]) === null || _b === void 0 ? void 0 : _b.clearedAt) || ((_c = ss[s]) === null || _c === void 0 ? void 0 : _c.cleared) === true || db[s].q.some(function (id, ix) { return ps[s]||ss[s]?qs[id]&&qs[id].cleared===true:rumorsGateBattle(qs[id],ix+1,'2021/01/12 16:00:00',stamp,'2021/01/25 14:59:59'); })); }
    function passed(s) { return cleared(s) || objective(s); }
    function observed(s) { var _a; if (!bad.has(s) && !ss[s] && !ps[s] && rumorsSparseMenuClear(event,s,db[s].q,qs,'2021/01/12 16:00:00',stamp)) return true; return !!(ps[s] || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === true && db[s].q.some(function (i) { var _a, _b; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.canPlay) === true || ((_b = qs[i]) === null || _b === void 0 ? void 0 : _b.cleared) === true; })); }
    var chapter5 = objective(512227), chapter11 = [512276, 512277, 512278, 512279].every(passed);
    function chapterPreviousBoss(c) { return keys.find(function (k) { return db[k].k === 'BOSS' && db[k].c === c - 1; }); }
    function canInfer(s) {
        var r = db[s];
        if (r.k === 'CHALLENGE') {
            var group_1 = r.a <= 4 ? 1 : 5;
            if (!(group_1 === 1 ? chapter5 : chapter11))
                return false;
            return r.a === group_1 || keys.filter(function (k) { return db[k].k === 'CHALLENGE' && db[k].a >= group_1 && db[k].a < r.a; }).every(passed);
        }
        if (s === 512201)
            return true;
        if (r.k === 'BOSS') {
            var prereqs = keys.filter(function (k) { return db[k].c === r.c && db[k].k === 'AREA'; });
            return prereqs.length > 0 && prereqs.every(objective);
        }
        if (r.a > 1) {
            var prev = keys.find(function (k) { return db[k].k === 'AREA' && db[k].c === r.c && db[k].a === r.a - 1; });
            return prev != null && passed(prev);
        }
        // Do not infer undocumented inter-chapter branches from numeric proximity.
        if (s === 512206)
            return cleared(512204) && objective(512205);
        if (s === 512251)
            return chapter5;
        return false;
    }
    var points = [];
    if (opening)
        keys.forEach(function (s) {
            var _a;
            var r = db[s], w = ps[s];
            if (bad.has(s) || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === false || !(observed(s) || !part && canInfer(s)))
                return;
            var out = { s: s, from: observed(s) ? 'saved' : s === 512201 ? 'opening' : 'documented-gate', state: objective(s) ? '任务已达成' : cleared(s) ? '已通关' : '开放', q: [] };
            if (w) {
                out.pointId = w.pointId;
                if (Number.isSafeInteger(w.missionCount) && w.missionCount >= 0)
                    out.count = w.missionCount;
                var nm = w.point.displayCharaName, txt = w.point.displayCharaMessage;
                if (typeof nm === 'string' && nm.trim() || typeof txt === 'string' && txt.trim())
                    out.savedLine = [typeof nm === 'string' ? nm.slice(0, 256) : '', typeof txt === 'string' ? txt.slice(0, 8192) : ''];
            }
            else if (out.from === 'opening' && !Object.keys(ps).length && !part)
                out.count = 0;
            r.q.forEach(function (id) { var b = qs[id]; if (!b)
                return; if(!w&&!ss[s]&&out.from==='saved'&&b.cleared===true&&typeof b.lastClearedAt==='string'&&b.lastClearedAt>stamp){out.q.push({id:id,cleared:true,missions:[null,null,null]});return;} out.q.push({ id: id, cleared: b.cleared === true, missions: [1, 2, 3].map(function (i) { return b['missionStatus' + i] === 'CLEARED' ? true : b['missionStatus' + i] === 'NON_CLEAR' ? false : null; }) }); });
            points.push(out);
        });
    return { status: 200, body: { resultCode: 'success', currentTime: stamp, offlineRumorsReplay: { schema: 'rumors-1122/1', eventId: event, phase: opening ? 1 : 0, readOnly: true, partial: part, points: points } } };
}

 var rebel1101Catalog={"510101":{"k":"AREA","type":"LARGE","c":1,"a":1,"i":1,"pid":11,"xy":[3480,1796],"to":12,"initial":"NEW","q":[5101011]},"510102":{"k":"AREA","type":"LARGE","c":1,"a":2,"i":2,"pid":12,"xy":[3369,1623],"to":13,"initial":"HIDE","q":[5101021]},"510103":{"k":"AREA","type":"LARGE","c":1,"a":3,"i":3,"pid":13,"xy":[3546,1505],"to":14,"initial":"HIDE","q":[5101031]},"510104":{"k":"AREA","type":"LARGE","c":1,"a":4,"i":4,"pid":14,"xy":[3459,1350],"to":15,"initial":"HIDE","q":[5101041]},"510105":{"k":"AREA","type":"SMALL","c":1,"a":5,"i":5,"pid":15,"xy":[3212,1320],"to":21,"initial":"HIDE","q":[5101051,5101052,5101053]},"510106":{"k":"BOSS","type":"BOSS","c":1,"a":6,"i":6,"pid":16,"xy":[3686,1655],"to":null,"initial":"HIDE","q":[5101061]},"510107":{"k":"AREA","type":"LARGE","c":2,"a":1,"i":7,"pid":21,"xy":[3133,1500],"to":null,"initial":"HIDE","q":[5101071]},"510108":{"k":"AREA","type":"LARGE","c":2,"a":2,"i":8,"pid":22,"xy":[2146,1404],"to":23,"initial":"HIDE","q":[5101081,5101082,5101083]},"510109":{"k":"AREA","type":"LARGE","c":2,"a":3,"i":9,"pid":23,"xy":[1929,1612],"to":24,"initial":"HIDE","q":[5101091]},"510110":{"k":"AREA","type":"LARGE","c":2,"a":4,"i":10,"pid":24,"xy":[1873,1238],"to":25,"initial":"HIDE","q":[5101101]},"510111":{"k":"AREA","type":"SMALL","c":2,"a":5,"i":11,"pid":25,"xy":[1594,1256],"to":31,"initial":"HIDE","q":[5101111,5101112,5101113]},"510112":{"k":"BOSS","type":"BOSS","c":2,"a":6,"i":12,"pid":26,"xy":[1678,1659],"to":null,"initial":"HIDE","q":[5101121]},"510113":{"k":"AREA","type":"LARGE","c":3,"a":1,"i":13,"pid":31,"xy":[1589,1047],"to":32,"initial":"HIDE","q":[5101131]},"510114":{"k":"AREA","type":"SMALL","c":3,"a":2,"i":14,"pid":32,"xy":[1338,1057],"to":null,"initial":"HIDE","q":[5101141]},"510115":{"k":"AREA","type":"LARGE","c":3,"a":3,"i":15,"pid":33,"xy":[892,1776],"to":34,"initial":"HIDE","q":[5101151,5101152,5101153]},"510116":{"k":"AREA","type":"LARGE","c":3,"a":4,"i":16,"pid":34,"xy":[645,1753],"to":35,"initial":"HIDE","q":[5101161]},"510117":{"k":"AREA","type":"LARGE","c":3,"a":5,"i":17,"pid":35,"xy":[1233,1572],"to":36,"initial":"HIDE","q":[5101171,5101172,5101173]},"510118":{"k":"AREA","type":"LARGE","c":3,"a":6,"i":18,"pid":36,"xy":[1499,1525],"to":41,"initial":"HIDE","q":[5101181,5101182,5101183]},"510119":{"k":"BOSS","type":"BOSS","c":3,"a":7,"i":19,"pid":37,"xy":[1379,1830],"to":null,"initial":"HIDE","q":[5101191]},"510120":{"k":"AREA","type":"LARGE","c":4,"a":1,"i":20,"pid":41,"xy":[1408,1284],"to":42,"initial":"HIDE","q":[5101201]},"510121":{"k":"AREA","type":"SMALL","c":4,"a":2,"i":21,"pid":42,"xy":[1248,1201],"to":51,"initial":"HIDE","q":[5101211,5101212,5101213]},"510122":{"k":"BOSS","type":"BOSS","c":4,"a":3,"i":22,"pid":43,"xy":[1141,1023],"to":null,"initial":"HIDE","q":[5101221]},"510123":{"k":"AREA","type":"LARGE","c":5,"a":1,"i":23,"pid":51,"xy":[1061,1292],"to":52,"initial":"HIDE","q":[5101231]},"510124":{"k":"AREA","type":"SMALL","c":5,"a":2,"i":24,"pid":52,"xy":[316,1776],"to":null,"initial":"HIDE","q":[5101241]},"510125":{"k":"AREA","type":"LARGE","c":5,"a":3,"i":25,"pid":53,"xy":[3535,995],"to":54,"initial":"HIDE","q":[5101251,5101252,5101253]},"510126":{"k":"AREA","type":"LARGE","c":5,"a":4,"i":26,"pid":54,"xy":[3283,972],"to":55,"initial":"HIDE","q":[5101261,5101262,5101263]},"510127":{"k":"AREA","type":"LARGE","c":5,"a":5,"i":27,"pid":55,"xy":[3045,841],"to":56,"initial":"HIDE","q":[5101271]},"510128":{"k":"AREA","type":"LARGE","c":5,"a":6,"i":28,"pid":56,"xy":[3184,695],"to":61,"initial":"HIDE","q":[5101281]},"510129":{"k":"BOSS","type":"BOSS","c":5,"a":7,"i":29,"pid":57,"xy":[3079,1114],"to":null,"initial":"HIDE","q":[5101291]},"510130":{"k":"AREA","type":"LARGE","c":6,"a":1,"i":30,"pid":61,"xy":[1802,902],"to":62,"initial":"HIDE","q":[5101301,5101302,5101303]},"510131":{"k":"AREA","type":"LARGE","c":6,"a":2,"i":31,"pid":62,"xy":[2097,925],"to":71,"initial":"HIDE","q":[5101311,5101312,5101313]},"510132":{"k":"BOSS","type":"BOSS","c":6,"a":3,"i":32,"pid":63,"xy":[2108,1167],"to":null,"initial":"HIDE","q":[5101321]},"510133":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":1,"i":33,"q":[5101331,5101332,5101333]},"510134":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":2,"i":34,"q":[5101341,5101342,5101343]},"510135":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":3,"i":35,"q":[5101351,5101352,5101353]},"510136":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":4,"i":36,"q":[5101361,5101362,5101363]},"510151":{"k":"AREA","type":"LARGE","c":7,"a":1,"i":37,"pid":71,"xy":[2349,1034],"to":72,"initial":"HIDE","q":[5101511]},"510152":{"k":"AREA","type":"SMALL","c":7,"a":2,"i":38,"pid":72,"xy":[2616,1424],"to":null,"initial":"HIDE","q":[5101521]},"510153":{"k":"AREA","type":"SMALL","c":7,"a":3,"i":39,"pid":73,"xy":[765,982],"to":74,"initial":"HIDE","q":[5101531,5101532,5101533]},"510154":{"k":"AREA","type":"SMALL","c":7,"a":4,"i":40,"pid":74,"xy":[660,1179],"to":81,"initial":"HIDE","q":[5101541,5101542,5101543]},"510155":{"k":"BOSS","type":"BOSS","c":7,"a":5,"i":41,"pid":75,"xy":[204,999],"to":null,"initial":"HIDE","q":[5101551]},"510156":{"k":"AREA","type":"LARGE","c":8,"a":1,"i":42,"pid":81,"xy":[401,1163],"to":82,"initial":"HIDE","q":[5101561]},"510157":{"k":"AREA","type":"SMALL","c":8,"a":2,"i":43,"pid":82,"xy":[550,929],"to":83,"initial":"HIDE","q":[5101571]},"510158":{"k":"AREA","type":"LARGE","c":8,"a":3,"i":44,"pid":83,"xy":[885,809],"to":84,"initial":"HIDE","q":[5101581]},"510159":{"k":"AREA","type":"LARGE","c":8,"a":4,"i":45,"pid":84,"xy":[654,693],"to":91,"initial":"HIDE","q":[5101591,5101592,5101593]},"510160":{"k":"BOSS","type":"BOSS","c":8,"a":5,"i":46,"pid":85,"xy":[269,623],"to":null,"initial":"HIDE","q":[5101601]},"510161":{"k":"AREA","type":"LARGE","c":9,"a":1,"i":47,"pid":91,"xy":[994,621],"to":92,"initial":"HIDE","q":[5101611,5101612,5101613]},"510162":{"k":"AREA","type":"LARGE","c":9,"a":2,"i":48,"pid":92,"xy":[667,487],"to":93,"initial":"HIDE","q":[5101621,5101622,5101623]},"510163":{"k":"AREA","type":"LARGE","c":9,"a":3,"i":49,"pid":93,"xy":[829,344],"to":101,"initial":"HIDE","q":[5101631,5101632,5101633]},"510164":{"k":"BOSS","type":"BOSS","c":9,"a":4,"i":50,"pid":94,"xy":[515,297],"to":null,"initial":"HIDE","q":[5101641]},"510165":{"k":"AREA","type":"LARGE","c":10,"a":1,"i":51,"pid":101,"xy":[1037,397],"to":102,"initial":"HIDE","q":[5101651]},"510166":{"k":"AREA","type":"LARGE","c":10,"a":2,"i":52,"pid":102,"xy":[1531,379],"to":111,"initial":"HIDE","q":[5101661,5101662,5101663]},"510167":{"k":"BOSS","type":"EXTRA_BOSS","c":11,"a":1,"i":54,"pid":111,"xy":[1969,392],"to":121,"initial":"HIDE","q":[5101671]},"510168":{"k":"AREA","type":"LARGE","c":12,"a":1,"i":55,"pid":121,"xy":[2276,403],"to":122,"initial":"HIDE","q":[5101681]},"510169":{"k":"AREA","type":"LARGE","c":12,"a":2,"i":56,"pid":122,"xy":[2392,580],"to":123,"initial":"HIDE","q":[5101691]},"510170":{"k":"AREA","type":"LARGE","c":12,"a":3,"i":57,"pid":123,"xy":[2600,537],"to":124,"initial":"HIDE","q":[5101701]},"510171":{"k":"AREA","type":"LARGE","c":12,"a":4,"i":58,"pid":124,"xy":[2703,376],"to":125,"initial":"HIDE","q":[5101711]},"510172":{"k":"AREA","type":"LARGE","c":12,"a":5,"i":59,"pid":125,"xy":[2553,241],"to":null,"initial":"HIDE","q":[5101721]},"510173":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":5,"i":60,"q":[5101731,5101732,5101733]},"510174":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":6,"i":61,"q":[5101741,5101742,5101743]},"510175":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":7,"i":62,"q":[5101751,5101752,5101753]},"510176":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":8,"i":63,"q":[5101761,5101762,5101763]},"510177":{"k":"CHALLENGE","type":"CHALLENGE","c":0,"a":9,"i":64,"q":[5101771,5101772,5101773]}};
// Historical selection reads the player's records as of the map clock.
 // ps/ss/qs below are per-request indices, populated AFTER duplicate and ownership checks.
 // Do not discard an independent predecessor, or convert a future saved line into today's text.
 // Ownership includes the entire closing second. Display still compares at
 // exact precision. A later settlement needs a birth inside this edition.
 function menuWindowInstant(t,lo,end,created) {
     var x=recordedMapInstant(t);
     if(!x||x[0]<Clock.parse(lo)-540*60000)return null;
     if(x[0]<=Clock.parse(end)-540*60000)return x;
     return created&&menuWindowInstant(created,lo,end)?x:null;
 }
 function rebelMenuAsOf(points,sections,battles,definitions,byQuest,stamp,start,end,lateStart) {
     var noTierFallback={},edgeDrop={};
     function later(t,s,created){
         var lo=lateStart&&definitions[s].late?lateStart:start;
         return t!=null&&menuWindowInstant(t,lo,end,created)&&!recordedMapTime(t,stamp,lo);
     }
     function shallow(row) { var copy={};Object.keys(row).forEach(function(k){copy[k]=row[k];});return copy; }
     // The old mid-event rewind drops future rows. Do not newly discard
     // negative evidence on the closing fraction: that could unlock a node.
     Object.keys(points).forEach(function(s){
         var row=points[s];
         if(!later(row.createdAt,s))return;
         if(!recordedMapTime(row.createdAt,end)){
             if(row.status==='LOCK'||row.status==='HIDE')return;
             if(row.status==='NEW')noTierFallback[s]=true;
             edgeDrop[s]=true;
         }
         delete points[s];
     });
     Object.keys(sections).forEach(function(s){
         var row=sections[s];
         if(later(row.createdAt,s)){
             if(!recordedMapTime(row.createdAt,end)){
                 if(row.canPlay===false){sections[s]={canPlay:false,cleared:false};return;}
                 if(row.cleared===false)noTierFallback[s]=true;
                 edgeDrop[s]=true;
             }
             delete sections[s];return;
         }
         if(row.cleared===true&&later(row.clearedAt,s,row.createdAt)){var copy=shallow(row);copy.cleared=false;sections[s]=copy;}
     });
     Object.keys(battles).forEach(function(q){
         var row=battles[q],s=byQuest[q];
         if(later(row.createdAt,s)){
             if(!recordedMapTime(row.createdAt,end))edgeDrop[s]=true;
             delete battles[q];return;
         }
         if(row.cleared!==true)return;
         var firstFuture=later(row.firstClearedAt,s,row.createdAt),lastFuture=later(row.lastClearedAt,s,row.createdAt);
         if(!firstFuture&&!lastFuture)return;
         var lo=lateStart&&definitions[s].late?lateStart:start;
         var copy=shallow(row);if(firstFuture||!recordedMapTime(row.firstClearedAt,stamp,lo))copy.cleared=false;
         for(var i=1;i<=3;i++)delete copy['missionStatus'+i];
         battles[q]=copy;
     });
     return {noTierFallback:noTierFallback,edgeDrop:edgeDrop};
 }
function display1101(profile, method, path, params, stamp, formationRead) {
    var _a, _b, _c;
    var event = 1101, db = rebel1101Catalog, keys = Object.keys(db).map(Number);
    if (path !== '/magica/api/page/EventSingleRaidTop' || !profile || ((_a = profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || typeof stamp !== 'string' || stamp < '2020/06/12 15:10:00' || stamp > '2020/06/19 14:59:59' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1101')
        return null;
    if (method !== 'GET' && method !== 'POST')
        return { status: 405, body: { resultCode: 'error', errorCode: 'historical_display_read_only' } };
    var st = profile.state, owner = (_c = st === null || st === void 0 ? void 0 : st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (typeof owner !== 'string' || !owner)
        return { status: 409, body: { resultCode: 'error', errorCode: 'historical_display_no_owner' } };
    var qs = {}, ss = {}, ps = {}, bad = new Set(), byq = {}, pointIds = new Map(), part = false, opening = stamp >= '2020/06/12 17:00:00';
    keys.forEach(function (k) { return db[k].q.forEach(function (id) { return byq[id] = k; }); });
    function read(key) { if (st[key] == null)
        return []; if (!Array.isArray(st[key])) {
        part = true;
        return [];
    } return st[key]; }
    function mismatch(s) { part = true; bad.add(s); }
    function foreign(v) { return v != null && v !== event; }
    function collect(key, field, nested, dst, sect) { read(key).forEach(function (v) { if (!v || typeof v.userId === 'string' && v.userId.length > 0 && v.userId !== owner)
        return; var id = v[field], sid = sect ? id : byq[id], n = v[nested]; if (!db[sid])
        return; if (!Number.isSafeInteger(id) || v.userId !== owner || foreign(v.eventId) || n && (foreign(n.eventId) || n[field] != null && n[field] !== id || n.sectionId != null && n.sectionId !== sid || sect && n.questType != null && n.questType !== 'SINGLERAID') || dst[id]) {
        mismatch(sid);
        return;
    } dst[id] = v; }); }
    collect('userSectionList', 'sectionId', 'section', ss, true);
    collect('userQuestBattleList', 'questBattleId', 'questBattle', qs, false);
    read('userEventSingleRaidPointList').forEach(function (w) {
        var p = w && w.point, s = p && p.sectionId, r = db[s];
        if (crossed1101and1129Point(w,owner)) { part = true; return; }
        if (!r || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner)
            return;
        var id = w.pointId, hasXY=p.pointX!=null||p.pointY!=null,
        wrongXY=hasXY&&(!Number.isSafeInteger(p.pointX)||!Number.isSafeInteger(p.pointY)||p.pointX<0||p.pointY<0||p.pointX>=4096||p.pointY>=2048||r.xy&&(p.pointX!==r.xy[0]||p.pointY!==r.xy[1])),
        collides=r.pid!=null?id!==r.pid:keys.some(function(k){return db[k].pid===id;});
        if (!Number.isSafeInteger(s) || w.userId !== owner || foreign(w.eventId) || foreign(p.eventId) || !Number.isSafeInteger(id) || id <= 0 || p.pointId != null && p.pointId !== id || ps[s] || !['CLEAR','NEW','HIDE','LOCK'].includes(w.status) || wrongXY || collides || p.pointType != null && p.pointType !== r.type || r.c && p.areaNo != null && String(p.areaNo) !== String(r.c) || r.k !== 'BOSS' && p.areaSubNo != null && String(p.areaSubNo) !== String(r.a)) {
            mismatch(s);
            return;
        }
        if (pointIds.has(id)) {
            mismatch(s);
            mismatch(pointIds.get(id));
            return;
        }
        pointIds.set(id, s);
        ps[s] = w;
    });
    var savedFirst=observed(510101),limits;
    if(!formationRead)limits=rebelMenuAsOf(ps,ss,qs,db,byq,stamp,'2020/06/12 17:00:00','2020/06/19 14:59:59',null);
    function hidden(s){return ps[s]&&(ps[s].status==='HIDE'||ps[s].status==='LOCK');}
    function dated(t,s,at,created) { var lo='2020/06/12 17:00:00';return at&&!formationRead?!!menuWindowInstant(t,lo,at,created):recordedMapTime(t,at||stamp,lo); }
    function pointClear(s) { var w=ps[s]; return !!w&&(w.clearedAt==null?w.status==='CLEAR':dated(w.clearedAt,s)); }
    function objective(s) { var _a; return !hidden(s) && !bad.has(s) && dated((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.completedAt,s); }
    function cleared(s) { var _a, _b, _c; return !hidden(s) && !bad.has(s) && !!(pointClear(s) || ((_c = ss[s]) === null || _c === void 0 ? void 0 : _c.cleared) === true || db[s].q.some(function (i) { var _a; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.cleared) === true; })); }
    function passed(s) { return cleared(s) || objective(s); }
    function observed(s) { var _a; return !!(ps[s] || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === true && db[s].q.some(function (i) { var _a, _b; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.canPlay) === true || ((_b = qs[i]) === null || _b === void 0 ? void 0 : _b.cleared) === true; })); }
    function areaClear(s){if(hidden(s)||bad.has(s))return false;var w=ps[s],v=ss[s];if(pointClear(s)||v&&v.cleared===true)return true;if(v&&v.cleared===false||w&&w.status==='NEW'||limits&&limits.noTierFallback[s])return false;return db[s].q.length>0&&db[s].q.every(function(id){return qs[id]&&qs[id].cleared===true;});}
    var gate1=areaClear(510131),gate5=areaClear(510172);
    function canInfer(s){
        var r=db[s];
        if(r.k==='CHALLENGE'){var start=r.a<=4?1:5;return (start===1?gate1:gate5)&&keys.filter(function(x){return db[x].k==='CHALLENGE'&&db[x].a>=start&&db[x].a<r.a;}).every(areaClear);}
        if(r.initial==='NEW')return true;
        var portalFrom={510108:510107,510115:510114,510125:510124,510153:510152};if(portalFrom[s])return passed(portalFrom[s]);
        if(r.type==='EXTRA_BOSS')return false;
        if(r.k==='BOSS'){var parents=keys.filter(function(x){return db[x].k==='AREA'&&db[x].c===r.c;});return parents.length>0&&parents.every(objective);}
        return keys.some(function(x){var v=db[x];return v.to===r.pid&&(v.c===r.c||v.c===r.c-1)&&(v.k==='BOSS'?objective(x):passed(x));});
    }
    var points = [];
    if (opening)
        keys.forEach(function (s) {
            var _a;
            var r = db[s], w = ps[s];
            if (hidden(s) || bad.has(s) || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === false || !(observed(s) || !part && canInfer(s)))
                return;
            var out = { s: s, from: observed(s) ? 'saved' : s === 510101 && !(limits&&limits.edgeDrop[s]&&savedFirst) ? 'opening' : 'documented-gate', state: objective(s) ? '任务已达成' : cleared(s) ? '已通关' : '开放', q: [] };
            if (w) {
                out.pointId = w.pointId;if(!r.xy&&Number.isSafeInteger(w.point.pointX)&&Number.isSafeInteger(w.point.pointY))out.xy=[w.point.pointX,w.point.pointY];
                if (Number.isSafeInteger(w.missionCount) && w.missionCount >= 0 &&
                    !(w.missionCount>0 && dated(w.completedAt,s,'2020/06/19 14:59:59',w.createdAt) && !dated(w.completedAt,s)))
                    out.count = w.missionCount;
                var nm = w.point.displayCharaName, txt = w.point.displayCharaMessage;
                if (typeof nm === 'string' && nm.trim() || typeof txt === 'string' && txt.trim())
                    out.savedLine = [typeof nm === 'string' ? nm.slice(0, 256) : '', typeof txt === 'string' ? txt.slice(0, 8192) : ''];
            }
            else if (out.from === 'opening' && !Object.keys(ps).length && !part)
                out.count = 0;
            r.q.forEach(function (id) { var b = qs[id]; if (!b)
                return; out.q.push({ id: id, cleared: b.cleared === true, missions: [1, 2, 3].map(function (i) { return b['missionStatus' + i] === 'CLEARED' ? true : b['missionStatus' + i] === 'NON_CLEAR' ? false : null; }) }); });
            points.push(out);
        });
    return { status: 200, body: { resultCode: 'success', currentTime: stamp, offlineRebel1101: { schema: 'rebel-1101/1', eventId: event, phase: opening ? 1 : 0, readOnly: true, partial: part, points: points } } };
}

 var rebelFirstBattle={"quest":{"questBattleId":5101011,"sectionId":510101,"eventId":1101,"sectionIndex":1,"questBattleType":"NORMAL","bossFlag":false,"npcHelpId":"166","placeId":"31031","bgm":"bgm05_event04","bossBgm":"bgm05_event04","consumeType":"NORMAL","ap":8,"difficulty":40,"limitTurn":3,"exp":32,"cardExp":16,"baseBondsPt":16,"riche":80,"parameter":"WAVE_LIMIT_DROP=106501","mission1":"HP_30","missionMaster1":{"description":"通关时全队总剩余 HP ≥ 30%"},"mission2":"ACTION_3","missionMaster2":{"description":"在3回合以内通关"},"mission3":"NOT_CONTINUE","missionMaster3":{"description":"不续关通关"},"missionRewardCode":"ITEM_PRESENTED_MONEY_1","waveEnemyAttributeIdList":["DARK"],"parameterMap":{"WAVE_LIMIT_DROP":"106501"},"addDropNum":1,"addDropItemId":"EVENT_SINGLERAID_1101_EXCHANGE_1","addDropLotArr":"0,100,100,200,200,200,200,0","addDropLotMap":{"0":0,"1":100,"2":100,"3":200,"4":200,"5":200,"6":200,"7":0},"automationPossibleAtFirst":true},"section":{"sectionId":510101,"questType":"SINGLERAID","eventId":1101,"genericIndex":1,"mapFileExtention":"ExportJson","imagePath":"31031","openEnemyList":[],"openDate":"2020/06/12 15:10:00"},"native":{"battleType":"NO_CONTINUE","scenario":{"sheetType":6,"title":"夢のつづき","auto":true,"bgm":"bgm05_event04","questType":"SINGLERAID","difficulty":40,"cost":8,"limitTurn":3,"titleExtend":"第1章 エリア1","bgmBoss":"bgm05_event04","chargeCountStart":0,"formationPositionList":[1,3,5,7,9],"missionList":[{"clear":false,"description":"合計残HPが30％以上でクリア"},{"clear":false,"description":"3ターン以内クリア"},{"clear":false,"description":"コンティニュー無しでクリア"}]},"waveList":[{"field":31031,"effect":0,"enemyList":[{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":3000,"maxMp":1000,"pos":1,"speed":0,"mpStart":0,"defence":600,"enemyKindType":"WITCH","bossType":0,"attack":3000,"magnification":100,"discType1":"RANGE_H","discType2":"MPUP","discType3":"MPUP","leader":false,"formationId":101,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":3000,"miniCharId":760000,"miniMagiaId":760000,"blast":0,"name":"ヨロイの魔物Ⅰ","miniDoppelId":760000,"level":1,"align":"DARK","memoriaList":[8032],"cardId":76000,"action":1,"charId":7600},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":3000,"maxMp":1000,"pos":3,"speed":0,"mpStart":0,"defence":600,"enemyKindType":"WITCH","bossType":0,"attack":3000,"magnification":100,"discType1":"RANGE_H","discType2":"MPUP","discType3":"MPUP","leader":false,"formationId":103,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":3000,"miniCharId":760000,"miniMagiaId":760000,"blast":0,"name":"ヨロイの魔物Ⅰ","miniDoppelId":760000,"level":1,"align":"DARK","memoriaList":[8032],"cardId":76000,"action":1,"charId":7600},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":2000000,"maxMp":1000,"pos":8,"speed":0,"cutinId":0,"mpStart":0,"defence":3000,"enemyKindType":"HUMAN","bossType":2,"attack":5000,"initialType":"BALANCE","magnification":100,"discType1":"RANGE_H","discType2":"MPUP","discType3":"MPUP","leader":false,"formationId":108,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":2000000,"miniCharId":402550,"miniMagiaId":402550,"blast":0,"name":"コルボー","miniDoppelId":402550,"level":1,"align":"DARK","memoriaList":[9775],"cardId":40254,"action":3,"charId":4025}],"boss":true}]},"enemySkills":{"artList":[{"code":"BUFF","sub":"ATTACK","effect":500,"turn":1,"artId":310201110,"growPoint":25,"target":"SELF"},{"code":"CONDITION_GOOD","sub":"PROTECT","rate":300,"artId":1061007,"growPoint":0,"target":"DYING"}],"memoriaList":[{"memoriaId":9775,"voice":0,"description":"攻撃力UP","level":0,"artList":[310201110],"displayType":"MEMORIA","cost":3,"icon":1085,"type":"SKILL","name":"攻撃力UP"},{"memoriaId":8032,"voice":0,"description":"瀕死の味方をかばう","level":0,"artList":[1061007],"displayType":"MEMORIA","cost":0,"icon":1086,"type":"ABILITY","name":"瀕死の味方をかばう"}]}};
 function rebelFirstAdmitted(profile,stamp) {
  if(!profile||profile.battleSession)return false;
  var r=display1101(profile,'GET','/magica/api/page/EventSingleRaidTop',{},stamp,true),v=r&&r.body&&r.body.offlineRebel1101;
  return !!(v&&v.phase===1&&!v.partial&&v.points.length===1&&v.points[0].s===510101&&v.points[0].from==='opening'&&v.points[0].count===0&&v.points[0].q.length===0&&!(profile.state.userQuestBattleList||[]).some(function(b){return b.questBattleId===5101011;})&&!(profile.state.userSectionList||[]).some(function(b){return b.sectionId===510101;}));
 }
 function prepare1101Party(profile,c,params,runId,wall){
  var stamp=Clock.format(Clock.time(profile,wall)),id=params&&params.questBattleId;
  if(id!==5101011||!rebelFirstAdmitted(profile,stamp))throw Error('rebel_first_formation_not_available');
  if(!Number.isSafeInteger(params.deckType)||params.deckType<11||params.deckType>15||typeof runId!=='string'||!runId)throw Error('rebel_first_quest_deck_required');
  if(params.npcHelpId!==undefined)throw Error('rebel_first_npc166_unverified');
  var x=rebelFirstBattle,s=profile.state,owner=s.gameUser.userId,opening=true;
  var st=Object.create(s);
  if(opening){st.userQuestBattleList=(s.userQuestBattleList||[]).concat([{userId:owner,questBattleId:id,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR'}]);
   st.userSectionList=(s.userSectionList||[]).concat([{userId:owner,sectionId:x.section.sectionId,canPlay:true,cleared:false}]);}
  if(s.user.tutorialId!=='TU997')throw Error('rebel_first_tutorial_not_complete');
  var local=c.battle.localHelpers||{},allowed=Object.keys(local).filter(function(k){return Profiles.localSupportAccess(s,c,local[k],stamp);});
  if(!params.helperUserId||(allowed.indexOf(params.helperUserId)<0&&!Battle.slotSupportId(params.helperUserId)))throw Error('rebel_first_select_available_helper');
  function head(o){var out={};Object.keys(o).forEach(function(k){out[k]=o[k];});return out;}
  var slice=head(c),tables=head(c.tables),b=head(c.battle);slice.tables=tables;slice.battle=b;
  tables.questBattle=Object.create(c.tables.questBattle);tables.section=Object.create(c.tables.section);b.quests=Object.create(c.battle.quests);
  tables.questBattle[id]=x.quest;tables.section[x.section.sectionId]=x.section;
  var eligible=Object.keys(c.tables.formationSheet).map(Number).filter(function(n){return Number.isSafeInteger(n)&&n>0;});
  b.quests[id]={native:x.native,enemySkills:x.enemySkills,normalParty:true,maxPlayers:4,formationSheetIds:eligible,prerequisites:[],tutorialIds:['TU997'],localSupportIds:allowed,costRule:{policy:'normal-base-ap-v1',questBattleId:id,basis:'quest',baseCost:x.quest.ap}};
  // build() reads owned cards/equipment, resolves the selected helper and creates per-run enemy keys.
  // Never call start/get/result here: this step must not debit AP, persist progress or award provisional drops.
  return Battle.build(st,slice,params,runId,Clock.format(wall),wall,stamp);
 }
 var rebel1065Catalog={"506501":{"k":"AREA","c":1,"a":1,"late":false,"q":[5065011]},"506502":{"k":"AREA","c":1,"a":2,"late":false,"q":[5065021]},"506503":{"k":"AREA","c":1,"a":3,"late":false,"q":[5065031]},"506504":{"k":"AREA","c":1,"a":4,"late":false,"q":[5065041]},"506505":{"k":"AREA","c":1,"a":5,"late":false,"q":[5065051,5065052,5065053]},"506506":{"k":"BOSS","c":1,"a":6,"late":false,"q":[5065061]},"506507":{"k":"AREA","c":2,"a":1,"late":false,"q":[5065071]},"506508":{"k":"AREA","c":2,"a":2,"late":false,"q":[5065081,5065082,5065083]},"506509":{"k":"AREA","c":2,"a":3,"late":false,"q":[5065091]},"506510":{"k":"AREA","c":2,"a":4,"late":false,"q":[5065101]},"506511":{"k":"AREA","c":2,"a":5,"late":false,"q":[5065111,5065112,5065113]},"506512":{"k":"BOSS","c":2,"a":6,"late":false,"q":[5065121]},"506513":{"k":"AREA","c":3,"a":1,"late":false,"q":[5065131]},"506514":{"k":"AREA","c":3,"a":2,"late":false,"q":[5065141]},"506515":{"k":"AREA","c":3,"a":3,"late":false,"q":[5065151,5065152,5065153]},"506516":{"k":"AREA","c":3,"a":4,"late":false,"q":[5065161]},"506517":{"k":"AREA","c":3,"a":5,"late":false,"q":[5065171,5065172,5065173]},"506518":{"k":"AREA","c":3,"a":6,"late":false,"q":[5065181,5065182,5065183]},"506519":{"k":"BOSS","c":3,"a":7,"late":false,"q":[5065191]},"506520":{"k":"AREA","c":4,"a":1,"late":false,"q":[5065201]},"506521":{"k":"AREA","c":4,"a":2,"late":false,"q":[5065211,5065212,5065213]},"506522":{"k":"BOSS","c":4,"a":3,"late":false,"q":[5065221]},"506523":{"k":"AREA","c":5,"a":1,"late":false,"q":[5065231]},"506524":{"k":"AREA","c":5,"a":2,"late":false,"q":[5065241]},"506525":{"k":"AREA","c":5,"a":3,"late":false,"q":[5065251,5065252,5065253]},"506526":{"k":"AREA","c":5,"a":4,"late":false,"q":[5065261,5065262,5065263]},"506527":{"k":"AREA","c":5,"a":5,"late":false,"q":[5065271]},"506528":{"k":"AREA","c":5,"a":6,"late":false,"q":[5065281]},"506529":{"k":"BOSS","c":5,"a":7,"late":false,"q":[5065291]},"506530":{"k":"AREA","c":6,"a":1,"late":false,"q":[5065301,5065302,5065303]},"506531":{"k":"AREA","c":6,"a":2,"late":false,"q":[5065311,5065312,5065313]},"506532":{"k":"BOSS","c":6,"a":3,"late":false,"q":[5065321]},"506533":{"k":"CHALLENGE","c":0,"a":1,"late":false,"q":[5065331,5065332,5065333]},"506534":{"k":"CHALLENGE","c":0,"a":2,"late":false,"q":[5065341,5065342,5065343]},"506535":{"k":"CHALLENGE","c":0,"a":3,"late":false,"q":[5065351,5065352,5065353]},"506536":{"k":"CHALLENGE","c":0,"a":4,"late":false,"q":[5065361,5065362,5065363]},"506551":{"k":"AREA","c":7,"a":1,"late":true,"q":[5065511]},"506552":{"k":"AREA","c":7,"a":2,"late":true,"q":[5065521]},"506553":{"k":"AREA","c":7,"a":3,"late":true,"q":[5065531,5065532,5065533]},"506554":{"k":"AREA","c":7,"a":4,"late":true,"q":[5065541,5065542,5065543]},"506555":{"k":"BOSS","c":7,"a":5,"late":true,"q":[5065551]},"506556":{"k":"AREA","c":8,"a":1,"late":true,"q":[5065561]},"506557":{"k":"AREA","c":8,"a":2,"late":true,"q":[5065571]},"506558":{"k":"AREA","c":8,"a":3,"late":true,"q":[5065581]},"506559":{"k":"AREA","c":8,"a":4,"late":true,"q":[5065591,5065592,5065593]},"506560":{"k":"BOSS","c":8,"a":5,"late":true,"q":[5065601]},"506561":{"k":"AREA","c":9,"a":1,"late":true,"q":[5065611,5065612,5065613]},"506562":{"k":"AREA","c":9,"a":2,"late":true,"q":[5065621,5065622,5065623]},"506563":{"k":"AREA","c":9,"a":3,"late":true,"q":[5065631,5065632,5065633]},"506564":{"k":"BOSS","c":9,"a":4,"late":true,"q":[5065641]},"506565":{"k":"AREA","c":10,"a":1,"late":true,"q":[5065651]},"506566":{"k":"AREA","c":10,"a":2,"late":true,"q":[5065661,5065662,5065663]},"506567":{"k":"BOSS","c":11,"a":1,"late":true,"q":[5065671]},"506568":{"k":"AREA","c":12,"a":1,"late":true,"q":[5065681]},"506569":{"k":"AREA","c":12,"a":2,"late":true,"q":[5065691]},"506570":{"k":"AREA","c":12,"a":3,"late":true,"q":[5065701]},"506571":{"k":"AREA","c":12,"a":4,"late":true,"q":[5065711]},"506572":{"k":"AREA","c":12,"a":5,"late":true,"q":[5065721]},"506573":{"k":"CHALLENGE","c":0,"a":5,"late":true,"q":[5065731,5065732,5065733]},"506574":{"k":"CHALLENGE","c":0,"a":6,"late":true,"q":[5065741,5065742,5065743]},"506575":{"k":"CHALLENGE","c":0,"a":7,"late":true,"q":[5065751,5065752,5065753]},"506576":{"k":"CHALLENGE","c":0,"a":8,"late":true,"q":[5065761,5065762,5065763]},"506577":{"k":"CHALLENGE","c":0,"a":9,"late":true,"q":[5065771,5065772,5065773]}};
 // Historical encounters stay out of the global master tables. The visible map is
 // the authority for access: a native recording alone never opens an area.
 function rebel1065Allowed(profile,c,id,stamp){
  if(!Number.isSafeInteger(id)||!profile||profile.battleSession||profile.state.user.tutorialId!=='TU997')return null;
  var bank=c.rebel1065Encounters,x=bank&&bank.quests[id],q=x&&x.master,s=q&&bank.sections[q.sectionId];
  if(!s||!bank.areas[q.sectionId]||bank.areas[q.sectionId].kind==='BOSS')return null;
  if(!s||s.eventId!==1065||q.eventId!==1065||q.questBattleId!==id)return null;
  var view=display1065(profile,'GET','/magica/api/page/EventSingleRaidTop',{eventId:1065},stamp),panel=view&&view.body.offlineRebel1065;
  if(!panel||panel.partial||!panel.phase)return null;
  var point=panel.points.filter(function(p){return p.s===q.sectionId;})[0];
  if(!point)return null;
  var state=profile.state,owner=state.gameUser.userId,ss=(state.userSectionList||[]).filter(function(v){return v.sectionId===q.sectionId;}),qs=(state.userQuestBattleList||[]).filter(function(v){return v.questBattleId===id;});
  if(ss.length>1||qs.length>1||ss.length&&(ss[0].userId!==owner||ss[0].canPlay!==true)||qs.length&&(qs[0].userId!==owner||qs[0].canPlay===false))return null;
  // Do not infer a harder variant from a map point. Require explicit local progress.
  if(q.sectionIndex!==1&&!(qs.length&&(qs[0].canPlay===true||qs[0].cleared===true)))return null;
  return x;
 }
 function rebel1065Context(profile,c,params,wall){
  var stamp=Clock.format(Clock.time(profile,wall)),id=params.questBattleId,x=rebel1065Allowed(profile,c,id,stamp);
  if(!x)throw Error('rebel1065_section_or_period_locked');
  if(!Number.isSafeInteger(params.deckType)||params.deckType<11||params.deckType>15)throw Error('rebel1065_ordinary_deck_required');
  if(params.npcHelpId!==undefined)throw Error('rebel1065_npc_input_unverified');
  var s=profile.state,owner=s.gameUser.userId,st=Object.create(s),sid=x.master.sectionId,qs=s.userQuestBattleList||[],ss=s.userSectionList||[];
  if(!qs.some(function(v){return v.questBattleId===id;}))st.userQuestBattleList=qs.concat([{userId:owner,questBattleId:id,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR'}]);
  if(!ss.some(function(v){return v.sectionId===sid;}))st.userSectionList=ss.concat([{userId:owner,sectionId:sid,cleared:false,canPlay:true}]);
  var local=c.battle.localHelpers||{},allowed=Object.keys(local).filter(function(k){return Profiles.localSupportAccess(s,c,local[k],stamp);});
  if(!params.helperUserId||(allowed.indexOf(params.helperUserId)<0&&!Battle.slotSupportId(params.helperUserId)))throw Error('rebel1065_select_available_helper');
  function head(o){var v={};Object.keys(o).forEach(function(k){v[k]=o[k];});return v;}
  var slice=head(c),tables=head(c.tables),b=head(c.battle);slice.tables=tables;slice.battle=b;
  tables.questBattle=Object.create(c.tables.questBattle);tables.section=Object.create(c.tables.section);b.quests=Object.create(c.battle.quests);
  tables.questBattle[id]=x.master;tables.section[sid]=c.rebel1065Encounters.sections[sid];
  var def={rebel1065TurnRule:true,rewardRules:{},native:x.native,enemySkills:x.enemySkills,normalParty:true,maxPlayers:4,formationSheetIds:Object.keys(c.tables.formationSheet).map(Number),prerequisites:[],tutorialIds:['TU997'],localSupportIds:allowed,costRule:{policy:'normal-base-ap-v1',questBattleId:id,basis:'quest',baseCost:x.master.ap}};
  // Same-ID recording used only for party confirmation, not a modeled distribution
  // of first/repeat rolls. No reward rule or reward-bearing repeat is registered.
  b.quests[id]={};Object.keys(def).forEach(function(k){b.quests[id][k]=def[k];});b.quests[id].repeat=def;
  return {state:st,catalog:slice,contentTime:stamp};
 }
 function prepare1065Party(profile,c,params,runId,wall){
  if(typeof runId!=='string'||!runId)throw Error('rebel1065_missing_run_id');
  var ctx=rebel1065Context(profile,c,params,wall);
  return Battle.build(ctx.state,ctx.catalog,params,runId,Clock.format(wall),wall,ctx.contentTime);
 }
function display1065(profile, method, path, params, stamp, personalMenu) {
    var _a, _b, _c;
    var event = 1065, db = rebel1065Catalog, keys = Object.keys(db).map(Number);
    if (path !== '/magica/api/page/EventSingleRaidTop' || !profile || ((_a = profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || typeof stamp !== 'string' || stamp < '2019/07/12 15:10:00' || stamp > '2019/07/26 14:59:59' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1065')
        return null;
    if (method !== 'GET' && method !== 'POST')
        return { status: 405, body: { resultCode: 'error', errorCode: 'historical_display_read_only' } };
    var st = profile.state, owner = (_c = st === null || st === void 0 ? void 0 : st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (typeof owner !== 'string' || !owner)
        return { status: 409, body: { resultCode: 'error', errorCode: 'historical_display_no_owner' } };
    var qs = {}, ss = {}, ps = {}, bad = new Set(), byq = {}, pointIds = new Map(), part = false, opening = stamp >= '2019/07/12 16:00:00';
    var second=stamp>='2019/07/19 16:00:00';
    keys.forEach(function (k) { return db[k].q.forEach(function (id) { return byq[id] = k; }); });
    function read(key) { if (st[key] == null)
        return []; if (!Array.isArray(st[key])) {
        part = true;
        return [];
    } return st[key]; }
    function mismatch(s) { part = true; bad.add(s); }
    function foreign(v) { return v != null && v !== event; }
    // Only the read-only menu opts in. Battle and story readers keep their existing gates.
    function otherMenuOwner(v) { return personalMenu === true && v && typeof v.userId === "string" && v.userId.length > 0 && v.userId.trim() === v.userId && v.userId !== owner; }
    function collect(key, field, nested, dst, sect) { read(key).forEach(function (v) { if (!v || otherMenuOwner(v))
        return; var id = v[field], sid = sect ? id : byq[id], n = v[nested]; if (!db[sid])
        return; if (!Number.isSafeInteger(id) || v.userId !== owner || foreign(v.eventId) || n && (foreign(n.eventId) || n[field] != null && n[field] !== id || n.sectionId != null && n.sectionId !== sid || sect && n.questType != null && n.questType !== 'SINGLERAID') || dst[id]) {
        mismatch(sid);
        return;
    } dst[id] = v; }); }
    collect('userSectionList', 'sectionId', 'section', ss, true);
    collect('userQuestBattleList', 'questBattleId', 'questBattle', qs, false);
    read('userEventSingleRaidPointList').forEach(function (w) {
        var p = w && w.point, s = p && p.sectionId, r = db[s];
        if (!r || otherMenuOwner(w))
            return;
        var id = w.pointId, hasXY=p.pointX!=null||p.pointY!=null,
        wrongXY=hasXY&&(!Number.isSafeInteger(p.pointX)||!Number.isSafeInteger(p.pointY)||p.pointX<0||p.pointY<0||p.pointX>=4096||p.pointY>=2048||r.xy&&(p.pointX!==r.xy[0]||p.pointY!==r.xy[1])),
        collides=r.pid!=null?id!==r.pid:keys.some(function(k){return db[k].pid===id;});
        if (!Number.isSafeInteger(s) || w.userId !== owner || foreign(w.eventId) || foreign(p.eventId) || !Number.isSafeInteger(id) || id <= 0 || p.pointId != null && p.pointId !== id || ps[s] || !['CLEAR','NEW','HIDE','LOCK'].includes(w.status) || wrongXY || collides || p.pointType != null && (r.k==='AREA'?!['LARGE','SMALL'].includes(p.pointType):r.k==='BOSS'?!['BOSS','EXTRA_BOSS'].includes(p.pointType):p.pointType!=='CHALLENGE') || r.c && p.areaNo != null && String(p.areaNo) !== String(r.c) || p.areaSubNo != null && String(p.areaSubNo) !== String(r.a)) {
            mismatch(s);
            return;
        }
        if (pointIds.has(id)) {
            mismatch(s);
            mismatch(pointIds.get(id));
            return;
        }
        pointIds.set(id, s);
        ps[s] = w;
    });
    var limits;
    if(personalMenu===true)limits=rebelMenuAsOf(ps,ss,qs,db,byq,stamp,'2019/07/12 16:00:00','2019/07/26 14:59:59','2019/07/19 16:00:00');
    function hidden(s){return ps[s]&&(ps[s].status==='HIDE'||ps[s].status==='LOCK');}
    function dated(t,s,at,created) { var lo=(db[s].late?'2019/07/19 16:00:00':'2019/07/12 16:00:00');return at&&personalMenu===true?!!menuWindowInstant(t,lo,at,created):recordedMapTime(t,at||stamp,lo); }
    function pointClear(s) { var w=ps[s]; return !!w&&(w.clearedAt==null?w.status==='CLEAR':dated(w.clearedAt,s)); }
    function objective(s) { var _a; return !hidden(s) && !bad.has(s) && dated((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.completedAt,s); }
    function cleared(s) { var _a, _b, _c; return !hidden(s) && !bad.has(s) && !!(pointClear(s) || ((_c = ss[s]) === null || _c === void 0 ? void 0 : _c.cleared) === true || db[s].q.some(function (i) { var _a; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.cleared) === true; })); }
    function passed(s) { return cleared(s) || objective(s); }
    function observed(s) { var _a; return !!(ps[s] || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === true && db[s].q.some(function (i) { var _a, _b; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.canPlay) === true || ((_b = qs[i]) === null || _b === void 0 ? void 0 : _b.cleared) === true; })); }
    function areaClear(s){if(hidden(s)||bad.has(s))return false;var w=ps[s],v=ss[s];if(pointClear(s)||v&&v.cleared===true)return true;if(v&&v.cleared===false||w&&w.status==='NEW'||limits&&limits.noTierFallback[s])return false;return db[s].q.length>0&&db[s].q.every(function(id){return qs[id]&&qs[id].cleared===true;});}
    var witnessedStep={"506502":506501,"506563":506562,"506565":506563,"506566":506565,"506572":506571,"506557":506556,"506558":506557,"506559":506558,"506561":506559,"506516":506515,"506517":506516,"506518":506517,"506521":506520,"506523":506521,"506531":506530,"506505":506504,"506507":506505,"506568":506567};
    function canInfer(s){
        var r=db[s];
        if(s===506501)return true;
        if(r.k==='CHALLENGE'){var start=r.a<=4?1:5;return areaClear(start===1?506531:506572)&&keys.filter(function(x){return db[x].k==='CHALLENGE'&&db[x].a>=start&&db[x].a<r.a;}).every(areaClear);}
        if(r.k==='BOSS'&&r.c<=9){var normal=keys.filter(function(x){return db[x].k==='AREA'&&db[x].c===r.c;});return normal.length>0&&normal.every(objective);}
        if(witnessedStep[s])return passed(witnessedStep[s]);
        return false;
    }
    var points = [];
    if (opening)
        keys.forEach(function (s) {
            var _a;
            var r = db[s], w = ps[s];
            if (r.late&&!second || hidden(s) || bad.has(s) || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === false || !(observed(s) || !part && canInfer(s)))
                return;
            var out = { s: s, from: observed(s) ? 'saved' : s === 506501 ? 'opening' : 'documented-gate', state: objective(s) ? '任务已达成' : cleared(s) ? '已通关' : '开放', q: [] };
            if (w) {
                out.pointId = w.pointId;if(!r.xy&&Number.isSafeInteger(w.point.pointX)&&Number.isSafeInteger(w.point.pointY))out.xy=[w.point.pointX,w.point.pointY];
                if (Number.isSafeInteger(w.missionCount) && w.missionCount >= 0 &&
                    !(w.missionCount>0 && dated(w.completedAt,s,'2019/07/26 14:59:59',w.createdAt) && !dated(w.completedAt,s)))
                    out.count = w.missionCount;
                var nm = w.point.displayCharaName, txt = w.point.displayCharaMessage;
                if (typeof nm === 'string' && nm.trim() || typeof txt === 'string' && txt.trim())
                    out.savedLine = [typeof nm === 'string' ? nm.slice(0, 256) : '', typeof txt === 'string' ? txt.slice(0, 8192) : ''];
            }
            else if (out.from === 'opening' && !Object.keys(ps).length && !part)
                out.count = 0;
            r.q.forEach(function (id) { var b = qs[id]; if (!b)
                return; out.q.push({ id: id, cleared: b.cleared === true, missions: [1, 2, 3].map(function (i) { return b['missionStatus' + i] === 'CLEARED' ? true : b['missionStatus' + i] === 'NON_CLEAR' ? false : null; }) }); });
            points.push(out);
        });
    return { status: 200, body: { resultCode: 'success', currentTime: stamp, offlineRebel1065: { schema: 'rebel-1065/1', eventId: event, phase: second ? 2 : opening ? 1 : 0, readOnly: true, partial: part, points: points } } };
}

 var rebel1061Catalog={"506101":{"k":"AREA","c":1,"a":1,"q":[5061011]},"506102":{"k":"AREA","c":1,"a":2,"q":[5061021]},"506103":{"k":"AREA","c":1,"a":3,"q":[5061031,5061032,5061033]},"506104":{"k":"AREA","c":1,"a":4,"q":[5061041,5061042,5061043]},"506105":{"k":"BOSS","c":1,"a":5,"q":[5061051]},"506106":{"k":"AREA","c":2,"a":1,"q":[5061061]},"506107":{"k":"AREA","c":2,"a":2,"q":[5061071,5061072,5061073]},"506108":{"k":"AREA","c":2,"a":3,"q":[5061081,5061082,5061083]},"506109":{"k":"BOSS","c":2,"a":4,"q":[5061091]},"506110":{"k":"AREA","c":3,"a":1,"q":[5061101]},"506111":{"k":"AREA","c":3,"a":2,"q":[5061111,5061112,5061113]},"506112":{"k":"AREA","c":3,"a":3,"q":[5061121]},"506113":{"k":"AREA","c":3,"a":4,"q":[5061131]},"506114":{"k":"BOSS","c":3,"a":5,"q":[5061141]},"506115":{"k":"AREA","c":4,"a":1,"q":[5061151]},"506116":{"k":"AREA","c":4,"a":2,"q":[5061161]},"506117":{"k":"AREA","c":4,"a":3,"q":[5061171,5061172,5061173]},"506118":{"k":"AREA","c":4,"a":4,"q":[5061181,5061182,5061183]},"506119":{"k":"BOSS","c":4,"a":5,"q":[5061191]},"506120":{"k":"AREA","c":5,"a":1,"q":[5061201]},"506121":{"k":"AREA","c":5,"a":2,"q":[5061211,5061212,5061213]},"506122":{"k":"AREA","c":5,"a":3,"q":[5061221,5061222,5061223]},"506123":{"k":"AREA","c":5,"a":4,"q":[5061231,5061232,5061233]},"506124":{"k":"BOSS","c":5,"a":5,"q":[5061241]},"506125":{"k":"AREA","c":6,"a":1,"q":[5061251]},"506126":{"k":"AREA","c":6,"a":2,"q":[5061261]},"506127":{"k":"AREA","c":6,"a":3,"q":[5061271,5061272,5061273]},"506128":{"k":"BOSS","c":6,"a":4,"q":[5061281]},"506151":{"k":"AREA","c":7,"a":1,"q":[5061511]},"506152":{"k":"AREA","c":7,"a":2,"q":[5061521,5061522,5061523]},"506153":{"k":"AREA","c":7,"a":3,"q":[5061531,5061532,5061533]},"506154":{"k":"BOSS","c":7,"a":4,"q":[5061541]},"506155":{"k":"AREA","c":8,"a":1,"q":[5061551]},"506156":{"k":"AREA","c":8,"a":2,"q":[5061561,5061562,5061563]},"506157":{"k":"AREA","c":8,"a":3,"q":[5061571,5061572,5061573]},"506158":{"k":"AREA","c":8,"a":4,"q":[5061581]},"506159":{"k":"BOSS","c":8,"a":5,"q":[5061591]},"506160":{"k":"AREA","c":9,"a":1,"q":[5061601]},"506161":{"k":"AREA","c":9,"a":2,"q":[5061611]},"506162":{"k":"AREA","c":9,"a":3,"q":[5061621,5061622,5061623]},"506163":{"k":"BOSS","c":9,"a":4,"q":[5061631]},"506164":{"k":"AREA","c":10,"a":1,"q":[5061641]},"506165":{"k":"AREA","c":10,"a":2,"q":[5061651,5061652,5061653]},"506166":{"k":"BOSS","c":10,"a":3,"q":[5061661]},"506167":{"k":"AREA","c":11,"a":1,"q":[5061671]},"506168":{"k":"AREA","c":11,"a":2,"q":[5061681,5061682,5061683]},"506169":{"k":"AREA","c":11,"a":3,"q":[5061691,5061692,5061693]},"506170":{"k":"BOSS","c":11,"a":4,"q":[5061701]},"506171":{"k":"AREA","c":12,"a":1,"q":[5061711,5061712,5061713]},"506172":{"k":"AREA","c":12,"a":2,"q":[5061721,5061722,5061723]},"506173":{"k":"AREA","c":12,"a":3,"q":[5061731,5061732,5061733]},"506174":{"k":"BOSS","c":12,"a":4,"q":[5061741]},"506175":{"k":"BOSS","c":13,"a":1,"q":[5061751]}};
function display1061(profile, method, path, params, stamp) {
    var _a, _b, _c;
    var event = 1061, db = rebel1061Catalog, keys = Object.keys(db).map(Number);
    if (path !== '/magica/api/page/EventSingleRaidTop' || !profile || ((_a = profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || typeof stamp !== 'string' || stamp < '2019/06/03 15:10:00' || stamp > '2019/06/10 14:59:59' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1061')
        return null;
    if (method !== 'GET' && method !== 'POST')
        return { status: 405, body: { resultCode: 'error', errorCode: 'historical_display_read_only' } };
    var st = profile.state, owner = (_c = st === null || st === void 0 ? void 0 : st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (typeof owner !== 'string' || !owner)
        return { status: 409, body: { resultCode: 'error', errorCode: 'historical_display_no_owner' } };
    var qs = {}, ss = {}, ps = {}, bad = new Set(), byq = {}, pointIds = new Map(), part = false, opening = stamp >= '2019/06/03 16:00:00';
    keys.forEach(function (k) { return db[k].q.forEach(function (id) { return byq[id] = k; }); });
    function read(key) { if (st[key] == null)
        return []; if (!Array.isArray(st[key])) {
        part = true;
        return [];
    } return st[key]; }
    function mismatch(s) { part = true; bad.add(s); }
    function foreign(v) { return v != null && v !== event; }
    // Records with a different named owner are not evidence about this player's menu.
    function otherPlayer(row) { return row && typeof row.userId === 'string' && row.userId.length > 0 && row.userId !== owner; }
    function reached(t) { return recordedMapTime(t, stamp, '2019/06/03 16:00:00'); }
    function collect(key, field, nested, dst, sect) { read(key).forEach(function (v) { if (!v || otherPlayer(v))
        return; var id = v[field], sid = sect ? id : byq[id], n = v[nested]; if (!db[sid])
        return; if (!Number.isSafeInteger(id) || v.userId !== owner || foreign(v.eventId) || n && (foreign(n.eventId) || n[field] != null && n[field] !== id || n.sectionId != null && n.sectionId !== sid || sect && n.questType != null && n.questType !== 'SINGLERAID') || dst[id]) {
        mismatch(sid);
        return;
    } dst[id] = v; }); }
    collect('userSectionList', 'sectionId', 'section', ss, true);
    collect('userQuestBattleList', 'questBattleId', 'questBattle', qs, false);
    read('userEventSingleRaidPointList').forEach(function (w) {
        if (otherPlayer(w)) return;
        var p = w && w.point, s = p && p.sectionId, r = db[s];
        if (!r)
            return;
        var id = w.pointId, hasXY=p.pointX!=null||p.pointY!=null,
        wrongXY=hasXY&&(!Number.isSafeInteger(p.pointX)||!Number.isSafeInteger(p.pointY)||p.pointX<0||p.pointY<0||r.xy&&(p.pointX!==r.xy[0]||p.pointY!==r.xy[1])),
        collides=r.pid!=null?id!==r.pid:keys.some(function(k){return db[k].pid===id;});
        if (!Number.isSafeInteger(s) || w.userId !== owner || foreign(w.eventId) || foreign(p.eventId) || !Number.isSafeInteger(id) || id <= 0 || p.pointId != null && p.pointId !== id || ps[s] || !['CLEAR','NEW','HIDE','LOCK'].includes(w.status) || wrongXY || collides || p.pointType != null && (r.k==='AREA'?!['LARGE','SMALL'].includes(p.pointType):r.k==='BOSS'?!['BOSS','EXTRA_BOSS'].includes(p.pointType):p.pointType!=='CHALLENGE') || r.c && p.areaNo != null && String(p.areaNo) !== String(r.c) || p.areaSubNo != null && String(p.areaSubNo) !== String(r.a)) {
            mismatch(s);
            return;
        }
        if (pointIds.has(id)) {
            mismatch(s);
            mismatch(pointIds.get(id));
            return;
        }
        pointIds.set(id, s);
        ps[s] = w;
    });
    function hidden(s){return ps[s]&&(ps[s].status==='HIDE'||ps[s].status==='LOCK');}
    function dated(t) {
        if (typeof t !== 'string') return false;
        // Native saves use YYYY/MM/DD HH:mm:ss; preserve full ISO-8601 stamps from serializers too.
        var m=/^(\d{4})([-/])(\d{2})\2(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|([+-])(\d{2}):?(\d{2}))?$/.exec(t);
        if (!m || m[0]!==t) return false;
        var y=+m[1], month=+m[3], day=+m[4], leap=y%4===0&&(y%100!==0||y%400===0);
        return y>0 && month>=1 && month<=12 && day>=1 && day<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1] &&
            +m[5]<24 && +m[6]<60 && +m[7]<60 && (!m[8] || +m[9]<=23 && +m[10]<60);
    }
    var localFirst=!ps[506101]&&!bad.has(506101)?Settlement.view1061Clock(profile,Clock.parse(stamp)):null;
    var firstProgress=localFirst?{owner:owner,count:localFirst.count}:profile.offlineBell1061FirstArea;
    var secondProgress=null;try{secondProgress=secondDamageRead(profile,owner);}catch(invalidSecond){mismatch(506102);}

    var pp2=ps[506102];if(pp2&&(pp2.point.missionType!=null&&pp2.point.missionType!=='TOTAL_DAMAGE'||pp2.point.missionRequiredCount!=null&&pp2.point.missionRequiredCount!==25000||pp2.missionCount!=null&&(!Number.isSafeInteger(pp2.missionCount)||pp2.missionCount<0)||pp2.completedAt!=null&&!dated(pp2.completedAt)))mismatch(506102);
    if(firstProgress&&(firstProgress.owner!==owner||!Number.isSafeInteger(firstProgress.count)||firstProgress.count<0||firstProgress.count>2))firstProgress=null;
    // Only the second area of this edition: the original point completion and the first
    // victory are independent. Do not date either from the last replay or from its total.
    function bell12Time(t){
        var i=recordedMapInstant(t);if(!i)return 0;
        // The native header closes June 17 14:59:59 JST. A result after the playable window cannot precede its last second.
        var open=Date.UTC(2019,5,3,7),end=Date.UTC(2019,5,17,6);
        if(i[0]<open||i[0]>=end)return 0;
        return reached(t)?1:-1;
    }
    raidMenuAsOf(ps,ss,qs,db,bad,event,'2019/06/03 16:00:00',stamp,'2019/06/10 14:59:59');
    // Only read-only replay points. Preserve the two live battle clocks, prior
    // validation and negative gates. A positive record must agree with its owner.
    // Removing NEW/uncleared from 6-4 must never infer a new 7-1.
    var priorGate128=areaClear(506128), keepOwnedWin={};
    function ownerConflict1061(n){return n&&n.userId!=null&&n.userId!==owner;}
    keys.forEach(function(s){
        if(s===506101||s===506102||bad.has(s))return;
        var w=ps[s],u=ss[s], hadRow=observed(s);
        if(w&&!hidden(s)&&(ownerConflict1061(w.point)||w.sectionId!=null&&w.sectionId!==s))delete ps[s];
        if(u&&ownerConflict1061(u.section)){
            if(u.canPlay===false)ss[s]={canPlay:false};
            else delete ss[s];
        }
        db[s].q.forEach(function(id){
            var v=qs[id];
            if(v&&(ownerConflict1061(v.questBattle)||v.sectionId!=null&&v.sectionId!==s))delete qs[id];
        });
        // Retain a previously visible area with an independent, in-time
        // win, but not its discarded name, line, point ID or mission count.
        if(hadRow&&cleared(s))keepOwnedWin[s]=true;
    });
    if(!part&&!localFirst&&!hidden(506101))
        raidStartAsOf(ps,ss,qs,db,506101,event,owner,stamp,'2019/06/03 16:00:00','2019/06/10 14:59:59');
    // A later NEW 1-2 marker by itself is not an older unlocked area.
    // Keep the independent damage and 1-1 qualification paths intact.
    if(!part&&pp2&&pp2.status==='NEW'&&pp2.eventId===event&&pp2.point.eventId===event&&
       (pp2.sectionId==null||pp2.sectionId===506102)&&(pp2.point.userId==null||pp2.point.userId===owner)&&
       pp2.clearedAt==null&&pp2.completedAt==null&&!secondProgress&&
       archivePendingMoment(pp2.createdAt,stamp,'2019/06/03 16:00:00','2019/06/10 14:59:59'))delete ps[506102];
    var secondFlagFuture=!!pp2&&bell12Time(pp2.completedAt)===-1;
    var b12=qs[5061021],s12=ss[506102];
    var battleFirst=b12&&b12.cleared===true?bell12Time(b12.firstClearedAt):0;
    var areaTimes=[pp2?bell12Time(pp2.clearedAt):0,battleFirst];
    // A dated section clear is positive evidence by that time; for an older record without
    // an explicit first win its later date alone does not date the first win.
    if(s12&&s12.cleared===true&&bell12Time(s12.clearedAt)===1)areaTimes.push(1);
    if(b12&&b12.cleared===true&&b12.firstClearedAt==null&&bell12Time(b12.lastClearedAt)===1)areaTimes.push(1);
    var secondWinAhead=areaTimes.indexOf(-1)>=0&&areaTimes.indexOf(1)<0;
    function objective(s) { var _a; return s===506102&&!secondFlagFuture&&!hidden(s)&&!bad.has(s)&&(secondProgress&&secondProgress.count===25000||ps[s]&&Number.isSafeInteger(ps[s].missionCount)&&ps[s].missionCount>=25000)||s===506101&&firstProgress&&!hidden(s)&&!bad.has(s)&&firstProgress.count===2||!hidden(s) && !bad.has(s) && reached((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.completedAt); }
    function cleared(s) { var _a, _b, _c; if(s===506101&&localFirst)return localFirst.cleared; if(s===506102&&secondWinAhead)return false; return !hidden(s) && !bad.has(s) && !!(((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.status) === 'CLEAR' || reached((_b = ps[s]) === null || _b === void 0 ? void 0 : _b.clearedAt) || ((_c = ss[s]) === null || _c === void 0 ? void 0 : _c.cleared) === true || db[s].q.some(function (i) { var _a; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.cleared) === true; })); }
    function passed(s) { return cleared(s) || objective(s); }
    function observed(s) { var _a; if(s===506101&&localFirst)return localFirst.seen; return !!(keepOwnedWin[s] || ps[s] || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === true && db[s].q.some(function (i) { var _a, _b; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.canPlay) === true || ((_b = qs[i]) === null || _b === void 0 ? void 0 : _b.cleared) === true; })); }
    function areaClear(s){if(hidden(s)||bad.has(s))return false;if(s===506101&&localFirst)return localFirst.cleared;var w=ps[s],v=ss[s];if(w&&(w.status==='CLEAR'||reached(w.clearedAt))||v&&v.cleared===true)return true;if(v&&v.cleared===false||w&&w.status==='NEW')return false;return db[s].q.length>0&&db[s].q.every(function(id){return qs[id]&&qs[id].cleared===true;});}
    function canInfer(s){
        var r=db[s]; if(s===506101)return true;
        if(s===506151)return cleared(506127)&&priorGate128&&areaClear(506128);
        if(s===506175)return cleared(506173);
        var normals=keys.filter(function(k){return db[k].k==='AREA'&&db[k].c===r.c;});
        if(r.k==='BOSS')return normals.length>0&&normals.every(objective);
        var prev=keys.filter(function(k){var q=db[k];return q.k==='AREA'&&(r.a>1?q.c===r.c&&q.a===r.a-1:q.c===r.c-1);});return prev.length>0&&passed(prev[prev.length-1]);
    }
    var points = [];
    if (opening)
        keys.forEach(function (s) {
            var _a;
            var r = db[s], w = ps[s];
            if (hidden(s) || bad.has(s) || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === false || !(observed(s) || !part && canInfer(s)))
                return;
            var out = { s: s, from: observed(s) ? 'saved' : s === 506101 ? 'opening' : 'documented-gate', state: objective(s) ? '任务已达成' : cleared(s) ? '已通关' : '开放', q: [] };
            if (w) {
                out.pointId = w.pointId;if(!r.xy&&Number.isSafeInteger(w.point.pointX)&&Number.isSafeInteger(w.point.pointY))out.xy=[w.point.pointX,w.point.pointY];
                if (Number.isSafeInteger(w.missionCount) && w.missionCount >= 0)
                    out.count = w.missionCount;
                var nm = w.point.displayCharaName, txt = w.point.displayCharaMessage;
                if (typeof nm === 'string' && nm.trim() || typeof txt === 'string' && txt.trim())
                    out.savedLine = [typeof nm === 'string' ? nm.slice(0, 256) : '', typeof txt === 'string' ? txt.slice(0, 8192) : ''];
            }
            else if (out.from === 'opening' && !Object.keys(ps).length && !part)
                out.count = 0;
            if(s===506102&&secondProgress)out.count=Math.min(25000,Math.max(out.count||0,secondProgress.count));
            if(s===506102&&secondFlagFuture&&out.count>=25000)delete out.count;
            if(s===506101&&firstProgress)out.count=Math.max(out.count||0,firstProgress.count);
            r.q.forEach(function (id) { var b = qs[id]; if (!b)return;
                if(s===506102&&(battleFirst===-1||secondWinAhead&&b.cleared===true)){out.q.push({id:id,cleared:false,missions:[null,null,null]});return;}
                if(s===506101&&localFirst){if(localFirst.seen)out.q.push({id:id,cleared:localFirst.cleared,missions:localFirst.stars.slice()});return;}
                out.q.push({ id: id, cleared: b.cleared === true, missions: [1, 2, 3].map(function (i) { return b['missionStatus' + i] === 'CLEARED' ? true : b['missionStatus' + i] === 'NON_CLEAR' ? false : null; }) }); });
            points.push(out);
        });
    return { status: 200, body: { resultCode: 'success', currentTime: stamp, offlineBell1061: { schema: 'bell-1061/1', eventId: event, phase: opening ? 1 : 0, readOnly: true, partial: part, points: points } } };
}
 var bell1061First={"master":{"addDropNum":1,"questBattleType":"NORMAL","ap":6,"difficulty":10,"storyWaveIndex":1,"eventId":1061,"mission2":"ACTION_3","mission3":"NOT_CONTINUE","questStory":"506101-2","missionRewardCode":"ITEM_PRESENTED_MONEY_1","questBattleId":5061011,"parameterMap":{},"cardExp":18,"addDropLotArr":"0,1000","exp":48,"sectionId":506101,"bossFlag":false,"baseBondsPt":30,"missionMaster3":{"description":"不续关通关"},"missionMaster1":{"description":"通关时全队总剩余 HP ≥ 50%"},"addDropItemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","sectionIndex":1,"limitTurn":3,"missionMaster2":{"description":"在 3 回合内通关"},"mission1":"HP_50","placeId":"20071","waveEnemyAttributeIdList":["DARK"],"riche":300,"consumeType":"NORMAL","addDropLotMap":[0,1000],"questStoryList":["506101-2"]},"section":{"eventId":1061,"imagePath":"20073","sectionId":506101,"questType":"SINGLERAID","openDate":"2019/06/03 15:10:00","genericIndex":1},"native":{"scenario":{"title":"夢のフランス","bgm":"bgm05_event04","questType":"SINGLERAID","difficulty":10,"cost":6,"limitTurn":3,"titleExtend":"第1章 エリア1","bgmBoss":"bgm05_event04"},"battleType":"NO_CONTINUE","waveList":[{"field":20071,"effect":0,"enemyList":[{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":1500,"maxMp":1000,"pos":1,"speed":0,"mpStart":0,"defence":600,"enemyKindType":"WITCH","bossType":0,"attack":2200,"magnification":100,"discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":1500,"miniCharId":760000,"miniMagiaId":760000,"blast":0,"name":"ヨロイの魔物Ⅰ[闇]","miniDoppelId":760000,"level":1,"align":"DARK","memoriaList":[8032],"cardId":76000,"action":1,"charId":7600},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":1500,"maxMp":1000,"pos":3,"speed":0,"mpStart":0,"defence":600,"enemyKindType":"WITCH","bossType":0,"attack":2200,"magnification":100,"discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":1500,"miniCharId":760000,"miniMagiaId":760000,"blast":0,"name":"ヨロイの魔物Ⅰ[闇]","miniDoppelId":760000,"level":1,"align":"DARK","memoriaList":[8032],"cardId":76000,"action":1,"charId":7600},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":500000,"maxMp":1000,"pos":8,"speed":0,"cutinId":0,"mpStart":0,"defence":300,"enemyKindType":"HUMAN","bossType":2,"attack":2000,"magnification":100,"discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":500000,"miniCharId":402550,"miniMagiaId":402550,"blast":0,"name":"コルボー","miniDoppelId":402550,"level":1,"align":"DARK","memoriaList":[9276,9277],"cardId":40254,"action":1,"charId":4025}],"boss":true,"storyId":"506101-2"}]},"enemySkills":{"artList":[{"code":"BUFF_DYING","sub":"DEFENSE","effect":3000,"rate":1000,"artId":9060,"growPoint":0,"target":"SELF"},{"code":"DEBUFF","sub":"DEFENSE","effect":500,"turn":3,"artId":9061,"growPoint":0,"target":"ALL"},{"code":"CONDITION_GOOD","sub":"PROTECT","rate":300,"artId":1061007,"growPoint":0,"target":"DYING"}],"memoriaList":[{"memoriaId":9276,"voice":0,"description":"瀕死時防御力UP","level":0,"artList":[9060],"displayType":"MEMORIA","cost":0,"icon":1086,"type":"ABILITY","name":"瀕死時防御力UP"},{"memoriaId":9277,"voice":0,"description":"敵全体に防御力DOWN","level":0,"artList":[9061],"displayType":"MEMORIA","cost":3,"icon":1095,"type":"SKILL","name":"全体防御力DOWN"},{"memoriaId":8032,"voice":0,"description":"瀕死の味方をかばう","level":0,"artList":[1061007],"displayType":"MEMORIA","cost":0,"icon":1086,"type":"ABILITY","name":"瀕死の味方をかばう"}]},"pieces":{"1174":{"pieceSkill":{"id":117400,"eventId":1061,"eventArtId1":1061003,"eventArt1":{"artId":1061003,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":1000,"genericValue":"EVENT_SINGLERAID_1061_EXCHANGE_1"}},"pieceSkill2":{"id":117401,"eventId":1061,"eventArtId1":1061004,"eventArt1":{"artId":1061004,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":5000,"genericValue":"EVENT_SINGLERAID_1061_EXCHANGE_1"}}},"1176":{"pieceSkill":{"id":117600,"eventId":1061,"eventArtId1":1061001,"eventArt1":{"artId":1061001,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":3000,"genericValue":"EVENT_SINGLERAID_1061_EXCHANGE_1"}},"pieceSkill2":{"id":117601,"eventId":1061,"eventArtId1":1061002,"eventArt1":{"artId":1061002,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":7000,"genericValue":"EVENT_SINGLERAID_1061_EXCHANGE_1"}}},"1177":{"pieceSkill":{"id":117700,"eventId":1061,"eventArtId1":1061001,"eventArt1":{"artId":1061001,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":3000,"genericValue":"EVENT_SINGLERAID_1061_EXCHANGE_1"}},"pieceSkill2":{"id":117701,"eventId":1061,"eventArtId1":1061002,"eventArt1":{"artId":1061002,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":7000,"genericValue":"EVENT_SINGLERAID_1061_EXCHANGE_1"}}}},"bonuses":{"117400":{"eventId":1061,"pieceId":1174,"itemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","artId":1061003,"effectValue":1000,"quantity":1},"117401":{"eventId":1061,"pieceId":1174,"itemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","artId":1061004,"effectValue":5000,"quantity":5},"117600":{"eventId":1061,"pieceId":1176,"itemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","artId":1061001,"effectValue":3000,"quantity":3},"117601":{"eventId":1061,"pieceId":1176,"itemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","artId":1061002,"effectValue":7000,"quantity":7},"117700":{"eventId":1061,"pieceId":1177,"itemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","artId":1061001,"effectValue":3000,"quantity":3},"117701":{"eventId":1061,"pieceId":1177,"itemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","artId":1061002,"effectValue":7000,"quantity":7}}};
 function bell1061Form(){var q=bell1061First.master;return {questBattleId:q.questBattleId,sectionId:q.sectionId,eventId:q.eventId,sectionIndex:q.sectionIndex,questBattleType:q.questBattleType,ap:q.ap,difficulty:q.difficulty,limitTurn:q.limitTurn,waveEnemyAttributeIdList:q.waveEnemyAttributeIdList.slice()};}
 var bell1061Second={"master":{"addDropNum":1,"ap":8,"difficulty":20,"eventId":1061,"missionMaster1":{"description":"通关时全队总剩余 HP ≥ 20%"},"mission2":"ACTION_4","mission3":"NOT_CONTINUE","mission1":"HP_20","missionRewardCode":"ITEM_PRESENTED_MONEY_1","questBattleId":5061021,"parameterMap":{"WAVE_LIMIT_DROP":"100802"},"parameter":"WAVE_LIMIT_DROP=100802","addDropLotArr":"0,100,100,200,200,200,200,0","exp":64,"sectionId":506102,"bossFlag":false,"baseBondsPt":40,"missionMaster3":{"description":"不续关通关"},"questBattleType":"NORMAL","addDropItemId":"EVENT_SINGLERAID_1061_EXCHANGE_1","sectionIndex":1,"limitTurn":99,"missionMaster2":{"description":"在 4 回合内通关"},"cardExp":24,"npcHelpId":"131","placeId":"46001","waveEnemyAttributeIdList":["DARK","TIMBER"],"riche":400,"consumeType":"NORMAL","addDropLotMap":[0,100,100,200,200,200,200,0]},"section":{"eventId":1061,"imagePath":"46001","sectionId":506102,"questType":"SINGLERAID","openDate":"2019/06/03 15:10:00","genericIndex":2},"native":{"battleType":"NO_CONTINUE","scenario":{"title":"夢のフランス","bgm":"bgm05_event03","questType":"SINGLERAID","difficulty":20,"cost":8,"limitTurn":99,"titleExtend":"第1章 エリア2","bgmBoss":"bgm05_event03"},"waveList":[{"field":46001,"effect":0,"enemyList":[{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":2000,"maxMp":1000,"pos":1,"speed":0,"mpStart":0,"defence":0,"enemyKindType":"WITCH","bossType":0,"attack":1800,"magnification":100,"genericValue":"EAR","discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":2000,"miniCharId":700100,"miniMagiaId":700100,"blast":0,"name":"立ち耳の魔女の手下[闇]","miniDoppelId":700100,"level":1,"align":"DARK","memoriaList":[],"cardId":70010,"action":1,"charId":7001},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":2000,"maxMp":1000,"pos":2,"speed":0,"mpStart":0,"defence":0,"enemyKindType":"WITCH","bossType":0,"attack":1800,"magnification":100,"genericValue":"EAR","discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":2000,"miniCharId":700100,"miniMagiaId":700100,"blast":0,"name":"立ち耳の魔女の手下[闇]","miniDoppelId":700100,"level":1,"align":"DARK","memoriaList":[],"cardId":70010,"action":1,"charId":7001},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":2000,"maxMp":1000,"pos":4,"speed":0,"mpStart":0,"defence":0,"enemyKindType":"WITCH","bossType":0,"attack":1800,"magnification":100,"genericValue":"EAR","discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":2000,"miniCharId":700100,"miniMagiaId":700100,"blast":0,"name":"立ち耳の魔女の手下[木]","miniDoppelId":700100,"level":1,"align":"TIMBER","memoriaList":[],"cardId":70010,"action":1,"charId":7001},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":2000,"maxMp":1000,"pos":6,"speed":0,"mpStart":0,"defence":0,"enemyKindType":"WITCH","bossType":0,"attack":1800,"magnification":100,"genericValue":"EAR","discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":2000,"miniCharId":700100,"miniMagiaId":700100,"blast":0,"name":"立ち耳の魔女の手下[闇]","miniDoppelId":700100,"level":1,"align":"DARK","memoriaList":[],"cardId":70010,"action":1,"charId":7001}],"boss":false},{"field":46001,"effect":0,"enemyList":[{"enemySizeType":"BIG","mpup":0,"ai":0,"charge":0,"hpStart":20000,"maxMp":1000,"pos":5,"speed":0,"cutinId":0,"mpStart":0,"defence":0,"enemyKindType":"WITCH","bossType":3,"attack":3000,"magnification":100,"genericValue":"EAR","discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":20000,"miniCharId":600100,"miniMagiaId":600100,"blast":0,"name":"立ち耳の魔女[闇]","miniDoppelId":600100,"level":1,"align":"DARK","memoriaList":[],"cardId":60010,"action":3,"charId":6001}],"boss":true}]},"enemySkills":{"artList":[],"memoriaList":[],"magiaList":[],"doppelList":[]},"hash":"c02a5285f6987463725561f49b70cf5f02b9b3d520fb3404b9d1457033ead8a9"};
 function bell1061SecondForm(){var q=bell1061Second.master;return {questBattleId:q.questBattleId,sectionId:q.sectionId,eventId:q.eventId,sectionIndex:q.sectionIndex,questBattleType:q.questBattleType,ap:q.ap,difficulty:q.difficulty,limitTurn:q.limitTurn,npcHelpId:q.npcHelpId,waveEnemyAttributeIdList:q.waveEnemyAttributeIdList.slice()};}
 function secondDamageRead(p,uid){
  var v=p.offlineBell1061SecondArea;if(v==null)return null;
  if(v.owner!==uid||v.metric!=='TOTAL_DAMAGE'||!Number.isSafeInteger(v.count)||v.count<0||v.count>25000)throw Error('bell1061_second_progress');
  return v;
 }
 function bell1061SecondContext(p,c,params,wall){
  var st=p.state,uid=st.gameUser.userId,id=params.questBattleId,stamp=Clock.format(Clock.time(p,wall)),cap=display1061(p,'GET','/magica/api/page/EventSingleRaidTop',{},stamp);
  var hist=(st.userQuestAdventureList||[]).filter(function(r){return r.adventureId==='506101-3';});
  if(id!==5061021||!cap||!cap.body.offlineBell1061||!cap.body.offlineBell1061.phase||cap.body.offlineBell1061.partial||!cap.body.offlineBell1061.points.some(function(r){return r.s===506102;})||p.battleSession||p.scene0Session||st.gameUser.userQuestBattleResultId||p.kind==='full-unlock'||!st.user||['TU997','TU999'].indexOf(st.user.tutorialId)<0||hist.length!==1||hist[0].userId!==uid||p.offlineBell1061SecondPending!=null)throw Error('bell1061_second_context');
  if(params.npcHelpId!==undefined||!params.helperUserId||!Number.isSafeInteger(params.deckType)||params.deckType<11||params.deckType>15)throw Error('bell1061_second_ordinary_helper_required');
  var sc=bell1061Slice(c),pr=secondDamageRead(p,uid),state=Object.create(st),rows=st.userEventSingleRaidPointList||[],point=rows.filter(function(r){return r.point&&r.point.sectionId===506102;})[0];
  if(point&&(point.point.missionType!=null&&point.point.missionType!=='TOTAL_DAMAGE'||point.point.missionRequiredCount!=null&&point.point.missionRequiredCount!==25000||point.missionCount!=null&&(!Number.isSafeInteger(point.missionCount)||point.missionCount<0)||point.missionCount==null&&!pr&&!point.completedAt))throw Error('bell1061_second_original_count_unknown');
  [['userSectionList','sectionId',506102],['userQuestBattleList','questBattleId',id]].forEach(function(a){var list=st[a[0]]||[],rs=list.filter(function(x){return x[a[1]]===a[2];});if(rs.length>1||rs.length&&(rs[0].userId!==uid||rs[0].canPlay===false))throw Error('bell1061_second_ownership');
   if(!rs.length){var v={userId:uid,canPlay:true,cleared:false};v[a[1]]=a[2];if(a[2]===id)v.missionStatus1=v.missionStatus2=v.missionStatus3='NON_CLEAR';state[a[0]]=list.concat([v]);}
  });
  return {catalog:sc,state:state,stamp:stamp};
 }
 function bell1061SecondParty(p,c,params,wall){var x=bell1061SecondContext(p,c,params,wall);return Battle.build(x.state,x.catalog,params,'bell1061-second-party-preview',x.stamp,wall,x.stamp);}
 var bell1061CachedBase=null,bell1061CachedSlice=null;
 function bell1061Slice(c){
  if(c===bell1061CachedBase)return bell1061CachedSlice;
  if(c.bell1061First===bell1061First)return c;
  var x=bell1061First,q=x.master,id=q.questBattleId,b=shallow(c.battle),out=shallow(c),t=shallow(c.tables);
  function shallow(v){var a={};Object.keys(v).forEach(function(k){a[k]=v[k];});return a;}
  out.battle=b;out.tables=t;t.questBattle=shallow(c.tables.questBattle);t.section=shallow(c.tables.section);
  t.questBattle[id]=q;t.section[q.sectionId]=x.section;b.quests=shallow(c.battle.quests);
  b.storyRules=shallow(c.battle.storyRules||{});b.storyRules['506101-2']={activeQuest:id};
  var none=[{weight:1,reward:null,box:null}],d={prerequisites:[],tutorialIds:['TU997','TU999'],normalParty:true,formationSheetIds:Object.keys(c.tables.formationSheet).map(Number),maxPlayers:4,localSupportIds:Object.keys(c.battle.localHelpers||{}),native:x.native,enemySkills:x.enemySkills,nativeStoryIds:['506101-2'],costRule:{policy:'normal-base-ap-v1',questBattleId:id,basis:'quest',baseCost:6},rewardRules:{additionalDrop:{policy:'master-count-lottery-v1',itemId:q.addDropItemId},enemyDrops:[none,none,none]}};
  var y=bell1061Second,j=y.master.questBattleId,sd={prerequisites:[],tutorialIds:['TU997','TU999'],normalParty:true,formationSheetIds:d.formationSheetIds,maxPlayers:4,localSupportIds:d.localSupportIds,native:y.native,enemySkills:y.enemySkills,nativeStoryIds:[],costRule:{policy:'normal-base-ap-v1',questBattleId:j,basis:'quest',baseCost:8}};
  // Intentionally no rewardRules. Generic admission also stops until the referenced 100802 rule is recovered.
  t.questBattle[j]=y.master;t.section[y.master.sectionId]=y.section;b.quests[j]=shallow(sd);b.quests[j].repeat=sd;out.bell1061Second=y;
  b.quests[id]=shallow(d);b.quests[id].repeat=d;out.bell1061First=x;if(Object.isFrozen(c)&&Object.isFrozen(c.tables)&&Object.isFrozen(c.battle)){bell1061CachedBase=c;bell1061CachedSlice=out;}return out;
 }
 var bell1015Catalog={"1-1":{"c":1,"k":"AREA","ids":[501501]},"1-2":{"c":1,"k":"AREA","ids":[501502]},"1-3":{"c":1,"k":"AREA","ids":[501503]},"1-4":{"c":1,"k":"AREA","ids":[501504,501568]},"1-BOSS":{"c":1,"k":"BOSS","ids":[501505]},"2-1":{"c":2,"k":"AREA","ids":[501506,501557]},"2-2":{"c":2,"k":"AREA","ids":[501507]},"2-3":{"c":2,"k":"AREA","ids":[501508]},"2-BOSS":{"c":2,"k":"BOSS","ids":[501509]},"3-1":{"c":3,"k":"AREA","ids":[501510]},"3-2":{"c":3,"k":"AREA","ids":[501511,501526,501567]},"3-3":{"c":3,"k":"AREA","ids":[501512]},"3-4":{"c":3,"k":"AREA","ids":[501513]},"3-BOSS":{"c":3,"k":"BOSS","ids":[501514,501569]},"4-1":{"c":4,"k":"AREA","ids":[501515]},"4-2":{"c":4,"k":"AREA","ids":[501516]},"4-3":{"c":4,"k":"AREA","ids":[501517]},"4-4":{"c":4,"k":"AREA","ids":[501518,501522]},"4-BOSS":{"c":4,"k":"BOSS","ids":[501519]},"5-1":{"c":5,"k":"AREA","ids":[501520]},"5-2":{"c":5,"k":"AREA","ids":[501521]},"5-3":{"c":5,"k":"AREA","ids":[501518,501522]},"5-4":{"c":5,"k":"AREA","ids":[501523]},"5-BOSS":{"c":5,"k":"BOSS","ids":[501524,501572]},"6-1":{"c":6,"k":"AREA","ids":[501525]},"6-2":{"c":6,"k":"AREA","ids":[501511,501526,501567]},"6-3":{"c":6,"k":"AREA","ids":[501527]},"6-BOSS":{"c":6,"k":"BOSS","ids":[501528]},"7-1":{"c":7,"k":"AREA","ids":[501551]},"7-2":{"c":7,"k":"AREA","ids":[501552]},"7-3":{"c":7,"k":"AREA","ids":[501553]},"7-BOSS":{"c":7,"k":"BOSS","ids":[501554]},"8-1":{"c":8,"k":"AREA","ids":[501555]},"8-2":{"c":8,"k":"AREA","ids":[501556]},"8-3":{"c":8,"k":"AREA","ids":[501506,501557]},"8-4":{"c":8,"k":"AREA","ids":[501558]},"8-BOSS":{"c":8,"k":"BOSS","ids":[501559]},"9-1":{"c":9,"k":"AREA","ids":[501560]},"9-2":{"c":9,"k":"AREA","ids":[501561]},"9-3":{"c":9,"k":"AREA","ids":[501562]},"9-BOSS":{"c":9,"k":"BOSS","ids":[501563]},"10-1":{"c":10,"k":"AREA","ids":[501564]},"10-2":{"c":10,"k":"AREA","ids":[501565]},"10-BOSS":{"c":10,"k":"BOSS","ids":[501566]},"11-1":{"c":11,"k":"AREA","ids":[501511,501526,501567]},"11-2":{"c":11,"k":"AREA","ids":[501504,501568]},"11-3":{"c":11,"k":"AREA","ids":[501514,501569]},"11-BOSS":{"c":11,"k":"BOSS","ids":[501570]},"12-1":{"c":12,"k":"AREA","ids":[501571]},"12-2":{"c":12,"k":"AREA","ids":[501524,501572]},"12-3":{"c":12,"k":"AREA","ids":[501573]},"12-BOSS":{"c":12,"k":"BOSS","ids":[501574]},"13-BOSS":{"c":13,"k":"BOSS","ids":[501575]}};
// On archive reads, compare the exact instant to the playback clock but
// the whole final second to the edition boundary. A post-close result is
// only fenced when this very row was already dated inside the edition.
// Never redate a bare legacy flag from a date in some other edition.
function archivePendingMoment(t,stamp,opened,end,created){
 var at=recordedMapInstant(t);
 if(!at||at[0]<Clock.parse(opened)-540*60000||recordedMapTime(t,stamp,opened))return false;
 return at[0]<=Clock.parse(end)-540*60000||recordedMapTime(created,stamp,opened);
}
function display1015(profile,method,path,params,stamp){
 var defs=bell1015Catalog, own=function(o,k){return Object.prototype.hasOwnProperty.call(o,k);};
 if(path!=='/magica/api/page/EventSingleRaidTop'||!profile||!profile.contentClock||profile.contentClock.mode!=='historical'||profile.activityOverride&&profile.activityOverride.ordinarySelectionId==='none'||typeof stamp!=='string'||!/^2018\/02\/(?:1[5-9]|2[0-8]) (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(stamp)||stamp>'2018/02/28 14:59:59'||params.regularEventId!=null||params.eventId!=null&&String(params.eventId)!=='1015')return null;
 if(method!=='GET'&&method!=='POST')return {status:405,body:{resultCode:'error',errorCode:'historical_display_read_only'}};
 var state=profile.state,owner=state&&state.gameUser&&state.gameUser.userId;
 if(typeof owner!=='string'||!owner)return {status:409,body:{resultCode:'error',errorCode:'historical_display_no_owner'}};
 var phase=stamp<'2018/02/15 17:00:00'?0:stamp<'2018/02/21 16:00:00'?1:2,known={},bad=new Set(),pid=new Map(),sid=new Map(),part=false,raw=state.userEventSingleRaidPointList;
 function saveLine(p){var n=p.displayCharaName,t=p.displayCharaMessage;if(n==null&&t==null||n===''&&t==='')return null;return [typeof n==='string'?n.slice(0,160):'',typeof t==='string'?t.slice(0,4096):''];}
 // A statusless imported point is not itself a clear. Require the original point time
 // plus the same player's playable, dated 2018 section and an actually cleared battle.
 // A legacy master need not carry an owner. An explicit conflict, however,
 // cannot corroborate the wrapper's clear or supply the saved dialogue.
 function foreign1015(m){return m.userId!=null&&m.userId!==owner;}
 var clearEvidence=null,ownedSection={},ownedClear={};
 function statuslessClear1015(w,k){
  if(own(w,'status')||w.userId!==owner||!w.point||!Number.isSafeInteger(w.point.sectionId)||w.eventId!==1015||w.point.eventId!==1015)return false;
  var lower=defs[k].c<=6?'2018/02/15 17:00:00':'2018/02/21 16:00:00';
  if(!recordedMapTime(w.clearedAt,stamp,lower))return false;
  if(clearEvidence===null){
   var secs={},qs={},badSec={},positive={},possible={},claims={},indices={};clearEvidence=positive;
   if(!Array.isArray(state.userSectionList)||!Array.isArray(state.userQuestBattleList))return false;
   Object.keys(defs).forEach(function(a){defs[a].ids.forEach(function(s){possible[s]=true;});});
   state.userSectionList.forEach(function(v){
    if(!v||typeof v.userId==='string'&&v.userId&&v.userId!==owner)return;
    var n=v.sectionId,sm=v.section,inner=sm&&sm.sectionId;
    if(!possible[n]&&!possible[inner])return;
    if(!Number.isSafeInteger(n)||!sm||n!==inner||v.userId!==owner||v.eventId!=null&&v.eventId!==1015||sm.eventId!==1015||sm.questType!=='SINGLERAID'||v.canPlay!==true||secs[n]||typeof sm.openDate!=='string'||!/^2018\/02\/(?:1[5-9]|2[0-8]) (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(sm.openDate)||!recordedMapTime(sm.openDate,stamp,'2018/02/15 00:00:00')){if(possible[n])badSec[n]=true;if(possible[inner])badSec[inner]=true;return;}
    secs[n]=sm.openDate;
    if(!foreign1015(sm))ownedSection[n]=true;
   });
   function note(id,s){if(!Number.isSafeInteger(id)||!possible[s])return;var a=claims[id]||(claims[id]=[]);if(a.indexOf(s)<0)a.push(s);}
   state.userQuestBattleList.forEach(function(v){
    if(!v||typeof v.userId==='string'&&v.userId&&v.userId!==owner)return;
    var q=v.questBattle;if(!q||!possible[q.sectionId])return;note(v.questBattleId,q.sectionId);note(q.questBattleId,q.sectionId);
   });
   state.userQuestBattleList.forEach(function(v){
    if(!v||typeof v.userId==='string'&&v.userId&&v.userId!==owner)return;
    var id=v.questBattleId,q=v.questBattle,inner=q&&q.questBattleId,s=q&&q.sectionId,groups=(claims[id]||[]).concat(claims[inner]||[]);
    if(!groups.length)return;
    if(!q||v.userId!==owner||!Number.isSafeInteger(id)||id<=0||id!==inner||qs[id]||!Number.isSafeInteger(s)||!possible[s]||!Number.isSafeInteger(q.sectionIndex)||q.sectionIndex<1||q.sectionIndex>3||v.eventId!=null&&v.eventId!==1015||q.eventId!==1015||v.sectionId!=null&&v.sectionId!==s){
     groups.forEach(function(n){badSec[n]=true;});return;
    }
    qs[id]=true;var slot=s+':'+q.sectionIndex;if(indices[slot])badSec[s]=true;indices[slot]=true;
    if(v.cleared===true&&v.canPlay===true&&secs[s]){
     positive[s]=secs[s];
     if(ownedSection[s]&&!foreign1015(q))ownedClear[s]=true;
    }
   });
   Object.keys(badSec).forEach(function(n){delete positive[n];});
  }
  return !!clearEvidence[w.point.sectionId]&&recordedMapTime(w.clearedAt,stamp,clearEvidence[w.point.sectionId]);
 }

 if(raw!=null&&!Array.isArray(raw))part=true;
 (Array.isArray(raw)?raw:[]).forEach(function(w){
  if(!w||w.userId!==owner)return;var p=w.point;if(!p||w.eventId!==1015&&p.eventId!==1015)return;
  var boss=['BOSS','EXTRA_BOSS'].includes(p.pointType),k=String(p.areaNo)+'-'+(boss?'BOSS':String(p.areaSubNo));if(!own(defs,k)){part=true;return;}
  var status=own(w,'status')?w.status:statuslessClear1015(w,k)?'CLEAR':null;
  var exact=w.eventId===1015&&p.eventId===1015&&['NEW','CLEAR','HIDE','LOCK'].includes(status)&&(boss||['SMALL','LARGE'].includes(p.pointType))&&Number.isSafeInteger(w.pointId)&&w.pointId>0&&p.pointId===w.pointId&&Number.isSafeInteger(p.sectionId)&&defs[k].ids.includes(p.sectionId);
  if(!exact){bad.add(k);part=true;return;}if(known[k]||pid.has(w.pointId)||sid.has(p.sectionId)){bad.add(k);if(pid.has(w.pointId))bad.add(pid.get(w.pointId));if(sid.has(p.sectionId))bad.add(sid.get(p.sectionId));part=true;}
  pid.set(w.pointId,k);sid.set(p.sectionId,k);known[k]={key:k,script:p.sectionId,status:status,line:saveLine(p),completed:false};
  var floor=defs[k].c<=6?'2018/02/15 17:00:00':'2018/02/21 16:00:00';
  var node=known[k], end='2018/02/28 14:59:59';
  node.completed=recordedMapTime(w.completedAt,stamp,floor);
  // A dated explicit map snapshot is not proof of its future dialogue or next area.
  // Only use native timestamps inside this edition; leave legacy undated rows alone.
  if(own(w,'status')){
   var bornNow=recordedMapTime(w.createdAt,stamp,floor);
   // Keep the original exclusion window for lock/hide flags. Extending it
   // to fractional ticks can drop a blocker and infer an opening instead.
   var bornLater=!bornNow&&((status==='LOCK'||status==='HIDE')
     ?recordedMapTime(w.createdAt,end,floor):archivePendingMoment(w.createdAt,stamp,floor,end));
   var clearLater=status==='CLEAR'&&archivePendingMoment(w.clearedAt,stamp,floor,end,w.createdAt);
   if(bornLater||clearLater&&!bornNow&&!node.completed)node.notYetWitnessed=true;
   else if(clearLater)node.status='NEW';
  }
  // Do not drop LOCK/HIDE or bypass duplicate checks. As with a future
  // witness, a separately proven predecessor may open the area on its own.
  if(status!=='LOCK'&&status!=='HIDE'&&(foreign1015(p)||
     w.sectionId!=null&&w.sectionId!==p.sectionId||
     !own(w,'status')&&!ownedClear[p.sectionId]))node.notYetWitnessed=true;
 });
 // Validate all point/section claims before discarding a future witness. A separately
 // proven predecessor can still make this area available, but not supply its saved line.
 Object.keys(known).forEach(function(k){
  var row=known[k];if(row.notYetWitnessed){if(sid.get(row.script)===k)sid.delete(row.script);delete known[k];}
 });
 // Some 2018 areas share byte-identical oneShots. Never promote an AP to a
 // section or unlock: bind only an already visible area to authentic imported
 // section + battle masters of this edition (an actual saved point wins).
 var originalAreaAP={"1-4":8,"11-2":14,"2-1":9,"8-3":11,"3-2":10,"6-2":12,"11-1":14,"3-BOSS":10,"11-3":14,"4-4":11,"5-3":12,"5-BOSS":10,"12-2":15}, originalTiers={"1-4":3,"11-2":3,"2-1":1,"8-3":3,"3-2":3,"6-2":1,"11-1":1,"3-BOSS":1,"11-3":3,"4-4":3,"5-3":3,"5-BOSS":1,"12-2":3}, resolvedScripts=null;
 function resolveSavedScript(k){
  if(resolvedScripts===null){
   resolvedScripts={};var elig={},secs={},sectionClaim={},secAP={},amb={},byArea={},qIndex={},qClaims={},conflict={};
   var sr=state.userSectionList,br=state.userQuestBattleList;
   if(!Array.isArray(sr)||!Array.isArray(br))return 0;
   Object.keys(originalAreaAP).forEach(function(a){defs[a].ids.forEach(function(n){elig[n]=1;});});
   sr.forEach(function(w){if(!w||w.userId!==owner)return;
    if(elig[w.sectionId]&&Number.isSafeInteger(w.sectionId)){if(own(sectionClaim,w.sectionId))amb[w.sectionId]=1;sectionClaim[w.sectionId]=1;}
    if(!w.section)return;
    var p=w.section,n=p.sectionId;if(!elig[n]||!Number.isSafeInteger(n))return;
    if(w.sectionId!==n||p.eventId!==1015||w.eventId!=null&&w.eventId!==1015||p.questType!=='SINGLERAID'||secs[n]){amb[n]=1;return;}
    // Region-specific reruns can reuse a number. A dated native master is
    // necessary for AP matching; user progress dates are not a substitute.
    var t=p.openDate;if(typeof t!=='string'||!/^2018\/02\/(?:1[5-9]|2[0-8]) (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(t)||t>stamp||t>'2018/02/28 14:59:59'){amb[n]=1;return;}
    secs[n]=true;
    if(foreign1015(p))conflict[n]=true;
   });
   br.forEach(function(w){if(!w||w.userId!==owner||!w.questBattle)return;var q=w.questBattle,n=q.sectionId,id=q.questBattleId;
    // A contradictory section wrapper taints both claims, even if the nested section is not a candidate.
    if(w.sectionId!=null&&w.sectionId!==n){
     if(Number.isSafeInteger(w.sectionId)&&own(secs,w.sectionId))amb[w.sectionId]=1;
     if(Number.isSafeInteger(n)&&own(secs,n))amb[n]=1;
     return;
    }
    if(!secs[n]||!Number.isSafeInteger(n))return;
    if(q.eventId!==1015||w.eventId!=null&&w.eventId!==1015||w.sectionId!=null&&w.sectionId!==n||!Number.isSafeInteger(id)||id<=0||w.questBattleId!==id||!Number.isSafeInteger(q.ap)||q.ap<=0||!Number.isSafeInteger(q.sectionIndex)||q.sectionIndex<1||q.sectionIndex>3){amb[n]=1;return;}
    if(qIndex[id]||qClaims[n+':'+q.sectionIndex]){amb[n]=1;if(qIndex[id])amb[qIndex[id]]=1;return;}qIndex[id]=n;qClaims[n+':'+q.sectionIndex]=1;
    if(foreign1015(q))conflict[n]=true;
    if(own(secAP,n)&&secAP[n]!==q.ap){amb[n]=1;return;}secAP[n]=q.ap;
   });
   // A second same-owner wrapper naming the same battle, even under a
   // different section, is contradictory. Do not use that battle as a hint.
   var checkedId={};br.forEach(function(w){if(!w||w.userId!==owner)return;
    var q=w.questBattle,outer=w.questBattleId,inner=q&&q.questBattleId;
    if(Number.isSafeInteger(outer)&&own(qIndex,outer)){if(own(checkedId,outer)||inner!==outer)amb[qIndex[outer]]=1;checkedId[outer]=1;}
    if(inner!==outer&&Number.isSafeInteger(inner)&&own(qIndex,inner))amb[qIndex[inner]]=1;
   });
   Object.keys(originalAreaAP).forEach(function(a){
    var ids=defs[a].ids,ap=originalAreaAP[a];
    ids.forEach(function(n){if(amb[n]||secAP[n]!==ap)return;
     if(own(qClaims,n+':3')&&originalTiers[a]<3||own(qClaims,n+':2')&&originalTiers[a]<2)return;
     if(sid.has(n)&&sid.get(n)!==a||known[a]&&known[a].script!==n)return;
     if(byArea[a]!=null){byArea[a]=0;return;}byArea[a]=n;
    });
   });
   // Discard only the untrusted hint after checking for ambiguous claims.
   Object.keys(byArea).forEach(function(a){if(conflict[byArea[a]])byArea[a]=0;});
   resolvedScripts=byArea;
  }
  return resolvedScripts[k]||0;
 }


 var points=[];function avail(k){return phase>0&&(defs[k].c<=6||phase===2);}
 function ok(k){return own(known,k)&&!bad.has(k)&&known[k].status!=='LOCK'&&known[k].status!=='HIDE';}
 function done(k){return ok(k)&&(known[k].completed||known[k].status==='CLEAR');}
 var keys=Object.keys(defs),ordinary=keys.filter(function(k){return defs[k].k==='AREA';}).sort(function(a,b){var l=a.split('-').map(Number),r=b.split('-').map(Number);return l[0]-r[0]||l[1]-r[1];});
 keys.forEach(function(k){if(!avail(k)||bad.has(k)||own(known,k)&&!ok(k))return;if(ok(k)){var w=known[k];points.push({key:k,script:w.script,line:w.line,state:w.completed?'任务已达成':w.status==='CLEAR'?'已通关':'开放',origin:'save'});return;}
 if(part)return;var i=ordinary.indexOf(k),chapter=ordinary.filter(function(v){return defs[v].c===defs[k].c;});
 if(i===0||i>0&&done(ordinary[i-1])||i<0&&chapter.length&&chapter.every(function(v){return ok(v)&&known[v].completed;})){var hint=defs[k].ids.length>1?resolveSavedScript(k):0,entry={key:k,origin:i===0?'opening':'documented',state:'开放'};if(hint)entry.script=hint;points.push(entry);}
 });
 return {status:200,body:{resultCode:'success',currentTime:stamp,offlineBell1015:{schema:'bell1015-read/1',eventId:1015,phase:phase,partial:part,readOnly:true,points:points}}};
}

 var rebel1072Catalog={"507201":{"k":"AREA","a":1,"c":1,"late":false,"q":[5072011]},"507202":{"k":"AREA","a":2,"c":1,"late":false,"q":[5072021]},"507203":{"k":"AREA","a":3,"c":1,"late":false,"q":[5072031,5072032,5072033]},"507204":{"k":"AREA","a":4,"c":1,"late":false,"q":[5072041,5072042,5072043]},"507205":{"k":"AREA","a":5,"c":1,"late":false,"q":[5072051]},"507206":{"k":"BOSS","a":6,"c":1,"late":false,"q":[5072061]},"507207":{"k":"AREA","a":1,"c":2,"late":false,"q":[5072071]},"507208":{"k":"AREA","a":2,"c":2,"late":false,"q":[5072081,5072082,5072083]},"507209":{"k":"AREA","a":3,"c":2,"late":false,"q":[5072091]},"507210":{"k":"AREA","a":4,"c":2,"late":false,"q":[5072101,5072102,5072103]},"507211":{"k":"BOSS","a":5,"c":2,"late":false,"q":[5072111]},"507212":{"k":"AREA","a":1,"c":3,"late":false,"q":[5072121]},"507213":{"k":"AREA","a":2,"c":3,"late":false,"q":[5072131,5072132,5072133]},"507214":{"k":"AREA","a":3,"c":3,"late":false,"q":[5072141]},"507215":{"k":"AREA","a":4,"c":3,"late":false,"q":[5072151,5072152,5072153]},"507216":{"k":"AREA","a":5,"c":3,"late":false,"q":[5072161]},"507217":{"k":"BOSS","a":6,"c":3,"late":false,"q":[5072171]},"507218":{"k":"AREA","a":1,"c":4,"late":false,"q":[5072181]},"507219":{"k":"AREA","a":2,"c":4,"late":false,"q":[5072191,5072192,5072193]},"507220":{"k":"AREA","a":3,"c":4,"late":false,"q":[5072201,5072202,5072203]},"507221":{"k":"BOSS","a":4,"c":4,"late":false,"q":[5072211]},"507222":{"k":"AREA","a":1,"c":5,"late":false,"q":[5072221,5072222,5072223]},"507223":{"k":"AREA","a":2,"c":5,"late":false,"q":[5072231]},"507224":{"k":"AREA","a":3,"c":5,"late":false,"q":[5072241,5072242,5072243]},"507225":{"k":"BOSS","a":4,"c":5,"late":false,"q":[5072251]},"507251":{"k":"AREA","a":1,"c":6,"late":true,"q":[5072511]},"507252":{"k":"AREA","a":2,"c":6,"late":true,"q":[5072521,5072522,5072523]},"507253":{"k":"AREA","a":3,"c":6,"late":true,"q":[5072531]},"507254":{"k":"AREA","a":4,"c":6,"late":true,"q":[5072541,5072542,5072543]},"507255":{"k":"BOSS","a":5,"c":6,"late":true,"q":[5072551]},"507256":{"k":"AREA","a":1,"c":7,"late":true,"q":[5072561]},"507257":{"k":"AREA","a":2,"c":7,"late":true,"q":[5072571]},"507258":{"k":"AREA","a":3,"c":7,"late":true,"q":[5072581,5072582,5072583]},"507259":{"k":"BOSS","a":4,"c":7,"late":true,"q":[5072591]},"507260":{"k":"AREA","a":1,"c":8,"late":true,"q":[5072601,5072602,5072603]},"507261":{"k":"AREA","a":2,"c":8,"late":true,"q":[5072611]},"507262":{"k":"AREA","a":3,"c":8,"late":true,"q":[5072621,5072622,5072623]},"507263":{"k":"BOSS","a":4,"c":8,"late":true,"q":[5072631]},"507264":{"k":"AREA","a":1,"c":9,"late":true,"q":[5072641]},"507265":{"k":"AREA","a":2,"c":9,"late":true,"q":[5072651,5072652,5072653]},"507266":{"k":"AREA","a":3,"c":9,"late":true,"q":[5072661,5072662,5072663]},"507267":{"k":"BOSS","a":4,"c":9,"late":true,"q":[5072671]},"507268":{"k":"AREA","a":1,"c":10,"late":true,"q":[5072681]},"507269":{"k":"AREA","a":2,"c":10,"late":true,"q":[5072691,5072692,5072693]},"507270":{"k":"AREA","a":3,"c":10,"late":true,"q":[5072701,5072702,5072703]},"507271":{"k":"BOSS","a":4,"c":10,"late":true,"q":[5072711]},"507272":{"k":"BOSS","a":1,"c":11,"late":true,"q":[5072721]},"507273":{"k":"CHALLENGE","a":1,"c":0,"late":true,"q":[5072731,5072732,5072733]},"507274":{"k":"CHALLENGE","a":2,"c":0,"late":true,"q":[5072741,5072742,5072743]},"507275":{"k":"CHALLENGE","a":3,"c":0,"late":true,"q":[5072751]},"507276":{"k":"CHALLENGE","a":4,"c":0,"late":true,"q":[5072761,5072762,5072763]},"507277":{"k":"CHALLENGE","a":5,"c":0,"late":true,"q":[5072771]}};
function display1072(profile, method, path, params, stamp) {
    var _a, _b, _c;
    var event = 1072, db = rebel1072Catalog, keys = Object.keys(db).map(Number);
    if (path !== '/magica/api/page/EventSingleRaidTop' || !profile || ((_a = profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || typeof stamp !== 'string' || stamp < '2019/09/27 15:10:00' || stamp > '2019/10/09 14:59:59' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1072')
        return null;
    if (method !== 'GET' && method !== 'POST')
        return { status: 405, body: { resultCode: 'error', errorCode: 'historical_display_read_only' } };
    var st = profile.state, owner = (_c = st === null || st === void 0 ? void 0 : st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (typeof owner !== 'string' || !owner)
        return { status: 409, body: { resultCode: 'error', errorCode: 'historical_display_no_owner' } };
    var qs = {}, ss = {}, ps = {}, bad = new Set(), byq = {}, pointIds = new Map(), part = false, opening = stamp >= '2019/09/27 16:00:00';
    keys.forEach(function (k) { return db[k].q.forEach(function (id) { return byq[id] = k; }); });
    function read(key) { if (st[key] == null)
        return []; if (!Array.isArray(st[key])) {
        part = true;
        return [];
    } return st[key]; }
    function mismatch(s) { part = true; bad.add(s); }
    function foreign(v) { return v != null && v !== event; }
    function collect(key, field, nested, dst, sect) { read(key).forEach(function (v) { if (!v || typeof v.userId==='string' && v.userId.length>0 && v.userId!==owner)
        return; var id = v[field], sid = sect ? id : byq[id], n = v[nested]; if (!db[sid])
        return; if (!Number.isSafeInteger(id) || v.userId !== owner || foreign(v.eventId) || n && (foreign(n.eventId) || n[field] != null && n[field] !== id || n.sectionId != null && n.sectionId !== sid || sect && n.questType != null && n.questType !== 'SINGLERAID') || dst[id]) {
        mismatch(sid);
        return;
    } dst[id] = v; }); }
    collect('userSectionList', 'sectionId', 'section', ss, true);
    collect('userQuestBattleList', 'questBattleId', 'questBattle', qs, false);
    read('userEventSingleRaidPointList').forEach(function (w) {
        var p = w && w.point, s = p && p.sectionId, r = db[s];
        if (!r || typeof w.userId==='string' && w.userId.length>0 && w.userId!==owner)
            return;
        var id = w.pointId, hasXY=p.pointX!=null||p.pointY!=null,
        wrongXY=hasXY&&(!Number.isSafeInteger(p.pointX)||!Number.isSafeInteger(p.pointY)||p.pointX<0||p.pointY<0||r.xy&&(p.pointX!==r.xy[0]||p.pointY!==r.xy[1])),
        collides=r.pid!=null?id!==r.pid:keys.some(function(k){return db[k].pid===id;});
        if (!Number.isSafeInteger(s) || w.userId !== owner || foreign(w.eventId) || foreign(p.eventId) || !Number.isSafeInteger(id) || id <= 0 || p.pointId != null && p.pointId !== id || ps[s] || !['CLEAR','NEW','HIDE','LOCK'].includes(w.status) || wrongXY || collides || p.pointType != null && (r.k==='AREA'?!['LARGE','SMALL'].includes(p.pointType):r.k==='BOSS'?!['BOSS','EXTRA_BOSS'].includes(p.pointType):p.pointType!=='CHALLENGE') || r.c && p.areaNo != null && String(p.areaNo) !== String(r.c) || p.areaSubNo != null && String(p.areaSubNo) !== String(r.a)) {
            mismatch(s);
            return;
        }
        if (pointIds.has(id)) {
            mismatch(s);
            mismatch(pointIds.get(id));
            return;
        }
        pointIds.set(id, s);
        ps[s] = w;
    });
    function hidden(s){return ps[s]&&(ps[s].status==='HIDE'||ps[s].status==='LOCK');}
    function pointDate(t,k) {return recordedMapTime(t,stamp,db[k].late?'2019/10/04 16:00:00':'2019/09/27 16:00:00');}
    var fp=profile.offlineCross1072FirstArea,fc=fp&&fp.owner===owner&&Number.isSafeInteger(fp.count)&&fp.count>=0&&fp.count<=2?fp.count:0;
    function objective(s) { var _a; return s===507201&&fc===2&&!hidden(s)&&!bad.has(s)||!hidden(s) && !bad.has(s) && pointDate((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.completedAt,s); }
    function cleared(s) { var _a, _b, _c; return !hidden(s) && !bad.has(s) && !!(((_a = ps[s]) === null || _a === void 0 ? void 0 : _a.status) === 'CLEAR' || pointDate((_b = ps[s]) === null || _b === void 0 ? void 0 : _b.clearedAt,s) || ((_c = ss[s]) === null || _c === void 0 ? void 0 : _c.cleared) === true || db[s].q.some(function (i) { var _a; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.cleared) === true; })); }
    function passed(s) { return cleared(s) || objective(s); }
    function observed(s) { var _a; return !!(ps[s] || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === true && db[s].q.some(function (i) { var _a, _b; return ((_a = qs[i]) === null || _a === void 0 ? void 0 : _a.canPlay) === true || ((_b = qs[i]) === null || _b === void 0 ? void 0 : _b.cleared) === true; })); }
    // An isolated tier may support a successor without making its own point
    // observed. Remember a real pre-projection choice, not just any quest row.
    var second=stamp>='2019/10/04 16:00:00',hiddenOwnedMenu=false,hadMapPoints=Object.keys(ps).length>0;
    var hadOther=!part&&opening&&Object.keys(qs).length>0&&keys.some(function(s){
        return s!==507201&&(!db[s].late||second)&&!hidden(s)&&!(ss[s]&&ss[s].canPlay===false)&&(observed(s)||canInfer(s));
    });
    if(!part)keys.forEach(function(s){
        var section=ss[s],m=section&&section.section,r=db[s],w=ps[s],alone=!w&&!section;
        if(hidden(s)||s===507201&&!alone||alone&&!r.q.some(function(id){return !!qs[id];}))return;
        if(section&&(section.canPlay!==true||!m||m.sectionId!==s||m.eventId!==1072||m.questType!=='SINGLERAID'))return;
        var start=r.late?'2019/10/04 16:00:00':'2019/09/27 16:00:00',end='2019/10/09 14:59:59';
        function at(t,created){return menuWindowInstant(t,start,end,created);}
        function ordered(a,b){return a&&b&&(a[0]<b[0]||a[0]===b[0]&&a[1]<=b[1]);}
        if(w){
            var made=at(w.createdAt),won=at(w.clearedAt,w.createdAt),met=at(w.completedAt,w.createdAt);
            if(w.eventId!==event||w.point.eventId!==event||w.point.pointId!==w.pointId||!made||
               (w.status==='CLEAR'||w.clearedAt!=null)&&!ordered(made,won)||
               w.completedAt!=null&&!ordered(made,met))return;
        }
        var born=section&&at(section.createdAt),done=section&&at(section.clearedAt,section.createdAt);
        if(section&&(!born||section.cleared===true&&!ordered(born,done)||section.cleared!==true&&section.clearedAt!=null))return;
        function orderedTier(b,id,index){
            var q=b.questBattle,when=at(b.createdAt),first=at(b.firstClearedAt,b.createdAt),last=at(b.lastClearedAt,b.createdAt);
            if(!q||q.eventId!==1072||q.sectionId!==s||q.questBattleId!==id||q.sectionIndex!==index+1||
               b.sectionId!=null&&b.sectionId!==s||!when||section&&!ordered(born,when)||typeof b.canPlay!=='boolean')return false;
            if(b.cleared===true){
                if(!ordered(when,first)||b.lastClearedAt!=null&&!ordered(first,last)||
                    b.clearCount!=null&&(!Number.isSafeInteger(b.clearCount)||b.clearCount<1||
                    b.clearCount===1&&last&&!ordered(last,first)))return false;
            }else if(b.cleared!==false||b.firstClearedAt!=null||b.lastClearedAt!=null||b.clearCount!=null&&b.clearCount!==0)return false;
            return true;
        }
        var groups={},valid=r.q.every(function(id,index){
            var b=qs[id];if(!b)return true;
            // With no parent, leave undated siblings alone. They cannot date
            // someone else's tier, and must not lose their own progress.
            if(!orderedTier(b,id,index))return alone;
            groups[id]=b;return true;
        });
        var candidates=Object.keys(groups);
        if(!valid||!w&&!candidates.length)return;
        var ownedBefore=observed(s),copy={};if(section)copy[s]=section;
        if(w){
            if(!pointDate(w.createdAt,s))delete ps[s];
            else{
                var futureWin=won&&!pointDate(w.clearedAt,s),futureGoal=met&&!pointDate(w.completedAt,s);
                if(futureWin||futureGoal){
                    var view={};Object.keys(w).forEach(function(k){view[k]=w[k];});
                    if(futureWin)view.status='NEW';
                    if(futureGoal||futureWin&&!met)delete view.missionCount;
                    ps[s]=view;
                }
            }
        }
        rebelMenuAsOf({},copy,groups,db,byq,stamp,start,end,null);
        if(copy[s])ss[s]=copy[s];else delete ss[s];
        candidates.forEach(function(id){if(groups[id])qs[id]=groups[id];else delete qs[id];});
        if(ownedBefore&&!observed(s)&&opening&&(!r.late||second))hiddenOwnedMenu=true;
    });
    if(!part&&!hidden(507201)){
        var heldFirst=observed(507201);
        raidStartAsOf(ps,ss,qs,db,507201,event,owner,stamp,'2019/09/27 16:00:00','2019/10/09 14:59:59');
        if(heldFirst&&!observed(507201))hiddenOwnedMenu=true;
    }
    function canInfer(s){
        var r=db[s];if(s===507201)return true;
        if(s===507210)return cleared(507209)&&objective(507206);
        if(s===507272)return passed(507270);
        if(r.k==='CHALLENGE')return s===507273&&objective(507272);
        if(r.k==='BOSS'){var ordinary=keys.filter(function(i){return db[i].k==='AREA'&&db[i].c===r.c;});return ordinary.length>0&&ordinary.every(objective);}
        var prev=keys.filter(function(i){var p=db[i];return p.k==='AREA'&&(r.a>1?p.c===r.c&&p.a===r.a-1:p.c===r.c-1);});return prev.length>0&&passed(prev[prev.length-1]);
    }
    var points = [];
    if (opening)
        keys.forEach(function (s) {
            var _a;
            var r = db[s], w = ps[s];
            if (r.late&&!second || hidden(s) || bad.has(s) || ((_a = ss[s]) === null || _a === void 0 ? void 0 : _a.canPlay) === false || !(observed(s) || !part && canInfer(s)))
                return;
            var out = { s: s, from: observed(s) ? 'saved' : s === 507201 ? 'opening' : 'documented-gate', state: objective(s) ? '任务已达成' : cleared(s) ? '已通关' : '开放', q: [] };
            if (w) {
                out.pointId = w.pointId;var mt=w.point.missionType,max=w.point.missionRequiredCount;if(['ENEMY_COUNT','TOTAL_DAMAGE','MAGIA_COUNT'].includes(mt)&&Number.isSafeInteger(max)&&max>0)out.objective=[mt,max];if(!r.xy&&Number.isSafeInteger(w.point.pointX)&&Number.isSafeInteger(w.point.pointY))out.xy=[w.point.pointX,w.point.pointY];
                if (Number.isSafeInteger(w.missionCount) && w.missionCount >= 0)
                    out.count = w.missionCount;
                var nm = w.point.displayCharaName, txt = w.point.displayCharaMessage;
                if (typeof nm === 'string' && nm.trim() || typeof txt === 'string' && txt.trim())
                    out.savedLine = [typeof nm === 'string' ? nm.slice(0, 256) : '', typeof txt === 'string' ? txt.slice(0, 8192) : ''];
            }
            else if (out.from === 'opening' && !hadMapPoints && !part)
                out.count = 0;
            r.q.forEach(function (id) { var b = qs[id]; if (!b)
                return; out.q.push({ id: id, cleared: b.cleared === true, missions: [1, 2, 3].map(function (i) { return b['missionStatus' + i] === 'CLEARED' ? true : b['missionStatus' + i] === 'NON_CLEAR' ? false : null; }) }); });
            if(s===507201){if(!out.objective)out.objective=['ENEMY_COUNT',2];if(fc)out.count=Math.max(out.count||0,fc);}
            points.push(out);
        });
    var reply={ status: 200, body: { resultCode: 'success', currentTime: stamp, offlineCross1072: { schema: 'cross-1072/1', eventId: event, phase: second ? 2 : opening ? 1 : 0, readOnly: true, partial: part, points: points } } };
    if(hiddenOwnedMenu||hadOther&&points.length===1&&points[0].from==='opening')reply.body.offlineCross1072.hasRetainedArchive=true;
    return reply;
}

 var cross1072First={"master":{"questBattleId":5072011,"sectionId":507201,"eventId":1072,"sectionIndex":1,"questBattleType":"NORMAL","bossFlag":false,"npcHelpId":"144","npcHelpNameHidden":true,"npcHelpNameQuestHidden":true,"npcHelpDisplayHidden":true,"placeId":"47103","consumeType":"NORMAL","ap":5,"difficulty":10,"limitTurn":99,"exp":40,"cardExp":15,"baseBondsPt":25,"riche":250,"parameter":"0","firstClearRewardCodes":"ITEM_EVENT_SINGLERAID_1072_EXCHANGE_1_5","mission1":"HP_50","missionMaster1":{"description":"通关时全队总剩余 HP ≥ 50%"},"mission2":"ACTION_3","missionMaster2":{"description":"在 3 回合内通关"},"mission3":"NOT_CONTINUE","missionMaster3":{"description":"不续关通关"},"missionRewardCode":"ITEM_PRESENTED_MONEY_1","waveEnemyAttributeIdList":["FIRE"],"parameterMap":{},"addDropNum":1,"addDropItemId":"EVENT_SINGLERAID_1072_EXCHANGE_1","addDropLotArr":"900,100,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0","addDropLotMap":[900,100,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],"automationPossibleAtFirst":true},"section":{"sectionId":507201,"questType":"SINGLERAID","eventId":1072,"genericIndex":1,"imagePath":"47103","openDate":"2019/09/27 15:10:00"},"native":{"battleType":"NO_CONTINUE","waveList":[{"field":47103,"effect":0,"enemyList":[{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":2000,"maxMp":1000,"pos":3,"speed":0,"mpStart":0,"defence":0,"enemyKindType":"WITCH","bossType":1,"attack":1500,"magnification":100,"genericValue":"SANDBOX","discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":2000,"miniCharId":710300,"miniMagiaId":710300,"blast":0,"name":"砂場の魔女の手下","miniDoppelId":710300,"level":1,"align":"FIRE","memoriaList":[],"cardId":71030,"action":1,"charId":7103},{"enemySizeType":"SMALL","mpup":0,"ai":0,"charge":0,"hpStart":2000,"maxMp":1000,"pos":4,"speed":0,"mpStart":0,"defence":0,"enemyKindType":"WITCH","bossType":0,"attack":1500,"magnification":100,"genericValue":"SANDBOX","discType1":"RANGE_H","discType2":"RANGE_V","discType3":"MPUP","leader":false,"rateGainMpAtk":1000,"rateGainMpDef":1000,"hp":2000,"miniCharId":710300,"miniMagiaId":710300,"blast":0,"name":"砂場の魔女の手下","miniDoppelId":710300,"level":1,"align":"FIRE","memoriaList":[],"cardId":71030,"action":1,"charId":7103}],"boss":true}],"scenario":{"title":"０：２８","bgm":"bgm01_battle07","questType":"SINGLERAID","difficulty":10,"cost":5,"limitTurn":99,"titleExtend":"第1章 エリア1","bgmBoss":"bgm01_battle07"}},"bonuses":{"120900":{"eventId":1072,"pieceId":1209,"itemId":"EVENT_SINGLERAID_1072_EXCHANGE_1","artId":1072001,"effectValue":3000,"quantity":3},"120901":{"eventId":1072,"pieceId":1209,"itemId":"EVENT_SINGLERAID_1072_EXCHANGE_1","artId":1072002,"effectValue":7000,"quantity":7},"121000":{"eventId":1072,"pieceId":1210,"itemId":"EVENT_SINGLERAID_1072_EXCHANGE_1","artId":1072003,"effectValue":1000,"quantity":1},"121001":{"eventId":1072,"pieceId":1210,"itemId":"EVENT_SINGLERAID_1072_EXCHANGE_1","artId":1072004,"effectValue":3000,"quantity":3}},"pieces":{"1209":{"pieceSkill":{"id":120900,"eventId":1072,"eventArtId1":1072001,"eventArt1":{"artId":1072001,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":3000,"genericValue":"EVENT_SINGLERAID_1072_EXCHANGE_1"}},"pieceSkill2":{"id":120901,"eventId":1072,"eventArtId1":1072002,"eventArt1":{"artId":1072002,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":7000,"genericValue":"EVENT_SINGLERAID_1072_EXCHANGE_1"}}},"1210":{"pieceSkill":{"id":121000,"eventId":1072,"eventArtId1":1072003,"eventArt1":{"artId":1072003,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":1000,"genericValue":"EVENT_SINGLERAID_1072_EXCHANGE_1"}},"pieceSkill2":{"id":121001,"eventId":1072,"eventArtId1":1072004,"eventArt1":{"artId":1072004,"verbCode":"OTHER","effectCode":"DROPADD","effectValue":3000,"genericValue":"EVENT_SINGLERAID_1072_EXCHANGE_1"}}}}};
 function cross1072Form(){var q=cross1072First.master,f={};['questBattleId','sectionId','sectionIndex','eventId','questBattleType','npcHelpId','npcHelpNameHidden','npcHelpNameQuestHidden','npcHelpDisplayHidden','ap','difficulty','limitTurn','waveEnemyAttributeIdList'].forEach(function(k){f[k]=q[k];});return f;}
 function cross1072Slice(c){
  var x=cross1072First,q=x.master,id=q.questBattleId;
  function shallow(o){var y={};Object.keys(o).forEach(function(k){y[k]=o[k];});return y;}
  var slice=shallow(c),b=shallow(c.battle),tables=shallow(c.tables);slice.tables=tables;slice.battle=b;tables.questBattle=shallow(tables.questBattle);tables.section=shallow(tables.section);b.quests=shallow(b.quests);
  tables.questBattle[id]=q;tables.section[q.sectionId]=x.section;
  var d={normalParty:true,maxPlayers:4,formationSheetIds:Object.keys(tables.formationSheet).map(Number),localSupportIds:Object.keys(b.localHelpers||{}),native:x.native,nativeStoryIds:[],prerequisites:[],tutorialIds:['TU997','TU999'],costRule:{policy:'normal-base-ap-v1',questBattleId:id,basis:'quest',baseCost:q.ap}};
  b.quests[id]=shallow(d);b.quests[id].repeat=d;
  slice.cross1072First=x;return slice;
 }
 function cross1072Context(p,c,params,wall){
  var x=cross1072First,q=x.master,st=p.state,uid=st.gameUser.userId,id=q.questBattleId;
  if(params.questBattleId!==id||!Number.isSafeInteger(params.deckType)||params.deckType<11||params.deckType>15||params.npcHelpId!==undefined||!params.helperUserId)throw Error('cross1072_normal_party_required');
  var state=Object.create(st),slice=cross1072Slice(c),prev=p.offlineCross1072FirstArea,w=(st.userEventSingleRaidPointList||[]).filter(function(x){return x&&x.point&&x.point.sectionId===507201;});
  if(prev&&(prev.owner!==uid||!Number.isSafeInteger(prev.count)||prev.count<0||prev.count>2)||w.length>1||w.length&&(w[0].userId!==uid||w[0].point.missionType!=null&&w[0].point.missionType!=='ENEMY_COUNT'||w[0].point.missionRequiredCount!=null&&w[0].point.missionRequiredCount!==2||w[0].missionCount!=null&&(!Number.isSafeInteger(w[0].missionCount)||w[0].missionCount<0)||w[0].missionCount==null&&!prev&&!w[0].completedAt))throw Error('cross1072_original_progress_unknown');
  [['userSectionList','sectionId',q.sectionId],['userQuestBattleList','questBattleId',id]].forEach(function(spec){var arr=state[spec[0]],rows=arr.filter(function(v){return v[spec[1]]===spec[2];});if(rows.length>1||rows.length&&(rows[0].userId!==uid||rows[0].canPlay!==true))throw Error('cross1072_foreign_progress');if(!rows.length){var row={userId:uid,canPlay:true,cleared:false};row[spec[1]]=spec[2];if(spec[2]===id)row.missionStatus1=row.missionStatus2=row.missionStatus3='NON_CLEAR';state[spec[0]]=arr.concat([row]);}});
  var tm=Clock.format(Clock.time(p,wall));return {catalog:slice,state:state,stamp:tm};
 }
 function cross1072Party(p,c,params,wall){var x=cross1072Context(p,c,params,wall);return Battle.build(x.state,x.catalog,params,'cross1072-first-formation',x.stamp,wall,x.stamp);}
 const cross1023Catalog={"1-1":{"k":"AREA","c":1,"a":1,"late":false,"clock":"0:28","asset":502301,"known":{"sectionId":502301,"pointId":11,"questBattleId":5023011,"i":1,"type":"LARGE","target":2,"mission":"ENEMY_COUNT","xy":[528,1140],"bg":"47103","rank":1,"ap":5,"limit":3,"difficulty":10,"missions":["HP_50","ACTION_3","NOT_CONTINUE"]}},"1-2":{"k":"AREA","c":1,"a":2,"late":false,"clock":"13:26","asset":502302,"known":{"sectionId":502302,"pointId":12,"questBattleId":5023021,"i":2,"type":"BOSS","target":10000,"mission":"TOTAL_DAMAGE","xy":[746,1100],"bg":"14021","rank":1,"ap":6,"limit":99,"difficulty":20,"missions":["HP_20","ACTION_4","NOT_CONTINUE"]}},"1-3":{"k":"AREA","c":1,"a":3,"late":false,"clock":"0:35","asset":502303},"1-4":{"k":"AREA","c":1,"a":4,"late":false,"clock":"13:25","asset":502304},"1-5":{"k":"AREA","c":1,"a":5,"late":false,"clock":"1:28","asset":502305},"1-BOSS":{"k":"BOSS","c":1,"a":0,"late":false,"clock":"--:--","asset":502306},"2-1":{"k":"AREA","c":2,"a":1,"late":false,"clock":"14:22","asset":502307},"2-2":{"k":"AREA","c":2,"a":2,"late":false,"clock":"几天前","asset":502308},"2-3":{"k":"AREA","c":2,"a":3,"late":false,"clock":"几天前~13:36","asset":502309},"2-4":{"k":"AREA","c":2,"a":4,"late":false,"clock":"14:35","asset":502310},"2-BOSS":{"k":"BOSS","c":2,"a":0,"late":false,"clock":"--:--","asset":502311},"3-1":{"k":"AREA","c":3,"a":1,"late":false,"clock":"14:48","asset":502312},"3-2":{"k":"AREA","c":3,"a":2,"late":false,"clock":"13:43","asset":502313},"3-3":{"k":"AREA","c":3,"a":3,"late":false,"clock":"14:02","asset":502314},"3-4":{"k":"AREA","c":3,"a":4,"late":false,"clock":"14:16","asset":502315},"3-5":{"k":"AREA","c":3,"a":5,"late":false,"clock":"14:55","asset":502316},"3-BOSS":{"k":"BOSS","c":3,"a":0,"late":false,"clock":"--:--","asset":502317},"4-1":{"k":"AREA","c":4,"a":1,"late":false,"clock":"15:27","asset":502318},"4-2":{"k":"AREA","c":4,"a":2,"late":false,"clock":"15:04","asset":502319},"4-3":{"k":"AREA","c":4,"a":3,"late":false,"clock":"15:39","asset":502320},"4-BOSS":{"k":"BOSS","c":4,"a":0,"late":false,"clock":"--:--","asset":502321},"5-1":{"k":"AREA","c":5,"a":1,"late":false,"clock":"15:46","asset":502322},"5-2":{"k":"AREA","c":5,"a":2,"late":false,"clock":"15:15","asset":502323},"5-3":{"k":"AREA","c":5,"a":3,"late":false,"clock":"15:51","asset":502324},"5-BOSS":{"k":"BOSS","c":5,"a":0,"late":false,"clock":"--:--","asset":502325},"6-1":{"k":"AREA","c":6,"a":1,"late":true,"clock":"16:12","asset":502351},"6-2":{"k":"AREA","c":6,"a":2,"late":true,"clock":"15:43","asset":502352},"6-3":{"k":"AREA","c":6,"a":3,"late":true,"clock":"15:26","asset":502353},"6-4":{"k":"AREA","c":6,"a":4,"late":true,"clock":"17:13","asset":502354},"6-BOSS":{"k":"BOSS","c":6,"a":0,"late":true,"clock":"--:--","asset":502355},"7-1":{"k":"AREA","c":7,"a":1,"late":true,"clock":"15:55","asset":502356},"7-2":{"k":"AREA","c":7,"a":2,"late":true,"clock":"17:52","asset":502357},"7-3":{"k":"AREA","c":7,"a":3,"late":true,"clock":"16:06","asset":502358},"7-BOSS":{"k":"BOSS","c":7,"a":0,"late":true,"clock":"--:--","asset":502359},"8-1":{"k":"AREA","c":8,"a":1,"late":true,"clock":"17:58","asset":502360},"8-2":{"k":"AREA","c":8,"a":2,"late":true,"clock":"16:28","asset":502361},"8-3":{"k":"AREA","c":8,"a":3,"late":true,"clock":"18:29","asset":502362},"8-BOSS":{"k":"BOSS","c":8,"a":0,"late":true,"clock":"--:--","asset":502363},"9-1":{"k":"AREA","c":9,"a":1,"late":true,"clock":"17:08","asset":502364},"9-2":{"k":"AREA","c":9,"a":2,"late":true,"clock":"18:10","asset":502365},"9-3":{"k":"AREA","c":9,"a":3,"late":true,"clock":"18:38","asset":502366},"9-BOSS":{"k":"BOSS","c":9,"a":0,"late":true,"clock":"--:--","asset":502367},"10-1":{"k":"AREA","c":10,"a":1,"late":true,"clock":"19:30","asset":502368},"10-2":{"k":"AREA","c":10,"a":2,"late":true,"clock":"19:13","asset":502369},"10-3":{"k":"AREA","c":10,"a":3,"late":true,"clock":"18:44","asset":502370},"10-BOSS":{"k":"BOSS","c":10,"a":0,"late":true,"clock":"--:--","asset":502371},"11-BOSS":{"k":"BOSS","c":11,"a":0,"late":true,"clock":"18:52/19:53 →","asset":502372},"12-1":{"k":"CHALLENGE","c":12,"a":1,"late":true,"clock":"--:--","asset":502373},"12-2":{"k":"CHALLENGE","c":12,"a":2,"late":true,"clock":"--:--","asset":502374},"12-3":{"k":"CHALLENGE","c":12,"a":3,"late":true,"clock":"--:--","asset":502375},"12-4":{"k":"CHALLENGE","c":12,"a":4,"late":true,"clock":"--:--","asset":502376},"12-5":{"k":"CHALLENGE","c":12,"a":5,"late":true,"clock":"--:--","asset":502377}};
function displayCross1023(profile, method, path, params, stamp) {
    var _a, _b, _c, _d, _e, _f, _g;
    if (path !== '/magica/api/page/EventSingleRaidTop' || !profile || ((_a = profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1023' || typeof stamp !== 'string' || stamp < '2018/05/01 00:00:00' || stamp > '2018/05/14 14:59:59')
        return null;
    if (method !== 'POST' && method !== 'GET')
        return { status: 405, body: { resultCode: 'error' } };
    var st = profile.state || {}, owner = (_c = st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (!owner)
        return { status: 409, body: { resultCode: 'error' } };
    var db = cross1023Catalog, keys = Object.keys(db), out = Object.create(null), bad = new Set(), pts = new Map(), sids = new Map(), ss = new Map(), qq = new Map(), phase = stamp < '2018/05/01 16:00:00' ? 0 : stamp < '2018/05/07 16:00:00' ? 1 : 2;
    var partial = false;
    var list = function (k) { if (st[k] == null)
        return []; if (Array.isArray(st[k]))
        return st[k]; partial = true; return []; }, mark = function (k) { partial = true; if (k)
        bad.add(k); }, positive = function (n) { return Number.isSafeInteger(n) && n > 0; };
    var assetLookup = new Map(keys.map(function (k) { return [db[k].asset, k]; }));
    var own = function (w) { return w.userId === owner && (w.eventId == null || w.eventId === 1023); };
    function pointDate(t,k) {return recordedMapTime(t,stamp,db[k].late?'2018/05/07 16:00:00':'2018/05/01 16:00:00');}
    for (var _i = 0, _h = list('userSectionList'); _i < _h.length; _i++) {
        var w = _h[_i];
        if (!w || typeof w.userId==='string' && w.userId.length>0 && w.userId!==owner)
            continue;
        var id = w.sectionId, l = assetLookup.get(id);
        if (!l)
            continue;
        var s = w.section;
        if (!own(w) || w.sectionId !== id || s && (s.eventId !== 1023 || s.sectionId !== id || s.questType !== 'SINGLERAID') || ss.has(id)) {
            mark(l);
            continue;
        }
        ss.set(id, w);
    }
    var _loop_1 = function (w) {
        if (!w || typeof w.userId==='string' && w.userId.length>0 && w.userId!==owner)
            return "continue";
        var b = w.questBattle, known = keys.find(function (k) { var _a; return ((_a = db[k].known) === null || _a === void 0 ? void 0 : _a.questBattleId) === w.questBattleId; });
        if (!known && (!b || b.eventId !== 1023))
            return "continue";
        var l = known || assetLookup.get(b.sectionId);
        if (!l)
            return "continue";
        if (!own(w) || !positive(w.questBattleId) || b && (b.eventId !== 1023 || b.questBattleId !== w.questBattleId || b.sectionId !== db[l].asset) || qq.has(w.questBattleId)) {
            mark(l);
            return "continue";
        }
        qq.set(w.questBattleId, w);
    };
    for (var _j = 0, _k = list('userQuestBattleList'); _j < _k.length; _j++) {
        var w = _k[_j];
        _loop_1(w);
    }
    var nrm = function (v) { return String(v !== null && v !== void 0 ? v : '').normalize('NFKC').replace(/[\s＠@]/g, '').replace(/[～〜]/g, '~').replace('几天前', '数日前').replace(/[→⇒]/g, ''); };
    for (var _l = 0, _m = list('userEventSingleRaidPointList'); _l < _m.length; _l++) {
        var w = _m[_l];
        var p = w === null || w === void 0 ? void 0 : w.point;
        if (!p || typeof w.userId==='string' && w.userId.length>0 && w.userId!==owner)
            continue;
        var l = assetLookup.get(p.sectionId);
        if (!l)
            continue;
        var r = db[l], ch = +p.areaNo, a = +p.areaSubNo, type = p.pointType, known = r.known;
        var ctx = r.k === 'BOSS' ? ch === r.c && ['BOSS', 'EXTRA_BOSS'].includes(type) : r.k === 'CHALLENGE' ? (ch === 12 || ch === 0) && a === r.a && ['SMALL', 'LARGE', 'CHALLENGE'].includes(type) : ch === r.c && a === r.a && (['LARGE', 'SMALL'].includes(type) || known && known.type === type);
        if (!ctx || !own(w) || p.eventId !== 1023 || !positive(w.pointId) || p.pointId !== w.pointId || known && (known.pointId !== w.pointId || known.sectionId !== p.sectionId) || !['CLEAR', 'NEW', 'HIDE', 'LOCK'].includes(w.status) || p.title && nrm(p.title) !== nrm(r.clock) || pts.has(w.pointId) || sids.has(p.sectionId)) {
            if (pts.has(w.pointId))
                mark(pts.get(w.pointId));
            mark(l);
            continue;
        }
        pts.set(w.pointId, l);
        sids.set(p.sectionId, w);
    }
    // Only use native, edition-bound local calendar fields; do not date unknown progress by inference.
    function archiveDate(v,k) {
        return typeof v==='string' && /^[0-9]{4}[/][0-9]{2}[/][0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(v) &&
          recordedMapTime(v,'2018/05/14 14:59:59',db[k].late?'2018/05/07 16:00:00':'2018/05/01 16:00:00');
    }
    function pointClock(v,k) {
        if(!v || !archiveDate(v.createdAt,k)) return false;
        if(v.clearedAt!=null && (!archiveDate(v.clearedAt,k) || v.clearedAt<v.createdAt)) return false;
        if(v.completedAt!=null && (!archiveDate(v.completedAt,k) || v.completedAt<v.createdAt)) return false;
        return true;
    }
    function nativeSectionClock(v,id,k) {
        return v && v.section && v.section.eventId===1023 && v.section.sectionId===id &&
          v.section.questType==='SINGLERAID' && pointClock(v,k);
    }
    function questClock(v,id,k) {
        var m=v.questBattle;
        if(!m || m.eventId!==1023 || m.sectionId!==id || m.questBattleId!==v.questBattleId || !archiveDate(v.createdAt,k)) return false;
        if(v.cleared===true || v.firstClearedAt!=null || v.lastClearedAt!=null) {
          // The first win dates the clear even in exports missing the repeat timestamp or count.
          // Missing fields add no wins. Explicit contradictions retain the existing fallback.
          var first=v.firstClearedAt,last=v.lastClearedAt,n=v.clearCount;
          return v.cleared===true && archiveDate(first,k) && v.createdAt<=first &&
           (last==null || archiveDate(last,k) && first<=last) &&
           (n==null || Number.isSafeInteger(n) && n>=1 && (n!==1 || last==null || last===first));
        }
        return v.cleared===false && v.clearCount===0;
    }
    var _loop_2 = function (l) {
        var r = db[l], id = r.asset, s = ss.get(id), w = sids.get(id), known = r.known;
        var q = Array.from(qq.values()).filter(function (o) { var _a; return ((_a = o.questBattle) === null || _a === void 0 ? void 0 : _a.sectionId) === id || known && o.questBattleId === known.questBattleId; });
        // Owner/ID/duplicate conflicts remain unconditional. A denial that did not yet
        // exist cannot override earlier evidence from another source. Never date a
        // contradictory LOCK/HIDE or closed section backwards from its snapshot.
        if (bad.has(l) ||
            w && (w.status==='LOCK'||w.status==='HIDE') &&
              !(pointClock(w,l) && w.createdAt>stamp && w.clearedAt==null && w.completedAt==null &&
                (w.missionCount==null || w.missionCount===0)) ||
            s && s.canPlay===false &&
              !(nativeSectionClock(s,id,l) && s.createdAt>stamp && s.cleared!==true && s.clearedAt==null)) {
            bad.add(l); return "continue";
        }
        if (w && pointClock(w,l)) {
            if(w.createdAt>stamp) w=null;
            else {
                var beforeClear=w.clearedAt!=null && w.clearedAt>stamp;
                var beforeDone=w.completedAt!=null && w.completedAt>stamp;
                if(beforeClear || beforeDone) {
                    w=Object.assign({},w);
                    if(beforeClear && w.status==='CLEAR') w.status='NEW';
                    // Snapshot count has no per-increment times. An independently dated completion remains evidence.
                    if(beforeDone || (beforeClear && !pointDate(w.completedAt,l))) delete w.missionCount;
                }
            }
        }
        if(nativeSectionClock(s,id,l)) {
            if(s.createdAt>stamp) s=null;
            else if(s.cleared===true && s.clearedAt!=null && s.clearedAt>stamp) s=Object.assign({},s,{cleared:false});
        }
        q=q.filter(function(v){return !questClock(v,id,l) || v.createdAt<=stamp;}).map(function(v){
            return questClock(v,id,l) && v.cleared===true && v.firstClearedAt>stamp ?
              Object.assign({},v,{cleared:false}) : v;
        });
        // The script key is not a server section lookup for unknown points; demand the independently identified live point.
        var joined = !w && !known && (s === null || s === void 0 ? void 0 : s.canPlay) === true && ((_d = s.section) === null || _d === void 0 ? void 0 : _d.eventId) === 1023 && ((_e = s.section) === null || _e === void 0 ? void 0 : _e.sectionId) === id && ((_f = s.section) === null || _f === void 0 ? void 0 : _f.questType) === 'SINGLERAID' && q.some(function (z) { var _a, _b; return ((_a = z.questBattle) === null || _a === void 0 ? void 0 : _a.sectionId) === id && ((_b = z.questBattle) === null || _b === void 0 ? void 0 : _b.eventId) === 1023 && (z.canPlay === true || z.cleared === true); });
        if (!w && !known && !joined)
            return "continue";
        if (bad.has(l) || w && ['LOCK', 'HIDE'].includes(w.status) || (s === null || s === void 0 ? void 0 : s.canPlay) === false) {
            bad.add(l);
            return "continue";
        }
        if (!w && !((s === null || s === void 0 ? void 0 : s.canPlay) && q.some(function (o) { return o.canPlay || o.cleared; })))
            return "continue";
        var p = w === null || w === void 0 ? void 0 : w.point, o = { sectionId: id, pointId: (_g = w === null || w === void 0 ? void 0 : w.pointId) !== null && _g !== void 0 ? _g : null, cleared: (w === null || w === void 0 ? void 0 : w.status) === 'CLEAR' || pointDate(w === null || w === void 0 ? void 0 : w.clearedAt,l) || !!(s === null || s === void 0 ? void 0 : s.cleared) || q.some(function (o) { return o.cleared === true; }), done: pointDate(w === null || w === void 0 ? void 0 : w.completedAt,l), state: 'saved', quests: [] };
        if (p) {
            o.type = p.pointType;
            var mt = p.missionType, mx = p.missionRequiredCount;
            if (['ENEMY_COUNT', 'TOTAL_DAMAGE', 'MAGIA_COUNT', 'BOSS_HP'].includes(mt) && positive(mx))
                o.goal = [r.k === 'BOSS' ? 'BOSS_HP' : mt, mx];
            if (Number.isSafeInteger(w.missionCount) && w.missionCount >= 0)
                o.count = w.missionCount;
            if (typeof p.displayCharaName === 'string' && p.displayCharaName.trim() || typeof p.displayCharaMessage === 'string' && p.displayCharaMessage.trim())
                o.pair = [String(p.displayCharaName || '').slice(0, 256), String(p.displayCharaMessage || '').slice(0, 8192)];
            if ((s === null || s === void 0 ? void 0 : s.section) && typeof s.section.imagePath === 'string' && /^\d{1,8}$/.test(s.section.imagePath))
                o.bg = s.section.imagePath;
        }
        var _loop_3 = function (v) {
            var b = v.questBattle;
            if (!b || !positive(b.sectionIndex) || !Number.isSafeInteger(b.ap) || b.ap < 0 || !Number.isSafeInteger(b.difficulty) || b.difficulty < 0 || !positive(b.limitTurn))
                return "continue";
            o.quests.push({ id: b.questBattleId, rank: b.sectionIndex, ap: b.ap, difficulty: b.difficulty, limit: b.limitTurn, missions: [1, 2, 3].map(function (i) { return b['mission' + i] || null; }), cleared: v.cleared === true });
        };
        for (var _q = 0, q_1 = q; _q < q_1.length; _q++) {
            var v = q_1[_q];
            _loop_3(v);
        }
        o.quests.sort(function (a, b) { return a.rank - b.rank; });
        tierStars(o,q,stamp);
        out[l] = o;
    };
    for (var _o = 0, keys_1 = keys; _o < keys_1.length; _o++) {
        var l = keys_1[_o];
        _loop_2(l);
    }
    function passed(k) { var o = out[k]; return o && (o.done || o.cleared); }
    function inferred(k) {
        var _a;
        var r = db[k];
        if (k === '1-1')
            return true;
        if (r.c === 11 || k === '2-4')
            return false; // 2019 LAST QUEST footage is not evidence for this edition's exact unlock.
        if (r.c === 12)
            return k === '12-1' && ((_a = out['11-BOSS']) === null || _a === void 0 ? void 0 : _a.done);
        var ordinary = keys.filter(function (i) { return db[i].k === 'AREA' && db[i].c === r.c; });
        if (r.k === 'BOSS')
            return ordinary.length > 0 && ordinary.every(function (i) { var _a; return (_a = out[i]) === null || _a === void 0 ? void 0 : _a.done; });
        var prev = keys.filter(function (i) { return db[i].k === 'AREA' && (r.a === 1 ? db[i].c === r.c - 1 : db[i].c === r.c && db[i].a === r.a - 1); });
        return prev.length && passed(prev[prev.length - 1]);
    }
    var points = [];
    if (phase)
        for (var _p = 0, keys_2 = keys; _p < keys_2.length; _p++) {
            var k = keys_2[_p];
            if ((phase === 1 && db[k].late) || bad.has(k))
                continue;
            var row = out[k];
            if (row || !partial && inferred(k))
                points.push(Object.assign({ label: k, state: k === '1-1' ? 'opening' : 'progress' }, row || {}));
        }
    return { status: 200, body: { resultCode: 'success', currentTime: stamp, offlineCross1023: { eventId: 1023, schema: 'cross-initial/1', phase: phase, partial: partial, points: points } } };
}


 const daze1008Catalog={"1-1":{"asset":500811,"a":1,"c":1,"i":1,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5008111,"rank":1},{"id":5008112,"rank":2},{"id":5008113,"rank":3}]},"1-2":{"asset":500812,"a":2,"c":1,"i":2,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5008121,"rank":1},{"id":5008122,"rank":2},{"id":5008123,"rank":3}]},"1-3":{"asset":500813,"a":3,"c":1,"i":3,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5008131,"rank":1},{"id":5008132,"rank":2},{"id":5008133,"rank":3}]},"1-4":{"asset":500814,"a":4,"c":1,"i":4,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5008141,"rank":1},{"id":5008142,"rank":2},{"id":5008143,"rank":3}]},"1-BOSS":{"asset":500815,"a":0,"c":1,"i":5,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5008151,"rank":1}]},"2-1":{"asset":500821,"a":1,"c":2,"i":6,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5008211,"rank":1},{"id":5008212,"rank":2},{"id":5008213,"rank":3}]},"2-2":{"asset":500822,"a":2,"c":2,"i":7,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5008221,"rank":1},{"id":5008222,"rank":2},{"id":5008223,"rank":3}]},"2-3":{"asset":500823,"a":3,"c":2,"i":8,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5008231,"rank":1},{"id":5008232,"rank":2},{"id":5008233,"rank":3}]},"2-4":{"asset":500824,"a":4,"c":2,"i":9,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5008241,"rank":1},{"id":5008242,"rank":2},{"id":5008243,"rank":3}]},"2-BOSS":{"asset":500825,"a":0,"c":2,"i":10,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5008251,"rank":1}]},"3-1":{"asset":500831,"a":1,"c":3,"i":11,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5008311,"rank":1},{"id":5008312,"rank":2},{"id":5008313,"rank":3}]},"3-2":{"asset":500832,"a":2,"c":3,"i":12,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5008321,"rank":1},{"id":5008322,"rank":2},{"id":5008323,"rank":3}]},"3-3":{"asset":500833,"a":3,"c":3,"i":13,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5008331,"rank":1},{"id":5008332,"rank":2},{"id":5008333,"rank":3}]},"3-4":{"asset":500834,"a":4,"c":3,"i":14,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5008341,"rank":1},{"id":5008342,"rank":2},{"id":5008343,"rank":3}]},"3-BOSS":{"asset":500835,"a":0,"c":3,"i":15,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5008351,"rank":1}]},"4-1":{"asset":500841,"a":1,"c":4,"i":16,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5008411,"rank":1},{"id":5008412,"rank":2},{"id":5008413,"rank":3}]},"4-2":{"asset":500842,"a":2,"c":4,"i":17,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5008421,"rank":1},{"id":5008422,"rank":2},{"id":5008423,"rank":3}]},"4-3":{"asset":500843,"a":3,"c":4,"i":18,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5008431,"rank":1},{"id":5008432,"rank":2},{"id":5008433,"rank":3}]},"4-4":{"asset":500844,"a":4,"c":4,"i":19,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5008441,"rank":1},{"id":5008442,"rank":2},{"id":5008443,"rank":3}]},"4-BOSS":{"asset":500845,"a":0,"c":4,"i":20,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5008451,"rank":1}]},"5-1":{"asset":500851,"a":1,"c":5,"i":21,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5008511,"rank":1},{"id":5008512,"rank":2},{"id":5008513,"rank":3}]},"5-2":{"asset":500852,"a":2,"c":5,"i":22,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5008521,"rank":1},{"id":5008522,"rank":2},{"id":5008523,"rank":3}]},"5-3":{"asset":500853,"a":3,"c":5,"i":23,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5008531,"rank":1},{"id":5008532,"rank":2},{"id":5008533,"rank":3}]},"5-4":{"asset":500854,"a":4,"c":5,"i":24,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5008541,"rank":1},{"id":5008542,"rank":2},{"id":5008543,"rank":3}]},"5-BOSS":{"asset":500855,"a":0,"c":5,"i":25,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5008551,"rank":1}]},"6-1":{"asset":500861,"a":1,"c":6,"i":26,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5008611,"rank":1},{"id":5008612,"rank":2},{"id":5008613,"rank":3}]},"6-2":{"asset":500862,"a":2,"c":6,"i":27,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5008621,"rank":1},{"id":5008622,"rank":2},{"id":5008623,"rank":3}]},"6-3":{"asset":500863,"a":3,"c":6,"i":28,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5008631,"rank":1},{"id":5008632,"rank":2},{"id":5008633,"rank":3}]},"6-4":{"asset":500864,"a":4,"c":6,"i":29,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5008641,"rank":1},{"id":5008642,"rank":2},{"id":5008643,"rank":3}]},"6-BOSS":{"asset":500865,"a":0,"c":6,"i":30,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5008651,"rank":1}]},"7-1":{"asset":500871,"a":1,"c":7,"i":31,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5008711,"rank":1},{"id":5008712,"rank":2},{"id":5008713,"rank":3}]},"7-2":{"asset":500872,"a":2,"c":7,"i":32,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5008721,"rank":1},{"id":5008722,"rank":2},{"id":5008723,"rank":3}]},"7-3":{"asset":500873,"a":3,"c":7,"i":33,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5008731,"rank":1},{"id":5008732,"rank":2},{"id":5008733,"rank":3}]},"7-4":{"asset":500874,"a":4,"c":7,"i":34,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5008741,"rank":1},{"id":5008742,"rank":2},{"id":5008743,"rank":3}]},"7-BOSS":{"asset":500875,"a":0,"c":7,"i":35,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5008751,"rank":1}]},"8-1":{"asset":500881,"a":1,"c":8,"i":36,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5008811,"rank":1},{"id":5008812,"rank":2},{"id":5008813,"rank":3}]},"8-2":{"asset":500882,"a":2,"c":8,"i":37,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5008821,"rank":1},{"id":5008822,"rank":2},{"id":5008823,"rank":3}]},"8-3":{"asset":500883,"a":3,"c":8,"i":38,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5008831,"rank":1},{"id":5008832,"rank":2},{"id":5008833,"rank":3}]},"8-4":{"asset":500884,"a":4,"c":8,"i":39,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5008841,"rank":1},{"id":5008842,"rank":2},{"id":5008843,"rank":3}]},"8-BOSS":{"asset":500885,"a":0,"c":8,"i":40,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5008851,"rank":1}]},"9-BOSS":{"asset":500891,"a":0,"c":9,"i":41,"jpTitles":["繋ぐ道"],"title":"连结的道路","tiers":[{"id":5008911,"rank":1}]}};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
 // A sparse original save may retain a completed ordinary difficulty but neither
 // the map-point record nor its section wrapper. The two Kazumi notices allow
 // a cleared battle to lead to the next area, not to count as an area mission.
 function kazumiReverseConflicts(rows,owner,quests){
   var out=new Set();
   rows.forEach(function(row){var b=row&&row.questBattle;
     if(row&&row.userId===owner&&b&&b.questBattleId!==row.questBattleId&&quests.has(b.questBattleId))out.add(quests.get(b.questBattleId)[0]);
   });return out;
 }
 // Recover only the difficulties already won at the chosen second. The
 // latest replay in a retained record is not the player's first visit.
 // Used to project difficulty flags and to recover difficulty-only visits; never invent a point,
 // area mission, boss result, or visit to the next challenge.
 // Use only this point's dated, owner-filtered ranks. A later replay
 // may have earned more stars; the current snapshot cannot date them.
 function tierStars(point,ranks,stamp,archiveTime){
   ranks.forEach(function(x){
     if(x.cleared!==true)return;
     if(archiveTime&&recordedMapInstant(x.lastClearedAt)
        ?!recordedMapTime(x.lastClearedAt,stamp,null):x.lastClearedAt>stamp)return;
     var stars=[1,2,3].map(function(i){return x['missionStatus'+i]==='CLEARED';});
     if(stars.some(Boolean))(point.stars||(point.stars={}))[x.questBattleId]=stars;
   });
 }
 // Archive reads only. A dated win in a later snapshot cannot promote a
 // mirrored CLEAR or open its neighbour before that win. Never use a replay
 // as the first victory; independently recorded earlier visits remain intact.
 function kazumiOwnedAt(p,s,ranks,original,stamp,opened,end){
   function later(t,created){return archivePendingMoment(t,stamp,opened,end,created);}
   function pending(x){
     var first=x.firstClearedAt!=null?x.firstClearedAt:x.clearedAt;
     return later(first!=null?first:x.clearCount===1?x.lastClearedAt:null,x.createdAt);
   }
   function futureRank(x){return later(x.createdAt)||x.cleared===true&&pending(x);}
   var future=original.some(function(x){return x.cleared===true&&pending(x);})||
     p&&later(p.clearedAt,p.createdAt)||s&&s.cleared===true&&pending(s);
   if(p&&later(p.createdAt))p=null;
   if(s&&later(s.createdAt))s=null;
   // Only the completion snapshot is dated. Do not show its final
   // total (or zero boss HP) before that objective was met. No value
   // means unknown, not a reset; keep the original point and speech.
   if(p&&Number.isSafeInteger(p.missionCount)&&p.missionCount>0&&
      (p.createdAt==null||recordedMapTime(p.createdAt,stamp,opened))&&
      (p.point.missionRequiredCount==null||Number.isSafeInteger(p.point.missionRequiredCount)&&
       p.point.missionRequiredCount>0&&p.missionCount>=p.point.missionRequiredCount)&&
      later(p.completedAt,p.createdAt))
     p=Object.assign({},p,{missionCount:null});
   var shown=ranks.filter(function(x){return !futureRank(x);});
   // If the point and section did not exist yet, only independent rank
   // evidence remains. Apply the same conflict check as a rank-only save.
   if(!p&&!s)shown=kazumiUncontestedRanks(shown,opened,end);
   if(!p&&!shown.some(function(x){return x.cleared===true;})&&
      (!s||!original.some(function(x){return !later(x.createdAt)&&(x.canPlay===true||x.cleared===true);})))return null;
   if(p&&p.status==='CLEAR'&&(later(p.clearedAt,p.createdAt)||future&&p.clearedAt==null))
     p=Object.assign({},p,{status:'NEW'});
   if(s&&s.cleared===true&&(pending(s)||future&&s.firstClearedAt==null&&s.clearedAt==null))
     s=Object.assign({},s,{cleared:false});
   return {point:p,section:s,ranks:shown};
 }
 function kazumiEarlierRanks(q,r,owner,eid,stamp,opened,owned){
   var challenge=eid===1109&&r.c===0&&r.a>=1&&r.a<=6,ordinary=r.c>=1&&r.c<=8&&r.a>=1&&r.a<=4;
   if(!(ordinary||challenge)||!opened||!q.length||q.length>r.tiers.length)return null;
   // A rank-only archive can use the same zoned or fractional clock as its map.
   // Do not extend the legacy branch for a point, a section, or an ordinary slash-date save.
   var plain=/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/;
   var precise=!owned&&q.some(function(x){return x.cleared===true&&
       typeof x.firstClearedAt==='string'&&typeof x.lastClearedAt==='string'&&
       (!plain.test(x.firstClearedAt)||!plain.test(x.lastClearedAt));});
   if(!precise&&!q.some(function(x){return x.cleared===true&&typeof x.lastClearedAt==='string'&&x.lastClearedAt>stamp;}))return null;
   var end=eid===1008?'2017/11/30 14:59:59':'2020/09/18 14:59:59',past=[];
   function period(t){return typeof t==='string'&&/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/.test(t)&&recordedMapTime(t,end,opened);}
   function cmp(u,v){return u[0]-v[0]||u[1]-v[1];}
   function instant(t){
     var v=recordedMapInstant(t);
     return v&&v[0]>=Clock.parse(opened)-540*60000&&v[0]<=Clock.parse(end)-540*60000?v:null;
   }
   // In a rank-only save a bad timestamp on one difficulty must not
   // defer a different difficulty's proven first win until its replay.
   // Still validate every identity, status and clock before omitting a row.
   var independent=null;
   if(!owned&&q.length>1&&q.every(function(x){
     return x.canPlay===true&&(x.status==null||x.cleared===true&&x.status==='CLEAR')&&
       (x.clearedAt==null||instant(x.clearedAt))&&(x.completedAt==null||instant(x.completedAt));
   })){
     var kept=kazumiUncontestedRanks(q,opened,end);
     if(kept.length&&kept.length<q.length){independent=kept;precise=true;}
   }
   for(var i=0;i<q.length;i++){
     var x=q[i],b=x.questBattle,a=x.firstClearedAt,z=x.lastClearedAt;
     if(x.userId!==owner||!b||b.userId!=null&&b.userId!==owner||b.eventId!==eid||
        b.sectionId!==r.asset||b.questBattleId!==x.questBattleId||x.eventId!=null&&x.eventId!==eid||
        x.sectionId!=null&&x.sectionId!==r.asset||x.sectionIndex!=null&&x.sectionIndex!==b.sectionIndex||
        !r.tiers.some(function(t){return t.id===x.questBattleId&&t.rank===b.sectionIndex;})||
        b.questBattleType!=='NORMAL'&&!(eid===1008&&!Object.prototype.hasOwnProperty.call(b,'questBattleType'))||
        Object.prototype.hasOwnProperty.call(x,'canPlay')&&typeof x.canPlay!=='boolean')return null;
     if(precise&&(x.status==='LOCK'||x.status==='HIDE'||x.createdAt!=null&&!instant(x.createdAt)||
        x.cleared===false&&x.completedAt!=null))return null;
     if(x.cleared===false){
       if(x.clearCount!==0||a!=null||z!=null||x.clearedAt!=null||x.completed===true||x.rewardDone===true||
          [1,2,3].some(function(n){return x['missionStatus'+n]==='CLEARED';}))return null;
       continue;
     }
     if(x.cleared!==true||x.canPlay===false||!Number.isSafeInteger(x.clearCount)||x.clearCount<1)return null;
     if(precise){
       var first=instant(a),last=instant(z),win=instant(x.clearedAt),done=instant(x.completedAt);
       if(!first||!last||cmp(first,last)>0)return null;
       if(independent&&independent.indexOf(x)<0)continue;
       if(x.clearCount===1&&cmp(first,last)!==0||
          x.createdAt!=null&&cmp(instant(x.createdAt),first)>0||
          x.clearedAt!=null&&(!win||cmp(win,first)!==0)||
          x.completedAt!=null&&(!done||cmp(done,first)<0||cmp(done,last)>0))return null;
       if(recordedMapTime(a,stamp,opened))past.push(x);
       continue;
     }
     // Keep the existing undated rank in a separately owned area. It cannot
     // create a point, date a first win, or cancel another rank's known clock.
     if(owned&&a==null&&z==null&&x.clearedAt==null&&x.createdAt==null){past.push(x);continue;}
     if(!period(a)||!period(z)||a>z||x.clearCount===1&&a!==z||
        x.createdAt!=null&&!recordedMapTime(x.createdAt,a,null)||
        x.clearedAt!=null&&x.clearedAt!==a)return null;
     if(a<=stamp)past.push(x);
   }
   return past;
 }
 // A rank without a point or section is its own (and only) witness.
 // The legacy slash-date path must not turn contradictory wins into a
 // visit just because the same instants were serialized without a zone.
 // Narrow already accepted rows only; no new path through a rejected set.
 function kazumiUncontestedRanks(q,opened,end){
   function within(t){
     var v=recordedMapInstant(t);
     return v&&v[0]>=Clock.parse(opened)-540*60000&&v[0]<=Clock.parse(end)-540*60000?v:null;
   }
   function cmp(a,b){return a[0]-b[0]||a[1]-b[1];}
   return q.filter(function(x){
     if(x.cleared!==true)return true;
     var first=within(x.firstClearedAt),last=within(x.lastClearedAt);
     if(!first||!last)return true;
     // With neither point nor section yet present, a rank cannot certify
     // a dated win if access, the explicit count, or the chronology contradicts it.
     if(x.canPlay===false||Number.isSafeInteger(x.clearCount)&&x.clearCount<=0||cmp(first,last)>0)return false;
     if(x.status==='LOCK'||x.status==='HIDE'||x.clearCount===1&&cmp(first,last)!==0)return false;
     // Do not date legacy or out-of-period wall-clock fields by inference.
     var made=within(x.createdAt),win=within(x.clearedAt),done=within(x.completedAt);
     return !(made&&cmp(made,first)>0||win&&cmp(win,first)!==0||
              done&&(cmp(done,first)<0||cmp(done,last)>0));
   });
 }
 // A recorded boss battle can end on the turn limit. Show the visited
 // difficulty only, never infer boss HP, a map clear, or the next area.
 function kazumiBossVisit(key,r,q,owner,eid,stamp,opened,end){
   if(!opened||r.a!==0||r.c<1||r.c>9||key!==r.c+'-BOSS'||r.tiers.length!==1||q.length!==1)return null;
   var x=q[0],b=x.questBattle,t=r.tiers[0];
   if(!owner||typeof owner!=='string'||x.userId!==owner||x.eventId!=null&&x.eventId!==eid||
      x.sectionId!=null&&x.sectionId!==r.asset||x.sectionIndex!=null&&x.sectionIndex!==t.rank||
      !b||b.eventId!==eid||b.userId!=null&&b.userId!==owner||b.sectionId!==r.asset||
      b.sectionIndex!==t.rank||b.questBattleId!==t.id||x.questBattleId!==t.id||
      b.questBattleType!=='NORMAL'&&!(eid===1008&&!Object.prototype.hasOwnProperty.call(b,'questBattleType'))||
      x.cleared!==true||x.canPlay!==true||!Number.isSafeInteger(x.clearCount)||x.clearCount<1||
      x.status!=null&&x.status!=='CLEAR')return null;
   // The two dated wins bound the snapshot. Optional dates must be valid
   // when present. Shared rank checks enforce ordering and repeated clears.
   var lo=Clock.parse(opened)-540*60000,hi=Clock.parse(end)-540*60000;
   function within(v){var z=recordedMapInstant(v);return z&&z[0]>=lo&&z[0]<=hi;}
   if(!recordedMapTime(x.firstClearedAt,stamp,opened)||!within(x.lastClearedAt)||
      x.createdAt!=null&&!within(x.createdAt)||x.clearedAt!=null&&!within(x.clearedAt)||
      x.completedAt!=null&&!within(x.completedAt)||!kazumiUncontestedRanks(q,opened,end).length)return null;
   var visit={label:key,sectionId:r.asset,pointId:null,done:false,cleared:false,clearedQuests:[t.id]};
   tierStars(visit,q,stamp,true);
   return visit;
 }
 function kazumiSparseOrdinaryClear(q,r,eid,during){
   if(!(r.c>=1&&r.c<=8&&r.a>=1&&r.a<=4)||!q.length||q.length>r.tiers.length)return false;
   var format=/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/;
   var seenClear=false;
   return q.every(function(x){return (x.eventId==null||x.eventId===eid)&&(x.sectionId==null||x.sectionId===r.asset)&&x.canPlay!==false;})&&q.every(function(x){
     var b=x.questBattle,first=x.firstClearedAt,last=x.lastClearedAt;
     if (!(b&&b.eventId===eid&&b.sectionId===r.asset&&b.questBattleId===x.questBattleId&&(x.sectionIndex==null||x.sectionIndex===b.sectionIndex)&&
       r.tiers.some(function(t){return t.id===x.questBattleId&&t.rank===b.sectionIndex;})))return false;
     if(q.length>1){
       if((b.questBattleType!=='NORMAL' && !(eid===1008 && !Object.prototype.hasOwnProperty.call(b,'questBattleType'))) || (Object.prototype.hasOwnProperty.call(x,'canPlay') && typeof x.canPlay!=='boolean'))return false;
       if(x.cleared===false)return x.clearCount===0 && first==null && last==null;
     }
     seenClear=true;
     return x.cleared===true&&Number.isSafeInteger(x.clearCount)&&x.clearCount>0&&
       typeof first==='string'&&typeof last==='string'&&format.test(first)&&format.test(last)&&
       first<=last&&during(first,r)&&during(last,r);
   })&&seenClear;
 }
// A status-less original clear may belong to a later instant. Only a
// corroborated win can be deferred rather than marking the whole map
// incomplete. Keep the point in the ID indexes to detect collisions.
function kazumiPendingClear(w,s,r,qq,owner,stamp,opened,end){
    var t=recordedMapInstant(w.clearedAt),e=w.eventId;
    // Same final-second bucket as archivePendingMoment, without its
    // 'known earlier creation' allowance for dates outside the event.
    function inPeriod(x){var a=recordedMapInstant(x);return a&&a[0]>=Clock.parse(opened)-540*60000&&a[0]<=Clock.parse(end)-540*60000;}
    if(!t||!inPeriod(w.clearedAt)||recordedMapTime(w.clearedAt,stamp))return false;
    function same(x){var a=recordedMapInstant(x);return a&&a[0]===t[0]&&a[1]===t[1];}
    function consistent(x){
        if(!x)return true;
        var born=recordedMapInstant(x.createdAt);
        return (x.eventId==null||x.eventId===e)&&(x.userId==null||x.userId===owner)&&(x.sectionId==null||x.sectionId===r.asset)&&
            (x.createdAt==null||born&&inPeriod(x.createdAt)&&
             (born[0]<t[0]||born[0]===t[0]&&born[1]<=t[1]))&&
            (x.completedAt==null||same(x.completedAt))&&(x.firstClearedAt==null||same(x.firstClearedAt))&&
            (x.lastClearedAt==null||same(x.lastClearedAt))&&(x.clearedAt==null||same(x.clearedAt));
    }
    if(w.cleared!=null&&w.cleared!==true||w.canPlay!=null&&w.canPlay!==true||!same(s.clearedAt)||!consistent(w)||!consistent(s)||!consistent(w.point)||!consistent(s.section)||
       s.clearCount!=null&&s.clearCount!==1||w.clearCount!=null&&w.clearCount!==1)return false;
    var wins=0;
    return r.tiers.every(function(tier){
        var q=qq.get(tier.id);
        if(!q)return true;
        var b=q.questBattle;
        if(!consistent(q)||!b||b.eventId!==e||b.sectionId!==r.asset||b.questBattleId!==q.questBattleId||
           b.userId!=null&&b.userId!==owner||q.sectionIndex!=null&&q.sectionIndex!==tier.rank||
           b.questBattleType!=='NORMAL'&&!(e===1008&&!Object.prototype.hasOwnProperty.call(b,'questBattleType')))return false;
        if(!q.cleared)return q.clearCount===0&&q.firstClearedAt==null&&q.lastClearedAt==null&&q.clearedAt==null&&
            q.completedAt==null&&q.completed!==true&&q.rewardDone!==true&&
            ![1,2,3].some(function(i){return q['missionStatus'+i]==='CLEARED';});
        wins++;
        return q.clearCount===1&&same(q.firstClearedAt)&&same(q.lastClearedAt);
    })&&wins===1;
}
// A pending point is not an entrance. A playable section and difficulty
// can still prove an earlier opening, but only when both have dated rows.
function kazumiPriorAccess(s,ranks,r,duringArea){
    return s && s.canPlay===true && duringArea(s.createdAt,r) && ranks.some(function(q){
        return q.canPlay===true && duringArea(q.createdAt,r);
    });
}
function displayDaze1008(profile, method, path, params, stamp) {
    var _a, _b, _c, _d;
    if (path !== '/magica/api/page/EventSingleRaidTop' || ((_a = profile === null || profile === void 0 ? void 0 : profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1008' || typeof stamp !== 'string' || stamp < '2017/11/20 16:00:00' || stamp > '2017/11/30 14:59:59')
        return null;
    if (method !== 'POST' && method !== 'GET')
        return { status: 405, body: { resultCode: 'error' } };
    var st = profile.state || {}, owner = (_c = st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (!owner)
        return { status: 409, body: { resultCode: 'error' } };
    var db = daze1008Catalog, keys = Object.keys(db), maxChapter = stamp < '2017/11/20 17:00:00' ? 0 : Math.min(9, +stamp.slice(8, 10) - 19 + (stamp >= '2017/11/27 00:00:00' ? 1 : 0));
    var labels = new Map(keys.map(function (k) { return [db[k].asset, k]; })), quests = new Map(), pids = new Map(), bad = new Set(), locked = new Set(), ss = new Map(), qq = new Map(), pts = new Map(), res = new Map();
    var partial = false;
    keys.forEach(function (k) { return db[k].tiers.forEach(function (q) { return quests.set(q.id, [k, q.rank]); }); });
    var own = function (x) { return x.userId === owner && (x.eventId == null || x.eventId === 1008); }, mark = function (k) { bad.add(k); partial = true; }, pos = function (x) { return Number.isSafeInteger(x) && x > 0; }, ls = function (k) { if (st[k] == null)
        return []; if (Array.isArray(st[k]))
        return st[k]; partial = true; return []; }, norm = function (x) { return String(x || '').normalize('NFKC').replace(/[\s＠@]/g, ''); };
    var chapterStart=[null,"2017/11/20 17:00:00","2017/11/21 00:00:00","2017/11/22 00:00:00","2017/11/23 00:00:00","2017/11/24 00:00:00","2017/11/25 00:00:00","2017/11/26 00:00:00","2017/11/27 00:00:00","2017/11/27 00:00:00"];
    function duringArea(x,r) { return recordedMapTime(x,stamp,chapterStart[r.c]); }
    for (var _i = 0, _e = ls('userSectionList'); _i < _e.length; _i++) {
        var w = _e[_i];
        if (!w || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner || !labels.has(w.sectionId))
            continue;
        var k = labels.get(w.sectionId), s = w.section;
        if (!own(w) || s && (s.eventId !== 1008 || s.sectionId !== w.sectionId || s.questType !== 'SINGLERAID' || s.genericIndex !== db[k].i)) {
            mark(k);
            continue;
        }
        // A mixed section cannot grant progress. Keep an explicit area lock.
        if (s && s.userId != null && s.userId !== owner && w.canPlay !== false)
            continue;
        if (ss.has(k)) {
            mark(k);
            continue;
        }
        ss.set(k, w);
        if (w.canPlay === false)
            locked.add(k);
    }
    for (var _f = 0, _g = ls('userQuestBattleList'); _f < _g.length; _f++) {
        var w = _g[_f];
        if (!w || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner || !quests.has(w.questBattleId))
            continue;
        var _h = quests.get(w.questBattleId), k = _h[0], i = _h[1], b = w.questBattle;
        if (!own(w) || b && (b.eventId !== 1008 || b.sectionId !== db[k].asset || b.questBattleId !== w.questBattleId || b.sectionIndex !== i)) {
            mark(k);
            continue;
        }
        // Do not credit a different owner's rank or a conflicting wrapper.
        // Filter before deduplication; a separate saved point still owns its line.
        if (b && b.userId != null && b.userId !== owner ||
            w.sectionId != null && w.sectionId !== db[k].asset || w.sectionIndex != null && w.sectionIndex !== i)
            continue;
        if (qq.has(w.questBattleId)) {
            mark(k);
            continue;
        }
        qq.set(w.questBattleId, w);
    }
    // A historical point can carry its native clear time without a synthetic map status.
    // Require matching, independently owned section and difficulty progress. Do not manufacture NEW or completion.
    var sparseExcluded=kazumiReverseConflicts(ls('userQuestBattleList'),owner,quests);
    function originalDazeClear(w,k,r) {
        if (Object.prototype.hasOwnProperty.call(w,'status') || w.eventId!==1008 || w.userId!==owner)
            return false;
        var s=ss.get(k);
        if (!s || s.canPlay!==true || s.cleared!==true || w.sectionId!=null && w.sectionId!==r.asset)
            return false;
        var proven=false;
        for (var j=0;j<r.tiers.length;j++) {
            var q=qq.get(r.tiers[j].id);
            if (!q) continue;
            if (q.sectionId!=null && q.sectionId!==r.asset || typeof q.cleared!=='boolean' || typeof q.canPlay!=='boolean' || q.cleared && !q.canPlay)
                return false;
            if (q.cleared && q.canPlay) proven=true;
        }
        return proven && (duringArea(w.clearedAt,r) || !sparseExcluded.has(k) && kazumiPendingClear(w,s,r,qq,owner,stamp,chapterStart[r.c],'2017/11/30 14:59:59'));
    }
    var _loop_1 = function (w) {
        var p = w === null || w === void 0 ? void 0 : w.point, k = labels.get(p === null || p === void 0 ? void 0 : p.sectionId);
        if (!k || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner)
            return "continue";
        var r = db[k];
        var logical = p.eventId === 1008 && +p.areaNo === r.c && (r.a ? +p.areaSubNo === r.a && ['LARGE', 'SMALL'].includes(p.pointType) : ['BOSS', 'EXTRA_BOSS'].includes(p.pointType));
        // A mismatched point is not evidence for this player and area. Discard
        // it before indexing, leaving independent visits and locks untouched.
        if (own(w) && logical && pos(w.pointId) && p.pointId === w.pointId &&
            (w.sectionId != null && w.sectionId !== r.asset || p.userId != null && p.userId !== owner) &&
            (w.status === 'NEW' || w.status === 'CLEAR' || originalDazeClear(w,k,r)))
            return "continue";
        if (!own(w) || !logical || !pos(w.pointId) || p.pointId !== w.pointId || pts.has(k) || pids.has(w.pointId) || p.title && !__spreadArray(__spreadArray([], r.jpTitles, true), [r.title], false).some(function (s) { return norm(s) === norm(p.title); }) || (!['CLEAR', 'NEW', 'LOCK', 'HIDE'].includes(w.status) && !originalDazeClear(w,k,r))) {
            if (pids.has(w.pointId))
                mark(pids.get(w.pointId));
            mark(k);
            return "continue";
        }
        pts.set(k, w);
        pids.set(w.pointId, k);
        if (['LOCK', 'HIDE'].includes(w.status))
            locked.add(k);
    };
    for (var _j = 0, _k = ls('userEventSingleRaidPointList'); _j < _k.length; _j++) {
        var w = _k[_j];
        _loop_1(w);
    }
    for (var _l = 0, keys_1 = keys; _l < keys_1.length; _l++) {
        var k = keys_1[_l];
        if (bad.has(k) || locked.has(k) || db[k].c > maxChapter)
            continue;
        var r = db[k], p = pts.get(k), s = ss.get(k), q = r.tiers.map(function (v) { return qq.get(v.id); }).filter(Boolean);
        if (p && !p.status && !duringArea(p.clearedAt,r)) {
            if (!kazumiPriorAccess(s,q,r,duringArea)) continue;
            // Keep the collision checks above, never the future ID or dialogue.
            p = null;
        }
        var savedRanks = q, isOwned = !!p || (s === null || s === void 0 ? void 0 : s.canPlay) === true && q.some(function (x) { return x.canPlay === true || x.cleared === true; });
        if (!partial && !sparseExcluded.has(k) && (isOwned || !p && !s)) {
            var pastRanks=kazumiEarlierRanks(q,r,owner,1008,stamp,chapterStart[r.c],isOwned);
            if(pastRanks && (isOwned || pastRanks.length)){q=pastRanks;isOwned=true;}
        }
        if (r.a===0 && !isOwned && !partial && !pts.has(k) && !ss.has(k) && !sparseExcluded.has(k)) {
            var visit=kazumiBossVisit(k,r,q,owner,1008,stamp,chapterStart[r.c],'2017/11/30 14:59:59');
            if (visit) { res.set(k,visit); continue; }
        }
        if (!isOwned && (partial || p || s || sparseExcluded.has(k) || !kazumiSparseOrdinaryClear(q,r,1008,duringArea)))
            continue;
        if (!p && !s) {
            q=kazumiUncontestedRanks(q,chapterStart[r.c],'2017/11/30 14:59:59');
            if (!q.some(function(x){return x.cleared===true;})) continue;
        }
        if (p || s) {
            var at = kazumiOwnedAt(p,s,q,savedRanks,stamp,chapterStart[r.c],'2017/11/30 14:59:59');
            if (!at) continue;
            p=at.point; s=at.section; q=at.ranks;
            // Neither map row existed yet. A later row must not turn
            // an independently dated boss visit into an area clear.
            if (!p && !s && r.a===0 && !partial && !sparseExcluded.has(k)) {
                var earlierBoss=kazumiBossVisit(k,r,q,owner,1008,stamp,chapterStart[r.c],'2017/11/30 14:59:59');
                if (earlierBoss) { res.set(k,earlierBoss); continue; }
            }
        }
        var point = p === null || p === void 0 ? void 0 : p.point;
        var o = { label: k, sectionId: r.asset, pointId: (_d = p === null || p === void 0 ? void 0 : p.pointId) !== null && _d !== void 0 ? _d : null, done: duringArea(p === null || p === void 0 ? void 0 : p.completedAt,r), cleared: (p === null || p === void 0 ? void 0 : p.status) === 'CLEAR' || duringArea(p === null || p === void 0 ? void 0 : p.clearedAt,r) || (s === null || s === void 0 ? void 0 : s.cleared) === true || q.some(function (x) { return x.cleared === true; }), clearedQuests: q.filter(function (x) { return x.cleared === true; }).map(function (x) { return x.questBattleId; }) };
        tierStars(o,q,stamp,true);
        if (point) {
            o.type = point.pointType;
            if (typeof point.displayCharaName === 'string' && point.displayCharaName.trim() || typeof point.displayCharaMessage === 'string' && point.displayCharaMessage.trim())
                o.pair = [String(point.displayCharaName || '').slice(0, 256), String(point.displayCharaMessage || '').slice(0, 8192)];
            if (Number.isSafeInteger(p.missionCount) && p.missionCount >= 0)
                o.count = p.missionCount;
            if (pos(point.missionRequiredCount) && ['ENEMY_COUNT', 'TOTAL_DAMAGE', 'BOSS_HP', 'MAGIA_COUNT'].includes(point.missionType))
                o.goal = [r.a ? point.missionType : 'BOSS_HP', point.missionRequiredCount];
        }
        res.set(k, o);
    }
    var points = [];
    var _loop_2 = function (k) {
        var r = db[k];
        if (!maxChapter || r.c > maxChapter || locked.has(k) || bad.has(k))
            return "continue";
        var p = res.get(k);
        var implied = false;
        if (!partial && !p && r.c !== 9) {
            if (k === '1-1')
                implied = true;
            else if (!r.a)
                implied = [1, 2, 3, 4].every(function (a) { var _a; return (_a = res.get(r.c + '-' + a)) === null || _a === void 0 ? void 0 : _a.done; });
            else {
                var prev = res.get(r.a === 1 ? (r.c - 1) + '-4' : r.c + '-' + (r.a - 1));
                implied = !!prev && (prev.done || prev.cleared);
            }
        }
        if (p || implied)
            points.push(p || { label: k, sectionId: r.asset, state: 'progress' });
    };
    for (var _m = 0, keys_2 = keys; _m < keys_2.length; _m++) {
        var k = keys_2[_m];
        _loop_2(k);
    }
    return { status: 200, body: { resultCode: 'success', currentTime: stamp, offlineDaze1008: { eventId: 1008, schema: 'daze-initial/1', maxChapter: maxChapter, partial: partial, points: points } } };
}

 const daze1109Catalog={"1-1":{"asset":510911,"a":1,"c":1,"i":1,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5109111,"rank":1},{"id":5109112,"rank":2},{"id":5109113,"rank":3}]},"1-2":{"asset":510912,"a":2,"c":1,"i":2,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5109121,"rank":1}]},"1-3":{"asset":510913,"a":3,"c":1,"i":3,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5109131,"rank":1}]},"1-4":{"asset":510914,"a":4,"c":1,"i":4,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5109141,"rank":1},{"id":5109142,"rank":2},{"id":5109143,"rank":3}]},"1-BOSS":{"asset":510915,"a":0,"c":1,"i":5,"jpTitles":["忘却の目覚め"],"title":"忘却的清醒","tiers":[{"id":5109151,"rank":1}]},"2-1":{"asset":510921,"a":1,"c":2,"i":6,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5109211,"rank":1},{"id":5109212,"rank":2},{"id":5109213,"rank":3}]},"2-2":{"asset":510922,"a":2,"c":2,"i":7,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5109221,"rank":1}]},"2-3":{"asset":510923,"a":3,"c":2,"i":8,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5109231,"rank":1}]},"2-4":{"asset":510924,"a":4,"c":2,"i":9,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5109241,"rank":1},{"id":5109242,"rank":2},{"id":5109243,"rank":3}]},"2-BOSS":{"asset":510925,"a":0,"c":2,"i":10,"jpTitles":["危機に現れた者"],"title":"危机中的现身者","tiers":[{"id":5109251,"rank":1}]},"3-1":{"asset":510931,"a":1,"c":3,"i":11,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5109311,"rank":1},{"id":5109312,"rank":2},{"id":5109313,"rank":3}]},"3-2":{"asset":510932,"a":2,"c":3,"i":12,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5109321,"rank":1}]},"3-3":{"asset":510933,"a":3,"c":3,"i":13,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5109331,"rank":1}]},"3-4":{"asset":510934,"a":4,"c":3,"i":14,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5109341,"rank":1},{"id":5109342,"rank":2},{"id":5109343,"rank":3}]},"3-BOSS":{"asset":510935,"a":0,"c":3,"i":15,"jpTitles":["敵"],"title":"敌","tiers":[{"id":5109351,"rank":1}]},"4-1":{"asset":510941,"a":1,"c":4,"i":16,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5109411,"rank":1},{"id":5109412,"rank":2},{"id":5109413,"rank":3}]},"4-2":{"asset":510942,"a":2,"c":4,"i":17,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5109421,"rank":1}]},"4-3":{"asset":510943,"a":3,"c":4,"i":18,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5109431,"rank":1}]},"4-4":{"asset":510944,"a":4,"c":4,"i":19,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5109441,"rank":1},{"id":5109442,"rank":2},{"id":5109443,"rank":3}]},"4-BOSS":{"asset":510945,"a":0,"c":4,"i":20,"jpTitles":["あの子じゃないあの子"],"title":"不是那孩子的那孩子","tiers":[{"id":5109451,"rank":1}]},"5-1":{"asset":510951,"a":1,"c":5,"i":21,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5109511,"rank":1},{"id":5109512,"rank":2},{"id":5109513,"rank":3}]},"5-2":{"asset":510952,"a":2,"c":5,"i":22,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5109521,"rank":1}]},"5-3":{"asset":510953,"a":3,"c":5,"i":23,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5109531,"rank":1}]},"5-4":{"asset":510954,"a":4,"c":5,"i":24,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5109541,"rank":1},{"id":5109542,"rank":2},{"id":5109543,"rank":3}]},"5-BOSS":{"asset":510955,"a":0,"c":5,"i":25,"jpTitles":["迷わず進む"],"title":"无惑前进","tiers":[{"id":5109551,"rank":1}]},"6-1":{"asset":510961,"a":1,"c":6,"i":26,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5109611,"rank":1},{"id":5109612,"rank":2},{"id":5109613,"rank":3}]},"6-2":{"asset":510962,"a":2,"c":6,"i":27,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5109621,"rank":1}]},"6-3":{"asset":510963,"a":3,"c":6,"i":28,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5109631,"rank":1}]},"6-4":{"asset":510964,"a":4,"c":6,"i":29,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5109641,"rank":1},{"id":5109642,"rank":2},{"id":5109643,"rank":3}]},"6-BOSS":{"asset":510965,"a":0,"c":6,"i":30,"jpTitles":["糸口を求めて"],"title":"寻找头绪","tiers":[{"id":5109651,"rank":1}]},"7-1":{"asset":510971,"a":1,"c":7,"i":31,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5109711,"rank":1},{"id":5109712,"rank":2},{"id":5109713,"rank":3}]},"7-2":{"asset":510972,"a":2,"c":7,"i":32,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5109721,"rank":1}]},"7-3":{"asset":510973,"a":3,"c":7,"i":33,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5109731,"rank":1}]},"7-4":{"asset":510974,"a":4,"c":7,"i":34,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5109741,"rank":1},{"id":5109742,"rank":2},{"id":5109743,"rank":3}]},"7-BOSS":{"asset":510975,"a":0,"c":7,"i":35,"jpTitles":["鈴の音の記憶"],"title":"铃铛声的记忆","tiers":[{"id":5109751,"rank":1}]},"8-1":{"asset":510981,"a":1,"c":8,"i":36,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5109811,"rank":1},{"id":5109812,"rank":2},{"id":5109813,"rank":3}]},"8-2":{"asset":510982,"a":2,"c":8,"i":37,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5109821,"rank":1}]},"8-3":{"asset":510983,"a":3,"c":8,"i":38,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5109831,"rank":1}]},"8-4":{"asset":510984,"a":4,"c":8,"i":39,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5109841,"rank":1},{"id":5109842,"rank":2},{"id":5109843,"rank":3}]},"8-BOSS":{"asset":510985,"a":0,"c":8,"i":40,"jpTitles":["神浜の怪"],"title":"神滨之怪","tiers":[{"id":5109851,"rank":1}]},"9-BOSS":{"asset":510991,"a":0,"c":9,"i":41,"jpTitles":["繋ぐ道"],"title":"连结的道路","tiers":[{"id":5109911,"rank":1}]},"C-1":{"asset":510992,"a":1,"c":0,"i":42,"jpTitles":["チャレンジエリア"],"title":"挑战区域","tiers":[{"id":5109921,"rank":1},{"id":5109922,"rank":2},{"id":5109923,"rank":3}]},"C-2":{"asset":510993,"a":2,"c":0,"i":43,"jpTitles":["チャレンジエリア"],"title":"挑战区域","tiers":[{"id":5109931,"rank":1},{"id":5109932,"rank":2},{"id":5109933,"rank":3}]},"C-3":{"asset":510994,"a":3,"c":0,"i":44,"jpTitles":["チャレンジエリア"],"title":"挑战区域","tiers":[{"id":5109941,"rank":1},{"id":5109942,"rank":2},{"id":5109943,"rank":3}]},"C-4":{"asset":510995,"a":4,"c":0,"i":45,"jpTitles":["チャレンジエリア"],"title":"挑战区域","tiers":[{"id":5109951,"rank":1},{"id":5109952,"rank":2},{"id":5109953,"rank":3}]},"C-5":{"asset":510996,"a":5,"c":0,"i":46,"jpTitles":["チャレンジエリア"],"title":"挑战区域","tiers":[{"id":5109961,"rank":1},{"id":5109962,"rank":2},{"id":5109963,"rank":3}]},"C-6":{"asset":510997,"a":6,"c":0,"i":47,"jpTitles":["チャレンジエリア"],"title":"挑战区域","tiers":[{"id":5109971,"rank":1},{"id":5109972,"rank":2},{"id":5109973,"rank":3}]}};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
function displayDaze1109(profile, method, path, params, stamp) {
    var _a, _b, _c, _d;
    if (path !== '/magica/api/page/EventSingleRaidTop' || ((_a = profile === null || profile === void 0 ? void 0 : profile.contentClock) === null || _a === void 0 ? void 0 : _a.mode) !== 'historical' || ((_b = profile.activityOverride) === null || _b === void 0 ? void 0 : _b.ordinarySelectionId) === 'none' || params.regularEventId != null || params.eventId != null && String(params.eventId) !== '1109' || typeof stamp !== 'string' || stamp < '2020/09/07 15:10:00' || stamp > '2020/09/18 14:59:59')
        return null;
    if (method !== 'POST' && method !== 'GET')
        return { status: 405, body: { resultCode: 'error' } };
    var st = profile.state || {}, owner = (_c = st.gameUser) === null || _c === void 0 ? void 0 : _c.userId;
    if (!owner)
        return { status: 409, body: { resultCode: 'error' } };
    var db = daze1109Catalog, keys = Object.keys(db), maxChapter = stamp < '2020/09/07 17:00:00' ? 0 : 9;
    var labels = new Map(keys.map(function (k) { return [db[k].asset, k]; })), quests = new Map(), pids = new Map(), bad = new Set(), locked = new Set(), ss = new Map(), qq = new Map(), pts = new Map(), res = new Map();
    var partial = false;
    keys.forEach(function (k) { return db[k].tiers.forEach(function (q) { return quests.set(q.id, [k, q.rank]); }); });
    var own = function (x) { return x.userId === owner && (x.eventId == null || x.eventId === 1109); }, mark = function (k) { bad.add(k); partial = true; }, pos = function (x) { return Number.isSafeInteger(x) && x > 0; }, ls = function (k) { if (st[k] == null)
        return []; if (Array.isArray(st[k]))
        return st[k]; partial = true; return []; }, norm = function (x) { return String(x || '').normalize('NFKC').replace(/[\s＠@]/g, ''); };
    function duringArea(x,r) { return recordedMapTime(x,stamp,'2020/09/07 17:00:00'); }
    for (var _i = 0, _e = ls('userSectionList'); _i < _e.length; _i++) {
        var w = _e[_i];
        if (!w || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner || !labels.has(w.sectionId))
            continue;
        var k = labels.get(w.sectionId), s = w.section;
        if (!own(w) || s && (s.eventId !== 1109 || s.sectionId !== w.sectionId || s.questType !== 'SINGLERAID' || s.genericIndex !== db[k].i)) {
            mark(k);
            continue;
        }
        // A mixed section cannot grant progress. Keep an explicit area lock.
        if (s && s.userId != null && s.userId !== owner && w.canPlay !== false)
            continue;
        if (ss.has(k)) {
            mark(k);
            continue;
        }
        ss.set(k, w);
        if (w.canPlay === false)
            locked.add(k);
    }
    for (var _f = 0, _g = ls('userQuestBattleList'); _f < _g.length; _f++) {
        var w = _g[_f];
        if (!w || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner || !quests.has(w.questBattleId))
            continue;
        var _h = quests.get(w.questBattleId), k = _h[0], i = _h[1], b = w.questBattle;
        if (!own(w) || b && (b.eventId !== 1109 || b.sectionId !== db[k].asset || b.questBattleId !== w.questBattleId || b.sectionIndex !== i)) {
            mark(k);
            continue;
        }
        // Do not credit a different owner's rank or a conflicting wrapper.
        // Filter before deduplication; a separate saved point still owns its line.
        if (b && b.userId != null && b.userId !== owner ||
            w.sectionId != null && w.sectionId !== db[k].asset || w.sectionIndex != null && w.sectionIndex !== i)
            continue;
        if (qq.has(w.questBattleId)) {
            mark(k);
            continue;
        }
        qq.set(w.questBattleId, w);
    }
    // A historical point can carry its native clear time without a synthetic map status.
    // Require matching, independently owned section and difficulty progress. Do not manufacture NEW or completion.
    var sparseExcluded=kazumiReverseConflicts(ls('userQuestBattleList'),owner,quests);
    function originalDazeClear(w,k,r) {
        if (Object.prototype.hasOwnProperty.call(w,'status') || w.eventId!==1109 || w.userId!==owner)
            return false;
        var s=ss.get(k);
        if (!s || s.canPlay!==true || s.cleared!==true || w.sectionId!=null && w.sectionId!==r.asset)
            return false;
        var proven=false;
        for (var j=0;j<r.tiers.length;j++) {
            var q=qq.get(r.tiers[j].id);
            if (!q) continue;
            if (q.sectionId!=null && q.sectionId!==r.asset || typeof q.cleared!=='boolean' || typeof q.canPlay!=='boolean' || q.cleared && !q.canPlay)
                return false;
            if (q.cleared && q.canPlay) proven=true;
        }
        return proven && (duringArea(w.clearedAt,r) || !sparseExcluded.has(k) && kazumiPendingClear(w,s,r,qq,owner,stamp,'2020/09/07 17:00:00','2020/09/18 14:59:59'));
    }
    var _loop_1 = function (w) {
        var p = w === null || w === void 0 ? void 0 : w.point, k = labels.get(p === null || p === void 0 ? void 0 : p.sectionId);
        if (!k || typeof w.userId === 'string' && w.userId.length > 0 && w.userId !== owner)
            return "continue";
        var r = db[k];
        var logical = p.eventId === 1109 && (r.c === 0 ? p.pointType === 'CHALLENGE' && +p.areaSubNo === r.a : +p.areaNo === r.c && (r.a ? +p.areaSubNo === r.a && ['LARGE', 'SMALL'].includes(p.pointType) : ['BOSS', 'EXTRA_BOSS'].includes(p.pointType)));
        // A mismatched point is not evidence for this player and area. Discard
        // it before indexing, leaving independent visits and locks untouched.
        if (own(w) && logical && pos(w.pointId) && p.pointId === w.pointId &&
            (w.sectionId != null && w.sectionId !== r.asset || p.userId != null && p.userId !== owner) &&
            (w.status === 'NEW' || w.status === 'CLEAR' || originalDazeClear(w,k,r)))
            return "continue";
        if (!own(w) || !logical || !pos(w.pointId) || p.pointId !== w.pointId || pts.has(k) || pids.has(w.pointId) || p.title && !__spreadArray(__spreadArray([], r.jpTitles, true), [r.title], false).some(function (s) { return norm(s) === norm(p.title); }) || (!['CLEAR', 'NEW', 'LOCK', 'HIDE'].includes(w.status) && !originalDazeClear(w,k,r))) {
            if (pids.has(w.pointId))
                mark(pids.get(w.pointId));
            mark(k);
            return "continue";
        }
        pts.set(k, w);
        pids.set(w.pointId, k);
        if (['LOCK', 'HIDE'].includes(w.status))
            locked.add(k);
    };
    for (var _j = 0, _k = ls('userEventSingleRaidPointList'); _j < _k.length; _j++) {
        var w = _k[_j];
        _loop_1(w);
    }
    // Rerun-only: an owned dated clear of a challenge difficulty proves a
    // past visit to its selection, not its area mission or the next challenge.
    var archivedChallengeVisits=new Set();
    function hasChallengeVisit(key,q,r){
        if(r.c!==0 || r.a<1 || r.a>6 || r.asset!==510991+r.a || key!=='C-'+r.a ||
           !q.length || q.length>r.tiers.length || r.tiers.length!==3) return false;
        var seenClear=false,fmt=/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/;
        for(var i=0;i<q.length;i++){
            var v=q[i],b=v.questBattle;
            if(v.userId!==owner || (v.eventId!=null && v.eventId!==1109) ||
               (v.sectionId!=null && v.sectionId!==r.asset) || !b || b.eventId!==1109 ||
               b.sectionId!==r.asset || b.questBattleId!==v.questBattleId || b.questBattleType!=='NORMAL' ||
               (v.sectionIndex!=null && v.sectionIndex!==b.sectionIndex) ||
               !r.tiers.some(function(t){return t.id===v.questBattleId && t.rank===b.sectionIndex;}) ||
               typeof v.cleared!=='boolean' || !Number.isSafeInteger(v.clearCount) || v.clearCount<0 ||
               (Object.prototype.hasOwnProperty.call(v,'canPlay') && typeof v.canPlay!=='boolean'))return false;
            if(!v.cleared){
                if(v.clearCount!==0 || v.firstClearedAt!=null || v.lastClearedAt!=null)return false;
                continue;
            }
            var a=v.firstClearedAt,z=v.lastClearedAt;
            if(v.canPlay===false || !v.clearCount || typeof a!=='string' || typeof z!=='string' ||
               !fmt.test(a) || !fmt.test(z) || a>z || !duringArea(a,r) || !duringArea(z,r))return false;
            seenClear=true;
        }
        return seenClear;
    }
    for (var _l = 0, keys_1 = keys; _l < keys_1.length; _l++) {
        var k = keys_1[_l];
        if (bad.has(k) || locked.has(k) || db[k].c > maxChapter)
            continue;
        var r = db[k], p = pts.get(k), s = ss.get(k), q = r.tiers.map(function (v) { return qq.get(v.id); }).filter(Boolean);
        if (p && !p.status && !duringArea(p.clearedAt,r)) {
            if (!kazumiPriorAccess(s,q,r,duringArea)) continue;
            // Keep the collision checks above, never the future ID or dialogue.
            p = null;
        }
        var savedRanks = q, isOwned = !!p || (s === null || s === void 0 ? void 0 : s.canPlay) === true && q.some(function (x) { return x.canPlay === true || x.cleared === true; });
        if (isOwned && !partial && !sparseExcluded.has(k)) {
            var shownRanks=kazumiEarlierRanks(q,r,owner,1109,stamp,'2020/09/07 17:00:00',true);
            if(shownRanks)q=shownRanks;
        }
        if (r.a===0 && !isOwned && !partial && !pts.has(k) && !ss.has(k) && !sparseExcluded.has(k)) {
            var visit=kazumiBossVisit(k,r,q,owner,1109,stamp,'2020/09/07 17:00:00','2020/09/18 14:59:59');
            if (visit) { res.set(k,visit); continue; }
        }
        if (!isOwned) {
            if (partial || p || s || sparseExcluded.has(k)) continue;
            var pastRanks=kazumiEarlierRanks(q,r,owner,1109,stamp,'2020/09/07 17:00:00');
            if (pastRanks && pastRanks.length) {q=pastRanks;if(r.c===0)archivedChallengeVisits.add(k);}
            else if (hasChallengeVisit(k,q,r)) archivedChallengeVisits.add(k);
            else if (!kazumiSparseOrdinaryClear(q,r,1109,duringArea)) continue;
        }
        if (!p && !s) {
            q=kazumiUncontestedRanks(q,'2020/09/07 17:00:00','2020/09/18 14:59:59');
            if (!q.some(function(x){return x.cleared===true;})) continue;
        }
        if (p || s) {
            var at = kazumiOwnedAt(p,s,q,savedRanks,stamp,'2020/09/07 17:00:00','2020/09/18 14:59:59');
            if (!at) continue;
            p=at.point; s=at.section; q=at.ranks;
            // Neither map row existed yet. A later row must not turn
            // an independently dated boss visit into an area clear.
            if (!p && !s && r.a===0 && !partial && !sparseExcluded.has(k)) {
                var earlierBoss=kazumiBossVisit(k,r,q,owner,1109,stamp,'2020/09/07 17:00:00','2020/09/18 14:59:59');
                if (earlierBoss) { res.set(k,earlierBoss); continue; }
            }
            // If only an older rank survives, apply the same challenge
            // boundary as for a save with no point or section at all.
            if(r.c===0&&!p&&!s)archivedChallengeVisits.add(k);
        }
        var point = p === null || p === void 0 ? void 0 : p.point;
        var o = { label: k, sectionId: r.asset, pointId: (_d = p === null || p === void 0 ? void 0 : p.pointId) !== null && _d !== void 0 ? _d : null, done: duringArea(p === null || p === void 0 ? void 0 : p.completedAt,r), cleared: (p === null || p === void 0 ? void 0 : p.status) === 'CLEAR' || duringArea(p === null || p === void 0 ? void 0 : p.clearedAt,r) || (s === null || s === void 0 ? void 0 : s.cleared) === true || q.some(function (x) { return x.cleared === true; }), clearedQuests: q.filter(function (x) { return x.cleared === true; }).map(function (x) { return x.questBattleId; }) };
        tierStars(o,q,stamp,true);
        if (point) {
            o.type = point.pointType;
            if (typeof point.displayCharaName === 'string' && point.displayCharaName.trim() || typeof point.displayCharaMessage === 'string' && point.displayCharaMessage.trim())
                o.pair = [String(point.displayCharaName || '').slice(0, 256), String(point.displayCharaMessage || '').slice(0, 8192)];
            if (Number.isSafeInteger(p.missionCount) && p.missionCount >= 0)
                o.count = p.missionCount;
            if (pos(point.missionRequiredCount) && ['ENEMY_COUNT', 'TOTAL_DAMAGE', 'BOSS_HP', 'MAGIA_COUNT'].includes(point.missionType))
                o.goal = [r.a ? point.missionType : 'BOSS_HP', point.missionRequiredCount];
        }
        res.set(k, o);
    }
    var points = [];
    var _loop_2 = function (k) {
        var r = db[k];
        if (!maxChapter || r.c > maxChapter || locked.has(k) || bad.has(k))
            return "continue";
        var p = res.get(k);
        var implied = false;
        if (!partial && !p) {
            if (r.c === 0) {
                var prev = res.get(r.a === 1 ? '9-BOSS' : 'C-' + (r.a - 1));
                implied = !!prev && !archivedChallengeVisits.has(prev.label) && (prev.cleared || r.a === 1 && prev.done);
            }
            else if (r.c === 9) {
                implied = false;
            }
            else if (k === '1-1')
                implied = true;
            else if (!r.a)
                implied = [1, 2, 3, 4].every(function (a) { var _a; return (_a = res.get(r.c + '-' + a)) === null || _a === void 0 ? void 0 : _a.done; });
            else {
                var prev = res.get(r.a === 1 ? (r.c - 1) + '-4' : r.c + '-' + (r.a - 1));
                implied = !!prev && (prev.done || prev.cleared);
            }
        }
        if (p || implied)
            points.push(p || { label: k, sectionId: r.asset, state: 'progress' });
    };
    for (var _m = 0, keys_2 = keys; _m < keys_2.length; _m++) {
        var k = keys_2[_m];
        _loop_2(k);
    }
    return { status: 200, body: { resultCode: 'success', currentTime: stamp, offlineDaze1109: { eventId: 1109, schema: 'daze-rerun/1', maxChapter: maxChapter, partial: partial, points: points } } };
}

 return {displayDaze1109:displayDaze1109,displayDaze1008:displayDaze1008,displayCross1023:displayCross1023,display1072:display1072,cross1072Form:cross1072Form,cross1072Party:cross1072Party,cross1072Slice:cross1072Slice,cross1072Context:cross1072Context,bell1061SecondForm:bell1061SecondForm,bell1061SecondContext:bell1061SecondContext,bell1061SecondParty:bell1061SecondParty,bell1061Form:bell1061Form,bell1061Slice:bell1061Slice,display1061:display1061,display1015:display1015,rebel1065Context:rebel1065Context,rebel1065Allowed:rebel1065Allowed,prepare1065Party:prepare1065Party,display1065:display1065,rebelFirstAdmitted:rebelFirstAdmitted,prepare1101Party:prepare1101Party,display1101:display1101,display1122:display1122,display1075:display1075,nanohaEncounter:nanohaEncounter,rerun1096Opening:rerun1096Opening,nanoha1096Slice:nanoha1096Slice,rerun1096Second:rerun1096Second,rerun1096Area21:rerun1096Area21,prepare1063Party:prepare1063Party,display1063:display1063,display1096:display1096,display1102:display1102,display1158:display1158,display1123:display1123,display1129:display1129,project:project,dispatch:dispatch,archiveCatalog:archiveCatalog,route:ROUTE};
}));
