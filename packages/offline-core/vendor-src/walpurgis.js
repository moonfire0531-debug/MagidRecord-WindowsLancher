/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflineWalpurgis=factory();
}(this,function(){
 'use strict';
 function copy(x){if(x&&x.formatVersion===1&&x.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(x);return JSON.parse(JSON.stringify(x));}
 function check(x,message){if(!x)throw Error(message);}
 function enabled(c){return !!(c.walpurgis&&c.walpurgis.routesEnabled);}
 function active(p,c,time){return enabled(c)&&p.state.user.tutorialId==='TU997'&&time>=c.walpurgis.event.startAt&&time<=c.walpurgis.event.endAt;}
 function owned(p,key){var rows=p.state[key]||[],uid=p.state.gameUser.userId;check(Array.isArray(rows)&&rows.every(function(x){return x.userId===uid;}),'walpurgis_owner_mismatch');return rows;}
 function state(p){
  var uid=p.state.gameUser.userId,v=p.walpurgis1217;
  if(v){check(v.version===1&&v.userId===uid&&Array.isArray(v.stampList),'walpurgis_state_invalid');return v;}
  return {version:1,userId:uid,stampList:[]};
 }
 function raid(p){
  var v=state(p),r=v.raid;
  if(r){check(r.userId===p.state.gameUser.userId&&r.eventId===1217,'walpurgis_raid_owner');return copy(r);}
  // Original server DTO, initialized for this profile; archive participants and
  // server-wide damage, DP and feather counts are never imported into a save.
  return {userId:p.state.gameUser.userId,eventId:1217,bossDamage:0,beatFollowerNum1:0,beatFollowerNum2:0,beatFollowerNum3:0,useBreakPointCount:0,totalDevotionPoint:0,isUseBreak:false,createdAt:p.state.gameUser.createdAt};
 }
 function project(p,c,time,stamp,ownedProjection){
  if(!enabled(c))return p;
  state(p);if(ownedProjection!==true)p=copy(p);var open=active(p,c,time),s=p.state,uid=s.gameUser.userId;
  var sections=owned(p,'userSectionList'),quests=owned(p,'userQuestBattleList');
  var matches=sections.filter(function(r){return r.sectionId===521710;});check(matches.length<=1,'duplicate_walpurgis_section');
  if(matches.length)matches[0].canPlay=open;
  else if(open)sections.push({userId:uid,sectionId:521710,canPlay:true,cleared:false,createdAt:stamp});
  c.walpurgis.questIds.forEach(function(id){
   var found=quests.filter(function(r){return r.questBattleId===id;}),q=c.tables.questBattle[id];check(found.length<=1,'duplicate_walpurgis_quest');
   if(!found.length&&open){var row={userId:uid,questBattleId:id,cleared:false,rewardDone:false,clearCount:0,maxDamage:0,createdAt:stamp};for(var i=1;i<=3;i++)row['missionStatus'+i]=(q['mission'+i]||'NONE')==='NONE'?'NONE':'NON_CLEAR';quests.push(row);}
  });
  s.userSectionList=sections;s.userQuestBattleList=quests;
  // Original Utility returns deck base 110; DeckFormation selects 111..115.
  if(open){var decks=owned(p,'userDeckList');for(var id=111;id<=115;id++){var held=decks.filter(function(d){return d.deckType===id;});check(held.length<=1,'duplicate_walpurgis_deck');if(!held.length)decks.push({userId:uid,deckType:id,formationSheetId:111,name:'队伍'+(id-110)});}s.userDeckList=decks;}
  return p;
 }
 function metadata(p,c,time){return active(p,c,time)?[copy(c.walpurgis.event)]:[];}
 function community(c){var d=c.walpurgis&&c.walpurgis.community;check(d&&d.policy==='indexed-walpurgis-community-1217-v1','walpurgis_community_catalog');return d;}
 function featherFormula(personal,globalCounts,c){
  var d=community(c),owned=0,shared=0;check(personal.length===3&&globalCounts.length===3,'walpurgis_follower_counts');
  for(var i=0;i<3;i++){owned=natural(owned+natural(personal[i])*d.followerFeathers[i]);shared=natural(shared+Math.floor(natural(globalCounts[i])*d.followerFeathers[i]/d.sharedDenominator));}
  return {personal:owned,shared:shared,total:natural(owned+shared)};
 }
 function world(c,time){
  var d=community(c),found=null;
  // Use only the latest actually recorded state at/before the selected clock.
  // No interpolation, generated players, names, messages, or network traffic.
  for(var i=0;i<d.snapshots.length;i++){var row=d.snapshots[i];if(row.at>time)break;found=row;}
  return {at:found?found.at:null,followerCounts:found?found.followerCounts.slice():[0,0,0],bossDamage:time>=d.finalAvailableAt?d.finalBossDamage:found?found.bossDamage:0};
 }
 function economy(p,c,time,frozen){
  var v=copy(state(p)),r=raid(p),w=frozen||world(c,time),personal=[r.beatFollowerNum1,r.beatFollowerNum2,r.beatFollowerNum3];
  var counts=w.followerCounts.map(function(n,i){return natural(n+natural(personal[i]));}),earned=featherFormula(personal,counts,c);
  if(v.featherVersion===undefined){v.featherVersion=1;v.legacyFeathers=natural(v.totalBreakPoint||0);v.sharedFeatherHighWater=0;}
  check(v.featherVersion===1,'walpurgis_feather_version');
  v.sharedFeatherHighWater=Math.max(natural(v.sharedFeatherHighWater),earned.shared);
  v.totalBreakPoint=natural(natural(v.legacyFeathers)+earned.personal+v.sharedFeatherHighWater);
  return {state:v,total:v.totalBreakPoint,available:Math.max(0,v.totalBreakPoint-100*natural(r.useBreakPointCount)),world:w,counts:counts,damage:natural(w.bossDamage+natural(r.bossDamage))};
 }
 function projectPresents(p,c,time,enqueue){
  var d=c.walpurgis&&c.walpurgis.communityRewards;
  if(!d||!enabled(c)||!p.walpurgis1217||!p.walpurgis1217.raid)return p;
  // This persisted row is written by native/get, never by a page projection.
  // An original failed-boss participant still received the global rewards.
  // Browsing-only eligibility remains unresolved rather than requiring a win.
  state(p);raid(p);p=copy(p);
  function deliver(r,comment,key){
   if(time<r.presentDate)return;
   var ms=Date.parse(r.presentDate.replace(/\//g,'-').replace(' ','T')+'Z');
   check(isFinite(ms)&&new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')===r.presentDate,'walpurgis_present_date');
   check(new Date(ms+100*86400000).toISOString().slice(0,10).replace(/-/g,'/')+' 23:59:59'===r.expiredAt,'walpurgis_present_expiry');
   var reward={type:r.type,quantity:r.quantity};if(r.id!==null)reward.id=r.id;
   enqueue(p,c,[reward],{type:'OTHER',comment:comment},ms,key,'historical');
  }
  d.rewards.forEach(function(r){deliver(r,d.comment,'walpurgis1217-total-damage|'+r.type+'|'+String(r.id));});
  var fix=c.walpurgis.compensation;
  if(fix&&time>=fix.effectiveAt){
   // Equalize the deterministic local one-grant baseline to the official four.
   // Keep independent ledger keys: claimed/spent normal gifts still count;
   // neither inventory balances nor the historical duplicate bug drive grants.
   fix.rewards.forEach(function(r){deliver(r,fix.comment,'walpurgis1217-compensation|'+r.type+'|'+String(r.id)+'|'+r.installment);});
  }
  return p;
 }
 function top(p,c,time){
  var open=active(p,c,time),r=raid(p),v=state(p),stamp=p.state.gameUser.createdAt,e=economy(p,c,time);
  return {eventList:metadata(p,c,time),userEventPuellaRaid:r,totalBreakPoint:e.total,offlineCommunity:{mode:community(c).sourceMode,snapshotAt:e.world.at,livePlayers:false},
   bossInfoList:c.walpurgis.points.map(function(point){return {shardNum:0,eventId:1217,pointId:point.pointId,eventPuellaRaidPoint:copy(point),damage:point.pointType==='BOSS'?e.damage:0,beatNum:point.pointId<4?e.counts[point.pointId-1]:0,createdAt:stamp};}),
   userSectionList:open?owned(p,'userSectionList').filter(function(x){return x.sectionId===521710;}).map(copy):[],
   userQuestBattleList:open?owned(p,'userQuestBattleList').filter(function(x){return c.walpurgis.questIds.indexOf(x.questBattleId)>=0;}).map(copy):[],
   userDeckList:owned(p,'userDeckList').map(copy)};
 }
 function feeds(p,c,params,time,kind){
  check(active(p,c,time),'walpurgis_not_open');
  check(Object.keys(params).every(function(k){return k==='timeStamp'||kind==='damage'&&k==='mode';}),'walpurgis_feed_parameters');
  check(kind!=='damage'||params.mode===undefined||params.mode===''||params.mode==='INIT','walpurgis_feed_mode');
  var v=state(p);
  // A standalone client has no other players. Only locally committed actions
  // belong in these feeds; no replay of captured names or fabricated traffic.
  return kind==='stamp'?{resultCode:'success',stampList:copy(v.stampList)}:{resultCode:'success',damageList:copy(v.damageList||[])};
 }
 function stamp(saved,c,params,time){
  var p=saved.profile;check(active(p,c,time),'walpurgis_not_open');
  check(Object.keys(params).every(function(k){return k==='stampId'||k==='comment'||k==='timeStamp';}),'walpurgis_stamp_parameters');
  check(c.walpurgis.stampIds.indexOf(params.stampId)>=0,'walpurgis_stamp_id');
  // The existing Chinese overlay supplies translated comments. Keep them;
  // changing the backend must not force Japanese text back into the client.
  check(typeof params.comment==='string'&&params.comment.length>0&&params.comment.length<=80&&!/[\x00-\x1f<>]/.test(params.comment),'walpurgis_stamp_comment');
  var v=state(p),last=v.stampList[v.stampList.length-1],row={eventPointId:'1217_4',userName:p.state.user.loginName,comment:params.comment,stampId:params.stampId,createdAt:time};
  // Same-second delivery retry is idempotent without suppressing later sends.
  if(last&&JSON.stringify(last)===JSON.stringify(row))return {changed:false,body:{resultCode:'success'}};
  p=copy(p);v=copy(v);v.stampList.push(row);v.stampList=v.stampList.slice(-30);p.walpurgis1217=v;
  return {changed:true,profile:p,body:{resultCode:'success'}};
 }
 function handles(c,qid){return enabled(c)&&c.walpurgis.battleReady&&c.walpurgis.questIds.indexOf(qid)>=0;}
 function natural(n){check(typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<=9007199254740991,'walpurgis_number');return n;}
 function admit(p,c,params,time){
  if(!handles(c,params.questBattleId))return;
  check(active(p,c,time),'walpurgis_not_open');check(params.deckType>=111&&params.deckType<=115,'walpurgis_deck');
  // A delivery retry uses the admitted/frozen request, even after its item was
  // debited. battle.start still rejects a different request or another battle.
  if(p.battleSession)return;
  if(params.isBreakItemUse===true){check(params.questBattleId===5217104,'walpurgis_break_quest');var e=economy(p,c,time);check(e.available>=100,'walpurgis_break_insufficient');}
 }
 function transaction(before,tx,c,params,path,time){
  var a=tx.profile.battleSession;if(!a||!handles(c,a.quest.questBattleId))return;
  if(path==='/magica/api/quest/start'){var e=economy(tx.profile,c,time);tx.profile.walpurgis1217=e.state;a.walpurgisWorld=copy(e.world);a.walpurgisBreak=params.isBreakItemUse===true;return;}
  // A pending pre-feather save retains its admitted clock across an upgrade.
  if(!a.walpurgisWorld){var previous=economy(tx.profile,c,a.limitedMissionContentTime||c.walpurgis.event.startAt);tx.profile.walpurgis1217=previous.state;a.walpurgisWorld=copy(previous.world);}
  var v=copy(state(tx.profile)),r=raid(tx.profile);
  if(a.walpurgisBreak){check(natural(v.totalBreakPoint||0)-100*natural(r.useBreakPointCount)>=100,'walpurgis_break_insufficient');r.useBreakPointCount=natural(r.useBreakPointCount+1);}
  r.isUseBreak=a.walpurgisBreak===true;v.raid=r;tx.profile.walpurgis1217=v;
  tx.body.webData.userEventPuellaRaid=copy(r);a.nativeResponse=copy(tx.body);
 }
 function record(before,p,c,params,body){
  var a=before.battleSession;if(!a||!handles(c,a.quest.questBattleId))return;
  var v=copy(state(p)),r=raid(p),qid=a.quest.questBattleId;r.isUseBreak=false;
  if(params.result==='SUCCESSFUL'){
   if(qid===5217104){var damage=natural(body.totalDamage);r.bossDamage=natural(r.bossDamage+damage);r.totalDevotionPoint=natural(r.totalDevotionPoint+Math.min(100000,Math.floor(damage/1000)));}
   else{var point=qid-5217100,key='beatFollowerNum'+point;r[key]=natural(r[key]+1);r.totalDevotionPoint=natural(r.totalDevotionPoint+[2500,5000,10000][point-1]);}
  }
  v.raid=r;p.walpurgis1217=v;
  // Frozen original-world input plus this save's newly earned follower wins.
  // Receipts and consumption remain one transaction; a failed battle earns no
  // personal feather and rewinding time never repeats an already earned share.
  var earned=economy(p,c,a.limitedMissionContentTime||c.walpurgis.event.startAt,a.walpurgisWorld);p.walpurgis1217=earned.state;
  body.userEventPuellaRaid=copy(r);body.totalBreakPoint=earned.total;
 }
 return {projectPresents:projectPresents,featherFormula:featherFormula,world:world,economy:economy,handles:handles,admit:admit,transaction:transaction,record:record,enabled:enabled,active:active,project:project,metadata:metadata,raid:raid,top:top,feeds:feeds,stamp:stamp};
}));
