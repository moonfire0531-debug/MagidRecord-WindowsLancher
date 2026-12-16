/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflineNanohaPointStory=factory();
}(this,function(){
 'use strict';
 function create(store,render,now,instance){
  var scope=null,serial=0,last=null;
  function context(p,id){
   var st=p.state, u=st&&st.gameUser&&st.gameUser.userId, h=st&&st.userQuestAdventureList;
   if(!u||!Array.isArray(h)||!p.contentClock||p.contentClock.mode!=='historical'||p.battleSession||p.scene0Session||
      p.nativePrologue&&p.nativePrologue.phase==='opening'||st.gameUser.userQuestBattleResultId)return null;
   return JSON.stringify([id,u,p.localStorageEpoch||'',p.contentClock]);
  }
  function lookup(catalog,p,cap,point){
   if(!cap||cap.schema!=='selection-map-1096/1'||cap.eventId!==1096||cap.readOnly!==true||
      !point||point.kind==='challenge'||(point.status!=='NEW'&&point.status!=='CLEAR'))return null;
   var eid=catalog.singleRaidArchiveMasters&&catalog.singleRaidArchiveMasters.editions['1096'],
       src=eid&&eid.pointBySection[point.sectionId], st=p.state,uid=st.gameUser.userId;
   if(!src||src.eventId!==1096||src.pointId!==point.pointId||src.sectionId!==point.sectionId||typeof src.startStory!=='string')return null;
   var adv=src.startStory;
   if(src.pointId===21&&src.sectionId===509604&&adv==='509601-18_wNSgQ'&&src.clearStory==='509601-2_wNSgQ'&&src.completeStory===src.clearStory){
    var a=p.offlineNanoha1096First,t=a&&a.area21,previous=st.userQuestAdventureList.filter(function(x){return x.adventureId===adv;}),
        z=(st.userEventSingleRaidPointList||[]).filter(function(x){return x&&x.eventId===1096&&x.pointId===21;});
    if(t&&a.owner===uid&&t.owner===uid&&t.policy==='area21-kills-v1'&&z.length===1&&z[0].userId===uid&&z[0].point&&z[0].point.clearStory===src.clearStory&&z[0].point.completeStory===src.clearStory&&previous.length===1&&previous[0].userId===uid&&
       (t.cleared===true&&z[0].status==='CLEAR'||t.count===20&&z[0].missionCount===20&&z[0].completedAt))adv=src.clearStory;
   }
   var groups=catalog.storyCollection&&catalog.storyCollection.eventStoryList;
   if(!Array.isArray(groups)||!groups.some(function(g){return g.eventId===1096&&g.eventType==='SINGLERAID'&&g.storyList.some(function(r){return typeof r.storyIds==='string'&&r.storyIds.split(',').indexOf(adv)!==-1;});}))return null;
   var rs=st.userEventSingleRaidPointList||[];
   if(!Array.isArray(rs)||rs.some(function(x){var old=x&&x.point;return x&&x.userId===uid&&old&&old.eventId===1096&&old.sectionId===point.sectionId&&
      Object.prototype.hasOwnProperty.call(old,'startStory')&&old.startStory!==src.startStory;}))return null;
   // Adventure rows share one ID space in a slot: never add a second row over an imported conflicting owner.
   if(st.userQuestAdventureList.some(function(x){return x&&x.adventureId===adv;}))return null;
   return adv;
  }
  function offer(saved,id,catalog,cap){
   var p=saved.profile,ctx=context(p,id);
   if(!ctx||!cap||!Array.isArray(cap.points))return;
   if(!scope||scope.ctx!==ctx||scope.rev!==saved.revision)scope={ctx:ctx,rev:saved.revision,records:{},active:null};
   cap.points.forEach(function(pt){
    var adv=lookup(catalog,p,cap,pt);if(!adv)return;
    var t=scope.records[pt.sectionId];if(!t||t.adventureId!==adv)t=scope.records[pt.sectionId]={adventureId:adv,sectionId:pt.sectionId,ticket:instance+'-1096-'+(++serial)};
    pt[pt.sectionId===509604&&t.adventureId==='509601-2_wNSgQ'?'afterStory':'startStory']={adventureId:t.adventureId,sectionId:t.sectionId,ticket:t.ticket};
   });
  }
  function write(saved,id,catalog,path,params){
   function fail(){return {status:409,body:{resultCode:'error',errorCode:'nanoha_point_story_context_changed',errorTxt:'此剧情的存档或活动进度已改变，请返回活动地图。'}};}
   function ok(body){body.resultCode='success';return {status:200,body:body};}
   var p=saved.profile,ctx=context(p,id),sid=params.sectionId,action=params.offlineNanohaStoryAction,token=params.offlineNanohaStoryTicket,adv=params.adventureId;
   if(!ctx||path!=='/magica/api/userQuestAdventure/regist'||Object.keys(params).length!==4||!Number.isSafeInteger(sid)||
      typeof token!=='string'||typeof adv!=='string'||(action!=='prepare'&&action!=='played'))return fail();
   if(action==='played'&&last&&last.token===token&&last.adv===adv&&last.sid===sid&&last.ctx===ctx&&last.rev===saved.revision)return ok({offlineNanohaStoryPlayed:true});
   var t=scope&&scope.records[sid];
   if(!t||t.ticket!==token||t.adventureId!==adv||scope.ctx!==ctx||scope.rev!==saved.revision)return fail();
   var cap=render(p),pt=cap&&cap.points.find(function(v){return v.sectionId===sid;});
   if(lookup(catalog,p,cap,pt)!==adv)return fail();
   if(action==='prepare'){scope.active=token;return ok({offlineNanohaStoryPrepared:true});}
   if(scope.active!==token)return fail();
   var row={userId:p.state.gameUser.userId,adventureId:adv,createdAt:now(),skipped:false};
   var out=Object.assign({},p);out.state=Object.assign({},p.state,{userQuestAdventureList:p.state.userQuestAdventureList.concat([row])});
   var rev=store.save(id,out,saved.revision);
   last={token:token,adv:adv,sid:sid,ctx:ctx,rev:rev||saved.revision+1};
   // The map stays mounted after reading one story. Retire only that
   // section's offer, never the other offers from the same map response.
   // Advance only across this exact commit. All subsequent requests still
   // check the slot, clock, revision, current point and unread adventure.
   if(rev===saved.revision+1){
    delete scope.records[sid];
    scope.active=null;
    scope.rev=rev;
   }else scope=null;
   return ok({offlineNanohaStoryPlayed:true,userQuestAdventureList:[Object.assign({},row)]});
  }
  return {offer:offer,write:write};
 }
 return {create:create};
}));
