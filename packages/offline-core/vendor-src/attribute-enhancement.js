/* SPDX-License-Identifier: GPL-3.0-only
 * Attribute cells are character-owned; their stat bonuses apply to every owned
 * character of that attribute. Return only new cells because the original UI
 * appends this collection rather than replacing rows by a compound key.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./growth'));
  else root.MagiaOfflineAttributeEnhancement=factory(root.MagiaOfflineGrowth);
}(this,function(growth){
  'use strict';
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function check(v,e){if(!v)throw Error(e);}
  function nat(v){check(growth.integer(v)&&v>=0,'invalid_attribute_quantity');return v;}
  function id(v){check(typeof v==='number'||typeof v==='string'&&/^[1-9][0-9]*$/.test(v),'invalid_attribute_id');v=Number(v);check(growth.integer(v)&&v>0,'invalid_attribute_id');return v;}
  function one(rows,key,value){var a=rows.filter(function(r){return r[key]===value;});check(a.length===1,'missing_or_duplicate_attribute_'+key);return a[0];}
  function definitions(c){
    var r=c.attributeEnhancement;check(r&&r.policy==='original-attribute-cells-v1','missing_attribute_catalog');
    return r.cellIds.map(function(n){var d=c.tables.atbEnhancementCell[String(n)];check(d&&d.atbEnhancementCellId===n,'invalid_attribute_master');return d;});
  }
  function inspect(d){
    var type=/^(FIRE|WATER|TIMBER|LIGHT|DARK|VOID)_(HP|ATTACK|DEFENSE)$/.exec(d.atbEnhancementType),gate=/^UPPER_CARD_REVISION_([0-3])$/.exec(d.openingConditions),cost={};
    check(type&&gate&&nat(d.effectValue)>0&&d.needCC===0,'unsupported_attribute_cell');
    for(var i=1;i<=3;i++)if(d['needItemCode'+i]){var code=d['needItemCode'+i];check(!Object.prototype.hasOwnProperty.call(cost,code),'duplicate_attribute_cost');cost[code]=nat(d['needValue'+i]);check(cost[code]>0,'invalid_attribute_cost');}
    check(Object.keys(cost).length>0,'missing_attribute_cost');
    if(d.openItemMap){check(Object.keys(cost).length===Object.keys(d.openItemMap).length,'attribute_cost_mismatch');Object.keys(cost).forEach(function(k){check(d.openItemMap[k]===cost[k],'attribute_cost_mismatch');});}
    return {attribute:type[1],stat:type[2],revision:Number(gate[1]),cost:cost};
  }
  function page(c){return clone(definitions(c));}
  function apply(profile,c,params,action,stamp,copyForWrite){
    check(!profile.battleSession&&!profile.scene0Session,'attribute_active_native_session');
    check(action==='open'||action==='openAll','invalid_attribute_action');
    var p=(typeof copyForWrite==='function'?copyForWrite:clone)(profile),s=p.state,uid=s.gameUser.userId,cid=id(params.charaId),ch=one(s.userCharaList,'charaId',cid),card=one(s.userCardList,'id',ch.userCardId);
    check(ch.userId===uid&&card.userId===uid&&card.enabled===true,'foreign_or_disabled_attribute_character');
    var cm=c.tables.chara[String(cid)],cardMaster=c.tables.card[String(card.cardId)];check(cm&&cardMaster&&cardMaster.charaNo===cid,'attribute_character_master_mismatch');
    var revision=nat(card.revision);check(revision<=3,'invalid_attribute_revision');
    var attribute=cm.attributeId,tree=definitions(c),progress=s.userCharaAtbEnhancementCellList||[],seen={},allSeen={},inventory={},selected=[],deltas={},count=0,charaSeen={};
    check(Array.isArray(progress),'invalid_attribute_progress');
    progress.forEach(function(r){check(r.userId===uid,'foreign_attribute_progress');var key=r.charaId+':'+r.atbEnhancementCellId;check(!allSeen[key],'duplicate_attribute_progress');allSeen[key]=true;if(r.charaId===cid)seen[r.atbEnhancementCellId]=true;});
    s.userCharaList.forEach(function(r){check(r.userId===uid&&!charaSeen[r.charaId],'foreign_or_duplicate_attribute_character');charaSeen[r.charaId]=true;var master=c.tables.chara[String(r.charaId)];check(master,'missing_attribute_character_master');if(master.attributeId===attribute)count++;});
    s.userItemList.forEach(function(r){check(r.userId===uid&&!Object.prototype.hasOwnProperty.call(inventory,r.itemId),'foreign_or_duplicate_attribute_item');inventory[r.itemId]=r;nat(r.quantity);});
    var pending=action==='open'?[one(tree,'atbEnhancementCellId',id(params.selectedId))]:tree.filter(function(d){return inspect(d).attribute===attribute;});
    // Match the original bulk confirmation: HP first, then ATTACK and DEFENSE,
    // ascending master order within each stat, skipping unaffordable cells.
    if(action==='openAll')pending.sort(function(a,b){var x=inspect(a),y=inspect(b),order=['HP','ATTACK','DEFENSE'];return order.indexOf(x.stat)-order.indexOf(y.stat)||a.atbEnhancementCellId-b.atbEnhancementCellId;});
    pending.forEach(function(d){
      var rule=inspect(d);check(rule.attribute===attribute,'attribute_cell_mismatch');if(seen[d.atbEnhancementCellId])return;
      if(rule.revision>revision){if(action==='open')throw Error('attribute_revision_locked');return;}
      var keys=Object.keys(rule.cost),affordable=keys.every(function(k){return inventory[k]&&inventory[k].quantity>=rule.cost[k];});
      if(!affordable){if(action==='open')throw Error('attribute_material_insufficient');return;}
      keys.forEach(function(k){inventory[k].quantity-=rule.cost[k];});seen[d.atbEnhancementCellId]=true;
      selected.push({userId:uid,charaId:cid,atbEnhancementCellId:d.atbEnhancementCellId,createdAt:stamp});
      deltas[d.atbEnhancementType]=nat((deltas[d.atbEnhancementType]||0)+d.effectValue);
    });
    var statuses=[],items=[],forces=0;
    Object.keys(deltas).forEach(function(k){
      var rows=s.userStatusList.filter(function(r){return r.statusId===k;});check(rows.length<=1,'duplicate_attribute_status');
      var r=rows[0];if(!r){r={userId:uid,statusId:k,point:0,checkPeriod:0,periodicPoint:0,checkedAt:s.gameUser.createdAt||stamp,createdAt:s.gameUser.createdAt||stamp};s.userStatusList.push(r);}
      check(r.userId===uid,'foreign_attribute_status');r.point=nat(nat(r.point)+deltas[k]);statuses.push(clone(r));forces=nat(forces+nat(deltas[k]*count));
    });
    s.userItemList.forEach(function(r){var old=one(profile.state.userItemList,'itemId',r.itemId);if(old.quantity!==r.quantity)items.push(clone(r));});
    if(selected.length){s.userCharaAtbEnhancementCellList=progress.concat(selected);check(s.userTotalForces&&s.userTotalForces.userId===uid,'missing_or_foreign_attribute_forces');s.userTotalForces.totalForces=nat(nat(s.userTotalForces.totalForces)+forces);}
    var body={resultCode:'success',gameUser:clone(s.gameUser),userCharaAtbEnhancementCellList:clone(selected),userItemList:items,userStatusList:statuses};
    if(s.userTotalForces)body.userTotalForces=clone(s.userTotalForces);
    return {profile:p,body:body,changed:selected.length>0};
  }
  return {page:page,apply:apply};
}));
