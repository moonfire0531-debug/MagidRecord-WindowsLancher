/* SPDX-License-Identifier: GPL-3.0-only
 * Spirit trees use local owned progress, never the captured account's unlocks.
 * Validate a whole path before charging; the dispatcher commits once via CAS.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'));
  else root.MagiaOfflineMentalEnhancement=factory(root.MagiaOfflineGrowth);
}(this,function(growth){
  'use strict';
  var FIELDS={HP:'addendHp',ATTACK:'addendAttack',DEFENSE:'addendDefense',DISK_ACCELE:'addendAccelBonus',DISK_BLAST:'addendBlastBonus',DISK_CHARGE:'addendChargeBonus'};
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function check(v,e){if(!v)throw Error(e);}
  function number(v){check(growth.integer(v)&&v>=0,'invalid_spirit_quantity');return v;}
  function one(rows,k,id){var v=rows.filter(function(r){return r[k]===id;});check(v.length===1,'missing_or_duplicate_spirit_'+k);return v[0];}
  function rules(c){check(c.mentalEnhancement&&c.mentalEnhancement.policy==='indexed-spirit-tree-v1','missing_spirit_catalog');return c.mentalEnhancement;}
  function cells(c,cid){var ch=c.tables.chara[String(cid)];check(ch,'missing_spirit_character');var ids=rules(c).groups[String(ch.enhancementGroupId)];check(ids&&ids.length,'missing_spirit_tree');return ids.map(function(id){var r=c.tables.charaEnhancementCell[String(id)];check(r&&r.groupId===ch.enhancementGroupId,'invalid_spirit_tree');return r;});}
  function character(s,cid){var ch=one(s.userCharaList,'charaId',cid);check(ch.userId===s.gameUser.userId,'foreign_spirit_character');var card=one(s.userCardList,'id',ch.userCardId);check(card.userId===s.gameUser.userId,'foreign_spirit_card');return ch;}
  function owned(s,cid){return (s.userCharaEnhancementCellList||[]).filter(function(r){return r.charaId===cid;});}
  function summary(c,tree,rows){
    var out={emotionSkillList:[],emotionSkillIds:''},seen={},skillIds=[],force=0;
    Object.keys(FIELDS).forEach(function(k){out[FIELDS[k]]=0;});
    rows.forEach(function(r){
      check(!seen[r.charaEnhancementCellId],'duplicate_spirit_cell');seen[r.charaEnhancementCellId]=true;
      var cell=one(tree,'charaEnhancementCellId',r.charaEnhancementCellId),k=FIELDS[cell.enhancementType];
      if(k){out[k]=number(out[k]+number(cell.effectValue));force+=cell.enhancementType.indexOf('DISK_')===0?100:cell.effectValue;}
      else if(cell.enhancementType==='SKILL'){
        check(cell.emotionSkill&&cell.effectValue===cell.emotionSkill.id,'invalid_spirit_skill');
        check(rules(c).nativeSkills[String(cell.effectValue)],'spirit_native_skill_pending_'+cell.effectValue);
        check(skillIds.indexOf(cell.effectValue)<0,'duplicate_spirit_skill');skillIds.push(cell.effectValue);out.emotionSkillList.push(clone(cell.emotionSkill));force+=100;
      }else check(cell.enhancementType==='START','unknown_spirit_type');
    });
    rows.forEach(function(r){var d=one(tree,'charaEnhancementCellId',r.charaEnhancementCellId);if(d.needOpenedCellId)check(seen[d.needOpenedCellId],'spirit_prerequisite_missing');});
    out.emotionSkillIds=skillIds.join(',');return {chara:out,force:number(force)};
  }
  function applySummary(s,c,cid){var ch=character(s,cid),sum=summary(c,cells(c,cid),owned(s,cid));Object.keys(sum.chara).forEach(function(k){ch[k]=sum.chara[k];});return sum.force;}
  function rootRow(s,cid,cell,stamp){return {userId:s.gameUser.userId,charaId:cid,charaEnhancementCellId:cell.charaEnhancementCellId,enhancementCellStatus:'OPENED',isReturnGift20200518:true,createdAt:stamp};}
  function project(profile,c,copyForWrite){
    rules(c);var p=(typeof copyForWrite==='function'?copyForWrite:clone)(profile),s=p.state,uid=s.gameUser.userId;
    if(!s.userCharaEnhancementCellList)s.userCharaEnhancementCellList=[];
    // This projection owns its clone and a request-local strict-id index.
    // Validation still runs for every owned character in the original order.
    var projectedRows=null;
    function rowsFor(cid){
      var type=typeof cid;
      if(type!=='number'&&type!=='string')return owned(s,cid);
      if(cid!==cid)return [];
      if(!projectedRows){
        projectedRows=Object.create(null);
        s.userCharaEnhancementCellList.forEach(function(r){
          var kind=typeof r.charaId;
          if((kind==='number'||kind==='string')&&r.charaId===r.charaId){
            var key=kind+':'+String(r.charaId);
            if(!projectedRows[key])projectedRows[key]=[];
            projectedRows[key].push(r);
          }
        });
      }
      var key=type+':'+String(cid);
      return projectedRows[key]||(projectedRows[key]=[]);
    }
    s.userCharaList.forEach(function(ch){
      var cm=c.tables.chara[String(ch.charaId)];if(!cm||!rules(c).groups[String(cm.enhancementGroupId)])return;
      character(s,ch.charaId);var tree=cells(c,ch.charaId),rows=rowsFor(ch.charaId),root=one(tree,'enhancementType','START');
      rows.forEach(function(r){check(r.userId===uid&&r.enhancementCellStatus==='OPENED','invalid_spirit_owner_or_status');});
      if(!rows.some(function(r){return r.charaEnhancementCellId===root.charaEnhancementCellId;})){
        check(!rows.length&&!Object.keys(FIELDS).some(function(k){return ch[FIELDS[k]];})&&!(ch.emotionSkillList||[]).length,'spirit_progress_migration_required');
        var added=rootRow(s,ch.charaId,root,s.gameUser.createdAt);
        s.userCharaEnhancementCellList.push(added);
        // Keep the request-local bucket current after a missing START is added.
        rows.push(added);
      }
    });return p;
  }
  function page(profile,c,params){var cid=Number(params.charaId);check(growth.integer(cid)&&cid>0,'invalid_spirit_character');character(profile.state,cid);return {charaEnhancementCellList:clone(cells(c,cid))};}
  function gifts(cell,cost){for(var i=1;i<=6;i++){var id=cell['openGiftId'+i];if(id)cost[id]=number((cost[id]||0)+number(cell['openGiftQuantity'+i]));}}
  function response(p,c,cid,changed,reset){
    var s=p.state,b={resultCode:'success',gameUser:clone(s.gameUser),userCharaList:[clone(character(s,cid))],userGiftList:clone(s.userGiftList),userItemList:clone(s.userItemList)};
    if(!reset)b.userCharaEnhancementCellList=clone(owned(s,cid));
    if(s.userTotalForces)b.userTotalForces=clone(s.userTotalForces);
    return {profile:p,body:b,changed:changed};
  }
  function mutate(profile,c,params,action,stamp,copyForWrite){
    check(!profile.battleSession&&!profile.scene0Session,'spirit_active_native_session');
    var p=project(profile,c,copyForWrite),s=p.state,cid=Number(params.charaId),ch=character(s,cid),tree=cells(c,cid),rows=owned(s,cid),before=summary(c,tree,rows).force,cost={},cc=0;
    var ids=action==='open'?[params.cellId]:params.cellIdList,selected=[],seen={};
    rows.forEach(function(r){seen[r.charaEnhancementCellId]=true;});
    if(action==='reset'){
      selected=rows.map(function(r){return one(tree,'charaEnhancementCellId',r.charaEnhancementCellId);}).filter(function(d){return d.enhancementType!=='START';});
      if(!selected.length)return response(p,c,cid,false,true);
      var item=one(s.userItemList,'itemId','RESET_ENHANCE');check(item.userId===s.gameUser.userId&&number(item.quantity)>0,'spirit_reset_item_insufficient');
      selected.forEach(function(d){gifts(d,cost);});
      Object.keys(cost).forEach(function(id){var rs=s.userGiftList.filter(function(r){return r.giftId===Number(id);});check(rs.length<=1,'duplicate_spirit_gift');if(!rs.length){rs=[{userId:s.gameUser.userId,giftId:Number(id),quantity:0,createdAt:stamp}];s.userGiftList.push(rs[0]);}check(rs[0].userId===s.gameUser.userId,'foreign_spirit_gift');rs[0].quantity=number(number(rs[0].quantity)+cost[id]);});
      item.quantity--;s.userCharaEnhancementCellList=s.userCharaEnhancementCellList.filter(function(r){return r.charaId!==cid||one(tree,'charaEnhancementCellId',r.charaEnhancementCellId).enhancementType==='START';});
    }else{
      check(action==='open'||action==='multiOpen','invalid_spirit_action');check(Array.isArray(ids)&&ids.length&&ids.length<tree.length,'invalid_spirit_path');var requestSeen={};
      var pending=[];
      ids.forEach(function(id){check(growth.integer(id)&&id>0&&!requestSeen[id],'invalid_spirit_cell');requestSeen[id]=true;var d=one(tree,'charaEnhancementCellId',id);check(d.enhancementType!=='START','invalid_spirit_cell');if(!seen[id])pending.push(d);});
      // Native multi-select is a set, not a guaranteed parent-first sequence.
      while(pending.length){
        var rest=[],progress=false;
        pending.forEach(function(d){if(!seen[d.needOpenedCellId]){rest.push(d);return;}if(d.enhancementType==='SKILL')check(rules(c).nativeSkills[String(d.effectValue)],'spirit_native_skill_pending_'+d.effectValue);seen[d.charaEnhancementCellId]=true;selected.push(d);gifts(d,cost);cc=number(cc+number(d.needCC));progress=true;});
        check(progress,'spirit_prerequisite_missing');pending=rest;
      }
      if(!selected.length)return response(p,c,cid,false,false);
      check(number(s.gameUser.riche)>=cc,'spirit_cc_insufficient');
      Object.keys(cost).forEach(function(id){var r=one(s.userGiftList,'giftId',Number(id));check(r.userId===s.gameUser.userId,'foreign_spirit_gift');check(number(r.quantity)>=cost[id],'spirit_gift_insufficient');});
      s.gameUser.riche-=cc;Object.keys(cost).forEach(function(id){one(s.userGiftList,'giftId',Number(id)).quantity-=cost[id];});
      selected.forEach(function(d){s.userCharaEnhancementCellList.push(rootRow(s,cid,d,stamp));});
    }
    var after=applySummary(s,c,cid);
    if(s.userTotalForces){check(s.userTotalForces.userId===s.gameUser.userId,'foreign_spirit_forces');s.userTotalForces.totalForces=number(number(s.userTotalForces.totalForces)+after-before);}
    return response(p,c,cid,true,action==='reset');
  }
  function battleState(s,c,ch){
    var keys=Object.keys(FIELDS).map(function(k){return FIELDS[k];}),hasProgress=owned(s,ch.charaId).length>0;
    if(!hasProgress&&!keys.some(function(k){return ch[k];})&&!(ch.emotionSkillList||[]).length)return ch;
    var sum=summary(c,cells(c,ch.charaId),owned(s,ch.charaId)).chara;
    keys.forEach(function(k){check(number(ch[k]||0)===sum[k],'spirit_stat_progress_mismatch');});
    check((ch.emotionSkillIds||'')===sum.emotionSkillIds,'spirit_skill_progress_mismatch');
    check(JSON.stringify(ch.emotionSkillList||[])===JSON.stringify(sum.emotionSkillList),'spirit_skill_definition_mismatch');
    return sum;
  }
  return {project:project,page:page,mutate:mutate,summary:summary,battleState:battleState};
}));
