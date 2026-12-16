/* SPDX-License-Identifier: GPL-3.0-only
 * Offline patrol scheduling/settlement core. Empirical bundle sampling is an
 * explicitly labelled offline approximation, never an official probability.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'),require('./content-clock'));
  else root.MagiaOfflinePatrol=factory(root.MagiaOfflineGrowth,root.MagiaOfflineContentClock);
}(this,function(growth,clock){
  'use strict';
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function check(v,e){if(!v)throw Error(e);}
  function whole(v){return growth.integer(v)&&v>=0;}
  function add(a,b){check(whole(a)&&whole(b)&&whole(a+b),'patrol_overflow');return a+b;}
  function one(rows,key,value){var out=rows.filter(function(r){return r[key]===value;});check(out.length===1,'patrol_missing_or_duplicate_'+key);return out[0];}
  function rules(c){check(c.patrol&&c.patrol.formatVersion===1,'missing_patrol_catalog');return c.patrol;}
  function area(c,id){return one(rules(c).areaList,'patrolAreaId',id);}
  function master(c,kind,id){var out=c.tables[kind]&&c.tables[kind][String(id)];check(out,'patrol_missing_master_'+kind+'_'+id);return out;}
  function duration(a){check(typeof a.duration==='string'&&/^\d{6}$/.test(a.duration),'invalid_patrol_duration');var h=+a.duration.slice(0,2),m=+a.duration.slice(2,4),s=+a.duration.slice(4);check(m<60&&s<60&&h*3600+m*60+s>0,'invalid_patrol_duration');return (h*3600+m*60+s)*1000;}
  // Receipts retain earned rewards and owned-row snapshots, never duplicate
  // immutable masters which replay() already hydrates from the current catalog.
  // Work only on an owned clone. The v1 receipt shape and old replay remain valid.
  function compactReceipt(body){
    if(!body||typeof body!=='object')return body;
    var fields={userCardList:'card',userCharaList:'chara',userGiftList:'gift',userPatrolList:'patrolArea'};
    Object.keys(fields).forEach(function(key){
      if(Array.isArray(body[key]))body[key].forEach(function(row){if(row&&typeof row==='object')delete row[fields[key]];});
    });return body;
  }
  // Copy-on-write serialization view. Historical receipts can duplicate megabytes
  // of immutable catalog masters even before a patrol is touched after upgrade.
  // Retain every owned row, reward, receipt identity, replay record and active run.
  function compactForSave(p){
    var x=p&&p.patrolLedger;
    if(!x||typeof x!=='object'||Array.isArray(x)||x.version!==1||!p.state||!p.state.gameUser||typeof x.userId!=='string'||!x.userId.length||x.userId!==p.state.gameUser.userId||!whole(x.generation))return p;
    var fields={userCardList:'card',userCharaList:'chara',userGiftList:'gift',userPatrolList:'patrolArea'},next=x;
    function shallow(v){var out={};Object.keys(v).forEach(function(k){out[k]=v[k];});return out;}
    function bodyView(body){
      if(!body||typeof body!=='object'||Array.isArray(body))return body;
      var out=body;
      Object.keys(fields).forEach(function(key){
        var rows=body[key];if(!Array.isArray(rows))return;
        rows.forEach(function(row,i){
          if(!row||typeof row!=='object'||Array.isArray(row)||!Object.prototype.hasOwnProperty.call(row,fields[key]))return;
          if(out===body)out=shallow(body);
          if(out[key]===rows)out[key]=rows.slice();
          var copy=shallow(row);delete copy[fields[key]];out[key][i]=copy;
        });
      });return out;
    }
    if(Array.isArray(x.receipts))x.receipts.forEach(function(receipt,i){
      if(!receipt||typeof receipt!=='object'||Array.isArray(receipt))return;
      var body=bodyView(receipt.body);if(body===receipt.body)return;
      if(next===x)next=shallow(x);
      if(next.receipts===x.receipts)next.receipts=x.receipts.slice();
      var copy=shallow(receipt);copy.body=body;next.receipts[i]=copy;
    });
    if(x.lastBatchEnd&&typeof x.lastBatchEnd==='object'&&!Array.isArray(x.lastBatchEnd)){
      var body=bodyView(x.lastBatchEnd.body);
      if(body!==x.lastBatchEnd.body){if(next===x)next=shallow(x);next.lastBatchEnd=shallow(x.lastBatchEnd);next.lastBatchEnd.body=body;}
    }
    if(next===x)return p;
    var out=shallow(p);out.patrolLedger=next;return out;
  }

  // Single-claim snapshots are still independent data, without a JSON string
  // round trip when the same native copier used for profile rows is available.
  function claimCopy(v){
    if(v&&typeof v==='object'&&typeof MagiaNativeProfileJSON==='function'&&typeof MagiaNativeProfileJSON.clone==='function')
      return MagiaNativeProfileJSON.clone(v);
    return clone(v);
  }
  function ledger(p,c,viewOnly,singleWrite){
    var x=p.patrolLedger,uid=p.state.gameUser.userId;
    if(!x){
      check(!(p.state.userPatrolList||[]).length,'patrol_existing_progress_migration_required');
      return {version:1,userId:uid,generation:0,cursors:clone(rules(c).roots),active:{},history:{},receipts:[]};
    }
    check(x.version===1&&x.userId===uid&&whole(x.generation),'invalid_patrol_ledger');
    // Model projection and single receipt lookup may read the original.
    // Every ledger mutation still owns and compacts a complete working copy.
    if(viewOnly===true)return x;
    x=singleWrite===true?claimCopy(x):clone(x);
    if(Array.isArray(x.receipts))x.receipts.forEach(function(receipt){if(receipt)compactReceipt(receipt.body);});
    if(x.lastBatchEnd)compactReceipt(x.lastBatchEnd.body);
    return x;
  }
  // A local continuation policy, not recovery of the old server settlement.
  // Only the reviewed fourth sanitized preset is admitted. Original state rows
  // remain untouched; v1 history/active/cursors own all future local progress.
  function prepareImported(p,c,wall,random){
    var pv=p.provenance,rows=p.state.userPatrolList;
    if(p.patrolLedger!==undefined||p.kind!=='imported-progress'||!pv||
       pv.sourceKind!=='sanitized_CN_progress_v1'||pv.preset!=='fourth-progress-v1')return {changed:false,profile:p};
    check(whole(wall),'invalid_patrol_clock');
    check(!p.battleSession&&!p.scene0Session,'patrol_import_busy');
    check(Array.isArray(rows)&&rows.length===rules(c).areaList.length&&rows.length===22,'invalid_patrol_import_count');
    check(rules(c).rewardPolicy==='offline-patrol-observed-bundles-v1','patrol_import_reward_policy');
    project(p,c,wall); // Existing exact-owner/result/area validation, no mutation.
    var uid=p.state.gameUser.userId,x={version:1,userId:uid,generation:1,cursors:{},active:{},history:{},receipts:[]},seenIds={},seenChars={},active=0,complete=0;
    rows.forEach(function(row){
      var a=area(c,row.patrolAreaId),group=String(a.areaKey),res=row.userPatrolResult;
      check(!seenIds[res.id],'duplicate_patrol_import_result');seenIds[res.id]=true;
      x.history[String(a.patrolAreaId)]=clone(row);
      if(row.canPlay===true){check(x.cursors[group]===undefined,'duplicate_patrol_import_cursor');x.cursors[group]=a.patrolAreaId;}
      else check(row.canPlay===false,'invalid_patrol_import_cursor');
      if(res.status==='COMPLETE'){complete++;return;}
      check(row.canPlay===true&&res.deckType===90+a.areaKey&&!x.active[group]&&whole(res.totalForces),'invalid_patrol_import_active');
      check(typeof res.startedAt==='string'&&isFinite(clock.parse(res.startedAt)),'invalid_patrol_import_start');
      var deck=one(p.state.userDeckList,'deckType',res.deckType),cards=[],charas=[];
      check(deck.userId===uid,'foreign_patrol_import_deck');
      for(var i=1;i<=5;i++){
        var cid=res['charaId'+i];check(whole(cid)&&cid>0&&!seenChars[cid],'invalid_patrol_import_party');seenChars[cid]=true;
        var ch=one(p.state.userCharaList,'charaId',cid),card=one(p.state.userCardList,'id',ch.userCardId),def=master(c,'card',card.cardId);
        check(ch.userId===uid&&card.userId===uid&&card.enabled===true&&def.charaNo===cid&&deck['userCardId'+i]===card.id,'invalid_patrol_import_card');
        cards.push(card.id);charas.push(cid);
      }
      // Preserve the recorded expedition strength. Recomputing today's cards
      // would substitute a different tier for the historical party snapshot.
      var plan=freezePlan(c,a,res.totalForces,random);
      plan.origin='offline-imported-patrol-supplement-v1';plan.originalSettlementRecovered=false;
      x.active[group]={result:clone(res),wallStartedAt:wall,durationMs:duration(a),plan:plan,cardIds:cards,charaIds:charas,imported:true};active++;
    });
    check(active===3&&complete===19&&Object.keys(x.cursors).length===3,'invalid_patrol_import_groups');
    Object.keys(rules(c).roots).forEach(function(group){check(x.active[group]&&x.cursors[group]===x.active[group].result.patrolAreaId,'invalid_patrol_import_cursor');});
    x.migration={version:1,policy:'offline-patrol-import-full-duration-v1',adoptedAtWall:wall,originalTimingRecovered:false,originalSettlementRecovered:false,
      notice:'历史巡逻转为本地接管：原22行和3支在途队伍保留。从接管时起重新计完整8/12/12小时；奖励按离线记录抽样，并非原次服务端结算。',
      sourceRows:'state.userPatrolList',archivedCompleted:19,importedActive:3};
    var out=clone(p);out.patrolLedger=x;return {changed:true,profile:out};
  }
  function unlocked(p,c,a,wall){
    var root=area(c,rules(c).roots[String(a.areaKey)]);
    // Patrol is permanent offline content. Its historical launch date must
    // not hide owned progress; expedition duration still uses wall time.
    return (p.state.userSectionList||[]).some(function(x){return x.userId===p.state.gameUser.userId&&x.sectionId===root.conditionSectionId&&x.cleared===true;});
  }
  // Preserve isolation even for old JSON with non-scalar identifiers or dates.
  function detachedScalar(v){return v&&typeof v==='object'?clone(v):v;}
  function shownResult(r,p,wall){
    var out=clone(r.result);
    // The displayed civil clock follows the selected era, but changing era
    // never earns expedition hours. Wall-clock elapsed survives restart.
    out.startedAt=clock.format(clock.time(p,wall)-Math.max(0,wall-r.wallStartedAt));
    if(r.imported===true){out.offlineOriginalStartedAt=detachedScalar(r.result.startedAt);out.offlineTimingPolicy='offline-patrol-import-full-duration-v1';}
    return out;
  }
  function project(p,c,wall){return projectModels(p,c,wall,null);}
  // Only a single claim needs a partial view. Still visit every history,
  // cursor and active result; a bad row outside the reply must still fail.
  // The selector is internal and depends only on the stable area id.
  function claimRows(p,c,wall,single,keep){
    return projectModels(p,c,wall,single?keep:null).userPatrolList.filter(keep);
  }
  function claimGeneration(p,c,wall){
    // Re-check the actual final clock, including legacy receipts with no rows.
    return projectModels(p,c,wall,function(){return false;}).offlinePatrolGeneration;
  }
  function projectModels(p,c,wall,keep){
    check(whole(wall),'invalid_patrol_clock');
    // The fourth bundled CN archive carries original patrol snapshots, not the
    // local scheduler's wall clock, frozen reward plans or replay receipts.
    // Hydrate reads only; mutations still go through ledger() and fail closed.
    var uid=p.state.gameUser.userId, rows=p.state.userPatrolList, pv=p.provenance;
    if(p.patrolLedger===undefined&&p.kind==='imported-progress'&&pv&&
       pv.sourceKind==='sanitized_CN_progress_v1'&&pv.preset==='fourth-progress-v1'&&Array.isArray(rows)&&rows.length){
      var seen={};
      var archived=rows.map(function(r){
        check(r&&r.userId===uid&&whole(r.patrolAreaId)&&!seen[r.patrolAreaId]&&whole(r.clearCount),'invalid_imported_patrol_row');
        seen[r.patrolAreaId]=true;
        var res=r.userPatrolResult;
        check(res&&res.userId===uid&&res.patrolAreaId===r.patrolAreaId&&typeof res.id==='string'&&res.id.length&&
          res.id===r.userPatrolResultId&&(res.status==='COMPLETE'||res.status==='EXPEDITION'),'invalid_imported_patrol_result');
        var out=clone(r);out.patrolArea=clone(area(c,r.patrolAreaId));return out;
      });
      return {patrolAreaList:clone(rules(c).areaList),userPatrolList:archived,offlinePatrolGeneration:0};
    }
    var x=ledger(p,c,true);
    var models={patrolAreaList:keep?null:clone(rules(c).areaList),offlinePatrolGeneration:x.generation,userPatrolList:rules(c).areaList.map(function(a){
      var h=x.history[String(a.patrolAreaId)],row=h?clone(h):{userId:uid,patrolAreaId:a.patrolAreaId,clearCount:0,createdAt:p.state.gameUser.createdAt};
      var live=x.active[String(a.areaKey)];
      // Original PatrolTop selects the first canPlay row in each area. Keep an
      // existing expedition visible across era/eligibility changes, without
      // exposing another cursor row. New departures still use unlocked() in begin().
      // Only the response's area masters need detached copies. Discarded
      // rows stay private and follow the same validation and time conversion.
      row.patrolArea=(!keep||keep(row))?clone(a):null;
      row.canPlay=live?live.result.patrolAreaId===a.patrolAreaId:
        x.cursors[String(a.areaKey)]===a.patrolAreaId&&unlocked(p,c,a,wall);
      if(live&&live.result.patrolAreaId===a.patrolAreaId){row.userPatrolResultId=detachedScalar(live.result.id);row.userPatrolResult=shownResult(live,p,wall);}
      return row;
    })};
    // Keep the import record in the save; only the inherited trips use its timing policy.
    if(x.migration&&Object.keys(x.active).some(function(group){
      var live=x.active[group];return live&&live.imported===true;
    }))models.offlinePatrolMigration=clone(x.migration);
    return models;
  }
  function selectedSlots(a,forces){
    var result=[];['', 'bonus1','bonus2','bonus3'].forEach(function(prefix,index){
      if(index&&forces<a['targetTotalForces'+index])return;
      for(var i=1;i<30;i++){var item=a[(prefix?prefix+'DropItem':'dropItem')+i];if(item)result.push(item);}
    });return result;
  }
  function parseReward(code){
    var m=/^(RICHE)_(\d+)$/.exec(code);
    if(m)return {type:m[1],quantity:Number(m[2])};
    m=/^(GIFT)_(\d+)_(\d+)$/.exec(code);
    check(m,'unsupported_patrol_reward');return {type:m[1],id:Number(m[2]),quantity:Number(m[3])};
  }
  function freezePlan(c,a,forces,random){
    var r=rules(c);check(r.rewardPolicy==='verified-patrol-weights-v1'||r.rewardPolicy==='offline-patrol-observed-bundles-v1','patrol_original_drop_weights_missing');
    var out={codes:[],exp:a.exp,cardExp:a.cardExp,riche:a.riche,bonds:a.baseBondsPt};
    ['exp','cardExp','riche','bonds'].forEach(function(k){check(whole(out[k]),'invalid_patrol_reward_value');});
    check(out.exp===0,'patrol_rank_reward_rule_missing');
    if(r.rewardPolicy==='offline-patrol-observed-bundles-v1'){
      var tier=0;for(var t=1;t<=3;t++)if(forces>=a['targetTotalForces'+t])tier=t;
      var data=r.observedRewards,bin=data&&data.areas[String(a.patrolAreaId)]&&data.areas[String(a.patrolAreaId)][String(tier)];
      check(data&&data.rewardPolicy===r.rewardPolicy&&data.officialProbabilitiesRecovered===false&&bin&&whole(bin.samples)&&bin.samples>0&&Array.isArray(bin.outcomes)&&bin.outcomes.length,'patrol_observed_rewards_missing');
      var sum=0;bin.outcomes.forEach(function(v){check(whole(v.count)&&v.count>0&&Array.isArray(v.codes),'invalid_patrol_observed_reward');sum=add(sum,v.count);});
      check(sum===bin.samples,'invalid_patrol_observed_reward');
      var draw=random();check(typeof draw==='number'&&isFinite(draw)&&draw>=0&&draw<1,'invalid_patrol_random');
      var n=Math.floor(draw*sum),chosen;
      for(var j=0;j<bin.outcomes.length;j++){if(n<bin.outcomes[j].count){chosen=bin.outcomes[j];break;}n-=bin.outcomes[j].count;}
      // Whole observed bundles preserve correlated rewards. Missing-tier
      // projection is performed and documented by the data compiler, not here.
      var slots=selectedSlots(a,forces),at=0;
      chosen.codes.forEach(function(code){
        while(at<slots.length&&!Object.keys(slots[at]).some(function(k){return /^rewardCode\d+$/.test(k)&&slots[at][k]===code;}))at++;
        check(at<slots.length,'invalid_patrol_observed_reward');at++;
        var reward=parseReward(code);check(whole(reward.quantity)&&reward.quantity>0,'invalid_patrol_reward_quantity');if(reward.type==='GIFT')master(c,'gift',reward.id);
        out.codes.push(code);
      });
      out.rewardPolicy=r.rewardPolicy;out.bonusTier=tier;return out;
    }
    selectedSlots(a,forces).forEach(function(slot){
      var w=r.dropWeights[String(slot.dropItemId)],sum=0;
      check(w&&typeof w.source==='string'&&w.source.length&&Array.isArray(w.choices)&&w.choices.length,'patrol_drop_weight_unverified');
      var possible=Object.keys(slot).filter(function(k){return /^rewardCode\d+$/.test(k);}).map(function(k){return slot[k];});
      w.choices.forEach(function(v){check((v.code===null||possible.indexOf(v.code)>=0)&&whole(v.weight),'invalid_patrol_drop_weight');sum=add(sum,v.weight);});
      check(sum>0,'invalid_patrol_drop_weight');var draw=random();check(typeof draw==='number'&&isFinite(draw)&&draw>=0&&draw<1,'invalid_patrol_random');
      var value=Math.floor(draw*sum),chosen;
      for(var i=0;i<w.choices.length;i++){var v=w.choices[i];if(value<v.weight){chosen=v.code;break;}value-=v.weight;}
      if(chosen!==null){var reward=parseReward(chosen);check(whole(reward.quantity)&&reward.quantity>0,'invalid_patrol_reward_quantity');if(reward.type==='GIFT')master(c,'gift',reward.id);out.codes.push(chosen);}
    });return out;
  }
  function forces(s,c,cards,a){
    // CardUtil merges owned character first, then card. PatrolDeckView uses
    // base stats, permanent addends and backboneCommon's attribute-status
    // projection, not equipped memoria or awakening percentage bonuses.
    return cards.reduce(function(total,card){
      var cid=master(c,'card',card.cardId).charaNo,chara=one(s.userCharaList,'charaId',cid),n=0;
      check(chara.userId===s.gameUser.userId&&card.userId===s.gameUser.userId,'patrol_card_not_owned');
      ['attack','defense','hp','addendAttack','addendDefense','addendHp'].forEach(function(k){var v=card[k]===undefined?chara[k]:card[k];n=add(n,v===undefined?0:v);});
      var attribute=master(c,'chara',cid).attributeId,composed={HP:0,ATTACK:0,DEFENSE:0};
      (s.userStatusList||[]).forEach(function(row){
        if(typeof row.statusId==='string'&&row.statusId.indexOf(attribute)>=0){
          check(row.userId===s.gameUser.userId,'foreign_patrol_status');
          Object.keys(composed).forEach(function(k){if(row.statusId.indexOf(k)>=0)composed[k]=row.point;});
        }
      });
      Object.keys(composed).forEach(function(k){n=add(n,composed[k]);});
      if(a.forcesBonusAttributeId==='ALL'||a.forcesBonusAttributeId===attribute)n=Math.round(n*1.5);
      return add(total,n);
    },0);
  }
  function begin(p,c,params,wall,random){return beginTeam(p,c,params,wall,random,false);}
  // The batch caller already owns a private working copy. Publish it only
  // after all teams succeed; single-team calls still fork their own profile.
  function beginTeam(p,c,params,wall,random,owned){
    check(!p.battleSession,'battle_in_progress');check(whole(wall),'invalid_patrol_clock');
    check(Object.keys(params).every(function(k){return ['patrolAreaId','deckType','userCardIds','_offlinePatrolFrom','timeStamp'].indexOf(k)>=0;}),'unexpected_patrol_parameter');
    check(whole(params.patrolAreaId)&&whole(params.deckType)&&whole(params._offlinePatrolFrom),'invalid_patrol_start');
    var x=ledger(p,c),key=JSON.stringify([params.patrolAreaId,params.deckType,params.userCardIds,params._offlinePatrolFrom]);
    if(x.lastStart&&x.lastStart.key===key){return {profile:(owned ? p : clone(p)),body:clone(x.lastStart.body),changed:false};}
    check(params._offlinePatrolFrom===x.generation,'stale_patrol_generation');
    var a=area(c,params.patrolAreaId),group=String(a.areaKey);
    check(params.deckType===90+a.areaKey&&x.cursors[group]===a.patrolAreaId,'invalid_patrol_rotation');check(unlocked(p,c,a,wall),'patrol_area_locked');
    // The transport refreshes generation after a successful start. A queued
    // second click can therefore carry the new generation, not lastStart.key.
    // Replay only the exact currently active expedition; never replace its
    // members, restart its clock, reroll rewards or claim an occupied area.
    var live=x.active[group];
    if(live&&live.result.patrolAreaId===params.patrolAreaId&&live.result.deckType===params.deckType&&
       Array.isArray(params.userCardIds)&&JSON.stringify(live.cardIds)===JSON.stringify(params.userCardIds)){
      var activeDeck=one(p.state.userDeckList,'deckType',params.deckType);
      var replayBody={resultCode:'success',userDeckList:[clone(activeDeck)],
        userPatrolList:project(p,c,wall).userPatrolList.filter(function(v){return v.patrolAreaId===params.patrolAreaId;}),
        userPatrolResultList:[shownResult(live,p,wall)]};
      return {profile:(owned ? p : clone(p)),body:replayBody,changed:false};
    }
    check(!live,'patrol_area_busy');
    check(Array.isArray(params.userCardIds)&&params.userCardIds.length>0&&params.userCardIds.length<=5,'invalid_patrol_party');
    var profile=(owned ? p : clone(p)),s=profile.state,uid=s.gameUser.userId,seen={},cards=[],charas=[];
    params.userCardIds.forEach(function(id){
      check(typeof id==='string'&&!seen[id],'duplicate_patrol_card');seen[id]=true;var card=one(s.userCardList,'id',id),def=master(c,'card',card.cardId),chara=one(s.userCharaList,'charaId',def.charaNo);
      check(card.userId===uid&&card.enabled===true&&chara.userId===uid&&chara.userCardId===id,'patrol_card_not_owned');
      check(charas.indexOf(chara.charaId)<0,'duplicate_patrol_character');
      Object.keys(x.active).forEach(function(g){check(x.active[g].charaIds.indexOf(chara.charaId)<0,'patrol_character_busy');});
      cards.push(card);charas.push(chara.charaId);
    });
    var strength=forces(s,c,cards,a),plan=freezePlan(c,a,strength,random),generation=add(x.generation,1),stamp=clock.format(clock.time(p,wall));
    var result={id:'offline-patrol-'+uid+'-'+generation,userId:uid,patrolAreaId:a.patrolAreaId,status:'EXPEDITION',deckType:params.deckType,startedAt:stamp,totalForces:strength,createdAt:stamp};
    charas.forEach(function(id,i){result['charaId'+(i+1)]=id;});
    var decks=s.userDeckList.filter(function(d){return d.deckType===params.deckType;});check(decks.length<=1,'duplicate_patrol_deck');
    var deck={userId:uid,deckType:params.deckType,name:'',createdAt:decks.length?decks[0].createdAt:stamp};
    cards.forEach(function(card,i){deck['userCardId'+(i+1)]=card.id;});
    s.userDeckList=s.userDeckList.filter(function(d){return d.deckType!==params.deckType;});s.userDeckList.push(deck);
    x.active[group]={result:result,wallStartedAt:wall,durationMs:duration(a),plan:plan,cardIds:cards.map(function(v){return v.id;}),charaIds:charas};x.generation=generation;profile.patrolLedger=x;
    var body={resultCode:'success',userDeckList:[clone(deck)],userPatrolList:project(profile,c,wall).userPatrolList.filter(function(v){return v.patrolAreaId===a.patrolAreaId;}),userPatrolResultList:[clone(result)]};
    delete x.lastBatchStart;delete x.lastBatchEnd;
    x.lastStart={key:key,body:clone(body)};return {profile:profile,body:body,changed:true};
  }
  function finish(p,c,params,wall,unusedRandom,copyForWrite){return finishTeam(p,c,params,wall,false,copyForWrite);}
  function finishTeam(p,c,params,wall,owned,copyForWrite){
    check(!p.battleSession,'battle_in_progress');check(whole(wall),'invalid_patrol_clock');
    check(Object.keys(params).every(function(k){return ['userPatrolResultId','timeStamp'].indexOf(k)>=0;}),'unexpected_patrol_parameter');
    check(typeof params.userPatrolResultId==='string'&&params.userPatrolResultId.length,'invalid_patrol_receipt');
    // On single retries read all IDs in order, but detach only the first
    // matching receipt. Never compact a borrowed receipt or stale inventory.
    var x=ledger(p,c,!owned),id=params.userPatrolResultId,receipt=x.receipts.filter(function(v){return v.id===id;});
    if(receipt.length){
      var paid=owned?receipt[0].body:compactReceipt(claimCopy(receipt[0].body));
      return {profile:(owned ? p : (typeof copyForWrite==='function'?copyForWrite:clone)(p)),body:replay(p,c,paid,wall,!owned),changed:false};
    }
    if(!owned)x=ledger(p,c,false,true);
    var keys=Object.keys(x.active).filter(function(k){return x.active[k].result.id===id;});check(keys.length===1,'unknown_patrol_receipt');
    var group=keys[0],live=x.active[group],a=area(c,live.result.patrolAreaId);
    check(wall>=live.wallStartedAt&&wall-live.wallStartedAt>=live.durationMs,'patrol_not_finished');
    var profile=(owned ? p : (typeof copyForWrite==='function'?copyForWrite:clone)(p)),s=profile.state,uid=s.gameUser.userId,plan=live.plan,time=clock.format(clock.time(p,wall)),result=shownResult(live,p,wall);
    var detach=owned?clone:claimCopy,changedCards=[],changedCharas=[],changedGifts=[];
    s.gameUser.riche=add(s.gameUser.riche,plan.riche);
    live.charaIds.forEach(function(cid,i){
      var chara=one(s.userCharaList,'charaId',cid),card=one(s.userCardList,'id',chara.userCardId),def=master(c,'card',card.cardId);
      check(chara.userId===uid&&card.userId===uid&&card.enabled===true&&def.charaNo===cid,'patrol_party_changed_owner');
      // Resolve the current owned form. Original form-change eligibility
      // during an expedition still requires a live/archive acceptance check.
      // Never resurrect the frozen old card.
      // Preserve the actual owned panel (including non-curve base stats).
      // Only a level change earns new stats, as in ordinary quest settlement.
      var grown=growth.gainExperience(card,def,plan.cardExp),base=card.level===grown.level?grown.stats:growth.stats(def,card.level),gain=0;
      check(s.userTotalForces&&s.userTotalForces.userId===uid,'invalid_patrol_total_forces');
      ['hp','attack','defense'].forEach(function(k){
        var previous=card[k],delta=grown.stats[k]-base[k];
        check(whole(previous)&&previous>0&&whole(delta),'invalid_patrol_card_stat');
        delta=Math.min(delta,9007199254740991-previous);
        card[k]=add(previous,delta);gain=add(gain,delta);
      });
      card.level=grown.level;card.experience=grown.experience;
      s.userTotalForces.totalForces=add(s.userTotalForces.totalForces,gain);
      // CardUtil's last episode threshold and archived settlement pairs cap
      // bonds at 64000. Retain any legacy over-cap balance rather than silently
      // reducing existing progress; the result still reports the base award.
      chara.bondsTotalPt=Math.max(chara.bondsTotalPt,Math.min(64000,add(chara.bondsTotalPt,plan.bonds)));result['bondsPt'+(i+1)]=plan.bonds;
      var cc=detach(card),ch=detach(chara);cc.card=detach(def);ch.chara=detach(master(c,'chara',cid));changedCards.push(cc);changedCharas.push(ch);
    });
    plan.codes.forEach(function(code){
      var reward=parseReward(code);if(reward.type==='RICHE'){s.gameUser.riche=add(s.gameUser.riche,reward.quantity);return;}
      var def=master(c,'gift',reward.id),rows=s.userGiftList.filter(function(v){return v.giftId===reward.id;});check(rows.length<=1,'duplicate_patrol_gift');
      var row=rows[0];if(!row){row={userId:uid,giftId:reward.id,quantity:0,createdAt:time};s.userGiftList.push(row);}
      check(row.userId===uid,'foreign_patrol_gift');row.quantity=add(row.quantity,reward.quantity);
      if(changedGifts.indexOf(row)<0)changedGifts.push(row);
    });
    result.status='COMPLETE';result.exp=plan.exp;result.riche=plan.riche;result.dropRewardCodes=plan.codes.join(',');
    var history=x.history[String(a.patrolAreaId)]||{userId:uid,patrolAreaId:a.patrolAreaId,clearCount:0,createdAt:result.createdAt};
    history.clearCount=add(history.clearCount,1);history.firstClearedAt=history.firstClearedAt||time;history.lastClearedAt=time;history.userPatrolResultId=id;history.userPatrolResult=clone(result);
    x.history[String(a.patrolAreaId)]=history;x.cursors[group]=a.nextAreaId;delete x.active[group];x.generation=add(x.generation,1);delete x.lastStart;delete x.lastBatchStart;profile.patrolLedger=x;
    var body={resultCode:'success',gameUser:clone(s.gameUser),userTotalForces:clone(s.userTotalForces),userCardList:changedCards,userCharaList:changedCharas,
      userGiftList:changedGifts.map(function(v){var out=detach(v);out.gift=detach(master(c,'gift',v.giftId));return out;}),
      userPatrolResultList:[result],userPatrolList:claimRows(profile,c,wall,!owned,function(v){return v.patrolAreaId===a.patrolAreaId||v.patrolAreaId===a.nextAreaId;})};
    x.receipts.push({id:id,body:compactReceipt(detach(body))});x.receipts=x.receipts.slice(-16);
    return {profile:profile,body:body,changed:true};
  }
  function replay(p,c,receipt,wall,single){
    // Keep the reward receipt immutable, but do not send obsolete inventory
    // balances after subsequent training, purchases, evolution or dispatches.
    // Only finishTeam's single-claim branch passes an already detached body.
    var body=single?receipt:clone(receipt),s=p.state,chars={},cardIds={},copy=single?claimCopy:clone;
    if(body.gameUser)body.gameUser=clone(s.gameUser);
    if(body.userTotalForces)body.userTotalForces=clone(s.userTotalForces);
    (body.userCardList||[]).forEach(function(r){cardIds[r.id]=true;});
    (body.userCharaList||[]).forEach(function(r){chars[r.charaId]=true;});
    if(body.userCharaList)body.userCharaList=s.userCharaList.filter(function(r){return chars[r.charaId];}).map(function(r){
      cardIds[r.userCardId]=true;var out=copy(r);out.chara=copy(master(c,'chara',r.charaId));return out;
    });
    if(body.userCardList)body.userCardList=s.userCardList.filter(function(r){return cardIds[r.id];}).map(function(r){var out=copy(r);out.card=copy(master(c,'card',r.cardId));return out;});
    if(body.userGiftList)body.userGiftList=body.userGiftList.map(function(r){var rows=s.userGiftList.filter(function(v){return v.giftId===r.giftId;});check(rows.length<=1,'duplicate_patrol_gift');
      var out=rows.length?copy(rows[0]):copy(r);if(!rows.length)out.quantity=0;out.gift=copy(master(c,'gift',r.giftId));return out;
    });
    if(body.userPatrolList){var selected={};body.userPatrolList.forEach(function(r){selected[r.patrolAreaId]=true;});body.userPatrolList=claimRows(p,c,wall,single,function(r){return selected[r.patrolAreaId];});}
    return body;
  }
  function merge(body,delta){
    var ids={userDeckList:'deckType',userCardList:'id',userCharaList:'charaId',userGiftList:'giftId',userPatrolList:'patrolAreaId',userPatrolResultList:'id'};
    Object.keys(delta).forEach(function(k){
      if(!ids[k]){body[k]=clone(delta[k]);return;}
      var rows=body[k]||[],id=ids[k];delta[k].forEach(function(r){var index=-1;
        rows.forEach(function(v,i){if(v[id]===r[id])index=i;});if(index<0)rows.push(clone(r));else rows[index]=clone(r);
      });body[k]=rows;
    });return body;
  }
  function beginAll(p,c,params,wall,random){
    check(!p.battleSession,'battle_in_progress');check(whole(wall),'invalid_patrol_clock');
    check(Object.keys(params).every(function(k){return ['patrolAreaIds','deckTypeMap','userCardIdsMap','_offlinePatrolFrom','timeStamp'].indexOf(k)>=0;}),'unexpected_patrol_parameter');
    var ids=params.patrolAreaIds,dm=params.deckTypeMap,cm=params.userCardIdsMap;
    check(Array.isArray(ids)&&ids.length>0&&ids.length<=Object.keys(rules(c).roots).length&&whole(params._offlinePatrolFrom),'invalid_patrol_bulk_start');
    check(dm&&cm&&typeof dm==='object'&&typeof cm==='object'&&!Array.isArray(dm)&&!Array.isArray(cm),'invalid_patrol_bulk_maps');
    var seen={},ordered=ids.slice().sort(function(a,b){return a-b;}),key,profile=clone(p),x=ledger(p,c),body={resultCode:'success'},changed=false;
    ordered.forEach(function(id){check(whole(id)&&!seen[id],'duplicate_patrol_area');seen[id]=true;});
    [dm,cm].forEach(function(m){check(Object.keys(m).length===ids.length&&Object.keys(m).every(function(k){return seen[k];}),'invalid_patrol_bulk_maps');});
    key=JSON.stringify([ordered.map(function(id){return [id,dm[id],cm[id]];}),params._offlinePatrolFrom]);
    if(x.lastBatchStart&&x.lastBatchStart.key===key)return {profile:profile,body:clone(x.lastBatchStart.body),changed:false};
    check(params._offlinePatrolFrom===x.generation,'stale_patrol_generation');
    ordered.forEach(function(id){
      var result=beginTeam(profile,c,{patrolAreaId:id,deckType:dm[id],userCardIds:cm[id],_offlinePatrolFrom:ledger(profile,c).generation},wall,random,true);
      profile=result.profile;merge(body,result.body);changed=changed||result.changed;
    });
    if(!changed)return {profile:profile,body:body,changed:false};
    // Caller publishes the whole returned profile in ONE existing store CAS.
    // No start above writes storage; a later invalid party leaves all untouched.
    delete profile.patrolLedger.lastStart;
    profile.patrolLedger.lastBatchStart={key:key,body:clone(body)};
    return {profile:profile,body:body,changed:true};
  }
  function finishAll(p,c,params,wall,unusedRandom,copyForWrite){
    check(!p.battleSession,'battle_in_progress');check(whole(wall),'invalid_patrol_clock');
    check(Object.keys(params).every(function(k){return ['userPatrolResultId','_offlinePatrolFrom','timeStamp'].indexOf(k)>=0;}),'unexpected_patrol_parameter');
    check(params.userPatrolResultId===0&&whole(params._offlinePatrolFrom),'invalid_patrol_bulk_end');
    var x=ledger(p,c),key=String(params._offlinePatrolFrom),profile=(typeof copyForWrite==='function'?copyForWrite:clone)(p),body={resultCode:'success'};
    if(x.lastBatchEnd&&x.lastBatchEnd.key===key)return {profile:profile,body:replay(p,c,x.lastBatchEnd.body,wall),changed:false};
    check(params._offlinePatrolFrom===x.generation,'stale_patrol_generation');
    var due=Object.keys(x.active).sort().filter(function(k){var r=x.active[k];return wall>=r.wallStartedAt&&wall-r.wallStartedAt>=r.durationMs;});
    // The transport refreshes generation after a successful endAll. A queued
    // duplicate (or a reloaded client) can therefore carry the post-commit
    // generation rather than lastBatchEnd.key. Each finished expedition adds
    // exactly one generation: use that invariant to replay the genuine v1
    // receipt, including receipts written before this fix. Any later start or
    // finish breaks the equality; newly due expeditions still settle normally.
    var last=x.lastBatchEnd,results=last&&last.body&&last.body.userPatrolResultList;
    if(!due.length&&last&&whole(Number(last.key))&&Array.isArray(results)&&results.length>0&&
       Number(last.key)+results.length===x.generation)
      return {profile:profile,body:replay(p,c,last.body,wall),changed:false};
    check(due.length,'patrol_none_finished');
    due.forEach(function(k){var result=finishTeam(profile,c,{userPatrolResultId:x.active[k].result.id},wall,true);profile=result.profile;merge(body,result.body);});
    delete profile.patrolLedger.lastBatchStart;
    profile.patrolLedger.lastBatchEnd={key:key,body:compactReceipt(clone(body))};
    return {profile:profile,body:body,changed:true};
  }
  return {prepareImported:prepareImported,compactForSave:compactForSave,project:project,claimGeneration:claimGeneration,begin:begin,finish:finish,beginAll:beginAll,finishAll:finishAll,freezePlan:freezePlan,selectedSlots:selectedSlots,forces:forces,duration:duration};
}));
