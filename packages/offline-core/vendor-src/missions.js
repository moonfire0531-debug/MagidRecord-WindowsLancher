/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./mission-progress'),require('./doppel-missions'));
  else root.MagiaOfflineMissions=factory(root.MagiaOfflineMissionProgress,root.MagiaOfflineDoppelMissions);
}(this,function(progress,doppel){
  'use strict';
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function check(v,code){if(!v)throw Error(code);}
  function whole(v){return typeof v==='number'&&isFinite(v)&&Math.floor(v)===v&&v>=0&&v<=9007199254740991;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'invalid_mission_balance');return a+b;}
  function stamp(ms){check(whole(ms),'invalid_mission_clock');return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function validTime(s){return typeof s==='string'&&/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/.test(s)&&isFinite(Date.parse(s.replace(/\//g,'-').replace(' ','T')+'Z'));}
  function listKey(kind){check(kind==='daily'||kind==='total','invalid_mission_kind');return kind==='daily'?'userDailyChallengeList':'userTotalChallengeList';}
  function definition(c,kind,id,members){
    check(whole(id)&&id>0,'invalid_challenge_id');
    check(c.missions&&c.missions.formatVersion===1&&(members||c.missions[kind+'Ids']).indexOf(id)>=0,'unknown_mission_definition');
    var d=c.tables.challenge[String(id)];check(d&&d.id===id&&whole(d.count)&&d.count>0,'invalid_mission_definition');return d;
  }
  function validate(s,c,kind){
    var rows=s[listKey(kind)]||[],seen={};check(Array.isArray(rows),'invalid_mission_rows');
    // Repeated indexOf on a compact master boxes IDs on every access.
    // Take a dense snapshot for this pass only; keep strict ID checks.
    var ids=c.missions&&c.missions[kind+'Ids'];
    var members=rows.length>1&&Array.isArray(ids)?ids.slice():null;
    rows.forEach(function(r){
      definition(c,kind,r.challengeId,members);check(!seen[r.challengeId],'duplicate_mission');seen[r.challengeId]=true;
      check(r.userId===s.gameUser.userId&&whole(r.clearedCount),'invalid_owned_mission');
      ['clearedAt','receivedAt'].forEach(function(k){check(r[k]===undefined||validTime(r[k]),'invalid_mission_timestamp');});
    });return rows;
  }
  function project(profile,c,ms,ownedProjection){
    if(!c.missions)return profile;
    profile=doppel.project(profile,c,ms,ownedProjection);
    if(progress&&progress.enabled(c)){
      ['daily','total'].forEach(function(kind){validate(profile.state,c,kind);});
      return progress.project(profile,c,ms,ownedProjection);
    }
    var p=ownedProjection===true?profile:clone(profile),day=stamp(ms).slice(0,10),s=p.state;
    ['daily','total'].forEach(function(kind){validate(s,c,kind);});
    (s.userDailyChallengeList||[]).forEach(function(r){
      // Read projection only; old receivedAt is retained as a receipt/tombstone.
      if(r.clearedAt&&r.clearedAt.slice(0,10)!==day)r.clearedCount=0;
    });return p;
  }
  function available(row,d,kind,time){
    if(row.receivedAt&&(kind==='total'||row.receivedAt.slice(0,10)>=time.slice(0,10)))return false;
    if(!row.clearedAt||row.clearedAt>time||row.clearedCount<d.count)return false;
    return kind!=='daily'||row.clearedAt.slice(0,10)===time.slice(0,10);
  }
  function reward(s,c,d,time,changed){
    var codes=String(d.rewardCodes||'').split(',');
    check(codes.length>0&&Array.isArray(d.rewardList)&&codes.length===d.rewardList.length,'invalid_mission_rewards');
    codes.forEach(function(code,i){
      var item=/^ITEM_(.+)_(\d+)$/.exec(code),riche=/^RICHE_(\d+)$/.exec(code),r=d.rewardList[i];
      check(item||riche,'unsupported_mission_reward');
      var quantity=Number((item||riche)[item?2:1]);check(whole(quantity)&&quantity>0&&quantity===r.quantity,'invalid_mission_reward_quantity');
      if(riche){check(r.presentType==='RICHE','mission_reward_mismatch');s.gameUser.riche=add(s.gameUser.riche,quantity);changed.gameUser=true;return;}
      var id=item[1],master=c.tables.item[id];check(r.presentType==='ITEM'&&r.itemId===id&&master,'mission_reward_mismatch');
      var rows=s.userItemList.filter(function(x){return x.itemId===id;});check(rows.length<=1,'duplicate_mission_reward_item');
      var row=rows[0];
      if(row){check(row.userId===s.gameUser.userId&&(row.environmentId===undefined||row.environmentId==='COMMON'),'invalid_owned_reward_item');}
      else{row={userId:s.gameUser.userId,itemId:id,environmentId:'COMMON',quantity:0,total:0,createdAt:time};s.userItemList.push(row);}
      row.quantity=add(row.quantity,quantity);changed.items[id]=row;
    });
  }
  function apply(saved,c,kind,all,params,ms,hydrate){
    check(!saved.profile.battleSession,'battle_in_progress');check(typeof all==='boolean','invalid_mission_receive_mode');
    var key=listKey(kind),time=stamp(ms),requestKeys=Object.keys(params);
    check(all?requestKeys.every(function(k){return k==='timeStamp';}):requestKeys.every(function(k){return k==='challengeId'||k==='timeStamp';}),'unexpected_mission_parameter');
    if(!all)definition(c,kind,params.challengeId);
    var signature=kind+':'+(all?'all':params.challengeId)+':'+(kind==='daily'?time.slice(0,10):'once');
    var historicalDay=kind==='daily'&&c.anniv1Earned?progress.annivDate(saved.profile,c,ms):'';
    if(kind==='daily'&&c.anniv1Earned&&(all||progress.annivMission(c,params.challengeId)))signature+=':medal:'+(historicalDay.slice(0,10)||'closed');
    var monoDay=kind==='daily'&&c.monogatariDaily?progress.monoTime(saved.profile,c,ms):'';
    if(kind==='daily'&&c.monogatariDaily&&(progress.monoId(c,params.challengeId)||all&&monoDay))signature+=':monogatari:'+(monoDay.slice(0,10)||'closed');
    var last=saved.profile.missionClaimLast;
    if(last&&last.requestKey===signature&&last.revision===saved.revision&&(!c.monogatariDaily||kind!=='daily'||progress.monoReplay(c,last,monoDay))){
      // A content-clock threshold can mature without a save revision. Replay
      // the original receipt only if receive/all would not claim another tier.
      var newlyReady=all&&monoDay&&progress.monoRows(saved.profile,c,ms,false).some(function(r){
        return available(r,definition(c,'daily',r.challengeId),'daily',monoDay);
      });
      if(!newlyReady)return {changed:false,body:clone(last.body)};
    }
    var p=project(saved.profile,c,ms),s=p.state,rows=validate(s,c,kind);
    if(kind==='daily'&&monoDay)rows=rows.concat(progress.monoRows(p,c,ms,false));
    var selected=rows.filter(function(r){return (all||r.challengeId===params.challengeId)&&available(r,definition(c,kind,r.challengeId),kind,progress.monoId(c,r.challengeId)?monoDay:progress.annivMission(c,r.challengeId)?historicalDay:time);});
    if(!all)check(selected.length===1,'mission_not_claimable');
    if(!selected.length)return {changed:false,body:{resultCode:'success'}};
    check(Array.isArray(s.userItemList),'invalid_mission_inventory');
    var changed={items:{},gameUser:false},deltas=[];
    selected.forEach(function(r){
      var d=definition(c,kind,r.challengeId);
      var mono=progress.monoId(c,d.id),historical=progress.annivMission(c,d.id);
      check(!d.startAt||validTime(d.startAt)&&d.startAt<=(mono?monoDay:historical?historicalDay:time),'mission_not_started');
      check(!d.requiredOpenFunction||(','+(s.gameUser.closeFunctions||'')+',').indexOf(','+d.requiredOpenFunction+',')<0,'mission_function_closed');
      reward(s,c,d,time,changed);r.clearedCount=0;r.receivedAt=mono?progress.monoClaim(p,c,d.id,monoDay):historical?progress.annivClaim(p,c,ms):time;
      var delta=hydrate(key,[r],c)[0];delta.update=true;deltas.push(delta);
    });
    var body={resultCode:'success'};body[key]=deltas;
    var ids=Object.keys(changed.items);if(ids.length)body.userItemList=hydrate('userItemList',ids.map(function(id){return changed.items[id];}),c);
    if(changed.gameUser)body.gameUser=hydrate('gameUser',s.gameUser,c);
    p.missionClaimLast={requestKey:signature,revision:saved.revision+1,body:clone(body)};
    return {changed:true,profile:p,body:body};
  }
  function groups(profile,c){
    // This stage has no active limited-event definitions. Do not silently hide
    // imported limited missions behind an apparently successful empty panel.
    check(!(profile.state.userLimitedChallengeList||[]).length,'limited_mission_catalog_pending');
    check(Array.isArray(c.missions.activeLimitedGroups)&&!c.missions.activeLimitedGroups.length,'limited_mission_catalog_pending');
    return [];
  }
  function advance(before,p,c,event,ms,response,hydrate){if(progress)progress.advance(before,p,c,event,ms,response,hydrate);doppel.advance(p,c,ms);}
  return {project:project,apply:apply,groups:groups,monoPage:function(p,c,ms,body,hydrate){if(c.monogatariDaily&&progress)progress.monoPage(p,c,ms,body,hydrate);},advance:advance,doppelEnabled:doppel.enabled,receiveDoppel:doppel.apply};
}));
