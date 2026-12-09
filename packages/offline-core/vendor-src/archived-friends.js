/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'),require('./profiles'));
 else root.MagiaOfflineArchivedFriends=factory(root.MagiaOfflineContentClock,root.MagiaOfflineProfiles);
}(this,function(Clock,Profiles){
 'use strict';
 function clone(x){return JSON.parse(JSON.stringify(x));}
 // The original section master owns the prerequisite; old saves may retain
 // FRIEND after clearing it. Project only this implemented local capability.
 function projectFriendGate(response,profile,catalog){
  var data=catalog.archivedFriends,game=response&&response.body&&response.body.gameUser;
  if(!data||data.policy!=='archived-friend-snapshot-v1'||response.status!==200||!game||
     typeof game.closeFunctions!=='string'||game.closeFunctions.split(',').indexOf('FRIEND')<0)return response;
  if(typeof profile==='function')profile=profile();
  var state=profile&&profile.state,owner=state&&state.gameUser&&state.gameUser.userId,sections=catalog.tables&&catalog.tables.section;
  if(!owner||game.userId!==owner||!sections||!(state.userSectionList||[]).some(function(row){
   var master=sections[row.sectionId];return row.userId===owner&&row.cleared===true&&master&&
    typeof master.openFunctions==='string'&&master.openFunctions.split(',').indexOf('FRIEND')>=0;
  }))return response;
  response.body.gameUser=clone(game);
  response.body.gameUser.closeFunctions=game.closeFunctions.split(',').filter(function(k){return k!=='FRIEND';}).join(',');
  return response;
 }
 function input(url,body){var u=String(url).replace(/^https?:\/\/[^/]+/,''),parts=u.split('?'),p={},b=body; if(typeof b==='string'){try{b=JSON.parse(b);}catch(e){b={};}}if(b&&typeof b==='object')Object.keys(b).forEach(function(k){p[k]=b[k];});if(parts[1])parts[1].split('&').forEach(function(x){var i=x.indexOf('=');if(i>=0)p[decodeURIComponent(x.slice(0,i))]=decodeURIComponent(x.slice(i+1));});return {path:parts[0],params:p};}
 function queryCivil(s){if(typeof s!=='string')return NaN;var m=s.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/);return m?Clock.parse(m[1]+'/'+m[2]+'/'+m[3]+' '+m[4]+':'+m[5]+':'+m[6]):NaN;}
 function project(data,catalog,at,state){var stamp=Clock.format(at),out=[];data.entries.forEach(function(e){var h=catalog.battle.localHelpers[e.userId];if(!h||e.blocked||e.availableAt&&stamp<e.availableAt)return;var w=clone(h.web);if(state&&state.archivedFriendRelations&&typeof state.archivedFriendRelations[w.userId]==='boolean')w.follow=state.archivedFriendRelations[w.userId];w.lastAccessDate=Clock.format(at-e.lastAccessAgeSeconds*1000);out.push(w);});return out;}
 function search(q,list){var fs=q.query&&q.query.function_score,bool=fs&&fs.query&&fs.query.bool;if(!bool)return {took:0,timed_out:false,_shards:{total:1,successful:1,failed:0},hits:{total:0,max_score:null,hits:[]}};var must=bool.must||[],filtered=list.filter(function(w){var valid=true;must.forEach(function(x){if(!x.range){valid=false;return;}Object.keys(x.range).forEach(function(k){var v=k==='userRank'?w.userRank:k==='lastAccessDate'?Clock.parse(w.lastAccessDate):NaN,r=x.range[k],lo=k==='lastAccessDate'?queryCivil(r.gte):r.gte,hi=k==='lastAccessDate'?queryCivil(r.lte):r.lte;if(!isFinite(v)||r.gte!==undefined&&v<lo||r.lte!==undefined&&v>hi)valid=false;});});var excluded=bool.must_not&&bool.must_not.term&&bool.must_not.term._id;return valid&&w.userId!==excluded;});
  // Original random_score selects a candidate pool; the original client owns
  // rank-window widening, followed-user exclusion, descending sort and top 15.
  for(var i=filtered.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=filtered[i];filtered[i]=filtered[j];filtered[j]=t;}
  var total=filtered.length,n=Math.max(0,Math.min(30,Number(q.size)||30));return {took:0,timed_out:false,_shards:{total:1,successful:1,failed:0},hits:{total:total,max_score:null,hits:filtered.slice(0,n).map(function(w){var f={};(q.stored_fields||[]).forEach(function(k){var v=k==='id'?w.userId:w[k];if(v!==undefined)f[k]=[v];});return {_id:w.userId,_score:1,fields:f};})}};
 }
 function helperProfile(data,catalog,list,at,state,id){
  var projected=list.filter(function(w){return w.userId===id;})[0],source=data.fullProfiles[id];
  if(!projected&&!source){var helper=catalog.battle&&catalog.battle.localHelpers&&catalog.battle.localHelpers[id];
   if(helper&&Profiles.localSupportAccess(state,catalog,helper)){source=helper.web;projected=source;}
  }
  if(!source||!projected)return null;
  var p=clone(source),archive=data.fullProfiles[id]&&catalog.battle.localHelpers[id];
  // Source-backed attribute totals belong to this archive, never the viewing player.
  if(archive&&archive.questStatusList)p.userStatusList=clone(archive.questStatusList);
  var allowedCards=p.userCardList.filter(function(c){var ch=p.userCharaList.filter(function(x){return x.userCardId===c.id;})[0],dates=[c.card&&c.card.openDate,ch&&ch.chara&&ch.chara.openDate].filter(function(d){return !!d;});return dates.every(function(d){return Clock.format(at)>=d;});}).map(function(c){return c.id;});
    for(var si=1;si<=6;si++)if(p.userDeck['userCardId'+si]&&allowedCards.indexOf(p.userDeck['userCardId'+si])<0){delete p.userDeck['userCardId'+si];delete p.userDeck['questPositionId'+si];for(var sj=1;sj<=4;sj++)delete p.userDeck['userPieceId'+('0'+si).slice(-2)+sj];}
    p.userCardList=p.userCardList.filter(function(c){return allowedCards.indexOf(c.id)>=0;});p.userCharaList=p.userCharaList.filter(function(c){return allowedCards.indexOf(c.userCardId)>=0;});
    p.follow=projected.follow;p.gameUser={userId:p.userId,level:p.userRank,comment:p.comment};p.leaderUserCard={cardId:p.cardId,displayCardId:p.displayCardId};p.followCount='—';p.followerCount='—';p.lastAccessDate=projected.lastAccessDate;return p;
 }
 function dispatch(session,method,url,body,profile,catalog,wall,persistRelation,peerProfiles){var data=catalog.archivedFriends;if(!data)return session.dispatch(method,url,body);var r=input(url,body),read=/^(GET|POST)$/i.test(method),response;
  var special=(method==='POST'&&(r.path==='/magica/api/friend/follow'||r.path==='/magica/api/friend/unfollow'||r.path==='/search/friend_search/_search'))||
    (method==='GET'&&(r.path.indexOf('/magica/api/friend/user/')===0||r.path==='/magica/api/friend/follower/list/1'))||(read&&r.path==='/magica/api/page/FollowTop');
  if(!special){
   response=session.dispatch(method,url,body);
   // A successful home read always reaches the final friend-gate projection.
   // Use the profile loaded for its friend list; do not unpack it once for
   // the same gate here, then again for the list within this synchronous read.
   if(!(read&&(r.path==='/magica/api/page/TopPage'||r.path==='/magica/api/page/MyPage')&&
        response.status===200&&response.body&&!Array.isArray(response.body)))
    response=projectFriendGate(response,profile,catalog);
   if(response.status!==200||!response.body||Array.isArray(response.body)||!read||
      !(Object.prototype.hasOwnProperty.call(response.body,'userFollowList')||/^\/magica\/api\/page\/(TopPage|MyPage|SupportSelect)$/.test(r.path)||(r.path==='/magica/api/page/QuestResult'&&r.params.strUserId)))return response;
  }
  // Only consumed friend-list projections need all archived helper payloads;
  // unrelated responses have already returned above.
  if(typeof profile==='function')profile=profile();
  var at=Clock.time(profile,wall),list=project(data,catalog,at,profile.state),ids=list.map(function(w){return w.userId;}),follows=list.filter(function(w){return w.follow&&!w.blocked;}).map(function(x){var original=data.followList.filter(function(z){return z.userId===x.userId;})[0],w=clone(original||x);delete w.userDeck;delete w.userCardList;delete w.userCharaList;delete w.userPieceList;delete w.userDoppelList;w.follow=true;w.followUserId=x.userId;w.userId=profile.state.gameUser.userId;w.lastAccessDate=x.lastAccessDate;w.deleted=false;return w;});
  var followTop=r.path==='/magica/api/page/FollowTop',followersPage=r.path==='/magica/api/friend/follower/list/1',detail=r.path.indexOf('/magica/api/friend/user/save-support:peer:')===0;
  var peers=peerProfiles&&(followTop||followersPage||detail)?peerProfiles(profile.state,catalog,Clock.format(at),detail?r.path.slice('/magica/api/friend/user/'.length):null):[];
  if(detail&&peers.length===1)return {status:200,body:peers[0]};
  function relation(p,followers){var row={userId:profile.state.gameUser.userId,userName:p.userName,userRank:p.userRank,level:p.level,cardId:p.cardId,displayCardId:p.displayCardId,attributeId:p.attributeId,follow:true,follower:true,deleted:false};
    // The original list view interpolates charaName and lowercases cardRank.
    // Match the archived relation format, using the admitted portrait's master,
    // not its display rarity or an unrelated card in the peer's support deck.
    var card=catalog.tables.card[p.cardId],chara=catalog.tables.chara[card.charaNo];
    row.charaName=chara.name+(chara.title?'('+chara.title+')':'');row.cardRank=card.rank;
    row[followers?'followerUserId':'followUserId']=p.userId;return row;}
  if(followTop)peers.forEach(function(p){follows.push(relation(p,false));});
  if(method==='POST'&&(r.path==='/magica/api/friend/follow'||r.path==='/magica/api/friend/unfollow')){
   var target=list.filter(function(w){return w.userId===r.params.friendUserId;})[0],want=r.path==='/magica/api/friend/follow';
   if(!target||typeof persistRelation!=='function')return {status:400,body:{resultCode:'error',errorCode:'archived_friend_not_available'}};
   var cap=(profile.state.userStatusList||[]).filter(function(x){return x.statusId==='MAX_FOLLOW';})[0];
   if(want&&!target.follow&&cap&&follows.length>=cap.point)return {status:400,body:{resultCode:'error',errorCode:'follow_limit'}};
   if(target.follow!==want)persistRelation(target.userId,want);
   if(!want){
    // The original success callback expects a deleted collection, not a boolean.
    // Send the former relation (its deleted field was false), not a second mutation.
    var removed=follows.filter(function(w){return w.followUserId===target.userId;}).map(function(w){
     var row={userId:w.userId,followUserId:w.followUserId,deleted:false};
     ['createdAt','recentUsedAt'].forEach(function(k){if(w[k]!==undefined&&w[k]!==null)row[k]=w[k];});return row;
    });
    return {status:200,body:{resultCode:'success',deleted:{userFollowList:removed}}};
   }
   var relation=clone(target);delete relation.userDeck;delete relation.userCardList;delete relation.userCharaList;delete relation.userPieceList;delete relation.userDoppelList;relation.followUserId=target.userId;relation.userId=profile.state.gameUser.userId;relation.follow=true;relation.deleted=false;relation.createdAt=Clock.format(at);return {status:200,body:{resultCode:'success',userFollowList:[relation]}};
  }
  if(method==='POST'&&r.path==='/search/friend_search/_search')return {status:200,body:search(r.params,list)};
  if(method==='GET'&&r.path.indexOf('/magica/api/friend/user/')===0){var id=r.path.slice('/magica/api/friend/user/'.length);var p=data.fullProfiles[id]&&ids.indexOf(id)>=0?helperProfile(data,catalog,list,at,profile.state,id):null;if(p)return {status:200,body:p};}
  if(method==='GET'&&/^\/magica\/api\/friend\/follower\/list\/1$/.test(r.path))return {status:200,body:data.followerList.filter(function(w){return ids.indexOf(w.userId)>=0&&!w.blocked;}).map(function(x){var w=clone(x);w.followerUserId=w.userId;w.userId=profile.state.gameUser.userId;return w;}).concat(peers.map(function(p){return relation(p,true);}))};
  if(!response)response=read&&r.path==='/magica/api/page/FollowTop'?session.dispatch('POST','/magica/api/page/MyPage',r.params):session.dispatch(method,url,body);
  if(response.status!==200||!response.body||Array.isArray(response.body))return response;
  if(read&&(Object.prototype.hasOwnProperty.call(response.body,'userFollowList')||/^\/magica\/api\/page\/(TopPage|MyPage|FollowTop|SupportSelect)$/.test(r.path)))response.body.userFollowList=follows;
  if(read&&r.path==='/magica/api/page/FollowTop'){response.body.followers=peers.length+data.followerList.filter(function(w){return ids.indexOf(w.userId)>=0&&!w.blocked;}).length;response.body.blocked=0;}
  if(read&&r.path==='/magica/api/page/SupportSelect'){
   var requested=String(r.params.strUserIds||'').split(','),admitted={};(response.body.supportUserList||[]).forEach(function(w){admitted[w.userId]=w;});
   // Friend projection augments the admitted local companions; it must not
   // replace them with archive-only rows (which may have no ALL support slot).
   var companions=(response.body.supportUserList||[]).filter(function(w){
    var helper=catalog.battle.localHelpers[w.userId];
    return w.userDeck&&w.userDeck.cnOfflineAllSlots||helper&&helper.policy!=='archived-friend-snapshot-v1';
   });
   response.body.supportUserList=companions.concat(list.filter(function(w){return admitted[w.userId]&&(w.follow||requested.indexOf(w.userId)>=0);}).map(function(w){var web=admitted[w.userId];web.follow=w.follow;web.lastAccessDate=w.lastAccessDate;return web;}));
  }
  // The original result view reads this field after its 3500 ms follow gate.
  // Return the same source-backed helper profile as the friend page, including
  // content-date filtering; do not synthesize cards or mutate settlement.
  if(read&&r.path==='/magica/api/page/QuestResult'&&r.params.strUserId){
   var last=profile.lastSlotSupportResult,resultHelper=last&&last.userId===r.params.strUserId?clone(last):helperProfile(data,catalog,list,at,profile.state,String(r.params.strUserId));
   if(!resultHelper)return {status:400,body:{resultCode:'error',errorCode:'quest_result_helper_not_available'}};
   // The result sheet consumes a request-bound capability, not web.follow:
   // fixed helpers can lend skills but are not members of the mutable friend archive.
   var resultId=String(r.params.strUserId),candidate=catalog.battle&&catalog.battle.localHelpers&&catalog.battle.localHelpers[resultId];
   if(candidate && !(last&&last.userId===resultId) && resultHelper.userId===resultId){
    if(ids.indexOf(resultId)>=0)response.body.offlineResultFollow={userId:resultId,mode:'archive'};
    else if(!data.entries.some(function(e){return e.userId===resultId;}))response.body.offlineResultFollow={userId:resultId,mode:'fixed'};
   }
   response.body.userProfile=resultHelper;
  }
  return projectFriendGate(response,profile,catalog);
 }
 return {dispatch:dispatch,project:project,search:search};
}));
