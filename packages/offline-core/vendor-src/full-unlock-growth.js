/* SPDX-License-Identifier: GPL-3.0-only
 * Additive full-preset growth; ordinary profiles and unknown progress are retained.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'),require('./mental-enhancement'));
 else root.MagiaOfflineFullUnlockGrowth=factory(root.MagiaOfflineGrowth,root.MagiaOfflineMentalEnhancement);
}(this,function(G,M){
 'use strict';
 var POLICY='indexed-full-growth-v1',ACCESS='independent-full-unlock-v1';
 function check(v,e){if(!v)throw Error(e);}
 function clone(v){return JSON.parse(JSON.stringify(v));}
 function eligible(p,c){var s=p&&p.state,a=s&&s.fullUnlockAccess;return !!(p&&p.kind==='full-unlock'&&p.provenance&&p.provenance.sourceKind==='local_full_unlock_v1'&&a&&a.policy===ACCESS&&s.gameUser&&a.userId===s.gameUser.userId&&c.fullUnlockPolicy&&c.fullUnlockPolicy.policy===ACCESS);}
 function tree(c,charaId){
  var cm=c.tables.chara[charaId],r=c.mentalEnhancement,ids=r&&cm&&r.groups[String(cm.enhancementGroupId)];
  check(r&&r.policy==='indexed-spirit-tree-v1'&&ids&&ids.length,'missing_full_growth_tree');
  var seen={},rows=ids.map(function(id){var d=c.tables.charaEnhancementCell[id];check(d&&d.charaEnhancementCellId===id&&d.groupId===cm.enhancementGroupId&&!seen[id],'invalid_full_growth_tree');seen[id]=true;
   if(d.enhancementType==='SKILL'){
    var sk=d.emotionSkill,n=r.nativeSkills[d.effectValue],arts=[];
    check(sk&&sk.id===d.effectValue&&n&&n.memoriaId===sk.id&&(n.type===sk.type||(sk.type==='ABILITY'&&n.type==='STARTUP')),'invalid_full_growth_skill');
    for(var i=1;i<=10;i++)if(sk['artId'+i]!==undefined){var aid=sk['artId'+i];check(sk['art'+i]&&sk['art'+i].artId===aid&&c.battle.arts[aid],'missing_full_growth_art');arts.push(aid);}
    check(JSON.stringify(arts)===JSON.stringify(n.artList),'invalid_full_growth_art_order');
   }
   return d;
  });
  check(rows.filter(function(d){return d.enhancementType==='START'&&!d.needOpenedCellId;}).length===1,'invalid_full_growth_root');
  // Every node must reach START, not merely point at another existing node.
  rows.forEach(function(d){var path={};while(d.needOpenedCellId){check(!path[d.charaEnhancementCellId],'cyclic_full_growth_tree');path[d.charaEnhancementCellId]=true;d=c.tables.charaEnhancementCell[d.needOpenedCellId];check(d&&seen[d.charaEnhancementCellId],'missing_full_growth_parent');}check(d.enhancementType==='START','invalid_full_growth_root');});
  return rows;
 }
 function upgrade(p,c,stamp){
  if(!eligible(p,c)||p.battleSession||p.scene0Session)return {changed:false,skipped:[]};
  var s=p.state,uid=s.gameUser.userId,old=p.fullUnlockGrowth;
  if(old&&(old.policy!==POLICY||old.version!==1||old.userId!==uid))return {changed:false,skipped:['unrecognized_growth_receipt']};
  var receipt=old?clone(old):{policy:POLICY,version:1,userId:uid,cards:[],characters:[]},changed=false,delta=0,skipped=[];
  stamp=stamp||s.gameUser.createdAt;
  (s.userCardList||[]).forEach(function(card){
   if(receipt.cards.indexOf(card.id)>=0)return;
   var def=c.tables.card[card.cardId],ch=def&&c.tables.chara[def.charaNo];
   if(card.userId!==uid||!def||!ch||(s.userCardList||[]).filter(function(x){return x.id===card.id;}).length!==1){skipped.push('card:'+card.id);return;}
   var chain=[ch.defaultCardId];for(var i=1;i<=5;i++)if(ch['evolutionCardId'+i])chain.push(ch['evolutionCardId'+i]);
   if(chain.indexOf(card.cardId)<0){skipped.push('card:'+card.id);return;}
   var probe=clone(card),data;probe.enabled=true;
   try{data=G.customization(probe,def);}catch(e){skipped.push('card:'+card.id+':'+e.message);return;}
   data.slots.forEach(function(slot){if(card['customized'+slot.target]!==true){card['customized'+slot.target]=true;if(card.enabled===true)delta+=200;changed=true;}});
   receipt.cards.push(card.id);changed=true;
  });
  var cells=s.userCharaEnhancementCellList||[];
  (s.userCharaList||[]).forEach(function(ch){
   if(receipt.characters.indexOf(ch.charaId)>=0)return;
   var cards=(s.userCardList||[]).filter(function(r){return r.id===ch.userCardId;}),treeRows,before,after,owned=cells.filter(function(r){return r.charaId===ch.charaId;});
   if(ch.userId!==uid||cards.length!==1||cards[0].userId!==uid||!c.tables.card[cards[0].cardId]||c.tables.card[cards[0].cardId].charaNo!==ch.charaId||(s.userCharaList||[]).filter(function(r){return r.charaId===ch.charaId;}).length!==1){skipped.push('chara:'+ch.charaId);return;}
   try{
    treeRows=tree(c,ch.charaId);
    check(owned.every(function(r){return r.userId===uid&&r.enhancementCellStatus==='OPENED';}),'unknown_full_growth_progress');
    before=M.summary(c,treeRows,owned);
    // Never erase undocumented, stronger or conflicting imported progress.
    Object.keys(before.chara).forEach(function(k){var val=ch[k];if(k==='emotionSkillList')check(JSON.stringify(val||[])===JSON.stringify(before.chara[k]),'unknown_full_growth_progress');else if(k==='emotionSkillIds')check((val||'')===before.chara[k],'unknown_full_growth_progress');else check((val||0)===before.chara[k],'unknown_full_growth_progress');});
    var known={};owned.forEach(function(r){known[r.charaEnhancementCellId]=true;});
    var missing=treeRows.filter(function(d){return !known[d.charaEnhancementCellId];}).map(function(d){return {userId:uid,charaId:ch.charaId,charaEnhancementCellId:d.charaEnhancementCellId,enhancementCellStatus:'OPENED',isReturnGift20200518:true,createdAt:stamp};});
    after=M.summary(c,treeRows,owned.concat(missing));
   }catch(e){skipped.push('chara:'+ch.charaId+':'+e.message);return;}
   missing.forEach(function(row){cells.push(row);});
   Object.keys(after.chara).forEach(function(k){ch[k]=after.chara[k];});delta+=after.force-before.force;
   receipt.characters.push(ch.charaId);changed=true;
  });
  if(changed){
   if(s.userTotalForces){check(s.userTotalForces.userId===uid&&G.integer(s.userTotalForces.totalForces)&&s.userTotalForces.totalForces>=0&&G.integer(s.userTotalForces.totalForces+delta),'invalid_full_growth_forces');s.userTotalForces.totalForces+=delta;}
   s.userCharaEnhancementCellList=cells;p.fullUnlockGrowth=receipt;
  }
  return {changed:changed,skipped:skipped,forceDelta:delta};
 }
 return {upgrade:upgrade,tree:tree,eligible:eligible};
}));
