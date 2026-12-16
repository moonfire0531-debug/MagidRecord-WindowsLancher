/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./native-display-aliases'),require('./profiles'),require('./ap'),require('./content-clock'));
 else root.MagiaOfflineEventTower=factory(root.MagiaNativeDisplayAliases,root.MagiaOfflineProfiles,root.MagiaOfflineAP,root.MagiaOfflineContentClock);
}(this,function(displayAliases,profiles,ap,clock){
 'use strict';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function check(v,e){if(!v)throw Error('tower_'+e);}
 function nat(n){check(typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<=2147483647,'invalid_quantity');return n;}
 function all(c){return c.eventTower&&c.eventTower.events||{};}
 function forQuest(c,id){var es=all(c),keys=Object.keys(es);for(var i=0;i<keys.length;i++)if(es[keys[i]].questIds.indexOf(id)>=0)return es[keys[i]];return null;}
 function active(c,time){var es=all(c),rows=Object.keys(es).map(function(k){return es[k];}).filter(function(e){return time>=clock.towerStartAt(e.event)&&time<=e.event.endAt;});check(rows.length<=1,'ambiguous_period');return rows[0]||null;}
 function balance(p,e){var rows=(p.state.userItemList||[]).filter(function(r){return r.itemId===e.keyRule.itemId;});check(rows.length<=1,'duplicate_key_balance');if(!rows.length)return null;var r=rows[0];check(r.userId===p.state.gameUser.userId&&(!r.environmentId||r.environmentId==='COMMON'),'foreign_key_balance');nat(r.quantity);return r;}
 function ledger(p,e){var h=p.towerHistory;if(!h)return null;check(h.version===1&&h.userId===p.state.gameUser.userId&&h.periods&&typeof h.periods==='object'&&!Array.isArray(h.periods),'history_identity');var r=h.periods[e.calendarKey];if(!r)return null;check(r.version===1&&r.userId===h.userId&&r.eventId===e.event.eventId&&r.calendarKey===e.calendarKey&&['UNCLAIMED','CLAIMED','LEGACY_RETAINED'].indexOf(r.initialState)>=0,'period_identity');nat(r.earnedKeys);nat(r.spentKeys);gameoverLedger(r,e);return r;}
 function ensure(p,e){var r=ledger(p,e);if(r)return r;var uid=p.state.gameUser.userId,old=balance(p,e),prior=(p.state.userQuestBattleList||[]).some(function(q){return q.userId===uid&&e.questIds.indexOf(q.questBattleId)>=0&&(q.cleared===true||q.clearCount>0||q.rewardDone===true);});if(!p.towerHistory)p.towerHistory={version:1,userId:uid,periods:{}};r={version:1,userId:uid,eventId:e.event.eventId,calendarKey:e.calendarKey,initialState:old||prior?'LEGACY_RETAINED':'UNCLAIMED',earnedKeys:0,spentKeys:0};p.towerHistory.periods[e.calendarKey]=r;return r;}
 function addKeys(p,e,amount,stamp){nat(amount);var row=balance(p,e);if(!row){row={userId:p.state.gameUser.userId,itemId:e.keyRule.itemId,environmentId:'COMMON',quantity:0,total:0,createdAt:stamp};p.state.userItemList.push(row);}row.quantity=nat(row.quantity+amount);return row;}
 // The 1035 rerun reuses native story IDs for live play but not the native
 // challenge IDs. Only an edition-dated story witness may restrict live input:
 // local settlements use a wall clock even when the content clock is in 2018.
 function ren1035NativeLevel(r,e,time,archive){
  if(!r||r.cleared!==true)return 0;
  var f=r.firstClearedAt,l=r.lastClearedAt,start='2018/09/10 16:00:00',end=e.event.endAt;
  if(r.clearCount===0||r.canPlay===false)return 0;
  if(f==null&&l==null)return 2;
  function dated(v){return typeof v==='string'&&v>=start&&v<=end;}
  if(!archive&&!dated(f)&&!dated(l))return 2;
  try{if(f!=null)clock.parse(f);if(l!=null)clock.parse(l);}catch(invalid){return 0;}
  if(r.clearCount===0||r.canPlay===false||f!=null&&(f<start||f>time)||l!=null&&l<start||
     f!=null&&l!=null&&(f>l||f!==l&&r.clearCount===1))return 0;
  if(l==null)return r.clearCount===1?2:1;
  return l<=time?2:f==null?0:1;
 }
 function ren1035Level(r,e,time,archive){
  var nativeLevel=ren1035NativeLevel(r,e,time,archive),w=r&&r.cn1035LocalSelection;
  if(!nativeLevel||archive||!w||w.edition!==1035||w.quest!==r.questBattleId||w.user!==r.userId||
     w.firstWall!==r.firstClearedAt||typeof w.firstWall!=='string'||typeof w.firstAt!=='string')return nativeLevel;
  function date35(v){if(typeof v!=='string')return false;try{return clock.format(clock.parse(v))===v;}catch(bad){return false;}}
  if(!date35(w.firstAt)||!date35(w.minAt)||!date35(w.maxAt)||w.minAt>w.firstAt||w.firstAt>w.maxAt||
      typeof w.seen!=='number'||w.seen<1||w.seen%1!==0||typeof r.clearCount!=='number'||w.seen>r.clearCount)return nativeLevel;
  var complete=w.lastWall===r.lastClearedAt&&w.seen===r.clearCount;
  // No first-win backfill for an old save. A repeat in an older client does
  // not supply a time: retain the proven first but withhold later aggregates.
  if(time<w.minAt)return 0;
  return Math.min(nativeLevel,complete&&time>=w.maxAt?2:1);
 }
 function ren1035HeaderLater(r,e,time,archive){
  if(!r||r.cleared!==true||r.clearedAt==null)return false;
  var v=r.clearedAt;if(!archive&&(typeof v!=='string'||v<'2018/09/10 16:00:00'||v>e.event.endAt))return false;
  try{clock.parse(v);}catch(invalid){return true;}
  return v<'2018/09/10 16:00:00'||v>time;
 }
 function ren1035AsOf(p,e,time){
  if(!e||e.event.eventId!==1035||e.calendarKey!=='timeline-386'||e.event.eventType!=='TOWER'||
     e.event.startAt!=='2018/09/10 15:10:00'||e.event.endAt!=='2018/09/18 14:59:59'||!e.challenge||e.challenge.sectionId!==19010350)return null;
  var prereq=(e.sectionPrerequisites||{})['19010350'];if(!prereq||prereq.length!==15||prereq[14]!==5035035)return null;
  var s=p.state,u=s.gameUser.userId,levels={},hold=false,header=false,adjust=false;
  (s.userSectionList||[]).forEach(function(r){if(r.userId===u&&r.sectionId===503501&&ren1035HeaderLater(r,e,time,false))header=hold=adjust=true;});
  (s.userQuestBattleList||[]).forEach(function(r){var id=r.questBattleId;
   if(r.userId!==u||prereq.indexOf(id)<0||r.cleared!==true)return;
   var index=prereq.indexOf(id)+1;
   function agrees(v){return v&&typeof v==='object'&&!Array.isArray(v)&&
    (v.userId===undefined||v.userId===u)&&(v.questBattleId===undefined||v.questBattleId===id)&&
    (v.sectionId===undefined||v.sectionId===503501)&&(v.sectionIndex===undefined||v.sectionIndex===index)&&
    (v.eventId===undefined||v.eventId===1035);}
   var level=agrees(r)&&(r.questBattle===undefined||agrees(r.questBattle))?ren1035Level(r,e,time,false):0;
   if(header&&id===5035035&&r.firstClearedAt==null&&r.lastClearedAt==null)level=0;
   if(level!==2){levels[id]=level;adjust=true;if(!level)hold=true;}
  });
  return adjust?{levels:levels,hold:hold,header:header}:null;
 }
 function ren1035DisplayRow(row,level){
  if(level==null)return row;
  var v={};Object.keys(row).forEach(function(k){v[k]=row[k];});
  ['missionStatus1','missionStatus2','missionStatus3','lastClearedAt','maxDamage','clearCount','rewardDone'].forEach(function(k){delete v[k];});
  if(!level){v.cleared=false;delete v.firstClearedAt;}
  return v;
 }
 // The current client uses local story battle IDs for these three editions.
 // Native imports and saves without a dated win remain on their old path.
 function timedStoryRule(e){
  if(!e||!e.event||e.event.eventType!=='TOWER'||!e.challenge||!e.keyRule)return null;
  var id=e.event.eventId,k=id===1003?'timeline-353':id===1007?'timeline-358':id===1036?'timeline-387':null;
  if(!k||e.calendarKey!==k||e.keyRule.itemId!=='EVENT_TOWER_'+id+'_KEY')return null;
  var sec=19000000+id*10,cs=sec+1,need=id===1036?14:10,ids=(e.sectionPrerequisites||{})[cs];
  if(!Array.isArray(ids)||ids.length!==need||e.challenge.sectionId!==cs||!e.sectionIds||e.sectionIds[0]!==sec)return null;
  for(var i=0;i<need;i++)if(ids[i]!==sec*10+i+1)return null;
  return {id:id,section:sec,challenge:cs,ids:ids};
 }
 // A paid challenge win is a separate event from the story gate opening.
 // Only the four retained original challenge chains qualify. Never synthesize an old save's win time.
 function challengeRule(c,e){
  if(!e||!e.event||!e.challenge||!e.keyRule||e.event.eventType!=='TOWER'||e.challenge.enabled!==true)return null;
  var eid=e.event.eventId,spec={1003:['timeline-353',19010031,1901003001],1007:['timeline-358',19010071,1901007001],1035:['timeline-386',19010350,1901035001],1036:['timeline-387',19010361,1901036001]}[eid];
  if(!spec||e.calendarKey!==spec[0]||e.challenge.sectionId!==spec[1]||e.keyRule.itemId!=='EVENT_TOWER_'+eid+'_KEY')return null;
  var ids=(e.questIds||[]).filter(function(id){var q=c.tables.questBattle[id];return q&&q.sectionId===spec[1];});
  if(ids.length!==10||ids[0]!==spec[2])return null;
  for(var i=0;i<ids.length;i++){var id=ids[i],q=c.tables.questBattle[id],prev=(e.questPrerequisites||{})[id]||[];
   if(q.questBattleId!==id||q.sectionIndex!==i+1||prev.length!==(i?1:0)||(i&&prev[0]!==ids[i-1]))return null;
  }
  return {section:spec[1],ids:ids};
 }
 function challengeSelectionAt(p,e,c,time){
  if(p.kind==='full-unlock')return null;
  var l=ledger(p,e),tab=l&&l.challengeSelectionWins;
  if(!tab||typeof tab!=='object'||Array.isArray(tab))return null;
  var rule=challengeRule(c,e);if(!rule)return null;
  var view={rule:rule,levels:{},through:rule.ids.length},change=false;
  (p.state.userQuestBattleList||[]).forEach(function(r){
   var id=r.questBattleId,i=rule.ids.indexOf(id);
   if(i<0||r.userId!==p.state.gameUser.userId||!validStoryWin(tab[id],r,e))return;
   var w=tab[id];
   if(!w.inside||time<w.min){view.levels[id]=0;view.through=Math.min(view.through,i);change=true;}
   else if(w.inside<w.seen||time<w.max){view.levels[id]=1;change=true;}
  });return change?view:null;
 }
 function challengeBlocked(v,id){return !!v&&v.rule.ids.indexOf(id)>v.through;}
 function challengeMenuAt(body,v){
  if(!v)return body;
  body.userQuestBattleList=body.userQuestBattleList.filter(function(r){return !challengeBlocked(v,r.questBattleId);}).map(function(r){return ren1035DisplayRow(r,v.levels[r.questBattleId]);});
  if(v.through<v.rule.ids.length)body.userSectionList=body.userSectionList.map(function(r){
   if(r.sectionId!==v.rule.section||r.cleared!==true)return r;var s=Object.assign({},r);s.cleared=false;delete s.clearedAt;return s;});
  return body;
 }
 function validStoryWin(w,r,e){
  if(!w||!r||!r.cleared||w.id!==r.questBattleId||w.firstWall!==r.firstClearedAt||w.lastWall!==r.lastClearedAt||
     typeof w.firstWall!=='string'||typeof w.lastWall!=='string'||w.seen!==r.clearCount||!(w.seen>0)||w.seen%1!==0||
     typeof w.inside!=='number'||w.inside%1!==0||w.inside<0||w.inside>w.seen)return false;
  if(!w.inside)return w.min===null&&w.max===null;
  try{return clock.format(clock.parse(w.min))===w.min&&clock.format(clock.parse(w.max))===w.max&&
    w.min>=e.event.startAt&&w.max<=e.event.endAt&&w.min<=w.max;}catch(bad){return false;}
 }
 function rememberStoryWin(before,after,c,s,at){
  var t=s.tower;if(!t||t.debited!==true||typeof at!=='function')return;
  var e=all(c)[t.eventId],rule=timedStoryRule(e),q=s.quest,id=q&&q.questBattleId;
  if(!e||!q)return;
  var bucket='storySelectionWins';
  if(!rule||q.sectionId!==rule.section||rule.ids.indexOf(id)<0){rule=challengeRule(c,e);bucket='challengeSelectionWins';}
  if(!rule||before.kind==='full-unlock'||t.calendarKey!==e.calendarKey||t.itemId!==e.keyRule.itemId||
     !q||q.sectionId!==rule.section||rule.ids.indexOf(id)<0)return;
  var uid=before.state.gameUser.userId,own=function(p){return (p.state.userQuestBattleList||[]).filter(function(x){return x.userId===uid&&x.questBattleId===id;});};
  var old=own(before),rows=own(after),hist=ledger(after,e);
  if(!hist||old.length>1||rows.length!==1)return;
  var r=rows[0],o=old[0],tab=hist[bucket];
  if(r.cleared!==true||typeof r.lastClearedAt!=='string'||(tab!==undefined&&(!tab||typeof tab!=='object'||Array.isArray(tab))))return;
  var w=tab&&tab[id],time=at();
  if(!w&&r.clearCount===1&&r.firstClearedAt===r.lastClearedAt&&(!o||(!o.cleared&&!o.clearCount&&!o.firstClearedAt&&!o.lastClearedAt))){
    if(!tab)tab=hist[bucket]={};
    tab[id]=w={id:id,firstWall:r.firstClearedAt,lastWall:r.lastClearedAt,seen:0,inside:0,min:null,max:null};
  }else if(!validStoryWin(w,o,e)||r.clearCount!==w.seen+1||r.firstClearedAt!==w.firstWall)return;
  w.seen++;w.lastWall=r.lastClearedAt;
  if(time>=e.event.startAt&&time<=e.event.endAt){w.inside++;if(w.min===null||time<w.min)w.min=time;if(w.max===null||time>w.max)w.max=time;}
 }
 function storySelectionAt(p,e,time){
  var rule=timedStoryRule(e);if(!rule||p.kind==='full-unlock')return null;
  var l=ledger(p,e),tab=l&&l.storySelectionWins;
  if(!tab||typeof tab!=='object'||Array.isArray(tab))return null;
  var h={rule:rule,levels:{},hold:false},change=false;
  (p.state.userQuestBattleList||[]).forEach(function(r){var id=r.questBattleId;
   if(r.userId!==p.state.gameUser.userId||rule.ids.indexOf(id)<0||!validStoryWin(tab[id],r,e))return;
   var w=tab[id];if(!w.inside||time<w.min){h.levels[id]=0;h.hold=change=true;}
   else if(w.inside<w.seen||time<w.max){h.levels[id]=1;change=true;}
  });return change?h:null;
 }
 function storyBlocks(h,e,q){
  if(!h||!q)return false;
  if(q.sectionId===h.rule.challenge&&h.hold)return true;
  return ((e.questPrerequisites||{})[q.questBattleId]||[]).some(function(id){return h.levels[id]===0;});
 }
 function storyMenuAt(body,h,e,c){
  if(!h)return body;
  body.userQuestBattleList=body.userQuestBattleList.filter(function(r){return !storyBlocks(h,e,c.tables.questBattle[r.questBattleId]);}).map(function(r){return ren1035DisplayRow(r,h.levels[r.questBattleId]);});
  body.userSectionList=body.userSectionList.filter(function(r){return !(h.hold&&r.sectionId===h.rule.challenge);}).map(function(r){
   if(!h.hold||r.sectionId!==h.rule.section||r.cleared!==true)return r;
   var v=Object.assign({},r);v.cleared=false;delete v.clearedAt;return v;
  });return body;
 }

 function sectionPlayable(p,e,id,c){if(e.challenge&&e.challenge.sectionId===id&&e.challenge.enabled===false)return false;var gates=e.sectionPrerequisites||{},ids=gates[String(id)];if(!ids)return true;var s=p.state,uid=s.gameUser.userId;return s.user.tutorialId==='TU997'&&(((e.event.eventId===1003||e.event.eventId===1007||e.event.eventId===1036)&&e.sectionIds.indexOf(id)>=0&&p.kind==='full-unlock'&&p.provenance&&p.provenance.sourceKind==='local_full_unlock_v1'&&profiles.fullAccess(s,c))||ids.every(function(qid){var rows=s.userQuestBattleList.filter(function(r){return r.questBattleId===qid;});return rows.length===1&&rows[0].userId===uid&&rows[0].cleared===true;}));}
 function questPlayable(p,e,id,c){if(e.questEntryEnabled&&e.questEntryEnabled[String(id)]===false)return false;var ids=e.questPrerequisites&&e.questPrerequisites[String(id)];if(!ids)return true;var s=p.state,uid=s.gameUser.userId;return ((e.event.eventId===1003||e.event.eventId===1007||e.event.eventId===1036)&&e.questIds.indexOf(id)>=0&&p.kind==='full-unlock'&&p.provenance&&p.provenance.sourceKind==='local_full_unlock_v1'&&profiles.fullAccess(s,c))||ids.every(function(qid){var rs=s.userQuestBattleList.filter(function(r){return r.questBattleId===qid;});return rs.length===1&&rs[0].userId===uid&&rs[0].cleared===true;});}
 function project(p,c,time,findQuest){var e=active(c,time)||p.battleSession&&forQuest(c,p.battleSession.quest&&p.battleSession.quest.questBattleId);if(!e)return p;ledger(p,e);balance(p,e);var s=p.state,uid=s.gameUser.userId;
  e.sectionIds.forEach(function(id){var list=s.userSectionList,rs=list.filter(function(r){return r.sectionId===id;});check(rs.length<=1,'duplicate_section');if(rs.length){check(rs[0].userId===uid,'foreign_section');if(e.sectionPrerequisites&&e.sectionPrerequisites[String(id)])rs[0].canPlay=sectionPlayable(p,e,id,c);}else list.push({userId:uid,sectionId:id,canPlay:s.user.tutorialId==='TU997'&&sectionPlayable(p,e,id,c),cleared:false,createdAt:e.event.startAt});});
  e.questIds.forEach(function(id){var list=s.userQuestBattleList,rs=findQuest?findQuest(list,id):list.filter(function(r){return r.questBattleId===id;});check(rs.length<=1,'duplicate_quest');if(rs.length)check(rs[0].userId===uid,'foreign_quest');else list.push({userId:uid,questBattleId:id,cleared:false,clearCount:0,rewardDone:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR',createdAt:e.event.startAt});});return p;
 }
 function join(saved,c,time,stamp){var e=active(c,time);check(e,'outside_period');check(saved.profile.state.user.tutorialId==='TU997','tutorial_required');var old=ledger(saved.profile,e);if(saved.profile.battleSession||saved.profile.scene0Session||old&&old.initialState!=='UNCLAIMED')return {profile:saved.profile,changed:false};var p=clone(saved.profile),r=ensure(p,e);if(r.initialState==='UNCLAIMED'){addKeys(p,e,e.keyRule.initialQuantity,stamp);r.initialState='CLAIMED';r.initialGranted=e.keyRule.initialQuantity;}return {profile:p,changed:true};}
 function acquisition(c,e){
  var labels={MAIN:'主线剧情',SUB:'支线剧情',CHARA:'魔法少女剧情',COSTUME:'服装剧情',COMPOSE:'强化结界',MATERIAL:'觉醒结界',ENHANCEMENT_AROUSAL:'觉醒强化结界'},source=e.keyRule.earningQuestTypes,available={},missing=[],names=[];
  Object.keys(c.battle.quests).forEach(function(id){var d=c.battle.quests[id],q=c.tables.questBattle[id],s=q&&c.tables.section[q.sectionId];if(s&&d.native&&d.native.waveList&&d.native.waveList.length)available[s.questType]=true;});
  source.forEach(function(t){if(labels[t]){if(available[t]){if(names.indexOf(labels[t])<0)names.push(labels[t]);}else if(missing.indexOf(labels[t])<0)missing.push(labels[t]);}});
  var message=names.length?'活动期间，可通过通关'+names.join('、')+'获得关卡所需道具。离线版首通免 AP 的战斗按通常 AP 发放门票，原本不消耗 AP 的关卡不发。':'请查看活动玩法说明了解关卡所需道具的获取方式。';
  if(e.keyRule.initialQuantity>0)message+='首次进入本期活动赠送 '+e.keyRule.initialQuantity+' 个，仅发放一次。';
  return {policy:'offline-event-key-acquisition-v1',eventId:e.event.eventId,itemId:e.keyRule.itemId,sourceQuestTypes:source.slice(),availableQuestTypes:source.filter(function(t){return !!available[t];}),initialQuantity:e.keyRule.initialQuantity,message:message};
 }
 function page(p,c,time,body){var e=active(c,time);check(e,'outside_period');var hist=ren1035AsOf(p,e,time);body.cnOfflineQuestItemAcquisition=acquisition(c,e);if(e.event.eventId===1036)body.cnOfflineTower1036Challenge=!!e.challenge&&e.challenge.enabled===true&&e.challenge.policy==='guide-tower1036-challenges-v1';if(e.event.eventId===1003)body.cnOfflineTower1003Challenge=!!e.challenge&&e.challenge.enabled===true&&e.challenge.policy==='guide-tower1003-challenges-v1';if(e.event.eventId===1007)body.cnOfflineTower1007Challenge=!!e.challenge&&e.challenge.enabled===true&&e.challenge.policy==='guide-tower1007-challenge-first5-v1';body.eventList=(body.eventList||[]).filter(function(x){return x.eventType!=='TOWER';}).concat([clone(e.event)]);body.userSectionList=(body.userSectionList||[]).filter(function(r){return !(hist&&hist.hold&&r.sectionId===19010350)&&e.sectionIds.indexOf(r.sectionId)>=0&&sectionPlayable(p,e,r.sectionId,c);});body.userQuestBattleList=(body.userQuestBattleList||[]).filter(function(r){var q=c.tables.questBattle[r.questBattleId];return e.questIds.indexOf(r.questBattleId)>=0&&q&&!(hist&&hist.hold&&q.sectionId===19010350)&&sectionPlayable(p,e,q.sectionId,c)&&questPlayable(p,e,r.questBattleId,c);});if(hist){body.userQuestBattleList=body.userQuestBattleList.map(function(r){return ren1035DisplayRow(r,hist.levels[r.questBattleId]);});if(hist.hold)body.userSectionList=body.userSectionList.map(function(r){if(r.sectionId!==503501||r.cleared!==true)return r;var v={};Object.keys(r).forEach(function(k){v[k]=r[k];});v.cleared=false;delete v.clearedAt;return v;});}if(e.event.eventId===1035)body.userQuestBattleList=body.userQuestBattleList.map(function(r){if(!r.cn1035LocalSelection)return r;var v={};Object.keys(r).forEach(function(k){if(k!=='cn1035LocalSelection')v[k]=r[k];});return v;});return challengeMenuAt(storyMenuAt(body,storySelectionAt(p,e,time),e,c),challengeSelectionAt(p,e,c,time));}
 // Guard a cached tower link before dispatching even the no-NPC support path.
 function admitSupport(p,c,params,time){
  var e=all(c)[1035],id=Number(params._offlineSupportQuestId);
  if(!e||e.questIds.indexOf(id)<0||clock.towerStartAt(e.event)===e.event.startAt)return;
  if(p.battleSession&&p.battleSession.quest.questBattleId===id)return;
  check(time>=clock.towerStartAt(e.event),'outside_period');
 }
 function admit(p,c,params,time){var e=forQuest(c,params.questBattleId);if(!e)return;if(p.battleSession&&p.battleSession.quest.questBattleId===params.questBattleId)return;check(active(c,time)===e,'outside_period');check(params.deckType>=11&&params.deckType<=19,'deck_required');var q=c.tables.questBattle[params.questBattleId],b=balance(p,e);var hist=q&&q.sectionId===19010350?ren1035AsOf(p,e,time):null;check(!(hist&&hist.hold)&&q&&!challengeBlocked(challengeSelectionAt(p,e,c,time),q.questBattleId)&&!storyBlocks(storySelectionAt(p,e,time),e,q)&&sectionPlayable(p,e,q.sectionId,c)&&questPlayable(p,e,params.questBattleId,c),'challenge_prerequisite');check(b&&b.quantity>=q.needItemNum,'insufficient_key');}
 function transaction(before,tr,c,params,path,time,hydrate){var s=tr.profile.battleSession;if(!s)return;
  // Current native/get may migrate a retained continuation snapshot. Its already
  // published response has keys/display frozen; never debit or append them again.
  if(path==='/magica/api/quest/native/get'&&before.battleSession&&before.battleSession.nativeResponse)return;
  if(path==='/magica/api/quest/start'){
   var e=forQuest(c,s.quest.questBattleId);if(e){ensure(tr.profile,e);s.tower={calendarKey:e.calendarKey,eventId:e.event.eventId,itemId:e.keyRule.itemId,quantity:s.quest.needItemNum,debited:false};}
   else {e=active(c,time);var sec=c.tables.section[s.quest.sectionId];if(e&&sec&&e.keyRule.earningQuestTypes.indexOf(sec.questType)>=0){
    var basis=ap.ticketBasis(s,sec);if(!basis)return;
    var bonus=equipmentBonus(s,c,e),base=nat(basis*e.keyRule.earnPerUsedAP),r={calendarKey:e.calendarKey,eventId:e.event.eventId,quantity:nat(base+bonus.quantity),baseQuantity:base,equipmentBonus:bonus};
    if(s.usedAp>0)s.towerKeyEarning=r;
    else {
     // A normal drop code is understood by older settlement implementations too.
     // An old in-flight fight has no such code and is never retroactively priced.
     if(!s.rewardPlan)return;
     ensure(tr.profile,e);r.itemId=e.keyRule.itemId;s.firstFreeTowerKeys=r;
     s.rewardPlan.dropRewards.push('ITEM_'+e.keyRule.itemId+'_'+r.quantity);
    }
   }}
  }else if(path==='/magica/api/quest/native/get'&&s.tower){
   var e=forQuest(c,s.quest.questBattleId),r=s.tower;check(e&&r.calendarKey===e.calendarKey&&r.eventId===e.event.eventId&&r.itemId===e.keyRule.itemId&&r.quantity===s.quest.needItemNum&&r.debited===false,'frozen_cost_contract');var b=balance(tr.profile,e);check(b&&b.quantity>=nat(r.quantity),'insufficient_key');b.quantity-=r.quantity;r.debited=true;var l=ensure(tr.profile,e);l.spentKeys=nat(l.spentKeys+r.quantity);tr.body.webData.userItemList=(tr.body.webData.userItemList||[]).filter(function(x){return x.itemId!==r.itemId;}).concat(hydrate('userItemList',[b],c));s.nativeResponse=clone(tr.body);
  }else if(path==='/magica/api/quest/native/get'&&s.firstFreeTowerKeys&&s.firstFreeTowerKeys.equipmentBonus.quantity){
   var row=tr.body.webData.userQuestBattleResultList[0];appendFreeBonus(s,c,row);s.record.dropRewardCodes=row.dropRewardCodes;s.nativeResponse=clone(tr.body);
  }else if(path==='/magica/api/quest/native/get'&&s.towerKeyEarning&&s.towerKeyEarning.equipmentBonus){earningDisplay(s,c,tr.body.webData.userQuestBattleResultList[0]);s.record.dropRewardCodes=tr.body.webData.userQuestBattleResultList[0].dropRewardCodes;s.nativeResponse=clone(tr.body);}
 }

 // A prior R6 native/get can publish LOTTERY without understanding the frozen
 // Tower cost marker. Recover only that coherent unpaid snapshot, at the same
 // atomic result commit; never replay native/get, initial grants or rewards.
 function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(function(k){return JSON.stringify(k)+':'+canonical(x[k]);}).join(',')+'}';return JSON.stringify(x);}
 function recoveryLedger(row,e){
  var rs=row.costRecoveries;if(rs===undefined)return {};check(rs&&typeof rs==='object'&&!Array.isArray(rs),'recovery_ledger_schema');
  Object.keys(rs).forEach(function(id){var r=rs[id];check(r&&r.version===1&&r.policy==='r6-lottery-uncommitted-tower-item-v1'&&r.battleId===id&&r.userId===row.userId&&r.eventId===e.event.eventId&&r.calendarKey===e.calendarKey&&r.itemId===e.keyRule.itemId&&e.questIds.indexOf(r.questBattleId)>=0,'recovery_receipt_identity');check(nat(r.quantity)>0&&nat(r.balanceBefore)-nat(r.balanceAfter)===r.quantity&&nat(r.spentAfter)-nat(r.spentBefore)===r.quantity&&r.spentAfter<=row.spentKeys,'recovery_receipt_amount');});return rs;
 }
 function costSettlementContract(before,after,c,params,paid){
  var s=before.battleSession,t=s&&s.tower,uid=before.state.gameUser.userId,e=s&&forQuest(c,s.quest&&s.quest.questBattleId),q=e&&c.tables.questBattle[s.quest.questBattleId];
  check(e&&({1003:'timeline-353',1007:'timeline-358',1035:'timeline-386',1036:'timeline-387'})[e.event.eventId]===e.calendarKey&&e.routesEnabled===true&&e.event.eventType==='TOWER'&&q&&t&&t.debited===paid&&t.calendarKey===e.calendarKey&&t.eventId===e.event.eventId&&t.itemId===e.keyRule.itemId&&t.quantity===q.needItemNum&&q.consumeType==='ITEM'&&q.useItemId===t.itemId&&s.quest.needItemNum===t.quantity&&s.quest.useItemId===t.itemId,'recovery_cost_identity');
  check(s.formatVersion===1&&!s.kind&&s.phase==='LOTTERY'&&typeof s.id==='string'&&/^offline-(new|progress|full)-[0-9]+$/.test(s.id)&&params.userQuestBattleResultId===s.id&&before.state.gameUser.userQuestBattleResultId===s.id&&s.usedAp===0,'recovery_pending_identity');
  var r=s.record,start=s.startResponse&&s.startResponse.userQuestBattleResultList,web=s.nativeResponse&&s.nativeResponse.webData,rows=web&&web.userQuestBattleResultList;
  check(r&&r.id===s.id&&r.userId===uid&&r.questBattleId===q.questBattleId&&r.questBattleStatus==='LOTTERY'&&r.usedAp===0&&start&&start.length===1&&start[0].id===s.id&&start[0].userId===uid&&start[0].questBattleId===q.questBattleId&&start[0].questBattleStatus==='CREATED','recovery_record_identity');
  var sq=start[0].questBattle;check(sq&&sq.questBattleId===q.questBattleId&&sq.useItemId===t.itemId&&sq.needItemNum===t.quantity&&sq.consumeType==='ITEM','recovery_start_cost');
  check(web&&web.resultCode==='success'&&web.gameUser&&web.gameUser.userId===uid&&web.gameUser.userQuestBattleResultId===s.id&&rows&&rows.length===1&&rows[0].id===s.id&&rows[0].userId===uid&&rows[0].questBattleId===q.questBattleId&&rows[0].questBattleStatus==='LOTTERY'&&rows[0].usedAp===0,'recovery_native_record');
  check(!web.userItemList||Array.isArray(web.userItemList),'recovery_native_items');var nativeKeys=(web.userItemList||[]).filter(function(x){return x.itemId===t.itemId;});if(paid){check(nativeKeys.length===1&&nativeKeys[0].userId===uid&&(!nativeKeys[0].environmentId||nativeKeys[0].environmentId==='COMMON'),'gameover_native_key_identity');nat(nativeKeys[0].quantity);}else check(nativeKeys.length===0,'recovery_existing_key_delta');
  check(s.native&&s.native.battleType==='QUEST'&&s.native.scenario&&s.native.scenario.questType==='TOWER'&&s.native.scenario.cost===0,'recovery_native_type');
  var expected=clone(s.native),actual=clone(s.nativeResponse);delete actual.webData;
  if(c.battle.nativeDisplayAliases){check(displayAliases,'recovery_alias_module');expected=displayAliases.applyNativeDisplayAliases(expected,displayAliases.buildIndex(c.battle.nativeDisplayAliases));}
  check(canonical(expected)===canonical(actual),'recovery_native_snapshot');
  check(!(before.battleReceipts||[]).some(function(x){return x.id===s.id;}),'recovery_result_already_recorded');
  var old=ledger(before,e),next=ledger(after,e);check(old&&next&&old.spentKeys===next.spentKeys&&old.earnedKeys===next.earnedKeys,'recovery_period_ledger');
  var oldReceipts=recoveryLedger(old,e);check(!Object.prototype.hasOwnProperty.call(oldReceipts,s.id),'recovery_cost_already_recorded');
  var prior=balance(before,e),current=balance(after,e),cost=nat(t.quantity);check(cost>0&&prior&&current,'recovery_insufficient_key');check(current.quantity===prior.quantity,'recovery_settlement_key_delta');
  if(paid)check(nativeKeys[0].quantity===prior.quantity&&old.spentKeys>=cost,'gameover_paid_cost_evidence');
  return {session:s,event:e,quest:q,marker:t,userId:uid,oldLedger:old,nextLedger:next,prior:prior,current:current,cost:cost};
 }
 function recoverUncommittedCost(before,after,c,params,body,stamp){
  var v=costSettlementContract(before,after,c,params,false),s=v.session,e=v.event,q=v.quest,t=v.marker,uid=v.userId,next=v.nextLedger,current=v.current,cost=v.cost;
  check(v.prior.quantity>=cost,'recovery_insufficient_key');
  var keyBefore=current.quantity,spentBefore=next.spentKeys;current.quantity=nat(keyBefore-cost);next.spentKeys=nat(spentBefore+cost);
  if(!next.costRecoveries)next.costRecoveries={};next.costRecoveries[s.id]={version:1,policy:'r6-lottery-uncommitted-tower-item-v1',battleId:s.id,userId:uid,eventId:e.event.eventId,calendarKey:e.calendarKey,questBattleId:q.questBattleId,itemId:t.itemId,quantity:cost,balanceBefore:keyBefore,balanceAfter:current.quantity,spentBefore:spentBefore,spentAfter:next.spentKeys,phaseBefore:'LOTTERY',previousDebitFlag:false,missingNativeKeyDelta:true,nativeSnapshotVerified:true,settledResult:params.result,chargedAt:stamp};
  var item=clone(current);item.item=clone(c.tables.item[t.itemId]);body.userItemList=(body.userItemList||[]).filter(function(x){return x.itemId!==t.itemId;}).concat([item]);
 }
 // spentKeys remains gross charged cost for existing recovery receipts.
 // GAMEOVER refunds and old-unpaid waivers have separate battle-keyed receipts.
 function gameoverLedger(row,e){
  var rs=row.gameoverCostResults,refunded=row.gameoverRefundedKeys,waived=row.gameoverWaivedKeys;
  if(rs===undefined&&refunded===undefined&&waived===undefined)return {};
  check(rs&&typeof rs==='object'&&!Array.isArray(rs),'gameover_ledger_schema');nat(refunded);nat(waived);
  var refunds=0,waivers=0;
  Object.keys(rs).forEach(function(id){
   var r=rs[id];check(r&&r.version===1&&r.policy==='tower1035-gameover-no-key-cost-v1'&&r.battleId===id&&r.userId===row.userId&&r.eventId===e.event.eventId&&r.calendarKey===e.calendarKey&&r.itemId===e.keyRule.itemId&&e.questIds.indexOf(r.questBattleId)>=0&&r.result==='FAILED'&&r.failedType==='GAMEOVER'&&r.allPlayersDefeated===true,'gameover_receipt_identity');
   var amount=nat(r.quantity);check(amount>0&&nat(r.spentBefore)===nat(r.spentAfter)&&r.spentAfter<=row.spentKeys,'gameover_gross_spent');
   nat(r.balanceBefore);nat(r.balanceAfter);
   if(r.mode==='REFUNDED'){check(r.previousDebitFlag===true&&r.balanceAfter-r.balanceBefore===amount,'gameover_refund_amount');refunds=nat(refunds+amount);}
   else{check(r.mode==='UNPAID_WAIVED'&&r.previousDebitFlag===false&&r.balanceAfter===r.balanceBefore,'gameover_waiver_amount');waivers=nat(waivers+amount);}
  });
  check(refunds===refunded&&waivers===waived&&refunded<=row.spentKeys,'gameover_ledger_totals');return rs;
 }
 function settleGameoverCost(before,after,c,params,body,stamp){
  var s=before.battleSession,players=s&&s.native&&s.native.playerList;
  check(params.result==='FAILED'&&params.failedType==='GAMEOVER'&&players&&players.length>0&&Array.isArray(params.playerList)&&params.playerList.length===players.length&&params.playerList.every(function(p){return p.hpRemain===0;})&&params.deadNum===(nat(params.continueNum)+1)*players.length,'gameover_not_all_defeated');
  // settlement.apply already validated exact player identities/stats and paid continues.
  var v=costSettlementContract(before,after,c,params,s.tower.debited===true),e=v.event,old=v.oldLedger,next=v.nextLedger,paid=s.tower.debited===true;
  var receipts=gameoverLedger(old,e);gameoverLedger(next,e);check(!Object.prototype.hasOwnProperty.call(receipts,s.id),'gameover_already_settled');
  var beforeQty=v.current.quantity;if(paid)v.current.quantity=nat(beforeQty+v.cost);
  if(!next.gameoverCostResults){next.gameoverCostResults={};next.gameoverRefundedKeys=0;next.gameoverWaivedKeys=0;}
  if(paid)next.gameoverRefundedKeys=nat(next.gameoverRefundedKeys+v.cost);else next.gameoverWaivedKeys=nat(next.gameoverWaivedKeys+v.cost);
  next.gameoverCostResults[s.id]={version:1,policy:'tower1035-gameover-no-key-cost-v1',battleId:s.id,userId:v.userId,eventId:e.event.eventId,calendarKey:e.calendarKey,questBattleId:v.quest.questBattleId,itemId:e.keyRule.itemId,quantity:v.cost,mode:paid?'REFUNDED':'UNPAID_WAIVED',previousDebitFlag:paid,balanceBefore:beforeQty,balanceAfter:v.current.quantity,spentBefore:old.spentKeys,spentAfter:next.spentKeys,result:'FAILED',failedType:'GAMEOVER',allPlayersDefeated:true,settledAt:stamp};
  gameoverLedger(next,e);
  var item=clone(v.current);item.item=clone(c.tables.item[e.keyRule.itemId]);body.userItemList=(body.userItemList||[]).filter(function(x){return x.itemId!==e.keyRule.itemId;}).concat([item]);
 }

 // The2017 amounts are guide-bound, not invented eventArt records. Combat
 // identities remain the real native skills and are checked independently.
 function original1007Bonus(s,c,e){
  var rule=e.equipmentBonusOriginal,bindings=[[1136,113600,390201202,1],[1136,113601,390201203,3],[1137,113700,310201407,2],[1137,113701,310201408,5],[1138,113810,390203104,3],[1138,113811,390203105,7]],byId={},quantity=0,sources=[];
  check(rule.skillQuantities&&Object.keys(rule.skillQuantities).length===bindings.length,'original1007_bonus_keys');
  bindings.forEach(function(b){check(rule.skillQuantities[b[1]]===b[3],'original1007_bonus_quantity');byId[b[1]]=b;});
  (s.native.playerList||[]).forEach(function(player){(player.memoriaList||[]).forEach(function(id){var b=byId[id];if(!b)return;var p=c.tables.piece[b[0]],sk=p&&(p.skillId===id?p.pieceSkill:p.skillId2===id?p.pieceSkill2:null),n=c.battle.pieceSkills[id];
   check(p&&p.pieceId===b[0]&&sk&&sk.id===id&&sk.artId1===b[2]&&n&&n.memoriaId===id&&n.artList.length===1&&n.artList[0]===b[2],'original1007_bonus_master');
   quantity=nat(quantity+b[3]);sources.push({position:player.pos,helper:player.helper===true,pieceId:b[0],skillId:id,combatArtId:b[2],quantity:b[3]});
  });});return {policy:rule.policy,quantity:quantity,sources:sources};
 }

 // Original2017 source rates; do not repurpose the2018 eventArt IDs.
 function original1003Bonus(s,c,e){
  var rule=e.equipmentBonusOriginal1003,prior=s.towerKeyEarning&&s.towerKeyEarning.equipmentBonus,bindings=[[1106,110610,[390201203],1],[1106,110611,[390201204],2],[1107,110700,[390201407],3],[1107,110701,[390201409],7],[1110,111010,[611313500],2],[1110,111011,[611313500,610207709],5]],byId={},quantity=0,sources=[];
  check(e.event.eventId===1003&&e.calendarKey==='timeline-353'&&e.keyRule.itemId==='EVENT_TOWER_1003_KEY'&&rule.policy==='guide-tower1003-original-dropadd-v1'&&rule.eventId===1003&&rule.calendarKey===e.calendarKey&&rule.itemId===e.keyRule.itemId&&rule.originalYear===2017&&rule.startAt==='2017/09/19 16:00:00'&&rule.endAt==='2017/09/29 14:59:59'&&e.event.startAt===rule.startAt&&e.event.endAt===rule.endAt,'original1003_bonus_period');
  check(rule.skillQuantities&&Object.keys(rule.skillQuantities).length===bindings.length,'original1003_bonus_keys');
  bindings.forEach(function(b){check(rule.skillQuantities[b[1]]===b[3],'original1003_bonus_quantity');byId[b[1]]=b;});
  if(prior){
   check(prior.policy==='original-tower-1035-dropadd-v1'||prior.policy===rule.policy,'bonus_receipt_policy');
   // Existing zero-bonus CREATED/LOTTERY sessions settle their old exact receipt.
   if(prior.policy==='original-tower-1035-dropadd-v1'){check(prior.quantity===0&&Array.isArray(prior.sources)&&prior.sources.length===0,'legacy_bonus_receipt');return {policy:prior.policy,quantity:0,sources:[]};}
  }
  (s.native.playerList||[]).forEach(function(player){(player.memoriaList||[]).forEach(function(id){var b=byId[id];if(!b)return;var p=c.tables.piece[b[0]],sk=p&&(p.skillId===id?p.pieceSkill:p.skillId2===id?p.pieceSkill2:null),n=c.battle.pieceSkills[id];
   check(p&&p.pieceId===b[0]&&sk&&sk.id===id&&canonical([sk.artId1,sk.artId2].filter(Boolean))===canonical(b[2])&&n&&n.memoriaId===id&&canonical(n.artList)===canonical(b[2]),'original1003_bonus_master');
   quantity=nat(quantity+b[3]);sources.push({position:player.pos,helper:player.helper===true,pieceId:b[0],skillId:id,combatArtIds:clone(b[2]),quantity:b[3]});
  });});return {policy:rule.policy,quantity:quantity,sources:sources};
 }

 function equipmentBonus(s,c,e){
  if(e.equipmentBonusOriginal1003)return original1003Bonus(s,c,e);
  var quantity=0,sources=[],map=e.equipmentBonuses||{},policy='original-tower-1035-dropadd-v1',alias=e.equipmentBonusPolicy;
  var original=e.equipmentBonusOriginal,prior=s.towerKeyEarning&&s.towerKeyEarning.equipmentBonus;
  if(original){
   check(e.event.eventId===1007&&e.calendarKey==='timeline-358'&&e.keyRule.itemId==='EVENT_TOWER_1007_KEY'&&alias==='tower1007-historical-memoria-v1'&&original.policy==='guide-tower1007-original-dropadd-v2'&&original.eventId===1007&&original.calendarKey===e.calendarKey&&original.itemId===e.keyRule.itemId&&original.originalYear===2017&&original.officialNewsId===229,'original1007_bonus_period');
   check(!prior||prior.policy===policy||prior.policy===alias||prior.policy===original.policy,'bonus_receipt_policy');
   // Legacy zero and nonzero v1 sessions continue through the untouched old
   // calculation below. Only new or already-v2 sessions use original2017 rates.
   if(!prior||prior.policy===original.policy)return original1007Bonus(s,c,e);
  }
  if(alias){
   check(alias==='tower1007-historical-memoria-v1'&&e.event.eventId===1007&&e.calendarKey==='timeline-358'&&e.keyRule.itemId==='EVENT_TOWER_1007_KEY','bonus_period_alias');
   var frozen=s.towerKeyEarning&&s.towerKeyEarning.equipmentBonus;
   // A battle already started without historical bonuses must settle its exact
   // old receipt. An update adds no retroactive currency and no recovery409.
   if(frozen&&frozen.policy===policy){check(frozen.quantity===0&&Array.isArray(frozen.sources)&&frozen.sources.length===0,'legacy_bonus_receipt');return {policy:policy,quantity:0,sources:[]};}
   check(!frozen||frozen.policy===alias,'bonus_receipt_policy');policy=alias;
  }
  var extra=e.equipmentBonus1138,frozenBonus=s.towerKeyEarning&&s.towerKeyEarning.equipmentBonus,use1138=false;
  if(extra){
   check(!alias&&e.event.eventId===1036&&e.calendarKey==='timeline-387'&&e.keyRule.itemId==='EVENT_TOWER_1036_KEY'&&extra.policy==='indexed-tower1036-memoria1138-dropadd-v2'&&extra.pieceId===1138&&extra.skillQuantities&&extra.skillQuantities[113810]===3&&extra.skillQuantities[113811]===5,'guide1138_period');
   // Old pending battles retain their original six-skill contract, including
   // zero bonuses. Never recompute them with newly admitted 1138 rewards.
   check(!frozenBonus||frozenBonus.policy===policy||frozenBonus.policy===extra.policy,'bonus_receipt_policy');
   use1138=!frozenBonus||frozenBonus.policy===extra.policy;if(use1138)policy=extra.policy;
  }
  (s.native.playerList||[]).forEach(function(player){(player.memoriaList||[]).forEach(function(id){var b=map[String(id)];if(!b){
   if(!use1138||(id!==113810&&id!==113811))return;
   var pm=c.tables.piece[1138],skill=pm&&(id===pm.skillId?pm.pieceSkill:id===pm.skillId2?pm.pieceSkill2:null),amount=extra.skillQuantities[id],proof=extra.sourceSkills&&extra.sourceSkills[id],eventArt=proof&&proof.eventArt1;
   check(pm&&pm.skillId===113810&&pm.skillId2===113811&&skill&&skill.id===id&&skill.artId1===(id===113810?390203104:390203105),'guide1138_master');
   check(proof&&proof.id===id&&proof.artId1===skill.artId1&&proof.eventId===1036&&eventArt&&proof.eventArtId1===eventArt.artId&&eventArt.artId===(id===113810?1036003:1036004)&&eventArt.verbCode==='OTHER'&&eventArt.effectCode==='DROPADD'&&eventArt.genericValue===e.keyRule.itemId&&eventArt.effectValue===amount*1000,'indexed1138_event_art');
   quantity=nat(quantity+nat(amount));sources.push({position:player.pos,helper:player.helper===true,pieceId:1138,skillId:id,artId:eventArt.artId,quantity:amount});return;
  }var p=c.tables.piece[b.pieceId],sk=p&&(p.skillId===id?p.pieceSkill:p.skillId2===id?p.pieceSkill2:null),art=sk&&sk.eventArt1;
   var masterEvent=e.event.eventId,masterItem=e.keyRule.itemId;
   if(alias){check((b.pieceId===1136||b.pieceId===1137)&&b.skillId===id&&b.eventId===1007&&b.itemId===e.keyRule.itemId&&b.sourceEventId===1036&&b.sourceItemId==='EVENT_TOWER_1036_KEY','bonus_source_alias');masterEvent=b.sourceEventId;masterItem=b.sourceItemId;}
   check(sk&&sk.eventId===masterEvent&&art&&art.artId===b.artId&&art.effectCode==='DROPADD'&&art.genericValue===masterItem&&art.effectValue===b.effectValue&&b.quantity*1000===b.effectValue,'bonus_master');quantity=nat(quantity+nat(b.quantity));sources.push({position:player.pos,helper:player.helper===true,pieceId:b.pieceId,skillId:id,artId:b.artId,quantity:b.quantity});});});
  return {policy:policy,quantity:quantity,sources:sources};
 }
 function earningContract(s,c){var r=s.towerKeyEarning,e=all(c)[String(r.eventId)],sec=c.tables.section[s.quest.sectionId],base=e&&nat(s.usedAp*e.keyRule.earnPerUsedAP);check(e&&e.calendarKey===r.calendarKey&&sec&&e.keyRule.earningQuestTypes.indexOf(sec.questType)>=0&&base>0,'frozen_earning_contract');
  if(r.equipmentBonus){check(r.baseQuantity===base&&canonical(r.equipmentBonus)===canonical(equipmentBonus(s,c,e))&&r.quantity===nat(base+r.equipmentBonus.quantity),'frozen_equipment_bonus');}else check(r.quantity===base,'frozen_earning_contract');return e;
 }
 function earningDisplay(s,c,row){var r=s.towerKeyEarning,e=earningContract(s,c),codes=row.dropRewardCodes?row.dropRewardCodes.split(','):[],reward='ITEM_'+e.keyRule.itemId+'_'+r.quantity;check(!codes.some(function(x){return x.indexOf('ITEM_'+e.keyRule.itemId+'_')===0||x.indexOf('EVENTEFFECT_DROPADD_'+e.keyRule.itemId+'_')===0;}),'duplicate_key_display');codes.push(reward);if(r.equipmentBonus.quantity>0)codes.push('EVENTEFFECT_DROPADD_'+e.keyRule.itemId+'_'+r.equipmentBonus.quantity);row.dropRewardCodes=codes.join(',');}
 function appendFreeBonus(s,c,row){
  var r=s.firstFreeTowerKeys,e=all(c)[r.eventId],q=r.equipmentBonus.quantity;
  if(q)row.dropRewardCodes+=(row.dropRewardCodes?',':'')+'EVENTEFFECT_DROPADD_'+e.keyRule.itemId+'_'+q;
 }
 function record(before,after,c,params,body,stamp,contentTime){var s=before.battleSession;if(!s)return;if(params.result==='SUCCESSFUL')rememberStoryWin(before,after,c,s,contentTime);if(s.tower&&params.result==='FAILED'&&params.failedType==='GAMEOVER')settleGameoverCost(before,after,c,params,body,stamp);else if(s.tower&&s.tower.debited!==true)recoverUncommittedCost(before,after,c,params,body,stamp);var r=s.firstFreeTowerKeys;if(r&&params.result==='SUCCESSFUL'){
   // Settlement has already credited the frozen item drop; only book the history.
   var history=ensure(after,all(c)[r.eventId]);history.earnedKeys=nat(history.earnedKeys+r.quantity);
   history.equipmentBonusKeys=nat((history.equipmentBonusKeys||0)+r.equipmentBonus.quantity);
   appendFreeBonus(s,c,body.userQuestBattleResultList[0]);return;
  }r=s.towerKeyEarning;if(!r||params.result!=='SUCCESSFUL')return;var e=earningContract(s,c),l=ensure(after,e),b=addKeys(after,e,r.quantity,stamp);l.earnedKeys=nat(l.earnedKeys+r.quantity);if(r.equipmentBonus){l.equipmentBonusKeys=nat((l.equipmentBonusKeys||0)+r.equipmentBonus.quantity);earningDisplay(s,c,body.userQuestBattleResultList[0]);}var hydrated=clone(b);hydrated.item=clone(c.tables.item[e.keyRule.itemId]);body.userItemList=(body.userItemList||[]).filter(function(x){return x.itemId!==b.itemId;}).concat([hydrated]);}
 return {ren1035ArchiveLevel:ren1035Level,ren1035HeaderLater:ren1035HeaderLater,active:active,forQuest:forQuest,project:project,join:join,page:page,admitSupport:admitSupport,admit:admit,transaction:transaction,record:record};
}));
