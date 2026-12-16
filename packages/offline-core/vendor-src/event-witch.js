/* SPDX-License-Identifier: GPL-3.0-only
 * Collection-driven event rewards. Factor progress is not spent on a claim;
 * the awarded memoria and permanent claim record commit in the same profile.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'));
  else root.MagiaOfflineEventWitch=factory(root.MagiaOfflineGrowth);
}(this,function(growth){
  'use strict';
  var TYPES=['eyesight','hearing','smell','taste','touch'];
  function check(v,e){if(!v)throw Error(e);}
  function copy(v){if(v&&v.formatVersion===1&&v.state&&typeof MagiaNativeProfileJSON==='function')return MagiaNativeProfileJSON.clone(v);return JSON.parse(JSON.stringify(v));}
  function whole(n){return growth.integer(n)&&n>=0;}
  function stamp(t){check(typeof t==='string'&&/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(t),'invalid_witch_clock');
    var d=new Date(t.replace(/\//g,'-').replace(' ','T')+'Z');check(isFinite(d.getTime())&&d.toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')===t,'invalid_witch_clock');return t;}
  function rules(c){var w=c.eventWitch,r=w&&w.exchangePolicy;
    check(w&&r&&r.formatVersion===1&&r.factorConsumption===false&&r.onePerCharacter===true&&r.rewardLevel===50&&r.rewardLbCount===4,'missing_witch_exchange_rules');
    var e=w.eventWitchMaster;check(e&&e.eventType==='WITCH'&&e.eventId===w.eventWitch.eventId,'invalid_witch_event');
    check(stamp(e.startAt)<stamp(e.endAt)&&e.endAt<stamp(e.closeAt),'invalid_witch_period');
    check(Array.isArray(w.eventWitchCharaList)&&w.eventWitchCharaList.length>0,'missing_witch_characters');
    var chars={},pieces={},stories={};w.eventWitchCharaList.forEach(function(x){
      check(whole(x.charaId)&&x.charaId>0&&whole(x.rewardPieceId)&&x.rewardPieceId>0&&x.eventId===e.eventId&&whole(x.targetValue)&&x.targetValue>0,'invalid_witch_character');
      check(!chars[x.charaId]&&!pieces[x.rewardPieceId]&&!stories[x.storyId]&&typeof x.storyId==='string'&&x.storyId.length>0,'duplicate_witch_reward');
      chars[x.charaId]=pieces[x.rewardPieceId]=stories[x.storyId]=true;
      TYPES.forEach(function(t){check(typeof w.eventWitch[t+'ItemId']==='string'&&c.tables.item[w.eventWitch[t+'ItemId']]&&whole(x[t+'Factor']),'invalid_witch_factor');});
      var piece=c.tables.piece[String(x.rewardPieceId)];check(piece&&piece.rank==='RANK_4','missing_witch_reward_piece');
    });return w;
  }
  function view(c,w,all){if(c.eventWitch===w)return c;var out={};Object.keys(c).forEach(function(k){out[k]=c[k];});out.eventWitch=w;if(all)out.eventWitchInstances=all;return out;}
  function definitions(c){
    if(!c.eventWitchInstances)return c.eventWitch?{legacy:c.eventWitch}:{};
    var out={},sections={},quests={},factors={},rewards={},stories={};
    Object.keys(c.eventWitchInstances).forEach(function(key){
      var w=c.eventWitchInstances[key],e=w&&w.eventWitchMaster;if(!w||w.routesEnabled!==true)return;
      check(e&&String(e.eventId)===key,'witch_registry_identity');var m=mapRules(view(c,w));
      m.sections.forEach(function(id){check(!sections[id],'witch_shared_section');sections[id]=key;});
      w.questIds.forEach(function(id){check(!quests[id],'witch_shared_quest');quests[id]=key;});
      TYPES.forEach(function(t){var id=w.eventWitch[t+'ItemId'];check(!factors[id],'witch_shared_factor');factors[id]=key;});
      var token=e.viewParameterMap.SUBITEMID;check(typeof token==='string'&&token.length&&!factors[token],'witch_shared_box_currency');factors[token]=key;
      w.eventWitchCharaList.forEach(function(row){check(!rewards[row.rewardPieceId]&&!stories[row.storyId],'witch_shared_reward');rewards[row.rewardPieceId]=key;stories[row.storyId]=key;});
      check(!stories[e.startStoryId],'witch_shared_story');stories[e.startStoryId]=key;out[key]=w;
    });return out;
  }
  function scope(c,p,params,time,path){
    if(!c.eventWitchInstances)return c;var all=definitions(c),ids=Object.keys(all),matches=[],qid=params.questBattleId;
    var top=path==='/magica/api/page/EventWitchTopPage',exchange=/^\/magica\/api\/page\/EventWitchExchange(?:Anime)?Page$/.test(path),claim=path==='/magica/api/event/witch/pieceExchange';
    if(/^\/magica\/api\/quest\/native\//.test(path)&&p.battleSession&&p.battleSession.quest)qid=p.battleSession.quest.questBattleId;
    if(qid!==undefined)matches=ids.filter(function(k){return all[k].questIds.indexOf(Number(qid))>=0;});
    if(!matches.length&&claim&&params.charaId!==undefined)matches=ids.filter(function(k){return all[k].eventWitchCharaList.some(function(r){return r.charaId===params.charaId;});});
    if(!matches.length&&/^\/magica\/api\/userQuestAdventure\//.test(path)&&params.adventureId!==undefined)matches=ids.filter(function(k){var w=all[k],e=w.eventWitchMaster;return e.startStoryId===params.adventureId||e.viewParameterMap.ED_STORYID===params.adventureId||w.eventWitchCharaList.some(function(r){return r.storyId===params.adventureId;});});
    check(matches.length<=1,'witch_instance_binding_ambiguous');
    // The read-only landing page remains reachable through the exchange period.
    // Its client routes to exchange; sectionOpen/admit retain the battle endAt.
    if(!matches.length)matches=ids.filter(function(k){var e=all[k].eventWitchMaster;return time>=e.startAt&&time<=e.closeAt;});
    if(top||exchange){
      if(Object.prototype.hasOwnProperty.call(params,'eventId')){
        var id=params.eventId;check((typeof id==='number'&&whole(id)&&id>0)||(typeof id==='string'&&/^[1-9][0-9]*$/.test(id)),'witch_invalid_event_id');
        check(all[String(id)],'witch_event_not_restored');matches=matches.filter(function(k){return k===String(id);});
      }
      check(matches.length>0,'witch_not_open');
    }
    check(matches.length<=1,'witch_instance_period_ambiguous');return matches.length?view(c,all[matches[0]],all):c;
  }
  function owned(s,key){var a=s[key]||[];check(Array.isArray(a)&&a.every(function(x){return x.userId===s.gameUser.userId;}),'invalid_witch_owner_'+key);return a;}
  function points(p,c,charaId){var w=rules(c),a=w.eventWitchCharaList.filter(function(x){return x.charaId===charaId;});check(a.length===1,'unknown_witch_character');
    var s=p.state,items=owned(s,'userItemList'),total=0;
    TYPES.forEach(function(t){var id=w.eventWitch[t+'ItemId'],rows=items.filter(function(x){return x.itemId===id;});check(rows.length<=1,'duplicate_witch_factor');
      var q=rows.length?rows[0].quantity:0;check(whole(q)&&(!rows.length||!rows[0].environmentId||rows[0].environmentId==='COMMON'),'invalid_witch_factor_quantity');
      var n=q*a[0][t+'Factor'];check(whole(n)&&whole(total+n),'witch_factor_overflow');total+=n;
    });return {value:total,target:a[0].targetValue,character:a[0]};
  }
  function collected(p,pieceId){var s=p.state;
    return owned(s,'userPieceCollectionList').concat(owned(s,'userPieceList'),owned(s,'userPieceArchiveList')).some(function(x){return x.pieceId===pieceId;});
  }
  function open(p,w,time){var e=w.eventWitchMaster;stamp(time);check(p.state.user.tutorialId==='TU997','witch_tutorial_incomplete');check(time>=e.startAt&&time<=e.closeAt,'witch_outside_exchange_period');}
  function body(c,rows){return {resultCode:'success',userPieceList:rows.map(function(x){var a=copy(x);a.piece=copy(c.tables.piece[String(x.pieceId)]);return a;})};}
  function uuid(owner,event,chara){var text=owner+'|event-witch-reward|'+event+'|'+chara,out='',h,i,j;
    for(i=0;i<4;i++){h=2166136261+i;for(j=0;j<text.length;j++){h^=text.charCodeAt(j);h=(h+(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24))>>>0;}out+=('00000000'+h.toString(16)).slice(-8);}
    return out.slice(0,8)+'-'+out.slice(8,12)+'-4'+out.slice(13,16)+'-8'+out.slice(17,20)+'-'+out.slice(20);
  }
  function claim(saved,c,params,accountTime,contentTime){
    var w=rules(c);stamp(accountTime);check(params&&typeof params==='object'&&!Array.isArray(params)&&Object.keys(params).every(function(k){return k==='charaId'||k==='timeStamp';})&&whole(params.charaId),'invalid_witch_claim');
    check(whole(saved.revision),'invalid_witch_revision');var matches=w.eventWitchCharaList.filter(function(x){return x.charaId===params.charaId;});check(matches.length===1,'unknown_witch_character');
    var r=matches[0],p=saved.profile,s=p.state,key=w.eventWitchMaster.eventId+':'+r.charaId,claims=p.eventWitchClaims||{},old=claims[key];
    if(old){
      check(old.userId===s.gameUser.userId&&old.pieceId===r.rewardPieceId,'invalid_witch_claim_record');
      var current=owned(s,'userPieceList').filter(function(x){return x.id===old.ownedId;});check(current.length<=1&&(!current.length||current[0].pieceId===old.pieceId),'invalid_witch_claim_inventory');
      // Return current ownership only: a retry after archive/sale must not
      // resurrect a stale memoria or restore its previous protection/stats.
      return {changed:false,body:body(c,current)};
    }
    open(p,w,contentTime);
    check(!p.battleSession&&!p.scene0Session,'battle_or_story_in_progress');
    if(collected(p,r.rewardPieceId))return {changed:false,body:body(c,[])};
    var meter=points(p,c,r.charaId);check(meter.value>=meter.target,'insufficient_witch_factor');
    p=copy(p);s=p.state;var id=uuid(s.gameUser.userId,w.eventWitchMaster.eventId,r.charaId),piece=c.tables.piece[String(r.rewardPieceId)];
    check(!owned(s,'userPieceList').concat(owned(s,'userPieceArchiveList')).some(function(x){return x.id===id;}),'witch_reward_id_collision');
    var stats=growth.pieceStats(piece,50,4),award={id:id,userId:s.gameUser.userId,pieceId:r.rewardPieceId,level:50,experience:0,lbCount:4,attack:stats.attack,defense:stats.defense,hp:stats.hp,protect:false,archive:0,createdAt:accountTime};
    (s.userPieceList||(s.userPieceList=[])).push(award);
    (s.userPieceCollectionList||(s.userPieceCollectionList=[])).push({userId:s.gameUser.userId,pieceId:r.rewardPieceId,maxLevel:50,maxLbCount:4,createdAt:accountTime});
    (p.eventWitchClaims||(p.eventWitchClaims={}))[key]={userId:s.gameUser.userId,pieceId:r.rewardPieceId,ownedId:id,createdAt:accountTime};
    return {changed:true,profile:p,body:body(c,[award])};
  }
  function page(p,c,time,anime){var w=rules(c);open(p,w,time);var e=copy(w.eventWitchMaster),out={eventList:[e],eventWitchMaster:e};
    if(anime)return out;
    out.eventWitch=copy(w.eventWitch);out.eventWitchCharaList=copy(w.eventWitchCharaList);out.charaList=copy(w.charaList);
    out.rewardPieceList=w.eventWitchCharaList.map(function(r){return copy(c.tables.piece[String(r.rewardPieceId)]);});
    out.userPieceCollectionList=owned(p.state,'userPieceCollectionList').map(function(x){var a=copy(x);a.piece=copy(c.tables.piece[String(x.pieceId)]);return a;});return out;
  }
  function mapRules(c){var w=rules(c),e=w.eventWitchMaster,m=e.parameterMap;
    check(w.mapPolicy&&w.mapPolicy.formatVersion===1&&m,'missing_witch_map_rules');
    var sections=['NORMALSECTIONID','SUBSECTIONID','CHALLENGESECTIONID'].map(function(k){return Number(m[k]);}),seen={};
    sections.forEach(function(id){var s=c.tables.section[String(id)];check(whole(id)&&id>0&&!seen[id]&&s&&s.questType==='WITCH'&&s.eventId===e.eventId,'invalid_witch_map_section');seen[id]=true;stamp(s.openDate);});
    check(Array.isArray(w.questIds)&&w.questIds.length>0,'missing_witch_map_quests');seen={};
    w.questIds.forEach(function(id){var q=c.tables.questBattle[String(id)];check(whole(id)&&id>0&&!seen[id]&&q&&sections.indexOf(q.sectionId)>=0,'invalid_witch_map_quest');seen[id]=true;});
    return {event:w,sections:sections};
  }
  function hasMap(c){return !!(c.eventWitch&&c.eventWitch.mapPolicy);}
  function sectionOpen(s,c,w,time,id){var e=w.eventWitchMaster;
    return w.routesEnabled===true&&s.user.tutorialId==='TU997'&&time>=e.startAt&&time<=e.endAt&&time>=c.tables.section[String(id)].openDate;
  }
  // Reads project newly available rows; only an existing transaction persists
  // them. Travelling backwards hides entries without erasing earned progress.
  function projectOne(p,c,time,accountTime,ownedProjection){if(!hasMap(c))return p;
    var m=mapRules(c),w=m.event;stamp(time);stamp(accountTime);if(ownedProjection!==true)p=copy(p);var s=p.state,uid=s.gameUser.userId;
    var sections=owned(s,'userSectionList'),quests=owned(s,'userQuestBattleList');
    m.sections.forEach(function(id){var a=sections.filter(function(x){return x.sectionId===id;});check(a.length<=1,'duplicate_witch_section');var available=sectionOpen(s,c,w,time,id);
      if(a.length)a[0].canPlay=available;
      else if(available)sections.push({userId:uid,sectionId:id,canPlay:true,cleared:false,createdAt:accountTime});
    });
    // mapRules already proved that the catalog IDs are distinct positive
    // integers. Count just those IDs, not the entire save, once per instance.
    // Ownership still covers every row. Report duplicates in catalog order.
    var counts=Object.create(null);
    w.questIds.forEach(function(id){counts[id]=0;});
    quests.forEach(function(row){
      var id=row.questBattleId;
      if(typeof id==='number'&&counts[id]!==undefined)counts[id]++;
    });
    w.questIds.forEach(function(id){var q=c.tables.questBattle[String(id)];check(counts[id]<=1,'duplicate_witch_quest');
      if(counts[id]===0&&sectionOpen(s,c,w,time,q.sectionId))quests.push({userId:uid,questBattleId:id,cleared:false,missionStatus1:'NON_CLEAR',missionStatus2:'NON_CLEAR',missionStatus3:'NON_CLEAR',rewardDone:false,clearCount:0,maxDamage:0,createdAt:accountTime});
    });s.userSectionList=sections;s.userQuestBattleList=quests;return p;
  }
    // Admit only a normal main/awakening quest or a matching saved session/receipt.
    // Event starts and reward writers never obtain this ordinary projection.
    function ordinaryTxnId(profile,c,method,path,params){
      if(method!=='POST')return null;
      var id,ids,row,who=profile.state.gameUser.userId,run=params.userQuestBattleResultId;
      if(path==='/magica/api/quest/start'){id=params.questBattleId;if(profile.battleSession&&(!profile.battleSession.quest||profile.battleSession.quest.questBattleId!==id))return null;}
      else if(typeof run==='string'&&run&&['/magica/api/quest/native/get','/magica/api/quest/native/resume/check','/magica/api/quest/native/result/send'].indexOf(path)>=0){
        var a=profile.battleSession;
        if(a&&a.id===run&&a.record&&a.record.id===run&&a.record.userId===who&&a.quest&&a.quest.questBattleId===a.record.questBattleId)id=a.quest.questBattleId;
        else if(path==='/magica/api/quest/native/result/send'){
          ids=(profile.battleReceipts||[]).filter(function(r){return r.id===run;});
          row=ids.length===1&&ids[0].response&&ids[0].response.userQuestBattleResultList;
          if(row&&row.length===1&&row[0].id===run&&row[0].userId===who)id=row[0].questBattleId;
        }
      }
      if(!Number.isSafeInteger(id))return null;
      var q=c.tables.questBattle[id],sec=q&&c.tables.section[q.sectionId],def=c.battle&&c.battle.quests&&c.battle.quests[id];
      return q&&q.questBattleId===id&&!q.eventId&&sec&&!sec.eventId&&(sec.questType==='MAIN'||sec.questType==='ENHANCEMENT_AROUSAL')&&def&&def.normalParty===true?id:null;
    }
    function prepareOrdinary1063View(profile,catalog,method,path,params,saved){
      var reading=(method==='GET'||method==='POST')&&(path==='/magica/api/page/SupportSelect'||path==='/magica/api/page/DeckFormation');
      if(!saved||!reading&&!ordinaryTxnId(profile,catalog,method,path,params))return;
      if(path==='/magica/api/quest/native/resume/check')reading=true;
      var state=profile.state,db=catalog.firstNanohaNative,owner=state.gameUser.userId,sets=[];
      if(!db||db.eventId!==1063||typeof owner!=='string'||!owner)return;
      function key(row,kind){
        if(!row||row.eventId!=null&&row.eventId!==1063)return null;
        var n,s,q,v;
        if(kind==='quest'){
          n=row.questBattleId;v=row.questBattle;
          if(!Number.isSafeInteger(n)||!v||v.eventId!==1063||v.questBattleId!==n)return null;
          q=db.quests[n]&&db.quests[n].master;
          if(!q||q.questBattleId!==n||q.eventId!==1063||v.sectionId!==q.sectionId||row.sectionId!=null&&row.sectionId!==q.sectionId)return null;
          s=db.sections[q.sectionId];
        }else{
          v=kind==='point'?row.point:row.section;
          if(!v||v.eventId!==1063||!Number.isSafeInteger(v.sectionId))return null;
          s=db.sections[v.sectionId];
          if(kind==='point'){
            n=row.pointId;if(!Number.isSafeInteger(n)||n<=0||v.pointId!==n)return null;
          }else{
            n=row.sectionId;if(n!==v.sectionId||row.questType!=null&&row.questType!=='SINGLERAID'||v.questType!=null&&v.questType!=='SINGLERAID')return null;
          }
        }
        if(!s||s.sectionId!==v.sectionId||s.eventId!==1063||s.questType!=='SINGLERAID')return null;
        return kind==='point'?s.sectionId+':'+n:String(n);
      }
      function project(k,kind,field){
        var rows=state[k];if(!Array.isArray(rows)||!rows.some(function(r){return r&&r.userId!==owner;}))return;
        var owned=Object.create(null),valid=Object.create(null);
        rows.forEach(function(r){
          if(!r||r.userId!==owner)return;
          var raw=r[field];owned[raw]=(owned[raw]||0)+1;
          var id=key(r,kind);if(id!==null)valid[id]=true;
        });
        // Only drop a shadow of one unambiguous, separately present owned row.
        // If anything is unverifiable leave the existing owner rejection in force.
        var held=[];var cleaned=rows.filter(function(r,i){
          if(r&&r.userId===owner)return true;
          var id=key(r,kind),foreign=r&&typeof r.userId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.userId);
          if(foreign&&id!==null&&valid[id]&&owned[r[field]]===1){held.push([i,r]);return false;}
          if(kind==='point'&&r&&(r.eventId===1063||r.point&&(r.point.eventId===1063||db.sections[r.point.sectionId])))throw Error('invalid_formation_owner_'+k);
          return true;
        });
        if(held.length){state[k]=cleaned;if(!reading)sets.push([k,field,cleaned.map(function(row){return row?[row.userId,row[field]]:null;}),held]);}
      }
      project('userSectionList','section','sectionId');
      project('userQuestBattleList','quest','questBattleId');
      project('userEventSingleRaidPointList','point','pointId');
      // Global projectors only receive the owner view. Put the *exact* foreign
      // records back before dispatching any battle handler or save. Never infer
      // insertion positions when another projection removes/reorders old rows.
      if(sets.length)return function(st){sets.forEach(function(z){
        var old=z[2],kept=z[3],now=st[z[0]],field=z[1],i,h=0,out=[];
        check(Array.isArray(now)&&now.length>=old.length,'ordinary_legacy_projection_shape');
        for(i=0;i<old.length;i++)check(now[i]&&old[i]&&now[i][field]===old[i][1]&&now[i].userId===old[i][0],'ordinary_legacy_projection_order');
        for(i=0;i<now.length;i++){while(h<kept.length&&out.length===kept[h][0])out.push(kept[h++][1]);out.push(now[i]);}
        while(h<kept.length&&out.length===kept[h][0])out.push(kept[h++][1]);
        check(h===kept.length,'ordinary_legacy_projection_order');st[z[0]]=out;
      });};

    }
  function project(p,c,time,accountTime,ownedProjection,method,path,params,saved){
    if(!c.eventWitchInstances)return projectOne(p,c,time,accountTime,ownedProjection);
    if(ownedProjection!==true)p=copy(p);var rejoin=prepareOrdinary1063View(p,c,method,path,params,saved);if(rejoin)saved.rejoin1063=rejoin;var all=definitions(c);
    Object.keys(all).forEach(function(k){p=projectOne(p,view(c,all[k],all),time,accountTime,true);});return p;
  }
  function metadata(s,c,time){if(!hasMap(c)||c.eventWitch.routesEnabled!==true)return {};
    var w=mapRules(c).event,e=w.eventWitchMaster;stamp(time);
    if(s.user.tutorialId!=='TU997')return {eventList:[],eventWitchMaster:null,eventWitch:null,eventWitchCharaList:[]};
    return {eventList:time>=e.startAt&&time<=e.closeAt?[copy(e)]:[],eventWitchMaster:copy(e),eventWitch:copy(w.eventWitch),eventWitchCharaList:copy(w.eventWitchCharaList)};
  }
  function top(p,c,time){var m=mapRules(c),s=p.state,out=metadata(s,c,time),allSections=m.sections.slice();
    if(c.eventWitchInstances){allSections=[];var all=definitions(c);Object.keys(all).forEach(function(k){allSections=allSections.concat(mapRules(view(c,all[k],all)).sections);});}
    check(m.event.routesEnabled===true,'witch_map_not_enabled');
    // The original map uses all supplied rows, not their canPlay flags. Send a
    // fresh projection even to a warm page so a later date cannot leak points.
    out.userSectionList=owned(s,'userSectionList').filter(function(x){return allSections.indexOf(x.sectionId)<0||(m.sections.indexOf(x.sectionId)>=0&&sectionOpen(s,c,m.event,time,x.sectionId));}).map(copy);
    out.userQuestBattleList=owned(s,'userQuestBattleList').filter(function(x){var q=c.tables.questBattle[String(x.questBattleId)];return !q||allSections.indexOf(q.sectionId)<0||(m.sections.indexOf(q.sectionId)>=0&&sectionOpen(s,c,m.event,time,q.sectionId));}).map(copy);
    return out;
  }
  function admit(p,c,params,time){if(!hasMap(c))return;
    var m=mapRules(c),q=c.tables.questBattle[String(params.questBattleId)];
    if(!q||m.sections.indexOf(q.sectionId)<0)return;
    // Frozen retries/settlements survive the deadline; battle.start validates
    // that the repeated request exactly matches the existing transaction.
    if(p.battleSession)return;
    check(m.event.routesEnabled===true,'witch_map_not_enabled');stamp(time);
    check(m.event.questIds.indexOf(params.questBattleId)>=0,'unknown_witch_map_quest');
    check(sectionOpen(p.state,c,m.event,time,q.sectionId),'witch_battle_not_open');
  }
  function register(saved,c,params,skipped,accountTime,contentTime){
    if(!c.eventWitch||c.eventWitch.routesEnabled!==true)return null;
    var w=rules(c),e=w.eventWitchMaster,story=params.adventureId,matches=w.eventWitchCharaList.filter(function(x){return x.storyId===story;}),op=hasMap(c)&&story===e.startStoryId,ed=hasMap(c)&&story===e.viewParameterMap.ED_STORYID;
    if(!matches.length&&!op&&!ed)return null;
    check(Object.keys(params).every(function(k){return k==='adventureId'||k==='timeStamp';}),'invalid_witch_story_request');stamp(accountTime);
    var p=saved.profile;
    if(op||ed){open(p,w,contentTime);check(op?contentTime<=e.endAt:contentTime>e.endAt,'witch_story_not_open');}
    else check(collected(p,matches[0].rewardPieceId),'witch_reward_not_claimed');
    check(!p.battleSession&&!p.scene0Session,'battle_or_story_in_progress');
    // A permanently acquired story stays registered across historical dates.
    var rows=owned(p.state,'userQuestAdventureList'),found=rows.filter(function(x){return x.adventureId===story;});check(found.length<=1,'duplicate_witch_story');
    if(found.length&&found[0].skipped===skipped)return {changed:false,body:{resultCode:'success',userQuestAdventureList:[copy(found[0])]}};
    p=copy(p);rows=p.state.userQuestAdventureList||(p.state.userQuestAdventureList=[]);var row=rows.filter(function(x){return x.adventureId===story;})[0];
    if(!row){row={userId:p.state.gameUser.userId,adventureId:story,createdAt:accountTime};rows.push(row);}row.skipped=skipped;
    return {changed:true,profile:p,body:{resultCode:'success',userQuestAdventureList:[copy(row)]}};
  }
  function settlementRejoin(saved,c,params){return prepareOrdinary1063View(saved.profile,c,'POST','/magica/api/quest/native/result/send',params,saved);}
  function finishOrdinaryView(saved){if(saved.rejoin1063){saved.rejoin1063(saved.profile.state);delete saved.rejoin1063;}return saved.profile;}
  return {settlementRejoin:settlementRejoin,finishOrdinaryView:finishOrdinaryView,scope:scope,definitions:definitions,points:points,claim:claim,page:page,register:register,project:project,metadata:metadata,top:top,admit:admit};
}));
